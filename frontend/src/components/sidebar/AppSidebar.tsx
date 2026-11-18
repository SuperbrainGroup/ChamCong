import React from 'react';
import { TeamSwitcher } from './TeamSwitcher';
import { NavMain } from './NavMain';
import { NavUser } from './NavUser';

interface AppSidebarProps {
  isCollapsed: boolean;
  currentView: string;
  onNavigate: (viewId: string) => void;
  onOpenChangePassword: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  isCollapsed,
  currentView,
  onNavigate,
  onOpenChangePassword
}) => {
  return (
    <aside
      style={{
        width: isCollapsed ? '68px' : '260px',
        minWidth: isCollapsed ? '68px' : '260px',
        height: '100vh',
        position: 'sticky',
        top: 0,
        backgroundColor: '#FFFFFF',
        borderRight: '1px solid var(--neutral-200)',
        display: 'flex',
        flexDirection: 'column',
        transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        zIndex: 50,
        boxShadow: '1px 0 3px rgba(0,0,0,0.02)',
        userSelect: 'none'
      }}
    >
      {/* 1. SIDEBAR HEADER: Workspace / Company Switcher (shadcn TeamSwitcher) */}
      <div
        style={{
          padding: isCollapsed ? '12px 10px' : '14px 14px',
          borderBottom: '1px solid var(--neutral-200)',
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
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: isCollapsed ? '14px 6px' : '14px 12px',
          scrollbarWidth: 'thin'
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
          borderTop: '1px solid var(--neutral-200)',
          backgroundColor: '#FFFFFF',
          flexShrink: 0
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

