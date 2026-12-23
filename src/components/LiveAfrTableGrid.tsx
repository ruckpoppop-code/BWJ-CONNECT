import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CheckCircle2, Gauge, Palette, RotateCcw, Sliders } from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { formatFuelValue } from '../utils/storage';
import { TableGradientCustomizerPanel } from './ThemeColorControls';
import {
  DEFAULT_TABLE_GRADIENT,
  TableColorGradientConfig,
  getTableGradientCellStyle,
  mapLiveAfrToGradientPos,
} from '../utils/themeColors';
import {
  AfrCollectionFilters,
  AfrFilterStats,
  AfrGridProfile,
  DEFAULT_SCOOTER_AF_FILTERS,
  EMPTY_FILTER_STATS,
  O2CalibrationMode,
  buildAfrGridAxes,
  computeSuggestedTrimDeltaPct,
  evaluateSampleForAfrLog,
  getCellConfidenceLevel,
  isLeadOrGiornoEcu,
  isScooterCvtEcu,
  resolveCalibratedAfr,
} from '../lib/scooterAfHelper';

interface LiveAfrTableGridProps {
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  ecuCode?: string;
  ecuModelName?: string;
  isLandscapeMode?: boolean;
  afDelayMs?: number;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
  onApplySuggestedFuelTrim?: (nextFuelTrimPct: number[][]) => void;
}

type AfrTableMode = 'AVG' | 'LATEST' | 'DELTA' | 'SUGGEST';

interface CellStats {
  sumAfr: number;
  count: number;
  lastAfr: number;
  minAfr: number;
  maxAfr: number;
}

