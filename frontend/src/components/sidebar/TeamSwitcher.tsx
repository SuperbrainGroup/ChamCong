import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePlatform } from '../../context/PlatformContext';
import { getSidebarTheme } from '../../utils/sidebarTheme';
import { Building2, ChevronsUpDown, Check, Building } from 'lucide-react';

interface TeamSwitcherProps {
  isCollapsed: boolean;
}

export const TeamSwitcher: React.FC<TeamSwitcherProps> = ({ isCollapsed }) => {
  const { companies, selectedCompany, setSelectedCompany, user } = useAuth();
  const { settings } = usePlatform();
  const theme = getSidebarTheme(settings.sidebarColor, settings.brandColor);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isAdmin = user?.role === 'Admin';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activeCompanyName = selectedCompany ? selectedCompany.name : (isAdmin ? 'Tất cả hội sở' : 'Chưa chọn hội sở');
  const activeCompanyCode = selectedCompany ? selectedCompany.code : (isAdmin ? 'HỆ THỐNG' : '');

  return (
    <div ref={dropdownRef} style={{ position: 'relative', width: '100%' }}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: isCollapsed ? '0' : '10px',
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          padding: isCollapsed ? '8px 4px' : '8px 10px',
          borderRadius: '10px',
          border: `1px solid ${theme.cardBorder}`,
          backgroundColor: isOpen ? theme.cardOpenBg : theme.cardBg,
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          outline: 'none',
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
        }}
        title={isCollapsed ? `${activeCompanyName} (${activeCompanyCode})` : undefined}
      >
        {/* Brand/Company Logo Avatar */}
        <div
          style={{
            width: '36px',
            height: '36px',
            minWidth: '36px',
            borderRadius: '8px',
            backgroundColor: settings.brandColor || '#0056B3',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '14px',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
          }}
        >
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={settings.siteTitle}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : selectedCompany?.hasLogo ? (
            <img
              src={`/api/companies/${selectedCompany.id}/logo?t=${Date.now()}`}
              alt={selectedCompany.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <span>{selectedCompany ? selectedCompany.code.substring(0, 2).toUpperCase() : 'SB'}</span>
          )}
        </div>

        {/* Text Info (Expanded only) */}
        {!isCollapsed && (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              textAlign: 'left'
            }}
          >
            <span
              style={{
                fontSize: '13px',
                fontWeight: 700,
                color: theme.titleColor,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                width: '100%',
                lineHeight: 1.2
              }}
              title={activeCompanyName}
            >
              {activeCompanyName}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  backgroundColor: theme.badgeBg,
                  color: theme.badgeColor,
                  padding: '1px 6px',
                  borderRadius: '4px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em'
                }}
              >
                {activeCompanyCode}
              </span>
            </div>
          </div>
        )}

        {/* Chevrons Up/Down Icon (Expanded only) */}
        {!isCollapsed && (
          <ChevronsUpDown size={15} color={theme.mutedIconColor} style={{ flexShrink: 0 }} />
        )}
      </button>

      {/* Dropdown Menu (shadcn Team Switcher popover style) */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: isCollapsed ? '0' : 'calc(100% + 6px)',
            left: isCollapsed ? 'calc(100% + 8px)' : '0',
            width: '280px',
            maxHeight: '380px',
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            border: '1px solid var(--neutral-200)',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)',
            zIndex: 1000,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '10px 14px',
              backgroundColor: 'var(--neutral-50)',
              borderBottom: '1px solid var(--neutral-200)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--neutral-600)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Chuyển Hội sở / Cơ sở
            </span>
            <span style={{ fontSize: '11px', color: 'var(--neutral-400)', fontWeight: 600 }}>
              {companies.length} cơ sở
            </span>
          </div>

          {/* List items */}
          <div style={{ overflowY: 'auto', padding: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCompany(null);
                  setIsOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: !selectedCompany ? '#EFF6FF' : 'transparent',
                  color: !selectedCompany ? '#1D4ED8' : 'var(--neutral-800)',
                  fontWeight: !selectedCompany ? 700 : 500,
                  fontSize: '13px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background-color 0.15s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Building size={16} color={!selectedCompany ? '#1D4ED8' : 'var(--neutral-500)'} />
                  <span>Tất cả hội sở</span>
                </div>
                {!selectedCompany && <Check size={16} color="#1D4ED8" />}
              </button>
            )}

            {companies.map((c) => {
              const isSelected = selectedCompany?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCompany(c);
                    setIsOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: isSelected ? '#EFF6FF' : 'transparent',
                    color: isSelected ? '#1D4ED8' : 'var(--neutral-800)',
                    fontWeight: isSelected ? 700 : 500,
                    fontSize: '13px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.15s'
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--neutral-50)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '26px',
                        height: '26px',
                        minWidth: '26px',
                        borderRadius: '6px',
                        backgroundColor: isSelected ? '#DBEAFE' : 'var(--neutral-100)',
                        color: isSelected ? '#1D4ED8' : 'var(--neutral-600)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '11px',
                        fontWeight: 700
                      }}
                    >
                      {c.code.substring(0, 2).toUpperCase()}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '180px'
                        }}
                        title={c.name}
                      >
                        {c.name}
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--neutral-400)' }}>
                        {c.code} {!c.isActive && '(Ngưng)'}
                      </span>
                    </div>
                  </div>
                  {isSelected && <Check size={16} color="#1D4ED8" style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

