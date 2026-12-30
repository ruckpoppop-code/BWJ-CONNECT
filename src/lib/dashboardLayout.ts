export type DashboardDisplayMode = 'standard' | 'compact' | 'wide';

export type DashboardWidgetId =
  | 'hero'
  | 'ecu_status'
  | 'quick_menus'
  | 'sensor_charts'
  | 'admin_banner'
  | 'kline_compare'
  | 'issue_report';

export type SensorChartId =
  | 'rpm_afr'
  | 'rpm'
  | 'afr'
  | 'tps'
  | 'ect'
  | 'ign'
  | 'inj'
  | 'battery'
  | 'map';

export interface LayoutItemConfig<T extends string> {
  id: T;
  visible: boolean;
  span: 'half' | 'full';
}

export type DashboardWidgetConfig = LayoutItemConfig<DashboardWidgetId>;
export type SensorChartConfig = LayoutItemConfig<SensorChartId>;

export interface DashboardLayoutState {
  displayMode: DashboardDisplayMode;
  gridColumns: 1 | 2;
  widgets: DashboardWidgetConfig[];
  sensorCharts: SensorChartConfig[];
}

export const DASHBOARD_LAYOUT_STORAGE_KEY = 'bwj_dashboard_layout_v1';

export const DASHBOARD_WIDGET_META: Record<
  DashboardWidgetId,
  { label: string; description: string; allowHalf?: boolean }
> = {
  hero: {
    label: 'แบนเนอร์และปุ่มลัด',
    description: 'โลโก้หลักและปุ่มเชื่อมต่อด่วน Bluetooth / Wi-Fi / AFR สด',
    allowHalf: false,
  },
  ecu_status: {
    label: 'สถานะกล่อง ECU',
    description: 'แสดงรหัสกล่องที่เชื่อมต่อและสถานะสาย OTG / ไร้สาย',
    allowHalf: true,
  },
  sensor_charts: {
    label: 'กราฟเซ็นเซอร์สด',
    description: 'ชุดกราฟ RPM, AFR/Lambda, TPS, ECT, ไฟจุด, เวลาฉีด, แบต และ MAP',
    allowHalf: false,
  },
  quick_menus: {
    label: 'เมนูหลักปรับจูน 1–5',
    description: 'ทางลัดเข้าหน้าคลังไฟล์ สแกนโค้ด เซ็นเซอร์ จูนรถ และกราฟวิ่ง',
    allowHalf: false,
  },
  admin_banner: {
    label: 'กล่องแอดมินออกรหัส',
    description: 'ทางลัดสร้างรหัสเข้าใช้งานลูกค้า (แสดงเฉพาะแอดมิน)',
    allowHalf: true,
  },
  kline_compare: {
    label: 'เปรียบเทียบ Log K-Line',
    description: 'เทียบเฟรมคำสั่งและผลตอบกลับของกล่อง ECU',
    allowHalf: true,
  },
  issue_report: {
    label: 'แจ้งปัญหาเข้ากลุ่ม',
    description: 'ส่งรายงานอาการรถและรหัสกล่องให้ทีมช่วยเหลือ',
    allowHalf: true,
  },
};

export const SENSOR_CHART_META: Record<
  SensorChartId,
  { label: string; shortLabel: string; unit: string; color: string }
