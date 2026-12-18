import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Search,
  RefreshCw,
  Copy,
  Eye,
  BarChart3,
  Printer,
  CheckCircle2,
  XCircle,
  Clock,
  Paperclip,
  Download,
  FileSpreadsheet,
  Upload,
  ChevronLeft,
  ChevronRight,
  Building2,
  ExternalLink,
  X,
  Image as ImageIcon,
  ShieldCheck,
  QrCode,
  Wallet,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Department,
  FormCategory,
  FormStatisticsResponse,
  FormSubmission,
  FormSubmissionStatus,
  FormTemplate,
} from '../../types';
import {
  FORM_CATEGORY_META,
  FORM_STATUS_META,
  formatDateTimeVi,
  formatVnd,
  parseFieldsSchema,
  resolveStorageUrl,
} from '../../utils/formUtils';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { FormTemplateDesignerModal } from '../../components/forms/FormTemplateDesignerModal';
import { PrintPreviewModal } from '../../components/forms/PrintPreviewModal';

interface FormManagementViewProps {
  onBack?: () => void;
}

export const FormManagementView: React.FC<FormManagementViewProps> = () => {
  const { selectedCompany, companies } = useAuth();
  const toast = useToast();

  const activeCompanyId = selectedCompany?.id ?? companies[0]?.id ?? 1;

  const [activeTab, setActiveTab] = useState<'templates' | 'statistics'>('templates');
  const [departments, setDepartments] = useState<Department[]>([]);

  // =========================================================================
  // TAB 1: TEMPLATES STATE
  // =========================================================================
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [tplSearch, setTplSearch] = useState('');
  const [tplCategory, setTplCategory] = useState<string>('ALL');
  const [showInactive, setShowInactive] = useState(true);

  const [designerOpen, setDesignerOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<FormTemplate | null>(null);

  // =========================================================================
  // TAB 2: SUBMISSIONS & STATISTICS STATE
  // =========================================================================
  const now = useMemo(() => new Date(), []);
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [filterDeptId, setFilterDeptId] = useState<string>('');
  const [filterTemplateId, setFilterTemplateId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [subKeyword, setSubKeyword] = useState('');

  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [stats, setStats] = useState<FormStatisticsResponse | null>(null);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Print preview state
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    title: string;
    submissionCode?: string;
    paperSize?: string;
    orientation?: string;
    html: string;
  }>({ open: false, title: '', html: '' });

  // Attachment / detail viewer modal
  const [viewingSubmission, setViewingSubmission] = useState<FormSubmission | null>(null);

  // Approval / rejection modal
  const [statusModalSub, setStatusModalSub] = useState<FormSubmission | null>(null);
  const [targetStatus, setTargetStatus] = useState<FormSubmissionStatus>('SIGNED_APPROVED');
  const [statusNote, setStatusNote] = useState('');
  const [signedPhotoUrl, setSignedPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);

  // =========================================================================
  // DATA LOADERS
  // =========================================================================
  const loadDepartments = useCallback(async () => {
    try {
      const res = await api.get<Department[]>(`/companies/${activeCompanyId}/departments`);
      setDepartments(res.data || []);
    } catch {
      setDepartments([]);
    }
  }, [activeCompanyId]);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const res = await api.get<FormTemplate[]>('/form-templates', {
        params: {
          companyId: activeCompanyId,
          includeInactive: true,
        },
      });
      setTemplates(res.data || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải danh sách biểu mẫu.');
    } finally {
      setLoadingTemplates(false);
    }
  }, [activeCompanyId, toast]);

  const loadSubmissionsAndStats = useCallback(async () => {
    setLoadingSubs(true);
    try {
      const commonParams: Record<string, string | number> = {
        companyId: activeCompanyId,
        month,
        year,
      };
      if (filterDeptId) commonParams.departmentId = Number(filterDeptId);

      const listParams: Record<string, string | number> = { ...commonParams };
      if (filterTemplateId) listParams.templateId = Number(filterTemplateId);
      if (filterStatus) listParams.status = filterStatus;
      if (subKeyword.trim()) listParams.keyword = subKeyword.trim();

      const [listRes, statsRes] = await Promise.all([
        api.get<FormSubmission[]>('/forms/submissions', { params: listParams }),
        api.get<FormStatisticsResponse>('/forms/statistics', { params: commonParams }),
      ]);
      setSubmissions(listRes.data || []);
      setStats(statsRes.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải thống kê phiếu trình ký.');
    } finally {
      setLoadingSubs(false);
    }
  }, [activeCompanyId, month, year, filterDeptId, filterTemplateId, filterStatus, subKeyword, toast]);

  useEffect(() => {
    loadDepartments();
    loadTemplates();
  }, [loadDepartments, loadTemplates]);

  useEffect(() => {
    if (activeTab === 'statistics') {
      loadSubmissionsAndStats();
    }
  }, [activeTab, loadSubmissionsAndStats]);

  // =========================================================================
  // TAB 1 ACTIONS
  // =========================================================================
  const filteredTemplates = useMemo(() => {
    const kw = tplSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (!showInactive && !t.isActive) return false;
      if (tplCategory !== 'ALL' && t.category !== tplCategory) return false;
      if (!kw) return true;
      return (
        t.formCode.toLowerCase().includes(kw) ||
        t.title.toLowerCase().includes(kw) ||
        (t.description || '').toLowerCase().includes(kw)
      );
    });
  }, [templates, showInactive, tplCategory, tplSearch]);

  const deptNameMap = useMemo(() => {
    const map = new Map<number, string>();
    departments.forEach((d) => map.set(d.id, d.name));
    return map;
  }, [departments]);

  const handlePreviewTemplate = async (tpl: FormTemplate) => {
    try {
      const res = await api.post<{ html: string; paperSize: string; orientation: string }>(
        '/form-templates/preview-print',
        {
          companyId: tpl.companyId,
          formCode: tpl.formCode,
          title: tpl.title,
          paperSize: tpl.paperSize,
          orientation: tpl.orientation,
          hasAmountField: tpl.hasAmountField,
          fieldsSchemaJson: tpl.fieldsSchemaJson,
          printTemplateHtml: tpl.printTemplateHtml,
        }
      );
      setPrintModal({
        open: true,
        title: `Xem trước mẫu — ${tpl.title}`,
        submissionCode: tpl.formCode,
        paperSize: res.data.paperSize,
        orientation: res.data.orientation,
        html: res.data.html,
      });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tạo bản xem trước.');
    }
  };

  const handleCloneTemplate = async (tpl: FormTemplate) => {
    try {
      const res = await api.post<{ message: string }>(`/form-templates/${tpl.id}/clone`);
      toast.success(res.data?.message || 'Đã nhân bản biểu mẫu thành công.');
      loadTemplates();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể nhân bản biểu mẫu.');
    }
  };

  const handleDeleteTemplate = async (tpl: FormTemplate) => {
    const msg =
      (tpl.submissionCount || 0) > 0
        ? `Biểu mẫu "${tpl.title}" đã có ${tpl.submissionCount} phiếu phát sinh nên sẽ được chuyển sang trạng thái Ngưng sử dụng. Tiếp tục?`
        : `Bạn có chắc muốn xóa vĩnh viễn biểu mẫu "${tpl.title}" (${tpl.formCode})?`;
    if (!window.confirm(msg)) return;
    try {
      const res = await api.delete<{ message: string }>(`/form-templates/${tpl.id}`);
      toast.success(res.data?.message || 'Thao tác thành công.');
      loadTemplates();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xóa biểu mẫu.');
    }
  };

  // =========================================================================
  // TAB 2 ACTIONS
  // =========================================================================
  const handleShiftMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonth(m);
    setYear(y);
  };

  const handlePrintSubmission = async (sub: FormSubmission) => {
    try {
      const res = await api.get<{
        html: string;
        paperSize: string;
        orientation: string;
        submissionCode: string;
        title: string;
      }>(`/forms/submissions/${sub.id}/render-print`, {
        params: { incrementPrint: true },
      });
      setPrintModal({
        open: true,
        title: res.data.title || sub.title,
        submissionCode: res.data.submissionCode || sub.submissionCode,
        paperSize: res.data.paperSize,
        orientation: res.data.orientation,
        html: res.data.html,
      });
      loadSubmissionsAndStats();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tạo bản in cho phiếu này.');
    }
  };

  const openStatusModal = (sub: FormSubmission, initialStatus: FormSubmissionStatus) => {
    setStatusModalSub(sub);
    setTargetStatus(initialStatus);
    setStatusNote(sub.note || '');
    setSignedPhotoUrl(sub.signedPhotoUrl || '');
  };

  const handleUploadSignedPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{ fileUrl: string }>('/forms/submissions/upload-attachment', formData);
      setSignedPhotoUrl(res.data.fileUrl);
      toast.success('Đã tải ảnh chụp bản đã ký.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải ảnh lên.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleConfirmStatus = async () => {
    if (!statusModalSub) return;
    setSavingStatus(true);
    try {
      const res = await api.patch<{ message: string }>(`/forms/submissions/${statusModalSub.id}/status`, {
        status: targetStatus,
        signedPhotoUrl: signedPhotoUrl || null,
        note: statusNote.trim(),
      });
      toast.success(res.data?.message || 'Cập nhật trạng thái phiếu thành công.');
      setStatusModalSub(null);
      loadSubmissionsAndStats();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể cập nhật trạng thái phiếu.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const params: Record<string, string | number> = {
        companyId: activeCompanyId,
        month,
        year,
      };
      if (filterDeptId) params.departmentId = Number(filterDeptId);
      if (filterTemplateId) params.templateId = Number(filterTemplateId);
      if (filterStatus) params.status = filterStatus;

      const res = await api.get('/forms/submissions/export-excel', {
        params,
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Thong_Ke_Phieu_Trinh_Ky_T${String(month).padStart(2, '0')}_${year}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Đã xuất file Excel đối chiếu tháng.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xuất file Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={FileText}
        title="Kho Biểu Mẫu & Thống Kê Trình Ký"
        subtitle="Thiết kế mẫu in A4/A5 trực quan, quản lý quy định đính kèm và đối chiếu xác nhận ký cuối tháng."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'templates' ? (
              <button
                type="button"
                onClick={() => {
                  setEditingTemplate(null);
                  setDesignerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold shadow-xs transition"
              >
                <Plus className="w-4 h-4" />
                Tạo Biểu Mẫu Mới
              </button>
            ) : (
              <button
                type="button"
                disabled={exportingExcel}
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {exportingExcel ? 'Đang xuất Excel...' : 'Xuất Excel đối chiếu tháng'}
              </button>
            )}
          </div>
        }
      />

      {/* Tabs Switcher */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'templates' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('templates')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <FileText size={15} />
          <span>Kho Biểu Mẫu &amp; Thiết Kế Bản In ({templates.length})</span>
        </button>

        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'statistics' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('statistics')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <BarChart3 size={15} />
          <span>Thống Kê &amp; Xác Nhận Trình Ký</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: TEMPLATE REPOSITORY                                            */}
      {/* ===================================================================== */}
      {activeTab === 'templates' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tplSearch}
                  onChange={(e) => setTplSearch(e.target.value)}
                  placeholder="Tìm mã biểu mẫu (DNTT, PXK...), tên mẫu..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                />
              </div>

              <select
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-[#0056B3]"
              >
                <option value="ALL">Tất cả nhóm biểu mẫu</option>
                {(Object.keys(FORM_CATEGORY_META) as FormCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {FORM_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none px-2">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                  className="rounded border-slate-300 text-[#0056B3]"
                />
                Hiện mẫu ngưng dùng
              </label>
            </div>

            <button
              type="button"
              onClick={loadTemplates}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTemplates ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>

          <DataTable<FormTemplate>
            flat
            data={filteredTemplates}
            loading={loadingTemplates}
            loadingText="Đang tải kho biểu mẫu..."
            emptyMessage="Chưa có biểu mẫu nào phù hợp bộ lọc."
            rowKey={(tpl) => tpl.id}
            itemLabel="biểu mẫu"
            columns={[
              {
                key: 'title',
                header: 'Mã & Tên Biểu Mẫu',
                render: (tpl) => (
                  <div className="max-w-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold">
                        {tpl.formCode}
                      </span>
                      <span className="font-bold text-slate-900">{tpl.title}</span>
                    </div>
                    {tpl.description && <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{tpl.description}</p>}
                  </div>
                ),
              },
              {
                key: 'category',
                header: 'Nhóm',
                nowrap: true,
                render: (tpl) => {
                  const cat = FORM_CATEGORY_META[tpl.category] || FORM_CATEGORY_META.FINANCE;
                  return (
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${cat.badgeClass}`}>
                      {cat.label}
                    </span>
                  );
                },
              },
              {
                key: 'paper',
                header: 'Khổ In',
                nowrap: true,
                render: (tpl) => (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                    {tpl.paperSize} · {tpl.orientation === 'LANDSCAPE' ? 'Ngang' : 'Dọc'}
                  </span>
                ),
              },
              {
                key: 'config',
                header: 'Cấu Hình & Ràng Buộc',
                render: (tpl) => {
                  const fieldsCount = parseFieldsSchema(tpl.fieldsSchemaJson).length;
                  return (
                    <div className="flex flex-wrap gap-1">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056B3] font-semibold text-[11px]">
                        {fieldsCount} trường nhập
                      </span>
                      {tpl.requireAttachment && (
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[11px]">
                          Bắt buộc đính kèm
                        </span>
                      )}
                      {tpl.hasAmountField && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                          Có tổng tiền
                        </span>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'scope',
                header: 'Phạm Vi',
                render: (tpl) => {
                  const allowedIds = tpl.allowedDepartmentIds || [];
                  return allowedIds.length === 0 ? (
                    <span className="text-slate-600 font-medium text-xs">Tất cả phòng ban</span>
                  ) : (
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {allowedIds.slice(0, 2).map((did) => (
                        <span key={did} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                          {deptNameMap.get(did) || `PB #${did}`}
                        </span>
                      ))}
                      {allowedIds.length > 2 && (
                        <span className="text-[11px] text-slate-500 font-semibold">+{allowedIds.length - 2}</span>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'count',
                header: 'Đã Lập',
                align: 'center',
                render: (tpl) => <span className="font-extrabold text-slate-800">{tpl.submissionCount ?? 0}</span>,
              },
              {
                key: 'status',
                header: 'Trạng Thái',
                align: 'center',
                nowrap: true,
                render: (tpl) =>
                  tpl.isActive ? (
                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                      Đang dùng
                    </span>
                  ) : (
                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 font-bold text-[11px]">
                      Ngưng dùng
                    </span>
                  ),
              },
              {
                key: 'actions',
                header: 'Thao Tác',
                width: 130,
                align: 'right',
                nowrap: true,
                render: (tpl) => (
                  <TableActionButtons
                    onEdit={() => {
                      setEditingTemplate(tpl);
                      setDesignerOpen(true);
                    }}
                    editTitle="Chỉnh sửa & Thiết kế mẫu in"
                    onDelete={() => handleDeleteTemplate(tpl)}
                    deleteTitle="Xóa / Ngưng sử dụng biểu mẫu"
                    extraActions={[
                      {
                        key: 'preview',
                        label: 'Xem trước bản in',
                        icon: <Eye size={14} />,
                        variant: 'primary',
                        onClick: () => handlePreviewTemplate(tpl),
                      },
                      {
                        key: 'clone',
                        label: 'Nhân bản biểu mẫu',
                        icon: <Copy size={14} />,
                        onClick: () => handleCloneTemplate(tpl),
                      },
                    ]}
                  />
                ),
              },
            ] as DataTableColumn<FormTemplate>[]}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: STATISTICS & SIGN-OFF TRACKING                                 */}
      {/* ===================================================================== */}
      {activeTab === 'statistics' && (
        <div className="space-y-4">
          {/* KPI SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0056B3] flex items-center justify-center shrink-0">
                <Printer className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Tổng phiếu tháng {month}/{year}</div>
                <div className="text-2xl font-black text-slate-900 leading-tight">{stats?.totalCount ?? 0}</div>
                <div className="text-[11px] text-slate-500">{stats?.totalPrintCount ?? 0} lượt in trình ký</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-xs flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Đã xác nhận ký duyệt</div>
                <div className="text-2xl font-black text-emerald-700 leading-tight">
                  {stats?.signedApprovedCount ?? 0}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold truncate">
                  {formatVnd(stats?.approvedAmount)} VNĐ
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-xs flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Đang chờ ký</div>
                <div className="text-2xl font-black text-amber-700 leading-tight">
                  {stats?.printedPendingCount ?? 0}
                </div>
                <div className="text-[11px] text-amber-700 font-semibold truncate">
                  {formatVnd(stats?.pendingAmount)} VNĐ
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-blue-200/80 p-4 shadow-xs flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Tổng tiền đề nghị tháng</div>
                <div className="text-lg font-black text-[#0056B3] leading-tight truncate">
                  {formatVnd(stats?.totalRequestedAmount)} đ
                </div>
                <div className="text-[11px] text-slate-500">
                  Từ chối: {stats?.rejectedCount ?? 0} · Đã hủy: {stats?.cancelledCount ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* COMPACT BREAKDOWN BY TEMPLATE & DEPARTMENT */}
          {stats && (stats.byTemplate.length > 0 || stats.byDepartment.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#0056B3]" />
                  Tổng hợp theo loại biểu mẫu (Tháng {month}/{year})
                </h3>
                <div className="space-y-2">
                  {stats.byTemplate.map((item) => (
                    <div
                      key={item.templateId}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-xl bg-slate-50 border border-slate-100"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">
                          {item.formCode}
                        </span>
                        <span className="font-bold text-slate-800 truncate">{item.templateTitle}</span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-slate-600">
                          <strong>{item.signedApprovedCount}</strong>/{item.totalCount} duyệt
                        </span>
                        <span className="font-extrabold text-[#0056B3] min-w-[90px] text-right">
                          {item.totalAmount > 0 ? `${formatVnd(item.totalAmount)} đ` : '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#0056B3]" />
                  Tổng hợp theo phòng ban
                </h3>
                <div className="space-y-2">
                  {stats.byDepartment.map((d, idx) => (
                    <div
                      key={d.departmentId ?? `none-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-xl bg-slate-50 border border-slate-100"
                    >
                      <span className="font-bold text-slate-800 truncate">{d.departmentName}</span>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-slate-600">
                          {d.totalCount} phiếu ({d.printedPendingCount} chờ)
                        </span>
                        <span className="font-extrabold text-emerald-700 min-w-[90px] text-right">
                          {d.totalAmount > 0 ? `${formatVnd(d.totalAmount)} đ` : '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FILTER BAR & SUBMISSIONS TABLE */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center gap-2.5">
              {/* Month stepper */}
              <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleShiftMonth(-1)}
                  className="px-2 py-2 hover:bg-slate-100 text-slate-600"
                  title="Tháng trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-3 text-xs font-extrabold text-slate-800 whitespace-nowrap">
                  Tháng {String(month).padStart(2, '0')} / {year}
                </span>
                <button
                  type="button"
                  onClick={() => handleShiftMonth(1)}
                  className="px-2 py-2 hover:bg-slate-100 text-slate-600"
                  title="Tháng sau"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <select
                value={filterDeptId}
                onChange={(e) => setFilterDeptId(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
              >
                <option value="">Tất cả phòng ban</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={filterTemplateId}
                onChange={(e) => setFilterTemplateId(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
              >
                <option value="">Tất cả biểu mẫu</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.formCode}] {t.title}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="PRINTED_PENDING">Chờ ký</option>
                <option value="SIGNED_APPROVED">Đã ký duyệt</option>
                <option value="REJECTED">Từ chối</option>
                <option value="CANCELLED">Đã hủy</option>
              </select>

              <div className="relative flex-1 min-w-[230px]">
                <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={subKeyword}
                  onChange={(e) => setSubKeyword(e.target.value)}
                  placeholder="Quét mã QR / Tìm mã phiếu, tên nhân viên, trích yếu..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                />
              </div>

              <button
                type="button"
                onClick={loadSubmissionsAndStats}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSubs ? 'animate-spin' : ''}`} />
                Lọc
              </button>
            </div>

            <DataTable<FormSubmission>
              flat
              data={submissions}
              loading={loadingSubs}
              loadingText="Đang tải danh sách phiếu trình ký..."
              emptyMessage={`Không có phiếu trình ký nào trong tháng ${month}/${year}.`}
              rowKey={(sub) => sub.id}
              itemLabel="phiếu"
              columns={[
                {
                  key: 'code',
                  header: 'Mã Phiếu & Ngày Lập',
                  nowrap: true,
                  render: (sub) => (
                    <div>
                      <div className="font-mono font-extrabold text-[#0056B3]">{sub.submissionCode}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatDateTimeVi(sub.createdAt)} · In {sub.printCount} lần
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'template',
                  header: 'Biểu Mẫu & Trích Yếu',
                  render: (sub) => (
                    <div className="max-w-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white font-mono text-[10px] font-bold">
                          {sub.formCode}
                        </span>
                        <span className="text-[11px] text-slate-500 font-semibold">{sub.templateTitle}</span>
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5 line-clamp-2">{sub.title}</div>
                    </div>
                  ),
                },
                {
                  key: 'employee',
                  header: 'Người Đề Nghị',
                  nowrap: true,
                  render: (sub) => (
                    <div>
                      <div className="font-bold text-slate-900">{sub.employeeName}</div>
                      <div className="text-[11px] text-slate-500">
                        {sub.employeeCode} · {sub.departmentName || '—'}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'amount',
                  header: 'Tổng Số Tiền',
                  align: 'right',
                  nowrap: true,
                  render: (sub) =>
                    sub.totalAmount != null && sub.totalAmount > 0 ? (
                      <span className="font-extrabold text-slate-900">{formatVnd(sub.totalAmount)} đ</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    ),
                },
                {
                  key: 'attachments',
                  header: 'Chứng Từ',
                  align: 'center',
                  nowrap: true,
                  render: (sub) => {
                    const attCount = sub.attachments?.length || 0;
                    return (
                      <button
                        type="button"
                        onClick={() => setViewingSubmission(sub)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${attCount > 0 || sub.signedPhotoUrl
                          ? 'bg-blue-50 border-blue-200 text-[#0056B3] hover:bg-blue-100'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                          }`}
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{attCount} tệp</span>
                        {sub.signedPhotoUrl && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 ml-0.5" />}
                      </button>
                    );
                  },
                },
                {
                  key: 'status',
                  header: 'Trạng Thái',
                  align: 'center',
                  nowrap: true,
                  render: (sub) => {
                    const st = FORM_STATUS_META[sub.status] || FORM_STATUS_META.PRINTED_PENDING;
                    return (
                      <div>
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}>
                          {st.label}
                        </span>
                        {sub.confirmedByName && <div className="text-[10px] text-slate-500 mt-0.5">{sub.confirmedByName}</div>}
                      </div>
                    );
                  },
                },
                {
                  key: 'actions',
                  header: 'Thao Tác',
                  width: 90,
                  align: 'right',
                  nowrap: true,
                  render: (sub) => (
                    <TableActionButtons
                      extraActions={[
                        {
                          key: 'print',
                          label: 'Xem & In lại bản trình ký',
                          icon: <Printer size={14} />,
                          variant: 'primary',
                          onClick: () => handlePrintSubmission(sub),
                        },
                        {
                          key: 'approve',
                          label: 'Xác nhận Đã ký duyệt',
                          icon: <CheckCircle2 size={14} />,
                          variant: 'success',
                          onClick: () => openStatusModal(sub, 'SIGNED_APPROVED'),
                        },
                        {
                          key: 'reject',
                          label: 'Từ chối phiếu',
                          icon: <XCircle size={14} />,
                          variant: 'danger',
                          onClick: () => openStatusModal(sub, 'REJECTED'),
                        },
                        {
                          key: 'attachments',
                          label: 'Xem hồ sơ chứng từ',
                          icon: <Paperclip size={14} />,
                          dividerBefore: true,
                          onClick: () => setViewingSubmission(sub),
                        },
                      ]}
                    />
                  ),
                },
              ] as DataTableColumn<FormSubmission>[]}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DESIGNER MODAL (STEP 1 & 2)                                           */}
      {/* ===================================================================== */}
      <FormTemplateDesignerModal
        isOpen={designerOpen}
        companyId={activeCompanyId}
        departments={departments}
        editingTemplate={editingTemplate}
        onClose={() => setDesignerOpen(false)}
        onSaved={() => {
          setDesignerOpen(false);
          loadTemplates();
        }}
      />

      {/* ===================================================================== */}
      {/* PRINT PREVIEW MODAL                                                   */}
      {/* ===================================================================== */}
      <PrintPreviewModal
        isOpen={printModal.open}
        title={printModal.title}
        submissionCode={printModal.submissionCode}
        paperSize={printModal.paperSize}
        orientation={printModal.orientation}
        html={printModal.html}
        onClose={() => setPrintModal((prev) => ({ ...prev, open: false }))}
      />

      {/* ===================================================================== */}
      {/* ATTACHMENTS & SIGNED PHOTO VIEWER MODAL                               */}
      {/* ===================================================================== */}
      {viewingSubmission && (
        <div
          className="fixed inset-0 z-[95] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingSubmission(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Hồ sơ chứng từ — {viewingSubmission.submissionCode}
                </h3>
                <p className="text-xs text-slate-500">
                  {viewingSubmission.title} · {viewingSubmission.employeeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSubmission(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Signed Paper Photo */}
              {viewingSubmission.signedPhotoUrl && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      Bản chụp / Scan giấy đã ký lưu đối chiếu
                    </span>
                    <a
                      href={resolveStorageUrl(viewingSubmission.signedPhotoUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0056B3] hover:underline"
                    >
                      Mở tab mới <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  {/\.(png|jpe?g|webp|gif)$/i.test(viewingSubmission.signedPhotoUrl) ? (
                    <img
                      src={resolveStorageUrl(viewingSubmission.signedPhotoUrl)}
                      alt="Bản đã ký"
                      className="max-h-72 rounded-xl border border-emerald-200 object-contain bg-white mx-auto"
                    />
                  ) : (
                    <a
                      href={resolveStorageUrl(viewingSubmission.signedPhotoUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-emerald-800"
                    >
                      <Download className="w-4 h-4" /> Tải bản ký duyệt
                    </a>
                  )}
                </div>
              )}

              {/* Note */}
              {viewingSubmission.note && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  <strong>Ghi chú duyệt:</strong> {viewingSubmission.note}
                </div>
              )}

              {/* Attachments */}
              <div>
                <h4 className="text-xs font-extrabold text-slate-700 uppercase mb-2.5">
                  Chứng từ nhân viên đính kèm ({viewingSubmission.attachments?.length || 0})
                </h4>
                {!viewingSubmission.attachments || viewingSubmission.attachments.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                    Phiếu này không có tệp chứng từ đính kèm.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {viewingSubmission.attachments.map((att, idx) => {
                      const url = resolveStorageUrl(att.fileUrl);
                      const isImage = att.fileType === 'IMAGE' || /\.(png|jpe?g|webp|gif)$/i.test(att.fileName);
                      return (
                        <div
                          key={att.id ?? idx}
                          className="rounded-xl border border-slate-200 p-3 flex flex-col gap-2 bg-slate-50/60"
                        >
                          {isImage && (
                            <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200 bg-white">
                              <img src={url} alt={att.fileName} className="w-full h-40 object-contain" />
                            </a>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {isImage ? (
                                <ImageIcon className="w-4 h-4 text-[#0056B3] shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-[#0056B3] shrink-0" />
                              )}
                              <span className="text-xs font-bold text-slate-800 truncate">{att.fileName}</span>
                            </div>
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              download={att.fileName}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0056B3] text-[11px] font-bold text-[#0056B3] shrink-0"
                            >
                              <Download className="w-3 h-3" /> Xem / Tải
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STATUS CONFIRMATION MODAL (SIGNED_APPROVED / REJECTED)                */}
      {/* ===================================================================== */}
      {statusModalSub && (
        <div
          className="fixed inset-0 z-[95] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setStatusModalSub(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Cập nhật đối chiếu ký — {statusModalSub.submissionCode}
                </h3>
                <p className="text-xs text-slate-500">{statusModalSub.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setStatusModalSub(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">Người lập:</span>{' '}
                  <strong className="text-slate-900">{statusModalSub.employeeName}</strong> ({statusModalSub.departmentName})
                </div>
                {statusModalSub.totalAmount != null && statusModalSub.totalAmount > 0 && (
                  <div>
                    <span className="text-slate-500">Tổng số tiền:</span>{' '}
                    <strong className="text-[#0056B3]">{formatVnd(statusModalSub.totalAmount)} VNĐ</strong>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">Trạng thái đối chiếu</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'SIGNED_APPROVED', label: 'Đã ký duyệt', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                      { key: 'REJECTED', label: 'Từ chối', activeCls: 'bg-red-600 text-white border-red-600' },
                      { key: 'PRINTED_PENDING', label: 'Chờ ký', activeCls: 'bg-amber-500 text-white border-amber-500' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setTargetStatus(opt.key)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition ${targetStatus === opt.key
                        ? opt.activeCls
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  Ảnh chụp / Scan bản giấy đã ký (không bắt buộc)
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#0056B3]" />
                    {uploadingPhoto ? 'Đang tải lên...' : 'Tải ảnh / PDF bản ký'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      className="hidden"
                      disabled={uploadingPhoto}
                      onChange={handleUploadSignedPhoto}
                    />
                  </label>
                  {signedPhotoUrl && (
                    <a
                      href={resolveStorageUrl(signedPhotoUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-emerald-700 hover:underline truncate"
                    >
                      Đã đính kèm bản ký ✓
                    </a>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  Ghi chú của Kế toán / Ban Giám Đốc
                </label>
                <textarea
                  rows={3}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="VD: Giám đốc đã ký duyệt ngày..., kế toán đã chi chuyển khoản / lý do từ chối..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModalSub(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingStatus}
                onClick={handleConfirmStatus}
                className="px-4 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {savingStatus ? 'Đang lưu...' : 'Lưu xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
