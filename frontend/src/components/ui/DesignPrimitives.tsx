import React from 'react';
import { Inbox, LucideIcon } from 'lucide-react';

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 14,
  className = '',
  style,
}) => (
  <div
    aria-hidden="true"
    className={`sb-skeleton ${className}`}
    style={{
      width,
      height,
      ...style,
    }}
  />
);

interface SkeletonCardGridProps {
  count?: number;
  columnsClassName?: string;
}

export const SkeletonCardGrid: React.FC<SkeletonCardGridProps> = ({
  count = 4,
  columnsClassName = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5',
}) => (
  <div className={columnsClassName} role="status" aria-label="Đang tải dữ liệu">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="sb-section-card p-4 flex flex-col justify-between gap-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 space-y-2">
            <Skeleton width="62%" height={11} />
            <Skeleton width="44%" height={26} />
          </div>
          <Skeleton width={36} height={36} />
        </div>
        <div className="pt-2 border-t border-slate-100">
          <Skeleton width="78%" height={11} />
        </div>
      </div>
    ))}
  </div>
);

interface DashboardTabSkeletonProps {
  cards?: number;
  label?: string;
}

export const DashboardTabSkeleton: React.FC<DashboardTabSkeletonProps> = ({
  cards = 4,
  label = 'Đang tải dữ liệu báo cáo...',
}) => (
  <div className="space-y-5" role="status" aria-live="polite" aria-label={label}>
    <SkeletonCardGrid
      count={cards}
      columnsClassName={
        cards >= 6
          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5'
          : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5'
      }
    />
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div className="xl:col-span-7 sb-section-card p-5 space-y-4">
        <div className="space-y-2">
          <Skeleton width="48%" height={16} />
          <Skeleton width="70%" height={12} />
        </div>
        <div className="flex items-end gap-3 h-[170px] pt-4">
          {[58, 76, 44, 88, 65, 92, 52].map((pct, i) => (
            <div key={i} className="flex-1 flex flex-col items-center justify-end gap-2 h-full">
              <Skeleton width="100%" height={`${pct}%`} />
              <Skeleton width="60%" height={10} />
            </div>
          ))}
        </div>
      </div>
      <div className="xl:col-span-5 sb-section-card p-5 space-y-4">
        <div className="space-y-2">
          <Skeleton width="55%" height={16} />
          <Skeleton width="75%" height={12} />
        </div>
        <div className="flex items-center gap-5 pt-2">
          <Skeleton width={132} height={132} style={{ borderRadius: '50%', flexShrink: 0 }} />
          <div className="flex-1 space-y-2.5">
            <Skeleton width="90%" height={12} />
            <Skeleton width="78%" height={12} />
            <Skeleton width="84%" height={12} />
            <Skeleton width="66%" height={12} />
          </div>
        </div>
      </div>
    </div>
    <div className="sb-section-card p-4 space-y-3">
      <Skeleton width="32%" height={16} />
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="grid grid-cols-4 gap-4 items-center py-2 border-t border-slate-100">
            <Skeleton width="78%" height={13} />
            <Skeleton width="64%" height={13} />
            <Skeleton width="52%" height={13} />
            <Skeleton width="40%" height={13} />
          </div>
        ))}
      </div>
    </div>
  </div>
);

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className = '',
}) => (
  <div className={`sb-empty-state ${className}`}>
    <div className="sb-empty-icon" aria-hidden="true">
      <Icon size={22} />
    </div>
    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
      {title}
    </div>
    {description && (
      <p style={{ fontSize: '12.5px', color: 'var(--color-text-tertiary)', maxWidth: '420px', margin: 0 }}>
        {description}
      </p>
    )}
    {action && <div style={{ marginTop: '8px' }}>{action}</div>}
  </div>
);

export interface TabSwitcherItem<T extends string = string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
}

interface TabsSwitcherProps<T extends string = string> {
  tabs: readonly TabSwitcherItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function TabsSwitcher<const T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel = 'Chuyển đổi phân mục',
  className = '',
  style,
}: TabsSwitcherProps<T>) {
  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(tabs[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(tabs[tabs.length - 1].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`sb-tabs-switcher ${className}`}
      style={style}
    >
      {tabs.map((tab, idx) => {
        const Icon = tab.icon;
        const isActive = activeId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            {Icon && <Icon size={15} aria-hidden="true" />}
            <span>{tab.label}</span>
            {tab.badge}
          </button>
        );
      })}
    </div>
  );
}
