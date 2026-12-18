import React, { useState } from 'react';

export interface AttendanceTrendPoint {
  date: string;
  fullDate: string;
  dayOfWeek: string;
  isWeekend: boolean;
  onTimeCount: number;
  lateCount: number;
  leaveCount: number;
  totalActive: number;
}

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface DepartmentChartRow {
  departmentName: string;
  employeeCount: number;
  punchedCount: number;
  submittedWorkCount: number;
  avgWorkProgress: number;
}

interface AttendanceTrendChartProps {
  data: AttendanceTrendPoint[];
  loading?: boolean;
  standardStartTime: string;
}

export const AttendanceTrendChart: React.FC<AttendanceTrendChartProps> = ({
  data,
  loading,
  standardStartTime,
}) => {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="h-[230px] flex items-center justify-center text-sm text-slate-400">
        Đang tải biểu đồ chuyên cần...
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="h-[230px] flex items-center justify-center text-sm text-slate-400">
        Chưa có dữ liệu chấm công trong tháng này
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.onTimeCount + d.lateCount + d.leaveCount));
  const hovered = hoveredDate ? data.find((d) => d.date === hoveredDate) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
            Đúng giờ (≤ {standardStartTime})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-600" />
            Đi trễ (&gt; {standardStartTime})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
            Nghỉ phép
          </span>
        </div>

        <div className="min-h-[20px] text-xs font-semibold text-slate-700">
          {hovered ? (
            <span className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <strong className="text-slate-900">
                {hovered.date} ({hovered.dayOfWeek}):
              </strong>
              <span className="text-emerald-700">{hovered.onTimeCount} đúng giờ</span>
              <span>•</span>
              <span className="text-red-600">{hovered.lateCount} đi trễ</span>
              <span>•</span>
              <span className="text-amber-700">{hovered.leaveCount} phép</span>
            </span>
          ) : (
            <span className="text-slate-400 font-normal">Di chuột vào từng cột để xem chi tiết ngày</span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="relative flex items-end gap-1.5 min-w-[640px] h-[200px] pt-5">
          {/* Y-axis horizontal guide lines */}
          {[0.25, 0.5, 0.75, 1].map((ratio) => (
            <div
              key={ratio}
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-slate-200/80"
              style={{ bottom: `${34 + ratio * 140}px` }}
            >
              <span className="text-[10px] text-slate-400 font-medium bg-white/80 pr-1 -mt-2 inline-block">
                {Math.round(maxVal * ratio)}
              </span>
            </div>
          ))}

          {data.map((day) => {
            const onTimeH = Math.round((day.onTimeCount / maxVal) * 140);
            const lateH = Math.round((day.lateCount / maxVal) * 140);
            const leaveH = Math.round((day.leaveCount / maxVal) * 140);
            const isHovered = hoveredDate === day.date;

            return (
              <div
                key={day.date}
                onMouseEnter={() => setHoveredDate(day.date)}
                onMouseLeave={() => setHoveredDate(null)}
                className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer group z-10"
              >
                <div
                  className={`w-full max-w-[22px] flex flex-col-reverse rounded-t-md overflow-hidden transition-transform ${
                    isHovered ? 'scale-105 ring-2 ring-[#0056B3]/30' : ''
                  } ${day.isWeekend ? 'bg-slate-100 border border-dashed border-slate-300' : 'bg-slate-50 border border-slate-200/80'}`}
                >
                  {day.onTimeCount > 0 && (
                    <div
                      style={{ height: `${onTimeH}px` }}
                      className="bg-emerald-600 transition-all duration-300"
                    />
                  )}
                  {day.lateCount > 0 && (
                    <div
                      style={{ height: `${lateH}px` }}
                      className="bg-red-600 transition-all duration-300"
                    />
                  )}
                  {day.leaveCount > 0 && (
                    <div
                      style={{ height: `${leaveH}px` }}
                      className="bg-amber-500 transition-all duration-300"
                    />
                  )}
                </div>

                <div className="mt-1.5 text-center leading-tight">
                  <div className={`text-[10px] font-bold ${day.isWeekend ? 'text-slate-400' : 'text-slate-700'}`}>
                    {day.date.slice(0, 2)}
                  </div>
                  <div className="text-[9px] text-slate-400">{day.dayOfWeek.replace('Thứ ', 'T').replace('Chủ nhật', 'CN')}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface DonutBreakdownChartProps {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string | number;
  emptyText?: string;
}

export const DonutBreakdownChart: React.FC<DonutBreakdownChartProps> = ({
  segments,
  centerLabel,
  centerValue,
  emptyText = 'Chưa có dữ liệu',
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const size = 152;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return (
      <div className="h-[180px] flex items-center justify-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#F1F5F9"
            strokeWidth={strokeWidth}
          />
          {segments
            .filter((s) => s.value > 0)
            .map((segment) => {
              const ratio = segment.value / total;
              const dashLength = ratio * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += dashLength;
              const isHovered = hoveredKey === segment.key;
              return (
                <circle
                  key={segment.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke={segment.color}
                  strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference - dashLength}`}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredKey(segment.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-black text-slate-900 leading-none">{centerValue}</span>
          <span className="text-[11px] font-semibold text-slate-500 mt-1">{centerLabel}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((segment) => {
          const pct = total > 0 ? Math.round((segment.value / total) * 100) : 0;
          const isHovered = hoveredKey === segment.key;
          return (
            <div
              key={segment.key}
              onMouseEnter={() => setHoveredKey(segment.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                isHovered ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: segment.color }} />
                {segment.label}
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {segment.value}{' '}
                <span className="text-[11px] font-medium text-slate-400">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface DepartmentBarChartProps {
  rows: DepartmentChartRow[];
}

export const DepartmentBarChart: React.FC<DepartmentBarChartProps> = ({ rows }) => {
  if (!rows || rows.length === 0) {
    return (
      <div className="h-[180px] flex items-center justify-center text-sm text-slate-400">
        Chưa có dữ liệu bộ phận
      </div>
    );
  }

  const maxEmployees = Math.max(1, ...rows.map((r) => r.employeeCount));

  return (
    <div className="space-y-3">
      {rows.slice(0, 7).map((row) => {
        const totalPct = Math.round((row.employeeCount / maxEmployees) * 100);
        const punchPct = row.employeeCount > 0 ? Math.round((row.punchedCount / row.employeeCount) * 100) : 0;
        const workPct = row.employeeCount > 0 ? Math.round((row.submittedWorkCount / row.employeeCount) * 100) : 0;

        return (
          <div key={row.departmentName} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 truncate">{row.departmentName}</span>
              <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                <strong className="text-slate-900">{row.employeeCount}</strong> NV · Điểm danh{' '}
                <strong className="text-emerald-700">{punchPct}%</strong> · Báo cáo việc{' '}
                <strong className="text-[#0056B3]">{workPct}%</strong>
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
              <div
                className="h-full bg-[#0056B3] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(4, totalPct)}%` }}
                title={`${row.departmentName}: ${row.employeeCount} nhân sự, ${row.punchedCount} đã chấm công, ${row.submittedWorkCount} đã nộp báo cáo ngày (TB ${row.avgWorkProgress}%)`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// 4. MULTI-MONTH COMBO CHART (2 BARS + OPTIONAL TREND LINE OVERLAY)
// =========================================================================
export interface ComboMonthPoint {
  label: string;
  primaryValue: number;
  secondaryValue?: number;
  lineValue?: number;
  tooltipDetail?: string;
}

interface MultiMonthComboChartProps {
  data: ComboMonthPoint[];
  primaryLabel: string;
  primaryColor?: string;
  secondaryLabel?: string;
  secondaryColor?: string;
  lineLabel?: string;
  lineColor?: string;
  lineSuffix?: string;
  lineMaxFixed?: number;
  barMode?: 'grouped' | 'stacked';
  formatBarValue?: (val: number) => string;
  formatLineValue?: (val: number) => string;
  emptyText?: string;
}

export const MultiMonthComboChart: React.FC<MultiMonthComboChartProps> = ({
  data,
  primaryLabel,
  primaryColor = '#0056B3',
  secondaryLabel,
  secondaryColor = '#DC2626',
  lineLabel,
  lineColor = '#F59E0B',
  lineSuffix = '',
  lineMaxFixed,
  barMode = 'grouped',
  formatBarValue = (v) => String(v),
  formatLineValue,
  emptyText = 'Chưa có dữ liệu 6 tháng gần nhất',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxBar = Math.max(
    1,
    ...data.map((d) =>
      barMode === 'stacked'
        ? d.primaryValue + (d.secondaryValue ?? 0)
        : Math.max(d.primaryValue, d.secondaryValue ?? 0)
    )
  );

  const hasLine = Boolean(lineLabel && data.some((d) => d.lineValue !== undefined));
  const maxLine = lineMaxFixed ?? Math.max(1, ...data.map((d) => d.lineValue ?? 0));
  const chartHeight = 148;
  const svgW = 540;
  const stepX = svgW / Math.max(1, data.length);

  const linePoints = hasLine
    ? data.map((d, idx) => {
        const x = idx * stepX + stepX / 2;
        const ratio = Math.min(1, Math.max(0, (d.lineValue ?? 0) / maxLine));
        const y = chartHeight - 10 - ratio * (chartHeight - 24);
        return { x, y, val: d.lineValue ?? 0 };
      })
    : [];

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const fmtLine = (v: number) => (formatLineValue ? formatLineValue(v) : `${v}${lineSuffix}`);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3.5 font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: primaryColor }} />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: secondaryColor }} />
              {secondaryLabel}
            </span>
          )}
          {hasLine && lineLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 rounded-full inline-block" style={{ backgroundColor: lineColor }} />
              {lineLabel}
            </span>
          )}
        </div>

        <div className="min-h-[22px] text-xs font-semibold text-slate-700">
          {hovered ? (
            <span className="inline-flex flex-wrap items-center gap-2 px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <strong className="text-slate-900">{hovered.label}:</strong>
              <span style={{ color: primaryColor }}>
                {primaryLabel}: <strong>{formatBarValue(hovered.primaryValue)}</strong>
              </span>
              {secondaryLabel && hovered.secondaryValue !== undefined && (
                <>
                  <span>•</span>
                  <span style={{ color: secondaryColor }}>
                    {secondaryLabel}: <strong>{formatBarValue(hovered.secondaryValue)}</strong>
                  </span>
                </>
              )}
              {hasLine && hovered.lineValue !== undefined && lineLabel && (
                <>
                  <span>•</span>
                  <span style={{ color: lineColor }}>
                    {lineLabel}: <strong>{fmtLine(hovered.lineValue)}</strong>
                  </span>
                </>
              )}
              {hovered.tooltipDetail && <span className="text-slate-500">({hovered.tooltipDetail})</span>}
            </span>
          ) : (
            <span className="text-slate-400 font-normal">Di chuột vào từng tháng để xem số liệu</span>
          )}
        </div>
      </div>

      <div className="relative pt-4">
        <div className="relative flex items-end gap-2 h-[176px]">
          {[0.25, 0.5, 0.75, 1].map((ratio) => (
            <div
              key={ratio}
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-slate-200/80"
              style={{ bottom: `${28 + ratio * (chartHeight - 10)}px` }}
            >
              <span className="text-[10px] text-slate-400 font-medium bg-white/85 pr-1 -mt-2 inline-block">
                {formatBarValue(Math.round(maxBar * ratio))}
              </span>
            </div>
          ))}

          {/* SVG Line Overlay */}
          {hasLine && linePoints.length > 0 && (
            <svg
              viewBox={`0 0 ${svgW} ${chartHeight}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute left-0 right-0 top-0 w-full z-20"
              style={{ height: `${chartHeight}px` }}
            >
              <polyline
                fill="none"
                stroke={lineColor}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={linePoints.map((p) => `${p.x},${p.y}`).join(' ')}
              />
              {linePoints.map((p, idx) => (
                <circle
                  key={idx}
                  cx={p.x}
                  cy={p.y}
                  r={hoveredIdx === idx ? 5.5 : 3.8}
                  fill="#ffffff"
                  stroke={lineColor}
                  strokeWidth="2.4"
                />
              ))}
            </svg>
          )}

          {data.map((item, idx) => {
            const pH = Math.round((item.primaryValue / maxBar) * (chartHeight - 12));
            const sH =
              item.secondaryValue !== undefined
                ? Math.round((item.secondaryValue / maxBar) * (chartHeight - 12))
                : 0;
            const isHovered = hoveredIdx === idx;

            return (
              <div
                key={item.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer z-10"
              >
                <div className="flex items-end justify-center gap-1 w-full h-[148px]">
                  {barMode === 'stacked' ? (
                    <div
                      className={`w-8 sm:w-10 flex flex-col-reverse rounded-t-md overflow-hidden transition-transform ${
                        isHovered ? 'scale-105 ring-2 ring-[#0056B3]/30' : ''
                      }`}
                    >
                      {item.primaryValue > 0 && (
                        <div
                          style={{ height: `${Math.max(4, pH)}px`, backgroundColor: primaryColor }}
                          className="transition-all duration-300"
                        />
                      )}
                      {secondaryLabel && (item.secondaryValue ?? 0) > 0 && (
                        <div
                          style={{ height: `${Math.max(4, sH)}px`, backgroundColor: secondaryColor }}
                          className="transition-all duration-300"
                        />
                      )}
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          height: `${item.primaryValue > 0 ? Math.max(4, pH) : 2}px`,
                          backgroundColor: item.primaryValue > 0 ? primaryColor : '#E2E8F0',
                        }}
                        className={`w-4 sm:w-5 rounded-t-md transition-all duration-300 ${
                          isHovered ? 'brightness-110 scale-y-105 origin-bottom' : ''
                        }`}
                      />
                      {secondaryLabel && (
                        <div
                          style={{
                            height: `${(item.secondaryValue ?? 0) > 0 ? Math.max(4, sH) : 2}px`,
                            backgroundColor: (item.secondaryValue ?? 0) > 0 ? secondaryColor : '#E2E8F0',
                          }}
                          className={`w-4 sm:w-5 rounded-t-md transition-all duration-300 ${
                            isHovered ? 'brightness-110 scale-y-105 origin-bottom' : ''
                          }`}
                        />
                      )}
                    </>
                  )}
                </div>
                <div className="mt-1.5 text-[11px] font-bold text-slate-700 whitespace-nowrap">{item.label}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. VERTICAL BAR CHART (THÂM NIÊN, TÀI SẢN, BIỂU MẪU THEO NHÓM)
// =========================================================================
export interface VerticalBarItem {
  key: string;
  label: string;
  value: number;
  subLabel?: string;
  color: string;
}

interface VerticalBarChartProps {
  items: VerticalBarItem[];
  formatValue?: (val: number) => string;
  emptyText?: string;
  height?: number;
}

export const VerticalBarChart: React.FC<VerticalBarChartProps> = ({
  items,
  formatValue = (v) => String(v),
  emptyText = 'Chưa có dữ liệu thống kê',
  height = 175,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = items.reduce((sum, i) => sum + i.value, 0);

  if (!items || items.length === 0 || total === 0) {
    return (
      <div className="flex items-center justify-center text-sm text-slate-400" style={{ height }}>
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const barMaxH = Math.max(90, height - 56);

  return (
    <div className="flex items-end gap-2.5 sm:gap-3 pt-4" style={{ minHeight: `${height}px` }}>
      {items.map((item) => {
        const barH = item.value > 0 ? Math.max(8, Math.round((item.value / maxVal) * barMaxH)) : 3;
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
        const isHovered = hoveredKey === item.key;

        return (
          <div
            key={item.key}
            onMouseEnter={() => setHoveredKey(item.key)}
            onMouseLeave={() => setHoveredKey(null)}
            className="flex-1 min-w-0 flex flex-col items-center justify-end cursor-pointer group"
          >
            <div className="text-[11px] font-extrabold text-slate-800 mb-1 tabular-nums text-center">
              {formatValue(item.value)}
              <span className="block text-[9px] font-semibold text-slate-400">{pct}%</span>
            </div>
            <div
              className={`w-full max-w-[44px] rounded-t-lg transition-all duration-300 ${
                isHovered ? 'scale-x-105 ring-2 ring-slate-300 brightness-105' : ''
              }`}
              style={{
                height: `${barH}px`,
                backgroundColor: item.value > 0 ? item.color : '#E2E8F0',
              }}
              title={`${item.label}: ${formatValue(item.value)} (${pct}%)${item.subLabel ? ` · ${item.subLabel}` : ''}`}
            />
            <div className="mt-1.5 text-[10px] sm:text-[11px] font-bold text-slate-700 text-center leading-tight truncate w-full" title={item.label}>
              {item.label}
            </div>
            {item.subLabel && (
              <div className="text-[9px] text-slate-400 truncate w-full text-center">{item.subLabel}</div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// 6. RECRUITMENT FUNNEL CHART (PHỄU TUYỂN DỤNG)
// =========================================================================
export interface FunnelStageItem {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface FunnelChartProps {
  stages: FunnelStageItem[];
  emptyText?: string;
}

export const FunnelChart: React.FC<FunnelChartProps> = ({
  stages,
  emptyText = 'Chưa có ứng viên nào trong phễu tuyển dụng',
}) => {
  const total = stages.reduce((sum, s) => sum + s.value, 0);
  const maxVal = Math.max(1, ...stages.map((s) => s.value));

  if (!stages || stages.length === 0 || total === 0) {
    return (
      <div className="h-[190px] flex items-center justify-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {stages.map((stage, idx) => {
        const widthPct = Math.max(12, Math.round((stage.value / maxVal) * 100));
        const sharePct = total > 0 ? Math.round((stage.value / total) * 100) : 0;

        return (
          <div key={stage.key} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className="col-span-4 sm:col-span-3 font-bold text-slate-700 truncate flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold text-slate-400 w-4">{idx + 1}.</span>
              <span className="truncate">{stage.label}</span>
            </div>
            <div className="col-span-6 sm:col-span-7">
              <div className="w-full h-6 bg-slate-100 rounded-lg overflow-hidden flex items-center">
                <div
                  className="h-full rounded-lg transition-all duration-300 flex items-center justify-end pr-2 text-[11px] font-extrabold text-white shadow-2xs"
                  style={{ width: `${stage.value > 0 ? widthPct : 0}%`, backgroundColor: stage.color, minWidth: stage.value > 0 ? '28px' : '0px' }}
                >
                  {stage.value > 0 ? stage.value : ''}
                </div>
              </div>
            </div>
            <div className="col-span-2 text-right tabular-nums">
              <span className="font-extrabold text-slate-900">{stage.value}</span>
              <span className="text-[10px] text-slate-400 ml-1">({sharePct}%)</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// 7. STACKED / DUAL HORIZONTAL BAR CHART (QUỸ PHÉP & ĐÀO TẠO THEO BỘ PHẬN)
// =========================================================================
export interface StackedHorizontalRow {
  key: string;
  label: string;
  rightMeta: string;
  primaryPct: number;
  primaryColor: string;
  primaryTitle?: string;
  secondaryPct?: number;
  secondaryColor?: string;
  secondaryTitle?: string;
}

interface StackedHorizontalBarChartProps {
  rows: StackedHorizontalRow[];
  legend: Array<{ label: string; color: string }>;
  mode?: 'stacked' | 'dual';
  emptyText?: string;
}

export const StackedHorizontalBarChart: React.FC<StackedHorizontalBarChartProps> = ({
  rows,
  legend,
  mode = 'stacked',
  emptyText = 'Chưa có dữ liệu theo bộ phận',
}) => {
  if (!rows || rows.length === 0) {
    return (
      <div className="h-[180px] flex items-center justify-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3.5 text-xs font-semibold text-slate-600">
        {legend.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: l.color }} />
            {l.label}
          </span>
        ))}
      </div>

      <div className="space-y-3">
        {rows.slice(0, 8).map((row) => (
          <div key={row.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 truncate">{row.label}</span>
              <span className="text-[11px] font-semibold text-slate-600 shrink-0 tabular-nums">{row.rightMeta}</span>
            </div>

            {mode === 'stacked' ? (
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
                <div
                  className="h-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, row.primaryPct))}%`, backgroundColor: row.primaryColor }}
                  title={row.primaryTitle}
                />
                {row.secondaryPct !== undefined && (
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100 - Math.min(100, row.primaryPct), Math.max(0, row.secondaryPct))}%`,
                      backgroundColor: row.secondaryColor || '#CBD5E1',
                    }}
                    title={row.secondaryTitle}
                  />
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(2, row.primaryPct))}%`, backgroundColor: row.primaryColor }}
                    title={row.primaryTitle}
                  />
                </div>
                {row.secondaryPct !== undefined && (
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(2, row.secondaryPct))}%`,
                        backgroundColor: row.secondaryColor || '#16A34A',
                      }}
                      title={row.secondaryTitle}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// =========================================================================
// 8. AREA LINE TREND CHART (XU HƯỚNG BÁO CÁO CÔNG VIỆC 14 NGÀY)
// =========================================================================
export interface AreaTrendPoint {
  label: string;
  subLabel?: string;
  value: number;
  secondaryValue?: number;
  isWeekend?: boolean;
  detailText?: string;
}

interface AreaLineTrendChartProps {
  data: AreaTrendPoint[];
  color?: string;
  valueSuffix?: string;
  maxFixed?: number;
  emptyText?: string;
}

export const AreaLineTrendChart: React.FC<AreaLineTrendChartProps> = ({
  data,
  color = '#0056B3',
  valueSuffix = '%',
  maxFixed = 100,
  emptyText = 'Chưa có dữ liệu xu hướng',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  const maxVal = maxFixed || Math.max(1, ...data.map((d) => d.value));
  const svgW = 560;
  const svgH = 148;
  const padX = 16;
  const padTop = 14;
  const padBottom = 10;
  const usableW = svgW - padX * 2;
  const usableH = svgH - padTop - padBottom;

  const pts = data.map((d, i) => {
    const x = data.length === 1 ? svgW / 2 : padX + (i / (data.length - 1)) * usableW;
    const ratio = Math.min(1, Math.max(0, d.value / maxVal));
    const y = padTop + (1 - ratio) * usableH;
    return { x, y, item: d };
  });

  const lineStr = pts.map((p) => `${p.x},${p.y}`).join(' ');
  const areaStr = `${pts[0].x},${svgH - padBottom} ${lineStr} ${pts[pts.length - 1].x},${svgH - padBottom}`;
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const gradId = `sbAreaGrad_${color.replace('#', '')}`;

  return (
    <div className="space-y-2.5">
      <div className="min-h-[22px] flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-500">Tỷ lệ hoàn thành theo từng ngày</span>
        {hovered ? (
          <span className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-slate-800 font-semibold">
            <strong>{hovered.label}</strong>
            <span style={{ color }}>
              {hovered.value}
              {valueSuffix}
            </span>
            {hovered.detailText && <span className="text-slate-500">· {hovered.detailText}</span>}
          </span>
        ) : (
          <span className="text-slate-400">Di chuột vào điểm để xem chi tiết</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[460px]">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[155px] overflow-visible">
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.28" />
                <stop offset="100%" stopColor={color} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((r) => {
              const y = padTop + (1 - r) * usableH;
              return (
                <g key={r}>
                  <line x1={padX} y1={y} x2={svgW - padX} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                  <text x={2} y={y + 3} fontSize="9" fill="#94A3B8" fontWeight="600">
                    {Math.round(maxVal * r)}
                    {valueSuffix}
                  </text>
                </g>
              );
            })}

            <polygon points={areaStr} fill={`url(#${gradId})`} />
            <polyline
              fill="none"
              stroke={color}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={lineStr}
            />

            {pts.map((p, idx) => (
              <g
                key={idx}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <circle cx={p.x} cy={p.y} r="10" fill="transparent" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoveredIdx === idx ? 5.5 : 3.6}
                  fill="#ffffff"
                  stroke={p.item.isWeekend ? '#94A3B8' : color}
                  strokeWidth="2.4"
                />
              </g>
            ))}
          </svg>

          <div className="flex items-center justify-between px-2 mt-1">
            {data.map((d, idx) => (
              <div
                key={d.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="text-center cursor-pointer flex-1"
              >
                <div className={`text-[10px] font-bold ${d.isWeekend ? 'text-slate-400' : 'text-slate-700'}`}>
                  {d.label.slice(0, 2)}
                </div>
                {d.subLabel && <div className="text-[9px] text-slate-400">{d.subLabel}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