> = {
  rpm_afr: {
    label: 'กราฟรวม RPM & AFR/Lambda',
    shortLabel: 'RPM + AFR',
    unit: '',
    color: '#22d3ee',
  },
  rpm: {
    label: 'รอบเครื่องยนต์',
    shortLabel: 'RPM',
    unit: 'rpm',
    color: '#22d3ee',
  },
  afr: {
    label: 'ส่วนผสมน้ำมัน',
    shortLabel: 'AFR / λ',
    unit: 'AFR',
    color: '#10b981',
  },
  tps: {
    label: 'ตำแหน่งคันเร่ง',
    shortLabel: 'TPS',
    unit: '%',
    color: '#fbbf24',
  },
  ect: {
    label: 'อุณหภูมิน้ำหล่อเย็น',
    shortLabel: 'ECT',
    unit: '°C',
    color: '#f97316',
  },
  ign: {
    label: 'องศาไฟจุดระเบิด',
    shortLabel: 'IGN',
    unit: '°',
    color: '#a78bfa',
  },
  inj: {
    label: 'ระยะเวลายกหัวฉีด',
    shortLabel: 'INJ',
    unit: 'ms',
    color: '#f472b6',
  },
  battery: {
    label: 'แรงดันแบตเตอรี่',
    shortLabel: 'BATT',
    unit: 'V',
    color: '#34d399',
  },
  map: {
    label: 'แรงดันท่อร่วมไอดี',
    shortLabel: 'MAP',
    unit: 'kPa',
    color: '#38bdf8',
  },
};

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayoutState = {
  displayMode: 'standard',
  gridColumns: 1,
  widgets: [
    { id: 'hero', visible: true, span: 'full' },
    { id: 'ecu_status', visible: true, span: 'full' },
    { id: 'quick_menus', visible: true, span: 'full' },
    { id: 'sensor_charts', visible: false, span: 'full' },
    { id: 'admin_banner', visible: true, span: 'full' },
    { id: 'kline_compare', visible: true, span: 'full' },
    { id: 'issue_report', visible: true, span: 'full' },
  ],
  sensorCharts: [
    { id: 'rpm_afr', visible: true, span: 'full' },
    { id: 'rpm', visible: true, span: 'half' },
    { id: 'afr', visible: true, span: 'half' },
    { id: 'tps', visible: true, span: 'half' },
    { id: 'ect', visible: true, span: 'half' },
    { id: 'ign', visible: false, span: 'half' },
    { id: 'inj', visible: false, span: 'half' },
    { id: 'battery', visible: true, span: 'half' },
    { id: 'map', visible: false, span: 'half' },
  ],
};

function mergeLayoutList<T extends string>(
  saved: unknown,
  defaults: LayoutItemConfig<T>[],
  validSet: Set<T>
): LayoutItemConfig<T>[] {
  const result: LayoutItemConfig<T>[] = [];
  const seen = new Set<T>();

  if (Array.isArray(saved)) {
    for (const raw of saved) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<LayoutItemConfig<T>>;
      if (!item.id || !validSet.has(item.id) || seen.has(item.id)) continue;
      const fallback = defaults.find((d) => d.id === item.id)!;
      result.push({
        id: item.id,
        visible: typeof item.visible === 'boolean' ? item.visible : fallback.visible,
        span: item.span === 'half' || item.span === 'full' ? item.span : fallback.span,
      });
      seen.add(item.id);
    }
  }

  for (const def of defaults) {
    if (!seen.has(def.id)) {
      result.push({ ...def });
    }
  }
  return result;
}

export function normalizeDashboardLayout(raw: unknown): DashboardLayoutState {
  if (!raw || typeof raw !== 'object') {
    return cloneDefaultDashboardLayout();
  }
  const src = raw as Partial<DashboardLayoutState>;
  const displayMode: DashboardDisplayMode =
    src.displayMode === 'compact' || src.displayMode === 'wide'
      ? src.displayMode
      : 'standard';
  const gridColumns: 1 | 2 = src.gridColumns === 2 ? 2 : 1;

  const validWidgets = new Set(Object.keys(DASHBOARD_WIDGET_META) as DashboardWidgetId[]);
  const validCharts = new Set(Object.keys(SENSOR_CHART_META) as SensorChartId[]);

  return {
    displayMode,
    gridColumns,
    widgets: mergeLayoutList(src.widgets, DEFAULT_DASHBOARD_LAYOUT.widgets, validWidgets),
    sensorCharts: mergeLayoutList(
      src.sensorCharts,
      DEFAULT_DASHBOARD_LAYOUT.sensorCharts,
      validCharts
    ),
  };
}

export function cloneDefaultDashboardLayout(): DashboardLayoutState {
  return {
    displayMode: DEFAULT_DASHBOARD_LAYOUT.displayMode,
    gridColumns: DEFAULT_DASHBOARD_LAYOUT.gridColumns,
    widgets: DEFAULT_DASHBOARD_LAYOUT.widgets.map((w) => ({ ...w })),
    sensorCharts: DEFAULT_DASHBOARD_LAYOUT.sensorCharts.map((c) => ({ ...c })),
  };
}

export function loadDashboardLayout(): DashboardLayoutState {
  if (typeof window === 'undefined') return cloneDefaultDashboardLayout();
  try {
    const raw = window.localStorage.getItem(DASHBOARD_LAYOUT_STORAGE_KEY);
    if (!raw) return cloneDefaultDashboardLayout();
    return normalizeDashboardLayout(JSON.parse(raw));
  } catch {
    return cloneDefaultDashboardLayout();
  }
}

export function saveDashboardLayout(layout: DashboardLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DASHBOARD_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage quota errors
  }
}

export function reorderItems<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = list.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveItemByOffset<T>(list: T[], index: number, delta: number): T[] {
  return reorderItems(list, index, index + delta);
}
