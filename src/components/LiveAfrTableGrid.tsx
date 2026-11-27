import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { formatFuelValue } from '../utils/storage';

interface LiveAfrTableGridProps {
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  isLandscapeMode?: boolean;
}

type AfrTableMode = 'AVG' | 'LATEST' | 'DELTA';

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
  return 14.7 / (1 + trimPct / 100);
}

export const LiveAfrTableGrid: React.FC<LiveAfrTableGridProps> = ({
  live,
  history,
  mapData,
  fuelUnit,
  revLimitRpm,
  isLandscapeMode = false,
}) => {
  const [tableMode, setTableMode] = useState<AfrTableMode>('AVG');
  const [isHighRes, setIsHighRes] = useState<boolean>(true);
  const [selectedCoord, setSelectedCoord] = useState<{ r: number; c: number } | null>(null);
  const [cellMap, setCellMap] = useState<Record<string, CellStats>>({});
  const lastRecordedTsRef = useRef<number>(0);

  const rpmLimit = Math.max(revLimitRpm || 10500, 8000);

  const cols = useMemo(() => {
    if (!isHighRes) return mapData.rpmBins;
    const step = Math.round((rpmLimit - 1000) / 11 / 50) * 50;
    return Array.from({ length: 12 }, (_, i) => Math.min(rpmLimit, 1000 + i * step));
  }, [isHighRes, mapData.rpmBins, rpmLimit]);

  const rows = useMemo(() => {
    if (!isHighRes) return mapData.tpsBins;
    return [0, 15, 30, 45, 60, 75, 90, 100];
  }, [isHighRes, mapData.tpsBins]);

  // Compute target AFR matrix corresponding to current rows/cols
  const targetAfrMatrix = useMemo(() => {
    const srcRows = mapData.fuelTrimPct.length;
    const srcCols = mapData.fuelTrimPct[0]?.length ?? 1;
    return rows.map((tps, rIdx) =>
      cols.map((rpm, cIdx) => {
        if (!isHighRes) {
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
  }, [rows, cols, isHighRes, mapData]);

  // Seed from existing history on mount or resolution switch
  useEffect(() => {
    const next: Record<string, CellStats> = {};
    let maxTs = 0;
    for (const sample of history) {
      if (sample.rpm <= 0 || sample.afr <= 5) continue;
      const r = findNearestIndex(rows, sample.tpsPct);
      const c = findNearestIndex(cols, sample.rpm);
      const key = `${r}-${c}`;
      const existing = next[key];
      if (!existing) {
        next[key] = {
          sumAfr: sample.afr,
          count: 1,
          lastAfr: sample.afr,
          minAfr: sample.afr,
          maxAfr: sample.afr,
        };
      } else {
        existing.sumAfr += sample.afr;
        existing.count += 1;
        existing.lastAfr = sample.afr;
        existing.minAfr = Math.min(existing.minAfr, sample.afr);
        existing.maxAfr = Math.max(existing.maxAfr, sample.afr);
      }
      if (sample.timestamp > maxTs) maxTs = sample.timestamp;
    }
    setCellMap(next);
    lastRecordedTsRef.current = maxTs;
  }, [rows, cols]); // intentionally only re-seed when grid dimensions change

  // Accumulate new live telemetry samples into exact TPS x RPM cell
  useEffect(() => {
    if (live.rpm <= 0 || live.afr <= 5 || live.timestamp <= lastRecordedTsRef.current) {
      return;
    }
    lastRecordedTsRef.current = live.timestamp;
    const r = findNearestIndex(rows, live.tpsPct);
    const c = findNearestIndex(cols, live.rpm);
    const key = `${r}-${c}`;

    setCellMap((prev) => {
      const existing = prev[key];
      if (!existing) {
        return {
          ...prev,
          [key]: {
            sumAfr: live.afr,
            count: 1,
            lastAfr: live.afr,
            minAfr: live.afr,
            maxAfr: live.afr,
          },
        };
      }
      return {
        ...prev,
        [key]: {
          sumAfr: existing.sumAfr + live.afr,
          count: existing.count + 1,
          lastAfr: live.afr,
          minAfr: Math.min(existing.minAfr, live.afr),
          maxAfr: Math.max(existing.maxAfr, live.afr),
        },
      };
    });
  }, [live.timestamp, live.rpm, live.tpsPct, live.afr, rows, cols]);

  const isEngineRunning = live.rpm > 0;
  const activeR = isEngineRunning ? findNearestIndex(rows, live.tpsPct) : -1;
  const activeC = isEngineRunning ? findNearestIndex(cols, live.rpm) : -1;

  const summary = useMemo(() => {
    const entries = Object.values(cellMap) as CellStats[];
    const filledCells = entries.length;
    const totalSamples = entries.reduce((sum, item) => sum + item.count, 0);
    const totalAfrSum = entries.reduce((sum, item) => sum + item.sumAfr, 0);
    return {
      filledCells,
      totalCells: rows.length * cols.length,
      totalSamples,
      overallAvgAfr: totalSamples > 0 ? totalAfrSum / totalSamples : null,
    };
  }, [cellMap, rows.length, cols.length]);

  const getCellStyle = (afrVal: number | null, deltaVal: number | null): string => {
    if (afrVal === null) {
      return 'bg-[#0D0F14] text-neutral-600 border-[#1E232D]';
    }
    if (tableMode === 'DELTA' && deltaVal !== null) {
      if (Math.abs(deltaVal) <= 0.25) return 'bg-emerald-600/35 text-emerald-200 border-emerald-500/45';
      if (deltaVal < -0.25) return 'bg-blue-600/30 text-blue-200 border-blue-500/40';
      return 'bg-amber-600/35 text-amber-200 border-amber-500/45';
    }
    if (afrVal < 12.4) return 'bg-blue-600/30 text-blue-200 border-blue-500/40';
    if (afrVal <= 13.4) return 'bg-emerald-600/35 text-emerald-200 border-emerald-500/50';
    if (afrVal <= 14.9) return 'bg-[#1C2029] text-neutral-200 border-[#2A313E]';
    if (afrVal <= 15.6) return 'bg-amber-600/35 text-amber-200 border-amber-500/45';
    return 'bg-red-600/35 text-red-200 border-red-500/50';
  };

  const formatCellDisplay = (afrVal: number, deltaVal: number): string => {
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

  const inspectedCoord = selectedCoord ?? (activeR >= 0 && activeC >= 0 ? { r: activeR, c: activeC } : null);
  const inspectedStats = inspectedCoord ? cellMap[`${inspectedCoord.r}-${inspectedCoord.c}`] : undefined;
  const inspectedTargetAfr = inspectedCoord ? targetAfrMatrix[inspectedCoord.r]?.[inspectedCoord.c] : undefined;

  return (
    <section
      className={`rounded-2xl border border-[#252A34] bg-[#12141A] ${
        isLandscapeMode ? 'p-2.5 sm:p-3 space-y-2' : 'p-3 sm:p-4 space-y-3'
      }`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 border-b border-[#1E232D] pb-2.5">
        <div>
          <h2 className="font-display text-sm sm:text-base font-bold text-white">
            ตารางช่อง AF แบบเรียลไทม์ (Real-Time {fuelUnit} Matrix)
          </h2>
          <p className="mt-0.5 font-mono-num text-xs text-neutral-400">
            {isEngineRunning
              ? `ตำแหน่งปัจจุบัน: ${rows[activeR]}% TPS · ${cols[activeC]?.toLocaleString()} RPM · ค่าสด ${formatFuelValue(live.afr, fuelUnit)}`
              : 'รอเชื่อมต่อสาย OTG และสตาร์ทรถเพื่อบันทึกค่า AF ลงในแต่ละช่องอัตโนมัติ'}
            {summary.totalSamples > 0
              ? ` · เก็บแล้ว ${summary.filledCells}/${summary.totalCells} ช่อง (${summary.totalSamples} ตัวอย่าง)`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Display Mode Selector */}
          <div className="flex items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] p-0.5">
            <button
              type="button"
              onClick={() => setTableMode('AVG')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tableMode === 'AVG' ? 'bg-cyan-500 text-[#0A0B0E]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              AF เฉลี่ย
            </button>
            <button
              type="button"
              onClick={() => setTableMode('LATEST')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tableMode === 'LATEST' ? 'bg-emerald-500 text-[#0A0B0E]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              AF ล่าสุด
            </button>
            <button
              type="button"
              onClick={() => setTableMode('DELTA')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tableMode === 'DELTA' ? 'bg-amber-500 text-[#0A0B0E]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              ต่างจากเป้า (Δ)
            </button>
          </div>

          {/* Grid Resolution Toggle */}
          <button
            type="button"
            onClick={() => setIsHighRes((v) => !v)}
            className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isHighRes
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:text-white'
            }`}
          >
            {isHighRes ? 'ตารางละเอียด (12×8)' : 'ตารางมาตรฐาน (7×5)'}
          </button>

          {/* Reset Table Button */}
          <button
            type="button"
            onClick={() => {
              setCellMap({});
              lastRecordedTsRef.current = live.timestamp;
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-1.5 text-xs font-semibold text-neutral-300 hover:border-red-500/40 hover:text-red-300 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>ล้างค่าตาราง</span>
          </button>
        </div>
      </div>

      {/* Real-Time AF Cell Matrix Table */}
      <div className="w-full overflow-x-auto rounded-xl border border-[#252A34] bg-[#0A0B0E]">
        <table className="w-full table-fixed border-collapse font-mono-num text-[11px] sm:text-xs">
          <thead>
            <tr className="border-b border-[#252A34] bg-[#141720]">
              <th className="w-[72px] sm:w-[88px] p-2 text-left text-neutral-400 font-semibold border-r border-[#252A34] whitespace-nowrap">
                TPS\RPM
              </th>
              {cols.map((rpmVal, cIdx) => {
                const isColActive = cIdx === activeC;
                return (
                  <th
                    key={cIdx}
                    className={`p-1.5 text-center border-r border-[#252A34]/60 last:border-r-0 min-w-[48px] ${
                      isColActive ? 'bg-cyan-500/15 text-cyan-300 font-bold' : 'text-neutral-300 font-semibold'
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
                <tr key={rIdx} className="border-b border-[#1E232D] last:border-b-0">
                  <td
                    className={`${
                      isLandscapeMode ? 'px-2 py-1' : 'px-2 py-1.5 sm:p-2'
                    } font-semibold border-r border-[#252A34] whitespace-nowrap ${
                      isRowActive ? 'bg-cyan-500/15 text-cyan-300' : 'bg-[#141720] text-neutral-300'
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
                    const measuredAfr =
                      tableMode === 'LATEST'
                        ? stats?.lastAfr ?? (isLiveCell && live.afr > 5 ? live.afr : null)
                        : avgAfr ?? (isLiveCell && live.afr > 5 ? live.afr : null);

                    const targetAfr = targetAfrMatrix[rIdx]?.[cIdx] ?? 13.5;
                    const deltaVal = measuredAfr !== null ? measuredAfr - targetAfr : null;
                    const cellBg = getCellStyle(measuredAfr, deltaVal);

                    return (
                      <td
                        key={cIdx}
                        onClick={() => setSelectedCoord({ r: rIdx, c: cIdx })}
                        className={`cursor-pointer border-r border-[#1E232D] last:border-r-0 p-1.5 text-center transition-colors ${cellBg} ${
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
                              ? formatCellDisplay(measuredAfr, deltaVal)
                              : '--'}
                          </span>
                          <span className="text-[10px] opacity-65 mt-0.5">
                            {stats ? `n=${stats.count}` : isLiveCell ? 'สด' : `${targetAfr.toFixed(1)}`}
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

      {/* Selected / Live Cell Inspector & Color Legend */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 text-xs font-mono-num">
        <div className="text-neutral-300">
          {inspectedCoord ? (
            <span>
              ช่อง {rows[inspectedCoord.r]}% TPS · {cols[inspectedCoord.c]?.toLocaleString()} RPM
              {' — '}
              เป้า: <strong className="text-neutral-200">{inspectedTargetAfr ? formatFuelValue(inspectedTargetAfr, fuelUnit) : '--'}</strong>
              {inspectedStats ? (
                <>
                  {' · '}เฉลี่ย: <strong className="text-emerald-300">{formatFuelValue(inspectedStats.sumAfr / inspectedStats.count, fuelUnit)}</strong>
                  {' · '}ต่ำ/สูง: <span className="text-cyan-300">{inspectedStats.minAfr.toFixed(1)}</span> / <span className="text-amber-300">{inspectedStats.maxAfr.toFixed(1)}</span>
                  {' · '}{inspectedStats.count} ครั้ง
                </>
              ) : (
                <span className="text-neutral-500"> · ยังไม่มีข้อมูลวิ่งผ่านช่องนี้ (ตัวเลขเล็กด้านล่างคือค่าเป้า)</span>
              )}
            </span>
          ) : (
            <span className="text-neutral-400">
              แตะที่ช่องตารางเพื่อดูรายละเอียดค่า AF เป้าหมายเทียบกับค่าที่วัดได้จริง
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-neutral-400 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-500/70 inline-block" />
            หนา (&lt;12.4)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/80 inline-block" />
            แรงบิด (12.4–13.4)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#2A313E] inline-block" />
            สมดุล (13.5–14.9)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/80 inline-block" />
            บาง (&ge;15.0)
          </span>
        </div>
      </div>
    </section>
  );
};
