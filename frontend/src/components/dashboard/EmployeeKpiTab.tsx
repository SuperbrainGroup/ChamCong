import React, { useMemo, useState } from 'react';
import {
  Award,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Search,
  ShieldAlert,
  Target,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { DataTable } from '../DataTable';
import { TableActionButtons } from '../TableActionButtons';
import { DashboardTabSkeleton, EmptyState } from '../ui/DesignPrimitives';
import {
  DonutBreakdownChart,
  StackedHorizontalBarChart,
  VerticalBarChart,
} from './DashboardCharts';

export interface EmployeeCurrentTask {
  id: number;
  title: string;
  status: string;
  progressPercent: number;
  dueDate: string;
  isOverdue: boolean;
  projectName?: string;
  origin: 'REQUIREMENT' | 'PROJECT' | 'RECURRING' | 'ADHOC' | string;
}

export interface EmployeeKpiRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  positionTitle: string;
  totalTasks: number;
  doneTasks: number;
  doneOnTimeTasks: number;
  doneLateTasks: number;
  inProgressTasks: number;
  todoTasks: number;
  blockedTasks: number;
  overdueTasks: number;
  requirementTasks: number;
  projectTasks: number;
  recurringTasks: number;
  adhocTasks: number;
  totalRequirements: number;
  coveredRequirements: number;
  missingCoreRequirements?: Array<{ id: number; requirementTitle: string }>;
  completionRate: number;
  onTimeRate: number;
  requirementRate: number;
  punctualityRate: number;
  dailyLogDays: number;
  latestDailyTask?: string | null;
  kpiScore: number;
  kpiTier: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_IMPROVEMENT' | 'NO_TASKS' | string;
  currentTasks: EmployeeCurrentTask[];
  overdueTitles: string[];
}

export interface PendingDeliverableItem {
  id: number;
  projectId: number;
  projectCode: string;
  projectName: string;
  departmentName: string;
  leadName: string;
  title: string;
  dueDate: string;
  status: string;
  evidenceFileUrl?: string | null;
  directorNote?: string | null;
}

export interface EmployeeKpiAnalyticsData {
  month: number;
  year: number;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  summary: {
    totalEmployees: number;
    employeesWithTasks: number;
    totalTasks: number;
    doneTasks: number;
    doneOnTimeTasks: number;
    doneLateTasks: number;
    inProgressTasks: number;
    todoTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    requirementTasks: number;
    projectTasks: number;
    recurringTasks: number;
    adhocTasks: number;
    overallCompletionRate: number;
    overallOnTimeRate: number;
    overallRequirementRate: number;
    avgKpiScore: number;
  };
  kpiTierDistribution: {
    excellent: number;
    good: number;
    average: number;
    needsImprovement: number;
    noTasks: number;
  };
  departmentKpiSummary: Array<{
    departmentName: string;
    employeeCount: number;
    totalTasks: number;
    doneTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    requirementTasks: number;
    adhocTasks: number;
    completionRate: number;
    avgKpiScore: number;
  }>;
  pendingDeliverables?: PendingDeliverableItem[];
  employees: EmployeeKpiRow[];
}

interface EmployeeKpiTabProps {
  data: EmployeeKpiAnalyticsData | null;
  loading: boolean;
  onNavigate: (view: string) => void;
  onOpenProfile: (empId: number) => void;
  isDirectorOrAdmin?: boolean;
  onRefresh?: () => void;
}

