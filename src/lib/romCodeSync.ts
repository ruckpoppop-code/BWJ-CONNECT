/* =============================================================================
 * romCodeSync.ts — Bi-directional ROM (.BIN) ⇄ XDF Formula/Offset ⇄ Map Board Sync
 * ========================================================================== */

import { EcuProfile, MapTableData, ModelBinXdfWorkspace, SensorDisableFlags } from '../types/remap';
import {
  HONDA_110_160_TUNE_SPECS,
  HondaTuneSpec,
  buildHondaXdfXml,
} from './hondaBinLibrary';
import { lookupEcmByPartCode } from './hondaEcuFlash';
import {
  ParsedXdfDocument,
  XdfTableDef,
  evaluateXdfEquation,
  invertXdfEquation,
  parseXdfXml,
  readNumberFromBin,
  readXdfAxisLabels,
  readXdfTableMatrix,
  writeNumberToBin,
} from './xdfParser';

export type SyncTuningLayer = 'FUEL' | 'IGNITION' | 'SHIFT_IGN' | 'SHIFT_FUEL';

export interface SelectedTuningCellInfo {
  layer: SyncTuningLayer;
  rowIdx: number;
  colIdx: number;
  tpsOrGearLabel: string;
  rpmVal: number;
  boardValue: number;
}

export interface CellRomLocation {
  table: XdfTableDef;
  rows: number;
  cols: number;
  cellOffset: number;
  byteLength: number;
  tableByteStart: number;
  tableByteEnd: number;
  xAxisByteStart: number;
  xAxisByteEnd: number;
  yAxisByteStart: number;
  yAxisByteEnd: number;
  rawInt: number;
  hexBytes: string[];
  decodedXdfValue: number;
}

export function getXdfTableDimensions(table: XdfTableDef): {
  rows: number;
  cols: number;
} {
  const rows = Math.max(1, table.yAxis?.indexCount ?? table.zAxis.embedded?.rows ?? 1);
  const cols = Math.max(1, table.xAxis?.indexCount ?? table.zAxis.embedded?.cols ?? 1);
  return { rows, cols };
}

export function resolveHondaSpecForProfile(ecuProfile: EcuProfile): HondaTuneSpec {
  const exactTuned = HONDA_110_160_TUNE_SPECS.find(
    (s) => s.ecuCode === ecuProfile.code && !s.isStock
  );
  if (exactTuned) return exactTuned;

  const exactAny = HONDA_110_160_TUNE_SPECS.find(
    (s) => s.ecuCode === ecuProfile.code
  );
  if (exactAny) return exactAny;

  const ecmMatch = lookupEcmByPartCode(ecuProfile.code);
  const isShindengen =
    ecmMatch?.entry.type === 'SHINDENGEN' ||
    ecuProfile.manufacturer.toUpperCase().includes('SHINDENGEN');
  const cleanPart = ecuProfile.code.replace(/^(KEIHIN|SHINDENGEN)-/i, '');

  return {
    id: `auto-${ecuProfile.code.toLowerCase()}`,
    ecuCode: ecuProfile.code,
    ccLabel: '125cc',
    fileName: `${cleanPart}.bin`,
    modelHeader: cleanPart.slice(0, 15),
    stageLabel: `Auto Spec · ${ecuProfile.modelName}`,
    fuelSpec: 'E20 / 95 RON',
    notes: `${ecuProfile.modelName} (${ecuProfile.code})`,
    romSizeBytes: isShindengen ? 262144 : 65536,
    mapBaseAddress: isShindengen ? 0x12000 : 0x8200,
    isShindengen,
    revLimitRpm: ecuProfile.revLimitRpm,
    fuelBiasPct: 0,
    ignBiasDeg: 0,
  };
}

export function resolveXdfForWorkspace(
  workspace: ModelBinXdfWorkspace,
  ecuProfile: EcuProfile
): { xdfDoc: ParsedXdfDocument; isAutoXdf: boolean } {
  if (
    workspace.xdfDoc &&
    (workspace.xdfDoc.tables.length > 0 || workspace.xdfDoc.scalars.length > 0)
  ) {
    return { xdfDoc: workspace.xdfDoc, isAutoXdf: false };
  }
  const spec = resolveHondaSpecForProfile(ecuProfile);
  const xdfXml = buildHondaXdfXml(spec);
  return { xdfDoc: parseXdfXml(xdfXml), isAutoXdf: true };
}

