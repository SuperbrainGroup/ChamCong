export interface SidebarTheme {
  isDark: boolean;
  bg: string;
  borderColor: string;
  dividerColor: string;
  groupLabelColor: string;
  itemColor: string;
  itemIconColor: string;
  itemHoverBg: string;
  activeBg: string;
  activeColor: string;
  activeBarColor: string;
  cardBg: string;
  cardOpenBg: string;
  cardBorder: string;
  titleColor: string;
  subtitleColor: string;
  badgeBg: string;
  badgeColor: string;
  mutedIconColor: string;
  avatarBorderColor: string;
  scrollThumb: string;
  scrollThumbHover: string;
  scrollTrack: string;
}

const parseHexRgb = (hex?: string | null): { r: number; g: number; b: number; normalized: string } | null => {
  if (!hex) return null;
  const raw = hex.trim().replace(/^#/, '');
  let full = '';
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    full = raw.split('').map(ch => ch + ch).join('');
  } else if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    full = raw;
  } else {
    return null;
  }

  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return { r, g, b, normalized: `#${full.toUpperCase()}` };
};

const getBrightness = (r: number, g: number, b: number) => (r * 299 + g * 587 + b * 114) / 1000;

export const normalizeHexColor = (hex?: string | null, fallback = '#FFFFFF'): string => {
  return parseHexRgb(hex)?.normalized ?? fallback;
};

export const getSidebarTheme = (sidebarColor?: string | null, brandColor?: string | null): SidebarTheme => {
  const parsedBg = parseHexRgb(sidebarColor) ?? { r: 255, g: 255, b: 255, normalized: '#FFFFFF' };
  const isDark = getBrightness(parsedBg.r, parsedBg.g, parsedBg.b) < 150;

  if (isDark) {
    return {
      isDark: true,
      bg: parsedBg.normalized,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      dividerColor: 'rgba(255, 255, 255, 0.16)',
      groupLabelColor: 'rgba(255, 255, 255, 0.58)',
      itemColor: 'rgba(255, 255, 255, 0.88)',
      itemIconColor: 'rgba(255, 255, 255, 0.76)',
      itemHoverBg: 'rgba(255, 255, 255, 0.10)',
      activeBg: 'rgba(255, 255, 255, 0.18)',
      activeColor: '#FFFFFF',
      activeBarColor: '#FFFFFF',
      cardBg: 'rgba(255, 255, 255, 0.08)',
      cardOpenBg: 'rgba(255, 255, 255, 0.16)',
      cardBorder: 'rgba(255, 255, 255, 0.18)',
      titleColor: '#FFFFFF',
      subtitleColor: 'rgba(255, 255, 255, 0.72)',
      badgeBg: 'rgba(255, 255, 255, 0.18)',
      badgeColor: '#FFFFFF',
      mutedIconColor: 'rgba(255, 255, 255, 0.65)',
      avatarBorderColor: parsedBg.normalized,
      scrollThumb: 'rgba(255, 255, 255, 0.22)',
      scrollThumbHover: 'rgba(255, 255, 255, 0.40)',
      scrollTrack: parsedBg.normalized,
    };
  }

  const parsedAccent = parseHexRgb(brandColor);
  const useBrandAccent = parsedAccent && getBrightness(parsedAccent.r, parsedAccent.g, parsedAccent.b) < 190;
  const accentColor = useBrandAccent ? parsedAccent!.normalized : '#0056B3';
  const activeBgTint = parsedAccent && useBrandAccent
    ? `rgba(${parsedAccent.r}, ${parsedAccent.g}, ${parsedAccent.b}, 0.12)`
    : '#EFF6FF';
  const isPureWhite = parsedBg.r === 255 && parsedBg.g === 255 && parsedBg.b === 255;

  return {
    isDark: false,
    bg: parsedBg.normalized,
    borderColor: isPureWhite ? 'var(--neutral-200)' : 'rgba(15, 23, 42, 0.10)',
    dividerColor: isPureWhite ? 'var(--neutral-200)' : 'rgba(15, 23, 42, 0.12)',
    groupLabelColor: isPureWhite ? 'var(--neutral-400)' : 'rgba(15, 23, 42, 0.50)',
    itemColor: isPureWhite ? 'var(--neutral-700)' : '#1E293B',
    itemIconColor: isPureWhite ? 'var(--neutral-500)' : '#475569',
    itemHoverBg: isPureWhite ? 'var(--neutral-100)' : 'rgba(15, 23, 42, 0.06)',
    activeBg: activeBgTint,
    activeColor: accentColor,
    activeBarColor: accentColor,
    cardBg: isPureWhite ? '#FFFFFF' : 'rgba(255, 255, 255, 0.72)',
    cardOpenBg: activeBgTint,
    cardBorder: isPureWhite ? 'var(--neutral-200)' : 'rgba(15, 23, 42, 0.12)',
    titleColor: '#0F172A',
    subtitleColor: '#475569',
    badgeBg: activeBgTint,
    badgeColor: accentColor,
    mutedIconColor: '#64748B',
    avatarBorderColor: parsedBg.normalized,
    scrollThumb: isPureWhite ? 'rgba(15, 23, 42, 0.16)' : 'rgba(15, 23, 42, 0.22)',
    scrollThumbHover: isPureWhite ? 'rgba(15, 23, 42, 0.30)' : 'rgba(15, 23, 42, 0.38)',
    scrollTrack: parsedBg.normalized,
  };
};
