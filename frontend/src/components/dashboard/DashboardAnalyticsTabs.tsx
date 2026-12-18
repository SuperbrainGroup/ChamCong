import React from 'react';
import {
  Users,
  UserPlus,
  FileCheck2,
  Shield,
  CalendarDays,
  TrendingUp,
  Smartphone,
  Wallet,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  Printer,
  Package,
  AlertTriangle,
  ArrowUpRight,
  Eye,
  Clock,
  Award,
} from 'lucide-react';
import { DataTable } from '../DataTable';
import { TableActionButtons } from '../TableActionButtons';
import { DashboardTabSkeleton } from '../ui/DesignPrimitives';
import {
  AreaLineTrendChart,
  DonutBreakdownChart,
  FunnelChart,
  MultiMonthComboChart,
  StackedHorizontalBarChart,
  VerticalBarChart,
} from './DashboardCharts';

// =========================================================================
// TYPES
// =========================================================================

export interface HrAnalyticsData {
  month: number;
  year: number;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  totalActiveEmployees: number;
  averageTenureMonths: number;
  headcountTrend6Months: Array<{
    monthLabel: string;
    month: number;
    year: number;
    activeCount: number;
    newHires: number;
    resignations: number;
  }>;
  tenureDistribution: Array<{
    key: string;
    label: string;
    count: number;
    color: string;
  }>;
  recruitment: {
    totalCandidates: number;
    hiredCount: number;
    rejectedCount: number;
    talentPoolCount: number;
    conversionRate: number;
    stages: Array<{ stage: string; label: string; count: number; color: string }>;
    bySource: Array<{ source: string; count: number }>;
    upcomingInterviews: Array<{
      id: number;
      candidateId: number;
      candidateName: string;
      positionTitle: string;
      roundNumber: number;
      scheduledAt: string;
      result: string;
    }>;
  };
  contractsAndInsurance: {
    totalActiveContracts: number;
    byContractType: Array<{ contractType: string; count: number }>;
    insuranceParticipating: number;
    insuranceNotParticipating: number;
    byBookStatus: Array<{ bookStatus: string; count: number }>;
    expiringContracts: Array<{
      id: number;
      employeeId: number;
      employeeCode: string;
      fullName: string;
      departmentName: string;
      contractNumber: string;
      contractType: string;
      expiryDate: string;
      daysLeft: number;
    }>;
  };
  offboarding: {
    totalCount: number;
    activeCount: number;
    byResignType: Array<{ resignType: string; count: number }>;
    activeCases: Array<{
      id: number;
      employeeId: number;
      employeeCode: string;
      fullName: string;
      departmentName: string;
      resignType: string;
      expectedLastWorkingDate: string;
      status: string;
      totalChecklists: number;
      confirmedChecklists: number;
      progressPercent: number;
    }>;
  };
}

export interface OperationsAnalyticsData {
  month: number;
  year: number;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  attendanceTrend6Months: Array<{
    monthLabel: string;
    totalPunches: number;
    onTimePunches: number;
    latePunches: number;
    onTimeRate: number;
    totalLateMinutes: number;
  }>;
  punchChannels: {
    pcWeb: number;
    mobilePwa: number;
    other: number;
    total: number;
  };
  leaveUsageByDepartment: Array<{
    departmentName: string;
    employeeCount: number;
    totalEntitlement: number;
    usedDays: number;
    remainingDays: number;
    usageRate: number;
  }>;
  dailyWorkTrend14Days: Array<{
    date: string;
    fullDate: string;
    dayOfWeek: string;
    isWeekend: boolean;
    submittedCount: number;
    totalActive: number;
    submissionRate: number;
    avgProgress: number;
  }>;
  projectsSummary: {
    planning: number;
    active: number;
    onHold: number;
    completed: number;
    cancelled: number;
    avgProgress: number;
    pendingDeliverables: Array<{
      id: number;
      title: string;
      projectCode: string;
      projectName: string;
      departmentName: string;
      leadName: string;
      dueDate: string;
      status: string;
      progressPercent: number;
    }>;
  };
}

export interface ResourcesAnalyticsData {
  month: number;
  year: number;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  training: {
    totalDocs: number;
    mandatoryDocs: number;
    totalActiveQuestions: number;
    overallDocReadRate: number;
    overallQuizCompletionRate: number;
    avgQuizScore: number;
    quizScoreBands: {
      excellent: number;
      average: number;
      needsReview: number;
      notTaken: number;
    };
    byDepartment: Array<{
      departmentName: string;
      employeeCount: number;
      docReadRate: number;
      quizTakenRate: number;
      avgScore: number;
    }>;
    incompleteEmployees: Array<{
      employeeId: number;
      employeeCode: string;
      fullName: string;
      departmentName: string;
      assignedDocs: number;
      viewedDocs: number;
      mandatoryMissing: number;
      hasTakenQuiz: boolean;
      scorePercent?: number | null;
    }>;
  };
  forms: {
    monthTotalCount: number;
    signedApprovedCount: number;
    printedPendingCount: number;
    rejectedCount: number;
    cancelledCount: number;
    totalRequestedAmount: number;
    approvedAmount: number;
    pendingAmount: number;
    trend6Months: Array<{
      monthLabel: string;
      totalCount: number;
      approvedCount: number;
      pendingCount: number;
      totalAmount: number;
      approvedAmount: number;
    }>;
    byCategory: Array<{
      category: string;
      totalCount: number;
      approvedCount: number;
      totalAmount: number;
    }>;
    byDepartment: Array<{
      departmentName: string;
      totalCount: number;
      approvedCount: number;
      pendingCount: number;
      totalAmount: number;
    }>;
    pendingSubmissions: Array<{
      id: number;
      submissionCode: string;
      formCode: string;
      templateTitle: string;
      title: string;
      employeeName: string;
      departmentName: string;
      totalAmount?: number | null;
      createdAt: string;
    }>;
  };
  assets: {
    totalCount: number;
    assignedCount: number;
    availableCount: number;
    maintenanceCount: number;
    inactiveCount: number;
    atRiskCount: number;
    byCategory: Array<{
      category: string;
      total: number;
      assigned: number;
      available: number;
      maintenance: number;
      inactive?: number;
    }>;
    byCompany?: Array<{ companyId: number; companyName: string; count: number }>;
    byDepartment: Array<{ departmentName: string; count: number }>;
    atRiskAssets: Array<{
      assetId: number;
      assetCode: string;
      assetName: string;
      category: string;
      employeeId: number;
      employeeCode: string;
      employeeName: string;
      employmentStatus: string;
      endDate: string;
    }>;
  };
}

