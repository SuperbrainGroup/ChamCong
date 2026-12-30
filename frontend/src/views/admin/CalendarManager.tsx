import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CalendarDay, AttendanceCode } from '../../types';
import { api } from '../../api/client';
import { DateInput } from '../../components/DateInput';
import { formatDateVN } from '../../utils/dateFormat';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { EmptyState, Skeleton, TabsSwitcher } from '../../components/ui/DesignPrimitives';
import { PartTimeRemoteCalendarTab } from '../../components/calendar/PartTimeRemoteCalendarTab';
import {
  Calendar as CalendarIcon,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  CalendarPlus,
  HelpCircle,
  X,
  LayoutGrid,
  ListFilter,
  CheckCircle2,
  Clock,
  Users
} from 'lucide-react';

interface CalendarManagerProps {
  onBack?: () => void;
  readOnlyCompanyOnly?: boolean;
}

const DAY_TYPES = [
  { value: 1, label: 'Làm cả ngày (Work)', badgeClass: 'badge-success', desc: 'Ngày làm việc bình thường theo ca quy định (1.0 công)' },
  { value: 2, label: 'Làm nửa ngày (HalfWork)', badgeClass: 'badge-warning', desc: 'Thường áp dụng cho Thứ Bảy buổi sáng (0.5 công)' },
  { value: 3, label: 'Nghỉ tuần (WeeklyOff)', badgeClass: 'badge-neutral', desc: 'Ngày nghỉ cuối tuần (Chủ Nhật hoặc Thứ Hai)' },
  { value: 4, label: 'Nghỉ Lễ (Holiday)', badgeClass: 'badge-danger', desc: 'Hưởng 100% lương lễ theo Luật LĐ (Mã L - 1.0 công)' },
  { value: 6, label: 'Nghỉ công ty (CompanyOff)', badgeClass: 'badge-primary', desc: 'Du lịch, teambuilding, nghỉ đột xuất' }
];

