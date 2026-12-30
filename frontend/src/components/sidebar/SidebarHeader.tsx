import React from 'react';
import {
  PanelLeft,
  ChevronRight,
  Building2,
  Bot
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NotificationBell } from './NotificationBell';

interface SidebarHeaderProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu?: () => void;
  currentView: string;
  onNavigate: (viewId: string) => void;
}

interface BreadcrumbInfo {
  section: string;
  title: string;
}

const viewBreadcrumbsMap: Record<string, BreadcrumbInfo> = {
  'admin-dashboard': { section: 'Tổng quan', title: 'Trang Tổng Quan & Thống Kê' },
  'operator': { section: 'Vận hành', title: 'Vận Hành Chấm Công Kỳ Này' },
  'admin-employee-timesheet': { section: 'Vận hành', title: 'Bảng Công Nhân Viên Chi Tiết' },
  'admin-hr-attendance': { section: 'Duyệt công', title: 'Duyệt Chấm Công & Thiết Bị' },
  'admin-regularization': { section: 'Duyệt công', title: 'Duyệt Giải Trình Chấm Công' },
  'admin-employees': { section: 'Nhân sự', title: 'Danh Mục Nhân Sự' },
  'admin-positions': { section: 'Nhân sự', title: 'Danh Mục Nhân Sự' },
  'admin-position-requirements': { section: 'Công việc', title: 'Khung Yêu Cầu Công Việc' },
  'admin-recruitment': { section: 'Nhân sự', title: 'Tuyển Dụng & Hồ Sơ (CV)' },
  'admin-contracts-insurance': { section: 'Nhân sự', title: 'Hợp Đồng Lao Động & BHXH' },
  'admin-offboarding': { section: 'Nhân sự', title: 'Quy Trình Bàn Giao & Nghỉ Việc' },
  'admin-assets': { section: 'Nhân sự', title: 'Quản Lý Tài Sản' },
  'admin-work-projects': { section: 'Công việc', title: 'Dự Án & Bảng Việc (Kanban)' },
  'admin-training': { section: 'Nhân sự', title: 'Đào Tạo & Trắc Nghiệm (Quiz)' },
  'admin-forms': { section: 'Nhân sự', title: 'Kho Biểu Mẫu & Trình Ký' },
  'admin-recurring-services': { section: 'Điều hành', title: 'Dịch Vụ & Chi Phí Cố Định' },
  'admin-director-assistant': { section: 'Điều hành', title: 'Trợ Lý Điều Hành AI' },
  'admin-leave': { section: 'Nhân sự', title: 'Quản Lý Nghỉ Phép & Quỹ Phép' },
  'admin-calendar': { section: 'Nhân sự', title: 'Lịch Làm Việc & Nghỉ Lễ' },
  'admin-users': { section: 'Nhân sự', title: 'Tài Khoản & Phân Quyền' },
  'admin-companies': { section: 'Hệ thống', title: 'Hội Sở & Đơn Vị' },
  'admin-codes': { section: 'Hệ thống', title: 'Mã Ký Hiệu Chấm Công' },
  'admin-parameters': { section: 'Hệ thống', title: 'Cấu Hình Tham Số Nghiệp Vụ' },
  'admin-audit': { section: 'Hệ thống', title: 'Nhật Ký Thao Tác (Audit)' },
  'admin-platform': { section: 'Hệ thống', title: 'Cài Đặt Chung Nền Tảng' },
  'ess-portal': { section: 'Cá nhân', title: 'Điểm Danh & Chấm Công (PC/MAC)' },
  'ess-calendar': { section: 'Cá nhân', title: 'Lịch Làm Việc Hội Sở' },
  'ess-forms': { section: 'Cá nhân', title: 'Biểu Mẫu & In Trình Ký' },
  'ess-training': { section: 'Cá nhân', title: 'Đào Tạo & Trắc Nghiệm' },
  'ess-tasks': { section: 'Cá nhân', title: 'Việc Hôm Nay (Danh Sách & SOP)' },
  'ess-assets': { section: 'Cá nhân', title: 'Tài Sản Được Cấp Phát' },
  'ess-recurring-services': { section: 'Cá nhân', title: 'Dịch Vụ & Chi Phí Cố Định' },
  'ess-schedules': { section: 'Cá nhân', title: 'Đăng Ký Chỗ Làm & Lịch' },
  'ess-history': { section: 'Cá nhân', title: 'Lịch Sử & Bảng Công' },
  'ess-requests': { section: 'Cá nhân', title: 'Đơn Nghỉ Phép & Giải Trình' },
  'ess-devices': { section: 'Cá nhân', title: 'Thiết Bị & Địa Chỉ MAC' },
  'ess-offboarding': { section: 'Cá nhân', title: 'Bàn Giao & Tiếp Nhận Tài Liệu' },
};

