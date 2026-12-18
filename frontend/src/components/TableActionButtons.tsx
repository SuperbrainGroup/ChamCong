import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, Pencil, Trash2 } from 'lucide-react';

export type ActionVariant = 'default' | 'primary' | 'success' | 'warning' | 'danger';

export interface TableActionItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: ActionVariant;
  disabled?: boolean;
  hidden?: boolean;
  dividerBefore?: boolean;
}

export interface TableActionButtonsProps {
  /** Hành động Chỉnh sửa — luôn hiển thị thống nhất nút icon Pencil xanh dương */
  onEdit?: () => void;
  editTitle?: string;
  editDisabled?: boolean;
  /** Hành động Xóa — luôn hiển thị thống nhất nút icon Trash2 đỏ */
  onDelete?: () => void;
  deleteTitle?: string;
  deleteDisabled?: boolean;
  /**
   * Các thao tác bổ sung ngoài Edit và Delete.
   * Quy chuẩn:
   * - Nếu hàng có Edit/Delete và có >= 1 thao tác bổ sung -> gom toàn bộ vào nút Dropdown (⋮).
   * - Nếu hàng KHÔNG có Edit/Delete và có >= 2 thao tác bổ sung -> gom toàn bộ vào nút Dropdown (⋮).
   * - Nếu hàng CHỈ có đúng 1 thao tác bổ sung duy nhất (không có Edit/Delete) -> hiển thị 1 nút icon đồng bộ (trừ khi forceDropdown=true).
   */
  extraActions?: TableActionItem[];
  forceDropdown?: boolean;
  dropdownTitle?: string;
  align?: 'left' | 'center' | 'right';
}

export const TableActionButtons: React.FC<TableActionButtonsProps> = ({
  onEdit,
  editTitle = 'Chỉnh sửa',
  editDisabled = false,
  onDelete,
  deleteTitle = 'Xóa',
  deleteDisabled = false,
  extraActions,
  forceDropdown = false,
  dropdownTitle = 'Thao tác khác',
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const visibleExtras = (extraActions || []).filter((item) => !item.hidden);
  const hasCoreButtons = Boolean(onEdit || onDelete);

  const showSingleExtraInline = !hasCoreButtons && visibleExtras.length === 1 && !forceDropdown;
  const showDropdown =
    visibleExtras.length > 0 && (hasCoreButtons || visibleExtras.length > 1 || forceDropdown);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setMenuPos(null);
      return;
    }

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const estimatedMenuHeight = Math.min(340, visibleExtras.length * 38 + 20);
      const estimatedMenuWidth = 220;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < estimatedMenuHeight && rect.top > spaceBelow;

      let left = rect.right - estimatedMenuWidth;
      if (left < 8) left = 8;
      if (left + estimatedMenuWidth > window.innerWidth - 8) {
        left = Math.max(8, window.innerWidth - estimatedMenuWidth - 8);
      }

      const top = openUp
        ? Math.max(8, rect.top - estimatedMenuHeight - 6)
        : Math.min(window.innerHeight - 16, rect.bottom + 6);

      setMenuPos({ top, left, openUp });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, visibleExtras.length]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!onEdit && !onDelete && visibleExtras.length === 0) {
    return <span className="text-slate-400 text-xs">—</span>;
  }

  const justifyStyle: React.CSSProperties['justifyContent'] =
    align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end';

  const singleExtra = showSingleExtraInline ? visibleExtras[0] : null;
  const singleVariantClass =
    singleExtra?.variant === 'danger'
      ? 'sb-act-delete'
      : singleExtra?.variant === 'success'
      ? 'sb-act-success'
      : singleExtra?.variant === 'warning'
      ? 'sb-act-warning'
      : singleExtra?.variant === 'primary'
      ? 'sb-act-primary'
      : 'sb-act-more';

  return (
    <div
      className="sb-act-group"
      style={{ justifyContent: justifyStyle }}
      onClick={(e) => e.stopPropagation()}
    >
      {onEdit && (
        <button
          type="button"
          className="sb-act-btn sb-act-edit"
          title={editTitle}
          aria-label={editTitle}
          disabled={editDisabled}
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          <Pencil size={14} strokeWidth={2.2} />
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          className="sb-act-btn sb-act-delete"
          title={deleteTitle}
          aria-label={deleteTitle}
          disabled={deleteDisabled}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Trash2 size={14} strokeWidth={2.2} />
        </button>
      )}

      {singleExtra && (
        <button
          type="button"
          className={`sb-act-btn ${singleVariantClass}`}
          title={singleExtra.label}
          aria-label={singleExtra.label}
          disabled={singleExtra.disabled}
          onClick={(e) => {
            e.stopPropagation();
            singleExtra.onClick();
          }}
        >
          {singleExtra.icon || <MoreVertical size={15} strokeWidth={2.2} />}
        </button>
      )}

      {showDropdown && (
        <>
          <button
            ref={triggerRef}
            type="button"
            className={`sb-act-btn sb-act-more ${open ? 'open' : ''}`}
            title={dropdownTitle}
            aria-label={dropdownTitle}
            aria-expanded={open}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((prev) => !prev);
            }}
          >
            <MoreVertical size={15} strokeWidth={2.2} />
          </button>

          {open &&
            menuPos &&
            createPortal(
              <div
                ref={menuRef}
                role="menu"
                className="sb-act-dropdown"
                style={{
                  top: `${menuPos.top}px`,
                  left: `${menuPos.left}px`,
                  minWidth: '210px',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {visibleExtras.map((item, idx) => (
                  <React.Fragment key={item.key}>
                    {item.dividerBefore && idx > 0 && <div className="sb-act-dropdown-divider" />}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      className={`sb-act-dropdown-item ${
                        item.variant && item.variant !== 'default' ? `variant-${item.variant}` : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        item.onClick();
                      }}
                    >
                      {item.icon && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                          {item.icon}
                        </span>
                      )}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
                    </button>
                  </React.Fragment>
                ))}
              </div>,
              document.body
            )}
        </>
      )}
    </div>
  );
};
