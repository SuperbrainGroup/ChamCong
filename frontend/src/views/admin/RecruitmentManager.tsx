import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  UserPlus,
  Plus,
  Search,
  Filter,
  FileText,
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  Upload,
  Edit2,
  Trash2,
  Building2,
  X,
  UserCheck,
  ChevronRight,
  ChevronLeft,
  Eye,
  Award,
  Layers,
  List,
  Sparkles,
  Phone,
  Mail,
  DollarSign,
  Tag,
  ArrowRight,
  ArrowLeft,
  MessageSquare,
  ShieldAlert,
  AlertTriangle,
  RotateCcw,
  Check,
  Copy,
  Briefcase,
  Archive
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../api/client';
import { Candidate, CandidateInterview, CandidatePipelineStage, Department, Employee, JobPosition, User } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';

interface RecruitmentManagerProps {
  onBack?: () => void;
}

interface OpenPosition {
  id: number;
  companyId: number;
  departmentName: string;
  code: string;
  title: string;
  headcountQuota: number;
  currentCount: number;
  shortageCount: number;
}

interface GeneratedJobDescription {
  title: string;
  companyName: string;
  departmentName: string;
  summary?: string;
  hiringSkills: string[];
  requirements: Array<{ id: number; requirementTitle: string; expectedOutcome?: string; priorityLevel: string; scope: string }>;
}

// 7 giai đoạn phễu tuyển dụng chuẩn Superbrain
const PIPELINE_STAGES: {
  key: CandidatePipelineStage;
  label: string;
  stepNum: number;
  color: string;
  borderColor: string;
  bgLight: string;
  badgeBg: string;
  badgeColor: string;
  description: string;
}[] = [
  {
    key: 'NEW',
    label: 'Tiếp nhận mới',
    stepNum: 1,
    color: '#0056B3',
    borderColor: '#93C5FD',
    bgLight: '#EFF6FF',
    badgeBg: '#DBEAFE',
    badgeColor: '#1E40AF',
    description: 'Hồ sơ mới gửi về từ các kênh'
  },
  {
    key: 'SCREENING',
    label: 'Sàng lọc hồ sơ',
    stepNum: 2,
    color: '#0284C7',
    borderColor: '#BAE6FD',
    bgLight: '#F0F9FF',
    badgeBg: '#E0F2FE',
    badgeColor: '#0369A1',
    description: 'Đánh giá CV & liên hệ sơ bộ'
  },
  {
    key: 'INTERVIEW_1',
    label: 'Phỏng vấn Vòng 1',
    stepNum: 3,
    color: '#7C3AED',
    borderColor: '#DDD6FE',
    bgLight: '#FAF5FF',
    badgeBg: '#EDE9FE',
    badgeColor: '#6D28D9',
    description: 'Đánh giá thái độ, văn hóa & ngoại hình'
  },
  {
    key: 'INTERVIEW_2',
    label: 'Vòng 2 / Dạy thử',
    stepNum: 4,
    color: '#9333EA',
    borderColor: '#E9D5FF',
    bgLight: '#FAF5FF',
    badgeBg: '#F3E8FF',
    badgeColor: '#7E22CE',
    description: 'Dạy thử toán trí tuệ & kỹ năng sư phạm'
  },
  {
    key: 'OFFER',
    label: 'Đề nghị nhận việc',
    stepNum: 5,
    color: '#D97706',
    borderColor: '#FDE68A',
    bgLight: '#FFFBEB',
    badgeBg: '#FEF3C7',
    badgeColor: '#B45309',
    description: 'Gửi thư mời nhận việc & lương thưởng'
  },
  {
    key: 'HIRED',
    label: 'Đã trúng tuyển',
    stepNum: 6,
    color: '#16A34A',
    borderColor: '#A7F3D0',
    bgLight: '#F0FDF4',
    badgeBg: '#DCFCE7',
    badgeColor: '#15803D',
    description: 'Đồng ý nhận việc, chờ Onboarding'
  },
  {
    key: 'TALENT_POOL',
    label: 'Kho tiềm năng',
    stepNum: 7,
    color: '#475569',
    borderColor: '#CBD5E1',
    bgLight: '#F8FAFC',
    badgeBg: '#E2E8F0',
    badgeColor: '#334155',
    description: 'Lưu trữ để liên hệ cho các đợt tuyển sau'
  }
];

