import React, { useRef, useState, useEffect } from 'react';
import { Upload, X, Eye, Image as ImageIcon, Trash2, Camera } from 'lucide-react';
import { formatFileSize } from '../utils/imageToWebp';

export interface EvidenceUploadProps {
  files: File[];
  onChange: (files: File[]) => void;
  maxFiles?: number;
  label?: string;
  subLabel?: string;
  disabled?: boolean;
}

export const EvidenceUpload: React.FC<EvidenceUploadProps> = ({
  files,
  onChange,
  maxFiles = 5,
  label = 'Ảnh minh chứng (tùy chọn)',
  subLabel = 'Chụp hoặc tải ảnh giấy phép, đơn viết tay, phiếu khám... (tối đa 5 ảnh, tự động nén WebP)',
  disabled = false
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);
  const [viewingImg, setViewingImg] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    const newPreviews = files.map(file => ({
      file,
      url: URL.createObjectURL(file)
    }));
    setPreviews(newPreviews);

    return () => {
      newPreviews.forEach(p => URL.revokeObjectURL(p.url));
    };
  }, [files]);

  const handleAddFiles = (incomingList: FileList | File[] | null) => {
    if (!incomingList || disabled) return;
    const incoming = Array.from(incomingList).filter(f => f.type.startsWith('image/'));
    if (incoming.length === 0) return;

    const merged = [...files];
    for (const f of incoming) {
      if (merged.length >= maxFiles) break;
      // Tránh trùng tên và kích thước
      if (!merged.some(ex => ex.name === f.name && ex.size === f.size)) {
        merged.push(f);
      }
    }
    onChange(merged);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleRemove = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    const updated = files.filter((_, i) => i !== index);
    onChange(updated);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!disabled && e.dataTransfer.files) {
      handleAddFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (disabled) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    const pasted: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) pasted.push(file);
      }
    }
    if (pasted.length > 0) {
      e.preventDefault();
      handleAddFiles(pasted);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }} onPaste={handlePaste}>
      {label && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
            {label}
          </label>
          <span style={{ fontSize: '11px', color: files.length >= maxFiles ? '#DC2626' : '#64748B', fontWeight: 600 }}>
            {files.length}/{maxFiles} ảnh
          </span>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*"
        disabled={disabled || files.length >= maxFiles}
        onChange={e => handleAddFiles(e.target.files)}
        style={{ display: 'none' }}
      />

      {/* Dropzone container */}
      {files.length < maxFiles && (
        <div
          onClick={() => !disabled && inputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={{
            border: isDragging ? '2px dashed #0056B3' : '2px dashed #CBD5E1',
            borderRadius: '10px',
            backgroundColor: isDragging ? '#EFF6FF' : '#F8FAFC',
            padding: '14px 16px',
            textAlign: 'center',
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease-in-out',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '6px'
          }}
          title="Kéo thả hoặc nhấp để chọn ảnh minh chứng"
        >
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            backgroundColor: '#EFF6FF',
            color: '#0056B3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Upload size={18} />
          </div>
          <div>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#1E293B' }}>
              Bấm để chọn ảnh
            </span>
            <span style={{ fontSize: '12px', color: '#64748B' }}> hoặc kéo thả ảnh vào đây</span>
          </div>
          {subLabel && (
            <div style={{ fontSize: '11px', color: '#94A3B8', maxWidth: '380px' }}>
              {subLabel}
            </div>
          )}
        </div>
      )}

      {/* Thumbnail Previews Grid */}
      {previews.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))',
          gap: '8px',
          marginTop: '6px'
        }}>
          {previews.map((item, idx) => (
            <div
              key={idx}
              style={{
                position: 'relative',
                borderRadius: '8px',
                border: '1px solid #E2E8F0',
                backgroundColor: '#FFFFFF',
                overflow: 'hidden',
                aspectRatio: '1',
                boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
              }}
            >
              <img
                src={item.url}
                alt={item.file.name}
                onClick={() => setViewingImg({ url: item.url, name: item.file.name })}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  cursor: 'pointer'
                }}
                title="Nhấp để phóng to ảnh"
              />

              {/* Overlay with file size */}
              <div style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                color: '#FFFFFF',
                fontSize: '10px',
                fontWeight: 600,
                padding: '2px 4px',
                textAlign: 'center',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                {formatFileSize(item.file.size)}
              </div>

              {/* Remove button */}
              {!disabled && (
                <button
                  type="button"
                  onClick={e => handleRemove(idx, e)}
                  style={{
                    position: 'absolute',
                    top: '4px',
                    right: '4px',
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(239, 68, 68, 0.9)',
                    color: '#FFFFFF',
                    border: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.2)'
                  }}
                  title="Xóa ảnh này"
                >
                  <X size={12} />
                </button>
              )}

              {/* View button */}
              <button
                type="button"
                onClick={() => setViewingImg({ url: item.url, name: item.file.name })}
                style={{
                  position: 'absolute',
                  top: '4px',
                  left: '4px',
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(15, 23, 42, 0.7)',
                  color: '#FFFFFF',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
                title="Xem ảnh"
              >
                <Eye size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox / Preview Modal */}
      {viewingImg && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
          onClick={() => setViewingImg(null)}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              marginBottom: '10px',
              color: '#FFFFFF'
            }}>
              <span style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80vw' }}>
                {viewingImg.name}
              </span>
              <button
                type="button"
                onClick={() => setViewingImg(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={24} />
              </button>
            </div>
            <img
              src={viewingImg.url}
              alt={viewingImg.name}
              style={{
                maxWidth: '90vw',
                maxHeight: '80vh',
                objectFit: 'contain',
                borderRadius: '8px',
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)'
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