export const SidebarHeader: React.FC<SidebarHeaderProps> = ({
  isCollapsed,
  onToggleCollapse,
  onOpenMobileMenu,
  currentView,
  onNavigate
}) => {
  const { selectedCompany, user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const normalizedRole = user?.role?.toUpperCase() || '';
  const isDirectorOrAdmin = normalizedRole === 'DIRECTOR' || normalizedRole === 'ADMIN';
  const isAssistantActive = currentView === 'admin-director-assistant';
  const breadcrumb = viewBreadcrumbsMap[currentView] || { section: 'Quản trị', title: 'Hệ Thống Chấm Công' };

  return (
    <header
      style={{
        height: '56px',
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid var(--neutral-200)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 20px',
        position: 'sticky',
        top: 0,
        zIndex: 40,
        boxShadow: 'var(--shadow-4)'
      }}
    >
      {/* LEFT: Sidebar Toggle + Breadcrumb (shadcn sidebar-07 style) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        {/* Mobile Drawer Toggle */}
        <button
          type="button"
          className="sb-mobile-menu-btn"
          onClick={() => onOpenMobileMenu?.()}
          aria-label="Mở menu điều hướng"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            width: '36px',
            height: '36px',
            borderRadius: 'var(--radius-xs)',
            border: '1px solid var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface-card)',
            color: 'var(--color-text-inverse)',
            cursor: 'pointer',
            transition: 'all var(--motion-fast) ease'
          }}
          title="Mở thanh điều hướng"
        >
          <PanelLeft size={18} />
        </button>

        {/* Desktop Sidebar Trigger (PanelLeft icon with Ctrl+B tooltip) */}
        <button
          type="button"
          className="sb-desktop-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            width: '36px',
            height: '36px',
            borderRadius: 'var(--radius-xs)',
            border: '1px solid var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface-card)',
            color: 'var(--color-text-inverse)',
            cursor: 'pointer',
            transition: 'all var(--motion-fast) ease'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--neutral-100)';
            e.currentTarget.style.color = 'var(--color-surface-strong)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--color-surface-card)';
            e.currentTarget.style.color = 'var(--color-text-inverse)';
          }}
          title={isCollapsed ? "Mở rộng thanh điều hướng (Ctrl+B)" : "Thu gọn thanh điều hướng (Ctrl+B)"}
        >
          <PanelLeft size={18} />
        </button>

        {/* Vertical Separator */}
        <div style={{ width: '1px', height: '18px', backgroundColor: 'var(--neutral-300)' }} />

        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--neutral-500)', whiteSpace: 'nowrap' }}>
            {breadcrumb.section}
          </span>
          <ChevronRight size={14} color="var(--neutral-400)" style={{ flexShrink: 0 }} />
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
            {breadcrumb.title}
          </span>
        </nav>
      </div>

      {/* RIGHT: Branch pill + ESS quick action + Notification Bell */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
        {/* Branch / Company Chip with label 'Hội sở đang chọn' */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            height: '38px',
            padding: '0 12px',
            borderRadius: '8px',
            backgroundColor: '#F8FAFC',
            border: '1px solid var(--neutral-200)',
            maxWidth: '260px',
            boxSizing: 'border-box'
          }}
          className="header-branch-pill"
          title={selectedCompany ? selectedCompany.name : (isAdmin ? 'Tất cả hội sở' : '')}
        >
          <div
            style={{
              width: '22px',
              height: '22px',
              borderRadius: '6px',
              backgroundColor: '#EFF6FF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Building2 size={13} color="#0056B3" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2 }}>
            <span
              style={{
                fontSize: '8px',
                fontWeight: 600,
                color: 'var(--neutral-500)',
                textTransform: 'uppercase',
                letterSpacing: '0.2px',
                whiteSpace: 'nowrap'
              }}
            >
              Hội sở đang chọn
            </span>
            <span
              style={{
                fontSize: '15px',
                fontWeight: 700,
                color: '#0056B3',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {selectedCompany ? selectedCompany.name : (isAdmin ? '🏢 Tất cả hội sở' : 'Chưa chọn')}
            </span>
          </div>
        </div>
        {/* Trợ lý Cá Nhân button matching Notification Bell size */}
        {isDirectorOrAdmin && (
          <button
            type="button"
            className="assistant-zoom-btn"
            onClick={() => onNavigate('admin-director-assistant')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '38px',
              height: '38px',
              borderRadius: '8px',
              border: isAssistantActive ? '1px solid #3B82F6' : '1px solid #BFDBFE',
              background: isAssistantActive
                ? 'linear-gradient(135deg, #DBEAFE 0%, #BFDBFE 100%)'
                : 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)',
              color: isAssistantActive ? '#1D4ED8' : '#2563EB',
              cursor: 'pointer',
              position: 'relative',
              transition: 'background 0.2s ease, border-color 0.2s ease, color 0.2s ease',
              flexShrink: 0
            }}
            title="Trợ lý Cá Nhân"
            aria-label="Trợ lý Cá Nhân"
          >
            <Bot size={18} />
          </button>
        )}
        {/* Notification Bell with unread count badge & popover */}
        <NotificationBell onNavigate={onNavigate} />
      </div>
    </header>
  );
};

