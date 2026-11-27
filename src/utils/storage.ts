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
  return safeRead<BwjSatelliteRun[]>(STORAGE_KEYS.BWJ_RUNS, INITIAL_BWJ_RUNS);
}

export function saveBwjRuns(runs: BwjSatelliteRun[]): void {
  safeWrite(STORAGE_KEYS.BWJ_RUNS, runs);
}

export function loadEcuProfiles(): EcuProfile[] {
  const loaded = safeRead<EcuProfile[]>(STORAGE_KEYS.ECU_PROFILES, INITIAL_ECU_PROFILES);
  const hondaOnly = loaded.filter((e) => ALLOWED_HONDA_110_160_CODES.has(e.code));
  return hondaOnly.length > 0 ? hondaOnly : INITIAL_ECU_PROFILES;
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
  return safeRead<FuelMixUnit>(STORAGE_KEYS.FUEL_UNIT, 'AFR');
}

export function saveFuelMixUnit(unit: FuelMixUnit): void {
  safeWrite(STORAGE_KEYS.FUEL_UNIT, unit);
}

export function loadTuneFiles(): TuneFileItem[] {
  const loaded = safeRead<TuneFileItem[] | null>(STORAGE_KEYS.TUNE_FILES, null);
  if (!loaded) {
    return buildInitialHondaTuneItems();
  }
  return loaded.filter((f) => ALLOWED_HONDA_110_160_CODES.has(f.ecuCode));
}

export function saveTuneFiles(files: TuneFileItem[]): void {
  safeWrite(STORAGE_KEYS.TUNE_FILES, files);
}

export function loadDtcCodesByModel(): Record<string, DtcFaultCode[]> {
  return safeRead<Record<string, DtcFaultCode[]>>(
    STORAGE_KEYS.DTC_CODES_BY_MODEL,
    INITIAL_DTC_CODES_BY_MODEL
  );
}

export function saveDtcCodesByModel(byModel: Record<string, DtcFaultCode[]>): void {
  safeWrite(STORAGE_KEYS.DTC_CODES_BY_MODEL, byModel);
}

export function loadSensorFlagsByModel(): Record<string, SensorDisableFlags> {
  return safeRead<Record<string, SensorDisableFlags>>(
    STORAGE_KEYS.SENSOR_FLAGS_BY_MODEL,
    INITIAL_SENSOR_FLAGS_BY_MODEL
  );
}

export function saveSensorFlagsByModel(
  byModel: Record<string, SensorDisableFlags>
): void {
  safeWrite(STORAGE_KEYS.SENSOR_FLAGS_BY_MODEL, byModel);
}

export function loadMapTablesByModel(): Record<string, MapTableData> {
  return safeRead<Record<string, MapTableData>>(
    STORAGE_KEYS.MAP_TABLES_BY_MODEL,
    INITIAL_MAP_DATA_BY_MODEL
  );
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

