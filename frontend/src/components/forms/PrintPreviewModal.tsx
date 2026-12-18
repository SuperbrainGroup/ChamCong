import React, { useEffect, useRef } from 'react';
import { Printer, X, FileText } from 'lucide-react';

interface PrintPreviewModalProps {
  isOpen: boolean;
  title: string;
  submissionCode?: string;
  paperSize?: string;
  orientation?: string;
  html: string;
  autoPrint?: boolean;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  isOpen,
  title,
  submissionCode,
  paperSize = 'A4',
  orientation = 'PORTRAIT',
  html,
  autoPrint = false,
  onClose,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const autoPrintedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      autoPrintedRef.current = false;
    }
  }, [isOpen, html]);

  const handleTriggerPrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  };

  if (!isOpen) return null;

  const orientationLabel = orientation === 'LANDSCAPE' ? 'Ngang (Landscape)' : 'Dọc (Portrait)';

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#0056B3] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 truncate">
                {title} {submissionCode ? `— ${submissionCode}` : ''}
              </h3>
              <p className="text-xs text-slate-500">
                Khổ giấy chuẩn: <strong className="text-[#0056B3]">{paperSize} · {orientationLabel}</strong> — In trực tiếp trình ký tươi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTriggerPrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold shadow-xs transition"
            >
              <Printer className="w-4 h-4" />
              <span>In Bản Trình Ký</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              aria-label="Đóng xem trước"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-200/70 overflow-hidden">
          <iframe
            ref={iframeRef}
            title="Xem trước bản in biểu mẫu"
            srcDoc={html}
            className="w-full h-full border-0 bg-slate-100"
            onLoad={() => {
              if (autoPrint && !autoPrintedRef.current) {
                autoPrintedRef.current = true;
                setTimeout(() => {
                  iframeRef.current?.contentWindow?.focus();
                  iframeRef.current?.contentWindow?.print();
                }, 250);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
};
