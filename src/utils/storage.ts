import {
  INITIAL_BWJ_RUNS,
  INITIAL_DTC_CODES_BY_MODEL,
  INITIAL_ECU_PROFILES,
  INITIAL_MAP_DATA_BY_MODEL,
  INITIAL_SENSOR_FLAGS_BY_MODEL,
  getDefaultMapDataForCode,
  getDefaultSensorFlagsForCode,
} from '../data/seedData';
import { buildInitialHondaTuneItems } from '../lib/hondaBinLibrary';
import {
  BwjSatelliteRun,
  DtcFaultCode,
  EcuProfile,
  FuelMixUnit,
  MapTableData,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
  TuneFileItem,
  XdfLibraryItem,
} from '../types/remap';

const ALLOWED_HONDA_110_160_CODES = new Set(INITIAL_ECU_PROFILES.map((e) => e.code));

const STORAGE_KEYS = {
  BWJ_RUNS: 'remotg_bwj_satellite_runs_v13',
  ECU_PROFILES: 'remotg_ecu_profiles_v18_lead_trim',
  ACTIVE_ECU: 'remotg_active_ecu_v18_lead_trim',
  FUEL_UNIT: 'remotg_fuel_mix_unit_v8',
  TUNE_FILES: 'remotg_tune_files_v18_lead_trim',
  DTC_CODES_BY_MODEL: 'remotg_dtc_codes_by_model_v18_lead_trim',
  SENSOR_FLAGS_BY_MODEL: 'remotg_sensor_flags_by_model_v18_lead_trim',
  MAP_TABLES_BY_MODEL: 'remotg_map_tables_by_model_v18_lead_trim',
  CUSTOM_XDF_ITEMS: 'bwj_custom_xdf_items_v1',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadBwjRuns(): BwjSatelliteRun[] {
  const loaded = safeRead<BwjSatelliteRun[]>(STORAGE_KEYS.BWJ_RUNS, INITIAL_BWJ_RUNS);
  return loaded.filter((r) => !r.id.startsWith('run-seed-'));
}

export function saveBwjRuns(runs: BwjSatelliteRun[]): void {
  safeWrite(STORAGE_KEYS.BWJ_RUNS, runs);
}

function clampNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
  decimals = 1
): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  if (decimals <= 0) return Math.round(clamped);
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export function sanitizeSensorFlags(
  raw: unknown,
  ecuCode: string
): SensorDisableFlags {
  const defaults = getDefaultSensorFlagsForCode(ecuCode);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  return {
    o2SensorOff:
      typeof obj.o2SensorOff === 'boolean' ? obj.o2SensorOff : defaults.o2SensorOff,
    evapPurgeOff:
      typeof obj.evapPurgeOff === 'boolean' ? obj.evapPurgeOff : defaults.evapPurgeOff,
    idlingStopOff:
      typeof obj.idlingStopOff === 'boolean' ? obj.idlingStopOff : defaults.idlingStopOff,
    immobilizerBypass:
      typeof obj.immobilizerBypass === 'boolean'
        ? obj.immobilizerBypass
        : defaults.immobilizerBypass,
    bankAngleOff:
      typeof obj.bankAngleOff === 'boolean' ? obj.bankAngleOff : defaults.bankAngleOff,
    lopeIdleEnabled:
      typeof obj.lopeIdleEnabled === 'boolean'
        ? obj.lopeIdleEnabled
        : defaults.lopeIdleEnabled,
    lopeIdleLevel: clampNumber(obj.lopeIdleLevel, 1, 5, defaults.lopeIdleLevel, 0),
    fanTempOnC: clampNumber(obj.fanTempOnC, 75, 115, defaults.fanTempOnC, 0),
    idleTargetRpm: clampNumber(obj.idleTargetRpm, 1100, 3500, defaults.idleTargetRpm, 0),
    quickShifterCutMs: clampNumber(
      obj.quickShifterCutMs,
      25,
      150,
      defaults.quickShifterCutMs,
      0
    ),
  };
}

