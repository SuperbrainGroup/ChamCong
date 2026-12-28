const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Chuẩn hóa hiển thị ngày về 1 định dạng duy nhất DD/MM/YYYY trên toàn hệ thống.
 */
export function formatDateVN(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    return `${pad2(value.getDate())}/${pad2(value.getMonth() + 1)}/${value.getFullYear()}`;
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Date-only ISO (YYYY-MM-DD) hoặc mốc 00:00:00 tránh lệch ngày do múi giờ
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]00:00:00(?:\.0+)?(?:Z)?)?$/.exec(raw);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
  }

  // Đã là D/M/YYYY hoặc DD/MM/YYYY -> chuẩn hóa thêm số 0 phía trước
  const vnDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (vnDate) {
    return `${pad2(Number(vnDate[1]))}/${pad2(Number(vnDate[2]))}/${vnDate[3]}`;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
}

/**
 * Chuẩn hóa hiển thị ngày giờ về HH:mm DD/MM/YYYY.
 */
export function formatDateTimeVN(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return typeof value === 'string' ? value : fallback;
  return `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())} ${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
}

/**
 * Chuẩn hóa khoảng ngày (nếu trùng ngày chỉ hiển thị 1 ngày).
 */
export function formatDateRangeVN(from?: string | Date | null, to?: string | Date | null): string {
  const f = formatDateVN(from, '');
  const t = formatDateVN(to, '');
  if (!f && !t) return '—';
  if (!t || f === t) return f || t;
  return `${f} → ${t}`;
}
