import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Bell,
  Check,
  CheckCheck,
  Calendar,
  Wallet,
  Clock,
  ShieldCheck,
  Building2,
  FileSpreadsheet,
  AlertCircle
} from 'lucide-react';
import { notificationsApi } from '../../api/client';
import { AppNotification } from '../../types';

interface NotificationBellProps {
  onNavigate: (viewId: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigate }) => {
  const { user, companies, selectedCompany, setSelectedCompany } = useAuth();
  const toast = useToast();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotiCount, setUnreadNotiCount] = useState<number>(0);
  const [showPopover, setShowPopover] = useState(false);
  const [filterCurrentBranch, setFilterCurrentBranch] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    try {
      const res = await notificationsApi.getMyNotifications();
      setNotifications(res.notifications || []);
      setUnreadNotiCount(res.unreadCount || 0);
    } catch {
      // ignore
    }
  };

  const displayedNotifications = React.useMemo(() => {
    if (!filterCurrentBranch || !selectedCompany) return notifications;
    return notifications.filter(n => !n.companyId || n.companyId === selectedCompany.id);
  }, [notifications, filterCurrentBranch, selectedCompany]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    const handleUpdate = () => fetchNotifications();
    window.addEventListener('notification-updated', handleUpdate);
    return () => {
      clearInterval(interval);
      window.removeEventListener('notification-updated', handleUpdate);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowPopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPopover(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleReadNotification = async (id: number) => {
    try {
      await notificationsApi.markAsRead(id);
      setNotifications(prev => prev.map(n => n.notificationId === id ? { ...n, isRead: true } : n));
      setUnreadNotiCount(prev => Math.max(0, prev - 1));
    } catch { }
  };

  const handleReadAll = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadNotiCount(0);
    } catch { }
  };

  const resolveTargetView = (n: AppNotification, role?: string): string => {
    const linkType = (n.linkType || '').toUpperCase();
    const title = (n.title || '').toLowerCase();
    const body = (n.body || '').toLowerCase();
    const isManager = role === 'Admin' || role === 'HR' || role === 'Director';

    if (linkType === 'FORM' || title.includes('phiếu trình ký') || title.includes('biểu mẫu')) {
      return isManager ? 'admin-forms' : 'ess-forms';
    }
    if (linkType === 'PROJECT' || linkType === 'TASK' || title.includes('dự án') || title.includes('công việc')) {
      return 'admin-work-projects';
    }
    if (linkType === 'SCHEDULE' || title.includes('lịch làm việc')) {
      return isManager ? 'admin-calendar' : 'ess-schedules';
    }
    if (linkType === 'ATTENDANCE' || linkType === 'PUNCH' || title.includes('chấm công cần duyệt') || title.includes('ip chấm công') || title.includes('lượt chấm công')) {
      return isManager ? 'admin-hr-attendance' : 'ess-history';
    }
    if (linkType === 'LEAVE' || title.includes('nghỉ phép') || body.includes('nghỉ phép') || title.includes('đơn xin nghỉ')) {
      return isManager ? 'admin-leave' : 'ess-requests';
    }
    if (linkType === 'REGULARIZATION' || title.includes('giải trình') || body.includes('giải trình')) {
      return isManager ? 'admin-regularization' : 'ess-requests';
    }
    if (linkType === 'REQUEST' || title.includes('đơn từ') || title.includes('đơn cần duyệt') || title.includes('nộp đơn')) {
      return isManager ? 'admin-leave' : 'ess-requests';
    }
    if (linkType === 'TIMESHEET' || linkType === 'DISPUTE' || title.includes('bảng chấm công') || title.includes('kỳ công') || title.includes('khiếu nại')) {
      return isManager ? 'admin-employee-timesheet' : 'ess-history';
    }
    if (linkType === 'DEVICE' || title.includes('thiết bị') || title.includes('mac')) {
      return isManager ? 'admin-hr-attendance' : 'ess-devices';
    }
    if (linkType === 'OPERATOR' || title.includes('vận hành') || title.includes('chốt công')) {
      return isManager ? 'operator' : 'ess-history';
    }
    if (linkType === 'EMPLOYEE' || title.includes('nhân sự') || title.includes('nhân viên')) {
      return isManager ? 'admin-employees' : 'ess-portal';
    }
    if (linkType === 'OFFBOARDING' || title.includes('bàn giao') || title.includes('tiếp nhận')) {
      return isManager ? 'admin-offboarding' : 'ess-offboarding';
    }
    if (linkType === 'CALENDAR' || title.includes('ngày lễ')) {
      return isManager ? 'admin-calendar' : 'ess-calendar';
    }
    return isManager ? 'admin-leave' : 'ess-requests';
  };

  const getTargetLabel = (n: AppNotification): string => {
    const linkType = (n.linkType || '').toUpperCase();
    const title = (n.title || '').toLowerCase();
    const isManager = user?.role === 'Admin' || user?.role === 'HR' || user?.role === 'Director';

    if (linkType === 'FORM' || title.includes('phiếu trình ký') || title.includes('biểu mẫu')) {
      return isManager ? 'Kho Biểu Mẫu & Trình Ký' : 'Biểu Mẫu & In Trình Ký';
    }
    if (linkType === 'PROJECT' || linkType === 'TASK' || title.includes('dự án') || title.includes('công việc')) return 'Dự án & Công việc';
    if (linkType === 'SCHEDULE' || title.includes('lịch làm việc')) return isManager ? 'Lịch làm việc' : 'Đăng ký lịch';
    if (linkType === 'ATTENDANCE' || linkType === 'PUNCH' || title.includes('duyệt cờ') || title.includes('ip chấm công')) return isManager ? 'Duyệt chấm công' : 'Lịch sử chấm công';
    if (linkType === 'LEAVE' || title.includes('nghỉ phép') || title.includes('đơn xin nghỉ')) return 'Quản lý nghỉ phép';
    if (linkType === 'REGULARIZATION' || title.includes('giải trình')) return 'Duyệt giải trình';
    if (linkType === 'REQUEST' || title.includes('đơn')) return 'Quản lý đơn từ';
    if (linkType === 'TIMESHEET' || linkType === 'DISPUTE' || title.includes('bảng chấm công')) return 'Bảng chấm công';
    if (linkType === 'DEVICE' || title.includes('thiết bị') || title.includes('mac')) return 'Duyệt chấm công & Thiết bị';
    if (linkType === 'OFFBOARDING' || title.includes('bàn giao') || title.includes('tiếp nhận')) return 'Bàn giao & Tiếp nhận';
    return isManager ? 'Quản lý nghỉ phép' : 'Đơn từ';
  };

  const handleNotificationClick = (n: AppNotification) => {
    handleReadNotification(n.notificationId);
    setShowPopover(false);

    if (n.companyId && selectedCompany && selectedCompany.id !== n.companyId) {
      const targetComp = companies.find(c => c.id === n.companyId || (n.companyCode && c.code.toLowerCase() === n.companyCode.toLowerCase()));
      if (targetComp) {
        setSelectedCompany(targetComp);
        toast.info(`Đã chuyển sang cơ sở ${targetComp.name} (${targetComp.code})`);
      }
    }
    const target = resolveTargetView(n, user?.role);
    onNavigate(target);
  };

  return (
    <div ref={popoverRef} style={{ position: 'relative' }}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => setShowPopover(prev => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '38px',
          height: '38px',
          borderRadius: '8px',
          border: '1px solid var(--neutral-200)',
          backgroundColor: showPopover || unreadNotiCount > 0 ? '#EFF6FF' : '#FFFFFF',
          color: unreadNotiCount > 0 ? '#0056B3' : 'var(--neutral-600)',
          cursor: 'pointer',
          position: 'relative',
          transition: 'all 0.15s ease'
        }}
        title="Thông báo hệ thống"
      >
        <Bell size={18} />
        {unreadNotiCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              backgroundColor: '#DC2626',
              color: '#FFFFFF',
              borderRadius: '9999px',
              padding: '1px 5px',
              fontSize: '10px',
              fontWeight: 800,
              lineHeight: 1,
              boxShadow: '0 0 0 2px #FFFFFF'
            }}
          >
            {unreadNotiCount > 99 ? '99+' : unreadNotiCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {showPopover && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '360px',
            maxHeight: '440px',
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)',
            border: '1px solid var(--neutral-200)',
            overflow: 'hidden',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '12px 16px',
              backgroundColor: 'var(--neutral-50)',
              borderBottom: '1px solid var(--neutral-200)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--neutral-900)' }}>
                Thông báo ({displayedNotifications.length})
              </span>
              {unreadNotiCount > 0 && (
                <button
                  type="button"
                  onClick={handleReadAll}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#0056B3',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Đọc tất cả
                </button>
              )}
            </div>

            {selectedCompany && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--neutral-600)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={filterCurrentBranch}
                  onChange={(e) => setFilterCurrentBranch(e.target.checked)}
                />
                <span>Chỉ lọc thông báo của cơ sở <strong>{selectedCompany.code}</strong></span>
              </label>
            )}
          </div>

          {/* List items */}
          <div style={{ overflowY: 'auto', maxHeight: '340px' }}>
            {displayedNotifications.length === 0 ? (
              <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--neutral-400)', fontSize: '13px' }}>
                Không có thông báo nào
              </div>
            ) : (
              displayedNotifications.map((n) => (
                <div
                  key={n.notificationId}
                  onClick={() => handleNotificationClick(n)}
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--neutral-100)',
                    backgroundColor: n.isRead ? '#FFFFFF' : '#F0F9FF',
                    cursor: 'pointer',
                    transition: 'background-color 0.15s ease',
                    display: 'flex',
                    gap: '10px'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = n.isRead ? 'var(--neutral-50)' : '#E0F2FE'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = n.isRead ? '#FFFFFF' : '#F0F9FF'}
                >
                  <div style={{ marginTop: '2px' }}>
                    <div
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '9999px',
                        backgroundColor: n.isRead ? 'transparent' : '#0284C7'
                      }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <span style={{ fontSize: '13px', fontWeight: n.isRead ? 600 : 700, color: 'var(--neutral-900)' }}>
                        {n.title}
                      </span>
                      {n.companyCode && (
                        <span style={{ fontSize: '10px', fontWeight: 700, backgroundColor: 'var(--neutral-200)', color: 'var(--neutral-700)', padding: '1px 5px', borderRadius: '4px' }}>
                          {n.companyCode}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--neutral-600)', marginTop: '2px', lineHeight: 1.4 }}>
                      {n.body}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--neutral-400)' }}>
                        {n.timeLocal || ''}
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 600, color: '#0056B3' }}>
                        {getTargetLabel(n)} →
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
