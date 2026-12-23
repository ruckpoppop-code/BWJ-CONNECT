import { LiveTelemetrySample, MapTableData } from '../types/remap';
import {
  DEFAULT_SCOOTER_AF_FILTERS,
  evaluateSampleForAfrLog,
} from '../lib/scooterAfHelper';

export interface LopePresetSpec {
  level: number;
  label: string;
  shortLabel: string;
  description: string;
  recommendedIdleRpm: number;
  col0FuelTrim: number;
  col1FuelTrim: number;
  col0IgnDeg: number;
  col1IgnDeg: number;
}

export const IDLE_LOPE_PRESETS: LopePresetSpec[] = [
  {
    level: 1,
    label: '1 · นุ่มเบา (สุภาพ)',
    shortLabel: 'ระดับ 1 นุ่มเบา',
    description: 'เดินเบาหอบเบาๆ ฟังนุ่ม ใช้งานในเมืองไม่ดับง่าย',
    recommendedIdleRpm: 1450,
    col0FuelTrim: 3,
    col1FuelTrim: -2,
    col0IgnDeg: -2.0,
    col1IgnDeg: -0.5,
  },
  {
    level: 2,
    label: '2 · หอบกลาง (สตรีท)',
    shortLabel: 'ระดับ 2 หอบกลาง',
    description: 'จังหวะหอบชัดเจนขึ้น พอดีสำหรับรถใช้งานทั่วไปและท่อแต่ง',
    recommendedIdleRpm: 1500,
    col0FuelTrim: 5,
    col1FuelTrim: -3,
    col0IgnDeg: -3.5,
    col1IgnDeg: -1.0,
  },
  {
    level: 3,
    label: '3 · หอบชัด (นิยมที่สุด)',
    shortLabel: 'ระดับ 3 หอบชัด',
    description: 'เสียงหอบเป็นลูกชัด ลื่นติดมือ ไม่รอรอบเวลาเปิดคันเร่ง',
    recommendedIdleRpm: 1550,
    col0FuelTrim: 7,
    col1FuelTrim: -4,
    col0IgnDeg: -5.0,
    col1IgnDeg: -1.5,
  },
  {
    level: 4,
    label: '4 · หอบจัด (แคมซิ่ง)',
    shortLabel: 'ระดับ 4 หอบจัด',
    description: 'ตัดจังหวะไฟ-น้ำมันลึก เหมาะกับรถทำลูก-แคมแต่ง',
    recommendedIdleRpm: 1620,
    col0FuelTrim: 9,
    col1FuelTrim: -6,
    col0IgnDeg: -6.5,
    col1IgnDeg: -2.5,
  },
  {
    level: 5,
    label: '5 · หอบโหดสนาม',
    shortLabel: 'ระดับ 5 หอบโหด',
    description: 'จังหวะหอบกระแทกหนักระดับรถแข่ง แนะนำตั้งรอบเดินเบา 1,700 RPM',
    recommendedIdleRpm: 1700,
    col0FuelTrim: 12,
    col1FuelTrim: -8,
    col0IgnDeg: -8.0,
    col1IgnDeg: -3.5,
  },
];

export function getIdleLopePreset(level: number): LopePresetSpec {
  const safeLevel = Math.max(1, Math.min(5, Math.round(level || 2)));
  return IDLE_LOPE_PRESETS[safeLevel - 1] ?? IDLE_LOPE_PRESETS[1];
}

export function applyIdleLopeToMapData(
  mapData: MapTableData,
  enabled: boolean,
  level: number
): MapTableData {
  const preset = getIdleLopePreset(level);
  const nextFuel = mapData.fuelTrimPct.map((row) => [...row]);
  const nextIgn = mapData.ignOffsetDeg.map((row) => [...row]);

  const maxLowRow = Math.min(1, nextFuel.length - 1);
  for (let r = 0; r <= maxLowRow; r++) {
    const rowScale = r === 0 ? 1 : 0.65;
    if (nextFuel[r].length >= 1) {
      nextFuel[r][0] = enabled ? Number((preset.col0FuelTrim * rowScale).toFixed(1)) : 0;
    }
    if (nextFuel[r].length >= 2) {
      nextFuel[r][1] = enabled ? Number((preset.col1FuelTrim * rowScale).toFixed(1)) : 0;
    }
    if (nextIgn[r]?.length >= 1) {
      nextIgn[r][0] = enabled ? Number((preset.col0IgnDeg * rowScale).toFixed(1)) : 0;
    }
    if (nextIgn[r]?.length >= 2) {
      nextIgn[r][1] = enabled ? Number((preset.col1IgnDeg * rowScale).toFixed(1)) : 0;
    }
  }

  return {
    ...mapData,
    fuelTrimPct: nextFuel,
    ignOffsetDeg: nextIgn,
  };
}

