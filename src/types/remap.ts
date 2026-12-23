import type { ParsedXdfDocument } from '../lib/xdfParser';

export type MenuId =
  | 'home'
  | 'menu1_vault'
  | 'menu2_dtc'
  | 'menu3_sensors'
  | 'menu4_tuning'
  | 'menu5_graph'
  | 'menu6_3d'
  | 'admin_console'
  | 'notifications';

export type FuelMixUnit = 'AFR' | 'LAMBDA';

export interface EcuProfile {
  code: string;
  modelName: string;
  manufacturer: string;
  flashProtocol: string;
  flashCount: number;
  isLocked: boolean;
  lockKeyHex: string;
  revLimitRpm: number;
  stockRevLimitRpm: number;
}

export interface TuneFileItem {
  id: string;
  fileName: string;
  ecuCode: string;
  stageLabel: string;
  fuelSpec: string;
  checksumHex: string;
  sizeKb: number;
  updatedAt: string;
  notes: string;
  isUserSaved?: boolean;
  revLimitRpm?: number;
  savedMap?: MapTableData;
  savedSensorFlags?: SensorDisableFlags;
  startOffsetHex?: string;
  checksumOffsetHex?: string;
  binEcuType?: number;
  binModelLabel?: string;
}

export interface DtcFaultCode {
  code: string;
  descriptionTh: string;
  descriptionEn: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  freezeRpm: number;
  freezeEctC: number;
  freezeBatteryV: number;
  isPending: boolean;
}

export interface LiveTelemetrySample {
  timestamp: number;
  rpm: number;
  tpsPct: number;
  afr: number; // Gasoline stoich = 14.7
  ectC: number;
  iatC: number;
  batteryV: number;
  ignAdvanceDeg: number;
  injectorMs: number;
  mapKpa: number;
  o2Voltage?: number;
  stftPct?: number;
}

export interface GnssConstellations {
  gps: number;
  glonass: number;
  galileo: number;
  beidou: number;
  qzss: number;
}

export type GnssTrackingState = 'IDLE' | 'SEARCHING' | 'LOCKED' | 'PAUSED';

export interface BwjActiveRunState {
  isRecording: boolean;
  startedAtMillis: number | null;
  elapsedMillis: number;
  distanceMeters: number;
  currentSpeedKmh: number;
  topSpeedKmh: number;
  speedSumKmh: number;
  sampleCount: number;
  minAfr: number | null;
  maxAfr: number | null;
  afrSum: number;
  afrSampleCount: number;
  maxRpm: number;
  maxEctC: number | null;
  maxTpsPct: number | null;
  maxSatellitesUsed: number;
  constellationsSeen: string[];
  speedTimeline: number[];
}

export interface BwjSatelliteRun {
  id: string;
  ecuCode: string;
  startedAtMillis: number;
  endedAtMillis: number;
  durationMillis: number;
  distanceMeters: number;
  topSpeedKmh: number;
  avgSpeedKmh: number;
  minAfr: number | null;
  maxAfr: number | null;
  avgAfr: number | null;
  maxRpm: number;
  maxEctC: number | null;
  maxTpsPct: number | null;
  maxSatellitesUsed: number;
  constellations: string;
  speedTimeline: number[];
}

export interface SensorDisableFlags {
  o2SensorOff: boolean;
  evapPurgeOff: boolean;
  idlingStopOff: boolean;
  immobilizerBypass: boolean;
  bankAngleOff: boolean;
  lopeIdleEnabled: boolean;
  lopeIdleLevel: number;
  fanTempOnC: number;
  idleTargetRpm: number;
  quickShifterCutMs: number;
}

export interface MapTableData {
  rpmBins: number[];
  tpsBins: number[];
  fuelTrimPct: number[][]; // rows = tpsBins, cols = rpmBins
  ignOffsetDeg: number[][];
  shiftGearLabels?: string[];
  shiftRpmBins?: number[];
  shiftIgnDeg?: number[][]; // rows = shiftGearLabels, cols = shiftRpmBins
  shiftFuelPct?: number[][]; // rows = shiftGearLabels, cols = shiftRpmBins
}

export interface ModelBinXdfWorkspace {
  binBytes: Uint8Array | null;
  binFileName: string;
  binEcuType: number;
  binModelLabel: string;
  startOffsetHex: string;
  checksumOffsetHex: string;
  revHexAddress: string;
  revEndian: 'BE' | 'LE';
  binNotice: string | null;
  xdfDoc: ParsedXdfDocument | null;
  xdfFileName: string;
  xdfError: string | null;
  activeXdfTableId: string;
  xdfSelectedCell: { r: number; c: number };
}

export interface XdfLibraryItem {
  id: string;
  fileName: string;
  ecuCode: string;
  modelLabel: string;
  romSizeKb: number;
  tableCount: number;
  scalarCount: number;
  updatedAt: string;
  isUserUploaded?: boolean;
  xmlContent?: string;
  notes?: string;
}