function findNearestIndex(bins: number[], value: number): number {
  if (bins.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(bins[0] - value);
  for (let i = 1; i < bins.length; i++) {
    const dist = Math.abs(bins[i] - value);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function trimToTargetAfr(trimPct: number): number {
  return 14.7 / Math.max(0.25, 1 + trimPct / 100);
}

const LiveAfrTableGridInner: React.FC<LiveAfrTableGridProps> = ({
  live,
  history,
  mapData,
  fuelUnit,
  revLimitRpm,
  ecuCode,
  ecuModelName,
  isLandscapeMode = false,
  afDelayMs = 20,
  tableGradient,
  onUpdateTableGradient,
  onApplySuggestedFuelTrim,
}) => {
  const isScooter = isScooterCvtEcu(ecuCode);
  const isLeadOrGiorno = isLeadOrGiornoEcu(ecuCode);

  const [tableMode, setTableMode] = useState<AfrTableMode>(() =>
    isLeadOrGiorno ? 'AVG' : 'LATEST'
  );
  const [gridProfile, setGridProfile] = useState<AfrGridProfile>(() =>
    isScooter ? 'SCOOTER_ESP' : 'HIGH_RES'
  );
  const [filters, setFilters] = useState<AfrCollectionFilters>(
    DEFAULT_SCOOTER_AF_FILTERS
  );
  const [o2Mode] = useState<O2CalibrationMode>('NARROWBAND_STOCK');
  const [selectedCoord, setSelectedCoord] = useState<{ r: number; c: number } | null>(null);
  const [cellMap, setCellMap] = useState<Record<string, CellStats>>({});
  const [filterStats, setFilterStats] = useState<AfrFilterStats>(EMPTY_FILTER_STATS);
  const [lastSkipNotice, setLastSkipNotice] = useState<string | null>(null);
  const [appliedTrimNotice, setAppliedTrimNotice] = useState<string | null>(null);
  const [showColorDrawer, setShowColorDrawer] = useState<boolean>(false);
  const [localGradient, setLocalGradient] = useState<TableColorGradientConfig>(DEFAULT_TABLE_GRADIENT);

  const lastRecordedTsRef = useRef<number>(0);
  const prevRawSampleRef = useRef<LiveTelemetrySample | null>(null);

  // Auto-select CVT eSP+ profile when switching onto Lead / Giorno
  useEffect(() => {
    if (isScooterCvtEcu(ecuCode)) {
      setGridProfile('SCOOTER_ESP');
      if (isLeadOrGiornoEcu(ecuCode)) {
        setTableMode((prev) => (prev === 'LATEST' ? 'AVG' : prev));
      }
    }
  }, [ecuCode]);

  const activeGradient = tableGradient ?? localGradient;
  const handleGradientChange = (next: TableColorGradientConfig) => {
    setLocalGradient(next);
    onUpdateTableGradient?.(next);
  };

  const { cols, rows } = useMemo(
    () => buildAfrGridAxes(gridProfile, mapData, revLimitRpm),
    [gridProfile, mapData, revLimitRpm]
  );

  // Compute target AFR matrix corresponding to current rows/cols
  const targetAfrMatrix = useMemo(() => {
    const srcRows = mapData.fuelTrimPct.length;
    const srcCols = mapData.fuelTrimPct[0]?.length ?? 1;
    return rows.map((tps, rIdx) =>
      cols.map((rpm, cIdx) => {
        if (gridProfile === 'MAP_DEFAULT') {
          const trim = mapData.fuelTrimPct[rIdx]?.[cIdx] ?? 0;
          return trimToTargetAfr(trim);
        }
        const srcR = findNearestIndex(mapData.tpsBins, tps);
        const srcC = findNearestIndex(mapData.rpmBins, rpm);
        const clampedR = Math.min(srcRows - 1, Math.max(0, srcR));
        const clampedC = Math.min(srcCols - 1, Math.max(0, srcC));
        const trim = mapData.fuelTrimPct[clampedR]?.[clampedC] ?? 0;
        return trimToTargetAfr(trim);
      })
    );
  }, [rows, cols, gridProfile, mapData]);

  // Seed from existing history on mount, grid dimension change, filter change, or O2 mode change
  useEffect(() => {
    const next: Record<string, CellStats> = {};
    const statsCounter: AfrFilterStats = { ...EMPTY_FILTER_STATS };
    let maxTs = 0;
    let prevSample: LiveTelemetrySample | null = null;

    for (const sample of history) {
      const verdict = evaluateSampleForAfrLog(sample, prevSample, filters, o2Mode);
      if (sample.timestamp > 0) {
        prevSample = sample;
      }
      if (sample.timestamp > maxTs) {
        maxTs = sample.timestamp;
      }
      if (!verdict.accept) {
        if (verdict.reason === 'COLD_ENGINE') statsCounter.coldSkipped += 1;
        else if (verdict.reason === 'DECEL_FUEL_CUT') statsCounter.decelSkipped += 1;
        else if (verdict.reason === 'TRANSIENT_TPS') statsCounter.transientSkipped += 1;
        else statsCounter.invalidSkipped += 1;
        continue;
      }

      statsCounter.accepted += 1;
      const r = findNearestIndex(rows, sample.tpsPct);
      const c = findNearestIndex(cols, sample.rpm);
      const key = `${r}-${c}`;
      const existing = next[key];
      if (!existing) {
        next[key] = {
          sumAfr: verdict.afr,
          count: 1,
          lastAfr: verdict.afr,
          minAfr: verdict.afr,
          maxAfr: verdict.afr,
        };
      } else {
        existing.sumAfr += verdict.afr;
        existing.count += 1;
        existing.lastAfr = verdict.afr;
        existing.minAfr = Math.min(existing.minAfr, verdict.afr);
        existing.maxAfr = Math.max(existing.maxAfr, verdict.afr);
      }
    }

    setCellMap(next);
    setFilterStats(statsCounter);
    prevRawSampleRef.current = prevSample;
    lastRecordedTsRef.current = maxTs;
  }, [rows, cols, filters, o2Mode]); // re-aggregate when grid axes, filter toggles, or O2 mode change

  // Accumulate new live telemetry samples into exact TPS x RPM cell with scooter quality filtering
  useEffect(() => {
    if (live.timestamp <= 0 || live.timestamp <= lastRecordedTsRef.current) {
      return;
    }
    lastRecordedTsRef.current = live.timestamp;
    const verdict = evaluateSampleForAfrLog(
      live,
      prevRawSampleRef.current,
      filters,
      o2Mode
    );
    prevRawSampleRef.current = live;

    if (!verdict.accept) {
      setFilterStats((prev) => ({
        ...prev,
        coldSkipped:
          verdict.reason === 'COLD_ENGINE' ? prev.coldSkipped + 1 : prev.coldSkipped,
        decelSkipped:
          verdict.reason === 'DECEL_FUEL_CUT' ? prev.decelSkipped + 1 : prev.decelSkipped,
        transientSkipped:
          verdict.reason === 'TRANSIENT_TPS' ? prev.transientSkipped + 1 : prev.transientSkipped,
        invalidSkipped:
          verdict.reason === 'INVALID_SIGNAL' ? prev.invalidSkipped + 1 : prev.invalidSkipped,
      }));
      if (verdict.reason === 'COLD_ENGINE') {
        setLastSkipNotice(`เครื่องยนต์ยังเย็น (${live.ectC.toFixed(0)}°C < 65°C) — ข้ามการเก็บชั่วคราว`);
      } else if (verdict.reason === 'DECEL_FUEL_CUT') {
        setLastSkipNotice('ตรวจพบจังหวะยกคันเร่งตัดหัวฉีด (Fuel-Cut) — กรองค่าบางหลอกออก');
      } else if (verdict.reason === 'TRANSIENT_TPS') {
        setLastSkipNotice('จังหวะกระแทกคันเร่ง — รอไอเสียนิ่งก่อนลงตาราง');
      }
      return;
    }

    setLastSkipNotice(null);
    setFilterStats((prev) => ({ ...prev, accepted: prev.accepted + 1 }));

    const r = findNearestIndex(rows, live.tpsPct);
    const c = findNearestIndex(cols, live.rpm);
    const key = `${r}-${c}`;

    setCellMap((prev) => {
      const existing = prev[key];
      if (!existing) {
        return {
          ...prev,
          [key]: {
            sumAfr: verdict.afr,
            count: 1,
            lastAfr: verdict.afr,
            minAfr: verdict.afr,
            maxAfr: verdict.afr,
          },
        };
      }
      return {
        ...prev,
        [key]: {
          sumAfr: existing.sumAfr + verdict.afr,
          count: existing.count + 1,
          lastAfr: verdict.afr,
          minAfr: Math.min(existing.minAfr, verdict.afr),
          maxAfr: Math.max(existing.maxAfr, verdict.afr),
        },
      };
    });
  }, [live, rows, cols, filters, o2Mode]);

  const isEngineRunning = live.afr > 5 && (live.rpm > 0 || live.timestamp > 0);
  const isCursorStarted = live.rpm > 0;
  const activeR = isEngineRunning
    ? findNearestIndex(rows, live.tpsPct)
    : isCursorStarted
    ? findNearestIndex(rows, live.tpsPct)
    : -1;
  const activeC = isEngineRunning
    ? findNearestIndex(cols, live.rpm)
    : isCursorStarted
    ? findNearestIndex(cols, live.rpm)
    : -1;
  const maxCursorRpm = Math.max(revLimitRpm || 0, cols[cols.length - 1] ?? 10000);
  const rpmCursorPct = isCursorStarted
    ? Math.max(0, Math.min(100, (live.rpm / Math.max(1000, maxCursorRpm)) * 100))
    : 0;
  const tpsCursorPct = isCursorStarted
    ? Math.max(0, Math.min(100, live.tpsPct))
    : 0;
  const liveTrimR = isCursorStarted
    ? findNearestIndex(mapData.tpsBins, live.tpsPct)
    : -1;
  const liveTrimC = isCursorStarted
    ? findNearestIndex(mapData.rpmBins, live.rpm)
    : -1;
  const liveFuelChannelTrim =
    liveTrimR >= 0 && liveTrimC >= 0
      ? mapData.fuelTrimPct[liveTrimR]?.[liveTrimC] ?? 0
      : 0;

  const summary = useMemo(() => {
    const entries = Object.values(cellMap) as CellStats[];
    const filledCells = entries.length;
    const highConfidenceCells = entries.filter((item) => item.count >= 12).length;
    const totalSamples = entries.reduce((sum, item) => sum + item.count, 0);
    const totalAfrSum = entries.reduce((sum, item) => sum + item.sumAfr, 0);
    const totalSkipped =
      filterStats.coldSkipped +
      filterStats.decelSkipped +
      filterStats.transientSkipped;
    return {
      filledCells,
      highConfidenceCells,
      totalCells: rows.length * cols.length,
      totalSamples,
      totalSkipped,
      overallAvgAfr: totalSamples > 0 ? totalAfrSum / totalSamples : null,
    };
  }, [cellMap, filterStats, rows.length, cols.length]);

  const getCustomCellColorStyle = (
    afrVal: number | null,
    deltaVal: number | null
  ): React.CSSProperties | undefined => {
    if (afrVal === null) return undefined;
    const pos = mapLiveAfrToGradientPos(
      afrVal,
      deltaVal,
      tableMode === 'DELTA' || tableMode === 'SUGGEST'
    );
    const st = getTableGradientCellStyle(pos, activeGradient);
    return {
      backgroundColor: st.backgroundColor,
      color: st.color,
      borderColor: st.borderColor,
    };
  };

  const formatCellDisplay = (
    afrVal: number,
    deltaVal: number,
    targetAfr: number
  ): string => {
    if (tableMode === 'SUGGEST') {
      const trimDelta = computeSuggestedTrimDeltaPct(afrVal, targetAfr);
      return `${trimDelta > 0 ? `+${trimDelta}` : trimDelta}%`;
    }
    if (tableMode === 'DELTA') {
      const val = fuelUnit === 'LAMBDA' ? deltaVal / 14.7 : deltaVal;
      const fixed = fuelUnit === 'LAMBDA' ? val.toFixed(2) : val.toFixed(1);
      return `${val > 0 ? `+${fixed}` : fixed}`;
    }
    if (fuelUnit === 'LAMBDA') {
      return (afrVal / 14.7).toFixed(2);
    }
    return afrVal.toFixed(1);
  };

  const handleApplySuggestedToMap = () => {
    if (!onApplySuggestedFuelTrim) return;
    // Map collected cell averages back onto mapData.tpsBins x mapData.rpmBins
    const buckets: Record<string, { sumDelta: number; count: number }> = {};

    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols.length; c++) {
        const stats = cellMap[`${r}-${c}`];
        if (!stats || stats.count < 3) continue;
        const avgAfr = stats.sumAfr / stats.count;
        const targetAfr = targetAfrMatrix[r]?.[c] ?? 13.5;
        const deltaPct = computeSuggestedTrimDeltaPct(avgAfr, targetAfr);
        if (deltaPct === 0) continue;

        const mapR = findNearestIndex(mapData.tpsBins, rows[r]);
        const mapC = findNearestIndex(mapData.rpmBins, cols[c]);
        const key = `${mapR}-${mapC}`;
        const cur = buckets[key] ?? { sumDelta: 0, count: 0 };
        cur.sumDelta += deltaPct;
        cur.count += 1;
        buckets[key] = cur;
      }
    }

    const updatedCells = Object.keys(buckets).length;
    if (updatedCells === 0) {
      setAppliedTrimNotice('ยังไม่มีช่องที่เก็บครบอย่างน้อย 3 ครั้ง หรือค่าใกล้เคียงเป้าแล้ว');
      return;
    }

    const nextFuel = mapData.fuelTrimPct.map((rowArr, rIdx) =>
      rowArr.map((curTrim, cIdx) => {
        const b = buckets[`${rIdx}-${cIdx}`];
        if (!b) return curTrim;
        const avgDelta = Math.round(b.sumDelta / b.count);
        return Math.max(-35, Math.min(45, curTrim + avgDelta));
      })
    );

    onApplySuggestedFuelTrim(nextFuel);
    setAppliedTrimNotice(
      `อัปเดตค่าน้ำมันแนะนำลงตารางจูนเมนู 1 แล้ว (${updatedCells} ช่อง)`
    );
    window.setTimeout(() => setAppliedTrimNotice(null), 5000);
  };

  const inspectedCoord =
    selectedCoord ?? (activeR >= 0 && activeC >= 0 ? { r: activeR, c: activeC } : null);
  const inspectedStats = inspectedCoord
    ? cellMap[`${inspectedCoord.r}-${inspectedCoord.c}`]
    : undefined;
  const inspectedTargetAfr = inspectedCoord
    ? targetAfrMatrix[inspectedCoord.r]?.[inspectedCoord.c]
    : undefined;
  const inspectedAvgAfr = inspectedStats
    ? inspectedStats.sumAfr / inspectedStats.count
    : undefined;
  const inspectedSuggestedDelta =
    inspectedAvgAfr !== undefined && inspectedTargetAfr !== undefined
      ? computeSuggestedTrimDeltaPct(inspectedAvgAfr, inspectedTargetAfr)
      : undefined;

  return (
    <section
      className={`rounded-2xl border border-emerald-500/25 carbon-panel ${
        isLandscapeMode ? 'p-2.5 sm:p-3 space-y-2' : 'p-3 sm:p-4 space-y-3'
      }`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 border-b border-emerald-500/15 pb-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-bold text-white">
            ตารางเก็บ AF เรียลไทม์ ({gridProfile === 'SCOOTER_ESP' ? 'Lead / Giorno eSP+ CVT' : fuelUnit} Matrix)
          </h2>
          <p className="mt-0.5 font-mono-num text-xs text-neutral-400">
            {ecuModelName ? `${ecuModelName} · ` : ''}
            {isEngineRunning
              ? `ตำแหน่งสด: ${rows[activeR]}% TPS · ${cols[activeC]?.toLocaleString()} RPM${typeof live.o2Voltage === 'number' && live.o2Voltage > 0 ? ` · O2 ${live.o2Voltage.toFixed(2)}V` : ''} · ${formatFuelValue(resolveCalibratedAfr(live, o2Mode) || live.afr, fuelUnit)}`
              : 'เสียบสาย OTG เข้ากล่อง ECU เพื่อเก็บค่า AF ลงตารางอัตโนมัติ'}
            {summary.totalSamples > 0
              ? ` · เก็บแล้ว ${summary.filledCells}/${summary.totalCells} ช่อง (${summary.totalSamples} ครั้ง · แม่นยำสูง ${summary.highConfidenceCells} ช่อง)`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Display Mode Selector */}
          <div className="flex flex-wrap items-center rounded-lg border border-emerald-500/20 bg-[#040906]/90 p-0.5">
            <button
              type="button"
              onClick={() => setTableMode('AVG')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'AVG'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              AF เฉลี่ย
            </button>
            <button
              type="button"
              onClick={() => setTableMode('LATEST')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'LATEST'
                  ? 'bg-emerald-400 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              AF ล่าสุด
            </button>
            <button
              type="button"
              onClick={() => setTableMode('DELTA')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'DELTA'
                  ? 'bg-amber-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              ต่างจากเป้า (Δ)
            </button>
            <button
              type="button"
              onClick={() => setTableMode('SUGGEST')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'SUGGEST'
                  ? 'bg-cyan-400 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              แนะนำปรับน้ำมัน (%)
            </button>
          </div>

          {/* Grid Axis Profile Cycle */}
          <select
            aria-label="เลือกรูปแบบช่องรอบและคันเร่ง"
            value={gridProfile}
            onChange={(e) => setGridProfile(e.target.value as AfrGridProfile)}
            className="min-h-[38px] rounded-lg border border-emerald-500/35 bg-[#040906]/90 px-3 py-1.5 text-xs font-semibold text-emerald-200 focus:border-emerald-400 focus:outline-none"
          >
            <option value="SCOOTER_ESP">โหมด Lead / Giorno eSP+ (12×8 CVT)</option>
            <option value="HIGH_RES">ตารางมาตรฐานละเอียด (12×8)</option>
            <option value="MAP_DEFAULT">อ้างอิงตามตารางจูน (7×5)</option>
          </select>

          {/* Table Gradient Customizer Toggle */}
          <button
            type="button"
            onClick={() => setShowColorDrawer((v) => !v)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              showColorDrawer
                ? 'border-white bg-white/15 text-white'
                : 'border-emerald-500/30 bg-[#040906]/90 text-emerald-200 hover:border-emerald-400'
            }`}
          >
            <Palette className="h-3.5 w-3.5 shrink-0" />
            <span>สีตาราง</span>
            <span
              className="h-2.5 w-6 rounded-sm border border-white/25 shrink-0"
              style={{
                background: `linear-gradient(to right, ${activeGradient.richColor}, ${activeGradient.idealColor}, ${activeGradient.leanColor})`,
              }}
              aria-hidden="true"
            />
          </button>

          {/* Reset Table Button */}
          <button
            type="button"
            onClick={() => {
              setCellMap({});
              setFilterStats(EMPTY_FILTER_STATS);
              setLastSkipNotice(null);
              lastRecordedTsRef.current = live.timestamp;
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#040906]/90 px-3 py-1.5 text-xs font-semibold text-neutral-300 hover:border-red-500/40 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>ล้างค่าตาราง</span>
          </button>
        </div>
      </div>

      {/* Scooter Smart AF Filtering & O2 Sensor Calibration Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2 border-b border-emerald-500/15 pb-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-neutral-400 font-semibold mr-1 whitespace-nowrap">
            ตัวกรองเก็บ AF แม่นยำ:
          </span>
          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({ ...f, filterDecelFuelCut: !f.filterDecelFuelCut }))
            }
            className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filters.filterDecelFuelCut
                ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
            }`}
          >
            ตัดช่วงยกคันเร่ง (Fuel-Cut)
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({ ...f, filterColdEct: !f.filterColdEct }))
            }
            className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filters.filterColdEct
                ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
            }`}
          >
            รอเครื่องร้อน ≥65°C
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({ ...f, filterTransientTps: !f.filterTransientTps }))
            }
            className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filters.filterTransientTps
                ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
            }`}
          >
            กรองคันเร่งกระชาก
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-neutral-400 whitespace-nowrap">
              หัวอ่าน O2:
            </span>
            <span className="min-h-[36px] inline-flex items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-1 text-xs font-semibold text-emerald-200 whitespace-nowrap">
              O2 พื้นฐานติดรถ (0–1V)
            </span>
          </div>

          {onApplySuggestedFuelTrim && (
            <button
              type="button"
              onClick={handleApplySuggestedToMap}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0"
            >
              <Sliders className="h-3.5 w-3.5 shrink-0" />
              <span>ส่งค่าแนะนำไปตารางน้ำมัน</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Filtering Feedback / Applied Confirmation (Quiet text line, no decorative dots) */}
      {(summary.totalSkipped > 0 || lastSkipNotice || appliedTrimNotice) && (
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px] text-neutral-300">
          <span className="text-neutral-400">
            เก็บเข้าตาราง {filterStats.accepted} ครั้ง · กรองค่าเพี้ยนออก {summary.totalSkipped} ครั้ง
            {' ('}ยกคันเร่ง {filterStats.decelSkipped} · เครื่องเย็น {filterStats.coldSkipped} · กระชาก {filterStats.transientSkipped}
            {')'}
          </span>
          {appliedTrimNotice ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{appliedTrimNotice}</span>
            </span>
          ) : lastSkipNotice ? (
            <span className="text-amber-300">{lastSkipNotice}</span>
          ) : null}
        </div>
      )}

      {showColorDrawer && (
        <div className="rounded-xl overflow-hidden border border-white/15">
          <TableGradientCustomizerPanel
            config={activeGradient}
            onChange={handleGradientChange}
            onClose={() => setShowColorDrawer(false)}
          />
        </div>
      )}

      {/* Real-Time AF Cell Matrix Table */}
      <div
        data-hscroll="true"
        className="w-full overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#040906]/90"
      >
        <table className="min-w-[640px] w-full table-fixed border-collapse font-mono-num tabular-nums text-[11px] sm:text-xs">
          <thead>
            <tr className="border-b border-emerald-500/20 bg-[#07130D]">
              <th className="w-[72px] sm:w-[88px] p-2 text-left text-neutral-400 font-semibold border-r border-emerald-500/20 whitespace-nowrap">
                TPS\RPM
              </th>
              {cols.map((rpmVal, cIdx) => {
                const isColActive = cIdx === activeC;
                return (
                  <th
                    key={cIdx}
                    className={`p-1.5 text-center border-r border-emerald-500/15 last:border-r-0 min-w-[48px] ${
                      isColActive
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : 'text-neutral-300 font-semibold'
                    }`}
                  >
                    {rpmVal.toLocaleString()}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((tpsVal, rIdx) => {
              const isRowActive = rIdx === activeR;
              return (
                <tr key={rIdx} className="border-b border-emerald-500/15 last:border-b-0">
                  <td
                    className={`${
                      isLandscapeMode ? 'px-2 py-1' : 'px-2 py-1.5 sm:p-2'
                    } font-semibold border-r border-emerald-500/20 whitespace-nowrap ${
                      isRowActive
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-[#07130D] text-neutral-300'
                    }`}
                  >
                    {tpsVal}% TPS
                  </td>
                  {cols.map((_, cIdx) => {
                    const key = `${rIdx}-${cIdx}`;
                    const stats = cellMap[key];
                    const isLiveCell = rIdx === activeR && cIdx === activeC;
                    const isSelected =
                      selectedCoord?.r === rIdx && selectedCoord?.c === cIdx;

                    const avgAfr = stats ? stats.sumAfr / stats.count : null;
                    const liveCalibratedAfr =
                      isLiveCell && live.afr > 5
                        ? evaluateSampleForAfrLog(
                            live,
                            prevRawSampleRef.current,
                            {
                              filterColdEct: false,
                              filterDecelFuelCut: false,
                              filterTransientTps: false,
                            },
                            o2Mode
                          ).afr
                        : null;

                    const measuredAfr =
                      tableMode === 'LATEST'
                        ? liveCalibratedAfr ?? stats?.lastAfr ?? null
                        : avgAfr ?? liveCalibratedAfr ?? null;

                    const targetAfr = targetAfrMatrix[rIdx]?.[cIdx] ?? 13.5;
                    const deltaVal = measuredAfr !== null ? measuredAfr - targetAfr : null;
                    const customStyle = getCustomCellColorStyle(measuredAfr, deltaVal);
                    const confidence = stats ? getCellConfidenceLevel(stats.count) : null;

                    return (
                      <td
                        key={cIdx}
                        onClick={() => setSelectedCoord({ r: rIdx, c: cIdx })}
                        style={customStyle}
                        className={`cursor-pointer border-r border-[#1E232D] last:border-r-0 p-1.5 text-center ${
                          measuredAfr === null ? 'bg-[#0D0F14] text-neutral-600' : ''
                        } ${
                          isLiveCell
                            ? 'ring-2 ring-cyan-400 ring-inset font-bold'
                            : isSelected
                            ? 'ring-1 ring-white/70 ring-inset'
                            : ''
                        }`}
                      >
                        <div className="flex flex-col items-center justify-center py-0.5 leading-tight">
                          <span className="font-bold text-xs">
                            {measuredAfr !== null && deltaVal !== null
                              ? formatCellDisplay(measuredAfr, deltaVal, targetAfr)
                              : '--'}
                          </span>
                          <span className="text-[10px] opacity-75 mt-0.5">
                            {stats
                              ? `n=${stats.count}${confidence === 'HIGH' ? '★' : ''}`
                              : isLiveCell
                              ? 'สด'
                              : `${targetAfr.toFixed(1)}`}
                          </span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Clean Hairline-Separated Moving Engine-Start Cursor Strip Below AF Table */}
      <div className="border-t border-white/10 pt-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Activity
              className={`h-4 w-4 shrink-0 ${
                isCursorStarted ? 'text-amber-300' : 'text-neutral-500'
              }`}
            />
            <span className="font-bold text-white">เคอร์เซอร์วิ่งตอนสตาร์ท</span>
            <span className="text-neutral-600">·</span>
            <span
              className={`font-mono-num ${
                isCursorStarted ? 'text-amber-200 font-semibold' : 'text-neutral-400'
              }`}
            >
              {isCursorStarted
                ? `${live.rpm.toLocaleString()} RPM · TPS ${live.tpsPct}%`
                : 'รอสตาร์ทเครื่อง (เสียบ OTG)'}
            </span>
          </div>

          {isCursorStarted && activeR >= 0 && activeC >= 0 && (
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs text-neutral-300">
              <span>
                ช่องวิ่ง{' '}
                <strong className="text-cyan-300">
                  {rows[activeR]}% × {cols[activeC]?.toLocaleString()} RPM
                </strong>
              </span>
              <span className="text-neutral-600">·</span>
              <span>
                น้ำมันจริง{' '}
                <strong className="text-emerald-300">
                  {liveFuelChannelTrim >= 0
                    ? `+${liveFuelChannelTrim.toFixed(1)}`
                    : liveFuelChannelTrim.toFixed(1)}
                  %
                </strong>
              </span>
              {live.afr > 5 && (
                <>
                  <span className="text-neutral-600">·</span>
                  <span>
                    O2 พื้นฐาน{' '}
                    <strong className="text-amber-300">
                      {typeof live.o2Voltage === 'number' && live.o2Voltage > 0
                        ? `${live.o2Voltage.toFixed(2)}V · `
                        : ''}
                      {formatFuelValue(resolveCalibratedAfr(live, o2Mode) || live.afr, fuelUnit)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono-num text-[11px]">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-neutral-300">
              <span className="flex items-center gap-1">
                <Gauge className="h-3.5 w-3.5 text-emerald-400" />
                <span>รอบเครื่อง (RPM)</span>
              </span>
              <strong className="text-emerald-300">
                {isCursorStarted ? `${live.rpm.toLocaleString()} RPM` : '0 RPM'}
              </strong>
            </div>
            <div className="relative h-3 rounded-full border border-white/10 bg-[#050b14] overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r from-cyan-500/45 via-emerald-400/60 to-amber-400/75 ${
                  afDelayMs <= 20 ? '' : 'transition-all duration-75'
                }`}
                style={{ width: `${rpmCursorPct}%` }}
              />
              <div
                className={`absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-sm bg-amber-300 border border-black shadow-[0_0_8px_rgba(252,211,77,0.9)] ${
                  afDelayMs <= 20 ? '' : 'transition-all duration-75'
                }`}
                style={{ left: `${rpmCursorPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-neutral-300">
              <span>คันเร่ง (TPS%)</span>
              <strong className="text-cyan-300">
                {isCursorStarted ? `${live.tpsPct}%` : '0%'}
                {isCursorStarted ? ` · หัวฉีด ${live.injectorMs.toFixed(2)}ms` : ''}
              </strong>
            </div>
            <div className="relative h-3 rounded-full border border-white/10 bg-[#050b14] overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r from-sky-500/45 via-cyan-400/65 to-rose-500/70 ${
                  afDelayMs <= 20 ? '' : 'transition-all duration-75'
                }`}
                style={{ width: `${tpsCursorPct}%` }}
              />
              <div
                className={`absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-sm bg-white border border-cyan-700 shadow-[0_0_8px_rgba(34,211,238,0.9)] ${
                  afDelayMs <= 20 ? '' : 'transition-all duration-75'
                }`}
                style={{ left: `${tpsCursorPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Selected / Live Cell Inspector & Color Legend */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 text-xs font-mono-num tabular-nums">
        <div className="text-neutral-300">
          {inspectedCoord ? (
            <span>
              ช่อง {rows[inspectedCoord.r]}% TPS · {cols[inspectedCoord.c]?.toLocaleString()} RPM
              {' — '}
              เป้า:{' '}
              <strong className="text-neutral-200">
                {inspectedTargetAfr ? formatFuelValue(inspectedTargetAfr, fuelUnit) : '--'}
              </strong>
              {inspectedStats && inspectedAvgAfr !== undefined ? (
                <>
                  {' · '}เฉลี่ย:{' '}
                  <strong className="text-emerald-300">
                    {formatFuelValue(inspectedAvgAfr, fuelUnit)}
                  </strong>
                  {' · '}ต่ำ/สูง:{' '}
                  <span className="text-cyan-300">{inspectedStats.minAfr.toFixed(1)}</span> /{' '}
                  <span className="text-amber-300">{inspectedStats.maxAfr.toFixed(1)}</span>
                  {inspectedSuggestedDelta !== undefined && (
                    <>
                      {' · '}แนะนำปรับ:{' '}
                      <strong className="text-cyan-300">
                        {inspectedSuggestedDelta > 0
                          ? `+${inspectedSuggestedDelta}`
                          : inspectedSuggestedDelta}
                        %
                      </strong>
                    </>
                  )}
                  {' · '}
                  {inspectedStats.count} ครั้ง
                </>
              ) : (
                <span className="text-neutral-500">
                  {' '}
                  · ยังไม่มีข้อมูลวิ่งผ่านช่องนี้ (ตัวเลขเล็กด้านล่างคือค่าเป้า)
                </span>
              )}
            </span>
          ) : (
            <span className="text-neutral-400">
              แตะที่ช่องตารางเพื่อดูรายละเอียดค่า AF เป้าหมาย เฉลี่ยจริง และ % แนะนำปรับน้ำมัน
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-300 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm inline-block border border-white/20"
              style={{ backgroundColor: activeGradient.richColor }}
            />
            หนา (&lt;13.2)
          </span>
          <span
            className="h-2 w-16 rounded-full border border-white/15"
            style={{
              background: `linear-gradient(to right, ${activeGradient.richColor}, ${activeGradient.idealColor}, ${activeGradient.leanColor})`,
            }}
            aria-hidden="true"
          />
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm inline-block border border-white/20"
              style={{ backgroundColor: activeGradient.idealColor }}
            />
            พอดี (13.2–14.2)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm inline-block border border-white/20"
              style={{ backgroundColor: activeGradient.leanColor }}
            />
            บาง (&gt;14.2)
          </span>
        </div>
      </div>
    </section>
  );
};

export const LiveAfrTableGrid = React.memo(LiveAfrTableGridInner);
