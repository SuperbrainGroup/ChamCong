import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { ArrowLeftRight, Clock3, Package, Plus, Search, SlidersHorizontal, Undo2, UserCheck, Wrench } from 'lucide-react';

type AssetCategory =
  | 'LAPTOP'
  | 'PC'
  | 'PHONE'
  | 'PRINTER'
  | 'ACCESS_CARD'
  | 'SIM_CARD'
  | 'ACCOUNT'
  | 'OTHER';
type AssetStatus = 'AVAILABLE' | 'ASSIGNED' | 'MAINTENANCE' | 'INACTIVE';
type ActionMode = 'ASSIGN' | 'TRANSFER' | 'RETURN' | 'STATUS' | 'REPAIR' | 'HISTORY';

interface AssetRecord {
  id: number;
  companyId: number;
  companyName: string;
  assetCode: string;
  assetName: string;
  category: AssetCategory;
  identifierInfo?: string | null;
  specifications?: string | null;
  warrantyUntil?: string | null;
  status: AssetStatus;
  currentEmployeeId?: number | null;
  currentEmployeeName?: string | null;
  currentDepartmentId?: number | null;
  currentDepartmentName?: string | null;
  assignedDate?: string | null;
  conditionNote?: string | null;
  totalRepairCount?: number;
  totalRepairCost?: number;
}

interface AssetRepairEvent {
  id: number;
  actionType: string;
  actionDate: string;
  conditionNote?: string | null;
  repairCost?: number | null;
  repairVendor?: string | null;
  handoverFileUrl?: string | null;
  performedByName?: string | null;
}

interface AssetHandoverPeriod {
  employeeId?: number | null;
  employeeName?: string | null;
  employeeCode?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  fromDate: string;
  toDate?: string | null;
  isCurrent: boolean;
  durationDays: number;
  handoverNote?: string | null;
  returnNote?: string | null;
  handoverFileUrl?: string | null;
  returnFileUrl?: string | null;
  hasRepairs: boolean;
  repairCount: number;
  periodRepairCost: number;
  repairs: AssetRepairEvent[];
}

interface AssetHistorySummary {
  totalAssignments: number;
  totalRepairs: number;
  totalRepairCost: number;
  warehouseRepairsCount: number;
}

interface AssetHistoryItem {
  id: number;
  actionType: string;
  employeeName?: string | null;
  departmentName?: string | null;
  actionDate: string;
  conditionNote?: string | null;
  handoverFileUrl?: string | null;
  repairCost?: number | null;
  repairVendor?: string | null;
  performedByName?: string | null;
}

