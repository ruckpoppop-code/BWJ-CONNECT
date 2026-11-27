import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, RotateCcw, Table2 } from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { formatFuelValue } from '../utils/storage';

interface RemapSignalPreviewProps {
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  liveTelemetry?: LiveTelemetrySample;
  sensorHistory?: LiveTelemetrySample[];
}

type PreviewAfrMode = 'COMBINED' | 'LIVE_ONLY' | 'DELTA';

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
  return 14.7 / (1 + trimPct / 100);
}

export const RemapSignalPreview: React.FC<RemapSignalPreviewProps> = ({
  mapData,
  fuelUnit,
  revLimitRpm,
  liveTelemetry,
  sensorHistory = [],
}) => {
  const [showLegend, setShowLegend] = useState(false);
  const [mode, setMode] = useState<PreviewAfrMode>('COMBINED');
  const [isHighRes, setIsHighRes] = useState<boolean>(true);
  const [selectedCoord, setSelectedCoord] = useState<{ r: number; c: number } | null>(null);
  const [liveCells, setLiveCells] = useState<Record<string, LiveCellStats>>({});
  const lastRecordedTsRef = useRef<number>(0);

  const rpmCeiling = Math.max(revLimitRpm || 10500, 8000);

  const cols = useMemo(() => {
    if (!isHighRes) return mapData.rpmBins;
    const step = Math.round((rpmCeiling - 1000) / 11 / 50) * 50;
    return Array.from({ length: 12 }, (_, i) => Math.min(rpmCeiling, 1000 + i * step));
  }, [isHighRes, mapData.rpmBins, rpmCeiling]);

  const rows = useMemo(() => {
    if (!isHighRes) return mapData.tpsBins;
    return [0, 15, 30, 45, 60, 75, 90, 100];
  }, [isHighRes, mapData.tpsBins]);

  const targetAfrMatrix = useMemo(() => {
    const srcRows = mapData.fuelTrimPct.length;
    const srcCols = mapData.fuelTrimPct[0]?.length ?? 1;
    return rows.map((tps, rIdx) =>
      cols.map((rpm, cIdx) => {
        if (!isHighRes) {
          const trim = mapData.fuelTrimPct[rIdx]?.[cIdx] ?? 0;
          return { trim, targetAfr: trimToAfr(trim) };
        }
        const srcR = Math.min(srcRows - 1, Math.max(0, findNearestIdx(mapData.tpsBins, tps)));
        const srcC = Math.min(srcCols - 1, Math.max(0, findNearestIdx(mapData.rpmBins, rpm)));
        const trim = mapData.fuelTrimPct[srcR]?.[srcC] ?? 0;
        return { trim, targetAfr: trimToAfr(trim) };
      })
    );
  }, [rows, cols, isHighRes, mapData]);

  // Seed recorded AF values from history when resolution changes or on mount
  useEffect(() => {
    const next: Record<string, LiveCellStats> = {};
    let maxTs = 0;
    for (const sample of sensorHistory) {
      if (sample.rpm <= 0 || sample.afr <= 5) continue;
      const r = findNearestIdx(rows, sample.tpsPct);
      const c = findNearestIdx(cols, sample.rpm);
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
    setLiveCells(next);
    lastRecordedTsRef.current = maxTs;
  }, [rows, cols]); // intentionally only re-seed when axes dimensions change

  // Record incoming live telemetry into matching TPS x RPM cell
  useEffect(() => {
    if (
      !liveTelemetry ||
      liveTelemetry.rpm <= 0 ||
      liveTelemetry.afr <= 5 ||
      liveTelemetry.timestamp <= lastRecordedTsRef.current
    ) {
      return;
    }
    lastRecordedTsRef.current = liveTelemetry.timestamp;
    const r = findNearestIdx(rows, liveTelemetry.tpsPct);
    const c = findNearestIdx(cols, liveTelemetry.rpm);
    const key = `${r}-${c}`;

    setLiveCells((prev) => {
      const existing = prev[key];
      if (!existing) {
        return {
          ...prev,
          [key]: {
            sumAfr: liveTelemetry.afr,
            count: 1,
            lastAfr: liveTelemetry.afr,
            minAfr: liveTelemetry.afr,
            maxAfr: liveTelemetry.afr,
          },
        };
      }
      return {
        ...prev,
        [key]: {
          sumAfr: existing.sumAfr + liveTelemetry.afr,
          count: existing.count + 1,
          lastAfr: liveTelemetry.afr,
          minAfr: Math.min(existing.minAfr, liveTelemetry.afr),
          maxAfr: Math.max(existing.maxAfr, liveTelemetry.afr),
        },
      };
    });
  }, [liveTelemetry, rows, cols]);

  const isEngineRunning = Boolean(liveTelemetry && liveTelemetry.rpm > 0);
  const activeR = isEngineRunning && liveTelemetry ? findNearestIdx(rows, liveTelemetry.tpsPct) : -1;
  const activeC = isEngineRunning && liveTelemetry ? findNearestIdx(cols, liveTelemetry.rpm) : -1;

  const getCellStyle = (afrVal: number | null, deltaVal: number | null, isTargetFallback: boolean): string => {
    if (afrVal === null) {
      return 'bg-[#0D0F14] text-neutral-600 border-[#1E232D]';
    }
    if (mode === 'DELTA' && deltaVal !== null) {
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
      <section className="rounded-2xl border border-cyan-500/40 bg-[#12141A] p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E232D] pb-3">
          <div className="flex items-center gap-2.5">
            <Table2 className="h-4 w-4 text-cyan-400 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-white">
                ตารางเอเอฟเรียลไทม์ (Real-Time {fuelUnit} Table)
              </h3>
              <p className="text-xs text-neutral-400 font-mono-num">
                {isEngineRunning && liveTelemetry
                  ? `ตำแหน่งทำงาน: ${rows[activeR]}% TPS · ${cols[activeC]?.toLocaleString()} RPM · ค่าสด ${formatFuelValue(liveTelemetry.afr, fuelUnit)}`
                  : `แสดงเป้า ${fuelUnit} จากตารางจูนแบบเรียลไทม์ · บันทึกค่า AF จริงอัตโนมัติเมื่อสตาร์ทรถ (${liveFilledCount}/${rows.length * cols.length} ช่อง)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] p-0.5">
              <button
                type="button"
                onClick={() => setMode('COMBINED')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
                  mode === 'COMBINED'
                    ? 'bg-cyan-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                AF สด / เป้าหมาย
              </button>
              <button
                type="button"
                onClick={() => setMode('LIVE_ONLY')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
                  mode === 'LIVE_ONLY'
                    ? 'bg-emerald-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                AF วัดได้จริง
              </button>
              <button
                type="button"
                onClick={() => setMode('DELTA')}
                className={`rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
                  mode === 'DELTA'
                    ? 'bg-amber-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                ต่างจากเป้า (Δ)
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsHighRes((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 font-semibold transition-colors ${
                isHighRes
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:text-white'
              }`}
            >
              {isHighRes ? 'เต็มตาราง 12×8' : 'ย่อ 7×5'}
            </button>

            <button
              type="button"
              onClick={() => {
                setLiveCells({});
                lastRecordedTsRef.current = liveTelemetry?.timestamp ?? 0;
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1.5 font-semibold text-neutral-300 hover:border-red-500/40 hover:text-red-300 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>ล้างค่าสด</span>
            </button>
          </div>
        </div>

        {/* Real-Time AF Grid */}
        <div className="w-full overflow-x-auto rounded-xl border border-[#1E232D] bg-[#0B0D12]">
          <table className="w-full table-fixed border-collapse font-mono-num text-[11px] sm:text-xs">
            <thead>
              <tr className="border-b border-[#252A34] bg-[#141720]">
                <th className="w-[72px] sm:w-[88px] p-2 text-left text-neutral-400 font-semibold border-r border-[#252A34] whitespace-nowrap">
                  TPS\RPM
                </th>
                {cols.map((rpm, cIdx) => (
                  <th
                    key={cIdx}
                    className={`p-1.5 text-center border-r border-[#252A34]/60 last:border-r-0 min-w-[48px] ${
                      cIdx === activeC
                        ? 'bg-cyan-500/15 text-cyan-300 font-bold'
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
                <tr key={rIdx} className="border-b border-[#1E232D] last:border-b-0">
                  <td
                    className={`p-2.5 font-semibold border-r border-[#252A34] whitespace-nowrap ${
                      rIdx === activeR
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-[#141720] text-neutral-300'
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
                    const liveOrCurrentAfr =
                      isLiveCell && liveTelemetry && liveTelemetry.afr > 5
                        ? liveTelemetry.afr
                        : liveAvgAfr;

                    const deltaVal =
                      liveOrCurrentAfr !== null ? liveOrCurrentAfr - mapCell.targetAfr : null;

                    let displayText = '--';
                    let subText = '';
                    let cellBg = '';

                    if (mode === 'COMBINED') {
                      if (liveOrCurrentAfr !== null) {
                        displayText = formatCellAfr(liveOrCurrentAfr);
                        subText = isLiveCell ? 'สด' : `เป้า ${formatCellAfr(mapCell.targetAfr)}`;
                        cellBg = getCellStyle(liveOrCurrentAfr, deltaVal, false);
                      } else {
                        displayText = formatCellAfr(mapCell.targetAfr);
                        subText = mapCell.trim === 0 ? '0%' : `${mapCell.trim > 0 ? `+${mapCell.trim}` : mapCell.trim}%`;
                        cellBg = getCellStyle(mapCell.targetAfr, null, true);
                      }
                    } else if (mode === 'LIVE_ONLY') {
                      if (liveOrCurrentAfr !== null) {
                        displayText = formatCellAfr(liveOrCurrentAfr);
                        subText = stats ? `n=${stats.count}` : 'สด';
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
                        className={`cursor-pointer border-r border-[#1E232D] last:border-r-0 p-1.5 text-center transition-colors ${cellBg} ${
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono-num text-neutral-300">
          <div>
            {inspectedCoord && inspectedMap ? (
              <span>
                ช่อง {rows[inspectedCoord.r]}% TPS · {cols[inspectedCoord.c]?.toLocaleString()} RPM
                {' — '}
                เป้าจากตารางจูน: <strong className="text-cyan-300">{formatFuelValue(inspectedMap.targetAfr, fuelUnit)}</strong> ({inspectedMap.trim > 0 ? `+${inspectedMap.trim}` : inspectedMap.trim}%)
                {inspectedStats && (
                  <>
                    {' · '}วัดได้จริงเฉลี่ย: <strong className="text-emerald-300">{formatFuelValue(inspectedStats.sumAfr / inspectedStats.count, fuelUnit)}</strong>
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
      <section className="rounded-2xl border border-[#252A34] bg-[#12141A] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLegend((v) => !v)}
          className="flex w-full items-center justify-between p-4 text-left font-semibold text-white hover:bg-[#161922] transition-colors"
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
          <div className="border-t border-[#252A34] p-5 space-y-5 text-xs bg-[#0D0F14]">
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