const CONTRACT_TYPE_META: Record<string, { label: string; color: string }> = {
  INDEFINITE: { label: 'Không xác định thời hạn', color: '#16A34A' },
  FIXED_3Y: { label: 'Xác định 36 tháng', color: '#0056B3' },
  FIXED_1Y: { label: 'Xác định 12 tháng', color: '#0284C7' },
  PROBATION: { label: 'Thử việc', color: '#F59E0B' },
  COLLABORATOR: { label: 'Cộng tác viên', color: '#7C3AED' },
  APPENDIX: { label: 'Phụ lục HĐ', color: '#64748B' },
};

const BOOK_STATUS_LABELS: Record<string, string> = {
  COMPANY_HOLDING: 'Công ty giữ sổ',
  EMPLOYEE_HOLDING: 'NV tự giữ sổ',
  MERGING: 'Đang gộp sổ',
  FINALIZED: 'Đã chốt sổ',
};

const RESIGN_TYPE_LABELS: Record<string, string> = {
  VOLUNTARY: 'Tự nguyện xin nghỉ',
  TERMINATED: 'Chấm dứt HĐLĐ',
  CONTRACT_EXPIRED: 'Hết hạn hợp đồng',
};

const FORM_CAT_META: Record<string, { label: string; color: string }> = {
  FINANCE: { label: 'Tài chính / Chi phí', color: '#0056B3' },
  WAREHOUSE: { label: 'Kho & Vật tư', color: '#0D9488' },
  HR: { label: 'Hành chính Nhân sự', color: '#7C3AED' },
  ACADEMIC: { label: 'Chuyên môn / Đào tạo', color: '#F59E0B' },
  OTHER: { label: 'Nhóm khác', color: '#64748B' },
};

const ASSET_CAT_META: Record<string, { label: string; color: string }> = {
  LAPTOP: { label: 'Laptop', color: '#0056B3' },
  PC: { label: 'Máy tính bàn', color: '#0284C7' },
  PHONE: { label: 'Điện thoại', color: '#0D9488' },
  PRINTER: { label: 'Máy in', color: '#7C3AED' },
  ACCESS_CARD: { label: 'Thẻ ra vào', color: '#16A34A' },
  SIM_CARD: { label: 'SIM số', color: '#F59E0B' },
  ACCOUNT: { label: 'Tài khoản', color: '#EC4899' },
  OTHER: { label: 'Khác', color: '#64748B' },
};

