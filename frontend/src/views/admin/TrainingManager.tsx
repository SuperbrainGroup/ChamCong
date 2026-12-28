import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  GraduationCap,
  FileText,
  HelpCircle,
  BarChart3,
  Plus,
  Upload,
  ExternalLink,
  Search,
  Users,
  CheckCircle2,
  Video,
  Link as LinkIcon,
  FileCheck,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, trainingApi } from '../../api/client';
import { formatDateTimeVN } from '../../utils/dateFormat';
import {
  Department,
  JobPosition,
  TrainingCategory,
  TrainingDocument,
  TrainingFileType,
  TrainingOption,
  TrainingQuestion,
  TrainingReportRow,
  TrainingTarget
} from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { TargetMatrixSelector } from '../../components/training/TargetMatrixSelector';

interface TrainingManagerProps {
  onBack?: () => void;
}

const CATEGORY_LABELS: Record<TrainingCategory, { label: string; color: string }> = {
  POLICY: { label: 'Nội quy', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  SOP: { label: 'Quy trình SOP', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  SKILL: { label: 'Chuyên môn', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ONBOARDING: { label: 'Hội nhập', color: 'bg-amber-50 text-amber-700 border-amber-200' }
};

const DEFAULT_OPTIONS: TrainingOption[] = [
  { key: 'A', text: '' },
  { key: 'B', text: '' },
  { key: 'C', text: '' },
  { key: 'D', text: '' }
];

export const TrainingManager: React.FC<TrainingManagerProps> = () => {
  const { user, selectedCompany, companies } = useAuth();
  const toast = useToast();

  const activeCompanyId = selectedCompany?.id ?? user?.companyId ?? companies[0]?.id ?? 1;
  const isStaffOrAbove = ['ADMIN', 'DIRECTOR', 'HR', 'OPERATOR'].includes(user?.role?.toUpperCase() || '')
    || user?.isManagementDepartment === true;

  const [activeTab, setActiveTab] = useState<'documents' | 'questions' | 'reports'>('documents');
  const [loading, setLoading] = useState(false);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<JobPosition[]>([]);
  const [documents, setDocuments] = useState<TrainingDocument[]>([]);
  const [questions, setQuestions] = useState<TrainingQuestion[]>([]);
  const [reports, setReports] = useState<TrainingReportRow[]>([]);
  const [lockedDepartmentId, setLockedDepartmentId] = useState<number | null>(null);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [filterDocId, setFilterDocId] = useState<number>(0);
  const [reportDeptId, setReportDeptId] = useState<number>(0);
  const [reportPosId, setReportPosId] = useState<number>(0);

  // Document Modal
  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<TrainingDocument | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docCategory, setDocCategory] = useState<TrainingCategory>('SOP');
  const [docFileType, setDocFileType] = useState<TrainingFileType>('PDF');
  const [docFileUrl, setDocFileUrl] = useState('');
  const [docMandatory, setDocMandatory] = useState(true);
  const [docTargets, setDocTargets] = useState<TrainingTarget[]>([{ departmentId: null, positionId: null }]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [savingDoc, setSavingDoc] = useState(false);

  // Question Modal
  const [showQuesModal, setShowQuesModal] = useState(false);
  const [editingQues, setEditingQues] = useState<TrainingQuestion | null>(null);
  const [quesDocId, setQuesDocId] = useState<number | ''>('');
  const [quesText, setQuesText] = useState('');
  const [quesOptions, setQuesOptions] = useState<TrainingOption[]>(DEFAULT_OPTIONS);
  const [quesCorrectKey, setQuesCorrectKey] = useState('A');
  const [quesExplanation, setQuesExplanation] = useState('');
  const [quesActive, setQuesActive] = useState(true);
  const [quesTargets, setQuesTargets] = useState<TrainingTarget[]>([{ departmentId: null, positionId: null }]);
  const [savingQues, setSavingQues] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [deptRes, posRes, docData, quesData, repData] = await Promise.all([
        api.get<Department[]>(`/companies/${activeCompanyId}/departments`).catch(() => ({ data: [] })),
        api.get<JobPosition[]>(`/job-positions?companyId=${activeCompanyId}`).catch(() => ({ data: [] })),
        trainingApi.getDocuments(activeCompanyId),
        trainingApi.getQuestions(activeCompanyId),
        trainingApi.getReports(activeCompanyId, reportDeptId || undefined, reportPosId || undefined)
      ]);
      setDepartments(deptRes.data || []);
      setPositions(posRes.data || []);
      setDocuments(docData || []);
      setQuestions(quesData || []);
      setReports(repData?.employees || []);
      setLockedDepartmentId(repData?.lockedDepartmentId ?? null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải dữ liệu đào tạo.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, reportDeptId, reportPosId, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const formatTargetsSummary = (targets: TrainingTarget[]) => {
    if (!targets || targets.length === 0) return 'Chưa phân quyền';
    return targets
      .map(t => {
        const d = t.departmentName || (t.departmentId ? `PB #${t.departmentId}` : 'Tất cả phòng ban');
        const p = t.positionTitle || (t.positionId ? `Vị trí #${t.positionId}` : 'Tất cả chức vụ');
        return `${d} - ${p}`;
      })
      .join(', ');
  };

  // =========================================================================
  // DOCUMENT MODAL HANDLERS
  // =========================================================================

  const openCreateDoc = () => {
    setEditingDoc(null);
    setDocTitle('');
    setDocDesc('');
    setDocCategory('SOP');
    setDocFileType('PDF');
    setDocFileUrl('');
    setDocMandatory(true);
    setDocTargets([{ departmentId: lockedDepartmentId ?? null, positionId: null }]);
    setShowDocModal(true);
  };

  const openEditDoc = (doc: TrainingDocument) => {
    setEditingDoc(doc);
    setDocTitle(doc.title);
    setDocDesc(doc.description || '');
    setDocCategory(doc.category);
    setDocFileType(doc.fileType);
    setDocFileUrl(doc.fileUrl);
    setDocMandatory(doc.isMandatory);
    setDocTargets(
      doc.targets.length > 0
        ? doc.targets.map(t => ({ departmentId: t.departmentId, positionId: t.positionId }))
        : [{ departmentId: lockedDepartmentId ?? null, positionId: null }]
    );
    setShowDocModal(true);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const res = await trainingApi.uploadFile(file);
      setDocFileUrl(res.url);
      if (res.fileType === 'VIDEO' || res.fileType === 'DOCX' || res.fileType === 'PDF') {
        setDocFileType(res.fileType as TrainingFileType);
      }
      toast.success('Đã tải lên tệp tài liệu thành công.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi tải lên tệp.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSaveDoc = async () => {
    if (!docTitle.trim()) {
      toast.warning('Vui lòng nhập tiêu đề tài liệu.');
      return;
    }
    if (!docFileUrl.trim()) {
      toast.warning('Vui lòng tải lên tệp hoặc nhập liên kết tài liệu.');
      return;
    }
    setSavingDoc(true);
    try {
      const payload = {
        companyId: activeCompanyId,
        title: docTitle.trim(),
        description: docDesc.trim() || null,
        category: docCategory,
        fileUrl: docFileUrl.trim(),
        fileType: docFileType,
        isMandatory: docMandatory,
        targets: docTargets.map(t => ({
          departmentId: lockedDepartmentId ?? t.departmentId,
          positionId: t.positionId
        }))
      };
      if (editingDoc) {
        await trainingApi.updateDocument(editingDoc.id, payload);
        toast.success('Đã cập nhật tài liệu đào tạo.');
      } else {
        await trainingApi.createDocument(payload);
        toast.success('Đã thêm tài liệu đào tạo mới.');
      }
      setShowDocModal(false);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể lưu tài liệu.');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDoc = async (doc: TrainingDocument) => {
    if (!window.confirm(`Bạn có chắc muốn xóa tài liệu "${doc.title}"?`)) return;
    try {
      await trainingApi.deleteDocument(doc.id);
      toast.success('Đã xóa tài liệu đào tạo.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xóa tài liệu.');
    }
  };

  // =========================================================================
  // QUESTION MODAL HANDLERS
  // =========================================================================

  const openCreateQues = () => {
    setEditingQues(null);
    setQuesDocId('');
    setQuesText('');
    setQuesOptions(DEFAULT_OPTIONS.map(o => ({ ...o })));
    setQuesCorrectKey('A');
    setQuesExplanation('');
    setQuesActive(true);
    setQuesTargets([{ departmentId: lockedDepartmentId ?? null, positionId: null }]);
    setShowQuesModal(true);
  };

  const openEditQues = (q: TrainingQuestion) => {
    setEditingQues(q);
    setQuesDocId(q.documentId || '');
    setQuesText(q.questionText);
    const mergedOptions = DEFAULT_OPTIONS.map(def => {
      const found = q.options.find(o => o.key === def.key);
      return found ? { ...found } : { ...def };
    });
    setQuesOptions(mergedOptions);
    setQuesCorrectKey(q.correctOptionKey || 'A');
    setQuesExplanation(q.explanation || '');
    setQuesActive(q.isActive);
    setQuesTargets(
      q.targets.length > 0
        ? q.targets.map(t => ({ departmentId: t.departmentId, positionId: t.positionId }))
        : [{ departmentId: lockedDepartmentId ?? null, positionId: null }]
    );
    setShowQuesModal(true);
  };

  const handleSaveQues = async () => {
    if (!quesText.trim()) {
      toast.warning('Vui lòng nhập nội dung câu hỏi.');
      return;
    }
    const filledOptions = quesOptions.filter(o => o.text.trim().length > 0);
    if (filledOptions.length < 2) {
      toast.warning('Vui lòng nhập ít nhất 2 lựa chọn đáp án.');
      return;
    }
    if (!filledOptions.some(o => o.key === quesCorrectKey)) {
      toast.warning('Đáp án đúng phải thuộc một lựa chọn đã nhập nội dung.');
      return;
    }

    setSavingQues(true);
    try {
      const payload = {
        companyId: activeCompanyId,
        documentId: quesDocId ? Number(quesDocId) : null,
        questionText: quesText.trim(),
        options: filledOptions.map(o => ({ key: o.key, text: o.text.trim() })),
        correctOptionKey: quesCorrectKey,
        explanation: quesExplanation.trim() || null,
        isActive: quesActive,
        targets: quesTargets.map(t => ({
          departmentId: lockedDepartmentId ?? t.departmentId,
          positionId: t.positionId
        }))
      };
      if (editingQues) {
        await trainingApi.updateQuestion(editingQues.id, payload);
        toast.success('Đã cập nhật câu hỏi trắc nghiệm.');
      } else {
        await trainingApi.createQuestion(payload);
        toast.success('Đã thêm câu hỏi trắc nghiệm.');
      }
      setShowQuesModal(false);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể lưu câu hỏi.');
    } finally {
      setSavingQues(false);
    }
  };

  const handleDeleteQues = async (q: TrainingQuestion) => {
    if (!window.confirm('Bạn có chắc muốn xóa câu hỏi này?')) return;
    try {
      await trainingApi.deleteQuestion(q.id);
      toast.success('Đã xóa câu hỏi.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xóa câu hỏi.');
    }
  };

  // Filtered lists
  const filteredDocs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(d =>
      d.title.toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q)
    );
  }, [documents, searchText]);

  const filteredQuestions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return questions.filter(item => {
      if (filterDocId && item.documentId !== filterDocId) return false;
      if (!q) return true;
      return item.questionText.toLowerCase().includes(q);
    });
  }, [questions, searchText, filterDocId]);

  const filteredReports = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(r =>
      r.fullName.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q)
    );
  }, [reports, searchText]);

  const getScoreBadge = (score?: number | null) => {
    if (score === null || score === undefined) {
      return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500">Chưa làm bài</span>;
    }
    if (score >= 80) {
      return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">{score}%</span>;
    }
    if (score >= 50) {
      return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">{score}%</span>;
    }
    return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">{score}%</span>;
  };

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={GraduationCap}
        title="Đào Tạo Nhân Viên & Trắc Nghiệm Quiz"
        subtitle={
          lockedDepartmentId
            ? 'Quản lý tài liệu & câu hỏi kiểm tra kiến thức trong phạm vi phòng ban của bạn.'
            : 'Quản lý kho tài liệu đào tạo, ngân hàng câu hỏi trắc nghiệm và báo cáo kết quả theo Phòng ban × Chức danh.'
        }
        badge={
          !isStaffOrAbove && lockedDepartmentId ? (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
              Trưởng bộ phận
            </span>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Làm mới
            </button>
            {activeTab === 'documents' && (
              <button
                type="button"
                onClick={openCreateDoc}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700 shadow-sm"
              >
                <Plus size={16} /> Thêm tài liệu
              </button>
            )}
            {activeTab === 'questions' && (
              <button
                type="button"
                onClick={openCreateQues}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700 shadow-sm"
              >
                <Plus size={16} /> Thêm câu hỏi
              </button>
            )}
          </div>
        }
      />

      {/* Tabs + Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm mt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${activeTab === 'documents'
                ? 'bg-[#0056B3] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
              }`}
          >
            <FileText size={16} /> Kho Tài liệu ({documents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${activeTab === 'questions'
                ? 'bg-[#0056B3] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
              }`}
          >
            <HelpCircle size={16} /> Ngân hàng Câu hỏi ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${activeTab === 'reports'
                ? 'bg-[#0056B3] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
              }`}
          >
            <BarChart3 size={16} /> Báo cáo Kết quả ({reports.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'questions' && (
            <select
              value={filterDocId}
              onChange={(e) => setFilterDocId(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white text-slate-700"
            >
              <option value={0}>Tất cả tài liệu ôn tập</option>
              {documents.map(d => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          )}
          {activeTab === 'reports' && (
            <>
              {!lockedDepartmentId && (
                <select
                  value={reportDeptId}
                  onChange={(e) => {
                    setReportDeptId(Number(e.target.value));
                    setReportPosId(0);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white text-slate-700"
                >
                  <option value={0}>Tất cả phòng ban</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              )}
              <select
                value={reportPosId}
                onChange={(e) => setReportPosId(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white text-slate-700"
              >
                <option value={0}>Tất cả chức vụ</option>
                {positions
                  .filter(p => (!lockedDepartmentId || p.departmentId === lockedDepartmentId) && (!reportDeptId || p.departmentId === reportDeptId))
                  .map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
              </select>
            </>
          )}
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm kiếm..."
              className="pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0056B3]"
            />
          </div>
        </div>
      </div>

      {/* TAB 1: DOCUMENTS */}
      {activeTab === 'documents' && (
        <DataTable<TrainingDocument>
          data={filteredDocs}
          loading={loading}
          loadingText="Đang tải kho tài liệu đào tạo..."
          emptyMessage='Chưa có tài liệu đào tạo nào. Hãy bấm "Thêm tài liệu" để khởi tạo.'
          rowKey={(doc) => doc.id}
          itemLabel="tài liệu"
          columns={[
            {
              key: 'document',
              header: 'Tài liệu đào tạo',
              render: (doc) => (
                <div className="flex items-start gap-2.5 max-w-md">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0056B3] flex items-center justify-center shrink-0 mt-0.5">
                    {doc.fileType === 'VIDEO' ? <Video size={18} /> : doc.fileType === 'LINK' ? <LinkIcon size={18} /> : <FileText size={18} />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>{doc.title}</span>
                      {doc.isMandatory && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">BẮT BUỘC</span>
                      )}
                    </div>
                    {doc.description && <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{doc.description}</p>}
                    <a
                      href={doc.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0056B3] hover:underline mt-1"
                    >
                      <ExternalLink size={12} /> Mở tài liệu ({doc.fileType})
                    </a>
                  </div>
                </div>
              ),
            },
            {
              key: 'category',
              header: 'Phân loại',
              nowrap: true,
              render: (doc) => {
                const cat = CATEGORY_LABELS[doc.category] || CATEGORY_LABELS.SOP;
                return (
                  <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border ${cat.color}`}>
                    {cat.label}
                  </span>
                );
              },
            },
            {
              key: 'targets',
              header: 'Phạm vi áp dụng',
              render: (doc) => (
                <span className="inline-block text-xs text-slate-700 bg-slate-100 rounded-lg px-2.5 py-1.5 leading-relaxed max-w-xs">
                  {formatTargetsSummary(doc.targets)}
                </span>
              ),
            },
            {
              key: 'readCount',
              header: 'Đã đọc',
              align: 'center',
              nowrap: true,
              render: (doc) => {
                const readPercent =
                  doc.assignedEmployeeCount > 0 ? Math.round((doc.viewedEmployeeCount * 100) / doc.assignedEmployeeCount) : 0;
                return (
                  <div className="inline-flex flex-col items-center">
                    <span className="font-bold text-slate-800">
                      {doc.viewedEmployeeCount} / {doc.assignedEmployeeCount}
                    </span>
                    <span className="text-[11px] text-slate-500">{readPercent}% nhân sự</span>
                  </div>
                );
              },
            },
            {
              key: 'actions',
              header: 'Thao tác',
              width: 110,
              align: 'right',
              nowrap: true,
              render: (doc) =>
                doc.canEdit ? (
                  <TableActionButtons
                    onEdit={() => openEditDoc(doc)}
                    editTitle="Chỉnh sửa tài liệu"
                    onDelete={() => handleDeleteDoc(doc)}
                    deleteTitle="Xóa tài liệu"
                  />
                ) : (
                  <span className="text-xs text-slate-400 italic">Chỉ xem</span>
                ),
            },
          ] as DataTableColumn<TrainingDocument>[]}
        />
      )}

      {/* TAB 2: QUESTIONS */}
      {activeTab === 'questions' && (
        <div className="space-y-3">
          {filteredQuestions.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
              Chưa có câu hỏi trắc nghiệm nào. Hãy bấm "Thêm câu hỏi" để tạo ngân hàng đề thi.
            </div>
          ) : (
            filteredQuestions.map((q, idx) => (
              <div key={q.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056B3] text-xs font-extrabold">
                        Câu #{idx + 1}
                      </span>
                      {!q.isActive && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-xs font-bold">Đã ẩn</span>
                      )}
                      {q.documentTitle && (
                        <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                          Tài liệu: {q.documentTitle}
                        </span>
                      )}
                      <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        {formatTargetsSummary(q.targets)}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">{q.questionText}</h3>
                  </div>

                  {q.canEdit && (
                    <div className="shrink-0">
                      <TableActionButtons
                        onEdit={() => openEditQues(q)}
                        editTitle="Chỉnh sửa câu hỏi"
                        onDelete={() => handleDeleteQues(q)}
                        deleteTitle="Xóa câu hỏi"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map(opt => {
                    const isCorrect = opt.key === q.correctOptionKey;
                    return (
                      <div
                        key={opt.key}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${isCorrect
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                      >
                        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                          }`}>
                          {opt.key}
                        </span>
                        <span className="flex-1">{opt.text}</span>
                        {isCorrect && <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <p className="text-xs text-slate-600 bg-amber-50/70 border border-amber-200/70 rounded-lg px-3 py-2">
                    <strong>Giải thích:</strong> {q.explanation}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: REPORTS */}
      {activeTab === 'reports' && (
        <DataTable<TrainingReportRow>
          data={filteredReports}
          loading={loading}
          loadingText="Đang tải báo cáo đào tạo..."
          emptyMessage="Không có dữ liệu nhân viên phù hợp với bộ lọc."
          rowKey={(row) => row.employeeId}
          itemLabel="nhân viên"
          columns={[
            {
              key: 'employee',
              header: 'Nhân viên',
              render: (row) => (
                <div>
                  <div className="font-bold text-slate-900">{row.fullName}</div>
                  <div className="text-xs text-slate-500">{row.employeeCode}</div>
                </div>
              ),
            },
            {
              key: 'deptPos',
              header: 'Phòng ban / Chức vụ',
              render: (row) => (
                <div>
                  <div className="text-slate-800 font-medium">{row.departmentName || '—'}</div>
                  <div className="text-xs text-slate-500">{row.positionTitle || '—'}</div>
                </div>
              ),
            },
            {
              key: 'viewed',
              header: 'Tài liệu đã xem',
              align: 'center',
              nowrap: true,
              render: (row) => (
                <span className="font-bold text-slate-800">
                  {row.viewedDocuments} / {row.totalDocuments}
                </span>
              ),
            },
            {
              key: 'score',
              header: 'Điểm lần cuối',
              align: 'center',
              nowrap: true,
              render: (row) => (
                <div>
                  {getScoreBadge(row.scorePercent)}
                  {row.hasTakenQuiz && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {row.correctCount}/{row.quizTotalQuestions} câu đúng
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: 'attempts',
              header: 'Số lần làm bài',
              align: 'center',
              nowrap: true,
              render: (row) => <span className="font-semibold text-slate-700">{row.attemptCount}</span>,
            },
            {
              key: 'submittedAt',
              header: 'Ngày nộp gần nhất',
              nowrap: true,
              render: (row) => (
                <span className="text-xs text-slate-600">
                  {row.submittedAt ? formatDateTimeVN(row.submittedAt) : '—'}
                </span>
              ),
            },
          ] as DataTableColumn<TrainingReportRow>[]}
        />
      )}

      {/* MODAL: CREATE / EDIT DOCUMENT */}
      {showDocModal && (
        <AdminModal
          titleId="training-doc-modal"
          title={editingDoc ? 'Cập nhật Tài liệu Đào tạo' : 'Thêm Tài liệu Đào tạo Mới'}
          subtitle="Tải lên tệp PDF/Slide/Video hoặc dán liên kết và chọn phạm vi Phòng ban × Chức danh."
          icon={<FileCheck size={20} />}
          maxWidth="720px"
          onClose={() => setShowDocModal(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowDocModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingDoc}
                onClick={handleSaveDoc}
                className="px-5 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-60"
              >
                {savingDoc ? 'Đang lưu...' : editingDoc ? 'Lưu thay đổi' : 'Tạo tài liệu'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tiêu đề tài liệu *</label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="VD: Nội quy công ty 2026, Quy trình tư vấn tuyển sinh..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phân loại</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as TrainingCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="POLICY">Nội quy (POLICY)</option>
                  <option value="SOP">Quy trình (SOP)</option>
                  <option value="SKILL">Chuyên môn (SKILL)</option>
                  <option value="ONBOARDING">Hội nhập (ONBOARDING)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Định dạng tài liệu</label>
                <select
                  value={docFileType}
                  onChange={(e) => setDocFileType(e.target.value as TrainingFileType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="PDF">Tài liệu PDF</option>
                  <option value="DOCX">Slide / Word / Excel</option>
                  <option value="VIDEO">Video đào tạo</option>
                  <option value="LINK">Liên kết ngoài (Drive / Notion / YouTube)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tải lên tệp hoặc nhập URL *</label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={docFileUrl}
                  onChange={(e) => setDocFileUrl(e.target.value)}
                  placeholder="/storage/TrainingFiles/... hoặc https://..."
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 cursor-pointer">
                  <Upload size={15} />
                  {uploadingFile ? 'Đang tải...' : 'Tải tệp lên'}
                  <input type="file" className="hidden" onChange={handleUploadFile} disabled={uploadingFile} />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mô tả ngắn</label>
              <textarea
                rows={2}
                value={docDesc}
                onChange={(e) => setDocDesc(e.target.value)}
                placeholder="Tóm tắt nội dung hoặc lưu ý cho nhân viên..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={docMandatory}
                onChange={(e) => setDocMandatory(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#0056B3]"
              />
              Bắt buộc nhân viên phải đọc tài liệu này
            </label>

            <TargetMatrixSelector
              departments={departments}
              positions={positions}
              value={docTargets}
              onChange={setDocTargets}
              lockedDepartmentId={lockedDepartmentId}
            />
          </div>
        </AdminModal>
      )}

      {/* MODAL: CREATE / EDIT QUESTION */}
      {showQuesModal && (
        <AdminModal
          titleId="training-ques-modal"
          title={editingQues ? 'Cập nhật Câu hỏi Trắc nghiệm' : 'Thêm Câu hỏi Trắc nghiệm Mới'}
          subtitle="Nhập nội dung câu hỏi, các phương án A/B/C/D, chọn đáp án đúng và phạm vi áp dụng."
          icon={<HelpCircle size={20} />}
          maxWidth="760px"
          onClose={() => setShowQuesModal(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowQuesModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingQues}
                onClick={handleSaveQues}
                className="px-5 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-60"
              >
                {savingQues ? 'Đang lưu...' : editingQues ? 'Lưu thay đổi' : 'Tạo câu hỏi'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gắn tài liệu ôn tập (tùy chọn)</label>
                <select
                  value={quesDocId}
                  onChange={(e) => setQuesDocId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">-- Không gắn tài liệu --</option>
                  {documents.map(d => (
                    <option key={d.id} value={d.id}>{d.title}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quesActive}
                    onChange={(e) => setQuesActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0056B3]"
                  />
                  Kích hoạt câu hỏi trong đề thi
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung câu hỏi *</label>
              <textarea
                rows={2}
                value={quesText}
                onChange={(e) => setQuesText(e.target.value)}
                placeholder="Nhập câu hỏi kiểm tra kiến thức..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Các phương án trả lời (chọn radio cho đáp án đúng) *</label>
              {quesOptions.map((opt, i) => (
                <div key={opt.key} className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="correctOptionKey"
                    checked={quesCorrectKey === opt.key}
                    onChange={() => setQuesCorrectKey(opt.key)}
                    className="w-4 h-4 text-emerald-600 cursor-pointer"
                    title={`Chọn ${opt.key} là đáp án đúng`}
                  />
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${quesCorrectKey === opt.key ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}>
                    {opt.key}
                  </span>
                  <input
                    type="text"
                    value={opt.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuesOptions(prev => prev.map((item, idx) => idx === i ? { ...item, text: val } : item));
                    }}
                    placeholder={`Nội dung đáp án ${opt.key}...`}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Giải thích đáp án (hiển thị sau khi nộp bài)</label>
              <input
                type="text"
                value={quesExplanation}
                onChange={(e) => setQuesExplanation(e.target.value)}
                placeholder="VD: Theo mục 2.1 của Nội quy công ty..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <TargetMatrixSelector
              departments={departments}
              positions={positions}
              value={quesTargets}
              onChange={setQuesTargets}
              lockedDepartmentId={lockedDepartmentId}
            />
          </div>
        </AdminModal>
      )}
    </div>
  );
};
