import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, directorAssistantApi } from '../../api/client';
import type { Company, Department, Employee, TaskItem } from '../../types';
import {
  AlertCircle,
  Bot,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';

interface DirectorAssistantModalProps {
  companies: Company[];
  selectedCompany: Company | null;
  onClose: () => void;
}

interface AssistantData {
  tasks: TaskItem[];
  employees: Employee[];
  departments: Department[];
  executiveContext: any | null;
}

interface DepartmentSummary {
  key: number | string;
  name: string;
  activeTasks: number;
  averageProgress: number;
  blockedTasks: number;
  overdueTasks: number;
}

interface AssistantConversationContext {
  type: 'employee' | 'department';
  id: number;
  label: string;
}

interface AssistantAnswer {
  mode: 'LOCAL' | 'AI';
  aiMeta?: { providerLabel?: string; model?: string };
  summary: string;
  bulletLines?: string[];
  tasks: TaskItem[];
  departmentSummaries: DepartmentSummary[];
  metrics: Array<{ label: string; value: string }>;
  employeeOptions?: Employee[];
  departmentOptions?: Department[];
  context: AssistantConversationContext | null;
}

interface AssistantMessage {
  id: number;
  question: string;
  answer: AssistantAnswer;
}

interface StoredAiConfig {
  provider: string;
  providerLabel: string;
  model: string;
  verifiedAt: string;
}

const LS_AI_KEY = 'spb_director_ai_key';
const LS_AI_CONFIG = 'spb_director_ai_config';
const LS_AI_ENABLED = 'spb_director_ai_enabled';

const normalize = (value: string) =>
  value
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenize = (value: string) => normalize(value).split(' ').filter(Boolean);

const formatDate = (date?: string | null) => {
  if (!date) return 'Chưa có hạn';
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString('vi-VN');
};

const formatVnd = (n?: number | null) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')} đ`;

const getStatusLabel = (status: TaskItem['status']) => {
  switch (status) {
    case 'BACKLOG': return 'Backlog';
    case 'TODO': return 'Cần làm';
    case 'IN_PROGRESS': return 'Đang thực hiện';
    case 'BLOCKED': return 'Vướng mắc';
    case 'DONE': return 'Hoàn thành';
  }
};

const employeeStopWords = new Set([
  'nhan', 'vien', 'nhanvien', 'ma', 'nv', 'dang', 'lam', 'gi', 'khi', 'nao',
  'xong', 'tien', 'do', 'cua', 'anh', 'chi', 'ban', 'em', 'co', 'con', 'viec',
  'nhiem', 'vu', 'phu', 'trach', 'hoi', 'giup', 'cho', 'toi', 'cac', 'theo',
  'tinh', 'trang', 'han', 'qua', 'tre', 'sap', 'den', 'va', 'la', 'ai', 'mot',
  'nguoi', 'nhung', 'hay', 'bao', 'nhieu', 'tuan', 'thang', 'hom', 'nay',
  'cong', 'tong', 'quan', 'deadline', 'hoan', 'thanh', 'tat', 'vuong', 'nghen',
  'sinh', 'nhat', 'hop', 'dong', 'dich', 'vu', 'thanh', 'toan', 'chi', 'phi',
]);

const findEmployeeMatches = (question: string, employees: Employee[]) => {
  const nq = normalize(question);
  const codeMatches = employees.filter((e) => {
    const code = normalize(e.employeeCode);
    return code.length > 2 && nq.includes(code);
  });
  if (codeMatches.length > 0) return codeMatches;

  const exactMatches = employees.filter((e) => {
    const fn = normalize(e.fullName);
    const sn = normalize(e.fullName.replace(/\s*\([^)]*\)\s*$/, ''));
    return (fn.length > 2 && nq.includes(fn)) || (sn.length > 2 && nq.includes(sn));
  });
  if (exactMatches.length > 0) return exactMatches;

  const queryTokens = tokenize(nq).filter((t) => t.length > 2 && !employeeStopWords.has(t));
  if (queryTokens.length === 0) return [];

  const ranked = employees.map((e) => {
    const nameTokens = tokenize(e.fullName.replace(/\s*\([^)]*\)\s*$/, ''));
    const score = queryTokens.reduce(
      (sum, t) => sum + (nameTokens.includes(t) || (t.length >= 3 && nameTokens.some((nt) => nt.startsWith(t))) ? 1 : 0),
      0
    );
    return { employee: e, score };
  });
  const best = Math.max(0, ...ranked.map((r) => r.score));
  return best === 0 ? [] : ranked.filter((r) => r.score === best).map((r) => r.employee);
};

const findDepartmentMatches = (question: string, departments: Department[]) => {
  const nq = normalize(question);
  const exact = departments.filter((d) => {
    const n = normalize(d.name);
    return n.length > 2 && nq.includes(n);
  });
  if (exact.length > 0) return exact;
  return [];
};