export const RecruitmentManager: React.FC<RecruitmentManagerProps> = ({ onBack }) => {
  const { user, selectedCompany, companies } = useAuth();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeCompanyId = selectedCompany?.id;
  const companyDataId = activeCompanyId ?? companies[0]?.id ?? 1;

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [jobPositions, setJobPositions] = useState<JobPosition[]>([]);
  const [openPositions, setOpenPositions] = useState<OpenPosition[]>([]);
  const [generatedJd, setGeneratedJd] = useState<GeneratedJobDescription | null>(null);
  const [loadingJdPositionId, setLoadingJdPositionId] = useState<number | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [systemUsers, setSystemUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  // Chế độ xem: Kanban hoặc Table
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');

  // Bộ lọc
  const [filterSource, setFilterSource] = useState<string>('ALL');
  const [searchKeyword, setSearchKeyword] = useState('');

  // Modal Thêm / Sửa Ứng viên
  const [showCandidateModal, setShowCandidateModal] = useState(false);
  const [editingCandidateId, setEditingCandidateId] = useState<number | null>(null);
  const [candCompanyId, setCandCompanyId] = useState<number>(activeCompanyId ?? companies[0]?.id ?? 1);
  const [candPositionTitle, setCandPositionTitle] = useState('');
  const [candPositionId, setCandPositionId] = useState<number | ''>('');
  const [candFullName, setCandFullName] = useState('');
  const [candPhone, setCandPhone] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candGender, setCandGender] = useState<'Nam' | 'Nữ' | 'Khác' | ''>('');
  const [candDob, setCandDob] = useState('');
  const [candSource, setCandSource] = useState('Facebook');
  const [candCvFilePath, setCandCvFilePath] = useState('');
  const [candExpectedSalary, setCandExpectedSalary] = useState<number | ''>('');
  const [candPipelineStage, setCandPipelineStage] = useState<CandidatePipelineStage>('NEW');
  const [candTags, setCandTags] = useState('');
  const [uploadingCv, setUploadingCv] = useState(false);
  const [savingCandidate, setSavingCandidate] = useState(false);

  // Modal Chi tiết & Phỏng vấn
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [interviews, setInterviews] = useState<CandidateInterview[]>([]);
  const [loadingInterviews, setLoadingInterviews] = useState(false);
  const [showAddInterview, setShowAddInterview] = useState(false);
  const [intRound, setIntRound] = useState(1);
  const [intInterviewerId, setIntInterviewerId] = useState<number | ''>('');
  const [intScheduledAt, setIntScheduledAt] = useState('');
  const [intScore, setIntScore] = useState<number | ''>('');
  const [intCriteria, setIntCriteria] = useState<Array<{ requirementItemId?: number; criterionTitle: string; score: number | ''; feedback: string }>>([]);
  const [interviewHiringSkills, setInterviewHiringSkills] = useState<string[]>([]);
  const [intFeedback, setIntFeedback] = useState('');
  const [intResult, setIntResult] = useState<'PASS' | 'FAIL' | 'PENDING'>('PENDING');
  const [savingInterview, setSavingInterview] = useState(false);

  // Modal Chuyển đổi 1-Click Convert
  const [convertingCandidate, setConvertingCandidate] = useState<Candidate | null>(null);
  const [convEmployeeCode, setConvEmployeeCode] = useState('');
  const [convDeptId, setConvDeptId] = useState<number | ''>('');
  const [convStartDate, setConvStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [convPassword, setConvPassword] = useState('Nv@123456');
  const [convManagerId, setConvManagerId] = useState<number | ''>('');
  const [converting, setConverting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const compId = companyDataId;
      const [candRes, deptRes, empRes, userRes, positionRes, openPositionRes] = await Promise.all([
        api.get<Candidate[]>(`/candidates${activeCompanyId ? `?companyId=${activeCompanyId}` : ''}`),
        api.get<Department[]>(`/companies/${compId}/departments`).catch(() => ({ data: [] })),
        api.get<Employee[]>(`/companies/${compId}/employees`).catch(() => ({ data: [] })),
        api.get<User[]>('/users').catch(() => ({ data: [] })),
        api.get<JobPosition[]>(`/job-positions?companyId=${compId}`).catch(() => ({ data: [] })),
        api.get<OpenPosition[]>(`/recruitment/open-positions?companyId=${compId}`).catch(() => ({ data: [] }))
      ]);

      setCandidates(candRes.data);
      setDepartments(deptRes.data);
      setEmployees(empRes.data);
      setSystemUsers(userRes.data);
      setJobPositions(positionRes.data);
      setOpenPositions(openPositionRes.data);
    } catch (err: any) {
      toast.error('Lỗi khi tải dữ liệu tuyển dụng: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, companyDataId, toast]);

  const handleGenerateJd = async (positionId: number) => {
    setLoadingJdPositionId(positionId);
    try {
      const response = await api.get<GeneratedJobDescription>(`/recruitment/generate-jd/${positionId}`);
      setGeneratedJd(response.data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tạo mô tả công việc.');
    } finally {
      setLoadingJdPositionId(null);
    }
  };

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Tải danh sách phỏng vấn khi chọn ứng viên
  const fetchInterviews = async (candidateId: number) => {
    try {
      setLoadingInterviews(true);
      const res = await api.get<CandidateInterview[]>(`/candidates/${candidateId}/interviews`);
      setInterviews(res.data);
    } catch (err: any) {
      toast.error('Không thể tải lịch sử phỏng vấn: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoadingInterviews(false);
    }
  };

  const handleOpenCandidateModal = (cand?: Candidate) => {
    if (cand) {
      setEditingCandidateId(cand.id);
      setCandCompanyId(cand.companyId);
      setCandPositionTitle(cand.positionTitle || '');
      setCandPositionId(cand.positionId || '');
      setCandFullName(cand.fullName);
      setCandPhone(cand.phone);
      setCandEmail(cand.email || '');
      setCandGender((cand.gender as any) || '');
      setCandDob(cand.dateOfBirth ? cand.dateOfBirth.split('T')[0] : '');
      setCandSource(cand.source || 'Facebook');
      setCandCvFilePath(cand.cvFilePath || '');
      setCandExpectedSalary(cand.expectedSalary || '');
      setCandPipelineStage(cand.pipelineStage);
      setCandTags(cand.tags || '');
    } else {
      setEditingCandidateId(null);
      setCandCompanyId(activeCompanyId ?? companies[0]?.id ?? 1);
      setCandPositionTitle('');
      setCandPositionId('');
      setCandFullName('');
      setCandPhone('');
      setCandEmail('');
      setCandGender('');
      setCandDob('');
      setCandSource('Facebook');
      setCandCvFilePath('');
      setCandExpectedSalary('');
      setCandPipelineStage('NEW');
      setCandTags('');
    }
    setShowCandidateModal(true);
  };

  const handleCvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast.error('Dung lượng file CV tối đa 20MB.');
      return;
    }

    try {
      setUploadingCv(true);
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post('/candidates/upload-cv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setCandCvFilePath(res.data.url);
      toast.success('Đã tải lên CV ứng viên thành công!');
    } catch (err: any) {
      toast.error('Lỗi khi tải file: ' + (err.response?.data?.message || err.message));
    } finally {
      setUploadingCv(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candFullName.trim() || !candPhone.trim()) {
      toast.error('Vui lòng nhập Họ tên và Số điện thoại.');
      return;
    }

    try {
      setSavingCandidate(true);
      const payload = {
        companyId: candCompanyId,
        positionId: candPositionId || 0,
        positionTitle: candPositionTitle.trim() || null,
        fullName: candFullName.trim(),
        phone: candPhone.trim(),
        email: candEmail.trim() || null,
        gender: candGender || null,
        dateOfBirth: candDob || null,
        source: candSource.trim() || null,
        cvFilePath: candCvFilePath || null,
        expectedSalary: candExpectedSalary ? Number(candExpectedSalary) : null,
        pipelineStage: candPipelineStage,
        tags: candTags.trim() || null
      };

      if (editingCandidateId) {
        await api.put(`/candidates/${editingCandidateId}`, payload);
        toast.success('Cập nhật hồ sơ ứng viên thành công.');
      } else {
        await api.post('/candidates', payload);
        toast.success('Thêm mới hồ sơ ứng viên thành công.');
      }
      setShowCandidateModal(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể lưu hồ sơ ứng viên.');
    } finally {
      setSavingCandidate(false);
    }
  };

  const handleDeleteCandidate = async (c: Candidate) => {
    const confirmed = await toast.confirm({
      title: 'Xóa hồ sơ ứng viên',
      message: `Bạn có chắc muốn xóa hồ sơ ứng viên "${c.fullName}"?`,
      confirmText: 'Xóa vĩnh viễn',
      cancelText: 'Hủy'
    });
    if (!confirmed) return;

    try {
      await api.delete(`/candidates/${c.id}`);
      toast.success('Đã xóa hồ sơ ứng viên thành công.');
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể xóa hồ sơ.');
    }
  };

  const handleQuickChangeStage = async (candidateId: number, newStage: CandidatePipelineStage) => {
    try {
      await api.patch(`/candidates/${candidateId}/stage`, { pipelineStage: newStage });
      const stageName = PIPELINE_STAGES.find((s) => s.key === newStage)?.label || newStage;
      toast.success(`Đã chuyển ứng viên sang bước: ${stageName}`);
      setCandidates((prev) =>
        prev.map((c) => (c.id === candidateId ? { ...c, pipelineStage: newStage } : c))
      );
      if (selectedCandidate?.id === candidateId) {
        setSelectedCandidate((prev) => (prev ? { ...prev, pipelineStage: newStage } : null));
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể cập nhật trạng thái phễu.');
    }
  };

  // Di chuyển bước trước / sau
  const handleShiftStage = (c: Candidate, direction: 'prev' | 'next', e: React.MouseEvent) => {
    e.stopPropagation();
    const currentIdx = PIPELINE_STAGES.findIndex((s) => s.key === c.pipelineStage);
    if (currentIdx === -1) return;
    const targetIdx = direction === 'next' ? currentIdx + 1 : currentIdx - 1;
    if (targetIdx >= 0 && targetIdx < PIPELINE_STAGES.length) {
      handleQuickChangeStage(c.id, PIPELINE_STAGES[targetIdx].key);
    }
  };

  // Mở modal phỏng vấn
  const handleOpenDetailModal = (c: Candidate) => {
    setSelectedCandidate(c);
    fetchInterviews(c.id);
    setShowAddInterview(false);
  };

  // Thêm vòng phỏng vấn
  const handleSaveInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCandidate || !intScheduledAt) {
      toast.error('Vui lòng chọn thời gian hẹn phỏng vấn.');
      return;
    }

    try {
      setSavingInterview(true);
      await api.post(`/candidates/${selectedCandidate.id}/interviews`, {
        roundNumber: intRound,
        interviewerUserId: intInterviewerId ? Number(intInterviewerId) : null,
        scheduledAt: intScheduledAt,
        score: intScore ? Number(intScore) : null,
        feedback: intFeedback.trim() || null,
        result: intResult,
        ...(intCriteria.length > 0 ? {
          criteria: intCriteria.map(item => ({
            requirementItemId: item.requirementItemId || null,
            criterionTitle: item.criterionTitle,
            score: item.score === '' ? null : Number(item.score),
            feedback: item.feedback || null
          }))
        } : {})
      });
      toast.success('Đã thêm vòng phỏng vấn thành công.');
      setShowAddInterview(false);
      fetchInterviews(selectedCandidate.id);
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể thêm vòng phỏng vấn.');
    } finally {
      setSavingInterview(false);
    }
  };

  const handleOpenInterviewForm = async () => {
    if (!selectedCandidate) return;
    setIntRound(interviews.length + 1);
    setIntInterviewerId(systemUsers[0]?.id || '');
    setIntScheduledAt(new Date().toISOString().slice(0, 16));
    setIntScore('');
    setIntFeedback('');
    setIntResult('PENDING');
    setIntCriteria([]);
    setInterviewHiringSkills([]);
    try {
      const response = await api.get<{
        criteria: Array<{ id: number; requirementTitle: string }>;
        hiringSkills: string[];
      }>(`/candidates/${selectedCandidate.id}/interview-criteria`);
      const criteria = response.data.criteria.map(item => ({
        requirementItemId: item.id,
        criterionTitle: item.requirementTitle,
        score: '' as number | '',
        feedback: ''
      }));
      const skills = response.data.hiringSkills || [];
      setInterviewHiringSkills(skills);
      setIntCriteria([
        ...criteria,
        ...skills.map(criterionTitle => ({
          criterionTitle,
          score: '' as number | '',
          feedback: ''
        }))
      ]);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải tiêu chí đánh giá theo vị trí.');
    } finally {
      setShowAddInterview(true);
    }
  };

  // Mở modal 1-Click Convert
  const handleOpenConvertModal = async (c: Candidate) => {
    setConvertingCandidate(c);
    setConvDeptId(c.positionId ? jobPositions.find(position => position.id === c.positionId)?.departmentId || '' : '');
    setConvManagerId('');
    setConvStartDate(new Date().toISOString().split('T')[0]);
    setConvPassword('Nv@123456');

    // Lấy gợi ý mã nhân viên tự động từ API
    try {
      const res = await api.get<{ suggestedCode: string; positionTitle?: string }>(`/candidates/${c.id}/suggest-code`);
      setConvEmployeeCode(res.data.suggestedCode);
    } catch {
      setConvEmployeeCode('NV01');
    }
  };

  // Thực thi 1-Click Convert Transaction
  const handleExecuteConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingCandidate) return;

    try {
      setConverting(true);
      const res = await api.post(`/candidates/${convertingCandidate.id}/convert-to-employee`, {
        employeeCode: convEmployeeCode.trim().toUpperCase(),
        departmentId: convDeptId ? Number(convDeptId) : null,
        startDate: convStartDate,
        defaultPassword: convPassword.trim(),
        managerId: convManagerId ? Number(convManagerId) : null
      });

      toast.success(res.data.message || 'Chuyển đổi ứng viên thành nhân viên chính thức thành công!');
      setConvertingCandidate(null);
      if (selectedCandidate?.id === convertingCandidate.id) {
        setSelectedCandidate(null);
      }
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi chuyển đổi ứng viên.');
    } finally {
      setConverting(false);
    }
  };

  // Lọc danh sách
  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (filterSource !== 'ALL' && c.source !== filterSource) return false;
      if (searchKeyword.trim()) {
        const s = searchKeyword.trim().toLowerCase();
        return (
          c.fullName.toLowerCase().includes(s) ||
          c.phone.includes(s) ||
          (c.email && c.email.toLowerCase().includes(s)) ||
          (c.tags && c.tags.toLowerCase().includes(s)) ||
          (c.positionTitle && c.positionTitle.toLowerCase().includes(s))
        );
      }
      return true;
    });
  }, [candidates, filterSource, searchKeyword]);

  // Thống kê Metrics
  const metrics = useMemo(() => {
    const total = candidates.length;
    const screening = candidates.filter((c) => c.pipelineStage === 'SCREENING').length;
    const interviewing = candidates.filter((c) => c.pipelineStage === 'INTERVIEW_1' || c.pipelineStage === 'INTERVIEW_2').length;
    const offer = candidates.filter((c) => c.pipelineStage === 'OFFER').length;
    const hiredPending = candidates.filter((c) => c.pipelineStage === 'HIRED' && !c.convertedEmployeeId).length;
    const converted = candidates.filter((c) => !!c.convertedEmployeeId).length;
    const talentPool = candidates.filter((c) => c.pipelineStage === 'TALENT_POOL').length;
    const conversionRate = total > 0 ? Math.round(((converted + hiredPending) / total) * 100) : 0;
    return { total, screening, interviewing, offer, hiredPending, converted, talentPool, conversionRate };
  }, [candidates]);

  // Trợ giúp tạo avatar màu gradient theo tên
  const getAvatarGradient = (name: string) => {
    const gradients = [
      'linear-gradient(135deg, #0056B3, #003875)',
      'linear-gradient(135deg, #0284C7, #0369A1)',
      'linear-gradient(135deg, #7C3AED, #5B21B6)',
      'linear-gradient(135deg, #D97706, #B45309)',
      'linear-gradient(135deg, #16A34A, #15803D)',
      'linear-gradient(135deg, #0F766E, #115E59)'
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    const index = Math.abs(hash) % gradients.length;
    return gradients[index];
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }} className="admin-page-shell animate-in fade-in duration-200">
      {/* Header Chuẩn Superbrain */}
      <PageHeader
        className="admin-page-header"
        icon={UserPlus}
        title="Quản Lý Tuyển Dụng & Ứng Viên"
        subtitle="Hệ thống tuyển dụng, đánh giá phỏng vấn đa vòng và chuyển đổi nhân sự."
        actions={
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            {/* View Switcher: Segmented Control */}
            <div
              role="group"
              aria-label="Chế độ xem ứng viên"
              style={{
                display: 'flex',
                gap: '6px',
                backgroundColor: '#f1f5f9',
                padding: '4px',
                borderRadius: '8px'
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                aria-pressed={viewMode === 'kanban'}
                className={`btn btn-sm ${viewMode === 'kanban' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Layers size={14} />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <List size={14} />
                <span>Bảng Danh Sách</span>
              </button>
            </div>

            {/* Nút Làm Mới */}
            <button
              className="btn btn-secondary btn-sm"
              onClick={fetchData}
              title="Làm mới dữ liệu"
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <RotateCcw size={14} />
              <span>Làm mới</span>
            </button>

            {/* Nút Thêm Ứng Viên Mới */}
            <button
              className="btn btn-primary btn-sm"
              onClick={() => handleOpenCandidateModal()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                background: 'linear-gradient(135deg, #0056B3 0%, #004494 100%)',
                boxShadow: '0 4px 10px rgba(0, 86, 179, 0.3)',
                fontWeight: 700,
                border: 'none'
              }}
            >
              <Plus size={16} />
              <span>Thêm Ứng Viên Mới</span>
            </button>
          </div>
        }
      />

      {/* 5 thẻ chỉ số tuyển dụng */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5 gap-4 mt-4">
        {/* Card 1: Tổng ứng viên */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Tổng ứng viên</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{metrics.total}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">ứng viên</span>
            </div>
            <div className="text-[11px] text-[#0056B3] mt-0.5 font-semibold">Sàng lọc: {metrics.screening} hồ sơ</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <UserPlus className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>

        {/* Card 2: Đang phỏng vấn */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Đang phỏng vấn</span>
            <div className="text-2xl font-black text-violet-700 mt-1">{metrics.interviewing}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">ứng viên</span>
            </div>
            <div className="text-[11px] text-violet-600 mt-0.5 font-medium">Đang phỏng vấn</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-violet-50 border border-violet-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Calendar className="w-5 h-5 text-violet-600" />
          </div>
        </div>

        {/* Card 3: Đề nghị nhận việc & trúng tuyển */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Offer &amp; trúng tuyển</span>
            <div className="text-2xl font-black text-amber-700 mt-1">{metrics.offer + metrics.hiredPending}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">ứng viên</span>
            </div>
            <div className="text-[11px] text-amber-700 mt-0.5 font-medium">{metrics.hiredPending} chờ nhận · Sẵn sàng chuyển đổi</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Award className="w-5 h-5 text-amber-600" />
          </div>
        </div>

        {/* Card 4: Đã Onboarding vào làm */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Đã vào làm</span>
            <div className="text-2xl font-black text-emerald-700 mt-1">{metrics.converted}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">nhân sự</span>
            </div>
            <div className="text-[11px] text-emerald-600 mt-0.5 font-medium">Thành công · Tỉ lệ chuyển đổi: {metrics.conversionRate}%</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
            <UserCheck className="w-5 h-5 text-emerald-600" />
          </div>
        </div>

        {/* Card 5: Kho tiềm năng */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Kho tiềm năng</span>
            <div className="text-2xl font-black text-amber-700 mt-1">{metrics.talentPool}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">ứng viên</span>
            </div>
            <div className="text-[11px] text-amber-700 mt-0.5 font-medium">Dự phòng</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Archive className="w-5 h-5 text-amber-700" />
          </div>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-sm text-slate-900">Vị trí đang thiếu nhân sự</h2>
            <p className="text-xs text-slate-500 mt-1">Tính theo định biên, nhân sự đang làm việc và trạng thái việc làm.</p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">{openPositions.length} vị trí</span>
        </div>
        {openPositions.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">Hiện không có vị trí chuẩn nào thiếu định biên.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {openPositions.map(position => (
              <article key={position.id} className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-slate-900">{position.title}</p>
                  <p className="text-xs text-slate-500 mt-1">{position.departmentName} · Định biên {position.headcountQuota} · Hiện có {position.currentCount}</p>
                  <p className="text-xs font-bold text-amber-800 mt-1">Thiếu {position.shortageCount} nhân sự</p>
                </div>
                <button
                  type="button"
                  disabled={loadingJdPositionId === position.id}
                  onClick={() => void handleGenerateJd(position.id)}
                  className="shrink-0 px-3 py-2 rounded-lg bg-[#0056B3] text-white text-xs font-bold disabled:opacity-50"
                >
                  {loadingJdPositionId === position.id ? 'Đang tạo...' : 'Tạo JD'}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Bộ Lọc & Tìm Kiếm Nâng Cao */}
      <div className="card" style={{ padding: '16px 20px', borderRadius: '16px', border: '1px solid #E2E8F0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', flex: 1 }}>
            {/* Search */}
            <div style={{ position: 'relative', minWidth: '260px', flex: '1 1 260px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Tìm họ tên, số điện thoại, email, kỹ năng..."
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                style={{
                  paddingLeft: '36px',
                  borderRadius: '10px',
                  borderColor: '#CBD5E1',
                  background: '#F8FAFC',
                  fontSize: '13px'
                }}
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword('')}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Filter Source */}
            <div style={{ width: '160px' }}>
              <select
                className="form-control form-control-sm"
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                style={{ borderRadius: '10px', fontSize: '13px' }}
              >
                <option value="ALL">🌐 Tất cả Nguồn</option>
                <option value="Facebook">Facebook Tuyển dụng</option>
                <option value="TopCV">TopCV</option>
                <option value="VietnamWorks">VietnamWorks</option>
                <option value="Referral">Người quen giới thiệu</option>
                <option value="Walkin">Nộp trực tiếp tại trung tâm</option>
                <option value="Other">Nguồn khác</option>
              </select>
            </div>

            {/* Nút reset nếu đang lọc */}
            {(searchKeyword || filterSource !== 'ALL') && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setSearchKeyword('');
                  setFilterSource('ALL');
                }}
                style={{ color: '#EF4444', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <RotateCcw size={12} />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>

          <div style={{ fontSize: '13px', color: '#64748B', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>Hiển thị:</span>
            <strong style={{ color: '#0056B3', fontSize: '14px' }}>{filteredCandidates.length}</strong>
            <span>/ {candidates.length} hồ sơ</span>
          </div>
        </div>
      </div>

      {/* VIEW 1: KANBAN BOARD 7 BƯỚC THOÁNG ĐÃNG */}
      {viewMode === 'kanban' && (
        <div style={{
          display: 'grid',
          gridAutoFlow: 'column',
          gridAutoColumns: 'minmax(310px, 1fr)',
          gap: '18px',
          alignItems: 'start',
          overflowX: 'auto',
          paddingBottom: '24px',
          scrollSnapType: 'x mandatory'
        }}>
          {PIPELINE_STAGES.map((col) => {
            const colCandidates = filteredCandidates.filter((c) => c.pipelineStage === col.key);
            return (
              <div
                key={col.key}
                style={{
                  background: '#F8FAFC',
                  borderRadius: '16px',
                  border: `1.5px solid ${col.borderColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  maxHeight: 'calc(100vh - 300px)',
                  minHeight: '480px',
                  boxShadow: '0 3px 8px rgba(0,0,0,0.02)',
                  scrollSnapAlign: 'start'
                }}
              >
                {/* Column Header Sang Trọng */}
                <div style={{
                  padding: '14px 16px',
                  borderBottom: `1px solid ${col.borderColor}`,
                  background: col.bgLight,
                  borderTopLeftRadius: '14px',
                  borderTopRightRadius: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: col.color,
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        {col.stepNum}
                      </span>
                      <span style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                        {col.label}
                      </span>
                    </div>

                    <span style={{
                      fontSize: '12px',
                      fontWeight: 800,
                      padding: '2px 9px',
                      borderRadius: '12px',
                      background: '#ffffff',
                      color: col.color,
                      border: `1px solid ${col.borderColor}`,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
                    }}>
                      {colCandidates.length}
                    </span>
                  </div>

                  <div style={{ fontSize: '11px', color: '#64748B', paddingLeft: '30px' }}>
                    {col.description}
                  </div>
                </div>

                {/* Candidate Cards List */}
                <div style={{
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  overflowY: 'auto',
                  flex: 1
                }}>
                  {colCandidates.length === 0 ? (
                    <div style={{
                      padding: '40px 16px',
                      textAlign: 'center',
                      color: '#94A3B8',
                      fontSize: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8' }}>
                        <UserPlus size={18} />
                      </div>
                      <span>Chưa có ứng viên ở bước này</span>
                    </div>
                  ) : (
                    colCandidates.map((c) => {
                      const currentStageIdx = PIPELINE_STAGES.findIndex((s) => s.key === c.pipelineStage);
                      const hasPrev = currentStageIdx > 0;
                      const hasNext = currentStageIdx < PIPELINE_STAGES.length - 1;

                      return (
                        <div
                          key={c.id}
                          className="card"
                          style={{
                            padding: '14px 16px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                            borderRadius: '14px',
                            border: '1px solid #E2E8F0',
                            background: '#FFFFFF',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.03)',
                            cursor: 'pointer',
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            position: 'relative'
                          }}
                          onClick={() => handleOpenDetailModal(c)}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'translateY(-3px)';
                            e.currentTarget.style.boxShadow = '0 8px 16px rgba(0, 86, 179, 0.1)';
                            e.currentTarget.style.borderColor = '#93C5FD';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,0,0,0.03)';
                            e.currentTarget.style.borderColor = '#E2E8F0';
                          }}
                        >
                          {/* Top: Avatar + Candidate Name + CV */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                              <div style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '10px',
                                background: getAvatarGradient(c.fullName),
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '13px',
                                flexShrink: 0,
                                boxShadow: '0 2px 5px rgba(0,0,0,0.1)'
                              }}>
                                {getInitials(c.fullName)}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{
                                  fontWeight: 800,
                                  fontSize: '14px',
                                  color: '#0F172A',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }}>
                                  {c.fullName}
                                </div>
                                <div style={{ fontSize: '11px', color: '#64748B', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  {c.gender ? <span>{c.gender}</span> : null}
                                  {c.gender && c.dateOfBirth ? <span>•</span> : null}
                                  {c.dateOfBirth ? (
                                    <span>{new Date().getFullYear() - new Date(c.dateOfBirth).getFullYear()} tuổi</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* CV Badge/Button */}
                            {c.cvFilePath ? (
                              <a
                                href={c.cvFilePath}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Xem tài liệu CV"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  padding: '3px 7px',
                                  borderRadius: '6px',
                                  background: '#EFF6FF',
                                  color: '#0056B3',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                  border: '1px solid #BFDBFE'
                                }}
                              >
                                <FileText size={12} />
                                <span>CV</span>
                              </a>
                            ) : (
                              <span style={{ fontSize: '10px', color: '#94A3B8' }}>Chưa CV</span>
                            )}
                          </div>

                          {/* Position Badge & Branch */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              background: '#EFF6FF',
                              color: '#0056B3',
                              border: '1px solid #BFDBFE',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <Briefcase size={11} />
                              {c.positionTitle || 'Chưa nhập chức danh'}
                            </span>

                            {c.companyName && (
                              <span style={{
                                fontSize: '10px',
                                color: '#64748B',
                                background: '#F1F5F9',
                                padding: '2px 6px',
                                borderRadius: '4px'
                              }}>
                                {c.companyName}
                              </span>
                            )}
                          </div>

                          {/* Contacts & Salary */}
                          <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                            fontSize: '11px',
                            color: '#475569',
                            background: '#F8FAFC',
                            padding: '8px 10px',
                            borderRadius: '8px'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Phone size={12} color="#64748B" />
                                <span style={{ fontWeight: 600 }}>{c.phone}</span>
                              </div>
                              {c.source && (
                                <span style={{
                                  fontSize: '10px',
                                  color: '#0369A1',
                                  background: '#E0F2FE',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  fontWeight: 600
                                }}>
                                  {c.source}
                                </span>
                              )}
                            </div>

                            {c.email && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Mail size={12} color="#64748B" />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {c.email}
                                </span>
                              </div>
                            )}

                            {c.expectedSalary && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#B45309', fontWeight: 700, marginTop: '2px' }}>
                                <DollarSign size={12} />
                                <span>{c.expectedSalary.toLocaleString('vi-VN')} đ/tháng</span>
                              </div>
                            )}
                          </div>

                          {/* Skills & Highlights Tags */}
                          {c.tags && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {c.tags.split(',').slice(0, 3).map((tag, tIdx) => (
                                <span
                                  key={tIdx}
                                  style={{
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    padding: '2px 6px',
                                    borderRadius: '5px',
                                    background: '#F1F5F9',
                                    color: '#475569',
                                    border: '1px solid #E2E8F0'
                                  }}
                                >
                                  #{tag.trim()}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Bottom Action Footer */}
                          <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingTop: '8px',
                            borderTop: '1px solid #F1F5F9',
                            fontSize: '11px'
                          }}>
                            {/* Phỏng vấn Counter */}
                            <span style={{
                              color: '#64748B',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontWeight: 600
                            }}>
                              <MessageSquare size={13} color="#7C3AED" />
                              <span>{c.interviewCount} vòng PV</span>
                            </span>

                            {/* 1-Click Convert hoặc Shift Stage Buttons */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              {/* Quick Move Left */}
                              {hasPrev && (
                                <button
                                  type="button"
                                  onClick={(e) => handleShiftStage(c, 'prev', e)}
                                  title={`Lùi về: ${PIPELINE_STAGES[currentStageIdx - 1]?.label}`}
                                  style={{
                                    width: '24px',
                                    height: '24px',
                                    borderRadius: '6px',
                                    border: '1px solid #E2E8F0',
                                    background: '#FFFFFF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    color: '#64748B'
                                  }}
                                >
                                  <ChevronLeft size={14} />
                                </button>
                              )}

                              {/* Convert Button hoặc Official Badge */}
                              {c.convertedEmployeeId ? (
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  color: '#15803D',
                                  background: '#DCFCE7',
                                  border: '1px solid #86EFAC',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }}>
                                  <Check size={11} /> NV: {c.convertedEmployeeCode}
                                </span>
                              ) : c.pipelineStage === 'HIRED' ? (
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenConvertModal(c);
                                  }}
                                  style={{
                                    background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: '6px',
                                    padding: '4px 9px',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    boxShadow: '0 2px 6px rgba(22, 163, 74, 0.3)'
                                  }}
                                >
                                  <Sparkles size={12} color="#FFC72C" />
                                  <span>1-Click Convert</span>
                                </button>
                              ) : null}

                              {/* Quick Move Right */}
                              {hasNext && (
                                <button
                                  type="button"
                                  onClick={(e) => handleShiftStage(c, 'next', e)}
                                  title={`Chuyển tới: ${PIPELINE_STAGES[currentStageIdx + 1]?.label}`}
                                  style={{
                                    width: '24px',
                                    height: '24px',
                                    borderRadius: '6px',
                                    border: '1px solid #E2E8F0',
                                    background: '#FFFFFF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    color: '#64748B'
                                  }}
                                >
                                  <ChevronRight size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: BẢNG DANH SÁCH CHI TIẾT */}
      {viewMode === 'table' && (
        <div className="card" style={{ borderRadius: '16px', border: '1px solid #E2E8F0', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                  <th style={{ padding: '14px 16px', width: '50px', textAlign: 'center' }}>STT</th>
                  <th style={{ padding: '14px 16px' }}>ỨNG VIÊN</th>
                  <th style={{ padding: '14px 16px' }}>VỊ TRÍ TUYỂN DỤNG</th>
                  <th style={{ padding: '14px 16px' }}>LIÊN HỆ & NGUỒN</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>GIAI ĐOẠN PHỄU</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>ĐÁNH GIÁ PV</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>HỒ SƠ CV</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>TIẾP NHẬN CHÍNH THỨC</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center', width: '120px' }}>THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} style={{ padding: '50px', textAlign: 'center', color: '#94A3B8' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: '32px', height: '32px', border: '3px solid #E2E8F0', borderTopColor: '#0056B3', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                        <span>Đang tải danh sách hồ sơ ứng viên...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ padding: '50px', textAlign: 'center', color: '#94A3B8' }}>
                      Không tìm thấy ứng viên nào phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map((c, idx) => {
                    const stageConfig = PIPELINE_STAGES.find((s) => s.key === c.pipelineStage);
                    return (
                      <tr key={c.id} style={{ borderBottom: '1px solid #F1F5F9', transition: 'background 0.15s' }}>
                        <td style={{ padding: '14px 16px', textAlign: 'center', color: '#94A3B8', fontWeight: 600 }}>
                          {idx + 1}
                        </td>

                        {/* Ứng viên */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '10px',
                              background: getAvatarGradient(c.fullName),
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 800,
                              fontSize: '13px',
                              flexShrink: 0
                            }}>
                              {getInitials(c.fullName)}
                            </div>
                            <div>
                              <div
                                style={{ fontWeight: 800, color: '#0F172A', cursor: 'pointer' }}
                                onClick={() => handleOpenDetailModal(c)}
                              >
                                {c.fullName}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                                {c.gender ? `${c.gender} • ` : ''}
                                {c.dateOfBirth ? `${new Date(c.dateOfBirth).toLocaleDateString('vi-VN')} ` : ''}
                                {c.expectedSalary ? `• Lương: ${c.expectedSalary.toLocaleString('vi-VN')} đ` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Vị trí tuyển dụng */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 700, color: '#0056B3' }}>
                            {c.positionTitle || 'Chưa nhập chức danh'}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                            {c.companyName}
                          </div>
                        </td>

                        {/* Liên hệ & Nguồn */}
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 600, color: '#0F172A' }}>{c.phone}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{c.email || 'Chưa có email'}</div>
                          {c.source && (
                            <span style={{
                              display: 'inline-block',
                              fontSize: '10px',
                              color: '#0369A1',
                              background: '#E0F2FE',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              marginTop: '3px',
                              fontWeight: 600
                            }}>
                              {c.source}
                            </span>
                          )}
                        </td>

                        {/* Trạng thái phễu */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <select
                            className="form-control form-control-sm"
                            value={c.pipelineStage}
                            onChange={(e) => handleQuickChangeStage(c.id, e.target.value as any)}
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              padding: '4px 10px',
                              width: '160px',
                              borderRadius: '8px',
                              borderColor: stageConfig?.borderColor || '#CBD5E1',
                              background: stageConfig?.bgLight || '#FFFFFF',
                              color: stageConfig?.color || '#0F172A'
                            }}
                          >
                            {PIPELINE_STAGES.map((s) => (
                              <option key={s.key} value={s.key}>{s.stepNum}. {s.label}</option>
                            ))}
                          </select>
                        </td>

                        {/* Vòng PV */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => handleOpenDetailModal(c)}
                            style={{
                              borderRadius: '8px',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px'
                            }}
                          >
                            <MessageSquare size={13} color="#7C3AED" />
                            <span>{c.interviewCount} vòng</span>
                          </button>
                        </td>

                        {/* Xem CV */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          {c.cvFilePath ? (
                            <a
                              href={c.cvFilePath}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-secondary btn-xs"
                              style={{
                                borderRadius: '8px',
                                color: '#0056B3',
                                borderColor: '#BFDBFE',
                                background: '#EFF6FF',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <FileText size={12} />
                              <span>Xem CV</span>
                            </a>
                          ) : (
                            <span style={{ fontSize: '11px', color: '#94A3B8' }}>Chưa nộp</span>
                          )}
                        </td>

                        {/* Tiếp nhận chính thức */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          {c.convertedEmployeeId ? (
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              color: '#15803D',
                              background: '#DCFCE7',
                              border: '1px solid #86EFAC',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <Check size={12} /> NV: {c.convertedEmployeeCode}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={() => handleOpenConvertModal(c)}
                              style={{
                                background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '7px',
                                padding: '4px 10px',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)'
                              }}
                            >
                              <Sparkles size={12} color="#FFC72C" />
                              <span>1-Click Convert</span>
                            </button>
                          )}
                        </td>

                        {/* Thao tác */}
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs"
                              title="Chỉnh sửa hồ sơ"
                              onClick={() => handleOpenCandidateModal(c)}
                              style={{ borderRadius: '7px', padding: '5px' }}
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-xs"
                              title="Xóa hồ sơ ứng viên"
                              onClick={() => handleDeleteCandidate(c)}
                              style={{ borderRadius: '7px', padding: '5px' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Thêm / chỉnh sửa ứng viên */}
      {showCandidateModal && (
        <AdminModal
          titleId="recruitment-candidate-modal-title"
          title={editingCandidateId ? 'Chỉnh sửa hồ sơ ứng viên' : 'Thêm mới hồ sơ ứng viên'}
          subtitle="Nhập thông tin ứng tuyển và đính kèm CV chuẩn bị cho quy trình phỏng vấn"
          icon={<UserPlus size={20} />}
          maxWidth="680px"
          onClose={() => setShowCandidateModal(false)}
        >
            <form onSubmit={handleSaveCandidate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Cơ sở ứng tuyển *</label>
                  <select
                    className="form-control"
                    value={candCompanyId}
                    onChange={async (e) => {
                      const companyId = Number(e.target.value);
                      setCandCompanyId(companyId);
                      setCandPositionId('');
                      setCandPositionTitle('');
                      try {
                        const response = await api.get<JobPosition[]>(`/job-positions?companyId=${companyId}`);
                        setJobPositions(response.data);
                      } catch (error: any) {
                        toast.error(error.response?.data?.message || 'Không thể tải danh mục vị trí.');
                      }
                    }}
                    required
                    style={{ borderRadius: '10px' }}
                  >
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>{company.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Vị trí ứng tuyển</label>
                  <select
                    className="form-control"
                    value={candPositionId}
                    onChange={(e) => {
                      const positionId = e.target.value ? Number(e.target.value) : '';
                      setCandPositionId(positionId);
                      setCandPositionTitle(positionId ? jobPositions.find(position => position.id === positionId)?.title || '' : '');
                    }}
                    style={{ borderRadius: '10px' }}
                  >
                    <option value="">-- Chưa gắn vị trí chuẩn --</option>
                    {jobPositions.filter(position => position.companyId === candCompanyId && position.isActive).map(position => (
                      <option key={position.id} value={position.id}>{position.departmentName} · {position.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              {!candPositionId && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Chức danh tự do (tương thích hồ sơ cũ)</label>
                  <input
                    className="form-control"
                    value={candPositionTitle}
                    onChange={(e) => setCandPositionTitle(e.target.value)}
                    maxLength={150}
                    placeholder="Ví dụ: Giáo viên, Tư vấn tuyển sinh"
                    style={{ borderRadius: '10px' }}
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Họ và tên ứng viên *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="VD: Trần Thu Thảo"
                    value={candFullName}
                    onChange={(e) => setCandFullName(e.target.value)}
                    required
                    style={{ borderRadius: '10px' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Số điện thoại liên hệ *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="VD: 0918 234 567"
                    value={candPhone}
                    onChange={(e) => setCandPhone(e.target.value)}
                    required
                    style={{ borderRadius: '10px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Email liên hệ</label>
                  <input
                    type="email"
                    className="form-control"
                    placeholder="ungvien@gmail.com"
                    value={candEmail}
                    onChange={(e) => setCandEmail(e.target.value)}
                    style={{ borderRadius: '10px' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Giới tính & Ngày sinh</label>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <select
                      className="form-control"
                      value={candGender}
                      onChange={(e) => setCandGender(e.target.value as any)}
                      style={{ width: '95px', borderRadius: '10px' }}
                    >
                      <option value="">Giới tính</option>
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                    </select>
                    <input
                      type="date"
                      className="form-control"
                      value={candDob}
                      onChange={(e) => setCandDob(e.target.value)}
                      style={{ borderRadius: '10px' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Kênh nguồn ứng tuyển</label>
                  <select
                    className="form-control"
                    value={candSource}
                    onChange={(e) => setCandSource(e.target.value)}
                    style={{ borderRadius: '10px' }}
                  >
                    <option value="Facebook">Facebook Ads / Fanpage Superbrain</option>
                    <option value="TopCV">TopCV</option>
                    <option value="VietnamWorks">VietnamWorks</option>
                    <option value="Referral">Người quen giới thiệu</option>
                    <option value="Walkin">Nộp trực tiếp tại trung tâm</option>
                    <option value="Other">Kênh khác</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Mức lương mong muốn (VNĐ)</label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="VD: 12000000"
                    value={candExpectedSalary}
                    onChange={(e) => setCandExpectedSalary(e.target.value ? Number(e.target.value) : '')}
                    style={{ borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Tags & Kỹ năng nổi bật */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>
                  Kỹ năng & Điểm nổi bật (Tags)
                </label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Toán trí tuệ, Kỹ năng sư phạm, Giọng chuẩn, 2 năm kinh nghiệm (ngăn cách bằng dấu phẩy)"
                  value={candTags}
                  onChange={(e) => setCandTags(e.target.value)}
                  style={{ borderRadius: '10px' }}
                />
              </div>

              {/* Upload CV Dropzone */}
              <div style={{
                background: '#F8FAFC',
                padding: '16px 18px',
                borderRadius: '12px',
                border: '1.5px dashed #CBD5E1',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" style={{ fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '6px', color: '#0056B3' }}>
                    <FileText size={16} />
                    <span>Tài Liệu Hồ Sơ CV Ứng Viên (PDF / Word)</span>
                  </label>
                  {candCvFilePath && (
                    <a
                      href={candCvFilePath}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: '12px', color: '#0056B3', fontWeight: 700, textDecoration: 'underline' }}
                    >
                      Xem file CV đã tải
                    </a>
                  )}
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleCvUpload}
                  style={{ display: 'none' }}
                  accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
                />

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={uploadingCv}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', borderRadius: '8px' }}
                  >
                    <Upload size={14} />
                    <span>{uploadingCv ? 'Đang tải lên...' : 'Chọn file CV tải lên'}</span>
                  </button>
                  <span style={{ fontSize: '12px', color: '#64748B' }}>
                    Hỗ trợ tệp PDF, DOCX dung lượng tối đa 20MB
                  </span>
                </div>
              </div>

              {/* Giai đoạn phễu */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Giai đoạn khởi đầu trên phễu</label>
                <select
                  className="form-control"
                  value={candPipelineStage}
                  onChange={(e) => setCandPipelineStage(e.target.value as any)}
                  style={{ borderRadius: '10px' }}
                >
                  {PIPELINE_STAGES.map((s) => (
                    <option key={s.key} value={s.key}>{s.stepNum}. {s.label}</option>
                  ))}
                </select>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowCandidateModal(false)}
                  disabled={savingCandidate}
                  style={{ borderRadius: '8px' }}
                >
                  Hủy Bỏ
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingCandidate || uploadingCv}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                >
                  <CheckCircle2 size={16} />
                  <span>{savingCandidate ? 'Đang lưu...' : 'Lưu Hồ Sơ Ứng Viên'}</span>
                </button>
              </div>
            </form>
        </AdminModal>
      )}

      {/* Chi tiết ứng viên và các vòng phỏng vấn */}
      {selectedCandidate && (
        <AdminModal
          titleId="recruitment-candidate-detail-title"
          title={selectedCandidate.fullName}
          subtitle={`${selectedCandidate.positionTitle || 'Chưa nhập chức danh'} • Ứng tuyển tại ${selectedCandidate.companyName} • Giai đoạn ${PIPELINE_STAGES.find((s) => s.key === selectedCandidate.pipelineStage)?.label}`}
          icon={<span className="text-sm font-extrabold">{getInitials(selectedCandidate.fullName)}</span>}
          maxWidth="820px"
          onClose={() => setSelectedCandidate(null)}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Thẻ Hero Thông Tin Ứng Viên */}
              <div style={{
                background: '#F8FAFC',
                padding: '16px 20px',
                borderRadius: '14px',
                border: '1px solid #E2E8F0',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '14px',
                fontSize: '13px'
              }}>
                <div>
                  <span style={{ color: '#64748B' }}>Số điện thoại:</span>{' '}
                  <strong style={{ color: '#0F172A' }}>{selectedCandidate.phone}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748B' }}>Email:</span>{' '}
                  <strong style={{ color: '#0F172A' }}>{selectedCandidate.email || 'Chưa có email'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748B' }}>Lương mong muốn:</span>{' '}
                  <strong style={{ color: '#B45309' }}>
                    {selectedCandidate.expectedSalary ? selectedCandidate.expectedSalary.toLocaleString('vi-VN') + ' đ' : 'Thỏa thuận'}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#64748B' }}>Hồ sơ CV:</span>{' '}
                  {selectedCandidate.cvFilePath ? (
                    <a
                      href={selectedCandidate.cvFilePath}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#0056B3', fontWeight: 800, textDecoration: 'underline' }}
                    >
                      Mở tài liệu CV
                    </a>
                  ) : (
                    <span style={{ color: '#94A3B8' }}>Chưa có file</span>
                  )}
                </div>
              </div>

              {/* Nút 1-Click Convert Sang Trọng nếu đang ở HIRED */}
              {selectedCandidate.convertedEmployeeId ? (
                <div style={{
                  padding: '16px 20px',
                  borderRadius: '14px',
                  background: '#F0FDF4',
                  border: '1.5px solid #86EFAC',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px'
                }}>
                  <div style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    background: '#DCFCE7',
                    color: '#16A34A',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <UserCheck size={24} />
                  </div>
                  <div>
                    <div style={{ fontSize: '14px', color: '#166534', fontWeight: 800 }}>
                      Ứng viên đã được chuyển đổi thành Nhân sự chính thức!
                    </div>
                    <div style={{ fontSize: '12px', color: '#15803D', marginTop: '2px' }}>
                      Mã nhân viên: <strong>{selectedCandidate.convertedEmployeeCode}</strong>. Hồ sơ 360, Quỹ phép và Tài khoản đã kích hoạt đầy đủ.
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{
                  padding: '18px 22px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, rgba(22, 163, 74, 0.08) 0%, rgba(0, 86, 179, 0.08) 100%)',
                  border: '1.5px solid #86EFAC',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '14px'
                }}>
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Sparkles size={18} color="#FFC72C" />
                      Ứng viên đạt yêu cầu tuyển dụng Superbrain?
                    </div>
                    <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px' }}>
                      Tự động tạo nhân sự, hồ sơ 360, quỹ phép năm, tài khoản đăng nhập và dòng Onboarding chỉ với 1 cú click!
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleOpenConvertModal(selectedCandidate)}
                    style={{
                      background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '8px 16px',
                      fontSize: '13px',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      boxShadow: '0 4px 12px rgba(22, 163, 74, 0.3)'
                    }}
                  >
                    <Sparkles size={16} color="#FFC72C" />
                    <span>Tiếp Nhận Nhân Sự (1-Click)</span>
                  </button>
                </div>
              )}

              {/* Lịch Sử Các Vòng Phỏng Vấn */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <h4 style={{ margin: 0, fontSize: '16px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', color: '#0F172A' }}>
                    <Award size={18} color="#7C3AED" />
                    <span>Lịch Sử Phỏng Vấn & Đánh Giá Đa Vòng ({interviews.length})</span>
                  </h4>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => void handleOpenInterviewForm()}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      borderRadius: '8px',
                      fontWeight: 700,
                      color: '#7C3AED',
                      borderColor: '#DDD6FE',
                      background: '#FAF5FF'
                    }}
                  >
                    <Plus size={14} />
                    <span>Thêm vòng phỏng vấn mới</span>
                  </button>
                </div>

                {/* Form Thêm Vòng Phỏng Vấn */}
                {showAddInterview && (
                  <form onSubmit={handleSaveInterview} style={{
                    background: '#FAF5FF',
                    padding: '18px',
                    borderRadius: '14px',
                    border: '1.5px solid #DDD6FE',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    marginBottom: '16px'
                  }}>
                    <div style={{ fontWeight: 800, fontSize: '14px', color: '#7C3AED' }}>
                      Ghi nhận vòng phỏng vấn mới
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: '12px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Vòng số</label>
                        <input
                          type="number"
                          className="form-control form-control-sm"
                          value={intRound}
                          onChange={(e) => setIntRound(Number(e.target.value))}
                          required
                          style={{ borderRadius: '8px' }}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Thời gian hẹn PV *</label>
                        <input
                          type="datetime-local"
                          className="form-control form-control-sm"
                          value={intScheduledAt}
                          onChange={(e) => setIntScheduledAt(e.target.value)}
                          required
                          style={{ borderRadius: '8px' }}
                        />
                      </div>
                      {intCriteria.length === 0 ? (
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Điểm tổng (thang 10)</label>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            step="0.1"
                            className="form-control form-control-sm"
                            placeholder="VD: 8.5"
                            value={intScore}
                            onChange={(e) => setIntScore(e.target.value ? Number(e.target.value) : '')}
                            style={{ borderRadius: '8px' }}
                          />
                        </div>
                      ) : (
                        <div className="form-group" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', color: '#475569', fontSize: '12px' }}>
                          Điểm tổng sẽ được tính trung bình từ các tiêu chí bên dưới.
                        </div>
                      )}
                    </div>

                    {intCriteria.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '12px' }}>
                        <div style={{ fontWeight: 800, fontSize: '13px', color: '#334155' }}>
                          Phiếu chấm theo yêu cầu công việc · Điểm trung bình tự động
                        </div>
                        {interviewHiringSkills.length > 0 && (
                          <p style={{ margin: 0, color: '#64748B', fontSize: '11px' }}>
                            Kỹ năng tuyển dụng: {interviewHiringSkills.join(' · ')}
                          </p>
                        )}
                        {intCriteria.map((criterion, index) => (
                          <div key={`${criterion.requirementItemId || 'skill'}-${criterion.criterionTitle}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 100px', gap: '8px 12px', alignItems: 'center', borderTop: '1px solid #F1F5F9', paddingTop: '10px' }}>
                            <label htmlFor={`interview-criterion-${index}`} style={{ fontWeight: 700, fontSize: '12px', color: '#334155' }}>
                              {criterion.criterionTitle}
                            </label>
                            <input
                              id={`interview-criterion-${index}`}
                              type="number"
                              min="1"
                              max="10"
                              step="0.1"
                              required
                              value={criterion.score}
                              onChange={event => {
                                const score = event.target.value ? Number(event.target.value) : '';
                                setIntCriteria(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, score } : item));
                              }}
                              className="form-control form-control-sm"
                              placeholder="1–10"
                              style={{ borderRadius: '8px' }}
                            />
                            <input
                              value={criterion.feedback}
                              onChange={event => setIntCriteria(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, feedback: event.target.value } : item))}
                              className="form-control form-control-sm"
                              placeholder="Nhận xét riêng (không bắt buộc)"
                              style={{ borderRadius: '8px', gridColumn: '1 / -1' }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Cán bộ phỏng vấn</label>
                        <select
                          className="form-control form-control-sm"
                          value={intInterviewerId}
                          onChange={(e) => setIntInterviewerId(e.target.value ? Number(e.target.value) : '')}
                          style={{ borderRadius: '8px' }}
                        >
                          <option value="">-- Chọn cán bộ phỏng vấn --</option>
                          {systemUsers.map((u) => (
                            <option key={u.id} value={u.id}>{u.fullName} (@{u.username})</option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Kết quả vòng</label>
                        <select
                          className="form-control form-control-sm"
                          value={intResult}
                          onChange={(e) => setIntResult(e.target.value as any)}
                          style={{ borderRadius: '8px' }}
                        >
                          <option value="PENDING">Chờ đánh giá</option>
                          <option value="PASS">Đạt (PASS)</option>
                          <option value="FAIL">Không đạt (FAIL)</option>
                        </select>
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '12px' }}>Nhận xét / Đánh giá chi tiết (Nội dung dạy thử, phương pháp giảng dạy, phong thái...)</label>
                      <textarea
                        className="form-control form-control-sm"
                        rows={2}
                        placeholder="Ghi nhận thái độ, năng khiếu toán trí tuệ, kỹ năng tương tác với trẻ em, phản hồi..."
                        value={intFeedback}
                        onChange={(e) => setIntFeedback(e.target.value)}
                        style={{ borderRadius: '8px' }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => setShowAddInterview(false)}
                        disabled={savingInterview}
                        style={{ borderRadius: '8px' }}
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-xs"
                        disabled={savingInterview}
                        style={{
                          borderRadius: '8px',
                          background: 'linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%)',
                          border: 'none',
                          fontWeight: 700
                        }}
                      >
                        {savingInterview ? 'Đang lưu...' : 'Lưu Đánh Giá Phỏng Vấn'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Danh Sách Vòng Phỏng Vấn */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {loadingInterviews ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: '#94A3B8' }}>
                      Đang nạp lịch sử phỏng vấn...
                    </div>
                  ) : interviews.length === 0 ? (
                    <div style={{
                      padding: '30px',
                      textAlign: 'center',
                      color: '#94A3B8',
                      background: '#F8FAFC',
                      borderRadius: '12px',
                      border: '1px dashed #CBD5E1'
                    }}>
                      Chưa có vòng phỏng vấn nào được ghi nhận cho ứng viên này.
                    </div>
                  ) : (
                    interviews.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '14px 18px',
                          borderRadius: '12px',
                          border: '1px solid #E2E8F0',
                          background: '#FFFFFF',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{
                              padding: '3px 9px',
                              borderRadius: '7px',
                              background: '#FAF5FF',
                              color: '#7C3AED',
                              border: '1px solid #DDD6FE',
                              fontWeight: 800,
                              fontSize: '12px'
                            }}>
                              VÒNG {item.roundNumber}
                            </span>
                            <span style={{ fontSize: '13px', color: '#334155', fontWeight: 600 }}>
                              {new Date(item.scheduledAt).toLocaleString('vi-VN')}
                            </span>
                            {item.interviewerName && (
                              <span style={{ fontSize: '12px', color: '#64748B' }}>
                                • Cán bộ PV: <strong style={{ color: '#0F172A' }}>{item.interviewerName}</strong>
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            {item.score !== null && item.score !== undefined && (
                              <span style={{
                                fontWeight: 900,
                                fontSize: '13px',
                                color: '#0056B3',
                                background: '#EFF6FF',
                                padding: '2px 8px',
                                borderRadius: '6px'
                              }}>
                                ⭐ {item.score}/10
                              </span>
                            )}
                            <span style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 800,
                              background: item.result === 'PASS' ? '#DCFCE7' : item.result === 'FAIL' ? '#FEE2E2' : '#F1F5F9',
                              color: item.result === 'PASS' ? '#15803D' : item.result === 'FAIL' ? '#B91C1C' : '#475569',
                              border: `1px solid ${item.result === 'PASS' ? '#86EFAC' : item.result === 'FAIL' ? '#FCA5A5' : '#CBD5E1'}`
                            }}>
                              {item.result === 'PASS' ? 'ĐẠT (PASS)' : item.result === 'FAIL' ? 'KHÔNG ĐẠT' : 'CHỜ ĐÁNH GIÁ'}
                            </span>
                          </div>
                        </div>

                        {item.feedback && (
                          <div style={{
                            fontSize: '12px',
                            color: '#475569',
                            background: '#F8FAFC',
                            padding: '10px 14px',
                            borderRadius: '8px',
                            lineHeight: 1.5,
                            borderLeft: '3px solid #7C3AED'
                          }}>
                            "{item.feedback}"
                          </div>
                        )}
                        {item.criteria && item.criteria.length > 0 && (
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {item.criteria.map((criterion, index) => (
                              <div key={`${criterion.requirementItemId || 'skill'}-${index}`} className="flex items-start justify-between gap-3 p-2 rounded-lg bg-violet-50 border border-violet-100">
                                <span className="text-[11px] text-slate-700">{criterion.criterionTitle}</span>
                                <strong className="text-xs text-violet-800 shrink-0">{criterion.score}/10</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
        </AdminModal>
      )}

      {/* Chuyển ứng viên thành nhân sự */}
      {convertingCandidate && (
        <AdminModal
          titleId="recruitment-convert-modal-title"
          title="Tiếp nhận nhân sự chính thức"
          subtitle="Khởi tạo nhân sự và đồng bộ dữ liệu chỉ với một thao tác"
          icon={<Sparkles size={20} />}
          maxWidth="620px"
          onClose={() => setConvertingCandidate(null)}
          zIndex={1100}
        >
            <form onSubmit={handleExecuteConvert} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Checklist Đồng Bộ */}
              <div style={{
                background: '#F0FDF4',
                padding: '14px 18px',
                borderRadius: '12px',
                border: '1px solid #86EFAC',
                fontSize: '12px',
                color: '#166534',
                lineHeight: 1.6
              }}>
                <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <CheckCircle2 size={15} color="#16A34A" />
                  Hệ thống Superbrain sẽ tự động kích hoạt 5 liên kết dữ liệu:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  <div>• Thêm hồ sơ vào <code>Employees</code></div>
                  <div>• Khởi tạo <code>EmployeeProfile 360</code></div>
                  <div>• Mở quỹ phép năm <code>LeaveFunds</code></div>
                  <div>• Cấp tài khoản đăng nhập portal</div>
                  <div style={{ gridColumn: 'span 2' }}>• Ghi mốc sự kiện <code>ONBOARDING</code> vào lịch sử công tác</div>
                </div>
              </div>

              {/* Thông tin tóm tắt ứng viên */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                background: '#F8FAFC',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid #E2E8F0'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Họ và tên:</div>
                  <div style={{ fontWeight: 800, fontSize: '15px', color: '#0F172A', marginTop: '2px' }}>
                    {convertingCandidate.fullName}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Vị trí đảm nhiệm:</div>
                  <div style={{ fontWeight: 800, color: '#0056B3', fontSize: '14px', marginTop: '2px' }}>
                    {convertingCandidate.positionTitle || 'Chưa nhập'}
                  </div>
                </div>
              </div>

              {/* Mã nhân viên & Ngày bắt đầu */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Mã nhân sự (EmployeeCode) *</label>
                  <input
                    type="text"
                    className="form-control"
                    value={convEmployeeCode}
                    onChange={(e) => setConvEmployeeCode(e.target.value)}
                    required
                    style={{ borderRadius: '10px', fontWeight: 800, letterSpacing: '0.05em' }}
                  />
                  <div style={{ fontSize: '11px', color: '#64748B', marginTop: '3px' }}>
                    Tự động gợi ý mã kế tiếp của cơ sở
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Ngày bắt đầu làm việc (Start Date) *</label>
                  <input
                    type="date"
                    className="form-control"
                    value={convStartDate}
                    onChange={(e) => setConvStartDate(e.target.value)}
                    required
                    style={{ borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Phòng ban & Quản lý trực tiếp */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Phòng ban / Bộ phận</label>
                  <select
                    className="form-control"
                    value={convDeptId}
                    onChange={(e) => setConvDeptId(e.target.value ? Number(e.target.value) : '')}
                    style={{ borderRadius: '10px' }}
                  >
                    <option value="">-- Mặc định theo vị trí --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Quản lý trực tiếp (Manager)</label>
                  <select
                    className="form-control"
                    value={convManagerId}
                    onChange={(e) => setConvManagerId(e.target.value ? Number(e.target.value) : '')}
                    style={{ borderRadius: '10px' }}
                  >
                    <option value="">-- Chọn cán bộ quản lý --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Mật khẩu khởi tạo */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px' }}>Mật khẩu khởi tạo tài khoản</label>
                <input
                  type="text"
                  className="form-control"
                  value={convPassword}
                  onChange={(e) => setConvPassword(e.target.value)}
                  required
                  style={{ borderRadius: '10px' }}
                />
                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '3px' }}>
                  Tên đăng nhập sẽ là <strong>{convEmployeeCode.toLowerCase()}</strong>. Nhân viên có thể đổi mật khẩu sau khi đăng nhập.
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConvertingCandidate(null)}
                  disabled={converting}
                  style={{ borderRadius: '8px' }}
                >
                  Hủy Bỏ
                </button>
                <button
                  type="submit"
                  className="btn btn-success btn-sm"
                  disabled={converting}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                >
                  <Sparkles size={16} />
                  <span>{converting ? 'Đang khởi tạo toàn bộ nhân sự...' : 'Xác Nhận & Tiếp Nhận Ngay'}</span>
                </button>
              </div>
            </form>
        </AdminModal>
      )}

      {generatedJd && (
        <AdminModal
          titleId="generated-job-description-title"
          title={`Mô tả công việc: ${generatedJd.title}`}
          subtitle={`${generatedJd.departmentName} · ${generatedJd.companyName}`}
          icon={<Briefcase size={18} />}
          maxWidth="820px"
          onClose={() => setGeneratedJd(null)}
        >
          <div className="space-y-5">
            {generatedJd.summary && (
              <section>
                <h3 className="text-sm font-extrabold text-slate-900 mb-2">Tổng quan vai trò</h3>
                <p className="text-sm text-slate-700 whitespace-pre-line">{generatedJd.summary}</p>
              </section>
            )}
            {generatedJd.hiringSkills.length > 0 && (
              <section>
                <h3 className="text-sm font-extrabold text-slate-900 mb-2">Kỹ năng & điều kiện tuyển dụng</h3>
                <ul className="list-disc ml-5 text-sm text-slate-700 space-y-1">
                  {generatedJd.hiringSkills.map(skill => <li key={skill}>{skill}</li>)}
                </ul>
              </section>
            )}
            <section>
              <h3 className="text-sm font-extrabold text-slate-900 mb-2">Nhiệm vụ & kết quả mong đợi</h3>
              {generatedJd.requirements.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có yêu cầu công việc được thiết lập cho vị trí này.</p>
              ) : (
                <div className="space-y-2">
                  {generatedJd.requirements.map(item => (
                    <article key={item.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                      <div className="flex items-center justify-between gap-3">
                        <strong className="text-sm text-slate-900">{item.requirementTitle}</strong>
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${item.priorityLevel === 'CORE' ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'}`}>
                          {item.priorityLevel === 'CORE' ? 'CỐT LÕI' : 'BỔ TRỢ'}
                        </span>
                      </div>
                      {item.expectedOutcome && <p className="text-xs text-slate-600 mt-1.5">{item.expectedOutcome}</p>}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </AdminModal>
      )}
    </div>
  );
};
