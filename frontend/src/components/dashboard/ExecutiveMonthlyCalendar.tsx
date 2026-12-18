import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Cake,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  FilePlus2,
  FileText,
  FolderKanban,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';
import type { ExecutiveCalendarData, FormPrefillDraft } from '../../types';
import { Skeleton } from '../ui/DesignPrimitives';

interface ExecutiveMonthlyCalendarProps {
  companyId?: number;
  initialMonth: number;
  initialYear: number;
  onNavigate: (view: string) => void;
  onOpenProfile: (empId: number) => void;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const formatVnd = (n?: number) => `${Math.round(n || 0).toLocaleString('vi-VN')} đ`;
const formatDateVi = (iso?: string) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

type LayerKey = 'BIRTHDAY' | 'SERVICE_DUE' | 'CONTRACT_EXPIRY' | 'PROJECT_DUE';

export const ExecutiveMonthlyCalendar: React.FC<ExecutiveMonthlyCalendarProps> = ({
  companyId,
  initialMonth,
  initialYear,
  onNavigate,
  onOpenProfile,
}) => {
  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [calData, setCalData] = useState<ExecutiveCalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const [enabledLayers, setEnabledLayers] = useState<Record<LayerKey, boolean>>({
    BIRTHDAY: true,
    SERVICE_DUE: true,
    CONTRACT_EXPIRY: true,
    PROJECT_DUE: true,
  });

  useEffect(() => {
    setMonth(initialMonth);
    setYear(initialYear);
    setSelectedDayKey(null);
  }, [initialMonth, initialYear]);

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
      });
      if (companyId) params.set('companyId', String(companyId));
      const res = await api.get<ExecutiveCalendarData>(`/dashboard/executive-calendar?${params.toString()}`);
      setCalData(res.data);
    } catch (err) {
      console.error('Lỗi tải lịch điều hành tháng:', err);
    } finally {
      setLoading(false);
    }
  }, [companyId, month, year]);

  useEffect(() => {
    void fetchCalendar();
  }, [fetchCalendar]);

  const toggleLayer = (key: LayerKey) => {
    setEnabledLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const eventsByDate = useMemo(() => {
    const map: Record<string, any[]> = {};
    if (!calData) return map;

    const push = (date: string, ev: any) => {
      if (!map[date]) map[date] = [];
      map[date].push(ev);
    };

    if (enabledLayers.SERVICE_DUE) calData.servicesDue.forEach((e) => push(e.date, e));
    if (enabledLayers.CONTRACT_EXPIRY) calData.contractsExpiring.forEach((e) => push(e.date, e));
    if (enabledLayers.BIRTHDAY) calData.birthdays.forEach((e) => push(e.date, e));
    if (enabledLayers.PROJECT_DUE) calData.projectDeadlines.forEach((e) => push(e.date, e));
    return map;
  }, [calData, enabledLayers]);

  const calendarCells = useMemo(() => {
    const first = new Date(year, month - 1, 1);
    const totalDays = new Date(year, month, 0).getDate();
    let startDow = first.getDay();
    if (startDow === 0) startDow = 7;

    const cells: Array<{ day: number; dateKey: string; events: any[] } | null> = [];
    for (let i = 1; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${year}-${pad2(month)}-${pad2(d)}`;
      cells.push({ day: d, dateKey, events: eventsByDate[dateKey] || [] });
    }
    return cells;
  }, [year, month, eventsByDate]);

  const handleQuickCreateFormFromService = (ev: any) => {
    const draft: FormPrefillDraft = {
      templateCode: ev.recommendedFormCode || 'DNTT',
      title: `Đề nghị thanh toán: ${ev.title} (hạn ${formatDateVi(ev.date)})`,
      recurringServiceId: ev.serviceId,
      recurringServiceName: ev.title,
      recurringServiceCode: ev.serviceCode,
      amount: ev.amount,
      dueDate: ev.date,
      notes: ev.subtitle,
    };
    sessionStorage.setItem('spb_form_prefill', JSON.stringify(draft));
    onNavigate('ess-forms');
  };

  const handleOpenServiceDetail = (serviceId: number) => {
    sessionStorage.setItem('spb_open_recurring_service_id', String(serviceId));
    onNavigate('admin-recurring-services');
  };

  const selectedEvents = selectedDayKey ? eventsByDate[selectedDayKey] || [] : [];
  const filteredUpcoming = useMemo(() => {
    if (!calData) return [];
    return (calData.upcoming14Days || []).filter((ev) => enabledLayers[ev.type as LayerKey] !== false);
  }, [calData, enabledLayers]);

  const s = calData?.summary;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* HEADER + MONTH NAV + LAYER CHIPS */}
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <CalendarIcon className="w-5 h-5 text-[#0056B3]" />
              Lịch Tháng {pad2(month)}/{year}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi tập trung Sinh nhật nhân viên, Dịch vụ sắp thanh toán, Hợp đồng sắp hết hạn & Hạn dự án trên cùng 1 giao diện.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedDayKey(null);
                if (month === 1) { setMonth(12); setYear((y) => y - 1); }
                else setMonth((m) => m - 1);
              }}
              aria-label="Tháng trước"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="text-xs font-extrabold text-slate-800 px-2 min-w-[96px] text-center">
              T{pad2(month)} / {year}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedDayKey(null);
                if (month === 12) { setMonth(1); setYear((y) => y + 1); }
                else setMonth((m) => m + 1);
              }}
              aria-label="Tháng sau"
            >
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void fetchCalendar()}
              disabled={loading}
              style={{ width: '32px', padding: 0 }}
              title="Làm mới lịch"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* TOGGLE CHIPS */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => toggleLayer('BIRTHDAY')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-bold transition ${enabledLayers.BIRTHDAY
                ? 'bg-pink-50 border-pink-300 text-pink-800'
                : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
          >
            <Cake size={13} />
            <span>Sinh nhật ({s?.birthdaysCount ?? 0})</span>
          </button>

          <button
            type="button"
            onClick={() => toggleLayer('SERVICE_DUE')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-bold transition ${enabledLayers.SERVICE_DUE
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
          >
            <CreditCard size={13} />
            <span>
              Dịch vụ / Chi phí ({s?.servicesDueCount ?? 0}
              {s && s.totalMonthServicesAmount > 0 ? ` · ${Math.round(s.totalMonthServicesAmount / 1_000_000 * 10) / 10}tr` : ''})
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleLayer('CONTRACT_EXPIRY')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-bold transition ${enabledLayers.CONTRACT_EXPIRY
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
          >
            <FileText size={13} />
            <span>Hết hạn HĐ ({s?.contractsExpiringCount ?? 0})</span>
          </button>

          <button
            type="button"
            onClick={() => toggleLayer('PROJECT_DUE')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-bold transition ${enabledLayers.PROJECT_DUE
                ? 'bg-violet-50 border-violet-300 text-violet-800'
                : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
          >
            <FolderKanban size={13} />
            <span>Hạn Dự án ({s?.projectDeadlinesCount ?? 0})</span>
          </button>

        </div>
      </div>

      {/* BODY: 8-COL CALENDAR GRID + 4-COL DETAIL / UPCOMING SIDEBAR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
        {/* LEFT: MONTH GRID */}
        <div className="xl:col-span-8 p-3 sm:p-4 overflow-x-auto">
          {loading ? (
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 28 }).map((_, i) => <Skeleton key={i} height="76px" />)}
            </div>
          ) : (
            <div className="min-w-[620px]">
              <div className="grid grid-cols-7 mb-1.5">
                {WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`text-center text-[11px] font-extrabold uppercase py-1.5 ${idx === 6 ? 'text-rose-600' : 'text-slate-500'
                      }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`e-${idx}`} className="h-[120px] rounded-lg bg-slate-50/50" />;
                  const isToday = calData?.today === cell.dateKey;
                  const isSelected = selectedDayKey === cell.dateKey;
                  const hasUrgent = cell.events.some(
                    (e) => e.isOverdue || e.type === 'CONTRACT_EXPIRY' || (e.type === 'SERVICE_DUE' && e.daysUntil <= 3)
                  );

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDayKey(isSelected ? null : cell.dateKey)}
                      className={`h-[120px] p-1.5 rounded-lg border text-left flex flex-col justify-between overflow-hidden transition ${isSelected
                          ? 'border-[#0056B3] bg-blue-50/70 ring-2 ring-[#0056B3]/25'
                          : isToday
                            ? 'border-[#0056B3]/60 bg-blue-50/30'
                            : hasUrgent
                              ? 'border-rose-200 bg-rose-50/20 hover:bg-rose-50/50'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                        }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-extrabold ${isToday ? 'bg-[#0056B3] text-white' : 'text-slate-700'
                            }`}
                        >
                          {cell.day}
                        </span>
                        {cell.events.length > 0 && (
                          <span className="text-[10px] font-bold text-slate-400">{cell.events.length}</span>
                        )}
                      </div>

                      <div className="mt-1 space-y-0.5 w-full">
                        {cell.events.slice(0, 3).map((ev, i) => {
                          const styleCls =
                            ev.type === 'BIRTHDAY'
                              ? 'bg-pink-50 text-pink-800 border-pink-200'
                              : ev.type === 'SERVICE_DUE'
                                ? ev.isOverdue
                                  ? 'bg-rose-100 text-rose-900 border-rose-300'
                                  : 'bg-amber-50 text-amber-900 border-amber-200'
                                : ev.type === 'CONTRACT_EXPIRY'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : ev.type === 'PROJECT_DUE'
                                    ? 'bg-violet-50 text-violet-800 border-violet-200'
                                    : 'bg-sky-50 text-sky-800 border-sky-200';
                          const prefix =
                            ev.type === 'BIRTHDAY'
                              ? '🎂'
                              : ev.type === 'SERVICE_DUE'
                                ? '💳'
                                : ev.type === 'CONTRACT_EXPIRY'
                                  ? '📄'
                                  : ev.type === 'PROJECT_DUE'
                                    ? '🎯'
                                    : '🗓️';
                          return (
                            <div
                              key={i}
                              className={`px-1 py-0.5 rounded border text-[10px] font-bold truncate leading-tight ${styleCls}`}
                              title={ev.title}
                            >
                              {prefix} {ev.title}
                            </div>
                          );
                        })}
                        {cell.events.length > 3 && (
                          <div className="text-[10px] font-extrabold text-[#0056B3] pl-0.5">
                            +{cell.events.length - 3} mục khác
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: SELECTED DAY DETAIL OR UPCOMING 14 DAYS */}
        <div className="xl:col-span-4 p-4 bg-slate-50/40 flex flex-col max-h-[540px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                {selectedDayKey
                  ? `Chi tiết ngày ${formatDateVi(selectedDayKey)}`
                  : 'Sắp diễn ra (14 ngày tới & Quá hạn)'}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {selectedDayKey
                  ? `${selectedEvents.length} sự kiện trong ngày này`
                  : `${filteredUpcoming.length} đầu mục cần Giám đốc lưu ý`}
              </p>
            </div>
            {selectedDayKey && (
              <button
                type="button"
                onClick={() => setSelectedDayKey(null)}
                className="text-[11px] font-bold text-[#0056B3] hover:underline"
              >
                Xem 14 ngày tới
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2.5 overflow-y-auto flex-1 pr-1">
            {(selectedDayKey ? selectedEvents : filteredUpcoming).length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {selectedDayKey
                  ? 'Không có sự kiện nào trong ngày này theo bộ lọc đang bật.'
                  : 'Không có sự kiện khẩn cấp nào trong 14 ngày tới.'}
              </div>
            ) : (
              (selectedDayKey ? selectedEvents : filteredUpcoming).map((ev, idx) => (
                <div
                  key={`${ev.type}-${ev.date}-${idx}`}
                  className={`p-3 rounded-xl border bg-white space-y-1.5 ${ev.isOverdue ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-xs text-slate-900 leading-snug">
                      {ev.type === 'BIRTHDAY' && '🎂 '}
                      {ev.type === 'SERVICE_DUE' && '💳 '}
                      {ev.type === 'CONTRACT_EXPIRY' && '📄 '}
                      {ev.type === 'PROJECT_DUE' && '🎯 '}
                      {ev.title}
                    </div>
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded shrink-0 ${ev.isOverdue
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                        }`}
                    >
                      {formatDateVi(ev.date)}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-600 flex items-center justify-between gap-2">
                    <span className="truncate">{ev.subtitle}</span>
                    {ev.type === 'SERVICE_DUE' && (
                      <strong className="text-[#0056B3] shrink-0">{formatVnd(ev.amount)}</strong>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {ev.type === 'SERVICE_DUE' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleQuickCreateFormFromService(ev)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0056B3] hover:underline"
                        >
                          <FilePlus2 size={12} /> Tạo nhanh {ev.recommendedFormCode || 'DNTT'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenServiceDetail(ev.serviceId)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                        >
                          Chi tiết <ArrowUpRight size={11} />
                        </button>
                      </>
                    )}
                    {(ev.type === 'BIRTHDAY' || ev.type === 'CONTRACT_EXPIRY') && ev.employeeId && (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(ev.employeeId)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0056B3] hover:underline"
                      >
                        <Eye size={12} /> Hồ sơ 360°
                      </button>
                    )}
                    {ev.type === 'CONTRACT_EXPIRY' && (
                      <button
                        type="button"
                        onClick={() => onNavigate('admin-contracts-insurance')}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                      >
                        Mở HĐLĐ <ArrowUpRight size={11} />
                      </button>
                    )}
                    {ev.type === 'PROJECT_DUE' && (
                      <button
                        type="button"
                        onClick={() => onNavigate('admin-work-projects')}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-700 hover:underline"
                      >
                        Mở Dự án <ArrowUpRight size={11} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => onNavigate('admin-recurring-services')}
              className="font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1"
            >
              <CreditCard size={12} /> Quản lý Dịch vụ & Chi phí
            </button>
            {(s?.overdueServicesCount ?? 0) > 0 && (
              <span className="font-extrabold text-rose-600 inline-flex items-center gap-1">
                <AlertTriangle size={12} /> {s?.overdueServicesCount} quá hạn
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
