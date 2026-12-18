import React from 'react';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon: Icon,
  title,
  subtitle,
  badge,
  actions,
  className = '',
  style
}) => {
  return (
    <div
      className={`page-header admin-page-header ${className}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '14px',
        marginBottom: '20px',
        ...style
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        {/* Standardized Icon Box */}
        <div
          style={{
            width: '42px',
            height: '42px',
            minWidth: '42px',
            borderRadius: 'var(--radius-xs)',
            backgroundColor: 'var(--color-surface-subtle)',
            color: 'var(--color-surface-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            boxShadow: 'var(--shadow-1)'
          }}
        >
          <Icon size={22} color="var(--color-surface-strong)" aria-hidden="true" />
        </div>

        {/* Title + Subtitle */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1
              style={{
                fontSize: 'var(--font-size-2xl)',
                fontWeight: 800,
                color: 'var(--color-text-primary)',
                margin: 0,
                lineHeight: 1.25,
                letterSpacing: '-0.01em'
              }}
            >
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p
              style={{
                margin: '3px 0 0 0',
                fontSize: 'var(--font-size-base)',
                color: 'var(--color-text-tertiary)',
                lineHeight: 1.45
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Right Actions */}
      {actions && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}>
          {actions}
        </div>
      )}
    </div>
  );
};

