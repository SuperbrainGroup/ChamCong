import { EmployeeSeniority } from '../types';

export const formatDateDdMmYyyy = (value?: string | null): string => {
  if (!value) return '—';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

export const getLocalTodayIso = (): string => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

export const calculateSeniorityLocal = (
  startDateIso?: string | null,
  endDateIso?: string | null,
  asOfDateIso?: string | null
): EmployeeSeniority => {
  const targetIso = (asOfDateIso || getLocalTodayIso()).slice(0, 10);
  const parseLocal = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };

  if (!startDateIso) {
    return {
      years: 0,
      months: 0,
      days: 0,
      totalMonths: 0,
      totalDays: 0,
      totalYearsDecimal: 0,
      displayText: 'Chưa xác định',
      fullDisplayText: 'Chưa xác định',
      bonusAnnualLeaveDays: 0,
      tierCode: 'NOT_STARTED',
      tierLabel: 'Chưa bắt đầu',
      referenceDate: targetIso,
    };
  }

  const start = parseLocal(startDateIso.slice(0, 10));
  const target = parseLocal(targetIso);
  let ref = target;
  let refIso = targetIso;
  if (endDateIso) {
    const end = parseLocal(endDateIso.slice(0, 10));
    if (end.getTime() < target.getTime()) {
      ref = end;
      refIso = endDateIso.slice(0, 10);
    }
  }

  if (ref.getTime() < start.getTime()) {
    return {
      years: 0,
      months: 0,
      days: 0,
      totalMonths: 0,
      totalDays: 0,
      totalYearsDecimal: 0,
      displayText: 'Chưa bắt đầu',
      fullDisplayText: 'Chưa bắt đầu',
      bonusAnnualLeaveDays: 0,
      tierCode: 'NOT_STARTED',
      tierLabel: 'Chưa bắt đầu',
      referenceDate: refIso,
    };
  }

  const addYears = (d: Date, yrs: number) => {
    const targetYear = d.getFullYear() + yrs;
    const month = d.getMonth();
    const maxDay = new Date(targetYear, month + 1, 0).getDate();
    return new Date(targetYear, month, Math.min(d.getDate(), maxDay));
  };

  const addMonths = (d: Date, mos: number) => {
    const total = d.getFullYear() * 12 + d.getMonth() + mos;
    const targetYear = Math.floor(total / 12);
    const month = total % 12;
    const maxDay = new Date(targetYear, month + 1, 0).getDate();
    return new Date(targetYear, month, Math.min(d.getDate(), maxDay));
  };

  let years = ref.getFullYear() - start.getFullYear();
  if (addYears(start, years).getTime() > ref.getTime()) years--;
  const afterYears = addYears(start, years);

  let months = (ref.getFullYear() - afterYears.getFullYear()) * 12 + (ref.getMonth() - afterYears.getMonth());
  if (addMonths(afterYears, months).getTime() > ref.getTime()) months--;
  const afterMonths = addMonths(afterYears, months);

  const days = Math.round((ref.getTime() - afterMonths.getTime()) / 86400000);
  const totalDays = Math.round((ref.getTime() - start.getTime()) / 86400000);
  const totalMonths = years * 12 + months;
  const totalYearsDecimal = Math.round((totalDays / 365.25) * 10) / 10;

  const fullParts: string[] = [];
  if (years > 0) fullParts.push(`${years} năm`);
  if (months > 0) fullParts.push(`${months} tháng`);
  if (days > 0 || fullParts.length === 0) fullParts.push(`${days} ngày`);

  const shortDisplay =
    years > 0
      ? months > 0
        ? `${years} năm ${months} tháng`
        : `${years} năm`
      : months > 0
        ? days > 0
          ? `${months} tháng ${days} ngày`
          : `${months} tháng`
        : `${days} ngày`;

  let tierCode: EmployeeSeniority['tierCode'] = 'UNDER_3M';
  let tierLabel = 'Dưới 3 tháng';
  if (years >= 5) {
    tierCode = 'Y5_PLUS';
    tierLabel = 'Từ 5 năm trở lên';
  } else if (years >= 3) {
    tierCode = 'Y3_TO_5Y';
    tierLabel = '3 – 5 năm';
  } else if (years >= 1) {
    tierCode = 'Y1_TO_3Y';
    tierLabel = '1 – 3 năm';
  } else if (totalMonths >= 3) {
    tierCode = 'M3_TO_1Y';
    tierLabel = '3 – 12 tháng';
  }

  return {
    years,
    months,
    days,
    totalMonths,
    totalDays,
    totalYearsDecimal,
    displayText: shortDisplay,
    fullDisplayText: fullParts.join(' '),
    bonusAnnualLeaveDays: Math.floor(years / 5),
    tierCode,
    tierLabel,
    referenceDate: refIso,
  };
};

export const getSeniorityBadgeStyle = (tierCode?: string): { bg: string; color: string; border: string } => {
  switch (tierCode) {
    case 'Y5_PLUS':
      return { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' };
    case 'Y3_TO_5Y':
      return { bg: '#EFF6FF', color: '#0056B3', border: '#BFDBFE' };
    case 'Y1_TO_3Y':
      return { bg: '#F0F9FF', color: '#0369A1', border: '#BAE6FD' };
    case 'M3_TO_1Y':
      return { bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' };
    case 'NOT_STARTED':
      return { bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1' };
    default:
      return { bg: '#F3E8FF', color: '#6B21A8', border: '#DDD6FE' };
  }
};
