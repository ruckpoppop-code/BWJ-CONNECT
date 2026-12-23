import { MenuId } from '../types/remap';

export type CustomizableMenuId =
  | 'home'
  | 'menu4_tuning'
  | 'menu2_dtc'
  | 'menu3_sensors'
  | 'menu1_vault'
  | 'menu5_graph'
  | 'menu6_3d';

export type MenuThemeColorMap = Record<CustomizableMenuId, string>;

export interface AccentPreset {
  id: string;
  label: string;
  hex: string;
}

export interface TableColorGradientConfig {
  presetId: string;
  richColor: string;
  idealColor: string;
  leanColor: string;
  intensityPct: number;
}

export interface TableGradientPreset {
  id: string;
  label: string;
  richColor: string;
  idealColor: string;
  leanColor: string;
  intensityPct: number;
}

const MENU_COLORS_STORAGE_KEY = 'bwj_menu_accent_colors_v1';
const TABLE_GRADIENT_STORAGE_KEY = 'bwj_table_gradient_config_v1';

export const CUSTOMIZABLE_MENU_ORDER: Array<{
  id: CustomizableMenuId;
  shortLabel: string;
  title: string;
}> = [
  { id: 'home', shortLabel: 'หน้าหลัก', title: 'หน้าหลัก · ภาพรวม & GPS' },
  { id: 'menu4_tuning', shortLabel: 'หัวข้อ 1', title: '1. ปรับจูนเครื่องยนต์' },
  { id: 'menu1_vault', shortLabel: 'หัวข้อ 1.1', title: '1.1 คลังไฟล์จูน' },
  { id: 'menu2_dtc', shortLabel: 'หัวข้อ 2', title: '2. เช็คโค้ด DTC' },
  { id: 'menu3_sensors', shortLabel: 'หัวข้อ 3', title: '3. ตาราง AF & เซ็นเซอร์' },
  { id: 'menu5_graph', shortLabel: 'หัวข้อ 4', title: '4. กราฟผลการวิ่ง' },
  { id: 'menu6_3d', shortLabel: 'หัวข้อ 5', title: '5. กราฟ 3D (TunerPro)' },
];

export const DEFAULT_MENU_COLORS: MenuThemeColorMap = {
  home: '#10b981',
  menu4_tuning: '#8b5cf6',
  menu2_dtc: '#10b981',
  menu3_sensors: '#06b6d4',
  menu1_vault: '#10b981',
  menu5_graph: '#f59e0b',
  menu6_3d: '#38bdf8',
};

export const MENU_ACCENT_PRESETS: AccentPreset[] = [
  { id: 'emerald', label: 'เขียวเรซซิ่ง', hex: '#10b981' },
  { id: 'violet', label: 'ม่วงคาร์บอน', hex: '#8b5cf6' },
  { id: 'cyan', label: 'ฟ้าไซอัน', hex: '#06b6d4' },
  { id: 'blue', label: 'น้ำเงินแข่ง', hex: '#3b82f6' },
  { id: 'red', label: 'แดงซูเปอร์ไบค์', hex: '#ef4444' },
  { id: 'orange', label: 'ส้มโมโต', hex: '#f97316' },
  { id: 'amber', label: 'ทองอำพัน', hex: '#f59e0b' },
  { id: 'pink', label: 'ชมพูนีออน', hex: '#ec4899' },
];

export const DEFAULT_TABLE_GRADIENT: TableColorGradientConfig = {
  presetId: 'dyno-standard',
  richColor: '#2563eb',
  idealColor: '#10b981',
  leanColor: '#ef4444',
  intensityPct: 68,
};

export const TABLE_GRADIENT_PRESETS: TableGradientPreset[] = [
  {
    id: 'dyno-standard',
    label: 'มาตรฐานสากล (น้ำเงินหนา · เขียวพอดี · แดงบาง)',
    richColor: '#2563eb',
    idealColor: '#10b981',
    leanColor: '#ef4444',
    intensityPct: 68,
  },
  {
    id: 'bwj-carbon',
    label: 'ม่วงคาร์บอน (ม่วงหนา · เทาเข้มพอดี · ฟ้าครามบาง)',
    richColor: '#8b5cf6',
    idealColor: '#1e1b2e',
    leanColor: '#0284c7',
    intensityPct: 82,
  },
  {
    id: 'thermal-race',
    label: 'เรซซิ่งความร้อน (แดงหนา · ทองพอดี · ฟ้าบาง)',
    richColor: '#dc2626',
    idealColor: '#d97706',
    leanColor: '#0284c7',
    intensityPct: 66,
  },
  {
    id: 'pit-neon',
    label: 'พิทไนท์ (ชมพูหนา · เขียวมิ้นต์พอดี · เหลืองบาง)',
    richColor: '#db2777',
    idealColor: '#0d9488',
    leanColor: '#eab308',
    intensityPct: 64,
  },
];

