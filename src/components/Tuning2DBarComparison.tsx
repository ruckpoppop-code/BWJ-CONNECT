import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Flame,
  Gauge,
  Grid,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { getStockBaseBtdcForCol } from '../utils/tuningHelpers';

export interface Tuning2DBarComparisonProps {
  mapData: MapTableData;
  ecuCode: string;
  onUpdateMapData: (next: MapTableData) => void;
  liveTelemetry?: LiveTelemetrySample;
  revLimitRpm?: number;
  fuelUnit?: FuelMixUnit;
  compact?: boolean;
  syncLayer?: 'FUEL' | 'IGNITION';
  syncTpsRowIdx?: number;
  syncFocusColIdx?: number;
  hideEditableTable?: boolean;
  onSelectCell?: (rowIdx: number, colIdx: number) => void;
  onLayerChange?: (layer: 'FUEL' | 'IGNITION') => void;
  onOpenRealFuelTable?: () => void;
  accentHex?: string;
}

type ChartMetric = 'FUEL' | 'IGNITION';

function formatRpmShort(rpm: number): string {
  if (rpm >= 1000) {
    const k = rpm / 1000;
    return Number.isInteger(k) ? `${k}k` : `${Number(k.toFixed(1))}k`;
  }
  return String(rpm);
}

