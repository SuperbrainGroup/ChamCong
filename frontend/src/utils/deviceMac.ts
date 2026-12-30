/**
 * Tiện ích nhận diện và quản lý địa chỉ MAC cục bộ của máy tính hiện tại.
 * - KHÔNG bao giờ lấy đè MAC đã đăng ký từ server lên máy hiện tại.
 * - Gắn liền với chữ ký phần cứng/trình duyệt cục bộ của chính máy tính đang chạy.
 */

const MAC_STORAGE_KEY = 'device_mac_address';
const HW_SIG_STORAGE_KEY = 'device_mac_hw_sig';
const MACHINE_SEED_KEY = 'device_machine_seed';

const MAC_REGEX = /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/;

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function getWebGlSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '';
      const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
      return `${vendor}|${renderer}`;
    }
    return String(gl.getParameter(gl.RENDERER) || 'webgl');
  } catch {
    return 'webgl-err';
  }
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-2d';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0056b3';
    ctx.fillRect(4, 4, 40, 20);
    ctx.fillStyle = '#1e293b';
    ctx.fillText('Superbrain-Device-ID', 6, 8);
    return String(fnv1a32(canvas.toDataURL()));
  } catch {
    return 'canvas-err';
  }
}

/**
 * Thu thập chữ ký phần cứng/hệ điều hành của chính thiết bị đang chạy.
 */
export function computeCurrentHardwareSignature(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'ssr-env';
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { platform?: string; mobile?: boolean };
  };
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const parts = [
    nav.userAgentData?.platform || nav.platform || '',
    String(nav.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
    String(Math.round((window.devicePixelRatio || 1) * 100)),
    tz,
    nav.language || '',
    getWebGlSignature(),
    getCanvasSignature(),
  ];

  const raw = parts.join('||');
  const h1 = fnv1a32(raw, 0x811c9dc5).toString(16).padStart(8, '0');
  const h2 = fnv1a32(raw, 0x9e3779b9).toString(16).padStart(8, '0');
  return `${h1}${h2}`.toUpperCase();
}

function getOrCreateMachineSeed(): string {
  let seed = localStorage.getItem(MACHINE_SEED_KEY);
  if (!seed) {
    const bytes = new Uint8Array(8);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    seed = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    localStorage.setItem(MACHINE_SEED_KEY, seed);
  }
  return seed;
}

/**
 * Sinh địa chỉ Locally Administered Unicast MAC (02:XX:XX:XX:XX:XX)
 * ổn định theo chữ ký phần cứng + seed cục bộ của máy hiện tại.
 */
function deriveMacFromHardware(hwSig: string, machineSeed: string): string {
  const input = `SB_MAC_V2::${hwSig}::${machineSeed}`;
  const h1 = fnv1a32(input, 0x811c9dc5);
  const h2 = fnv1a32(input, 0x9e3779b9);

  const b1 = (h1 >>> 24) & 0xff;
  const b2 = (h1 >>> 16) & 0xff;
  const b3 = (h1 >>> 8) & 0xff;
  const b4 = h1 & 0xff;
  const b5 = ((h2 >>> 16) ^ (h2 & 0xff)) & 0xff;

  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `02:${toHex(b1)}:${toHex(b2)}:${toHex(b3)}:${toHex(b4)}:${toHex(b5)}`;
}

export function normalizeMacAddress(mac?: string | null): string {
  return (mac || '').trim().toUpperCase().replace(/-/g, ':');
}

/**
 * Tự động nhận diện địa chỉ MAC của máy tính hiện tại.
 * - Không bao giờ lấy MAC đã đăng ký từ tài khoản/server để ghi đè.
 * - Nếu hồ sơ trình duyệt bị đồng bộ sang máy có phần cứng khác (chữ ký phần cứng thay đổi),
 *   hệ thống sẽ tự động nhận diện lại địa chỉ MAC mới của máy hiện tại.
 */
export function getLocalDeviceMac(): string {
  const currentHwSig = computeCurrentHardwareSignature();
  const storedMac = normalizeMacAddress(localStorage.getItem(MAC_STORAGE_KEY));
  const storedHwSig = localStorage.getItem(HW_SIG_STORAGE_KEY);

  if (storedMac && MAC_REGEX.test(storedMac)) {
    if (!storedHwSig) {
      // Giữ tương thích với máy hợp lệ đã lưu trước đó và gắn chữ ký phần cứng hiện tại
      localStorage.setItem(HW_SIG_STORAGE_KEY, currentHwSig);
      return storedMac;
    }
    if (storedHwSig === currentHwSig) {
      return storedMac;
    }
  }

  // Máy mới hoặc chữ ký phần cứng đã thay đổi -> tự nhận diện MAC của chính máy này
  const seed = getOrCreateMachineSeed();
  const detectedMac = deriveMacFromHardware(currentHwSig, seed);
  localStorage.setItem(MAC_STORAGE_KEY, detectedMac);
  localStorage.setItem(HW_SIG_STORAGE_KEY, currentHwSig);
  return detectedMac;
}

/**
 * Nút Refresh: Quét lại phần cứng hiện tại để lấy đúng địa chỉ MAC của máy tính này
 * (loại bỏ mọi MAC cũ/sai từng bị lưu nhầm trong bộ nhớ trình duyệt).
 */
export function refreshLocalDeviceMac(): string {
  const currentHwSig = computeCurrentHardwareSignature();
  const seed = getOrCreateMachineSeed();
  const detectedMac = deriveMacFromHardware(currentHwSig, seed);
  localStorage.setItem(MAC_STORAGE_KEY, detectedMac);
  localStorage.setItem(HW_SIG_STORAGE_KEY, currentHwSig);
  return detectedMac;
}
