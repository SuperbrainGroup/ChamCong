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
            borderRadius: '10px',
            backgroundColor: '#EFF6FF',
            color: '#0056B3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            boxShadow: '0 1px 2px rgba(0, 86, 179, 0.08)'
          }}
        >
          <Icon size={22} color="#0056B3" />
        </div>

        {/* Title + Subtitle */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1
              style={{
                fontSize: '20px',
                fontWeight: 800,
                color: '#0F172A',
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
                margin: '2px 0 0 0',
                fontSize: '13px',
                color: '#64748B',
                lineHeight: 1.4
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

