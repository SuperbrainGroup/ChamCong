import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';
import { ArrowLeftRight, Clock3, Package, Plus, Search, Undo2, Wrench } from 'lucide-react';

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
type ActionMode = 'ASSIGN' | 'TRANSFER' | 'RETURN' | 'STATUS' | 'HISTORY';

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
}

interface AssetHistoryItem {
  id: number;
  actionType: string;
  employeeName?: string | null;
  departmentName?: string | null;
  actionDate: string;
  conditionNote?: string | null;
  handoverFileUrl?: string | null;
  performedByName?: string | null;
}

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
  const [history, setHistory] = useState<AssetHistoryItem[]>([]);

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
    setActionStatus(asset.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE');
    if (mode === 'HISTORY') {
      api.get<{ items: AssetHistoryItem[] }>(`/v1/hrm/assets/${asset.id}/history`)
        .then(response => setHistory(response.data.items || []))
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
          conditionNote: actionNote.trim() || null,
          handoverFileUrl: handoverFileUrl.trim() || null
        });
      else
        await api.post(`/v1/hrm/assets/${actionAsset.id}/status`, {
          status: actionStatus,
          conditionNote: actionNote.trim() || null,
          handoverFileUrl: handoverFileUrl.trim() || null
        });
      toast.success(
        actionMode === 'ASSIGN' ? 'Đã cấp phát tài sản.' :
        actionMode === 'TRANSFER' ? 'Đã điều chuyển tài sản.' :
        actionMode === 'RETURN' ? 'Đã thu hồi tài sản về kho.' : 'Đã cập nhật tình trạng tài sản.'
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
    actionMode === 'STATUS' ? 'Cập nhật tình trạng' : 'Lịch sử tài sản';

  return (
    <div className="space-y-5">
      <PageHeader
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

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">Mã / Tài sản</th>
                <th className="px-3 py-3">Nhóm / Định danh</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="px-3 py-3">Người / Bộ phận giữ</th>
                <th className="px-3 py-3">Ngày bàn giao</th>
                <th className="px-3 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-500">Đang tải tài sản...</td></tr>
              ) : assets.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-500">Không có tài sản phù hợp.</td></tr>
              ) : assets.map(asset => (
                <tr key={asset.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-3">
                    <span className="block font-mono text-xs font-bold text-blue-700">{asset.assetCode}</span>
                    <span className="mt-1 block font-semibold text-slate-900">{asset.assetName}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className="block text-xs font-semibold text-slate-700">{categoryLabel(asset.category)}</span>
                    <span className="mt-1 block text-xs text-slate-500">{asset.identifierInfo || asset.specifications || '—'}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusClasses[asset.status]}`}>
                      {statusLabels[asset.status]}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-700">
                    {asset.currentEmployeeName || asset.currentDepartmentName || '—'}
                    {asset.currentEmployeeName && <span className="block text-[11px] text-slate-500">{asset.currentDepartmentName}</span>}
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600">{asset.assignedDate ? new Date(asset.assignedDate).toLocaleDateString('vi-VN') : '—'}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {asset.status === 'AVAILABLE' ? (
                        <button type="button" onClick={() => openAction(asset, 'ASSIGN')} className="btn btn-primary btn-sm">Cấp phát</button>
                      ) : asset.status === 'ASSIGNED' ? (
                        <>
                          <button type="button" onClick={() => openAction(asset, 'RETURN')} className="btn btn-secondary btn-sm inline-flex items-center gap-1"><Undo2 size={13} /> Thu hồi</button>
                          <button type="button" onClick={() => openAction(asset, 'TRANSFER')} className="btn btn-secondary btn-sm inline-flex items-center gap-1"><ArrowLeftRight size={13} /> Điều chuyển</button>
                        </>
                      ) : null}
                      {asset.status !== 'ASSIGNED' && asset.status !== 'INACTIVE' && (
                        <button type="button" onClick={() => openAction(asset, 'STATUS')} className="btn btn-secondary btn-sm inline-flex items-center gap-1"><Wrench size={13} /> Báo sửa</button>
                      )}
                      <button type="button" onClick={() => openEditForm(asset)} className="btn btn-secondary btn-sm">Sửa</button>
                      <button type="button" onClick={() => openAction(asset, 'HISTORY')} className="btn btn-secondary btn-sm inline-flex items-center gap-1"><Clock3 size={13} /> Lịch sử</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
                <input type="date" value={assetForm.warrantyUntil} onChange={event => setAssetForm({ ...assetForm, warrantyUntil: event.target.value })} className="form-control mt-1 w-full" />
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
          icon={actionMode === 'HISTORY' ? <Clock3 size={20} /> : actionMode === 'STATUS' ? <Wrench size={20} /> : <Package size={20} />}
          maxWidth="620px"
          onClose={() => { setActionAsset(null); setActionMode(null); }}
          closeOnOverlayClick
        >
            {actionMode === 'HISTORY' ? (
              <div className="max-h-[60vh] overflow-y-auto">
                {history.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Chưa có lịch sử.</p> : (
                  <ol className="space-y-3">
                    {history.map(item => (
                      <li key={item.id} className="border-l-2 border-blue-200 pl-3">
                        <p className="text-xs font-bold text-slate-900">{item.actionType} · {new Date(item.actionDate).toLocaleString('vi-VN')}</p>
                        <p className="mt-1 text-xs text-slate-600">
                          {item.employeeName || item.departmentName || 'Kho'} · Thực hiện bởi {item.performedByName || 'HCNS'}
                        </p>
                        {item.conditionNote && <p className="mt-1 text-xs text-slate-500">{item.conditionNote}</p>}
                        {item.handoverFileUrl && <a className="mt-1 block text-xs text-blue-700 underline" href={item.handoverFileUrl} target="_blank" rel="noreferrer">Mở biên bản bàn giao</a>}
                      </li>
                    ))}
                  </ol>
                )}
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
                {actionMode === 'STATUS' && (
                  <label className="block text-xs font-semibold text-slate-700">Tình trạng mới
                    <select value={actionStatus} onChange={event => setActionStatus(event.target.value as AssetStatus)} className="form-control mt-1 w-full">
                      <option value="MAINTENANCE">Đang sửa chữa</option>
                      <option value="INACTIVE">Ngưng sử dụng / hỏng</option>
                      {actionAsset.status === 'MAINTENANCE' && <option value="AVAILABLE">Đã sửa xong — đưa về kho</option>}
                    </select>
                  </label>
                )}
                {actionMode === 'RETURN' && (actionAsset.category === 'SIM_CARD' || actionAsset.category === 'ACCOUNT') && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                    {actionAsset.category === 'SIM_CARD'
                      ? 'Xác nhận đã thu hồi SIM vật lý trước khi hoàn tất.'
                      : 'Xác nhận đã đổi mật khẩu tài khoản trước khi hoàn tất.'}
                  </div>
                )}
                <label className="block text-xs font-semibold text-slate-700">
                  {actionMode === 'RETURN' ? 'Ghi chú xác nhận bàn giao *' : 'Tình trạng / ghi chú bàn giao'}
                  <textarea
                    required={actionMode === 'RETURN' && (actionAsset.category === 'SIM_CARD' || actionAsset.category === 'ACCOUNT')}
                    value={actionNote}
                    onChange={event => setActionNote(event.target.value)}
                    rows={3}
                    className="form-control mt-1 w-full"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">Liên kết biên bản (nếu có)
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
