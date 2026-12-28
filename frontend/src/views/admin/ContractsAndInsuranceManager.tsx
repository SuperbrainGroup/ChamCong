import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LaborContract, SocialInsurance, InsuranceHistory, Employee } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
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
  const [insuranceSalary, setInsuranceSalary] = useState<number>(5000000);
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
        insuranceSalary,
        baseSalary: insuranceSalary,
        allowanceTotal: 0,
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

      {/* Tabs Switcher */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'contracts' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('contracts')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <FileText size={15} />
          <span>Hợp Đồng Lao Động ({contracts.length})</span>
          {expiringCount > 0 && (
            <span
              className="text-[11px] font-black px-1.5 py-0.5 rounded-full ml-0.5"
              style={{
                backgroundColor: activeTab === 'contracts' ? 'rgba(255,255,255,0.22)' : '#FEF3C7',
                color: activeTab === 'contracts' ? '#FFFFFF' : '#92400E',
              }}
            >
              {expiringCount} sắp hết hạn
            </span>
          )}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'insurances' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('insurances')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <CreditCard size={15} />
          <span>Sổ BHXH &amp; Thẻ BHYT ({insurances.length})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'histories' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('histories')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={15} />
          <span>Biến Động BHXH &amp; Đối Chiếu Nghỉ KL ({histories.length})</span>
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
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  className="form-control form-control-sm"
                  style={{ paddingLeft: '34px', paddingRight: '12px' }}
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
            <DataTable<LaborContract>
              flat
              data={filteredContracts}
              loading={loadingContracts}
              loadingText="Đang tải danh sách hợp đồng lao động..."
              emptyMessage="Không tìm thấy hợp đồng nào phù hợp với bộ lọc."
              rowKey={(c) => c.id}
              itemLabel="hợp đồng"
              rowClassName={(c) => {
                const isExpiringSoon = c.status === 'ACTIVE' && c.expiryDate && c.expiryDate >= today && c.expiryDate <= target30Days;
                return isExpiringSoon ? 'bg-amber-50/40' : '';
              }}
              columns={[
                {
                  key: 'contractNumber',
                  header: 'Số Hợp Đồng',
                  width: 140,
                  render: (c) => (
                    <div className="font-mono font-black text-[#0056B3]">
                      <div>{c.contractNumber}</div>
                      {c.parentContractId && (
                        <span className="text-[11px] text-slate-400 font-normal">
                          Phụ lục HĐ #{c.parentContractId}
                        </span>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'employee',
                  header: 'Nhân Viên',
                  render: (c) => (
                    <div>
                      <div className="font-bold text-slate-900">{c.employeeName}</div>
                      <div className="font-mono text-[11px] text-slate-400">{c.employeeCode}</div>
                    </div>
                  ),
                },
                {
                  key: 'type',
                  header: 'Loại Hợp Đồng',
                  nowrap: true,
                  render: (c) => getContractTypeBadge(c.contractType),
                },
                {
                  key: 'period',
                  header: 'Thời Hạn Hiệu Lực',
                  render: (c) => {
                    const isExpiringSoon = c.status === 'ACTIVE' && c.expiryDate && c.expiryDate >= today && c.expiryDate <= target30Days;
                    return (
                      <div>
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
                      </div>
                    );
                  },
                },
                {
                  key: 'insuranceSalary',
                  header: 'Lương Đóng Bảo Hiểm',
                  nowrap: true,
                  render: (c) => {
                    const insSalary = c.insuranceSalary ?? c.baseSalary ?? 0;
                    return (
                      <div>
                        <div className="font-black text-slate-900">
                          {insSalary > 0 ? `${insSalary.toLocaleString('vi-VN')} đ` : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">Lương đóng BHXH</div>
                      </div>
                    );
                  },
                },
                {
                  key: 'scan',
                  header: 'Tệp Đính Kèm',
                  nowrap: true,
                  render: (c) =>
                    c.scanFileUrl ? (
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
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleUploadContractScan(c.id, e.target.files[0]);
                            }
                          }}
                        />
                      </label>
                    ),
                },
                {
                  key: 'status',
                  header: 'Trạng Thái',
                  nowrap: true,
                  render: (c) => getStatusBadge(c.status),
                },
                {
                  key: 'actions',
                  header: 'Thao Tác',
                  width: 90,
                  align: 'right',
                  nowrap: true,
                  render: (c) => (
                    <TableActionButtons
                      extraActions={
                        c.status === 'DRAFT'
                          ? [
                              {
                                key: 'activate',
                                label: 'Kích hoạt hợp đồng',
                                icon: <CheckCircle2 size={14} />,
                                variant: 'success',
                                onClick: () => handleActivateContract(c.id),
                              },
                            ]
                          : []
                      }
                    />
                  ),
                },
              ] as DataTableColumn<LaborContract>[]}
            />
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

          <DataTable<SocialInsurance>
            flat
            data={insurances.filter((i) => {
              const kw = insuranceSearch.toLowerCase();
              return (
                (i.employeeName || '').toLowerCase().includes(kw) ||
                (i.employeeCode || '').toLowerCase().includes(kw) ||
                (i.socialInsuranceNo || '').toLowerCase().includes(kw)
              );
            })}
            loading={loadingInsurances}
            loadingText="Đang tải thông tin sổ BHXH & thẻ BHYT..."
            emptyMessage="Không có hồ sơ bảo hiểm nào."
            rowKey={(i) => i.employeeId}
            itemLabel="hồ sơ BHXH"
            columns={[
              {
                key: 'employee',
                header: 'Nhân Sự',
                render: (i) => (
                  <div>
                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{i.employeeName}</div>
                    <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#64748B' }}>{i.employeeCode}</div>
                  </div>
                ),
              },
              {
                key: 'bhxh',
                header: 'Số Sổ BHXH',
                nowrap: true,
                render: (i) => <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{i.socialInsuranceNo || '—'}</span>,
              },
              {
                key: 'bhyt',
                header: 'Số Thẻ BHYT',
                nowrap: true,
                render: (i) => <span style={{ fontFamily: 'monospace' }}>{i.healthInsuranceNo || '—'}</span>,
              },
              {
                key: 'hospital',
                header: 'Nơi KCB Ban Đầu',
                render: (i) => (
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 500 }}>{i.hospitalName || '—'}</div>
                    {i.hospitalCode && (
                      <span style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace' }}>Mã BV: {i.hospitalCode}</span>
                    )}
                  </div>
                ),
              },
              {
                key: 'salary',
                header: 'Lương Đóng BH',
                nowrap: true,
                render: (i) => (
                  <span style={{ fontWeight: 800, color: '#E31837' }}>
                    {i.currentInsuredSalary ? `${i.currentInsuredSalary.toLocaleString('vi-VN')} đ` : '—'}
                  </span>
                ),
              },
              {
                key: 'bookStatus',
                header: 'Tình Trạng Sổ',
                nowrap: true,
                render: (i) => getBookStatusBadge(i.bookStatus),
              },
              {
                key: 'participating',
                header: 'Tham Gia BH',
                nowrap: true,
                render: (i) =>
                  i.isParticipating ? (
                    <span className="badge badge-success" style={{ gap: '4px' }}>
                      <Check size={12} /> Đang tham gia
                    </span>
                  ) : (
                    <span className="badge badge-neutral">Chưa tham gia</span>
                  ),
              },
              {
                key: 'actions',
                header: 'Thao Tác',
                width: 85,
                align: 'right',
                nowrap: true,
                render: (i) => (
                  <TableActionButtons
                    onEdit={() => handleOpenEditInsurance(i)}
                    editTitle="Chỉnh sửa thông tin sổ BHXH & BHYT"
                  />
                ),
              },
            ] as DataTableColumn<SocialInsurance>[]}
          />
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

          <DataTable<InsuranceHistory>
            flat
            data={histories}
            loading={loadingHistories}
            loadingText="Đang tải danh sách biến động bảo hiểm..."
            emptyMessage={`Chưa có biến động bảo hiểm nào trong tháng ${selectedMonth}.`}
            emptySubMessage='Nhấn "Quét công đối chiếu" để kiểm tra ngày nghỉ không lương của nhân viên.'
            rowKey={(h) => h.id}
            itemLabel="biến động"
            columns={[
              {
                key: 'employee',
                header: 'Nhân Sự',
                render: (h) => (
                  <div>
                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{h.employeeName}</div>
                    <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#64748B' }}>{h.employeeCode}</div>
                  </div>
                ),
              },
              {
                key: 'changeType',
                header: 'Loại Biến Động',
                nowrap: true,
                render: (h) => (
                  <>
                    {h.changeType === 'INCREASE' && <span className="badge badge-success">Báo Tăng BHXH</span>}
                    {h.changeType === 'DECREASE' && <span className="badge badge-danger">Báo Giảm BHXH</span>}
                    {h.changeType === 'SALARY_ADJUST' && <span className="badge badge-primary">Điều Chỉnh Lương</span>}
                    {h.changeType === 'SICK_LEAVE' && <span className="badge badge-warning">Nghỉ Ốm Đau</span>}
                    {h.changeType === 'MATERNITY' && <span className="badge badge-warning">Thai Sản</span>}
                  </>
                ),
              },
              {
                key: 'month',
                header: 'Kỳ Hiệu Lực',
                nowrap: true,
                render: (h) => <span style={{ fontFamily: 'monospace', fontWeight: 800 }}>{h.effectiveMonth}</span>,
              },
              {
                key: 'amount',
                header: 'Mức Lương Biến Động',
                nowrap: true,
                render: (h) => (
                  <span style={{ fontWeight: 700 }}>
                    {h.salaryAmount ? `${h.salaryAmount.toLocaleString('vi-VN')} đ` : '—'}
                  </span>
                ),
              },
              {
                key: 'reason',
                header: 'Lý Do Biến Động',
                render: (h) => <span style={{ color: '#475569' }}>{h.reason || '—'}</span>,
              },
              {
                key: 'status',
                header: 'Trạng Thái',
                nowrap: true,
                render: (h) => (
                  <>
                    {h.status === 'APPROVED' && <span className="badge badge-success">Đã duyệt</span>}
                    {h.status === 'SUBMITTED' && <span className="badge badge-primary">Đã gửi hồ sơ</span>}
                    {h.status === 'SUGGESTED' && <span className="badge badge-warning">Gợi ý từ Chấm công</span>}
                  </>
                ),
              },
              {
                key: 'actions',
                header: 'Thao Tác',
                width: 90,
                align: 'right',
                nowrap: true,
                render: (h) => (
                  <TableActionButtons
                    extraActions={
                      h.status === 'SUGGESTED'
                        ? [
                            {
                              key: 'approve',
                              label: 'Xác nhận duyệt',
                              icon: <Check size={14} />,
                              variant: 'success',
                              onClick: () => handleUpdateHistoryStatus(h.id, 'APPROVED'),
                            },
                          ]
                        : []
                    }
                  />
                ),
              },
            ] as DataTableColumn<InsuranceHistory>[]}
          />
        </div>
      )}

      {/* 4. MODAL THÊM HỢP ĐỒNG MỚI */}
      {showContractModal && (
        <AdminModal
          titleId="contracts-create-modal-title"
          title="Tạo hợp đồng lao động mới"
          subtitle="Thiết lập nhân sự, thời hạn và mức lương đóng bảo hiểm."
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
                <DateInput
                  required
                  value={signDate || ''}
                  onChange={val => setSignDate(val)}
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Hiệu Lực Từ</label>
                <DateInput
                  required
                  value={effectiveDate || ''}
                  onChange={val => setEffectiveDate(val)}
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Đến Ngày</label>
                <DateInput
                  value={expiryDate || ''}
                  onChange={val => setExpiryDate(val)}
                  className="form-control"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Lương Đóng Bảo Hiểm (VNĐ) *</label>
              <input
                type="number"
                min={0}
                required
                value={insuranceSalary}
                onChange={e => setInsuranceSalary(Number(e.target.value))}
                className="form-control"
                style={{ fontWeight: 700 }}
              />
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                Hợp đồng lao động chỉ ghi nhận mức lương đóng BHXH để đồng bộ sang Sổ BHXH; lương chi tiết (lương cơ bản và phụ cấp) được phân quyền riêng.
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