const formatVnd = (amount?: number | null) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`;

interface AssetStatistics {
  statusCounts: Array<{ status: AssetStatus; count: number }>;
  categoryCounts: Array<{ category: AssetCategory; count: number }>;
}

interface AssetForm {
  assetCode: string;
  assetName: string;
  category: AssetCategory;
  identifierInfo: string;
  specifications: string;
  warrantyUntil: string;
  conditionNote: string;
}

const categories: Array<{ value: AssetCategory; label: string }> = [
  { value: 'LAPTOP', label: 'Laptop' },
  { value: 'PC', label: 'Máy tính bàn' },
  { value: 'PHONE', label: 'Điện thoại' },
  { value: 'SIM_CARD', label: 'SIM số' },
  { value: 'PRINTER', label: 'Máy in' },
  { value: 'ACCESS_CARD', label: 'Thẻ ra vào' },
  { value: 'ACCOUNT', label: 'Tài khoản / License' },
  { value: 'OTHER', label: 'Khác' }
];

const statusLabels: Record<AssetStatus, string> = {
  AVAILABLE: 'Còn trong kho',
  ASSIGNED: 'Đang cấp phát',
  MAINTENANCE: 'Đang sửa chữa',
  INACTIVE: 'Ngưng sử dụng'
};

const statusClasses: Record<AssetStatus, string> = {
  AVAILABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ASSIGNED: 'bg-blue-50 text-blue-700 border-blue-200',
  MAINTENANCE: 'bg-amber-50 text-amber-800 border-amber-200',
  INACTIVE: 'bg-slate-100 text-slate-600 border-slate-200'
};

const emptyForm = (): AssetForm => ({
  assetCode: '',
  assetName: '',
  category: 'LAPTOP',
  identifierInfo: '',
  specifications: '',
  warrantyUntil: '',
  conditionNote: ''
});

export const AssetsManager: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [statistics, setStatistics] = useState<AssetStatistics>({ statusCounts: [], categoryCounts: [] });
  const [employees, setEmployees] = useState<Array<{ id: number; fullName: string; employeeCode: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState<AssetStatus | ''>('');
  const [filterCategory, setFilterCategory] = useState('');
  const [keyword, setKeyword] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetRecord | null>(null);
  const [assetForm, setAssetForm] = useState<AssetForm>(emptyForm);
  const [actionAsset, setActionAsset] = useState<AssetRecord | null>(null);
  const [actionMode, setActionMode] = useState<ActionMode | null>(null);
  const [actionEmployeeId, setActionEmployeeId] = useState('');
  const [actionDepartmentId, setActionDepartmentId] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [handoverFileUrl, setHandoverFileUrl] = useState('');
  const [actionStatus, setActionStatus] = useState<AssetStatus>('MAINTENANCE');
  const [actionDate, setActionDate] = useState('');
  const [repairCost, setRepairCost] = useState('');
  const [repairVendor, setRepairVendor] = useState('');
  const [markAsMaintenance, setMarkAsMaintenance] = useState(false);
  const [history, setHistory] = useState<AssetHistoryItem[]>([]);
  const [historyPeriods, setHistoryPeriods] = useState<AssetHandoverPeriod[]>([]);
  const [warehouseRepairs, setWarehouseRepairs] = useState<AssetRepairEvent[]>([]);
  const [historySummary, setHistorySummary] = useState<AssetHistorySummary | null>(null);
  const [historyTab, setHistoryTab] = useState<'periods' | 'events'>('periods');

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get<{ items: AssetRecord[]; statistics: AssetStatistics }>('/v1/hrm/assets', {
        params: {
          companyId: selectedCompany?.id || undefined,
          category: filterCategory || undefined,
          status: filterStatus || undefined,
          keyword: keyword.trim() || undefined
        }
      });
      setAssets(response.data.items || []);
      setStatistics(response.data.statistics || { statusCounts: [], categoryCounts: [] });
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải danh sách tài sản.');
    } finally {
      setLoading(false);
    }
  }, [filterCategory, filterStatus, keyword, selectedCompany?.id, toast]);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

  useEffect(() => {
    if (!selectedCompany?.id) {
      setEmployees([]);
      setDepartments([]);
      return;
    }
    let active = true;
    Promise.all([
      api.get<Array<{ id: number; fullName: string; employeeCode: string }>>(`/companies/${selectedCompany.id}/employees`),
      api.get<Array<{ id: number; name: string }>>(`/companies/${selectedCompany.id}/departments`)
    ]).then(([employeeResponse, departmentResponse]) => {
      if (!active) return;
      setEmployees(employeeResponse.data || []);
      setDepartments(departmentResponse.data || []);
    }).catch((error: any) => {
      if (active) toast.error(error.response?.data?.message || 'Không thể tải nhân viên và bộ phận.');
    });
    return () => { active = false; };
  }, [selectedCompany?.id, toast]);

  const counts = useMemo(() => {
    const values: Record<AssetStatus, number> = {
      AVAILABLE: 0,
      ASSIGNED: 0,
      MAINTENANCE: 0,
      INACTIVE: 0
    };
    statistics.statusCounts.forEach(item => { values[item.status] = item.count; });
    return values;
  }, [statistics]);

  const openCreateForm = () => {
    setEditingAsset(null);
    setAssetForm(emptyForm());
    setShowForm(true);
  };

  const openEditForm = (asset: AssetRecord) => {
    setEditingAsset(asset);
    setAssetForm({
      assetCode: asset.assetCode,
      assetName: asset.assetName,
      category: asset.category,
      identifierInfo: asset.identifierInfo || '',
      specifications: asset.specifications || '',
      warrantyUntil: asset.warrantyUntil?.slice(0, 10) || '',
      conditionNote: asset.conditionNote || ''
    });
    setShowForm(true);
  };

  const openAction = (asset: AssetRecord, mode: ActionMode) => {
    setActionAsset(asset);
    setActionMode(mode);
    setActionEmployeeId('');
    setActionDepartmentId('');
    setActionNote('');
    setHandoverFileUrl('');
    setActionDate(new Date().toISOString().slice(0, 10));
    setRepairCost('');
    setRepairVendor('');
    setMarkAsMaintenance(false);
    setActionStatus(asset.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE');
    if (mode === 'HISTORY') {
      setHistoryTab('periods');
      api.get<{
        items: AssetHistoryItem[];
        periods?: AssetHandoverPeriod[];
        warehouseRepairs?: AssetRepairEvent[];
        summary?: AssetHistorySummary;
      }>(`/v1/hrm/assets/${asset.id}/history`)
        .then(response => {
          setHistory(response.data.items || []);
          setHistoryPeriods(response.data.periods || []);
          setWarehouseRepairs(response.data.warehouseRepairs || []);
          setHistorySummary(response.data.summary || null);
        })
        .catch((error: any) => toast.error(error.response?.data?.message || 'Không thể tải lịch sử tài sản.'));
    }
  };

  const handleSaveAsset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCompany) {
      toast.error('Vui lòng chọn cơ sở trước khi quản lý tài sản.');
      return;
    }
    if (!assetForm.assetName.trim()) {
      toast.error('Vui lòng nhập tên tài sản.');
      return;
    }
    setSaving(true);
    const payload = {
      companyId: selectedCompany.id,
      assetCode: assetForm.assetCode.trim() || null,
      assetName: assetForm.assetName.trim(),
      category: assetForm.category,
      identifierInfo: assetForm.identifierInfo.trim() || null,
      specifications: assetForm.specifications.trim() || null,
      warrantyUntil: assetForm.warrantyUntil || null,
      conditionNote: assetForm.conditionNote.trim() || null
    };
    try {
      if (editingAsset) {
        await api.put(`/v1/hrm/assets/${editingAsset.id}`, payload);
        toast.success('Đã cập nhật tài sản.');
      } else {
        await api.post('/v1/hrm/assets', payload);
        toast.success('Đã nhập tài sản vào kho.');
      }
      setShowForm(false);
      await fetchAssets();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu tài sản.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAction = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!actionAsset || !actionMode || actionMode === 'HISTORY') return;

    if (actionMode === 'ASSIGN' || actionMode === 'TRANSFER') {
      if (!!actionEmployeeId === !!actionDepartmentId) {
        toast.error('Chọn một nhân viên hoặc một bộ phận dùng chung.');
        return;
      }
    }
    if (actionMode === 'RETURN' &&
      (actionAsset.category === 'SIM_CARD' || actionAsset.category === 'ACCOUNT') &&
      !actionNote.trim()) {
      toast.error('Ghi chú xác nhận thu hồi SIM hoặc đổi mật khẩu tài khoản là bắt buộc.');
      return;
    }

    const assignment = {
      employeeId: actionEmployeeId ? Number(actionEmployeeId) : null,
      departmentId: actionDepartmentId ? Number(actionDepartmentId) : null,
      actionDate: actionDate || null,
      conditionNote: actionNote.trim() || null,
      handoverFileUrl: handoverFileUrl.trim() || null
    };
    try {
      if (actionMode === 'ASSIGN')
        await api.post(`/v1/hrm/assets/${actionAsset.id}/assign`, assignment);
      else if (actionMode === 'TRANSFER')
        await api.post(`/v1/hrm/assets/${actionAsset.id}/transfer`, assignment);
      else if (actionMode === 'RETURN')
        await api.post(`/v1/hrm/assets/${actionAsset.id}/return`, {
          actionDate: actionDate || null,
          conditionNote: actionNote.trim() || null,
          handoverFileUrl: handoverFileUrl.trim() || null
        });
      else if (actionMode === 'REPAIR')
        await api.post(`/v1/hrm/assets/${actionAsset.id}/repair`, {
          repairDate: actionDate || null,
          repairCost: repairCost ? Number(repairCost) : 0,
          repairVendor: repairVendor.trim() || null,
          conditionNote: actionNote.trim(),
          handoverFileUrl: handoverFileUrl.trim() || null,
          markAsMaintenance
        });
      else
        await api.post(`/v1/hrm/assets/${actionAsset.id}/status`, {
          status: actionStatus,
          conditionNote: actionNote.trim() || null,
          handoverFileUrl: handoverFileUrl.trim() || null,
          repairCost: repairCost ? Number(repairCost) : null,
          repairVendor: repairVendor.trim() || null
        });
      toast.success(
        actionMode === 'ASSIGN' ? 'Đã cấp phát tài sản.' :
        actionMode === 'TRANSFER' ? 'Đã điều chuyển tài sản.' :
        actionMode === 'RETURN' ? 'Đã thu hồi tài sản về kho.' :
        actionMode === 'REPAIR' ? 'Đã ghi nhận lịch sử & chi phí sửa chữa.' : 'Đã cập nhật tình trạng tài sản.'
      );
      setActionAsset(null);
      setActionMode(null);
      await fetchAssets();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể thực hiện thao tác tài sản.');
    }
  };

  const categoryLabel = (category: string) => categories.find(item => item.value === category)?.label || category;
  const actionTitle = actionMode === 'ASSIGN' ? 'Cấp phát tài sản' :
    actionMode === 'TRANSFER' ? 'Điều chuyển tài sản' :
    actionMode === 'RETURN' ? 'Thu hồi về kho' :
    actionMode === 'REPAIR' ? 'Ghi nhận sửa chữa & chi phí' :
    actionMode === 'STATUS' ? 'Cập nhật tình trạng' : 'Lịch sử bàn giao & sửa chữa';

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={Package}
        title="Quản lý tài sản & cấp phát"
        subtitle="Thiết bị, SIM và tài khoản công ty — không lưu thông tin giá mua"
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={openCreateForm} className="btn btn-primary btn-sm inline-flex items-center gap-2">
              <Plus size={15} /> Nhập tài sản
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 mt-4">
        {(['AVAILABLE', 'ASSIGNED', 'MAINTENANCE', 'INACTIVE'] as const).map(status => (
          <button
            type="button"
            key={status}
            onClick={() => setFilterStatus(current => current === status ? '' : status)}
            className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow ${
              filterStatus === status ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'
            }`}
          >
            <span className="text-xs font-semibold text-slate-500">{statusLabels[status]}</span>
            <span className="mt-1 block text-2xl font-black text-slate-900">{counts[status]}</span>
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: '16px 20px', borderRadius: '16px', border: '1px solid #E2E8F0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flex: '1 1 540px', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
            <div style={{ position: 'relative', minWidth: '260px', flex: '1 1 260px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
              <input
                type="text"
                value={keyword}
                onChange={event => setKeyword(event.target.value)}
                placeholder="Tìm mã, tên, serial/SIM hoặc người giữ..."
                className="form-control form-control-sm"
                style={{ paddingLeft: '36px', borderRadius: '10px', borderColor: '#CBD5E1', background: '#F8FAFC', fontSize: '13px' }}
              />
            </div>
            <select
              value={filterCategory}
              onChange={event => setFilterCategory(event.target.value)}
              className="form-control form-control-sm"
              style={{ width: '190px', borderRadius: '10px', fontSize: '13px' }}
            >
              <option value="">Tất cả nhóm tài sản</option>
              {categories.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}
            </select>
            <select
              value={filterStatus}
              onChange={event => setFilterStatus(event.target.value as AssetStatus | '')}
              className="form-control form-control-sm"
              style={{ width: '175px', borderRadius: '10px', fontSize: '13px' }}
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
            {(keyword || filterCategory || filterStatus) && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setKeyword('');
                  setFilterCategory('');
                  setFilterStatus('');
                }}
                style={{ color: '#EF4444', fontWeight: 600 }}
              >
                Xóa lọc
              </button>
            )}
          </div>
          <div style={{ fontSize: '13px', color: '#64748B', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>Hiển thị:</span>
            <strong style={{ color: '#0056B3', fontSize: '14px' }}>{assets.length}</strong>
            <span>tài sản</span>
          </div>
        </div>

        <div className="mt-4">
          <DataTable<AssetRecord>
            flat
            data={assets}
            loading={loading}
            loadingText="Đang tải tài sản..."
            emptyMessage="Không có tài sản phù hợp."
            rowKey={(a) => a.id}
            itemLabel="tài sản"
            columns={[
              {
                key: 'code',
                header: 'Mã / Tài sản',
                render: (asset) => (
                  <div>
                    <span className="block font-mono text-xs font-bold text-blue-700">{asset.assetCode}</span>
                    <span className="mt-1 block font-semibold text-slate-900">{asset.assetName}</span>
                  </div>
                ),
              },
              {
                key: 'category',
                header: 'Nhóm / Định danh',
                render: (asset) => (
                  <div>
                    <span className="block text-xs font-semibold text-slate-700">{categoryLabel(asset.category)}</span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {asset.identifierInfo || asset.specifications || '—'}
                    </span>
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Trạng thái',
                nowrap: true,
                render: (asset) => (
                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusClasses[asset.status]}`}>
                    {statusLabels[asset.status]}
                  </span>
                ),
              },
              {
                key: 'holder',
                header: 'Người / Bộ phận giữ',
                render: (asset) => (
                  <div className="text-xs text-slate-700">
                    {asset.currentEmployeeName || asset.currentDepartmentName || '—'}
                    {asset.currentEmployeeName && (
                      <span className="block text-[11px] text-slate-500">{asset.currentDepartmentName}</span>
                    )}
                  </div>
                ),
              },
              {
                key: 'assignedDate',
                header: 'Ngày bàn giao',
                nowrap: true,
                render: (asset) => (
                  <span className="text-xs text-slate-600">
                    {asset.assignedDate ? new Date(asset.assignedDate).toLocaleDateString('vi-VN') : '—'}
                  </span>
                ),
              },
              {
                key: 'repairs',
                header: 'Sửa chữa / Chi phí',
                render: (asset) =>
                  (asset.totalRepairCount || 0) > 0 || (asset.totalRepairCost || 0) > 0 ? (
                    <div className="text-xs">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                        {asset.totalRepairCount || 0} lần sửa
                      </span>
                      <span className="mt-1 block font-bold text-rose-700">{formatVnd(asset.totalRepairCost)}</span>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Chưa sửa chữa</span>
                  ),
              },
              {
                key: 'actions',
                header: 'Thao tác',
                width: 100,
                align: 'right',
                nowrap: true,
                render: (asset) => (
                  <TableActionButtons
                    onEdit={() => openEditForm(asset)}
                    editTitle="Chỉnh sửa thông tin tài sản"
                    extraActions={[
                      {
                        key: 'assign',
                        label: 'Cấp phát tài sản',
                        icon: <UserCheck size={14} />,
                        variant: 'primary',
                        hidden: asset.status !== 'AVAILABLE',
                        onClick: () => openAction(asset, 'ASSIGN'),
                      },
                      {
                        key: 'return',
                        label: 'Thu hồi về kho',
                        icon: <Undo2 size={14} />,
                        variant: 'warning',
                        hidden: asset.status !== 'ASSIGNED',
                        onClick: () => openAction(asset, 'RETURN'),
                      },
                      {
                        key: 'transfer',
                        label: 'Điều chuyển tài sản',
                        icon: <ArrowLeftRight size={14} />,
                        variant: 'primary',
                        hidden: asset.status !== 'ASSIGNED',
                        onClick: () => openAction(asset, 'TRANSFER'),
                      },
                      {
                        key: 'repair',
                        label: 'Ghi nhận sửa chữa',
                        icon: <Wrench size={14} />,
                        variant: 'warning',
                        hidden: asset.status === 'INACTIVE',
                        onClick: () => openAction(asset, 'REPAIR'),
                      },
                      {
                        key: 'status',
                        label: 'Cập nhật trạng thái',
                        icon: <SlidersHorizontal size={14} />,
                        hidden: asset.status === 'ASSIGNED' || asset.status === 'INACTIVE',
                        onClick: () => openAction(asset, 'STATUS'),
                      },
                      {
                        key: 'history',
                        label: 'Xem lịch sử tài sản',
                        icon: <Clock3 size={14} />,
                        dividerBefore: true,
                        onClick: () => openAction(asset, 'HISTORY'),
                      },
                    ]}
                  />
                ),
              },
            ] as DataTableColumn<AssetRecord>[]}
          />
        </div>
      </div>

      {showForm && (
        <AdminModal
          titleId="assets-edit-modal-title"
          title={editingAsset ? 'Cập nhật tài sản' : 'Nhập tài sản vào kho'}
          subtitle="Cập nhật thông tin thiết bị, SIM hoặc tài khoản được quản lý."
          icon={<Package size={20} />}
          maxWidth="620px"
          onClose={() => setShowForm(false)}
          closeOnOverlayClick
        >
          <form onSubmit={handleSaveAsset} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Mã tài sản (để trống để tự sinh)
                <input value={assetForm.assetCode} onChange={event => setAssetForm({ ...assetForm, assetCode: event.target.value })} className="form-control mt-1 w-full" />
              </label>
              <label className="text-xs font-semibold text-slate-700">Nhóm tài sản
                <select value={assetForm.category} onChange={event => setAssetForm({ ...assetForm, category: event.target.value as AssetCategory })} className="form-control mt-1 w-full">
                  {categories.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Tên tài sản *
                <input required value={assetForm.assetName} onChange={event => setAssetForm({ ...assetForm, assetName: event.target.value })} className="form-control mt-1 w-full" />
              </label>
              <label className="text-xs font-semibold text-slate-700">Serial / số SIM / Username
                <input value={assetForm.identifierInfo} onChange={event => setAssetForm({ ...assetForm, identifierInfo: event.target.value })} className="form-control mt-1 w-full" />
              </label>
              <label className="text-xs font-semibold text-slate-700">Hạn bảo hành / license
                <DateInput value={assetForm.warrantyUntil || ''} onChange={val => setAssetForm({ ...assetForm, warrantyUntil: val })} className="form-control mt-1 w-full" />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Cấu hình / quyền hạn / ghi chú
                <textarea value={assetForm.specifications} onChange={event => setAssetForm({ ...assetForm, specifications: event.target.value })} rows={2} className="form-control mt-1 w-full" />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Tình trạng hiện tại
                <textarea value={assetForm.conditionNote} onChange={event => setAssetForm({ ...assetForm, conditionNote: event.target.value })} rows={2} className="form-control mt-1 w-full" />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">Hủy</button>
              <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Đang lưu...' : 'Lưu tài sản'}</button>
            </div>
          </form>
        </AdminModal>
      )}

      {actionAsset && actionMode && (
        <AdminModal
          titleId="assets-action-modal-title"
          title={actionTitle}
          subtitle={`${actionAsset.assetCode} · ${actionAsset.assetName}`}
          icon={actionMode === 'HISTORY' ? <Clock3 size={20} /> : (actionMode === 'STATUS' || actionMode === 'REPAIR') ? <Wrench size={20} /> : <Package size={20} />}
          maxWidth={actionMode === 'HISTORY' ? '820px' : '620px'}
          onClose={() => { setActionAsset(null); setActionMode(null); }}
          closeOnOverlayClick
        >
            {actionMode === 'HISTORY' ? (
              <div className="space-y-4">
                {historySummary && (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <span className="block text-[11px] font-semibold text-slate-500">Lượt bàn giao</span>
                      <span className="text-lg font-black text-slate-900">{historySummary.totalAssignments}</span>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      <span className="block text-[11px] font-semibold text-amber-800">Số lần sửa chữa</span>
                      <span className="text-lg font-black text-amber-900">{historySummary.totalRepairs}</span>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                      <span className="block text-[11px] font-semibold text-rose-800">Tổng chi phí sửa chữa</span>
                      <span className="text-lg font-black text-rose-900">{formatVnd(historySummary.totalRepairCost)}</span>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 border-b border-slate-200 pb-2">
                  <button
                    type="button"
                    onClick={() => setHistoryTab('periods')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      historyTab === 'periods' ? 'bg-[#0056B3] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Bàn giao theo giai đoạn ({historyPeriods.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('events')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      historyTab === 'events' ? 'bg-[#0056B3] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Nhật ký chi tiết ({history.length})
                  </button>
                </div>

                <div className="max-h-[55vh] overflow-y-auto pr-1 space-y-3">
                  {historyTab === 'periods' ? (
                    <>
                      {historyPeriods.length === 0 ? (
                        <p className="py-8 text-center text-sm text-slate-500">Chưa có lịch sử bàn giao cho cá nhân hoặc bộ phận nào.</p>
                      ) : (
                        historyPeriods.map((p, idx) => (
                          <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-slate-900">
                                    {p.employeeName ? `${p.employeeName}${p.employeeCode ? ` (${p.employeeCode})` : ''}` : p.departmentName || 'Không xác định'}
                                  </span>
                                  {p.isCurrent ? (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                      Đang sử dụng
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                                      Đã thu hồi / chuyển
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-600 mt-1">
                                  Từ ngày: <strong>{new Date(p.fromDate).toLocaleDateString('vi-VN')}</strong>
                                  {' → '}
                                  Đến ngày: <strong>{p.toDate ? new Date(p.toDate).toLocaleDateString('vi-VN') : 'Hiện tại'}</strong>
                                  <span className="text-slate-400"> ({p.durationDays} ngày)</span>
                                </p>
                              </div>

                              <div>
                                {p.hasRepairs ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800">
                                    <Wrench size={12} /> Có sửa chữa ({p.repairCount} lần · {formatVnd(p.periodRepairCost)})
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                                    Không sửa chữa
                                  </span>
                                )}
                              </div>
                            </div>

                            {(p.handoverNote || p.returnNote || p.handoverFileUrl || p.returnFileUrl) && (
                              <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 space-y-1">
                                {p.handoverNote && <p><strong>Lúc bàn giao:</strong> {p.handoverNote}</p>}
                                {p.returnNote && <p><strong>Lúc thu hồi/chuyển:</strong> {p.returnNote}</p>}
                                {p.handoverFileUrl && (
                                  <a className="text-blue-700 underline inline-block mr-3" href={p.handoverFileUrl} target="_blank" rel="noreferrer">
                                    Biên bản bàn giao
                                  </a>
                                )}
                                {p.returnFileUrl && (
                                  <a className="text-blue-700 underline inline-block" href={p.returnFileUrl} target="_blank" rel="noreferrer">
                                    Biên bản thu hồi
                                  </a>
                                )}
                              </div>
                            )}

                            {p.repairs.length > 0 && (
                              <div className="border-t border-slate-100 pt-2 space-y-1.5">
                                <div className="text-[11px] font-bold uppercase text-amber-800">Chi tiết sửa chữa trong thời gian sử dụng:</div>
                                {p.repairs.map(r => (
                                  <div key={r.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-amber-50/60 border border-amber-200/70 px-3 py-2 text-xs">
                                    <div>
                                      <span className="font-bold text-slate-800">{new Date(r.actionDate).toLocaleDateString('vi-VN')}</span>
                                      {r.repairVendor && <span className="text-slate-500"> · Đơn vị: {r.repairVendor}</span>}
                                      {r.conditionNote && <p className="text-slate-700 mt-0.5">{r.conditionNote}</p>}
                                      {r.handoverFileUrl && (
                                        <a className="text-blue-700 underline mt-0.5 inline-block" href={r.handoverFileUrl} target="_blank" rel="noreferrer">
                                          Hóa đơn / chứng từ
                                        </a>
                                      )}
                                    </div>
                                    <span className="font-extrabold text-rose-700 shrink-0">{formatVnd(r.repairCost)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))
                      )}

                      {warehouseRepairs.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                          <div className="text-xs font-bold text-slate-700">Sửa chữa / bảo trì khi tài sản ở kho ({warehouseRepairs.length})</div>
                          {warehouseRepairs.map(r => (
                            <div key={r.id} className="flex items-start justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs">
                              <div>
                                <span className="font-bold text-slate-800">{r.actionType} · {new Date(r.actionDate).toLocaleDateString('vi-VN')}</span>
                                {r.repairVendor && <span className="text-slate-500"> · {r.repairVendor}</span>}
                                {r.conditionNote && <p className="text-slate-600 mt-0.5">{r.conditionNote}</p>}
                              </div>
                              <span className="font-bold text-rose-700 shrink-0">{formatVnd(r.repairCost)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    history.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Chưa có lịch sử.</p> : (
                      <ol className="space-y-3">
                        {history.map(item => (
                          <li key={item.id} className="border-l-2 border-blue-200 pl-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-slate-900">{item.actionType} · {new Date(item.actionDate).toLocaleString('vi-VN')}</p>
                              {item.repairCost !== null && item.repairCost !== undefined && item.repairCost > 0 && (
                                <span className="text-xs font-bold text-rose-700">{formatVnd(item.repairCost)}</span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                              {item.employeeName || item.departmentName || 'Kho'} · Thực hiện bởi {item.performedByName || 'HCNS'}
                              {item.repairVendor ? ` · Đơn vị: ${item.repairVendor}` : ''}
                            </p>
                            {item.conditionNote && <p className="mt-1 text-xs text-slate-500">{item.conditionNote}</p>}
                            {item.handoverFileUrl && <a className="mt-1 block text-xs text-blue-700 underline" href={item.handoverFileUrl} target="_blank" rel="noreferrer">Mở biên bản / hóa đơn</a>}
                          </li>
                        ))}
                      </ol>
                    )
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitAction} className="space-y-3">
                {(actionMode === 'ASSIGN' || actionMode === 'TRANSFER') && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-700">Cấp cho nhân viên
                      <select value={actionEmployeeId} onChange={event => { setActionEmployeeId(event.target.value); setActionDepartmentId(''); }} className="form-control mt-1 w-full">
                        <option value="">Chọn nhân viên</option>
                        {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.fullName} ({employee.employeeCode})</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-700">Hoặc phòng ban dùng chung
                      <select value={actionDepartmentId} onChange={event => { setActionDepartmentId(event.target.value); setActionEmployeeId(''); }} className="form-control mt-1 w-full">
                        <option value="">Chọn bộ phận</option>
                        {departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
                      </select>
                    </label>
                  </div>
                )}
                {(actionMode === 'ASSIGN' || actionMode === 'TRANSFER' || actionMode === 'RETURN' || actionMode === 'REPAIR') && (
                  <label className="block text-xs font-semibold text-slate-700">
                    {actionMode === 'REPAIR' ? 'Ngày sửa chữa' : actionMode === 'RETURN' ? 'Ngày thu hồi' : 'Ngày bàn giao'}
                    <DateInput value={actionDate || ''} onChange={val => setActionDate(val)} className="form-control mt-1 w-full" />
                  </label>
                )}
                {actionMode === 'REPAIR' && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-700">Chi phí sửa chữa (VNĐ) *
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          required
                          value={repairCost}
                          onChange={event => setRepairCost(event.target.value)}
                          placeholder="VD: 500000"
                          className="form-control mt-1 w-full"
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">Đơn vị sửa chữa / bảo hành
                        <input
                          value={repairVendor}
                          onChange={event => setRepairVendor(event.target.value)}
                          placeholder="VD: Trung tâm bảo hành Dell"
                          className="form-control mt-1 w-full"
                        />
                      </label>
                    </div>
                    {actionAsset.status !== 'MAINTENANCE' && (
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={markAsMaintenance}
                          onChange={event => setMarkAsMaintenance(event.target.checked)}
                          className="w-4 h-4 rounded border-slate-300"
                        />
                        Chuyển trạng thái tài sản sang "Đang sửa chữa"
                      </label>
                    )}
                  </>
                )}
                {actionMode === 'STATUS' && (
                  <>
                    <label className="block text-xs font-semibold text-slate-700">Tình trạng mới
                      <select value={actionStatus} onChange={event => setActionStatus(event.target.value as AssetStatus)} className="form-control mt-1 w-full">
                        <option value="MAINTENANCE">Đang sửa chữa</option>
                        <option value="INACTIVE">Ngưng sử dụng / hỏng</option>
                        {actionAsset.status === 'MAINTENANCE' && <option value="AVAILABLE">Đã sửa xong — đưa về kho</option>}
                      </select>
                    </label>
                    {(actionStatus === 'MAINTENANCE' || actionStatus === 'AVAILABLE') && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold text-slate-700">Chi phí sửa chữa (nếu có)
                          <input type="number" min={0} step={1000} value={repairCost} onChange={event => setRepairCost(event.target.value)} placeholder="0" className="form-control mt-1 w-full" />
                        </label>
                        <label className="text-xs font-semibold text-slate-700">Đơn vị sửa chữa
                          <input value={repairVendor} onChange={event => setRepairVendor(event.target.value)} placeholder="Tên đơn vị..." className="form-control mt-1 w-full" />
                        </label>
                      </div>
                    )}
                  </>
                )}
                {actionMode === 'RETURN' && (actionAsset.category === 'SIM_CARD' || actionAsset.category === 'ACCOUNT') && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                    {actionAsset.category === 'SIM_CARD'
                      ? 'Xác nhận đã thu hồi SIM vật lý trước khi hoàn tất.'
                      : 'Xác nhận đã đổi mật khẩu tài khoản trước khi hoàn tất.'}
                  </div>
                )}
                <label className="block text-xs font-semibold text-slate-700">
                  {actionMode === 'RETURN' ? 'Ghi chú xác nhận bàn giao *' : actionMode === 'REPAIR' ? 'Nội dung lỗi / hạng mục sửa chữa *' : 'Tình trạng / ghi chú bàn giao'}
                  <textarea
                    required={actionMode === 'REPAIR' || (actionMode === 'RETURN' && (actionAsset.category === 'SIM_CARD' || actionAsset.category === 'ACCOUNT'))}
                    value={actionNote}
                    onChange={event => setActionNote(event.target.value)}
                    rows={3}
                    className="form-control mt-1 w-full"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">Liên kết biên bản / hóa đơn (nếu có)
                  <input value={handoverFileUrl} onChange={event => setHandoverFileUrl(event.target.value)} className="form-control mt-1 w-full" placeholder="https://..." />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => { setActionAsset(null); setActionMode(null); }} className="btn btn-secondary">Hủy</button>
                  <button type="submit" className="btn btn-primary">{actionTitle}</button>
                </div>
              </form>
            )}
        </AdminModal>
      )}
    </div>
  );
};
