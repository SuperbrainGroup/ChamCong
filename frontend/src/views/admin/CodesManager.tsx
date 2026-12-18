import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AttendanceCode } from '../../types';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { FileText, Plus, AlertCircle } from 'lucide-react';

interface CodesManagerProps {
  onBack?: () => void;
}

export const CodesManager: React.FC<CodesManagerProps> = () => {
  const { selectedCompany, user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const toast = useToast();
  const [codes, setCodes] = useState<AttendanceCode[]>([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingCode, setEditingCode] = useState<AttendanceCode | null>(null);
  const [codeValue, setCodeValue] = useState('');
  const [name, setName] = useState('');
  const [workVal, setWorkVal] = useState(0);
  const [holidayVal, setHolidayVal] = useState(0);
  const [annualVal, setAnnualVal] = useState(0);
  const [paidVal, setPaidVal] = useState(0);
  const [fundType, setFundType] = useState(0);
  const [fundDeduct, setFundDeduct] = useState(0);
  const [isHalfLeave, setIsHalfLeave] = useState(false);
  const [color, setColor] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [condition, setCondition] = useState('');
  const [saving, setSaving] = useState(false);

  const [deletingCode, setDeletingCode] = useState<AttendanceCode | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCodes = async () => {
    if (!selectedCompany) return;
    setLoading(true);
    try {
      const res = await api.get<AttendanceCode[]>(`/companies/${selectedCompany.id}/codes`);
      setCodes(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCodes();
  }, [selectedCompany?.id]);

  const handleOpenCreate = () => {
    if (!isAdmin) return;
    const maxOrder = codes.reduce((m, c) => Math.max(m, c.sortOrder || 0), 0);
    setEditingCode(null);
    setCodeValue('');
    setName('');
    setWorkVal(0);
    setHolidayVal(0);
    setAnnualVal(0);
    setPaidVal(0);
    setFundType(0);
    setFundDeduct(0);
    setIsHalfLeave(false);
    setColor('');
    setSortOrder(maxOrder + 1);
    setCondition('');
    setShowModal(true);
  };

  const handleOpenEdit = (c: AttendanceCode) => {
    if (!isAdmin) return;
    setEditingCode(c);
    setCodeValue(c.code);
    setName(c.name);
    setWorkVal(c.workValue);
    setHolidayVal(c.holidayValue);
    setAnnualVal(c.annualLeaveValue);
    setPaidVal(c.paidLeaveValue);
    setFundType(c.fundType);
    setFundDeduct(c.fundDeduct);
    setIsHalfLeave(c.isHalfLeave);
    setColor(c.color || '');
    setSortOrder(c.sortOrder);
    setCondition(c.condition || '');
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingCode(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.warning('Bạn chỉ có quyền xem bảng mã ký hiệu chấm công.');
      return;
    }
    if (!selectedCompany) return;

    const trimmedCode = codeValue.trim();
    const trimmedName = name.trim();
    if (!trimmedCode) {
      toast.warning('Vui lòng nhập Mã ký hiệu.');
      return;
    }
    if (!trimmedName) {
      toast.warning('Vui lòng nhập Tên mã ký hiệu.');
      return;
    }

    const payload = {
      code: trimmedCode,
      name: trimmedName,
      workValue: workVal,
      holidayValue: holidayVal,
      annualLeaveValue: annualVal,
      paidLeaveValue: paidVal,
      fundType,
      fundDeduct,
      isHalfLeave,
      color: color.replace('#', '').trim() || null,
      sortOrder,
      condition: condition.trim() || null,
    };

    setSaving(true);
    try {
      if (editingCode) {
        await api.put(`/companies/${selectedCompany.id}/codes/${editingCode.id}`, payload);
        toast.success('Đã cập nhật mã ký hiệu chấm công thành công!');
      } else {
        await api.post(`/companies/${selectedCompany.id}/codes`, payload);
        toast.success(`Đã thêm mới mã ký hiệu "${trimmedCode}" thành công!`);
      }
      handleCloseModal();
      await fetchCodes();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu mã ký hiệu.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isAdmin || !selectedCompany || !deletingCode) return;
    setDeleting(true);
    try {
      await api.delete(`/companies/${selectedCompany.id}/codes/${deletingCode.id}`);
      toast.success(`Đã xóa mã ký hiệu "${deletingCode.code}".`);
      setDeletingCode(null);
      await fetchCodes();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể xóa mã ký hiệu.');
    } finally {
      setDeleting(false);
    }
  };

  if (!selectedCompany) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>
        Vui lòng chọn một Hội sở làm việc trên thanh Navbar để tra cứu hoặc thiết lập cấu hình bảng mã ký hiệu chấm công.
      </div>
    );
  }

  return (
    <div className="admin-page-shell" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <PageHeader
        className="admin-page-header"
        icon={FileText}
        title="Bảng Quy Chuẩn Mã Ký Hiệu Chấm Công"
        subtitle={`${codes.length} mã quy chuẩn xác định giá trị công, ngày phép và màu sắc hiển thị`}
        actions={
          isAdmin ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenCreate}>
              <Plus size={15} />
              <span>Thêm ký hiệu</span>
            </button>
          ) : undefined
        }
      />
      {!isAdmin && (
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          backgroundColor: '#eff6ff',
          color: '#1e40af',
          border: '1px solid #bfdbfe',
          padding: '8px 14px',
          borderRadius: '8px',
          fontSize: '12px',
          fontWeight: 600
        }}>
          <AlertCircle size={15} color="#2563eb" />
          <span>Chế độ chỉ đọc: Chỉ Quản trị viên hệ thống (Admin) mới có quyền chỉnh sửa cấu hình mã ký hiệu.</span>
        </div>
      )}

      <DataTable<AttendanceCode>
        data={codes}
        loading={loading}
        loadingText="Đang tải danh sách mã ký hiệu..."
        emptyMessage="Chưa có mã ký hiệu chấm công nào."
        rowKey={(c) => c.id}
        itemLabel="mã ký hiệu"
        defaultPageSize={20}
        columns={[
          {
            key: 'code',
            header: 'Mã',
            width: 72,
            align: 'center',
            render: (c) => (
              <span
                className="badge"
                style={{
                  backgroundColor: c.color ? `#${c.color}` : 'var(--neutral-100)',
                  color: 'var(--neutral-900)',
                  fontWeight: 800,
                  fontSize: '13px',
                  border: '1px solid var(--neutral-300)',
                }}
              >
                {c.code}
              </span>
            ),
          },
          {
            key: 'name',
            header: 'Tên mã ký hiệu',
            render: (c) => <span style={{ fontWeight: 600 }}>{c.name}</span>,
          },
          {
            key: 'color',
            header: 'Màu nền',
            width: 90,
            align: 'center',
            render: (c) =>
              c.color ? (
                <span
                  style={{
                    display: 'inline-block',
                    width: '22px',
                    height: '22px',
                    backgroundColor: `#${c.color}`,
                    borderRadius: '4px',
                    border: '1px solid var(--neutral-300)',
                  }}
                />
              ) : (
                <span style={{ fontSize: '11px', color: 'var(--neutral-400)' }}>Mặc định</span>
              ),
          },
          {
            key: 'paid',
            header: 'Công hưởng',
            width: 110,
            align: 'center',
            nowrap: true,
            render: (c) => {
              const totalPaid = c.workValue + c.holidayValue + c.annualLeaveValue + c.paidLeaveValue;
              return (
                <span style={{ fontWeight: 700, color: totalPaid > 0 ? 'var(--success-text)' : 'var(--neutral-500)' }}>
                  {totalPaid.toFixed(1)} công
                </span>
              );
            },
          },
          {
            key: 'fund',
            header: 'Tác động phép',
            width: 130,
            align: 'center',
            nowrap: true,
            render: (c) =>
              c.fundDeduct > 0 ? (
                <span className="badge badge-warning">
                  Trừ {c.fundDeduct} {c.fundType === 2 ? 'Quỹ bù' : 'Phép năm'}
                </span>
              ) : (
                <span style={{ color: 'var(--neutral-400)', fontSize: '12px' }}>Không trừ</span>
              ),
          },
          {
            key: 'condition',
            header: 'Điều kiện ghi nhận',
            render: (c) => <span style={{ fontSize: '12px', color: 'var(--neutral-600)' }}>{c.condition || '-'}</span>,
          },
          ...(isAdmin
            ? ([
                {
                  key: 'actions',
                  header: 'Thao tác',
                  width: 100,
                  align: 'right',
                  nowrap: true,
                  render: (c: AttendanceCode) => (
                    <TableActionButtons
                      onEdit={() => handleOpenEdit(c)}
                      editTitle={`Chỉnh sửa mã ${c.code}`}
                      onDelete={() => setDeletingCode(c)}
                      deleteTitle={`Xóa mã ${c.code}`}
                    />
                  ),
                },
              ] as DataTableColumn<AttendanceCode>[])
            : []),
        ]}
      />

      {/* Modal Thêm / Sửa mã ký hiệu (chỉ hiển thị khi là Admin) */}
      {isAdmin && showModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <div className="card-title">
                {editingCode ? `Chỉnh sửa Mã ký hiệu: ${editingCode.code}` : 'Thêm Mã ký hiệu chấm công mới'}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCloseModal}>✕</button>
            </div>

            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Mã ký hiệu *</label>
                    <input
                      type="text"
                      className="form-control"
                      value={codeValue}
                      onChange={(e) => setCodeValue(e.target.value)}
                      maxLength={20}
                      placeholder="VD: CT, P/2, L..."
                      style={{ fontWeight: 700 }}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Tên hiển thị *</label>
                    <input
                      type="text"
                      className="form-control"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={150}
                      placeholder="VD: Công tác ngoài hội sở"
                      required
                    />
                  </div>
                </div>
                {editingCode && codeValue.trim() !== editingCode.code && (
                  <div style={{
                    fontSize: '12px',
                    color: '#92400e',
                    backgroundColor: '#fef3c7',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    marginBottom: '12px'
                  }}>
                    Đổi mã từ <strong>{editingCode.code}</strong> sang <strong>{codeValue.trim() || '...'}</strong> sẽ tự động cập nhật dữ liệu chấm công, đơn phép và lịch của hội sở hiện tại.
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>Làm HC (H)</label>
                    <input type="number" step="0.5" min="0" max="1" className="form-control" value={workVal} onChange={(e) => setWorkVal(parseFloat(e.target.value) || 0)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>Ngày lễ (I)</label>
                    <input type="number" step="0.5" min="0" max="1" className="form-control" value={holidayVal} onChange={(e) => setHolidayVal(parseFloat(e.target.value) || 0)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>Phép năm (K)</label>
                    <input type="number" step="0.5" min="0" max="1" className="form-control" value={annualVal} onChange={(e) => setAnnualVal(parseFloat(e.target.value) || 0)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>Hưởng L (L)</label>
                    <input type="number" step="0.5" min="0" max="1" className="form-control" value={paidVal} onChange={(e) => setPaidVal(parseFloat(e.target.value) || 0)} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Loại quỹ phép khấu trừ</label>
                    <select className="form-control" value={fundType} onChange={(e) => setFundType(parseInt(e.target.value))}>
                      <option value="0">Không tác động quỹ</option>
                      <option value="1">Quỹ phép năm (Annual)</option>
                      <option value="2">Quỹ bù (Comp)</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Số ngày trừ</label>
                    <input type="number" step="0.5" min="0" max="1" className="form-control" value={fundDeduct} onChange={(e) => setFundDeduct(parseFloat(e.target.value) || 0)} />
                  </div>
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={isHalfLeave}
                      onChange={(e) => setIsHalfLeave(e.target.checked)}
                    />
                    <span>Là mã nghỉ nửa ngày (cần kết hợp làm việc nửa buổi còn lại)</span>
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Mã màu hex (Ví dụ: EF949F, F4B7BE...)</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="form-control"
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        placeholder="EF949F"
                      />
                      {color && (
                        <span style={{ width: '28px', height: '28px', backgroundColor: `#${color.replace('#', '')}`, borderRadius: '4px', border: '1px solid var(--neutral-300)', flexShrink: 0 }} />
                      )}
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Thứ tự hiển thị</label>
                    <input type="number" className="form-control" value={sortOrder} onChange={(e) => setSortOrder(parseInt(e.target.value) || 0)} />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Điều kiện ghi nhận</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={handleCloseModal} disabled={saving}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu...' : (editingCode ? 'Lưu thay đổi' : 'Thêm mã ký hiệu')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal xác nhận xóa mã ký hiệu */}
      {isAdmin && deletingCode && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <div className="card-title">Xác nhận xóa mã ký hiệu</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDeletingCode(null)} disabled={deleting}>✕</button>
            </div>
            <div className="modal-body" style={{ fontSize: '14px', lineHeight: 1.5 }}>
              Bạn có chắc muốn xóa ký hiệu <strong>{deletingCode.code}</strong> ({deletingCode.name}) khỏi hội sở <strong>{selectedCompany.name}</strong>?
              <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--neutral-500)' }}>
                Lưu ý: Hệ thống chỉ cho phép xóa các ký hiệu chưa phát sinh dữ liệu chấm công, lịch hoặc đơn nghỉ phép trong hội sở.
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingCode(null)} disabled={deleting}>Hủy</button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? 'Đang xóa...' : 'Xóa ký hiệu'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