const getDepartmentSummaries = (tasks: TaskItem[], departments: Department[]): DepartmentSummary[] => {
  const active = tasks.filter((t) => t.status !== 'DONE' && !t.isTemplate);
  const grouped = new Map<number, TaskItem[]>();
  active.forEach((t) => {
    if (t.departmentId == null) return;
    const arr = grouped.get(t.departmentId) || [];
    arr.push(t);
    grouped.set(t.departmentId, arr);
  });

  return departments
    .map((d) => {
      const list = grouped.get(d.id) || [];
      return {
        key: d.id,
        name: d.name,
        activeTasks: list.length,
        averageProgress: list.length ? Math.round(list.reduce((s, t) => s + t.progressPercent, 0) / list.length) : 0,
        blockedTasks: list.filter((t) => t.status === 'BLOCKED').length,
        overdueTasks: list.filter((t) => t.isOverdue).length,
      };
    })
    .filter((x) => x.activeTasks > 0)
    .sort((a, b) => b.activeTasks - a.activeTasks);
};

const buildLocalAnswer = (
  question: string,
  data: AssistantData,
  selectedEmployeeId?: number,
  selectedDepartmentId?: number,
  conversationContext?: AssistantConversationContext | null
): AssistantAnswer => {
  const nq = normalize(question);
  const ctx = data.executiveContext;

  // 1. Sinh nhật trong tháng
  if (['sinh nhat', 'birthday', 'tuoi'].some((k) => nq.includes(k))) {
    const bdays: any[] = ctx?.birthdaysThisMonth || [];
    return {
      mode: 'LOCAL',
      summary: bdays.length > 0
        ? `Trong tháng này có ${bdays.length} nhân viên có ngày sinh nhật:`
        : 'Trong tháng này chưa ghi nhận nhân viên nào có ngày sinh nhật (hoặc chưa cập nhật ngày sinh trên Hồ sơ 360°).',
      bulletLines: bdays.map((b) => `🎂 ${formatDate(b.birthdayDate)} — ${b.fullName} (${b.employeeCode})${b.departmentName ? ` · ${b.departmentName}` : ''} · Tròn ${b.turningAge} tuổi`),
      tasks: [],
      departmentSummaries: [],
      metrics: [{ label: 'Sinh nhật tháng', value: `${bdays.length} NV` }],
      context: null,
    };
  }

  // 2. Dịch vụ & khoản cố định sắp tới hạn thanh toán
  if (['dich vu', 'chi phi', 'thanh toan', 'hosting', 'server', 'internet', 'sim', 'co dinh', 'gia han'].some((k) => nq.includes(k))) {
    const svc = ctx?.recurringServices;
    const items: any[] = svc?.items || [];
    return {
      mode: 'LOCAL',
      summary: items.length > 0
        ? `Hiện có ${items.length} dịch vụ / khoản cố định đến hạn trong 30 ngày tới (tổng dự chi tháng: ${formatVnd(svc?.monthExpenseTotal)}).`
        : 'Hiện chưa có dịch vụ hoặc khoản cố định nào đến hạn thanh toán.',
      bulletLines: items.slice(0, 12).map((s) => {
        const tag = s.urgencyState === 'OVERDUE'
          ? `QUÁ HẠN ${Math.abs(s.daysUntilDue)} ngày`
          : s.daysUntilDue === 0
            ? 'ĐẾN HẠN HÔM NAY'
            : `Còn ${s.daysUntilDue} ngày`;
        return `💳 ${formatDate(s.nextDueDate)} (${tag}) — ${s.name}: ${formatVnd(s.amount)}${s.providerName ? ` · ${s.providerName}` : ''}${s.ownerName ? ` (PT: ${s.ownerName})` : ''}`;
      }),
      tasks: [],
      departmentSummaries: [],
      metrics: [
        { label: 'Dự chi tháng', value: formatVnd(svc?.monthExpenseTotal) },
        { label: 'Quá hạn', value: `${svc?.overdueCount ?? 0} khoản` },
        { label: 'Sắp tới hạn ≤7d', value: `${svc?.dueSoonCount ?? 0} khoản` },
      ],
      context: null,
    };
  }

  // 3. Hợp đồng lao động sắp hết hạn
  if (['hop dong', 'het han', 'hdld', 'thu viec'].some((k) => nq.includes(k))) {
    const list: any[] = ctx?.expiringContracts || [];
    return {
      mode: 'LOCAL',
      summary: list.length > 0
        ? `Có ${list.length} hợp đồng lao động sắp hết hạn (trong 30 ngày tới) hoặc đã quá hạn cần xử lý:`
        : 'Không có hợp đồng lao động nào sắp hết hạn trong 30 ngày tới.',
      bulletLines: list.map((c) => `📄 ${formatDate(c.expiryDate)} (${c.daysRemaining < 0 ? `Quá hạn ${Math.abs(c.daysRemaining)} ngày` : `Còn ${c.daysRemaining} ngày`}) — ${c.employeeName} (${c.employeeCode}) · ${c.contractNumber} (${c.contractType})`),
      tasks: [],
      departmentSummaries: [],
      metrics: [{ label: 'HĐ cần xử lý', value: `${list.length} HĐ` }],
      context: null,
    };
  }

  // 4. Lịch Part-time / Remote hôm nay
  if (['part time', 'parttime', 'remote', 'lich lam', 'hom nay ai di lam'].some((k) => nq.includes(k))) {
    const ptList: any[] = ctx?.todayPartTimeRemote || [];
    return {
      mode: 'LOCAL',
      summary: ptList.length > 0
        ? `Hôm nay có ${ptList.length} nhân sự Part-time / Remote đăng ký đi làm (tổng check-in toàn cơ sở: ${ctx?.workforce?.punchedInTodayCount ?? 0}/${ctx?.workforce?.totalActiveEmployees ?? 0} NV):`
        : `Hôm nay chưa có nhân sự Part-time / Remote nào đăng ký lịch làm việc (tổng check-in hôm nay: ${ctx?.workforce?.punchedInTodayCount ?? 0}/${ctx?.workforce?.totalActiveEmployees ?? 0} NV).`,
      bulletLines: ptList.map((p) => `🗓️ ${p.fullName} (${p.employeeCode}) · ${p.employeeType} · Ca ${p.shiftCode}${p.startTime ? ` (${p.startTime}-${p.endTime})` : ''}`),
      tasks: [],
      departmentSummaries: [],
      metrics: [
        { label: 'PT/Remote hôm nay', value: `${ptList.length} NV` },
        { label: 'Đã Check-in', value: `${ctx?.workforce?.punchedInTodayCount ?? 0} NV` },
      ],
      context: null,
    };
  }

  // 5. Đơn từ & hạng mục chờ duyệt
  if (['cho duyet', 'can duyet', 'phe duyet', 'nghiem thu', 'can xu ly'].some((k) => nq.includes(k))) {
    const p = ctx?.pendingApprovals;
    return {
      mode: 'LOCAL',
      summary: `Hiện có ${p?.total ?? 0} đầu mục đang chờ phê duyệt trên hệ thống:`,
      bulletLines: [
        `• Hạng mục dự án chờ BGĐ nghiệm thu: ${p?.pendingDeliverables ?? 0}`,
        `• Phiếu biểu mẫu trình ký chờ xác nhận: ${p?.pendingForms ?? 0}`,
        `• Đơn xin nghỉ phép chờ duyệt: ${p?.pendingLeaves ?? 0}`,
        `• Đơn giải trình chấm công chờ duyệt: ${p?.pendingRegularizations ?? 0}`,
      ],
      tasks: [],
      departmentSummaries: [],
      metrics: [
        { label: 'Tổng chờ duyệt', value: `${p?.total ?? 0}` },
        { label: 'Nghiệm thu DA', value: `${p?.pendingDeliverables ?? 0}` },
        { label: 'Phiếu trình ký', value: `${p?.pendingForms ?? 0}` },
        { label: 'Phép & Giải trình', value: `${(p?.pendingLeaves ?? 0) + (p?.pendingRegularizations ?? 0)}` },
      ],
      context: null,
    };
  }

  // 6. Tra cứu Công việc / Nhân viên / Phòng ban (giữ nguyên toàn bộ năng lực trước đây)
  const nonTemplate = data.tasks.filter((t) => !t.isTemplate);
  const openTasks = nonTemplate.filter((t) => t.status !== 'DONE');
  const blockedOnly = ['blocker', 'vuong', 'nghen', 'bi chan'].some((k) => nq.includes(k));
  const overdueOnly = ['qua han', 'tre han', 'tre tien do', 'qua deadline'].some((k) => nq.includes(k));
  const completedOnly = ['da hoan thanh', 'hoan thanh', 'da xong'].some((k) => nq.includes(k));

  const empMatches = selectedEmployeeId != null
    ? data.employees.filter((e) => e.id === selectedEmployeeId)
    : findEmployeeMatches(question, data.employees);
  const deptMatches = selectedDepartmentId != null
    ? data.departments.filter((d) => d.id === selectedDepartmentId)
    : findDepartmentMatches(question, data.departments);

  const filterTaskList = (src: TaskItem[]) => {
    if (completedOnly) return src.filter((t) => t.status === 'DONE');
    const open = src.filter((t) => t.status !== 'DONE');
    if (overdueOnly) return open.filter((t) => t.isOverdue);
    if (blockedOnly) return open.filter((t) => t.status === 'BLOCKED');
    return open;
  };

  if (empMatches.length > 1) {
    return {
      mode: 'LOCAL',
      summary: 'Có nhiều nhân viên khớp với từ khóa. Anh chọn đúng nhân viên bên dưới:',
      tasks: [],
      departmentSummaries: [],
      metrics: [],
      employeeOptions: empMatches,
      context: null,
    };
  }

  const matchedEmp = empMatches[0] || (conversationContext?.type === 'employee' && !nq.includes('tong quan')
    ? data.employees.find((e) => e.id === conversationContext.id)
    : undefined);

  if (matchedEmp && (empMatches.length === 1 || ['nhan vien do', 'nguoi do', 'anh ay', 'chi ay'].some((k) => nq.includes(k)))) {
    const empTasks = nonTemplate.filter((t) => t.assigneeId === matchedEmp.id);
    const rel = filterTaskList(empTasks);
    const doneCnt = empTasks.filter((t) => t.status === 'DONE').length;
    return {
      mode: 'LOCAL',
      summary: `${matchedEmp.fullName} (${matchedEmp.employeeCode}) hiện có ${rel.length} đầu việc phù hợp và đã hoàn thành ${doneCnt} việc.`,
      tasks: rel.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 8),
      departmentSummaries: [],
      metrics: [
        { label: 'Việc phù hợp', value: String(rel.length) },
        { label: 'Đã xong', value: String(doneCnt) },
        { label: 'Quá hạn', value: String(empTasks.filter((t) => t.status !== 'DONE' && t.isOverdue).length) },
      ],
      context: { type: 'employee', id: matchedEmp.id, label: `${matchedEmp.fullName} (${matchedEmp.employeeCode})` },
    };
  }

  if (deptMatches.length === 1) {
    const dept = deptMatches[0];
    const deptTasks = nonTemplate.filter((t) => t.departmentId === dept.id);
    const rel = filterTaskList(deptTasks);
    return {
      mode: 'LOCAL',
      summary: `Phòng ${dept.name} hiện có ${rel.length} công việc phù hợp (${deptTasks.filter((t) => t.status === 'BLOCKED').length} vướng mắc, ${deptTasks.filter((t) => t.status !== 'DONE' && t.isOverdue).length} quá hạn).`,
      tasks: rel.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 8),
      departmentSummaries: [],
      metrics: [
        { label: 'Đang mở', value: String(deptTasks.filter((t) => t.status !== 'DONE').length) },
        { label: 'Đã xong', value: String(deptTasks.filter((t) => t.status === 'DONE').length) },
      ],
      context: { type: 'department', id: dept.id, label: dept.name },
    };
  }

  if (overdueOnly || blockedOnly || completedOnly) {
    const rel = filterTaskList(nonTemplate);
    const label = blockedOnly ? 'đang gặp vướng mắc (Blocker)' : overdueOnly ? 'đang quá hạn' : 'đã hoàn thành';
    return {
      mode: 'LOCAL',
      summary: `Hệ thống ghi nhận ${rel.length} công việc ${label}.`,
      tasks: rel.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 10),
      departmentSummaries: [],
      metrics: [
        { label: 'Số lượng', value: String(rel.length) },
        { label: 'Tổng việc đang mở', value: String(openTasks.length) },
      ],
      context: null,
    };
  }

  // Mặc định: Báo cáo Tổng quan Điều hành toàn diện
  const deptSummaries = getDepartmentSummaries(data.tasks, data.departments);
  return {
    mode: 'LOCAL',
    summary: `Tổng quan điều hành ngày ${formatDate(ctx?.asOfDate)}: ${ctx?.workforce?.totalActiveEmployees ?? data.employees.length} nhân sự hoạt động (${ctx?.workforce?.punchedInTodayCount ?? 0} đã check-in), ${openTasks.length} công việc đang mở (${openTasks.filter((t) => t.isOverdue).length} quá hạn, ${openTasks.filter((t) => t.status === 'BLOCKED').length} vướng mắc), ${ctx?.pendingApprovals?.total ?? 0} mục chờ duyệt, ${ctx?.recurringServices?.overdueCount ?? 0} dịch vụ quá hạn thanh toán.`,
    bulletLines: [
      `🎂 Sinh nhật trong tháng: ${ctx?.birthdaysThisMonth?.length ?? 0} nhân viên`,
      `📄 Hợp đồng sắp hết hạn (≤30 ngày): ${ctx?.expiringContracts?.length ?? 0} hợp đồng`,
      `💳 Dự chi dịch vụ cố định tháng: ${formatVnd(ctx?.recurringServices?.monthExpenseTotal)} (${ctx?.recurringServices?.dueSoonCount ?? 0} khoản sắp đến hạn)`,
      `🗓️ Nhân sự Part-time / Remote đi làm hôm nay: ${ctx?.todayPartTimeRemote?.length ?? 0} người`,
    ],
    tasks: openTasks.filter((t) => t.status === 'BLOCKED' || t.isOverdue).slice(0, 5),
    departmentSummaries: deptSummaries.slice(0, 6),
    metrics: [
      { label: 'Nhân sự', value: `${ctx?.workforce?.totalActiveEmployees ?? data.employees.length} NV` },
      { label: 'Việc quá hạn', value: String(openTasks.filter((t) => t.isOverdue).length) },
      { label: 'Chờ duyệt', value: String(ctx?.pendingApprovals?.total ?? 0) },
      { label: 'Dự chi DV tháng', value: formatVnd(ctx?.recurringServices?.monthExpenseTotal) },
    ],
    context: null,
  };
};

