import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, RotateCcw, Table2 } from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { formatFuelValue } from '../utils/storage';
import {
  AfrCollectionFilters,
  AfrGridProfile,
  DEFAULT_SCOOTER_AF_FILTERS,
  O2CalibrationMode,
  buildAfrGridAxes,
  computeSuggestedTrimDeltaPct,
  evaluateSampleForAfrLog,
  getCellConfidenceLevel,
  isScooterCvtEcu,
} from '../lib/scooterAfHelper';

interface RemapSignalPreviewProps {
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  ecuCode?: string;
  liveTelemetry?: LiveTelemetrySample;
  sensorHistory?: LiveTelemetrySample[];
}

type PreviewAfrMode = 'COMBINED' | 'LIVE_ONLY' | 'DELTA' | 'SUGGEST';

interface LiveCellStats {
  sumAfr: number;
  count: number;
  lastAfr: number;
  minAfr: number;
  maxAfr: number;
}

function findNearestIdx(bins: number[], value: number): number {
  if (bins.length === 0) return 0;
  let best = 0;
  let minDiff = Math.abs(bins[0] - value);
  for (let i = 1; i < bins.length; i++) {
    const diff = Math.abs(bins[i] - value);
    if (diff < minDiff) {
      minDiff = diff;
      best = i;
    }
  }
  return best;
}

function trimToAfr(trimPct: number): number {
  return 14.7 / Math.max(0.25, 1 + trimPct / 100);
}

