import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { EmployeeProfile360, EmployeeDependent, CertificateItem } from '../../types';
import {
  X,
  User,
  UserCheck,
  Shield,
  FileText,
  CreditCard,
  GraduationCap,
  Briefcase,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Building,
  Upload,
  Plus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Clock,
  ArrowRight,
  Package
} from 'lucide-react';

interface EmployeeHeldAsset {
  id: number;
  assetCode: string;
  assetName: string;
  category: string;
  identifierInfo?: string | null;
  specifications?: string | null;
  status: string;
  assignedDate?: string | null;
  conditionNote?: string | null;
  companyName?: string;
  currentDepartmentName?: string | null;
}

interface EmployeeProfile360ModalProps {
  employeeId: number;
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated?: () => void;
  readOnly?: boolean;
}

export const EmployeeProfile360Modal: React.FC<EmployeeProfile360ModalProps> = ({
  employeeId,
  isOpen,
  onClose,
  onProfileUpdated,
  readOnly = false
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'overview' | 'identity' | 'contracts' | 'certificates' | 'career' | 'assets'>('overview');
  const [data, setData] = useState<EmployeeProfile360 | null>(null);
  const [loading, setLoading] = useState(true);
  const [assets, setAssets] = useState<EmployeeHeldAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);

  // Edit Identity Profile State
  const [editingProfile, setEditingProfile] = useState<any>({});
  const [savingProfile, setSavingProfile] = useState(false);

  // Add Dependent State
  const [showAddDep, setShowAddDep] = useState(false);
  const [depName, setDepName] = useState('');
  const [depRel, setDepRel] = useState('Con');
  const [depDob, setDepDob] = useState('');
  const [depIdNo, setDepIdNo] = useState('');
  const [depTax, setDepTax] = useState('');
  const [depFrom, setDepFrom] = useState(new Date().toISOString().split('T')[0]);
  const [depTo, setDepTo] = useState('');
  const [savingDep, setSavingDep] = useState(false);

  // Add Certificate State
  const [showAddCert, setShowAddCert] = useState(false);
  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certIssueDate, setCertIssueDate] = useState('');
  const [certExpiryDate, setCertExpiryDate] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);
  const [savingCert, setSavingCert] = useState(false);

  // Lightbox Image
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const fetchProfile = async () => {
    if (!employeeId) return;
    setLoading(true);
    try {
      const res = await api.get<EmployeeProfile360>(`/hrm/employees/${employeeId}/profile-360`);
      setData(res.data);
      setEditingProfile(res.data.profile || {});
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể tải hồ sơ nhân sự 360°');
    } finally {
      setLoading(false);
    }
  };

  const fetchAssets = async () => {
    if (!employeeId) return;
    setAssetsLoading(true);
    try {
      if (user?.role === 'Employee') {
        const response = await api.get<EmployeeHeldAsset[]>('/v1/ess/my-assets');
        setAssets(response.data || []);
      } else if (user?.role === 'Admin' || user?.role === 'HR') {
        const response = await api.get<{ items: EmployeeHeldAsset[] }>('/v1/hrm/assets', {
          params: { employeeId }
        });
        setAssets(response.data.items || []);
      } else {
        setAssets([]);
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải danh sách tài sản đang cấp phát.');
    } finally {
      setAssetsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && employeeId) {
      fetchProfile();
      fetchAssets();
    }
  }, [isOpen, employeeId, user?.role]);

  if (!isOpen) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.put(`/hrm/employees/${employeeId}/profile`, editingProfile);
      toast.success('Cập nhật hồ sơ định danh và ngân hàng thành công!');
      fetchProfile();
      if (onProfileUpdated) onProfileUpdated();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi cập nhật hồ sơ');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddDependent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depName.trim()) {
      toast.error('Vui lòng nhập họ tên người phụ thuộc.');
      return;
    }
    setSavingDep(true);
    try {
      await api.post(`/hrm/employees/${employeeId}/dependents`, {
        fullName: depName.trim(),
        relationship: depRel,
        dateOfBirth: depDob || null,
        identityOrBirthCertNo: depIdNo.trim() || null,
        taxCode: depTax.trim() || null,
        effectiveFrom: depFrom,
        effectiveTo: depTo || null
      });
      toast.success('Thêm người phụ thuộc thành công!');
      setShowAddDep(false);
      setDepName('');
      setDepIdNo('');
      setDepTax('');
      fetchProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi thêm người phụ thuộc');
    } finally {
      setSavingDep(false);
    }
  };

  const handleDeleteDependent = async (depId: number) => {
    const ok = await toast.confirm({
      title: 'Xóa người phụ thuộc',
      message: 'Bạn có chắc chắn muốn xóa bản ghi người phụ thuộc này?',
      type: 'danger'
    });
    if (!ok) return;

    try {
      await api.delete(`/hrm/employees/${employeeId}/dependents/${depId}`);
      toast.success('Đã xóa người phụ thuộc.');
      fetchProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi xóa người phụ thuộc');
    }
  };

  const handleUploadDepAttachment = async (depId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      await api.post(`/hrm/employees/${employeeId}/dependents/${depId}/upload`, formData);
      toast.success('Tải lên minh chứng người phụ thuộc thành công!');
      fetchProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi tải lên minh chứng');
    }
  };

  const handleAddCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certName.trim()) {
      toast.error('Vui lòng nhập tên chứng chỉ.');
      return;
    }
    setSavingCert(true);
    try {
      const formData = new FormData();
      formData.append('name', certName.trim());
      if (certIssuer) formData.append('issuer', certIssuer.trim());
      if (certIssueDate) formData.append('issueDate', certIssueDate);
      if (certExpiryDate) formData.append('expiryDate', certExpiryDate);
      if (certFile) formData.append('file', certFile);

      await api.post(`/hrm/employees/${employeeId}/certificates`, formData);
      toast.success('Đã thêm chứng chỉ thành công!');
      setShowAddCert(false);
      setCertName('');
      setCertIssuer('');
      setCertFile(null);
      fetchProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu chứng chỉ');
    } finally {
      setSavingCert(false);
    }
  };

  const handleDeleteCertificate = async (certId: string) => {
    const ok = await toast.confirm({
      title: 'Xóa chứng chỉ',
      message: 'Bạn có chắc chắn muốn xóa chứng chỉ này?',
      type: 'danger'
    });
    if (!ok) return;

    try {
      await api.delete(`/hrm/employees/${employeeId}/certificates/${certId}`);
      toast.success('Đã xóa chứng chỉ.');
      fetchProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi xóa chứng chỉ');
    }
  };

  const parsedCertificates: CertificateItem[] = (() => {
    if (!data?.profile?.certificatesJson) return [];
    try {
      return JSON.parse(data.profile.certificatesJson);
    } catch {
      return [];
    }
  })();

  const emp = data?.employee;
  const statusColor = (st?: string) => {
    switch (st) {
      case 'OFFICIAL': return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'PROBATION': return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'MATERNITY': return 'bg-purple-100 text-purple-800 border-purple-300';
      case 'SUSPENDED': return 'bg-orange-100 text-orange-800 border-orange-300';
      case 'RESIGNED': return 'bg-rose-100 text-rose-800 border-rose-300';
      default: return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '1100px', maxHeight: '92vh' }}>
        {/* MODAL HEADER */}
        <div className="modal-header">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-blue-700 flex items-center justify-center font-bold text-xl border border-blue-800 text-white overflow-hidden shrink-0">
              {data?.profile?.avatarUrl ? (
                <img src={data.profile.avatarUrl} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                emp?.fullName?.charAt(0) || <User className="w-6 h-6" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="card-title" style={{ margin: 0 }}>{emp?.fullName || 'Hồ sơ Nhân sự 360°'}</h2>
                {emp?.employmentStatus && (
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${statusColor(emp.employmentStatus)}`}>
                    {emp.employmentStatus}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {emp?.positionTitle || 'Chưa nhập chức danh'} • {emp?.departmentName || 'Hội sở'} • {emp?.groupName || 'Ca tiêu chuẩn'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary btn-sm shrink-0"
            aria-label="Đóng hồ sơ nhân viên"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-TAB NAVIGATION */}
        <div className="flex border-b border-gray-200 bg-gray-50/80 px-6 gap-2 overflow-x-auto text-sm font-medium">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'overview'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'overview' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <Briefcase className="w-4 h-4" />
            <span>1. Tổng quan & Vị trí</span>
          </button>
          <button
            onClick={() => setActiveTab('identity')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'identity'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'identity' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <CreditCard className="w-4 h-4" />
            <span>2. Định danh & Thuế ({data?.dependents?.length || 0})</span>
          </button>
          <button
            onClick={() => setActiveTab('contracts')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'contracts'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'contracts' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <Shield className="w-4 h-4" />
            <span>3. Hợp đồng & BHXH</span>
          </button>
          <button
            onClick={() => setActiveTab('certificates')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'certificates'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'certificates' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <GraduationCap className="w-4 h-4" />
            <span>4. Bằng cấp & Chứng chỉ ({parsedCertificates.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('career')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'career'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'career' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <Clock className="w-4 h-4" />
            <span>5. Công tác & Phép ({data?.careerHistories?.length || 0})</span>
          </button>
          <button
            onClick={() => setActiveTab('assets')}
            className={`py-3 px-3.5 border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'assets'
                ? 'font-semibold bg-white'
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            }`}
            style={activeTab === 'assets' ? { borderBottomColor: 'var(--primary)', color: 'var(--primary)' } : undefined}
          >
            <Package className="w-4 h-4" />
            <span>6. Tài sản ({assets.length})</span>
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="modal-body" style={{ backgroundColor: 'var(--neutral-50)' }}>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <div className="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="text-sm">Đang tải toàn cảnh hồ sơ nhân sự 360°...</p>
            </div>
          ) : (
            <>
              {/* TAB 1: TỔNG QUAN & VỊ TRÍ */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Employment summary */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <div className="flex items-center space-x-2">
                        <UserCheck className="w-5 h-5 text-red-600" />
                        <h3 className="font-bold text-gray-900 text-base">Thông tin công việc</h3>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                      <div>
                        <span className="text-xs text-gray-500 block">Chức danh</span>
                        <span className="text-sm font-bold text-gray-900">{emp?.positionTitle || 'Chưa thiết lập'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Phòng ban</span>
                        <span className="text-sm font-semibold text-gray-800">{emp?.departmentName || 'Chưa phân công'}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5 pt-4 border-t border-gray-100">
                      <div>
                        <span className="text-xs text-gray-600 font-medium block">Người quản lý trực tiếp:</span>
                        <span className="text-sm font-bold text-gray-900">{emp?.managerName || 'Chưa chỉ định'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-600 font-medium block flex items-center gap-1">
                          <Shield className="w-3.5 h-3.5" /> Người nhận bàn giao mặc định:
                        </span>
                        <span className="text-sm font-bold text-gray-900">{emp?.backupEmployeeName || 'Chưa chỉ định'}</span>
                      </div>
                    </div>
                  </div>

                  {/* THÔNG TIN CÔNG VIỆC CƠ BẢN */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-3 border-b border-gray-100 flex items-center gap-2">
                      <Briefcase className="w-5 h-5 text-gray-600" /> Thông tin Vận hành & Chấm công
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 text-sm">
                      <div>
                        <span className="text-xs text-gray-500 block">Ngày bắt đầu làm việc</span>
                        <span className="font-semibold text-gray-900">{emp?.startDate ? emp.startDate.split('T')[0] : 'N/A'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Hình thức làm việc</span>
                        <span className="font-semibold text-gray-900">{emp?.employeeType || 'STANDARD'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Miễn điểm danh</span>
                        <span className="font-semibold text-gray-900">{emp?.exemptPunch ? 'Có' : 'Không'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Tài khoản phần mềm</span>
                        <span className="font-semibold text-gray-900 font-mono">{emp?.username ? `@${emp.username}` : 'Chưa cấp'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: ĐỊNH DANH, NGÂN HÀNG & THUẾ */}
              {activeTab === 'identity' && (
                <div className="space-y-6">
                  {/* FORM ĐỊNH DANH & NGÂN HÀNG */}
                  <form onSubmit={handleSaveProfile} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
                        <CreditCard className="w-5 h-5 text-red-600" /> Thông tin Pháp lý & Tài khoản Ngân hàng
                      </h3>
                      {!readOnly && (
                        <button
                          type="submit"
                          disabled={savingProfile}
                          className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-semibold transition shadow-sm disabled:opacity-50"
                        >
                          {savingProfile ? 'Đang lưu...' : 'Lưu Thay đổi'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Số CCCD / CMND *</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.identityNumber || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, identityNumber: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm font-mono focus:ring-2 focus:ring-red-500"
                          placeholder="Ví dụ: 079..."
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Ngày cấp</label>
                        <input
                          type="date"
                          disabled={readOnly}
                          value={editingProfile.identityIssueDate ? editingProfile.identityIssueDate.split('T')[0] : ''}
                          onChange={e => setEditingProfile({ ...editingProfile, identityIssueDate: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Nơi cấp</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.identityIssuePlace || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, identityIssuePlace: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                          placeholder="Ví dụ: Cục CSQLHC về TTXH"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Mã số thuế cá nhân (MST)</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.taxCode || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, taxCode: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm font-mono focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Số tài khoản Ngân hàng</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.bankAccountNumber || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, bankAccountNumber: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm font-mono focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Tên Ngân hàng & Chi nhánh</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.bankName || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, bankName: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                          placeholder="Ví dụ: Vietcombank CN Tân Bình"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Địa chỉ thường trú</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.permanentAddress || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, permanentAddress: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Nơi ở hiện nay</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.currentAddress || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, currentAddress: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-gray-100">
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Liên hệ khẩn cấp (Họ tên)</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.emergencyContactName || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, emergencyContactName: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">SĐT khẩn cấp</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.emergencyContactPhone || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, emergencyContactPhone: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-700 block mb-1">Mối quan hệ</label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={editingProfile.emergencyRelation || ''}
                          onChange={e => setEditingProfile({ ...editingProfile, emergencyRelation: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-red-500"
                          placeholder="Ví dụ: Bố, Mẹ, Vợ..."
                        />
                      </div>
                    </div>
                  </form>

                  {/* BẢNG NGƯỜI PHỤ THUỘC GIẢM TRỪ GIA CẢNH */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <div>
                        <h3 className="font-bold text-gray-900 text-base">Người Phụ thuộc Giảm trừ Gia cảnh Thuế TNCN</h3>
                        <p className="text-xs text-gray-500">Khai báo hồ sơ người phụ thuộc kèm giấy tờ khai sinh/CCCD minh chứng</p>
                      </div>
                      {!readOnly && (
                        <button
                          onClick={() => setShowAddDep(true)}
                          className="px-3 py-1.5 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                        >
                          <Plus className="w-3.5 h-3.5" /> Thêm Người phụ thuộc
                        </button>
                      )}
                    </div>

                    {showAddDep && (
                      <form onSubmit={handleAddDependent} className="mt-4 p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Họ và tên *</label>
                            <input
                              type="text"
                              required
                              value={depName}
                              onChange={e => setDepName(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Quan hệ *</label>
                            <select
                              value={depRel}
                              onChange={e => setDepRel(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            >
                              <option value="Con">Con</option>
                              <option value="Bố/Mẹ">Bố/Mẹ</option>
                              <option value="Vợ/Chồng">Vợ/Chồng</option>
                              <option value="Khác">Khác</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Ngày sinh</label>
                            <input
                              type="date"
                              value={depDob}
                              onChange={e => setDepDob(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Số CCCD / Giấy khai sinh</label>
                            <input
                              type="text"
                              value={depIdNo}
                              onChange={e => setDepIdNo(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">MST người phụ thuộc</label>
                            <input
                              type="text"
                              value={depTax}
                              onChange={e => setDepTax(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Hiệu lực từ *</label>
                            <input
                              type="date"
                              required
                              value={depFrom}
                              onChange={e => setDepFrom(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Đến ngày</label>
                            <input
                              type="date"
                              value={depTo}
                              onChange={e => setDepTo(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAddDep(false)}
                            className="px-3 py-1.5 border rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={savingDep}
                            className="px-4 py-1.5 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                          >
                            {savingDep ? 'Đang lưu...' : 'Lưu Người phụ thuộc'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="overflow-x-auto mt-4">
                      <table className="w-full text-left text-xs border border-gray-200 rounded-lg overflow-hidden">
                        <thead className="bg-gray-100 text-gray-700 uppercase font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Họ và tên</th>
                            <th className="py-2.5 px-3">Quan hệ</th>
                            <th className="py-2.5 px-3">Ngày sinh</th>
                            <th className="py-2.5 px-3">CCCD/Khai sinh</th>
                            <th className="py-2.5 px-3">Hiệu lực</th>
                            <th className="py-2.5 px-3">Minh chứng</th>
                            {!readOnly && <th className="py-2.5 px-3 text-right">Thao tác</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {data?.dependents && data.dependents.length > 0 ? (
                            data.dependents.map(d => (
                              <tr key={d.id} className="hover:bg-gray-50/70">
                                <td className="py-2.5 px-3 font-semibold text-gray-900">{d.fullName}</td>
                                <td className="py-2.5 px-3">{d.relationship}</td>
                                <td className="py-2.5 px-3 text-gray-600">{d.dateOfBirth ? d.dateOfBirth.split('T')[0] : '—'}</td>
                                <td className="py-2.5 px-3 font-mono">{d.identityOrBirthCertNo || '—'}</td>
                                <td className="py-2.5 px-3">
                                  {d.effectiveFrom ? d.effectiveFrom.split('T')[0] : ''} {d.effectiveTo ? `→ ${d.effectiveTo.split('T')[0]}` : '(Không thời hạn)'}
                                </td>
                                <td className="py-2.5 px-3">
                                  {d.attachmentUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => setLightboxUrl(d.attachmentUrl!)}
                                      className="text-red-600 hover:text-red-800 font-semibold inline-flex items-center gap-1"
                                    >
                                      <FileText className="w-3.5 h-3.5" /> Xem tệp
                                    </button>
                                  ) : (
                                    !readOnly && (
                                      <label className="cursor-pointer text-gray-500 hover:text-red-600 inline-flex items-center gap-1">
                                        <Upload className="w-3.5 h-3.5" /> Tải lên
                                        <input
                                          type="file"
                                          className="hidden"
                                          accept="image/*,.pdf"
                                          onChange={e => {
                                            if (e.target.files && e.target.files[0]) {
                                              handleUploadDepAttachment(d.id, e.target.files[0]);
                                            }
                                          }}
                                        />
                                      </label>
                                    )
                                  )}
                                </td>
                                {!readOnly && (
                                  <td className="py-2.5 px-3 text-right">
                                    <button
                                      onClick={() => handleDeleteDependent(d.id)}
                                      className="text-gray-400 hover:text-red-600 transition"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={7} className="text-center py-6 text-gray-400">
                                Chưa đăng ký người phụ thuộc giảm trừ gia cảnh.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: HỢP ĐỒNG & BẢO HIỂM */}
              {activeTab === 'contracts' && (
                <div className="space-y-6">
                  {/* HỢP ĐỒNG HIỆN TẠI */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-3 border-b border-gray-100 flex items-center gap-2">
                      <Shield className="w-5 h-5 text-red-600" /> Hợp đồng Lao động Hiện hành
                    </h3>

                    {data?.activeContract ? (
                      <div className="mt-4 p-4 bg-emerald-50/60 rounded-xl border border-emerald-200">
                        <div className="flex items-center justify-between pb-2 border-b border-emerald-100">
                          <div>
                            <span className="text-xs text-emerald-800 font-bold uppercase tracking-wider">Hợp đồng Đang hiệu lực</span>
                            <h4 className="text-base font-extrabold text-emerald-950 font-mono">
                              Số: {data.activeContract.contractNumber}
                            </h4>
                          </div>
                          <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-emerald-200 text-emerald-900">
                            {data.activeContract.contractType}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3 text-sm">
                          <div>
                            <span className="text-xs text-emerald-700 block">Lương cơ bản</span>
                            <span className="font-bold text-emerald-950">{data.activeContract.baseSalary.toLocaleString('vi-VN')} đ</span>
                          </div>
                          <div>
                            <span className="text-xs text-emerald-700 block">Phụ cấp</span>
                            <span className="font-bold text-emerald-950">{data.activeContract.allowanceTotal.toLocaleString('vi-VN')} đ</span>
                          </div>
                          <div>
                            <span className="text-xs text-emerald-700 block">Ngày hiệu lực</span>
                            <span className="font-semibold text-emerald-900">{data.activeContract.effectiveDate.split('T')[0]}</span>
                          </div>
                          <div>
                            <span className="text-xs text-emerald-700 block">Ngày hết hạn</span>
                            <span className="font-semibold text-emerald-900">
                              {data.activeContract.expiryDate ? data.activeContract.expiryDate.split('T')[0] : 'Không xác định'}
                            </span>
                          </div>
                        </div>
                        {data.activeContract.scanFileUrl && (
                          <div className="mt-3 pt-3 border-t border-emerald-100 flex justify-end">
                            <a
                              href={data.activeContract.scanFileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-emerald-800 hover:text-emerald-950 font-bold inline-flex items-center gap-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> Xem Bản Scan Hợp đồng Ký kết
                            </a>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="py-4 text-center text-sm text-gray-400">Chưa có hợp đồng nào ở trạng thái hiệu lực (ACTIVE).</p>
                    )}

                    {/* DANH SÁCH TẤT CẢ HỢP ĐỒNG / PHỤ LỤC */}
                    <div className="overflow-x-auto mt-4">
                      <table className="w-full text-left text-xs border border-gray-200 rounded-lg overflow-hidden">
                        <thead className="bg-gray-100 text-gray-700 uppercase font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Số HĐ</th>
                            <th className="py-2.5 px-3">Loại hợp đồng</th>
                            <th className="py-2.5 px-3">Ngày ký</th>
                            <th className="py-2.5 px-3">Lương cơ bản</th>
                            <th className="py-2.5 px-3">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {data?.contracts && data.contracts.length > 0 ? (
                            data.contracts.map(c => (
                              <tr key={c.id} className="hover:bg-gray-50/70">
                                <td className="py-2.5 px-3 font-mono font-bold text-gray-900">{c.contractNumber}</td>
                                <td className="py-2.5 px-3 font-medium">{c.contractType}</td>
                                <td className="py-2.5 px-3 text-gray-600">{c.signDate ? c.signDate.split('T')[0] : ''}</td>
                                <td className="py-2.5 px-3 font-semibold">{c.baseSalary.toLocaleString('vi-VN')} đ</td>
                                <td className="py-2.5 px-3">
                                  <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                                    c.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'
                                  }`}>
                                    {c.status}
                                  </span>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="text-center py-4 text-gray-400">Không có dữ liệu hợp đồng.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* THÔNG TIN BẢO HIỂM XÃ HỘI & Y TẾ */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-3 border-b border-gray-100 flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-red-600" /> Sổ BHXH & Thẻ BHYT
                    </h3>

                    {data?.insurance ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 text-sm">
                        <div>
                          <span className="text-xs text-gray-500 block">Mã số Sổ BHXH</span>
                          <span className="font-mono font-bold text-gray-900">{data.insurance.socialInsuranceNo || 'Chưa cập nhật'}</span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">Số thẻ BHYT</span>
                          <span className="font-mono font-bold text-gray-900">{data.insurance.healthInsuranceNo || 'Chưa cập nhật'}</span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">Nơi KCB Ban đầu</span>
                          <span className="font-semibold text-gray-900">{data.insurance.hospitalName || '—'}</span>
                          <span className="text-xs text-gray-400 block font-mono">Mã BV: {data.insurance.hospitalCode || '—'}</span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">Lương đóng BHXH</span>
                          <span className="font-bold text-red-600">{data.insurance.currentInsuredSalary.toLocaleString('vi-VN')} đ</span>
                        </div>
                      </div>
                    ) : (
                      <p className="py-4 text-center text-sm text-gray-400">Chưa có thông tin sổ BHXH của nhân viên này.</p>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: BẰNG CẤP & CHỨNG CHỈ */}
              {activeTab === 'certificates' && (
                <div className="space-y-6">
                  {/* TRÌNH ĐỘ HỌC VẤN */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-3 border-b border-gray-100 flex items-center gap-2">
                      <GraduationCap className="w-5 h-5 text-red-600" /> Trình độ Học vấn & Đào tạo
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 text-sm">
                      <div>
                        <span className="text-xs text-gray-500 block">Trình độ chuyên môn</span>
                        <span className="font-semibold text-gray-900">{data?.profile?.educationLevel || 'Đại học / Cao đẳng'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Chuyên ngành</span>
                        <span className="font-semibold text-gray-900">{data?.profile?.major || 'Sư phạm / Quản trị'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Trường đào tạo</span>
                        <span className="font-semibold text-gray-900">{data?.profile?.university || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* KHO CHỨNG CHỈ NGHỀ NGHIỆP & CHỨNG NHẬN SUPERBRAIN */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <div>
                        <h3 className="font-bold text-gray-900 text-base">Chứng chỉ Sư phạm & Nghiệp vụ Superbrain</h3>
                        <p className="text-xs text-gray-500">Quản lý và tra cứu chứng nhận đào tạo giảng dạy toán trí tuệ</p>
                      </div>
                      {!readOnly && (
                        <button
                          onClick={() => setShowAddCert(true)}
                          className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                        >
                          <Plus className="w-3.5 h-3.5" /> Thêm Chứng chỉ Mới
                        </button>
                      )}
                    </div>

                    {showAddCert && (
                      <form onSubmit={handleAddCertificate} className="mt-4 p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Tên Chứng chỉ / Bằng cấp *</label>
                            <input
                              type="text"
                              required
                              value={certName}
                              onChange={e => setCertName(e.target.value)}
                              placeholder="Ví dụ: Chứng chỉ Giáo viên Superbrain Level 1"
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Đơn vị cấp</label>
                            <input
                              type="text"
                              value={certIssuer}
                              onChange={e => setCertIssuer(e.target.value)}
                              placeholder="Ví dụ: Viện Đào tạo Superbrain Việt Nam"
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Ngày cấp</label>
                            <input
                              type="date"
                              value={certIssueDate}
                              onChange={e => setCertIssueDate(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">Ngày hết hạn</label>
                            <input
                              type="date"
                              value={certExpiryDate}
                              onChange={e => setCertExpiryDate(e.target.value)}
                              className="w-full px-3 py-1.5 border rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">File đính kèm (Ảnh/PDF)</label>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)}
                              className="w-full text-xs text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-gray-200 hover:file:bg-gray-300"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAddCert(false)}
                            className="px-3 py-1.5 border rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={savingCert}
                            className="px-4 py-1.5 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                          >
                            {savingCert ? 'Đang tải lên...' : 'Lưu Chứng chỉ'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                      {parsedCertificates.length > 0 ? (
                        parsedCertificates.map(c => (
                          <div key={c.id} className="p-4 bg-white rounded-xl border border-gray-200 hover:border-red-300 transition shadow-sm flex flex-col justify-between">
                            <div>
                              <div className="flex items-start justify-between">
                                <h4 className="font-bold text-sm text-gray-900">{c.name}</h4>
                                {!readOnly && (
                                  <button
                                    onClick={() => handleDeleteCertificate(c.id)}
                                    className="text-gray-400 hover:text-red-600 transition"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                              <p className="text-xs text-gray-500 mt-0.5">{c.issuer || 'Đơn vị cấp: N/A'}</p>
                              <div className="text-[11px] text-gray-400 mt-2">
                                Ngày cấp: {c.issueDate || '—'} {c.expiryDate ? `• Hết hạn: ${c.expiryDate}` : ''}
                              </div>
                            </div>

                            {c.fileUrl && (
                              <div className="mt-3 pt-3 border-t border-gray-100 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(c.fileUrl!)}
                                  className="text-xs text-red-600 hover:text-red-700 font-semibold inline-flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" /> Xem chứng chỉ (Ảnh/PDF)
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="col-span-2 text-center py-8 text-gray-400 border border-dashed rounded-xl">
                          Chưa có bằng cấp hoặc chứng chỉ nào được tải lên.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'assets' && (
                <section className="space-y-4">
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-blue-900">
                      <Package className="h-4 w-4" /> Tài sản đang cấp phát
                    </h3>
                    <p className="mt-1 text-xs text-blue-800">Đối chiếu thiết bị, SIM và quyền truy cập cần thu hồi khi nhân sự nghỉ việc.</p>
                  </div>
                  {assetsLoading ? (
                    <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">Đang tải tài sản...</div>
                  ) : assets.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">Nhân sự hiện không có tài sản được cấp phát.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                      <table className="w-full min-w-[640px] text-left text-xs">
                        <thead className="border-b bg-gray-50 text-[10px] uppercase text-gray-500">
                          <tr>
                            <th className="px-4 py-3">Mã / tên tài sản</th>
                            <th className="px-4 py-3">Nhóm</th>
                            <th className="px-4 py-3">Thông tin định danh</th>
                            <th className="px-4 py-3">Bộ phận</th>
                            <th className="px-4 py-3">Ngày cấp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {assets.map(asset => (
                            <tr key={asset.id}>
                              <td className="px-4 py-3">
                                <span className="block font-mono font-bold text-gray-600">{asset.assetCode}</span>
                                <span className="mt-1 block font-semibold text-gray-900">{asset.assetName}</span>
                              </td>
                              <td className="px-4 py-3 text-gray-700">{asset.category}</td>
                              <td className="px-4 py-3 text-gray-700">{asset.identifierInfo || asset.specifications || '—'}</td>
                              <td className="px-4 py-3 text-gray-700">{asset.currentDepartmentName || '—'}</td>
                              <td className="px-4 py-3 text-gray-700">{asset.assignedDate ? new Date(asset.assignedDate).toLocaleDateString('vi-VN') : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* TAB 5: DÒNG THỜI GIAN CÔNG TÁC & PHÉP NĂM */}
              {activeTab === 'career' && (
                <div className="space-y-6">
                  {/* QUỸ PHÉP NĂM */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-3 border-b border-gray-100 flex items-center gap-2">
                      <Calendar className="w-5 h-5 text-red-600" /> Quỹ Phép Năm (Năm {data?.leaveFund?.year || new Date().getFullYear()})
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-4 text-sm text-center">
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <span className="text-xs text-gray-500 block">Phép năm</span>
                        <span className="font-extrabold text-base text-gray-900">{data?.leaveFund?.annualOpening || 0}</span>
                      </div>
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <span className="text-xs text-gray-500 block">Phép chuyển sang</span>
                        <span className="font-extrabold text-base text-gray-900">{data?.leaveFund?.carryOpening || 0}</span>
                      </div>
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <span className="text-xs text-gray-500 block">Phép bù</span>
                        <span className="font-extrabold text-base text-gray-900">{data?.leaveFund?.compOpening || 0}</span>
                      </div>
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-100">
                        <span className="text-xs text-amber-700 font-semibold block">Đã nghỉ</span>
                        <span className="font-extrabold text-base text-amber-800">{data?.leaveFund?.totalUsed || 0}</span>
                      </div>
                      <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                        <span className="text-xs text-emerald-700 font-semibold block">Còn lại</span>
                        <span className="font-extrabold text-base text-emerald-900">{data?.leaveFund?.totalAvailable || 0}</span>
                      </div>
                    </div>
                  </div>

                  {/* TIMELINE DÒNG THỜI GIAN CÔNG TÁC */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <h3 className="font-bold text-gray-900 text-base pb-4 border-b border-gray-100 flex items-center gap-2">
                      <Clock className="w-5 h-5 text-red-600" /> Dòng Thời gian Quá trình Công tác (Career Timeline)
                    </h3>

                    {data?.careerHistories && data.careerHistories.length > 0 ? (
                      <div className="relative pl-6 mt-4 border-l-2 border-red-500/40 space-y-6">
                        {data.careerHistories.map(item => (
                          <div key={item.id} className="relative group">
                            {/* Chấm tròn mốc thời gian */}
                            <div className="absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full bg-red-600 border-2 border-white shadow-md"></div>

                            <div className="bg-gray-50/80 p-3.5 rounded-xl border border-gray-200 group-hover:border-red-300 transition">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-red-100 text-red-800 font-mono">
                                  {item.eventType}
                                </span>
                                <span className="text-xs text-gray-400 font-semibold">
                                  {item.effectiveDate ? item.effectiveDate.split('T')[0] : ''}
                                </span>
                              </div>
                              <p className="text-sm font-semibold text-gray-900 mt-2">{item.description}</p>
                              {item.decisionNumber && (
                                <p className="text-xs text-gray-500 font-mono mt-0.5">Số QĐ: {item.decisionNumber}</p>
                              )}
                              {item.oldSalary && item.newSalary && (
                                <div className="mt-2 text-xs flex items-center gap-2 text-gray-600 bg-white p-2 rounded border border-gray-100">
                                  <span>Lương cũ: <b>{item.oldSalary.toLocaleString('vi-VN')} đ</b></span>
                                  <ArrowRight className="w-3.5 h-3.5 text-red-500" />
                                  <span>Lương mới: <b className="text-emerald-700">{item.newSalary.toLocaleString('vi-VN')} đ</b></span>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="py-8 text-center text-sm text-gray-400">Chưa có bản ghi sự kiện công tác nào.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* LIGHTBOX PREVIEW MODAL */}
        {lightboxUrl && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setLightboxUrl(null)}>
            <div className="relative max-w-4xl max-h-[90vh] bg-white rounded-xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
              <button
                onClick={() => setLightboxUrl(null)}
                className="absolute top-2 right-2 p-1.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition"
              >
                <X className="w-5 h-5" />
              </button>
              {lightboxUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe src={lightboxUrl} title="Document" className="w-[80vw] h-[80vh]" />
              ) : (
                <img src={lightboxUrl} alt="Document" className="max-w-full max-h-[85vh] object-contain" />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
