import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LeaveRequest, LeaveFund, LeaveLedgerItem, Employee, AttendanceCode, UserRequestItem, Period, AnnualLeaveResetStatus } from '../../types';
import { api, requestsApi } from '../../api/client';
import { formatDateVN, formatDateTimeVN, formatDateRangeVN } from '../../utils/dateFormat';
import {
  FileText,
  Plus,
  Upload,
  RefreshCw,
  Trash2,
  History,
  CheckCircle2,
  AlertCircle,
  Search,
  Wallet,
  Calendar,
  X,
  Check,
  XCircle,
  Clock,
  User,
  Paperclip,
  Eye,
  Download,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';
import { DateInput } from '../../components/DateInput';
import { PageHeader } from '../../components/PageHeader';
import { EvidenceUpload } from '../../components/EvidenceUpload';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { convertMultipleImagesToWebP } from '../../utils/imageToWebp';

interface LeaveManagerProps {
  onBack?: () => void;
}

export const LeaveManager: React.FC<LeaveManagerProps> = () => {
  const { selectedCompany, user } = useAuth();
  const toast = useToast();
  const today = new Date();
  const canExecuteAnnualReset =
    user?.role === 'Admin' ||
    user?.role === 'HR' ||
    (user?.roles || []).some(r => ['Admin', 'ADMIN', 'HR', 'OPERATOR', 'Operator'].includes(r));

  // Active tab: 'approvals' | 'requests' | 'funds'
  const [activeTab, setActiveTab] = useState<'approvals' | 'requests' | 'funds'>('approvals');

  // Common lookups
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [codes, setCodes] = useState<AttendanceCode[]>([]);

  // 0. APPROVALS STATE (Đơn xin nghỉ phép nhân viên gửi lên từ Cổng ESS / App)
  const [approvalRequests, setApprovalRequests] = useState<UserRequestItem[]>([]);
  const [loadingApprovals, setLoadingApprovals] = useState(false);
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<'ALL' | 'PENDING_HR' | 'APPROVED' | 'REJECTED'>('PENDING_HR');
  const [approvalSearch, setApprovalSearch] = useState('');
  const [pendingCount, setPendingCount] = useState<number>(0);

  // Decision Modal
  const [selectedRequestForDecision, setSelectedRequestForDecision] = useState<UserRequestItem | null>(null);
  const [decisionAction, setDecisionAction] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [processingDecision, setProcessingDecision] = useState(false);

  // Evidence Viewer
  const [viewingEvidenceReq, setViewingEvidenceReq] = useState<UserRequestItem | null>(null);
  const [evidenceAttachments, setEvidenceAttachments] = useState<{ id: number; name: string; url: string; size: number }[]>([]);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  // Compensatory Leave Grant Modal (Cộng phép bù vào phép năm)
  const [showCompGrantModal, setShowCompGrantModal] = useState(false);
  const [compGrantEmpIds, setCompGrantEmpIds] = useState<number[]>([]);
  const [compGrantDate, setCompGrantDate] = useState<string>(today.toISOString().substring(0, 10));
  const [compGrantDays, setCompGrantDays] = useState<number>(1);
  const [compGrantReason, setCompGrantReason] = useState<string>('');
  const [compGrantSearch, setCompGrantSearch] = useState<string>('');
  const [savingCompGrant, setSavingCompGrant] = useState(false);

  // Annual Leave Reset (Reset phép năm sau hết tháng 3 - chỉ 1 lần/năm, cap về 3.0)
  const [annualResetStatus, setAnnualResetStatus] = useState<AnnualLeaveResetStatus | null>(null);
  const [loadingResetStatus, setLoadingResetStatus] = useState(false);
  const [showAnnualResetModal, setShowAnnualResetModal] = useState(false);
  const [annualResetNote, setAnnualResetNote] = useState('');
  const [executingAnnualReset, setExecutingAnnualReset] = useState(false);

  // Lắng nghe phím ESC để đóng popup modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else if (showAnnualResetModal) {
          setShowAnnualResetModal(false);
        } else if (showCompGrantModal) {
          setShowCompGrantModal(false);
        } else if (viewingEvidenceReq) {
          setViewingEvidenceReq(null);
        } else if (selectedRequestForDecision) {
          setSelectedRequestForDecision(null);
          setDecisionAction(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImage, showAnnualResetModal, showCompGrantModal, viewingEvidenceReq, selectedRequestForDecision]);

  // 1. LEAVE REQUESTS STATE (Dữ liệu ngoại lệ ngày nghỉ đã lưu / nhập tay)
  const [reqFrom, setReqFrom] = useState<string>(
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
  );
  const [reqTo, setReqTo] = useState<string>(
    new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().substring(0, 10)
  );
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [reqSearch, setReqSearch] = useState('');

  // Add request modal
  const [showAddReqModal, setShowAddReqModal] = useState(false);
  const [reqEmpId, setReqEmpId] = useState<number | ''>('');
  const [reqDate, setReqDate] = useState<string>(today.toISOString().substring(0, 10));
  const [reqCode, setReqCode] = useState<string>('P');
  const [reqReason, setReqReason] = useState<string>('');
  const [reqFiles, setReqFiles] = useState<File[]>([]);
  const [savingReq, setSavingReq] = useState(false);

  // Import Excel modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ importedCount: number; errors: string[] } | null>(null);

  // 2. LEAVE FUNDS STATE
  const [fundYear, setFundYear] = useState<number>(today.getFullYear());
  const [fundMonth, setFundMonth] = useState<number | 'ALL'>('ALL');
  const [funds, setFunds] = useState<LeaveFund[]>([]);
  const [loadingFunds, setLoadingFunds] = useState(false);
  const [fundSearch, setFundSearch] = useState('');
  const [closedPeriods, setClosedPeriods] = useState<Period[]>([]);

  // Edit fund modal
  const [editingFund, setEditingFund] = useState<LeaveFund | null>(null);
  const [annualOpening, setAnnualOpening] = useState<number>(0);
  const [carryOpening, setCarryOpening] = useState<number>(0);
  const [compOpening, setCompOpening] = useState<number>(0);
  const [savingFund, setSavingFund] = useState(false);

  // Ledger Modal
  const [viewingLedgerEmp, setViewingLedgerEmp] = useState<{ id: number; name: string; code: string } | null>(null);
  const [ledgerItems, setLedgerItems] = useState<LeaveLedgerItem[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Tải danh sách kỳ công đã chốt của hội sở
  const fetchClosedPeriods = async () => {
    if (!selectedCompany) return;
    try {
      const res = await api.get<Period[]>(`/periods/company/${selectedCompany.id}`);
      const closed = (res.data || []).filter(p => p.status === 'Closed');
      setClosedPeriods(closed);
    } catch (err) {
      console.error('Không thể tải danh sách kỳ công đã chốt:', err);
    }
  };

  // Load employees & codes for dropdowns
  useEffect(() => {
    if (!selectedCompany) return;
    api.get<Employee[]>(`/companies/${selectedCompany.id}/employees`).then(r => setEmployees(r.data));
    api.get<AttendanceCode[]>(`/companies/${selectedCompany.id}/codes`).then(r => setCodes(r.data));
    fetchClosedPeriods();
  }, [selectedCompany?.id]);

  useEffect(() => {
    if (activeTab === 'funds' && selectedCompany) {
      fetchClosedPeriods();
    }
  }, [activeTab, selectedCompany?.id]);

  // Tự động đồng bộ tháng lọc tới kỳ công đã chốt gần nhất khi đổi năm hoặc tab
  useEffect(() => {
    if (activeTab === 'funds') {
      const closedInYear = closedPeriods.filter(p => p.year === fundYear).sort((a, b) => b.month - a.month);
      if (closedInYear.length > 0) {
        if (fundMonth !== 'ALL' && !closedInYear.some(p => p.month === fundMonth)) {
          setFundMonth(closedInYear[0].month);
        }
      } else {
        if (fundMonth !== 'ALL') {
          setFundMonth('ALL');
        }
      }
    }
  }, [fundYear, closedPeriods, activeTab]);

  // Fetch Requests
  const fetchRequests = async () => {
    if (!selectedCompany) return;
    setLoadingRequests(true);
    try {
      const res = await api.get<LeaveRequest[]>(
        `/companies/${selectedCompany.id}/leave/requests?from=${reqFrom}&to=${reqTo}`
      );
      setRequests(res.data);
    } catch (err: any) {
      console.error(err);
      setMessage({ text: err.response?.data?.message || 'Không thể tải đơn nghỉ phép.', type: 'error' });
    } finally {
      setLoadingRequests(false);
    }
  };

  // Fetch Approvals (Đơn nhân viên nộp từ Cổng ESS / App)
  const fetchApprovals = async () => {
    setLoadingApprovals(true);
    try {
      const statusParam = approvalStatusFilter === 'ALL' ? undefined : approvalStatusFilter;
      const data = await requestsApi.getHrRequests(statusParam, selectedCompany?.code, 'LEAVE');
      const leaveOnly = data.filter(r => r.requestType === 'LEAVE');
      setApprovalRequests(leaveOnly);

      // Cập nhật số lượng đơn PENDING_HR
      const allPendingData = await requestsApi.getHrRequests('PENDING_HR', selectedCompany?.code, 'LEAVE');
      const pendingLeaves = allPendingData.filter(r => r.requestType === 'LEAVE').length;
      setPendingCount(pendingLeaves);
    } catch (err: any) {
      console.error('Lỗi tải danh sách duyệt đơn:', err);
      toast.error('Không thể tải danh sách đơn nghỉ phép của nhân viên.');
    } finally {
      setLoadingApprovals(false);
    }
  };

  const handleOpenDecisionModal = (req: UserRequestItem, action: 'APPROVE' | 'REJECT') => {
    setSelectedRequestForDecision(req);
    setDecisionAction(action);
    setDecisionNote(action === 'APPROVE' ? 'Đã duyệt nghỉ phép' : 'Từ chối đơn');
  };

  const handleConfirmDecision = async () => {
    if (!selectedRequestForDecision || !decisionAction) return;
    setProcessingDecision(true);
    try {
      await requestsApi.decideRequest(selectedRequestForDecision.requestId, decisionAction, decisionNote);
      toast.success(decisionAction === 'APPROVE' ? 'Đã phê duyệt đơn nghỉ phép thành công!' : 'Đã từ chối đơn nghỉ phép.');
      setSelectedRequestForDecision(null);
      setDecisionAction(null);
      setDecisionNote('');
      fetchApprovals();
      fetchRequests();
      fetchFunds();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Có lỗi xảy ra khi xử lý đơn.');
    } finally {
      setProcessingDecision(false);
    }
  };

  const handleDeleteApprovalRequest = async (req: UserRequestItem) => {
    const isAppr = req.status === 'APPROVED';
    const confirmed = await toast.confirm({
      title: isAppr ? 'Xóa đơn nghỉ phép đã duyệt' : 'Xóa đơn xin nghỉ phép',
      message: isAppr
        ? `Bạn có chắc muốn xóa đơn nghỉ phép của nhân viên ${req.fullName || req.employeeCode} (${formatDateRangeVN(req.fromDate, req.toDate)})?\n\nDo đơn này đã được duyệt trước đó, hệ thống sẽ tự động thu hồi ngày nghỉ và hoàn trả lại ${req.daysRequested} ngày vào quỹ phép năm cho nhân viên.`
        : `Bạn có chắc chắn muốn xóa đơn xin nghỉ phép này của nhân viên ${req.fullName || req.employeeCode}?`,
      confirmText: 'Xác nhận xóa',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      await requestsApi.deleteHrRequest(req.requestId);
      toast.success(isAppr ? 'Đã xóa đơn và hoàn trả quỹ phép thành công!' : 'Đã xóa đơn nghỉ phép thành công!');
      fetchApprovals();
      if (activeTab === 'requests') {
        fetchRequests();
      }
      if (activeTab === 'funds') {
        fetchFunds();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Có lỗi xảy ra khi xóa đơn.');
    }
  };

  const handleOpenEvidence = async (req: UserRequestItem) => {
    setViewingEvidenceReq(req);
    // Nếu req đã có sẵn attachments thì hiển thị ngay lập tức
    if (req.attachments && req.attachments.length > 0) {
      const loaded = req.attachments.map((a) => ({
        id: a.attachmentId,
        name: a.originalFileName,
        url: requestsApi.getAttachmentUrl(a.attachmentId),
        size: a.fileSizeBytes
      }));
      setEvidenceAttachments(loaded);
      setLoadingEvidence(false);
    } else {
      setLoadingEvidence(true);
      setEvidenceAttachments([]);
    }

    if (req.requestId && req.requestId > 0) {
      try {
        const res = await api.get<{ attachments: { attachmentId: number; originalFileName: string; fileSizeBytes: number; mimeType: string }[] }>(`/requests/${req.requestId}`);
        const atts = res.data.attachments || [];
        if (atts.length > 0) {
          const loaded = atts.map((a) => ({
            id: a.attachmentId,
            name: a.originalFileName,
            url: requestsApi.getAttachmentUrl(a.attachmentId),
            size: a.fileSizeBytes
          }));
          setEvidenceAttachments(loaded);
        }
      } catch {
        if (!req.attachments || req.attachments.length === 0) {
          toast.error('Không thể tải tệp minh chứng.');
        }
      } finally {
        setLoadingEvidence(false);
      }
    }
  };

  // Fetch Annual Reset Status
  const fetchAnnualResetStatus = async () => {
    if (!selectedCompany) return;
    setLoadingResetStatus(true);
    try {
      const res = await api.get<AnnualLeaveResetStatus>(
        `/companies/${selectedCompany.id}/leave/annual-reset-status?year=${fundYear}`
      );
      setAnnualResetStatus(res.data);
    } catch {
      setAnnualResetStatus(null);
    } finally {
      setLoadingResetStatus(false);
    }
  };

  // Fetch Funds
  const fetchFunds = async () => {
    if (!selectedCompany) return;
    setLoadingFunds(true);
    try {
      const monthParam = fundMonth === 'ALL' ? '' : `&month=${fundMonth}`;
      const [res] = await Promise.all([
        api.get<LeaveFund[]>(`/companies/${selectedCompany.id}/leave/funds?year=${fundYear}${monthParam}`),
        fetchAnnualResetStatus()
      ]);
      setFunds(res.data);
    } catch (err: any) {
      console.error(err);
      setMessage({ text: err.response?.data?.message || 'Không thể tải quỹ phép.', type: 'error' });
    } finally {
      setLoadingFunds(false);
    }
  };

  const handleOpenAnnualResetModal = async () => {
    await fetchAnnualResetStatus();
    setAnnualResetNote('');
    setShowAnnualResetModal(true);
  };

  const handleExecuteAnnualReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany) return;
    setExecutingAnnualReset(true);
    try {
      const res = await api.post(`/companies/${selectedCompany.id}/leave/annual-reset`, {
        year: fundYear,
        note: annualResetNote.trim() || null
      });
      toast.success(res.data?.message || `Đã Reset phép năm ${fundYear} thành công!`);
      setShowAnnualResetModal(false);
      await fetchFunds();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể thực hiện Reset phép năm.');
    } finally {
      setExecutingAnnualReset(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'approvals') {
      fetchApprovals();
    } else if (activeTab === 'requests') {
      fetchRequests();
    } else {
      fetchFunds();
    }
  }, [selectedCompany?.id, activeTab, reqFrom, reqTo, fundYear, fundMonth, approvalStatusFilter]);

  // Handle Save Request
  const handleSaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany || !reqEmpId) return;
    setSavingReq(true);
    setMessage(null);
    try {
      const converted = await convertMultipleImagesToWebP(reqFiles, 0.82);
      const webpFiles = converted.map(c => c.file);

      const formData = new FormData();
      formData.append('employeeId', String(reqEmpId));
      formData.append('date', reqDate);
      formData.append('code', reqCode);
      if (reqReason.trim()) {
        formData.append('reason', reqReason.trim());
      }
      webpFiles.forEach(f => formData.append('files', f));

      await api.post(`/companies/${selectedCompany.id}/leave/requests`, formData);
      setMessage({ text: 'Đã lưu đơn nghỉ phép thành công!', type: 'success' });
      toast.success('Đã lưu đơn nghỉ phép thành công!');
      setShowAddReqModal(false);
      setReqReason('');
      setReqFiles([]);
      fetchRequests();
      if (activeTab === 'approvals') {
        fetchApprovals();
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Lỗi khi lưu đơn.';
      setMessage({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    } finally {
      setSavingReq(false);
    }
  };

  // Handle Delete Request
  const handleDeleteRequest = async (id: number) => {
    if (!selectedCompany) return;
    const confirmed = await toast.confirm({
      title: 'Xác nhận xóa đơn',
      message: 'Bạn có chắc chắn muốn xóa đơn nghỉ phép này không?',
      confirmText: 'Xóa đơn',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      await api.delete(`/companies/${selectedCompany.id}/leave/requests/${id}`);
      setMessage({ text: 'Đã xóa đơn nghỉ phép.', type: 'success' });
      toast.success('Đã xóa đơn nghỉ phép thành công.');
      fetchRequests();
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Lỗi khi xóa đơn.';
      setMessage({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    }
  };

  // Handle Import Excel
  const handleImportExcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany || !importFile) return;
    setImporting(true);
    setImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      const res = await api.post(`/companies/${selectedCompany.id}/leave/requests/import-excel`, formData);
      setImportResult(res.data);
      fetchRequests();
    } catch (err: any) {
      setMessage({ text: err.response?.data?.message || 'Lỗi khi import file Excel.', type: 'error' });
    } finally {
      setImporting(false);
    }
  };

  // Handle Save Fund
  const handleSaveFund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany || !editingFund) return;
    setSavingFund(true);
    setMessage(null);
    try {
      await api.post(`/companies/${selectedCompany.id}/leave/funds`, {
        employeeId: editingFund.employeeId,
        year: fundYear,
        annualOpening,
        carryOpening,
        compOpening
      });
      setMessage({ text: `Đã lưu quỹ phép cho ${editingFund.fullName}`, type: 'success' });
      setEditingFund(null);
      fetchFunds();
    } catch (err: any) {
      setMessage({ text: err.response?.data?.message || 'Lỗi khi lưu quỹ phép.', type: 'error' });
    } finally {
      setSavingFund(false);
    }
  };

  // Handle View Ledger
  const handleViewLedger = async (fund: LeaveFund) => {
    if (!selectedCompany) return;
    setViewingLedgerEmp({ id: fund.employeeId, name: fund.fullName, code: fund.employeeCode });
    setLoadingLedger(true);
    try {
      const res = await api.get<LeaveLedgerItem[]>(
        `/companies/${selectedCompany.id}/leave/ledger/${fund.employeeId}?year=${fundYear}`
      );
      setLedgerItems(res.data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingLedger(false);
    }
  };

  // Mở modal Cộng phép bù vào phép năm (có thể chọn 1 hoặc nhiều nhân viên)
  const handleOpenCompGrantModal = (preselectedEmpId?: number) => {
    setCompGrantEmpIds(preselectedEmpId ? [preselectedEmpId] : []);
    setCompGrantDate(new Date().toISOString().substring(0, 10));
    setCompGrantDays(1);
    setCompGrantReason('');
    setCompGrantSearch('');
    setShowCompGrantModal(true);
  };

  const toggleCompGrantEmp = (empId: number) => {
    setCompGrantEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSaveCompGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany) return;
    if (compGrantEmpIds.length === 0) {
      toast.warning('Vui lòng chọn ít nhất 1 nhân viên để cộng phép bù.');
      return;
    }
    if (!compGrantDays || compGrantDays <= 0) {
      toast.warning('Số ngày phép bù cộng thêm phải lớn hơn 0.');
      return;
    }
    if (!compGrantReason.trim()) {
      toast.warning('Vui lòng nhập tên sự kiện / lý do làm ngoài giờ.');
      return;
    }
    setSavingCompGrant(true);
    try {
      const res = await api.post(`/companies/${selectedCompany.id}/leave/compensatory-grants`, {
        employeeIds: compGrantEmpIds,
        eventDate: compGrantDate,
        days: compGrantDays,
        reason: compGrantReason.trim()
      });
      toast.success(res.data?.message || 'Đã cộng phép bù vào phép năm thành công!');
      setShowCompGrantModal(false);
      fetchFunds();
      if (viewingLedgerEmp && compGrantEmpIds.includes(viewingLedgerEmp.id)) {
        const ledgerRes = await api.get<LeaveLedgerItem[]>(
          `/companies/${selectedCompany.id}/leave/ledger/${viewingLedgerEmp.id}?year=${fundYear}`
        );
        setLedgerItems(ledgerRes.data);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể cộng phép bù vào phép năm.');
    } finally {
      setSavingCompGrant(false);
    }
  };

  const handleDeleteCompGrantEntry = async (entry: LeaveLedgerItem) => {
    if (!selectedCompany || !viewingLedgerEmp) return;
    if (!confirm(`Bạn có chắc chắn muốn xóa giao dịch cộng phép bù +${entry.amount} ngày (${formatDateVN(entry.date)})?`)) return;
    try {
      await api.delete(`/companies/${selectedCompany.id}/leave/ledger/${entry.id}`);
      toast.success('Đã xóa giao dịch cộng phép bù thành công.');
      const res = await api.get<LeaveLedgerItem[]>(
        `/companies/${selectedCompany.id}/leave/ledger/${viewingLedgerEmp.id}?year=${fundYear}`
      );
      setLedgerItems(res.data);
      fetchFunds();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể xóa giao dịch cộng phép bù.');
    }
  };

  const filteredRequests = requests.filter(
    r =>
      r.employeeCode.toLowerCase().includes(reqSearch.toLowerCase()) ||
      r.fullName.toLowerCase().includes(reqSearch.toLowerCase()) ||
      r.code.toLowerCase().includes(reqSearch.toLowerCase())
  );

  const filteredFunds = funds.filter(
    f =>
      f.employeeCode.toLowerCase().includes(fundSearch.toLowerCase()) ||
      f.fullName.toLowerCase().includes(fundSearch.toLowerCase())
  );

  if (!selectedCompany) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>
        Vui lòng chọn một Hội sở làm việc trên thanh Navbar để quản lý đơn nghỉ phép và quỹ phép.
      </div>
    );
  }

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <PageHeader
        className="admin-page-header"
        icon={FileText}
        title="Quản Lý Nghỉ Phép"
        subtitle="Theo dõi đơn nghỉ phép đã duyệt, số dư quỹ phép năm và chi tiết lịch sử khấu trừ"
        actions={
          <div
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
              onClick={() => setActiveTab('approvals')}
              className={`btn btn-sm ${activeTab === 'approvals' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CheckCircle2 size={15} />
              <span>Duyệt Đơn Nghỉ Phép</span>
              {pendingCount > 0 && (
                <span style={{
                  backgroundColor: activeTab === 'approvals' ? '#FEF08A' : '#EF4444',
                  color: activeTab === 'approvals' ? '#854D0E' : '#FFFFFF',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  fontSize: '11px',
                  fontWeight: 800
                }}>
                  {pendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`btn btn-sm ${activeTab === 'requests' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              title="Danh sách toàn bộ ngày nghỉ phép đã lưu vào hệ thống từ nhập tay trực tiếp hoặc import file Excel"
            >
              <Calendar size={15} />
              <span>Danh Sách Nghỉ Đã Ghi Nhận</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('funds')}
              className={`btn btn-sm ${activeTab === 'funds' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Wallet size={15} />
              <span>Sổ Dư & Quỹ Phép</span>
            </button>
          </div>
        }
      />

      {message && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
            borderRadius: '8px',
            fontSize: '14px',
            fontWeight: 500,
            backgroundColor: message.type === 'success' ? '#f0fdf4' : '#fef2f2',
            color: message.type === 'success' ? '#166534' : '#991b1b',
            border: `1px solid ${message.type === 'success' ? '#bbf7d0' : '#fecaca'}`
          }}
        >
          {message.type === 'success' ? (
            <CheckCircle2 size={18} color="#16a34a" />
          ) : (
            <AlertCircle size={18} color="#dc2626" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 0: DUYỆT ĐƠN NGHỈ PHÉP NHÂN VIÊN GỬI LÊN                    */}
      {/* ============================================================== */}
      {activeTab === 'approvals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Controls Bar */}
          <div className="card">
            <div
              className="card-body"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '1rem 1.25rem'
              }}
            >
              {/* Lọc trạng thái đơn */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#475569', marginRight: '4px' }}>
                  Trạng thái:
                </span>
                {(['PENDING_HR', 'ALL', 'APPROVED', 'REJECTED'] as const).map((st) => {
                  const isCurrent = approvalStatusFilter === st;
                  const label = st === 'PENDING_HR' ? 'Chờ HCNS duyệt' : st === 'ALL' ? 'Tất cả' : st === 'APPROVED' ? 'Đã duyệt' : 'Đã từ chối';
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setApprovalStatusFilter(st)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: isCurrent ? '1px solid #0056B3' : '1px solid #CBD5E1',
                        backgroundColor: isCurrent ? '#EFF6FF' : '#FFFFFF',
                        color: isCurrent ? '#0056B3' : '#475569',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {label}
                      {st === 'PENDING_HR' && pendingCount > 0 && (
                        <span style={{
                          marginLeft: '6px',
                          backgroundColor: '#EF4444',
                          color: '#FFFFFF',
                          padding: '1px 5px',
                          borderRadius: '8px',
                          fontSize: '10px'
                        }}>
                          {pendingCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tìm kiếm & nút làm mới */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ position: 'relative', minWidth: '240px' }}>
                  <Search
                    size={15}
                    color="#94a3b8"
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    type="text"
                    placeholder="Tìm theo Mã NV, họ tên, lý do..."
                    value={approvalSearch}
                    onChange={e => setApprovalSearch(e.target.value)}
                    className="form-control form-control-sm"
                    style={{ paddingLeft: '32px', paddingRight: '12px' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={fetchApprovals}
                  disabled={loadingApprovals}
                  className="btn btn-secondary btn-sm"
                  title="Tải lại danh sách đơn"
                  style={{ width: '32px', height: '32px', padding: 0 }}
                >
                  <RefreshCw size={14} className={loadingApprovals ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          </div>

          {/* Bảng danh sách đơn nghỉ phép */}
          <DataTable<UserRequestItem>
            data={approvalRequests.filter((r) => {
              if (!approvalSearch.trim()) return true;
              const term = approvalSearch.toLowerCase();
              return (
                (r.employeeCode && r.employeeCode.toLowerCase().includes(term)) ||
                (r.fullName && r.fullName.toLowerCase().includes(term)) ||
                (r.reason && r.reason.toLowerCase().includes(term))
              );
            })}
            loading={loadingApprovals}
            loadingText="Đang tải danh sách đơn nghỉ phép..."
            emptyMessage="Không có đơn xin nghỉ phép nào phù hợp với bộ lọc."
            rowKey={(req) => req.requestId}
            itemLabel="đơn nghỉ phép"
            rowClassName={(req) => (req.status === 'PENDING_HR' ? 'bg-yellow-50/70' : '')}
            columns={[
              {
                key: 'code',
                header: 'Mã NV',
                width: 95,
                nowrap: true,
                render: (req) => <span style={{ fontWeight: 700, color: '#0056B3' }}>{req.employeeCode}</span>,
              },
              {
                key: 'employee',
                header: 'Nhân viên',
                minWidth: 170,
                nowrap: true,
                render: (req) => (
                  <div>
                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{req.fullName || req.employeeCode}</div>
                    {req.departmentName && <div style={{ fontSize: '11px', color: '#64748B' }}>{req.departmentName}</div>}
                  </div>
                ),
              },
              {
                key: 'leaveCode',
                header: 'Loại phép',
                width: 95,
                nowrap: true,
                render: (req) => (
                  <span className="badge badge-primary" style={{ fontWeight: 700 }}>
                    {req.leaveCode || 'P'}
                  </span>
                ),
              },
              {
                key: 'time',
                header: 'Thời gian nghỉ',
                minWidth: 165,
                nowrap: true,
                render: (req) => {
                  const dayPartText =
                    req.dayPart === 'MORNING' ? ' (Buổi sáng)' : req.dayPart === 'AFTERNOON' ? ' (Buổi chiều)' : '';
                  return (
                    <div style={{ fontSize: '12px', color: '#334155' }}>
                      <div>
                        <strong>{formatDateVN(req.fromDate)}</strong>
                        {req.fromDate !== req.toDate && (
                          <span>
                            {' '}→ <strong>{formatDateVN(req.toDate)}</strong>
                          </span>
                        )}
                      </div>
                      {dayPartText && <div style={{ color: '#D97706', fontSize: '11px', fontWeight: 600 }}>{dayPartText}</div>}
                    </div>
                  );
                },
              },
              {
                key: 'days',
                header: 'Số ngày',
                width: 85,
                align: 'center',
                nowrap: true,
                render: (req) => <span style={{ fontWeight: 700, color: '#0F172A' }}>{req.daysRequested} d</span>,
              },
              {
                key: 'reason',
                header: 'Lý do xin nghỉ',
                minWidth: 200,
                render: (req) => (
                  <div
                    style={{
                      fontSize: '13px',
                      color: '#334155',
                      maxWidth: '260px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={req.reason || ''}
                  >
                    {req.reason || '—'}
                  </div>
                ),
              },
              {
                key: 'evidence',
                header: 'Minh chứng',
                width: 100,
                align: 'center',
                nowrap: true,
                render: (req) =>
                  req.attachmentCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleOpenEvidence(req)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        backgroundColor: '#EFF6FF',
                        color: '#1D4ED8',
                        border: '1px solid #BFDBFE',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        minHeight: '26px',
                      }}
                      title="Nhấp để xem hình ảnh minh chứng"
                    >
                      <Paperclip size={12} /> {req.attachmentCount} ảnh
                    </button>
                  ) : (
                    <span style={{ color: '#94A3B8', fontSize: '12px' }}>—</span>
                  ),
              },
              {
                key: 'status',
                header: 'Trạng thái',
                width: 120,
                nowrap: true,
                render: (req) => {
                  const isPending = req.status === 'PENDING_HR';
                  const isApproved = req.status === 'APPROVED';
                  const isRejected = req.status === 'REJECTED';
                  return (
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: isApproved ? '#DCFCE7' : isRejected ? '#FEE2E2' : isPending ? '#FEF3C7' : '#F1F5F9',
                        color: isApproved ? '#166534' : isRejected ? '#991B1B' : isPending ? '#92400E' : '#475569',
                      }}
                    >
                      {isApproved ? <Check size={12} /> : isRejected ? <X size={12} /> : <Clock size={12} />}
                      {isApproved ? 'Đã duyệt' : isRejected ? 'Từ chối' : isPending ? 'Chờ duyệt' : 'Đã hủy'}
                    </span>
                  );
                },
              },
              {
                key: 'meta',
                header: 'Ghi chú / Ngày gửi',
                minWidth: 155,
                nowrap: true,
                render: (req) => (
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {req.hrNote && (
                      <div style={{ color: '#0F172A', fontWeight: 600, marginBottom: '2px' }}>HCNS: {req.hrNote}</div>
                    )}
                    <div>
                      {formatDateTimeVN(req.createdAt)}
                    </div>
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Thao tác',
                width: 100,
                align: 'right',
                nowrap: true,
                render: (req) => {
                  const isPending = req.status === 'PENDING_HR';
                  const isApproved = req.status === 'APPROVED';
                  return (
                    <TableActionButtons
                      onDelete={!isPending ? () => handleDeleteApprovalRequest(req) : undefined}
                      deleteTitle={
                        isApproved
                          ? 'Xóa đơn đã duyệt (Thu hồi ngày nghỉ và hoàn trả quỹ phép năm)'
                          : 'Xóa đơn này'
                      }
                      extraActions={[
                        {
                          key: 'approve',
                          label: 'Phê duyệt đơn',
                          icon: <Check size={14} />,
                          variant: 'success',
                          hidden: !isPending,
                          onClick: () => handleOpenDecisionModal(req, 'APPROVE'),
                        },
                        {
                          key: 'reject',
                          label: 'Từ chối đơn',
                          icon: <X size={14} />,
                          variant: 'danger',
                          hidden: !isPending,
                          onClick: () => handleOpenDecisionModal(req, 'REJECT'),
                        },
                        {
                          key: 'view',
                          label: 'Xem ảnh & thông tin đơn',
                          icon: <Eye size={14} />,
                          variant: 'primary',
                          onClick: () => handleOpenEvidence(req),
                        },
                      ]}
                    />
                  );
                },
              },
            ] as DataTableColumn<UserRequestItem>[]}
          />
        </div>
      )}

      {/* TAB 1: LEAVE REQUESTS - DANH SÁCH NGHỈ ĐÃ GHI NHẬN */}
      {activeTab === 'requests' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Hướng dẫn giải thích danh mục */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '13px', color: '#475569' }}>
            <span><strong>Dữ liệu ngày nghỉ:</strong> Tổng hợp toàn bộ các ngày nghỉ phép của nhân viên đã ghi nhận vào hệ thống (từ nhập tay trực tiếp, nạp file Excel hoặc đã duyệt từ đơn ESS) để phục vụ tính công kỳ này.</span>
          </div>

          {/* Controls Bar */}
          <div className="card">
            <div
              className="card-body"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '1rem 1.25rem'
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Từ ngày:</span>
                  <div style={{ width: '155px' }}>
                    <DateInput
                      value={reqFrom}
                      onChange={val => setReqFrom(val)}
                      className="form-control form-control-sm"
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Đến ngày:</span>
                  <div style={{ width: '155px' }}>
                    <DateInput
                      value={reqTo}
                      onChange={val => setReqTo(val)}
                      className="form-control form-control-sm"
                    />
                  </div>
                </div>
                <div style={{ position: 'relative', minWidth: '220px' }}>
                  <Search
                    size={15}
                    color="#94a3b8"
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    type="text"
                    placeholder="Tìm nhân viên, mã phép..."
                    value={reqSearch}
                    onChange={e => setReqSearch(e.target.value)}
                    className="form-control form-control-sm"
                    style={{ paddingLeft: '32px', paddingRight: '12px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  onClick={() => {
                    setImportResult(null);
                    setImportFile(null);
                    setShowImportModal(true);
                  }}
                  className="btn btn-secondary btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Upload size={14} />
                  <span>Import Excel</span>
                </button>
                <button
                  onClick={() => setShowAddReqModal(true)}
                  className="btn btn-primary btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={14} />
                  <span>Thêm đơn nghỉ</span>
                </button>
                <button
                  onClick={fetchRequests}
                  disabled={loadingRequests}
                  className="btn btn-secondary btn-sm"
                  title="Làm mới"
                  style={{ width: '32px', height: '32px', padding: 0 }}
                >
                  <RefreshCw size={14} className={loadingRequests ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          </div>

          {/* Table of Requests */}
          <DataTable<LeaveRequest>
            data={filteredRequests}
            loading={loadingRequests}
            loadingText="Đang tải đơn nghỉ phép..."
            emptyMessage="Không có đơn nghỉ phép nào trong khoảng thời gian này."
            rowKey={(r) => r.id}
            itemLabel="ngày nghỉ"
            columns={[
              {
                key: 'code',
                header: 'Mã NV',
                width: 110,
                nowrap: true,
                render: (r) => <span style={{ fontWeight: 700, color: '#1e40af', fontFamily: 'monospace' }}>{r.employeeCode}</span>,
              },
              {
                key: 'fullName',
                header: 'Họ và tên',
                render: (r) => <span style={{ fontWeight: 600 }}>{r.fullName}</span>,
              },
              {
                key: 'date',
                header: 'Ngày nghỉ',
                width: 120,
                nowrap: true,
                render: (r) => <span style={{ fontWeight: 600, color: '#334155' }}>{formatDateVN(r.date)}</span>,
              },
              {
                key: 'leaveCode',
                header: 'Mã phép',
                width: 90,
                nowrap: true,
                render: (r) => <span className="badge badge-warning" style={{ fontWeight: 700 }}>{r.code}</span>,
              },
              {
                key: 'reason',
                header: 'Lý do',
                render: (r) => <span style={{ color: '#475569' }}>{r.reason || '-'}</span>,
              },
              {
                key: 'evidence',
                header: 'Minh chứng',
                width: 110,
                align: 'center',
                nowrap: true,
                render: (r) =>
                  (r.attachmentCount && r.attachmentCount > 0) || (r.attachments && r.attachments.length > 0) ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{
                        padding: '2px 8px',
                        fontSize: '11px',
                        color: '#1D4ED8',
                        backgroundColor: '#EFF6FF',
                        border: '1px solid #BFDBFE',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontWeight: 700,
                        minHeight: '26px',
                        height: '26px',
                      }}
                      onClick={() => {
                        handleOpenEvidence({
                          requestId: r.requestId || 0,
                          requestType: 'LEAVE',
                          employeeCode: r.employeeCode,
                          fullName: r.fullName,
                          leaveCode: r.code,
                          fromDate: r.date.split('T')[0],
                          toDate: r.date.split('T')[0],
                          daysRequested: 1,
                          reason: r.reason || '',
                          status: 'APPROVED',
                          createdAt: r.createdAt,
                          attachmentCount: r.attachmentCount || r.attachments?.length || 0,
                          attachments: r.attachments,
                        });
                      }}
                      title="Nhấp để xem lại ảnh minh chứng của đơn đã duyệt"
                    >
                      <Paperclip size={12} />
                      <span>{r.attachmentCount || r.attachments?.length} ảnh</span>
                    </button>
                  ) : (
                    <span style={{ color: '#94A3B8', fontSize: '12px' }}>—</span>
                  ),
              },
              {
                key: 'source',
                header: 'Nguồn',
                width: 100,
                nowrap: true,
                render: (r) => (
                  <span style={{ fontSize: '11px', fontFamily: 'monospace', color: '#64748b', textTransform: 'uppercase' }}>
                    {r.source}
                  </span>
                ),
              },
              {
                key: 'createdBy',
                header: 'Người tạo',
                width: 120,
                render: (r) => <span style={{ fontSize: '12px', color: '#64748b' }}>{r.createdBy}</span>,
              },
              {
                key: 'actions',
                header: 'Thao tác',
                width: 80,
                align: 'right',
                nowrap: true,
                render: (r) => (
                  <TableActionButtons
                    onDelete={() => handleDeleteRequest(r.id)}
                    deleteTitle="Xóa đơn nghỉ"
                  />
                ),
              },
            ] as DataTableColumn<LeaveRequest>[]}
          />
        </div>
      )}

      {/* TAB 2: LEAVE FUNDS */}
      {activeTab === 'funds' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Controls Bar */}
          <div className="card">
            <div
              className="card-body"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '1rem 1.25rem'
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Năm quỹ:</span>
                  <input
                    type="number"
                    min={2020}
                    max={today.getFullYear() + 1}
                    value={fundYear}
                    onChange={e => {
                      const y = Number(e.target.value);
                      setFundYear(y);
                      const curYear = today.getFullYear();
                      const curMonth = today.getMonth() + 1;
                      if (y > curYear) {
                        setFundMonth('ALL');
                      } else if (y === curYear && fundMonth !== 'ALL' && fundMonth > curMonth) {
                        setFundMonth(curMonth);
                      }
                    }}
                    className="form-control"
                    style={{ width: '85px', padding: '6px 10px', fontSize: '13px', fontWeight: 600 }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Kỳ công đã chốt:</span>
                  {closedPeriods.filter(p => p.year === fundYear).length > 0 ? (
                    <select
                      value={fundMonth}
                      onChange={e => setFundMonth(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                      className="form-control"
                      style={{ minWidth: '220px', padding: '6px 10px', fontSize: '13px', fontWeight: 700, color: '#0F172A' }}
                    >
                      <option value="ALL">-- Tất cả kỳ đã chốt năm {fundYear} --</option>
                      {closedPeriods
                        .filter(p => p.year === fundYear)
                        .sort((a, b) => b.month - a.month)
                        .map(p => (
                          <option key={p.month} value={p.month}>
                            Kỳ Tháng {String(p.month).padStart(2, '0')}/{p.year} (Đã chốt)
                          </option>
                        ))}
                    </select>
                  ) : (
                    <select
                      disabled
                      className="form-control"
                      style={{ minWidth: '220px', padding: '6px 10px', fontSize: '13px', fontWeight: 600, backgroundColor: '#F8FAFC', color: '#94A3B8' }}
                    >
                      <option>-- Chưa có kỳ công nào được chốt --</option>
                    </select>
                  )}
                </div>

                <div style={{ position: 'relative', minWidth: '220px' }}>
                  <Search
                    size={15}
                    color="#94a3b8"
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    type="text"
                    placeholder="Tìm mã hoặc tên nhân viên..."
                    value={fundSearch}
                    onChange={e => setFundSearch(e.target.value)}
                    className="form-control form-control-sm"
                    style={{ paddingLeft: '32px', paddingRight: '12px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleOpenCompGrantModal()}
                  className="btn btn-primary btn-sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                  title="Cộng thêm ngày nghỉ bù sự kiện làm ngoài giờ trực tiếp vào phép năm"
                >
                  <Plus size={14} />
                  <span>Cộng phép bù</span>
                </button>
                {canExecuteAnnualReset && (
                  <button
                    type="button"
                    onClick={handleOpenAnnualResetModal}
                    disabled={loadingResetStatus || !annualResetStatus?.canReset}
                    className="btn btn-sm"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontWeight: 700,
                      backgroundColor: annualResetStatus?.hasReset
                        ? '#F1F5F9'
                        : annualResetStatus?.canReset
                        ? '#FEF2F2'
                        : '#F8FAFC',
                      color: annualResetStatus?.hasReset
                        ? '#64748B'
                        : annualResetStatus?.canReset
                        ? '#B91C1C'
                        : '#94A3B8',
                      border: annualResetStatus?.hasReset
                        ? '1px solid #CBD5E1'
                        : annualResetStatus?.canReset
                        ? '1px solid #FCA5A5'
                        : '1px solid #E2E8F0',
                      cursor: annualResetStatus?.canReset ? 'pointer' : 'not-allowed'
                    }}
                    title={
                      annualResetStatus?.hasReset
                        ? `Đã thực hiện Reset phép năm ${fundYear} lúc ${formatDateTimeVN(annualResetStatus.resetRecord?.resetAt)} bởi ${annualResetStatus.resetRecord?.resetBy} (chỉ thực hiện 1 lần/năm)`
                        : annualResetStatus?.isAfterMarch
                        ? `Reset phép năm ${fundYear} (chỉ 1 lần/năm): nhân viên > 3.0 ngày về 3.0 ngày, ≤ 3.0 ngày giữ nguyên`
                        : `Chỉ được thực hiện Reset phép năm ${fundYear} sau khi hết tháng 3 (từ 01/04/${fundYear})`
                    }
                  >
                    <RotateCcw size={14} />
                    <span>
                      {annualResetStatus?.hasReset
                        ? `Đã Reset phép năm ${fundYear}`
                        : annualResetStatus?.isAfterMarch
                        ? 'Reset phép năm (≤ 3.0)'
                        : `Reset phép năm (từ 01/04/${fundYear})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={fetchFunds}
                  disabled={loadingFunds}
                  className="btn btn-secondary btn-sm"
                  title="Làm mới"
                  style={{ width: '32px', height: '32px', padding: 0 }}
                >
                  <RefreshCw size={14} className={loadingFunds ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {annualResetStatus?.hasReset && annualResetStatus.resetRecord && (
              <div
                style={{
                  borderTop: '1px solid #BFDBFE',
                  padding: '9px 1.25rem',
                  backgroundColor: '#EFF6FF',
                  fontSize: '12.5px',
                  color: '#1E3A8A',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 500
                }}
              >
                <CheckCircle2 size={16} color="#1D4ED8" />
                <span>
                  <strong>Đã hoàn tất Reset phép năm {fundYear}</strong> ngày{' '}
                  <strong>{formatDateTimeVN(annualResetStatus.resetRecord.resetAt)}</strong> bởi{' '}
                  <strong>{annualResetStatus.resetRecord.resetBy}</strong>: {annualResetStatus.resetRecord.affectedEmployeesCount} nhân viên (&gt; 3.0 ngày) đưa về 3.0 ngày (khấu trừ {annualResetStatus.resetRecord.totalDeductedDays} ngày), {annualResetStatus.resetRecord.unchangedEmployeesCount} nhân viên (≤ 3.0 ngày) giữ nguyên.
                </span>
              </div>
            )}

            {closedPeriods.filter(p => p.year === fundYear).length === 0 ? (
              <div
                style={{
                  borderTop: '1px solid #FED7AA',
                  padding: '10px 1.25rem',
                  backgroundColor: '#FFF7ED',
                  fontSize: '12.5px',
                  color: '#C2410C',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600
                }}
              >
                <AlertCircle size={16} color="#EA580C" />
                <span>
                  Hội sở hiện chưa có kỳ công nào được chốt trong năm <strong>{fundYear}</strong>. Số dư quỹ phép chỉ được tổng hợp từ các kỳ công đã chốt chính thức để tránh nhầm lẫn dữ liệu.
                </span>
              </div>
            ) : fundMonth !== 'ALL' ? (
              <div
                style={{
                  borderTop: '1px solid #E2E8F0',
                  padding: '10px 1.25rem',
                  backgroundColor: '#F0FDF4',
                  fontSize: '12.5px',
                  color: '#166534',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 500
                }}
              >
                <ShieldCheck size={16} color="#16A34A" />
                <span>
                  Đang xem số dư quỹ phép tính đến <strong>Kỳ công Tháng {fundMonth}/{fundYear} (Đã chốt)</strong>: Phép năm đầu kỳ Tháng {fundMonth} bằng <strong>số phép tồn của Tháng {Number(fundMonth) > 1 ? Number(fundMonth) - 1 : 12} chuyển sang</strong>.
                </span>
              </div>
            ) : (
              <div
                style={{
                  borderTop: '1px solid #E2E8F0',
                  padding: '10px 1.25rem',
                  backgroundColor: '#F8FAFC',
                  fontSize: '12.5px',
                  color: '#334155',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 500
                }}
              >
                <ShieldCheck size={16} color="#0056B3" />
                <span>
                  Đang xem số dư quỹ phép năm <strong>{fundYear}</strong> lũy kế đến kỳ công đã chốt mới nhất (<strong>Kỳ Tháng {closedPeriods.filter(p => p.year === fundYear).sort((a, b) => b.month - a.month)[0]?.month}/{fundYear}</strong>).
                </span>
              </div>
            )}
          </div>

          {/* Table of Funds */}
          <DataTable<LeaveFund>
            data={filteredFunds}
            loading={loadingFunds}
            loadingText="Đang tải số dư quỹ phép..."
            emptyMessage={
              closedPeriods.filter((p) => p.year === fundYear).length === 0
                ? `Năm ${fundYear} chưa có kỳ công nào được chốt chính thức.`
                : `Chưa có dữ liệu quỹ phép cho ${fundMonth !== 'ALL' ? `Kỳ Tháng ${fundMonth}/${fundYear} (Đã chốt)` : `năm ${fundYear}`}.`
            }
            emptySubMessage={
              closedPeriods.filter((p) => p.year === fundYear).length === 0
                ? 'Dữ liệu quỹ phép chỉ được tổng hợp từ các kỳ công đã chốt để bảo đảm số liệu chuẩn xác.'
                : undefined
            }
            rowKey={(f) => f.employeeId}
            itemLabel="nhân sự"
            rowClassName={(f) => {
              const available = f.availableBalance ?? f.totalRemaining ?? 0;
              const isExhausted = f.isExhausted ?? available <= 0;
              return isExhausted ? 'bg-red-50/70' : '';
            }}
            columns={
              (fundMonth !== 'ALL'
                ? [
                    {
                      key: 'code',
                      header: 'Mã NV',
                      width: 100,
                      nowrap: true,
                      render: (f) => <span style={{ fontWeight: 700, color: '#1e40af', fontFamily: 'monospace' }}>{f.employeeCode}</span>,
                    },
                    { key: 'fullName', header: 'Họ và tên', render: (f) => <span style={{ fontWeight: 600 }}>{f.fullName}</span> },
                    {
                      key: 'opening',
                      header: `Phép năm (Đầu kỳ T${fundMonth})`,
                      width: 120,
                      align: 'center',
                      render: (f) => {
                        const opening = f.annualOpening + (f.carryOpening || 0);
                        const isAfterFirstMonth = Number(fundMonth) > 1;
                        const displayOpening = isAfterFirstMonth ? f.annualOpening : opening;
                        return (
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700 }}>{displayOpening}</div>
                            {isAfterFirstMonth ? (
                              <div style={{ fontSize: '10.5px', color: '#0369A1', fontWeight: 600 }}>(Tồn T{Number(fundMonth) - 1})</div>
                            ) : (
                              f.carryOpening > 0 && (
                                <div style={{ fontSize: '10px', color: '#64748b' }}>
                                  ({f.annualOpening} + {f.carryOpening} chuyển)
                                </div>
                              )
                            )}
                          </div>
                        );
                      },
                    },
                    {
                      key: 'accrued',
                      header: `Tích lũy (Trong T${fundMonth})`,
                      width: 115,
                      align: 'center',
                      render: (f) => (
                        <span className="badge badge-success" style={{ fontSize: '12px', padding: '2px 8px', fontWeight: 700 }}>
                          +{f.accrued ?? 0}
                        </span>
                      ),
                    },
                    {
                      key: 'totalAnnual',
                      header: 'Tổng phép hưởng',
                      width: 110,
                      align: 'center',
                      render: (f) => {
                        const opening = f.annualOpening + (f.carryOpening || 0);
                        const totalAnnual = f.totalAnnualEarned ?? opening + (f.accrued ?? 0);
                        return <span style={{ fontWeight: 700, color: '#0369A1' }}>{totalAnnual}</span>;
                      },
                    },
                    {
                      key: 'monthUsed',
                      header: `Đã dùng trong T${fundMonth}`,
                      width: 125,
                      align: 'center',
                      render: (f) =>
                        f.monthUsed != null && f.monthUsed > 0 ? (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: '#FEF3C7',
                              color: '#B45309',
                              border: '1px solid #FCD34D',
                              fontWeight: 700,
                              fontSize: '12px',
                              padding: '2px 8px',
                            }}
                          >
                            {f.monthUsed} ngày
                          </span>
                        ) : (
                          <span style={{ color: '#94A3B8', fontSize: '12px' }}>0</span>
                        ),
                    },
                    {
                      key: 'totalUsed',
                      header: `Dùng lũy kế (T1-T${fundMonth})`,
                      width: 120,
                      align: 'center',
                      render: (f) => (
                        <span style={{ fontSize: '12px', color: '#e11d48', fontWeight: 700, fontFamily: 'monospace' }}>
                          -{f.totalUsed}
                        </span>
                      ),
                    },
                    {
                      key: 'available',
                      header: `Tồn phép (Tại T${fundMonth})`,
                      width: 135,
                      align: 'center',
                      render: (f) => {
                        const available = f.availableBalance ?? f.totalRemaining ?? 0;
                        const pending = f.pendingDays ?? 0;
                        const isExhausted = f.isExhausted ?? available <= 0;
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                            {isExhausted ? (
                              <span
                                className="badge"
                                style={{
                                  backgroundColor: '#FEE2E2',
                                  color: '#991B1B',
                                  border: '1px solid #F87171',
                                  fontSize: '12px',
                                  padding: '3px 8px',
                                  fontWeight: 700,
                                }}
                              >
                                ⚠️ Hết phép (0)
                              </span>
                            ) : (
                              <span className="badge badge-success" style={{ fontSize: '12px', padding: '3px 8px', fontWeight: 700 }}>
                                {available.toFixed(1)} ngày
                              </span>
                            )}
                            {pending > 0 && (
                              <span style={{ fontSize: '10.5px', color: '#B45309', fontWeight: 600 }}>
                                (Đang chờ duyệt: {pending.toFixed(1)})
                              </span>
                            )}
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
                      render: (f) => (
                        <TableActionButtons
                          extraActions={[
                            {
                              key: 'add-comp',
                              label: 'Cộng phép bù vào phép năm',
                              icon: <Plus size={14} />,
                              variant: 'success',
                              onClick: () => handleOpenCompGrantModal(f.employeeId),
                            },
                            {
                              key: 'ledger',
                              label: 'Xem sổ cái chi tiết',
                              icon: <History size={14} />,
                              variant: 'warning',
                              onClick: () => handleViewLedger(f),
                            },
                          ]}
                        />
                      ),
                    },
                  ]
                : [
                    {
                      key: 'code',
                      header: 'Mã NV',
                      width: 100,
                      nowrap: true,
                      render: (f) => <span style={{ fontWeight: 700, color: '#1e40af', fontFamily: 'monospace' }}>{f.employeeCode}</span>,
                    },
                    { key: 'fullName', header: 'Họ và tên', render: (f) => <span style={{ fontWeight: 600 }}>{f.fullName}</span> },
                    {
                      key: 'annualOpening',
                      header: 'Phép năm (Đầu kỳ)',
                      width: 105,
                      align: 'center',
                      render: (f) => <span style={{ fontWeight: 600 }}>{f.annualOpening}</span>,
                    },
                    {
                      key: 'accrued',
                      header: 'Tích lũy (+1/tháng)',
                      width: 115,
                      align: 'center',
                      render: (f) => (
                        <span className="badge badge-success" style={{ fontSize: '12px', padding: '2px 8px', fontWeight: 700 }}>
                          +{f.accrued ?? 0}
                        </span>
                      ),
                    },
                    {
                      key: 'totalAnnual',
                      header: 'Tổng phép năm',
                      width: 105,
                      align: 'center',
                      render: (f) => {
                        const opening = f.annualOpening + (f.carryOpening || 0);
                        const totalAnnual = f.totalAnnualEarned ?? opening + (f.accrued ?? 0);
                        return <span style={{ fontWeight: 700, color: '#0369A1' }}>{totalAnnual}</span>;
                      },
                    },
                    {
                      key: 'carry',
                      header: 'Phép chuyển',
                      width: 90,
                      align: 'center',
                      render: (f) => <span style={{ fontWeight: 600 }}>{f.carryOpening}</span>,
                    },
                    {
                      key: 'comp',
                      header: 'Nghỉ bù',
                      width: 90,
                      align: 'center',
                      render: (f) => <span style={{ fontWeight: 600 }}>{f.compOpening}</span>,
                    },
                    {
                      key: 'used',
                      header: 'Đã sử dụng cả năm',
                      width: 120,
                      align: 'center',
                      render: (f) => (
                        <span style={{ fontSize: '12px', color: '#e11d48', fontWeight: 700, fontFamily: 'monospace' }}>
                          -{f.totalUsed}
                        </span>
                      ),
                    },
                    {
                      key: 'available',
                      header: 'Khả dụng (Còn lại)',
                      width: 130,
                      align: 'center',
                      render: (f) => {
                        const available = f.availableBalance ?? f.totalRemaining ?? 0;
                        const pending = f.pendingDays ?? 0;
                        const isExhausted = f.isExhausted ?? available <= 0;
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                            {isExhausted ? (
                              <span
                                className="badge"
                                style={{
                                  backgroundColor: '#FEE2E2',
                                  color: '#991B1B',
                                  border: '1px solid #F87171',
                                  fontSize: '12px',
                                  padding: '3px 8px',
                                  fontWeight: 700,
                                }}
                              >
                                ⚠️ Hết phép (0)
                              </span>
                            ) : (
                              <span className="badge badge-success" style={{ fontSize: '12px', padding: '3px 8px', fontWeight: 700 }}>
                                {available.toFixed(1)} ngày
                              </span>
                            )}
                            {pending > 0 && (
                              <span style={{ fontSize: '10.5px', color: '#B45309', fontWeight: 600 }}>
                                (Đang chờ duyệt: {pending.toFixed(1)})
                              </span>
                            )}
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
                      render: (f) => (
                        <TableActionButtons
                          extraActions={[
                            {
                              key: 'add-comp',
                              label: 'Cộng phép bù vào phép năm',
                              icon: <Plus size={14} />,
                              variant: 'success',
                              onClick: () => handleOpenCompGrantModal(f.employeeId),
                            },
                            {
                              key: 'ledger',
                              label: 'Xem sổ cái chi tiết',
                              icon: <History size={14} />,
                              variant: 'warning',
                              onClick: () => handleViewLedger(f),
                            },
                          ]}
                        />
                      ),
                    },
                  ]) as DataTableColumn<LeaveFund>[]
            }
          />
        </div>
      )}

      {/* MODAL 1: ADD LEAVE REQUEST */}
      {showAddReqModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h2 className="card-title" style={{ margin: 0 }}>Thêm Đơn Nghỉ Phép</h2>
              <button
                type="button"
                onClick={() => {
                  setShowAddReqModal(false);
                  setReqFiles([]);
                }}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveRequest}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Nhân viên <span style={{ color: '#e11d48' }}>*</span>
                  </label>
                  <select
                    required
                    value={reqEmpId}
                    onChange={e => setReqEmpId(Number(e.target.value))}
                    className="form-control"
                  >
                    <option value="">-- Chọn nhân viên --</option>
                    {employees.map(e => (
                      <option key={e.id} value={e.id}>
                        {e.employeeCode} - {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Ngày nghỉ <span style={{ color: '#e11d48' }}>*</span>
                  </label>
                  <DateInput
                    required
                    value={reqDate}
                    onChange={val => setReqDate(val)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Mã nghỉ phép <span style={{ color: '#e11d48' }}>*</span>
                  </label>
                  <select
                    required
                    value={reqCode}
                    onChange={e => setReqCode(e.target.value)}
                    className="form-control"
                  >
                    {codes.map(c => (
                      <option key={c.id} value={c.code}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>Lý do nghỉ</label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Nghỉ việc riêng, ốm đau..."
                    value={reqReason}
                    onChange={e => setReqReason(e.target.value)}
                    className="form-control"
                  />
                </div>

                <div className="form-group">
                  <EvidenceUpload
                    files={reqFiles}
                    onChange={setReqFiles}
                    maxFiles={5}
                    label="Ảnh minh chứng (tùy chọn)"
                    subLabel="Kéo thả hoặc tải lên giấy khám bệnh, đơn viết tay... (tự động tối ưu WebP)"
                    disabled={savingReq}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddReqModal(false);
                    setReqFiles([]);
                  }}
                  className="btn btn-secondary"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingReq}
                  className="btn btn-primary"
                >
                  {savingReq ? 'Đang lưu...' : 'Lưu đơn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: IMPORT EXCEL */}
      {showImportModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Upload size={18} color="#2563eb" />
                <h2 className="card-title" style={{ margin: 0 }}>Import Đơn Nghỉ Phép từ Excel</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleImportExcel}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#475569',
                    backgroundColor: '#f8fafc',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    lineHeight: '1.6'
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '4px', color: '#1e293b' }}>
                    Quy chuẩn các cột file Excel:
                  </strong>
                  <div>• Cột 1: Mã nhân viên (ví dụ: SB001)</div>
                  <div>• Cột 2: Ngày nghỉ (YYYY-MM-DD hoặc DD/MM/YYYY)</div>
                  <div>• Cột 3: Mã phép (P, BL, RO, TS, ...)</div>
                  <div>• Cột 4: Lý do (tùy chọn)</div>
                </div>

                <div className="form-group">
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    required
                    onChange={e => setImportFile(e.target.files?.[0] || null)}
                    className="form-control"
                    style={{ padding: '6px' }}
                  />
                </div>

                {importResult && (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#16a34a', fontWeight: 600, fontSize: '13px' }}>
                      <CheckCircle2 size={16} />
                      <span>Đã nạp thành công {importResult.importedCount} đơn nghỉ phép.</span>
                    </div>
                    {importResult.errors.length > 0 && (
                      <div style={{ maxHeight: '100px', overflowY: 'auto', fontSize: '12px', color: '#e11d48' }}>
                        {importResult.errors.map((err, i) => (
                          <div key={i}>• {err}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="btn btn-secondary"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={importing || !importFile}
                  className="btn btn-primary"
                >
                  {importing ? 'Đang nạp...' : 'Tải lên & Xử lý'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EDIT LEAVE FUND */}
      {editingFund && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>Hiệu Chỉnh Quỹ Phép Năm {fundYear}</h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  {editingFund.employeeCode} - {editingFund.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingFund(null)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveFund}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Phép năm được hưởng đầu kỳ (Ngày)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={annualOpening}
                    onChange={e => setAnnualOpening(Number(e.target.value))}
                    className="form-control"
                    style={{ fontWeight: 600 }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Phép chuyển từ năm trước sang (Ngày)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={carryOpening}
                    onChange={e => setCarryOpening(Number(e.target.value))}
                    className="form-control"
                    style={{ fontWeight: 600 }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Nghỉ bù tồn đầu kỳ (Ngày)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={compOpening}
                    onChange={e => setCompOpening(Number(e.target.value))}
                    className="form-control"
                    style={{ fontWeight: 600 }}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setEditingFund(null)}
                  className="btn btn-secondary"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingFund}
                  className="btn btn-primary"
                >
                  {savingFund ? 'Đang lưu...' : 'Lưu quỹ phép'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: LEDGER DRILL-DOWN */}
      {viewingLedgerEmp && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '680px', maxHeight: '85vh' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <History size={20} color="#d97706" />
                <div>
                  <h2 className="card-title" style={{ margin: 0, fontSize: '15px' }}>
                    Sổ Cái Phép Năm {fundYear}: {viewingLedgerEmp.code} - {viewingLedgerEmp.name}
                  </h2>
                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                    Chi tiết các giao dịch khấu trừ quỹ phép tự động trong các kỳ công
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingLedgerEmp(null)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: '16px' }}>
              {loadingLedger ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                  <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 8px auto', display: 'block', color: '#2563eb' }} />
                  Đang tải sổ cái...
                </div>
              ) : (
                <DataTable<LeaveLedgerItem>
                  flat
                  compact
                  data={ledgerItems}
                  emptyMessage={`Chưa có giao dịch khấu trừ nào được ghi nhận trong năm ${fundYear}.`}
                  rowKey={(item) => item.id}
                  defaultPageSize={10}
                  itemLabel="giao dịch"
                  columns={[
                    {
                      key: 'date',
                      header: 'Ngày',
                      width: 100,
                      nowrap: true,
                      render: (item) => <span style={{ fontWeight: 600, color: '#334155' }}>{formatDateVN(item.date)}</span>,
                    },
                    {
                      key: 'fund',
                      header: 'Loại Quỹ',
                      width: 120,
                      nowrap: true,
                      render: (item) => (
                        <span
                          className={`badge ${
                            item.code === 'ANNUAL_RESET'
                              ? item.amount < 0
                                ? 'badge-warning'
                                : 'badge-neutral'
                              : item.code === 'COMP_ADD'
                              ? 'badge-success'
                              : item.amount > 0
                              ? 'badge-success'
                              : item.fund === 'ANNUAL'
                              ? 'badge-primary'
                              : item.fund === 'CARRY'
                              ? 'badge-warning'
                              : 'badge-neutral'
                          }`}
                        >
                          {item.code === 'ANNUAL_RESET'
                            ? '🔄 Reset phép năm'
                            : item.code === 'COMP_ADD'
                            ? '+ Phép bù'
                            : item.amount > 0
                            ? '★ Tích lũy (+1)'
                            : item.fund === 'ANNUAL'
                            ? 'Phép năm'
                            : item.fund === 'CARRY'
                            ? 'Phép chuyển'
                            : 'Nghỉ bù'}
                        </span>
                      ),
                    },
                    {
                      key: 'amount',
                      header: 'Số lượng',
                      width: 90,
                      align: 'right',
                      render: (item) => (
                        <span
                          style={{
                            fontWeight: 700,
                            fontFamily: 'monospace',
                            color: item.amount < 0 ? '#e11d48' : item.amount > 0 ? '#16a34a' : '#64748b',
                          }}
                        >
                          {item.amount > 0 ? `+${item.amount}` : item.amount}
                        </span>
                      ),
                    },
                    {
                      key: 'balanceAfter',
                      header: 'Dư sau trừ',
                      width: 100,
                      align: 'right',
                      render: (item) => <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{item.balanceAfter}</span>,
                    },
                    {
                      key: 'reason',
                      header: 'Lý do',
                      render: (item) => (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <span style={{ fontSize: '12px', color: '#475569' }}>
                            {item.note || item.reason || (item.code === 'ACCRUAL' ? 'Cộng 1 ngày phép năm do làm việc đủ >= 14 ngày công' : '-')}
                          </span>
                          {item.code === 'COMP_ADD' && !item.periodId && item.amount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCompGrantEntry(item)}
                              title="Xóa giao dịch cộng phép bù này"
                              className="btn btn-sm btn-secondary"
                              style={{ padding: '2px 6px', color: '#dc2626', flexShrink: 0 }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      ),
                    },
                  ] as DataTableColumn<LeaveLedgerItem>[]}
                />
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setViewingLedgerEmp(null)}
                className="btn btn-secondary"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: CỘNG PHÉP BÙ VÀO PHÉP NĂM */}
      {showCompGrantModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comp-grant-modal-title"
          onClick={() => !savingCompGrant && setShowCompGrantModal(false)}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '560px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 id="comp-grant-modal-title" className="card-title" style={{ margin: 0 }}>
                  Cộng Phép Bù Vào Quỹ Phép Năm
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Ghi nhận ngày nghỉ bù từ sự kiện làm ngoài giờ trực tiếp vào sổ phép năm (không cần chỉnh sửa Cài đặt ngày phép)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompGrantModal(false)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
                aria-label="Đóng hộp thoại cộng phép bù"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveCompGrant} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px', overflowY: 'auto' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label htmlFor="comp-grant-date" className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Ngày diễn ra sự kiện <span style={{ color: '#e11d48' }}>*</span>
                    </label>
                    <DateInput
                      id="comp-grant-date"
                      value={compGrantDate}
                      onChange={setCompGrantDate}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="comp-grant-days" className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Số ngày phép cộng thêm <span style={{ color: '#e11d48' }}>*</span>
                    </label>
                    <input
                      id="comp-grant-days"
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="30"
                      required
                      value={compGrantDays}
                      onChange={(e) => setCompGrantDays(Number(e.target.value))}
                      className="form-control"
                      style={{ fontWeight: 700 }}
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {[0.5, 1, 1.5, 2].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCompGrantDays(preset)}
                          className={`btn btn-sm ${compGrantDays === preset ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '2px 8px', fontSize: '11.5px', fontWeight: 700 }}
                        >
                          +{preset} ngày
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="comp-grant-reason" className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Sự kiện / Lý do làm ngoài giờ <span style={{ color: '#e11d48' }}>*</span>
                  </label>
                  <input
                    id="comp-grant-reason"
                    type="text"
                    required
                    maxLength={200}
                    placeholder="VD: Hỗ trợ sự kiện Ngày hội Toán trí tuệ cuối tuần..."
                    value={compGrantReason}
                    onChange={(e) => setCompGrantReason(e.target.value)}
                    className="form-control"
                  />
                </div>

                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label htmlFor="comp-grant-emp-search" className="form-label" style={{ fontWeight: 600, fontSize: '13px', margin: 0 }}>
                      Chọn nhân viên được cộng phép ({compGrantEmpIds.length} đã chọn) <span style={{ color: '#e11d48' }}>*</span>
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setCompGrantEmpIds(employees.map((e) => e.id))}
                        style={{ background: 'none', border: 'none', color: '#0056B3', fontSize: '12px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                      >
                        Chọn tất cả
                      </button>
                      {compGrantEmpIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCompGrantEmpIds([])}
                          style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                        >
                          Bỏ chọn
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="comp-grant-emp-search"
                    type="search"
                    placeholder="Tìm nhanh mã hoặc tên nhân viên..."
                    value={compGrantSearch}
                    onChange={(e) => setCompGrantSearch(e.target.value)}
                    className="form-control form-control-sm"
                    style={{ marginBottom: '8px' }}
                  />
                  <div
                    style={{
                      maxHeight: '190px',
                      overflowY: 'auto',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '6px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      backgroundColor: '#f8fafc'
                    }}
                  >
                    {employees
                      .filter((emp) => {
                        const q = compGrantSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          emp.employeeCode.toLowerCase().includes(q) ||
                          emp.fullName.toLowerCase().includes(q)
                        );
                      })
                      .map((emp) => {
                        const checked = compGrantEmpIds.includes(emp.id);
                        return (
                          <label
                            key={emp.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '6px 8px',
                              borderRadius: '6px',
                              backgroundColor: checked ? '#eff6ff' : '#ffffff',
                              border: checked ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                              cursor: 'pointer',
                              fontSize: '13px',
                              margin: 0
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCompGrantEmp(emp.id)}
                            />
                            <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#1e40af' }}>{emp.employeeCode}</span>
                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{emp.fullName}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setShowCompGrantModal(false)}
                  className="btn btn-secondary"
                  disabled={savingCompGrant}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingCompGrant || compGrantEmpIds.length === 0}
                  className="btn btn-primary"
                >
                  {savingCompGrant ? 'Đang cộng phép...' : `Cộng +${compGrantDays} ngày phép bù`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: XÁC NHẬN RESET PHÉP NĂM (SAU HẾT THÁNG 3 - CHỈ 1 LẦN / NĂM) */}
      {showAnnualResetModal && annualResetStatus && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="annual-reset-modal-title"
          onClick={() => !executingAnnualReset && setShowAnnualResetModal(false)}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '640px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 id="annual-reset-modal-title" className="card-title" style={{ margin: 0, color: '#991B1B' }}>
                  Xác Nhận Reset Phép Năm {fundYear} (Sau Hết Tháng 3)
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Quy định: Nhân viên còn &gt; 3.0 ngày phép sẽ được đưa về 3.0 ngày; nhân viên ≤ 3.0 ngày được giữ nguyên.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAnnualResetModal(false)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
                aria-label="Đóng hộp thoại Reset phép năm"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleExecuteAnnualReset} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px', overflowY: 'auto' }}>
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    color: '#991B1B',
                    fontSize: '12.5px',
                    fontWeight: 600
                  }}
                >
                  ⚠️ Lưu ý quan trọng: Nút Reset phép năm chỉ được thực hiện <strong>DUY NHẤT 1 LẦN</strong> cho năm{' '}
                  <strong>{fundYear}</strong> và không thể hoàn tác. Toàn bộ kết quả sẽ được lưu vào{' '}
                  <strong>Lịch sử khấu trừ ngày nghỉ phép</strong> của từng nhân viên.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', textAlign: 'center' }}>
                  <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: '#FEF2F2', border: '1px solid #FECACA' }}>
                    <div style={{ fontSize: '11.5px', color: '#991B1B', fontWeight: 600 }}>Cắt về 3.0 phép</div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#B91C1C', marginTop: '2px' }}>
                      {annualResetStatus.previewAffectedCount} NV
                    </div>
                  </div>
                  <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0' }}>
                    <div style={{ fontSize: '11.5px', color: '#166534', fontWeight: 600 }}>Giữ nguyên (≤ 3.0)</div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#15803D', marginTop: '2px' }}>
                      {annualResetStatus.previewUnchangedCount} NV
                    </div>
                  </div>
                  <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A' }}>
                    <div style={{ fontSize: '11.5px', color: '#92400E', fontWeight: 600 }}>Tổng ngày khấu trừ</div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#B45309', marginTop: '2px' }}>
                      -{annualResetStatus.previewTotalDeductedDays} ngày
                    </div>
                  </div>
                </div>

                {annualResetStatus.previewItems.length > 0 ? (
                  <div>
                    <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
                      Danh sách nhân viên sẽ được điều chỉnh về 3.0 ngày phép ({annualResetStatus.previewItems.length} nhân sự):
                    </div>
                    <div style={{ maxHeight: '210px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                      <table className="table" style={{ width: '100%', margin: 0, fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f8fafc' }}>
                            <th style={{ padding: '8px 10px', textAlign: 'left' }}>Nhân viên</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Tồn hiện tại</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Khấu trừ</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Còn sau Reset</th>
                          </tr>
                        </thead>
                        <tbody>
                          {annualResetStatus.previewItems.map((item) => (
                            <tr key={item.employeeId} style={{ borderTop: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '7px 10px' }}>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#1e40af', marginRight: '6px' }}>
                                  {item.employeeCode}
                                </span>
                                <span style={{ fontWeight: 600 }}>{item.fullName}</span>
                              </td>
                              <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                                {item.currentBalance}
                              </td>
                              <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#dc2626' }}>
                                -{item.deductedDays}
                              </td>
                              <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#16a34a' }}>
                                {item.afterResetBalance}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '12.5px', color: '#475569' }}>
                    Hiện không có nhân viên nào vượt quá 3.0 ngày phép. Khi xác nhận, hệ thống vẫn ghi nhận lịch sử Reset năm {fundYear} và khóa nút Reset cho năm này.
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="annual-reset-note" className="form-label" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Ghi chú (tùy chọn)
                  </label>
                  <input
                    id="annual-reset-note"
                    type="text"
                    maxLength={300}
                    placeholder="VD: Chốt giới hạn phép tồn sau hết Quý 1 theo quy chế công ty..."
                    value={annualResetNote}
                    onChange={(e) => setAnnualResetNote(e.target.value)}
                    className="form-control"
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setShowAnnualResetModal(false)}
                  className="btn btn-secondary"
                  disabled={executingAnnualReset}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={executingAnnualReset || !annualResetStatus.canReset}
                  className="btn"
                  style={{
                    backgroundColor: '#DC2626',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    border: 'none'
                  }}
                >
                  {executingAnnualReset ? 'Đang Reset phép năm...' : `Xác nhận Reset phép năm ${fundYear}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: XÁC NHẬN PHÊ DUYỆT HOẶC TỪ CHỐI ĐƠN (POPUP MODAL) */}
      {selectedRequestForDecision && decisionAction && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1050 }}
          onClick={() => {
            setSelectedRequestForDecision(null);
            setDecisionAction(null);
          }}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '520px', borderRadius: '14px', border: '1px solid #E2E8F0', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="modal-header"
              style={{
                backgroundColor: decisionAction === 'APPROVE' ? '#F0FDF4' : '#FEF2F2',
                borderBottom: `1px solid ${decisionAction === 'APPROVE' ? '#BBF7D0' : '#FECACA'}`,
                padding: '16px 20px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {decisionAction === 'APPROVE' ? (
                  <div style={{ width: 36, height: 36, borderRadius: '50%', backgroundColor: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CheckCircle2 size={22} color="#16A34A" />
                  </div>
                ) : (
                  <div style={{ width: 36, height: 36, borderRadius: '50%', backgroundColor: '#FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <XCircle size={22} color="#DC2626" />
                  </div>
                )}
                <div>
                  <h3
                    className="modal-title"
                    style={{
                      color: decisionAction === 'APPROVE' ? '#166534' : '#991B1B',
                      fontSize: '16px',
                      fontWeight: 800,
                      margin: 0
                    }}
                  >
                    {decisionAction === 'APPROVE' ? 'Xác Nhận Phê Duyệt Đơn Nghỉ Phép' : 'Từ Chối Đơn Nghỉ Phép'}
                  </h3>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                    Mã đơn: #{selectedRequestForDecision.requestId} • {selectedRequestForDecision.fullName || selectedRequestForDecision.employeeCode}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRequestForDecision(null);
                  setDecisionAction(null);
                }}
                className="btn-close"
                title="Đóng (ESC)"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  fontSize: '13px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontSize: '12px' }}>Nhân viên:</span>
                  <strong style={{ color: '#0F172A', fontSize: '13px' }}>
                    {selectedRequestForDecision.fullName || selectedRequestForDecision.employeeCode}{' '}
                    <span style={{ color: '#0056B3', fontFamily: 'monospace' }}>({selectedRequestForDecision.employeeCode})</span>
                  </strong>
                </div>

                {selectedRequestForDecision.departmentName && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#64748B', fontSize: '12px' }}>Phòng ban:</span>
                    <span style={{ color: '#334155', fontWeight: 600 }}>{selectedRequestForDecision.departmentName}</span>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B', fontSize: '12px' }}>Thời gian xin nghỉ:</span>
                  <span style={{ fontWeight: 700, color: '#0056B3' }}>
                    {formatDateRangeVN(selectedRequestForDecision.fromDate, selectedRequestForDecision.toDate)}
                    <span style={{ color: '#16A34A', marginLeft: '6px' }}>({selectedRequestForDecision.daysRequested} ngày)</span>
                  </span>
                </div>

                {selectedRequestForDecision.dayPart && selectedRequestForDecision.dayPart !== 'FULL' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#64748B', fontSize: '12px' }}>Buổi nghỉ:</span>
                    <span style={{ color: '#D97706', fontWeight: 700 }}>
                      {selectedRequestForDecision.dayPart === 'MORNING' ? 'Buổi sáng' : 'Buổi chiều'}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                  <span style={{ color: '#64748B', fontSize: '12px', whiteSpace: 'nowrap' }}>Lý do xin nghỉ:</span>
                  <span style={{ color: '#334155', fontStyle: 'italic', textAlign: 'right' }}>
                    "{selectedRequestForDecision.reason || 'Không ghi chú'}"
                  </span>
                </div>

                {selectedRequestForDecision.attachmentCount > 0 && (
                  <div
                    style={{
                      marginTop: '4px',
                      paddingTop: '10px',
                      borderTop: '1px dashed #CBD5E1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <span style={{ color: '#1D4ED8', fontWeight: 700, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Paperclip size={14} /> Có {selectedRequestForDecision.attachmentCount} ảnh minh chứng đính kèm
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenEvidence(selectedRequestForDecision)}
                      style={{
                        backgroundColor: '#EFF6FF',
                        color: '#1D4ED8',
                        border: '1px solid #BFDBFE',
                        borderRadius: '6px',
                        padding: '4px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Eye size={12} /> Xem ảnh minh chứng
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px', display: 'block' }}>
                  Ghi chú phản hồi của HCNS:
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={decisionNote}
                  onChange={e => setDecisionNote(e.target.value)}
                  placeholder={decisionAction === 'APPROVE' ? 'Ghi chú duyệt (mặc định: Đã duyệt)...' : 'Nhập lý do từ chối để nhân viên nắm rõ...'}
                  style={{
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    padding: '8px 12px',
                    fontSize: '13px',
                    width: '100%',
                    resize: 'vertical'
                  }}
                />
              </div>
            </div>

            <div
              className="modal-footer"
              style={{
                backgroundColor: '#F8FAFC',
                borderTop: '1px solid #E2E8F0',
                padding: '14px 20px',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedRequestForDecision(null);
                  setDecisionAction(null);
                }}
                disabled={processingDecision}
                className="btn btn-secondary"
                style={{ padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px' }}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDecision}
                disabled={processingDecision}
                style={{
                  backgroundColor: decisionAction === 'APPROVE' ? '#16A34A' : '#DC2626',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 20px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: processingDecision ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}
              >
                {processingDecision ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : decisionAction === 'APPROVE' ? (
                  <Check size={14} />
                ) : (
                  <X size={14} />
                )}
                <span>
                  {processingDecision
                    ? 'Đang xử lý...'
                    : decisionAction === 'APPROVE'
                      ? 'Xác nhận Phê Duyệt'
                      : 'Xác nhận Từ Chối'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: XEM ẢNH MINH CHỨNG (POPUP MODAL) */}
      {viewingEvidenceReq && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={() => setViewingEvidenceReq(null)}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '680px', borderRadius: '14px', border: '1px solid #E2E8F0', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="modal-header"
              style={{
                backgroundColor: '#F8FAFC',
                borderBottom: '1px solid #E2E8F0',
                padding: '16px 20px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', backgroundColor: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Paperclip size={18} color="#0056B3" />
                </div>
                <div>
                  <h3 className="modal-title" style={{ fontSize: '15px', fontWeight: 800, color: '#1E293B', margin: 0 }}>
                    Ảnh Minh Chứng Nghỉ Phép
                  </h3>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                    {viewingEvidenceReq.fullName || viewingEvidenceReq.employeeCode} ({viewingEvidenceReq.employeeCode}) • Ngày nghỉ: {formatDateRangeVN(viewingEvidenceReq.fromDate, viewingEvidenceReq.toDate)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingEvidenceReq(null)}
                className="btn-close"
                title="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: '20px', maxHeight: '72vh', overflowY: 'auto' }}>
              <div
                style={{
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  fontSize: '12px',
                  color: '#1E40AF',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <Eye size={15} />
                <span>Nhấp trực tiếp vào hình ảnh hoặc nút <strong>Phóng to</strong> để xem chi tiết ảnh ở chế độ toàn màn hình.</span>
              </div>

              {loadingEvidence ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748B' }}>
                  <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 8px auto', display: 'block', color: '#0056B3' }} />
                  Đang tải hình ảnh minh chứng WebP...
                </div>
              ) : evidenceAttachments.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#94A3B8' }}>
                  Không tìm thấy hình ảnh minh chứng nào cho đơn này.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {evidenceAttachments.map((att, idx) => (
                    <div
                      key={att.id}
                      style={{
                        border: '1px solid #E2E8F0',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        backgroundColor: '#F8FAFC',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                      }}
                    >
                      <div
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: '#F1F5F9',
                          borderBottom: '1px solid #E2E8F0',
                          fontSize: '12px'
                        }}
                      >
                        <span style={{ fontWeight: 700, color: '#334155' }}>
                          Ảnh #{idx + 1}: {att.name}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <button
                            type="button"
                            onClick={() => setLightboxImage({ url: att.url, name: att.name })}
                            style={{
                              backgroundColor: '#EFF6FF',
                              color: '#0056B3',
                              border: '1px solid #BFDBFE',
                              padding: '4px 10px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                            title="Xem ảnh phóng to toàn màn hình"
                          >
                            <Eye size={12} /> Phóng to
                          </button>
                          <a
                            href={att.url}
                            download={att.name}
                            style={{
                              color: '#475569',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              textDecoration: 'none',
                              fontSize: '11px',
                              fontWeight: 600
                            }}
                            title="Tải ảnh gốc về máy"
                          >
                            <Download size={12} /> Tải về
                          </a>
                        </div>
                      </div>
                      <div
                        style={{
                          padding: '14px',
                          textAlign: 'center',
                          cursor: 'zoom-in',
                          backgroundColor: '#FFFFFF'
                        }}
                        onClick={() => setLightboxImage({ url: att.url, name: att.name })}
                        title="Bấm để xem ảnh phóng to"
                      >
                        <img
                          src={att.url}
                          alt={att.name}
                          style={{
                            maxWidth: '100%',
                            maxHeight: '380px',
                            objectFit: 'contain',
                            borderRadius: '8px',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                            transition: 'transform 0.15s ease'
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.02)'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              className="modal-footer"
              style={{
                backgroundColor: '#F8FAFC',
                borderTop: '1px solid #E2E8F0',
                padding: '14px 20px',
                display: 'flex',
                justifyContent: 'flex-end'
              }}
            >
              <button
                type="button"
                onClick={() => setViewingEvidenceReq(null)}
                className="btn btn-secondary"
                style={{ padding: '8px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '8px' }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: XEM ẢNH PHÓNG TO (LIGHTBOX POPUP MODAL TOÀN MÀN HÌNH) */}
      {lightboxImage && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 1200,
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(5px)',
            padding: '20px'
          }}
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="modal-content"
            style={{
              maxWidth: '92vw',
              maxHeight: '94vh',
              backgroundColor: '#0F172A',
              color: '#FFF',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              borderRadius: '14px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Lightbox */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 20px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                backgroundColor: '#1E293B'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Eye size={18} color="#60A5FA" />
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: '14px',
                    color: '#F8FAFC',
                    maxWidth: '60vw',
                    textOverflow: 'ellipsis',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {lightboxImage.name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <a
                  href={lightboxImage.url}
                  download={lightboxImage.name}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    backgroundColor: '#0284C7',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    textDecoration: 'none',
                    cursor: 'pointer'
                  }}
                  title="Tải ảnh về máy"
                >
                  <Download size={14} /> Tải ảnh
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    border: 'none',
                    borderRadius: '6px',
                    color: '#F8FAFC',
                    width: '32px',
                    height: '32px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                  title="Đóng (ESC)"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body Lightbox */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
                overflow: 'auto',
                backgroundColor: '#020617'
              }}
            >
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                style={{
                  maxWidth: '100%',
                  maxHeight: '80vh',
                  objectFit: 'contain',
                  borderRadius: '8px',
                  boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
