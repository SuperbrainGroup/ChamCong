import React, { useState, useEffect } from 'react';
import { AppSidebar } from './AppSidebar';
import { SidebarHeader } from './SidebarHeader';

interface AdminSidebarLayoutProps {
  currentView: string;
  onNavigate: (viewId: string) => void;
  onOpenChangePassword: () => void;
  children: React.ReactNode;
}

export const AdminSidebarLayout: React.FC<AdminSidebarLayoutProps> = ({
  currentView,
  onNavigate,
  onOpenChangePassword,
  children
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('chamcong_sidebar_collapsed') === 'true';
  });

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('chamcong_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Keyboard shortcut Ctrl+B or Cmd+B to toggle sidebar (shadcn sidebar convention)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapse();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        width: '100%',
        backgroundColor: '#F8FAFC',
        fontFamily: "'Nunito Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      }}
    >
      {/* 1. LEFT SIDEBAR (shadcn sidebar-07 with collapsible to icons) */}
      <AppSidebar
        isCollapsed={isCollapsed}
        currentView={currentView}
        onNavigate={onNavigate}
        onOpenChangePassword={onOpenChangePassword}
      />

      {/* 2. MAIN INSET CONTAINER (Header + Content area) */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          minHeight: '100vh'
        }}
      >
        <SidebarHeader
          isCollapsed={isCollapsed}
          onToggleCollapse={toggleCollapse}
          currentView={currentView}
          onNavigate={onNavigate}
        />

        {/* View Content Container */}
        <main
          style={{
            flex: 1,
            padding: '24px',
            maxWidth: '1600px',
            width: '100%',
            margin: '0 auto',
            boxSizing: 'border-box'
          }}
        >
          {children}
        </main>
      </div>
    </div>
  );
};

