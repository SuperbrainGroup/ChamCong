import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { OffboardingRequest, OffboardingChecklist, Employee } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import {
  OffboardingChecklistSection,
  STANDARD_OFFBOARDING_CATEGORIES,
  getOffboardingCategoryMeta
} from '../../components/offboarding/OffboardingChecklistSection';
import { CompanyTemplateModal } from '../../components/offboarding/CompanyTemplateModal';
import {
  UserX,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Lock,
  Plus,
  ShieldCheck,
  UserCheck,
  Search,
  CheckSquare,
  RefreshCw,
  Settings2,
  Paperclip,
  Save,
  X
} from 'lucide-react';

interface OffboardingTrackerViewProps {
  onBack?: () => void;
}

const offboardingApiError = (error: any, fallback: string) => {
  const data = error.response?.data;
  const assets = Array.isArray(data?.assets)
    ? data.assets.map((asset: { assetCode?: string; assetName?: string }) => `- ${asset.assetCode || ''} ${asset.assetName || ''}`.trim())
    : [];
  return assets.length ? `${data?.message || fallback}\n${assets.join('\n')}` : data?.message || fallback;
};

export const OffboardingTrackerView: React.FC<OffboardingTrackerViewProps> = () => {
  const { selectedCompany, user } = useAuth();
  const isDirector = user?.role === 'Director' || user?.role === 'Admin';
  const toast = useToast();

  const [requests, setRequests] = useState<OffboardingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Modal Cấu hình Checklist Công ty
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  // Modal Khởi tạo Offboarding
  const [showInitModal, setShowInitModal] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<number>(0);
  const [resignType, setResignType] = useState<'VOLUNTARY' | 'TERMINATED' | 'CONTRACT_EXPIRED'>('VOLUNTARY');
  const [expectedDate, setExpectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [handoverEmpId, setHandoverEmpId] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [savingInit, setSavingInit] = useState(false);

  // Modal Chi tiết Checklist
  const [selectedReqId, setSelectedReqId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    viewerRole: 'HR' | 'DIRECTOR';
    request: OffboardingRequest;
    employee: any;
    handoverEmployee: any;
    director: any;
    checklists: OffboardingChecklist[];
    totalItems: number;
    confirmedItems: number;
    handoverConfirmedItems: number;
    missingRequiredFilesCount: number;
    isReadyForDirector: boolean;
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [approvingDirector, setApprovingDirector] = useState(false);

  // Chỉnh sửa người nhận bàn giao trực tiếp trên hồ sơ
  const [editingHandoverId, setEditingHandoverId] = useState<number>(0);
  const [savingHandoverEmp, setSavingHandoverEmp] = useState(false);

  // Thêm / Sửa mục checklist trực tiếp trên hồ sơ
  const [showItemForm, setShowItemForm] = useState(false);
  const [editingChecklistItem, setEditingChecklistItem] = useState<OffboardingChecklist | null>(null);
  const [itemFormCat, setItemFormCat] = useState<string>('DIGITAL_DATA');
  const [itemFormCustomLabel, setItemFormCustomLabel] = useState<string>('');
  const [itemFormName, setItemFormName] = useState('');
  const [itemFormDesc, setItemFormDesc] = useState('');
  const [itemFormReqAttach, setItemFormReqAttach] = useState(false);
  const [itemFormReqHandover, setItemFormReqHandover] = useState(true);
  const [savingItemForm, setSavingItemForm] = useState(false);

  const fetchEmployees = async () => {
    if (!selectedCompany) return;
    try {
      const res = await api.get<Employee[]>(`/companies/${selectedCompany.id}/employees`);
      setEmployees(res.data);
      if (res.data.length > 0 && selectedEmpId === 0) {
        setSelectedEmpId(res.data[0].id);
      }
    } catch { }
  };

  const fetchRequests = async () => {
    if (!selectedCompany) return;
    setLoading(true);
    try {
      const res = await api.get<OffboardingRequest[]>(`/hrm/offboarding?companyId=${selectedCompany.id}`);
      setRequests(res.data);
    } catch {
      toast.error('Lỗi khi tải danh sách hồ sơ nghỉ việc.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDetail = async (id: number) => {
    setLoadingDetail(true);
    try {
      const res = await api.get<any>(`/hrm/offboarding/${id}`);
      setDetailData(res.data);
      setSelectedReqId(id);
      setEditingHandoverId(res.data?.request?.handoverToEmployeeId || 0);
    } catch {
      toast.error('Không thể tải chi tiết checklist bàn giao.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedCompany) {
      fetchEmployees();
      fetchRequests();
    }
  }, [selectedCompany?.id]);

  const handleInitOffboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmpId) return;
    setSavingInit(true);
    try {
      const res = await api.post<any>('/hrm/offboarding', {
        employeeId: selectedEmpId,
        resignType,
        expectedLastWorkingDate: expectedDate,
        handoverToEmployeeId: handoverEmpId > 0 ? handoverEmpId : null,
        reason: reason.trim() || null
      });
      toast.success('Đã khởi tạo quy trình bàn giao từ mẫu checklist công ty!');
      setShowInitModal(false);
      setReason('');
      fetchRequests();
      fetchDetail(res.data.requestId);
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Lỗi khi khởi tạo nghỉ việc.'));
    } finally {
      setSavingInit(false);
    }
  };

  const handleToggleChecklist = async (item: OffboardingChecklist) => {
    try {
      await api.put(`/hrm/offboarding/checklists/${item.id}`, {
        isConfirmed: !item.isConfirmed,
        note: item.note
      });
      if (selectedReqId) {
        fetchDetail(selectedReqId);
      }
      fetchRequests();
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Lỗi khi cập nhật mục bàn giao.'));
    }
  };

  const handleSaveHandoverEmployee = async () => {
    if (!selectedReqId) return;
    setSavingHandoverEmp(true);
    try {
      await api.put(`/hrm/offboarding/${selectedReqId}/handover-employee`, {
        handoverToEmployeeId: editingHandoverId > 0 ? editingHandoverId : null
      });
      toast.success('Đã cập nhật người tiếp nhận bàn giao và đồng bộ quyền xem Task.');
      fetchDetail(selectedReqId);
      fetchRequests();
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Không thể cập nhật người tiếp nhận.'));
    } finally {
      setSavingHandoverEmp(false);
    }
  };

  const openAddItemForm = () => {
    setEditingChecklistItem(null);
    setItemFormCat('DIGITAL_DATA');
    setItemFormCustomLabel('');
    setItemFormName('');
    setItemFormDesc('');
    setItemFormReqAttach(false);
    setItemFormReqHandover(true);
    setShowItemForm(true);
  };

  const openEditItemForm = (item: OffboardingChecklist) => {
    const isStd = (STANDARD_OFFBOARDING_CATEGORIES as readonly string[]).includes(item.category);
    setEditingChecklistItem(item);
    setItemFormCat(isStd ? item.category : 'CUSTOM');
    setItemFormCustomLabel(item.categoryLabel || '');
    setItemFormName(item.itemName);
    setItemFormDesc(item.description || '');
    setItemFormReqAttach(Boolean(item.requireAttachment));
    setItemFormReqHandover(Boolean(item.requireHandoverConfirm));
    setShowItemForm(true);
  };

  const handleSaveCaseItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReqId || !itemFormName.trim()) {
      toast.error('Vui lòng nhập nội dung mục bàn giao.');
      return;
    }
    setSavingItemForm(true);
    try {
      const payload = {
        category: itemFormCat === 'CUSTOM' ? `CUSTOM_${Date.now()}` : itemFormCat,
        categoryLabel: itemFormCat === 'CUSTOM' ? (itemFormCustomLabel.trim() || 'Mục bổ sung') : null,
        itemName: itemFormName.trim(),
        description: itemFormDesc.trim() || null,
        requireAttachment: itemFormReqAttach,
        requireHandoverConfirm: itemFormReqHandover
      };

      if (editingChecklistItem) {
        await api.put(`/hrm/offboarding/checklists/${editingChecklistItem.id}/meta`, payload);
        toast.success('Đã cập nhật mục bàn giao.');
      } else {
        await api.post(`/hrm/offboarding/${selectedReqId}/checklists`, payload);
        toast.success('Đã thêm mục bàn giao mới vào hồ sơ.');
      }
      setShowItemForm(false);
      fetchDetail(selectedReqId);
      fetchRequests();
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Lỗi khi lưu mục bàn giao.'));
    } finally {
      setSavingItemForm(false);
    }
  };

  const handleDeleteCaseItem = async (item: OffboardingChecklist) => {
    const ok = await toast.confirm({
      title: 'Xóa mục bàn giao',
      message: `Bạn có chắc chắn muốn xóa mục "${item.itemName}" khỏi hồ sơ này?`,
      confirmText: 'Xóa mục',
      type: 'danger'
    });
    if (!ok || !selectedReqId) return;

    try {
      await api.delete(`/hrm/offboarding/checklists/${item.id}`);
      toast.success('Đã xóa mục bàn giao.');
      fetchDetail(selectedReqId);
      fetchRequests();
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Không thể xóa mục bàn giao.'));
    }
  };

  const handleDirectorApprove = async () => {
    if (!selectedReqId) return;
    const ok = await toast.confirm({
      title: 'XÁC NHẬN CHỐT DUYỆT BỞI BAN GIÁM ĐỐC',
      message: 'Hành động này sẽ: (1) Khóa vĩnh viễn tài khoản đăng nhập của nhân viên, (2) Đánh dấu nghỉ việc (RESIGNED), (3) Chuyển chủ trì các Task đang mở sang Người nhận bàn giao, (4) Ghi nhận RESIGNATION & Đề xuất Báo giảm BHXH. Bạn có chắc chắn muốn phê duyệt?',
      confirmText: 'Phê duyệt & Khóa Hệ Thống',
      type: 'danger'
    });
    if (!ok) return;

    setApprovingDirector(true);
    try {
      const res = await api.post<any>(`/hrm/offboarding/${selectedReqId}/director-approve`);
      toast.success(res.data.message || 'Ban Giám Đốc đã phê duyệt hoàn tất nghỉ việc!');
      setSelectedReqId(null);
      setDetailData(null);
      fetchRequests();
    } catch (err: any) {
      toast.error(offboardingApiError(err, 'Lỗi khi phê duyệt.'));
    } finally {
      setApprovingDirector(false);
    }
  };

  const filtered = requests.filter(r => {
    const kw = search.toLowerCase();
    const matchKw = (r.employeeName || '').toLowerCase().includes(kw) ||
      (r.employeeCode || '').toLowerCase().includes(kw);
    if (!matchKw) return false;

    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    return true;
  });

  const inProgressCount = requests.filter(r => r.status === 'IN_PROGRESS').length;
  const readyCount = requests.filter(r => r.status === 'READY_FOR_DIRECTOR').length;
  const completedCount = requests.filter(r => r.status === 'COMPLETED').length;

  const getResignTypeBadge = (type: string) => {
    switch (type) {
      case 'VOLUNTARY':
        return <span className="badge badge-primary">Nghỉ tự nguyện</span>;
      case 'TERMINATED':
        return <span className="badge badge-danger">Chấm dứt HĐ / Sa thải</span>;
      case 'CONTRACT_EXPIRED':
        return <span className="badge badge-warning">Hết hạn hợp đồng</span>;
      default:
        return <span className="badge badge-neutral">{type}</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'READY_FOR_DIRECTOR':
        return <span className="badge badge-warning">Chờ Giám Đốc Duyệt</span>;
      case 'COMPLETED':
        return <span className="badge badge-success">Đã Hoàn Tất</span>;
      case 'IN_PROGRESS':
        return <span className="badge badge-primary">Đang Bàn Giao</span>;
      case 'CANCELLED':
        return <span className="badge badge-neutral">Đã Hủy</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  if (!selectedCompany) {
    return (
      <div className="p-10 text-center text-slate-500 text-sm">
        Vui lòng chọn một Hội sở làm việc trên thanh Navbar để quản lý Quy trình Bàn giao & Nghỉ việc.
      </div>
    );
  }

  return (
    <div className="admin-page-shell space-y-6 animate-in fade-in duration-200">
      {/* 1. TOP HEADER */}
      <PageHeader
        className="admin-page-header"
        icon={UserX}
        title="Quy Trình Bàn Giao & Nghỉ Việc"
        subtitle="Tùy biến checklist bàn giao theo từng công ty, đính kèm tài liệu & tiếp nhận kế thừa."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              onClick={() => setShowTemplateModal(true)}
            >
              <Settings2 size={15} />
              <span>Cấu hình Checklist Công ty</span>
            </button>
            <button
              className="btn btn-primary btn-sm flex items-center gap-1.5"
              onClick={() => setShowInitModal(true)}
            >
              <Plus size={15} />
              <span>Khởi tạo hồ sơ nghỉ việc</span>
            </button>
            <button
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              onClick={fetchRequests}
              title="Làm mới danh sách"
            >
              <RefreshCw size={14} />
              <span>Làm mới</span>
            </button>
          </div>
        }
      />

      {/* 2. 4 STAT CARDS TỔNG QUAN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4 mt-4">
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Tổng Hồ Sơ Nghỉ Việc</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{requests.length}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">hồ sơ</span>
            </div>
            <div className="text-[11px] text-[#0056B3] mt-0.5 font-semibold">{selectedCompany.name}</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <UserX className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>

        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">Đã Hoàn Tất & Khóa TK</span>
            <div className="text-2xl font-black text-emerald-700 mt-1">{completedCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">/ {requests.length}</span>
            </div>
            <div className="text-[11px] text-emerald-600 mt-0.5 font-medium">Bàn giao đủ & đã chuyển giao công việc</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
        </div>

        <div className={`card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between ${readyCount > 0 ? 'border-amber-300 bg-amber-50/40' : ''}`}>
          <div>
            <span className={`text-[11px] font-bold uppercase tracking-wider block ${readyCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>Chờ Giám Đốc Duyệt Chốt</span>
            <div className={`text-2xl font-black mt-1 ${readyCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>{readyCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">hồ sơ</span>
            </div>
            <div className={`text-[11px] mt-0.5 font-medium ${readyCount > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
              {readyCount > 0 ? '⚡ Đã đủ 100% checklist, cần GĐ phê duyệt' : '✓ Không có hồ sơ tồn đọng chờ duyệt'}
            </div>
          </div>
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${readyCount > 0 ? 'bg-amber-100 border-amber-300' : 'bg-slate-50 border-slate-200'}`}>
            <AlertTriangle className={`w-5 h-5 ${readyCount > 0 ? 'text-amber-700' : 'text-slate-400'}`} />
          </div>
        </div>

        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Đang Tiến Hành Bàn Giao</span>
            <div className="text-2xl font-black text-[#0056B3] mt-1">{inProgressCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">nhân sự</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 font-medium">Đang xác nhận tài sản & tài liệu số</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Clock className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>
      </div>

      {/* Tabs Switcher */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${statusFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setStatusFilter('ALL')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <span>Tất Cả Hồ Sơ ({requests.length})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${statusFilter === 'IN_PROGRESS' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setStatusFilter('IN_PROGRESS')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <Clock size={15} />
          <span>Đang Bàn Giao ({inProgressCount})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${statusFilter === 'READY_FOR_DIRECTOR' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setStatusFilter('READY_FOR_DIRECTOR')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <AlertTriangle size={15} />
          <span>Chờ Giám Đốc Duyệt ({readyCount})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${statusFilter === 'COMPLETED' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setStatusFilter('COMPLETED')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <CheckCircle2 size={15} />
          <span>Đã Hoàn Tất ({completedCount})</span>
        </button>
      </div>

      {/* 4. CARD DANH SÁCH HỒ SƠ NGHỈ VIỆC */}
      <div className="card shadow-xs">
        <div className="card-header flex items-center justify-between flex-wrap gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              className="form-control form-control-sm"
              style={{ paddingLeft: '34px', paddingRight: '12px' }}
              placeholder="Tìm theo mã NV, họ tên nhân sự..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="text-xs text-slate-500 font-semibold">
            Hiển thị <strong className="text-slate-800">{filtered.length}</strong> / {requests.length} hồ sơ bàn giao
          </div>
        </div>

        <DataTable<OffboardingRequest>
          flat
          data={filtered}
          loading={loading}
          loadingText="Đang tải danh sách hồ sơ bàn giao..."
          emptyMessage="Không có hồ sơ nghỉ việc nào phù hợp với bộ lọc."
          rowKey={(r) => r.id}
          itemLabel="hồ sơ bàn giao"
          rowClassName={(r) => (r.status === 'READY_FOR_DIRECTOR' ? 'bg-amber-50/30' : '')}
          columns={[
            {
              key: 'employee',
              header: 'Nhân Sự Nghỉ Việc',
              render: (r) => (
                <div>
                  <div className="font-bold text-slate-900">{r.employeeName}</div>
                  <div className="font-mono text-[11px] text-slate-400">{r.employeeCode}</div>
                </div>
              ),
            },
            {
              key: 'resignType',
              header: 'Hình Thức Nghỉ',
              nowrap: true,
              render: (r) => getResignTypeBadge(r.resignType),
            },
            {
              key: 'lastDate',
              header: 'Ngày Làm Cuối',
              nowrap: true,
              render: (r) => (
                <span className="font-semibold text-slate-800">
                  {r.expectedLastWorkingDate ? r.expectedLastWorkingDate.split('T')[0] : '—'}
                </span>
              ),
            },
            {
              key: 'handover',
              header: 'Người Nhận Bàn Giao',
              render: (r) =>
                r.handoverEmployeeName ? (
                  <div className="flex items-center gap-1.5 font-semibold text-[#0056B3]">
                    <UserCheck className="w-3.5 h-3.5 text-[#0056B3]" />
                    <span>{r.handoverEmployeeName}</span>
                  </div>
                ) : (
                  <span className="text-slate-400">Chưa chỉ định</span>
                ),
            },
            {
              key: 'progress',
              header: 'Tiến Độ & Tài Liệu',
              width: 220,
              render: (r) => {
                const percent =
                  r.totalChecklistItems && r.totalChecklistItems > 0
                    ? Math.round(((r.confirmedChecklistItems || 0) / r.totalChecklistItems) * 100)
                    : 0;
                const isReady = r.status === 'READY_FOR_DIRECTOR';
                const isDone = r.status === 'COMPLETED';
                return (
                  <div>
                    <div className="flex justify-between items-center text-[11px] font-bold mb-1">
                      <span className="text-slate-500">
                        {r.confirmedChecklistItems || 0} / {r.totalChecklistItems || 0} mục
                      </span>
                      <span className={`font-black ${percent === 100 ? 'text-emerald-600' : isReady ? 'text-amber-700' : 'text-[#0056B3]'}`}>
                        {percent}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${isDone ? 'bg-emerald-500' : isReady ? 'bg-amber-500' : 'bg-[#0056B3]'}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-[10px] text-slate-500 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <Paperclip size={10} /> {r.attachmentCount || 0} file
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <UserCheck size={10} /> {r.handoverConfirmedItems || 0} người nhận đã tick
                      </span>
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'status',
              header: 'Trạng Thái',
              nowrap: true,
              render: (r) => getStatusBadge(r.status),
            },
            {
              key: 'actions',
              header: 'Thao Tác',
              width: 90,
              align: 'right',
              nowrap: true,
              render: (r) => (
                <TableActionButtons
                  extraActions={[
                    {
                      key: 'detail',
                      label: 'Chi tiết & File bàn giao',
                      icon: <CheckSquare size={14} />,
                      variant: 'primary',
                      onClick: () => fetchDetail(r.id),
                    },
                  ]}
                />
              ),
            },
          ] as DataTableColumn<OffboardingRequest>[]}
        />
      </div>

      {/* 5. MODAL CẤU HÌNH CHECKLIST THEO CÔNG TY */}
      {showTemplateModal && (
        <CompanyTemplateModal
          companyId={selectedCompany.id}
          companyName={selectedCompany.name}
          onClose={() => setShowTemplateModal(false)}
        />
      )}

      {/* 6. MODAL KHỞI TẠO NGHỈ VIỆC */}
      {showInitModal && (
        <AdminModal
          titleId="offboarding-create-modal-title"
          title="Khởi tạo quy trình bàn giao"
          subtitle={`Áp dụng mẫu checklist của ${selectedCompany.name}.`}
          icon={<UserX size={20} />}
          maxWidth="540px"
          onClose={() => setShowInitModal(false)}
          closeOnOverlayClick
        >
          <form onSubmit={handleInitOffboarding}>
            <div className="form-group">
              <label className="form-label">Nhân Viên Nghỉ Việc *</label>
              <select
                value={selectedEmpId}
                onChange={e => {
                  const empId = Number(e.target.value);
                  setSelectedEmpId(empId);
                  const found = employees.find(x => x.id === empId);
                  if (found?.backupEmployeeId) {
                    setHandoverEmpId(found.backupEmployeeId);
                  }
                }}
                className="form-control"
                required
              >
                {employees.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.employeeCode} - {e.fullName} ({e.positionTitle || 'Nhân viên'})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Hình Thức Nghỉ</label>
                <select
                  value={resignType}
                  onChange={e => setResignType(e.target.value as any)}
                  className="form-control"
                >
                  <option value="VOLUNTARY">Xin nghỉ tự nguyện</option>
                  <option value="CONTRACT_EXPIRED">Hết hạn HĐ không tái ký</option>
                  <option value="TERMINATED">Chấm dứt HĐ</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Ngày Làm Cuối Cùng *</label>
                <DateInput
                  required
                  value={expectedDate || ''}
                  onChange={val => setExpectedDate(val)}
                  className="form-control"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Người Tiếp Nhận Bàn Giao (Mở quyền nhận file & Task)</label>
              <select
                value={handoverEmpId}
                onChange={e => setHandoverEmpId(Number(e.target.value))}
                className="form-control"
              >
                <option value={0}>-- Chọn người nhận bàn giao --</option>
                {employees
                  .filter(e => e.id !== selectedEmpId)
                  .map(e => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} - {e.fullName}
                    </option>
                  ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Lý do / Ghi chú bàn giao</label>
              <textarea
                rows={2}
                className="form-control"
                placeholder="Ghi chú thêm cho hồ sơ nghỉ việc (nếu có)..."
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
              <button type="button" onClick={() => setShowInitModal(false)} className="btn btn-secondary">
                Hủy bỏ
              </button>
              <button type="submit" disabled={savingInit} className="btn btn-primary">
                {savingInit ? 'Đang khởi tạo...' : 'Khởi Tạo Checklist'}
              </button>
            </div>
          </form>
        </AdminModal>
      )}

      {/* 7. MODAL CHI TIẾT CHECKLIST, FILE BÀN GIAO & DUYỆT GIÁM ĐỐC */}
      {selectedReqId && detailData && (
        <AdminModal
          titleId="offboarding-detail-modal-title"
          title="Chi tiết bàn giao, tài liệu & chốt duyệt"
          subtitle={`Nhân sự: ${detailData.employee?.fullName} (Mã: ${detailData.employee?.employeeCode}) • Ngày làm việc cuối: ${detailData.request?.expectedLastWorkingDate?.split('T')[0]}`}
          icon={<ShieldCheck size={20} />}
          maxWidth="960px"
          onClose={() => {
            setSelectedReqId(null);
            setShowItemForm(false);
          }}
          closeOnOverlayClick
          footer={
            <>
              <div className="text-xs text-slate-600">
                Hồ sơ: <strong className="text-slate-900">#{detailData.request.id}</strong> • Trạng thái: {getStatusBadge(detailData.request.status)}
              </div>
              <button onClick={() => setSelectedReqId(null)} className="btn btn-secondary">
                Đóng
              </button>
            </>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {loadingDetail && (
              <div className="text-xs text-slate-500">Đang đồng bộ dữ liệu mới nhất...</div>
            )}

            {/* THANH TIẾN ĐỘ & CẬP NHẬT NGƯỜI NHẬN BÀN GIAO */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                borderRadius: 'var(--radius)',
                border: '1px solid #E2E8F0',
                padding: '16px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Tiến Độ Bàn Giao & Phân Công Người Tiếp Nhận
                </div>
                {detailData.request.status !== 'COMPLETED' && detailData.request.status !== 'CANCELLED' && (
                  <button type="button" onClick={openAddItemForm} className="btn btn-primary btn-sm">
                    <Plus size={13} />
                    <span>Thêm mục checklist phát sinh</span>
                  </button>
                )}
              </div>

              {/* Cập nhật Người nhận bàn giao */}
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                  <UserCheck size={16} color="#0056B3" />
                  <span>Người tiếp nhận bàn giao:</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 280px', maxWidth: '460px' }}>
                  <select
                    className="form-control form-control-sm"
                    disabled={detailData.request.status === 'COMPLETED' || detailData.request.status === 'CANCELLED'}
                    value={editingHandoverId}
                    onChange={e => setEditingHandoverId(Number(e.target.value))}
                  >
                    <option value={0}>-- Chưa chỉ định --</option>
                    {employees
                      .filter(e => e.id !== detailData.request.employeeId)
                      .map(e => (
                        <option key={e.id} value={e.id}>
                          {e.employeeCode} - {e.fullName}
                        </option>
                      ))}
                  </select>
                  {detailData.request.status !== 'COMPLETED' && detailData.request.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      disabled={savingHandoverEmp || editingHandoverId === (detailData.request.handoverToEmployeeId || 0)}
                      onClick={handleSaveHandoverEmployee}
                      className="btn btn-secondary btn-sm"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      <Save size={13} />
                      <span>{savingHandoverEmp ? 'Đang lưu...' : 'Cập nhật'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Stepper 4 lớp chuẩn */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                {STANDARD_OFFBOARDING_CATEGORIES.map((cat, idx) => {
                  const catItems = detailData.checklists.filter(c => c.category === cat);
                  const doneItems = catItems.filter(c => c.isConfirmed).length;
                  const isAllDone = catItems.length > 0 && doneItems === catItems.length;
                  const meta = getOffboardingCategoryMeta(cat);

                  return (
                    <div
                      key={cat}
                      style={{
                        backgroundColor: isAllDone ? '#F0FDF4' : '#FFFFFF',
                        border: isAllDone ? '1px solid #86EFAC' : '1px solid #E2E8F0',
                        borderRadius: '8px',
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px'
                      }}
                    >
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          backgroundColor: isAllDone ? '#DCFCE7' : '#EFF6FF',
                          color: isAllDone ? '#16A34A' : '#0056B3',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '12px',
                          flexShrink: 0
                        }}
                      >
                        {isAllDone ? <CheckCircle2 size={16} /> : idx + 1}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: isAllDone ? '#15803D' : '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {meta.shortTitle}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {doneItems}/{catItems.length} mục {isAllDone && '✓'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tổng tiến độ */}
              <div style={{ marginTop: '14px', borderTop: '1px solid #E2E8F0', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                    HR đã chốt: <strong>{detailData.confirmedItems} / {detailData.totalItems} mục</strong>
                    <span className="ml-3 text-[#0369A1]">
                      • Người nhận xác nhận: <strong>{detailData.handoverConfirmedItems || 0} mục</strong>
                    </span>
                    {detailData.missingRequiredFilesCount > 0 && (
                      <span className="ml-3 text-amber-700">
                        • Thiếu {detailData.missingRequiredFilesCount} file bắt buộc
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 900, color: detailData.isReadyForDirector ? '#16A34A' : '#0056B3' }}>
                    {detailData.totalItems > 0 ? Math.round((detailData.confirmedItems / detailData.totalItems) * 100) : 0}%
                  </div>
                </div>
                <div style={{ width: '100%', height: '8px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${detailData.totalItems > 0 ? (detailData.confirmedItems / detailData.totalItems) * 100 : 0}%`,
                      backgroundColor: detailData.isReadyForDirector ? '#16A34A' : '#0056B3',
                      borderRadius: '999px',
                      transition: 'width 0.3s ease'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* FORM THÊM / SỬA MỤC CHECKLIST TRỰC TIẾP TRÊN HỒ SƠ */}
            {showItemForm && (
              <form
                onSubmit={handleSaveCaseItem}
                style={{
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #93C5FD',
                  borderRadius: '10px',
                  padding: '14px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <strong style={{ fontSize: '13px', color: '#1E3A8A' }}>
                    {editingChecklistItem ? 'Chỉnh sửa mục checklist bàn giao' : 'Thêm mục bàn giao phát sinh cho hồ sơ này'}
                  </strong>
                  <button type="button" onClick={() => setShowItemForm(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                    <X size={16} />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: itemFormCat === 'CUSTOM' ? '220px 180px 1fr' : '240px 1fr', gap: '8px', marginBottom: '8px' }}>
                  <select className="form-control form-control-sm" value={itemFormCat} onChange={e => setItemFormCat(e.target.value)}>
                    <option value="PHYSICAL_ASSET">1. Tài sản Vật lý</option>
                    <option value="DIGITAL_DATA">2. Dữ liệu & Tài khoản số</option>
                    <option value="ONGOING_TASKS">3. Công việc Đang làm</option>
                    <option value="INSURANCE_PAYROLL">4. Chấm công & BHXH</option>
                    <option value="CUSTOM">Nhóm tùy chỉnh...</option>
                  </select>
                  {itemFormCat === 'CUSTOM' && (
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Tên nhóm tùy chỉnh..."
                      value={itemFormCustomLabel}
                      onChange={e => setItemFormCustomLabel(e.target.value)}
                    />
                  )}
                  <input
                    type="text"
                    required
                    className="form-control form-control-sm"
                    placeholder="Nội dung mục bàn giao *"
                    value={itemFormName}
                    onChange={e => setItemFormName(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Ghi chú / Hướng dẫn tài liệu cần nộp..."
                    value={itemFormDesc}
                    onChange={e => setItemFormDesc(e.target.value)}
                    style={{ flex: '1 1 240px' }}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 600 }}>
                    <input type="checkbox" checked={itemFormReqAttach} onChange={e => setItemFormReqAttach(e.target.checked)} />
                    <span>Bắt buộc đính kèm file</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 600 }}>
                    <input type="checkbox" checked={itemFormReqHandover} onChange={e => setItemFormReqHandover(e.target.checked)} />
                    <span>Người nhận xác nhận</span>
                  </label>
                  <button type="submit" disabled={savingItemForm} className="btn btn-primary btn-sm">
                    {savingItemForm ? 'Đang lưu...' : (editingChecklistItem ? 'Cập nhật mục' : 'Thêm vào hồ sơ')}
                  </button>
                </div>
              </form>
            )}

            {/* DANH MỤC CHECKLIST & FILE BÀN GIAO DÙNG CHUNG */}
            <OffboardingChecklistSection
              viewerRole={isDirector ? 'DIRECTOR' : 'HR'}
              requestStatus={detailData.request.status}
              checklists={detailData.checklists}
              onRefresh={() => {
                if (selectedReqId) fetchDetail(selectedReqId);
                fetchRequests();
              }}
              onHrToggleConfirm={handleToggleChecklist}
              onHrEditItem={openEditItemForm}
              onHrDeleteItem={handleDeleteCaseItem}
            />

            {/* KHU VỰC DUYỆT CỦA GIÁM ĐỐC */}
            {detailData.request.status !== 'COMPLETED' && (
              <div
                style={{
                  borderRadius: 'var(--radius)',
                  padding: '16px 20px',
                  border: detailData.isReadyForDirector ? '2px solid #86EFAC' : '1px solid #FDE68A',
                  backgroundColor: detailData.isReadyForDirector ? '#F0FDF4' : '#FFFDF5'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: '1 1 300px' }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        backgroundColor: detailData.isReadyForDirector ? '#DCFCE7' : '#FEF3C7',
                        color: detailData.isReadyForDirector ? '#16A34A' : '#D97706',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      {detailData.isReadyForDirector ? <Lock size={20} /> : <AlertTriangle size={20} />}
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: detailData.isReadyForDirector ? '#15803D' : '#92400E' }}>
                        {detailData.isReadyForDirector
                          ? 'ĐÃ ĐỦ ĐIỀU KIỆN PHÊ DUYỆT CHỐT NGHỈ VIỆC'
                          : 'CHƯA ĐỦ ĐIỀU KIỆN DUYỆT'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px', lineHeight: 1.4 }}>
                        {detailData.isReadyForDirector
                          ? 'Toàn bộ bàn giao đã được HR xác nhận 100%. Khi GĐ duyệt: khóa tài khoản người nghỉ và chuyển chủ trì các Task đang mở sang Người nhận bàn giao.'
                          : `Còn ${detailData.totalItems - detailData.confirmedItems} mục bàn giao chưa được HR chốt xác nhận.`}
                      </div>
                    </div>
                  </div>

                  {isDirector && (
                    <button
                      onClick={handleDirectorApprove}
                      disabled={approvingDirector || !detailData.isReadyForDirector}
                      className="btn btn-danger btn-lg"
                      style={{ fontWeight: 800, padding: '0 20px', gap: '8px' }}
                    >
                      <Lock size={16} />
                      <span>
                        {approvingDirector ? 'Đang khóa hệ thống...' : 'GĐ Phê Duyệt'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </AdminModal>
      )}
    </div>
  );
};
