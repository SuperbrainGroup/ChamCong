import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Clock,
  FileSpreadsheet,
  ShieldCheck,
  ClipboardCheck,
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
  CheckSquare,
  Package,
  FileCheck2,
  GraduationCap,
  Printer,
  CreditCard,
  LucideIcon
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { usePlatform } from '../../context/PlatformContext';
import { getSidebarTheme } from '../../utils/sidebarTheme';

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
  const { settings } = usePlatform();
  const theme = getSidebarTheme(settings.sidebarColor, settings.brandColor);
  const normalizedRole = user?.role?.toUpperCase() || '';
  const isAdmin = normalizedRole === 'ADMIN';
  const isDirector = normalizedRole === 'DIRECTOR';
  const isDirectorOrAdmin = isDirector || isAdmin;
  const isAttendanceOperator = ['ADMIN', 'HR', 'OPERATOR'].includes(normalizedRole);
  const canAccessWorkManagement = ['ADMIN', 'DIRECTOR', 'HR', 'OPERATOR', 'EMPLOYEE'].includes(normalizedRole);
  const isEligibleForSchedule = user?.employeeType === 'PARTTIME' || user?.employeeType === 'PARTTIME_HOURLY' || user?.employeeType === 'REMOTE';
  const [hoveredItem, setHoveredItem] = useState<{ id: string; label: string; group: string; top: number } | null>(null);
  const [hasHandoverAccess, setHasHandoverAccess] = useState(false);

  useEffect(() => {
    if (!user) return;
    api.get<{ hasAccess?: boolean }>('/hrm/offboarding/my-handovers')
      .then(res => setHasHandoverAccess(Boolean(res.data?.hasAccess)))
      .catch(() => { });
  }, [user?.id]);

  const groups: NavGroup[] = [
    {
      label: isDirector ? 'ĐIỀU HÀNH & TỔNG QUAN' : 'VẬN HÀNH & CHẤM CÔNG',
      items: [
        { id: 'admin-dashboard', label: 'Trang Tổng Quan', icon: LayoutDashboard },
        ...(isAttendanceOperator ? [
          { id: 'operator', label: 'Vận Hành Chấm Công', icon: Clock },
          { id: 'admin-employee-timesheet', label: 'Bảng Công Nhân Viên', icon: FileSpreadsheet },
          { id: 'admin-hr-attendance', label: 'Duyệt Chấm Công', icon: ShieldCheck },
          { id: 'admin-regularization', label: 'Duyệt Giải Trình', icon: ClipboardCheck },
        ] : []),
      ]
    },
    {
      label: 'QUẢN LÝ NHÂN SỰ',
      items: [
        { id: 'admin-employees', label: 'Danh Mục Nhân Sự', icon: UserCheck },
        ...(isDirectorOrAdmin ? [{ id: 'admin-position-requirements', label: 'Khung Yêu Cầu Công Việc', icon: ClipboardCheck }] : []),
        ...(canAccessWorkManagement ? [{ id: 'admin-work-projects', label: 'Dự Án & Công Việc', icon: FolderKanban }] : []),
        ...(canAccessWorkManagement ? [{ id: 'admin-training', label: 'Đào Tạo & Trắc Nghiệm (Quiz)', icon: GraduationCap }] : []),
        ...(['ADMIN', 'DIRECTOR', 'HR'].includes(normalizedRole) ? [{ id: 'admin-forms', label: 'Kho Biểu Mẫu & Trình Ký', icon: Printer }] : []),
        { id: 'admin-recurring-services', label: 'Dịch Vụ & Chi Phí Cố Định', icon: CreditCard },
        { id: 'admin-recruitment', label: 'Tuyển Dụng & Hồ Sơ (CV)', icon: UserPlus },
        { id: 'admin-contracts-insurance', label: 'Hợp Đồng & BHXH', icon: Shield },
        { id: 'admin-offboarding', label: 'Bàn Giao Nghỉ Việc', icon: UserMinus },
        ...(isAttendanceOperator ? [{ id: 'admin-assets', label: 'Quản Lý Tài Sản', icon: Package }] : []),
        { id: 'admin-leave', label: 'Quản Lý Nghỉ Phép', icon: Wallet },
        ...(isAttendanceOperator ? [{ id: 'admin-calendar', label: 'Lịch Làm Việc & Nghỉ Lễ', icon: Calendar }] : []),
        { id: 'admin-users', label: 'Tài Khoản & Quyền', icon: Users },
      ]
    },
    {
      label: 'HỆ THỐNG & CẤU HÌNH',
      items: [
        ...(isAdmin ? [{ id: 'admin-companies', label: 'Hội Sở / Đơn Vị', icon: Building2, adminOnly: true }] : []),
        ...(isAttendanceOperator ? [
          { id: 'admin-codes', label: 'Mã Ký Hiệu Chấm Công', icon: FileText },
          { id: 'admin-parameters', label: 'Cấu Hình Tham Số', icon: Sliders },
        ] : []),
        ...(isAdmin ? [{ id: 'admin-audit', label: 'Nhật Ký Thao Tác', icon: Shield, adminOnly: true }] : []),
        ...(isAdmin ? [{ id: 'admin-platform', label: 'Cài Đặt Chung', icon: Palette, adminOnly: true }] : []),
      ]
    },
    {
      label: 'CÁ NHÂN',
      items: [
        { id: 'ess-portal', label: 'Điểm Danh & Chấm Công', icon: Monitor },
        ...(!isAttendanceOperator ? [{ id: 'ess-calendar', label: 'Lịch Làm Việc Hội Sở', icon: Calendar }] : []),
        { id: 'ess-forms', label: 'Biểu Mẫu & In Trình Ký', icon: Printer },
        { id: 'ess-training', label: 'Đào Tạo & Trắc Nghiệm', icon: GraduationCap },
        ...(normalizedRole !== 'ADMIN'
          ? [{ id: 'ess-tasks', label: 'Việc Hôm Nay', icon: CheckSquare }]
          : []),
        ...(hasHandoverAccess ? [{ id: 'ess-offboarding', label: 'Bàn Giao & Tiếp Nhận', icon: FileCheck2 }] : []),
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
                  backgroundColor: theme.dividerColor,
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
                  color: theme.groupLabelColor,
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
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = theme.itemHoverBg;
                      }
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
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }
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
                      backgroundColor: isActive ? theme.activeBg : 'transparent',
                      color: isActive ? theme.activeColor : theme.itemColor,
                      fontWeight: isActive ? 700 : 500,
                      fontSize: '13px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      outline: 'none',
                      textDecoration: 'none'
                    }}
                    onFocus={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = theme.itemHoverBg;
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
                          backgroundColor: theme.activeBarColor,
                          borderRadius: '0 4px 4px 0'
                        }}
                      />
                    )}

                    <Icon
                      size={18}
                      color={isActive ? theme.activeColor : theme.itemIconColor}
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