function sanitizeMatrix(
  raw: unknown,
  fallback: number[][],
  min: number,
  max: number,
  decimals = 1
): number[][] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((row) => [...row]);
  }
  return fallback.map((fallbackRow, rIdx) => {
    const rawRow = Array.isArray(raw[rIdx]) ? (raw[rIdx] as unknown[]) : [];
    return fallbackRow.map((fallbackCell, cIdx) =>
      clampNumber(rawRow[cIdx], min, max, fallbackCell, decimals)
    );
  });
}

function sanitizeBins(
  raw: unknown,
  fallback: number[],
  min: number,
  max: number
): number[] {
  if (!Array.isArray(raw) || raw.length !== fallback.length) {
    return [...fallback];
  }
  const sanitized = fallback.map((fb, idx) => clampNumber(raw[idx], min, max, fb, 0));
  return sanitized.sort((a, b) => a - b);
}

export function sanitizeMapTable(raw: unknown, ecuCode: string): MapTableData {
  const fallback = getDefaultMapDataForCode(ecuCode);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const fallbackShiftIgn = fallback.shiftIgnDeg ?? [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ];
  const fallbackShiftFuel = fallback.shiftFuelPct ?? [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ];
  const fallbackShiftBins = fallback.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600];

  return {
    rpmBins: sanitizeBins(obj.rpmBins, fallback.rpmBins, 800, 16000),
    tpsBins: sanitizeBins(obj.tpsBins, fallback.tpsBins, 0, 100),
    fuelTrimPct: sanitizeMatrix(obj.fuelTrimPct, fallback.fuelTrimPct, -30, 45, 1),
    ignOffsetDeg: sanitizeMatrix(obj.ignOffsetDeg, fallback.ignOffsetDeg, -15, 20, 1),
    shiftGearLabels:
      Array.isArray(obj.shiftGearLabels) && obj.shiftGearLabels.length > 0
        ? obj.shiftGearLabels.map((s, i) =>
            typeof s === 'string' && s.trim()
              ? s
              : fallback.shiftGearLabels?.[i] ?? `Gear ${i + 1}`
          )
        : [...(fallback.shiftGearLabels ?? [])],
    shiftRpmBins: sanitizeBins(obj.shiftRpmBins, fallbackShiftBins, 2000, 16000),
    shiftIgnDeg: sanitizeMatrix(obj.shiftIgnDeg, fallbackShiftIgn, -15, 15, 1),
    shiftFuelPct: sanitizeMatrix(obj.shiftFuelPct, fallbackShiftFuel, -30, 45, 1),
  };
}

export function loadEcuProfiles(): EcuProfile[] {
  const loaded = safeRead<EcuProfile[]>(STORAGE_KEYS.ECU_PROFILES, INITIAL_ECU_PROFILES);
  if (!Array.isArray(loaded)) return INITIAL_ECU_PROFILES;

  const savedByCode = new Map<string, EcuProfile>();
  for (const e of loaded) {
    if (e && typeof e.code === 'string' && ALLOWED_HONDA_110_160_CODES.has(e.code)) {
      savedByCode.set(e.code, e);
    }
  }

  return INITIAL_ECU_PROFILES.map((fb) => {
    const saved = savedByCode.get(fb.code);
    if (!saved) return fb;
    return {
      ...fb,
      revLimitRpm: clampNumber(saved.revLimitRpm, 4000, 16000, fb.revLimitRpm, 0),
      stockRevLimitRpm: fb.stockRevLimitRpm,
      flashCount: clampNumber(saved.flashCount, 0, 99999, fb.flashCount, 0),
      isLocked: typeof saved.isLocked === 'boolean' ? saved.isLocked : fb.isLocked,
    };
  });
}