export function getRecommendedRomSizeKb(
  ecuProfile: EcuProfile,
  workspace: ModelBinXdfWorkspace
): number {
  if (workspace.binBytes && workspace.binBytes.length >= 16384) {
    return Math.round(workspace.binBytes.length / 1024);
  }
  const spec = resolveHondaSpecForProfile(ecuProfile);
  return Math.max(32, Math.round(spec.romSizeBytes / 1024));
}

export function findXdfTableForLayer(
  xdfDoc: ParsedXdfDocument,
  layer: SyncTuningLayer
): XdfTableDef | null {
  const idMap: Record<SyncTuningLayer, string[]> = {
    FUEL: ['fuel_map', 'fuel', 've_map', 'inj', 'afr'],
    IGNITION: ['ign_map', 'ignition', 'spark', 'adv', 'timing', 'btdc'],
    SHIFT_IGN: ['shift_ign_map', 'shift_ign'],
    SHIFT_FUEL: ['shift_fuel_map', 'shift_fuel'],
  };
  const candidates = idMap[layer];
  for (const id of candidates) {
    const exact = xdfDoc.tables.find((t) => t.id.toLowerCase() === id);
    if (exact) return exact;
  }
  const isShiftLayer = layer === 'SHIFT_IGN' || layer === 'SHIFT_FUEL';
  for (const id of candidates) {
    const needle = id.replace('_', ' ');
    const partial = xdfDoc.tables.find((t) => {
      const tid = t.id.toLowerCase();
      const ttl = t.title.toLowerCase();
      if (!isShiftLayer && (tid.includes('shift') || ttl.includes('shift'))) {
        return false;
      }
      return tid.includes(id) || ttl.includes(needle);
    });
    if (partial) return partial;
  }
  return layer === 'FUEL' ? (xdfDoc.tables[0] ?? null) : null;
}

export function getTableStrideBytes(table: XdfTableDef): {
  minorBytes: number;
  majorBytes: number;
  cellBytes: number;
} {
  const emb = table.zAxis.embedded;
  const { cols } = getXdfTableDimensions(table);
  if (!emb) {
    return { minorBytes: 1, majorBytes: cols, cellBytes: 1 };
  }
  const cellBytes = Math.max(1, Math.round(emb.bits / 8));
  const minorBytes =
    emb.minorStrideBits > 0 ? Math.max(1, Math.round(emb.minorStrideBits / 8)) : cellBytes;
  const majorBytes =
    emb.majorStrideBits > 0
      ? Math.max(1, Math.round(emb.majorStrideBits / 8))
      : minorBytes * cols;
  return { minorBytes, majorBytes, cellBytes };
}

export function resolveCellRomLocation(
  binBytes: Uint8Array | null,
  table: XdfTableDef | null,
  rowIdx: number,
  colIdx: number,
  equationOverride?: string
): CellRomLocation | null {
  const emb = table?.zAxis.embedded;
  if (!table || !emb) return null;
  const { rows, cols } = getXdfTableDimensions(table);
  const r = Math.max(0, Math.min(rows - 1, rowIdx));
  const c = Math.max(0, Math.min(cols - 1, colIdx));
  const { minorBytes, majorBytes, cellBytes } = getTableStrideBytes(table);
  const base = emb.address;
  const cellOffset = base + r * majorBytes + c * minorBytes;

  const tableByteStart = base;
  const tableByteEnd =
    base + Math.max(0, rows - 1) * majorBytes + Math.max(0, cols - 1) * minorBytes + cellBytes - 1;

  const xEmb = table.xAxis?.embedded;
  const xStep = xEmb ? Math.max(1, Math.round(xEmb.bits / 8)) : 2;
  const xAxisByteStart = xEmb ? xEmb.address : base;
  const xAxisByteEnd = xEmb
    ? xEmb.address + Math.max(1, table.xAxis?.indexCount ?? cols) * xStep - 1
    : base;

  const yEmb = table.yAxis?.embedded;
  const yStep = yEmb ? Math.max(1, Math.round(yEmb.bits / 8)) : 1;
  const yAxisByteStart = yEmb ? yEmb.address : base;
  const yAxisByteEnd = yEmb
    ? yEmb.address + Math.max(1, table.yAxis?.indexCount ?? rows) * yStep - 1
    : base;

  let rawInt = 0;
  const hexBytes: string[] = [];
  if (binBytes && cellOffset >= 0 && cellOffset + cellBytes <= binBytes.length) {
    rawInt = readNumberFromBin(
      binBytes,
      cellOffset,
      emb.bits,
      emb.signed,
      emb.littleEndian
    );
    for (let i = 0; i < cellBytes; i++) {
      hexBytes.push(binBytes[cellOffset + i].toString(16).toUpperCase().padStart(2, '0'));
    }
  }

  const eq = equationOverride ?? table.zAxis.equation;
  const decodedXdfValue = Number(
    evaluateXdfEquation(eq, rawInt).toFixed(Math.min(2, table.zAxis.decimalPlaces ?? 1))
  );

  return {
    table,
    rows,
    cols,
    cellOffset,
    byteLength: cellBytes,
    tableByteStart,
    tableByteEnd,
    xAxisByteStart,
    xAxisByteEnd,
    yAxisByteStart,
    yAxisByteEnd,
    rawInt,
    hexBytes,
    decodedXdfValue,
  };
}

