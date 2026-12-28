import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Laptop,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { schedulesApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { EligibleScheduleEmployee, WorkSchedule } from '../../types';
import { EmptyState, Skeleton } from '../ui/DesignPrimitives';

interface PartTimeRemoteCalendarTabProps {
  companyId: number;
  companyName?: string;
}

const SHIFT_META: Record<string, { label: string; short: string; bg: string; text: string; border: string }> = {
  FULL: { label: 'Cả ngày', short: 'Cả ngày', bg: '#eff6ff', text: '#0056B3', border: '#bfdbfe' },
  MORNING: { label: 'Ca Sáng', short: 'Sáng', bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  AFTERNOON: { label: 'Ca Chiều', short: 'Chiều', bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  EVENING: { label: 'Ca Tối', short: 'Tối', bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  CUSTOM: { label: 'Khung giờ riêng', short: 'Tùy chỉnh', bg: '#fdf2f8', text: '#be185d', border: '#fbcfe8' },
};

const EMP_TYPE_META: Record<string, { label: string; short: string; bg: string; text: string }> = {
  PARTTIME: { label: 'Part-time', short: 'PT', bg: '#fef3c7', text: '#92400e' },
  PARTTIME_HOURLY: { label: 'Part-time (Giờ)', short: 'PT-H', bg: '#ffedd5', text: '#9a3412' },
  REMOTE: { label: 'Remote', short: 'RM', bg: '#e0f2fe', text: '#0369a1' },
};

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

const pad2 = (n: number) => String(n).padStart(2, '0');
const toDateKey = (iso: string) => (iso ? iso.substring(0, 10) : '');

export const PartTimeRemoteCalendarTab: React.FC<PartTimeRemoteCalendarTabProps> = ({ companyId }) => {
  const { user } = useAuth();
  const toast = useToast();
  const canEditSchedules = user?.role === 'Admin' || user?.role === 'HR';

  const today = useMemo(() => new Date(), []);
  const todayKey = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth() + 1);
  const [eligibleEmployees, setEligibleEmployees] = useState<EligibleScheduleEmployee[]>([]);
  const [schedules, setSchedules] = useState<WorkSchedule[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [selectedEmployeeCode, setSelectedEmployeeCode] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PARTTIME_ALL' | 'REMOTE'>('ALL');
  const [shiftFilter, setShiftFilter] = useState<string>('ALL');

  // Day detail modal & quick add
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [addingEmpCode, setAddingEmpCode] = useState<string>('');
  const [addingShiftCode, setAddingShiftCode] = useState<string>('FULL');
  const [addingNote, setAddingNote] = useState<string>('');
  const [savingQuickAdd, setSavingQuickAdd] = useState(false);

  const loadEligibleEmployees = useCallback(async () => {
    try {
      const list = await schedulesApi.getEligibleEmployees(companyId);
      setEligibleEmployees(list || []);
    } catch {
      setEligibleEmployees([]);
    }
  }, [companyId]);

  const loadMonthSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const lastDay = new Date(currentYear, currentMonth, 0).getDate();
      const fromStr = `${currentYear}-${pad2(currentMonth)}-01`;
      const toStr = `${currentYear}-${pad2(currentMonth)}-${pad2(lastDay)}`;
      const data = await schedulesApi.getCompanySchedules(
        companyId,
        fromStr,
        toStr,
        selectedEmployeeCode === 'ALL' ? undefined : selectedEmployeeCode,
        typeFilter
      );
      setSchedules(data || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải lịch làm việc Part-time / Remote.');
    } finally {
      setLoading(false);
    }
  }, [companyId, currentYear, currentMonth, selectedEmployeeCode, typeFilter, toast]);

  useEffect(() => {
    setSelectedEmployeeCode('ALL');
    void loadEligibleEmployees();
  }, [loadEligibleEmployees]);

  useEffect(() => {
    void loadMonthSchedules();
  }, [loadMonthSchedules]);

  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      if (s.status === 'CANCELLED') return false;
      if (shiftFilter !== 'ALL' && s.shiftCode !== shiftFilter) return false;
      return true;
    });
  }, [schedules, shiftFilter]);

  const schedulesByDate = useMemo(() => {
    const map: Record<string, WorkSchedule[]> = {};
    for (const s of filteredSchedules) {
      const key = toDateKey(s.workDate);
      if (!map[key]) map[key] = [];
      map[key].push(s);
    }
    return map;
  }, [filteredSchedules]);

  const calendarCells = useMemo(() => {
    const first = new Date(currentYear, currentMonth - 1, 1);
    const totalDays = new Date(currentYear, currentMonth, 0).getDate();
    let startDow = first.getDay();
    if (startDow === 0) startDow = 7;

    const cells: Array<{ day: number; dateKey: string; items: WorkSchedule[] } | null> = [];
    for (let i = 1; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${currentYear}-${pad2(currentMonth)}-${pad2(d)}`;
      cells.push({ day: d, dateKey, items: schedulesByDate[dateKey] || [] });
    }
    return cells;
  }, [currentYear, currentMonth, schedulesByDate]);

  const stats = useMemo(() => {
    const uniqueEmps = new Set(filteredSchedules.map((s) => s.employeeCode));
    const todayItems = schedulesByDate[todayKey] || [];
    const todayUnique = new Set(todayItems.map((s) => s.employeeCode));
    let peakDay = '';
    let peakCount = 0;
    Object.entries(schedulesByDate).forEach(([k, arr]) => {
      const c = new Set(arr.map((x) => x.employeeCode)).size;
      if (c > peakCount) {
        peakCount = c;
        peakDay = k;
      }
    });
    return {
      totalShifts: filteredSchedules.length,
      registeredEmployeesCount: uniqueEmps.size,
      todayCount: todayUnique.size,
      peakDay,
      peakCount,
    };
  }, [filteredSchedules, schedulesByDate, todayKey]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth() + 1);
  };

  const handleQuickAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateKey || !addingEmpCode) {
      toast.error('Vui lòng chọn nhân viên cần đăng ký lịch.');
      return;
    }
    setSavingQuickAdd(true);
    try {
      await schedulesApi.hrBatchRegister(
        companyId,
        addingEmpCode,
        [selectedDateKey],
        addingShiftCode,
        addingNote.trim() || undefined
      );
      toast.success('Đã cập nhật lịch làm việc thành công.');
      setAddingNote('');
      await loadMonthSchedules();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể đăng ký lịch.');
    } finally {
      setSavingQuickAdd(false);
    }
  };

  const handleDeleteSchedule = async (scheduleId: number) => {
    try {
      await schedulesApi.cancel(scheduleId);
      toast.success('Đã hủy lịch làm việc.');
      await loadMonthSchedules();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể hủy lịch làm việc.');
    }
  };

  const selectedEmployeeObj = eligibleEmployees.find((e) => e.employeeCode === selectedEmployeeCode);
  const selectedDayItems = selectedDateKey ? schedulesByDate[selectedDateKey] || [] : [];

  return (
    <div className="space-y-4">
      {/* KPI SUMMARY STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sb-section-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Users size={14} className="text-[#0056B3]" />
            Nhân sự Part-time / Remote
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {stats.registeredEmployeesCount}
            <span className="text-xs font-semibold text-slate-500 ml-1">/ {eligibleEmployees.length} NV có lịch</span>
          </div>
        </div>

        <div className="sb-section-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <UserCheck size={14} className="text-emerald-600" />
            Đi làm hôm nay
          </div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">
            {stats.todayCount}
            <span className="text-xs font-semibold text-slate-500 ml-1">nhân viên</span>
          </div>
        </div>

        <div className="sb-section-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <CalendarDays size={14} className="text-amber-600" />
            Tổng lượt đăng ký tháng
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 tabular-nums">
            {stats.totalShifts}
            <span className="text-xs font-semibold text-slate-500 ml-1">ca làm việc</span>
          </div>
        </div>

        <div className="sb-section-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Laptop size={14} className="text-indigo-600" />
            Ngày đông nhân sự nhất
          </div>
          <div className="mt-1.5 text-lg font-black text-indigo-700 tabular-nums">
            {stats.peakDay
              ? `${stats.peakCount} NV (${stats.peakDay.slice(8, 10)}/${stats.peakDay.slice(5, 7)})`
              : 'Chưa có dữ liệu'}
          </div>
        </div>
      </div>

      {/* FILTER BAR + MONTH NAVIGATOR */}
      <div className="sb-section-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrevMonth} aria-label="Tháng trước">
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-extrabold text-slate-900 min-w-[132px] text-center">
            Tháng {pad2(currentMonth)} / {currentYear}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleNextMonth} aria-label="Tháng sau">
            <ChevronRight size={16} />
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleGoToday}>
            Hôm nay
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Lọc từng nhân viên hoặc tất cả */}
          <select
            className="form-control"
            value={selectedEmployeeCode}
            onChange={(e) => setSelectedEmployeeCode(e.target.value)}
            aria-label="Lọc theo nhân viên Part-time / Remote"
            style={{ height: '36px', minWidth: '230px', fontSize: '13px', fontWeight: 600 }}
          >
            <option value="ALL">👥 Tất cả nhân viên Part-time & Remote ({eligibleEmployees.length})</option>
            {eligibleEmployees.map((emp) => {
              const tMeta = EMP_TYPE_META[emp.employeeType];
              return (
                <option key={emp.employeeCode} value={emp.employeeCode}>
                  {emp.fullName} ({emp.employeeCode}) — {tMeta?.label || emp.employeeType}
                </option>
              );
            })}
          </select>

          {/* Lọc loại hình */}
          <select
            className="form-control"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            aria-label="Lọc loại hình nhân sự"
            style={{ height: '36px', width: 'auto', minWidth: '155px', fontSize: '13px', fontWeight: 600 }}
          >
            <option value="ALL">Mọi loại hình</option>
            <option value="PARTTIME_ALL">Chỉ Bán thời gian (Part-time)</option>
            <option value="REMOTE">Chỉ Từ xa (Remote)</option>
          </select>

          {/* Lọc ca */}
          <select
            className="form-control"
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            aria-label="Lọc ca làm việc"
            style={{ height: '36px', width: 'auto', minWidth: '140px', fontSize: '13px', fontWeight: 600 }}
          >
            <option value="ALL">Mọi ca</option>
            <option value="FULL">Cả ngày</option>
            <option value="MORNING">Ca Sáng</option>
            <option value="AFTERNOON">Ca Chiều</option>
            <option value="EVENING">Ca Tối</option>
            <option value="CUSTOM">Khung riêng</option>
          </select>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadMonthSchedules()}
            disabled={loading}
            title="Làm mới lịch"
            style={{ height: '36px', width: '36px', padding: 0 }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* ACTIVE INDIVIDUAL FILTER BANNER */}
      {selectedEmployeeObj && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0056B3]">
          <div>
            Đang xem lịch cá nhân của <strong>{selectedEmployeeObj.fullName}</strong> ({selectedEmployeeObj.employeeCode})
            {selectedEmployeeObj.departmentName ? ` · ${selectedEmployeeObj.departmentName}` : ''} — Tổng cộng{' '}
            <strong>{filteredSchedules.length} ngày/ca</strong> đăng ký trong tháng {pad2(currentMonth)}/{currentYear}.
          </div>
          <button
            type="button"
            onClick={() => setSelectedEmployeeCode('ALL')}
            className="font-bold underline hover:text-blue-900"
          >
            Xem lại tất cả nhân viên
          </button>
        </div>
      )}

      {/* CALENDAR GRID */}
      <div className="sb-section-card overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            <Skeleton height="28px" width="35%" />
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 28 }).map((_, i) => (
                <Skeleton key={i} height="92px" />
              ))}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Weekday Headers */}
              <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
                {WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`py-2.5 text-center text-xs font-extrabold uppercase tracking-wide ${
                      idx === 6 ? 'text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Calendar Cells */}
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 border-b border-slate-200">
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} className="min-h-[116px] bg-slate-50/60" />;
                  }

                  const isToday = cell.dateKey === todayKey;
                  const uniqueEmployees = Array.from(
                    new Map(cell.items.map((item) => [item.employeeCode, item])).values()
                  );
                  const ptCount = uniqueEmployees.filter(
                    (e) => e.employeeType === 'PARTTIME' || e.employeeType === 'PARTTIME_HOURLY'
                  ).length;
                  const rmCount = uniqueEmployees.filter((e) => e.employeeType === 'REMOTE').length;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        setSelectedDateKey(cell.dateKey);
                        if (selectedEmployeeCode !== 'ALL') setAddingEmpCode(selectedEmployeeCode);
                      }}
                      className={`min-h-[116px] p-2 text-left flex flex-col justify-between transition hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-[#0056B3] ${
                        isToday ? 'bg-blue-50/50 ring-1 ring-inset ring-[#0056B3]/50' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-extrabold ${
                            isToday ? 'bg-[#0056B3] text-white' : 'text-slate-700'
                          }`}
                        >
                          {cell.day}
                        </span>

                        {uniqueEmployees.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {uniqueEmployees.length} NV
                          </span>
                        )}
                      </div>

                      {/* Content inside day cell */}
                      <div className="mt-1.5 space-y-1 w-full flex-1">
                        {selectedEmployeeCode !== 'ALL' ? (
                          cell.items.map((item) => {
                            const sMeta = SHIFT_META[item.shiftCode] || SHIFT_META.FULL;
                            return (
                              <div
                                key={item.scheduleId}
                                className="px-1.5 py-1 rounded-md text-[11px] font-bold border leading-tight"
                                style={{
                                  backgroundColor: sMeta.bg,
                                  color: sMeta.text,
                                  borderColor: sMeta.border,
                                }}
                              >
                                <div>{sMeta.label}</div>
                                {(item.startTime || item.endTime) && (
                                  <div className="text-[10px] opacity-85 font-semibold">
                                    {item.startTime} - {item.endTime}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <>
                            {uniqueEmployees.slice(0, 3).map((item) => {
                              const sMeta = SHIFT_META[item.shiftCode] || SHIFT_META.FULL;
                              const tMeta = EMP_TYPE_META[item.employeeType || ''];
                              return (
                                <div
                                  key={item.scheduleId}
                                  className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded text-[11px] border truncate"
                                  style={{
                                    backgroundColor: sMeta.bg,
                                    color: sMeta.text,
                                    borderColor: sMeta.border,
                                  }}
                                  title={`${item.employeeName} (${sMeta.label})`}
                                >
                                  <span className="font-bold truncate">{item.employeeName}</span>
                                  <span className="text-[10px] font-extrabold shrink-0 opacity-80">
                                    {tMeta?.short || sMeta.short}
                                  </span>
                                </div>
                              );
                            })}
                            {uniqueEmployees.length > 3 && (
                              <div className="text-[11px] font-bold text-[#0056B3] pl-1">
                                +{uniqueEmployees.length - 3} nhân sự khác...
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Micro breakdown footer */}
                      {selectedEmployeeCode === 'ALL' && (ptCount > 0 || rmCount > 0) && (
                        <div className="mt-1 pt-1 border-t border-slate-100 flex items-center gap-1.5 text-[10px] font-bold text-slate-500">
                          {ptCount > 0 && <span className="text-amber-700">PT: {ptCount}</span>}
                          {rmCount > 0 && <span className="text-sky-700">RM: {rmCount}</span>}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LEGEND */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 px-1">
        <span className="font-bold text-slate-700">Chú thích ca:</span>
        {Object.entries(SHIFT_META).map(([code, meta]) => (
          <span
            key={code}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-semibold"
            style={{ backgroundColor: meta.bg, color: meta.text, borderColor: meta.border }}
          >
            {meta.label}
          </span>
        ))}
        <span className="ml-auto text-slate-500">Bấm vào từng ngày trên lịch để xem danh sách chi tiết hoặc bổ sung lịch.</span>
      </div>

      {/* DAY DETAIL MODAL */}
      {selectedDateKey && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedDateKey(null);
          }}
        >
          <div className="modal-content" style={{ maxWidth: '640px', width: '95%' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title flex items-center gap-2">
                  <CalendarDays size={18} className="text-[#0056B3]" />
                  Danh sách nhân sự đi làm ngày {selectedDateKey.slice(8, 10)}/{selectedDateKey.slice(5, 7)}/{selectedDateKey.slice(0, 4)}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tổng cộng <strong>{selectedDayItems.length}</strong> lượt đăng ký Part-time / Remote.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedDateKey(null)}
                aria-label="Đóng"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body space-y-4">
              {selectedDayItems.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Chưa có nhân viên Part-time / Remote đăng ký ngày này"
                  description="HR/Admin có thể đăng ký bổ sung nhanh ở khung bên dưới."
                />
              ) : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {selectedDayItems.map((item) => {
                    const sMeta = SHIFT_META[item.shiftCode] || SHIFT_META.FULL;
                    const tMeta = EMP_TYPE_META[item.employeeType || ''];
                    return (
                      <div
                        key={item.scheduleId}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-slate-900">{item.employeeName}</span>
                            <span className="text-xs font-mono text-slate-500">({item.employeeCode})</span>
                            {tMeta && (
                              <span
                                className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                                style={{ backgroundColor: tMeta.bg, color: tMeta.text }}
                              >
                                {tMeta.label}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border font-bold"
                              style={{ backgroundColor: sMeta.bg, color: sMeta.text, borderColor: sMeta.border }}
                            >
                              <Clock size={12} />
                              {sMeta.label}
                              {item.startTime && item.endTime ? ` (${item.startTime} - ${item.endTime})` : ''}
                            </span>
                            {item.departmentName && <span>{item.departmentName}</span>}
                            {item.note && <span className="italic text-slate-500">“{item.note}”</span>}
                          </div>
                        </div>

                        {canEditSchedules && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteSchedule(item.scheduleId)}
                            className="btn btn-secondary btn-sm text-rose-600 hover:bg-rose-50"
                            title="Hủy lịch ngày này"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick HR Add Schedule for this day */}
              {canEditSchedules && eligibleEmployees.length > 0 && (
                <form onSubmit={handleQuickAddSchedule} className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                    <Plus size={14} className="text-[#0056B3]" />
                    Bổ sung / cập nhật lịch làm việc cho ngày này (HR/Admin)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      className="form-control"
                      value={addingEmpCode}
                      onChange={(e) => setAddingEmpCode(e.target.value)}
                      required
                    >
                      <option value="">-- Chọn nhân viên Part-time / Remote --</option>
                      {eligibleEmployees.map((emp) => (
                        <option key={emp.employeeCode} value={emp.employeeCode}>
                          {emp.fullName} ({emp.employeeCode})
                        </option>
                      ))}
                    </select>
                    <select
                      className="form-control"
                      value={addingShiftCode}
                      onChange={(e) => setAddingShiftCode(e.target.value)}
                    >
                      <option value="FULL">Cả ngày (FULL)</option>
                      <option value="MORNING">Ca Sáng (MORNING)</option>
                      <option value="AFTERNOON">Ca Chiều (AFTERNOON)</option>
                      <option value="EVENING">Ca Tối (EVENING)</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      className="form-control flex-1"
                      placeholder="Ghi chú (VD: Trực quầy tư vấn, làm việc từ xa...)"
                      value={addingNote}
                      onChange={(e) => setAddingNote(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={savingQuickAdd}>
                      {savingQuickAdd ? 'Đang lưu...' : 'Lưu lịch'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
