import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { AdminModal } from '../AdminModal';
import { Company, OffboardingCompanyTemplate, OffboardingTemplateItem } from '../../types';
import {
  Settings2,
  Plus,
  Trash2,
  Copy,
  RotateCcw,
  Save,
  ArrowUp,
  ArrowDown,
  Paperclip,
  UserCheck
} from 'lucide-react';

interface Props {
  companyId: number;
  companyName: string;
  onClose: () => void;
}

const CATEGORY_OPTIONS = [
  { value: 'PHYSICAL_ASSET', label: '1. Tài sản Vật lý & Giáo cụ' },
  { value: 'DIGITAL_DATA', label: '2. Dữ liệu & Tài khoản số' },
  { value: 'ONGOING_TASKS', label: '3. Giảng dạy & Công việc Đang làm' },
  { value: 'INSURANCE_PAYROLL', label: '4. Chấm công, BHXH & Lương' },
  { value: 'CUSTOM', label: 'Nhóm tùy chỉnh khác...' }
];

export const CompanyTemplateModal: React.FC<Props> = ({ companyId, companyName, onClose }) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isCustomized, setIsCustomized] = useState(false);
  const [autoIncludeOngoingTasks, setAutoIncludeOngoingTasks] = useState(true);
  const [autoIncludeAssignedAssets, setAutoIncludeAssignedAssets] = useState(true);
  const [items, setItems] = useState<OffboardingTemplateItem[]>([]);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [copySourceId, setCopySourceId] = useState<number>(0);
  const [copying, setCopying] = useState(false);

  const loadTemplate = async () => {
    setLoading(true);
    try {
      const res = await api.get<OffboardingCompanyTemplate>(`/hrm/offboarding/templates?companyId=${companyId}`);
      setIsCustomized(res.data.isCustomized);
      setAutoIncludeOngoingTasks(res.data.settings.autoIncludeOngoingTasks);
      setAutoIncludeAssignedAssets(res.data.settings.autoIncludeAssignedAssets);
      setItems(res.data.items || []);
    } catch {
      toast.error('Không thể tải mẫu checklist bàn giao của công ty.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplate();
    api.get<Company[]>('/companies')
      .then(res => setCompanies((res.data || []).filter(c => c.id !== companyId)))
      .catch(() => { });
  }, [companyId]);

  const handleAddItem = () => {
    const nextOrder = items.length > 0 ? Math.max(...items.map(i => i.sortOrder)) + 1 : 1;
    setItems(prev => [
      ...prev,
      {
        companyId,
        category: 'DIGITAL_DATA',
        categoryLabel: null,
        itemName: '',
        description: '',
        sortOrder: nextOrder,
        requireAttachment: false,
        requireHandoverConfirm: true,
        isActive: true
      }
    ]);
  };

  const updateItem = (idx: number, patch: Partial<OffboardingTemplateItem>) => {
    setItems(prev => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems(prev => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = temp;
      return copy.map((item, i) => ({ ...item, sortOrder: i + 1 }));
    });
  };

  const removeItem = (idx: number) => {
    setItems(prev => prev.filter((_, i) => i !== idx).map((item, i) => ({ ...item, sortOrder: i + 1 })));
  };

  const handleSave = async () => {
    const normalized = items.map((item, idx) => ({
      ...item,
      sortOrder: idx + 1,
      itemName: item.itemName.trim(),
      description: item.description?.trim() || null
    }));

    if (normalized.some(i => !i.itemName)) {
      toast.error('Tên tất cả các mục checklist không được để trống.');
      return;
    }
    if (!normalized.some(i => i.isActive)) {
      toast.error('Cần có ít nhất 1 mục checklist đang kích hoạt.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put<any>(`/hrm/offboarding/templates?companyId=${companyId}`, {
        autoIncludeOngoingTasks,
        autoIncludeAssignedAssets,
        items: normalized
      });
      toast.success(res.data?.message || 'Đã lưu cấu hình mẫu checklist cho công ty!');
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi khi lưu cấu hình checklist.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyFromCompany = async () => {
    if (!copySourceId) {
      toast.error('Vui lòng chọn công ty nguồn để sao chép.');
      return;
    }
    setCopying(true);
    try {
      const res = await api.post<any>('/hrm/offboarding/templates/copy', {
        sourceCompanyId: copySourceId,
        targetCompanyId: companyId
      });
      toast.success(res.data?.message || 'Đã sao chép mẫu checklist!');
      await loadTemplate();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể sao chép mẫu checklist.');
    } finally {
      setCopying(false);
    }
  };

  const handleResetDefault = async () => {
    const ok = await toast.confirm({
      title: 'Khôi phục mẫu mặc định',
      message: `Xóa cấu hình riêng của ${companyName} và quay về bộ checklist 4 lớp chuẩn Superbrain?`,
      confirmText: 'Khôi phục mặc định',
      type: 'danger'
    });
    if (!ok) return;

    try {
      const res = await api.post<any>(`/hrm/offboarding/templates/reset?companyId=${companyId}`);
      toast.success(res.data?.message || 'Đã khôi phục mẫu mặc định.');
      await loadTemplate();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi khi khôi phục mẫu mặc định.');
    }
  };

  const isStandardCat = (cat: string) =>
    ['PHYSICAL_ASSET', 'DIGITAL_DATA', 'ONGOING_TASKS', 'INSURANCE_PAYROLL'].includes(cat);

  return (
    <AdminModal
      titleId="offboarding-template-modal-title"
      title={`Cấu hình Checklist Bàn Giao — ${companyName}`}
      subtitle="Admin/HR tùy chỉnh bộ tiêu chí bàn giao riêng áp dụng khi khởi tạo nghỉ việc tại hội sở này."
      icon={<Settings2 size={20} />}
      maxWidth="960px"
      onClose={onClose}
      footer={
        <>
          <div className="text-xs text-slate-600">
            Trạng thái mẫu:{' '}
            <span className={`badge ${isCustomized ? 'badge-primary' : 'badge-neutral'}`}>
              {isCustomized ? 'Đã tùy chỉnh riêng cho công ty' : 'Đang dùng mẫu chuẩn mặc định'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Đóng
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="btn btn-primary"
            >
              <Save size={15} />
              <span>{saving ? 'Đang lưu...' : 'Lưu mẫu công ty'}</span>
            </button>
          </div>
        </>
      }
    >
      {loading ? (
        <div className="py-10 text-center text-slate-500 text-xs">Đang tải cấu hình checklist...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Auto-scan rules */}
          <div
            style={{
              backgroundColor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '10px',
              padding: '12px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
              Quy tắc tự động quét dữ liệu khi khởi tạo hồ sơ nghỉ việc:
            </div>
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', color: '#334155' }}>
                <input
                  type="checkbox"
                  checked={autoIncludeOngoingTasks}
                  onChange={e => setAutoIncludeOngoingTasks(e.target.checked)}
                />
                <span>Tự động nạp các <strong>Công việc (Tasks) chưa DONE</strong> của nhân viên vào nhóm Công việc đang làm</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', color: '#334155' }}>
                <input
                  type="checkbox"
                  checked={autoIncludeAssignedAssets}
                  onChange={e => setAutoIncludeAssignedAssets(e.target.checked)}
                />
                <span>Tự động nạp danh sách <strong>Tài sản đang giữ</strong> vào nhóm Tài sản Vật lý</span>
              </label>
            </div>
          </div>

          {/* Copy / Add / Reset toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" onClick={handleAddItem} className="btn btn-primary btn-sm">
              <Plus size={14} />
              <span>Thêm mục Checklist</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {companies.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <select
                    className="form-control form-control-sm"
                    value={copySourceId}
                    onChange={e => setCopySourceId(Number(e.target.value))}
                    style={{ width: '210px' }}
                  >
                    <option value={0}>-- Chọn công ty để sao chép --</option>
                    {companies.map(c => (
                      <option key={c.id} value={c.id}>{c.code} - {c.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={copying || !copySourceId}
                    onClick={handleCopyFromCompany}
                    className="btn btn-secondary btn-sm"
                  >
                    <Copy size={13} />
                    <span>{copying ? 'Đang chép...' : 'Sao chép sang đây'}</span>
                  </button>
                </div>
              )}
              {isCustomized && (
                <button type="button" onClick={handleResetDefault} className="btn btn-secondary btn-sm" style={{ color: '#DC2626' }}>
                  <RotateCcw size={13} />
                  <span>Khôi phục mặc định</span>
                </button>
              )}
            </div>
          </div>

          {/* Items Editor */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {items.map((item, idx) => {
              const selectVal = isStandardCat(item.category) ? item.category : 'CUSTOM';
              return (
                <div
                  key={idx}
                  style={{
                    border: item.isActive ? '1px solid #CBD5E1' : '1px dashed #CBD5E1',
                    borderRadius: '10px',
                    padding: '12px',
                    backgroundColor: item.isActive ? '#FFFFFF' : '#F8FAFC',
                    opacity: item.isActive ? 1 : 0.72
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                    {/* Sort Controls */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', paddingTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        className="btn btn-secondary btn-sm"
                        style={{ width: '24px', height: '22px', padding: 0 }}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B' }}>#{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === items.length - 1}
                        className="btn btn-secondary btn-sm"
                        style={{ width: '24px', height: '22px', padding: 0 }}
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>

                    {/* Fields */}
                    <div style={{ flex: 1, minWidth: '260px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: selectVal === 'CUSTOM' ? '220px 180px 1fr' : '240px 1fr', gap: '8px' }}>
                        <select
                          className="form-control form-control-sm"
                          value={selectVal}
                          onChange={e => {
                            const val = e.target.value;
                            if (val === 'CUSTOM') {
                              updateItem(idx, {
                                category: `CUSTOM_${idx + 1}`,
                                categoryLabel: item.categoryLabel || 'Danh mục tùy chỉnh'
                              });
                            } else {
                              updateItem(idx, { category: val, categoryLabel: null });
                            }
                          }}
                        >
                          {CATEGORY_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>

                        {selectVal === 'CUSTOM' && (
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Tên nhóm tùy chỉnh..."
                            value={item.categoryLabel || ''}
                            onChange={e => updateItem(idx, { categoryLabel: e.target.value })}
                          />
                        )}

                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="Nội dung hạng mục bàn giao *"
                          value={item.itemName}
                          onChange={e => updateItem(idx, { itemName: e.target.value })}
                        />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="Hướng dẫn / định dạng file cần bàn giao (tùy chọn)..."
                          value={item.description || ''}
                          onChange={e => updateItem(idx, { description: e.target.value })}
                          style={{ flex: '1 1 240px' }}
                        />

                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: '#B45309' }}>
                            <input
                              type="checkbox"
                              checked={item.requireAttachment}
                              onChange={e => updateItem(idx, { requireAttachment: e.target.checked })}
                            />
                            <Paperclip size={12} />
                            <span>Bắt buộc nộp file/link</span>
                          </label>

                          <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: '#0369A1' }}>
                            <input
                              type="checkbox"
                              checked={item.requireHandoverConfirm}
                              onChange={e => updateItem(idx, { requireHandoverConfirm: e.target.checked })}
                            />
                            <UserCheck size={12} />
                            <span>Người nhận xác nhận</span>
                          </label>

                          <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: '#15803D' }}>
                            <input
                              type="checkbox"
                              checked={item.isActive}
                              onChange={e => updateItem(idx, { isActive: e.target.checked })}
                            />
                            <span>Bật</span>
                          </label>

                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="btn btn-secondary btn-sm"
                            style={{ height: '26px', width: '26px', padding: 0, color: '#DC2626' }}
                            title="Xóa mục này"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AdminModal>
  );
};