/**
 * Decodes .BIN bytes via XDF tables + scalars into numeric MapTableData & Rev/Sensor values.
 */
export function decodeBinToMapAndScalars(
  binBytes: Uint8Array,
  xdfDoc: ParsedXdfDocument,
  baseMap: MapTableData,
  currentFlags: SensorDisableFlags
): {
  mapData: MapTableData;
  revLimitRpm?: number;
  sensorFlagsPatch?: Partial<SensorDisableFlags>;
  decodedTablesCount: number;
} {
  let decodedTablesCount = 0;
  const nextMap: MapTableData = {
    rpmBins: [...baseMap.rpmBins],
    tpsBins: [...baseMap.tpsBins],
    fuelTrimPct: baseMap.fuelTrimPct.map((r) => [...r]),
    ignOffsetDeg: baseMap.ignOffsetDeg.map((r) => [...r]),
    shiftGearLabels: baseMap.shiftGearLabels ? [...baseMap.shiftGearLabels] : undefined,
    shiftRpmBins: baseMap.shiftRpmBins ? [...baseMap.shiftRpmBins] : undefined,
    shiftIgnDeg: baseMap.shiftIgnDeg ? baseMap.shiftIgnDeg.map((r) => [...r]) : undefined,
    shiftFuelPct: baseMap.shiftFuelPct ? baseMap.shiftFuelPct.map((r) => [...r]) : undefined,
  };

  const fuelTbl = findXdfTableForLayer(xdfDoc, 'FUEL');
  const fuelEmb = fuelTbl?.zAxis.embedded;
  if (fuelTbl && fuelEmb && fuelEmb.address < binBytes.length) {
    const matrix = readXdfTableMatrix(binBytes, fuelTbl);
    if (matrix.length > 0 && matrix[0]?.length > 0) {
      decodedTablesCount += 1;
      const rows = nextMap.fuelTrimPct.length;
      const cols = nextMap.fuelTrimPct[0]?.length ?? 7;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const val = matrix[r]?.[c];
          if (typeof val === 'number' && Number.isFinite(val)) {
            nextMap.fuelTrimPct[r][c] = Number(Math.max(-35, Math.min(45, val)).toFixed(1));
          }
        }
      }
      const xNums = readXdfAxisLabels(binBytes, fuelTbl.xAxis, cols).map(Number);
      const yNums = readXdfAxisLabels(binBytes, fuelTbl.yAxis, rows).map(Number);
      if (xNums.length === cols && xNums.every((v) => Number.isFinite(v) && v >= 500 && v <= 18000)) {
        nextMap.rpmBins = xNums.map((v) => Math.round(v));
      }
      if (yNums.length === rows && yNums.every((v) => Number.isFinite(v) && v >= 0 && v <= 105)) {
        nextMap.tpsBins = yNums.map((v) => Math.round(v));
      }
    }
  }

  const ignTbl = findXdfTableForLayer(xdfDoc, 'IGNITION');
  const ignEmb = ignTbl?.zAxis.embedded;
  if (ignTbl && ignEmb && ignEmb.address < binBytes.length) {
    const matrix = readXdfTableMatrix(binBytes, ignTbl);
    if (matrix.length > 0 && matrix[0]?.length > 0) {
      decodedTablesCount += 1;
      const isTotalBtdc =
        ignTbl.zAxis.equation.replace(/\s+/g, '').toUpperCase() === 'X*0.5' ||
        ignTbl.title.includes('Advance');
      const rows = nextMap.ignOffsetDeg.length;
      const cols = nextMap.ignOffsetDeg[0]?.length ?? 7;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const rawDecoded = matrix[r]?.[c];
          if (typeof rawDecoded === 'number' && Number.isFinite(rawDecoded)) {
            const offsetVal = isTotalBtdc ? rawDecoded - (12 + c * 2.5) : rawDecoded;
            nextMap.ignOffsetDeg[r][c] = Number(
              Math.max(-12, Math.min(18, offsetVal)).toFixed(1)
            );
          }
        }
      }
    }
  }

  const shiftIgnTbl = xdfDoc.tables.find((t) => t.id === 'shift_ign_map');
  const shiftIgnEmb = shiftIgnTbl?.zAxis.embedded;
  if (shiftIgnTbl && shiftIgnEmb && shiftIgnEmb.address < binBytes.length && nextMap.shiftIgnDeg) {
    const matrix = readXdfTableMatrix(binBytes, shiftIgnTbl);
    if (matrix.length > 0 && matrix[0]?.length > 0) {
      decodedTablesCount += 1;
      for (let r = 0; r < nextMap.shiftIgnDeg.length; r++) {
        for (let c = 0; c < (nextMap.shiftIgnDeg[r]?.length ?? 0); c++) {
          const v = matrix[r]?.[c];
          if (typeof v === 'number' && Number.isFinite(v)) {
            nextMap.shiftIgnDeg[r][c] = Number(Math.max(-15, Math.min(15, v)).toFixed(1));
          }
        }
      }
      const shiftCols = nextMap.shiftRpmBins?.length ?? 5;
      const xNums = readXdfAxisLabels(binBytes, shiftIgnTbl.xAxis, shiftCols).map(Number);
      if (
        nextMap.shiftRpmBins &&
        xNums.length === nextMap.shiftRpmBins.length &&
        xNums.every((v) => Number.isFinite(v) && v >= 1000 && v <= 18000)
      ) {
        nextMap.shiftRpmBins = xNums.map((v) => Math.round(v));
      }
    }
  }

  const shiftFuelTbl = xdfDoc.tables.find((t) => t.id === 'shift_fuel_map');
  const shiftFuelEmb = shiftFuelTbl?.zAxis.embedded;
  if (
    shiftFuelTbl &&
    shiftFuelEmb &&
    shiftFuelEmb.address < binBytes.length &&
    nextMap.shiftFuelPct
  ) {
    const matrix = readXdfTableMatrix(binBytes, shiftFuelTbl);
    if (matrix.length > 0 && matrix[0]?.length > 0) {
      decodedTablesCount += 1;
      for (let r = 0; r < nextMap.shiftFuelPct.length; r++) {
        for (let c = 0; c < (nextMap.shiftFuelPct[r]?.length ?? 0); c++) {
          const v = matrix[r]?.[c];
          if (typeof v === 'number' && Number.isFinite(v)) {
            nextMap.shiftFuelPct[r][c] = Number(Math.max(-35, Math.min(45, v)).toFixed(1));
          }
        }
      }
    }
  }

  let revLimitRpm: number | undefined;
  const revScalar = xdfDoc.scalars.find((s) => s.id === 'rev_limit');
  if (revScalar && revScalar.embedded.address + 1 < binBytes.length) {
    const raw = readNumberFromBin(
      binBytes,
      revScalar.embedded.address,
      revScalar.embedded.bits,
      revScalar.embedded.signed,
      revScalar.embedded.littleEndian
    );
    const val = Math.round(evaluateXdfEquation(revScalar.equation, raw));
    if (Number.isFinite(val) && val >= 6000 && val <= 16500) {
      revLimitRpm = val;
    }
  }

  const sensorFlagsPatch: Partial<SensorDisableFlags> = {};
  const idleScalar = xdfDoc.scalars.find((s) => s.id === 'idle_rpm');
  if (idleScalar && idleScalar.embedded.address + 1 < binBytes.length) {
    const raw = readNumberFromBin(
      binBytes,
      idleScalar.embedded.address,
      idleScalar.embedded.bits,
      idleScalar.embedded.signed,
      idleScalar.embedded.littleEndian
    );
    const val = Math.round(evaluateXdfEquation(idleScalar.equation, raw));
    if (Number.isFinite(val) && val >= 900 && val <= 3800 && val !== currentFlags.idleTargetRpm) {
      sensorFlagsPatch.idleTargetRpm = val;
    }
  }

  const fanScalar = xdfDoc.scalars.find((s) => s.id === 'fan_temp');
  if (fanScalar && fanScalar.embedded.address < binBytes.length) {
    const raw = readNumberFromBin(
      binBytes,
      fanScalar.embedded.address,
      fanScalar.embedded.bits,
      fanScalar.embedded.signed,
      fanScalar.embedded.littleEndian
    );
    const val = Math.round(evaluateXdfEquation(fanScalar.equation, raw));
    if (Number.isFinite(val) && val >= 60 && val <= 125 && val !== currentFlags.fanTempOnC) {
      sensorFlagsPatch.fanTempOnC = val;
    }
  }

  return {
    mapData: nextMap,
    revLimitRpm,
    sensorFlagsPatch:
      Object.keys(sensorFlagsPatch).length > 0 ? sensorFlagsPatch : undefined,
    decodedTablesCount,
  };
}