export function saveEcuProfiles(profiles: EcuProfile[]): void {
  safeWrite(STORAGE_KEYS.ECU_PROFILES, profiles);
}

export function loadActiveEcuCode(): string {
  const saved = safeRead<string>(STORAGE_KEYS.ACTIVE_ECU, 'KEIHIN-38770-K2P-T01');
  const profiles = loadEcuProfiles();
  return profiles.some((p) => p.code === saved) ? saved : profiles[0].code;
}

export function saveActiveEcuCode(code: string): void {
  safeWrite(STORAGE_KEYS.ACTIVE_ECU, code);
}

export function loadFuelMixUnit(): FuelMixUnit {
  const unit = safeRead<FuelMixUnit>(STORAGE_KEYS.FUEL_UNIT, 'AFR');
  return unit === 'LAMBDA' ? 'LAMBDA' : 'AFR';
}

export function saveFuelMixUnit(unit: FuelMixUnit): void {
  safeWrite(STORAGE_KEYS.FUEL_UNIT, unit);
}

export function loadTuneFiles(): TuneFileItem[] {
  const builtinItems = buildInitialHondaTuneItems();
  const loaded = safeRead<TuneFileItem[] | null>(STORAGE_KEYS.TUNE_FILES, null);
  if (!Array.isArray(loaded)) {
    return builtinItems;
  }

  const builtinIds = new Set(builtinItems.map((b) => b.id));
  const userSaved = loaded
    .filter(
      (f) =>
        f &&
        (f.isUserSaved === true ||
          (ALLOWED_HONDA_110_160_CODES.has(f.ecuCode) && !builtinIds.has(f.id)))
    )
    .map((f) => ({
      ...f,
      savedSensorFlags: f.savedSensorFlags
        ? sanitizeSensorFlags(f.savedSensorFlags, f.ecuCode)
        : undefined,
      savedMap: f.savedMap ? sanitizeMapTable(f.savedMap, f.ecuCode) : undefined,
    }));

  // Preserve fresh metadata (ROM size, checksum, offsets) for all built-in Wave/Honda presets
  // while keeping user-saved files alongside them without duplicates.
  const seenIds = new Set<string>();
  const merged: TuneFileItem[] = [];
  for (const item of [...userSaved, ...builtinItems]) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    merged.push(item);
  }
  return merged;
}

export function saveTuneFiles(files: TuneFileItem[]): void {
  safeWrite(STORAGE_KEYS.TUNE_FILES, files);
}

export function loadDtcCodesByModel(): Record<string, DtcFaultCode[]> {
  const loaded = safeRead<Record<string, DtcFaultCode[]>>(
    STORAGE_KEYS.DTC_CODES_BY_MODEL,
    INITIAL_DTC_CODES_BY_MODEL
  );
  if (!loaded || typeof loaded !== 'object') {
    return INITIAL_DTC_CODES_BY_MODEL;
  }
  return {
    ...INITIAL_DTC_CODES_BY_MODEL,
    ...loaded,
  };
}

export function saveDtcCodesByModel(byModel: Record<string, DtcFaultCode[]>): void {
  safeWrite(STORAGE_KEYS.DTC_CODES_BY_MODEL, byModel);
}

export function loadSensorFlagsByModel(): Record<string, SensorDisableFlags> {
  const loaded = safeRead<Record<string, unknown>>(
    STORAGE_KEYS.SENSOR_FLAGS_BY_MODEL,
    INITIAL_SENSOR_FLAGS_BY_MODEL
  );
  if (!loaded || typeof loaded !== 'object') {
    return INITIAL_SENSOR_FLAGS_BY_MODEL;
  }
  const sanitized: Record<string, SensorDisableFlags> = {};
  ALLOWED_HONDA_110_160_CODES.forEach((code) => {
    sanitized[code] = sanitizeSensorFlags(loaded[code], code);
  });
  return sanitized;
}

