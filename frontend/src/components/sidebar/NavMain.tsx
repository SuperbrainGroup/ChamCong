import React, { useState } from 'react';
import {
  LayoutDashboard,
  Clock,
  FileSpreadsheet,
  ShieldCheck,
  ClipboardCheck,
  ClipboardList,
  Users,
  UserCheck,
  UserPlus,
  UserMinus,
  Calendar,
  Wallet,
  Building2,
  FileText,
  Sliders,
  Shield,
  Palette,
  Monitor,
  CalendarDays,
  History,
  Laptop,
  FolderKanban,
  Bot,
  CheckSquare,
  Package,
  LucideIcon
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

interface NavMainProps {
  currentView: string;
  onNavigate: (viewId: string) => void;
  isCollapsed: boolean;
}

export const NavMain: React.FC<NavMainProps> = ({ currentView, onNavigate, isCollapsed }) => {
  const { user } = useAuth();
  const normalizedRole = user?.role?.toUpperCase() || '';
  const isAdmin = normalizedRole === 'ADMIN';
  const isDirectorOrAdmin = normalizedRole === 'DIRECTOR' || isAdmin;
  const canAccessWorkManagement = ['ADMIN', 'DIRECTOR', 'HR', 'OPERATOR', 'EMPLOYEE'].includes(normalizedRole);
  const isEligibleForSchedule = user?.employeeType === 'PARTTIME' || user?.employeeType === 'REMOTE';
  const [hoveredItem, setHoveredItem] = useState<{ id: string; label: string; group: string; top: number } | null>(null);

  const groups: NavGroup[] = [
    {
      label: 'VẬN HÀNH & CHẤM CÔNG',
      items: [
        { id: 'admin-dashboard', label: 'Trang Tổng Quan', icon: LayoutDashboard },
        ...(isDirectorOrAdmin ? [{ id: 'admin-director-assistant', label: 'Trợ lý Cá Nhân', icon: Bot }] : []),
        ...(isDirectorOrAdmin ? [{ id: 'admin-asset-summary', label: 'Báo cáo tài sản', icon: Package }] : []),
        ...(isDirectorOrAdmin ? [{ id: 'admin-work-alignment', label: 'Giám sát Đáp ứng Công việc', icon: ClipboardList }] : []),
        { id: 'operator', label: 'Vận Hành Chấm Công', icon: Clock },
        { id: 'admin-employee-timesheet', label: 'Bảng Công Nhân Viên', icon: FileSpreadsheet },
        { id: 'admin-hr-attendance', label: 'Duyệt Chấm Công', icon: ShieldCheck },
        { id: 'admin-regularization', label: 'Duyệt Giải Trình', icon: ClipboardCheck },
      ]
    },
    {
      label: 'QUẢN LÝ NHÂN SỰ',
      items: [
        { id: 'admin-employees', label: 'Danh Mục Nhân Sự', icon: UserCheck },
        ...(isDirectorOrAdmin ? [{ id: 'admin-position-requirements', label: 'Khung Yêu Cầu Công Việc', icon: ClipboardCheck }] : []),
        ...(canAccessWorkManagement ? [{ id: 'admin-work-projects', label: 'Dự Án & Công Việc', icon: FolderKanban }] : []),
        { id: 'admin-recruitment', label: 'Tuyển Dụng & CV', icon: UserPlus },
        { id: 'admin-contracts-insurance', label: 'Hợp Đồng & BHXH', icon: Shield },
        { id: 'admin-offboarding', label: 'Bàn Giao Nghỉ Việc', icon: UserMinus },
        ...(['ADMIN', 'HR'].includes(normalizedRole) ? [{ id: 'admin-assets', label: 'Quản lý tài sản', icon: Package }] : []),
        { id: 'admin-leave', label: 'Quản Lý Nghỉ Phép', icon: Wallet },
        { id: 'admin-calendar', label: 'Lịch Làm Việc & Nghỉ Lễ', icon: Calendar },
        { id: 'admin-users', label: 'Tài Khoản & Quyền', icon: Users },
      ]
    },
    {
      label: 'HỆ THỐNG & CẤU HÌNH',
      items: [
        ...(isAdmin ? [{ id: 'admin-companies', label: 'Hội Sở / Đơn Vị', icon: Building2, adminOnly: true }] : []),
        { id: 'admin-codes', label: 'Mã Ký Hiệu Chấm Công', icon: FileText },
        { id: 'admin-parameters', label: 'Cấu Hình Tham Số', icon: Sliders },
        ...(isAdmin ? [{ id: 'admin-audit', label: 'Nhật Ký Thao Tác', icon: Shield, adminOnly: true }] : []),
        ...(isAdmin ? [{ id: 'admin-platform', label: 'Cài đặt chung', icon: Palette, adminOnly: true }] : []),
      ]
    },
    {
      label: 'Cá Nhân',
      items: [
        { id: 'ess-portal', label: 'Điểm Danh & Chấm Công', icon: Monitor },
        ...(!['ADMIN', 'HR'].includes(normalizedRole)
          ? [{ id: 'ess-tasks', label: 'Việc Hôm Nay (To-do)', icon: CheckSquare }]
          : []),
        ...(isEligibleForSchedule ? [{ id: 'ess-schedules', label: 'Đăng Ký Chỗ Làm & Lịch', icon: CalendarDays }] : []),
        { id: 'ess-history', label: 'Lịch Sử & Bảng Công', icon: History },
        { id: 'ess-requests', label: 'Đơn Nghỉ Phép & Giải Trình', icon: Wallet },
        { id: 'ess-devices', label: 'Thiết Bị & Địa Chỉ MAC', icon: Laptop },
      ]
    }
  ];

  return (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
      {groups.map((group, groupIdx) => {
        // Filter items based on role
        const visibleItems = group.items.filter(item => !item.adminOnly || isAdmin);
        if (visibleItems.length === 0) return null;

        return (
          <div key={groupIdx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {/* Group Label / Divider */}
            {isCollapsed ? (
              <div
                style={{
                  height: '1px',
                  backgroundColor: 'var(--neutral-200)',
                  margin: '4px 10px',
                  opacity: groupIdx === 0 ? 0 : 0.7
                }}
              />
            ) : (
              <div
                style={{
                  padding: '4px 12px',
                  fontSize: '11px',
                  fontWeight: 800,
                  color: 'var(--neutral-400)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  lineHeight: 1.2
                }}
              >
                {group.label}
              </div>
            )}

            {/* Menu Items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {visibleItems.map(item => {
                const Icon = item.icon;
                const isActive = currentView === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    onMouseEnter={(e) => {
                      if (isCollapsed) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredItem({
                          id: item.id,
                          label: item.label,
                          group: group.label,
                          top: rect.top + rect.height / 2
                        });
                      }
                    }}
                    onMouseLeave={() => {
                      if (isCollapsed) setHoveredItem(null);
                    }}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      gap: isCollapsed ? '0' : '10px',
                      justifyContent: isCollapsed ? 'center' : 'flex-start',
                      width: isCollapsed ? '44px' : '100%',
                      height: '40px',
                      margin: isCollapsed ? '0 auto' : '0',
                      padding: isCollapsed ? '0' : '0 12px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: isActive ? '#EFF6FF' : 'transparent',
                      color: isActive ? '#0056B3' : 'var(--neutral-700)',
                      fontWeight: isActive ? 700 : 500,
                      fontSize: '13px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      outline: 'none',
                      textDecoration: 'none'
                    }}
                    onFocus={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = 'var(--neutral-100)';
                    }}
                    onBlur={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {/* Active Left Indicator Bar (Expanded only) */}
                    {isActive && !isCollapsed && (
                      <span
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: '6px',
                          bottom: '6px',
                          width: '3.5px',
                          backgroundColor: '#0056B3',
                          borderRadius: '0 4px 4px 0'
                        }}
                      />
                    )}

                    <Icon
                      size={18}
                      color={isActive ? '#0056B3' : 'var(--neutral-500)'}
                      style={{
                        flexShrink: 0,
                        transition: 'color 0.15s ease'
                      }}
                    />

                    {!isCollapsed && (
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          textAlign: 'left',
                          flex: 1
                        }}
                      >
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Floating Tooltip for Collapsed Mode (shadcn sidebar tooltip style) */}
      {isCollapsed && hoveredItem && (
        <div
          style={{
            position: 'fixed',
            left: '76px',
            top: `${hoveredItem.top}px`,
            transform: 'translateY(-50%)',
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            padding: '6px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            zIndex: 9999,
            pointerEvents: 'none',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
            animation: 'fadeIn 0.1s ease-out'
          }}
        >
          <span>{hoveredItem.label}</span>
          <span style={{ fontSize: '10px', color: '#94A3B8', fontWeight: 500 }}>
            {hoveredItem.group}
          </span>
          {/* Arrow */}
          <div
            style={{
              position: 'absolute',
              left: '-4px',
              top: '50%',
              transform: 'translateY(-50%) rotate(45deg)',
              width: '8px',
              height: '8px',
              backgroundColor: '#0F172A'
            }}
          />
        </div>
      )}
    </nav>
  );
};

