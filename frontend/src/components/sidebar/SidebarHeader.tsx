import React from 'react';
import {
  PanelLeft,
  ChevronRight,
  Building2
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NotificationBell } from './NotificationBell';

interface SidebarHeaderProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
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
  'admin-recruitment': { section: 'Nhân sự', title: 'Tuyển Dụng & Ứng Viên' },
  'admin-contracts-insurance': { section: 'Nhân sự', title: 'Hợp Đồng Lao Động & BHXH' },
  'admin-offboarding': { section: 'Nhân sự', title: 'Quy Trình Bàn Giao & Nghỉ Việc' },
  'admin-work-projects': { section: 'Công việc', title: 'Quản Lý Dự Án & Bảng Kanban' },
  'admin-director-assistant': { section: 'Điều hành', title: 'Trợ lý Giám đốc' },
  'admin-leave': { section: 'Nhân sự', title: 'Quản Lý Nghỉ Phép & Quỹ Phép' },
  'admin-calendar': { section: 'Nhân sự', title: 'Lịch Làm Việc & Nghỉ Lễ' },
  'admin-users': { section: 'Nhân sự', title: 'Tài Khoản & Phân Quyền' },
  'admin-companies': { section: 'Hệ thống', title: 'Hội Sở & Đơn Vị' },
  'admin-codes': { section: 'Hệ thống', title: 'Mã Ký Hiệu Chấm Công' },
  'admin-parameters': { section: 'Hệ thống', title: 'Cấu Hình Tham Số Nghiệp Vụ' },
  'admin-audit': { section: 'Hệ thống', title: 'Nhật Ký Thao Tác (Audit Logs)' },
  'admin-platform': { section: 'Hệ thống', title: 'Cấu Hình Nền Tảng' },
  'ess-portal': { section: 'Cá nhân', title: 'Cổng Tự Chấm Công (PC/MAC)' },
  'ess-tasks': { section: 'Cá nhân', title: 'Việc Hôm Nay (To-do & SOP Checklist)' },
  'ess-schedules': { section: 'Cá nhân', title: 'Đăng Ký Chỗ Làm & Lịch' },
  'ess-history': { section: 'Cá nhân', title: 'Lịch Sử Chấm Công' },
  'ess-requests': { section: 'Cá nhân', title: 'Đơn Nghỉ Phép & Giải Trình' },
  'ess-devices': { section: 'Cá nhân', title: 'Thiết Bị & Địa Chỉ MAC' },
};

export const SidebarHeader: React.FC<SidebarHeaderProps> = ({
  isCollapsed,
  onToggleCollapse,
  currentView,
  onNavigate
}) => {
  const { selectedCompany, user } = useAuth();
  const isAdmin = user?.role === 'Admin';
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
        boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
      }}
    >
      {/* LEFT: Sidebar Toggle + Breadcrumb (shadcn sidebar-07 style) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        {/* Sidebar Trigger (PanelLeft icon with Ctrl+B tooltip) */}
        <button
          type="button"
          onClick={onToggleCollapse}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '38px',
            height: '38px',
            borderRadius: '8px',
            border: '1px solid var(--neutral-200)',
            backgroundColor: '#FFFFFF',
            color: 'var(--neutral-700)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--neutral-100)';
            e.currentTarget.style.color = '#0056B3';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = '#FFFFFF';
            e.currentTarget.style.color = 'var(--neutral-700)';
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
        {/* Notification Bell with unread count badge & popover */}
        <NotificationBell onNavigate={onNavigate} />
      </div>
    </header>
  );
};