const KPI_TIER_META: Record<string, { label: string; color: string; badgeCls: string }> = {
  EXCELLENT: {
    label: 'Xuất sắc',
    color: '#16A34A',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  GOOD: {
    label: 'Tốt',
    color: '#0056B3',
    badgeCls: 'bg-blue-50 text-[#0056B3] border-blue-200',
  },
  AVERAGE: {
    label: 'Đạt',
    color: '#F59E0B',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  NEEDS_IMPROVEMENT: {
    label: 'Cần cải thiện',
    color: '#DC2626',
    badgeCls: 'bg-red-50 text-red-700 border-red-200',
  },
  NO_TASKS: {
    label: 'Chưa giao việc',
    color: '#94A3B8',
    badgeCls: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

const ORIGIN_BADGE: Record<string, { short: string; cls: string }> = {
  REQUIREMENT: { short: 'YC vị trí', cls: 'bg-blue-50 text-[#0056B3] border-blue-200' },
  PROJECT: { short: 'Dự án', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  RECURRING: { short: 'Định kỳ', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  ADHOC: { short: 'Phát sinh', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
};

const LoadingState: React.FC = () => (
  <DashboardTabSkeleton cards={6} label="Đang tổng hợp dữ liệu KPI & công việc nhân viên..." />
);

export const EmployeeKpiTab: React.FC<EmployeeKpiTabProps> = ({
  data,
  loading,
  onNavigate,
  onOpenProfile,
  isDirectorOrAdmin = false,
  onRefresh,
}) => {
  const toast = useToast();
  const [chartSort, setChartSort] = useState<'MOST_TASKS' | 'MOST_OVERDUE' | 'HIGHEST_KPI' | 'LOWEST_KPI'>('MOST_TASKS');
  const [showAllInChart, setShowAllInChart] = useState(false);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'OVERDUE' | 'EXCELLENT' | 'NEEDS_IMPROVEMENT' | 'NO_TASKS'>('ALL');
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const handleReviewDeliverable = async (item: PendingDeliverableItem, decision: 'APPROVED' | 'REJECTED') => {
    const note =
      decision === 'REJECTED'
        ? window.prompt('Nhập lý do trả lại hạng mục để chỉnh sửa:')?.trim()
        : '';
    if (decision === 'REJECTED' && !note) return;
    setReviewingId(item.id);
    try {
      await api.post(`/project-deliverables/${item.id}/review`, {
        decision,
        directorNote: note || null,
      });
      toast.success(decision === 'APPROVED' ? 'Đã nghiệm thu hạng mục thành công.' : 'Đã trả hạng mục để chỉnh sửa.');
      onRefresh?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật kết quả nghiệm thu.');
    } finally {
      setReviewingId(null);
    }
  };

  const sortedForChart = useMemo(() => {
    const list = [...(data?.employees || [])].filter((e) => e.totalTasks > 0 || chartSort === 'LOWEST_KPI');
    if (chartSort === 'MOST_TASKS') {
      list.sort((a, b) => b.totalTasks - a.totalTasks || b.doneTasks - a.doneTasks);
    } else if (chartSort === 'MOST_OVERDUE') {
      list.sort((a, b) => b.overdueTasks - a.overdueTasks || b.blockedTasks - a.blockedTasks || b.totalTasks - a.totalTasks);
    } else if (chartSort === 'HIGHEST_KPI') {
      list.sort((a, b) => b.kpiScore - a.kpiScore || b.doneTasks - a.doneTasks);
    } else {
      list.sort((a, b) => (a.totalTasks === 0 ? 1 : 0) - (b.totalTasks === 0 ? 1 : 0) || a.kpiScore - b.kpiScore);
    }
    return showAllInChart ? list : list.slice(0, 10);
  }, [data?.employees, chartSort, showAllInChart]);

  const filteredTableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.employees || []).filter((e) => {
      if (
        q &&
        !e.fullName.toLowerCase().includes(q) &&
        !e.employeeCode.toLowerCase().includes(q) &&
        !e.departmentName.toLowerCase().includes(q) &&
        !(e.positionTitle || '').toLowerCase().includes(q) &&
        !e.currentTasks.some((t) => t.title.toLowerCase().includes(q))
      ) {
        return false;
      }
      if (tierFilter === 'OVERDUE') return e.overdueTasks > 0 || e.blockedTasks > 0;
      if (tierFilter === 'EXCELLENT') return e.kpiTier === 'EXCELLENT';
      if (tierFilter === 'NEEDS_IMPROVEMENT') return e.kpiTier === 'NEEDS_IMPROVEMENT';
      if (tierFilter === 'NO_TASKS') return e.totalTasks === 0;
      return true;
    });
  }, [data?.employees, search, tierFilter]);

  if (loading && !data) return <LoadingState />;
  if (!data) return null;

  const s = data.summary;
  const periodLabel = data.periodLabel || `Tháng ${data.month}/${data.year}`;
  const maxEmpTasks = Math.max(1, ...sortedForChart.map((e) => e.totalTasks));

  const workOriginSegments = [
    { key: 'REQ', label: 'Theo Yêu cầu vị trí', value: s.requirementTasks, color: '#0056B3' },
    { key: 'PROJ', label: 'Theo Dự án', value: s.projectTasks, color: '#7C3AED' },
    { key: 'REC', label: 'Việc Định kỳ', value: s.recurringTasks, color: '#0D9488' },
    { key: 'ADHOC', label: 'Việc Phát sinh', value: s.adhocTasks, color: '#F59E0B' },
  ];

  const kpiTierSegments = [
    { key: 'EXCELLENT', label: 'Xuất sắc (≥ 85đ)', value: data.kpiTierDistribution.excellent, color: '#16A34A' },
    { key: 'GOOD', label: 'Tốt (70–84đ)', value: data.kpiTierDistribution.good, color: '#0056B3' },
    { key: 'AVERAGE', label: 'Đạt (50–69đ)', value: data.kpiTierDistribution.average, color: '#F59E0B' },
    { key: 'NEEDS_IMPROVEMENT', label: 'Cần cải thiện (< 50đ)', value: data.kpiTierDistribution.needsImprovement, color: '#DC2626' },
    { key: 'NO_TASKS', label: 'Chưa có việc giao', value: data.kpiTierDistribution.noTasks, color: '#94A3B8' },
  ];

  const handleExportKpiCsv = () => {
    if (filteredTableRows.length === 0) return;
    const headers = [
      'STT',
      'Mã NV',
      'Họ Và Tên',
      'Bộ Phận',
      'Chức Danh',
      'Tổng Việc',
      'Hoàn Thành',
      'Hoàn Thành Đúng Hạn',
      'Đang Làm',
      'Chờ Làm',
      'Vướng Mắc (Blocker)',
      'Quá Hạn',
      'Theo Yêu Cầu Vị Trí',
      'Theo Dự Án',
      'Định Kỳ',
      'Phát Sinh',
      'Tỷ Lệ Hoàn Thành (%)',
      'Đúng Hạn SLA (%)',
      'Chuyên Cần (%)',
      'Điểm KPI (/100)',
      'Xếp Loại',
    ];
    const rows = filteredTableRows.map((e, i) => [
      i + 1,
      e.employeeCode,
      e.fullName,
      e.departmentName,
      e.positionTitle,
      e.totalTasks,
      e.doneTasks,
      e.doneOnTimeTasks,
      e.inProgressTasks,
      e.todoTasks,
      e.blockedTasks,
      e.overdueTasks,
      e.requirementTasks,
      e.projectTasks,
      e.recurringTasks,
      e.adhocTasks,
      `${e.completionRate}%`,
      `${e.onTimeRate}%`,
      `${e.punctualityRate}%`,
      e.totalTasks > 0 ? e.kpiScore : '-',
      KPI_TIER_META[e.kpiTier]?.label || e.kpiTier,
    ]);
    const bom = '\uFEFF';
    const csvContent = [
      headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Bao_Cao_KPI_Nhan_Vien_${data.fromDate || ''}_${data.toDate || ''}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5">
      {/* 1. DẢI 6 THẺ KPI TÓM TẮT NHANH */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tổng Đầu Việc</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{s.totalTasks}</div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0056B3] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            <strong className="text-slate-800">{s.employeesWithTasks}</strong>/{s.totalEmployees} NV đang có việc
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Hoàn Thành</div>
              <div className="text-2xl font-black text-emerald-600 mt-1">
                {s.doneTasks}
                <span className="text-xs font-bold text-slate-500 ml-1">({s.overallCompletionRate}%)</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Đúng hạn: <strong className="text-emerald-700">{s.doneOnTimeTasks}</strong> · Trễ:{' '}
            <strong className="text-amber-700">{s.doneLateTasks}</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Đang Làm / Chờ</div>
              <div className="text-2xl font-black text-[#0056B3] mt-1">{s.inProgressTasks + s.todoTasks}</div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0056B3] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Đang làm: <strong className="text-[#0056B3]">{s.inProgressTasks}</strong> · Blocker:{' '}
            <strong className="text-red-600">{s.blockedTasks}</strong>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-2xs ${
            s.overdueTasks > 0 ? 'bg-red-50/50 border-red-200' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className={`text-[11px] font-bold uppercase tracking-wider ${s.overdueTasks > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                Việc Quá Hạn
              </div>
              <div className={`text-2xl font-black mt-1 ${s.overdueTasks > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                {s.overdueTasks}
              </div>
            </div>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                s.overdueTasks > 0 ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/60 text-[11px] text-slate-600">
            Tỷ lệ đúng hạn SLA: <strong className="text-slate-900">{s.overallOnTimeRate}%</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Yêu Cầu vs Phát Sinh</div>
              <div className="text-2xl font-black text-violet-700 mt-1">
                {s.requirementTasks}
                <span className="text-xs font-bold text-slate-400 mx-1">/</span>
                <span className="text-amber-600">{s.adhocTasks}</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Dự án: <strong className="text-violet-700">{s.projectTasks}</strong> · Định kỳ:{' '}
            <strong className="text-teal-700">{s.recurringTasks}</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Điểm KPI Trung Bình</div>
              <div className="text-2xl font-black text-[#0056B3] mt-1">
                {s.avgKpiScore}
                <span className="text-xs font-semibold text-slate-400">/100</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Xuất sắc: <strong className="text-emerald-700">{data.kpiTierDistribution.excellent}</strong> · Yếu:{' '}
            <strong className="text-red-600">{data.kpiTierDistribution.needsImprovement}</strong>
          </div>
        </div>
      </div>

      {/* 2. HÀNG BIỂU ĐỒ 1: KHỐI LƯỢNG & TRẠNG THÁI THEO NHÂN VIÊN + NGUỒN CÔNG VIỆC */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0056B3]" />
                Khối lượng & Tiến độ Công việc theo Nhân viên — {periodLabel}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                So sánh trực tiếp ai đang ôm nhiều việc, hoàn thành bao nhiêu, tồn đọng hay quá hạn bao nhiêu.
              </p>
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: '32px',
                padding: '3px',
                borderRadius: '8px',
                backgroundColor: '#F1F5F9',
                border: '1px solid var(--neutral-200)',
              }}
            >
              {[
                { id: 'MOST_TASKS', label: 'Nhiều việc nhất' },
                { id: 'MOST_OVERDUE', label: 'Quá hạn nhiều' },
                { id: 'HIGHEST_KPI', label: 'KPI cao' },
                { id: 'LOWEST_KPI', label: 'KPI thấp' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartSort(opt.id as any)}
                  style={{
                    height: '24px',
                    minHeight: '24px',
                    padding: '0 8px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    backgroundColor: chartSort === opt.id ? '#FFFFFF' : 'transparent',
                    color: chartSort === opt.id ? '#0056B3' : '#475569',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-600 mb-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" /> Hoàn thành
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0056B3]" /> Đang làm / Chờ làm (trong hạn)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" /> Quá hạn / Vướng mắc
            </span>
          </div>

          {sortedForChart.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Chưa có công việc nào trong kỳ lọc"
              description="Thử mở rộng khoảng thời gian hoặc chọn Tất cả bộ phận để xem tiến độ công việc nhân viên."
            />
          ) : (
            <div className="space-y-2.5">
              {sortedForChart.map((emp) => {
                const riskCount = Math.min(emp.totalTasks - emp.doneTasks, Math.max(emp.overdueTasks, emp.blockedTasks));
                const activeOnTrack = Math.max(0, emp.totalTasks - emp.doneTasks - riskCount);
                const barWidthPct = emp.totalTasks > 0 ? Math.max(8, (emp.totalTasks / maxEmpTasks) * 100) : 0;
                const doneSeg = emp.totalTasks > 0 ? (emp.doneTasks / emp.totalTasks) * 100 : 0;
                const activeSeg = emp.totalTasks > 0 ? (activeOnTrack / emp.totalTasks) * 100 : 0;
                const riskSeg = emp.totalTasks > 0 ? (riskCount / emp.totalTasks) * 100 : 0;
                const tierMeta = KPI_TIER_META[emp.kpiTier] || KPI_TIER_META.NO_TASKS;

                return (
                  <div
                    key={emp.employeeId}
                    onClick={() => onOpenProfile(emp.employeeId)}
                    className="group cursor-pointer rounded-xl px-2.5 py-1.5 hover:bg-slate-50 transition"
                    title={`Nhấn để xem Hồ sơ 360° của ${emp.fullName}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-slate-900 truncate group-hover:text-[#0056B3]">
                          {emp.fullName}
                        </span>
                        <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
                          {emp.departmentName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums text-[11px]">
                        <span className="font-bold text-emerald-700">{emp.doneTasks} xong</span>
                        <span className="text-slate-300">/</span>
                        <span className="font-extrabold text-slate-800">{emp.totalTasks} việc</span>
                        {emp.overdueTasks > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-extrabold border border-red-200">
                            {emp.overdueTasks} quá hạn
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded border font-extrabold ${tierMeta.badgeCls}`}>
                          {emp.totalTasks > 0 ? `${emp.kpiScore}đ` : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full flex rounded-full overflow-hidden transition-all duration-300"
                        style={{ width: `${barWidthPct}%` }}
                      >
                        {doneSeg > 0 && (
                          <div
                            style={{ width: `${doneSeg}%`, backgroundColor: '#16A34A' }}
                            title={`Hoàn thành: ${emp.doneTasks} việc (${emp.doneOnTimeTasks} đúng hạn)`}
                          />
                        )}
                        {activeSeg > 0 && (
                          <div
                            style={{ width: `${activeSeg}%`, backgroundColor: '#0056B3' }}
                            title={`Đang làm / Chờ làm: ${activeOnTrack} việc`}
                          />
                        )}
                        {riskSeg > 0 && (
                          <div
                            style={{ width: `${riskSeg}%`, backgroundColor: '#DC2626' }}
                            title={`Quá hạn: ${emp.overdueTasks} · Blocker: ${emp.blockedTasks}`}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {data.employees.filter((e) => e.totalTasks > 0).length > 10 && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllInChart((v) => !v)}
                    className="text-xs font-bold text-[#0056B3] hover:underline"
                    style={{ minHeight: '24px' }}
                  >
                    {showAllInChart
                      ? 'Thu gọn (Top 10 nhân viên)'
                      : `Xem tất cả ${data.employees.filter((e) => e.totalTasks > 0).length} nhân viên có công việc`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-[#0056B3]" />
                Cơ cấu Nguồn Công việc
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân biệt việc theo Yêu cầu vị trí, Dự án, Định kỳ và việc Phát sinh ngoài kế hoạch.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-position-requirements')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1 shrink-0"
              style={{ minHeight: '24px' }}
            >
              Yêu cầu vị trí <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <DonutBreakdownChart
            segments={workOriginSegments}
            centerValue={s.totalTasks}
            centerLabel="Đầu việc"
            emptyText="Chưa có dữ liệu phân loại công việc"
          />

          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">Đúng trọng tâm (YC + DA + ĐK)</div>
              <div className="text-sm font-black text-[#0056B3]">
                {s.totalTasks > 0
                  ? `${Math.round(((s.requirementTasks + s.projectTasks + s.recurringTasks) * 100) / s.totalTasks)}%`
                  : '0%'}{' '}
                <span className="text-[11px] font-semibold text-slate-500">
                  ({s.requirementTasks + s.projectTasks + s.recurringTasks} việc)
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-100 px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">Tỷ trọng việc Phát sinh</div>
              <div className="text-sm font-black text-amber-700">
                {s.totalTasks > 0 ? `${Math.round((s.adhocTasks * 100) / s.totalTasks)}%` : '0%'}{' '}
                <span className="text-[11px] font-semibold text-slate-500">({s.adhocTasks} việc)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. HÀNG BIỂU ĐỒ 2: TỶ TRỌNG YÊU CẦU VỊ TRÍ VS PHÁT SINH TỪNG NV + PHÂN LOẠI KPI */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-violet-700" />
              Cơ cấu Việc Yêu cầu vị trí vs Phát sinh theo từng Nhân viên
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Giúp Giám đốc nhận diện ai đang tập trung đúng mô tả công việc vị trí, ai đang xử lý quá nhiều việc phát sinh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 text-[11px] font-bold text-slate-600 mb-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0056B3]" /> Yêu cầu vị trí
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#7C3AED]" /> Dự án
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0D9488]" /> Định kỳ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" /> Phát sinh
            </span>
          </div>

          {sortedForChart.filter((e) => e.totalTasks > 0).length === 0 ? (
            <div className="h-[190px] flex items-center justify-center text-sm text-slate-400">
              Chưa có công việc để phân tích cơ cấu.
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedForChart
                .filter((e) => e.totalTasks > 0)
                .map((emp) => {
                  const reqPct = (emp.requirementTasks / emp.totalTasks) * 100;
                  const projPct = (emp.projectTasks / emp.totalTasks) * 100;
                  const recPct = (emp.recurringTasks / emp.totalTasks) * 100;
                  const adhocPct = (emp.adhocTasks / emp.totalTasks) * 100;

                  return (
                    <div key={emp.employeeId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-800 truncate">{emp.fullName}</span>
                        <span className="text-[11px] text-slate-600 shrink-0 tabular-nums">
                          <strong className="text-[#0056B3]">YC {emp.requirementTasks}</strong> ·{' '}
                          <strong className="text-violet-700">DA {emp.projectTasks}</strong> ·{' '}
                          <strong className="text-teal-700">ĐK {emp.recurringTasks}</strong> ·{' '}
                          <strong className="text-amber-700">PS {emp.adhocTasks}</strong>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                        {reqPct > 0 && (
                          <div
                            style={{ width: `${reqPct}%`, backgroundColor: '#0056B3' }}
                            title={`Theo Yêu cầu vị trí: ${emp.requirementTasks} (${Math.round(reqPct)}%)`}
                          />
                        )}
                        {projPct > 0 && (
                          <div
                            style={{ width: `${projPct}%`, backgroundColor: '#7C3AED' }}
                            title={`Theo Dự án: ${emp.projectTasks} (${Math.round(projPct)}%)`}
                          />
                        )}
                        {recPct > 0 && (
                          <div
                            style={{ width: `${recPct}%`, backgroundColor: '#0D9488' }}
                            title={`Việc Định kỳ: ${emp.recurringTasks} (${Math.round(recPct)}%)`}
                          />
                        )}
                        {adhocPct > 0 && (
                          <div
                            style={{ width: `${adhocPct}%`, backgroundColor: '#F59E0B' }}
                            title={`Việc Phát sinh: ${emp.adhocTasks} (${Math.round(adhocPct)}%)`}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600" />
              Phân loại Xếp hạng KPI Nhân viên
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Phân bố nhân sự theo mức điểm KPI tổng hợp trong kỳ {periodLabel}.
            </p>
          </div>

          <DonutBreakdownChart
            segments={kpiTierSegments}
            centerValue={`${s.avgKpiScore}đ`}
            centerLabel="KPI TB"
            emptyText="Chưa có dữ liệu chấm điểm KPI"
          />

          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
            <strong className="text-slate-700">Công thức KPI (/100đ):</strong> 45% Tỷ lệ hoàn thành việc + 25% Đúng hạn
            (SLA) + 15% Đúng kế hoạch/Yêu cầu vị trí + 15% Chuyên cần chấm công.
          </div>
        </div>
      </div>

      {/* 4. HÀNG BIỂU ĐỒ 3: SO SÁNH KPI & TIẾN ĐỘ THEO BỘ PHẬN */}
      {data.departmentKpiSummary.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="mb-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0056B3]" />
                Điểm KPI Trung bình theo Bộ phận
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">So sánh hiệu suất tổng thể giữa các phòng ban.</p>
            </div>
            <VerticalBarChart
              items={data.departmentKpiSummary.slice(0, 8).map((d) => ({
                key: d.departmentName,
                label: d.departmentName,
                value: Math.round(d.avgKpiScore),
                subLabel: `${d.doneTasks}/${d.totalTasks} việc`,
                color:
                  d.avgKpiScore >= 85
                    ? '#16A34A'
                    : d.avgKpiScore >= 70
                    ? '#0056B3'
                    : d.avgKpiScore >= 50
                    ? '#F59E0B'
                    : '#DC2626',
              }))}
              formatValue={(v) => `${v}đ`}
              emptyText="Chưa có điểm KPI theo bộ phận"
            />
          </div>

          <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="mb-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-emerald-600" />
                Tỷ lệ Hoàn thành & Quá hạn theo Bộ phận
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Đối chiếu tiến độ hoàn thành công việc và tồn đọng quá hạn.</p>
            </div>
            <StackedHorizontalBarChart
              mode="stacked"
              legend={[
                { label: 'Đã hoàn thành', color: '#16A34A' },
                { label: 'Quá hạn', color: '#DC2626' },
              ]}
              rows={data.departmentKpiSummary.map((d) => {
                const overduePct = d.totalTasks > 0 ? Math.round((d.overdueTasks * 100) / d.totalTasks) : 0;
                return {
                  key: d.departmentName,
                  label: `${d.departmentName} (${d.employeeCount} NV)`,
                  rightMeta: `${d.doneTasks}/${d.totalTasks} xong (${d.completionRate}%) · ${d.overdueTasks} quá hạn`,
                  primaryPct: d.completionRate,
                  primaryColor: '#16A34A',
                  primaryTitle: `Hoàn thành: ${d.doneTasks}/${d.totalTasks} (${d.completionRate}%)`,
                  secondaryPct: overduePct,
                  secondaryColor: '#DC2626',
                  secondaryTitle: `Quá hạn: ${d.overdueTasks} việc (${overduePct}%)`,
                };
              })}
              emptyText="Chưa có dữ liệu bộ phận"
            />
          </div>
        </div>
      )}

      {/* 4.5. HẠNG MỤC DỰ ÁN CHỜ BAN GIÁM ĐỐC NGHIỆM THU (GỘP TỪ GIÁM SÁT ĐÁP ỨNG CÔNG VIỆC) */}
      {(data.pendingDeliverables?.length ?? 0) > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-amber-100 bg-amber-50/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-amber-600" />
                Hạng mục Dự án chờ Ban Giám Đốc nghiệm thu ({data.pendingDeliverables!.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Xem file sản phẩm bàn giao và phê duyệt nghiệm thu hoặc trả chỉnh sửa trực tiếp ngay trên Dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-work-projects')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
              style={{ minHeight: '24px' }}
            >
              Quản lý Dự án <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data.pendingDeliverables!.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 p-3.5 flex flex-col justify-between gap-3 hover:border-[#0056B3]/40 transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#0056B3] font-mono text-[10px] font-black">
                      {item.projectCode}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">Hạn {item.dueDate}</span>
                  </div>
                  <div className="mt-2 text-xs font-extrabold text-slate-900">{item.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 truncate" title={item.projectName}>
                    {item.projectName} · {item.departmentName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Chủ trì: <strong className="text-slate-700">{item.leadName}</strong>
                  </div>
                  {item.evidenceFileUrl && (
                    <a
                      href={item.evidenceFileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#0056B3] hover:underline"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" /> Mở file sản phẩm
                    </a>
                  )}
                </div>

                {isDirectorOrAdmin && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={reviewingId === item.id}
                      onClick={() => void handleReviewDeliverable(item, 'REJECTED')}
                      className="btn btn-secondary btn-sm"
                      style={{
                        height: '32px',
                        minHeight: '32px',
                        fontSize: '12px',
                        color: '#BE123C',
                        borderColor: '#FECDD3',
                        backgroundColor: '#FFF1F2',
                      }}
                    >
                      Trả chỉnh sửa
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === item.id}
                      onClick={() => void handleReviewDeliverable(item, 'APPROVED')}
                      className="btn btn-primary btn-sm"
                      style={{
                        height: '32px',
                        minHeight: '32px',
                        fontSize: '12px',
                        backgroundColor: '#15803D',
                        borderColor: '#15803D',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Nghiệm thu
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. BẢNG CHI TIẾT: AI ĐANG LÀM GÌ & BẢNG ĐIỂM KPI NHÂN VIÊN */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0056B3]" />
              Bảng Theo Dõi: Ai Đang Làm Gì & Điểm KPI Nhân Viên ({filteredTableRows.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Xem chi tiết đầu việc đang thực hiện, số việc hoàn thành, quá hạn, yêu cầu vị trí vs phát sinh và điểm KPI từng người.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <Search className="w-3.5 h-3.5 text-slate-400" style={{ position: 'absolute', left: '10px', pointerEvents: 'none' }} />
              <input
                type="text"
                placeholder="Tìm nhân viên, bộ phận, tên việc..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="form-control"
                style={{ height: '34px', width: '220px', paddingLeft: '30px', paddingRight: '10px', fontSize: '12.5px', borderRadius: '8px' }}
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
                flexWrap: 'wrap',
              }}
            >
              {[
                { id: 'ALL', label: 'Tất cả' },
                { id: 'OVERDUE', label: 'Có quá hạn / Blocker' },
                { id: 'EXCELLENT', label: 'Xuất sắc' },
                { id: 'NEEDS_IMPROVEMENT', label: 'Cần cải thiện' },
                { id: 'NO_TASKS', label: 'Chưa có việc' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTierFilter(f.id as any)}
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
                    backgroundColor: tierFilter === f.id ? '#FFFFFF' : 'transparent',
                    color: tierFilter === f.id ? '#0056B3' : '#475569',
                    boxShadow: tierFilter === f.id ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportKpiCsv}
              disabled={filteredTableRows.length === 0}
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
              <span>Xuất CSV KPI</span>
            </button>
          </div>
        </div>

        <DataTable
          flat
          compact
          data={filteredTableRows}
          emptyMessage="Không có nhân viên nào phù hợp bộ lọc KPI."
          rowKey={(e) => e.employeeId}
          defaultPageSize={10}
          itemLabel="nhân viên"
          columns={[
            {
              key: 'emp',
              header: 'Nhân viên',
              render: (e) => (
                <div>
                  <div className="font-bold text-slate-900">{e.fullName}</div>
                  <div className="text-[11px] text-slate-400">
                    {e.employeeCode} · {e.departmentName}
                    {e.positionTitle ? ` · ${e.positionTitle}` : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'doing',
              header: 'Đang làm gì (Việc đang mở)',
              render: (e) =>
                e.currentTasks.length > 0 ? (
                  <div className="space-y-1 max-w-[300px]">
                    {e.currentTasks.map((t) => {
                      const orig = ORIGIN_BADGE[t.origin] || ORIGIN_BADGE.ADHOC;
                      return (
                        <div key={t.id} className="flex items-center gap-1.5 text-[11px] leading-snug">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              t.status === 'BLOCKED' || t.isOverdue
                                ? 'bg-red-500'
                                : t.status === 'IN_PROGRESS'
                                ? 'bg-[#0056B3]'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span className="font-semibold text-slate-800 truncate" title={t.title}>
                            {t.title}
                          </span>
                          <span className={`px-1 py-0.2 rounded border text-[9.5px] font-bold shrink-0 ${orig.cls}`}>
                            {orig.short}
                          </span>
                          <span
                            className={`text-[10px] font-bold shrink-0 tabular-nums ${
                              t.isOverdue ? 'text-red-600' : 'text-slate-400'
                            }`}
                          >
                            {t.dueDate}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : e.latestDailyTask ? (
                  <div className="text-[11px] text-slate-600 line-clamp-2 max-w-[280px]" title={e.latestDailyTask}>
                    <span className="text-[10px] font-bold text-slate-400 mr-1">[BC ngày]</span>
                    {e.latestDailyTask}
                  </div>
                ) : (
                  <span className="text-[11px] italic text-slate-400">
                    {e.doneTasks > 0 ? 'Đã xong hết việc được giao' : 'Chưa có đầu việc đang mở'}
                  </span>
                ),
            },
            {
              key: 'progress',
              header: 'Hoàn thành / Tổng',
              align: 'center',
              nowrap: true,
              render: (e) => (
                <div className="min-w-[96px]">
                  <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                    <span className="text-emerald-700">{e.doneTasks}</span>/{e.totalTasks} việc
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${e.completionRate}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                    {e.completionRate}% · SLA {e.onTimeRate}%
                  </div>
                </div>
              ),
            },
            {
              key: 'overdue',
              header: 'Quá hạn / Blocker',
              align: 'center',
              nowrap: true,
              render: (e) =>
                e.overdueTasks > 0 || e.blockedTasks > 0 ? (
                  <div className="space-y-0.5" title={e.overdueTitles.join('\n')}>
                    {e.overdueTasks > 0 && (
                      <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-red-50 text-red-700 border border-red-200">
                        {e.overdueTasks} quá hạn
                      </span>
                    )}
                    {e.blockedTasks > 0 && (
                      <span className="inline-block ml-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        {e.blockedTasks} blocker
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs font-bold text-emerald-600">0</span>
                ),
            },
            {
              key: 'origin',
              header: 'Yêu cầu / DA / Phát sinh',
              align: 'center',
              nowrap: true,
              render: (e) => (
                <div className="text-[11px] space-y-0.5 tabular-nums">
                  <div className="flex items-center justify-center gap-1 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#0056B3] font-bold" title="Theo Yêu cầu công việc vị trí">
                      YC:{e.requirementTasks}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 font-bold" title="Theo Dự án">
                      DA:{e.projectTasks}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold" title="Việc Phát sinh">
                      PS:{e.adhocTasks}
                    </span>
                  </div>
                  {e.totalRequirements > 0 && (
                    <div className="text-[10px] text-slate-400">
                      Phủ YC vị trí: <strong className="text-slate-600">{e.coveredRequirements}/{e.totalRequirements}</strong>
                    </div>
                  )}
                  {(e.missingCoreRequirements?.length ?? 0) > 0 && (
                    <div
                      className="text-[10px] font-semibold text-rose-600 truncate max-w-[165px] mx-auto"
                      title={`Thiếu YC cốt lõi: ${e.missingCoreRequirements!.map((m) => m.requirementTitle).join(', ')}`}
                    >
                      Thiếu {e.missingCoreRequirements!.length} YC cốt lõi
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: 'kpi',
              header: 'Điểm KPI',
              align: 'center',
              nowrap: true,
              render: (e) => {
                const meta = KPI_TIER_META[e.kpiTier] || KPI_TIER_META.NO_TASKS;
                return (
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-sm font-black tabular-nums" style={{ color: meta.color }}>
                      {e.totalTasks > 0 ? `${e.kpiScore}` : '—'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeCls}`}>
                      {meta.label}
                    </span>
                  </div>
                );
              },
            },
            {
              key: 'actions',
              header: 'Thao tác',
              width: 85,
              align: 'right',
              nowrap: true,
              render: (e) => (
                <TableActionButtons
                  extraActions={[
                    {
                      key: 'profile',
                      label: 'Xem Hồ sơ 360°',
                      icon: <Eye size={14} />,
                      variant: 'primary',
                      onClick: () => onOpenProfile(e.employeeId),
                    },
                    {
                      key: 'tasks',
                      label: 'Mở Quản lý Công việc',
                      icon: <FolderKanban size={14} />,
                      onClick: () => onNavigate('admin-work-projects'),
                    },
                    {
                      key: 'alignment',
                      label: 'Cấu hình Yêu cầu vị trí',
                      icon: <Target size={14} />,
                      onClick: () => onNavigate('admin-position-requirements'),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
};
