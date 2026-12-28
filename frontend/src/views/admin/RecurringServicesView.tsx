import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  FilePlus2,
  Globe,
  HardDrive,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { recurringServicesApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { EmptyState, Skeleton } from '../../components/ui/DesignPrimitives';
import type {
  FormPrefillDraft,
  RecurringBillingCycle,
  RecurringServiceCalendarEvent,
  RecurringServiceCategory,
  RecurringServiceEntryType,
  RecurringServiceItem,
  RecurringServicePaymentLog,
  RecurringServiceStatus,
} from '../../types';

interface RecurringServicesViewProps {
  onNavigate?: (view: string) => void;
  onBack?: () => void;
}

const CATEGORY_META: Record<RecurringServiceCategory, { label: string; icon: React.ComponentType<any>; color: string; bg: string }> = {
  HOSTING_SERVER: { label: 'Hosting & Server', icon: Server, color: '#0369a1', bg: '#e0f2fe' },
  DOMAIN_SSL: { label: 'Tên miền & SSL', icon: Globe, color: '#4338ca', bg: '#e0e7ff' },
  INTERNET_TELECOM: { label: 'Internet & SIM / Viễn thông', icon: Wifi, color: '#047857', bg: '#d1fae5' },
  SOFTWARE_SAAS: { label: 'Phần mềm / SaaS', icon: HardDrive, color: '#7c3aed', bg: '#ede9fe' },
  OFFICE_UTILITY: { label: 'Điện, Nước & Tiện ích VP', icon: Zap, color: '#b45309', bg: '#fef3c7' },
  RENTAL: { label: 'Thuê mặt bằng / Thiết bị', icon: Shield, color: '#be185d', bg: '#fce7f3' },
  OTHER: { label: 'Khoản cố định khác', icon: CreditCard, color: '#475569', bg: '#f1f5f9' },
};

const CYCLE_LABELS: Record<RecurringBillingCycle, string> = {
  MONTHLY: 'Hàng tháng',
  QUARTERLY: 'Hàng quý (3 tháng)',
  SEMI_ANNUAL: '6 tháng / lần',
  YEARLY: 'Hàng năm',
  ONE_TIME: 'Thanh toán 1 lần',
};

const FORM_QUICK_OPTIONS = [
  { code: 'DNTT', label: 'Phiếu Đề Nghị Thanh Toán (DNTT)' },
  { code: 'DNMH', label: 'Phiếu Đề Nghị Mua Hàng (DNMH)' },
  { code: 'DNTU', label: 'Phiếu Đề Nghị Tạm Ứng (DNTU)' },
];

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const formatVnd = (n: number) => `${Math.round(n || 0).toLocaleString('vi-VN')} đ`;
const formatDateVi = (iso?: string | null) => {
  if (!iso) return '—';
  const s = iso.slice(0, 10);
  const [y, m, d] = s.split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

export const RecurringServicesView: React.FC<RecurringServicesViewProps> = ({ onNavigate }) => {
  const { user, selectedCompany, companies } = useAuth();
  const toast = useToast();

  const today = useMemo(() => new Date(), []);
  const todayIso = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [loading, setLoading] = useState(false);
  const [canViewAll, setCanViewAll] = useState(false);
  const [items, setItems] = useState<RecurringServiceItem[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    activeCount: 0,
    overdueCount: 0,
    dueSoonCount: 0,
    monthExpenseTotal: 0,
    monthIncomeTotal: 0,
  });

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [entryTypeFilter, setEntryTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');

  // Calendar state
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth() + 1);
  const [calEvents, setCalEvents] = useState<RecurringServiceCalendarEvent[]>([]);
  const [calOverdueCarryOver, setCalOverdueCarryOver] = useState<any[]>([]);
  const [calTotals, setCalTotals] = useState({ expense: 0, income: 0 });
  const [loadingCal, setLoadingCal] = useState(false);

  // Assignable employees
  const [assignableEmps, setAssignableEmps] = useState<Array<{
    id: number;
    employeeCode: string;
    fullName: string;
    departmentId?: number | null;
    departmentName?: string | null;
    positionTitle?: string | null;
    isDepartmentManager: boolean;
  }>>([]);
  const [currentEmpId, setCurrentEmpId] = useState<number | null>(null);
  const [deptManagerIds, setDeptManagerIds] = useState<number[]>([]);

  // Detail modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailService, setDetailService] = useState<RecurringServiceItem | null>(null);
  const [detailLogs, setDetailLogs] = useState<RecurringServicePaymentLog[]>([]);
  const [markingPaid, setMarkingPaid] = useState(false);

  // Create / Edit modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState({
    companyId: selectedCompany?.id || companies[0]?.id || 1,
    name: '',
    entryType: 'EXPENSE' as RecurringServiceEntryType,
    category: 'HOSTING_SERVER' as RecurringServiceCategory,
    providerName: '',
    providerContact: '',
    accountIdentifier: '',
    amount: '',
    billingCycle: 'MONTHLY' as RecurringBillingCycle,
    nextDueDate: todayIso,
    reminderDaysBefore: 7,
    autoRenew: false,
    status: 'ACTIVE' as RecurringServiceStatus,
    recommendedFormCode: 'DNTT',
    notes: '',
    ownerEmployeeId: '' as string | number,
    managerEmployeeIds: [] as number[],
  });

  const effectiveCompanyId = selectedCompany?.id || companies[0]?.id;

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const data = await recurringServicesApi.getAll({
        companyId: selectedCompany?.id,
        category: categoryFilter || undefined,
        entryType: entryTypeFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      setCanViewAll(Boolean(data.canViewAll));
      setSummary(data.summary);
      setItems(data.items || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải danh sách dịch vụ & khoản cố định.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?.id, categoryFilter, entryTypeFilter, statusFilter, search, toast]);

  const loadCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const data = await recurringServicesApi.getCalendar({
        companyId: selectedCompany?.id,
        month: calMonth,
        year: calYear,
      });
      setCalEvents(data.events || []);
      setCalOverdueCarryOver(data.overdueCarryOver || []);
      setCalTotals({ expense: data.totalMonthExpense || 0, income: data.totalMonthIncome || 0 });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải lịch thanh toán tháng.');
    } finally {
      setLoadingCal(false);
    }
  }, [selectedCompany?.id, calMonth, calYear, toast]);

  const loadAssignableEmployees = useCallback(async (cid?: number) => {
    try {
      const data = await recurringServicesApi.getAssignableEmployees(cid);
      setAssignableEmps(data.employees || []);
      setCurrentEmpId(data.currentEmployeeId ?? null);
      setDeptManagerIds(data.departmentManagerIds || []);
      setCanViewAll(Boolean(data.canViewAll));
    } catch {
      setAssignableEmps([]);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (viewMode === 'calendar') void loadCalendar();
  }, [viewMode, loadCalendar]);

  useEffect(() => {
    void loadAssignableEmployees(effectiveCompanyId);
  }, [loadAssignableEmployees, effectiveCompanyId]);

  // Support deep-link open from Dashboard Calendar
  useEffect(() => {
    const preOpenId = sessionStorage.getItem('spb_open_recurring_service_id');
    if (preOpenId) {
      sessionStorage.removeItem('spb_open_recurring_service_id');
      const numId = Number(preOpenId);
      if (numId > 0) void openDetailModal(numId);
    }
  }, []);

  const openDetailModal = async (serviceId: number) => {
    setDetailLoading(true);
    try {
      const res = await recurringServicesApi.getById(serviceId);
      setDetailService(res.service);
      setDetailLogs(res.paymentLogs || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể mở chi tiết khoản dịch vụ.');
    } finally {
      setDetailLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    const defaultCid = selectedCompany?.id || companies[0]?.id || 1;
    setFormState({
      companyId: defaultCid,
      name: '',
      entryType: 'EXPENSE',
      category: 'HOSTING_SERVER',
      providerName: '',
      providerContact: '',
      accountIdentifier: '',
      amount: '',
      billingCycle: 'MONTHLY',
      nextDueDate: todayIso,
      reminderDaysBefore: 7,
      autoRenew: false,
      status: 'ACTIVE',
      recommendedFormCode: 'DNTT',
      notes: '',
      ownerEmployeeId: !canViewAll && currentEmpId ? currentEmpId : '',
      managerEmployeeIds: currentEmpId ? [currentEmpId] : [],
    });
    setShowFormModal(true);
  };

  const openEditModal = (item: RecurringServiceItem) => {
    setEditingId(item.id);
    setFormState({
      companyId: item.companyId,
      name: item.name,
      entryType: item.entryType,
      category: item.category,
      providerName: item.providerName || '',
      providerContact: item.providerContact || '',
      accountIdentifier: item.accountIdentifier || '',
      amount: String(item.amount || 0),
      billingCycle: item.billingCycle,
      nextDueDate: item.nextDueDate.slice(0, 10),
      reminderDaysBefore: item.reminderDaysBefore ?? 7,
      autoRenew: Boolean(item.autoRenew),
      status: item.status,
      recommendedFormCode: item.recommendedFormCode || 'DNTT',
      notes: item.notes || '',
      ownerEmployeeId: item.ownerEmployeeId ?? '',
      managerEmployeeIds: item.managerEmployeeIds || [],
    });
    setShowFormModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim()) {
      toast.error('Vui lòng nhập tên dịch vụ hoặc khoản cố định.');
      return;
    }
    const parsedAmount = Number(String(formState.amount).replace(/,/g, '')) || 0;
    if (parsedAmount < 0) {
      toast.error('Số tiền không hợp lệ.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        companyId: Number(formState.companyId),
        name: formState.name.trim(),
        entryType: formState.entryType,
        category: formState.category,
        providerName: formState.providerName.trim() || null,
        providerContact: formState.providerContact.trim() || null,
        accountIdentifier: formState.accountIdentifier.trim() || null,
        amount: parsedAmount,
        billingCycle: formState.billingCycle,
        nextDueDate: formState.nextDueDate,
        dueDay: Number(formState.nextDueDate.slice(8, 10)) || 1,
        reminderDaysBefore: Number(formState.reminderDaysBefore) || 7,
        autoRenew: formState.autoRenew,
        status: formState.status,
        recommendedFormCode: formState.recommendedFormCode,
        notes: formState.notes.trim() || null,
        ownerEmployeeId: formState.ownerEmployeeId ? Number(formState.ownerEmployeeId) : null,
        managerEmployeeIds: formState.managerEmployeeIds,
      };

      if (editingId) {
        const res = await recurringServicesApi.update(editingId, payload);
        toast.success(res.message);
      } else {
        const res = await recurringServicesApi.create(payload);
        toast.success(res.message);
      }
      setShowFormModal(false);
      await loadList();
      if (viewMode === 'calendar') await loadCalendar();
      if (detailService && editingId === detailService.id) {
        await openDetailModal(editingId);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể lưu khoản dịch vụ.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: RecurringServiceItem) => {
    if (!window.confirm(`Xóa khoản "${item.name}" (${item.serviceCode})?`)) return;
    try {
      const res = await recurringServicesApi.remove(item.id);
      toast.success(res.message);
      if (detailService?.id === item.id) setDetailService(null);
      await loadList();
      if (viewMode === 'calendar') await loadCalendar();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xóa khoản dịch vụ.');
    }
  };

  const handleMarkPaid = async (svc: RecurringServiceItem) => {
    setMarkingPaid(true);
    try {
      const res = await recurringServicesApi.markPaid(svc.id, {
        paidDate: todayIso,
        amount: svc.amount,
        advanceCycle: true,
        note: `Xác nhận thanh toán kỳ hạn ${formatDateVi(svc.nextDueDate)}`,
      });
      toast.success(res.message);
      await loadList();
      if (viewMode === 'calendar') await loadCalendar();
      await openDetailModal(svc.id);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể ghi nhận thanh toán.');
    } finally {
      setMarkingPaid(false);
    }
  };

  const handleQuickCreateForm = (svc: RecurringServiceItem, templateCode: string) => {
    const labelMap: Record<string, string> = {
      DNTT: 'Đề nghị thanh toán',
      DNMH: 'Đề nghị mua hàng / gia hạn',
      DNTU: 'Đề nghị tạm ứng thanh toán',
    };
    const draft: FormPrefillDraft = {
      templateCode,
      title: `${labelMap[templateCode] || 'Đề nghị thanh toán'}: ${svc.name} (kỳ ${formatDateVi(svc.nextDueDate)})`,
      recurringServiceId: svc.id,
      recurringServiceName: svc.name,
      recurringServiceCode: svc.serviceCode,
      amount: svc.amount,
      providerName: svc.providerName,
      dueDate: svc.nextDueDate.slice(0, 10),
      notes: [
        svc.providerName ? `Nhà cung cấp: ${svc.providerName}` : '',
        svc.accountIdentifier ? `Mã HĐ / Tài khoản: ${svc.accountIdentifier}` : '',
        svc.notes || '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
    sessionStorage.setItem('spb_form_prefill', JSON.stringify(draft));
    toast.info(`Đang mở mẫu ${templateCode} đã điền sẵn thông tin "${svc.name}"...`);
    if (onNavigate) {
      onNavigate('ess-forms');
    } else {
      window.location.hash = '#/ess-forms';
    }
  };

  const toggleCoManager = (empId: number) => {
    setFormState((prev) => {
      const exists = prev.managerEmployeeIds.includes(empId);
      return {
        ...prev,
        managerEmployeeIds: exists
          ? prev.managerEmployeeIds.filter((id) => id !== empId)
          : [...prev.managerEmployeeIds, empId],
      };
    });
  };

  const handleAddDepartmentHeads = () => {
    if (deptManagerIds.length === 0) {
      toast.info('Chưa xác định được Trưởng phòng trong sơ đồ chức danh phòng ban của bạn.');
      return;
    }
    setFormState((prev) => ({
      ...prev,
      managerEmployeeIds: Array.from(new Set([...prev.managerEmployeeIds, ...deptManagerIds])),
    }));
    toast.success('Đã thêm Trưởng phòng vào danh sách cùng quản lý.');
  };

  const calendarCells = useMemo(() => {
    const first = new Date(calYear, calMonth - 1, 1);
    const totalDays = new Date(calYear, calMonth, 0).getDate();
    let startDow = first.getDay();
    if (startDow === 0) startDow = 7;

    const byDate: Record<string, RecurringServiceCalendarEvent[]> = {};
    calEvents.forEach((ev) => {
      if (!byDate[ev.date]) byDate[ev.date] = [];
      byDate[ev.date].push(ev);
    });

    const cells: Array<{ day: number; dateKey: string; events: RecurringServiceCalendarEvent[] } | null> = [];
    for (let i = 1; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${calYear}-${pad2(calMonth)}-${pad2(d)}`;
      cells.push({ day: d, dateKey, events: byDate[dateKey] || [] });
    }
    return cells;
  }, [calYear, calMonth, calEvents]);

  const columns: DataTableColumn<RecurringServiceItem>[] = [
    {
      key: 'name',
      header: 'Dịch vụ / Khoản mục',
      render: (item) => {
        const cMeta = CATEGORY_META[item.category] || CATEGORY_META.OTHER;
        const Icon = cMeta.icon;
        return (
          <div className="flex items-start gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: cMeta.bg, color: cMeta.color }}
            >
              <Icon size={15} />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                <span>{item.name}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                  {item.serviceCode}
                </span>
                {item.entryType === 'INCOME' && (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    KHOẢN THU
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {cMeta.label}
                {item.providerName ? ` · NCC: ${item.providerName}` : ''}
                {item.accountIdentifier ? ` · ${item.accountIdentifier}` : ''}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'amount',
      header: 'Số tiền & Chu kỳ',
      nowrap: true,
      render: (item) => (
        <div>
          <div className={`font-extrabold tabular-nums text-sm ${item.entryType === 'INCOME' ? 'text-emerald-700' : 'text-slate-900'}`}>
            {item.entryType === 'INCOME' ? '+' : ''}{formatVnd(item.amount)}
          </div>
          <div className="text-[11px] text-slate-500">{CYCLE_LABELS[item.billingCycle] || item.billingCycle}</div>
        </div>
      ),
    },
    {
      key: 'nextDueDate',
      header: 'Hạn tiếp theo',
      nowrap: true,
      render: (item) => (
        <div>
          <div className="font-bold text-slate-800 text-xs">{formatDateVi(item.nextDueDate)}</div>
          {item.status === 'ACTIVE' && (
            <div className="mt-0.5">
              {item.urgencyState === 'OVERDUE' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                  Quá hạn {Math.abs(item.daysUntilDue)} ngày
                </span>
              ) : item.urgencyState === 'DUE_SOON' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                  {item.daysUntilDue === 0 ? 'Đến hạn hôm nay' : `Còn ${item.daysUntilDue} ngày`}
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">Còn {item.daysUntilDue} ngày</span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'managers',
      header: 'Người quản lý',
      render: (item) => (
        <div className="flex flex-wrap gap-1">
          {item.managers.length > 0 ? (
            item.managers.slice(0, 3).map((m) => (
              <span
                key={m.employeeId}
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${m.managerRole === 'PRIMARY'
                  ? 'bg-blue-50 text-[#0056B3] border-blue-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
              >
                {m.fullName}
              </span>
            ))
          ) : (
            <span className="text-xs text-slate-400">{item.ownerName || 'Chưa gán'}</span>
          )}
          {item.managers.length > 3 && (
            <span className="text-[11px] font-bold text-slate-500">+{item.managers.length - 3}</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      render: (item) => (
        <TableActionButtons
          onEdit={() => openEditModal(item)}
          onDelete={() => void handleDelete(item)}
          extraActions={[
            {
              key: 'view',
              label: 'Chi tiết & Tạo biểu mẫu',
              icon: <Eye size={14} />,
              variant: 'primary',
              onClick: () => void openDetailModal(item.id),
            },
            {
              key: 'quick-form',
              label: `Tạo nhanh ${item.recommendedFormCode}`,
              icon: <FilePlus2 size={14} />,
              onClick: () => handleQuickCreateForm(item, item.recommendedFormCode || 'DNTT'),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="admin-page-shell space-y-5">
      <PageHeader
        className="admin-page-header"
        icon={CreditCard}
        title="Dịch Vụ Đăng Ký & Khoản Phát Sinh Cố Định"
        subtitle={
          canViewAll
            ? 'Theo dõi toàn bộ dịch vụ bên ngoài (Hosting, Server, Internet, SIM, SaaS...), gán nhân sự phụ trách và tạo nhanh phiếu trình ký'
            : 'Theo dõi các khoản dịch vụ & chi phí định kỳ bạn tạo hoặc được giao quản lý; hỗ trợ thêm Trưởng phòng / đồng nghiệp cùng quản lý'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setViewMode('list')}
                style={{ height: '32px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <List size={14} />
                <span>Danh sách</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'calendar' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setViewMode('calendar')}
                style={{ height: '32px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <LayoutGrid size={14} />
                <span>Lịch tháng</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={openCreateModal}
              style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={15} />
              <span>Thêm dịch vụ</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => (viewMode === 'list' ? void loadList() : void loadCalendar())}
              disabled={loading || loadingCal}
              style={{ height: '36px', width: '36px', padding: 0 }}
              title="Làm mới"
            >
              <RefreshCw size={14} className={loading || loadingCal ? 'animate-spin' : ''} />
            </button>
          </div>
        }
      />

      {/* 4 KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-4">
        <div className="sb-section-card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Dự chi cố định tháng này</div>
          <div className="mt-1 text-2xl font-black text-[#0056B3] tabular-nums">
            {formatVnd(viewMode === 'calendar' ? calTotals.expense : summary.monthExpenseTotal)}
          </div>
          {(viewMode === 'calendar' ? calTotals.income : summary.monthIncomeTotal) > 0 && (
            <div className="mt-1 text-xs text-emerald-700 font-semibold">
              Khoản thu tháng: +{formatVnd(viewMode === 'calendar' ? calTotals.income : summary.monthIncomeTotal)}
            </div>
          )}
        </div>

        <div className={`sb-section-card p-4 ${summary.overdueCount > 0 ? 'border-rose-300 bg-rose-50/40' : ''}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
            <AlertTriangle size={14} />
            Đã quá hạn thanh toán
          </div>
          <div className="mt-1 text-2xl font-black text-rose-700 tabular-nums">
            {summary.overdueCount} <span className="text-xs font-semibold text-slate-500">khoản</span>
          </div>
        </div>

        <div className={`sb-section-card p-4 ${summary.dueSoonCount > 0 ? 'border-amber-300 bg-amber-50/40' : ''}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
            <Clock size={14} />
            Sắp đến hạn (≤ 7 ngày)
          </div>
          <div className="mt-1 text-2xl font-black text-amber-700 tabular-nums">
            {summary.dueSoonCount} <span className="text-xs font-semibold text-slate-500">khoản</span>
          </div>
        </div>

        <div className="sb-section-card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-emerald-600" />
            Đang theo dõi hiệu lực
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900 tabular-nums">
            {summary.activeCount} <span className="text-xs font-semibold text-slate-500">/ {summary.totalCount} mục</span>
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: LIST VIEW */}
      {viewMode === 'list' ? (
        <div className="sb-section-card overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={14} className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                className="form-control w-full"
                style={{ paddingLeft: '32px', height: '36px', fontSize: '13px' }}
                placeholder="Tìm theo tên dịch vụ, mã DV, nhà cung cấp, số thuê bao..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-control"
              style={{ height: '36px', width: 'auto', minWidth: '180px', fontSize: '13px' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">Tất cả danh mục</option>
              {Object.entries(CATEGORY_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>

            <select
              className="form-control"
              style={{ height: '36px', width: 'auto', minWidth: '155px', fontSize: '13px' }}
              value={entryTypeFilter}
              onChange={(e) => setEntryTypeFilter(e.target.value)}
            >
              <option value="">Tất cả Thu / Chi</option>
              <option value="EXPENSE">Khoản Chi</option>
              <option value="INCOME">Khoản Thu</option>
            </select>

            <select
              className="form-control"
              style={{ height: '36px', width: 'auto', minWidth: '155px', fontSize: '13px' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ACTIVE">Đang hiệu lực</option>
              <option value="">Mọi trạng thái</option>
              <option value="PAUSED">Tạm dừng</option>
              <option value="COMPLETED">Đã hoàn tất</option>
              <option value="CANCELLED">Đã hủy</option>
            </select>
          </div>

          <DataTable
            flat
            compact
            loading={loading}
            data={items}
            columns={columns}
            rowKey={(x) => x.id}
            defaultPageSize={12}
            itemLabel="khoản dịch vụ"
            emptyMessage="Chưa có khoản dịch vụ hoặc chi phí cố định nào trong phạm vi quản lý của bạn."
          />
        </div>
      ) : (
        /* VIEW MODE 2: CALENDAR VIEW */
        <div className="space-y-4">
          <div className="sb-section-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (calMonth === 1) { setCalMonth(12); setCalYear((y) => y - 1); }
                  else setCalMonth((m) => m - 1);
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-extrabold text-slate-900 min-w-[140px] text-center">
                Lịch Chi Tháng {pad2(calMonth)} / {calYear}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (calMonth === 12) { setCalMonth(1); setCalYear((y) => y + 1); }
                  else setCalMonth((m) => m + 1);
                }}
              >
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setCalYear(today.getFullYear()); setCalMonth(today.getMonth() + 1); }}
              >
                Tháng này
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#0056B3] border border-blue-200">
                Tổng cần chi tháng {pad2(calMonth)}: {formatVnd(calTotals.expense)} ({calEvents.length} khoản)
              </span>
            </div>
          </div>

          {calOverdueCarryOver.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2">
              <div className="text-xs font-extrabold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle size={15} />
                Các khoản đã quá hạn từ kỳ trước chưa đánh dấu thanh toán ({calOverdueCarryOver.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {calOverdueCarryOver.map((ov) => (
                  <button
                    key={ov.serviceId}
                    type="button"
                    onClick={() => void openDetailModal(ov.serviceId)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-bold text-rose-800 hover:bg-rose-100 transition"
                  >
                    {ov.name} · {formatVnd(ov.amount)} (trễ {ov.daysOverdue} ngày)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="sb-section-card overflow-hidden">
            {loadingCal ? (
              <div className="p-5 grid grid-cols-7 gap-2">
                {Array.from({ length: 28 }).map((_, i) => <Skeleton key={i} height="92px" />)}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[780px]">
                  <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
                    {WEEKDAYS.map((wd, idx) => (
                      <div key={wd} className={`py-2.5 text-center text-xs font-extrabold uppercase ${idx === 6 ? 'text-rose-600' : 'text-slate-600'}`}>
                        {wd}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 border-b border-slate-200">
                    {calendarCells.map((cell, idx) => {
                      if (!cell) return <div key={`empty-${idx}`} className="min-h-[118px] bg-slate-50/60" />;
                      const isToday = cell.dateKey === todayIso;
                      const dayTotal = cell.events.filter((e) => e.entryType !== 'INCOME').reduce((s, e) => s + e.amount, 0);
                      return (
                        <div
                          key={cell.dateKey}
                          className={`min-h-[118px] p-2 flex flex-col gap-1.5 ${isToday ? 'bg-blue-50/40 ring-1 ring-inset ring-[#0056B3]/40' : 'bg-white'}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-extrabold ${isToday ? 'bg-[#0056B3] text-white' : 'text-slate-700'}`}>
                              {cell.day}
                            </span>
                            {dayTotal > 0 && (
                              <span className="text-[10px] font-extrabold text-[#0056B3] bg-blue-50 px-1.5 py-0.5 rounded">
                                {Math.round(dayTotal / 1000).toLocaleString('vi-VN')}k
                              </span>
                            )}
                          </div>
                          <div className="space-y-1 flex-1">
                            {cell.events.map((ev) => {
                              const isOver = ev.urgencyState === 'OVERDUE';
                              const isSoon = ev.urgencyState === 'DUE_SOON';
                              const isInc = ev.entryType === 'INCOME';
                              return (
                                <button
                                  key={`${ev.serviceId}-${ev.date}`}
                                  type="button"
                                  onClick={() => void openDetailModal(ev.serviceId)}
                                  className={`w-full text-left px-2 py-1 rounded-md border text-[11px] transition hover:shadow-xs ${isInc
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : isOver
                                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                                      : isSoon
                                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                    }`}
                                  title={`${ev.name} — ${formatVnd(ev.amount)}`}
                                >
                                  <div className="font-bold truncate">{ev.name}</div>
                                  <div className="text-[10px] font-extrabold opacity-85">{formatVnd(ev.amount)}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DETAIL MODAL WITH QUICK CREATE FORM */}
      {(detailService || detailLoading) && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !detailLoading) setDetailService(null);
          }}
        >
          <div className="modal-content" style={{ maxWidth: '680px', width: '95%' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title flex items-center gap-2">
                  <CreditCard size={18} className="text-[#0056B3]" />
                  {detailService ? detailService.name : 'Đang tải chi tiết...'}
                </h3>
                {detailService && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mã {detailService.serviceCode} · {CATEGORY_META[detailService.category]?.label} · {CYCLE_LABELS[detailService.billingCycle]}
                  </p>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailService(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body space-y-4">
              {detailLoading || !detailService ? (
                <div className="space-y-3 py-4">
                  <Skeleton height="24px" width="60%" />
                  <Skeleton height="80px" />
                </div>
              ) : (
                <>
                  {/* Quick summary grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <span className="text-slate-500 font-semibold block">Số tiền kỳ hạn</span>
                      <span className="text-base font-black text-[#0056B3]">{formatVnd(detailService.amount)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block">Ngày đến hạn tiếp theo</span>
                      <span className="text-sm font-extrabold text-slate-900">{formatDateVi(detailService.nextDueDate)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block">Nhà cung cấp</span>
                      <span className="font-bold text-slate-800">{detailService.providerName || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block">Mã HĐ / Tài khoản / SIM</span>
                      <span className="font-bold text-slate-800">{detailService.accountIdentifier || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block">Liên hệ NCC</span>
                      <span className="font-bold text-slate-800">{detailService.providerContact || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block">Lần thanh toán gần nhất</span>
                      <span className="font-bold text-slate-800">{formatDateVi(detailService.lastPaidDate)}</span>
                    </div>
                  </div>

                  {detailService.notes && (
                    <div className="text-xs p-3 rounded-lg bg-amber-50/60 border border-amber-200 text-slate-700">
                      <strong>Ghi chú:</strong> {detailService.notes}
                    </div>
                  )}

                  {/* Assigned Managers */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                      <Users size={14} className="text-[#0056B3]" />
                      Nhân sự phụ trách & Đồng quản lý ({detailService.managers.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detailService.managers.map((m) => (
                        <span
                          key={m.employeeId}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${m.managerRole === 'PRIMARY'
                            ? 'bg-blue-50 text-[#0056B3] border-blue-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                        >
                          {m.fullName} ({m.employeeCode})
                          {m.managerRole === 'PRIMARY' ? ' · Phụ trách chính' : ''}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* QUICK CREATE FORM BOX */}
                  <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                    <div className="text-xs font-extrabold text-[#0056B3] flex items-center gap-1.5">
                      <FilePlus2 size={15} />
                      Tạo nhanh Biểu mẫu trình ký từ khoản dịch vụ này (tự động điền sẵn số tiền & nội dung)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {FORM_QUICK_OPTIONS.map((opt) => (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => handleQuickCreateForm(detailService, opt.code)}
                          className={`btn btn-sm ${opt.code === detailService.recommendedFormCode ? 'btn-primary' : 'btn-secondary'
                            }`}
                        >
                          <FilePlus2 size={13} />
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Payment & Form History */}
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                      Lịch sử thanh toán & Phiếu trình ký đã tạo ({detailLogs.length})
                    </div>
                    {detailLogs.length === 0 ? (
                      <div className="text-xs text-slate-400 italic py-2">Chưa có lịch sử thanh toán hoặc phiếu trình ký nào.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                        {detailLogs.map((log) => (
                          <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 text-xs bg-white">
                            <div>
                              <span className={`px-1.5 py-0.5 rounded font-bold mr-2 ${log.status === 'PAID' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-[#0056B3]'}`}>
                                {log.status === 'PAID' ? 'Đã thanh toán' : 'Đã tạo phiếu'}
                              </span>
                              <span className="font-bold text-slate-900">{formatVnd(log.amount)}</span>
                              {log.formSubmission && (
                                <span className="ml-2 font-mono text-[#0056B3]">[{log.formSubmission.submissionCode}]</span>
                              )}
                              {log.note && <span className="ml-2 text-slate-500">· {log.note}</span>}
                            </div>
                            <span className="text-slate-400">{formatDateVi(log.paidDate || log.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {detailService && (
              <div className="modal-footer flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const target = detailService;
                    setDetailService(null);
                    openEditModal(target);
                  }}
                >
                  <Edit3 size={14} /> Chỉnh sửa thông tin
                </button>
                <div className="flex items-center gap-2">
                  {detailService.status === 'ACTIVE' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={markingPaid}
                      onClick={() => void handleMarkPaid(detailService)}
                    >
                      <CheckCircle2 size={14} />
                      <span>{markingPaid ? 'Đang xử lý...' : 'Đánh dấu đã thanh toán & chuyển kỳ sau'}</span>
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailService(null)}>
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {showFormModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !saving) setShowFormModal(false);
          }}
        >
          <div className="modal-content" style={{ maxWidth: '680px', width: '95%' }}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? 'Cập nhật Dịch vụ / Khoản cố định' : 'Thêm Dịch vụ Đăng ký / Khoản phát sinh cố định'}
              </h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowFormModal(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="modal-body space-y-3.5 max-h-[72vh] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="form-label">Tên dịch vụ / khoản mục *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: Gia hạn VPS Server Production, Cước Internet Viettel, Gói SIM Hotline..."
                      value={formState.name}
                      onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">Loại khoản mục</label>
                    <select
                      className="form-control"
                      value={formState.entryType}
                      onChange={(e) => setFormState({ ...formState, entryType: e.target.value as RecurringServiceEntryType })}
                    >
                      <option value="EXPENSE">Khoản Chi cố định / Dịch vụ</option>
                      <option value="INCOME">Khoản Thu định kỳ</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Nhóm danh mục</label>
                    <select
                      className="form-control"
                      value={formState.category}
                      onChange={(e) => setFormState({ ...formState, category: e.target.value as RecurringServiceCategory })}
                    >
                      {Object.entries(CATEGORY_META).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Số tiền dự kiến (VNĐ) *</label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      className="form-control"
                      placeholder="VD: 1500000"
                      value={formState.amount}
                      onChange={(e) => setFormState({ ...formState, amount: e.target.value })}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">Chu kỳ thanh toán</label>
                    <select
                      className="form-control"
                      value={formState.billingCycle}
                      onChange={(e) => setFormState({ ...formState, billingCycle: e.target.value as RecurringBillingCycle })}
                    >
                      {Object.entries(CYCLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Ngày đến hạn thanh toán tiếp theo *</label>
                    <DateInput
                      value={formState.nextDueDate}
                      onChange={(v) => v && setFormState({ ...formState, nextDueDate: v })}
                      className="form-control"
                    />
                  </div>

                  <div>
                    <label className="form-label">Nhắc trước hạn (ngày)</label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      className="form-control"
                      value={formState.reminderDaysBefore}
                      onChange={(e) => setFormState({ ...formState, reminderDaysBefore: Number(e.target.value) })}
                    />
                  </div>

                  <div>
                    <label className="form-label">Nhà cung cấp</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: Viettel, FPT, Cloudflare, Hostinger..."
                      value={formState.providerName}
                      onChange={(e) => setFormState({ ...formState, providerName: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="form-label">Mã HĐ / Tên miền / Số thuê bao</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: superbrain.edu.vn / 090xxxxxxx"
                      value={formState.accountIdentifier}
                      onChange={(e) => setFormState({ ...formState, accountIdentifier: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="form-label">Biểu mẫu tạo nhanh mặc định</label>
                    <select
                      className="form-control"
                      value={formState.recommendedFormCode}
                      onChange={(e) => setFormState({ ...formState, recommendedFormCode: e.target.value })}
                    >
                      {FORM_QUICK_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>{opt.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Trạng thái theo dõi</label>
                    <select
                      className="form-control"
                      value={formState.status}
                      onChange={(e) => setFormState({ ...formState, status: e.target.value as RecurringServiceStatus })}
                    >
                      <option value="ACTIVE">Đang hoạt động</option>
                      <option value="PAUSED">Tạm dừng</option>
                      <option value="COMPLETED">Đã hoàn tất</option>
                      <option value="CANCELLED">Đã hủy</option>
                    </select>
                  </div>
                </div>

                {/* OWNERSHIP & CO-MANAGERS */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                      <UserPlus size={14} className="text-[#0056B3]" />
                      Phân quyền quản lý khoản mục này
                    </span>
                    {!canViewAll && deptManagerIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleAddDepartmentHeads}
                        className="text-xs font-bold text-[#0056B3] hover:underline"
                      >
                        + Thêm Trưởng phòng của tôi cùng quản lý
                      </button>
                    )}
                  </div>

                  {canViewAll && (
                    <div>
                      <label className="form-label text-xs">Giao phụ trách chính cho nhân viên</label>
                      <select
                        className="form-control"
                        value={formState.ownerEmployeeId}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : '';
                          setFormState((prev) => ({
                            ...prev,
                            ownerEmployeeId: val,
                            managerEmployeeIds: val && !prev.managerEmployeeIds.includes(val)
                              ? [...prev.managerEmployeeIds, val]
                              : prev.managerEmployeeIds,
                          }));
                        }}
                      >
                        <option value="">-- Ban Giám Đốc tự quản lý --</option>
                        {assignableEmps.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName} ({emp.employeeCode}){emp.departmentName ? ` — ${emp.departmentName}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="form-label text-xs">
                      Danh sách người được xem & đồng quản lý ({formState.managerEmployeeIds.length} người)
                    </label>
                    <div className="max-h-[130px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 rounded-lg bg-white border border-slate-200">
                      {assignableEmps.map((emp) => {
                        const checked = formState.managerEmployeeIds.includes(emp.id);
                        return (
                          <label
                            key={emp.id}
                            className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-xs cursor-pointer transition ${checked ? 'bg-blue-50 text-[#0056B3] font-bold' : 'hover:bg-slate-50 text-slate-700'
                              }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCoManager(emp.id)}
                            />
                            <span className="truncate">
                              {emp.fullName} ({emp.employeeCode})
                              {emp.isDepartmentManager ? ' ★' : ''}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Giám đốc luôn thấy toàn bộ. Nhân viên chỉ thấy những khoản do mình tạo hoặc có tên trong danh sách trên.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="form-label">Ghi chú thêm (thông tin chuyển khoản, lưu ý gia hạn...)</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    value={formState.notes}
                    onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowFormModal(false)} disabled={saving}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Tạo khoản dịch vụ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
