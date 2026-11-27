import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { EcuProfile, FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';

interface TuningHeatmapGridProps {
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  liveTelemetry: LiveTelemetrySample;
  fuelUnit: FuelMixUnit;
  isLandscapeMode?: boolean;
  onUpdateMap: (next: MapTableData) => void;
  onUpdateRevLimit: (rpm: number) => void;
}

type TuningLayer = 'FUEL' | 'IGNITION' | 'SHIFT_IGN' | 'SHIFT_FUEL';
type FuelDisplayMode = 'TRIM' | 'TARGET';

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

export const TuningHeatmapGrid: React.FC<TuningHeatmapGridProps> = ({
  mapData,
  ecuProfile,
  liveTelemetry,
  fuelUnit,
  isLandscapeMode = false,
  onUpdateMap,
  onUpdateRevLimit,
}) => {
  const [activeLayer, setActiveLayer] = useState<TuningLayer>('FUEL');
  const [fuelDisplayMode, setFuelDisplayMode] = useState<FuelDisplayMode>('TRIM');
  const [autoScaleRpm, setAutoScaleRpm] = useState<boolean>(true);
  const [isHighRes, setIsHighRes] = useState<boolean>(true);
  const [isFullscreenLandscape, setIsFullscreenLandscape] = useState<boolean>(false);
  const [showLegend, setShowLegend] = useState<boolean>(false);

  // Selected cell coordinates set as strings "r-c"
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number } | null>(null);

  // Editing RPM column header index
  const [editingRpmCol, setEditingRpmCol] = useState<number | null>(null);
  const [rpmInputValue, setRpmInputValue] = useState<string>('');

  const revLimit = ecuProfile.revLimitRpm;
  const stockRev = ecuProfile.stockRevLimitRpm;

  const isShiftTable = activeLayer === 'SHIFT_IGN' || activeLayer === 'SHIFT_FUEL';
  const standardRows = isShiftTable
    ? mapData.shiftGearLabels ?? ['Gear 1', 'Gear 2', 'Gear 3', 'Gear 4']
    : mapData.tpsBins;
  const standardCols = isShiftTable
    ? mapData.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600]
    : mapData.rpmBins;

  const highResCols = useMemo(() => {
    if (isShiftTable) return standardCols;
    const step = Math.round((revLimit - 1000) / 11 / 50) * 50;
    return Array.from({ length: 12 }, (_, i) => Math.min(revLimit, 1000 + i * step));
  }, [isShiftTable, standardCols, revLimit]);

  const highResRows = useMemo(() => {
    if (isShiftTable) return standardRows;
    return [0, 15, 30, 45, 60, 75, 90, 100];
  }, [isShiftTable, standardRows]);

  const cols = isHighRes && !isShiftTable ? highResCols : standardCols;
  const rows = isHighRes && !isShiftTable ? highResRows : standardRows;

  const rawMatrix = useMemo((): number[][] => {
    switch (activeLayer) {
      case 'FUEL':
        return mapData.fuelTrimPct;
      case 'IGNITION':
        return mapData.ignOffsetDeg;
      case 'SHIFT_IGN':
        return (
          mapData.shiftIgnDeg ?? [
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
          ]
        );
      case 'SHIFT_FUEL':
        return (
          mapData.shiftFuelPct ?? [
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
          ]
        );
    }
  }, [activeLayer, mapData]);

  const currentMatrix = useMemo((): number[][] => {
    if (!isHighRes || isShiftTable) return rawMatrix;
    const srcRows = rawMatrix.length;
    const srcCols = rawMatrix[0]?.length ?? 1;
    const res: number[][] = [];
    for (let r = 0; r < 8; r++) {
      const rowArr: number[] = [];
      const srcR = Math.min(srcRows - 1, Math.floor((r / 7) * (srcRows - 1)));
      for (let c = 0; c < 12; c++) {
        const srcC = Math.min(srcCols - 1, Math.floor((c / 11) * (srcCols - 1)));
        rowArr.push(rawMatrix[srcR]?.[srcC] ?? 0);
      }
      res.push(rowArr);
    }
    return res;
  }, [isHighRes, isShiftTable, rawMatrix]);

  const trimToAfr = (trim: number): number => {
    const safeDiv = Math.max(0.2, 1 + trim / 100);
    return Number((14.7 / safeDiv).toFixed(1));
  };

  const afrToTrim = (afr: number): number => {
    const safeAfr = Math.max(9.0, Math.min(18.0, afr));
    return Number((((14.7 / safeAfr) - 1) * 100).toFixed(1));
  };

  const getCellBgColor = (
    val: number,
    layer: TuningLayer,
    displayMode: FuelDisplayMode
  ): string => {
    if (layer === 'FUEL') {
      if (displayMode === 'TARGET') {
        const afr = trimToAfr(val);
        if (afr < 12.4) return 'bg-blue-600/30 text-blue-200 border-blue-500/40';
        if (afr >= 12.4 && afr <= 13.4)
          return 'bg-emerald-600/35 text-emerald-200 border-emerald-500/50';
        if (afr >= 14.2 && afr <= 15.0)
          return 'bg-[#1C2029] text-neutral-200 border-[#2A313E]';
        return 'bg-amber-600/30 text-amber-200 border-amber-500/40';
      }
      if (val < -1) return 'bg-cyan-600/25 text-cyan-200 border-cyan-500/30';
      if (val === 0) return 'bg-[#161922] text-neutral-300 border-[#252A34]';
      if (val <= 6) return 'bg-emerald-600/30 text-emerald-200 border-emerald-500/40';
      return 'bg-amber-500/35 text-amber-200 border-amber-500/50';
    }
    if (layer === 'IGNITION' || layer === 'SHIFT_IGN') {
      if (val < 0) return 'bg-blue-600/25 text-blue-200 border-blue-500/30';
      if (val === 0) return 'bg-[#161922] text-neutral-300 border-[#252A34]';
      return 'bg-amber-500/30 text-amber-200 border-amber-500/40';
    }
    if (val < 0) return 'bg-cyan-600/25 text-cyan-200 border-cyan-500/30';
    if (val === 0) return 'bg-[#161922] text-neutral-300 border-[#252A34]';
    return 'bg-emerald-600/30 text-emerald-200 border-emerald-500/40';
  };

  const handleCellClick = (r: number, c: number, e: React.MouseEvent) => {
    const key = `${r}-${c}`;
    if (e.shiftKey && anchorCell) {
      const minR = Math.min(anchorCell.r, r);
      const maxR = Math.max(anchorCell.r, r);
      const minC = Math.min(anchorCell.c, c);
      const maxC = Math.max(anchorCell.c, c);
      const nextSet = new Set<string>();
      for (let row = minR; row <= maxR; row++) {
        for (let col = minC; col <= maxC; col++) {
          nextSet.add(`${row}-${col}`);
        }
      }
      setSelectedCells(nextSet);
    } else if (e.ctrlKey || e.metaKey) {
      setAnchorCell({ r, c });
      setSelectedCells((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    } else {
      setAnchorCell({ r, c });
      setSelectedCells(new Set([key]));
    }
  };

  const selectEntireRow = (rIdx: number) => {
    const next = new Set<string>();
    for (let c = 0; c < cols.length; c++) {
      next.add(`${rIdx}-${c}`);
    }
    setAnchorCell({ r: rIdx, c: 0 });
    setSelectedCells(next);
  };

  const selectAllCells = () => {
    const next = new Set<string>();
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols.length; c++) {
        next.add(`${r}-${c}`);
      }
    }
    setAnchorCell({ r: 0, c: 0 });
    setSelectedCells(next);
  };

  const getMappedBaseCoords = (): Array<{ r: number; c: number }> => {
    const srcRows = rawMatrix.length;
    const srcCols = rawMatrix[0]?.length ?? 1;
    const unique = new Map<string, { r: number; c: number }>();

    selectedCells.forEach((key) => {
      const [rStr, cStr] = key.split('-');
      const r = parseInt(rStr, 10);
      const c = parseInt(cStr, 10);
      if (isHighRes && !isShiftTable) {
        const srcR = Math.min(srcRows - 1, Math.floor((r / 7) * (srcRows - 1)));
        const srcC = Math.min(srcCols - 1, Math.floor((c / 11) * (srcCols - 1)));
        unique.set(`${srcR}-${srcC}`, { r: srcR, c: srcC });
      } else {
        unique.set(`${r}-${c}`, { r, c });
      }
    });

    return Array.from(unique.values());
  };

  const commitMatrix = (nextMatrix: number[][]) => {
    const nextMap = { ...mapData };
    switch (activeLayer) {
      case 'FUEL':
        nextMap.fuelTrimPct = nextMatrix;
        break;
      case 'IGNITION':
        nextMap.ignOffsetDeg = nextMatrix;
        break;
      case 'SHIFT_IGN':
        nextMap.shiftIgnDeg = nextMatrix;
        break;
      case 'SHIFT_FUEL':
        nextMap.shiftFuelPct = nextMatrix;
        break;
    }
    onUpdateMap(nextMap);
  };

  const applyBatchDelta = (delta: number) => {
    const coords = getMappedBaseCoords();
    if (coords.length === 0) return;
    const next = rawMatrix.map((row) => [...row]);

    coords.forEach(({ r, c }) => {
      if (next[r]?.[c] === undefined) return;
      if (activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET') {
        const currentAfr = trimToAfr(next[r][c]);
        const nextAfr = Math.max(10.5, Math.min(16.8, currentAfr + delta));
        next[r][c] = afrToTrim(nextAfr);
      } else {
        const clamped =
          activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
            ? Math.max(-10, Math.min(15, next[r][c] + delta))
            : Math.max(-30, Math.min(45, next[r][c] + delta));
        next[r][c] = Number(clamped.toFixed(1));
      }
    });
    commitMatrix(next);
  };

  const applyBatchSet = (absoluteTrimOrDeg: number) => {
    const coords = getMappedBaseCoords();
    if (coords.length === 0) return;
    const next = rawMatrix.map((row) => [...row]);
    coords.forEach(({ r, c }) => {
      if (next[r]?.[c] !== undefined) {
        next[r][c] = Number(absoluteTrimOrDeg.toFixed(1));
      }
    });
    commitMatrix(next);
  };

  const handleSaveRpmHeader = (colIdx: number) => {
    const parsed = parseInt(rpmInputValue, 10);
    if (!Number.isFinite(parsed) || parsed < 1000 || parsed > 16000) {
      setEditingRpmCol(null);
      return;
    }
    const nextMap = { ...mapData };
    if (isShiftTable) {
      const nextShift = [...(nextMap.shiftRpmBins ?? standardCols)];
      nextShift[colIdx] = parsed;
      nextMap.shiftRpmBins = nextShift.sort((a, b) => a - b);
    } else {
      const nextRpm = [...nextMap.rpmBins];
      nextRpm[colIdx] = parsed;
      nextMap.rpmBins = nextRpm.sort((a, b) => a - b);
    }
    onUpdateMap(nextMap);
    setEditingRpmCol(null);
  };

  const handleRevChange = (nextRev: number) => {
    if (autoScaleRpm) {
      onUpdateRevLimit(nextRev);
    } else {
      onUpdateRevLimit(nextRev);
    }
  };

  const isEngineRunning = liveTelemetry.rpm > 0;
  const activeLiveRow =
    isEngineRunning && !isShiftTable
      ? findNearestIdx(rows as number[], liveTelemetry.tpsPct)
      : -1;
  const activeLiveCol = isEngineRunning ? findNearestIdx(cols, liveTelemetry.rpm) : -1;

  const toggleFullscreen = () => {
    const next = !isFullscreenLandscape;
    setIsFullscreenLandscape(next);
    try {
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void })
        | undefined;
      if (next && orientation?.lock) {
        orientation.lock('landscape').catch(() => {});
      } else if (!next && orientation?.unlock) {
        orientation.unlock();
      }
    } catch {
      // Browser does not allow programmatic orientation lock outside fullscreen
    }
  };

  const gridTable = (
    <div className="w-full overflow-x-auto rounded-xl border border-[#252A34] bg-[#0B0D12]">
      <table className="w-full table-fixed border-collapse font-mono-num text-[11px] sm:text-xs">
        <thead>
          <tr className="border-b border-[#252A34] bg-[#141720]">
            <th className="sticky left-0 z-20 w-[72px] sm:w-[88px] bg-[#141720] px-1.5 sm:px-2.5 py-2 text-left text-neutral-400 font-semibold border-r border-[#252A34] whitespace-nowrap">
              {isShiftTable ? 'เกียร์\\RPM' : 'TPS\\RPM'}
            </th>
            {cols.map((rpmVal, cIdx) => {
              const isColLive = cIdx === activeLiveCol;
              const canEditHeader = !isHighRes || isShiftTable;
              return (
                <th
                  key={cIdx}
                  className={`px-0.5 sm:px-1 py-2 text-center border-r border-[#252A34]/60 last:border-r-0 min-w-[48px] ${
                    isColLive ? 'bg-cyan-500/20' : ''
                  }`}
                >
                  {editingRpmCol === cIdx && canEditHeader ? (
                    <div className="flex items-center justify-center gap-0.5">
                      <input
                        type="number"
                        autoFocus
                        value={rpmInputValue}
                        onChange={(e) => setRpmInputValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRpmHeader(cIdx);
                          if (e.key === 'Escape') setEditingRpmCol(null);
                        }}
                        className="w-12 rounded border border-cyan-500 bg-[#0A0B0E] px-1 py-0.5 text-center text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRpmHeader(cIdx)}
                        className="rounded bg-cyan-500 p-0.5 text-[#0A0B0E]"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canEditHeader}
                      onClick={() => {
                        if (!canEditHeader) return;
                        setEditingRpmCol(cIdx);
                        setRpmInputValue(String(rpmVal));
                      }}
                      className={`w-full rounded px-0.5 py-0.5 font-bold transition-colors truncate ${
                        isColLive
                          ? 'text-cyan-200'
                          : canEditHeader
                          ? 'text-cyan-300 hover:bg-[#1E232D]'
                          : 'text-neutral-200 cursor-default'
                      }`}
                      title={canEditHeader ? 'คลิกเพื่อพิมพ์แก้ไขรอบ (RPM)' : undefined}
                    >
                      {rpmVal.toLocaleString()}
                    </button>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((rowLabel, rIdx) => {
            const isRowLive = rIdx === activeLiveRow;
            return (
              <tr key={rIdx} className="border-b border-[#1E232D] last:border-b-0">
                <td
                  onClick={() => selectEntireRow(rIdx)}
                  title="คลิกเพื่อเลือกทั้งแถว"
                  className={`sticky left-0 z-10 cursor-pointer px-1.5 sm:px-2.5 py-2 sm:py-2.5 font-semibold border-r border-[#252A34] whitespace-nowrap transition-colors ${
                    isRowLive
                      ? 'bg-cyan-950/80 text-cyan-200'
                      : 'bg-[#141720] text-neutral-300 hover:bg-[#1D2230] hover:text-white'
                  }`}
                >
                  {isShiftTable ? rowLabel : `${rowLabel}%`}
                </td>
                {cols.map((_, cIdx) => {
                  const cellKey = `${rIdx}-${cIdx}`;
                  const isSelected = selectedCells.has(cellKey);
                  const isLiveCell = rIdx === activeLiveRow && cIdx === activeLiveCol;
                  const rawVal = currentMatrix[rIdx]?.[cIdx] ?? 0;
                  const displayVal =
                    activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
                      ? fuelUnit === 'LAMBDA'
                        ? Number((trimToAfr(rawVal) / 14.7).toFixed(2))
                        : trimToAfr(rawVal)
                      : rawVal;

                  const bgClass = getCellBgColor(rawVal, activeLayer, fuelDisplayMode);

                  return (
                    <td
                      key={cIdx}
                      onClick={(e) => handleCellClick(rIdx, cIdx, e)}
                      className={`cursor-pointer border-r border-[#1E232D] last:border-r-0 px-0.5 py-2 sm:py-2.5 text-center transition-colors ${bgClass} ${
                        isSelected
                          ? 'ring-2 ring-cyan-400 ring-inset z-10'
                          : isLiveCell
                          ? 'ring-2 ring-emerald-400 ring-inset'
                          : ''
                      }`}
                    >
                      <span className="font-bold">
                        {activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
                          ? fuelUnit === 'LAMBDA'
                            ? `${displayVal}λ`
                            : `${displayVal}`
                          : activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
                          ? `${displayVal > 0 ? `+${displayVal}` : displayVal}°`
                          : `${displayVal > 0 ? `+${displayVal}` : displayVal}%`}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const workspaceBody = (
    <div className="w-full space-y-2.5">
      {/* FULL-WIDTH HEATMAP TABLE CONTAINER */}
      <div
        className={`w-full rounded-2xl border border-[#252A34] bg-[#12141A] space-y-2.5 ${
          isLandscapeMode ? 'p-2' : 'p-2.5 sm:p-3.5'
        }`}
      >
        {/* Row 1: Layer Switcher + Quick Tune Buttons (Compact Full-Width Toolbar) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E232D] pb-2">
          {/* Layer Tabs & Fuel Mode */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('FUEL');
                  setSelectedCells(new Set());
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  activeLayer === 'FUEL'
                    ? 'bg-cyan-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                น้ำมัน (Fuel %)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('IGNITION');
                  setSelectedCells(new Set());
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  activeLayer === 'IGNITION'
                    ? 'bg-amber-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                ไฟจุดระเบิด (IGN°)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('SHIFT_IGN');
                  setSelectedCells(new Set());
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  activeLayer === 'SHIFT_IGN'
                    ? 'bg-orange-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                ไฟต่อเกียร์
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('SHIFT_FUEL');
                  setSelectedCells(new Set());
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  activeLayer === 'SHIFT_FUEL'
                    ? 'bg-emerald-500 text-[#0A0B0E]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                น้ำมันต่อเกียร์
              </button>
            </div>

            {activeLayer === 'FUEL' && (
              <div className="flex items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] p-0.5">
                <button
                  type="button"
                  onClick={() => setFuelDisplayMode('TRIM')}
                  className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors ${
                    fuelDisplayMode === 'TRIM'
                      ? 'bg-[#252A34] text-cyan-300'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  % น้ำมัน
                </button>
                <button
                  type="button"
                  onClick={() => setFuelDisplayMode('TARGET')}
                  className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors ${
                    fuelDisplayMode === 'TARGET'
                      ? 'bg-[#252A34] text-emerald-300'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  เป้า {fuelUnit}
                </button>
              </div>
            )}
          </div>

          {/* Inline Quick Tune Pad + Table Resolution */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-xs">
            <span className="text-[11px] font-sans text-neutral-400 mr-0.5">
              เลือก <strong className="text-cyan-300">{selectedCells.size}</strong>:
            </span>
            <button
              type="button"
              onClick={selectAllCells}
              className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2 py-1 font-sans text-[11px] text-neutral-300 hover:text-white"
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setSelectedCells(new Set())}
              className="rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 font-sans text-[11px] text-red-300 hover:bg-red-500/20"
            >
              ล้าง
            </button>

            {activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET' ? (
              <>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchDelta(-0.5)}
                  className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-1 font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  -0.5
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchDelta(-0.1)}
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2 py-1 font-bold text-emerald-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  -0.1
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchDelta(0.1)}
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2 py-1 font-bold text-amber-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  +0.1
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchDelta(0.5)}
                  className="rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-1 font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  +0.5
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchSet(afrToTrim(13.0))}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 font-sans font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  เป้า 13.0
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchSet(0)}
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2 py-1 font-sans font-semibold text-neutral-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  14.7
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() =>
                    applyBatchDelta(
                      activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? -2 : -5
                    )
                  }
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-cyan-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  {activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? '-2°' : '-5'}
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() =>
                    applyBatchDelta(
                      activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? -0.5 : -1
                    )
                  }
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-cyan-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  {activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? '-0.5' : '-1'}
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() =>
                    applyBatchDelta(
                      activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? 0.5 : 1
                    )
                  }
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-amber-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  {activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? '+0.5' : '+1'}
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() =>
                    applyBatchDelta(
                      activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? 2 : 5
                    )
                  }
                  className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-amber-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  {activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN' ? '+2°' : '+5'}
                </button>
                <button
                  type="button"
                  disabled={selectedCells.size === 0}
                  onClick={() => applyBatchSet(0)}
                  title="รีเซ็ตช่องที่เลือกเป็น 0"
                  className="inline-flex items-center gap-1 rounded-md border border-[#252A34] bg-[#0A0B0E] px-2 py-1 font-sans font-semibold text-neutral-300 hover:bg-[#1E232D] disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>0</span>
                </button>
              </>
            )}

            {!isShiftTable && (
              <button
                type="button"
                onClick={() => {
                  setIsHighRes((v) => !v);
                  setSelectedCells(new Set());
                }}
                className={`rounded-md border px-2.5 py-1 font-sans text-xs font-semibold transition-colors ${
                  isHighRes
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                    : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:text-white'
                }`}
              >
                {isHighRes ? 'เต็มตาราง 12×8' : 'ย่อ 7×5'}
              </button>
            )}

            {!isLandscapeMode && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1 rounded-md border border-cyan-500/45 bg-cyan-500/15 px-2.5 py-1 font-sans text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 transition-colors"
              >
                {isFullscreenLandscape ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>ย่อ</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>เต็มจอ</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* FULL-WIDTH 100% HEATMAP TABLE */}
        {gridTable}

        {/* Row 2: Compact Bottom Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
          <span>
            แตะช่องเพื่อเลือก (Shift ลากครอบ · แตะ TPS% เพื่อเลือกทั้งแถว)
          </span>
          <span className="font-mono-num text-cyan-300">
            ปลาย: {cols[cols.length - 1]?.toLocaleString()} RPM
          </span>
        </div>
      </div>

      {/* FULL-WIDTH HORIZONTAL REV LIMITER BAR */}
      <section className="w-full rounded-2xl border border-cyan-500/40 bg-[#12141A] px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-white whitespace-nowrap">
            ปลดรอบ (Rev Limit):
          </span>
          <span className="font-mono-num text-sm font-bold text-cyan-400 whitespace-nowrap">
            {revLimit.toLocaleString()} RPM
          </span>
          <div className="flex items-center gap-1 font-mono-num text-xs">
            <button
              type="button"
              onClick={() => handleRevChange(Math.max(8000, revLimit - 100))}
              className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-cyan-300 hover:bg-[#1E232D]"
            >
              -100
            </button>
            <input
              type="number"
              min={8000}
              max={15000}
              step={100}
              value={revLimit}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (Number.isFinite(val)) handleRevChange(val);
              }}
              className="w-20 rounded-md border border-[#252A34] bg-[#0A0B0E] px-1.5 py-1 text-center font-bold text-white focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleRevChange(Math.min(15000, revLimit + 100))}
              className="rounded-md border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1 font-bold text-cyan-300 hover:bg-[#1E232D]"
            >
              +100
            </button>
          </div>
        </div>

        <div className="flex-1 min-w-[180px] max-w-md flex items-center">
          <input
            type="range"
            min={8000}
            max={15000}
            step={100}
            value={revLimit}
            onChange={(e) => handleRevChange(parseInt(e.target.value, 10))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-300 whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoScaleRpm}
              onChange={(e) => setAutoScaleRpm(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#252A34] bg-[#0A0B0E] text-cyan-500"
            />
            <span>เกลี่ย RPM อัตโนมัติ</span>
          </label>
          <button
            type="button"
            onClick={() => handleRevChange(stockRev)}
            className="text-neutral-400 hover:text-white underline-offset-2 hover:underline font-mono-num whitespace-nowrap"
          >
            เดิม {stockRev.toLocaleString()}
          </button>
        </div>
      </section>

      {/* COLOR LEGEND GUIDE (ใต้ Rev Limit ตามที่ระบุ) */}
      <section className="w-full rounded-2xl border border-[#252A34] bg-[#12141A] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLegend((v) => !v)}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-[#161922] transition-colors"
        >
          <span className="flex items-center gap-2">
            <HelpCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>คู่มืออธิบายแต่ละสีทุกตาราง (Color Legend Guide)</span>
          </span>
          {showLegend ? (
            <ChevronUp className="h-4 w-4 text-neutral-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-neutral-400" />
          )}
        </button>

        {showLegend && (
          <div className="border-t border-[#252A34] p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] bg-[#0D0F14]">
            <div className="space-y-1">
              <p className="font-semibold text-cyan-300">ตารางน้ำมัน / AFR</p>
              <p className="text-neutral-400">
                ฟ้า: หนาพิเศษ (&lt;12.4) · เขียว: แรงบิด (12.4–13.4) · เทา: เดิม (0%) · อำพัน: เพิ่มรอบสูง (+7% ขึ้นไป)
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">ตารางไฟจุดระเบิด (IGN°)</p>
              <p className="text-neutral-400">
                ฟ้า: ไฟอ่อน (-) ลดเขก · เทา: เดิม (0°) · ส้ม: ไฟแก่ (+) เร่งจัดจ้าน
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-emerald-300">ตารางต่อเกียร์ (Shift)</p>
              <p className="text-neutral-400">
                ฟ้าซีด: ลดน้ำมันตัดต่อ · เขียว: เพิ่มน้ำมันกันวูบ
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );

  if (isFullscreenLandscape) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0A0B0E] p-2 sm:p-3.5 overflow-y-auto">
        <div className="w-full space-y-2.5">
          <div className="flex items-center justify-between gap-3 border-b border-[#252A34] pb-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                ตารางจูนเต็มจอ · {ecuProfile.modelName}
              </h2>
              <p className="font-mono-num text-xs text-neutral-400">
                RPM: {isEngineRunning ? liveTelemetry.rpm.toLocaleString() : '0'} · AFR:{' '}
                {isEngineRunning ? liveTelemetry.afr.toFixed(1) : '--'} · TPS:{' '}
                {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '--'}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
            >
              <Minimize2 className="h-4 w-4" />
              <span>ออกจากเต็มจอ</span>
            </button>
          </div>
          {workspaceBody}
        </div>
      </div>
    );
  }

  return workspaceBody;
};