const formatCompactVnd = (amount: number): string => {
  if (!amount) return '0 đ';
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} tỷ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} tr`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return `${amount.toLocaleString('vi-VN')} đ`;
};

const formatFullVnd = (amount?: number | null): string => {
  if (amount == null || amount <= 0) return '—';
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
};

const TabLoadingSkeleton: React.FC<{ label: string }> = ({ label }) => (
  <DashboardTabSkeleton cards={4} label={label} />
);

// =========================================================================
// TAB 2: NHÂN SỰ, HỢP ĐỒNG, BHXH & TUYỂN DỤNG
// =========================================================================
interface HrRecruitmentTabProps {
  data: HrAnalyticsData | null;
  loading: boolean;
  onNavigate: (view: string) => void;
  onOpenProfile: (empId: number) => void;
}

export const HrRecruitmentTab: React.FC<HrRecruitmentTabProps> = ({
  data,
  loading,
  onNavigate,
  onOpenProfile,
}) => {
  if (loading && !data) return <TabLoadingSkeleton label="Đang tổng hợp báo cáo Nhân sự, Hợp đồng & Tuyển dụng..." />;
  if (!data) return null;

  const avgYears = (data.averageTenureMonths / 12).toFixed(1);

  const contractSegments = data.contractsAndInsurance.byContractType.map((c) => {
    const meta = CONTRACT_TYPE_META[c.contractType] || { label: c.contractType, color: '#64748B' };
    return { key: c.contractType, label: meta.label, value: c.count, color: meta.color };
  });

  const insuranceSegments = [
    {
      key: 'participating',
      label: 'Đang tham gia BHXH',
      value: data.contractsAndInsurance.insuranceParticipating,
      color: '#16A34A',
    },
    {
      key: 'notParticipating',
      label: 'Chưa tham gia BHXH',
      value: data.contractsAndInsurance.insuranceNotParticipating,
      color: '#CBD5E1',
    },
  ];

  const bhxhRate =
    data.totalActiveEmployees > 0
      ? Math.round((data.contractsAndInsurance.insuranceParticipating * 100) / data.totalActiveEmployees)
      : 0;

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Row 1: Biến động 6 tháng & Thâm niên */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0056B3]" />
                Biến động Nhân sự 6 tháng gần nhất (Tuyển mới vs Nghỉ việc)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Theo dõi tốc độ mở rộng đội ngũ và tỷ lệ nghỉ việc qua từng tháng.
              </p>
            </div>
            <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-[#0056B3] border border-blue-200">
              {data.totalActiveEmployees} NV hiện tại
            </span>
          </div>
          <MultiMonthComboChart
            data={data.headcountTrend6Months.map((m) => ({
              label: m.monthLabel,
              primaryValue: m.newHires,
              secondaryValue: m.resignations,
              lineValue: m.activeCount,
              tooltipDetail: `Tổng quy mô: ${m.activeCount} NV`,
            }))}
            primaryLabel="Tuyển mới"
            primaryColor="#16A34A"
            secondaryLabel="Nghỉ việc"
            secondaryColor="#DC2626"
            lineLabel="Quy mô NS"
            lineColor="#0056B3"
            lineSuffix=" NV"
          />
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-violet-700" />
                Phân bổ Thâm niên Nhân sự
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thâm niên trung bình: <strong className="text-slate-900">{data.averageTenureMonths} tháng</strong> (~{avgYears} năm)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-employees')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Danh mục NV <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <VerticalBarChart
            items={data.tenureDistribution.map((t) => ({
              key: t.key,
              label: t.label,
              value: t.count,
              color: t.color,
            }))}
            emptyText="Chưa có dữ liệu thâm niên nhân sự"
          />
        </div>
      </div>

      {/* Row 2: Phễu Tuyển dụng & Hợp đồng / BHXH */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0056B3]" />
                Phễu Tuyển dụng (Recruitment Funnel)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tổng <strong>{data.recruitment.totalCandidates}</strong> ứng viên · Tỷ lệ nhận việc:{' '}
                <strong className="text-emerald-700">{data.recruitment.conversionRate}%</strong> · Kho tiềm năng:{' '}
                <strong>{data.recruitment.talentPoolCount}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-recruitment')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Tuyển dụng <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <FunnelChart
            stages={data.recruitment.stages.map((s) => ({
              key: s.stage,
              label: s.label,
              value: s.count,
              color: s.color,
            }))}
          />

          {data.recruitment.bySource.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                Top nguồn hồ sơ ứng viên
              </div>
              <div className="flex flex-wrap gap-2">
                {data.recruitment.bySource.map((src) => (
                  <span
                    key={src.source}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <span>{src.source}</span>
                    <span className="px-1.5 py-0.2 rounded bg-[#0056B3]/10 text-[#0056B3] font-extrabold text-[11px]">
                      {src.count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#0056B3]" />
                  Cơ cấu Hợp đồng
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Hợp đồng hiệu lực (không gồm lương)</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('admin-contracts-insurance')}
                className="text-xs font-bold text-[#0056B3] hover:underline"
              >
                Chi tiết
              </button>
            </div>
            <DonutBreakdownChart
              segments={contractSegments}
              centerValue={data.contractsAndInsurance.totalActiveContracts}
              centerLabel="HĐ hiệu lực"
              emptyText="Chưa có hợp đồng đang hiệu lực"
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
            <div className="mb-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-600" />
                Tham gia BHXH
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Tỷ lệ đóng BHXH & Tình trạng sổ</p>
            </div>
            <DonutBreakdownChart
              segments={insuranceSegments}
              centerValue={`${bhxhRate}%`}
              centerLabel="Đóng BHXH"
              emptyText="Chưa có dữ liệu BHXH"
            />
            {data.contractsAndInsurance.byBookStatus.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                {data.contractsAndInsurance.byBookStatus.map((b) => (
                  <span
                    key={b.bookStatus}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                  >
                    {BOOK_STATUS_LABELS[b.bookStatus] || b.bookStatus}: <strong>{b.count}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Tables — HĐ cận hạn 60 ngày + Offboarding + Lịch PV */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Hợp đồng sắp hết hạn trong 60 ngày ({data.contractsAndInsurance.expiringContracts.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chủ động đánh giá gia hạn hoặc ký hợp đồng mới kịp thời.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-contracts-insurance')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Mở Hợp đồng <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <DataTable
            flat
            compact
            data={data.contractsAndInsurance.expiringContracts}
            rowKey={(c) => c.id}
            defaultPageSize={5}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="hợp đồng"
            emptyMessage="Không có hợp đồng nào sắp hết hạn trong 60 ngày tới."
            columns={[
              {
                key: 'emp',
                header: 'Nhân viên',
                render: (c) => (
                  <div>
                    <div className="font-bold text-slate-900">{c.fullName}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.employeeCode} · {c.departmentName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'contract',
                header: 'Số & Loại HĐ',
                render: (c) => (
                  <div>
                    <div className="font-mono text-xs font-bold text-[#0056B3]">{c.contractNumber}</div>
                    <div className="text-[11px] text-slate-500">
                      {CONTRACT_TYPE_META[c.contractType]?.label || c.contractType}
                    </div>
                  </div>
                ),
              },
              {
                key: 'expiry',
                header: 'Hết hạn',
                align: 'center',
                nowrap: true,
                render: (c) => (
                  <div>
                    <div className="font-bold text-slate-800">{c.expiryDate}</div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        c.daysLeft <= 15
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      Còn {c.daysLeft} ngày
                    </span>
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Thao tác',
                align: 'right',
                nowrap: true,
                render: (c) => (
                  <TableActionButtons
                    extraActions={[
                      {
                        key: 'profile',
                        label: 'Xem Hồ sơ 360°',
                        icon: <Eye size={14} />,
                        variant: 'primary',
                        onClick: () => onOpenProfile(c.employeeId),
                      },
                    ]}
                  />
                ),
              },
            ]}
          />
        </div>

        <div className="xl:col-span-5 space-y-4">
          {/* Offboarding đang mở */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Hồ sơ Bàn giao Nghỉ việc đang mở ({data.offboarding.activeCount})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('admin-offboarding')}
                className="text-xs font-bold text-[#0056B3] hover:underline"
              >
                Xử lý
              </button>
            </div>
            <DataTable
              flat
              compact
              data={data.offboarding.activeCases}
              rowKey={(o) => o.id}
              defaultPageSize={5}
              pageSizeOptions={[5, 10]}
              itemLabel="hồ sơ"
              emptyMessage="Hiện không có hồ sơ bàn giao nghỉ việc nào đang mở."
              columns={[
                {
                  key: 'emp',
                  header: 'Nhân sự',
                  render: (o) => (
                    <div>
                      <div className="font-bold text-slate-900">{o.fullName}</div>
                      <div className="text-[11px] text-slate-400">
                        {RESIGN_TYPE_LABELS[o.resignType] || o.resignType} · Nghỉ {o.expectedLastWorkingDate}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'progress',
                  header: 'Checklist',
                  align: 'right',
                  nowrap: true,
                  render: (o) => (
                    <div className="text-right">
                      <span className="font-extrabold text-[#0056B3] text-xs">{o.progressPercent}%</span>
                      <div className="text-[10px] text-slate-400">
                        {o.confirmedChecklists}/{o.totalChecklists} mục
                      </div>
                    </div>
                  ),
                },
              ]}
            />
          </div>

          {/* Lịch phỏng vấn 7 ngày tới */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-violet-700" />
                Lịch phỏng vấn 7 ngày tới ({data.recruitment.upcomingInterviews.length})
              </h3>
            </div>
            <DataTable
              flat
              compact
              data={data.recruitment.upcomingInterviews}
              rowKey={(iv) => iv.id}
              defaultPageSize={5}
              pageSizeOptions={[5, 10]}
              itemLabel="lịch hẹn"
              emptyMessage="Không có lịch phỏng vấn nào trong 7 ngày tới."
              columns={[
                {
                  key: 'cand',
                  header: 'Ứng viên / Vị trí',
                  render: (iv) => (
                    <div>
                      <div className="font-bold text-slate-900">{iv.candidateName}</div>
                      <div className="text-[11px] text-slate-500">
                        {iv.positionTitle} · Vòng {iv.roundNumber}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'time',
                  header: 'Thời gian',
                  align: 'right',
                  nowrap: true,
                  render: (iv) => <span className="font-bold text-[#0056B3] text-xs">{iv.scheduledAt}</span>,
                },
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// TAB 3: CHẤM CÔNG 6 THÁNG, QUỸ PHÉP & HIỆU SUẤT CÔNG VIỆC
// =========================================================================
interface OperationsAttendanceTabProps {
  data: OperationsAnalyticsData | null;
  loading: boolean;
  onNavigate: (view: string) => void;
  onOpenKpiTab?: () => void;
}

export const OperationsAttendanceTab: React.FC<OperationsAttendanceTabProps> = ({
  data,
  loading,
  onNavigate,
  onOpenKpiTab,
}) => {
  if (loading && !data) return <TabLoadingSkeleton label="Đang tổng hợp báo cáo Chấm công 6 tháng, Quỹ phép & Công việc..." />;
  if (!data) return null;

  const channelSegments = [
    { key: 'pc', label: 'PC Web (Xác thực MAC)', value: data.punchChannels.pcWeb, color: '#0056B3' },
    { key: 'mobile', label: 'Mobile PWA (GPS/WiFi)', value: data.punchChannels.mobilePwa, color: '#16A34A' },
    { key: 'other', label: 'Nguồn khác / Import', value: data.punchChannels.other, color: '#94A3B8' },
  ];

  const projectSegments = [
    { key: 'active', label: 'Đang triển khai', value: data.projectsSummary.active, color: '#0056B3' },
    { key: 'planning', label: 'Lập kế hoạch', value: data.projectsSummary.planning, color: '#7C3AED' },
    { key: 'completed', label: 'Hoàn thành', value: data.projectsSummary.completed, color: '#16A34A' },
    { key: 'onHold', label: 'Tạm dừng', value: data.projectsSummary.onHold, color: '#F59E0B' },
    { key: 'cancelled', label: 'Đã hủy', value: data.projectsSummary.cancelled, color: '#94A3B8' },
  ];

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Row 1: Xu hướng chuyên cần 6 tháng + Kênh chấm công */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Xu hướng Chuyên cần 6 tháng gần nhất
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                So sánh số lượt đúng giờ, đi trễ và đường xu hướng tỷ lệ đúng giờ (%) liên tiếp 6 tháng.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-hr-attendance')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Duyệt chấm công <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MultiMonthComboChart
            barMode="stacked"
            data={data.attendanceTrend6Months.map((m) => ({
              label: m.monthLabel,
              primaryValue: m.onTimePunches,
              secondaryValue: m.latePunches,
              lineValue: m.onTimeRate,
              tooltipDetail: `Tổng phút trễ: ${m.totalLateMinutes}p`,
            }))}
            primaryLabel="Đúng giờ"
            primaryColor="#16A34A"
            secondaryLabel="Đi trễ"
            secondaryColor="#DC2626"
            lineLabel="Tỷ lệ đúng giờ"
            lineColor="#0056B3"
            lineSuffix="%"
            lineMaxFixed={100}
          />
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#0056B3]" />
              Phân bổ Kênh chấm công — {data.periodLabel || `Tháng ${data.month}/${data.year}`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Thống kê số lượt bấm công theo thiết bị PC Web và ứng dụng Mobile PWA.
            </p>
          </div>
          <DonutBreakdownChart
            segments={channelSegments}
            centerValue={data.punchChannels.total}
            centerLabel="Lượt bấm"
            emptyText="Chưa có lượt chấm công online trong kỳ chọn"
          />
        </div>
      </div>

      {/* Row 2: Quỹ phép theo bộ phận + Xu hướng báo cáo việc 14 ngày */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-600" />
                Tỷ lệ sử dụng Quỹ phép năm {data.year} theo Bộ phận
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                So sánh số ngày phép đã sử dụng và quỹ phép còn lại của từng phòng ban.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-leave')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Quản lý phép <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <StackedHorizontalBarChart
            mode="stacked"
            legend={[
              { label: 'Đã sử dụng', color: '#F59E0B' },
              { label: 'Còn lại', color: '#10B981' },
            ]}
            rows={data.leaveUsageByDepartment.map((d) => ({
              key: d.departmentName,
              label: `${d.departmentName} (${d.employeeCount} NV)`,
              rightMeta: `Dùng ${d.usedDays}/${d.totalEntitlement} ngày (${d.usageRate}%)`,
              primaryPct: d.usageRate,
              primaryColor: '#F59E0B',
              primaryTitle: `Đã dùng: ${d.usedDays} ngày (${d.usageRate}%)`,
              secondaryPct: Math.max(0, 100 - d.usageRate),
              secondaryColor: '#10B981',
              secondaryTitle: `Còn lại: ${d.remainingDays} ngày`,
            }))}
            emptyText="Chưa có dữ liệu quỹ phép năm"
          />
        </div>

        <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#0056B3]" />
                Xu hướng nộp Báo cáo công việc (14 ngày gần nhất)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tỷ lệ (%) nhân sự chủ động cập nhật đầu việc trọng tâm mỗi ngày.
              </p>
            </div>
          </div>
          <AreaLineTrendChart
            color="#0056B3"
            valueSuffix="%"
            maxFixed={100}
            data={data.dailyWorkTrend14Days.map((d) => ({
              label: d.date,
              subLabel: d.dayOfWeek.replace('Thứ ', 'T').replace('Chủ nhật', 'CN'),
              value: d.submissionRate,
              isWeekend: d.isWeekend,
              detailText: `${d.submittedCount}/${d.totalActive} NV · Tiến độ TB ${d.avgProgress}%`,
            }))}
          />
        </div>
      </div>

      {/* Row 3: Dự án theo trạng thái + Hạng mục bàn giao chờ GĐ nghiệm thu */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-violet-700" />
                Phân bổ Dự án theo Trạng thái
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tiến độ trung bình dự án đang mở: <strong>{data.projectsSummary.avgProgress}%</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-work-projects')}
              className="text-xs font-bold text-[#0056B3] hover:underline"
            >
              Mở Dự án
            </button>
          </div>
          <DonutBreakdownChart
            segments={projectSegments}
            centerValue={`${data.projectsSummary.avgProgress}%`}
            centerLabel="Tiến độ TB"
            emptyText="Chưa có dự án nào"
          />
        </div>

        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                Hạng mục Dự án chờ Ban Giám Đốc nghiệm thu ({data.projectsSummary.pendingDeliverables.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Các sản phẩm bàn giao (`ProjectDeliverables`) cần phê duyệt hoàn tất.
              </p>
            </div>
            <button
              type="button"
              onClick={() => (onOpenKpiTab ? onOpenKpiTab() : onNavigate('admin-work-projects'))}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Nghiệm thu tại Tab KPI <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <DataTable
            flat
            compact
            data={data.projectsSummary.pendingDeliverables}
            rowKey={(d) => d.id}
            defaultPageSize={5}
            pageSizeOptions={[5, 10]}
            itemLabel="hạng mục"
            emptyMessage="Không có hạng mục bàn giao nào đang chờ nghiệm thu."
            columns={[
              {
                key: 'title',
                header: 'Hạng mục & Dự án',
                render: (d) => (
                  <div>
                    <div className="font-bold text-slate-900">{d.title}</div>
                    <div className="text-[11px] text-slate-500">
                      <span className="font-mono text-[#0056B3]">[{d.projectCode}]</span> {d.projectName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'lead',
                header: 'Phụ trách / Bộ phận',
                render: (d) => (
                  <div>
                    <div className="font-semibold text-slate-800">{d.leadName}</div>
                    <div className="text-[11px] text-slate-400">{d.departmentName}</div>
                  </div>
                ),
              },
              {
                key: 'due',
                header: 'Hạn / Tiến độ',
                align: 'right',
                nowrap: true,
                render: (d) => (
                  <div>
                    <div className="font-bold text-slate-800">{d.dueDate}</div>
                    <span className="text-[11px] font-extrabold text-[#0056B3]">{d.progressPercent}%</span>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// TAB 4: ĐÀO TẠO & QUIZ, TÀI SẢN, BIỂU MẪU TRÌNH KÝ
// =========================================================================
interface ResourcesFormsTabProps {
  data: ResourcesAnalyticsData | null;
  loading: boolean;
  onNavigate: (view: string) => void;
  onOpenProfile: (empId: number) => void;
  isDirectorOrAdmin: boolean;
}

export const ResourcesFormsTab: React.FC<ResourcesFormsTabProps> = ({
  data,
  loading,
  onNavigate,
  onOpenProfile,
  isDirectorOrAdmin,
}) => {
  if (loading && !data) return <TabLoadingSkeleton label="Đang tổng hợp báo cáo Đào tạo, Biểu mẫu Trình ký & Tài sản..." />;
  if (!data) return null;

  const quizSegments = [
    { key: 'excellent', label: 'Đạt tốt (≥ 80%)', value: data.training.quizScoreBands.excellent, color: '#16A34A' },
    { key: 'average', label: 'Trung bình (50–79%)', value: data.training.quizScoreBands.average, color: '#F59E0B' },
    { key: 'needsReview', label: 'Cần ôn lại (< 50%)', value: data.training.quizScoreBands.needsReview, color: '#DC2626' },
    { key: 'notTaken', label: 'Chưa làm bài thi', value: data.training.quizScoreBands.notTaken, color: '#CBD5E1' },
  ];

  const assetStatusSegments = [
    { key: 'assigned', label: 'Đang cấp phát', value: data.assets.assignedCount, color: '#0056B3' },
    { key: 'available', label: 'Tồn kho sẵn sàng', value: data.assets.availableCount, color: '#16A34A' },
    { key: 'maintenance', label: 'Đang bảo trì', value: data.assets.maintenanceCount, color: '#F59E0B' },
    { key: 'inactive', label: 'Thanh lý / Ngưng dùng', value: data.assets.inactiveCount, color: '#94A3B8' },
  ];

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Row 1: Đào tạo & Quiz */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#0056B3]" />
                Tiến độ Đọc tài liệu & Làm Quiz theo Bộ phận
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.training.totalDocs} tài liệu ({data.training.mandatoryDocs} bắt buộc) · {data.training.totalActiveQuestions} câu hỏi · Đọc TB{' '}
                <strong className="text-[#0056B3]">{data.training.overallDocReadRate}%</strong> · Hoàn thành Quiz{' '}
                <strong className="text-emerald-700">{data.training.overallQuizCompletionRate}%</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-training')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Đào tạo & Quiz <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <StackedHorizontalBarChart
            mode="dual"
            legend={[
              { label: 'Tỷ lệ đọc tài liệu (%)', color: '#0056B3' },
              { label: 'Tỷ lệ hoàn thành Quiz (%)', color: '#16A34A' },
            ]}
            rows={data.training.byDepartment.map((d) => ({
              key: d.departmentName,
              label: `${d.departmentName} (${d.employeeCount} NV)`,
              rightMeta: `Đọc ${d.docReadRate}% · Quiz ${d.quizTakenRate}% · Điểm TB ${d.avgScore}%`,
              primaryPct: d.docReadRate,
              primaryColor: '#0056B3',
              primaryTitle: `Đọc tài liệu: ${d.docReadRate}%`,
              secondaryPct: d.quizTakenRate,
              secondaryColor: '#16A34A',
              secondaryTitle: `Làm Quiz: ${d.quizTakenRate}% (Điểm TB ${d.avgScore}%)`,
            }))}
            emptyText="Chưa có dữ liệu đào tạo theo bộ phận"
          />
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600" />
              Phổ điểm Kiểm tra Kiến thức (Quiz)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Điểm trung bình toàn đơn vị: <strong className="text-emerald-700">{data.training.avgQuizScore}%</strong>
            </p>
          </div>
          <DonutBreakdownChart
            segments={quizSegments}
            centerValue={`${data.training.avgQuizScore}%`}
            centerLabel="Điểm TB"
            emptyText="Chưa có bài thi Quiz nào"
          />
        </div>
      </div>

      {/* Row 2: Biểu mẫu & Trình ký 6 tháng + Phân bổ nhóm */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Printer className="w-4 h-4 text-[#0056B3]" />
                Xu hướng Phiếu & Chi phí Trình ký (6 tháng gần nhất)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.periodLabel || `Tháng ${data.month}/${data.year}`}: <strong>{data.forms.monthTotalCount}</strong> phiếu · Đã ký duyệt:{' '}
                <strong className="text-emerald-700">{formatCompactVnd(data.forms.approvedAmount)}</strong> · Chờ ký:{' '}
                <strong className="text-amber-700">{formatCompactVnd(data.forms.pendingAmount)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-forms')}
              className="text-xs font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              Kho Biểu mẫu <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MultiMonthComboChart
            barMode="stacked"
            data={data.forms.trend6Months.map((m) => ({
              label: m.monthLabel,
              primaryValue: m.approvedCount,
              secondaryValue: m.pendingCount,
              lineValue: m.totalAmount,
              tooltipDetail: `Đã duyệt: ${formatCompactVnd(m.approvedAmount)}`,
            }))}
            primaryLabel="Đã ký duyệt"
            primaryColor="#16A34A"
            secondaryLabel="Chờ ký tươi"
            secondaryColor="#F59E0B"
            lineLabel="Tổng đề nghị"
            lineColor="#0056B3"
            formatLineValue={formatCompactVnd}
          />
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="mb-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              Phiếu trình ký theo Nhóm — {data.periodLabel || `Tháng ${data.month}/${data.year}`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Số lượng phiếu và tổng giá trị đề nghị theo từng phân nhóm biểu mẫu.
            </p>
          </div>
          <VerticalBarChart
            items={data.forms.byCategory.map((c) => {
              const meta = FORM_CAT_META[c.category] || FORM_CAT_META.OTHER;
              return {
                key: c.category,
                label: meta.label,
                value: c.totalCount,
                subLabel: c.totalAmount > 0 ? formatCompactVnd(c.totalAmount) : undefined,
                color: meta.color,
              };
            })}
            emptyText="Chưa có phiếu trình ký nào trong tháng"
          />
        </div>
      </div>

      {/* Row 3: Tài sản & Cấp phát (GỘP BÁO CÁO TÀI SẢN — KHÔNG HIỂN THỊ GIÁ MUA) */}
      <div id="dash-assets-section" className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0056B3]" />
                Tình trạng Tài sản & Thiết bị
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân bổ tồn kho & cấp phát (không bao gồm giá mua)
              </p>
            </div>
            {!isDirectorOrAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('admin-assets')}
                className="text-xs font-bold text-[#0056B3] hover:underline"
              >
                Quản lý Tài sản
              </button>
            )}
          </div>
          <DonutBreakdownChart
            segments={assetStatusSegments}
            centerValue={data.assets.totalCount}
            centerLabel="Tài sản"
            emptyText="Chưa có tài sản nào được ghi nhận"
          />
        </div>

        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Phân bổ Tài sản theo Nhóm thiết bị</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thống kê số lượng thiết bị, SIM và tài khoản công ty theo chủng loại.
              </p>
            </div>
            {data.assets.atRiskCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-extrabold">
                {data.assets.atRiskCount} tài sản cần thu hồi
              </span>
            )}
          </div>
          <VerticalBarChart
            items={data.assets.byCategory.map((c) => {
              const meta = ASSET_CAT_META[c.category] || ASSET_CAT_META.OTHER;
              return {
                key: c.category,
                label: meta.label,
                value: c.total,
                subLabel: `${c.assigned} đang giao`,
                color: meta.color,
              };
            })}
            emptyText="Chưa có dữ liệu nhóm tài sản"
          />
        </div>
      </div>

      {/* Row 3.5: Bảng Tồn kho chi tiết theo nhóm tài sản & Phân bổ theo Cơ sở / Phòng ban (gộp từ Báo cáo tài sản) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Tồn kho chi tiết theo Nhóm tài sản</h3>
              <p className="text-xs text-slate-500 mt-0.5">Tổng hợp số lượng Đang sử dụng, Còn trong kho, Đang sửa & Ngưng dùng.</p>
            </div>
          </div>
          <DataTable
            flat
            compact
            data={data.assets.byCategory}
            rowKey={(row) => row.category}
            defaultPageSize={8}
            pageSizeOptions={[8, 15]}
            itemLabel="nhóm tài sản"
            emptyMessage="Chưa có dữ liệu tài sản."
            columns={[
              {
                key: 'cat',
                header: 'Nhóm tài sản',
                render: (row) => (
                  <span className="font-bold text-slate-800">{ASSET_CAT_META[row.category]?.label || row.category}</span>
                ),
              },
              { key: 'assigned', header: 'Đang sử dụng', align: 'center', render: (row) => <span className="font-semibold text-[#0056B3]">{row.assigned}</span> },
              { key: 'available', header: 'Còn trong kho', align: 'center', render: (row) => <span className="font-semibold text-emerald-700">{row.available}</span> },
              { key: 'maintenance', header: 'Đang sửa', align: 'center', render: (row) => <span className="text-amber-700 font-semibold">{row.maintenance}</span> },
              { key: 'inactive', header: 'Ngưng dùng', align: 'center', render: (row) => <span className="text-slate-500">{row.inactive ?? Math.max(0, row.total - row.assigned - row.available - row.maintenance)}</span> },
              { key: 'total', header: 'Tổng', align: 'center', render: (row) => <span className="font-black text-slate-900">{row.total}</span> },
            ]}
          />
        </div>

        <div className="xl:col-span-5 grid grid-cols-1 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
            <h3 className="text-sm font-extrabold text-slate-900 mb-2.5">Phân bổ tài sản đang giao theo Cơ sở</h3>
            {(data.assets.byCompany?.length ?? 0) > 0 ? (
              <div className="space-y-2 max-h-[140px] overflow-y-auto pr-1">
                {data.assets.byCompany!.map((c) => (
                  <div key={c.companyId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700 truncate">{c.companyName}</span>
                    <span className="font-black text-slate-900 shrink-0">{c.count} tài sản</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-400">Chưa có tài sản được cấp phát.</div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
            <h3 className="text-sm font-extrabold text-slate-900 mb-2.5">Phân bổ tài sản đang giao theo Phòng ban</h3>
            {data.assets.byDepartment.length > 0 ? (
              <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                {data.assets.byDepartment.map((d) => (
                  <div key={d.departmentName} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700 truncate">{d.departmentName}</span>
                    <span className="font-black text-slate-900 shrink-0">{d.count} tài sản</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-400">Chưa có tài sản phân bổ theo phòng ban.</div>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Actionable DataTables (Đào tạo chưa xong, Phiếu chờ ký, Tài sản cần thu hồi) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              Nhân sự chưa hoàn thành Đào tạo / Quiz ({data.training.incompleteEmployees.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('admin-training')}
              className="text-xs font-bold text-[#0056B3] hover:underline"
            >
              Xem báo cáo
            </button>
          </div>
          <DataTable
            flat
            compact
            data={data.training.incompleteEmployees}
            rowKey={(e) => e.employeeId}
            defaultPageSize={5}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="nhân sự"
            emptyMessage="Tất cả nhân sự đã hoàn thành tài liệu bắt buộc & đạt điểm Quiz!"
            columns={[
              {
                key: 'emp',
                header: 'Nhân viên',
                render: (e) => (
                  <div>
                    <div className="font-bold text-slate-900">{e.fullName}</div>
                    <div className="text-[11px] text-slate-400">
                      {e.employeeCode} · {e.departmentName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'docs',
                header: 'Tài liệu',
                align: 'center',
                nowrap: true,
                render: (e) => (
                  <span className={e.mandatoryMissing > 0 ? 'text-red-600 font-bold text-xs' : 'text-slate-700 text-xs'}>
                    {e.viewedDocs}/{e.assignedDocs}
                    {e.mandatoryMissing > 0 && ` (thiếu ${e.mandatoryMissing})`}
                  </span>
                ),
              },
              {
                key: 'quiz',
                header: 'Quiz',
                align: 'center',
                nowrap: true,
                render: (e) =>
                  e.hasTakenQuiz ? (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      {e.scorePercent}%
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                      Chưa thi
                    </span>
                  ),
              },
              {
                key: 'act',
                header: 'Thao tác',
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
                    ]}
                  />
                ),
              },
            ]}
          />
        </div>

        <div className="xl:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Phiếu trình ký chờ xác nhận ký tươi ({data.forms.pendingSubmissions.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('admin-forms')}
                className="text-xs font-bold text-[#0056B3] hover:underline"
              >
                Đối chiếu ngay
              </button>
            </div>
            <DataTable
              flat
              compact
              data={data.forms.pendingSubmissions}
              rowKey={(s) => s.id}
              defaultPageSize={5}
              pageSizeOptions={[5, 10]}
              itemLabel="phiếu"
              emptyMessage="Không có phiếu trình ký nào đang chờ xác nhận ký tươi."
              columns={[
                {
                  key: 'code',
                  header: 'Mã phiếu & Nội dung',
                  render: (s) => (
                    <div>
                      <div className="font-mono text-xs font-extrabold text-[#0056B3]">{s.submissionCode}</div>
                      <div className="text-xs font-semibold text-slate-800 truncate max-w-[220px]" title={s.title}>
                        {s.title}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {s.employeeName} · {s.createdAt}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'amount',
                  header: 'Số tiền',
                  align: 'right',
                  nowrap: true,
                  render: (s) => <span className="font-extrabold text-slate-900 text-xs">{formatFullVnd(s.totalAmount)}</span>,
                },
              ]}
            />
          </div>

          {data.assets.atRiskAssets.length > 0 && (
            <div className="bg-white rounded-2xl border border-red-200 shadow-2xs overflow-hidden">
              <div className="p-4 border-b border-red-100 bg-red-50/50 flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-red-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  Tài sản cần thu hồi trước khi nghỉ việc ({data.assets.atRiskAssets.length})
                </h3>
                {!isDirectorOrAdmin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('admin-assets')}
                    className="text-xs font-bold text-red-700 hover:underline"
                  >
                    Thu hồi ngay
                  </button>
                )}
              </div>
              <DataTable
                flat
                compact
                data={data.assets.atRiskAssets}
                rowKey={(a) => a.assetId}
                defaultPageSize={5}
                pageSizeOptions={[5, 10]}
                itemLabel="tài sản"
                emptyMessage="Không có tài sản rủi ro."
                columns={[
                  {
                    key: 'asset',
                    header: 'Tài sản',
                    render: (a) => (
                      <div>
                        <div className="font-bold text-slate-900">{a.assetName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{a.assetCode}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'emp',
                    header: 'Người đang giữ',
                    render: (a) => (
                      <div>
                        <div className="font-bold text-slate-800">{a.employeeName}</div>
                        <div className="text-[11px] text-red-600 font-semibold">Ngày nghỉ: {a.endDate}</div>
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