export function normalizeHexColor(input: string, fallback = '#10b981'): string {
  const cleaned = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[1];
    const g = cleaned[2];
    const b = cleaned[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHexColor(hex);
  return {
    r: parseInt(safe.slice(1, 3), 16),
    g: parseInt(safe.slice(3, 5), 16),
    b: parseInt(safe.slice(5, 7), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g)
    .toString(16)
    .padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

export function mixHexColors(hexA: string, hexB: string, ratioB: number): string {
  const t = Math.max(0, Math.min(1, ratioB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function getContrastTextColor(bgHex: string): '#040806' | '#ffffff' {
  const lum = getRelativeLuminance(bgHex);
  return lum > 0.34 ? '#040806' : '#ffffff';
}

export function resolveCustomizableMenuId(menuId: MenuId): CustomizableMenuId {
  if (
    menuId === 'home' ||
    menuId === 'menu4_tuning' ||
    menuId === 'menu2_dtc' ||
    menuId === 'menu3_sensors' ||
    menuId === 'menu1_vault' ||
    menuId === 'menu5_graph' ||
    menuId === 'menu6_3d'
  ) {
    return menuId;
  }
  return 'home';
}

export function loadMenuThemeColors(): MenuThemeColorMap {
  try {
    const raw = window.localStorage.getItem(MENU_COLORS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MENU_COLORS };
    const parsed = JSON.parse(raw) as Partial<MenuThemeColorMap>;
    const next: MenuThemeColorMap = { ...DEFAULT_MENU_COLORS };
    (Object.keys(DEFAULT_MENU_COLORS) as CustomizableMenuId[]).forEach((key) => {
      if (typeof parsed[key] === 'string') {
        next[key] = normalizeHexColor(parsed[key]!, DEFAULT_MENU_COLORS[key]);
      }
    });
    return next;
  } catch {
    return { ...DEFAULT_MENU_COLORS };
  }
}

export function saveMenuThemeColors(colors: MenuThemeColorMap): void {
  try {
    window.localStorage.setItem(MENU_COLORS_STORAGE_KEY, JSON.stringify(colors));
  } catch {
    // ignore storage errors
  }
}

export function loadTableGradientConfig(): TableColorGradientConfig {
  try {
    const raw = window.localStorage.getItem(TABLE_GRADIENT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TABLE_GRADIENT };
    const parsed = JSON.parse(raw) as Partial<TableColorGradientConfig>;
    return {
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'custom',
      richColor: normalizeHexColor(
        parsed.richColor ?? '',
        DEFAULT_TABLE_GRADIENT.richColor
      ),
      idealColor: normalizeHexColor(
        parsed.idealColor ?? '',
        DEFAULT_TABLE_GRADIENT.idealColor
      ),
      leanColor: normalizeHexColor(
        parsed.leanColor ?? '',
        DEFAULT_TABLE_GRADIENT.leanColor
      ),
      intensityPct:
        typeof parsed.intensityPct === 'number' && Number.isFinite(parsed.intensityPct)
          ? Math.max(30, Math.min(100, Math.round(parsed.intensityPct)))
          : DEFAULT_TABLE_GRADIENT.intensityPct,
    };
  } catch {
    return { ...DEFAULT_TABLE_GRADIENT };
  }
}

export function saveTableGradientConfig(config: TableColorGradientConfig): void {
  try {
    window.localStorage.setItem(TABLE_GRADIENT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

/**
 * Generates inline CSS custom properties that recolor Tailwind v4 emerald/purple/violet
 * accent tokens as well as custom carbon surfaces cleanly to any customer-picked hex color.
 */
export function buildAccentThemeCssVars(accentHex: string): Record<string, string> {
  const base = normalizeHexColor(accentHex);
  const { r, g, b } = hexToRgb(base);

  // Ensure buttons paired with dark text stay readable, and buttons paired with white text stay crisp
  const lum = getRelativeLuminance(base);
  const brightPrimaryBg = lum < 0.26 ? mixHexColors(base, '#ffffff', 0.24) : base;
  const deepPrimaryBg = lum > 0.26 ? mixHexColors(base, '#000000', 0.34) : base;

  return {
    '--bwj-accent': base,
    '--bwj-accent-rgb': `${r}, ${g}, ${b}`,
    '--bwj-accent-text': mixHexColors(base, '#ffffff', 0.45),
    '--bwj-accent-soft': mixHexColors(base, '#ffffff', 0.65),
    '--bwj-accent-deep': mixHexColors(base, '#040605', 0.84),
    '--bwj-accent-contrast': getContrastTextColor(base),

    // Dynamic Tailwind v4 theme token overrides scoped cleanly inside themed views
    '--color-emerald-200': mixHexColors(base, '#ffffff', 0.68),
    '--color-emerald-300': mixHexColors(base, '#ffffff', 0.48),
    '--color-emerald-400': mixHexColors(base, '#ffffff', 0.22),
    '--color-emerald-500': brightPrimaryBg,
    '--color-emerald-600': deepPrimaryBg,
    '--color-emerald-950': mixHexColors(base, '#030605', 0.84),

    '--color-purple-200': mixHexColors(base, '#ffffff', 0.68),
    '--color-purple-300': mixHexColors(base, '#ffffff', 0.48),
    '--color-purple-400': mixHexColors(base, '#ffffff', 0.22),
    '--color-purple-500': base,
    '--color-purple-600': deepPrimaryBg,
    '--color-purple-950': mixHexColors(base, '#05030a', 0.84),

    '--color-violet-500': mixHexColors(base, '#ffffff', 0.14),
    '--color-violet-600': deepPrimaryBg,
  };
}

/**
 * Computes interpolated cell background, border, and WCAG text color for tuning tables.
 * position in [-1, 1]:
 *   -1 = หนาสุด (Rich / +Fuel / Advance)
 *    0 = พอดี / ค่ากลาง (Ideal / Balanced / Stock)
 *   +1 = บางสุด (Lean / -Fuel / Retard)
 */
export function getTableGradientCellStyle(
  position: number,
  gradient: TableColorGradientConfig
): {
  backgroundColor: string;
  color: string;
  borderColor: string;
  zoneLabel: 'หนา' | 'พอดี' | 'บาง';
} {
  const pos = Math.max(-1, Math.min(1, Number.isFinite(position) ? position : 0));
  const rawHex =
    pos < 0
      ? mixHexColors(gradient.idealColor, gradient.richColor, Math.abs(pos))
      : mixHexColors(gradient.idealColor, gradient.leanColor, pos);

  const intensity = Math.max(0.28, Math.min(1, gradient.intensityPct / 100));
  // Dark carbon canvas blend so cell intensity feels rich without eye strain
  const bgHex = mixHexColors('#07060b', rawHex, intensity);
  const borderHex = mixHexColors('#181624', rawHex, Math.min(0.65, intensity * 0.65));
  const textHex = getRelativeLuminance(bgHex) > 0.3 ? '#050708' : '#f8fafc';

  const zoneLabel: 'หนา' | 'พอดี' | 'บาง' =
    pos <= -0.22 ? 'หนา' : pos >= 0.22 ? 'บาง' : 'พอดี';

  return {
    backgroundColor: bgHex,
    color: textHex,
    borderColor: borderHex,
    zoneLabel,
  };
}

/**
 * Maps Fuel Trim (%), Ignition offset (°), or AFR/Lambda values onto [-1 (หนา) .. 0 (พอดี) .. +1 (บาง)].
 */
export function mapTuningValueToGradientPos(
  rawValue: number,
  mode: 'FUEL_TRIM' | 'TARGET_AFR' | 'IGNITION'
): number {
  if (!Number.isFinite(rawValue)) return 0;

  if (mode === 'TARGET_AFR') {
    // Rich (<13.4) -> negative (-1 at 11.2), Ideal (~13.4) -> 0, Lean (>13.4) -> positive (+1 at 16.0)
    if (rawValue < 13.4) {
      return -Math.min(1, (13.4 - rawValue) / 2.2);
    }
    if (rawValue > 13.8) {
      return Math.min(1, (rawValue - 13.8) / 2.4);
    }
    return 0;
  }

  if (mode === 'IGNITION') {
    // Advance (+) -> toward richColor end (-1 at +14°), Stock 0° -> idealColor (0), Retard (-) -> toward leanColor (+1 at -10°)
    if (rawValue > 0) {
      return -Math.min(1, rawValue / 14);
    }
    if (rawValue < 0) {
      return Math.min(1, Math.abs(rawValue) / 10);
    }
    return 0;
  }

  // FUEL_TRIM (%)
  if (rawValue > 0) {
    return -Math.min(1, rawValue / 22);
  }
  if (rawValue < 0) {
    return Math.min(1, Math.abs(rawValue) / 15);
  }
  return 0;
}

export function mapLiveAfrToGradientPos(
  afrVal: number,
  deltaVal: number | null,
  isDeltaMode: boolean
): number {
  if (isDeltaMode && deltaVal !== null) {
    // delta < 0 means richer than target -> negative (หนา)
    // delta > 0 means leaner than target -> positive (บาง)
    if (Math.abs(deltaVal) <= 0.22) return 0;
    if (deltaVal < 0) return -Math.min(1, Math.abs(deltaVal) / 1.8);
    return Math.min(1, deltaVal / 1.8);
  }

  // Standard AFR measured scale:
  // < 13.2 = Rich (หนา), 13.2–14.2 = Ideal (พอดี/แรงบิด), > 14.2 = Lean (บาง)
  if (afrVal < 13.2) {
    return -Math.min(1, (13.2 - afrVal) / 2.0);
  }
  if (afrVal > 14.2) {
    return Math.min(1, (afrVal - 14.2) / 2.0);
  }
  return 0;
}
