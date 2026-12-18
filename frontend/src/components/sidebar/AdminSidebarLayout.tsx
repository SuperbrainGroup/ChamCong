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
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('chamcong_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Keyboard shortcut Ctrl+B / Cmd+B to toggle sidebar & Escape to close mobile drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapse();
      } else if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleNavigate = (viewId: string) => {
    setMobileMenuOpen(false);
    onNavigate(viewId);
  };

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        width: '100%',
        backgroundColor: 'var(--color-surface-raised)',
        fontFamily: 'var(--font-family-stack)'
      }}
    >
      <a href="#main-content" className="sb-skip-link">
        Chuyển tới nội dung chính
      </a>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="sb-mobile-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* 1. LEFT SIDEBAR (Responsive: sticky collapsible on Desktop, slide-over drawer on Mobile) */}
      <AppSidebar
        isCollapsed={mobileMenuOpen ? false : isCollapsed}
        mobileOpen={mobileMenuOpen}
        currentView={currentView}
        onNavigate={handleNavigate}
        onOpenChangePassword={() => {
          setMobileMenuOpen(false);
          onOpenChangePassword();
        }}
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
          onOpenMobileMenu={() => setMobileMenuOpen(prev => !prev)}
          currentView={currentView}
          onNavigate={handleNavigate}
        />

        {/* View Content Container */}
        <main id="main-content" tabIndex={-1} className="sb-layout-main">
          {children}
        </main>
      </div>
    </div>
  );
};

