import { FormCategory, FormFieldSchema, FormSubmissionStatus } from '../types';

export const FORM_CATEGORY_META: Record<FormCategory, { label: string; badgeClass: string; color: string }> = {
  FINANCE: {
    label: 'Tài chính / Kế toán',
    badgeClass: 'bg-blue-50 text-[#0056B3] border-blue-200',
    color: '#0056B3',
  },
  WAREHOUSE: {
    label: 'Kho / Tài sản',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    color: '#D97706',
  },
  HR: {
    label: 'Nhân sự / Hành chính',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    color: '#7C3AED',
  },
  ACADEMIC: {
    label: 'Đào tạo / Tuyển sinh',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    color: '#059669',
  },
};

export const FORM_STATUS_META: Record<FormSubmissionStatus, { label: string; badgeClass: string }> = {
  PRINTED_PENDING: {
    label: 'Chờ ký tươi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  SIGNED_APPROVED: {
    label: 'Đã ký duyệt',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  REJECTED: {
    label: 'Từ chối',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  CANCELLED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export const SYSTEM_TEMPLATE_TOKENS = [
  { token: '{{ho_ten_nv}}', label: 'Họ tên nhân viên' },
  { token: '{{ma_nv}}', label: 'Mã nhân viên' },
  { token: '{{phong_ban}}', label: 'Phòng ban' },
  { token: '{{chuc_vu}}', label: 'Chức vụ' },
  { token: '{{co_so}}', label: 'Cơ sở / Đơn vị' },
  { token: '{{ten_cong_ty}}', label: 'Tên công ty' },
  { token: '{{dia_chi_cong_ty}}', label: 'Địa chỉ hội sở / công ty' },
  { token: '{{hotline_cong_ty}}', label: 'Hotline hội sở / công ty' },
  { token: '{{logo_cong_ty}}', label: 'Logo công ty' },
  { token: '{{ma_bieu_mau}}', label: 'Mã biểu mẫu' },
  { token: '{{ma_phieu}}', label: 'Số phiếu tự động' },
  { token: '{{tieu_de_phieu}}', label: 'Trích yếu nội dung' },
  { token: '{{ngay_lap}}', label: 'Ngày lập phiếu' },
  { token: '{{tong_tien}}', label: 'Tổng số tiền (Số)' },
  { token: '{{tong_tien_bang_chu}}', label: 'Tổng số tiền (Bằng chữ)' },
  { token: '{{danh_sach_dinh_kem}}', label: 'Danh sách file đính kèm' },
  { token: '{{ma_qr}}', label: 'Mã QR đối chiếu' },
];

export const parseFieldsSchema = (json?: string | null): FormFieldSchema[] => {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const slugifyFieldKey = (label: string): string => {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'truong_du_lieu';
};

export const formatVnd = (amount?: number | null): string => {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '0';
  return Math.round(amount).toLocaleString('vi-VN');
};

export const resolveStorageUrl = (url?: string | null): string => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  const envBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
  return envBase ? `${envBase}${url.startsWith('/') ? url : `/${url}`}` : url;
};

export const formatDateTimeVi = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
};

export const numberToVietnameseWords = (amount: number): string => {
  const n = Math.round(Math.abs(amount || 0));
  if (n === 0) return 'Không đồng';

  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const scales = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  const readThree = (num: number, showLeadingZero: boolean): string => {
    const hundreds = Math.floor(num / 100);
    const tens = Math.floor((num % 100) / 10);
    const ones = num % 10;
    const parts: string[] = [];

    if (hundreds > 0 || showLeadingZero) parts.push(`${digits[hundreds]} trăm`);
    if (tens > 1) {
      parts.push(`${digits[tens]} mươi`);
      if (ones === 1) parts.push('mốt');
      else if (ones === 4) parts.push('tư');
      else if (ones === 5) parts.push('lăm');
      else if (ones > 0) parts.push(digits[ones]);
    } else if (tens === 1) {
      parts.push('mười');
      if (ones === 5) parts.push('lăm');
      else if (ones > 0) parts.push(digits[ones]);
    } else if (ones > 0) {
      if (hundreds > 0 || showLeadingZero) parts.push('lẻ');
      parts.push(digits[ones]);
    }
    return parts.join(' ');
  };

  const groups: number[] = [];
  let temp = n;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const text = readThree(g, i < groups.length - 1);
    const scale = scales[i] || '';
    out.push(scale ? `${text} ${scale}` : text);
  }

  const joined = out.join(' ').trim();
  if (!joined) return 'Không đồng';
  const cap = joined.charAt(0).toUpperCase() + joined.slice(1);
  return `${amount < 0 ? 'Âm ' : ''}${cap} đồng chẵn`;
};

export const buildCompanyHeaderSnippet = (): string => `
<table class="form-header-table">
  <tr>
    <td style="width:62%;vertical-align:top;">
      <div class="company-brand-row">
        {{logo_cong_ty}}
        <div>
          <div class="company-name">{{ten_cong_ty}}</div>
          <div class="company-sub">Cơ sở / Đơn vị: {{co_so}}</div>
        </div>
      </div>
    </td>
    <td style="width:38%;vertical-align:top;text-align:right;">
      <div class="form-meta-box">
        <div><strong>Mẫu số:</strong> {{ma_bieu_mau}}</div>
        <div><strong>Số phiếu:</strong> <span class="code-highlight">{{ma_phieu}}</span></div>
        <div><strong>Ngày lập:</strong> {{ngay_lap}}</div>
        <div class="qr-wrap">{{ma_qr}}</div>
      </div>
    </td>
  </tr>
</table>
`.trim();

export const buildSignatureBlockSnippet = (cols: 2 | 3 | 4): string => {
  if (cols === 2) {
    return `
<table class="signature-table cols-2">
  <tr>
    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
    <td><strong>Người phê duyệt</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
  </tr>
</table>`.trim();
  }
  if (cols === 3) {
    return `
<table class="signature-table cols-3">
  <tr>
    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
    <td><strong>Trưởng bộ phận / Kiểm tra</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
    <td><strong>Ban Giám Đốc</strong><div class="sig-note">(Ký duyệt)</div><div class="sig-space"></div></td>
  </tr>
</table>`.trim();
  }
  return `
<table class="signature-table cols-4">
  <tr>
    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
    <td><strong>Trưởng bộ phận</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
    <td><strong>Kế toán kiểm tra</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
    <td><strong>Ban Giám Đốc</strong><div class="sig-note">(Ký duyệt)</div><div class="sig-space"></div></td>
  </tr>
</table>`.trim();
};

export const buildStarterPrintTemplateHtml = (
  title: string,
  fields: FormFieldSchema[],
  hasAmountField: boolean
): string => {
  const fieldRows = fields
    .map((f) =>
      f.type === 'LINE_ITEMS'
        ? `<div class="section-block"><div class="section-label">${f.label}:</div>{{${f.key}}}</div>`
        : `<div class="section-block"><strong>${f.label}:</strong> {{${f.key}}}</div>`
    )
    .join('\n');

  const amountBlock = hasAmountField
    ? `\n<div class="amount-summary-box">\n  <div><strong>Tổng số tiền:</strong> <span class="amount-number">{{tong_tien}} VNĐ</span></div>\n  <div><strong>Bằng chữ:</strong> <em>{{tong_tien_bang_chu}}</em></div>\n  <div><strong>Chứng từ đính kèm:</strong> {{danh_sach_dinh_kem}}</div>\n</div>`
    : '';

  return `${buildCompanyHeaderSnippet()}

<h1 class="doc-title">${(title || 'BIỂU MẪU ĐỀ XUẤT').toUpperCase()}</h1>
<div class="doc-subtitle">Trích yếu: {{tieu_de_phieu}}</div>

<table class="info-grid">
  <tr>
    <td style="width:50%;"><strong>Người đề nghị:</strong> {{ho_ten_nv}}</td>
    <td style="width:50%;"><strong>Mã nhân viên:</strong> {{ma_nv}}</td>
  </tr>
  <tr>
    <td><strong>Phòng ban:</strong> {{phong_ban}}</td>
    <td><strong>Chức vụ:</strong> {{chuc_vu}}</td>
  </tr>
</table>

${fieldRows}${amountBlock}

${buildSignatureBlockSnippet(4)}`;
};
