import React from 'react';
import { usePlatform } from '../../context/PlatformContext';
import { getSidebarTheme } from '../../utils/sidebarTheme';
import { TeamSwitcher } from './TeamSwitcher';
import { NavMain } from './NavMain';
import { NavUser } from './NavUser';

interface AppSidebarProps {
  isCollapsed: boolean;
  mobileOpen?: boolean;
  currentView: string;
  onNavigate: (viewId: string) => void;
  onOpenChangePassword: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  isCollapsed,
  mobileOpen = false,
  currentView,
  onNavigate,
  onOpenChangePassword
}) => {
  const { settings } = usePlatform();
  const theme = getSidebarTheme(settings.sidebarColor, settings.brandColor);

  return (
    <aside
      aria-label="Thanh điều hướng chính"
      className={`sb-sidebar-shell ${mobileOpen ? 'sb-sidebar-mobile-open' : ''}`}
      style={{
        width: isCollapsed ? '68px' : '260px',
        minWidth: isCollapsed ? '68px' : '260px',
        height: '100vh',
        position: 'sticky',
        top: 0,
        backgroundColor: theme.bg,
        color: theme.itemColor,
        borderRight: `1px solid ${theme.borderColor}`,
        display: 'flex',
        flexDirection: 'column',
        transition: 'width var(--motion-slower) cubic-bezier(0.4, 0, 0.2, 1), min-width var(--motion-slower) cubic-bezier(0.4, 0, 0.2, 1), background-color var(--motion-slow) ease, color var(--motion-slow) ease',
        zIndex: 50,
        boxShadow: 'var(--shadow-3)',
        userSelect: 'none'
      }}
    >
      {/* 1. SIDEBAR HEADER: Workspace / Company Switcher (shadcn TeamSwitcher) */}
      <div
        style={{
          padding: isCollapsed ? '12px 10px' : '14px 14px',
          borderBottom: `1px solid ${theme.borderColor}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          flexShrink: 0
        }}
      >
        <TeamSwitcher isCollapsed={isCollapsed} />
      </div>

      {/* 2. SIDEBAR CONTENT: Grouped Navigation (shadcn NavMain) */}
      <div
        className="sidebar-scrollbar"
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: isCollapsed ? '14px 6px' : '14px 12px',
          ['--sidebar-scroll-thumb' as any]: theme.scrollThumb,
          ['--sidebar-scroll-thumb-hover' as any]: theme.scrollThumbHover,
          ['--sidebar-scroll-track' as any]: theme.scrollTrack,
        }}
      >
        <NavMain
          currentView={currentView}
          onNavigate={onNavigate}
          isCollapsed={isCollapsed}
        />
      </div>

      {/* 3. SIDEBAR FOOTER: User Profile (shadcn NavUser) */}
      <div
        style={{
          padding: isCollapsed ? '10px 8px' : '12px 12px',
          borderTop: `1px solid ${theme.borderColor}`,
          backgroundColor: theme.bg,
          flexShrink: 0,
          transition: 'background-color 0.2s ease'
        }}
      >
        <NavUser
          isCollapsed={isCollapsed}
          onNavigate={onNavigate}
          onOpenChangePassword={onOpenChangePassword}
        />
      </div>
    </aside>
  );
};

