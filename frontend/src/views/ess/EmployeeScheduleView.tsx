import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { schedulesApi } from '../../api/client';
import { CompanyShiftConfig, WorkSchedule } from '../../types';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { formatDateTimeVN } from '../../utils/dateFormat';
import { TableActionButtons } from '../../components/TableActionButtons';
import { Skeleton } from '../../components/ui/DesignPrimitives';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  CheckCircle2,
  Trash2,
  RefreshCw,
  Plus,
  AlertCircle,
  HelpCircle,
  LayoutGrid,
  ListFilter,
  Check,
  X,
  Building2,
  Briefcase,
  Laptop,
  Sparkles,
  Info
} from 'lucide-react';

interface EmployeeScheduleViewProps {
  onBack?: () => void;
}

interface CompanyCalendarDayItem {
  id: number;
  date: string;
  dayType: number;
  halfSession?: string;
  companyOffCode?: string;
  note?: string;
}

export const EmployeeScheduleView: React.FC<EmployeeScheduleViewProps> = ({ onBack }) => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];

  const [currentYear, setCurrentYear] = useState<number>(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(today.getMonth() + 1);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [schedules, setSchedules] = useState<WorkSchedule[]>([]);
  const [companyCalendar, setCompanyCalendar] = useState<CompanyCalendarDayItem[]>([]);
  const [employeeInfo, setEmployeeInfo] = useState<any>(null);
  const [companyShift, setCompanyShift] = useState<CompanyShiftConfig | null>(null);
  const [loading, setLoading] = useState(false);

  // Chế độ chọn nhiều ngày để đăng ký (Batch select)
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [batchShift, setBatchShift] = useState<string>('FULL');
  const [batchStartTime, setBatchStartTime] = useState<string>('08:00');
  const [batchEndTime, setBatchEndTime] = useState<string>('17:00');
  const [batchNote, setBatchNote] = useState<string>('');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // Modal xem / hủy chi tiết ngày đã đăng ký
  const [viewingSchedule, setViewingSchedule] = useState<WorkSchedule | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // Tải dữ liệu lịch tháng
  const fetchMonthSchedules = async () => {
    setLoading(true);
    try {
      const from = new Date(currentYear, currentMonth - 1, 1);
      const to = new Date(currentYear, currentMonth, 0);

      const fromStr = `${from.getFullYear()}-${String(currentMonth).padStart(2, '0')}-01`;
      const toStr = `${to.getFullYear()}-${String(currentMonth).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`;

      const res = await schedulesApi.getMySchedules(fromStr, toStr);
      setSchedules(res.schedules || []);
      setCompanyCalendar(res.companyCalendar || []);
      if (res.employee) setEmployeeInfo(res.employee);
      if (res.companyShift) {
        setCompanyShift(res.companyShift);
        const firstOpt = res.companyShift.availableShifts[0];
        if (firstOpt) {
          setBatchShift(firstOpt.code);
          setBatchStartTime(firstOpt.startTime);
          setBatchEndTime(firstOpt.endTime);
        } else {
          setBatchShift('CUSTOM');
          setBatchStartTime(res.companyShift.shiftStart);
          setBatchEndTime(res.companyShift.shiftEnd);
        }
      }
    } catch (err: any) {
      console.error('Lỗi tải lịch làm việc:', err);
      addToast(err.response?.data?.message || 'Không thể tải lịch làm việc cá nhân.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMonthSchedules();
    setSelectedDates([]);
  }, [currentYear, currentMonth]);

  // Điều hướng tháng
  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear(y => y - 1);
    } else {
      setCurrentMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear(y => y + 1);
    } else {
      setCurrentMonth(m => m + 1);
    }
  };

  const handleGoToday = () => {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth() + 1);
  };

  // Map ngày đã đăng ký theo dateStr (YYYY-MM-DD)
  const schedulesByDate = useMemo(() => {
    const map: Record<string, WorkSchedule> = {};
    schedules.forEach(s => {
      const key = s.workDate.split('T')[0];
      if (s.status === 'REGISTERED') {
        map[key] = s;
      }
    });
    return map;
  }, [schedules]);

  // Map lịch công ty (Lễ, nghỉ tuần, làm nửa ngày)
  const companyCalByDate = useMemo(() => {
    const map: Record<string, CompanyCalendarDayItem> = {};
    companyCalendar.forEach(c => {
      const key = c.date.split('T')[0];
      map[key] = c;
    });
    return map;
  }, [companyCalendar]);

  // Thống kê tháng
  const monthStats = useMemo(() => {
    let fullCount = 0;
    let halfOrCustomCount = 0;
    let totalDays = 0;

    const toMinutes = (hm?: string | null) => {
      if (!hm || !hm.includes(':')) return null;
      const [h, m] = hm.split(':').map(Number);
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
    };
    const compStartMin = toMinutes(companyShift?.shiftStart) ?? 480;
    const compEndMin = toMinutes(companyShift?.shiftEnd) ?? 1020;
    const compSpan = Math.max(60, compEndMin - compStartMin);

    Object.values(schedulesByDate).forEach(s => {
      const d = s.workDate.split('T')[0];
      const [y, m] = d.split('-').map(Number);
      if (y === currentYear && m === currentMonth) {
        if (s.shiftCode === 'FULL') {
          fullCount++;
          totalDays += 1;
        } else if (s.shiftCode === 'MORNING' || s.shiftCode === 'AFTERNOON' || s.shiftCode === 'EVENING') {
          halfOrCustomCount++;
          totalDays += 0.5;
        } else {
          const sMin = toMinutes(s.startTime);
          const eMin = toMinutes(s.endTime);
          if (sMin !== null && eMin !== null && eMin > sMin && (eMin - sMin) >= compSpan * 0.75) {
            fullCount++;
            totalDays += 1;
          } else {
            halfOrCustomCount++;
            totalDays += 0.5;
          }
        }
      }
    });

    return {
      totalRegistered: fullCount + halfOrCustomCount,
      fullCount,
      halfOrCustomCount,
      totalDays
    };
  }, [schedulesByDate, currentYear, currentMonth, companyShift]);

  // Lưới Calendar Grid 7 cột (Thứ Hai -> Chủ Nhật)
  const calendarGrid = useMemo(() => {
    const firstDay = new Date(currentYear, currentMonth - 1, 1);
    const lastDay = new Date(currentYear, currentMonth, 0);
    const totalDays = lastDay.getDate();

    let startDayOfWeek = firstDay.getDay();
    if (startDayOfWeek === 0) startDayOfWeek = 7;

    const leadingEmptyCells = startDayOfWeek - 1;
    const cells: Array<{
      dayNumber: number;
      dateStr: string;
      isPast: boolean;
      isToday: boolean;
      schedule?: WorkSchedule;
      companyDay?: CompanyCalendarDayItem;
    } | null> = [];

    for (let i = 0; i < leadingEmptyCells; i++) {
      cells.push(null);
    }

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isPast = dateStr < todayStr;
      const isToday = dateStr === todayStr;

      cells.push({
        dayNumber: d,
        dateStr,
        isPast,
        isToday,
        schedule: schedulesByDate[dateStr],
        companyDay: companyCalByDate[dateStr]
      });
    }

    return cells;
  }, [currentYear, currentMonth, schedulesByDate, companyCalByDate, todayStr]);

  const currentEmpType = employeeInfo?.employeeType || user?.employeeType || 'STANDARD';
  const isEligibleForSchedule = currentEmpType === 'PARTTIME' || currentEmpType === 'PARTTIME_HOURLY' || currentEmpType === 'REMOTE' || user?.role !== 'Employee';

  // Toggle chọn ngày để đăng ký theo Batch
  const handleToggleSelectDate = (dateStr: string) => {
    if (!isEligibleForSchedule) {
      addToast('Chức năng đăng ký lịch làm việc chỉ mở cho nhân sự Part-time hoặc Remote. Nhân viên Chuẩn (Full-time) làm việc theo ca quy định của công ty.', 'warning');
      return;
    }

    if (dateStr < todayStr) {
      addToast('Không thể chọn ngày đã qua. Quy tắc: Phải đăng ký lịch trước ngày làm việc.', 'warning');
      return;
    }

    setSelectedDates(prev => {
      if (prev.includes(dateStr)) {
        return prev.filter(d => d !== dateStr);
      } else {
        return [...prev, dateStr].sort();
      }
    });
  };

  // Chọn nhanh tất cả các ngày làm việc khả dụng trong tháng
  const handleSelectAllWorkingDays = () => {
    if (!isEligibleForSchedule) {
      addToast('Chức năng đăng ký lịch làm việc chỉ áp dụng cho nhân sự Part-time hoặc Remote.', 'warning');
      return;
    }

    const availableDates = calendarGrid
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .filter(c => !c.isPast && !c.schedule && c.companyDay?.dayType !== 3 && c.companyDay?.dayType !== 4)
      .map(c => c.dateStr);

    if (availableDates.length === 0) {
      addToast('Không còn ngày làm việc nào khả dụng trong tháng để chọn.', 'info');
      return;
    }

    setSelectedDates(availableDates);
  };

  // Xác nhận đăng ký các ngày đã chọn
  const handleConfirmBatchRegister = async () => {
    if (selectedDates.length === 0) {
      addToast('Vui lòng chọn ít nhất một ngày để đăng ký.', 'warning');
      return;
    }

    if (batchStartTime && batchEndTime) {
      if (batchStartTime >= batchEndTime) {
        addToast('Giờ vào làm phải nhỏ hơn giờ tan ca.', 'warning');
        return;
      }
      if (companyShift && (batchStartTime < companyShift.shiftStart || batchEndTime > companyShift.shiftEnd)) {
        addToast(`Khung giờ ca đăng ký (${batchStartTime} - ${batchEndTime}) phải nằm trong giờ làm việc hội sở (${companyShift.shiftStart} - ${companyShift.shiftEnd}).`, 'warning');
        return;
      }
    }

    setSubmittingBatch(true);
    try {
      const res = await schedulesApi.register({
        dates: selectedDates,
        shiftCode: batchShift,
        startTime: batchStartTime || undefined,
        endTime: batchEndTime || undefined,
        note: batchNote.trim() || undefined
      });

      addToast(res.message || `Đã đăng ký thành công ${selectedDates.length} ngày làm việc!`, 'success');
      setSelectedDates([]);
      setBatchNote('');
      fetchMonthSchedules();
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Lỗi khi đăng ký lịch làm việc.', 'error');
    } finally {
      setSubmittingBatch(false);
    }
  };

  // Hủy đăng ký ngày làm việc
  const handleCancelSchedule = async (scheduleId: number, dateStr: string) => {
    if (dateStr < todayStr) {
      addToast('Không thể hủy lịch làm việc của ngày đã qua.', 'warning');
      return;
    }

    const confirmed = window.confirm(`Bạn có chắc chắn muốn hủy lịch làm việc ngày ${dateStr.split('-').reverse().join('/')}?`);
    if (!confirmed) return;

    setCancellingId(scheduleId);
    try {
      const res = await schedulesApi.cancel(scheduleId);
      addToast(res.message || 'Đã hủy lịch làm việc thành công.', 'success');
      setViewingSchedule(null);
      fetchMonthSchedules();
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Không thể hủy lịch làm việc.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const getShiftBadge = (shiftCode: string, startTime?: string | null, endTime?: string | null) => {
    const opt = companyShift?.availableShifts.find(s => s.code === shiftCode);
    const timeText = startTime && endTime
      ? `${startTime}-${endTime}`
      : (opt ? `${opt.startTime}-${opt.endTime}` : '');

    switch (shiftCode) {
      case 'MORNING':
        return {
          label: timeText ? `Ca sáng (${timeText})` : 'Ca sáng',
          color: '#0369A1',
          bg: '#E0F2FE',
          border: '#BAE6FD'
        };
      case 'AFTERNOON':
        return {
          label: timeText ? `Ca chiều (${timeText})` : 'Ca chiều',
          color: '#92400E',
          bg: '#FEF3C7',
          border: '#FDE68A'
        };
      case 'EVENING':
        return {
          label: timeText ? `Ca tối (${timeText})` : 'Ca tối',
          color: '#6D28D9',
          bg: '#EDE9FE',
          border: '#DDD6FE'
        };
      case 'CUSTOM':
        return {
          label: timeText ? `Ca riêng (${timeText})` : 'Ca tự chọn',
          color: '#0F766E',
          bg: '#CCFBF1',
          border: '#99F6E4'
        };
      default: {
        const fullLabel = opt?.label || 'Cả ngày';
        return {
          label: timeText ? `${fullLabel} (${timeText})` : fullLabel,
          color: '#166534',
          bg: '#DCFCE7',
          border: '#BBF7D0'
        };
      }
    }
  };

  return (
    
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1400px', margin: '0 auto', paddingBottom: '80px' }}>
      {/* 1. TOP HEADER CARD */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '14px',
          border: '1px solid #E2E8F0',
          padding: '20px 24px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#EFF6FF',
              color: '#2563EB',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 4px rgba(37,99,235,0.15)'
            }}
          >
            <CalendarIcon size={26} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                Đăng Ký Chỗ Làm & Lịch Làm Việc
              </h1>
              {employeeInfo && (
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '6px',
                    backgroundColor: employeeInfo.employeeType === 'PARTTIME_HOURLY' ? '#F3E8FF' : (employeeInfo.employeeType === 'PARTTIME' ? '#FEF3C7' : (employeeInfo.employeeType === 'REMOTE' ? '#E0F2FE' : '#F1F5F9')),
                    color: employeeInfo.employeeType === 'PARTTIME_HOURLY' ? '#6B21A8' : (employeeInfo.employeeType === 'PARTTIME' ? '#92400E' : (employeeInfo.employeeType === 'REMOTE' ? '#0369A1' : '#475569'))
                  }}
                >
                  {employeeInfo.employeeType === 'PARTTIME_HOURLY' ? 'Part-time (Theo giờ)' : (employeeInfo.employeeType === 'PARTTIME' ? 'Part-time (Theo ngày)' : (employeeInfo.employeeType === 'REMOTE' ? 'Nhân sự Remote' : 'Nhân sự Tiêu chuẩn'))}
                </span>
              )}
            </div>
            <div style={{ fontSize: '13px', color: '#64748B', marginTop: '3px' }}>
              Chọn ngày trực quan trên lịch để đăng ký ca làm, đăng ký chỗ làm việc hoặc hỗ trợ hội sở.
            </div>
          </div>
        </div>

        {/* BỘ ĐIỀU HƯỚNG THÁNG & VIEW SWITCH */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* View mode */}
          <div style={{ display: 'flex', backgroundColor: '#F1F5F9', padding: '3px', borderRadius: '8px' }}>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                backgroundColor: viewMode === 'grid' ? '#FFFFFF' : 'transparent',
                color: viewMode === 'grid' ? '#0F172A' : '#64748B',
                boxShadow: viewMode === 'grid' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              <LayoutGrid size={14} />
              <span>Dạng Lịch</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                backgroundColor: viewMode === 'table' ? '#FFFFFF' : 'transparent',
                color: viewMode === 'table' ? '#0F172A' : '#64748B',
                boxShadow: viewMode === 'table' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              <ListFilter size={14} />
              <span>Dạng Bảng</span>
            </button>
          </div>

          {/* Month selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '2px 4px' }}>
            <button
              type="button"
              onClick={handlePrevMonth}
              style={{ background: 'none', border: 'none', padding: '6px 8px', cursor: 'pointer', color: '#475569', borderRadius: '4px' }}
              title="Tháng trước"
            >
              <ChevronLeft size={16} />
            </button>

            <span style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', minWidth: '125px', textAlign: 'center' }}>
              Tháng {String(currentMonth).padStart(2, '0')} / {currentYear}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              style={{ background: 'none', border: 'none', padding: '6px 8px', cursor: 'pointer', color: '#475569', borderRadius: '4px' }}
              title="Tháng sau"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={handleGoToday}
            style={{
              padding: '7px 12px',
              fontSize: '12.5px',
              fontWeight: 700,
              backgroundColor: '#F8FAFC',
              border: '1px solid #CBD5E1',
              borderRadius: '8px',
              color: '#334155',
              cursor: 'pointer'
            }}
          >
            Hôm nay
          </button>

          <button
            type="button"
            onClick={fetchMonthSchedules}
            disabled={loading}
            style={{
              width: '36px',
              height: '36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#F8FAFC',
              border: '1px solid #CBD5E1',
              borderRadius: '8px',
              color: '#334155',
              cursor: 'pointer'
            }}
            title="Làm mới"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 2. STATS & SUMMARY BANNER */}
      {!isEligibleForSchedule && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '12px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            color: '#92400E'
          }}
        >
          <AlertCircle size={24} color="#D97706" style={{ flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 800, fontSize: '14px' }}>
              Quy chế: Chức năng đăng ký lịch làm việc chỉ áp dụng cho Nhân sự Part-time hoặc Remote
            </div>
            <div style={{ fontSize: '13px', marginTop: '2px', color: '#B45309' }}>
              Bạn đang được thiết lập là <strong>Nhân sự Tiêu chuẩn (Full-time)</strong>, làm việc theo ca quy định chuẩn của công ty. Giao diện này đang hiển thị ở chế độ xem lịch công ty (không hỗ trợ đăng ký lịch tự chọn).
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '14px'
        }}
      >
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', border: '1px solid #E2E8F0', padding: '16px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>Đã đăng ký Tháng {currentMonth}</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0056B3', marginTop: '4px' }}>
            {monthStats.totalRegistered}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}> ngày ({monthStats.totalDays} công)</span>
          </div>
          <div style={{ fontSize: '11px', color: '#16A34A', marginTop: '2px', fontWeight: 600 }}>
            ✓ Đã xác nhận trên hệ thống
          </div>
        </div>

        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', border: '1px solid #E2E8F0', padding: '16px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
            {companyShift ? `Toàn Ca (${companyShift.shiftStart} - ${companyShift.shiftEnd})` : 'Ca Tiêu Chuẩn'}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#16A34A', marginTop: '4px' }}>
            {monthStats.fullCount}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}> ngày</span>
          </div>
          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
            Làm toàn bộ khung giờ hội sở
          </div>
        </div>

        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '12px', border: '1px solid #E2E8F0', padding: '16px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>Ca Theo Buổi / Tự Chọn Giờ</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#D97706', marginTop: '4px' }}>
            {monthStats.halfOrCustomCount}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}> ca</span>
          </div>
          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
            Đăng ký theo buổi hoặc khung giờ riêng
          </div>
        </div>

        <div style={{ backgroundColor: '#EFF6FF', borderRadius: '12px', border: '1px solid #BFDBFE', padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#1E40AF' }}>
            <Info size={15} />
            <span>Quy Chế Đăng Ký Lịch Làm</span>
          </div>
          <div style={{ fontSize: '12px', color: '#1E3A8A', marginTop: '6px', lineHeight: '1.5' }}>
            • Chỉ mở cho nhân viên Part-time hoặc Remote.<br />
            • Bắt buộc đăng ký trước ngày làm việc (không được đăng ký lùi ngày).
          </div>
        </div>
      </div>

      {/* 3. BẢNG ĐIỀU KHIỂN CHỌN NHANH */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          padding: '12px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#475569' }}>
          <span><strong>Hướng dẫn chọn ngày:</strong></span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: '#EFF6FF', border: '1px solid #2563EB', display: 'inline-block' }}></span>
            Đang chọn
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: '#F0FDF4', border: '1px solid #16A34A', display: 'inline-block' }}></span>
            Đã đăng ký
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', display: 'inline-block' }}></span>
            Chưa đăng ký
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {isEligibleForSchedule && (
            <button
              type="button"
              onClick={handleSelectAllWorkingDays}
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: '#F1F5F9',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                color: '#334155',
                cursor: 'pointer'
              }}
            >
              ⚡ Chọn tất cả ngày làm còn lại
            </button>
          )}
          {selectedDates.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedDates([])}
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: '#FEE2E2',
                border: '1px solid #FCA5A5',
                borderRadius: '6px',
                color: '#991B1B',
                cursor: 'pointer'
              }}
            >
              ✕ Bỏ chọn ({selectedDates.length})
            </button>
          )}
        </div>
      </div>

      {/* 4. CHẾ ĐỘ XEM LỊCH (CALENDAR GRID) */}
      {viewMode === 'grid' && (
        <div
          style={{
            backgroundColor: 'var(--color-surface-card)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--color-border-subtle)',
            padding: '16px',
            boxShadow: 'var(--shadow-1)',
            overflowX: 'auto'
          }}
        >
          <div style={{ minWidth: '720px' }}>
          {/* Thứ trong tuần */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px', marginBottom: '8px', textAlign: 'center' }}>
            {['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'].map((dayName, idx) => (
              <div
                key={dayName}
                style={{
                  padding: '10px 4px',
                  fontWeight: 800,
                  fontSize: '13px',
                  color: idx === 6 ? '#DC2626' : (idx === 5 ? '#D97706' : '#334155'),
                  backgroundColor: idx === 6 ? '#FEF2F2' : (idx === 5 ? '#FFFBEB' : '#F8FAFC'),
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0'
                }}
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Ô ngày trong tháng */}
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }} role="status" aria-label={`Đang tải lịch Tháng ${currentMonth}/${currentYear}`}>
              {Array.from({ length: 28 }).map((_, i) => (
                <Skeleton key={i} height={96} />
              ))}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }}>
              {calendarGrid.map((cell, idx) => {
                if (!cell) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      style={{
                        minHeight: '115px',
                        backgroundColor: '#F8FAFC',
                        borderRadius: '10px',
                        border: '1px dashed #E2E8F0',
                        opacity: 0.4
                      }}
                    />
                  );
                }

                const { dayNumber, dateStr, isPast, isToday, schedule, companyDay } = cell;
                const isSelected = selectedDates.includes(dateStr);
                const isHoliday = companyDay && (companyDay.dayType === 4 || companyDay.dayType === 5);
                const isWeeklyOff = companyDay && companyDay.dayType === 3;
                const isHalfWork = companyDay && companyDay.dayType === 2;

                const shiftInfo = schedule ? getShiftBadge(schedule.shiftCode, schedule.startTime, schedule.endTime) : null;

                // Border & Background style
                let cellBg = '#FFFFFF';
                let cellBorder = '1px solid #E2E8F0';

                if (isSelected) {
                  cellBg = '#EFF6FF';
                  cellBorder = '2px solid #2563EB';
                } else if (schedule) {
                  cellBg = '#F0FDF4';
                  cellBorder = '1.5px solid #86EFAC';
                } else if (isPast) {
                  cellBg = '#F8FAFC';
                  cellBorder = '1px solid #E2E8F0';
                } else if (isHoliday) {
                  cellBg = '#FEF2F2';
                  cellBorder = '1px solid #FECACA';
                } else if (isWeeklyOff) {
                  cellBg = '#F8FAFC';
                }

                return (
                  <div
                    key={dateStr}
                    onClick={() => {
                      if (schedule) {
                        setViewingSchedule(schedule);
                      } else if (!isPast) {
                        handleToggleSelectDate(dateStr);
                      }
                    }}
                    style={{
                      minHeight: '115px',
                      backgroundColor: cellBg,
                      border: cellBorder,
                      borderRadius: '10px',
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      position: 'relative',
                      cursor: isPast && !schedule ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: isSelected ? '0 4px 10px rgba(37,99,235,0.15)' : (schedule ? '0 1px 3px rgba(22,163,74,0.1)' : 'none')
                    }}
                    title={
                      isPast
                        ? `Ngày ${dayNumber}/${currentMonth}: Đã qua ngày`
                        : schedule
                          ? `Đã đăng ký ca: ${shiftInfo?.label}. Nhấp để xem chi tiết / hủy`
                          : `Nhấp để chọn đăng ký ngày ${dayNumber}/${currentMonth}`
                    }
                  >
                    {/* Header ngày */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '15px',
                            fontWeight: isToday || isSelected || schedule ? 800 : 700,
                            color: isPast ? '#94A3B8' : (isToday ? '#2563EB' : (schedule ? '#166534' : '#0F172A')),
                            backgroundColor: isToday ? '#DBEAFE' : 'transparent',
                            width: isToday ? '26px' : 'auto',
                            height: isToday ? '26px' : 'auto',
                            borderRadius: '50%',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          {dayNumber}
                        </span>

                        {isToday && (
                          <span style={{ fontSize: '10px', fontWeight: 800, color: '#2563EB', backgroundColor: '#EFF6FF', padding: '1px 5px', borderRadius: '4px' }}>
                            Hôm nay
                          </span>
                        )}
                      </div>

                      {/* Checkbox khi chọn */}
                      {!isPast && !schedule && (
                        <div
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '4px',
                            border: isSelected ? '2px solid #2563EB' : '1.5px solid #CBD5E1',
                            backgroundColor: isSelected ? '#2563EB' : '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#FFFFFF'
                          }}
                        >
                          {isSelected && <Check size={12} strokeWidth={3} />}
                        </div>
                      )}
                    </div>

                    {/* Nội dung trạng thái */}
                    <div style={{ margin: '6px 0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {/* Lịch công ty */}
                      {isHoliday && (
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#DC2626', backgroundColor: '#FEE2E2', padding: '1px 5px', borderRadius: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          🎉 {companyDay.note || 'Nghỉ Lễ'}
                        </div>
                      )}

                      {isHalfWork && !isHoliday && (
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#D97706', backgroundColor: '#FEF3C7', padding: '1px 5px', borderRadius: '4px' }}>
                          0.5 công T7
                        </div>
                      )}

                      {/* ĐÃ ĐĂNG KÝ */}
                      {schedule && shiftInfo && (
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: shiftInfo.color,
                            backgroundColor: shiftInfo.bg,
                            border: `1px solid ${shiftInfo.border}`,
                            padding: '3px 6px',
                            borderRadius: '6px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle2 size={12} />
                            <span>{shiftInfo.label.split(' ')[0]} {shiftInfo.label.split(' ')[1]}</span>
                          </div>
                          {schedule.note && (
                            <div style={{ fontSize: '10px', fontWeight: 500, color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              📍 {schedule.note}
                            </div>
                          )}
                        </div>
                      )}

                      {/* CHƯA ĐĂNG KÝ VÀ LÀ NGÀY TRONG TƯƠNG LAI */}
                      {!schedule && !isPast && !isSelected && (
                        <div style={{ fontSize: '11px', color: '#94A3B8', textAlign: 'center', padding: '4px 0', border: '1px dashed #CBD5E1', borderRadius: '6px' }}>
                          + Bấm để đăng ký
                        </div>
                      )}

                      {/* ĐANG ĐƯỢC CHỌN */}
                      {isSelected && (
                        <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563EB', textAlign: 'center', padding: '4px 0', backgroundColor: '#DBEAFE', borderRadius: '6px' }}>
                          ✓ Đang chọn
                        </div>
                      )}
                    </div>

                    {/* Footer nhỏ */}
                    <div style={{ fontSize: '10px', color: '#94A3B8', textAlign: 'right' }}>
                      {schedule && !isPast && (
                        <span style={{ color: '#0056B3', fontWeight: 600 }}>Chi tiết ➔</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}

      {/* 5. CHẾ ĐỘ XEM BẢNG (TABLE VIEW) */}
      {viewMode === 'table' && (
        <DataTable<WorkSchedule>
          data={schedules}
          emptyMessage="Chưa có lịch làm việc nào được đăng ký trong tháng này."
          rowKey={(s) => s.scheduleId}
          itemLabel="ngày đăng ký"
          defaultPageSize={15}
          toolbar={
            <div style={{ fontWeight: 700, fontSize: '14px', color: '#0F172A' }}>
              Danh sách các ngày đã đăng ký trong Tháng {currentMonth}/{currentYear} ({monthStats.totalRegistered} ngày)
            </div>
          }
          columns={[
            {
              key: 'stt',
              header: 'STT',
              width: 56,
              align: 'center',
              render: (_s, idx) => <span style={{ color: '#94A3B8' }}>{idx + 1}</span>,
            },
            {
              key: 'date',
              header: 'Ngày làm việc',
              width: 145,
              nowrap: true,
              render: (s) => {
                const dStr = s.workDate.split('T')[0];
                return (
                  <span style={{ fontWeight: 700, color: '#0F172A' }}>
                    {dStr.split('-').reverse().join('/')}
                    {dStr === todayStr && (
                      <span style={{ marginLeft: '6px', fontSize: '10px', color: '#2563EB', backgroundColor: '#EFF6FF', padding: '1px 5px', borderRadius: '4px' }}>
                        Hôm nay
                      </span>
                    )}
                  </span>
                );
              },
            },
            {
              key: 'shift',
              header: 'Ca đăng ký',
              width: 170,
              nowrap: true,
              render: (s) => {
                const shift = getShiftBadge(s.shiftCode, s.startTime, s.endTime);
                return (
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: shift.color,
                      backgroundColor: shift.bg,
                      border: `1px solid ${shift.border}`,
                      padding: '2px 8px',
                      borderRadius: '6px',
                    }}
                  >
                    {shift.label}
                  </span>
                );
              },
            },
            {
              key: 'note',
              header: 'Chỗ làm việc / Ghi chú',
              render: (s) =>
                s.note ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#334155' }}>
                    <MapPin size={13} color="#0056B3" />
                    <span>{s.note}</span>
                  </span>
                ) : (
                  <span style={{ color: '#94A3B8' }}>Mặc định hội sở</span>
                ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              width: 130,
              nowrap: true,
              render: (s) => {
                const isPast = s.workDate.split('T')[0] < todayStr;
                return isPast ? (
                  <span style={{ fontSize: '11px', color: '#64748B', backgroundColor: '#F1F5F9', padding: '2px 6px', borderRadius: '4px' }}>
                    Đã hoàn thành
                  </span>
                ) : (
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#16A34A', backgroundColor: '#F0FDF4', padding: '2px 6px', borderRadius: '4px' }}>
                    Sắp diễn ra
                  </span>
                );
              },
            },
            {
              key: 'actions',
              header: 'Thao tác',
              width: 85,
              align: 'right',
              nowrap: true,
              render: (s) => {
                const dStr = s.workDate.split('T')[0];
                const isPast = dStr < todayStr;
                return (
                  <TableActionButtons
                    onDelete={!isPast ? () => handleCancelSchedule(s.scheduleId, dStr) : undefined}
                    deleteDisabled={cancellingId === s.scheduleId}
                    deleteTitle="Hủy lịch làm việc này"
                  />
                );
              },
            },
          ] as DataTableColumn<WorkSchedule>[]}
        />
      )}

      {/* 6. FLOATING BATCH REGISTRATION BAR KHI CÓ NGÀY ĐƯỢC CHỌN */}
      {selectedDates.length > 0 && isEligibleForSchedule && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '92%',
            maxWidth: '900px',
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            borderRadius: '16px',
            padding: '16px 24px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3), 0 8px 10px -6px rgba(0,0,0,0.3)',
            zIndex: 999,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #334155', paddingBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '13px'
                }}
              >
                {selectedDates.length}
              </span>
              <span style={{ fontWeight: 800, fontSize: '15px' }}>
                Đang chọn {selectedDates.length} ngày làm việc trong Tháng {currentMonth}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSelectedDates([])}
              style={{
                background: 'none',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '13px'
              }}
            >
              <X size={16} /> Bỏ chọn
            </button>
          </div>

          {/* Form chọn Ca & Giờ làm & Chỗ làm */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', alignItems: 'end' }}>
            {/* Chọn ca */}
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
                Ca làm việc {companyShift ? `(${companyShift.shiftStart} - ${companyShift.shiftEnd})` : ''}
              </label>
              <select
                value={batchShift}
                onChange={e => {
                  const code = e.target.value;
                  setBatchShift(code);
                  const found = companyShift?.availableShifts.find(s => s.code === code);
                  if (found) {
                    setBatchStartTime(found.startTime);
                    setBatchEndTime(found.endTime);
                  }
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  backgroundColor: '#1E293B',
                  border: '1px solid #475569',
                  borderRadius: '8px',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700
                }}
              >
                {(companyShift?.availableShifts || []).map(opt => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} ({opt.startTime} - {opt.endTime})
                  </option>
                ))}
                <option value="CUSTOM">Tự chọn giờ vào / tan ca...</option>
              </select>
            </div>

            {/* Giờ vào / Giờ tan ca */}
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
                Thời gian ca (Vào – Ra)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="time"
                  value={batchStartTime}
                  min={companyShift?.shiftStart}
                  max={companyShift?.shiftEnd}
                  onChange={e => {
                    const nextStart = e.target.value;
                    setBatchStartTime(nextStart);
                    const matched = companyShift?.availableShifts.find(s => s.startTime === nextStart && s.endTime === batchEndTime);
                    setBatchShift(matched ? matched.code : 'CUSTOM');
                  }}
                  style={{
                    flex: 1,
                    minWidth: '92px',
                    padding: '7px 8px',
                    backgroundColor: '#1E293B',
                    border: '1px solid #475569',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '13px',
                    fontWeight: 700
                  }}
                />
                <span style={{ color: '#94A3B8', fontWeight: 700 }}>–</span>
                <input
                  type="time"
                  value={batchEndTime}
                  min={companyShift?.shiftStart}
                  max={companyShift?.shiftEnd}
                  onChange={e => {
                    const nextEnd = e.target.value;
                    setBatchEndTime(nextEnd);
                    const matched = companyShift?.availableShifts.find(s => s.startTime === batchStartTime && s.endTime === nextEnd);
                    setBatchShift(matched ? matched.code : 'CUSTOM');
                  }}
                  style={{
                    flex: 1,
                    minWidth: '92px',
                    padding: '7px 8px',
                    backgroundColor: '#1E293B',
                    border: '1px solid #475569',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '13px',
                    fontWeight: 700
                  }}
                />
              </div>
            </div>

            {/* Chỗ làm / Ghi chú */}
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
                Chỗ làm việc / Ghi chú
              </label>
              <input
                type="text"
                placeholder="VD: Văn phòng Hội sở, Chi nhánh Tân Bình..."
                value={batchNote}
                onChange={e => setBatchNote(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  backgroundColor: '#1E293B',
                  border: '1px solid #475569',
                  borderRadius: '8px',
                  color: '#FFFFFF',
                  fontSize: '13px'
                }}
              />
            </div>

            {/* Nút hành động */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={handleConfirmBatchRegister}
                disabled={submittingBatch}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  backgroundColor: '#16A34A',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: 800,
                  fontSize: '14px',
                  cursor: submittingBatch ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {submittingBatch ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} strokeWidth={3} />
                    <span>Xác nhận đăng ký {selectedDates.length} ngày</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Gợi ý tag nhanh */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '11px', color: '#94A3B8' }}>
            <span>Gợi ý chỗ làm nhanh:</span>
            {['Văn phòng Hội sở', 'Chi nhánh', 'Làm việc từ xa (Remote)', 'Dạy lớp Part-time'].map(tag => (
              <button
                key={tag}
                type="button"
                onClick={() => setBatchNote(tag)}
                style={{
                  background: '#1E293B',
                  border: '1px solid #334155',
                  color: '#CBD5E1',
                  borderRadius: '4px',
                  padding: '2px 8px',
                  fontSize: '11px',
                  cursor: 'pointer'
                }}
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 7. MODAL XEM CHI TIẾT / HỦY NGÀY ĐÃ ĐĂNG KÝ */}
      {viewingSchedule && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px'
          }}
          onClick={() => setViewingSchedule(null)}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '450px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
              position: 'relative'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={20} color="#16A34A" />
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                  Chi Tiết Lịch Làm Việc
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingSchedule(null)}
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', backgroundColor: '#F8FAFC', borderRadius: '8px' }}>
                <span style={{ color: '#64748B' }}>Ngày làm việc:</span>
                <span style={{ fontWeight: 800, color: '#0F172A' }}>
                  {viewingSchedule.workDate.split('T')[0].split('-').reverse().join('/')}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', backgroundColor: '#F8FAFC', borderRadius: '8px' }}>
                <span style={{ color: '#64748B' }}>Ca đăng ký:</span>
                <span style={{ fontWeight: 700, color: '#16A34A' }}>
                  {getShiftBadge(viewingSchedule.shiftCode, viewingSchedule.startTime, viewingSchedule.endTime).label}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', backgroundColor: '#F8FAFC', borderRadius: '8px' }}>
                <span style={{ color: '#64748B' }}>Chỗ làm / Ghi chú:</span>
                <span style={{ fontWeight: 600, color: '#0F172A' }}>
                  {viewingSchedule.note || 'Mặc định hội sở'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', backgroundColor: '#F8FAFC', borderRadius: '8px' }}>
                <span style={{ color: '#64748B' }}>Thời gian đăng ký:</span>
                <span style={{ color: '#475569' }}>
                  {formatDateTimeVN(viewingSchedule.registeredAtUtc)}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setViewingSchedule(null)}
                style={{
                  flex: 1,
                  padding: '10px',
                  backgroundColor: '#F1F5F9',
                  color: '#475569',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                Đóng
              </button>

              {viewingSchedule.workDate.split('T')[0] >= todayStr && (
                <button
                  type="button"
                  onClick={() => handleCancelSchedule(viewingSchedule.scheduleId, viewingSchedule.workDate.split('T')[0])}
                  disabled={cancellingId === viewingSchedule.scheduleId}
                  style={{
                    flex: 1,
                    padding: '10px',
                    backgroundColor: '#FEF2F2',
                    color: '#DC2626',
                    border: '1px solid #FECACA',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: cancellingId === viewingSchedule.scheduleId ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <Trash2 size={15} />
                  <span>{cancellingId === viewingSchedule.scheduleId ? 'Đang hủy...' : 'Hủy lịch ngày này'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
