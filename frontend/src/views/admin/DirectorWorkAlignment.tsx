import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Building2, CalendarDays, CheckCircle2, ClipboardList, FileCheck2, RefreshCw, Search, Target, Users } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Department } from '../../types';
import { PageHeader } from '../../components/PageHeader';

interface AlignmentEmployee {
  id: number;
  employeeCode: string;
  fullName: string;
  departmentId?: number;
  departmentName: string;
  positionTitle?: string;
  totalEffectiveRequirements: number;
  coveredRequirementsCount: number;
  missingCoreRequirements: Array<{ id: number; requirementTitle: string }>;
  coreWorkCount: number;
  adhocWorkCount: number;
  alignmentRate: number;
}

interface PendingDeliverable {
  id: number;
  projectId: number;
  projectName: string;
  projectCode: string;
  departmentId: number;
  title: string;
  leadEmployeeId: number;
  dueDate: string;
  evidenceFileUrl?: string;
  directorNote?: string;
}

interface WorkAlignmentResponse {
  employees: AlignmentEmployee[];
  pendingDeliverables: PendingDeliverable[];
}

interface DirectorWorkAlignmentProps {
  onBack?: () => void;
}

const dateValue = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const formatDate = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN');

export const DirectorWorkAlignment: React.FC<DirectorWorkAlignmentProps> = () => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [fromDate, setFromDate] = useState(dateValue(new Date(Date.now() - 29 * 86400000)));
  const [toDate, setToDate] = useState(dateValue(new Date()));
  const [data, setData] = useState<WorkAlignmentResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState('');

  const fetchReport = useCallback(async () => {
    if (!selectedCompany?.id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        companyId: String(selectedCompany.id),
        fromDate,
        toDate
      });
      if (departmentId) params.set('departmentId', String(departmentId));
      const [reportResponse, departmentResponse] = await Promise.all([
        api.get<WorkAlignmentResponse>(`/director/work-alignment?${params.toString()}`),
        api.get<Department[]>(`/companies/${selectedCompany.id}/departments`)
      ]);
      setData(reportResponse.data);
      setDepartments(departmentResponse.data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải báo cáo đáp ứng yêu cầu công việc.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?.id, fromDate, toDate, departmentId, toast]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const reviewDeliverable = async (item: PendingDeliverable, decision: 'APPROVED' | 'REJECTED') => {
    const note = decision === 'REJECTED'
      ? window.prompt('Nhập lý do trả lại hạng mục để chỉnh sửa:')?.trim()
      : '';
    if (decision === 'REJECTED' && !note) return;
    setReviewingId(item.id);
    try {
      await api.post(`/project-deliverables/${item.id}/review`, { decision, directorNote: note || null });
      toast.success(decision === 'APPROVED' ? 'Đã nghiệm thu hạng mục.' : 'Đã trả hạng mục để chỉnh sửa.');
      await fetchReport();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể cập nhật kết quả nghiệm thu.');
    } finally {
      setReviewingId(null);
    }
  };

  const summary = useMemo(() => {
    const employees = data?.employees || [];
    const coreWorkCount = employees.reduce((sum, employee) => sum + employee.coreWorkCount, 0);
    const adhocWorkCount = employees.reduce((sum, employee) => sum + employee.adhocWorkCount, 0);
    const coveredRequirementsCount = employees.reduce((sum, employee) => sum + employee.coveredRequirementsCount, 0);
    const totalEffectiveRequirements = employees.reduce((sum, employee) => sum + employee.totalEffectiveRequirements, 0);
    const totalWorkCount = coreWorkCount + adhocWorkCount;

    return {
      employeeCount: employees.length,
      coreWorkCount,
      adhocWorkCount,
      totalWorkCount,
      alignmentRate: totalWorkCount ? Math.round(coreWorkCount / totalWorkCount * 100) : null,
      coveredRequirementsCount,
      totalEffectiveRequirements,
      coverageRate: totalEffectiveRequirements
        ? Math.round(coveredRequirementsCount / totalEffectiveRequirements * 100)
        : null,
      missingCoreCount: employees.reduce((sum, employee) => sum + employee.missingCoreRequirements.length, 0)
    };
  }, [data]);

  const filteredEmployees = useMemo(() => {
    const query = employeeSearch.trim().toLocaleLowerCase('vi');
    if (!query) return data?.employees || [];
    return (data?.employees || []).filter(employee =>
      employee.fullName.toLocaleLowerCase('vi').includes(query) ||
      employee.employeeCode.toLocaleLowerCase('vi').includes(query) ||
      employee.departmentName.toLocaleLowerCase('vi').includes(query) ||
      (employee.positionTitle || '').toLocaleLowerCase('vi').includes(query)
    );
  }, [data?.employees, employeeSearch]);

  const metrics = [
    {
      title: 'Nhân sự theo dõi',
      value: summary.employeeCount.toLocaleString('vi-VN'),
      detail: 'Trong bộ lọc hiện tại',
      icon: Users,
      tone: 'blue'
    },
    {
      title: 'Đầu việc đúng yêu cầu',
      value: summary.alignmentRate === null ? '—' : `${summary.alignmentRate}%`,
      detail: `${summary.coreWorkCount} / ${summary.totalWorkCount} đầu việc`,
      icon: Target,
      tone: 'emerald'
    },
    {
      title: 'Bao phủ yêu cầu',
      value: summary.coverageRate === null ? '—' : `${summary.coverageRate}%`,
      detail: `${summary.coveredRequirementsCount} / ${summary.totalEffectiveRequirements} yêu cầu`,
      icon: CheckCircle2,
      tone: 'violet'
    },
    {
      title: 'Chờ nghiệm thu',
      value: (data?.pendingDeliverables.length || 0).toLocaleString('vi-VN'),
      detail: 'Hạng mục đã gửi Giám đốc',
      icon: FileCheck2,
      tone: 'amber'
    }
  ];

  return (
    <div className="admin-page-shell space-y-5">
      <PageHeader
        className="mb-0"
        title="Giám sát đáp ứng yêu cầu công việc"
        subtitle="Tổng quan mức độ phân công đúng chuyên môn, bao phủ yêu cầu và các hạng mục cần nghiệm thu."
        icon={ClipboardList}
        actions={
          <>
            {selectedCompany?.name && (
              <span className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
                <Building2 className="h-4 w-4 text-blue-700" /> {selectedCompany.name}
              </span>
            )}
            <button type="button" onClick={() => void fetchReport()} disabled={loading} className="btn btn-secondary btn-sm inline-flex items-center gap-2">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Làm mới
            </button>
          </>
        }
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Bộ lọc báo cáo</h2>
            <p className="mt-0.5 text-xs text-slate-500">Chọn đơn vị, phòng ban và kỳ theo dõi.</p>
          </div>
          {loading && <span className="text-xs font-semibold text-blue-700">Đang cập nhật dữ liệu…</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-1.5 text-xs font-bold text-slate-600">
            Bộ phận
            <select value={departmentId} onChange={event => setDepartmentId(event.target.value ? Number(event.target.value) : '')} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100">
              <option value="">Tất cả bộ phận</option>
              {departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-bold text-slate-600">
            Từ ngày
            <input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="grid gap-1.5 text-xs font-bold text-slate-600">
            Đến ngày
            <input type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </label>
          <div className="flex items-end">
            <div className="flex h-10 w-full items-center gap-2 rounded-xl bg-slate-50 px-3 text-xs font-semibold text-slate-600">
              <CalendarDays className="h-4 w-4 text-blue-700" />
              {fromDate && toDate ? `${formatDate(fromDate)} – ${formatDate(toDate)}` : 'Chọn kỳ báo cáo'}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(metric => {
          const Icon = metric.icon;
          const iconTone = {
            blue: 'bg-blue-50 text-blue-700',
            emerald: 'bg-emerald-50 text-emerald-700',
            violet: 'bg-violet-50 text-violet-700',
            amber: 'bg-amber-50 text-amber-700'
          }[metric.tone];
          return (
            <article key={metric.title} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500">{metric.title}</p>
                  <strong className="mt-2 block text-2xl font-black tracking-tight text-slate-900">{loading && !data ? '—' : metric.value}</strong>
                  <p className="mt-1 text-[11px] text-slate-500">{metric.detail}</p>
                </div>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
            </article>
          );
        })}
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Cơ cấu đầu việc trong kỳ</h2>
              <p className="mt-1 text-xs text-slate-500">So sánh task gắn yêu cầu chuyên môn với task phát sinh ngoài khung.</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              {summary.totalWorkCount.toLocaleString('vi-VN')} đầu việc
            </span>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-700">Đúng yêu cầu chuyên môn</span>
                <strong className="text-sm font-black text-emerald-700">{summary.coreWorkCount}</strong>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-white">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${summary.totalWorkCount ? summary.coreWorkCount / summary.totalWorkCount * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Task gắn trực tiếp với yêu cầu hoặc hạng mục bàn giao.</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-700">Task phát sinh ngoài khung</span>
                <strong className="text-sm font-black text-orange-700">{summary.adhocWorkCount}</strong>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-white">
                <div className="h-full rounded-full bg-orange-400 transition-all" style={{ width: `${summary.totalWorkCount ? summary.adhocWorkCount / summary.totalWorkCount * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Task chưa liên kết yêu cầu chuyên môn trong kỳ.</p>
            </div>
          </div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-bold text-slate-700">Bao phủ yêu cầu hiệu lực</span>
              <span className="font-black text-slate-900">
                {summary.coveredRequirementsCount} / {summary.totalEffectiveRequirements}
                {summary.coverageRate !== null && <span className="ml-2 text-violet-700">{summary.coverageRate}%</span>}
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${summary.coverageRate ?? 0}%` }} />
            </div>
            {summary.missingCoreCount > 0 && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5" /> {summary.missingCoreCount} yêu cầu cốt lõi chưa được bao phủ
              </p>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Chờ nghiệm thu</h2>
              <p className="mt-1 text-xs text-slate-500">Hạng mục đã gửi sản phẩm cuối.</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-800">{data?.pendingDeliverables.length || 0}</span>
          </div>
          <div className="max-h-[440px] space-y-3 overflow-y-auto p-4">
            {loading && !data ? (
              <p className="py-8 text-center text-xs text-slate-500">Đang tải danh sách nghiệm thu…</p>
            ) : !data?.pendingDeliverables.length ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-xs font-semibold text-slate-600">Không có hạng mục chờ nghiệm thu.</p>
              </div>
            ) : data.pendingDeliverables.map(item => (
              <article key={item.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-800">{item.projectCode}</span>
                  <span className="text-[10px] font-semibold text-slate-500">Hạn {formatDate(item.dueDate)}</span>
                </div>
                <h3 className="mt-2 text-xs font-extrabold text-slate-900">{item.title}</h3>
                <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{item.projectName}</p>
                {item.evidenceFileUrl && (
                  <a href={item.evidenceFileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline">
                    <FileCheck2 className="h-3.5 w-3.5" /> Mở file sản phẩm
                  </a>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" disabled={reviewingId === item.id} onClick={() => void reviewDeliverable(item, 'REJECTED')} className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50">
                    Trả chỉnh sửa
                  </button>
                  <button type="button" disabled={reviewingId === item.id} onClick={() => void reviewDeliverable(item, 'APPROVED')} className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Nghiệm thu
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Mức độ phù hợp theo nhân sự</h2>
            <p className="mt-1 text-xs text-slate-500">Tỷ lệ tính trên số task đúng yêu cầu và task phát sinh.</p>
          </div>
          <label className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={employeeSearch} onChange={event => setEmployeeSearch(event.target.value)} placeholder="Tìm tên, mã, bộ phận..." className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
          </label>
        </div>
        {loading && !data ? (
          <div className="p-10 text-center text-sm text-slate-500">Đang tải báo cáo...</div>
        ) : filteredEmployees.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-600">
              {employeeSearch ? 'Không tìm thấy nhân sự phù hợp.' : 'Không có nhân sự trong bộ lọc và thời gian đã chọn.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Nhân sự</th>
                  <th className="px-4 py-3">Đầu việc</th>
                  <th className="px-4 py-3">Đúng chuyên môn</th>
                  <th className="px-4 py-3">Bao phủ yêu cầu</th>
                  <th className="px-4 py-3">Yêu cầu cốt lõi còn thiếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map(employee => {
                  const total = employee.coreWorkCount + employee.adhocWorkCount;
                  const alignmentRate = total ? Math.max(0, Math.min(100, employee.alignmentRate)) : 0;
                  return (
                    <tr key={employee.id} className="align-top transition hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-900">{employee.fullName}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{employee.employeeCode} · {employee.departmentName || 'Chưa xếp bộ phận'}</p>
                        {employee.positionTitle && <p className="mt-0.5 text-[10px] text-slate-400">{employee.positionTitle}</p>}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{total} task</p>
                        <p className="mt-0.5 whitespace-nowrap text-[10px] text-slate-500">
                          <span className="font-semibold text-emerald-700">{employee.coreWorkCount} đúng yêu cầu</span>
                          {' · '}
                          <span className="font-semibold text-orange-700">{employee.adhocWorkCount} phát sinh</span>
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <strong className="w-10 text-sm text-slate-900">{total ? `${employee.alignmentRate}%` : '—'}</strong>
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${alignmentRate}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{employee.coveredRequirementsCount} / {employee.totalEffectiveRequirements}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">yêu cầu đã bao phủ</p>
                      </td>
                      <td className="px-4 py-3.5">
                        {employee.missingCoreRequirements.length ? (
                          <div className="flex max-w-sm flex-wrap gap-1.5">
                            {employee.missingCoreRequirements.slice(0, 2).map(item => (
                              <span key={item.id} title={item.requirementTitle} className="max-w-40 truncate rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700">
                                {item.requirementTitle}
                              </span>
                            ))}
                            {employee.missingCoreRequirements.length > 2 && (
                              <span className="rounded-md bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-700">
                                +{employee.missingCoreRequirements.length - 2}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Đã bao phủ
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