/**
 * Writes a single raw integer value into ROM cell offset.
 */
export function writeRawValueToRomCell(
  binBytes: Uint8Array,
  table: XdfTableDef,
  rowIdx: number,
  colIdx: number,
  rawInt: number
): Uint8Array {
  const next = new Uint8Array(binBytes);
  const emb = table.zAxis.embedded;
  if (!emb) return next;
  const { minorBytes, majorBytes } = getTableStrideBytes(table);
  const offset = emb.address + rowIdx * majorBytes + colIdx * minorBytes;
  writeNumberToBin(next, offset, rawInt, emb.bits, emb.littleEndian);
  return next;
}

export function writeEngineValueToRomCell(
  binBytes: Uint8Array,
  table: XdfTableDef,
  rowIdx: number,
  colIdx: number,
  targetValue: number,
  equationOverride?: string
): Uint8Array {
  const emb = table.zAxis.embedded;
  if (!emb) return new Uint8Array(binBytes);
  const rawInt = invertXdfEquation(
    equationOverride ?? table.zAxis.equation,
    targetValue,
    emb.bits,
    emb.signed
  );
  return writeRawValueToRomCell(binBytes, table, rowIdx, colIdx, rawInt);
}

/**
 * Patches idle RPM & radiator fan temperature scalars from SensorDisableFlags into BIN bytes.
 */
export function writeSensorFlagsToBin(
  binBytes: Uint8Array,
  xdfDoc: ParsedXdfDocument,
  flags: SensorDisableFlags
): Uint8Array {
  const nextBytes = new Uint8Array(binBytes);
  xdfDoc.scalars.forEach((sc) => {
    const sid = sc.id.toLowerCase();
    const stitle = sc.title.toLowerCase();
    if (sid === 'idle_rpm' || stitle.includes('target idle')) {
      const rawInt = invertXdfEquation(
        sc.equation,
        flags.idleTargetRpm,
        sc.embedded.bits,
        sc.embedded.signed
      );
      writeNumberToBin(
        nextBytes,
        sc.embedded.address,
        rawInt,
        sc.embedded.bits,
        sc.embedded.littleEndian
      );
    } else if (sid === 'fan_temp' || stitle.includes('fan on temp')) {
      const rawInt = invertXdfEquation(
        sc.equation,
        flags.fanTempOnC,
        sc.embedded.bits,
        sc.embedded.signed
      );
      writeNumberToBin(
        nextBytes,
        sc.embedded.address,
        rawInt,
        sc.embedded.bits,
        sc.embedded.littleEndian
      );
    }
  });
  return nextBytes;
}
