import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { OffboardingRequest, OffboardingChecklist, Employee } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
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
  Square,
  RefreshCw,
  FolderLock,
  BookOpen,
  CreditCard,
  Laptop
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

  // Modal Khởi tạo Offboarding
  const [showInitModal, setShowInitModal] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<number>(0);
  const [resignType, setResignType] = useState<'VOLUNTARY' | 'TERMINATED' | 'CONTRACT_EXPIRED'>('VOLUNTARY');
  const [expectedDate, setExpectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [handoverEmpId, setHandoverEmpId] = useState<number>(0);
  const [savingInit, setSavingInit] = useState(false);

  // Modal Chi tiết Checklist
  const [selectedReqId, setSelectedReqId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    request: OffboardingRequest;
    employee: any;
    handoverEmployee: any;
    director: any;
    checklists: OffboardingChecklist[];
    totalItems: number;
    confirmedItems: number;
    isReadyForDirector: boolean;
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [approvingDirector, setApprovingDirector] = useState(false);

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
        handoverToEmployeeId: handoverEmpId > 0 ? handoverEmpId : null
      });
      toast.success('Đã khởi tạo quy trình bàn giao 4 lớp thành công!');
      setShowInitModal(false);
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
    } catch {
      toast.error('Lỗi khi cập nhật mục bàn giao.');
    }
  };

  const handleDirectorApprove = async () => {
    if (!selectedReqId) return;
    const ok = await toast.confirm({
      title: 'XÁC NHẬN CHỐT DUYỆT BỞI BAN GIÁM ĐỐC',
      message: 'Hành động này sẽ: (1) Khóa vĩnh viễn tài khoản đăng nhập của nhân viên, (2) Đánh dấu nghỉ việc (RESIGNED), (3) Ghi nhận sự kiện RESIGNATION vào Quá trình công tác, (4) Đề xuất Báo giảm BHXH. Bạn có chắc chắn muốn phê duyệt?',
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

  const getCategoryMeta = (cat: string) => {
    switch (cat) {
      case 'PHYSICAL_ASSET':
        return {
          title: '1. Bàn giao Tài sản Vật lý & Giáo cụ',
          desc: 'Laptop, chìa khóa, đồng phục, giáo cụ Superbrain',
          icon: Laptop,
          color: '#0056B3'
        };
      case 'DIGITAL_DATA':
        return {
          title: '2. Quyền Quản trị, Dữ liệu & Tài khoản số',
          desc: 'Email, phân quyền phần mềm, Zalo/Facebook, Google Drive',
          icon: FolderLock,
          color: '#16A34A'
        };
      case 'ONGOING_TASKS':
        return {
          title: '3. Bàn giao Giảng dạy & Công việc Đang làm',
          desc: 'Danh sách học viên, lớp học phụ trách, tài liệu giáo trình',
          icon: BookOpen,
          color: '#D97706'
        };
      case 'INSURANCE_PAYROLL':
        return {
          title: '4. Chốt Chấm công, Sổ BHXH & Tất toán Lương',
          desc: 'Chốt ngày công, phép năm còn lại, báo giảm BHXH, công nợ',
          icon: CreditCard,
          color: '#E31837'
        };
      default:
        return {
          title: cat,
          desc: '',
          icon: CheckSquare,
          color: '#475569'
        };
    }
  };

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
        subtitle="Chống thất thoát dữ liệu học viên, bảo vệ tài liệu quy trình SOP nội bộ."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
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
        {/* Card 1: Tổng Hồ Sơ */}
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

        {/* Card 2: Đã Hoàn Tất */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">Đã Hoàn Tất & Khóa TK</span>
            <div className="text-2xl font-black text-emerald-700 mt-1">{completedCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">/ {requests.length}</span>
            </div>
            <div className="text-[11px] text-emerald-600 mt-0.5 font-medium">Bàn giao đủ 4 lớp & đã khóa tài khoản</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
        </div>

        {/* Card 3: Chờ Giám Đốc Duyệt */}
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

        {/* Card 4: Đang Tiến Hành */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Đang Tiến Hành Bàn Giao</span>
            <div className="text-2xl font-black text-[#0056B3] mt-1">{inProgressCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">nhân sự</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 font-medium">Đang xác nhận tài sản & dữ liệu số</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Clock className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>
      </div>

      {/* 3. BỘ LỌC TRẠNG THÁI ĐỒNG BỘ */}
      <div className="flex gap-2 border-b border-slate-200 flex-wrap">
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all ${statusFilter === 'ALL' ? 'border-[#0056B3] text-[#0056B3] bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setStatusFilter('ALL')}
        >
          <span>Tất Cả Hồ Sơ ({requests.length})</span>
        </button>
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all ${statusFilter === 'IN_PROGRESS' ? 'border-[#0056B3] text-[#0056B3] bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setStatusFilter('IN_PROGRESS')}
        >
          <Clock size={14} />
          <span>Đang Bàn Giao ({inProgressCount})</span>
        </button>
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all ${statusFilter === 'READY_FOR_DIRECTOR' ? 'border-amber-500 text-amber-700 bg-amber-50/50' : 'border-transparent text-amber-700/80 hover:text-amber-800 hover:bg-amber-50/30'}`}
          onClick={() => setStatusFilter('READY_FOR_DIRECTOR')}
        >
          <AlertTriangle size={14} />
          <span>Chờ Giám Đốc Duyệt ({readyCount})</span>
        </button>
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all ${statusFilter === 'COMPLETED' ? 'border-emerald-500 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setStatusFilter('COMPLETED')}
        >
          <CheckCircle2 size={14} />
          <span>Đã Hoàn Tất ({completedCount})</span>
        </button>
      </div>

      {/* 4. CARD DANH SÁCH HỒ SƠ NGHỈ VIỆC */}
      <div className="card shadow-xs">
        <div className="card-header flex items-center justify-between flex-wrap gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              className="form-control form-control-sm pl-8 pr-3"
              placeholder="Tìm theo mã NV, họ tên nhân sự..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="text-xs text-slate-500 font-semibold">
            Hiển thị <strong className="text-slate-800">{filtered.length}</strong> / {requests.length} hồ sơ bàn giao
          </div>
        </div>

        {/* BẢNG DANH SÁCH */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Nhân Sự Nghỉ Việc</th>
                <th className="py-3 px-3">Hình Thức Nghỉ</th>
                <th className="py-3 px-3">Ngày Làm Cuối</th>
                <th className="py-3 px-3">Người Nhận Bàn Giao</th>
                <th className="py-3 px-3 w-52">Tiến Độ Bàn Giao (4 Lớp)</th>
                <th className="py-3 px-3">Trạng Thái</th>
                <th className="py-3 px-4 text-right w-36">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0056B3]" />
                    <span className="text-xs font-semibold">Đang tải danh sách hồ sơ bàn giao...</span>
                  </td>
                </tr>
              ) : filtered.length > 0 ? (
                filtered.map(r => {
                  const percent = r.totalChecklistItems && r.totalChecklistItems > 0
                    ? Math.round((r.confirmedChecklistItems || 0) / r.totalChecklistItems * 100)
                    : 0;
                  const isReady = r.status === 'READY_FOR_DIRECTOR';
                  const isDone = r.status === 'COMPLETED';

                  return (
                    <tr
                      key={r.id}
                      className={`hover:bg-slate-50/70 transition-colors ${isReady ? 'bg-amber-50/30' : ''}`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{r.employeeName}</div>
                        <div className="font-mono text-[11px] text-slate-400">{r.employeeCode}</div>
                      </td>
                      <td className="py-3.5 px-3">{getResignTypeBadge(r.resignType)}</td>
                      <td className="py-3.5 px-3 font-semibold text-slate-800">
                        {r.expectedLastWorkingDate ? r.expectedLastWorkingDate.split('T')[0] : '—'}
                      </td>
                      <td className="py-3.5 px-3">
                        {r.handoverEmployeeName ? (
                          <div className="flex items-center gap-1.5 font-semibold text-[#0056B3]">
                            <UserCheck className="w-3.5 h-3.5 text-[#0056B3]" />
                            <span>{r.handoverEmployeeName}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">Chưa chỉ định</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div>
                          <div className="flex justify-between items-center text-[11px] font-bold mb-1">
                            <span className="text-slate-500">{r.confirmedChecklistItems || 0} / {r.totalChecklistItems || 0} mục</span>
                            <span className={`font-black ${percent === 100 ? 'text-emerald-600' : isReady ? 'text-amber-700' : 'text-[#0056B3]'}`}>{percent}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${isDone ? 'bg-emerald-500' : isReady ? 'bg-amber-500' : 'bg-[#0056B3]'}`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">{getStatusBadge(r.status)}</td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => fetchDetail(r.id)}
                          className="btn btn-secondary btn-sm inline-flex items-center gap-1"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>Chi tiết Checklist</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-slate-400 text-xs">
                    Không có hồ sơ nghỉ việc nào phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. MODAL KHỞI TẠO NGHỈ VIỆC & BÀN GIAO 4 LỚP */}
      {showInitModal && (
        <AdminModal
          titleId="offboarding-create-modal-title"
          title="Khởi tạo quy trình bàn giao"
          subtitle="Chọn nhân sự nghỉ việc và thiết lập kế hoạch bàn giao."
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
                  <input
                    type="date"
                    required
                    value={expectedDate}
                    onChange={e => setExpectedDate(e.target.value)}
                    className="form-control"
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Người Tiếp Nhận Bàn Giao</label>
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
                <button
                  type="button"
                  onClick={() => setShowInitModal(false)}
                  className="btn btn-secondary"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingInit}
                  className="btn btn-primary"
                >
                  {savingInit ? 'Đang khởi tạo...' : 'Khởi Tạo Checklist'}
                </button>
              </div>
            </form>
        </AdminModal>
      )}

      {/* 6. MODAL CHI TIẾT CHECKLIST & DUYỆT GIÁM ĐỐC TRỰC QUAN */}
      {selectedReqId && detailData && (
        <AdminModal
          titleId="offboarding-detail-modal-title"
          title="Quy trình bàn giao 4 lớp & chốt duyệt ban giám đốc"
          subtitle={`Nhân sự: ${detailData.employee?.fullName} (Mã: ${detailData.employee?.employeeCode}) • Ngày làm việc cuối: ${detailData.request?.expectedLastWorkingDate?.split('T')[0]}`}
          icon={<ShieldCheck size={20} />}
          maxWidth="860px"
          onClose={() => setSelectedReqId(null)}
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* THANH TIẾN ĐỘ 4 BƯỚC (STEPPER VISUALIZATION) */}
              <div
                style={{
                  backgroundColor: '#F8FAFC',
                  borderRadius: 'var(--radius)',
                  border: '1px solid #E2E8F0',
                  padding: '16px'
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '12px' }}>
                  Tiến Độ 4 Lớp Bàn Giao (Checklist Stepper)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                  {(['PHYSICAL_ASSET', 'DIGITAL_DATA', 'ONGOING_TASKS', 'INSURANCE_PAYROLL'] as const).map((cat, idx) => {
                    const catItems = detailData.checklists.filter(c => c.category === cat);
                    const doneItems = catItems.filter(c => c.isConfirmed).length;
                    const isAllDone = catItems.length > 0 && doneItems === catItems.length;
                    const meta = getCategoryMeta(cat);
                    const IconComp = meta.icon;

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
                            Lớp {idx + 1}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            {doneItems}/{catItems.length} mục {isAllDone && '✓'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* THANH TỔNG TIẾN ĐỘ */}
                <div style={{ marginTop: '14px', borderTop: '1px solid #E2E8F0', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Tổng tiến độ xác nhận: <strong>{detailData.confirmedItems} / {detailData.totalItems} mục</strong>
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

              {/* 4 NHÓM CHECKLIST CHI TIẾT */}
              {(['PHYSICAL_ASSET', 'DIGITAL_DATA', 'ONGOING_TASKS', 'INSURANCE_PAYROLL'] as const).map(cat => {
                const catItems = detailData.checklists.filter(c => c.category === cat);
                if (catItems.length === 0) return null;
                const meta = getCategoryMeta(cat);
                const IconComp = meta.icon;
                const doneCount = catItems.filter(c => c.isConfirmed).length;

                return (
                  <div key={cat} className="card" style={{ padding: '0', overflow: 'hidden' }}>
                    {/* Header Nhóm */}
                    <div
                      style={{
                        padding: '12px 16px',
                        backgroundColor: '#F8FAFC',
                        borderBottom: '1px solid #E2E8F0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <IconComp size={16} color={meta.color} />
                        <div>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                            {meta.title}
                          </span>
                          <span style={{ fontSize: '11px', color: '#64748B', marginLeft: '6px' }}>
                            ({meta.desc})
                          </span>
                        </div>
                      </div>
                      <span
                        className={`badge ${doneCount === catItems.length ? 'badge-success' : 'badge-neutral'}`}
                        style={{ fontSize: '11px' }}
                      >
                        {doneCount} / {catItems.length} mục
                      </span>
                    </div>

                    {/* Danh sách mục con */}
                    <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {catItems.map(item => (
                        <div
                          key={item.id}
                          onClick={() => detailData.request.status !== 'COMPLETED' && handleToggleChecklist(item)}
                          style={{
                            padding: '10px 14px',
                            borderRadius: '8px',
                            border: item.isConfirmed ? '1px solid #BBF7D0' : '1px solid #E2E8F0',
                            backgroundColor: item.isConfirmed ? '#F0FDF4' : '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: detailData.request.status !== 'COMPLETED' ? 'pointer' : 'default',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            {item.isConfirmed ? (
                              <CheckCircle2 size={18} color="#16A34A" style={{ flexShrink: 0 }} />
                            ) : (
                              <Square size={18} color="#94A3B8" style={{ flexShrink: 0 }} />
                            )}
                            <div>
                              <div
                                style={{
                                  fontSize: '13px',
                                  fontWeight: 600,
                                  color: item.isConfirmed ? '#475569' : '#0F172A',
                                  textDecoration: item.isConfirmed ? 'line-through' : 'none'
                                }}
                              >
                                {item.itemName}
                              </div>
                              {item.confirmedByName && (
                                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                                  ✓ Đã xác nhận bởi: <strong>{item.confirmedByName}</strong>{' '}
                                  {item.confirmedAt && `(${new Date(item.confirmedAt).toLocaleDateString('vi-VN')})`}
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`badge ${item.isConfirmed ? 'badge-success' : 'badge-neutral'}`}
                            style={{ fontSize: '11px' }}
                          >
                            {item.isConfirmed ? 'Đã bàn giao' : 'Chưa xác nhận'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* KHU VỰC DUYỆT CỦA GIÁM ĐỐC TRỰC QUAN */}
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
                            : 'CHỐT CHẶN AN TOÀN - CHƯA ĐỦ ĐIỀU KIỆN DUYỆT'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px', lineHeight: 1.4 }}>
                          {detailData.isReadyForDirector
                            ? 'Toàn bộ 4 lớp bàn giao (Tài sản, Dữ liệu SOP, Lớp học và Chấm công) đã được các bên liên quan xác nhận 100%. Ban Giám Đốc có thể phê duyệt chốt để khóa tài khoản vĩnh viễn.'
                            : `Còn ${detailData.totalItems - detailData.confirmedItems} mục bàn giao chưa hoàn tất. Chỉ khi 100% mục được xác nhận, nút phê duyệt của Giám đốc mới được kích hoạt.`}
                        </div>
                      </div>
                    </div>

                    {isDirector && (
                      <button
                        onClick={handleDirectorApprove}
                        disabled={approvingDirector || !detailData.isReadyForDirector}
                        className="btn btn-danger btn-lg"
                        style={{
                          fontWeight: 800,
                          padding: '0 20px',
                          gap: '8px'
                        }}
                      >
                        <Lock size={16} />
                        <span>
                          {approvingDirector ? 'Đang khóa hệ thống...' : 'GĐ Phê Duyệt & Khóa Hệ Thống'}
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