export type QuickTuneStage = 'STOCK' | 'STAGE1' | 'STAGE2';

export function applyQuickStageToMapData(
  mapData: MapTableData,
  stage: QuickTuneStage
): MapTableData {
  const rowCount = mapData.fuelTrimPct.length;
  const colCount = mapData.fuelTrimPct[0]?.length ?? 1;

  if (stage === 'STOCK') {
    return {
      ...mapData,
      fuelTrimPct: mapData.fuelTrimPct.map((row) => row.map(() => 0)),
      ignOffsetDeg: mapData.ignOffsetDeg.map((row) => row.map(() => 0)),
      shiftIgnDeg: mapData.shiftIgnDeg?.map((row) => row.map(() => 0)),
      shiftFuelPct: mapData.shiftFuelPct?.map((row) => row.map(() => 0)),
    };
  }

  const maxFuel = stage === 'STAGE1' ? 9 : 16;
  const maxIgn = stage === 'STAGE1' ? 2.5 : 4.5;

  const nextFuel = mapData.fuelTrimPct.map((row, r) =>
    row.map((_, c) => {
      const tpsRatio = rowCount > 1 ? r / (rowCount - 1) : 1;
      const rpmRatio = colCount > 1 ? c / (colCount - 1) : 1;
      if (r === 0 && c === 0) return 0;
      const curve = tpsRatio * (0.45 + 0.55 * Math.sin(rpmRatio * Math.PI * 0.85));
      return Number((curve * maxFuel).toFixed(1));
    })
  );

  const nextIgn = mapData.ignOffsetDeg.map((row, r) =>
    row.map((_, c) => {
      const tpsRatio = rowCount > 1 ? r / (rowCount - 1) : 1;
      const rpmRatio = colCount > 1 ? c / (colCount - 1) : 1;
      if (r === 0 && c === 0) return 0;
      const curve = (0.35 + 0.65 * tpsRatio) * Math.sin(Math.min(1, rpmRatio * 1.05) * Math.PI * 0.78);
      return Number((Math.round(curve * maxIgn * 2) / 2).toFixed(1));
    })
  );

  const nextShiftIgn = mapData.shiftIgnDeg?.map((row) =>
    row.map((_, c) =>
      stage === 'STAGE1'
        ? Number((Math.max(-2.5, 0.5 - c * 0.6)).toFixed(1))
        : Number((Math.max(-3.5, 0.5 - c * 0.9)).toFixed(1))
    )
  );

  const nextShiftFuel = mapData.shiftFuelPct?.map((row) =>
    row.map((_, c) => (stage === 'STAGE1' ? 1 + c : 2 + c * 2))
  );

  return {
    ...mapData,
    fuelTrimPct: nextFuel,
    ignOffsetDeg: nextIgn,
    shiftIgnDeg: nextShiftIgn,
    shiftFuelPct: nextShiftFuel,
  };
}

export type TransmissionType = 'GEAR' | 'AUTO';
export type FuelOctaneGrade = 'G95' | 'E20' | 'E85';
export type IgnitionCurveStyle =
  | 'STOCK_SAFE'
  | 'STREET_TORQUE'
  | 'HIGH_RPM_RACE'
  | 'CAM_LOPE';

export interface StockEngineSpec {
  stockBoreMm: number;
  stockStrokeMm: number;
  transmission: TransmissionType;
  label: string;
}

export interface BoreStrokePreset {
  id: string;
  label: string;
  boreMm: number | 'STOCK';
  strokeAddMm: number;
}

export const BORE_STROKE_PRESETS: BoreStrokePreset[] = [
  { id: 'stock', label: 'ลูกเดิม · ชักเดิม', boreMm: 'STOCK', strokeAddMm: 0 },
  { id: '53', label: 'ลูก 53 · ชักเดิม', boreMm: 53, strokeAddMm: 0 },
  { id: '54_3', label: 'ลูก 54 · ชัก +3', boreMm: 54, strokeAddMm: 3 },
  { id: '56_3', label: 'ลูก 56 · ชัก +3', boreMm: 56, strokeAddMm: 3 },
  { id: '57_5', label: 'ลูก 57 · ชัก +5', boreMm: 57, strokeAddMm: 5 },
  { id: '59_5', label: 'ลูก 59 · ชัก +5', boreMm: 59, strokeAddMm: 5 },
  { id: '63_5', label: 'ลูก 63 · ชัก +5', boreMm: 63, strokeAddMm: 5 },
];