export const CalendarManager: React.FC<CalendarManagerProps> = ({ onBack, readOnlyCompanyOnly = false }) => {
  const { selectedCompany, user } = useAuth();
  const toast = useToast();
  const normalizedRole = user?.role?.toUpperCase() || '';
  const isAttendanceOperator = ['ADMIN', 'HR', 'OPERATOR'].includes(normalizedRole);
  const canManageCalendar = !readOnlyCompanyOnly && isAttendanceOperator;
  const canViewPartTimeTab = !readOnlyCompanyOnly && ['ADMIN', 'HR', 'OPERATOR', 'DIRECTOR'].includes(normalizedRole);
  const targetCompanyId = selectedCompany?.id || user?.companyId || user?.assignedCompanyIds?.[0] || null;
  const today = new Date();
  const [currentYear, setCurrentYear] = useState<number>(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(today.getMonth() + 1);
  const [activeTab, setActiveTab] = useState<'company-calendar' | 'parttime-remote'>(() => {
    if (!canViewPartTimeTab) return 'company-calendar';
    const preselect = sessionStorage.getItem('spb_calendar_tab');
    if (preselect === 'parttime-remote') {
      sessionStorage.removeItem('spb_calendar_tab');
      return 'parttime-remote';
    }
    return 'company-calendar';
  });
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [codes, setCodes] = useState<AttendanceCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Edit / Add Holiday Modal
  const [editingDay, setEditingDay] = useState<CalendarDay | null>(null);
  const [showAddHolidayModal, setShowAddHolidayModal] = useState(false);
  const [editDateStr, setEditDateStr] = useState('');
  const [editDayType, setEditDayType] = useState<number>(4); // Default to Holiday when adding
  const [editHalfSession, setEditHalfSession] = useState<'AM' | 'PM'>('AM');
  const [editShiftStart, setEditShiftStart] = useState('');
  const [editShiftEnd, setEditShiftEnd] = useState('');
  const [editCompanyOffCode, setEditCompanyOffCode] = useState('L');
  const [editNote, setEditNote] = useState('');
  const [savingDay, setSavingDay] = useState(false);

  // Batch Generate Modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchYear, setBatchYear] = useState<number>(today.getFullYear());
  const [workScheduleType, setWorkScheduleType] = useState<string>('STANDARD_T2_T6_T7_HALF');
  const [mondayPolicy, setMondayPolicy] = useState<string>('FULL');
  const [tuesdayPolicy, setTuesdayPolicy] = useState<string>('FULL');
  const [wednesdayPolicy, setWednesdayPolicy] = useState<string>('FULL');
  const [thursdayPolicy, setThursdayPolicy] = useState<string>('FULL');
  const [fridayPolicy, setFridayPolicy] = useState<string>('FULL');
  const [saturdayPolicy, setSaturdayPolicy] = useState<string>('HALF');
  const [sundayPolicy, setSundayPolicy] = useState<string>('OFF');
  const [overwriteExisting, setOverwriteExisting] = useState<boolean>(true);
  const [generating, setGenerating] = useState(false);

  // Fetch codes for CompanyOff dropdown (chỉ dùng cho HR/Admin khi chỉnh sửa lịch)
  useEffect(() => {
    if (!canManageCalendar || !targetCompanyId) return;
    api.get<AttendanceCode[]>(`/companies/${targetCompanyId}/codes`)
      .then(res => setCodes(res.data))
      .catch(console.error);
  }, [canManageCalendar, targetCompanyId]);

  const getCodeTotalPaid = (c: AttendanceCode): number => {
    return Number(c.workValue || 0) + Number(c.holidayValue || 0) + Number(c.annualLeaveValue || 0) + Number(c.paidLeaveValue || 0);
  };

  const fetchCalendar = async () => {
    if (!targetCompanyId) return;
    setLoading(true);
    setMessage(null);
    try {
      const from = new Date(currentYear, currentMonth - 1, 1);
      const to = new Date(currentYear, currentMonth, 0);
      const fromStr = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-01`;
      const toStr = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`;

      const res = await api.get<CalendarDay[]>(`/companies/${targetCompanyId}/calendar?from=${fromStr}&to=${toStr}`);
      setDays(res.data);
    } catch (err: any) {
      console.error(err);
      setMessage({ text: err.response?.data?.message || 'Không thể tải lịch làm việc.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalendar();
  }, [targetCompanyId, currentYear, currentMonth]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear(currentYear - 1);
    } else {
      setCurrentMonth(currentMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear(currentYear + 1);
    } else {
      setCurrentMonth(currentMonth + 1);
    }
  };

  const handleOpenEdit = (d: CalendarDay) => {
    setEditingDay(d);
    setEditDateStr(d.date.substring(0, 10));
    setEditDayType(d.dayType);
    setEditHalfSession((d.halfSession as 'AM' | 'PM') || 'AM');
    setEditShiftStart(d.shiftStartText || '');
    setEditShiftEnd(d.shiftEndText || '');
    setEditCompanyOffCode(d.companyOffCode || 'L');
    setEditNote(d.note || '');
  };

  const handleOpenAddHoliday = () => {
    const defaultDate = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;
    setEditingDay(null);
    setEditDateStr(defaultDate);
    setEditDayType(4); // Holiday
    setEditHalfSession('AM');
    setEditShiftStart('');
    setEditShiftEnd('');
    setEditCompanyOffCode('L');
    setEditNote('');
    setShowAddHolidayModal(true);
  };

  const handleApplyHolidayPreset = (dateIso: string, holidayName: string) => {
    setEditDateStr(dateIso);
    setEditDayType(4);
    setEditNote(holidayName);
  };

  const handleSaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany || !editDateStr) return;
    setSavingDay(true);
    setMessage(null);

    try {
      await api.post(`/companies/${selectedCompany.id}/calendar/save-day`, {
        date: editDateStr,
        dayType: editDayType,
        halfSession: editDayType === 2 ? editHalfSession : null,
        shiftStartTime: editShiftStart.trim() || null,
        shiftEndTime: editShiftEnd.trim() || null,
        companyOffCode: editDayType === 6 ? (editCompanyOffCode.trim().toUpperCase() || 'CT') : null,
        note: editNote.trim() || null
      });

      const savedDate = new Date(editDateStr);
      const succMsg = `Đã lưu thiết lập cho ngày ${formatDateVN(savedDate)} thành công!`;
      setMessage({ text: succMsg, type: 'success' });
      toast.success(succMsg);
      setEditingDay(null);
      setShowAddHolidayModal(false);

      if (savedDate.getFullYear() !== currentYear || savedDate.getMonth() + 1 !== currentMonth) {
        setCurrentYear(savedDate.getFullYear());
        setCurrentMonth(savedDate.getMonth() + 1);
      } else {
        fetchCalendar();
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Không thể lưu ngày.';
      setMessage({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    } finally {
      setSavingDay(false);
    }
  };

  const handleBatchGenerate = async () => {
    if (!selectedCompany) return;
    setGenerating(true);
    setMessage(null);
    try {
      const res = await api.post(`/companies/${selectedCompany.id}/calendar/batch-generate`, {
        year: batchYear,
        workScheduleType,
        mondayPolicy,
        tuesdayPolicy,
        wednesdayPolicy,
        thursdayPolicy,
        fridayPolicy,
        saturdayPolicy,
        sundayPolicy,
        overwriteExisting
      });
      const succMsg = res.data.message || 'Khởi tạo thành công!';
      setMessage({ text: succMsg, type: 'success' });
      toast.success(succMsg);
      setShowBatchModal(false);
      setCurrentYear(batchYear);
      fetchCalendar();
    } catch (err: any) {
      const errMsg = err.response?.data?.message || 'Lỗi khi khởi tạo lịch.';
      setMessage({ text: errMsg, type: 'error' });
      toast.error(errMsg);
    } finally {
      setGenerating(false);
    }
  };

  const getDayTypeName = (type: number) => {
    const item = DAY_TYPES.find(t => t.value === type);
    return item ? item.label : 'Khác';
  };

  const getDayTypeBadge = (type: number) => {
    const item = DAY_TYPES.find(t => t.value === type);
    return item?.badgeClass || 'badge-neutral';
  };

  // Helper map days by date string (YYYY-MM-DD)
  const daysByDate = React.useMemo(() => {
    const map: Record<string, CalendarDay> = {};
    days.forEach(d => {
      const key = d.date.substring(0, 10);
      map[key] = d;
    });
    return map;
  }, [days]);

  // Generate calendar grid cells (Monday to Sunday)
  const calendarGrid = React.useMemo(() => {
    const firstDay = new Date(currentYear, currentMonth - 1, 1);
    const lastDay = new Date(currentYear, currentMonth, 0);
    const totalDays = lastDay.getDate();

    // Monday is 1, Sunday is 7 (getDay(): Sunday is 0, so convert 0 -> 7)
    let startDayOfWeek = firstDay.getDay();
    if (startDayOfWeek === 0) startDayOfWeek = 7; // Monday = 1 ... Sunday = 7

    const leadingEmptyCells = startDayOfWeek - 1; // Number of blank cells before day 1

    const cells: Array<{ dayNumber: number; dateStr: string; day?: CalendarDay } | null> = [];
    for (let i = 0; i < leadingEmptyCells; i++) {
      cells.push(null);
    }

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        dayNumber: d,
        dateStr,
        day: daysByDate[dateStr]
      });
    }

    return cells;
  }, [currentYear, currentMonth, daysByDate]);

  if (!targetCompanyId) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--neutral-500)' }}>
        Chưa xác định Hội sở làm việc để hiển thị lịch làm việc và ngày lễ.
      </div>
    );
  }

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Header */}
      <PageHeader
        className="admin-page-header"
        icon={CalendarIcon}
        title={canManageCalendar ? 'Quản Lý Lịch Làm Việc & Nghỉ Lễ' : 'Lịch Làm Việc & Nghỉ Lễ Của Hội Sở'}
        subtitle={
          canManageCalendar
            ? 'Cấu hình mô hình làm việc chuẩn, ngày lễ và theo dõi lịch đăng ký của nhân sự Part-time / Remote'
            : `Tra cứu lịch làm việc chuẩn, ngày làm nửa buổi và lịch nghỉ lễ của ${selectedCompany?.name || 'hội sở'}`
        }
        actions={
          (!canViewPartTimeTab || activeTab === 'company-calendar') ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {readOnlyCompanyOnly && onBack && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onBack}
                style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}
              >
                <ChevronLeft size={14} />
                <span>Quay lại</span>
              </button>
            )}
            {/* View Mode Switcher */}
            <div style={{ display: 'flex', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: '8px', marginRight: '6px' }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 10px', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}
                onClick={() => setViewMode('grid')}
              >
                <LayoutGrid size={14} />
                <span>Dạng Lịch</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 10px', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}
                onClick={() => setViewMode('table')}
              >
                <ListFilter size={14} />
                <span>Dạng Bảng</span>
              </button>
            </div>

            {canManageCalendar && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleOpenAddHoliday}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <CalendarPlus size={15} />
                  <span>Thiết lập Ngày Nghỉ Lễ</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setBatchYear(currentYear);
                    setShowBatchModal(true);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Sparkles size={15} color="#d97706" />
                  <span>Khởi tạo lịch năm tự động</span>
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={fetchCalendar}
              disabled={loading}
              title="Làm mới dữ liệu"
              style={{ width: '32px', height: '32px', padding: 0 }}
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
          ) : undefined
        }
      />

      {canViewPartTimeTab && (
        <TabsSwitcher<'company-calendar' | 'parttime-remote'>
          ariaLabel="Chuyển đổi phân mục lịch làm việc"
          activeId={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'company-calendar', label: 'Lịch Công Chuẩn & Nghỉ Lễ', icon: CalendarIcon },
            { id: 'parttime-remote', label: 'Lịch Nhân Sự Part-time & Remote', icon: Users },
          ]}
        />
      )}

      {canViewPartTimeTab && activeTab === 'parttime-remote' && selectedCompany ? (
        <PartTimeRemoteCalendarTab companyId={selectedCompany.id} companyName={selectedCompany.name} />
      ) : (
        <>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            backgroundColor: message.type === 'success' ? '#f0fdf4' : '#fef2f2',
            color: message.type === 'success' ? '#166534' : '#991b1b',
            border: `1px solid ${message.type === 'success' ? '#bbf7d0' : '#fecaca'}`
          }}
        >
          {message.text}
        </div>
      )}

      {/* Month Navigator Bar */}
      <div className="card">
        <div
          className="card-body"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 20px',
            flexWrap: 'wrap',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button className="btn btn-secondary btn-sm" onClick={handlePrevMonth} title="Tháng trước" style={{ width: '32px', height: '32px', padding: 0 }}>
              <ChevronLeft size={16} />
            </button>
            <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', minWidth: '150px', textAlign: 'center' }}>
              Tháng {currentMonth} / {currentYear}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={handleNextMonth} title="Tháng sau" style={{ width: '32px', height: '32px', padding: 0 }}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: '#64748b' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span className="badge badge-danger" style={{ fontSize: '11px' }}>Nghỉ Lễ</span>
              <span>1.0 công (Mã L)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span className="badge badge-warning" style={{ fontSize: '11px' }}>Nửa ngày</span>
              <span>0.5 công</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span className="badge badge-neutral" style={{ fontSize: '11px' }}>Nghỉ tuần</span>
              <span>Chủ nhật / T7 / T2</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span className="badge badge-success" style={{ fontSize: '11px' }}>Làm cả ngày</span>
              <span>1.0 công</span>
            </div>
          </div>
        </div>
      </div>

      {/* VIEW 1: DẠNG LỊCH THÁNG (CALENDAR GRID VIEW) */}
      {viewMode === 'grid' && (
        <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
          <div style={{ minWidth: '720px' }}>
          {/* Header 7 thứ trong tuần */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px', marginBottom: '8px', textAlign: 'center' }}>
            {['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'].map((dayName, idx) => (
              <div
                key={dayName}
                style={{
                  padding: '8px 4px',
                  fontWeight: 800,
                  fontSize: '13px',
                  color: idx === 6 ? '#dc2626' : (idx === 5 ? '#d97706' : '#334155'),
                  backgroundColor: '#f8fafc',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0'
                }}
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Grid Cells */}
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }} role="status" aria-label={`Đang tải lịch tháng ${currentMonth}/${currentYear}`}>
              {Array.from({ length: 28 }).map((_, i) => (
                <Skeleton key={i} height={88} />
              ))}
            </div>
          ) : days.length === 0 ? (
            <EmptyState
              icon={CalendarIcon}
              title={`Chưa có lịch làm việc tháng ${currentMonth}/${currentYear}`}
              description={
                canManageCalendar
                  ? 'Nhấn "Khởi tạo lịch năm tự động" ở thanh tiêu đề để tạo nhanh theo mô hình của hội sở bạn.'
                  : 'Hội sở chưa thiết lập lịch làm việc cho tháng này. Vui lòng liên hệ HCNS.'
              }
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }}>
              {calendarGrid.map((cell, idx) => {
                if (!cell) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      style={{
                        minHeight: '105px',
                        backgroundColor: '#f8fafc',
                        borderRadius: '8px',
                        border: '1px dashed #e2e8f0',
                        opacity: 0.5
                      }}
                    />
                  );
                }

                const d = cell.day;
                const isHoliday = d && (d.dayType === 4 || d.dayType === 5);
                const isCompanyOff = d && d.dayType === 6;
                const isHalfWork = d && d.dayType === 2;
                const isWeeklyOff = d && d.dayType === 3;

                let cellBg = '#ffffff';
                let borderColor = '#e2e8f0';
                if (isHoliday) {
                  cellBg = '#fff1f2';
                  borderColor = '#fecdd3';
                } else if (isCompanyOff) {
                  cellBg = '#eff6ff';
                  borderColor = '#bfdbfe';
                } else if (isHalfWork) {
                  cellBg = '#fffbeb';
                  borderColor = '#fde68a';
                } else if (isWeeklyOff) {
                  cellBg = '#f8fafc';
                  borderColor = '#e2e8f0';
                }

                return (
                  <div
                    key={cell.dateStr}
                    onClick={
                      canManageCalendar
                        ? () => {
                            if (d) handleOpenEdit(d);
                            else {
                              setEditingDay(null);
                              setEditDateStr(cell.dateStr);
                              setEditDayType(1);
                              setShowAddHolidayModal(true);
                            }
                          }
                        : undefined
                    }
                    style={{
                      minHeight: '105px',
                      backgroundColor: cellBg,
                      border: `1px solid ${borderColor}`,
                      borderRadius: '8px',
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      cursor: canManageCalendar ? 'pointer' : 'default',
                      transition: 'all 0.15s ease',
                      boxShadow: isHoliday ? '0 1px 3px rgba(225,29,72,0.1)' : 'none'
                    }}
                    onMouseEnter={canManageCalendar ? (e) => (e.currentTarget.style.transform = 'translateY(-2px)') : undefined}
                    onMouseLeave={canManageCalendar ? (e) => (e.currentTarget.style.transform = 'translateY(0)') : undefined}
                    title={canManageCalendar ? 'Nhấn để xem hoặc hiệu chỉnh chế độ ngày này' : d?.note || undefined}
                  >
                    <div>
                      {/* Top: Day number & Badge */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span
                          style={{
                            fontSize: '15px',
                            fontWeight: 800,
                            color: isHoliday ? '#e11d48' : '#0f172a'
                          }}
                        >
                          {cell.dayNumber}
                        </span>

                        {d && (
                          <span className={`badge ${getDayTypeBadge(d.dayType)}`} style={{ fontSize: '10px', padding: '2px 6px' }}>
                            {isHoliday ? 'Nghỉ Lễ' : (isHalfWork ? 'Nửa ngày' : (isWeeklyOff ? 'Nghỉ tuần' : (isCompanyOff ? 'Nghỉ C.Ty' : 'Làm cả ngày')))}
                          </span>
                        )}
                      </div>

                      {/* Middle: Shift Time or Code */}
                      {d && (
                        <div style={{ marginTop: '4px', fontSize: '11px', color: '#64748b' }}>
                          {isHoliday ? (
                            <span style={{ fontWeight: 700, color: '#e11d48' }}>Mã L (1.0 công)</span>
                          ) : isCompanyOff ? (
                            (() => {
                              const found = codes.find(c => c.code === d.companyOffCode);
                              const paid = d.companyOffPaidValue ?? (found ? getCodeTotalPaid(found) : 1.0);
                              return (
                                <span style={{ fontWeight: 700, color: '#2563eb' }}>
                                  Mã {d.companyOffCode || 'CT'} ({Number(paid).toFixed(1)} công)
                                </span>
                              );
                            })()
                          ) : isHalfWork ? (
                            <span style={{ fontWeight: 600, color: '#d97706' }}>
                              {d.halfSession === 'PM' ? 'Chiều (0.5 công)' : 'Sáng (0.5 công)'}
                            </span>
                          ) : isWeeklyOff ? (
                            <span style={{ color: '#94a3b8' }}>Nghỉ tuần</span>
                          ) : (
                            <span style={{ color: '#16a34a', fontWeight: 600 }}>Cả ngày (1.0)</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom: Note / Title */}
                    {d && d.note && (
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: isHoliday ? 700 : 500,
                          color: isHoliday ? '#be123c' : '#475569',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          marginTop: '4px'
                        }}
                        title={d.note}
                      >
                        {d.note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}

      {/* VIEW 2: DẠNG BẢNG CHI TIẾT (TABLE VIEW) */}
      {viewMode === 'table' && (
        <DataTable<CalendarDay>
          data={days}
          loading={loading}
          loadingText={`Đang tải lịch làm việc tháng ${currentMonth}/${currentYear}...`}
          emptyMessage={`Chưa có lịch cho tháng ${currentMonth}/${currentYear}.`}
          emptySubMessage={canManageCalendar ? 'Nhấn "Khởi tạo lịch năm tự động" ở trên để tạo nhanh.' : undefined}
          rowKey={(d) => d.id}
          defaultPageSize={15}
          itemLabel="ngày"
          onRowClick={canManageCalendar ? (d) => handleOpenEdit(d) : undefined}
          columns={[
            {
              key: 'date',
              header: 'Ngày',
              width: 120,
              nowrap: true,
              render: (d) => {
                const dateObj = new Date(d.date);
                const isHoliday = d.dayType === 4 || d.dayType === 5;
                return (
                  <span style={{ fontWeight: 700, color: isHoliday ? '#e11d48' : '#0f172a' }}>
                    {formatDateVN(dateObj)}
                  </span>
                );
              },
            },
            {
              key: 'dow',
              header: 'Thứ',
              width: 110,
              nowrap: true,
              render: (d) => {
                const dateObj = new Date(d.date);
                const dayOfWeek = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][dateObj.getDay()];
                const isSunday = dateObj.getDay() === 0;
                const isSaturday = dateObj.getDay() === 6;
                const isHoliday = d.dayType === 4 || d.dayType === 5;
                return (
                  <span style={{ fontWeight: 600, color: isHoliday ? '#e11d48' : isSunday ? '#dc2626' : isSaturday ? '#d97706' : '#334155' }}>
                    {dayOfWeek}
                  </span>
                );
              },
            },
            {
              key: 'dayType',
              header: 'Chế độ làm việc',
              width: 190,
              nowrap: true,
              render: (d) => (
                <span className={`badge ${getDayTypeBadge(d.dayType)}`} style={{ fontWeight: 700 }}>
                  {getDayTypeName(d.dayType)}
                </span>
              ),
            },
            {
              key: 'session',
              header: 'Buổi làm',
              width: 115,
              nowrap: true,
              render: (d) => (
                <span style={{ color: '#475569' }}>
                  {d.dayType === 2 ? (d.halfSession === 'PM' ? 'Chiều (0.5)' : 'Sáng (0.5)') : d.dayType === 1 ? 'Cả ngày (1.0)' : '-'}
                </span>
              ),
            },
            {
              key: 'shift',
              header: 'Khung giờ ca',
              width: 150,
              nowrap: true,
              render: (d) => (
                <span style={{ fontSize: '12px', fontFamily: 'monospace' }}>
                  {d.shiftStartText && d.shiftEndText
                    ? `${d.shiftStartText} - ${d.shiftEndText}`
                    : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>Theo khối NV</span>}
                </span>
              ),
            },
            {
              key: 'code',
              header: 'Mã công quy đổi',
              width: 135,
              nowrap: true,
              render: (d) => {
                const isHoliday = d.dayType === 4 || d.dayType === 5;
                const isCompanyOff = d.dayType === 6;
                if (isHoliday) {
                  return <span className="badge badge-danger" style={{ fontWeight: 800 }}>L (Lễ 1.0 công)</span>;
                }
                if (isCompanyOff) {
                  const found = codes.find((c) => c.code === d.companyOffCode);
                  const paid = d.companyOffPaidValue ?? (found ? getCodeTotalPaid(found) : 1.0);
                  return (
                    <span className="badge badge-primary" style={{ fontWeight: 800 }}>
                      {d.companyOffCode || 'CT'} ({Number(paid).toFixed(1)} công)
                    </span>
                  );
                }
                return <span style={{ color: '#94a3b8' }}>-</span>;
              },
            },
            {
              key: 'note',
              header: 'Ghi chú',
              render: (d) => {
                const isHoliday = d.dayType === 4 || d.dayType === 5;
                return (
                  <span style={{ color: isHoliday ? '#be123c' : '#475569', fontWeight: isHoliday ? 600 : 400 }}>
                    {d.note || '-'}
                  </span>
                );
              },
            },
            ...(canManageCalendar
              ? [
                  {
                    key: 'actions',
                    header: 'Thao tác',
                    width: 80,
                    align: 'right' as const,
                    nowrap: true,
                    render: (d: CalendarDay) => (
                      <TableActionButtons
                        onEdit={() => handleOpenEdit(d)}
                        editTitle="Hiệu chỉnh ngày này"
                      />
                    ),
                  },
                ]
              : []),
          ] as DataTableColumn<CalendarDay>[]}
        />
      )}

      {/* Modal 1: Hiệu chỉnh / Thêm ngày Nghỉ Lễ */}
      {canManageCalendar && (editingDay || showAddHolidayModal) && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <h2 className="card-title" style={{ margin: 0, fontSize: '15px' }}>
                  {editingDay ? `Hiệu chỉnh Lịch: ${formatDateVN(editDateStr)}` : 'Thiết Lập Ngày Nghỉ Lễ & Chế Độ Công'}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Xác định ngày làm việc hoặc ngày nghỉ lễ tự động tính công cho nhân sự
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingDay(null);
                  setShowAddHolidayModal(false);
                }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveDay}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>Ngày áp dụng (*)</label>
                  <DateInput
                    required
                    value={editDateStr}
                    onChange={(val) => setEditDateStr(val)}
                  />
                </div>

                {/* Gợi ý ngày Lễ Quốc gia */}
                <div>
                  <label className="form-label" style={{ fontSize: '12px', color: '#64748b' }}>
                    Chọn nhanh các ngày Lễ chính thức năm {currentYear}:
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => handleApplyHolidayPreset(`${currentYear}-01-01`, 'Tết Dương Lịch')}
                    >
                      01/01 Tết Dương Lịch
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => handleApplyHolidayPreset(`${currentYear}-04-30`, 'Giải phóng miền Nam (30/4)')}
                    >
                      30/04 Giải phóng
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => handleApplyHolidayPreset(`${currentYear}-05-01`, 'Quốc tế Lao động (1/5)')}
                    >
                      01/05 Quốc tế LĐ
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => handleApplyHolidayPreset(`${currentYear}-09-02`, 'Quốc khánh (2/9)')}
                    >
                      02/09 Quốc Khánh
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>Chế độ & Phân loại ngày (*)</label>
                  <select
                    className="form-control"
                    value={editDayType}
                    onChange={(e) => setEditDayType(Number(e.target.value))}
                    style={{ fontWeight: 600 }}
                  >
                    {DAY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label} — {t.desc}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Hướng dẫn khi chọn Nghỉ Lễ */}
                {editDayType === 4 && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '6px',
                      backgroundColor: '#fff1f2',
                      border: '1px solid #fecdd3',
                      fontSize: '12px',
                      color: '#be123c',
                      lineHeight: '1.5'
                    }}
                  >
                    <strong>Chế độ Nghỉ Lễ:</strong> Tự động tính <strong>1.0 công (Mã L)</strong> hưởng nguyên lương cho toàn bộ nhân sự khi chạy tính công. Nhân viên đi làm hôm đó sẽ được hưởng thêm phụ cấp làm ngày lễ (+300%).
                  </div>
                )}

                {/* Hướng dẫn khi chọn Nghỉ Công ty */}
                {editDayType === 6 && (
                  <div className="form-group">
                    <label className="form-label" style={{ fontWeight: 600 }}>Mã ký hiệu chấm công quy đổi (*)</label>
                    <select
                      className="form-control"
                      value={editCompanyOffCode}
                      onChange={(e) => setEditCompanyOffCode(e.target.value)}
                    >
                      {codes.length > 0 ? (
                        codes.map((c) => {
                          const totalPaid = getCodeTotalPaid(c);
                          return (
                            <option key={c.id} value={c.code}>
                              {c.code} - {c.name} (Hưởng {totalPaid.toFixed(1)} công)
                            </option>
                          );
                        })
                      ) : (
                        <>
                          <option value="L">L - Nghỉ Lễ (Hưởng 1.0 công)</option>
                          <option value="BL">BL - Bù lễ (Hưởng 1.0 công)</option>
                          <option value="CT">CT - Công tác (Hưởng 1.0 công)</option>
                          <option value="RO">RO - Nghỉ chế độ / Du lịch (Hưởng 1.0 công)</option>
                        </>
                      )}
                    </select>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                      💡 Công hưởng quy đổi lấy chính xác theo cấu hình trong Bảng Quy Chuẩn Mã Ký Hiệu Chấm Công của hội sở.
                    </div>
                  </div>
                )}

                {editDayType === 2 && (
                  <div className="form-group">
                    <label className="form-label" style={{ fontWeight: 600 }}>Buổi làm việc</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <button
                        type="button"
                        className={`btn ${editHalfSession === 'AM' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setEditHalfSession('AM')}
                      >
                        Buổi Sáng (0.5 công)
                      </button>
                      <button
                        type="button"
                        className={`btn ${editHalfSession === 'PM' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setEditHalfSession('PM')}
                      >
                        Buổi Chiều (0.5 công)
                      </button>
                    </div>
                  </div>
                )}

                {(editDayType === 1 || editDayType === 2) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group">
                      <label className="form-label" style={{ fontSize: '12px' }}>Giờ vào ca (Tùy chọn)</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="08:00"
                        value={editShiftStart}
                        onChange={(e) => setEditShiftStart(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" style={{ fontSize: '12px' }}>Giờ ra ca (Tùy chọn)</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="17:00"
                        value={editShiftEnd}
                        onChange={(e) => setEditShiftEnd(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>Ghi chú / Tên ngày nghỉ</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Nghỉ Tết Dương Lịch, Du lịch hè công ty..."
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setEditingDay(null);
                    setShowAddHolidayModal(false);
                  }}
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingDay}>
                  {savingDay ? 'Đang lưu...' : 'Lưu thiết lập'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Khởi tạo lịch năm tự động với các mô hình linh hoạt */}
      {showBatchModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={18} color="#d97706" />
                <span>Khởi Tạo Lịch Năm Tự Động Cho Hội Sở</span>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowBatchModal(false)}>✕</button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>Năm cần tạo lịch (*)</label>
                <input
                  type="number"
                  min="2020"
                  max="2035"
                  className="form-control"
                  value={batchYear}
                  onChange={(e) => setBatchYear(parseInt(e.target.value) || currentYear)}
                  style={{ fontWeight: 800, width: '120px' }}
                />
              </div>

              {/* Mô hình làm việc */}
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>Chọn mẫu gợi ý áp dụng nhanh</label>
                <select
                  className="form-control"
                  value={workScheduleType}
                  onChange={(e) => {
                    const val = e.target.value;
                    setWorkScheduleType(val);
                    if (val === 'MON_TO_SAT_FULL') {
                      setMondayPolicy('FULL');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('FULL');
                      setSundayPolicy('OFF');
                    } else if (val === 'MON_TO_FRI_FULL') {
                      setMondayPolicy('FULL');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('OFF');
                      setSundayPolicy('OFF');
                    } else if (val === 'T2_T6_T7_ALTERNATE') {
                      setMondayPolicy('FULL');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('ALTERNATE_OFF');
                      setSundayPolicy('OFF');
                    } else if (val === 'T3_CN_FULL') {
                      setMondayPolicy('OFF');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('FULL');
                      setSundayPolicy('FULL');
                    } else if (val === 'T3_CN_T7_HALF') {
                      setMondayPolicy('OFF');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('HALF');
                      setSundayPolicy('FULL');
                    } else if (val === 'STANDARD_T2_T6_T7_HALF') {
                      setMondayPolicy('FULL');
                      setTuesdayPolicy('FULL');
                      setWednesdayPolicy('FULL');
                      setThursdayPolicy('FULL');
                      setFridayPolicy('FULL');
                      setSaturdayPolicy('HALF');
                      setSundayPolicy('OFF');
                    }
                  }}
                  style={{ fontWeight: 700, padding: '8px 12px' }}
                >
                  <option value="STANDARD_T2_T6_T7_HALF">
                    1. Thứ 2 - Thứ 6 cả ngày, Thứ 7 nửa ngày sáng, Chủ Nhật nghỉ
                  </option>
                  <option value="MON_TO_SAT_FULL">
                    2. Thứ 2 - Thứ 7 làm cả ngày, Chủ Nhật nghỉ
                  </option>
                  <option value="MON_TO_FRI_FULL">
                    3. Thứ 2 - Thứ 6 làm cả ngày, Thứ 7 & Chủ Nhật nghỉ
                  </option>
                  <option value="T2_T6_T7_ALTERNATE">
                    4. Thứ 2 - Thứ 6 cả ngày, Thứ 7 nghỉ cách tuần (tuần làm, tuần nghỉ)
                  </option>
                  <option value="T3_CN_FULL">
                    5. Thứ 3 - Chủ Nhật làm cả ngày, Thứ 2 nghỉ tuần
                  </option>
                  <option value="T3_CN_T7_HALF">
                    6. Thứ 3 - Thứ 7 cả ngày, Chủ Nhật làm nửa ngày, Thứ 2 nghỉ tuần
                  </option>
                  <option value="CUSTOM">
                    7. Tùy chỉnh tự do theo từng ngày bên dưới...
                  </option>
                </select>
              </div>

              {/* Cài đặt chế độ theo từng ngày từ Thứ 2 đến Chủ Nhật */}
              <div style={{ backgroundColor: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1.5px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#1e3a8a' }}>
                    Cài đặt chế độ chi tiết theo từng ngày (Thứ 2 → Chủ Nhật):
                  </span>
                  <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                    {workScheduleType === 'CUSTOM' ? 'Đang tùy chỉnh riêng' : 'Theo mẫu đã chọn'}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {/* Thứ Hai */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Thứ Hai
                    </label>
                    <select
                      className="form-control"
                      value={mondayPolicy}
                      onChange={(e) => { setMondayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="FULL">Làm cả ngày (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều (0.5 công)</option>
                      <option value="OFF">Nghỉ tuần Thứ Hai (0 công)</option>
                    </select>
                  </div>

                  {/* Thứ Ba */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Thứ Ba
                    </label>
                    <select
                      className="form-control"
                      value={tuesdayPolicy}
                      onChange={(e) => { setTuesdayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="FULL">Làm cả ngày (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều (0.5 công)</option>
                      <option value="OFF">Nghỉ tuần Thứ Ba (0 công)</option>
                    </select>
                  </div>

                  {/* Thứ Tư */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Thứ Tư
                    </label>
                    <select
                      className="form-control"
                      value={wednesdayPolicy}
                      onChange={(e) => { setWednesdayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="FULL">Làm cả ngày (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều (0.5 công)</option>
                      <option value="OFF">Nghỉ tuần Thứ Tư (0 công)</option>
                    </select>
                  </div>

                  {/* Thứ Năm */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Thứ Năm
                    </label>
                    <select
                      className="form-control"
                      value={thursdayPolicy}
                      onChange={(e) => { setThursdayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="FULL">Làm cả ngày (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều (0.5 công)</option>
                      <option value="OFF">Nghỉ tuần Thứ Năm (0 công)</option>
                    </select>
                  </div>

                  {/* Thứ Sáu */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      Thứ Sáu
                    </label>
                    <select
                      className="form-control"
                      value={fridayPolicy}
                      onChange={(e) => { setFridayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="FULL">Làm cả ngày (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều (0.5 công)</option>
                      <option value="OFF">Nghỉ tuần Thứ Sáu (0 công)</option>
                    </select>
                  </div>

                  {/* Chủ Nhật */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#dc2626' }}>
                      Chủ Nhật
                    </label>
                    <select
                      className="form-control"
                      value={sundayPolicy}
                      onChange={(e) => { setSundayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                      style={{ fontSize: '12.5px', fontWeight: 600 }}
                    >
                      <option value="OFF">Nghỉ tuần Chủ Nhật (0 công)</option>
                      <option value="FULL">Làm cả ngày Chủ Nhật (1.0 công)</option>
                      <option value="HALF">Làm nửa ngày sáng Chủ Nhật (0.5 công)</option>
                      <option value="HALF_PM">Làm nửa ngày chiều Chủ Nhật (0.5 công)</option>
                    </select>
                  </div>
                </div>

                {/* Thứ Bảy */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: '#d97706' }}>
                    Thứ Bảy (Có hỗ trợ chế độ cách tuần)
                  </label>
                  <select
                    className="form-control"
                    value={saturdayPolicy}
                    onChange={(e) => { setSaturdayPolicy(e.target.value); setWorkScheduleType('CUSTOM'); }}
                    style={{ fontSize: '12.5px', fontWeight: 600 }}
                  >
                    <option value="HALF">Làm nửa buổi sáng Thứ Bảy (0.5 công)</option>
                    <option value="FULL">Làm cả ngày Thứ Bảy (1.0 công)</option>
                    <option value="HALF_PM">Làm nửa buổi chiều Thứ Bảy (0.5 công)</option>
                    <option value="OFF">Nghỉ trọn vẹn Thứ Bảy (0 công)</option>
                    <option value="ALTERNATE_OFF">Nghỉ Thứ 7 cách tuần (Tuần 1 & 3 làm, Tuần 2 & 4 nghỉ)</option>
                    <option value="ALTERNATE_WORK">Nghỉ Thứ 7 cách tuần (Tuần 2 & 4 làm, Tuần 1 & 3 nghỉ)</option>
                  </select>
                </div>
              </div>

              {/* Tùy chọn ghi đè */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  id="overwriteCheckbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                />
                <label htmlFor="overwriteCheckbox" style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', cursor: 'pointer' }}>
                  Ghi đè và áp dụng lại toàn bộ các ngày trong năm {batchYear} (Không ghi đè kỳ đã chốt)
                </label>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowBatchModal(false)} disabled={generating}>
                Hủy
              </button>
              <button className="btn btn-primary" onClick={handleBatchGenerate} disabled={generating}>
                {generating ? 'Đang tạo lịch...' : `Khởi tạo lịch năm ${batchYear}`}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