function findNearestIndex(bins: number[], value: number): number {
  if (!bins.length) return 0;
  let bestIdx = 0;
  let bestDiff = Math.abs(bins[0] - value);
  for (let i = 1; i < bins.length; i++) {
    const diff = Math.abs(bins[i] - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function interpolateBinPosition(bins: number[], value: number): number {
  if (bins.length <= 1) return 0;
  if (value <= bins[0]) return 0;
  const lastIdx = bins.length - 1;
  if (value >= bins[lastIdx]) return lastIdx;
  for (let i = 0; i < lastIdx; i++) {
    const lo = bins[i];
    const hi = bins[i + 1];
    if (value >= lo && value <= hi) {
      const span = Math.max(1, hi - lo);
      return i + (value - lo) / span;
    }
  }
  return 0;
}

function buildSmoothCurvePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

const Tuning2DBarComparisonInner: React.FC<Tuning2DBarComparisonProps> = ({
  mapData,
  ecuCode,
  onUpdateMapData,
  liveTelemetry,
  revLimitRpm,
  fuelUnit = 'AFR',
  compact = false,
  syncLayer,
  syncTpsRowIdx,
  syncFocusColIdx,
  hideEditableTable = false,
  onSelectCell,
  onLayerChange,
  onOpenRealFuelTable,
}) => {
  const [metric, setMetric] = useState<ChartMetric>(syncLayer ?? 'FUEL');
  const [tpsRowIdx, setTpsRowIdx] = useState<number>(
    Math.min(Math.max(0, syncTpsRowIdx ?? 3), Math.max(0, mapData.tpsBins.length - 1))
  );
  const [focusColIdx, setFocusColIdx] = useState<number>(
    Math.min(Math.max(0, syncFocusColIdx ?? 2), Math.max(0, mapData.rpmBins.length - 1))
  );
  const [stepSize, setStepSize] = useState<number>(1);
  const [hoveredColIdx, setHoveredColIdx] = useState<number | null>(null);
  const [followLiveTps, setFollowLiveTps] = useState<boolean>(false);

  // Sync external layer / coordinate updates cleanly when embedded alongside main table
  useEffect(() => {
    if (syncLayer && syncLayer !== metric) {
      setMetric(syncLayer);
    }
  }, [syncLayer]);

  useEffect(() => {
    if (typeof syncTpsRowIdx === 'number' && !followLiveTps) {
      const clamped = Math.max(0, Math.min(mapData.tpsBins.length - 1, syncTpsRowIdx));
      if (clamped !== tpsRowIdx) {
        setTpsRowIdx(clamped);
      }
    }
  }, [syncTpsRowIdx, mapData.tpsBins.length, followLiveTps]);

  useEffect(() => {
    if (typeof syncFocusColIdx === 'number') {
      const clamped = Math.max(0, Math.min(mapData.rpmBins.length - 1, syncFocusColIdx));
      if (clamped !== focusColIdx) {
        setFocusColIdx(clamped);
      }
    }
  }, [syncFocusColIdx, mapData.rpmBins.length]);

  // Clamp indices when ECU model changes
  useEffect(() => {
    setTpsRowIdx((prev) => Math.max(0, Math.min(mapData.tpsBins.length - 1, prev)));
    setFocusColIdx((prev) => Math.max(0, Math.min(mapData.rpmBins.length - 1, prev)));
  }, [ecuCode, mapData.tpsBins.length, mapData.rpmBins.length]);

  const rpmBins = mapData.rpmBins;
  const tpsBins = mapData.tpsBins;
  const colCount = rpmBins.length;

  const isEngineRunning = Boolean(
    liveTelemetry &&
      liveTelemetry.timestamp > 0 &&
      (liveTelemetry.rpm > 0 || liveTelemetry.tpsPct > 0 || liveTelemetry.injectorMs > 0)
  );

  const liveRpmPos = useMemo(() => {
    if (!isEngineRunning || !liveTelemetry) return 0;
    return interpolateBinPosition(rpmBins, liveTelemetry.rpm);
  }, [isEngineRunning, liveTelemetry, rpmBins]);

  const liveRpmCol = useMemo(() => {
    if (!isEngineRunning || !liveTelemetry) return -1;
    return findNearestIndex(rpmBins, liveTelemetry.rpm);
  }, [isEngineRunning, liveTelemetry, rpmBins]);

  const liveTpsRow = useMemo(() => {
    if (!isEngineRunning || !liveTelemetry) return -1;
    return findNearestIndex(tpsBins, liveTelemetry.tpsPct);
  }, [isEngineRunning, liveTelemetry, tpsBins]);

  // Optional auto-follow live TPS row when enabled
  useEffect(() => {
    if (followLiveTps && isEngineRunning && liveTpsRow >= 0 && liveTpsRow !== tpsRowIdx) {
      setTpsRowIdx(liveTpsRow);
    }
  }, [followLiveTps, isEngineRunning, liveTpsRow, tpsRowIdx]);

  const safeRowIdx = Math.max(0, Math.min(tpsBins.length - 1, tpsRowIdx));
  const safeColIdx = Math.max(0, Math.min(colCount - 1, focusColIdx));

  // Build comparison bar series for active TPS row: Stock vs Newly Tuned
  const series = useMemo(() => {
    return rpmBins.map((rpm, c) => {
      if (metric === 'FUEL') {
        const trimPct = Number((mapData.fuelTrimPct[safeRowIdx]?.[c] ?? 0).toFixed(1));
        const stockBaseline = 100; // 100% OEM factory delivery (0% trim)
        const tunedTotal = Number((100 + trimPct).toFixed(1));
        return {
          colIdx: c,
          rpm,
          stockVal: stockBaseline,
          tunedVal: tunedTotal,
          deltaVal: trimPct,
          stockLabel: '0%',
          tunedLabel: `${trimPct > 0 ? `+${trimPct}` : trimPct}%`,
          rawValue: trimPct,
        };
      }
      const stockBtdc = getStockBaseBtdcForCol(c, colCount);
      const offsetDeg = Number((mapData.ignOffsetDeg[safeRowIdx]?.[c] ?? 0).toFixed(1));
      const tunedBtdc = Number(Math.max(4, Math.min(45, stockBtdc + offsetDeg)).toFixed(1));
      return {
        colIdx: c,
        rpm,
        stockVal: stockBtdc,
        tunedVal: tunedBtdc,
        deltaVal: offsetDeg,
        stockLabel: `${stockBtdc.toFixed(1)}°`,
        tunedLabel: `${tunedBtdc.toFixed(1)}°`,
        rawValue: offsetDeg,
      };
    });
  }, [rpmBins, metric, mapData.fuelTrimPct, mapData.ignOffsetDeg, safeRowIdx, colCount]);

  // Compute dynamic chart scale bounds so differences look visually crisp & balanced
  const { minVal, maxVal } = useMemo(() => {
    if (metric === 'FUEL') {
      const vals = series.flatMap((d) => [d.stockVal, d.tunedVal]);
      const dataMin = Math.min(...vals, 88);
      const dataMax = Math.max(...vals, 114);
      const lo = Math.max(60, Math.floor((dataMin - 6) / 5) * 5);
      const hi = Math.min(155, Math.ceil((dataMax + 6) / 5) * 5);
      return { minVal: lo, maxVal: Math.max(lo + 20, hi) };
    }
    const vals = series.flatMap((d) => [d.stockVal, d.tunedVal]);
    const dataMax = Math.max(...vals, 34);
    return { minVal: 0, maxVal: Math.min(48, Math.ceil((dataMax + 4) / 5) * 5) };
  }, [metric, series]);

  // Mutate a single cell in the real table -> updates mapData -> chart re-renders smoothly
  const updateCellValue = (cIdx: number, nextRawVal: number) => {
    const rIdx = safeRowIdx;
    if (metric === 'FUEL') {
      const clamped = Number(Math.max(-35, Math.min(50, nextRawVal)).toFixed(1));
      const nextFuel = mapData.fuelTrimPct.map((row, r) =>
        r === rIdx ? row.map((v, c) => (c === cIdx ? clamped : v)) : [...row]
      );
      onUpdateMapData({ ...mapData, fuelTrimPct: nextFuel });
    } else {
      const clamped = Number(Math.max(-18, Math.min(20, nextRawVal)).toFixed(1));
      const nextIgn = mapData.ignOffsetDeg.map((row, r) =>
        r === rIdx ? row.map((v, c) => (c === cIdx ? clamped : v)) : [...row]
      );
      onUpdateMapData({ ...mapData, ignOffsetDeg: nextIgn });
    }
  };

  const nudgeFocusedCell = (delta: number) => {
    const cur = series[safeColIdx]?.rawValue ?? 0;
    updateCellValue(safeColIdx, cur + delta);
  };

  const resetRowToStock = () => {
    if (metric === 'FUEL') {
      const nextFuel = mapData.fuelTrimPct.map((row, r) =>
        r === safeRowIdx ? row.map(() => 0) : [...row]
      );
      onUpdateMapData({ ...mapData, fuelTrimPct: nextFuel });
    } else {
      const nextIgn = mapData.ignOffsetDeg.map((row, r) =>
        r === safeRowIdx ? row.map(() => 0) : [...row]
      );
      onUpdateMapData({ ...mapData, ignOffsetDeg: nextIgn });
    }
  };

  const switchMetric = (nextMetric: ChartMetric) => {
    setMetric(nextMetric);
    onLayerChange?.(nextMetric);
  };

  // Responsive SVG geometry
  const svgWidth = 920;
  const svgHeight = compact ? 236 : 284;
  const padL = 48;
  const padR = 24;
  const padT = 32;
  const padB = 34;
  const plotW = svgWidth - padL - padR;
  const plotH = svgHeight - padT - padB;
  const baseFloorY = padT + plotH;

  const valToY = (val: number) => {
    const t = Math.max(0, Math.min(1, (val - minVal) / Math.max(1, maxVal - minVal)));
    return baseFloorY - t * plotH;
  };

  const groupWidth = plotW / Math.max(1, colCount);
  const pairInnerWidth = Math.min(64, groupWidth * 0.68);
  const gapBetweenBars = Math.max(3, pairInnerWidth * 0.12);
  const stockBarW = Math.max(10, Math.round((pairInnerWidth - gapBetweenBars) * 0.42));
  const tunedBarW = Math.max(14, Math.round((pairInnerWidth - gapBetweenBars) * 0.58));

  const stockCurvePoints = series.map((item, idx) => {
    const groupCenterX = padL + groupWidth * (idx + 0.5);
    const stockCenterX = groupCenterX - (tunedBarW + gapBetweenBars) * 0.5;
    return { x: stockCenterX, y: valToY(item.stockVal) };
  });

  const tunedCurvePoints = series.map((item, idx) => {
    const groupCenterX = padL + groupWidth * (idx + 0.5);
    const tunedCenterX = groupCenterX + (stockBarW + gapBetweenBars) * 0.5;
    return { x: tunedCenterX, y: valToY(item.tunedVal) };
  });

  const stockCurvePath = useMemo(() => buildSmoothCurvePath(stockCurvePoints), [stockCurvePoints]);
  const tunedCurvePath = useMemo(() => buildSmoothCurvePath(tunedCurvePoints), [tunedCurvePoints]);

  // Continuous cursor X on the SVG axis mapped from liveRpmPos (0 .. colCount - 1)
  const liveCursorX = useMemo(() => {
    if (colCount <= 1) return padL + plotW * 0.5;
    const firstCenter = padL + groupWidth * 0.5;
    const lastCenter = padL + groupWidth * (colCount - 0.5);
    const frac = Math.max(0, Math.min(1, liveRpmPos / (colCount - 1)));
    return firstCenter + frac * (lastCenter - firstCenter);
  }, [colCount, groupWidth, liveRpmPos, padL, plotW]);

  const activeColDisplay = hoveredColIdx ?? safeColIdx;
  const activeBarItem = series[activeColDisplay] ?? series[0];

  const yTickValues = useMemo(() => {
    if (metric === 'FUEL') {
      const mid = Math.round((minVal + maxVal) / 2);
      const ticks = [minVal, 100, mid, maxVal].filter(
        (v, i, arr) => v >= minVal && v <= maxVal && arr.indexOf(v) === i
      );
      return ticks.sort((a, b) => a - b);
    }
    const step = maxVal > 35 ? 10 : 8;
    const arr: number[] = [];
    for (let v = 0; v <= maxVal; v += step) arr.push(v);
    if (arr[arr.length - 1] !== maxVal) arr.push(maxVal);
    return arr;
  }, [metric, minVal, maxVal]);

  const rpmScalePct =
    isEngineRunning && liveTelemetry && colCount > 1
      ? Math.max(0, Math.min(100, (liveRpmPos / (colCount - 1)) * 100))
      : 0;

  return (
    <section
      aria-label="กราฟแท่ง 2D เปรียบเทียบค่าเดิมกับค่าจูนใหม่"
      className="rounded-2xl border border-slate-800/80 bg-gradient-to-b from-[#080D1A] via-[#060913] to-[#04060D] p-3 sm:p-4 space-y-3 shadow-xl shadow-black/50"
    >
      {/* 1. Clean Single-Row Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Mode Toggle */}
          <div className="inline-flex items-center rounded-xl border border-slate-800 bg-[#050811] p-0.5">
            <button
              type="button"
              onClick={() => switchMetric('FUEL')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                metric === 'FUEL'
                  ? 'bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Flame className="h-3.5 w-3.5 text-cyan-400" />
              <span>น้ำมัน (% เทียบเดิม)</span>
            </button>
            <button
              type="button"
              onClick={() => switchMetric('IGNITION')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                metric === 'IGNITION'
                  ? 'bg-gradient-to-r from-violet-500/25 to-sky-500/25 text-violet-200 border border-violet-400/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Gauge className="h-3.5 w-3.5 text-violet-400" />
              <span>ไฟจุดระเบิด (°BTDC)</span>
            </button>
          </div>

          {/* Clean Color Legend */}
          <div className="flex items-center gap-3 rounded-xl border border-slate-800/70 bg-[#050811]/80 px-2.5 py-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-600/80 border border-slate-500/50" />
              <span>ค่าเดิม</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-cyan-200 font-medium">
              <span
                className={`h-2.5 w-2.5 rounded-sm ${
                  metric === 'FUEL'
                    ? 'bg-gradient-to-t from-emerald-500 to-cyan-300'
                    : 'bg-gradient-to-t from-sky-500 to-violet-400'
                }`}
              />
              <span>ค่าจูนใหม่</span>
            </span>
          </div>
        </div>

        {/* Right Controls: TPS Row Selector + Live Cursor Lock + Optional Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-[#050811] p-0.5">
            <span className="px-2 text-[10px] font-mono-num uppercase tracking-wider text-slate-500">
              TPS
            </span>
            {tpsBins.map((tps, idx) => {
              const isSelected = safeRowIdx === idx;
              const isLiveRow = isEngineRunning && liveTpsRow === idx;
              return (
                <button
                  key={`${tps}-${idx}`}
                  type="button"
                  onClick={() => {
                    setFollowLiveTps(false);
                    setTpsRowIdx(idx);
                    onSelectCell?.(idx, safeColIdx);
                  }}
                  className={`relative rounded-lg px-2 py-1 font-mono-num text-[11px] font-semibold transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                      : isLiveRow
                      ? 'text-emerald-300 border border-emerald-500/30 bg-emerald-950/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tps}%
                </button>
              );
            })}
          </div>

          {isEngineRunning && (
            <button
              type="button"
              onClick={() => setFollowLiveTps((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                followLiveTps
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-[#050811] text-slate-400 hover:text-slate-200'
              }`}
              title="สลับแถว TPS ตามคันเร่งจริงอัตโนมัติ"
            >
              <Activity className="h-3 w-3 text-emerald-400" />
              <span>ตามคันเร่งสด</span>
            </button>
          )}

          {onOpenRealFuelTable && (
            <button
              type="button"
              onClick={onOpenRealFuelTable}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-[#050811] hover:border-cyan-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors whitespace-nowrap"
            >
              <Grid className="h-3.5 w-3.5 text-cyan-400" />
              <span>ตารางใหญ่</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Clean Dark Studio 2D Luminous Comparison Bar Canvas */}
      <div
        className="relative overflow-hidden rounded-2xl border border-slate-800/60 bg-[#050811]"
        style={{
          backgroundImage:
            metric === 'FUEL'
              ? 'radial-gradient(ellipse 75% 65% at 50% 0%, rgba(16, 185, 129, 0.10) 0%, rgba(6, 182, 212, 0.05) 45%, rgba(5, 8, 17, 0.98) 100%)'
              : 'radial-gradient(ellipse 75% 65% at 50% 0%, rgba(139, 92, 246, 0.12) 0%, rgba(56, 189, 248, 0.05) 45%, rgba(5, 8, 17, 0.98) 100%)',
        }}
      >
        {/* Top Inline Info Bar inside Chart (Zero White Box!) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 pt-2.5 pb-1 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num">
            <span className="text-slate-400">
              {ecuCode} · TPS{' '}
              <strong className="text-cyan-300">{tpsBins[safeRowIdx] ?? 0}%</strong>
            </span>
            {activeBarItem && (
              <>
                <span className="text-slate-700">|</span>
                <span className="text-slate-400">
                  รอบ <strong className="text-slate-200">{activeBarItem.rpm.toLocaleString()}</strong>
                </span>
                <span className="text-slate-400">
                  เดิม <strong className="text-slate-300">{activeBarItem.stockLabel}</strong>
                </span>
                <span className="text-slate-400">
                  จูนใหม่{' '}
                  <strong
                    className={
                      metric === 'IGNITION'
                        ? 'text-violet-300'
                        : activeBarItem.deltaVal < 0
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }
                  >
                    {activeBarItem.tunedLabel}
                  </strong>
                </span>
                {metric === 'IGNITION' && (
                  <span className="text-slate-400">
                    ส่วนต่าง{' '}
                    <strong className="text-sky-300">
                      {activeBarItem.deltaVal > 0
                        ? `+${activeBarItem.deltaVal}°`
                        : `${activeBarItem.deltaVal}°`}
                    </strong>
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono-num text-[11px]">
            {isEngineRunning && liveTelemetry ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>
                  สด {liveTelemetry.rpm.toLocaleString()} RPM · TPS {liveTelemetry.tpsPct}% ·{' '}
                  {fuelUnit} {liveTelemetry.afr.toFixed(1)}
                </span>
              </span>
            ) : (
              <span className="text-slate-500">
                เคอร์เซอร์วิ่งอัตโนมัติเมื่อสตาร์ทเครื่อง · แก้เลขในตารางเพื่ออัปเดตกราฟ
              </span>
            )}
          </div>
        </div>

        {/* SVG Luminous 2D Comparison Bar Graph */}
        <div className="w-full overflow-x-auto px-1 pb-1">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[540px] h-auto select-none"
            role="img"
            aria-label="กราฟแท่ง 2D เปรียบเทียบค่าเดิมกับค่าจูนใหม่ตามรอบเครื่องยนต์"
          >
            <defs>
              {/* Stock Muted Slate Bar Gradient */}
              <linearGradient id="stockBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#64748B" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#1E293B" stopOpacity="0.22" />
              </linearGradient>

              {/* Tuned Positive / Rich Fuel Gradient (Cyan -> Emerald) */}
              <linearGradient id="fuelRichBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.95" />
                <stop offset="52%" stopColor="#10B981" stopOpacity="0.80" />
                <stop offset="100%" stopColor="#064E3B" stopOpacity="0.24" />
              </linearGradient>

              {/* Tuned Negative / Lean Fuel Gradient (Amber -> Coral) */}
              <linearGradient id="fuelLeanBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#F43F5E" stopOpacity="0.78" />
                <stop offset="100%" stopColor="#881337" stopOpacity="0.24" />
              </linearGradient>

              {/* Tuned Ignition BTDC Gradient (Violet -> Sky) */}
              <linearGradient id="ignBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C084FC" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.80" />
                <stop offset="100%" stopColor="#0C4A6E" stopOpacity="0.25" />
              </linearGradient>

              {/* Luminous Overlay Curve Stroke */}
              <linearGradient id="luminousCurveGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={metric === 'FUEL' ? '#22D3EE' : '#A78BFA'} stopOpacity="0.85" />
                <stop offset="50%" stopColor={metric === 'FUEL' ? '#34D399' : '#38BDF8'} stopOpacity="0.95" />
                <stop offset="100%" stopColor={metric === 'FUEL' ? '#FBBF24' : '#60A5FA'} stopOpacity="0.85" />
              </linearGradient>

              {/* Live Engine Cursor Vertical Beam */}
              <linearGradient id="liveCursorBeamGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#10B981" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal Reference Gridlines */}
            {yTickValues.map((tick) => {
              const y = valToY(tick);
              const isStockBaseline = metric === 'FUEL' && tick === 100;
              const label =
                metric === 'FUEL'
                  ? tick === 100
                    ? '0%'
                    : `${tick - 100 > 0 ? `+${tick - 100}` : tick - 100}%`
                  : `${tick}°`;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={svgWidth - padR}
                    y1={y}
                    y2={y}
                    stroke={isStockBaseline ? 'rgba(148,163,184,0.32)' : 'rgba(148,163,184,0.09)'}
                    strokeWidth={isStockBaseline ? 1.2 : 1}
                    strokeDasharray={isStockBaseline ? '5 4' : '3 5'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="font-mono-num"
                    fontSize={10.5}
                    fill={isStockBaseline ? '#94A3B8' : '#475569'}
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Subtle Stock Baseline Smooth Curve */}
            {stockCurvePath && (
              <path
                d={stockCurvePath}
                fill="none"
                stroke="rgba(148, 163, 184, 0.28)"
                strokeWidth={1.4}
                strokeDasharray="4 4"
              />
            )}

            {/* Paired 2D Comparison Bars per RPM Column */}
            {series.map((item, idx) => {
              const groupCenterX = padL + groupWidth * (idx + 0.5);
              // Clean centered pair: [stockBar] [gap] [tunedBar]
              const totalPairW = stockBarW + gapBetweenBars + tunedBarW;
              const leftStart = groupCenterX - totalPairW / 2;
              const stockBarX = leftStart;
              const tunedBarX = leftStart + stockBarW + gapBetweenBars;

              const stockTopY = valToY(item.stockVal);
              const stockH = Math.max(4, baseFloorY - stockTopY);

              const tunedTopY = valToY(item.tunedVal);
              const tunedH = Math.max(4, baseFloorY - tunedTopY);

              const isSelectedCol = idx === safeColIdx;
              const isLiveCol = isEngineRunning && idx === liveRpmCol;
              const isOverRevLimit = revLimitRpm ? item.rpm > revLimitRpm : false;

              const tunedFill =
                metric === 'IGNITION'
                  ? 'url(#ignBarGrad)'
                  : item.deltaVal < 0
                  ? 'url(#fuelLeanBarGrad)'
                  : 'url(#fuelRichBarGrad)';

              const topCapColor =
                metric === 'IGNITION'
                  ? '#E9D5FF'
                  : item.deltaVal < 0
                  ? '#FDE68A'
                  : '#A5F3FC';

              return (
                <g
                  key={`${item.rpm}-${idx}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredColIdx(idx)}
                  onMouseLeave={() => setHoveredColIdx(null)}
                  onClick={() => {
                    setFocusColIdx(idx);
                    onSelectCell?.(safeRowIdx, idx);
                  }}
                >
                  {/* Subtle Dark Highlight Column Backdrop when selected or live */}
                  {(isSelectedCol || isLiveCol) && (
                    <rect
                      x={groupCenterX - groupWidth * 0.44}
                      y={padT - 6}
                      width={groupWidth * 0.88}
                      height={plotH + 10}
                      rx={10}
                      fill={
                        isLiveCol
                          ? 'rgba(16, 185, 129, 0.08)'
                          : 'rgba(34, 211, 238, 0.06)'
                      }
                    />
                  )}

                  {/* Stock / Original Baseline Bar */}
                  <rect
                    x={stockBarX}
                    y={stockTopY}
                    width={stockBarW}
                    height={stockH}
                    rx={4}
                    fill="url(#stockBarGrad)"
                  />
                  <line
                    x1={stockBarX + 2}
                    x2={stockBarX + stockBarW - 2}
                    y1={stockTopY + 1}
                    y2={stockTopY + 1}
                    stroke="#64748B"
                    strokeOpacity={0.65}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                  />

                  {/* Newly Tuned Luminous Gradient Bar */}
                  <rect
                    x={tunedBarX}
                    y={tunedTopY}
                    width={tunedBarW}
                    height={tunedH}
                    rx={5}
                    fill={tunedFill}
                    opacity={isSelectedCol || isLiveCol ? 1 : 0.92}
                  />

                  {/* Luminous Crown Cap on Tuned Bar */}
                  <line
                    x1={tunedBarX + 2}
                    x2={tunedBarX + tunedBarW - 2}
                    y1={tunedTopY + 1.2}
                    y2={tunedTopY + 1.2}
                    stroke={topCapColor}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />

                  {/* Tuned Numeric Value Label above Tuned Bar */}
                  <text
                    x={tunedBarX + tunedBarW / 2}
                    y={Math.max(15, tunedTopY - 8)}
                    textAnchor="middle"
                    className="font-mono-num"
                    fontSize={10.5}
                    fontWeight={isSelectedCol || isLiveCol ? 700 : 600}
                    fill={
                      isLiveCol
                        ? '#6EE7B7'
                        : isSelectedCol
                        ? '#E2E8F0'
                        : metric === 'IGNITION'
                        ? '#DDD6FE'
                        : item.deltaVal < 0
                        ? '#FCD34D'
                        : '#99F6E4'
                    }
                  >
                    {item.tunedLabel}
                  </text>

                  {/* Invisible wider hit zone so clicking a column on touch is effortless */}
                  <rect
                    x={groupCenterX - groupWidth * 0.45}
                    y={padT - 8}
                    width={groupWidth * 0.9}
                    height={plotH + 34}
                    fill="transparent"
                  />

                  {/* X-Axis RPM Label */}
                  <text
                    x={groupCenterX}
                    y={baseFloorY + 18}
                    textAnchor="middle"
                    className="font-mono-num"
                    fontSize={10.5}
                    fontWeight={isSelectedCol || isLiveCol ? 700 : 500}
                    fill={
                      isLiveCol
                        ? '#34D399'
                        : isSelectedCol
                        ? '#38BDF8'
                        : isOverRevLimit
                        ? '#FB7185'
                        : '#64748B'
                    }
                  >
                    {formatRpmShort(item.rpm)}
                  </text>
                </g>
              );
            })}

            {/* Soft Luminous Curve Connecting Tuned Bar Peaks */}
            {tunedCurvePath && (
              <path
                d={tunedCurvePath}
                fill="none"
                stroke="url(#luminousCurveGrad)"
                strokeWidth={2.2}
                strokeLinecap="round"
                opacity={0.85}
              />
            )}

            {tunedCurvePoints.map((pt, i) => (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={i === safeColIdx || (isEngineRunning && i === liveRpmCol) ? 3.5 : 2}
                fill={metric === 'IGNITION' ? '#DDD6FE' : '#A7F3D0'}
                opacity={0.9}
              />
            ))}

            {/* Base Bottom Axis Line */}
            <line
              x1={padL}
              x2={svgWidth - padR}
              y1={baseFloorY}
              y2={baseFloorY}
              stroke="rgba(148,163,184,0.18)"
              strokeWidth={1}
            />

            {/* Live Engine-Start Moving Vertical Cursor Beam */}
            {isEngineRunning && liveTelemetry && (
              <g style={{ pointerEvents: 'none' }}>
                <rect
                  x={liveCursorX - 10}
                  y={padT - 6}
                  width={20}
                  height={plotH + 8}
                  rx={6}
                  fill="url(#liveCursorBeamGrad)"
                />
                <line
                  x1={liveCursorX}
                  x2={liveCursorX}
                  y1={padT - 6}
                  y2={baseFloorY + 4}
                  stroke="#34D399"
                  strokeWidth={2}
                  strokeOpacity={0.95}
                />
                <circle
                  cx={liveCursorX}
                  cy={padT - 6}
                  r={3.5}
                  fill="#6EE7B7"
                />
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* 3. Editable Real Tuning Numeric Table + Live Engine-Start Cursor Strip Below */}
      {!hideEditableTable && (
        <div className="rounded-2xl border border-slate-800/75 bg-[#050811]/95 overflow-hidden">
          {/* Quick Edit Stepper Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/70">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                แก้ตัวเลขในตารางเพื่อปรับกราฟแท่ง
              </span>
              <span className="font-mono-num text-[11px] text-cyan-300">
                แถว TPS {tpsBins[safeRowIdx] ?? 0}% · ช่อง {rpmBins[safeColIdx]?.toLocaleString()} RPM
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center rounded-lg border border-slate-800 bg-[#03050B] p-0.5 text-[11px] font-mono-num">
                {[0.5, 1, 2].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStepSize(s)}
                    className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                      stepSize === s
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ±{s}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => nudgeFocusedCell(-stepSize)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#080D1A] hover:border-amber-500/50 px-2.5 py-1 text-xs font-bold text-amber-300 transition-colors"
              >
                <Minus className="h-3.5 w-3.5" />
                <span className="font-mono-num">{stepSize}</span>
              </button>

              <button
                type="button"
                onClick={() => nudgeFocusedCell(stepSize)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#080D1A] hover:border-emerald-500/50 px-2.5 py-1 text-xs font-bold text-emerald-300 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="font-mono-num">{stepSize}</span>
              </button>

              <button
                type="button"
                onClick={resetRowToStock}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#080D1A] hover:border-slate-600 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition-colors"
                title="รีเซ็ตแถว TPS นี้กลับค่าเดิมโรงงาน"
              >
                <RotateCcw className="h-3 w-3" />
                <span>คืนค่าเดิม</span>
              </button>
            </div>
          </div>

          {/* Horizontal Editable Numeric Cells (Strictly Single Tuned Value + Stock Reference) */}
          <div className="overflow-x-auto px-2.5 py-2.5">
            <div
              className="grid gap-1.5 min-w-[540px]"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, colCount)}, minmax(0, 1fr))` }}
            >
              {series.map((item, c) => {
                const isSelected = c === safeColIdx;
                const isLiveCell = isEngineRunning && c === liveRpmCol;
                return (
                  <div
                    key={`cell-${item.rpm}-${c}`}
                    onClick={() => {
                      setFocusColIdx(c);
                      onSelectCell?.(safeRowIdx, c);
                    }}
                    className={`rounded-xl border px-1.5 py-1.5 text-center transition-all cursor-pointer ${
                      isLiveCell
                        ? 'border-emerald-400/70 bg-emerald-950/35 shadow-[0_0_16px_rgba(16,185,129,0.18)]'
                        : isSelected
                        ? 'border-cyan-400/65 bg-cyan-950/30'
                        : 'border-slate-800/80 bg-[#070B15] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono-num px-0.5 mb-1">
                      <span className={isLiveCell ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
                        {formatRpmShort(item.rpm)}
                      </span>
                      <span className="text-slate-500">เดิม {item.stockLabel}</span>
                    </div>

                    <input
                      type="number"
                      step={0.5}
                      aria-label={`จูน${metric === 'FUEL' ? 'น้ำมัน' : 'ชดเชยไฟ'} รอบ ${item.rpm} TPS ${tpsBins[safeRowIdx]}%`}
                      value={item.rawValue}
                      onFocus={() => {
                        setFocusColIdx(c);
                        onSelectCell?.(safeRowIdx, c);
                      }}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val)) {
                          updateCellValue(c, val);
                        }
                      }}
                      className={`w-full rounded-lg border border-slate-800 bg-[#04060D] px-1 py-1 text-center font-mono-num text-xs font-bold focus:border-cyan-400 focus:outline-none ${
                        metric === 'IGNITION'
                          ? 'text-violet-200'
                          : item.rawValue < 0
                          ? 'text-amber-300'
                          : item.rawValue > 0
                          ? 'text-emerald-300'
                          : 'text-slate-200'
                      }`}
                    />

                    <div className="mt-1 font-mono-num text-[10px] text-slate-400">
                      จูน: <span className="text-slate-200">{item.tunedLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Hairline-Separated Live Engine-Start Moving Cursor Strip Directly Under Table */}
          <div className="border-t border-slate-800/80 bg-[#04060C] px-3 py-2 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 font-mono-num text-[11px] shrink-0">
              <span
                className={`h-2 w-2 rounded-full ${
                  isEngineRunning ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]' : 'bg-slate-600'
                }`}
              />
              <span className={isEngineRunning ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                {isEngineRunning ? 'เคอร์เซอร์วิ่งสด' : 'รอสตาร์ทเครื่อง'}
              </span>
              {isEngineRunning && liveTelemetry && (
                <span className="text-cyan-200">
                  {liveTelemetry.rpm.toLocaleString()} RPM · TPS {liveTelemetry.tpsPct}%
                </span>
              )}
            </div>

            {/* Horizontal Continuous Cursor Track */}
            <div className="relative flex-1 min-w-[180px] h-2.5 rounded-full bg-slate-900/90 border border-slate-800/90 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-all duration-150"
                style={{
                  width: `${isEngineRunning ? Math.max(2, rpmScalePct) : 0}%`,
                  background:
                    metric === 'FUEL'
                      ? 'linear-gradient(90deg, rgba(34,211,238,0.28) 0%, rgba(16,185,129,0.75) 100%)'
                      : 'linear-gradient(90deg, rgba(167,139,250,0.3) 0%, rgba(56,189,248,0.8) 100%)',
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-1.5 rounded-full"
                style={{
                  left: `${isEngineRunning ? rpmScalePct : 0}%`,
                  backgroundColor: isEngineRunning ? '#6EE7B7' : '#475569',
                }}
              />
            </div>

            <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
              {isEngineRunning && liveRpmCol >= 0
                ? `ย่านปัจจุบัน: ${rpmBins[liveRpmCol]?.toLocaleString()} RPM`
                : `ช่วง ${formatRpmShort(rpmBins[0] ?? 1500)} – ${formatRpmShort(rpmBins[colCount - 1] ?? 12000)}`}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

export const Tuning2DBarComparison = React.memo(Tuning2DBarComparisonInner);