export function saveSensorFlagsByModel(
  byModel: Record<string, SensorDisableFlags>
): void {
  safeWrite(STORAGE_KEYS.SENSOR_FLAGS_BY_MODEL, byModel);
}

export function loadMapTablesByModel(): Record<string, MapTableData> {
  const loaded = safeRead<Record<string, unknown>>(
    STORAGE_KEYS.MAP_TABLES_BY_MODEL,
    INITIAL_MAP_DATA_BY_MODEL
  );
  if (!loaded || typeof loaded !== 'object') {
    return INITIAL_MAP_DATA_BY_MODEL;
  }
  const sanitized: Record<string, MapTableData> = {};
  ALLOWED_HONDA_110_160_CODES.forEach((code) => {
    sanitized[code] = sanitizeMapTable(loaded[code], code);
  });
  return sanitized;
}

export function saveMapTablesByModel(byModel: Record<string, MapTableData>): void {
  safeWrite(STORAGE_KEYS.MAP_TABLES_BY_MODEL, byModel);
}

export function getModelMapFallback(ecuCode: string): MapTableData {
  return getDefaultMapDataForCode(ecuCode);
}

export function getModelFlagsFallback(ecuCode: string): SensorDisableFlags {
  return getDefaultSensorFlagsForCode(ecuCode);
}

export function createEmptyBinWorkspace(): ModelBinXdfWorkspace {
  return {
    binBytes: null,
    binFileName: '',
    binEcuType: 0,
    binModelLabel: '',
    startOffsetHex: 'auto',
    checksumOffsetHex: 'auto',
    revHexAddress: '',
    revEndian: 'BE',
    binNotice: null,
    xdfDoc: null,
    xdfFileName: '',
    xdfError: null,
    activeXdfTableId: '',
    xdfSelectedCell: { r: 0, c: 0 },
  };
}

export function formatFuelValue(afr: number | null | undefined, unit: FuelMixUnit): string {
  if (afr === null || afr === undefined || Number.isNaN(afr)) return '--';
  if (unit === 'LAMBDA') {
    return `${(afr / 14.7).toFixed(2)} λ`;
  }
  return `${afr.toFixed(1)} AFR`;
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters.toFixed(1)} m`;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export function scaleRpmBinsForRevLimit(
  baseBins: number[],
  newRevRpm: number,
  isShiftAxis = false
): number[] {
  const count = baseBins.length;
  if (count <= 1) return [newRevRpm];

  const clampedRev = Math.max(4000, Math.min(16000, Math.round(newRevRpm)));
  const rawMin = baseBins[0] ?? (isShiftAxis ? 5000 : 2000);
  const minRpm = isShiftAxis
    ? Math.min(rawMin, Math.max(3000, Math.round((clampedRev * 0.5) / 50) * 50))
    : Math.min(rawMin, Math.max(1500, Math.round((clampedRev * 0.25) / 50) * 50));

  const span = Math.max(count * 100, clampedRev - minRpm);
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      result.push(minRpm);
    } else if (i === count - 1) {
      result.push(clampedRev);
    } else {
      const ratio = i / (count - 1);
      const raw = minRpm + ratio * span;
      const rounded = Math.round(raw / 50) * 50;
      const prev = result[i - 1];
      result.push(
        Math.max(prev + 50, Math.min(clampedRev - (count - 1 - i) * 50, rounded))
      );
    }
  }
  return result;
}

export function loadCustomXdfItems(): XdfLibraryItem[] {
  const loaded = safeRead<XdfLibraryItem[] | null>(STORAGE_KEYS.CUSTOM_XDF_ITEMS, null);
  if (!Array.isArray(loaded)) return [];
  return loaded.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      typeof item.fileName === 'string' &&
      typeof item.xmlContent === 'string'
  );
}

export function saveCustomXdfItems(items: XdfLibraryItem[]): void {
  safeWrite(STORAGE_KEYS.CUSTOM_XDF_ITEMS, items);
}


