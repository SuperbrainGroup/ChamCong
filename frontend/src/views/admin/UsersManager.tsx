import React, { useState, useEffect } from 'react';
import { User, Company } from '../../types';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Users, Plus, Edit2, Trash2, Lock, Unlock, KeyRound, ArrowLeft, Shield, AlertCircle, Building2, Filter, Search, RotateCcw } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';

interface UsersManagerProps {
  onBack?: () => void;
}

export const UsersManager: React.FC<UsersManagerProps> = ({ onBack }) => {
  const { user: currentUser, selectedCompany } = useAuth();
  const isCurrentUserAdmin = currentUser?.role === 'Admin';
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);

  // Từ khóa tìm kiếm
  const [searchKeyword, setSearchKeyword] = useState('');

  // Modal thêm/sửa
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'Admin' | 'Director' | 'HR' | 'Employee'>('HR');
  const [isActive, setIsActive] = useState(true);
  const [assignedCompanies, setAssignedCompanies] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal đặt lại mật khẩu
  const [resettingUser, setResettingUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [uRes, cRes] = await Promise.all([
        api.get<User[]>('/users'),
        api.get<Company[]>('/companies'),
      ]);
      setUsers(uRes.data);
      setCompanies(cRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleOpenCreate = () => {
    setEditingId(null);
    setUsername('');
    setFullName('');
    setPassword('');
    setRole('HR');
    setIsActive(true);
    setAssignedCompanies(selectedCompany ? [selectedCompany.id] : (companies.length > 0 ? [companies[0].id] : []));
    setError(null);
    setShowModal(true);
  };

  const handleOpenEdit = (u: User) => {
    setEditingId(u.id);
    setUsername(u.username);
    setFullName(u.fullName);
    setRole(u.role);
    setIsActive(u.isActive);
    setAssignedCompanies(u.assignedCompanyIds || []);
    setError(null);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      if (editingId) {
        await api.put(`/users/${editingId}`, {
          fullName,
          role,
          isActive,
          assignedCompanyIds: assignedCompanies,
        });
      } else {
        await api.post('/users', {
          username,
          fullName,
          password,
          role,
          assignedCompanyIds: assignedCompanies,
        });
      }
      setShowModal(false);
      toast.success(editingId ? 'Cập nhật tài khoản thành công!' : 'Thêm tài khoản mới thành công!');
      await fetchData();
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Lỗi khi lưu tài khoản.';
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async (u: User) => {
    const confirmed = await toast.confirm({
      title: u.isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
      message: u.isLocked
        ? `Bạn có chắc muốn mở khóa cho tài khoản @${u.username}?`
        : `Bạn có chắc muốn khóa tài khoản @${u.username}? Tài khoản sẽ không thể đăng nhập.`,
      confirmText: u.isLocked ? 'Mở khóa' : 'Khóa tài khoản',
      type: u.isLocked ? 'primary' : 'warning'
    });
    if (!confirmed) return;

    try {
      await api.post(`/users/${u.id}/toggle-lock`);
      toast.success(u.isLocked ? `Đã mở khóa tài khoản @${u.username}` : `Đã khóa tài khoản @${u.username}`);
      await fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi thay đổi trạng thái khóa.');
    }
  };

  const handleDeleteUser = async (u: User) => {
    if (!isCurrentUserAdmin) {
      toast.error('Chỉ Quản trị viên hệ thống (Admin) mới có quyền xóa tài khoản người dùng.');
      return;
    }

    if (currentUser?.id === u.id) {
      toast.error('Bạn không thể tự xóa tài khoản của chính mình đang đăng nhập.');
      return;
    }

    // BƯỚC 1: Toast confirm xác nhận xóa tài khoản (Bước 1/2)
    const confirmedStep1 = await toast.confirm({
      title: 'Xác nhận xóa tài khoản (Bước 1/2)',
      message: `Bạn có chắc chắn muốn xóa tài khoản @${u.username} (${u.fullName} - ${u.role}) khỏi hệ thống?`,
      confirmText: 'Tiếp tục xóa',
      cancelText: 'Hủy bỏ',
      type: 'warning'
    });
    if (!confirmedStep1) return;

    // BƯỚC 2: Toast confirm nguy hiểm cấp cao (Bước 2/2)
    const confirmedStep2 = await toast.confirm({
      title: '⚠️ CẢNH BÁO NGUY HIỂM: Xóa tài khoản vĩnh viễn (Bước 2/2)',
      message: `Tài khoản @${u.username} sẽ bị XÓA VĨNH VIỄN khỏi hệ thống cùng toàn bộ phân quyền hội sở, thông báo và token đăng nhập liên quan. Thao tác này KHÔNG THỂ HOÀN TÁC! Bạn có chắc chắn 100% muốn xóa không?`,
      confirmText: 'XÓA TÀI KHOẢN VĨNH VIỄN',
      cancelText: 'Hủy thao tác',
      type: 'danger'
    });
    if (!confirmedStep2) return;

    try {
      const res = await api.delete(`/users/${u.id}`);
      toast.success(res.data?.message || `Đã xóa vĩnh viễn tài khoản @${u.username} thành công.`);
      await fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi xóa tài khoản người dùng.');
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resettingUser) return;
    setResetting(true);
    try {
      await api.post(`/users/${resettingUser.id}/reset-password`, { newPassword });
      setResettingUser(null);
      setNewPassword('');
      toast.success('Đã đặt lại mật khẩu thành công. Người dùng sẽ phải đổi mật khẩu khi đăng nhập.');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi đặt lại mật khẩu.');
    } finally {
      setResetting(false);
    }
  };

  const compMap = React.useMemo(() => {
    return new Map(companies.map(c => [c.id, c]));
  }, [companies]);

  // Danh sách tài khoản đã lọc theo Hội sở làm việc đang chọn và Từ khóa tìm kiếm
  const filteredUsers = React.useMemo(() => {
    return users.filter(u => {
      // 1. Lọc theo Hội sở làm việc đang chọn từ header
      let matchComp = true;
      if (selectedCompany) {
        matchComp = u.role === 'Admin' || (u.assignedCompanyIds && u.assignedCompanyIds.includes(selectedCompany.id));
      }

      // 2. Lọc theo từ khóa tìm kiếm (username, fullName, employeeCode)
      let matchSearch = true;
      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        matchSearch = u.username.toLowerCase().includes(kw) ||
          u.fullName.toLowerCase().includes(kw) ||
          (u.employeeCode ? u.employeeCode.toLowerCase().includes(kw) : false);
      }

      return matchComp && matchSearch;
    });
  }, [users, selectedCompany, searchKeyword]);

  return (
    <div className="admin-page-shell" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <PageHeader
        className="admin-page-header"
        icon={Users}
        title="Quản Trị Tài Khoản & Phân Quyền"
        subtitle="Quản lý tài khoản đăng nhập, gán vai trò Quản trị viên và Hội sở phụ trách"
        actions={
          <button className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} />
            <span>Tạo tài khoản mới</span>
          </button>
        }
      />

      {/* THANH THÔNG TIN HỘI SỞ ĐANG CHỌN & TÌM KIẾM TÀI KHOẢN */}
      <div style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '12px',
        padding: '14px 18px',
        border: '1px solid var(--neutral-200)',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', color: 'var(--neutral-500)' }}>
            (Hiển thị {filteredUsers.length} tài khoản)
          </span>
        </div>

        {/* Ô tìm kiếm tài khoản */}
        <div style={{ position: 'relative', minWidth: '260px' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
          <input
            type="text"
            placeholder="Tìm theo user, họ tên..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 32px',
              borderRadius: '8px',
              border: '1px solid var(--neutral-300)',
              fontSize: '13px'
            }}
          />
        </div>
      </div>

      <div className="card">
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>
              Đang tải danh sách tài khoản...
            </div>
          ) : (
            <div className="table-container" style={{ border: 'none' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: '50px', textAlign: 'center' }}>STT</th>
                    <th>Tên đăng nhập</th>
                    <th>Họ và tên</th>
                    <th style={{ textAlign: 'center' }}>Vai trò</th>
                    <th>Hội sở được gán</th>
                    <th style={{ textAlign: 'center' }}>Trạng thái</th>
                    <th style={{ textAlign: 'center' }}>Đăng nhập cuối</th>
                    <th style={{ textAlign: 'center', width: '220px' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length > 0 ? (
                    filteredUsers.map((u, idx) => (
                      <tr key={u.id}>
                        <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                        <td style={{ fontWeight: 700 }}>{u.username}</td>
                        <td style={{ fontWeight: 600 }}>{u.fullName}</td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`badge ${
                            u.role === 'Admin' ? 'badge-primary' :
                            u.role === 'Director' ? 'badge-warning' :
                            u.role === 'HR' ? 'badge-info' : 'badge-neutral'
                          }`}>
                            {u.role === 'Admin' ? 'Quản trị viên (Admin)' :
                             u.role === 'Director' ? 'Ban Giám Đốc (Director)' :
                             u.role === 'HR' ? 'Nhân sự & Chấm công (HCNS)' : 'NV Tự chấm công (Employee)'}
                          </span>
                        </td>
                        <td>
                          {u.role === 'Admin' ? (
                            u.assignedCompanyIds && u.assignedCompanyIds.length > 0 ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                  {u.assignedCompanyIds.map((cid) => {
                                    const c = compMap.get(cid);
                                    return c ? (
                                      <span key={cid} className="badge badge-primary" style={{ fontSize: '11px' }}>
                                        {c.code}
                                      </span>
                                    ) : null;
                                  })}
                                </div>
                                <span style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>
                                  (Chỉ nhận thông báo {u.assignedCompanyIds.length} cơ sở được gán)
                                </span>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span style={{ fontSize: '12px', color: 'var(--primary-text)', fontWeight: 600 }}>
                                  Toàn quyền tất cả hội sở
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>
                                  (Nhận thông báo mọi hội sở)
                                </span>
                              </div>
                            )
                          ) : u.assignedCompanyIds && u.assignedCompanyIds.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {u.assignedCompanyIds.map((cid) => {
                                const c = compMap.get(cid);
                                return c ? (
                                  <span key={cid} className="badge badge-neutral" style={{ fontSize: '11px' }}>
                                    {c.code}
                                  </span>
                                ) : null;
                              })}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--danger-text)' }}>Chưa gán hội sở</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {u.isLocked ? (
                            <span className="badge badge-danger">Bị khóa (sai pass)</span>
                          ) : !u.isActive ? (
                            <span className="badge badge-neutral">Vô hiệu hóa</span>
                          ) : (
                            <span className="badge badge-success">Đang hoạt động</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '12px', color: 'var(--neutral-500)' }}>
                          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('vi-VN') : 'Chưa đăng nhập'}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleOpenEdit(u)} title="Sửa thông tin">
                              <Edit2 size={13} />
                            </button>

                            <button className="btn btn-secondary btn-sm" onClick={() => { setResettingUser(u); setNewPassword('Admin@123'); }} title="Đặt lại mật khẩu">
                              <KeyRound size={13} />
                            </button>

                            <button
                              className={`btn btn-sm ${u.isLocked ? 'btn-danger' : 'btn-secondary'}`}
                              onClick={() => handleToggleLock(u)}
                              title={u.isLocked ? 'Mở khóa' : 'Khóa tài khoản'}
                            >
                              {u.isLocked ? <Unlock size={13} /> : <Lock size={13} />}
                            </button>

                            {isCurrentUserAdmin && (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleDeleteUser(u)}
                                disabled={currentUser?.id === u.id}
                                title={currentUser?.id === u.id ? 'Không thể tự xóa tài khoản của mình' : 'Xóa tài khoản vĩnh viễn'}
                                style={{
                                  color: currentUser?.id === u.id ? '#94a3b8' : '#dc2626',
                                  borderColor: currentUser?.id === u.id ? '#e2e8f0' : '#fecaca',
                                  backgroundColor: currentUser?.id === u.id ? '#f8fafc' : '#fef2f2',
                                  cursor: currentUser?.id === u.id ? 'not-allowed' : 'pointer'
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--neutral-400)' }}>
                        <div style={{ fontSize: '14px', fontWeight: 600 }}>Không tìm thấy tài khoản nào phù hợp bộ lọc</div>
                        <div style={{ fontSize: '12px', marginTop: '4px' }}>Thử đổi hội sở làm việc ở trên hoặc xóa từ khóa tìm kiếm.</div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Thêm/Sửa Tài khoản */}
      {showModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '540px' }}>
            <div className="modal-header">
              <div className="card-title">{editingId ? 'Chỉnh sửa Tài khoản' : 'Tạo Tài khoản mới'}</div>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowModal(false)}>✕</button>
            </div>

            <form onSubmit={handleSave}>
              <div className="modal-body">
                {error && (
                  <div style={{
                    padding: '10px 14px',
                    backgroundColor: 'var(--danger-light)',
                    color: 'var(--danger-text)',
                    borderRadius: 'var(--radius)',
                    fontSize: '13px',
                    marginBottom: '16px'
                  }}>
                    {error}
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Tên đăng nhập</label>
                  <input
                    type="text"
                    className="form-control"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase())}
                    disabled={!!editingId}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Họ và tên</label>
                  <input
                    type="text"
                    className="form-control"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>

                {!editingId && (
                  <div className="form-group">
                    <label className="form-label">Mật khẩu khởi tạo (tối thiểu 8 ký tự)</label>
                    <input
                      type="password"
                      className="form-control"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Vai trò</label>
                  <select
                    className="form-control"
                    value={role}
                    onChange={(e) => setRole(e.target.value as any)}
                  >
                    <option value="HR">Nhân sự & Chấm công (HCNS)</option>
                    <option value="Employee">Nhân viên tự chấm công (Employee)</option>
                    {isCurrentUserAdmin && <option value="Director">Ban Giám Đốc (Director)</option>}
                    {isCurrentUserAdmin && <option value="Admin">Quản trị viên (Admin)</option>}
                  </select>
                </div>

                <div className="form-group">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <label className="form-label" style={{ marginBottom: 0 }}>
                      {role === 'Admin' 
                        ? 'Gán các Hội sở phụ trách & Nhận thông báo'
                        : role === 'HR'
                        ? 'Gán các Hội sở phụ trách & Nhận thông báo (Bắt buộc)'
                        : 'Hội sở trực thuộc'}
                    </label>
                    {role === 'Admin' && (
                      <span style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>
                        (Trống = Nhận thông báo & Quản lý tất cả)
                      </span>
                    )}
                  </div>
                  <div style={{
                    maxHeight: '160px',
                    overflowY: 'auto',
                    border: '1px solid var(--neutral-300)',
                    borderRadius: 'var(--radius)',
                    padding: '8px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}>
                    {companies.map((c) => (
                      <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={assignedCompanies.includes(c.id)}
                          onChange={(e) => {
                            if (e.target.checked) setAssignedCompanies([...assignedCompanies, c.id]);
                            else setAssignedCompanies(assignedCompanies.filter(x => x !== c.id));
                          }}
                        />
                        <span>{c.code} - {c.name}</span>
                      </label>
                    ))}
                  </div>
                  {role === 'Admin' && assignedCompanies.length === 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--primary)', marginTop: '4px' }}>
                      ℹ️ Đang thiết lập <strong>Toàn quyền</strong>: Nhận thông báo và quản lý tất cả các cơ sở. Tick chọn các cơ sở cụ thể nếu muốn hạn chế chỉ nhận thông báo từ cơ sở đó.
                    </div>
                  )}
                  {role === 'Admin' && assignedCompanies.length > 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--success-text)', marginTop: '4px' }}>
                      ✅ Tài khoản Admin này sẽ chỉ nhận thông báo và làm việc với {assignedCompanies.length} hội sở đã chọn.
                    </div>
                  )}
                </div>

                {editingId && (
                  <div className="form-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                      />
                      <span>Tài khoản đang hoạt động</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)} disabled={saving}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu...' : 'Lưu tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Đặt lại mật khẩu */}
      {resettingUser && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <div className="card-title">Đặt lại mật khẩu: {resettingUser.username}</div>
              <button className="btn btn-secondary btn-sm" onClick={() => setResettingUser(null)}>✕</button>
            </div>

            <form onSubmit={handleResetPasswordSubmit}>
              <div className="modal-body">
                <p style={{ fontSize: '13px', color: 'var(--neutral-600)', marginBottom: '16px' }}>
                  Người dùng sẽ nhận mật khẩu mới này và bị buộc phải đổi mật khẩu ở lần đăng nhập tiếp theo.
                </p>

                <div className="form-group">
                  <label className="form-label">Mật khẩu mới (tối thiểu 8 ký tự)</label>
                  <input
                    type="password"
                    className="form-control"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setResettingUser(null)} disabled={resetting}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={resetting}>
                  {resetting ? 'Đang lưu...' : 'Xác nhận đặt lại'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
