import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePlatform } from '../../context/PlatformContext';
import { getSidebarTheme } from '../../utils/sidebarTheme';
import { useToast } from '../../context/ToastContext';
import {
  ChevronsUpDown,
  KeyRound,
  LogOut,
  Monitor,
  User,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';

interface NavUserProps {
  isCollapsed: boolean;
  onNavigate: (viewId: string) => void;
  onOpenChangePassword: () => void;
}

export const NavUser: React.FC<NavUserProps> = ({ isCollapsed, onNavigate, onOpenChangePassword }) => {
  const { user, logout } = useAuth();
  const { settings } = usePlatform();
  const theme = getSidebarTheme(settings.sidebarColor, settings.brandColor);
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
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

  if (!user) return null;

  const initials = (user.fullName || user.username || 'SB')
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map(p => p[0].toUpperCase())
    .join('');

  const roleLabel = user.role === 'Admin' ? 'Quản trị viên' : user.role === 'HR' ? 'Quản lý HR' : 'Nhân viên';

  const handleLogout = async () => {
    const confirmed = await toast.confirm({
      title: 'Xác nhận đăng xuất',
      message: 'Bạn có chắc chắn muốn đăng xuất khỏi phiên làm việc hiện tại?',
      confirmText: 'Đăng xuất',
      cancelText: 'Ở lại',
      type: 'danger'
    });
    if (confirmed) {
      logout();
    }
  };

  return (
    <div ref={menuRef} style={{ position: 'relative', width: '100%' }}>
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
          padding: isCollapsed ? '6px 0' : '8px 10px',
          borderRadius: '10px',
          border: '1px solid transparent',
          backgroundColor: isOpen ? theme.itemHoverBg : 'transparent',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none'
        }}
        onMouseEnter={(e) => {
          if (!isOpen) e.currentTarget.style.backgroundColor = theme.itemHoverBg;
        }}
        onMouseLeave={(e) => {
          if (!isOpen) e.currentTarget.style.backgroundColor = 'transparent';
        }}
        title={isCollapsed ? `${user.fullName} (${roleLabel})` : undefined}
      >
        {/* Avatar with Status Dot */}
        <div style={{ position: 'relative' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              minWidth: '36px',
              borderRadius: '9999px',
              backgroundColor: user.role === 'Admin' ? '#0056B3' : '#FFC72C',
              color: user.role === 'Admin' ? '#FFFFFF' : '#0F172A',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '13px',
              boxShadow: '0 1px 2px rgba(0,0,0,0.06)'
            }}
          >
            {initials}
          </div>
          <span
            style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              width: '10px',
              height: '10px',
              borderRadius: '9999px',
              backgroundColor: '#16A34A',
              border: `2px solid ${theme.avatarBorderColor}`
            }}
          />
        </div>

        {/* User Info (Expanded only) */}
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
              title={user.fullName}
            >
              {user.fullName}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
              <span style={{ fontSize: '11px', color: theme.subtitleColor, lineHeight: 1 }}>
                {roleLabel}
              </span>
            </div>
          </div>
        )}

        {/* Chevrons Up/Down (Expanded only) */}
        {!isCollapsed && (
          <ChevronsUpDown size={15} color={theme.mutedIconColor} style={{ flexShrink: 0 }} />
        )}
      </button>

      {/* Popup Menu (shadcn NavUser Dropdown style) */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: isCollapsed ? '0' : 'calc(100% + 8px)',
            left: isCollapsed ? 'calc(100% + 8px)' : '0',
            width: '260px',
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
          {/* Header Info */}
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--neutral-200)',
              backgroundColor: 'var(--neutral-50)',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '9999px',
                backgroundColor: user.role === 'Admin' ? '#0056B3' : '#FFC72C',
                color: user.role === 'Admin' ? '#FFFFFF' : '#0F172A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '13px'
              }}
            >
              {initials}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
              <span
                style={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: 'var(--neutral-900)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {user.fullName}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--neutral-500)', marginTop: '1px' }}>
                @{user.username} • {roleLabel}
              </span>
            </div>
          </div>

          {/* Action List */}
          <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onNavigate('ess-portal');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--neutral-800)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 0.15s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--neutral-100)'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <Monitor size={16} color="#0056B3" />
              <span>Chấm công cá nhân (ESS)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenChangePassword();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--neutral-800)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 0.15s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--neutral-100)'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <KeyRound size={16} color="var(--neutral-600)" />
              <span>Đổi mật khẩu</span>
            </button>
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--neutral-200)', margin: '2px 0' }} />

          {/* Logout button */}
          <div style={{ padding: '6px' }}>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                handleLogout();
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: 'transparent',
                color: '#DC2626',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 0.15s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#FEF2F2'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <LogOut size={16} color="#DC2626" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