const RemapSignalPreviewInner: React.FC<RemapSignalPreviewProps> = ({
  mapData,
  fuelUnit,
  revLimitRpm,
  ecuCode,
  liveTelemetry,
  sensorHistory = [],
}) => {
  const isScooter = isScooterCvtEcu(ecuCode);
  const [showLegend, setShowLegend] = useState(false);
  const [mode, setMode] = useState<PreviewAfrMode>('COMBINED');
  const [gridProfile, setGridProfile] = useState<AfrGridProfile>(() =>
    isScooter ? 'SCOOTER_ESP' : 'HIGH_RES'
  );
  const [filters, setFilters] = useState<AfrCollectionFilters>(
    DEFAULT_SCOOTER_AF_FILTERS
  );
  const [o2Mode] = useState<O2CalibrationMode>('NARROWBAND_STOCK');
  const [selectedCoord, setSelectedCoord] = useState<{ r: number; c: number } | null>(null);
  const [liveCells, setLiveCells] = useState<Record<string, LiveCellStats>>({});
  const lastRecordedTsRef = useRef<number>(0);
  const prevRawSampleRef = useRef<LiveTelemetrySample | null>(null);

  useEffect(() => {
    if (isScooterCvtEcu(ecuCode)) {
      setGridProfile('SCOOTER_ESP');
    }
  }, [ecuCode]);

  const rpmCeiling = Math.max(revLimitRpm || 10500, 8000);

  const { cols, rows } = useMemo(
    () => buildAfrGridAxes(gridProfile, mapData, revLimitRpm),
    [gridProfile, mapData, revLimitRpm]
  );

  const targetAfrMatrix = useMemo(() => {
    const srcRows = mapData.fuelTrimPct.length;
    const srcCols = mapData.fuelTrimPct[0]?.length ?? 1;
    return rows.map((tps, rIdx) =>
      cols.map((rpm, cIdx) => {
        if (gridProfile === 'MAP_DEFAULT') {
          const trim = mapData.fuelTrimPct[rIdx]?.[cIdx] ?? 0;
          return { trim, targetAfr: trimToAfr(trim) };
        }
        const srcR = Math.min(srcRows - 1, Math.max(0, findNearestIdx(mapData.tpsBins, tps)));
        const srcC = Math.min(srcCols - 1, Math.max(0, findNearestIdx(mapData.rpmBins, rpm)));
        const trim = mapData.fuelTrimPct[srcR]?.[srcC] ?? 0;
        return { trim, targetAfr: trimToAfr(trim) };
      })
    );
  }, [rows, cols, gridProfile, mapData]);

  // Seed recorded AF values from history when resolution, filters, or O2 mode change
  useEffect(() => {
    const next: Record<string, LiveCellStats> = {};
    let maxTs = 0;
    let prevSample: LiveTelemetrySample | null = null;

    for (const sample of sensorHistory) {
      const verdict = evaluateSampleForAfrLog(sample, prevSample, filters, o2Mode);
      if (sample.timestamp > 0) prevSample = sample;
      if (sample.timestamp > maxTs) maxTs = sample.timestamp;
      if (!verdict.accept) continue;

      const r = findNearestIdx(rows, sample.tpsPct);
      const c = findNearestIdx(cols, sample.rpm);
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
    setLiveCells(next);
    prevRawSampleRef.current = prevSample;
    lastRecordedTsRef.current = maxTs;
  }, [rows, cols, filters, o2Mode]);

  // Incrementally ingest any newly flushed history samples not yet recorded via liveTelemetry
  useEffect(() => {
    if (sensorHistory.length === 0) return;
    const latestTs = sensorHistory[sensorHistory.length - 1]?.timestamp ?? 0;
    if (latestTs <= lastRecordedTsRef.current) return;

    const additions: Array<{ key: string; afr: number }> = [];
    for (const sample of sensorHistory) {
      if (sample.timestamp <= lastRecordedTsRef.current) continue;
      lastRecordedTsRef.current = sample.timestamp;
      const verdict = evaluateSampleForAfrLog(
        sample,
        prevRawSampleRef.current,
        filters,
        o2Mode
      );
      prevRawSampleRef.current = sample;
      if (!verdict.accept) continue;
      const r = findNearestIdx(rows, sample.tpsPct);
      const c = findNearestIdx(cols, sample.rpm);
      additions.push({ key: `${r}-${c}`, afr: verdict.afr });
    }
    if (additions.length === 0) return;

    setLiveCells((prev) => {
      const next = { ...prev };
      for (const item of additions) {
        const existing = next[item.key];
        if (!existing) {
          next[item.key] = {
            sumAfr: item.afr,
            count: 1,
            lastAfr: item.afr,
            minAfr: item.afr,
            maxAfr: item.afr,
          };
        } else {
          next[item.key] = {
            sumAfr: existing.sumAfr + item.afr,
            count: existing.count + 1,
            lastAfr: item.afr,
            minAfr: Math.min(existing.minAfr, item.afr),
            maxAfr: Math.max(existing.maxAfr, item.afr),
          };
        }
      }
      return next;
    });
  }, [sensorHistory, rows, cols, filters, o2Mode]);

  // Record incoming live telemetry into matching TPS x RPM cell with scooter filtering
  useEffect(() => {
    if (
      !liveTelemetry ||
      liveTelemetry.timestamp <= 0 ||
      liveTelemetry.timestamp <= lastRecordedTsRef.current
    ) {
      return;
    }
    lastRecordedTsRef.current = liveTelemetry.timestamp;
    const verdict = evaluateSampleForAfrLog(
      liveTelemetry,
      prevRawSampleRef.current,
      filters,
      o2Mode
    );
    prevRawSampleRef.current = liveTelemetry;
    if (!verdict.accept) return;

    const r = findNearestIdx(rows, liveTelemetry.tpsPct);
    const c = findNearestIdx(cols, liveTelemetry.rpm);
    const key = `${r}-${c}`;

    setLiveCells((prev) => {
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
  }, [liveTelemetry, rows, cols, filters, o2Mode]);

  const isEngineRunning = Boolean(liveTelemetry && liveTelemetry.afr > 5);
  const activeR = isEngineRunning && liveTelemetry ? findNearestIdx(rows, liveTelemetry.tpsPct) : -1;
  const activeC = isEngineRunning && liveTelemetry ? findNearestIdx(cols, liveTelemetry.rpm) : -1;

  const getCellStyle = (afrVal: number | null, deltaVal: number | null, isTargetFallback: boolean): string => {
    if (afrVal === null) {
      return 'bg-[#0D0F14] text-neutral-600 border-[#1E232D]';
    }
    if ((mode === 'DELTA' || mode === 'SUGGEST') && deltaVal !== null) {
      if (Math.abs(deltaVal) <= 0.25) return 'bg-emerald-600/35 text-emerald-200 border-emerald-500/45';
      if (deltaVal < -0.25) return 'bg-blue-600/30 text-blue-200 border-blue-500/40';
      return 'bg-amber-600/35 text-amber-200 border-amber-500/45';
    }
    if (isTargetFallback) {
      if (afrVal < 12.4) return 'bg-blue-950/35 text-blue-300/85 border-blue-500/25';
      if (afrVal <= 13.4) return 'bg-emerald-950/35 text-emerald-300/85 border-emerald-500/25';
      if (afrVal <= 14.9) return 'bg-[#141720] text-neutral-300 border-[#252A34]';
      return 'bg-amber-950/35 text-amber-300/85 border-amber-500/25';
    }
    if (afrVal < 12.4) return 'bg-blue-600/30 text-blue-200 border-blue-500/45';
    if (afrVal <= 13.4) return 'bg-emerald-600/35 text-emerald-200 border-emerald-500/50';
    if (afrVal <= 14.9) return 'bg-[#1C2029] text-neutral-200 border-[#2A313E]';
    if (afrVal <= 15.6) return 'bg-amber-600/35 text-amber-200 border-amber-500/50';
    return 'bg-red-600/35 text-red-200 border-red-500/50';
  };

  const formatCellAfr = (afrVal: number): string => {
    return fuelUnit === 'LAMBDA' ? (afrVal / 14.7).toFixed(2) : afrVal.toFixed(1);
  };

  const inspectedCoord = selectedCoord ?? (activeR >= 0 && activeC >= 0 ? { r: activeR, c: activeC } : null);
  const inspectedStats = inspectedCoord ? liveCells[`${inspectedCoord.r}-${inspectedCoord.c}`] : undefined;
  const inspectedMap = inspectedCoord ? targetAfrMatrix[inspectedCoord.r]?.[inspectedCoord.c] : undefined;
  const liveFilledCount = Object.keys(liveCells).length;

  return (
    <div className="space-y-4">
      {/* 1. Real-Time AF Table (แทนที่กราฟแปลงสัญญาณ) */}
      <section className="rounded-2xl border border-emerald-500/30 carbon-panel p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/15 pb-3">
          <div className="flex items-center gap-2.5">
            <Table2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-white">
                ตารางเอเอฟเรียลไทม์ ({gridProfile === 'SCOOTER_ESP' ? 'Lead / Giorno eSP+ CVT' : fuelUnit} Table)
              </h3>
              <p className="text-xs text-neutral-400 font-mono-num">
                {isEngineRunning && liveTelemetry
                  ? `ตำแหน่งทำงาน: ${rows[activeR]}% TPS · ${cols[activeC]?.toLocaleString()} RPM · ค่าสด ${formatFuelValue(liveTelemetry.afr, fuelUnit)}`
                  : `แสดงเป้า ${fuelUnit} จากตารางจูนแบบเรียลไทม์ · บันทึกค่า AF จริงอัตโนมัติเมื่อสตาร์ทรถ (${liveFilledCount}/${rows.length * cols.length} ช่อง)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex flex-wrap items-center rounded-lg border border-emerald-500/20 bg-[#040906]/90 p-0.5">
              <button
                type="button"
                onClick={() => setMode('COMBINED')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  mode === 'COMBINED'
                    ? 'bg-emerald-500 text-[#04110A]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                AF สด / เป้าหมาย
              </button>
              <button
                type="button"
                onClick={() => setMode('LIVE_ONLY')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  mode === 'LIVE_ONLY'
                    ? 'bg-emerald-400 text-[#04110A]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                AF วัดได้จริง
              </button>
              <button
                type="button"
                onClick={() => setMode('DELTA')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  mode === 'DELTA'
                    ? 'bg-amber-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                ต่างจากเป้า (Δ)
              </button>
              <button
                type="button"
                onClick={() => setMode('SUGGEST')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  mode === 'SUGGEST'
                    ? 'bg-cyan-400 text-[#04110A]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                แนะนำปรับ (%)
              </button>
            </div>

            <select
              aria-label="เลือกรูปแบบช่องรอบและคันเร่ง"
              value={gridProfile}
              onChange={(e) => setGridProfile(e.target.value as AfrGridProfile)}
              className="rounded-lg border border-emerald-500/35 bg-[#040906]/90 px-2.5 py-1.5 font-semibold text-emerald-200 focus:border-emerald-400 focus:outline-none"
            >
              <option value="SCOOTER_ESP">Lead / Giorno CVT (12×8)</option>
              <option value="HIGH_RES">เต็มตาราง (12×8)</option>
              <option value="MAP_DEFAULT">ย่อตามตาราง (7×5)</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setLiveCells({});
                lastRecordedTsRef.current = liveTelemetry?.timestamp ?? 0;
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-[#040906]/90 px-2.5 py-1.5 font-semibold text-neutral-300 hover:border-red-500/40 hover:text-red-300 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>ล้างค่าสด</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/15 pb-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-neutral-400 font-semibold mr-1">กรองค่า:</span>
            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, filterDecelFuelCut: !f.filterDecelFuelCut }))
              }
              className={`rounded-lg border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                filters.filterDecelFuelCut
                  ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                  : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
              }`}
            >
              ตัดยกคันเร่ง
            </button>
            <button
              type="button"
              onClick={() => setFilters((f) => ({ ...f, filterColdEct: !f.filterColdEct }))}
              className={`rounded-lg border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                filters.filterColdEct
                  ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                  : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
              }`}
            >
              รอร้อน ≥65°C
            </button>
            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, filterTransientTps: !f.filterTransientTps }))
              }
              className={`rounded-lg border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                filters.filterTransientTps
                  ? 'border-emerald-400/60 bg-emerald-500/18 text-emerald-200'
                  : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400 hover:text-white'
              }`}
            >
              กรองคันเร่งกระชาก
            </button>
          </div>

          <span className="rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-1 text-xs font-semibold text-emerald-200 whitespace-nowrap">
            O2 พื้นฐานติดรถ (0–1V)
          </span>
        </div>

        {/* Real-Time AF Grid */}
        <div
          data-hscroll="true"
          className="w-full overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#040906]/90"
        >
          <table className="w-full table-fixed border-collapse font-mono-num tabular-nums text-[11px] sm:text-xs">
            <thead>
              <tr className="border-b border-emerald-500/20 bg-[#07130D]">
                <th className="w-[72px] sm:w-[88px] p-2 text-left text-neutral-400 font-semibold border-r border-emerald-500/20 whitespace-nowrap">
                  TPS\RPM
                </th>
                {cols.map((rpm, cIdx) => (
                  <th
                    key={cIdx}
                    className={`p-1.5 text-center border-r border-emerald-500/15 last:border-r-0 min-w-[48px] ${
                      cIdx === activeC
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : 'text-neutral-300 font-semibold'
                    }`}
                  >
                    {rpm.toLocaleString()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((tps, rIdx) => (
                <tr key={rIdx} className="border-b border-emerald-500/15 last:border-b-0">
                  <td
                    className={`p-2.5 font-semibold border-r border-emerald-500/20 whitespace-nowrap ${
                      rIdx === activeR
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-[#07130D] text-neutral-300'
                    }`}
                  >
                    {tps}% TPS
                  </td>
                  {cols.map((_, cIdx) => {
                    const key = `${rIdx}-${cIdx}`;
                    const stats = liveCells[key];
                    const mapCell = targetAfrMatrix[rIdx]?.[cIdx] ?? { trim: 0, targetAfr: 14.7 };
                    const isLiveCell = rIdx === activeR && cIdx === activeC;
                    const isSelected = selectedCoord?.r === rIdx && selectedCoord?.c === cIdx;

                    const liveAvgAfr = stats ? stats.sumAfr / stats.count : null;
                    const liveCalibratedAfr =
                      isLiveCell && liveTelemetry && liveTelemetry.afr > 5
                        ? evaluateSampleForAfrLog(
                            liveTelemetry,
                            prevRawSampleRef.current,
                            {
                              filterColdEct: false,
                              filterDecelFuelCut: false,
                              filterTransientTps: false,
                            },
                            o2Mode
                          ).afr
                        : null;
                    const liveOrCurrentAfr = liveAvgAfr ?? liveCalibratedAfr;

                    const deltaVal =
                      liveOrCurrentAfr !== null ? liveOrCurrentAfr - mapCell.targetAfr : null;
                    const confidence = stats ? getCellConfidenceLevel(stats.count) : null;

                    let displayText = '--';
                    let subText = '';
                    let cellBg = '';

                    if (mode === 'COMBINED') {
                      if (liveOrCurrentAfr !== null) {
                        displayText = formatCellAfr(liveOrCurrentAfr);
                        subText = isLiveCell
                          ? 'สด'
                          : stats
                          ? `n=${stats.count}${confidence === 'HIGH' ? '★' : ''}`
                          : `เป้า ${formatCellAfr(mapCell.targetAfr)}`;
                        cellBg = getCellStyle(liveOrCurrentAfr, deltaVal, false);
                      } else {
                        displayText = formatCellAfr(mapCell.targetAfr);
                        subText = mapCell.trim === 0 ? '0%' : `${mapCell.trim > 0 ? `+${mapCell.trim}` : mapCell.trim}%`;
                        cellBg = getCellStyle(mapCell.targetAfr, null, true);
                      }
                    } else if (mode === 'LIVE_ONLY') {
                      if (liveOrCurrentAfr !== null) {
                        displayText = formatCellAfr(liveOrCurrentAfr);
                        subText = stats
                          ? `n=${stats.count}${confidence === 'HIGH' ? '★' : ''}`
                          : 'สด';
                        cellBg = getCellStyle(liveOrCurrentAfr, deltaVal, false);
                      } else {
                        displayText = '--';
                        subText = `เป้า ${formatCellAfr(mapCell.targetAfr)}`;
                        cellBg = getCellStyle(null, null, false);
                      }
                    } else if (mode === 'SUGGEST') {
                      if (liveOrCurrentAfr !== null) {
                        const sDelta = computeSuggestedTrimDeltaPct(
                          liveOrCurrentAfr,
                          mapCell.targetAfr
                        );
                        displayText = `${sDelta > 0 ? `+${sDelta}` : sDelta}%`;
                        subText = formatCellAfr(liveOrCurrentAfr);
                        cellBg = getCellStyle(liveOrCurrentAfr, deltaVal, false);
                      } else {
                        displayText = '--';
                        subText = `เป้า ${formatCellAfr(mapCell.targetAfr)}`;
                        cellBg = getCellStyle(null, null, false);
                      }
                    } else {
                      // DELTA mode
                      if (deltaVal !== null) {
                        const dDisp = fuelUnit === 'LAMBDA' ? deltaVal / 14.7 : deltaVal;
                        const fixed = fuelUnit === 'LAMBDA' ? dDisp.toFixed(2) : dDisp.toFixed(1);
                        displayText = `${dDisp > 0 ? `+${fixed}` : fixed}`;
                        subText = liveOrCurrentAfr !== null ? formatCellAfr(liveOrCurrentAfr) : '';
                        cellBg = getCellStyle(liveOrCurrentAfr, deltaVal, false);
                      } else {
                        displayText = '--';
                        subText = `เป้า ${formatCellAfr(mapCell.targetAfr)}`;
                        cellBg = getCellStyle(null, null, false);
                      }
                    }

                    return (
                      <td
                        key={cIdx}
                        onClick={() => setSelectedCoord({ r: rIdx, c: cIdx })}
                        className={`cursor-pointer border-r border-[#1E232D] last:border-r-0 p-1.5 text-center ${cellBg} ${
                          isLiveCell
                            ? 'ring-2 ring-cyan-400 ring-inset font-bold'
                            : isSelected
                            ? 'ring-1 ring-white/70 ring-inset'
                            : ''
                        }`}
                      >
                        <div className="flex flex-col items-center justify-center py-0.5 leading-tight">
                          <span className="font-bold text-xs">{displayText}</span>
                          <span className="text-[10px] opacity-70 mt-0.5">{subText}</span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Selected Cell Detail Line */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono-num tabular-nums text-neutral-300">
          <div>
            {inspectedCoord && inspectedMap ? (
              <span>
                ช่อง {rows[inspectedCoord.r]}% TPS · {cols[inspectedCoord.c]?.toLocaleString()} RPM
                {' — '}
                เป้าจากตารางจูน: <strong className="text-cyan-300">{formatFuelValue(inspectedMap.targetAfr, fuelUnit)}</strong> ({inspectedMap.trim > 0 ? `+${inspectedMap.trim}` : inspectedMap.trim}%)
                {inspectedStats && (
                  <>
                    {' · '}วัดได้จริงเฉลี่ย: <strong className="text-emerald-300">{formatFuelValue(inspectedStats.sumAfr / inspectedStats.count, fuelUnit)}</strong>
                    {' · '}แนะนำปรับ:{' '}
                    <strong className="text-cyan-300">
                      {(() => {
                        const d = computeSuggestedTrimDeltaPct(
                          inspectedStats.sumAfr / inspectedStats.count,
                          inspectedMap.targetAfr
                        );
                        return `${d > 0 ? `+${d}` : d}%`;
                      })()}
                    </strong>
                    {' · '}({inspectedStats.count} ครั้ง)
                  </>
                )}
              </span>
            ) : (
              <span className="text-neutral-400">
                ปรับตารางน้ำมันด้านบนเพื่ออัปเดตเป้า {fuelUnit} ในช่องทันที หรือต่อ OTG เพื่อดูค่า AF จริงแบบเรียลไทม์
              </span>
            )}
          </div>
          <span className="text-[11px] text-neutral-400 shrink-0">
            เพดานรอบ: {rpmCeiling.toLocaleString()} RPM
          </span>
        </div>
      </section>

      {/* 2. Table Color Legend ("คำอธิบายแต่ละสี ทุกตาราง") */}
      <section className="rounded-2xl border border-emerald-500/20 carbon-panel overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLegend((v) => !v)}
          className="flex w-full items-center justify-between p-4 text-left font-semibold text-white hover:bg-emerald-950/40 transition-colors"
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <HelpCircle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>📖 คำอธิบายแต่ละสี ทุกตารางจูน (Color Legend Guide)</span>
          </div>
          <span className="text-xs text-neutral-400 flex items-center gap-1">
            {showLegend ? 'ซ่อนคำอธิบาย' : 'แสดงคำอธิบาย'}
            {showLegend ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {showLegend && (
          <div className="border-t border-emerald-500/20 p-5 space-y-5 text-xs bg-[#040906]/85">
            {/* Table 1: Fuel Trim & AFR Target */}
            <div className="space-y-2">
              <h4 className="font-semibold text-cyan-300">1. ตารางน้ำมันหลัก และเป้าหมาย AFR (Fuel Trim &amp; Target AFR)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-blue-500/30 bg-blue-600/20 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-blue-300">
                    <span className="h-3 w-3 rounded-full bg-blue-500 inline-block" />
                    <span>สีฟ้า (Rich / หนาพิเศษ)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">Trim ติดลบหรือ AFR &lt; 12.4 เหมาะสำหรับรอบเดินเบาหรือลดความบางช่วงเครื่องเย็น</p>
                </div>
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-600/25 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-emerald-300">
                    <span className="h-3 w-3 rounded-full bg-emerald-500 inline-block" />
                    <span>สีเขียว (Power Zone / สมดุล)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">Trim +1% ถึง +6% หรือเป้า AFR 12.6–13.4 เป็นย่านรีดแรงบิดสูงสุดและประหยัด</p>
                </div>
                <div className="rounded-lg border border-[#2A313E] bg-[#1C2029] p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-neutral-200">
                    <span className="h-3 w-3 rounded-full bg-neutral-400 inline-block" />
                    <span>สีเทาเข้ม (Stock / 0%)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">ค่าเดิมโรงงาน (0% Trim หรือ AFR สต็อกสมดุล 14.7)</p>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-600/25 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-amber-300">
                    <span className="h-3 w-3 rounded-full bg-amber-500 inline-block" />
                    <span>สีเหลืองอำพัน (Lean / หนาเพิ่มเติมน้อย)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">Trim +7% ขึ้นไป เพิ่มน้ำมันป้องกันลูกสูบติดในรอบสูงหรือรถแต่งลูกโต</p>
                </div>
              </div>
            </div>

            {/* Table 2: Ignition Advance */}
            <div className="space-y-2">
              <h4 className="font-semibold text-amber-300">2. ตารางองศาไฟจุดระเบิด (Ignition Advance Map · IGN° &amp; Shift IGN°)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-blue-500/30 bg-blue-600/20 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-blue-300">
                    <span className="h-3 w-3 rounded-full bg-blue-500 inline-block" />
                    <span>สีฟ้า (Retarded / ไฟอ่อน)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">ค่าติดลบ (-) หน่วงจังหวะจุดระเบิด ลดอาการเขกในน้ำมันอัดต่ำ</p>
                </div>
                <div className="rounded-lg border border-[#252A34] bg-[#161922] p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-neutral-200">
                    <span className="h-3 w-3 rounded-full bg-neutral-400 inline-block" />
                    <span>สีเทาดำ (Stock / 0°)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">องศาไฟเดิมมาตรฐานโรงงาน</p>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/25 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-amber-200">
                    <span className="h-3 w-3 rounded-full bg-amber-400 inline-block" />
                    <span>สีส้ม/อำพัน (Advanced / ไฟแก่)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">ค่าบวก (+) เร่งจังหวะจุดระเบิดล่วงหน้า เพิ่มความจัดจ้านในรอบกลาง-ปลาย</p>
                </div>
              </div>
            </div>

            {/* Table 3: Shift Fuel */}
            <div className="space-y-2">
              <h4 className="font-semibold text-emerald-300">3. ตารางน้ำมันช่วงต่อเกียร์ (Shift Fuel %)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-cyan-500/30 bg-cyan-600/20 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-cyan-300">
                    <span className="h-3 w-3 rounded-full bg-cyan-500 inline-block" />
                    <span>สีฟ้าซีด (Cut Trim)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">ลดปริมาณน้ำมันเล็กน้อยขณะสับเกียร์ เพื่อรอบรับการตัดต่อกำลัง</p>
                </div>
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-600/25 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-emerald-300">
                    <span className="h-3 w-3 rounded-full bg-emerald-500 inline-block" />
                    <span>สีเขียวสด (Shift Enrichment)</span>
                  </div>
                  <p className="text-[11px] text-neutral-400">เพิ่มน้ำมันช่วงต่อเกียร์ป้องกันอาการวูบเวลาสับเกียร์สูง</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export const RemapSignalPreview = React.memo(RemapSignalPreviewInner);
