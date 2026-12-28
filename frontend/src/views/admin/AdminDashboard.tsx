import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { DashboardTabSkeleton, TabsSwitcher } from '../../components/ui/DesignPrimitives';
import { EmployeeProfile360Modal } from './EmployeeProfile360Modal';
import {
  AttendanceTrendChart,
  AttendanceTrendPoint,
  DepartmentBarChart,
  DepartmentChartRow,
  DonutBreakdownChart,
} from '../../components/dashboard/DashboardCharts';
import {
  HrAnalyticsData,
  HrRecruitmentTab,
  OperationsAnalyticsData,
  OperationsAttendanceTab,
  ResourcesAnalyticsData,
  ResourcesFormsTab,
} from '../../components/dashboard/DashboardAnalyticsTabs';
import {
  EmployeeKpiAnalyticsData,
  EmployeeKpiTab,
} from '../../components/dashboard/EmployeeKpiTab';
import { ExecutiveMonthlyCalendar } from '../../components/dashboard/ExecutiveMonthlyCalendar';
import {
  Users,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  CalendarDays,
  FileSpreadsheet,
  ClipboardCheck,
  LayoutDashboard,
  FolderKanban,
  Briefcase,
  BellRing,
  ShieldAlert,
  UserCheck,
  ArrowUpRight,
  Eye,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Printer,
  Target,
  Download,
  CreditCard,
  Bot,
} from 'lucide-react';

interface AdminDashboardProps {
  onNavigate: (view: string) => void;
}

interface MonthlyKpis {
  totalEmployees: number;
  totalPunches: number;
  onTimePunches: number;
  latePunches: number;
  onTimeRate: number;
  totalLateMinutes: number;
  averageLateMinutes: number;
  totalLeaveCount: number;
  todayCheckedIn: number;
  todayOnTime: number;
  todayLate: number;
  todayNotCheckedIn: number;
  pendingActionCount: number;
  pendingLeaves: number;
  pendingRegularizations: number;
  pendingDevices: number;
}

interface EmployeeStat {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  department: string;
  onTimeCount: number;
  lateCount: number;
  totalLateMinutes: number;
  leaveDays: number;
  presentDays: number;
  punctualityRate: number;
  statusTag: string;
}

interface LateDetail {
  employeeCode: string;
  fullName: string;
  department: string;
  workDate: string;
  workDateFormatted: string;
  dayOfWeek: string;
  inTime: string;
  standardTime: string;
  lateMinutes: number;
  hasExplanation: boolean;
  explanationStatus?: string;
  explanationReason?: string;
}

interface TodayEmployeeStatus {
  employeeCode: string;
  fullName: string;
  department: string;
  inTime?: string;
  status: string;
  lateMinutes: number;
}

interface DashboardData {
  month: number;
  year: number;
  fromDate?: string;
  toDate?: string;
  isCustomRange?: boolean;
  periodLabel?: string;
  companyId?: number;
  standardStartTime: string;
  gracePeriodMinutes?: number;
  graceMaxTimesMonth?: number;
  kpis: MonthlyKpis;
  employeeStats: EmployeeStat[];
  lateDetails: LateDetail[];
  dailyTrend: AttendanceTrendPoint[];
  todayStatus: TodayEmployeeStatus[];
}

interface DailyWorkEmployeeItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentId?: number | null;
  departmentName: string;
  positionTitle?: string | null;
  employeeType: string;
  employmentStatus: string;
  hasPunchedIn: boolean;
  firstInTime?: string | null;
  lastOutTime?: string | null;
  hasSubmittedTasks: boolean;
  keyTasks?: string | null;
  progressPercent: number;
  status: string;
  notes?: string | null;
}

interface ProjectHighlightItem {
  id: number;
  code: string;
  name: string;
  status: string;
  priority: string;
  progressPercent: number;
  dueDate: string;
  completionScore?: number | null;
  completionRating?: string | null;
  ownerName: string;
  totalTasks: number;
  completedTasks: number;
  blockedTasks: number;
}

interface BlockedOrOverdueTaskItem {
  id: number;
  title: string;
  status: string;
  priority: string;
  dueDate: string;
  blockerReason?: string | null;
  progressPercent: number;
  isOverdue: boolean;
  assigneeName: string;
  assigneeCode: string;
  projectName?: string | null;
}

interface EmployeeTaskSummary {
  employeeId: number;
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  blockedTasks: number;
}

interface AllInOneData {
  workDate: string;
  departments: Array<{ id: number; name: string }>;
  workforce: {
    totalEmployees: number;
    byType: {
      standard: number;
      remote: number;
      parttime: number;
      parttimeHourly: number;
    };
    byStatus: {
      official: number;
      probation: number;
      maternity: number;
      suspended: number;
    };
    departmentBreakdown: DepartmentChartRow[];
  };
  dailyWork: {
    totalEmployees: number;
    punchedCount: number;
    submittedCount: number;
    completedCount: number;
    blockedCount: number;
    avgProgress: number;
    items: DailyWorkEmployeeItem[];
  };
  projectsAndTasks: {
    totalProjects: number;
    activeProjects: number;
    planningProjects: number;
    completedProjects: number;
    totalTasks: number;
    overdueTasks: number;
    taskStatusBreakdown: {
      backlog: number;
      todo: number;
      inProgress: number;
      blocked: number;
      done: number;
    };
    projects: ProjectHighlightItem[];
    blockedOrOverdueTasks: BlockedOrOverdueTaskItem[];
    employeeTaskCounts: EmployeeTaskSummary[];
  };
  modulePulse?: {
    training: {
      activeDocsCount: number;
      quizCompletedEmployees: number;
      quizCompletionRate: number;
      avgQuizScore: number;
    };
    forms: {
      monthTotalCount: number;
      pendingSignedCount: number;
      approvedCount: number;
      totalRequestedAmount: number;
      approvedAmount: number;
    };
    assets: {
      totalCount: number;
      assignedCount: number;
      availableCount: number;
      maintenanceCount: number;
      atRiskCount: number;
    };
    recruitment: {
      totalCandidates: number;
      activeCandidates: number;
      interviewingCandidates: number;
      hiredThisMonth: number;
    };
    recurringServices?: {
      activeCount: number;
      overdueCount: number;
      dueSoonCount: number;
      monthExpenseTotal: number;
    };
  };
  pendingQueues: {
    pendingLeaves: number;
    pendingRegularizations: number;
    pendingDevices: number;
    expiringContracts: number;
    pendingOffboardings: number;
    readyForDirectorOffboardings: number;
    pendingFormSubmissions?: number;
    atRiskAssets?: number;
    pendingDeliverables?: number;
    overdueServices?: number;
    dueSoonServices?: number;
    totalPending: number;
  };
}

const EMPLOYEE_TYPE_LABELS: Record<string, string> = {
  STANDARD: 'Toàn thời gian',
  REMOTE: 'Từ xa (Remote)',
  PARTTIME: 'Part-time cố định',
  PARTTIME_HOURLY: 'Part-time theo giờ',
};

