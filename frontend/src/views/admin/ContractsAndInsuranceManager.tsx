import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LaborContract, SocialInsurance, InsuranceHistory, Employee } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import {
  Shield,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Upload,
  ExternalLink,
  Search,
  Calendar,
  CreditCard,
  RefreshCw,
  Clock,
  Check,
  FileSpreadsheet
} from 'lucide-react';

interface ContractsAndInsuranceManagerProps {
  onBack?: () => void;
}

export const ContractsAndInsuranceManager: React.FC<ContractsAndInsuranceManagerProps> = () => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'contracts' | 'insurances' | 'histories'>('contracts');

  // Contracts State
  const [contracts, setContracts] = useState<LaborContract[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(true);
  const [contractFilter, setContractFilter] = useState<'ALL' | 'EXPIRING' | 'OFFICIAL' | 'PROBATION' | 'APPENDIX'>('ALL');
  const [contractSearch, setContractSearch] = useState('');

  // Add / Edit Contract Modal
  const [showContractModal, setShowContractModal] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<number>(0);
  const [contractNo, setContractNo] = useState('');
  const [contractType, setContractType] = useState<'PROBATION' | 'FIXED_1Y' | 'FIXED_3Y' | 'INDEFINITE' | 'COLLABORATOR' | 'APPENDIX'>('FIXED_1Y');
  const [signDate, setSignDate] = useState(new Date().toISOString().split('T')[0]);
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [expiryDate, setExpiryDate] = useState('');
  const [baseSalary, setBaseSalary] = useState<number>(10000000);
  const [allowanceTotal, setAllowanceTotal] = useState<number>(1500000);
  const [parentContractId, setParentContractId] = useState<number | undefined>(undefined);
  const [savingContract, setSavingContract] = useState(false);

  // Insurances State
  const [insurances, setInsurances] = useState<SocialInsurance[]>([]);
  const [loadingInsurances, setLoadingInsurances] = useState(true);
  const [insuranceSearch, setInsuranceSearch] = useState('');

  // Edit Insurance Modal
  const [editingIns, setEditingIns] = useState<SocialInsurance | null>(null);
  const [insNo, setInsNo] = useState('');
  const [healthNo, setHealthNo] = useState('');
  const [hospitalCode, setHospitalCode] = useState('');
  const [hospitalName, setHospitalName] = useState('');
  const [bookStatus, setBookStatus] = useState<any>('COMPANY_HOLDING');
  const [insuredSalary, setInsuredSalary] = useState<number>(5000000);
  const [isPart, setIsPart] = useState(true);
  const [savingIns, setSavingIns] = useState(false);

  // Insurance Histories & Scanner State
  const [histories, setHistories] = useState<InsuranceHistory[]>([]);
  const [loadingHistories, setLoadingHistories] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [scanning, setScanning] = useState(false);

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

  const fetchContracts = async () => {
    if (!selectedCompany) return;
    setLoadingContracts(true);
    try {
      const res = await api.get<LaborContract[]>(`/hrm/contracts?companyId=${selectedCompany.id}`);
      setContracts(res.data);
    } catch {
      toast.error('Lỗi khi tải danh sách hợp đồng.');
    } finally {
      setLoadingContracts(false);
    }
  };

  const fetchInsurances = async () => {
    if (!selectedCompany) return;
    setLoadingInsurances(true);
    try {
      const res = await api.get<SocialInsurance[]>(`/hrm/insurances?companyId=${selectedCompany.id}`);
      setInsurances(res.data);
    } catch {
      toast.error('Lỗi khi tải thông tin bảo hiểm.');
    } finally {
      setLoadingInsurances(false);
    }
  };

  const fetchHistories = async () => {
    if (!selectedCompany) return;
    setLoadingHistories(true);
    try {
      const res = await api.get<InsuranceHistory[]>(`/hrm/insurances/histories?companyId=${selectedCompany.id}&month=${selectedMonth}`);
      setHistories(res.data);
    } catch {
      toast.error('Lỗi khi tải biến động bảo hiểm.');
    } finally {
      setLoadingHistories(false);
    }
  };

  useEffect(() => {
    if (selectedCompany) {
      fetchEmployees();
      if (activeTab === 'contracts') fetchContracts();
      else if (activeTab === 'insurances') fetchInsurances();
      else if (activeTab === 'histories') fetchHistories();
    }
  }, [selectedCompany?.id, activeTab, selectedMonth]);

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractNo.trim()) {
      toast.error('Vui lòng nhập số hợp đồng.');
      return;
    }
    setSavingContract(true);
    try {
      await api.post('/hrm/contracts', {
        employeeId: selectedEmpId,
        parentContractId: contractType === 'APPENDIX' ? parentContractId : null,
        contractNumber: contractNo.trim(),
        contractType,
        signDate,
        effectiveDate,
        expiryDate: expiryDate || null,
        baseSalary,
        allowanceTotal,
        status: 'ACTIVE'
      });
      toast.success('Tạo hợp đồng thành công và đã tự động đồng bộ hồ sơ nhân sự!');
      setShowContractModal(false);
      setContractNo('');
      fetchContracts();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi tạo hợp đồng.');
    } finally {
      setSavingContract(false);
    }
  };

  const handleActivateContract = async (id: number) => {
    try {
      await api.post(`/hrm/contracts/${id}/activate`);
      toast.success('Kích hoạt hợp đồng thành công! Đã tự động cập nhật trạng thái nhân viên chính thức và đề xuất BHXH.');
      fetchContracts();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi kích hoạt hợp đồng.');
    }
  };

  const handleUploadContractScan = async (id: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      await api.post(`/hrm/contracts/${id}/upload-scan`, formData);
      toast.success('Tải lên bản scan hợp đồng thành công!');
      fetchContracts();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi tải bản scan.');
    }
  };

  const handleSaveInsurance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIns) return;
    setSavingIns(true);
    try {
      await api.put(`/hrm/insurances/${editingIns.employeeId}`, {
        socialInsuranceNo: insNo.trim() || null,
        healthInsuranceNo: healthNo.trim() || null,
        hospitalCode: hospitalCode.trim() || null,
        hospitalName: hospitalName.trim() || null,
        bookStatus,
        currentInsuredSalary: insuredSalary,
        isParticipating: isPart
      });
      toast.success('Cập nhật thông tin BHXH/BHYT thành công!');
      setEditingIns(null);
      fetchInsurances();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi cập nhật bảo hiểm.');
    } finally {
      setSavingIns(false);
    }
  };

  const handleOpenEditInsurance = (ins: SocialInsurance) => {
    setEditingIns(ins);
    setInsNo(ins.socialInsuranceNo || '');
    setHealthNo(ins.healthInsuranceNo || '');
    setHospitalCode(ins.hospitalCode || '');
    setHospitalName(ins.hospitalName || '');
    setBookStatus(ins.bookStatus || 'COMPANY_HOLDING');
    setInsuredSalary(ins.currentInsuredSalary || 5000000);
    setIsPart(ins.isParticipating);
  };

  const handleScanMonthlyAttendance = async () => {
    if (!selectedCompany) return;
    setScanning(true);
    try {
      const res = await api.post<any>(`/hrm/insurances/scan-monthly?companyId=${selectedCompany.id}&month=${selectedMonth}`);
      toast.success(`Quét xong! Đã kiểm tra ${res.data.totalEmployeesChecked} nhân sự, phát hiện ${res.data.flaggedCount} trường hợp nghỉ KL >= 14 ngày, tạo mới ${res.data.newSuggestionsCreated} đề xuất Báo giảm BHXH.`);
      fetchHistories();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi quét công tự động.');
    } finally {
      setScanning(false);
    }
  };

  const handleUpdateHistoryStatus = async (id: number, status: string) => {
    try {
      await api.put(`/hrm/insurances/histories/${id}/status`, { status });
      toast.success(`Đã cập nhật trạng thái biến động thành: ${status}`);
      fetchHistories();
    } catch {
      toast.error('Lỗi khi cập nhật trạng thái.');
    }
  };

  // Calculations for dates and filters
  const today = new Date().toISOString().split('T')[0];
  const target30Days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const expiringCount = contracts.filter(
    c => c.status === 'ACTIVE' && c.expiryDate && c.expiryDate >= today && c.expiryDate <= target30Days
  ).length;
  const activeCount = contracts.filter(c => c.status === 'ACTIVE').length;
  const participatingCount = insurances.filter(i => i.isParticipating).length;

  const filteredContracts = contracts.filter(c => {
    const kw = contractSearch.toLowerCase();
    const matchKw = (c.contractNumber || '').toLowerCase().includes(kw) ||
                    (c.employeeCode || '').toLowerCase().includes(kw) ||
                    (c.employeeName || '').toLowerCase().includes(kw);
    if (!matchKw) return false;

    if (contractFilter === 'EXPIRING') {
      return c.status === 'ACTIVE' && c.expiryDate && c.expiryDate >= today && c.expiryDate <= target30Days;
    }
    if (contractFilter === 'OFFICIAL') {
      return c.contractType === 'FIXED_1Y' || c.contractType === 'FIXED_3Y' || c.contractType === 'INDEFINITE';
    }
    if (contractFilter === 'PROBATION') {
      return c.contractType === 'PROBATION';
    }
    if (contractFilter === 'APPENDIX') {
      return c.contractType === 'APPENDIX';
    }
    return true;
  });

  const getContractTypeBadge = (type: string) => {
    switch (type) {
      case 'INDEFINITE':
        return <span className="badge badge-success">Vô thời hạn</span>;
      case 'FIXED_1Y':
        return <span className="badge badge-primary">Xác định 1 năm</span>;
      case 'FIXED_3Y':
        return <span className="badge badge-primary">Xác định 3 năm</span>;
      case 'PROBATION':
        return <span className="badge badge-warning">Thử việc</span>;
      case 'APPENDIX':
        return <span className="badge badge-neutral">Phụ lục HĐ</span>;
      case 'COLLABORATOR':
        return <span className="badge badge-neutral">Cộng tác viên</span>;
      default:
        return <span className="badge badge-neutral">{type}</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <span className="badge badge-success">Hiệu lực</span>;
      case 'DRAFT':
        return <span className="badge badge-neutral">Bản nháp</span>;
      case 'EXPIRED':
        return <span className="badge badge-warning">Hết hạn</span>;
      case 'TERMINATED':
        return <span className="badge badge-danger">Đã chấm dứt</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  const getBookStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPANY_HOLDING':
        return <span className="badge badge-primary">Công ty giữ</span>;
      case 'EMPLOYEE_HOLDING':
        return <span className="badge badge-neutral">Nhân viên giữ</span>;
      case 'MERGING':
        return <span className="badge badge-warning">Đang gộp sổ</span>;
      case 'FINALIZED':
        return <span className="badge badge-success">Đã chốt sổ</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  if (!selectedCompany) {
    return (
      <div className="p-10 text-center text-slate-500 text-sm">
        Vui lòng chọn một Hội sở làm việc trên thanh Navbar để quản lý Hợp đồng Lao động & Bảo hiểm xã hội.
      </div>
    );
  }

  return (
    <div className="admin-page-shell space-y-6 animate-in fade-in duration-200">
      {/* 1. TOP HEADER */}
      <PageHeader
        className="admin-page-header"
        icon={Shield}
        title="Quản Lý Hợp Đồng Lao Động & BHXH/BHYT"
        subtitle="Quản lý vòng đời hợp đồng lao động, tự động cảnh báo hợp đồng sắp hết hạn."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'contracts' && (
              <button
                className="btn btn-primary btn-sm flex items-center gap-1.5"
                onClick={() => setShowContractModal(true)}
              >
                <Plus size={15} />
                <span>Thêm hợp đồng</span>
              </button>
            )}
            {activeTab === 'histories' && (
              <button
                className="btn btn-danger btn-sm flex items-center gap-1.5"
                onClick={handleScanMonthlyAttendance}
                disabled={scanning}
              >
                <RefreshCw size={15} className={scanning ? 'animate-spin' : ''} />
                <span>{scanning ? 'Đang quét...' : 'Quét công đối chiếu KL'}</span>
              </button>
            )}
            <button
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
              onClick={() => {
                if (activeTab === 'contracts') fetchContracts();
                else if (activeTab === 'insurances') fetchInsurances();
                else fetchHistories();
              }}
              title="Tải lại dữ liệu"
            >
              <RefreshCw size={14} />
              <span>Làm mới</span>
            </button>
          </div>
        }
      />

      {/* 2. 4 STAT CARDS TỔNG QUAN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4 mt-4">
        {/* Card 1: Tổng Hợp Đồng */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Tổng Hợp Đồng Lao Động</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{contracts.length}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">hồ sơ</span>
            </div>
            <div className="text-[11px] text-[#0056B3] mt-0.5 font-semibold">{selectedCompany.name}</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <FileText className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>

        {/* Card 2: Đang Hiệu Lực */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">Đang Hiệu Lực (ACTIVE)</span>
            <div className="text-2xl font-black text-emerald-700 mt-1">{activeCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">/ {contracts.length}</span>
            </div>
            <div className="text-[11px] text-emerald-600 mt-0.5 font-medium">
              {contracts.filter(c => c.contractType === 'INDEFINITE').length} vô thời hạn • {contracts.filter(c => c.contractType === 'FIXED_1Y' || c.contractType === 'FIXED_3Y').length} có thời hạn
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
        </div>

        {/* Card 3: Sắp Hết Hạn */}
        <div className={`card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between ${expiringCount > 0 ? 'border-amber-300 bg-amber-50/40' : ''}`}>
          <div>
            <span className={`text-[11px] font-bold uppercase tracking-wider block ${expiringCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>Sắp Hết Hạn (30 Ngày)</span>
            <div className={`text-2xl font-black mt-1 ${expiringCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>{expiringCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">hợp đồng</span>
            </div>
            <div className={`text-[11px] mt-0.5 font-medium ${expiringCount > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
              {expiringCount > 0 ? '⚠️ Cần lập phụ lục hoặc tái ký' : '✓ Không có cận hạn'}
            </div>
          </div>
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${expiringCount > 0 ? 'bg-amber-100 border-amber-300' : 'bg-slate-50 border-slate-200'}`}>
            <AlertTriangle className={`w-5 h-5 ${expiringCount > 0 ? 'text-amber-700' : 'text-slate-400'}`} />
          </div>
        </div>

        {/* Card 4: Tham Gia BHXH */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Tham Gia BHXH / BHYT</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{participatingCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">/ {insurances.length} NV</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
              Độ bao phủ: <strong className="text-[#0056B3]">{insurances.length > 0 ? Math.round(participatingCount / insurances.length * 100) : 0}%</strong> chính thức
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <CreditCard className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>
      </div>

      {/* 3. TABS SWITCHER ĐỒNG BỘ */}
      <div className="flex gap-2 border-b border-slate-200 pb-0 flex-wrap">
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${activeTab === 'contracts' ? 'border-[#0056B3] text-[#0056B3] bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setActiveTab('contracts')}
        >
          <FileText size={15} />
          <span>Hợp Đồng Lao Động ({contracts.length})</span>
          {expiringCount > 0 && (
            <span className="bg-amber-100 text-amber-800 text-[11px] font-black px-1.5 py-0.5 rounded-full ml-1">
              {expiringCount} sắp hết hạn
            </span>
          )}
        </button>
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${activeTab === 'insurances' ? 'border-[#0056B3] text-[#0056B3] bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setActiveTab('insurances')}
        >
          <CreditCard size={15} />
          <span>Sổ BHXH & Thẻ BHYT ({insurances.length})</span>
        </button>
        <button
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${activeTab === 'histories' ? 'border-[#0056B3] text-[#0056B3] bg-blue-50/50' : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
          onClick={() => setActiveTab('histories')}
        >
          <RefreshCw size={15} />
          <span>Biến Động BHXH & Đối Chiếu Nghỉ KL ({histories.length})</span>
        </button>
      </div>

      {/* TAB 1: HỢP ĐỒNG LAO ĐỘNG */}
      {activeTab === 'contracts' && (
        <div className="space-y-4">
          {/* CẢNH BÁO HỢP ĐỒNG SẮP HẾT HẠN 30 NGÀY NỔI BẬT */}
          {expiringCount > 0 && (
            <div className="flex items-center justify-between gap-3 flex-wrap p-3.5 bg-amber-50 border border-amber-200 rounded-xl shadow-2xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                </div>
                <div className="text-sm text-amber-900 leading-snug">
                  <span className="font-black">CẢNH BÁO HẾT HẠN HỢP ĐỒNG:</span> Hiện có{' '}
                  <strong className="underline">{expiringCount} hợp đồng lao động</strong> sẽ hết hạn trong vòng 30 ngày tới. Vui lòng tiến hành đánh giá tái ký hoặc ký phụ lục gia hạn hợp đồng kịp thời.
                </div>
              </div>
              <button
                className="btn btn-sm flex items-center gap-1.5 shrink-0"
                style={{ backgroundColor: '#D97706', borderColor: '#D97706', color: '#FFFFFF' }}
                onClick={() => setContractFilter(contractFilter === 'EXPIRING' ? 'ALL' : 'EXPIRING')}
              >
                {contractFilter === 'EXPIRING' ? 'Hiển thị tất cả' : `Lọc xem ${expiringCount} HĐ sắp hết hạn`}
              </button>
            </div>
          )}

          {/* CARD DANH SÁCH & BỘ LỌC THÔNG MINH */}
          <div className="card shadow-xs">
            <div className="card-header flex items-center justify-between flex-wrap gap-3">
              {/* Ô TÌM KIẾM */}
              <div className="relative min-w-[260px] flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  className="form-control form-control-sm pl-8 pr-3"
                  placeholder="Tìm theo số HĐ, mã NV, họ tên..."
                  value={contractSearch}
                  onChange={e => setContractSearch(e.target.value)}
                />
              </div>

              {/* BỘ LỌC HỢP ĐỒNG THÔNG MINH */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setContractFilter('ALL')}
                  className={`btn btn-sm ${contractFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  Tất cả ({contracts.length})
                </button>
                <button
                  onClick={() => setContractFilter('EXPIRING')}
                  className={`btn btn-sm flex items-center gap-1 ${contractFilter === 'EXPIRING' ? 'btn-primary' : 'btn-secondary'}`}
                  style={contractFilter === 'EXPIRING' ? { backgroundColor: '#D97706', borderColor: '#D97706', color: '#FFF' } : { color: '#B45309' }}
                >
                  <Clock size={13} />
                  <span>Sắp hết hạn ({expiringCount})</span>
                </button>
                <button
                  onClick={() => setContractFilter('OFFICIAL')}
                  className={`btn btn-sm ${contractFilter === 'OFFICIAL' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  Chính thức
                </button>
                <button
                  onClick={() => setContractFilter('PROBATION')}
                  className={`btn btn-sm ${contractFilter === 'PROBATION' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  Thử việc
                </button>
                <button
                  onClick={() => setContractFilter('APPENDIX')}
                  className={`btn btn-sm ${contractFilter === 'APPENDIX' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  Phụ lục
                </button>
              </div>
            </div>

            {/* BẢNG DANH SÁCH HỢP ĐỒNG */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4 w-32">Số Hợp Đồng</th>
                    <th className="py-3 px-3">Nhân Viên</th>
                    <th className="py-3 px-3">Loại Hợp Đồng</th>
                    <th className="py-3 px-3">Thời Hạn Hiệu Lực</th>
                    <th className="py-3 px-3">Mức Lương & Phụ Cấp</th>
                    <th className="py-3 px-3">Tệp Đính Kèm</th>
                    <th className="py-3 px-3">Trạng Thái</th>
                    <th className="py-3 px-4 text-right w-24">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingContracts ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0056B3]" />
                        <span className="text-xs font-semibold">Đang tải danh sách hợp đồng lao động...</span>
                      </td>
                    </tr>
                  ) : filteredContracts.length > 0 ? (
                    filteredContracts.map(c => {
                      const isExpiringSoon = c.status === 'ACTIVE' && c.expiryDate && c.expiryDate >= today && c.expiryDate <= target30Days;
                      return (
                        <tr
                          key={c.id}
                          className={`hover:bg-slate-50/70 transition-colors ${isExpiringSoon ? 'bg-amber-50/40' : ''}`}
                        >
                          <td className="py-3.5 px-4 font-mono font-black text-[#0056B3]">
                            <div>{c.contractNumber}</div>
                            {c.parentContractId && (
                              <span className="text-[11px] text-slate-400 font-normal">
                                Phụ lục HĐ #{c.parentContractId}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-bold text-slate-900">{c.employeeName}</div>
                            <div className="font-mono text-[11px] text-slate-400">{c.employeeCode}</div>
                          </td>
                          <td className="py-3.5 px-3">{getContractTypeBadge(c.contractType)}</td>
                          <td className="py-3.5 px-3">
                            <div className="text-xs">
                              <span className="text-slate-600">{c.effectiveDate.split('T')[0]}</span>
                              <span className="text-slate-300 mx-1">→</span>
                              <span className={`font-semibold ${isExpiringSoon ? 'text-amber-700 font-black' : 'text-slate-800'}`}>
                                {c.expiryDate ? c.expiryDate.split('T')[0] : 'Vô thời hạn'}
                              </span>
                            </div>
                            {isExpiringSoon && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded mt-1">
                                <Clock className="w-3 h-3" /> Sắp hết hạn
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-black text-slate-900">
                              {c.baseSalary ? `${c.baseSalary.toLocaleString('vi-VN')} đ` : '—'}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Phụ cấp: {c.allowanceTotal ? `${c.allowanceTotal.toLocaleString('vi-VN')} đ` : '0 đ'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            {c.scanFileUrl ? (
                              <a
                                href={c.scanFileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#0056B3] font-bold hover:underline text-xs"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Xem bản scan</span>
                              </a>
                            ) : (
                              <label
                                className="cursor-pointer inline-flex items-center gap-1 text-slate-500 hover:text-[#0056B3] text-xs transition-colors"
                                title="Tải file scan PDF hoặc ảnh hợp đồng"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                <span>Tải lên</span>
                                <input
                                  type="file"
                                  className="hidden"
                                  accept=".pdf,image/*"
                                  onChange={e => {
                                    if (e.target.files && e.target.files[0]) {
                                      handleUploadContractScan(c.id, e.target.files[0]);
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </td>
                          <td className="py-3.5 px-3">{getStatusBadge(c.status)}</td>
                          <td className="py-3.5 px-4 text-right">
                            {c.status === 'DRAFT' && (
                              <button
                                onClick={() => handleActivateContract(c.id)}
                                className="btn btn-primary btn-sm"
                              >
                                Kích hoạt
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400 text-xs">
                        Không tìm thấy hợp đồng nào phù hợp với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SỔ BHXH & THẺ BHYT */}
      {activeTab === 'insurances' && (
        <div className="card">
          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ position: 'relative', minWidth: '280px', flex: '1 1 280px', maxWidth: '380px' }}>
              <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                className="form-control form-control-sm"
                style={{ paddingLeft: '32px', paddingRight: '12px' }}
                placeholder="Tìm mã NV, họ tên, số sổ BHXH..."
                value={insuranceSearch}
                onChange={e => setInsuranceSearch(e.target.value)}
              />
            </div>
            <div style={{ fontSize: '13px', color: '#475569', fontWeight: 600 }}>
              Đang tham gia BH: <strong style={{ color: '#16A34A' }}>{participatingCount}</strong> / {insurances.length} nhân sự
            </div>
          </div>

          <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Nhân Sự</th>
                  <th>Số Sổ BHXH</th>
                  <th>Số Thẻ BHYT</th>
                  <th>Nơi KCB Ban Đầu</th>
                  <th>Lương Đóng BH</th>
                  <th>Tình Trạng Sổ</th>
                  <th>Tham Gia BH</th>
                  <th style={{ textAlign: 'right', width: '80px' }}>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {loadingInsurances ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: '#64748B' }}>
                      <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px auto', display: 'block', color: '#0056B3' }} />
                      Đang tải thông tin sổ BHXH & thẻ BHYT...
                    </td>
                  </tr>
                ) : insurances.length > 0 ? (
                  insurances
                    .filter(i => {
                      const kw = insuranceSearch.toLowerCase();
                      return (i.employeeName || '').toLowerCase().includes(kw) ||
                             (i.employeeCode || '').toLowerCase().includes(kw) ||
                             (i.socialInsuranceNo || '').toLowerCase().includes(kw);
                    })
                    .map(i => (
                      <tr key={i.employeeId}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>{i.employeeName}</div>
                          <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#64748B' }}>{i.employeeCode}</div>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{i.socialInsuranceNo || '—'}</td>
                        <td style={{ fontFamily: 'monospace' }}>{i.healthInsuranceNo || '—'}</td>
                        <td>
                          <div style={{ fontSize: '13px', fontWeight: 500 }}>{i.hospitalName || '—'}</div>
                          {i.hospitalCode && (
                            <span style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace' }}>Mã BV: {i.hospitalCode}</span>
                          )}
                        </td>
                        <td style={{ fontWeight: 800, color: '#E31837' }}>
                          {i.currentInsuredSalary ? `${i.currentInsuredSalary.toLocaleString('vi-VN')} đ` : '—'}
                        </td>
                        <td>{getBookStatusBadge(i.bookStatus)}</td>
                        <td>
                          {i.isParticipating ? (
                            <span className="badge badge-success" style={{ gap: '4px' }}>
                              <Check size={12} /> Đang tham gia
                            </span>
                          ) : (
                            <span className="badge badge-neutral">Chưa tham gia</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            onClick={() => handleOpenEditInsurance(i)}
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 10px', fontSize: '12px', height: '28px' }}
                          >
                            Chỉnh sửa
                          </button>
                        </td>
                      </tr>
                    ))
                ) : (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: '#64748B' }}>
                      Không có hồ sơ bảo hiểm nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BIẾN ĐỘNG BHXH & QUÉT CÔNG TỰ ĐỘNG */}
      {activeTab === 'histories' && (
        <div className="card">
          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                Kỳ Biến Động:
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className="form-control form-control-sm"
                style={{ width: '160px', fontWeight: 700 }}
              />
            </div>

            {/* BUTTON QUÉT CÔNG TỰ ĐỘNG */}
            <button
              onClick={handleScanMonthlyAttendance}
              disabled={scanning}
              className="btn btn-danger btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={14} className={scanning ? 'animate-spin' : ''} />
              <span>{scanning ? 'Đang quét chấm công...' : 'Quét công đối chiếu (Nghỉ KL >= 14 ngày)'}</span>
            </button>
          </div>

          <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Nhân Sự</th>
                  <th>Loại Biến Động</th>
                  <th>Kỳ Hiệu Lực</th>
                  <th>Mức Lương Biến Động</th>
                  <th>Lý Do Biến Động</th>
                  <th>Trạng Thái</th>
                  <th style={{ textAlign: 'right', width: '130px' }}>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {loadingHistories ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748B' }}>
                      <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px auto', display: 'block', color: '#0056B3' }} />
                      Đang tải danh sách biến động bảo hiểm...
                    </td>
                  </tr>
                ) : histories.length > 0 ? (
                  histories.map(h => (
                    <tr key={h.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>{h.employeeName}</div>
                        <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#64748B' }}>{h.employeeCode}</div>
                      </td>
                      <td>
                        {h.changeType === 'INCREASE' && <span className="badge badge-success">Báo Tăng BHXH</span>}
                        {h.changeType === 'DECREASE' && <span className="badge badge-danger">Báo Giảm BHXH</span>}
                        {h.changeType === 'SALARY_ADJUST' && <span className="badge badge-primary">Điều Chỉnh Lương</span>}
                        {h.changeType === 'SICK_LEAVE' && <span className="badge badge-warning">Nghỉ Ốm Đau</span>}
                        {h.changeType === 'MATERNITY' && <span className="badge badge-warning">Thai Sản</span>}
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 800 }}>{h.effectiveMonth}</td>
                      <td style={{ fontWeight: 700 }}>{h.salaryAmount ? `${h.salaryAmount.toLocaleString('vi-VN')} đ` : '—'}</td>
                      <td style={{ color: '#475569', maxWidth: '300px' }}>{h.reason || '—'}</td>
                      <td>
                        {h.status === 'APPROVED' && <span className="badge badge-success">Đã duyệt</span>}
                        {h.status === 'SUBMITTED' && <span className="badge badge-primary">Đã gửi hồ sơ</span>}
                        {h.status === 'SUGGESTED' && <span className="badge badge-warning">Gợi ý từ Chấm công</span>}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {h.status === 'SUGGESTED' && (
                          <button
                            onClick={() => handleUpdateHistoryStatus(h.id, 'APPROVED')}
                            className="btn btn-primary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '11px', height: '26px' }}
                          >
                            Xác nhận duyệt
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748B' }}>
                      Chưa có biến động bảo hiểm nào trong tháng {selectedMonth}. Nhấn "Quét công đối chiếu" để kiểm tra ngày nghỉ không lương của nhân viên.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. MODAL THÊM HỢP ĐỒNG MỚI */}
      {showContractModal && (
        <AdminModal
          titleId="contracts-create-modal-title"
          title="Tạo hợp đồng lao động mới"
          subtitle="Thiết lập nhân sự, thời hạn và chế độ lương cho hợp đồng."
          icon={<FileText size={20} />}
          maxWidth="580px"
          onClose={() => setShowContractModal(false)}
          closeOnOverlayClick
        >
            <form onSubmit={handleCreateContract}>
              <div className="form-group">
                <label className="form-label">Nhân Viên Tiếp Nhận HĐ *</label>
                <select
                  value={selectedEmpId}
                  onChange={e => setSelectedEmpId(Number(e.target.value))}
                  className="form-control"
                  required
                >
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} - {e.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Số Hợp Đồng *</label>
                  <input
                    type="text"
                    required
                    value={contractNo}
                    onChange={e => setContractNo(e.target.value)}
                    placeholder="HĐ-2026/001"
                    className="form-control"
                    style={{ fontFamily: 'monospace' }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Loại Hợp Đồng</label>
                  <select
                    value={contractType}
                    onChange={e => setContractType(e.target.value as any)}
                    className="form-control"
                  >
                    <option value="PROBATION">Thử việc (PROBATION)</option>
                    <option value="FIXED_1Y">Xác định thời hạn 1 năm</option>
                    <option value="FIXED_3Y">Xác định thời hạn 3 năm</option>
                    <option value="INDEFINITE">Không xác định thời hạn</option>
                    <option value="COLLABORATOR">Cộng tác viên</option>
                    <option value="APPENDIX">Phụ lục hợp đồng</option>
                  </select>
                </div>
              </div>

              {contractType === 'APPENDIX' && (
                <div className="form-group">
                  <label className="form-label">Phụ Lục Cho HĐ Gốc Số:</label>
                  <select
                    value={parentContractId || ''}
                    onChange={e => setParentContractId(e.target.value ? Number(e.target.value) : undefined)}
                    className="form-control"
                  >
                    <option value="">-- Chọn HĐ gốc --</option>
                    {contracts
                      .filter(c => c.employeeId === selectedEmpId && c.contractType !== 'APPENDIX')
                      .map(c => (
                        <option key={c.id} value={c.id}>
                          {c.contractNumber} ({c.contractType})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Ngày Ký</label>
                  <input
                    type="date"
                    required
                    value={signDate}
                    onChange={e => setSignDate(e.target.value)}
                    className="form-control"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Hiệu Lực Từ</label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={e => setEffectiveDate(e.target.value)}
                    className="form-control"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Đến Ngày</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={e => setExpiryDate(e.target.value)}
                    className="form-control"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Lương Cơ Bản (VNĐ) *</label>
                  <input
                    type="number"
                    required
                    value={baseSalary}
                    onChange={e => setBaseSalary(Number(e.target.value))}
                    className="form-control"
                    style={{ fontWeight: 700 }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tổng Phụ Cấp (VNĐ)</label>
                  <input
                    type="number"
                    value={allowanceTotal}
                    onChange={e => setAllowanceTotal(Number(e.target.value))}
                    className="form-control"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
                <button
                  type="button"
                  onClick={() => setShowContractModal(false)}
                  className="btn btn-secondary"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingContract}
                  className="btn btn-primary"
                >
                  {savingContract ? 'Đang lưu...' : 'Lưu & Kích Hoạt HĐ'}
                </button>
              </div>
            </form>
        </AdminModal>
      )}

      {/* 5. MODAL CẬP NHẬT THÔNG TIN BẢO HIỂM */}
      {editingIns && (
        <AdminModal
          titleId="contracts-insurance-edit-modal-title"
          title={`Cập nhật BHXH - ${editingIns.employeeName}`}
          subtitle="Cập nhật sổ BHXH, thẻ BHYT và thông tin tham gia bảo hiểm."
          icon={<CreditCard size={20} />}
          maxWidth="480px"
          onClose={() => setEditingIns(null)}
          closeOnOverlayClick
        >
            <form onSubmit={handleSaveInsurance}>
              <div className="form-group">
                <label className="form-label">Số Sổ BHXH</label>
                <input
                  type="text"
                  value={insNo}
                  onChange={e => setInsNo(e.target.value)}
                  className="form-control"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="Nhập 10 chữ số sổ BHXH..."
                />
              </div>

              <div className="form-group">
                <label className="form-label">Số Thẻ BHYT</label>
                <input
                  type="text"
                  value={healthNo}
                  onChange={e => setHealthNo(e.target.value)}
                  className="form-control"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="Nhập mã thẻ BHYT..."
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Mã BV KCB</label>
                  <input
                    type="text"
                    value={hospitalCode}
                    onChange={e => setHospitalCode(e.target.value)}
                    className="form-control"
                    placeholder="VD: 79-012"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tên Cơ Sở KCB Ban Đầu</label>
                  <input
                    type="text"
                    value={hospitalName}
                    onChange={e => setHospitalName(e.target.value)}
                    className="form-control"
                    placeholder="VD: Bệnh viện Nhân dân Gia Định"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Lương Đóng BHXH (VNĐ)</label>
                  <input
                    type="number"
                    value={insuredSalary}
                    onChange={e => setInsuredSalary(Number(e.target.value))}
                    className="form-control"
                    style={{ fontWeight: 800, color: '#E31837' }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tình Trạng Giữ Sổ</label>
                  <select
                    value={bookStatus}
                    onChange={e => setBookStatus(e.target.value as any)}
                    className="form-control"
                  >
                    <option value="COMPANY_HOLDING">Công ty giữ</option>
                    <option value="EMPLOYEE_HOLDING">Nhân viên giữ</option>
                    <option value="MERGING">Đang gộp sổ</option>
                    <option value="FINALIZED">Đã chốt sổ</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0 16px 0' }}>
                <input
                  type="checkbox"
                  id="partCheck"
                  checked={isPart}
                  onChange={e => setIsPart(e.target.checked)}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <label htmlFor="partCheck" style={{ fontSize: '13px', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                  Đang tham gia đóng BHXH/BHYT bắt buộc
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
                <button
                  type="button"
                  onClick={() => setEditingIns(null)}
                  className="btn btn-secondary"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingIns}
                  className="btn btn-primary"
                >
                  {savingIns ? 'Đang lưu...' : 'Lưu Thay Đổi'}
                </button>
              </div>
            </form>
        </AdminModal>
      )}
    </div>
  );
};
