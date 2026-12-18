import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface AdminModalProps {
  titleId: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  maxWidth: string;
  onClose: () => void;
  closeOnOverlayClick?: boolean;
  zIndex?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  titleId,
  title,
  subtitle,
  icon,
  maxWidth,
  onClose,
  closeOnOverlayClick = false,
  zIndex,
  footer,
  children
}) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      style={zIndex ? { zIndex } : undefined}
      onClick={(event) => {
        if (closeOnOverlayClick && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-content"
        style={{ maxWidth, maxHeight: 'calc(100vh - 32px)', borderRadius: 'var(--radius-sm)' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="flex items-start sm:items-center justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-10 h-10 bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0"
              style={{ borderRadius: 'var(--radius-xs)' }}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="text-base sm:text-lg font-bold text-[#1e293b] leading-tight">{title}</h2>
              <p className="text-xs sm:text-[13px] text-[#475569] mt-1">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="w-9 h-9 flex items-center justify-center text-[#475569] hover:bg-slate-100 hover:text-[#1e293b] transition shrink-0"
            style={{ borderRadius: 'var(--radius-xs)', minHeight: '36px' }}
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0">
          {children}
        </div>
        {footer && (
          <div className="border-t border-slate-200 bg-[#f8fafc] px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
