import React from 'react';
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
}) => (
  <div
    className="modal-overlay"
    style={zIndex ? { zIndex } : undefined}
    onClick={(event) => {
      if (closeOnOverlayClick && event.target === event.currentTarget) onClose();
    }}
  >
    <div
      className="modal-content"
      style={{ maxWidth, maxHeight: 'calc(100vh - 32px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="flex items-start sm:items-center justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6 shrink-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base sm:text-lg font-bold text-slate-900 leading-tight">{title}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition shrink-0"
        >
          <X size={18} />
        </button>
      </div>
      <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0">
        {children}
      </div>
      {footer && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          {footer}
        </div>
      )}
    </div>
  </div>
);