export const DirectorAssistantModal: React.FC<DirectorAssistantModalProps> = ({
  companies,
  selectedCompany,
  onClose,
}) => {
  const [data, setData] = useState<AssistantData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Chat state
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversationContext, setConversationContext] = useState<AssistantConversationContext | null>(null);
  const nextMessageId = useRef(1);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // AI BYOK State (100% browser localStorage ONLY - NEVER stored in DB)
  const [savedApiKey, setSavedApiKey] = useState<string>(() => localStorage.getItem(LS_AI_KEY) || '');
  const [savedAiConfig, setSavedAiConfig] = useState<StoredAiConfig | null>(() => {
    try {
      const raw = localStorage.getItem(LS_AI_CONFIG);
      return raw ? (JSON.parse(raw) as StoredAiConfig) : null;
    } catch {
      return null;
    }
  });
  const [useAiMode, setUseAiMode] = useState<boolean>(() => {
    const hasKey = Boolean(localStorage.getItem(LS_AI_KEY) && localStorage.getItem(LS_AI_CONFIG));
    const pref = localStorage.getItem(LS_AI_ENABLED);
    return hasKey && pref !== 'false';
  });

  // Key Settings panel
  const [showKeyPanel, setShowKeyPanel] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestFeedback, setKeyTestFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const selectedCompanyId = selectedCompany?.id;

  const fetchAssistantData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const targetCompanies = selectedCompanyId != null
        ? companies.filter((c) => c.id === selectedCompanyId)
        : companies;

      const [execCtx, ...perCompany] = await Promise.all([
        directorAssistantApi.getContext(selectedCompanyId).catch(() => null),
        ...targetCompanies.map(async (c) => {
          const [tasksRes, empRes, deptRes] = await Promise.all([
            api.get<TaskItem[]>('/hrm/tasks', { params: { companyId: c.id } }),
            api.get<Employee[]>('/employees', { params: { companyId: c.id } }),
            api.get<Department[]>('/departments', { params: { companyId: c.id } }),
          ]);
          return {
            tasks: Array.isArray(tasksRes.data) ? tasksRes.data : [],
            employees: Array.isArray(empRes.data) ? empRes.data : [],
            departments: Array.isArray(deptRes.data) ? deptRes.data : [],
          };
        }),
      ]);

      setData({
        tasks: perCompany.flatMap((x) => x.tasks),
        employees: perCompany.flatMap((x) => x.employees),
        departments: perCompany.flatMap((x) => x.departments),
        executiveContext: execCtx,
      });
    } catch (err: any) {
      setLoadError(err?.response?.data?.message || 'Không thể tải dữ liệu cho Trợ lý Giám đốc.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompanyId, companies]);

  useEffect(() => {
    void fetchAssistantData();
  }, [fetchAssistantData, reloadKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const handleTestAndSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setKeyTestFeedback({ type: 'error', text: 'Vui lòng dán API Key AI cần kiểm tra.' });
      return;
    }
    setTestingKey(true);
    setKeyTestFeedback(null);
    try {
      const res = await directorAssistantApi.testAiKey(trimmed);
      if (!res.success || !res.provider || !res.model) {
        setKeyTestFeedback({
          type: 'error',
          text: res.message || 'API Key không có model nào khả dụng.',
        });
        return;
      }

      const cfg: StoredAiConfig = {
        provider: res.provider,
        providerLabel: res.providerLabel || res.provider,
        model: res.model,
        verifiedAt: new Date().toISOString(),
      };
      // CHỈ lưu vào bộ nhớ cục bộ trình duyệt (localStorage), KHÔNG gửi lưu DB
      localStorage.setItem(LS_AI_KEY, trimmed);
      localStorage.setItem(LS_AI_CONFIG, JSON.stringify(cfg));
      localStorage.setItem(LS_AI_ENABLED, 'true');

      setSavedApiKey(trimmed);
      setSavedAiConfig(cfg);
      setUseAiMode(true);
      setKeyInput('');
      setKeyTestFeedback({
        type: 'success',
        text: `Kết nối thành công! Hệ thống tự động chọn ${cfg.providerLabel} — ${cfg.model} (${res.latencyMs ?? 0}ms).`,
      });
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        'Không tìm thấy model AI nào sử dụng được với API Key này. Vui lòng kiểm tra lại key hoặc hạn mức.';
      setKeyTestFeedback({ type: 'error', text: errMsg });
    } finally {
      setTestingKey(false);
    }
  };

  const handleRemoveApiKey = () => {
    localStorage.removeItem(LS_AI_KEY);
    localStorage.removeItem(LS_AI_CONFIG);
    localStorage.setItem(LS_AI_ENABLED, 'false');
    setSavedApiKey('');
    setSavedAiConfig(null);
    setUseAiMode(false);
    setKeyInput('');
    setKeyTestFeedback({ type: 'success', text: 'Đã xóa sạch API Key khỏi trình duyệt và chuyển về chế độ Mặc định.' });
  };

  const handleToggleMode = (aiEnabled: boolean) => {
    if (aiEnabled && (!savedApiKey || !savedAiConfig)) {
      setShowKeyPanel(true);
      setKeyTestFeedback({ type: 'error', text: 'Vui lòng nhập và kiểm tra API Key trước khi bật chế độ AI Agent.' });
      return;
    }
    setUseAiMode(aiEnabled);
    localStorage.setItem(LS_AI_ENABLED, aiEnabled ? 'true' : 'false');
  };

  const handleAsk = async (submittedQuestion: string) => {
    const trimmed = submittedQuestion.trim();
    if (!trimmed || !data || loading || sending) return;

    setQuestion('');

    if (useAiMode && savedApiKey && savedAiConfig) {
      setSending(true);
      try {
        const history = messages.slice(-6).flatMap((m) => [
          { role: 'user', content: m.question },
          { role: 'assistant', content: m.answer.summary },
        ]);
        const aiRes = await directorAssistantApi.chatWithAi(savedApiKey, {
          companyId: selectedCompanyId,
          message: trimmed,
          provider: savedAiConfig.provider,
          model: savedAiConfig.model,
          history,
        });

        // Nếu backend tự fallback sang model khác khả dụng, cập nhật lại config trên localStorage
        if (aiRes.provider && aiRes.model && (aiRes.model !== savedAiConfig.model || aiRes.provider !== savedAiConfig.provider)) {
          const updated: StoredAiConfig = {
            provider: aiRes.provider,
            providerLabel: aiRes.providerLabel || aiRes.provider,
            model: aiRes.model,
            verifiedAt: new Date().toISOString(),
          };
          localStorage.setItem(LS_AI_CONFIG, JSON.stringify(updated));
          setSavedAiConfig(updated);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: nextMessageId.current++,
            question: trimmed,
            answer: {
              mode: 'AI',
              aiMeta: {
                providerLabel: aiRes.providerLabel || savedAiConfig.providerLabel,
                model: aiRes.model || savedAiConfig.model,
              },
              summary: aiRes.reply,
              tasks: [],
              departmentSummaries: [],
              metrics: [],
              context: null,
            },
          },
        ]);
      } catch (err: any) {
        const msg = err?.response?.data?.message || 'AI Agent gặp lỗi phản hồi. Hệ thống đã chuyển sang trả lời nhanh bằng dữ liệu nội bộ.';
        const fallback = buildLocalAnswer(trimmed, data, undefined, undefined, conversationContext);
        setMessages((prev) => [
          ...prev,
          {
            id: nextMessageId.current++,
            question: trimmed,
            answer: {
              ...fallback,
              summary: `⚠️ ${msg}\n\n${fallback.summary}`,
            },
          },
        ]);
      } finally {
        setSending(false);
      }
      return;
    }

    // Chế độ Mặc định (Không dùng AI)
    const answer = buildLocalAnswer(trimmed, data, undefined, undefined, conversationContext);
    setConversationContext(answer.context);
    setMessages((prev) => [
      ...prev,
      { id: nextMessageId.current++, question: trimmed, answer },
    ]);
  };

  const handleEmployeePick = (messageId: number, empId: number) => {
    if (!data) return;
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    const answer = buildLocalAnswer(msg.question, data, empId, undefined, conversationContext);
    setConversationContext(answer.context);
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, answer } : m)));
  };

  const suggestedQuestions = [
    'Tổng quan tình hình hôm nay',
    'Dịch vụ / chi phí nào sắp đến hạn thanh toán?',
    'Hợp đồng nào sắp hết hạn?',
    'Tháng này có sinh nhật nhân viên nào?',
    'Việc nào đang quá hạn hoặc bị vướng?',
    'Đang có gì chờ Ban Giám Đốc duyệt?',
    'Hôm nay có ai làm Part-time / Remote?',
  ];

  return (
    <div className="admin-page-shell space-y-4">
      <div className="sb-section-card overflow-hidden flex flex-col" style={{ minHeight: 'calc(100vh - 140px)', maxHeight: 'calc(100vh - 110px)' }}>
        {/* HEADER */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-blue-50/80 to-white px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white border border-blue-100 text-[#0056B3] flex items-center justify-center shadow-xs shrink-0">
              <Bot className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900">Trợ Lý Cá Nhân Giám Đốc</h1>
                {useAiMode && savedAiConfig ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Sparkles size={12} />
                    AI Agent: {savedAiConfig.providerLabel} · {savedAiConfig.model}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    <Cpu size={12} />
                    Chế độ Mặc định (Nội bộ · Không dùng AI)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Phạm vi dữ liệu: <strong>{selectedCompany ? selectedCompany.name : 'Tất cả Hội sở'}</strong> · Tra cứu trực tiếp công việc, nhân sự, sinh nhật, hợp đồng & chi phí cố định.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Dual Mode Switcher */}
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => handleToggleMode(false)}
                className={`px-2.5 py-1.5 rounded-md font-bold transition ${
                  !useAiMode ? 'bg-white text-[#0056B3] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mặc định (Non-AI)
              </button>
              <button
                type="button"
                onClick={() => handleToggleMode(true)}
                className={`px-2.5 py-1.5 rounded-md font-bold transition inline-flex items-center gap-1 ${
                  useAiMode ? 'bg-[#0056B3] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles size={12} />
                AI Agent
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setShowKeyPanel((v) => !v); setKeyTestFeedback(null); }}
              className={`btn btn-sm ${savedApiKey ? 'btn-secondary' : 'btn-primary'}`}
              style={{ height: '34px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <KeyRound size={14} />
              <span>{savedApiKey ? 'Đổi / Xóa API Key' : 'Nhúng API Key AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              title="Làm mới dữ liệu hệ thống"
              className="btn btn-secondary btn-sm"
              style={{ height: '34px', width: '34px', padding: 0 }}
            >
              <RotateCcw size={14} className={loading ? 'animate-spin' : ''} />
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Quay lại Dashboard"
              className="btn btn-secondary btn-sm"
              style={{ height: '34px', width: '34px', padding: 0 }}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        {/* BYOK API KEY PANEL (ONLY 1 INPUT, AUTO-DETECT & AUTO-TEST MODEL, BROWSER STORAGE ONLY) */}
        {showKeyPanel && (
          <div className="border-b border-blue-200 bg-blue-50/50 px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-[#0056B3] flex items-center gap-1.5">
                  <ShieldCheck size={15} />
                  Cấu hình API Key AI cá nhân (Chỉ lưu trên trình duyệt — Không lưu Database)
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Chỉ cần dán API Key (Google Gemini, OpenAI, Anthropic Claude, Groq, OpenRouter hoặc DeepSeek). Hệ thống sẽ <strong>tự động nhận diện và dò model khả dụng tốt nhất</strong>, báo lỗi ngay nếu key không dùng được model nào.
                </p>
              </div>
              {savedApiKey && (
                <button
                  type="button"
                  onClick={handleRemoveApiKey}
                  className="btn btn-secondary btn-sm text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 size={13} />
                  <span>Xóa API Key khỏi trình duyệt</span>
                </button>
              )}
            </div>

            <form onSubmit={handleTestAndSaveApiKey} className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[260px]">
                <input
                  type={showKeyText ? 'text' : 'password'}
                  className="form-control w-full pr-10"
                  placeholder={savedApiKey ? 'Nhập API Key mới để thay thế key hiện tại...' : 'Dán API Key AI của anh vào đây (VD: AIza..., sk-..., sk-ant-..., gsk_...)'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyText((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hiện/ẩn API Key"
                >
                  {showKeyText ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button
                type="submit"
                disabled={testingKey || !keyInput.trim()}
                className="btn btn-primary btn-sm shrink-0"
                style={{ height: '38px', padding: '0 16px' }}
              >
                {testingKey ? (
                  <>
                    <LoaderCircle size={14} className="animate-spin" />
                    <span>Đang tự dò model phù hợp...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Kiểm tra & Kích hoạt</span>
                  </>
                )}
              </button>
            </form>

            {keyTestFeedback && (
              <div
                className={`p-3 rounded-lg border text-xs font-semibold flex items-start gap-2 ${
                  keyTestFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {keyTestFeedback.type === 'success' ? (
                  <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                )}
                <span>{keyTestFeedback.text}</span>
              </div>
            )}
          </div>
        )}

        {/* CHAT MESSAGES AREA */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loading ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
              <LoaderCircle className="w-8 h-8 animate-spin text-[#0056B3]" />
              <p className="text-sm font-semibold text-slate-700">Đang đồng bộ dữ liệu điều hành trực tiếp...</p>
            </div>
          ) : loadError ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
              <CircleAlert className="w-9 h-9 text-rose-600" />
              <p className="max-w-md text-sm font-semibold text-slate-800">{loadError}</p>
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary btn-sm">
                <RotateCcw size={14} /> Thử tải lại
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/30 p-6 sm:p-8 text-center max-w-3xl mx-auto my-4">
              <MessageCircle className="mx-auto w-9 h-9 text-[#0056B3]" />
              <h2 className="mt-3 text-base font-extrabold text-slate-900">
                {useAiMode && savedAiConfig
                  ? `AI Agent (${savedAiConfig.providerLabel} · ${savedAiConfig.model}) đã sẵn sàng!`
                  : 'Trợ lý Giám đốc (Chế độ mặc định) đã sẵn sàng!'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 max-w-xl mx-auto leading-relaxed">
                {useAiMode
                  ? 'Anh có thể đặt câu hỏi tự nhiên, yêu cầu phân tích sâu, tổng hợp báo cáo hoặc đề xuất hành động dựa trên dữ liệu trực tiếp của doanh nghiệp.'
                  : 'Không cần API Key AI — anh vẫn có thể tra cứu tức thì công việc, tiến độ nhân viên, sinh nhật tháng, hợp đồng hết hạn và dịch vụ sắp tới hạn thanh toán.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleAsk(q)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#0056B3] hover:bg-blue-50 hover:text-[#0056B3] transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5 max-w-4xl mx-auto">
              {messages.map((m) => (
                <article key={m.id} className="space-y-3">
                  {/* User Bubble */}
                  <div className="ml-auto flex max-w-[85%] items-start justify-end gap-2">
                    <div className="rounded-xl bg-[#0056B3] px-4 py-2.5 text-sm font-medium text-white whitespace-pre-wrap">
                      {m.question}
                    </div>
                    <UserRound className="mt-2 w-4 h-4 shrink-0 text-slate-400" />
                  </div>

                  {/* Assistant Bubble */}
                  <div className="mr-auto max-w-[94%] rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Bot className="mt-0.5 w-4 h-4 shrink-0 text-[#0056B3]" />
                      <div className="min-w-0 flex-1 space-y-2">
                        {m.answer.mode === 'AI' && m.answer.aiMeta && (
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                            ✨ Phản hồi bởi {m.answer.aiMeta.providerLabel} ({m.answer.aiMeta.model})
                          </div>
                        )}
                        <div className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap font-medium">
                          {m.answer.summary}
                        </div>

                        {m.answer.bulletLines && m.answer.bulletLines.length > 0 && (
                          <ul className="space-y-1.5 text-xs text-slate-700 bg-white rounded-lg border border-slate-200 p-3">
                            {m.answer.bulletLines.map((line, i) => (
                              <li key={i} className="leading-relaxed">{line}</li>
                            ))}
                          </ul>
                        )}

                        {m.answer.employeeOptions && m.answer.employeeOptions.length > 0 && (
                          <select
                            value=""
                            onChange={(e) => handleEmployeePick(m.id, Number(e.target.value))}
                            className="form-control text-xs"
                          >
                            <option value="" disabled>Chọn nhân viên cần tra cứu...</option>
                            {m.answer.employeeOptions.map((e) => (
                              <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                            ))}
                          </select>
                        )}

                        {m.answer.metrics.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {m.answer.metrics.map((mt) => (
                              <div key={mt.label} className="rounded-lg border border-slate-200 bg-white p-2.5">
                                <div className="text-[10px] font-bold uppercase text-slate-500">{mt.label}</div>
                                <div className="mt-0.5 text-sm font-extrabold text-slate-900">{mt.value}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.answer.departmentSummaries.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-extrabold text-slate-700">Tiến độ công việc theo phòng ban</div>
                            {m.answer.departmentSummaries.map((d) => (
                              <div key={d.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                                <span className="font-bold text-slate-800">{d.name}</span>
                                <span className="text-slate-600">
                                  {d.activeTasks} việc · TB {d.averageProgress}% · {d.blockedTasks} vướng · {d.overdueTasks} trễ
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.answer.tasks.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-extrabold text-slate-700">Công việc liên quan</div>
                            {m.answer.tasks.map((t) => (
                              <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-extrabold text-slate-900">{t.title}</span>
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056B3] font-bold shrink-0 text-[10px]">
                                    {getStatusLabel(t.status)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                                  <span>{t.assigneeName || 'Chưa rõ'}</span>
                                  <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> Hạn {formatDate(t.dueDate)}</span>
                                  <span>Tiến độ {t.progressPercent}%</span>
                                  {t.isOverdue && <span className="text-rose-600 font-bold inline-flex items-center gap-1"><Clock3 size={12} /> Quá hạn</span>}
                                </div>
                                {t.blockerReason && (
                                  <div className="text-[11px] text-rose-700 bg-rose-50 px-2 py-1 rounded">Vướng mắc: {t.blockerReason}</div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              ))}

              {sending && (
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0056B3] px-2">
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>AI Agent đang phân tích dữ liệu doanh nghiệp và soạn câu trả lời...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* INPUT BAR */}
        {!loading && !loadError && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            {messages.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {suggestedQuestions.slice(0, 5).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleAsk(q)}
                    className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-[#0056B3] transition"
                  >
                    {q}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => { setMessages([]); setConversationContext(null); }}
                  className="ml-auto shrink-0 text-[11px] font-bold text-slate-500 hover:text-rose-600 px-2"
                >
                  Xóa đoạn chat
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk(question);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                className="form-control flex-1"
                style={{ height: '42px', fontSize: '13.5px' }}
                placeholder={
                  useAiMode && savedAiConfig
                    ? `Hỏi AI Agent (${savedAiConfig.model}) bất kỳ câu hỏi phân tích điều hành nào...`
                    : 'Hỏi về tiến độ công việc, sinh nhật tháng, dịch vụ sắp tới hạn, hợp đồng hết hạn...'
                }
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={sending}
              />
              <button
                type="submit"
                disabled={!question.trim() || sending}
                className="btn btn-primary shrink-0"
                style={{ height: '42px', padding: '0 18px' }}
              >
                <Send size={15} />
                <span className="hidden sm:inline">{useAiMode ? 'Hỏi AI' : 'Gửi câu hỏi'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