export interface IgnitionPresetSpec {
  id: IgnitionCurveStyle;
  label: string;
  description: string;
  idleDeg: number;
  midTorqueDeg: number;
  peakHighRpmDeg: number;
  wotRetardDeg: number;
}

export const IGNITION_CURVE_PRESETS: IgnitionPresetSpec[] = [
  {
    id: 'STOCK_SAFE',
    label: 'เดิม-ปลอดภัย',
    description: 'ไล่ไฟนุ่ม ปลอดภัยต่อหัวลูกสูบ เหมาะกับรถใช้งานประจำวัน',
    idleDeg: 12.0,
    midTorqueDeg: 25.5,
    peakHighRpmDeg: 28.5,
    wotRetardDeg: -0.5,
  },
  {
    id: 'STREET_TORQUE',
    label: 'สตรีท-ท่อแต่ง',
    description: 'เร่งองศาไฟกลาง-ปลายให้บิดติดมือ แรงบิดมาไว',
    idleDeg: 13.5,
    midTorqueDeg: 29.5,
    peakHighRpmDeg: 32.5,
    wotRetardDeg: -1.5,
  },
  {
    id: 'HIGH_RPM_RACE',
    label: 'ลูกโต-แคมซิ่ง',
    description: 'ไฟปลายลึกสำหรับรถทำลูก-ชัก รอบสูง ลดไฟตอนบิด 100% กันเขก',
    idleDeg: 14.5,
    midTorqueDeg: 32.0,
    peakHighRpmDeg: 35.0,
    wotRetardDeg: -2.5,
  },
  {
    id: 'CAM_LOPE',
    label: 'เดินหอบ-ยิงท่อ',
    description: 'หน่วงไฟช่วงเดินเบาให้เสียงหอบเป็นลูก แล้วเร่งไฟช่วงกลาง-ปลาย',
    idleDeg: 9.0,
    midTorqueDeg: 29.0,
    peakHighRpmDeg: 33.0,
    wotRetardDeg: -1.5,
  },
];

export interface EngineAutoTuneConfig {
  stockBoreMm: number;
  stockStrokeMm: number;
  boreMm: number;
  strokeMm: number;
  transmission: TransmissionType;
  fuelGrade: FuelOctaneGrade;
  targetWotAfr: number;
  targetCruiseAfr: number;
  ignStyle: IgnitionCurveStyle;
  idleDeg: number;
  midTorqueDeg: number;
  peakHighRpmDeg: number;
  wotRetardDeg: number;
  applyFuelAuto: boolean;
  applyIgnitionBuilder: boolean;
  applyLiveAfrTrim: boolean;
}

export function calcDisplacementCc(boreMm: number, strokeMm: number): number {
  const b = Math.max(25, Math.min(110, boreMm || 50));
  const s = Math.max(25, Math.min(110, strokeMm || 55));
  return Number((Math.PI * 0.25 * (b / 10) * (b / 10) * (s / 10)).toFixed(1));
}

