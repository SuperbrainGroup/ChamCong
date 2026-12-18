import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState, SkeletonCardGrid } from '../../components/ui/DesignPrimitives';
import {
  Printer,
  FileText,
  Upload,
  Paperclip,
  Trash2,
  Plus,
  Copy,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  User,
  Building2,
  Briefcase,
  Calendar as CalendarIcon,
  Download,
  ExternalLink,
  X,
  ShieldCheck,
  Image as ImageIcon,
  History,
  Sparkles,
} from 'lucide-react';
import { api, recurringServicesApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  FormAutoFillProfile,
  FormCategory,
  FormFieldSchema,
  FormPrefillDraft,
  FormSubmission,
  FormSubmissionAttachment,
  FormTemplate,
} from '../../types';
import {
  FORM_CATEGORY_META,
  FORM_STATUS_META,
  formatDateTimeVi,
  formatVnd,
  numberToVietnameseWords,
  parseFieldsSchema,
  resolveStorageUrl,
} from '../../utils/formUtils';
import { PageHeader } from '../../components/PageHeader';
import { DateInput } from '../../components/DateInput';
import { DataTable } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { PrintPreviewModal } from '../../components/forms/PrintPreviewModal';

interface LineItemRow {
  name: string;
  unit: string;
  qty: string;
  unitPrice: string;
  note: string;
}

const createEmptyLineItem = (): LineItemRow => ({
  name: '',
  unit: '',
  qty: '1',
  unitPrice: '',
  note: '',
});

