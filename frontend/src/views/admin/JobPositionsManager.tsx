import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Department, JobPosition } from '../../types';
import { Edit2, Plus, Trash2, X } from 'lucide-react';

type PositionForm = {
  departmentId: number;
  parentPositionId: number | null;
  code: string;
  title: string;
  headcountQuota: number;
  isActive: boolean;
};

const EMPTY_FORM: PositionForm = {
  departmentId: 0,
  parentPositionId: null,
  code: '',
  title: '',
  headcountQuota: 1,
  isActive: true
};

export const JobPositionsManager: React.FC<{
  onPositionsChanged?: (positions: JobPosition[]) => void;
}> = ({ onPositionsChanged }) => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [positions, setPositions] = useState<JobPosition[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingPosition, setEditingPosition] = useState<JobPosition | null>(null);
  const [form, setForm] = useState<PositionForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<JobPosition | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<number>(0);
  const [reassigning, setReassigning] = useState(false);

  const fetchData = async () => {
    if (!selectedCompany) {
      setPositions([]);
      setDepartments([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [positionResponse, departmentResponse] = await Promise.all([
        api.get<JobPosition[]>(`/job-positions?companyId=${selectedCompany.id}`),
        api.get<Department[]>(`/companies/${selectedCompany.id}/departments`)
      ]);
      setPositions(positionResponse.data);
      onPositionsChanged?.(positionResponse.data);
      setDepartments(departmentResponse.data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải danh mục vị trí.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedCompany?.id]);

  const openCreate = () => {
    setEditingPosition(null);
    setForm({ ...EMPTY_FORM, departmentId: departments[0]?.id ?? 0 });
    setShowForm(true);
  };

  const openEdit = (position: JobPosition) => {
    setEditingPosition(position);
    setForm({
      departmentId: position.departmentId,
      parentPositionId: position.parentPositionId ?? null,
      code: position.code,
      title: position.title,
      headcountQuota: position.headcountQuota,
      isActive: position.isActive
    });
    setShowForm(true);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCompany) return;

    setSaving(true);
    const payload = {
      companyId: selectedCompany.id,
      departmentId: form.departmentId,
      parentPositionId: form.parentPositionId,
      code: form.code.trim(),
      title: form.title.trim(),
      headcountQuota: form.headcountQuota,
      isActive: form.isActive
    };

    try {
      if (editingPosition) {
        await api.put(`/job-positions/${editingPosition.id}`, payload);
      } else {
        await api.post('/job-positions', payload);
      }
      setShowForm(false);
      toast.success(editingPosition ? 'Đã cập nhật vị trí.' : 'Đã thêm vị trí mới.');
      await fetchData();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu vị trí.');
    } finally {
      setSaving(false);
    }
  };

  const requestReassignment = (position: JobPosition) => {
    const replacement = positions.find(item =>
      item.id !== position.id &&
      item.companyId === position.companyId &&
      item.departmentId === position.departmentId);
    if (!replacement) {
      toast.error('Chưa có chức danh thay thế trong cùng bộ phận. Hãy tạo chức danh thay thế trước khi xóa.');
      return;
    }

    setPendingDelete(position);
    setReassignTargetId(replacement.id);
  };

  const handleDelete = async (position: JobPosition) => {
    if (position.currentCount > 0 || position.hasRequirementProfile) {
      requestReassignment(position);
      return;
    }

    const confirmed = await toast.confirm({
      title: 'Xóa vị trí',
      message: `Xóa vị trí "${position.title}"?`,
      confirmText: 'Xóa vị trí',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      await api.delete(`/job-positions/${position.id}`);
      toast.success('Đã xóa vị trí.');
      await fetchData();
    } catch (error: any) {
      if (error.response?.status === 409) {
        requestReassignment(position);
        return;
      }
      toast.error(error.response?.data?.message || 'Không thể xóa vị trí.');
    }
  };

  const handleReassignAndDelete = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pendingDelete || !reassignTargetId) return;

    setReassigning(true);
    try {
      await api.delete(`/job-positions/${pendingDelete.id}?reassignToPositionId=${reassignTargetId}`);
      setPendingDelete(null);
      toast.success('Đã chuyển nhân viên và xóa vị trí.');
      await fetchData();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể chuyển nhân viên và xóa vị trí.');
    } finally {
      setReassigning(false);
    }
  };

  return (
    <div>
      {!selectedCompany ? (
        <div className="card" style={{ padding: '24px', color: '#64748b' }}>Vui lòng chọn hội sở để quản lý danh mục vị trí.</div>
      ) : (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Danh mục Chức danh</div>
            <button className="btn btn-primary btn-sm" onClick={openCreate} disabled={departments.length === 0}>
              <Plus size={15} />
              <span>Thêm chức danh</span>
            </button>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>Đang tải danh mục chức danh...</div>
            ) : positions.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>
                Chưa có chức danh nào. Hãy thêm chức danh đầu tiên.
              </div>
            ) : (
              <div className="table-container" style={{ border: 'none' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Bộ phận</th>
                      <th>Chức danh</th>
                      <th style={{ width: '150px', textAlign: 'center' }}>Số lượng</th>
                      <th style={{ width: '140px', textAlign: 'center' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map(position => (
                      <tr key={position.id}>
                        <td>{position.departmentName}</td>
                        <td style={{ fontWeight: 600 }}>
                          {position.title}
                          {position.parentPositionTitle && (
                            <small style={{ display: 'block', marginTop: '3px', color: '#64748b', fontWeight: 400 }}>
                              Báo cáo cho: {position.parentPositionTitle}
                            </small>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>{position.currentCount} / {position.headcountQuota}</td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => openEdit(position)} aria-label={`Sửa ${position.title}`}>
                              <Edit2 size={13} />
                            </button>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleDelete(position)} aria-label={`Xóa ${position.title}`}>
                              <Trash2 size={13} color="var(--danger)" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onMouseDown={event => {
          if (event.target === event.currentTarget && !saving) setShowForm(false);
        }}>
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <div className="card-title">{editingPosition ? 'Chỉnh sửa vị trí' : 'Thêm vị trí mới'}</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowForm(false)} disabled={saving} aria-label="Đóng">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label">Bộ phận *</label>
                  <select
                    className="form-control"
                    value={form.departmentId}
                    onChange={event => setForm(current => ({ ...current, departmentId: Number(event.target.value) }))}
                    disabled={Boolean(editingPosition)}
                    required
                  >
                    {departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
                  </select>
                  {editingPosition && <small style={{ color: '#64748b' }}>Không thể chuyển bộ phận khi chỉnh sửa. Hãy tạo chức danh mới ở bộ phận đích.</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">Mã vị trí *</label>
                  <input
                    className="form-control"
                    value={form.code}
                    onChange={event => setForm(current => ({ ...current, code: event.target.value.toUpperCase() }))}
                    maxLength={50}
                    placeholder="Ví dụ: GV, TP_HR"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tên chức danh *</label>
                  <input
                    className="form-control"
                    value={form.title}
                    onChange={event => setForm(current => ({ ...current, title: event.target.value }))}
                    maxLength={150}
                    placeholder="Ví dụ: Giáo viên, Trưởng phòng"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Chức danh cấp trên</label>
                  <select
                    className="form-control"
                    value={form.parentPositionId ?? 0}
                    onChange={event => setForm(current => ({
                      ...current,
                      parentPositionId: Number(event.target.value) || null
                    }))}
                  >
                    <option value={0}>Không có — cấp cao nhất trong bộ phận</option>
                    {positions
                      .filter(position =>
                        position.id !== editingPosition?.id &&
                        position.companyId === selectedCompany?.id &&
                        position.departmentId === form.departmentId)
                      .map(position => (
                        <option key={position.id} value={position.id}>{position.title}</option>
                      ))}
                  </select>
                  <small style={{ color: '#64748b' }}>Người ở chức danh này có thể xem công việc của nhân viên cùng bộ phận.</small>
                </div>
                <div className="form-group">
                  <label className="form-label">Chỉ tiêu nhân sự</label>
                  <input
                    className="form-control"
                    type="number"
                    min={0}
                    value={form.headcountQuota}
                    onChange={event => setForm(current => ({ ...current, headcountQuota: Number(event.target.value) }))}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '9px', color: '#334155', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={event => setForm(current => ({ ...current, isActive: event.target.checked }))}
                  />
                  Đang hoạt động và có thể chọn cho nhân viên mới
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)} disabled={saving}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu...' : 'Lưu vị trí'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div className="modal-overlay" onMouseDown={event => {
          if (event.target === event.currentTarget && !reassigning) setPendingDelete(null);
        }}>
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div className="card-title">Chuyển nhân viên trước khi xóa</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPendingDelete(null)} disabled={reassigning} aria-label="Đóng">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleReassignAndDelete}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ margin: 0, color: '#475569', lineHeight: 1.5 }}>
                  Chọn chức danh thay thế trong cùng bộ phận. Sau khi xác nhận, nhân viên và dữ liệu liên quan đến
                  <strong> {pendingDelete.title}</strong> sẽ được chuyển sang chức danh thay thế trước khi xóa.
                </p>
                <div className="form-group">
                  <label className="form-label">Vị trí thay thế *</label>
                  <select className="form-control" value={reassignTargetId} onChange={event => setReassignTargetId(Number(event.target.value))} required>
                    {positions
                      .filter(position =>
                        position.id !== pendingDelete.id &&
                        position.companyId === pendingDelete.companyId &&
                        position.departmentId === pendingDelete.departmentId)
                      .map(position => (
                        <option key={position.id} value={position.id}>{position.title}</option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPendingDelete(null)} disabled={reassigning}>Hủy</button>
                <button type="submit" className="btn btn-danger" disabled={reassigning || !reassignTargetId}>
                  {reassigning ? 'Đang chuyển...' : 'Chuyển và xóa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