export function getDefaultEngineSpecForEcu(ecuCode: string): StockEngineSpec {
  const upper = ecuCode.toUpperCase();
  if (/K1Z|K2S|K1ZP|K0WL|K0WM/.test(upper)) {
    return {
      stockBoreMm: 60.0,
      stockStrokeMm: 55.5,
      transmission: 'AUTO',
      label: 'eSP+ 160cc 4V (CVT ออโต้)',
    };
  }
  if (/K36|K59|K97|K0W/.test(upper)) {
    return {
      stockBoreMm: 57.3,
      stockStrokeMm: 57.9,
      transmission: 'AUTO',
      label: 'eSP 150cc (CVT ออโต้)',
    };
  }
  if (/K2T|K3M/.test(upper)) {
    return {
      stockBoreMm: 53.5,
      stockStrokeMm: 55.5,
      transmission: 'AUTO',
      label: 'eSP+ 125cc 4V (CVT ออโต้)',
    };
  }
  if (/K60|K12/.test(upper)) {
    return {
      stockBoreMm: 52.4,
      stockStrokeMm: 57.9,
      transmission: 'AUTO',
      label: 'eSP 125cc (CVT ออโต้)',
    };
  }
  if (/K2F|K20|K44/.test(upper)) {
    return {
      stockBoreMm: 50.0,
      stockStrokeMm: 55.1,
      transmission: 'AUTO',
      label: 'Scoopy / Zoomer 110cc (CVT ออโต้)',
    };
  }
  if (/K04|K1B/.test(upper)) {
    return {
      stockBoreMm: 72.0,
      stockStrokeMm: 68.5,
      transmission: 'AUTO',
      label: 'Forza 280–330cc (CVT ออโต้)',
    };
  }
  if (/KPP|K45|K56/.test(upper)) {
    return {
      stockBoreMm: 57.3,
      stockStrokeMm: 57.8,
      transmission: 'GEAR',
      label: 'DOHC 150cc (เกียร์ธรรมดา)',
    };
  }
  if (/KYZ|K73|KZV|KVL|K2P|K26|K0G|K76|K94/.test(upper)) {
    return {
      stockBoreMm: 52.4,
      stockStrokeMm: 57.9,
      transmission: 'GEAR',
      label: 'Wave 125i / 125cc หัวฉีด (เกียร์ธรรมดา)',
    };
  }
  return {
    stockBoreMm: 50.0,
    stockStrokeMm: 55.6,
    transmission: 'GEAR',
    label: 'Wave 110i / Super Cub (เกียร์ธรรมดา)',
  };
}

// Base Honda OEM BTDC curve mapped linearly across RPM columns (matches romCodeSync decode/encode)
export function getStockBaseBtdcForCol(colIdx: number, totalCols: number): number {
  if (totalCols <= 1) return 12;
  const ratio = Math.max(0, Math.min(1, colIdx / (totalCols - 1)));
  return Number((12 + ratio * 15).toFixed(1));
}

export function buildIgnitionBtdcMatrix(
  tpsBins: number[],
  rpmBins: number[],
  cfg: Pick<
    EngineAutoTuneConfig,
    | 'transmission'
    | 'fuelGrade'
    | 'ignStyle'
    | 'idleDeg'
    | 'midTorqueDeg'
    | 'peakHighRpmDeg'
    | 'wotRetardDeg'
  >
): number[][] {
  const rowCount = Math.max(1, tpsBins.length);
  const colCount = Math.max(1, rpmBins.length);
  const octaneBonus = cfg.fuelGrade === 'E85' ? 2.0 : cfg.fuelGrade === 'E20' ? 0.8 : 0;
  const cvtMidBoost = cfg.transmission === 'AUTO' ? 1.0 : 0;

  const matrix: number[][] = [];
  for (let r = 0; r < rowCount; r++) {
    const tps = tpsBins[r] ?? (r / Math.max(1, rowCount - 1)) * 100;
    const tpsRatio = Math.max(0, Math.min(1, tps / 100));
    const rowVals: number[] = [];

    for (let c = 0; c < colCount; c++) {
      const rpmRatio = colCount <= 1 ? 1 : c / (colCount - 1);

      // Smooth 3-point RPM timing spine: Idle -> Mid Torque (at ~55% RPM) -> Peak High RPM
      let baseCurveDeg: number;
      if (rpmRatio <= 0.55) {
        const t = rpmRatio / 0.55;
        const eased = Math.sin(t * Math.PI * 0.5);
        baseCurveDeg =
          cfg.idleDeg + (cfg.midTorqueDeg + cvtMidBoost - cfg.idleDeg) * eased;
      } else {
        const t = (rpmRatio - 0.55) / 0.45;
        baseCurveDeg =
          cfg.midTorqueDeg +
          cvtMidBoost +
          (cfg.peakHighRpmDeg - (cfg.midTorqueDeg + cvtMidBoost)) * t;
      }

      // Light-throttle cruise gets slightly more vacuum-advance feel (+2° at 25-50% TPS mid-RPM)
      // while 100% TPS high load applies wotRetardDeg to prevent detonation.
      let loadAdjust = 0;
      if (tpsRatio <= 0.15 && rpmRatio <= 0.2) {
        loadAdjust = cfg.ignStyle === 'CAM_LOPE' ? -1.5 : 0;
      } else if (tpsRatio <= 0.55 && rpmRatio > 0.25) {
        loadAdjust = 1.5 * Math.sin(tpsRatio * Math.PI);
      } else if (tpsRatio > 0.55) {
        const wotFactor = (tpsRatio - 0.55) / 0.45;
        loadAdjust = cfg.wotRetardDeg * wotFactor;
      }

      const rawDeg = baseCurveDeg + loadAdjust + (c === 0 && r === 0 ? 0 : octaneBonus);
      const clampedDeg = Math.max(5, Math.min(44, Math.round(rawDeg * 2) / 2));
      rowVals.push(Number(clampedDeg.toFixed(1)));
    }
    matrix.push(rowVals);
  }
  return matrix;
}