export const EssFormsView: React.FC = () => {
  const { selectedCompany } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<'create' | 'my'>('create');

  // =========================================================================
  // TAB 1: CREATE & PRINT FORM
  // =========================================================================
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [profile, setProfile] = useState<FormAutoFillProfile | null>(null);
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | FormCategory>('ALL');
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);

  const [submissionTitle, setSubmissionTitle] = useState('');
  const [fieldValues, setFieldValues] = useState<Record<string, any>>({});
  const [attachments, setAttachments] = useState<FormSubmissionAttachment[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [prefillDraft, setPrefillDraft] = useState<FormPrefillDraft | null>(null);
  const pendingPrefillRef = useRef<FormPrefillDraft | null>(null);

  // =========================================================================
  // TAB 2: MY SUBMISSIONS
  // =========================================================================
  const [mySubmissions, setMySubmissions] = useState<FormSubmission[]>([]);
  const [loadingMy, setLoadingMy] = useState(false);
  const [myStatusFilter, setMyStatusFilter] = useState<string>('');
  const [mySearch, setMySearch] = useState('');

  // Modals
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    title: string;
    submissionCode?: string;
    paperSize?: string;
    orientation?: string;
    html: string;
    autoPrint?: boolean;
  }>({ open: false, title: '', html: '', autoPrint: false });

  const [viewingSubmission, setViewingSubmission] = useState<FormSubmission | null>(null);

  // =========================================================================
  // DATA LOADERS
  // =========================================================================
  const loadAvailableTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const res = await api.get<{
        employeeProfile: FormAutoFillProfile;
        templates: FormTemplate[];
      }>('/forms/available-templates', {
        params: selectedCompany?.id ? { companyId: selectedCompany.id } : undefined,
      });
      setProfile(res.data?.employeeProfile || null);
      const list = res.data?.templates || [];
      setTemplates(list);

      // Kiểm tra xem có dữ liệu tạo nhanh từ Dịch vụ cố định (spb_form_prefill) không
      const rawPrefill = sessionStorage.getItem('spb_form_prefill');
      if (rawPrefill) {
        sessionStorage.removeItem('spb_form_prefill');
        try {
          const parsed = JSON.parse(rawPrefill) as FormPrefillDraft;
          pendingPrefillRef.current = parsed;
          setPrefillDraft(parsed);
          setActiveTab('create');
          const matchedTpl = list.find(
            (t) => t.formCode.toUpperCase() === (parsed.templateCode || '').toUpperCase()
          );
          if (matchedTpl) {
            initializedTemplateIdRef.current = null;
            setSelectedTemplateId(matchedTpl.id);
            return;
          }
        } catch { }
      }

      setSelectedTemplateId((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải danh sách biểu mẫu.');
    } finally {
      setLoadingTemplates(false);
    }
  }, [selectedCompany?.id, toast]);

  const loadMySubmissions = useCallback(async () => {
    setLoadingMy(true);
    try {
      const res = await api.get<FormSubmission[]>('/forms/submissions/my', {
        params: selectedCompany?.id ? { companyId: selectedCompany.id } : undefined,
      });
      setMySubmissions(res.data || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải lịch sử phiếu của bạn.');
    } finally {
      setLoadingMy(false);
    }
  }, [selectedCompany?.id, toast]);

  useEffect(() => {
    loadAvailableTemplates();
    loadMySubmissions();
  }, [loadAvailableTemplates, loadMySubmissions]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  const activeSchema: FormFieldSchema[] = useMemo(
    () => parseFieldsSchema(selectedTemplate?.fieldsSchemaJson),
    [selectedTemplate?.fieldsSchemaJson]
  );

  const initializedTemplateIdRef = useRef<number | null>(null);

  const initializeFormForTemplate = useCallback((tpl: FormTemplate | null) => {
    initializedTemplateIdRef.current = tpl?.id ?? null;
    if (!tpl) {
      setSubmissionTitle('');
      setFieldValues({});
      setAttachments([]);
      return;
    }
    const schema = parseFieldsSchema(tpl.fieldsSchemaJson);
    const nextValues: Record<string, any> = {};
    const todayIso = new Date().toISOString().slice(0, 10);
    const draft = pendingPrefillRef.current;
    const isMatchingDraft =
      draft && tpl.formCode.toUpperCase() === (draft.templateCode || '').toUpperCase();

    schema.forEach((f) => {
      if (f.type === 'LINE_ITEMS') {
        if (isMatchingDraft && draft) {
          nextValues[f.key] = [
            {
              name: draft.recurringServiceName || draft.title,
              unit: 'Kỳ',
              qty: '1',
              unitPrice: draft.amount ? String(Math.round(draft.amount)) : '',
              note: [draft.dueDate ? `Hạn ${draft.dueDate}` : '', draft.providerName || '']
                .filter(Boolean)
                .join(' · '),
            },
          ];
        } else {
          nextValues[f.key] = [createEmptyLineItem()];
        }
      } else if (f.type === 'SELECT') {
        nextValues[f.key] = f.options?.[0] ?? '';
      } else if (f.type === 'DATE') {
        nextValues[f.key] = isMatchingDraft && draft?.dueDate ? draft.dueDate : todayIso;
      } else if (f.type === 'CURRENCY' && isMatchingDraft && draft?.amount) {
        nextValues[f.key] = String(Math.round(draft.amount));
      } else if (
        isMatchingDraft &&
        draft &&
        (f.type === 'TEXTAREA' || f.key.includes('noi_dung') || f.key.includes('muc_dich') || f.key.includes('ly_do'))
      ) {
        nextValues[f.key] = [draft.title, draft.notes || ''].filter(Boolean).join('\n');
      } else if (isMatchingDraft && draft?.providerName && f.key.includes('nha_cung_cap')) {
        nextValues[f.key] = draft.providerName;
      } else {
        nextValues[f.key] = '';
      }
    });

    setSubmissionTitle(isMatchingDraft && draft ? draft.title : tpl.title);
    setFieldValues(nextValues);
    setAttachments([]);
    if (isMatchingDraft) {
      pendingPrefillRef.current = null;
    }
  }, []);

  useEffect(() => {
    const nextId = selectedTemplate?.id ?? null;
    if (nextId !== initializedTemplateIdRef.current) {
      initializeFormForTemplate(selectedTemplate);
    }
  }, [selectedTemplate, initializeFormForTemplate]);

  // =========================================================================
  // COMPUTED AMOUNT (MATCHES SERVER LOGIC)
  // =========================================================================
  const computedTotalAmount = useMemo<number>(() => {
    if (!selectedTemplate?.hasAmountField) return 0;
    let amountFields = activeSchema.filter((f) => f.isAmountSource);
    if (amountFields.length === 0) {
      amountFields = activeSchema.filter(
        (f) => f.type === 'CURRENCY' || (f.type === 'LINE_ITEMS' && f.showAmount !== false)
      );
    }
    let total = 0;
    for (const f of amountFields) {
      const val = fieldValues[f.key];
      if (f.type === 'LINE_ITEMS' && Array.isArray(val)) {
        for (const row of val as LineItemRow[]) {
          const qty = parseFloat(String(row.qty || '0').replace(/,/g, '')) || 0;
          const price = parseFloat(String(row.unitPrice || '0').replace(/,/g, '')) || 0;
          total += qty * price;
        }
      } else {
        const num = parseFloat(String(val ?? '0').replace(/,/g, '')) || 0;
        total += num;
      }
    }
    return Math.round(total);
  }, [selectedTemplate?.hasAmountField, activeSchema, fieldValues]);

  // =========================================================================
  // FIELD & LINE ITEM HANDLERS
  // =========================================================================
  const updateField = (key: string, value: any) => {
    setFieldValues((prev) => ({ ...prev, [key]: value }));
  };

  const updateLineItem = (fieldKey: string, rowIdx: number, prop: keyof LineItemRow, value: string) => {
    setFieldValues((prev) => {
      const current: LineItemRow[] = Array.isArray(prev[fieldKey]) ? [...prev[fieldKey]] : [createEmptyLineItem()];
      current[rowIdx] = { ...current[rowIdx], [prop]: value };
      return { ...prev, [fieldKey]: current };
    });
  };

  const addLineItem = (fieldKey: string) => {
    setFieldValues((prev) => {
      const current: LineItemRow[] = Array.isArray(prev[fieldKey]) ? [...prev[fieldKey]] : [];
      return { ...prev, [fieldKey]: [...current, createEmptyLineItem()] };
    });
  };

  const removeLineItem = (fieldKey: string, rowIdx: number) => {
    setFieldValues((prev) => {
      const current: LineItemRow[] = Array.isArray(prev[fieldKey]) ? [...prev[fieldKey]] : [];
      if (current.length <= 1) return { ...prev, [fieldKey]: [createEmptyLineItem()] };
      current.splice(rowIdx, 1);
      return { ...prev, [fieldKey]: current };
    });
  };

  // =========================================================================
  // FILE UPLOAD HANDLERS
  // =========================================================================
  const uploadFilesList = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setUploadingFiles(true);
    try {
      const uploaded: FormSubmissionAttachment[] = [];
      for (const file of arr) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await api.post<FormSubmissionAttachment>('/forms/submissions/upload-attachment', fd);
        if (res.data?.fileUrl) {
          uploaded.push(res.data);
        }
      }
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded]);
        toast.success(`Đã đính kèm thành công ${uploaded.length} tệp chứng từ.`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi khi tải tệp chứng từ lên máy chủ.');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      uploadFilesList(e.dataTransfer.files);
    }
  };

  // =========================================================================
  // SAVE & PRINT SUBMISSION
  // =========================================================================
  const handleSaveAndPrint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;

    if (!submissionTitle.trim()) {
      toast.error('Vui lòng nhập trích yếu / tiêu đề phiếu.');
      return;
    }

    // Validate required dynamic fields
    const payloadData: Record<string, any> = {};
    for (const f of activeSchema) {
      const val = fieldValues[f.key];
      if (f.type === 'LINE_ITEMS') {
        const rows: LineItemRow[] = Array.isArray(val) ? val : [];
        const cleaned = rows
          .filter((r) => r.name.trim() !== '')
          .map((r) => {
            const qty = parseFloat(String(r.qty || '0').replace(/,/g, '')) || 0;
            const unitPrice = parseFloat(String(r.unitPrice || '0').replace(/,/g, '')) || 0;
            return {
              name: r.name.trim(),
              unit: r.unit.trim(),
              qty,
              unitPrice,
              amount: f.showAmount === false ? 0 : qty * unitPrice,
              note: r.note.trim(),
            };
          });
        if (f.required && cleaned.length === 0) {
          toast.error(`Vui lòng nhập ít nhất 1 dòng trong "${f.label}".`);
          return;
        }
        payloadData[f.key] = cleaned;
      } else if (f.type === 'CURRENCY' || f.type === 'NUMBER') {
        const raw = String(val ?? '').replace(/,/g, '').trim();
        if (f.required && (!raw || Number.isNaN(Number(raw)) || Number(raw) <= 0)) {
          toast.error(`Vui lòng nhập "${f.label}" hợp lệ (> 0).`);
          return;
        }
        payloadData[f.key] = raw ? Number(raw) : 0;
      } else {
        const str = String(val ?? '').trim();
        if (f.required && !str) {
          toast.error(`Vui lòng điền thông tin bắt buộc: "${f.label}".`);
          return;
        }
        payloadData[f.key] = str;
      }
    }

    if (selectedTemplate.requireAttachment && attachments.length === 0) {
      toast.error(
        selectedTemplate.attachmentGuide
          ? `Biểu mẫu này bắt buộc đính kèm chứng từ: ${selectedTemplate.attachmentGuide}`
          : 'Biểu mẫu này bắt buộc đính kèm tệp chứng từ trước khi lưu và in.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const createRes = await api.post<{
        message: string;
        submission: { id: number; submissionCode: string; title: string };
      }>('/forms/submissions', {
        templateId: selectedTemplate.id,
        title: submissionTitle.trim(),
        formDataJson: JSON.stringify(payloadData),
        totalAmount: selectedTemplate.hasAmountField ? computedTotalAmount : null,
        attachments: attachments.map((a) => ({
          fileName: a.fileName,
          fileUrl: a.fileUrl,
          fileType: a.fileType,
        })),
      });

      const created = createRes.data?.submission;
      if (prefillDraft?.recurringServiceId && created?.id) {
        try {
          await recurringServicesApi.linkForm(prefillDraft.recurringServiceId, {
            formSubmissionId: created.id,
            amount: selectedTemplate.hasAmountField ? computedTotalAmount : prefillDraft.amount,
            note: `Tạo nhanh phiếu ${created.submissionCode} (${selectedTemplate.formCode})`,
          });
        } catch {
          // Không chặn luồng in phiếu nếu liên kết lịch sử gặp lỗi nhẹ
        }
        setPrefillDraft(null);
      }
      toast.success(`Đã lưu phiếu ${created.submissionCode}! Đang mở bản in trình ký...`);

      // Render print HTML immediately (incrementPrint=false since CreateSubmission sets PrintCount=1)
      const printRes = await api.get<{
        html: string;
        paperSize: string;
        orientation: string;
        submissionCode: string;
        title: string;
      }>(`/forms/submissions/${created.id}/render-print`, {
        params: { incrementPrint: false },
      });

      setPrintModal({
        open: true,
        title: printRes.data.title || created.title,
        submissionCode: printRes.data.submissionCode || created.submissionCode,
        paperSize: printRes.data.paperSize,
        orientation: printRes.data.orientation,
        html: printRes.data.html,
        autoPrint: true,
      });

      initializeFormForTemplate(selectedTemplate);
      loadMySubmissions();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể lưu phiếu trình ký.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // TAB 2 ACTIONS
  // =========================================================================
  const filteredMySubmissions = useMemo(() => {
    const kw = mySearch.trim().toLowerCase();
    return mySubmissions.filter((s) => {
      if (myStatusFilter && s.status !== myStatusFilter) return false;
      if (!kw) return true;
      return (
        s.submissionCode.toLowerCase().includes(kw) ||
        s.title.toLowerCase().includes(kw) ||
        (s.templateTitle || '').toLowerCase().includes(kw) ||
        (s.formCode || '').toLowerCase().includes(kw)
      );
    });
  }, [mySubmissions, myStatusFilter, mySearch]);

  const handleReprint = async (sub: FormSubmission) => {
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
        autoPrint: false,
      });
      loadMySubmissions();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải bản in.');
    }
  };

  const handleCloneSubmission = async (sub: FormSubmission) => {
    if (!window.confirm(`Nhân bản nhanh phiếu "${sub.submissionCode}" thành phiếu mới với mã mới?`)) return;
    try {
      const res = await api.post<{
        message: string;
        submission: { id: number; submissionCode: string; title: string };
      }>(`/forms/submissions/${sub.id}/clone`);
      toast.success(res.data?.message || 'Đã nhân bản phiếu thành công.');
      await loadMySubmissions();

      // Open print preview of the newly cloned submission
      if (res.data?.submission?.id) {
        const printRes = await api.get<{
          html: string;
          paperSize: string;
          orientation: string;
          submissionCode: string;
          title: string;
        }>(`/forms/submissions/${res.data.submission.id}/render-print`, {
          params: { incrementPrint: false },
        });
        setPrintModal({
          open: true,
          title: printRes.data.title || res.data.submission.title,
          submissionCode: printRes.data.submissionCode || res.data.submission.submissionCode,
          paperSize: printRes.data.paperSize,
          orientation: printRes.data.orientation,
          html: printRes.data.html,
          autoPrint: false,
        });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể nhân bản phiếu.');
    }
  };

  const handleCancelSubmission = async (sub: FormSubmission) => {
    if (!window.confirm(`Bạn có chắc muốn hủy phiếu "${sub.submissionCode}"?`)) return;
    try {
      await api.patch(`/forms/submissions/${sub.id}/status`, {
        status: 'CANCELLED',
        note: 'Nhân viên tự hủy phiếu',
      });
      toast.success(`Đã hủy phiếu ${sub.submissionCode}.`);
      loadMySubmissions();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể hủy phiếu.');
    }
  };

  const visibleTemplates = useMemo(() => {
    if (selectedCategory === 'ALL') return templates;
    return templates.filter((t) => t.category === selectedCategory);
  }, [templates, selectedCategory]);

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={Printer}
        title="Biểu Mẫu & In Trình Ký"
        subtitle="Chọn đúng loại phiếu cần dùng, điền nhanh theo mẫu, đính kèm chứng từ và xuất bản in A4/A5 trình ký tươi."
      />

      {/* Tabs Switcher */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'create' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('create')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <Sparkles size={15} />
          <span>Tạo Phiếu &amp; In Trình Ký</span>
        </button>

        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'my' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => {
            setActiveTab('my');
            loadMySubmissions();
          }}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <History size={15} />
          <span>Phiếu Của Tôi ({mySubmissions.length})</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: CREATE & PRINT                                                 */}
      {/* ===================================================================== */}
      {activeTab === 'create' && (
        <div className="space-y-5">
          {/* STEP 1: CHOOSE TEMPLATE */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black text-slate-900">1. Chọn loại biểu mẫu cần lập</h2>
                <p className="text-xs text-slate-500">
                  Mỗi biểu mẫu tự động hiển thị đúng các trường cần điền và khổ giấy in chuẩn.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${selectedCategory === 'ALL'
                      ? 'bg-[#0056B3] text-white border-[#0056B3]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                >
                  Tất cả ({templates.length})
                </button>
                {(Object.keys(FORM_CATEGORY_META) as FormCategory[]).map((cat) => {
                  const count = templates.filter((t) => t.category === cat).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${selectedCategory === cat
                          ? 'bg-[#0056B3] text-white border-[#0056B3]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                      {FORM_CATEGORY_META[cat].label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {loadingTemplates ? (
              <SkeletonCardGrid count={4} columnsClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" />
            ) : visibleTemplates.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Chưa có biểu mẫu khả dụng"
                description="Hiện chưa có biểu mẫu trình ký nào được kích hoạt cho phòng ban của bạn."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {visibleTemplates.map((tpl) => {
                  const active = tpl.id === selectedTemplateId;
                  const cat = FORM_CATEGORY_META[tpl.category] || FORM_CATEGORY_META.FINANCE;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`text-left rounded-2xl p-3.5 border-2 transition flex flex-col justify-between gap-2.5 ${active
                          ? 'border-[#0056B3] bg-blue-50/50 shadow-sm ring-2 ring-[#0056B3]/15'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50/60'
                        }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-extrabold ${active ? 'bg-[#0056B3] text-white' : 'bg-slate-900 text-white'
                              }`}
                          >
                            {tpl.formCode}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">
                            {tpl.paperSize} {tpl.orientation === 'LANDSCAPE' ? 'Ngang' : 'Dọc'}
                          </span>
                        </div>
                        <div className="font-extrabold text-sm text-slate-900 leading-snug">{tpl.title}</div>
                        {tpl.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">{tpl.description}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${cat.badgeClass}`}>
                          {cat.label}
                        </span>
                        {tpl.requireAttachment && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Bắt buộc đính kèm
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* STEP 2: DYNAMIC FORM WORKSPACE */}
          {selectedTemplate && (
            <form onSubmit={handleSaveAndPrint} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-[#0056B3] to-[#004494] text-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#FFC72C] text-slate-900 font-mono text-xs font-black">
                      {selectedTemplate.formCode}
                    </span>
                    <h2 className="text-base font-black">{selectedTemplate.title}</h2>
                  </div>
                  <p className="text-xs text-blue-100 mt-0.5">
                    Khổ in tự động: <strong>{selectedTemplate.paperSize}</strong> (
                    {selectedTemplate.orientation === 'LANDSCAPE' ? 'Ngang' : 'Dọc'}) · Tự động sinh mã phiếu &amp; mã QR khi in
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => initializeFormForTemplate(selectedTemplate)}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
                >
                  Làm mới nội dung
                </button>
              </div>

              <div className="p-5 space-y-5">
                {/* AUTO-FILLED EMPLOYEE PROFILE */}
                {profile && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-2">
                      Thông tin người lập (Tự động điền từ hồ sơ nhân sự)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-[#0056B3] shrink-0" />
                        <div>
                          <div className="text-[10px] text-slate-500">Họ tên / Mã NV</div>
                          <div className="font-bold text-slate-900">
                            {profile.fullName} ({profile.employeeCode})
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#0056B3] shrink-0" />
                        <div>
                          <div className="text-[10px] text-slate-500">Phòng ban</div>
                          <div className="font-bold text-slate-900">{profile.departmentName}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Briefcase className="w-4 h-4 text-[#0056B3] shrink-0" />
                        <div>
                          <div className="text-[10px] text-slate-500">Chức vụ</div>
                          <div className="font-bold text-slate-900">{profile.positionTitle}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <CalendarIcon className="w-4 h-4 text-[#0056B3] shrink-0" />
                        <div>
                          <div className="text-[10px] text-slate-500">Cơ sở / Ngày lập</div>
                          <div className="font-bold text-slate-900">
                            {profile.companyCode} · {profile.todayDate}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUBMISSION TITLE */}
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    Trích yếu / Tiêu đề phiếu <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={submissionTitle}
                    onChange={(e) => setSubmissionTitle(e.target.value)}
                    placeholder={`VD: ${selectedTemplate.title} — tháng ${new Date().getMonth() + 1}`}
                    className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                  />
                </div>

                {/* DYNAMIC FIELDS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeSchema.map((field) => {
                    const isFullWidth = field.type === 'TEXTAREA' || field.type === 'LINE_ITEMS';
                    const val = fieldValues[field.key];

                    if (field.type === 'LINE_ITEMS') {
                      const rows: LineItemRow[] = Array.isArray(val) ? val : [createEmptyLineItem()];
                      const showAmt = field.showAmount !== false;
                      const cols = field.columns || [];
                      const tableTotal = showAmt
                        ? rows.reduce((sum, r) => {
                          const q = parseFloat(String(r.qty || '0').replace(/,/g, '')) || 0;
                          const p = parseFloat(String(r.unitPrice || '0').replace(/,/g, '')) || 0;
                          return sum + q * p;
                        }, 0)
                        : 0;

                      return (
                        <div key={field.key} className="md:col-span-2 space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-extrabold text-slate-700">
                              {field.label} {field.required && <span className="text-red-500">*</span>}
                            </label>
                            <button
                              type="button"
                              onClick={() => addLineItem(field.key)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0056B3] text-xs font-bold transition"
                            >
                              <Plus className="w-3.5 h-3.5" /> Thêm dòng
                            </button>
                          </div>

                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                                  <th className="py-2.5 px-2.5 text-center w-10">STT</th>
                                  <th className="py-2.5 px-2.5 min-w-[200px]">
                                    {cols[0] || (showAmt ? 'Nội dung khoản chi' : 'Tên vật tư / Hạng mục')}
                                  </th>
                                  {!showAmt && (
                                    <th className="py-2.5 px-2.5 w-24">{cols[1] || 'ĐVT'}</th>
                                  )}
                                  <th className="py-2.5 px-2.5 w-24 text-center">
                                    {showAmt ? cols[1] || 'Số lượng' : cols[2] || 'Số lượng'}
                                  </th>
                                  {showAmt && (
                                    <>
                                      <th className="py-2.5 px-2.5 w-36 text-right">{cols[2] || 'Đơn giá (VNĐ)'}</th>
                                      <th className="py-2.5 px-2.5 w-36 text-right">Thành tiền</th>
                                    </>
                                  )}
                                  <th className="py-2.5 px-2.5 min-w-[140px]">{cols[3] || 'Ghi chú'}</th>
                                  <th className="py-2.5 px-2 w-10"></th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {rows.map((row, idx) => {
                                  const rowQty = parseFloat(String(row.qty || '0').replace(/,/g, '')) || 0;
                                  const rowPrice = parseFloat(String(row.unitPrice || '0').replace(/,/g, '')) || 0;
                                  const rowAmt = rowQty * rowPrice;
                                  return (
                                    <tr key={idx} className="bg-white">
                                      <td className="py-2 px-2 text-center font-bold text-slate-500">{idx + 1}</td>
                                      <td className="py-2 px-2">
                                        <input
                                          type="text"
                                          value={row.name}
                                          onChange={(e) => updateLineItem(field.key, idx, 'name', e.target.value)}
                                          placeholder="Nhập tên hạng mục..."
                                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-[#0056B3] focus:outline-none"
                                        />
                                      </td>
                                      {!showAmt && (
                                        <td className="py-2 px-2">
                                          <input
                                            type="text"
                                            value={row.unit}
                                            onChange={(e) => updateLineItem(field.key, idx, 'unit', e.target.value)}
                                            placeholder="Bộ / Cuốn"
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-[#0056B3] focus:outline-none text-center"
                                          />
                                        </td>
                                      )}
                                      <td className="py-2 px-2">
                                        <input
                                          type="number"
                                          min="0"
                                          step="any"
                                          value={row.qty}
                                          onChange={(e) => updateLineItem(field.key, idx, 'qty', e.target.value)}
                                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-[#0056B3] focus:outline-none text-center font-bold"
                                        />
                                      </td>
                                      {showAmt && (
                                        <>
                                          <td className="py-2 px-2">
                                            <input
                                              type="number"
                                              min="0"
                                              step="1000"
                                              value={row.unitPrice}
                                              onChange={(e) => updateLineItem(field.key, idx, 'unitPrice', e.target.value)}
                                              placeholder="0"
                                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-[#0056B3] focus:outline-none text-right font-semibold"
                                            />
                                          </td>
                                          <td className="py-2 px-2 text-right font-extrabold text-slate-900 whitespace-nowrap">
                                            {formatVnd(rowAmt)} đ
                                          </td>
                                        </>
                                      )}
                                      <td className="py-2 px-2">
                                        <input
                                          type="text"
                                          value={row.note}
                                          onChange={(e) => updateLineItem(field.key, idx, 'note', e.target.value)}
                                          placeholder="Ghi chú..."
                                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-[#0056B3] focus:outline-none"
                                        />
                                      </td>
                                      <td className="py-2 px-1.5 text-center">
                                        <button
                                          type="button"
                                          onClick={() => removeLineItem(field.key, idx)}
                                          title="Xóa dòng"
                                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              {showAmt && (
                                <tfoot>
                                  <tr className="bg-blue-50/70 border-t border-blue-200">
                                    <td colSpan={4} className="py-2.5 px-3 text-right font-extrabold text-slate-800">
                                      TỔNG CỘNG BẢNG KÊ:
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-black text-sm text-[#0056B3] whitespace-nowrap">
                                      {formatVnd(tableTotal)} đ
                                    </td>
                                    <td colSpan={2} className="py-2.5 px-2 text-[11px] italic text-slate-600">
                                      {numberToVietnameseWords(tableTotal)}
                                    </td>
                                  </tr>
                                </tfoot>
                              )}
                            </table>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={field.key} className={isFullWidth ? 'md:col-span-2' : ''}>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          {field.label} {field.required && <span className="text-red-500">*</span>}
                        </label>

                        {field.type === 'TEXTAREA' && (
                          <textarea
                            rows={3}
                            required={field.required}
                            value={val ?? ''}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            placeholder={field.placeholder || ''}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                          />
                        )}

                        {field.type === 'TEXT' && (
                          <input
                            type="text"
                            required={field.required}
                            value={val ?? ''}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            placeholder={field.placeholder || ''}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                          />
                        )}

                        {field.type === 'NUMBER' && (
                          <input
                            type="number"
                            step="any"
                            required={field.required}
                            value={val ?? ''}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            placeholder={field.placeholder || '0'}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                          />
                        )}

                        {field.type === 'CURRENCY' && (
                          <div className="space-y-1">
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                step="1000"
                                required={field.required}
                                value={val ?? ''}
                                onChange={(e) => updateField(field.key, e.target.value)}
                                placeholder={field.placeholder || 'VD: 2000000'}
                                className="w-full pl-3.5 pr-14 py-2 text-sm font-extrabold text-[#0056B3] rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                                VNĐ
                              </span>
                            </div>
                            {Number(val) > 0 && (
                              <div className="text-[11px] text-slate-600 italic">
                                Bằng chữ: <strong className="text-slate-800">{numberToVietnameseWords(Number(val))}</strong>
                              </div>
                            )}
                          </div>
                        )}

                        {field.type === 'DATE' && (
                          <DateInput
                            value={val ?? ''}
                            onChange={(iso) => updateField(field.key, iso)}
                            required={field.required}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300"
                          />
                        )}

                        {field.type === 'SELECT' && (
                          <select
                            required={field.required}
                            value={val ?? ''}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            className="w-full px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3]/25 focus:border-[#0056B3]"
                          >
                            {(field.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* SUMMARY AMOUNT BOX */}
                {selectedTemplate.hasAmountField && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-extrabold text-[#0056B3] uppercase">
                        Tổng số tiền đề nghị trên phiếu
                      </div>
                      <div className="text-xs text-slate-600 italic mt-0.5">
                        Bằng chữ: <strong className="text-slate-900">{numberToVietnameseWords(computedTotalAmount)}</strong>
                      </div>
                    </div>
                    <div className="text-2xl font-black text-[#0056B3]">
                      {formatVnd(computedTotalAmount)} <span className="text-sm font-bold">VNĐ</span>
                    </div>
                  </div>
                )}

                {/* ATTACHMENTS UPLOAD ZONE */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                      <Paperclip className="w-4 h-4 text-[#0056B3]" />
                      Chứng từ đính kèm (Hóa đơn, báo giá, bảng kê...)
                      {selectedTemplate.requireAttachment ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                          BẮT BUỘC
                        </span>
                      ) : (
                        <span className="text-[11px] font-normal text-slate-400">(Không bắt buộc)</span>
                      )}
                    </label>
                  </div>

                  {selectedTemplate.attachmentGuide && (
                    <div
                      className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${selectedTemplate.requireAttachment
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>{selectedTemplate.attachmentGuide}</span>
                    </div>
                  )}

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDropFiles}
                    className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${dragOver
                        ? 'border-[#0056B3] bg-blue-50/70'
                        : 'border-slate-300 bg-slate-50/50 hover:border-blue-400'
                      }`}
                  >
                    <Upload className="w-7 h-7 text-[#0056B3] mx-auto mb-1.5" />
                    <div className="text-xs font-bold text-slate-700">
                      Kéo thả tệp vào đây hoặc{' '}
                      <label className="text-[#0056B3] underline cursor-pointer">
                        chọn từ máy tính
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.xlsx,.xls,.csv,.doc,.docx"
                          className="hidden"
                          disabled={uploadingFiles}
                          onChange={(e) => {
                            const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
                            e.target.value = '';
                            if (selectedFiles.length > 0) {
                              void uploadFilesList(selectedFiles);
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {uploadingFiles
                        ? 'Đang tải chứng từ lên máy chủ...'
                        : 'Hỗ trợ PDF, Ảnh chụp hóa đơn (JPG/PNG), Excel, Word (tối đa 15MB/tệp)'}
                    </div>
                  </div>

                  {attachments.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {attachments.map((att, idx) => (
                        <div
                          key={`${att.fileUrl}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {att.fileType === 'IMAGE' ? (
                              <ImageIcon className="w-4 h-4 text-[#0056B3] shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-[#0056B3] shrink-0" />
                            )}
                            <a
                              href={resolveStorageUrl(att.fileUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-bold text-slate-800 hover:text-[#0056B3] truncate"
                            >
                              {att.fileName}
                            </a>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* ACTION BAR */}
              <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Phiếu sẽ tự động lưu lịch sử, sinh mã QR đối chiếu và mở cửa sổ in trình ký ngay lập tức.
                </div>
                <button
                  type="submit"
                  disabled={submitting || uploadingFiles}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-sm font-black shadow-md transition disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  {submitting ? 'Đang lưu & tạo bản in...' : 'Lưu & Xuất Bản In'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: MY SUBMISSIONS HISTORY                                         */}
      {/* ===================================================================== */}
      {activeTab === 'my' && (
        <DataTable<FormSubmission>
          data={filteredMySubmissions}
          rowKey={(sub) => sub.id}
          loading={loadingMy}
          loadingText="Đang tải lịch sử phiếu của bạn..."
          emptyMessage="Bạn chưa lập phiếu trình ký nào."
          defaultPageSize={10}
          itemLabel="phiếu"
          toolbar={
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mySearch}
                    onChange={(e) => setMySearch(e.target.value)}
                    placeholder="Tìm theo mã phiếu, tên biểu mẫu, trích yếu..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-[#0056B3]"
                  />
                </div>

                <select
                  value={myStatusFilter}
                  onChange={(e) => setMyStatusFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="PRINTED_PENDING">Chờ ký tươi</option>
                  <option value="SIGNED_APPROVED">Đã ký duyệt</option>
                  <option value="REJECTED">Từ chối</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              </div>

              <button
                type="button"
                onClick={loadMySubmissions}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMy ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            </div>
          }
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
              key: 'title',
              header: 'Loại Phiếu & Trích Yếu',
              minWidth: '240px',
              render: (sub) => (
                <div className="max-w-md">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white font-mono text-[10px] font-bold">
                      {sub.formCode}
                    </span>
                    <span className="text-[11px] text-slate-500 font-semibold">{sub.templateTitle}</span>
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">{sub.title}</div>
                  {sub.note && (
                    <div className="text-[11px] text-amber-800 mt-0.5">Ghi chú: {sub.note}</div>
                  )}
                </div>
              ),
            },
            {
              key: 'totalAmount',
              header: 'Tổng Tiền',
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
              header: 'Đính Kèm',
              align: 'center',
              nowrap: true,
              render: (sub) => {
                const attCount = sub.attachments?.length || 0;
                return (
                  <button
                    type="button"
                    onClick={() => setViewingSubmission(sub)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${attCount > 0 || sub.signedPhotoUrl
                        ? 'bg-blue-50 border-blue-200 text-[#0056B3] hover:bg-blue-100'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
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
                  <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.badgeClass}`}>
                    {st.label}
                  </span>
                );
              },
            },
            {
              key: 'actions',
              header: 'Thao Tác',
              align: 'right',
              nowrap: true,
              render: (sub) => (
                <TableActionButtons
                  onDelete={sub.status === 'PRINTED_PENDING' ? () => handleCancelSubmission(sub) : undefined}
                  deleteTitle="Hủy phiếu đang chờ ký"
                  extraActions={[
                    {
                      key: 'reprint',
                      label: 'Xem & In lại bản trình ký',
                      icon: <Printer size={14} />,
                      variant: 'primary',
                      onClick: () => handleReprint(sub),
                    },
                    {
                      key: 'clone',
                      label: 'Nhân bản thành phiếu mới',
                      icon: <Copy size={14} />,
                      onClick: () => handleCloneSubmission(sub),
                    },
                    {
                      key: 'attachments',
                      label: 'Xem chứng từ & bản ký',
                      icon: <Paperclip size={14} />,
                      onClick: () => setViewingSubmission(sub),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}

      {/* PRINT PREVIEW MODAL */}
      <PrintPreviewModal
        isOpen={printModal.open}
        title={printModal.title}
        submissionCode={printModal.submissionCode}
        paperSize={printModal.paperSize}
        orientation={printModal.orientation}
        html={printModal.html}
        autoPrint={printModal.autoPrint}
        onClose={() => setPrintModal((prev) => ({ ...prev, open: false, autoPrint: false }))}
      />

      {/* ATTACHMENTS VIEWER MODAL */}
      {viewingSubmission && (
        <div
          className="fixed inset-0 z-[95] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingSubmission(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Chứng từ đính kèm — {viewingSubmission.submissionCode}
                </h3>
                <p className="text-xs text-slate-500">{viewingSubmission.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSubmission(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {viewingSubmission.signedPhotoUrl && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" /> Bản giấy đã ký duyệt
                    </span>
                    <a
                      href={resolveStorageUrl(viewingSubmission.signedPhotoUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0056B3] hover:underline"
                    >
                      Mở <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  {/\.(png|jpe?g|webp|gif)$/i.test(viewingSubmission.signedPhotoUrl) && (
                    <img
                      src={resolveStorageUrl(viewingSubmission.signedPhotoUrl)}
                      alt="Bản ký duyệt"
                      className="max-h-60 rounded-lg border border-emerald-200 bg-white object-contain mx-auto"
                    />
                  )}
                </div>
              )}

              {(!viewingSubmission.attachments || viewingSubmission.attachments.length === 0) ? (
                <div className="py-6 text-center text-xs text-slate-400">Không có tệp chứng từ đính kèm.</div>
              ) : (
                <div className="space-y-2">
                  {viewingSubmission.attachments.map((att, idx) => (
                    <div
                      key={att.id ?? idx}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <span className="text-xs font-bold text-slate-800 truncate">{att.fileName}</span>
                      <a
                        href={resolveStorageUrl(att.fileUrl)}
                        target="_blank"
                        rel="noreferrer"
                        download={att.fileName}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0056B3] text-[11px] font-bold text-[#0056B3] shrink-0"
                      >
                        <Download className="w-3 h-3" /> Xem / Tải
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
