import React, { useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { OffboardingChecklist, OffboardingChecklistAttachment } from '../../types';
import { formatDateTimeVN } from '../../utils/dateFormat';
import {
  Laptop,
  FolderLock,
  BookOpen,
  CreditCard,
  CheckSquare,
  CheckCircle2,
  Square,
  Paperclip,
  Download,
  ExternalLink,
  Trash2,
  Upload,
  Link as LinkIcon,
  Pencil,
  UserCheck,
  AlertCircle,
  Package,
  FileText,
  X
} from 'lucide-react';

export const STANDARD_OFFBOARDING_CATEGORIES = [
  'PHYSICAL_ASSET',
  'DIGITAL_DATA',
  'ONGOING_TASKS',
  'INSURANCE_PAYROLL'
] as const;

export const getOffboardingCategoryMeta = (cat: string, customLabel?: string | null) => {
  switch (cat) {
    case 'PHYSICAL_ASSET':
      return {
        title: '1. Bàn giao Tài sản Vật lý & Giáo cụ',
        shortTitle: 'Tài sản Vật lý',
        desc: 'Laptop, chìa khóa, đồng phục, giáo cụ Superbrain',
        icon: Laptop,
        color: '#0056B3'
      };
    case 'DIGITAL_DATA':
      return {
        title: '2. Quyền Quản trị, Dữ liệu & Tài khoản số',
        shortTitle: 'Dữ liệu & Tài khoản số',
        desc: 'Email, phân quyền phần mềm, Zalo/Facebook, Google Drive',
        icon: FolderLock,
        color: '#16A34A'
      };
    case 'ONGOING_TASKS':
      return {
        title: '3. Bàn giao Giảng dạy & Công việc Đang làm',
        shortTitle: 'Công việc Đang làm',
        desc: 'Danh sách học viên, lớp học phụ trách, tài liệu giáo trình',
        icon: BookOpen,
        color: '#D97706'
      };
    case 'INSURANCE_PAYROLL':
      return {
        title: '4. Chốt Chấm công, Sổ BHXH & Tất toán Lương',
        shortTitle: 'Chấm công, BHXH & Lương',
        desc: 'Chốt ngày công, phép năm còn lại, báo giảm BHXH, công nợ',
        icon: CreditCard,
        color: '#E31837'
      };
    default:
      return {
        title: customLabel || cat.replace(/^CUSTOM_/, '').replace(/_/g, ' '),
        shortTitle: customLabel || cat.replace(/^CUSTOM_/, '').replace(/_/g, ' '),
        desc: 'Danh mục bàn giao tùy chỉnh theo quy định công ty',
        icon: CheckSquare,
        color: '#6366F1'
      };
  }
};

export const formatBytes = (bytes?: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const downloadAuthenticatedFile = async (endpoint: string, filename: string, onError: (msg: string) => void) => {
  try {
    const response = await api.get(endpoint, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'handover-file';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  } catch (err: any) {
    onError(err?.response?.data?.message || 'Không thể tải tệp đính kèm.');
  }
};

interface Props {
  viewerRole: 'HR' | 'DIRECTOR' | 'LEAVING_EMPLOYEE' | 'HANDOVER_EMPLOYEE';
  requestStatus: string;
  checklists: OffboardingChecklist[];
  onRefresh: () => void;
  onHrToggleConfirm?: (item: OffboardingChecklist) => void;
  onHrEditItem?: (item: OffboardingChecklist) => void;
  onHrDeleteItem?: (item: OffboardingChecklist) => void;
  onHandoverToggleConfirm?: (item: OffboardingChecklist, note?: string) => void;
}

export const OffboardingChecklistSection: React.FC<Props> = ({
  viewerRole,
  requestStatus,
  checklists,
  onRefresh,
  onHrToggleConfirm,
  onHrEditItem,
  onHrDeleteItem,
  onHandoverToggleConfirm
}) => {
  const toast = useToast();
  const [uploadOpenId, setUploadOpenId] = useState<number | null>(null);
  const [uploadMode, setUploadMode] = useState<'FILE' | 'LINK'>('FILE');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [uploadingId, setUploadingId] = useState<number | null>(null);

  const isLocked = requestStatus === 'COMPLETED' || requestStatus === 'CANCELLED';
  const isHrViewer = viewerRole === 'HR' || viewerRole === 'DIRECTOR';
  const canUploadFiles = !isLocked && (isHrViewer || viewerRole === 'LEAVING_EMPLOYEE');

  // Preserve standard category order first, then any custom categories
  const orderedCategories: string[] = [];
  for (const std of STANDARD_OFFBOARDING_CATEGORIES) {
    if (checklists.some(c => c.category === std)) {
      orderedCategories.push(std);
    }
  }
  for (const item of checklists) {
    if (!orderedCategories.includes(item.category)) {
      orderedCategories.push(item.category);
    }
  }

  const handleOpenUpload = (checklistId: number) => {
    if (uploadOpenId === checklistId) {
      setUploadOpenId(null);
      return;
    }
    setUploadOpenId(checklistId);
    setUploadMode('FILE');
    setSelectedFile(null);
    setLinkUrl('');
    setLinkTitle('');
  };

  const handleSubmitAttachment = async (checklistId: number) => {
    if (uploadMode === 'FILE' && !selectedFile) {
      toast.error('Vui lòng chọn tệp để tải lên.');
      return;
    }
    if (uploadMode === 'FILE' && selectedFile && selectedFile.size > 25 * 1024 * 1024) {
      toast.error('Dung lượng file không được vượt quá 25 MB.');
      return;
    }
    if (uploadMode === 'LINK') {
      const trimmed = linkUrl.trim();
      if (!trimmed.startsWith('https://')) {
        toast.error('Liên kết tài liệu phải bắt đầu bằng https://');
        return;
      }
    }

    setUploadingId(checklistId);
    try {
      const formData = new FormData();
      if (uploadMode === 'FILE' && selectedFile) {
        formData.append('file', selectedFile);
      } else {
        formData.append('link', linkUrl.trim());
        if (linkTitle.trim()) formData.append('linkTitle', linkTitle.trim());
      }
      await api.post(`/hrm/offboarding/checklists/${checklistId}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success('Đã đính kèm tài liệu bàn giao!');
      setUploadOpenId(null);
      setSelectedFile(null);
      setLinkUrl('');
      setLinkTitle('');
      onRefresh();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi khi tải lên tài liệu bàn giao.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleDeleteAttachment = async (att: OffboardingChecklistAttachment) => {
    const ok = await toast.confirm({
      title: 'Xóa tài liệu đính kèm',
      message: `Bạn có chắc chắn muốn xóa tài liệu "${att.fileName}"?`,
      confirmText: 'Xóa tài liệu',
      type: 'danger'
    });
    if (!ok) return;

    try {
      await api.delete(`/hrm/offboarding/attachments/${att.id}`);
      toast.success('Đã xóa tài liệu.');
      onRefresh();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xóa tài liệu.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {orderedCategories.map(cat => {
        const catItems = checklists.filter(c => c.category === cat);
        const meta = getOffboardingCategoryMeta(cat, catItems[0]?.categoryLabel);
        const IconComp = meta.icon;
        const doneCount = catItems.filter(c => c.isConfirmed).length;

        return (
          <div key={cat} className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                padding: '12px 16px',
                backgroundColor: '#F8FAFC',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                flexWrap: 'wrap'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <IconComp size={16} color={meta.color} />
                <div>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    {meta.title}
                  </span>
                  {meta.desc && (
                    <span style={{ fontSize: '11px', color: '#64748B', marginLeft: '6px' }}>
                      ({meta.desc})
                    </span>
                  )}
                </div>
              </div>
              <span className={`badge ${doneCount === catItems.length ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: '11px' }}>
                {doneCount} / {catItems.length} mục đã chốt
              </span>
            </div>

            <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {catItems.map(item => {
                const attachments = item.attachments || [];
                const missingFile = Boolean(item.requireAttachment && item.hasRequiredEvidence === false);
                const isUploadOpen = uploadOpenId === item.id;

                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: item.isConfirmed ? '1px solid #BBF7D0' : missingFile ? '1px solid #FDE68A' : '1px solid #E2E8F0',
                      backgroundColor: item.isConfirmed ? '#F0FDF4' : '#FFFFFF',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {/* Header row of item */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flex: '1 1 320px', minWidth: 0 }}>
                        {isHrViewer && !isLocked && onHrToggleConfirm ? (
                          <button
                            type="button"
                            onClick={() => onHrToggleConfirm(item)}
                            title={item.isConfirmed ? 'Bỏ xác nhận HR' : 'Xác nhận hoàn tất (HR)'}
                            style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', marginTop: '2px', flexShrink: 0 }}
                          >
                            {item.isConfirmed
                              ? <CheckCircle2 size={20} color="#16A34A" />
                              : <Square size={20} color="#94A3B8" />}
                          </button>
                        ) : (
                          <div style={{ marginTop: '2px', flexShrink: 0 }}>
                            {item.isConfirmed
                              ? <CheckCircle2 size={18} color="#16A34A" />
                              : item.handoverConfirmed
                                ? <UserCheck size={18} color="#0056B3" />
                                : <Square size={18} color="#94A3B8" />}
                          </div>
                        )}

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: '13px',
                              fontWeight: 700,
                              color: item.isConfirmed ? '#475569' : '#0F172A',
                              textDecoration: item.isConfirmed ? 'line-through' : 'none'
                            }}
                          >
                            {item.itemName}
                          </div>

                          {item.description && (
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                              {item.description}
                            </div>
                          )}

                          {/* Policy & Link Badges */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                            {item.requireAttachment && (
                              <span
                                className={`badge ${missingFile ? 'badge-warning' : 'badge-success'}`}
                                style={{ fontSize: '10px', gap: '4px' }}
                              >
                                {missingFile ? <AlertCircle size={11} /> : <Paperclip size={11} />}
                                {missingFile ? 'Bắt buộc đính kèm file' : 'Đã đủ file bắt buộc'}
                              </span>
                            )}
                            {item.requireHandoverConfirm && (
                              <span
                                className={`badge ${item.handoverConfirmed ? 'badge-success' : 'badge-primary'}`}
                                style={{ fontSize: '10px', gap: '4px' }}
                              >
                                <UserCheck size={11} />
                                {item.handoverConfirmed ? 'Người nhận đã xác nhận' : 'Cần người nhận xác nhận'}
                              </span>
                            )}
                            {item.linkedAsset && (
                              <span className="badge badge-neutral" style={{ fontSize: '10px', gap: '4px' }}>
                                <Package size={11} />
                                Tài sản: {item.linkedAsset.assetCode} ({item.linkedAsset.status === 'AVAILABLE' ? 'Đã thu hồi' : 'Đang giữ'})
                              </span>
                            )}
                          </div>

                          {/* Linked Task Attachment */}
                          {item.linkedTask && (
                            <div
                              style={{
                                marginTop: '8px',
                                padding: '8px 10px',
                                borderRadius: '8px',
                                backgroundColor: '#FFFBEB',
                                border: '1px solid #FDE68A',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                flexWrap: 'wrap'
                              }}
                            >
                              <div style={{ fontSize: '11px', color: '#92400E', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <FileText size={13} />
                                <span>
                                  Task liên kết: <strong>{item.linkedTask.title}</strong> ({item.linkedTask.progressPercent}%)
                                </span>
                              </div>
                              {item.linkedTask.hasAttachment ? (
                                item.linkedTask.attachmentType === 'FILE' ? (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ height: '26px', fontSize: '11px', padding: '0 8px' }}
                                    onClick={() => downloadAuthenticatedFile(
                                      `/hrm/offboarding/checklists/${item.id}/task-attachment/download`,
                                      item.linkedTask?.attachmentName || `task-${item.linkedTask?.id}`,
                                      msg => toast.error(msg)
                                    )}
                                  >
                                    <Download size={12} />
                                    <span>Tải file Task ({item.linkedTask.attachmentName})</span>
                                  </button>
                                ) : (
                                  <a
                                    href={item.linkedTask.attachmentUrl || '#'}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-secondary btn-sm"
                                    style={{ height: '26px', fontSize: '11px', padding: '0 8px', textDecoration: 'none' }}
                                  >
                                    <ExternalLink size={12} />
                                    <span>Mở Link Task</span>
                                  </a>
                                )
                              ) : (
                                <span style={{ fontSize: '11px', color: '#B45309' }}>Task chưa có file đính kèm</span>
                              )}
                            </div>
                          )}

                          {/* Confirmation Audit Trails */}
                          {(item.handoverConfirmedByName || item.confirmedByName) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px' }}>
                              {item.handoverConfirmedByName && (
                                <div style={{ fontSize: '11px', color: '#0369A1' }}>
                                  ✓ Người nhận tiếp nhận: <strong>{item.handoverConfirmedByName}</strong>{' '}
                                  {item.handoverConfirmedAt && `(${formatDateTimeVN(item.handoverConfirmedAt)})`}
                                  {item.handoverNote && ` — "${item.handoverNote}"`}
                                </div>
                              )}
                              {item.confirmedByName && (
                                <div style={{ fontSize: '11px', color: '#15803D' }}>
                                  ✓ HR chốt xác nhận: <strong>{item.confirmedByName}</strong>{' '}
                                  {item.confirmedAt && `(${formatDateTimeVN(item.confirmedAt)})`}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, flexWrap: 'wrap' }}>
                        {canUploadFiles && (
                          <button
                            type="button"
                            onClick={() => handleOpenUpload(item.id)}
                            className="btn btn-secondary btn-sm"
                            style={{ height: '28px', fontSize: '11px', padding: '0 8px' }}
                          >
                            <Paperclip size={12} />
                            <span>Đính kèm</span>
                          </button>
                        )}

                        {viewerRole === 'HANDOVER_EMPLOYEE' && requestStatus !== 'CANCELLED' && onHandoverToggleConfirm && (
                          <button
                            type="button"
                            onClick={() => onHandoverToggleConfirm(item)}
                            className={`btn btn-sm ${item.handoverConfirmed ? 'btn-secondary' : 'btn-primary'}`}
                            style={{ height: '28px', fontSize: '11px', padding: '0 10px' }}
                          >
                            <UserCheck size={12} />
                            <span>{item.handoverConfirmed ? 'Đã tiếp nhận ✓' : 'Xác nhận đã nhận'}</span>
                          </button>
                        )}

                        {isHrViewer && !isLocked && (
                          <>
                            {onHrToggleConfirm && (
                              <button
                                type="button"
                                onClick={() => onHrToggleConfirm(item)}
                                className={`btn btn-sm ${item.isConfirmed ? 'btn-secondary' : 'btn-primary'}`}
                                style={{ height: '28px', fontSize: '11px', padding: '0 10px' }}
                              >
                                <span>{item.isConfirmed ? 'Đã chốt ✓' : 'HR Chốt'}</span>
                              </button>
                            )}
                            {onHrEditItem && (
                              <button
                                type="button"
                                onClick={() => onHrEditItem(item)}
                                className="btn btn-secondary btn-sm"
                                title="Sửa mục checklist"
                                style={{ height: '28px', width: '28px', padding: 0 }}
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                            {onHrDeleteItem && (
                              <button
                                type="button"
                                onClick={() => onHrDeleteItem(item)}
                                className="btn btn-secondary btn-sm"
                                title="Xóa mục checklist"
                                style={{ height: '28px', width: '28px', padding: 0, color: '#DC2626' }}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Attached Files & Links List */}
                    {attachments.length > 0 && (
                      <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px dashed #E2E8F0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                          Tài liệu bàn giao đã đính kèm ({attachments.length}):
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {attachments.map(att => (
                            <div
                              key={att.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '5px 8px',
                                borderRadius: '6px',
                                backgroundColor: '#F8FAFC',
                                border: '1px solid #CBD5E1',
                                fontSize: '11px'
                              }}
                            >
                              {att.attachmentType === 'FILE' ? <Paperclip size={12} color="#0056B3" /> : <LinkIcon size={12} color="#16A34A" />}
                              <span style={{ fontWeight: 600, color: '#0F172A', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={att.fileName}>
                                {att.fileName}
                              </span>
                              {att.fileSizeBytes ? (
                                <span style={{ color: '#64748B' }}>({formatBytes(att.fileSizeBytes)})</span>
                              ) : null}

                              {att.attachmentType === 'FILE' ? (
                                <button
                                  type="button"
                                  onClick={() => downloadAuthenticatedFile(
                                    `/hrm/offboarding/attachments/${att.id}/download`,
                                    att.fileName,
                                    msg => toast.error(msg)
                                  )}
                                  style={{
                                    border: 'none',
                                    background: '#EFF6FF',
                                    color: '#0056B3',
                                    borderRadius: '4px',
                                    padding: '2px 6px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    fontWeight: 700
                                  }}
                                >
                                  <Download size={11} />
                                  <span>Tải</span>
                                </button>
                              ) : (
                                <a
                                  href={att.attachmentUrl || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    background: '#F0FDF4',
                                    color: '#15803D',
                                    borderRadius: '4px',
                                    padding: '2px 6px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    fontWeight: 700,
                                    textDecoration: 'none'
                                  }}
                                >
                                  <ExternalLink size={11} />
                                  <span>Mở</span>
                                </a>
                              )}

                              {canUploadFiles && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttachment(att)}
                                  title="Xóa tài liệu"
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: '#EF4444',
                                    cursor: 'pointer',
                                    padding: '2px'
                                  }}
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Inline Upload Drawer */}
                    {isUploadOpen && canUploadFiles && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #CBD5E1'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => setUploadMode('FILE')}
                              className={`btn btn-sm ${uploadMode === 'FILE' ? 'btn-primary' : 'btn-secondary'}`}
                              style={{ height: '26px', fontSize: '11px' }}
                            >
                              <Upload size={12} />
                              <span>Tải File lên (≤25MB)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setUploadMode('LINK')}
                              className={`btn btn-sm ${uploadMode === 'LINK' ? 'btn-primary' : 'btn-secondary'}`}
                              style={{ height: '26px', fontSize: '11px' }}
                            >
                              <LinkIcon size={12} />
                              <span>Gắn Link Google Drive / URL</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setUploadOpenId(null)}
                            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748B' }}
                          >
                            <X size={14} />
                          </button>
                        </div>

                        {uploadMode === 'FILE' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip,.rar,.7z,.jpg,.jpeg,.png,.webp"
                              onChange={e => setSelectedFile(e.target.files?.[0] || null)}
                              style={{ fontSize: '12px', flex: 1 }}
                            />
                            <button
                              type="button"
                              disabled={uploadingId === item.id || !selectedFile}
                              onClick={() => handleSubmitAttachment(item.id)}
                              className="btn btn-primary btn-sm"
                              style={{ height: '30px' }}
                            >
                              {uploadingId === item.id ? 'Đang tải...' : 'Lưu File'}
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              placeholder="Tên hiển thị (VD: Thư mục SOP Google Drive)"
                              value={linkTitle}
                              onChange={e => setLinkTitle(e.target.value)}
                            />
                            <input
                              type="url"
                              className="form-control form-control-sm"
                              placeholder="https://drive.google.com/..."
                              value={linkUrl}
                              onChange={e => setLinkUrl(e.target.value)}
                            />
                            <button
                              type="button"
                              disabled={uploadingId === item.id || !linkUrl.trim()}
                              onClick={() => handleSubmitAttachment(item.id)}
                              className="btn btn-primary btn-sm"
                              style={{ height: '30px' }}
                            >
                              {uploadingId === item.id ? 'Đang lưu...' : 'Lưu Link'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