export interface AutoEngineTunePreview {
  nextMap: MapTableData;
  btdcMatrix: number[][];
  stockCc: number;
  newCc: number;
  ccGainPct: number;
  fuelRangePct: { min: number; max: number };
  btdcRangeDeg: { min: number; max: number };
  liveMatchedCells: number;
}

export function buildAutoEngineTuneResult(
  mapData: MapTableData,
  cfg: EngineAutoTuneConfig,
  liveHistory?: LiveTelemetrySample[]
): AutoEngineTunePreview {
  const stockCc = calcDisplacementCc(cfg.stockBoreMm, cfg.stockStrokeMm);
  const newCc = calcDisplacementCc(cfg.boreMm, cfg.strokeMm);
  const ccRatio = newCc / Math.max(30, stockCc);
  const ccGainPct = Number(((ccRatio - 1) * 100).toFixed(1));

  // Volumetric scaling from bore/stroke increase + fuel octane stoichiometric adjustment
  const displacementFuelPct = (ccRatio - 1) * 100 * 0.72;
  const fuelGradeBiasPct =
    cfg.fuelGrade === 'E85' ? 24 : cfg.fuelGrade === 'E20' ? 4 : 0;

  const rowCount = mapData.fuelTrimPct.length;
  const colCount = mapData.fuelTrimPct[0]?.length ?? 7;

  // Build optional closed-loop AF error table from real live history calibrated with basic O2 (0-1V)
  const afrSum = Array.from({ length: rowCount }, () => Array(colCount).fill(0));
  const afrCount = Array.from({ length: rowCount }, () => Array(colCount).fill(0));
  if (cfg.applyLiveAfrTrim && liveHistory && liveHistory.length > 0) {
    let prevSample: LiveTelemetrySample | null = null;
    for (const s of liveHistory) {
      const verdict = evaluateSampleForAfrLog(
        s,
        prevSample,
        DEFAULT_SCOOTER_AF_FILTERS,
        'NARROWBAND_STOCK'
      );
      if (s.timestamp > 0) {
        prevSample = s;
      }
      if (!verdict.accept || verdict.afr < 9.5 || verdict.afr > 18.0) continue;

      let bestR = 0;
      let minR = Infinity;
      mapData.tpsBins.forEach((t, idx) => {
        const d = Math.abs(t - s.tpsPct);
        if (d < minR) {
          minR = d;
          bestR = idx;
        }
      });
      let bestC = 0;
      let minC = Infinity;
      mapData.rpmBins.forEach((rpm, idx) => {
        const d = Math.abs(rpm - s.rpm);
        if (d < minC) {
          minC = d;
          bestC = idx;
        }
      });
      afrSum[bestR][bestC] += verdict.afr;
      afrCount[bestR][bestC] += 1;
    }
  }

  let liveMatchedCells = 0;
  let minFuel = Infinity;
  let maxFuel = -Infinity;

  const nextFuel = mapData.fuelTrimPct.map((row, r) => {
    const tps = mapData.tpsBins[r] ?? (r / Math.max(1, rowCount - 1)) * 100;
    const tpsRatio = Math.max(0, Math.min(1, tps / 100));

    return row.map((curVal, c) => {
      if (!cfg.applyFuelAuto) {
        minFuel = Math.min(minFuel, curVal);
        maxFuel = Math.max(maxFuel, curVal);
        return curVal;
      }

      const rpmRatio = colCount <= 1 ? 1 : c / (colCount - 1);
      // Desired target AFR interpolates smoothly from cruise (low TPS) to WOT (100% TPS)
      const desiredAfr =
        cfg.targetCruiseAfr + (cfg.targetWotAfr - cfg.targetCruiseAfr) * Math.pow(tpsRatio, 1.15);

      // Base fuel trim from stoichiometric 14.7 -> target AFR
      const afrTargetTrim = (14.7 / Math.max(10.5, desiredAfr) - 1) * 100;

      // Transmission load shaping: CVT AUTO carries heavier sustained load in 35%..78% RPM
      const cvtMidRich =
        cfg.transmission === 'AUTO' && tpsRatio >= 0.35 && rpmRatio >= 0.28 && rpmRatio <= 0.82
          ? 2.4 * Math.sin(((rpmRatio - 0.28) / 0.54) * Math.PI)
          : 0;

      // Top-end mechanical gear safety enrichment
      const gearTopSafety =
        cfg.transmission === 'GEAR' && tpsRatio >= 0.7 && rpmRatio >= 0.75
          ? 1.8
          : 0;

      // Scale displacement gain more strongly as throttle opens (0.45 idle -> 1.0 WOT)
      const loadFactor = 0.45 + 0.55 * tpsRatio;
      let totalTrim =
        afrTargetTrim +
        displacementFuelPct * loadFactor +
        fuelGradeBiasPct * (0.65 + 0.35 * tpsRatio) +
        cvtMidRich +
        gearTopSafety;

      if (cfg.applyLiveAfrTrim && afrCount[r][c] > 0) {
        liveMatchedCells += 1;
        const avgMeasured = afrSum[r][c] / afrCount[r][c];
        const correctionPct = (avgMeasured / Math.max(10.5, desiredAfr) - 1) * 100;
        totalTrim = curVal + correctionPct * 0.65;
      }

      const clamped = Number(Math.max(-28, Math.min(45, totalTrim)).toFixed(1));
      minFuel = Math.min(minFuel, clamped);
      maxFuel = Math.max(maxFuel, clamped);
      return clamped;
    });
  });

  const btdcMatrix = buildIgnitionBtdcMatrix(mapData.tpsBins, mapData.rpmBins, cfg);
  let minBtdc = Infinity;
  let maxBtdc = -Infinity;

  const nextIgn = mapData.ignOffsetDeg.map((row, r) =>
    row.map((curOffset, c) => {
      const baseBtdc = getStockBaseBtdcForCol(c, colCount);
      const targetBtdc = btdcMatrix[r]?.[c] ?? baseBtdc;
      minBtdc = Math.min(minBtdc, targetBtdc);
      maxBtdc = Math.max(maxBtdc, targetBtdc);
      if (!cfg.applyIgnitionBuilder) return curOffset;
      const offsetDeg = targetBtdc - baseBtdc;
      return Number(
        Math.max(-15, Math.min(20, Math.round(offsetDeg * 2) / 2)).toFixed(1)
      );
    })
  );

  // Tune shift maps consistently with GEAR vs AUTO CVT selection
  const nextShiftIgn = mapData.shiftIgnDeg?.map((row, r) =>
    row.map((curVal, c) => {
      if (!cfg.applyIgnitionBuilder) return curVal;
      if (cfg.transmission === 'AUTO') {
        // CVT belt stays engaged smoothly without hard gear cut
        return Number((0.5 + (c >= 2 ? 0.5 : 0)).toFixed(1));
      }
      const gearSlope = r * 0.25;
      return Number(Math.max(-4.5, 0.5 - c * 0.8 + gearSlope).toFixed(1));
    })
  );

  const nextShiftFuel = mapData.shiftFuelPct?.map((row) =>
    row.map((curVal, c) => {
      if (!cfg.applyFuelAuto) return curVal;
      const ccBonus = Math.max(0, Math.round(displacementFuelPct * 0.25));
      if (cfg.transmission === 'AUTO') {
        return Number(Math.min(25, 2 + c + ccBonus).toFixed(1));
      }
      return Number(Math.min(30, 2 + c * 1.5 + ccBonus).toFixed(1));
    })
  );

  return {
    nextMap: {
      ...mapData,
      fuelTrimPct: nextFuel,
      ignOffsetDeg: nextIgn,
      shiftIgnDeg: nextShiftIgn,
      shiftFuelPct: nextShiftFuel,
    },
    btdcMatrix,
    stockCc,
    newCc,
    ccGainPct,
    fuelRangePct: {
      min: Number((Number.isFinite(minFuel) ? minFuel : 0).toFixed(1)),
      max: Number((Number.isFinite(maxFuel) ? maxFuel : 0).toFixed(1)),
    },
    btdcRangeDeg: {
      min: Number((Number.isFinite(minBtdc) ? minBtdc : 12).toFixed(1)),
      max: Number((Number.isFinite(maxBtdc) ? maxBtdc : 27).toFixed(1)),
    },
    liveMatchedCells,
  };
}