const PROJECT_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  PLANNING: { label: 'Lập kế hoạch', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
  ACTIVE: { label: 'Đang triển khai', cls: 'bg-blue-50 text-[#0056B3] border-blue-200' },
  ON_HOLD: { label: 'Tạm dừng', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  COMPLETED: { label: 'Hoàn thành', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

const getLocalTodayIso = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const formatDateVi = (iso?: string | null) => {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatShortDateVi = (iso?: string | null) => {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}`;
};

const getMonthBoundsIso = (year: number, month: number, todayIso: string) => {
  const mm = String(month).padStart(2, '0');
  const firstDay = `${year}-${mm}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const lastDay = `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;
  const effectiveEnd = firstDay <= todayIso && todayIso <= lastDay ? todayIso : lastDay;
  return { firstDay, lastDay, effectiveEnd };
};

const formatCompactVnd = (amount?: number | null) => {
  if (!amount) return '0 đ';
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} tỷ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} tr`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return `${amount.toLocaleString('vi-VN')} đ`;
};

type DashboardTab = 'overview' | 'kpi' | 'people' | 'resources';
type PeopleSubTab = 'attendance-list' | 'hr-contracts';
type PeriodFilterMode = 'MONTH' | 'RANGE';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onNavigate }) => {
  const { selectedCompany, user } = useAuth();
  const toast = useToast();
  const isDirectorOrAdmin = user?.role === 'Admin' || user?.role === 'Director';

  const today = new Date();
  const todayIso = getLocalTodayIso();
  const initialBounds = getMonthBoundsIso(today.getFullYear(), today.getMonth() + 1, todayIso);

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [peopleSubTab, setPeopleSubTab] = useState<PeopleSubTab>('attendance-list');
  const [filterMode, setFilterMode] = useState<PeriodFilterMode>('MONTH');
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());
  const [rangeFrom, setRangeFrom] = useState<string>(initialBounds.firstDay);
  const [rangeTo, setRangeTo] = useState<string>(initialBounds.effectiveEnd);
  const [workDate, setWorkDate] = useState<string>(todayIso);
  // Mặc định phân phạm vi theo phòng ban cho nhân sự không thuộc Ban Giám đốc / Admin / Phòng Quản Lý
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(() => {
    if (!isDirectorOrAdmin && !user?.isManagementDepartment && user?.departmentId) {
      return String(user.departmentId);
    }
    return 'ALL';
  });
  const [showMonthlyCalendar, setShowMonthlyCalendar] = useState<boolean>(false);

  const [data, setData] = useState<DashboardData | null>(null);
  const [allInOne, setAllInOne] = useState<AllInOneData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // Lazy-loaded analytics tabs (cached per filter key)
  const [kpiAnalytics, setKpiAnalytics] = useState<EmployeeKpiAnalyticsData | null>(null);
  const [hrAnalytics, setHrAnalytics] = useState<HrAnalyticsData | null>(null);
  const [opsAnalytics, setOpsAnalytics] = useState<OperationsAnalyticsData | null>(null);
  const [resAnalytics, setResAnalytics] = useState<ResourcesAnalyticsData | null>(null);
  const [loadingTab, setLoadingTab] = useState<boolean>(false);
  const loadedKeysRef = useRef<Record<string, string>>({});

  // Bộ lọc Báo cáo công việc ngày
  const [workFilter, setWorkFilter] = useState<'ALL' | 'SUBMITTED' | 'NOT_SUBMITTED' | 'BLOCKED'>('ALL');
  const [workSearch, setWorkSearch] = useState('');

  // Bộ lọc Bảng nhân viên hợp nhất
  const [empSearch, setEmpSearch] = useState('');
  const [empFilter, setEmpFilter] = useState<'ALL' | 'ON_TIME' | 'LATE' | 'HIGH_LATE' | 'NO_WORKLOG'>('ALL');

  // Chi tiết đi trễ (mở rộng/thu gọn)
  const [showLateDetails, setShowLateDetails] = useState(false);
  const [lateSearch, setLateSearch] = useState('');

  // Xem nhanh Hồ sơ 360°
  const [profileModalEmpId, setProfileModalEmpId] = useState<number | null>(null);

  const filterKey =
    filterMode === 'RANGE'
      ? `${selectedCompany?.id || 'all'}_RANGE_${rangeFrom}_${rangeTo}_${selectedDepartmentId}`
      : `${selectedCompany?.id || 'all'}_MONTH_${selectedYear}_${selectedMonth}_${selectedDepartmentId}`;

  const periodShortLabel =
    filterMode === 'RANGE'
      ? `${formatShortDateVi(rangeFrom)}–${formatShortDateVi(rangeTo)}`
      : `T${selectedMonth}`;

  const periodFullLabel =
    filterMode === 'RANGE'
      ? `${formatDateVi(rangeFrom)} – ${formatDateVi(rangeTo)}`
      : `Tháng ${selectedMonth}/${selectedYear}`;

  const periodFileSuffix =
    filterMode === 'RANGE'
      ? `${rangeFrom.replace(/-/g, '')}_${rangeTo.replace(/-/g, '')}`
      : `T${String(selectedMonth).padStart(2, '0')}_${selectedYear}`;

  const appendPeriodParams = (params: URLSearchParams) => {
    if (filterMode === 'RANGE') {
      if (rangeFrom) params.append('fromDate', rangeFrom);
      if (rangeTo) params.append('toDate', rangeTo);
    } else {
      params.append('month', selectedMonth.toString());
      params.append('year', selectedYear.toString());
    }
  };

  const fetchTabAnalytics = async (tab: DashboardTab, force = false) => {
    if (tab === 'overview') return;
    if (!force && loadedKeysRef.current[tab] === filterKey) return;

    setLoadingTab(true);
    try {
      const params = new URLSearchParams();
      appendPeriodParams(params);
      if (selectedCompany?.id) params.append('companyId', selectedCompany.id.toString());
      if (selectedDepartmentId !== 'ALL') params.append('departmentId', selectedDepartmentId);

      if (tab === 'kpi') {
        const res = await api.get<EmployeeKpiAnalyticsData>(`/dashboard/analytics/employee-kpi?${params.toString()}`);
        setKpiAnalytics(res.data);
      } else if (tab === 'people') {
        const [hrRes, opsRes] = await Promise.all([
          api.get<HrAnalyticsData>(`/dashboard/analytics/hr?${params.toString()}`),
          api.get<OperationsAnalyticsData>(`/dashboard/analytics/operations?${params.toString()}`),
        ]);
        setHrAnalytics(hrRes.data);
        setOpsAnalytics(opsRes.data);
      } else if (tab === 'resources') {
        const res = await api.get<ResourcesAnalyticsData>(`/dashboard/analytics/resources?${params.toString()}`);
        setResAnalytics(res.data);
      }
      loadedKeysRef.current[tab] = filterKey;
    } catch (err) {
      console.error(`Lỗi tải phân tích tab ${tab}:`, err);
      toast.error('Không thể tải dữ liệu phân tích chuyên sâu.');
    } finally {
      setLoadingTab(false);
    }
  };

  const fetchDashboardData = async (forceAll = false) => {
    setLoading(true);
    try {
      const cid = selectedCompany ? selectedCompany.id : undefined;

      const monthlyParams = new URLSearchParams();
      appendPeriodParams(monthlyParams);
      if (cid) monthlyParams.append('companyId', cid.toString());
      if (selectedDepartmentId !== 'ALL') monthlyParams.append('departmentId', selectedDepartmentId);

      const allInOneParams = new URLSearchParams({
        workDate,
      });
      appendPeriodParams(allInOneParams);
      if (cid) allInOneParams.append('companyId', cid.toString());
      if (selectedDepartmentId !== 'ALL') allInOneParams.append('departmentId', selectedDepartmentId);

      const [monthlyRes, allInOneRes] = await Promise.all([
        api.get<DashboardData>(`/dashboard/monthly-overview?${monthlyParams.toString()}`),
        api.get<AllInOneData>(`/dashboard/all-in-one?${allInOneParams.toString()}`),
      ]);

      setData(monthlyRes.data);
      setAllInOne(allInOneRes.data);

      if (forceAll) {
        loadedKeysRef.current = {};
      }
      if (activeTab !== 'overview') {
        void fetchTabAnalytics(activeTab, forceAll);
      }
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu All-in-One Dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadedKeysRef.current = {};
    void fetchDashboardData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, workDate]);

  useEffect(() => {
    if (activeTab !== 'overview') {
      void fetchTabAnalytics(activeTab, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, filterKey]);

  const handleExportExecutiveExcel = async () => {
    setExportingExcel(true);
    try {
      const params = new URLSearchParams();
      appendPeriodParams(params);
      if (selectedCompany?.id) params.append('companyId', selectedCompany.id.toString());
      if (selectedDepartmentId !== 'ALL') params.append('departmentId', selectedDepartmentId);

      const res = await api.get(`/dashboard/export-executive-excel?${params.toString()}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bao_Cao_Tong_Quan_${periodFileSuffix}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      toast.success('Đã xuất file Báo cáo Tổng quan Excel (6 sheet) thành công!');
    } catch {
      toast.error('Không thể xuất báo cáo Excel tổng hợp.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleSwitchFilterMode = (nextMode: PeriodFilterMode) => {
    if (nextMode === filterMode) return;
    const nowIso = getLocalTodayIso();
    if (nextMode === 'RANGE') {
      const bounds = getMonthBoundsIso(selectedYear, selectedMonth, nowIso);
      setRangeFrom(bounds.firstDay);
      setRangeTo(bounds.effectiveEnd);
      setWorkDate(bounds.effectiveEnd <= nowIso ? bounds.effectiveEnd : nowIso);
    } else {
      const anchor = rangeTo || nowIso;
      const parts = anchor.split('-').map(Number);
      const y = parts[0] || today.getFullYear();
      const m = parts[1] || today.getMonth() + 1;
      setSelectedYear(y);
      setSelectedMonth(m);
      const bounds = getMonthBoundsIso(y, m, nowIso);
      setWorkDate(bounds.effectiveEnd <= nowIso ? bounds.effectiveEnd : nowIso);
    }
    setFilterMode(nextMode);
  };

  const handleRangeFromChange = (val: string) => {
    if (!val) return;
    const nowIso = getLocalTodayIso();
    const nextTo = val > rangeTo ? val : rangeTo;
    setRangeFrom(val);
    if (val > rangeTo) setRangeTo(val);
    setWorkDate(nextTo <= nowIso ? nextTo : nowIso);
  };

  const handleRangeToChange = (val: string) => {
    if (!val) return;
    const nowIso = getLocalTodayIso();
    setRangeTo(val);
    if (val < rangeFrom) setRangeFrom(val);
    setWorkDate(val <= nowIso ? val : nowIso);
  };

  const handlePrevMonth = () => {
    const nowIso = getLocalTodayIso();
    const nextM = selectedMonth === 1 ? 12 : selectedMonth - 1;
    const nextY = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
    setSelectedMonth(nextM);
    setSelectedYear(nextY);
    const bounds = getMonthBoundsIso(nextY, nextM, nowIso);
    setWorkDate(bounds.effectiveEnd <= nowIso ? bounds.effectiveEnd : nowIso);
  };

  const handleNextMonth = () => {
    const nowIso = getLocalTodayIso();
    const nextM = selectedMonth === 12 ? 1 : selectedMonth + 1;
    const nextY = selectedMonth === 12 ? selectedYear + 1 : selectedYear;
    setSelectedMonth(nextM);
    setSelectedYear(nextY);
    const bounds = getMonthBoundsIso(nextY, nextM, nowIso);
    setWorkDate(bounds.effectiveEnd <= nowIso ? bounds.effectiveEnd : nowIso);
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    const nowIso = getLocalTodayIso();
    const curM = now.getMonth() + 1;
    const curY = now.getFullYear();
    setSelectedMonth(curM);
    setSelectedYear(curY);
    const bounds = getMonthBoundsIso(curY, curM, nowIso);
    setRangeFrom(bounds.firstDay);
    setRangeTo(nowIso);
    setWorkDate(nowIso);
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Map dữ liệu theo nhân viên (Chấm công + WorkLog + Tasks)
  const unifiedEmployees = useMemo(() => {
    const statsById = new Map<number, EmployeeStat>();
    (data?.employeeStats || []).forEach((s) => statsById.set(s.employeeId, s));

    const todayByCode = new Map<string, TodayEmployeeStatus>();
    (data?.todayStatus || []).forEach((t) => todayByCode.set(t.employeeCode.toUpperCase(), t));

    const tasksByEmpId = new Map<number, EmployeeTaskSummary>();
    (allInOne?.projectsAndTasks.employeeTaskCounts || []).forEach((tc) => tasksByEmpId.set(tc.employeeId, tc));

    const dailyItems = allInOne?.dailyWork.items || [];
    if (dailyItems.length > 0) {
      return dailyItems.map((dw) => {
        const stat = statsById.get(dw.employeeId);
        const todaySt = todayByCode.get(dw.employeeCode.toUpperCase());
        const taskCount = tasksByEmpId.get(dw.employeeId);
        return {
          employeeId: dw.employeeId,
          employeeCode: dw.employeeCode,
          fullName: dw.fullName,
          department: dw.departmentName,
          employeeType: dw.employeeType,
          employmentStatus: dw.employmentStatus,
          todayStatus: todaySt?.status || (dw.hasPunchedIn ? 'Đã chấm công' : 'Chưa chấm công'),
          todayInTime: todaySt?.inTime || dw.firstInTime || undefined,
          onTimeCount: stat?.onTimeCount ?? 0,
          lateCount: stat?.lateCount ?? 0,
          totalLateMinutes: stat?.totalLateMinutes ?? 0,
          leaveDays: stat?.leaveDays ?? 0,
          presentDays: stat?.presentDays ?? 0,
          punctualityRate: stat?.punctualityRate ?? 100,
          statusTag: stat?.statusTag ?? 'Chưa có dữ liệu',
          hasSubmittedTasks: dw.hasSubmittedTasks,
          workProgress: dw.progressPercent,
          workStatus: dw.status,
          totalTasks: taskCount?.totalTasks ?? 0,
          doneTasks: taskCount?.doneTasks ?? 0,
          blockedTasks: taskCount?.blockedTasks ?? 0,
        };
      });
    }

    return (data?.employeeStats || []).map((stat) => {
      const todaySt = todayByCode.get(stat.employeeCode.toUpperCase());
      const taskCount = tasksByEmpId.get(stat.employeeId);
      return {
        employeeId: stat.employeeId,
        employeeCode: stat.employeeCode,
        fullName: stat.fullName,
        department: stat.department,
        employeeType: 'STANDARD',
        employmentStatus: 'OFFICIAL',
        todayStatus: todaySt?.status || 'Chưa chấm công',
        todayInTime: todaySt?.inTime,
        onTimeCount: stat.onTimeCount,
        lateCount: stat.lateCount,
        totalLateMinutes: stat.totalLateMinutes,
        leaveDays: stat.leaveDays,
        presentDays: stat.presentDays,
        punctualityRate: stat.punctualityRate,
        statusTag: stat.statusTag,
        hasSubmittedTasks: false,
        workProgress: 0,
        workStatus: 'NOT_SUBMITTED',
        totalTasks: taskCount?.totalTasks ?? 0,
        doneTasks: taskCount?.doneTasks ?? 0,
        blockedTasks: taskCount?.blockedTasks ?? 0,
      };
    });
  }, [data?.employeeStats, data?.todayStatus, allInOne]);

  const filteredUnifiedEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return unifiedEmployees.filter((emp) => {
      if (
        q &&
        !emp.fullName.toLowerCase().includes(q) &&
        !emp.employeeCode.toLowerCase().includes(q) &&
        !emp.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (empFilter === 'ON_TIME') return emp.lateCount === 0 && emp.presentDays > 0;
      if (empFilter === 'LATE') return emp.lateCount > 0;
      if (empFilter === 'HIGH_LATE') return emp.lateCount >= 3;
      if (empFilter === 'NO_WORKLOG') return !emp.hasSubmittedTasks;
      return true;
    });
  }, [unifiedEmployees, empSearch, empFilter]);

  const filteredDailyWork = useMemo(() => {
    const q = workSearch.trim().toLowerCase();
    return (allInOne?.dailyWork.items || []).filter((item) => {
      if (
        q &&
        !item.fullName.toLowerCase().includes(q) &&
        !item.employeeCode.toLowerCase().includes(q) &&
        !item.departmentName.toLowerCase().includes(q) &&
        !(item.keyTasks || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (workFilter === 'SUBMITTED') return item.hasSubmittedTasks;
      if (workFilter === 'NOT_SUBMITTED') return !item.hasSubmittedTasks;
      if (workFilter === 'BLOCKED') return item.status === 'BLOCKED';
      return true;
    });
  }, [allInOne?.dailyWork.items, workSearch, workFilter]);

  const filteredLateDetails = useMemo(() => {
    if (!data?.lateDetails) return [];
    const q = lateSearch.trim().toLowerCase();
    if (!q) return data.lateDetails;
    return data.lateDetails.filter(
      (item) =>
        item.fullName.toLowerCase().includes(q) ||
        item.employeeCode.toLowerCase().includes(q) ||
        item.workDateFormatted.includes(q)
    );
  }, [data?.lateDetails, lateSearch]);

  const handleExportEmployeesCsv = () => {
    if (filteredUnifiedEmployees.length === 0) return;
    const headers = [
      'STT',
      'Mã NV',
      'Họ Và Tên',
      'Bộ Phận',
      'Hình Thức',
      'Điểm Danh Hôm Nay',
      'Đúng Giờ (Tháng)',
      'Đi Trễ (Lần)',
      'Tổng Phút Trễ',
      'Tỷ Lệ Đúng Giờ (%)',
      'Báo Cáo Việc Ngày (%)',
      'Công Việc (Xong/Tổng)',
    ];
    const rows = filteredUnifiedEmployees.map((emp, idx) => [
      idx + 1,
      emp.employeeCode,
      emp.fullName,
      emp.department,
      EMPLOYEE_TYPE_LABELS[emp.employeeType] || emp.employeeType,
      emp.todayInTime ? `${emp.todayStatus} (${emp.todayInTime})` : emp.todayStatus,
      emp.onTimeCount,
      emp.lateCount,
      emp.totalLateMinutes,
      `${emp.punctualityRate}%`,
      emp.hasSubmittedTasks ? `${emp.workProgress}%` : 'Chưa nộp',
      `${emp.doneTasks}/${emp.totalTasks}`,
    ]);

    const bom = '\uFEFF';
    const csvContent = [
      headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');

    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Dashboard_Nhan_Vien_${periodFileSuffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportLateDetailsCsv = () => {
    if (filteredLateDetails.length === 0) return;
    const headers = [
      'STT',
      'Ngày Làm Việc',
      'Thứ',
      'Mã NV',
      'Họ Và Tên',
      'Bộ Phận',
      'Giờ Ca Chuẩn',
      'Giờ Vào Thực Tế',
      'Số Phút Trễ',
      'Giải Trình',
    ];
    const rows = filteredLateDetails.map((item, idx) => [
      idx + 1,
      item.workDateFormatted,
      item.dayOfWeek,
      item.employeeCode,
      item.fullName,
      item.department,
      item.standardTime,
      item.inTime,
      item.lateMinutes,
      item.hasExplanation
        ? item.explanationStatus === 'APPROVED'
          ? 'Đã duyệt'
          : 'Chờ duyệt'
        : 'Chưa giải trình',
    ]);

    const bom = '\uFEFF';
    const csvContent = [
      headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');

    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Chi_Tiet_Di_Tre_${periodFileSuffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const kpis = data?.kpis;
  const standardStartTime = data?.standardStartTime || '08:00';
  const taskBreakdown = allInOne?.projectsAndTasks.taskStatusBreakdown;
  const totalTasks = allInOne?.projectsAndTasks.totalTasks ?? 0;
  const doneRate = totalTasks > 0 && taskBreakdown ? Math.round((taskBreakdown.done / totalTasks) * 100) : 0;

  const taskSegments = [
    { key: 'done', label: 'Hoàn thành', value: taskBreakdown?.done ?? 0, color: '#16A34A' },
    { key: 'inProgress', label: 'Đang thực hiện', value: taskBreakdown?.inProgress ?? 0, color: '#0056B3' },
    { key: 'todo', label: 'Cần làm (To-do)', value: taskBreakdown?.todo ?? 0, color: '#64748B' },
    { key: 'backlog', label: 'Backlog', value: taskBreakdown?.backlog ?? 0, color: '#7C3AED' },
    { key: 'blocked', label: 'Vướng mắc (Blocker)', value: taskBreakdown?.blocked ?? 0, color: '#DC2626' },
  ];

  const empTypeSegments = [
    { key: 'standard', label: 'Toàn thời gian', value: allInOne?.workforce.byType.standard ?? 0, color: '#0056B3' },
    { key: 'remote', label: 'Làm từ xa (Remote)', value: allInOne?.workforce.byType.remote ?? 0, color: '#0D9488' },
    { key: 'parttime', label: 'Part-time cố định', value: allInOne?.workforce.byType.parttime ?? 0, color: '#F59E0B' },
    { key: 'parttimeHourly', label: 'Part-time theo giờ', value: allInOne?.workforce.byType.parttimeHourly ?? 0, color: '#7C3AED' },
  ];

  const queues = allInOne?.pendingQueues;
  const totalAlerts = queues?.totalPending ?? kpis?.pendingActionCount ?? 0;

  return (
    <div className="admin-page-shell space-y-5 animate-in fade-in duration-200 pb-8">
      {/* 1. HEADER & UNIFIED FILTER BAR (SỬ DỤNG HỘI SỞ TỪ TEAM SWITCHER SIDEBAR) */}
      <PageHeader
        className="admin-page-header"
        icon={LayoutDashboard}
        title="Trang Tổng Quan"
        subtitle="Theo dõi đồng thời Biểu đồ chuyên cần, Báo cáo công việc hằng ngày, Dự án, Nhân viên."
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            {/* Chuyển chế độ lọc: Theo tháng | Từ ngày - Đến ngày (chuẩn cao 36px) */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: '36px',
                padding: '3px',
                borderRadius: '8px',
                border: '1px solid var(--neutral-300)',
                backgroundColor: '#F1F5F9',
                boxSizing: 'border-box',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={() => handleSwitchFilterMode('MONTH')}
                style={{
                  height: '28px',
                  minHeight: '28px',
                  padding: '0 10px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  backgroundColor: filterMode === 'MONTH' ? '#FFFFFF' : 'transparent',
                  color: filterMode === 'MONTH' ? '#0056B3' : '#475569',
                  boxShadow: filterMode === 'MONTH' ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                Tháng
              </button>
              <button
                type="button"
                onClick={() => handleSwitchFilterMode('RANGE')}
                style={{
                  height: '28px',
                  minHeight: '28px',
                  padding: '0 10px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  backgroundColor: filterMode === 'RANGE' ? '#FFFFFF' : 'transparent',
                  color: filterMode === 'RANGE' ? '#0056B3' : '#475569',
                  boxShadow: filterMode === 'RANGE' ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                Tùy chọn
              </button>
            </div>

            {filterMode === 'MONTH' ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: '36px',
                  padding: '0 4px',
                  borderRadius: '8px',
                  border: '1px solid var(--neutral-300)',
                  backgroundColor: '#FFFFFF',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  title="Tháng trước"
                  style={{
                    width: '28px',
                    height: '28px',
                    minHeight: '28px',
                    padding: 0,
                    border: 'none',
                    borderRadius: '6px',
                    backgroundColor: 'transparent',
                    color: '#475569',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <ChevronLeft size={15} />
                </button>
                <span
                  style={{
                    padding: '0 10px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#1E293B',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Tháng {selectedMonth}/{selectedYear}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  title="Tháng sau"
                  style={{
                    width: '28px',
                    height: '28px',
                    minHeight: '28px',
                    padding: 0,
                    border: 'none',
                    borderRadius: '6px',
                    backgroundColor: 'transparent',
                    color: '#475569',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  flexWrap: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <DateInput
                  value={rangeFrom}
                  onChange={handleRangeFromChange}
                  placeholder="Từ ngày"
                  className="form-control"
                  style={{ width: '136px', flexShrink: 0 }}
                  inputStyle={{
                    height: '36px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '8px',
                    paddingLeft: '10px',
                    paddingRight: '30px',
                  }}
                />
                <span style={{ color: '#94A3B8', fontWeight: 700, fontSize: '13px', userSelect: 'none' }}>–</span>
                <DateInput
                  value={rangeTo}
                  onChange={handleRangeToChange}
                  placeholder="Đến ngày"
                  className="form-control"
                  style={{ width: '136px', flexShrink: 0 }}
                  inputStyle={{
                    height: '36px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '8px',
                    paddingLeft: '10px',
                    paddingRight: '30px',
                  }}
                />
              </div>
            )}

            {allInOne?.departments && allInOne.departments.length > 0 && (
              <select
                value={selectedDepartmentId}
                onChange={(e) => setSelectedDepartmentId(e.target.value)}
                className="form-control"
                style={{
                  width: 'auto',
                  minWidth: '154px',
                  height: '36px',
                  padding: '0 12px',
                  fontSize: '13px',
                  fontWeight: 600,
                  borderRadius: '8px',
                  flexShrink: 0,
                }}
              >
                <option value="ALL">Tất cả bộ phận</option>
                {allInOne.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleCurrentMonth}
              className="btn btn-secondary btn-sm"
              style={{ height: '36px', minHeight: '36px', padding: '0 12px', fontSize: '13px', fontWeight: 700, borderRadius: '8px' }}
            >
              Hôm nay
            </button>

            <button
              type="button"
              onClick={handleExportExecutiveExcel}
              disabled={exportingExcel}
              className="btn btn-secondary btn-sm"
              style={{
                height: '36px',
                minHeight: '36px',
                padding: '0 12px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
              title="Xuất báo cáo tổng hợp 6 sheet (KPI, Chuyên cần, Nhân sự, Tuyển dụng, Đào tạo, Biểu mẫu & Tài sản)"
            >
              <Download size={14} color="#16A34A" />
              <span>{exportingExcel ? 'Đang xuất...' : 'Xuất Excel'}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchDashboardData(true)}
              disabled={loading || loadingTab}
              className="btn btn-primary btn-sm"
              style={{
                height: '36px',
                minHeight: '36px',
                padding: '0 12px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <RefreshCw size={14} className={loading || loadingTab ? 'animate-spin' : ''} />
              <span>{loading || loadingTab ? 'Đang tải...' : 'Làm mới'}</span>
            </button>
          </div>
        }
      />

      {/* 1.5. EXECUTIVE ANALYTICS TAB BAR (4 TABS TINH GỌN — DECISION-FIRST) */}
      <TabsSwitcher<DashboardTab>
        ariaLabel="Phân mục báo cáo Dashboard"
        activeId={activeTab}
        onChange={setActiveTab}
        style={{ marginTop: '12px' }}
        tabs={[
          { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
          { id: 'kpi', label: 'Hiệu Suất & KPI Nhân Viên', icon: Target },
          { id: 'people', label: 'Chấm Công & Nhân Sự', icon: Users },
          { id: 'resources', label: 'Tài Sản, Đào Tạo & Chi Phí', icon: GraduationCap },
        ]}
      />

      {/* 1.6. THANH CHUYỂN NHANH PHẠM VI PHÒNG BAN */}
      {allInOne?.departments && allInOne.departments.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white rounded-xl border border-slate-200 px-3 py-2 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mr-1 whitespace-nowrap">
            Phạm vi phòng ban:
          </span>
          {(isDirectorOrAdmin || user?.isManagementDepartment || user?.role === 'HR') && (
            <button
              type="button"
              onClick={() => setSelectedDepartmentId('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                selectedDepartmentId === 'ALL'
                  ? 'bg-[#0056B3] text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Toàn đơn vị
            </button>
          )}
          {allInOne.departments.map((d) => {
            const isSelected = selectedDepartmentId === String(d.id);
            const isMyDept = user?.departmentId === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDepartmentId(String(d.id))}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  isSelected
                    ? 'bg-[#0056B3] text-white shadow-2xs'
                    : isMyDept
                    ? 'bg-blue-50 text-[#0056B3] border border-blue-200 hover:bg-blue-100'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {d.name}
                {isMyDept ? ' (Của tôi)' : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* 2. EXECUTIVE HEALTH SCORECARD (4 MỨC CẢNH BÁO: ỔN ĐỊNH / NHẮC VIỆC / CẦN XỬ LÝ / KHẨN) */}
      {loading && !data && !allInOne ? (
        <DashboardTabSkeleton cards={4} label="Đang tải dữ liệu Tổng quan điều hành..." />
      ) : (
        <>
          {(() => {
            const onTimeRateVal = Number(kpis?.onTimeRate ?? 0);
            const attTone = onTimeRateVal >= 90
              ? { label: 'Ổn định', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', border: 'border-emerald-200/80', num: 'text-emerald-700' }
              : onTimeRateVal >= 80
                ? { label: 'Nhắc việc', cls: 'bg-blue-50 text-[#0056B3] border-blue-200', border: 'border-blue-300', num: 'text-[#0056B3]' }
                : { label: 'Khẩn', cls: 'bg-rose-50 text-rose-700 border-rose-200', border: 'border-rose-300', num: 'text-rose-700' };

            const overdueT = allInOne?.projectsAndTasks.overdueTasks ?? 0;
            const blockedT = taskBreakdown?.blocked ?? 0;
            const workTone = doneRate >= 80 && blockedT === 0 && overdueT === 0
              ? { label: 'Ổn định', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', border: 'border-emerald-200/80', num: 'text-[#0056B3]' }
              : overdueT > 0 || blockedT > 0
                ? { label: 'Khẩn', cls: 'bg-rose-50 text-rose-700 border-rose-200', border: 'border-rose-300', num: 'text-rose-700' }
                : { label: 'Cần xử lý', cls: 'bg-amber-50 text-amber-800 border-amber-200', border: 'border-amber-300', num: 'text-amber-700' };

            const svcOverdue = allInOne?.modulePulse?.recurringServices?.overdueCount ?? queues?.overdueServices ?? 0;
            const svcDueSoon = allInOne?.modulePulse?.recurringServices?.dueSoonCount ?? queues?.dueSoonServices ?? 0;
            const svcMonthTotal = allInOne?.modulePulse?.recurringServices?.monthExpenseTotal ?? 0;
            const costTone = svcOverdue > 0
              ? { label: `Khẩn · ${svcOverdue} quá hạn`, cls: 'bg-rose-50 text-rose-700 border-rose-200', border: 'border-rose-300' }
              : svcDueSoon > 0
                ? { label: `Nhắc việc · ${svcDueSoon} sắp hạn`, cls: 'bg-blue-50 text-[#0056B3] border-blue-200', border: 'border-blue-300' }
                : { label: 'Ổn định', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', border: 'border-slate-200' };

            const urgentCount = svcOverdue + (queues?.readyForDirectorOffboardings ?? 0) + (queues?.atRiskAssets ?? 0);
            const actionCount =
              (queues?.pendingLeaves ?? kpis?.pendingLeaves ?? 0) +
              (queues?.pendingRegularizations ?? kpis?.pendingRegularizations ?? 0) +
              (queues?.pendingFormSubmissions ?? 0) +
              (queues?.pendingDevices ?? kpis?.pendingDevices ?? 0) +
              (queues?.pendingDeliverables ?? 0) +
              (queues?.pendingOffboardings ?? 0);
            const reminderCount = svcDueSoon + (queues?.expiringContracts ?? 0);
            const alertCardTone = urgentCount > 0
              ? { label: 'Khẩn', cls: 'bg-rose-100 text-rose-700 border-rose-300', cardCls: 'bg-rose-50/50 border-rose-300', numCls: 'text-rose-700', titleCls: 'text-rose-900', iconCls: 'bg-rose-100 border-rose-300 text-rose-700' }
              : actionCount > 0
                ? { label: 'Cần xử lý', cls: 'bg-amber-100 text-amber-800 border-amber-300', cardCls: 'bg-amber-50/60 border-amber-300', numCls: 'text-amber-700', titleCls: 'text-amber-900', iconCls: 'bg-amber-100 border-amber-300 text-amber-700' }
                : reminderCount > 0
                  ? { label: 'Nhắc việc', cls: 'bg-blue-100 text-[#0056B3] border-blue-300', cardCls: 'bg-blue-50/40 border-blue-200', numCls: 'text-[#0056B3]', titleCls: 'text-blue-900', iconCls: 'bg-blue-100 border-blue-200 text-[#0056B3]' }
                  : { label: 'Ổn định', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', cardCls: 'bg-white border-slate-200', numCls: 'text-slate-900', titleCls: 'text-slate-500', iconCls: 'bg-slate-50 border-slate-200 text-slate-400' };

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {/* Health Card 1: Chuyên cần & Nhân sự */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTab('people')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('people'); } }}
                  className={`bg-white rounded-2xl border ${attTone.border} p-4 shadow-2xs flex flex-col justify-between cursor-pointer hover:shadow-md transition`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Chuyên Cần ({periodShortLabel})
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${attTone.cls}`}>
                          {attTone.label}
                        </span>
                      </div>
                      <div className={`text-2xl font-black mt-1.5 ${attTone.num}`}>
                        {kpis ? `${kpis.onTimeRate}%` : '---'}
                        <span className="text-xs font-semibold text-slate-500 ml-1.5">
                          ({allInOne?.workforce.totalEmployees ?? kpis?.totalEmployees ?? 0} NV)
                        </span>
                      </div>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>
                      Hôm nay: <strong className="text-emerald-700">{kpis?.todayOnTime ?? 0}</strong> đúng ·{' '}
                      <strong className="text-rose-600">{kpis?.todayLate ?? 0}</strong> trễ
                    </span>
                    <span className="text-[10px] text-slate-400">Chuẩn ≥90%</span>
                  </div>
                </div>

                {/* Health Card 2: Hiệu suất & Tiến độ Công việc */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTab('kpi')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('kpi'); } }}
                  className={`bg-white rounded-2xl border ${workTone.border} p-4 shadow-2xs flex flex-col justify-between cursor-pointer hover:shadow-md transition`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Hiệu Suất Công Việc
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${workTone.cls}`}>
                          {workTone.label}
                        </span>
                      </div>
                      <div className={`text-2xl font-black mt-1.5 ${workTone.num}`}>
                        {doneRate}%
                        <span className="text-xs font-semibold text-slate-500 ml-1.5">hoàn thành</span>
                      </div>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>
                      Quá hạn: <strong className={overdueT > 0 ? 'text-rose-600' : 'text-slate-800'}>{overdueT}</strong> ·{' '}
                      Vướng mắc: <strong className={blockedT > 0 ? 'text-rose-600' : 'text-slate-800'}>{blockedT}</strong> ·{' '}
                      DA chạy: <strong>{allInOne?.projectsAndTasks.activeProjects ?? 0}</strong>
                    </span>
                    <span className="text-[10px] text-slate-400">Chuẩn ≥80%</span>
                  </div>
                </div>

                {/* Health Card 3: Chi phí Dịch vụ cố định & Trình ký */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('admin-recurring-services')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('admin-recurring-services'); } }}
                  className={`bg-white rounded-2xl border ${costTone.border} p-4 shadow-2xs flex flex-col justify-between cursor-pointer hover:shadow-md transition`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Chi Phí Cố Định ({periodShortLabel})
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${costTone.cls}`}>
                          {costTone.label}
                        </span>
                      </div>
                      <div className="text-2xl font-black text-[#0056B3] mt-1.5">
                        {formatCompactVnd(svcMonthTotal)}
                        <span className="text-xs font-semibold text-slate-500 ml-1.5">
                          ({allInOne?.modulePulse?.recurringServices?.activeCount ?? 0} DV)
                        </span>
                      </div>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0">
                      <CreditCard className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>
                      Trình ký: <strong className="text-slate-800">{allInOne?.modulePulse?.forms.monthTotalCount ?? 0}</strong> phiếu ({formatCompactVnd(allInOne?.modulePulse?.forms.totalRequestedAmount)})
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#0056B3]" />
                  </div>
                </div>

                {/* Health Card 4: Cần BGĐ Xử Lý Ngay + Trợ Lý AI */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (activeTab !== 'overview') setActiveTab('overview');
                    setTimeout(() => scrollToSection('dash-alerts'), 60);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (activeTab !== 'overview') setActiveTab('overview');
                      setTimeout(() => scrollToSection('dash-alerts'), 60);
                    }
                  }}
                  className={`rounded-2xl border p-4 shadow-2xs flex flex-col justify-between cursor-pointer transition hover:shadow-md ${alertCardTone.cardCls}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[11px] font-extrabold uppercase tracking-wider ${alertCardTone.titleCls}`}>
                          Cần Xử Lý & Phê Duyệt
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${alertCardTone.cls}`}>
                          {alertCardTone.label}
                        </span>
                      </div>
                      <div className={`text-2xl font-black mt-1.5 ${alertCardTone.numCls}`}>
                        {totalAlerts}
                        <span className="text-xs font-semibold text-slate-500 ml-1.5">đầu mục</span>
                      </div>
                    </div>
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${alertCardTone.iconCls}`}>
                      <BellRing className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-amber-200/60 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                    <span className="truncate">
                      Phép: <strong>{queues?.pendingLeaves ?? 0}</strong> · HĐ: <strong>{queues?.expiringContracts ?? 0}</strong> · Phiếu: <strong>{queues?.pendingFormSubmissions ?? 0}</strong>
                    </span>
                    {isDirectorOrAdmin && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onNavigate('admin-director-assistant'); }}
                        className="inline-flex items-center gap-1 font-extrabold text-[#0056B3] hover:underline shrink-0"
                      >
                        <Bot className="w-3.5 h-3.5" /> Hỏi Trợ lý
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 2: HIỆU SUẤT & KPI NHÂN VIÊN */}
          {activeTab === 'kpi' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <div>
                  <strong className="text-[#0056B3]">Cách đọc nhanh đánh giá KPI:</strong> Điểm tổng hợp từ tỷ lệ hoàn thành đúng hạn, mức độ bám sát yêu cầu vị trí và số việc quá hạn/Blocker.
                </div>
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">A (≥85đ): Xuất sắc</span>
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-[#0056B3]">B (70–84đ): Tốt</span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">C (50–69đ): Trung bình</span>
                  <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">D (&lt;50đ): Cần nhắc nhở</span>
                </div>
              </div>
              <EmployeeKpiTab
                data={kpiAnalytics}
                loading={loadingTab}
                onNavigate={onNavigate}
                onOpenProfile={(empId) => setProfileModalEmpId(empId)}
                isDirectorOrAdmin={isDirectorOrAdmin}
                onRefresh={() => void fetchTabAnalytics('kpi', true)}
              />
            </div>
          )}

          {/* TAB 4: TÀI SẢN, ĐÀO TẠO & CHI PHÍ */}
          {activeTab === 'resources' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      Dịch vụ Đăng ký & Khoản Phát Sinh Cố Định ({periodFullLabel})
                    </div>
                    <div className="text-xs text-slate-500">
                      Tổng dự chi tháng: <strong className="text-[#0056B3]">{formatCompactVnd(allInOne?.modulePulse?.recurringServices?.monthExpenseTotal)}</strong> ·{' '}
                      Đang theo dõi: <strong>{allInOne?.modulePulse?.recurringServices?.activeCount ?? 0}</strong> dịch vụ ·{' '}
                      Quá hạn: <strong className="text-rose-600">{allInOne?.modulePulse?.recurringServices?.overdueCount ?? 0}</strong> ·{' '}
                      Sắp đến hạn: <strong className="text-amber-700">{allInOne?.modulePulse?.recurringServices?.dueSoonCount ?? 0}</strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('admin-recurring-services')}
                  className="btn btn-primary btn-sm"
                >
                  Mở sổ Dịch vụ & Lịch thanh toán <ArrowUpRight size={14} />
                </button>
              </div>

              <ResourcesFormsTab
                data={resAnalytics}
                loading={loadingTab}
                onNavigate={onNavigate}
                onOpenProfile={(empId) => setProfileModalEmpId(empId)}
                isDirectorOrAdmin={isDirectorOrAdmin}
              />
            </div>
          )}

          {/* TAB 1: ĐIỀU HÀNH — ƯU TIÊN TRUNG TÂM PHÊ DUYỆT & CẢNH BÁO LÊN ĐẦU, LỊCH THÁNG THU GỌN PHÍA DƯỚI */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* 1) HÀNG ĐỢI CẦN XỬ LÝ NGAY + RỦI RO TRỌNG ĐIỂM (LUÔN HIỂN THỊ NGAY TRÊN MÀN HÌNH ĐẦU) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                {/* Cột trái (7 cột): Trung tâm Phê duyệt 1 chạm */}
                <section id="dash-alerts" className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                        <BellRing className="w-4 h-4 text-amber-600" />
                        Trung tâm Phê duyệt & Cảnh báo
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Khẩn</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Cần xử lý</span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#0056B3] border border-blue-200">Nhắc việc</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Ổn định</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          title: 'Dịch vụ quá hạn / sắp hạn',
                          count: (queues?.overdueServices ?? 0) + (queues?.dueSoonServices ?? 0),
                          sub: (queues?.overdueServices ?? 0) > 0 ? `${queues?.overdueServices} quá hạn` : undefined,
                          severity: (queues?.overdueServices ?? 0) > 0 ? 'URGENT' : (queues?.dueSoonServices ?? 0) > 0 ? 'REMINDER' : 'STABLE',
                          view: 'admin-recurring-services',
                        },
                        {
                          title: 'Hạng mục DA chờ nghiệm thu',
                          count: queues?.pendingDeliverables ?? 0,
                          severity: (queues?.pendingDeliverables ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: '__DASH_KPI__',
                        },
                        {
                          title: 'Hợp đồng sắp hết hạn (30N)',
                          count: queues?.expiringContracts ?? 0,
                          severity: (queues?.expiringContracts ?? 0) > 0 ? 'REMINDER' : 'STABLE',
                          view: 'admin-contracts-insurance',
                        },
                        {
                          title: 'Đơn nghỉ phép chờ duyệt',
                          count: queues?.pendingLeaves ?? kpis?.pendingLeaves ?? 0,
                          severity: (queues?.pendingLeaves ?? kpis?.pendingLeaves ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: 'admin-leave',
                        },
                        {
                          title: 'Giải trình công chờ duyệt',
                          count: queues?.pendingRegularizations ?? kpis?.pendingRegularizations ?? 0,
                          severity: (queues?.pendingRegularizations ?? kpis?.pendingRegularizations ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: 'admin-regularization',
                        },
                        {
                          title: 'Phiếu chờ xác nhận ký',
                          count: queues?.pendingFormSubmissions ?? 0,
                          severity: (queues?.pendingFormSubmissions ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: 'admin-forms',
                        },
                        {
                          title: 'Thiết bị / MAC chờ duyệt',
                          count: queues?.pendingDevices ?? kpis?.pendingDevices ?? 0,
                          severity: (queues?.pendingDevices ?? kpis?.pendingDevices ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: 'admin-hr-attendance',
                        },
                        {
                          title: 'Bàn giao nghỉ việc',
                          count: queues?.pendingOffboardings ?? 0,
                          sub: queues?.readyForDirectorOffboardings
                            ? `${queues.readyForDirectorOffboardings} chờ GĐ`
                            : undefined,
                          severity: (queues?.readyForDirectorOffboardings ?? 0) > 0 ? 'URGENT' : (queues?.pendingOffboardings ?? 0) > 0 ? 'ACTION' : 'STABLE',
                          view: 'admin-offboarding',
                        },
                        {
                          title: 'Tài sản cần thu hồi',
                          count: queues?.atRiskAssets ?? 0,
                          severity: (queues?.atRiskAssets ?? 0) > 0 ? 'URGENT' : 'STABLE',
                          view: isDirectorOrAdmin ? '__DASH_ASSETS__' : 'admin-assets',
                        },
                      ].map((card) => {
                        const sevMeta =
                          card.severity === 'URGENT'
                            ? { label: 'Khẩn', badgeCls: 'bg-rose-100 text-rose-700 border-rose-200', boxCls: 'bg-rose-50/45 border-rose-200 hover:border-rose-400', numCls: 'text-rose-700' }
                            : card.severity === 'ACTION'
                            ? { label: 'Cần xử lý', badgeCls: 'bg-amber-100 text-amber-800 border-amber-200', boxCls: 'bg-amber-50/40 border-amber-200 hover:border-amber-400', numCls: 'text-amber-700' }
                            : card.severity === 'REMINDER'
                            ? { label: 'Nhắc việc', badgeCls: 'bg-blue-100 text-[#0056B3] border-blue-200', boxCls: 'bg-blue-50/35 border-blue-200 hover:border-blue-400', numCls: 'text-[#0056B3]' }
                            : { label: 'Ổn định', badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200', boxCls: 'bg-slate-50/60 border-slate-200 hover:border-slate-300', numCls: 'text-slate-900' };

                        return (
                        <button
                          key={card.title}
                          type="button"
                          onClick={() => {
                            if (card.view === '__DASH_ASSETS__') {
                              setActiveTab('resources');
                              setTimeout(() => scrollToSection('dash-assets-section'), 120);
                            } else if (card.view === '__DASH_KPI__') {
                              setActiveTab('kpi');
                            } else {
                              onNavigate(card.view);
                            }
                          }}
                          className={`text-left p-3 rounded-xl border transition hover:shadow-sm flex flex-col justify-between gap-2 ${sevMeta.boxCls}`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="text-xs font-bold text-slate-700 leading-snug">{card.title}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-xl font-black ${sevMeta.numCls}`}>
                              {card.count}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${sevMeta.badgeCls}`}>
                              {card.sub ? `${sevMeta.label} · ${card.sub}` : sevMeta.label}
                            </span>
                          </div>
                        </button>
                      );
                      })}
                    </div>
                  </div>
                </section>

                {/* Cột phải (5 cột): Rủi ro Trọng điểm (Blocker / Quá hạn & Dự án đang chạy) */}
                <section id="dash-projects" className="xl:col-span-5 space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-extrabold text-rose-700 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-rose-600" />
                        Công việc Vướng mắc (Blocker) & Quá hạn
                      </h3>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                        {allInOne?.projectsAndTasks.blockedOrOverdueTasks.length ?? 0} việc
                      </span>
                    </div>

                    {allInOne?.projectsAndTasks.blockedOrOverdueTasks &&
                      allInOne.projectsAndTasks.blockedOrOverdueTasks.length > 0 ? (
                      <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                        {allInOne.projectsAndTasks.blockedOrOverdueTasks.slice(0, 6).map((t) => (
                          <div
                            key={t.id}
                            onClick={() => onNavigate('admin-work-projects')}
                            className="p-2.5 rounded-xl bg-rose-50/40 border border-rose-200/70 hover:bg-rose-50 transition cursor-pointer text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 truncate">{t.title}</span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${t.status === 'BLOCKED' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`}>
                                {t.status === 'BLOCKED' ? 'BLOCKED' : 'QUÁ HẠN'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span>Phụ trách: <strong>{t.assigneeName}</strong></span>
                              <span>Hạn: <strong className="text-rose-700">{formatDateVi(t.dueDate)}</strong></span>
                            </div>
                            {t.blockerReason && (
                              <div className="text-[11px] text-rose-700 italic line-clamp-1">Lý do: {t.blockerReason}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-5 text-center text-xs text-emerald-700 font-semibold">
                        Không có đầu việc vướng mắc hay quá hạn.
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                        <FolderKanban className="w-4 h-4 text-[#0056B3]" />
                        Dự án trọng điểm ({allInOne?.projectsAndTasks.activeProjects ?? 0} đang chạy)
                      </h3>
                      <button
                        type="button"
                        onClick={() => onNavigate('admin-work-projects')}
                        className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
                      >
                        Quản lý dự án <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {allInOne?.projectsAndTasks.projects && allInOne.projectsAndTasks.projects.length > 0 ? (
                      <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                        {allInOne.projectsAndTasks.projects.slice(0, 5).map((p) => {
                          const statusMeta = PROJECT_STATUS_LABELS[p.status] || {
                            label: p.status,
                            cls: 'bg-slate-100 text-slate-700 border-slate-200',
                          };
                          return (
                            <div
                              key={p.id}
                              onClick={() => onNavigate('admin-work-projects')}
                              className="p-2.5 rounded-xl border border-slate-200/80 hover:border-[#0056B3]/40 hover:bg-blue-50/20 transition cursor-pointer space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="font-bold text-xs text-slate-900 truncate">
                                  <span className="font-mono text-[#0056B3] mr-1">[{p.code}]</span>
                                  {p.name}
                                </div>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusMeta.cls}`}>
                                  {statusMeta.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-[#0056B3] rounded-full" style={{ width: `${p.progressPercent}%` }} />
                                </div>
                                <span className="text-[11px] font-extrabold text-slate-800 w-9 text-right">{p.progressPercent}%</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-4 text-center text-xs text-slate-400">Chưa có dự án nào được khởi tạo.</div>
                    )}
                  </div>
                </section>
              </div>

              {/* 2) LỊCH ĐIỀU HÀNH THÁNG HỢP NHẤT — THU GỌN MẶC ĐỊNH ĐỂ KHÔNG ĐẨY KHU PHÊ DUYỆT XUỐNG DƯỚI */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 border-b border-slate-200/80">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 leading-tight">
                        Lịch Điều Hành Tháng {selectedMonth}/{selectedYear}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Sinh nhật · Dịch vụ tới hạn · Hợp đồng hết hạn · Hạn dự án
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMonthlyCalendar((prev) => !prev)}
                    aria-expanded={showMonthlyCalendar}
                    className="btn btn-secondary btn-sm inline-flex items-center gap-1.5 text-xs font-bold"
                  >
                    {showMonthlyCalendar ? (
                      <>
                        <ChevronUp size={14} /> Thu gọn lịch tháng
                      </>
                    ) : (
                      <>
                        <ChevronDown size={14} /> Mở rộng lịch tháng
                      </>
                    )}
                  </button>
                </div>

                {showMonthlyCalendar && (
                  <div className="p-3 sm:p-4">
                    <ExecutiveMonthlyCalendar
                      companyId={selectedCompany?.id}
                      initialMonth={selectedMonth}
                      initialYear={selectedYear}
                      onNavigate={onNavigate}
                      onOpenProfile={(empId) => setProfileModalEmpId(empId)}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: CHẤM CÔNG & NHÂN SỰ (GỘP GỌN KHÔNG TRÙNG LẶP CHART) */}
          {activeTab === 'people' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setPeopleSubTab('attendance-list')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${peopleSubTab === 'attendance-list' ? 'bg-white text-[#0056B3] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    Chuyên cần & Bảng Nhân Viên ({periodShortLabel})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeopleSubTab('hr-contracts')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${peopleSubTab === 'hr-contracts' ? 'bg-white text-[#0056B3] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    Hợp Đồng, Tuyển Dụng & Quỹ Phép
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem('spb_calendar_tab', 'parttime-remote');
                    onNavigate('admin-calendar');
                  }}
                  className="btn btn-secondary btn-sm text-xs"
                >
                  <CalendarDays size={14} /> Xem Lịch Part-time / Remote
                </button>
              </div>

              {peopleSubTab === 'hr-contracts' ? (
                <div className="space-y-5">
                  <HrRecruitmentTab
                    data={hrAnalytics}
                    loading={loadingTab}
                    onNavigate={onNavigate}
                    onOpenProfile={(empId) => setProfileModalEmpId(empId)}
                  />
                  <OperationsAttendanceTab
                    data={opsAnalytics}
                    loading={loadingTab}
                    onNavigate={onNavigate}
                    onOpenKpiTab={() => setActiveTab('kpi')}
                  />
                </div>
              ) : (
                <div className="space-y-5">
                  {/* 2 BIỂU ĐỒ CỐT LÕI DUY NHẤT: XU HƯỚNG CHUYÊN CẦN + SO SÁNH BỘ PHẬN */}
                  <section id="dash-charts" className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-[#0056B3]" />
                            Xu hướng chuyên cần theo ngày — {periodFullLabel}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Tổng số lượt Đúng giờ, Đi trễ và Nghỉ phép từng ngày trong kỳ lọc.
                          </p>
                        </div>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                          {kpis?.totalPunches ?? 0} lượt chấm công
                        </span>
                      </div>
                      <AttendanceTrendChart
                        data={data?.dailyTrend || []}
                        loading={loading}
                        standardStartTime={standardStartTime}
                      />
                    </div>

                    <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-[#0056B3]" />
                            Điểm danh & Báo cáo việc theo Bộ phận
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Đối chiếu ngày {formatDateVi(workDate)} giữa các bộ phận.
                          </p>
                        </div>
                      </div>
                      <DepartmentBarChart rows={allInOne?.workforce.departmentBreakdown || []} />
                    </div>
                  </section>

                  {/* BÁO CÁO CÔNG VIỆC HẰNG NGÀY (DailyWorkLogs) */}
                  <section id="dash-worklog" className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
                    <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                          <ClipboardCheck className="w-4 h-4 text-[#0056B3]" />
                          Báo cáo công việc hằng ngày — {formatDateVi(workDate)}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Đã nộp: <strong className="text-[#0056B3]">{allInOne?.dailyWork.submittedCount ?? 0}</strong>/{allInOne?.dailyWork.totalEmployees ?? 0} NV •
                          Đã check-in: <strong className="text-emerald-700">{allInOne?.dailyWork.punchedCount ?? 0}</strong> •
                          Vướng mắc: <strong className="text-red-600">{allInOne?.dailyWork.blockedCount ?? 0}</strong>
                        </p>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        <DateInput
                          value={workDate}
                          onChange={(val) => val && setWorkDate(val)}
                          className="form-control"
                          style={{ width: '132px', flexShrink: 0 }}
                          inputStyle={{
                            height: '34px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            borderRadius: '8px',
                            paddingLeft: '10px',
                            paddingRight: '28px',
                          }}
                        />
                        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                          <Search className="w-3.5 h-3.5 text-slate-400" style={{ position: 'absolute', left: '10px', pointerEvents: 'none' }} />
                          <input
                            type="text"
                            placeholder="Tìm nhân viên, đầu việc..."
                            value={workSearch}
                            onChange={(e) => setWorkSearch(e.target.value)}
                            className="form-control"
                            style={{ height: '34px', width: '180px', paddingLeft: '30px', paddingRight: '10px', fontSize: '12.5px', borderRadius: '8px' }}
                          />
                        </div>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            height: '34px',
                            padding: '3px',
                            borderRadius: '8px',
                            backgroundColor: '#F1F5F9',
                            border: '1px solid var(--neutral-200)',
                            boxSizing: 'border-box',
                          }}
                        >
                          {[
                            { id: 'ALL', label: 'Tất cả' },
                            { id: 'SUBMITTED', label: 'Đã nộp' },
                            { id: 'NOT_SUBMITTED', label: 'Chưa nộp' },
                            { id: 'BLOCKED', label: 'Blocker' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setWorkFilter(f.id as any)}
                              style={{
                                height: '26px',
                                minHeight: '26px',
                                padding: '0 8px',
                                borderRadius: '6px',
                                border: 'none',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                backgroundColor: workFilter === f.id ? '#FFFFFF' : 'transparent',
                                color: workFilter === f.id ? '#0056B3' : '#475569',
                                boxShadow: workFilter === f.id ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                              }}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <DataTable
                      flat
                      compact
                      stickyHeader
                      data={filteredDailyWork}
                      emptyMessage="Không có dữ liệu báo cáo công việc phù hợp."
                      rowKey={(item) => item.employeeId}
                      defaultPageSize={10}
                      itemLabel="nhân viên"
                      columns={[
                        {
                          key: 'employee',
                          header: 'Nhân viên',
                          render: (item) => (
                            <div>
                              <div className="font-bold text-slate-900">{item.fullName}</div>
                              <div className="text-[11px] text-slate-400">
                                {item.employeeCode} · {item.departmentName}
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'checkin',
                          header: 'Check-in',
                          nowrap: true,
                          render: (item) =>
                            item.hasPunchedIn ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold border border-emerald-200 text-xs">
                                {item.firstInTime}
                                {item.lastOutTime ? ` → ${item.lastOutTime}` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">Chưa vào</span>
                            ),
                        },
                        {
                          key: 'tasks',
                          header: 'Đầu việc trọng tâm trong ngày',
                          render: (item) =>
                            item.hasSubmittedTasks ? (
                              <div className="text-slate-700 line-clamp-2 whitespace-pre-line max-w-[260px] text-xs" title={item.keyTasks || ''}>
                                {item.keyTasks}
                              </div>
                            ) : (
                              <span className="italic text-slate-400 text-xs">Chưa cập nhật báo cáo công việc</span>
                            ),
                        },
                        {
                          key: 'progress',
                          header: 'Tiến độ',
                          width: 112,
                          render: (item) => (
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${item.status === 'BLOCKED'
                                    ? 'bg-red-500'
                                    : item.progressPercent >= 100
                                      ? 'bg-emerald-600'
                                      : 'bg-[#0056B3]'
                                    }`}
                                  style={{ width: `${item.progressPercent}%` }}
                                />
                              </div>
                              <span className="font-bold text-slate-700 w-8 text-right tabular-nums text-xs">{item.progressPercent}%</span>
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          header: 'Trạng thái',
                          align: 'right',
                          nowrap: true,
                          render: (item) => (
                            <>
                              {item.status === 'COMPLETED' && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Hoàn thành
                                </span>
                              )}
                              {item.status === 'IN_PROGRESS' && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#0056B3] border border-blue-200">
                                  Đang làm
                                </span>
                              )}
                              {item.status === 'BLOCKED' && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                  Vướng mắc
                                </span>
                              )}
                              {item.status === 'NOT_SUBMITTED' && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                                  Chưa nộp
                                </span>
                              )}
                            </>
                          ),
                        },
                      ]}
                    />
                  </section>

                  {/* BẢNG NHÂN VIÊN HỢP NHẤT (NHÂN SỰ + CHẤM CÔNG + BÁO CÁO VIỆC + TASK) */}
                  <section id="dash-employees" className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                          <UserCheck className="w-4 h-4 text-[#0056B3]" />
                          Bảng Tổng Hợp Nhân Viên — {periodFullLabel} & Ngày {formatDateVi(workDate)}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Theo dõi đồng bộ chuyên cần tháng, điểm danh hôm nay, báo cáo công việc và tiến độ task trên từng nhân viên.
                        </p>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                          <Search className="w-3.5 h-3.5 text-slate-400" style={{ position: 'absolute', left: '10px', pointerEvents: 'none' }} />
                          <input
                            type="text"
                            placeholder="Tìm mã NV, họ tên, bộ phận..."
                            value={empSearch}
                            onChange={(e) => setEmpSearch(e.target.value)}
                            className="form-control"
                            style={{ height: '34px', width: '210px', paddingLeft: '30px', paddingRight: '10px', fontSize: '12.5px', borderRadius: '8px' }}
                          />
                        </div>

                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: '34px',
                            padding: '3px',
                            borderRadius: '8px',
                            backgroundColor: '#F1F5F9',
                            border: '1px solid var(--neutral-200)',
                            boxSizing: 'border-box',
                            flexWrap: 'wrap',
                          }}
                        >
                          {[
                            { id: 'ALL', label: 'Tất cả' },
                            { id: 'ON_TIME', label: '100% Đúng giờ' },
                            { id: 'LATE', label: 'Có đi trễ' },
                            { id: 'HIGH_LATE', label: 'Trễ ≥ 3 lần' },
                            { id: 'NO_WORKLOG', label: 'Chưa nộp BC việc' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setEmpFilter(f.id as any)}
                              style={{
                                height: '26px',
                                minHeight: '26px',
                                padding: '0 10px',
                                borderRadius: '6px',
                                border: 'none',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                backgroundColor: empFilter === f.id ? '#FFFFFF' : 'transparent',
                                color: empFilter === f.id ? '#0056B3' : '#475569',
                                boxShadow: empFilter === f.id ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                              }}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={handleExportEmployeesCsv}
                          disabled={filteredUnifiedEmployees.length === 0}
                          className="btn btn-secondary btn-sm"
                          style={{
                            height: '34px',
                            minHeight: '34px',
                            padding: '0 12px',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            borderRadius: '8px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <FileSpreadsheet size={14} color="#16A34A" />
                          <span>Xuất CSV</span>
                        </button>
                      </div>
                    </div>

                    <DataTable
                      flat
                      compact
                      data={filteredUnifiedEmployees}
                      emptyMessage="Không có nhân viên nào phù hợp bộ lọc."
                      rowKey={(emp) => emp.employeeId}
                      defaultPageSize={10}
                      itemLabel="nhân viên"
                      columns={[
                        {
                          key: 'stt',
                          header: 'STT',
                          width: 48,
                          align: 'center',
                          render: (_emp, idx) => <span className="text-slate-400 font-semibold">{idx + 1}</span>,
                        },
                        {
                          key: 'employee',
                          header: 'Nhân viên',
                          render: (emp) => (
                            <div>
                              <div className="font-bold text-slate-900">{emp.fullName}</div>
                              <div className="font-mono text-[11px] text-slate-400">{emp.employeeCode}</div>
                            </div>
                          ),
                        },
                        {
                          key: 'department',
                          header: 'Bộ phận / Hình thức',
                          render: (emp) => (
                            <div>
                              <div className="font-semibold text-slate-700">{emp.department}</div>
                              <div className="text-[11px] text-slate-400">
                                {EMPLOYEE_TYPE_LABELS[emp.employeeType] || emp.employeeType}
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'today',
                          header: 'Điểm danh hôm nay',
                          align: 'center',
                          nowrap: true,
                          render: (emp) => (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${emp.todayStatus === 'Đúng giờ' || emp.todayStatus === 'Đã chấm công'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : emp.todayStatus === 'Đi trễ'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : emp.todayStatus === 'Nghỉ phép'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                            >
                              {emp.todayStatus}
                              {emp.todayInTime ? ` (${emp.todayInTime})` : ''}
                            </span>
                          ),
                        },
                        {
                          key: 'punctuality',
                          header: `Chuyên cần (${periodShortLabel})`,
                          align: 'center',
                          nowrap: true,
                          render: (emp) => (
                            <div>
                              <div className="font-extrabold text-slate-900">{emp.punctualityRate}% đúng giờ</div>
                              <div className="text-[11px] text-slate-500">
                                <span className="text-emerald-700 font-semibold">{emp.onTimeCount} đúng</span> ·{' '}
                                <span className={emp.lateCount > 0 ? 'text-red-600 font-bold' : 'text-slate-400'}>
                                  {emp.lateCount} trễ
                                </span>
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'dailyWork',
                          header: 'Báo cáo việc ngày',
                          align: 'center',
                          nowrap: true,
                          render: (emp) =>
                            emp.hasSubmittedTasks ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#0056B3] border border-blue-200">
                                {emp.workProgress}%
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Chưa nộp</span>
                            ),
                        },
                        {
                          key: 'tasks',
                          header: 'Công việc giao',
                          align: 'center',
                          nowrap: true,
                          render: (emp) =>
                            emp.totalTasks > 0 ? (
                              <span className="font-bold text-slate-800">
                                <span className="text-emerald-700">{emp.doneTasks}</span>/{emp.totalTasks}
                                {emp.blockedTasks > 0 && <span className="text-red-600 ml-1">({emp.blockedTasks}!)</span>}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            ),
                        },
                        {
                          key: 'actions',
                          header: 'Thao tác',
                          width: 85,
                          align: 'right',
                          nowrap: true,
                          render: (emp) => (
                            <TableActionButtons
                              extraActions={[
                                {
                                  key: 'profile-360',
                                  label: 'Xem Hồ sơ 360°',
                                  icon: <Eye size={14} />,
                                  variant: 'primary',
                                  onClick: () => setProfileModalEmpId(emp.employeeId),
                                },
                                {
                                  key: 'timesheet',
                                  label: 'Xem bảng công chi tiết',
                                  icon: <CalendarDays size={14} />,
                                  onClick: () => {
                                    localStorage.setItem('hr_selected_employee_id', emp.employeeId.toString());
                                    onNavigate('admin-employee-timesheet');
                                  },
                                },
                              ]}
                            />
                          ),
                        },
                      ]}
                    />

                    {/* Chi tiết đi trễ trong tháng (mở rộng khi cần) */}
                    <div className="border-t border-slate-200 bg-slate-50/50">
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowLateDetails((v) => !v)}
                          className="inline-flex items-center gap-2 text-xs font-extrabold text-red-700 hover:underline"
                        >
                          <AlertCircle className="w-4 h-4" />
                          <span>Chi tiết các lần đi trễ ({periodFullLabel}) — {data?.lateDetails?.length ?? 0} lượt</span>
                          {showLateDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>

                        {showLateDetails && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input
                              type="text"
                              placeholder="Tìm mã NV, tên, ngày..."
                              value={lateSearch}
                              onChange={(e) => setLateSearch(e.target.value)}
                              className="form-control"
                              style={{ height: '34px', width: '190px', padding: '0 10px', fontSize: '12.5px', borderRadius: '8px' }}
                            />
                            <button
                              type="button"
                              onClick={handleExportLateDetailsCsv}
                              disabled={filteredLateDetails.length === 0}
                              className="btn btn-secondary btn-sm"
                              style={{
                                height: '34px',
                                minHeight: '34px',
                                padding: '0 12px',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                borderRadius: '8px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              <FileSpreadsheet size={13} color="#DC2626" />
                              <span>Xuất CSV Trễ</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {showLateDetails && (
                        <div className="border-t border-slate-200 bg-white">
                          <DataTable
                            flat
                            compact
                            data={filteredLateDetails}
                            emptyMessage="Không có lượt đi trễ nào."
                            rowKey={(item, idx) => `${item.employeeCode}_${item.workDate}_${idx}`}
                            defaultPageSize={10}
                            itemLabel="lượt đi trễ"
                            columns={[
                              {
                                key: 'date',
                                header: 'Ngày',
                                nowrap: true,
                                render: (item) => <span className="font-semibold">{item.workDateFormatted} ({item.dayOfWeek})</span>,
                              },
                              {
                                key: 'emp',
                                header: 'Nhân viên',
                                render: (item) => (
                                  <div>
                                    <span className="font-bold text-slate-900">{item.fullName}</span>{' '}
                                    <span className="font-mono text-[11px] text-slate-400">({item.employeeCode})</span>
                                  </div>
                                ),
                              },
                              { key: 'dept', header: 'Bộ phận', render: (item) => <span className="text-slate-500">{item.department}</span> },
                              {
                                key: 'time',
                                header: 'Giờ chuẩn / Thực tế',
                                align: 'center',
                                nowrap: true,
                                render: (item) => (
                                  <span>
                                    {item.standardTime} → <strong className="text-red-600">{item.inTime}</strong>
                                  </span>
                                ),
                              },
                              {
                                key: 'lateMin',
                                header: 'Phút trễ',
                                align: 'center',
                                nowrap: true,
                                render: (item) => <span className="font-bold text-red-600">+{item.lateMinutes} phút</span>,
                              },
                              {
                                key: 'explanation',
                                header: 'Giải trình',
                                align: 'right',
                                nowrap: true,
                                render: (item) =>
                                  item.hasExplanation ? (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.explanationStatus === 'APPROVED'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-amber-50 text-amber-800'
                                        }`}
                                    >
                                      {item.explanationStatus === 'APPROVED' ? 'Đã duyệt' : 'Chờ duyệt'}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Chưa có</span>
                                  ),
                              },
                            ]}
                          />
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}

          {/* MODAL XEM NHANH HỒ SƠ 360° */}
        </>
      )}
      {profileModalEmpId !== null && (
        <EmployeeProfile360Modal
          employeeId={profileModalEmpId}
          isOpen={true}
          onClose={() => setProfileModalEmpId(null)}
        />
      )}
    </div>
  );
};
