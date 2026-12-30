import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Gauge,
  Grid,
  Hand,
  HelpCircle,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { TableGradientCustomizerPanel } from './ThemeColorControls';
import {
  DEFAULT_TABLE_GRADIENT,
  TableColorGradientConfig,
  getTableGradientCellStyle,
  mapTuningValueToGradientPos,
} from '../utils/themeColors';
import {
  EcuProfile,
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
  SensorDisableFlags,
} from '../types/remap';
import {
  QuickTuneStage,
  applyIdleLopeToMapData,
  applyQuickStageToMapData,
  getStockBaseBtdcForCol,
} from '../utils/tuningHelpers';

import {
  SelectedTuningCellInfo,
  SyncTuningLayer,
} from '../lib/romCodeSync';
import { resolveCalibratedAfr } from '../lib/scooterAfHelper';
import { resolveAfrGaugeVisual } from '../lib/afrGaugeVisuals';
import { formatFuelValue } from '../utils/storage';

interface TuningHeatmapGridProps {
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  liveTelemetry: LiveTelemetrySample;
  fuelUnit: FuelMixUnit;
  sensorFlags?: SensorDisableFlags;
  isLandscapeMode?: boolean;
  externalActiveLayer?: SyncTuningLayer;
  externalFocusCoord?: { r: number; c: number; seq: number } | null;
  onActiveLayerChange?: (layer: SyncTuningLayer) => void;
  onSelectedCellChange?: (info: SelectedTuningCellInfo | null) => void;
  onUpdateMap: (next: MapTableData) => void;
  onUpdateRevLimit: (rpm: number, autoScale?: boolean) => void;
  onApplyIdleLope?: (enabled: boolean, level: number, recommendedIdleRpm?: number) => void;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
  onOpenIgnitionBuilder?: () => void;
  onOpenAfrBuilder?: () => void;
}

type TuningLayer = SyncTuningLayer;
type FuelDisplayMode = 'TRIM' | 'TARGET' | 'INJ_MS';
type IgnDisplayMode = 'BTDC' | 'OFFSET';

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

function formatRpmCompact(rpm: number): string {
  if (rpm >= 1000) {
    const k = rpm / 1000;
    return Number.isInteger(k) ? `${k}k` : `${Number(k.toFixed(1))}k`;
  }
  return String(rpm);
}

function cloneMapData(src: MapTableData): MapTableData {
  return {
    rpmBins: [...src.rpmBins],
    tpsBins: [...src.tpsBins],
    fuelTrimPct: src.fuelTrimPct.map((r) => [...r]),
    ignOffsetDeg: src.ignOffsetDeg.map((r) => [...r]),
    shiftGearLabels: src.shiftGearLabels ? [...src.shiftGearLabels] : undefined,
    shiftRpmBins: src.shiftRpmBins ? [...src.shiftRpmBins] : undefined,
    shiftIgnDeg: src.shiftIgnDeg ? src.shiftIgnDeg.map((r) => [...r]) : undefined,
    shiftFuelPct: src.shiftFuelPct ? src.shiftFuelPct.map((r) => [...r]) : undefined,
  };
}

// 10-step Purple-to-Black Carbon gradient palette (pure Tailwind classes)
const PURPLE_HEAT_SCALE = [
  'bg-[#07050B] text-neutral-300',
  'bg-[#120A1E] text-purple-100/90',
  'bg-[#1D1032] text-purple-100',
  'bg-[#291748] text-purple-50',
  'bg-[#371F60] text-white',
  'bg-[#462779] text-white',
  'bg-[#573195] text-white',
  'bg-[#6A3DB2] text-white',
  'bg-[#7F4CD1] text-white',
  'bg-[#9B6BFF] text-[#090314]',
] as const;

const INDIGO_LEAN_SCALE = [
  'bg-[#090E21] text-indigo-100',
  'bg-[#10193B] text-indigo-100',
  'bg-[#172554] text-indigo-50',
] as const;

const DEFAULT_SHIFT_GEAR_LABELS = ['Gear 1', 'Gear 2', 'Gear 3', 'Gear 4'];
const DEFAULT_SHIFT_RPM_BINS = [5500, 7000, 8500, 9600, 10600];
const DEFAULT_SHIFT_MATRIX = [
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
];

const TuningHeatmapGridInner: React.FC<TuningHeatmapGridProps> = ({
  mapData,
  ecuProfile,
  liveTelemetry,
  fuelUnit,
  sensorFlags,
  isLandscapeMode = false,
  externalActiveLayer,
  externalFocusCoord,
  onActiveLayerChange,
  onSelectedCellChange,
  onUpdateMap,
  onUpdateRevLimit,
  onApplyIdleLope,
  tableGradient,
  onUpdateTableGradient,
  onOpenIgnitionBuilder,
  onOpenAfrBuilder,
}) => {
  const [activeLayer, setActiveLayer] = useState<TuningLayer>(externalActiveLayer ?? 'FUEL');
  const [fuelDisplayMode, setFuelDisplayMode] = useState<FuelDisplayMode>('TRIM');
  const [ignDisplayMode, setIgnDisplayMode] = useState<IgnDisplayMode>('BTDC');
  const [autoScaleRpm, setAutoScaleRpm] = useState<boolean>(true);
  const [isHighRes, setIsHighRes] = useState<boolean>(true);
  const [isFullscreenLandscape, setIsFullscreenLandscape] = useState<boolean>(false);
  const [showLegend, setShowLegend] = useState<boolean>(false);
  const [showZoneDrawer, setShowZoneDrawer] = useState<boolean>(false);
  const [showPresetDrawer, setShowPresetDrawer] = useState<boolean>(false);
  const [showColorDrawer, setShowColorDrawer] = useState<boolean>(false);
  const [localGradient, setLocalGradient] = useState<TableColorGradientConfig>(DEFAULT_TABLE_GRADIENT);

  const activeTableGradient = tableGradient ?? localGradient;
  const handleGradientChange = (next: TableColorGradientConfig) => {
    setLocalGradient(next);
    onUpdateTableGradient?.(next);
  };

  // Selected cell coordinates set as strings "r-c"
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [anchorCell, setAnchorCell] = useState<{ r: number; c: number } | null>(null);
  const [touchDragMode, setTouchDragMode] = useState<boolean>(false);
  const [isDraggingSelect, setIsDraggingSelect] = useState<boolean>(false);

  // Active tune step size (for the - / + stepper)
  const [stepSize, setStepSize] = useState<number>(1);
  const [directSetInput, setDirectSetInput] = useState<string>('');
  const [liveFollowMode, setLiveFollowMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bwj_live_follow_tune_v1') === '1';
    } catch {
      return false;
    }
  });
  const isDirectInputFocusedRef = useRef<boolean>(false);

  const toggleLiveFollowMode = () => {
    setLiveFollowMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bwj_live_follow_tune_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const dragStateRef = useRef<{
    mode: 'idle' | 'mouse' | 'touch-immediate' | 'touch-pending';
    startR: number;
    startC: number;
    startX: number;
    startY: number;
    didDrag: boolean;
    holdTimer: number | null;
  }>({
    mode: 'idle',
    startR: 0,
    startC: 0,
    startX: 0,
    startY: 0,
    didDrag: false,
    holdTimer: null,
  });

  // Undo history stack (max 25 edits)
  const [undoStack, setUndoStack] = useState<MapTableData[]>([]);
  const [quickStatusNote, setQuickStatusNote] = useState<string | null>(null);

  // Editing RPM column header index
  const [editingRpmCol, setEditingRpmCol] = useState<number | null>(null);
  const [rpmInputValue, setRpmInputValue] = useState<string>('');

  // Stable draft for Rev Limit input
  const revLimit = ecuProfile.revLimitRpm;
  const stockRev = ecuProfile.stockRevLimitRpm;
  const [revDraft, setRevDraft] = useState<string>(String(revLimit));
  const [isEditingRev, setIsEditingRev] = useState<boolean>(false);

  useEffect(() => {
    if (!isEditingRev) {
      setRevDraft(String(revLimit));
    }
  }, [revLimit, isEditingRev]);

  useEffect(() => {
    setUndoStack([]);
    setSelectedCells(new Set());
    setAnchorCell(null);
    setQuickStatusNote(null);
  }, [ecuProfile.code]);

  useEffect(() => {
    if (isLandscapeMode && isFullscreenLandscape) {
      setIsFullscreenLandscape(false);
    }
  }, [isLandscapeMode, isFullscreenLandscape]);

  // Sync external layer switch (from Code/XDF inspector dropdown)
  useEffect(() => {
    if (externalActiveLayer && externalActiveLayer !== activeLayer) {
      setActiveLayer(externalActiveLayer);
    }
  }, [externalActiveLayer]);

  useEffect(() => {
    onActiveLayerChange?.(activeLayer);
  }, [activeLayer, onActiveLayerChange]);

  // Sync external cell selection (when user clicks a byte inside Hex Dump)
  useEffect(() => {
    if (!externalFocusCoord) return;
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const r = isHighRes && !isShiftTable
      ? srcRows <= 1
        ? 0
        : Math.round((externalFocusCoord.r / (srcRows - 1)) * 7)
      : Math.min(srcRows - 1, externalFocusCoord.r);
    const c = isHighRes && !isShiftTable
      ? srcCols <= 1
        ? 0
        : Math.round((externalFocusCoord.c / (srcCols - 1)) * 11)
      : Math.min(srcCols - 1, externalFocusCoord.c);
    setAnchorCell({ r, c });
    setSelectedCells(new Set([`${r}-${c}`]));
  }, [externalFocusCoord?.seq]);

  // Reset sensible step size when layer/display mode switches
  useEffect(() => {
    if (activeLayer === 'FUEL' && (fuelDisplayMode === 'TARGET' || fuelDisplayMode === 'INJ_MS')) {
      setStepSize(0.1);
    } else if (activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN') {
      setStepSize(0.5);
    } else {
      setStepSize(1);
    }
  }, [activeLayer, fuelDisplayMode]);

  const isShiftTable = activeLayer === 'SHIFT_IGN' || activeLayer === 'SHIFT_FUEL';
  const standardRows = isShiftTable
    ? mapData.shiftGearLabels ?? DEFAULT_SHIFT_GEAR_LABELS
    : mapData.tpsBins;
  const standardCols = isShiftTable
    ? mapData.shiftRpmBins ?? DEFAULT_SHIFT_RPM_BINS
    : mapData.rpmBins;

  const highResCols = useMemo(() => {
    if (isShiftTable) return standardCols;
    const step = Math.round((Math.max(2000, revLimit) - 1000) / 11 / 50) * 50;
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
        return mapData.shiftIgnDeg ?? DEFAULT_SHIFT_MATRIX;
      case 'SHIFT_FUEL':
        return mapData.shiftFuelPct ?? DEFAULT_SHIFT_MATRIX;
    }
  }, [activeLayer, mapData]);

  const currentMatrix = useMemo((): number[][] => {
    if (!isHighRes || isShiftTable) return rawMatrix;
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const res: number[][] = [];
    for (let r = 0; r < 8; r++) {
      const rowArr: number[] = [];
      const srcR =
        srcRows <= 1 ? 0 : Math.min(srcRows - 1, Math.floor((r / 7) * (srcRows - 1)));
      for (let c = 0; c < 12; c++) {
        const srcC =
          srcCols <= 1 ? 0 : Math.min(srcCols - 1, Math.floor((c / 11) * (srcCols - 1)));
        const cellVal = rawMatrix[srcR]?.[srcC];
        rowArr.push(Number.isFinite(cellVal) ? cellVal : 0);
      }
      res.push(rowArr);
    }
    return res;
  }, [isHighRes, isShiftTable, rawMatrix]);

  const trimToAfr = (trim: number): number => {
    const safeTrim = Number.isFinite(trim) ? trim : 0;
    const safeDiv = Math.max(0.2, 1 + safeTrim / 100);
    return Number((14.7 / safeDiv).toFixed(1));
  };

  const afrToTrim = (afr: number): number => {
    const safeInput = Number.isFinite(afr) ? afr : 14.7;
    const safeAfr = Math.max(9.0, Math.min(18.0, safeInput));
    return Number((((14.7 / safeAfr) - 1) * 100).toFixed(1));
  };

  const offsetToBtdc = (offsetDeg: number, colIdx: number, totalCols = cols.length): number => {
    const safeOffset = Number.isFinite(offsetDeg) ? offsetDeg : 0;
    return Number((getStockBaseBtdcForCol(colIdx, totalCols) + safeOffset).toFixed(1));
  };

  const btdcToOffset = (btdcDeg: number, colIdx: number, totalCols = cols.length): number => {
    const safeDeg = Number.isFinite(btdcDeg) ? btdcDeg : 12;
    const diff = safeDeg - getStockBaseBtdcForCol(colIdx, totalCols);
    return Number(Math.max(-15, Math.min(20, diff)).toFixed(1));
  };

  const getStockBaseInjMs = (
    rowIdx: number,
    totalRows = rows.length,
    colIdx = 0,
    totalCols = cols.length
  ): number => {
    const tpsNorm = totalRows <= 1 ? 0 : Math.max(0, Math.min(1, rowIdx / (totalRows - 1)));
    const rpmNorm = totalCols <= 1 ? 0 : Math.max(0, Math.min(1, colIdx / (totalCols - 1)));
    // Representative Honda PGM-FI base injector pulse width curve (ms): ~1.80ms idle up to ~8.60ms WOT/high-RPM
    const baseMs = 1.8 + tpsNorm * 5.2 + rpmNorm * (0.45 + tpsNorm * 1.15);
    return Number(baseMs.toFixed(2));
  };

  const trimToInjMs = (
    trim: number,
    rowIdx: number,
    colIdx: number,
    totalRows = rows.length,
    totalCols = cols.length
  ): number => {
    const safeTrim = Number.isFinite(trim) ? trim : 0;
    const baseMs = getStockBaseInjMs(rowIdx, totalRows, colIdx, totalCols);
    return Number(Math.max(0.8, Math.min(14.0, baseMs * (1 + safeTrim / 100))).toFixed(2));
  };

  const injMsToTrim = (
    injMs: number,
    rowIdx: number,
    colIdx: number,
    totalRows = rows.length,
    totalCols = cols.length
  ): number => {
    const baseMs = Math.max(0.5, getStockBaseInjMs(rowIdx, totalRows, colIdx, totalCols));
    const safeMs = Number.isFinite(injMs) ? Math.max(0.8, Math.min(14.0, injMs)) : baseMs;
    const rawTrim = ((safeMs / baseMs) - 1) * 100;
    return Number(Math.max(-30, Math.min(45, rawTrim)).toFixed(1));
  };

  const getCellHeatStyle = (
    val: number,
    layer: TuningLayer,
    displayMode: FuelDisplayMode
  ) => {
    if (layer === 'FUEL' && displayMode === 'TARGET') {
      const afr = trimToAfr(val);
      const pos = mapTuningValueToGradientPos(afr, 'TARGET_AFR');
      return getTableGradientCellStyle(pos, activeTableGradient);
    }

    if (layer === 'IGNITION' || layer === 'SHIFT_IGN') {
      const pos = mapTuningValueToGradientPos(val, 'IGNITION');
      return getTableGradientCellStyle(pos, activeTableGradient);
    }

    const pos = mapTuningValueToGradientPos(val, 'FUEL_TRIM');
    return getTableGradientCellStyle(pos, activeTableGradient);
  };

  // Precompute all formatted labels and RGB gradient styles only when table values/theme change (zero color math on live telemetry ticks)
  const precomputedCells = useMemo(() => {
    const rowCount = rows.length;
    const colCount = cols.length;
    return currentMatrix.map((rowArr, rIdx) =>
      rowArr.map((rawVal, cIdx) => {
        const displayVal =
          activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
            ? fuelUnit === 'LAMBDA'
              ? Number((trimToAfr(rawVal) / 14.7).toFixed(2))
              : trimToAfr(rawVal)
            : activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS'
            ? trimToInjMs(rawVal, rIdx, cIdx, rowCount, colCount)
            : activeLayer === 'IGNITION' && ignDisplayMode === 'BTDC'
            ? offsetToBtdc(rawVal, cIdx, colCount)
            : rawVal;

        const text =
          activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
            ? fuelUnit === 'LAMBDA'
              ? `${displayVal}λ`
              : `${displayVal}`
            : activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS'
            ? `${displayVal.toFixed(2)}`
            : activeLayer === 'FUEL' && fuelDisplayMode === 'TRIM'
            ? `${displayVal > 0 ? `+${displayVal}` : displayVal}%`
            : activeLayer === 'IGNITION'
            ? ignDisplayMode === 'BTDC'
              ? `${displayVal.toFixed(1)}°`
              : `${displayVal > 0 ? `+${displayVal}` : displayVal}°`
            : activeLayer === 'SHIFT_IGN'
            ? `${displayVal > 0 ? `+${displayVal}` : displayVal}°`
            : `${displayVal > 0 ? `+${displayVal}` : displayVal}`;

        const heatStyle = getCellHeatStyle(rawVal, activeLayer, fuelDisplayMode);
        return {
          text,
          backgroundColor: heatStyle.backgroundColor,
          color: heatStyle.color,
        };
      })
    );
  }, [
    currentMatrix,
    rows.length,
    cols.length,
    activeLayer,
    fuelDisplayMode,
    ignDisplayMode,
    fuelUnit,
    activeTableGradient,
  ]);

  const pushMapWithUndo = (nextMap: MapTableData, note?: string) => {
    setUndoStack((prev) => [...prev.slice(-24), cloneMapData(mapData)]);
    onUpdateMap(nextMap);
    if (note) {
      setQuickStatusNote(note);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    onUpdateMap(prevSnapshot);
    setQuickStatusNote('ย้อนกลับตารางก่อนหน้าเรียบร้อย');
  };

  const selectCellRect = (r1: number, c1: number, r2: number, c2: number) => {
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);
    const nextSet = new Set<string>();
    for (let row = minR; row <= maxR; row++) {
      for (let col = minC; col <= maxC; col++) {
        nextSet.add(`${row}-${col}`);
      }
    }
    setSelectedCells(nextSet);
  };

  useEffect(() => {
    const clearTimer = () => {
      if (dragStateRef.current.holdTimer !== null) {
        window.clearTimeout(dragStateRef.current.holdTimer);
        dragStateRef.current.holdTimer = null;
      }
    };

    const selectAtClientPoint = (clientX: number, clientY: number) => {
      const st = dragStateRef.current;
      const hit = document.elementFromPoint(clientX, clientY);
      const cellEl = hit?.closest('[data-cell-r]') as HTMLElement | null;
      if (!cellEl) return;
      const rAttr = Number(cellEl.getAttribute('data-cell-r'));
      const cAttr = Number(cellEl.getAttribute('data-cell-c'));
      if (!Number.isFinite(rAttr) || !Number.isFinite(cAttr)) return;

      if (rAttr !== st.startR || cAttr !== st.startC) {
        st.didDrag = true;
        suppressNextClickRef.current = true;
      }
      selectCellRect(st.startR, st.startC, rAttr, cAttr);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (st.mode === 'idle') return;

      if (st.mode === 'touch-pending') {
        if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 10) {
          clearTimer();
          st.mode = 'idle';
        }
        return;
      }

      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        st.mode = 'idle';
        setIsDraggingSelect(false);
        return;
      }

      selectAtClientPoint(e.clientX, e.clientY);
    };

    const handleWindowTouchMove = (e: TouchEvent) => {
      const st = dragStateRef.current;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (st.mode === 'touch-pending') {
        if (Math.hypot(t.clientX - st.startX, t.clientY - st.startY) > 10) {
          clearTimer();
          st.mode = 'idle';
        }
        return;
      }
      if (st.mode === 'touch-immediate') {
        selectAtClientPoint(t.clientX, t.clientY);
      }
    };

    const handlePointerEnd = () => {
      clearTimer();
      const st = dragStateRef.current;
      if (st.mode === 'idle') return;
      if (st.didDrag) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 60);
      }
      st.mode = 'idle';
      st.didDrag = false;
      setIsDraggingSelect(false);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    window.addEventListener('touchmove', handleWindowTouchMove, { passive: true });
    window.addEventListener('touchend', handlePointerEnd, { passive: true });
    window.addEventListener('touchcancel', handlePointerEnd, { passive: true });
    return () => {
      clearTimer();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      window.removeEventListener('touchmove', handleWindowTouchMove);
      window.removeEventListener('touchend', handlePointerEnd);
      window.removeEventListener('touchcancel', handlePointerEnd);
    };
  }, []);

  useEffect(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      if (dragStateRef.current.mode === 'touch-immediate') {
        e.preventDefault();
      }
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  const handleCellPointerDown = (r: number, c: number, e: React.PointerEvent) => {
    if (dragStateRef.current.holdTimer !== null) {
      window.clearTimeout(dragStateRef.current.holdTimer);
      dragStateRef.current.holdTimer = null;
    }

    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey) return;
      dragStateRef.current = {
        mode: 'mouse',
        startR: r,
        startC: c,
        startX: e.clientX,
        startY: e.clientY,
        didDrag: false,
        holdTimer: null,
      };
      setAnchorCell({ r, c });
      setSelectedCells(new Set([`${r}-${c}`]));
      setIsDraggingSelect(true);
      return;
    }

    if (touchDragMode) {
      dragStateRef.current = {
        mode: 'touch-immediate',
        startR: r,
        startC: c,
        startX: e.clientX,
        startY: e.clientY,
        didDrag: false,
        holdTimer: null,
      };
      setAnchorCell({ r, c });
      setSelectedCells(new Set([`${r}-${c}`]));
      setIsDraggingSelect(true);
    } else {
      const holdTimer = window.setTimeout(() => {
        if (dragStateRef.current.mode !== 'touch-pending') return;
        dragStateRef.current.mode = 'touch-immediate';
        dragStateRef.current.didDrag = true;
        dragStateRef.current.holdTimer = null;
        suppressNextClickRef.current = true;
        setAnchorCell({ r, c });
        setSelectedCells(new Set([`${r}-${c}`]));
        setIsDraggingSelect(true);
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore vibrate unsupported
        }
      }, 200);

      dragStateRef.current = {
        mode: 'touch-pending',
        startR: r,
        startC: c,
        startX: e.clientX,
        startY: e.clientY,
        didDrag: false,
        holdTimer,
      };
    }
  };

  const handleCellClick = (r: number, c: number, e: React.MouseEvent) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const key = `${r}-${c}`;
    if (e.shiftKey && anchorCell) {
      selectCellRect(anchorCell.r, anchorCell.c, r, c);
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

  const selectQuickZone = (zone: 'IDLE' | 'LOW' | 'MID' | 'HIGH' | 'WOT') => {
    const next = new Set<string>();
    const rLen = rows.length;
    const cLen = cols.length;
    if (rLen === 0 || cLen === 0) return;

    if (zone === 'IDLE') {
      const maxR = isShiftTable ? 0 : Math.min(rLen - 1, 1);
      const maxC = Math.min(cLen - 1, isHighRes && !isShiftTable ? 2 : 1);
      for (let r = 0; r <= maxR; r++) {
        for (let c = 0; c <= maxC; c++) next.add(`${r}-${c}`);
      }
      setAnchorCell({ r: 0, c: 0 });
    } else if (zone === 'LOW') {
      const maxC = Math.max(0, Math.floor(cLen * 0.34));
      for (let r = 0; r < rLen; r++) {
        for (let c = 0; c <= maxC; c++) next.add(`${r}-${c}`);
      }
      setAnchorCell({ r: 0, c: 0 });
    } else if (zone === 'MID') {
      const minC = Math.max(1, Math.floor(cLen * 0.33));
      const maxC = Math.min(cLen - 1, Math.floor(cLen * 0.72));
      for (let r = 0; r < rLen; r++) {
        for (let c = minC; c <= maxC; c++) next.add(`${r}-${c}`);
      }
      setAnchorCell({ r: Math.floor(rLen / 2), c: minC });
    } else if (zone === 'HIGH') {
      const minC = Math.max(0, Math.floor(cLen * 0.67));
      for (let r = 0; r < rLen; r++) {
        for (let c = minC; c < cLen; c++) next.add(`${r}-${c}`);
      }
      setAnchorCell({ r: rLen - 1, c: minC });
    } else if (zone === 'WOT') {
      const minR = Math.max(0, rLen - (isHighRes && !isShiftTable ? 2 : 1));
      for (let r = minR; r < rLen; r++) {
        for (let c = 0; c < cLen; c++) next.add(`${r}-${c}`);
      }
      setAnchorCell({ r: rLen - 1, c: 0 });
    }
    setSelectedCells(next);
  };

  const getMappedBaseCoords = (): Array<{ r: number; c: number }> => {
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const unique = new Map<string, { r: number; c: number }>();

    selectedCells.forEach((key) => {
      const [rStr, cStr] = key.split('-');
      const r = parseInt(rStr, 10);
      const c = parseInt(cStr, 10);
      if (!Number.isFinite(r) || !Number.isFinite(c)) return;
      if (isHighRes && !isShiftTable) {
        const srcR =
          srcRows <= 1 ? 0 : Math.min(srcRows - 1, Math.floor((r / 7) * (srcRows - 1)));
        const srcC =
          srcCols <= 1 ? 0 : Math.min(srcCols - 1, Math.floor((c / 11) * (srcCols - 1)));
        if (srcR >= 0 && srcC >= 0) {
          unique.set(`${srcR}-${srcC}`, { r: srcR, c: srcC });
        }
      } else if (r >= 0 && r < srcRows && c >= 0 && c < srcCols) {
        unique.set(`${r}-${c}`, { r, c });
      }
    });

    return Array.from(unique.values());
  };

  const commitMatrix = (nextMatrix: number[][], note?: string) => {
    const nextMap = cloneMapData(mapData);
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
    pushMapWithUndo(nextMap, note);
  };

  const applyBatchDelta = (delta: number) => {
    if (!Number.isFinite(delta)) return;
    const coords = getMappedBaseCoords();
    if (coords.length === 0) return;
    const next = rawMatrix.map((row) => [...row]);

    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    coords.forEach(({ r, c }) => {
      const cur = next[r]?.[c];
      if (cur === undefined || !Number.isFinite(cur)) return;
      if (activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET') {
        const currentAfr = trimToAfr(cur);
        const nextAfr = Math.max(10.5, Math.min(16.8, currentAfr + delta));
        next[r][c] = afrToTrim(nextAfr);
      } else if (activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS') {
        const curMs = trimToInjMs(cur, r, c, srcRows, srcCols);
        next[r][c] = injMsToTrim(curMs + delta, r, c, srcRows, srcCols);
      } else {
        const clamped =
          activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
            ? Math.max(-15, Math.min(20, cur + delta))
            : Math.max(-30, Math.min(45, cur + delta));
        next[r][c] = Number(clamped.toFixed(1));
      }
    });
    commitMatrix(next);
  };

  const applyDeltaToCell = (viewR: number, viewC: number, delta: number) => {
    if (!Number.isFinite(delta) || viewR < 0 || viewC < 0) return;
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const r =
      isHighRes && !isShiftTable
        ? srcRows <= 1
          ? 0
          : Math.min(srcRows - 1, Math.floor((viewR / 7) * (srcRows - 1)))
        : Math.min(srcRows - 1, viewR);
    const c =
      isHighRes && !isShiftTable
        ? srcCols <= 1
          ? 0
          : Math.min(srcCols - 1, Math.floor((viewC / 11) * (srcCols - 1)))
        : Math.min(srcCols - 1, viewC);
    const cur = rawMatrix[r]?.[c];
    if (cur === undefined || !Number.isFinite(cur)) return;

    const next = rawMatrix.map((row) => [...row]);
    if (activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET') {
      const currentAfr = trimToAfr(cur);
      const nextAfr = Math.max(10.5, Math.min(16.8, currentAfr + delta));
      next[r][c] = afrToTrim(nextAfr);
    } else if (activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS') {
      const curMs = trimToInjMs(cur, r, c, srcRows, srcCols);
      next[r][c] = injMsToTrim(curMs + delta, r, c, srcRows, srcCols);
    } else {
      const clamped =
        activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
          ? Math.max(-15, Math.min(20, cur + delta))
          : Math.max(-30, Math.min(45, cur + delta));
      next[r][c] = Number(clamped.toFixed(1));
    }

    setAnchorCell({ r: viewR, c: viewC });
    setSelectedCells(new Set([`${viewR}-${viewC}`]));
    const rowText = isShiftTable ? String(rows[viewR] ?? '') : `${rows[viewR] ?? 0}%`;
    const colText = `${cols[viewC]?.toLocaleString() ?? 0} RPM`;
    commitMatrix(next, `จูนสดช่อง ${rowText} × ${colText} (${delta > 0 ? `+${delta}` : delta})`);
  };

  const applyBatchSet = (absoluteTrimOrDeg: number, forceRawOffset = false) => {
    if (!Number.isFinite(absoluteTrimOrDeg)) return;
    const coords = getMappedBaseCoords();
    if (coords.length === 0) return;
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const next = rawMatrix.map((row) => [...row]);
    coords.forEach(({ r, c }) => {
      if (next[r]?.[c] === undefined) return;
      if (activeLayer === 'IGNITION' && ignDisplayMode === 'BTDC' && !forceRawOffset) {
        next[r][c] = btdcToOffset(absoluteTrimOrDeg, c, srcCols);
      } else if (activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS' && !forceRawOffset) {
        next[r][c] = injMsToTrim(absoluteTrimOrDeg, r, c, srcRows, srcCols);
      } else {
        const clamped =
          activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
            ? Math.max(-15, Math.min(20, absoluteTrimOrDeg))
            : Math.max(-30, Math.min(45, absoluteTrimOrDeg));
        next[r][c] = Number(clamped.toFixed(1));
      }
    });
    commitMatrix(next);
  };

  // Real Bilinear / Neighbor Smooth ("เกลี่ยค่า") over selected cells
  const handleSmoothSelection = () => {
    const coords = getMappedBaseCoords();
    if (coords.length < 2) {
      setQuickStatusNote('เลือกอย่างน้อย 2 ช่องขึ้นไปก่อนกด "เกลี่ยค่า"');
      return;
    }
    const minR = Math.min(...coords.map((p) => p.r));
    const maxR = Math.max(...coords.map((p) => p.r));
    const minC = Math.min(...coords.map((p) => p.c));
    const maxC = Math.max(...coords.map((p) => p.c));

    const next = rawMatrix.map((row) => [...row]);
    const tl = rawMatrix[minR]?.[minC] ?? 0;
    const tr = rawMatrix[minR]?.[maxC] ?? tl;
    const bl = rawMatrix[maxR]?.[minC] ?? tl;
    const br = rawMatrix[maxR]?.[maxC] ?? tr;

    const rSpan = Math.max(1, maxR - minR);
    const cSpan = Math.max(1, maxC - minC);

    coords.forEach(({ r, c }) => {
      const ty = maxR === minR ? 0 : (r - minR) / rSpan;
      const tx = maxC === minC ? 0 : (c - minC) / cSpan;
      const top = tl + (tr - tl) * tx;
      const bot = bl + (br - bl) * tx;
      const val = top + (bot - top) * ty;
      next[r][c] = Number(val.toFixed(1));
    });

    commitMatrix(next, `เกลี่ยค่าเรียบเนียน ${coords.length} ช่องเรียบร้อย`);
  };

  const handleDirectSetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(directSetInput);
    if (!Number.isFinite(parsed) || selectedCells.size === 0) return;
    if (activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET') {
      const afrVal = fuelUnit === 'LAMBDA' ? parsed * 14.7 : parsed;
      applyBatchSet(afrToTrim(afrVal));
    } else {
      applyBatchSet(parsed);
    }
    setDirectSetInput('');
  };

  const handleQuickStagePreset = (stage: QuickTuneStage) => {
    const nextMap = applyQuickStageToMapData(mapData, stage);
    const labelMap: Record<QuickTuneStage, string> = {
      STOCK: 'รีเซ็ตตารางทั้งหมดเป็นค่าโรงงาน 0% / 0° แล้ว (กดย้อนกลับได้)',
      STAGE1: 'ใส่สูตร Stage 1 ขับสนุก-ลื่นติดมือลงตารางแล้ว',
      STAGE2: 'ใส่สูตร Stage 2 ดันโล-ซิ่งเต็มระบบลงตารางแล้ว',
    };
    pushMapWithUndo(nextMap, labelMap[stage]);
    setShowPresetDrawer(false);
  };

  const handleQuickIdleLope = () => {
    const level = sensorFlags?.lopeIdleLevel ?? 3;
    const nextEnabled = !(sensorFlags?.lopeIdleEnabled ?? false);
    if (onApplyIdleLope) {
      setUndoStack((prev) => [...prev.slice(-24), cloneMapData(mapData)]);
      onApplyIdleLope(nextEnabled, level);
      setQuickStatusNote(
        nextEnabled
          ? `เปิดโหมดเดินหอบระดับ ${level} และใส่ลงตารางรอบเดินเบาแล้ว`
          : 'ปิดเดินหอบและคืนค่าย่านเดินเบาเป็น 0 แล้ว'
      );
    } else {
      const nextMap = applyIdleLopeToMapData(mapData, nextEnabled, level);
      pushMapWithUndo(
        nextMap,
        nextEnabled
          ? `ใส่ค่าเดินหอบระดับ ${level} ลงตารางรอบเดินเบาแล้ว`
          : 'ล้างค่าเดินหอบกลับเป็น 0 แล้ว'
      );
    }
    setShowPresetDrawer(false);
  };

  const handleSaveRpmHeader = (colIdx: number) => {
    const parsed = parseInt(rpmInputValue, 10);
    if (!Number.isFinite(parsed) || parsed < 1000 || parsed > 16000) {
      setEditingRpmCol(null);
      return;
    }
    const nextMap = cloneMapData(mapData);
    if (isShiftTable) {
      const nextShift = [...(nextMap.shiftRpmBins ?? standardCols)];
      nextShift[colIdx] = parsed;
      nextMap.shiftRpmBins = nextShift.sort((a, b) => a - b);
    } else {
      const nextRpm = [...nextMap.rpmBins];
      nextRpm[colIdx] = parsed;
      nextMap.rpmBins = nextRpm.sort((a, b) => a - b);
    }
    pushMapWithUndo(nextMap);
    setEditingRpmCol(null);
  };

  const handleRevChange = (nextRev: number) => {
    if (!Number.isFinite(nextRev)) return;
    const clamped = Math.max(8000, Math.min(15000, Math.round(nextRev)));
    onUpdateRevLimit(clamped, autoScaleRpm);
  };

  const commitRevDraft = () => {
    setIsEditingRev(false);
    const parsed = parseInt(revDraft, 10);
    if (!Number.isFinite(parsed)) {
      setRevDraft(String(revLimit));
      return;
    }
    const clamped = Math.max(8000, Math.min(15000, Math.round(parsed)));
    setRevDraft(String(clamped));
    if (clamped !== revLimit) {
      handleRevChange(clamped);
    }
  };

  // Live sensor cursor
  const isEngineRunning =
    liveTelemetry.timestamp > 0 &&
    (liveTelemetry.rpm > 0 || liveTelemetry.tpsPct > 0 || liveTelemetry.afr > 0);
  const displayLiveAfr =
    resolveCalibratedAfr(liveTelemetry, 'NARROWBAND_STOCK') || liveTelemetry.afr;
  const liveAfrVisual = resolveAfrGaugeVisual(displayLiveAfr, isEngineRunning, fuelUnit);
  const activeLiveCol =
    liveTelemetry.rpm > 0 ? findNearestIdx(cols, liveTelemetry.rpm) : -1;
  const activeLiveRow =
    liveTelemetry.rpm > 0 && !isShiftTable
      ? findNearestIdx(rows as number[], liveTelemetry.tpsPct)
      : -1;
  const maxCursorRpm = Math.max(revLimit || 0, cols[cols.length - 1] ?? 10000);
  const rpmCursorPct = liveTelemetry.rpm > 0
    ? Math.max(0, Math.min(100, (liveTelemetry.rpm / Math.max(1000, maxCursorRpm)) * 100))
    : 0;
  const tpsCursorPct = isEngineRunning
    ? Math.max(0, Math.min(100, liveTelemetry.tpsPct))
    : 0;
  const liveCellRawVal =
    liveTelemetry.rpm > 0 && activeLiveRow >= 0 && activeLiveCol >= 0
      ? currentMatrix[activeLiveRow]?.[activeLiveCol] ?? 0
      : 0;

  // Auto-follow live running RPM x TPS cell when Live Follow mode is active
  useEffect(() => {
    if (!liveFollowMode || isDraggingSelect || isDirectInputFocusedRef.current) return;
    if (liveTelemetry.rpm <= 0 || activeLiveRow < 0 || activeLiveCol < 0) return;
    if (anchorCell?.r === activeLiveRow && anchorCell?.c === activeLiveCol && selectedCells.size === 1) {
      return;
    }
    setAnchorCell({ r: activeLiveRow, c: activeLiveCol });
    setSelectedCells(new Set([`${activeLiveRow}-${activeLiveCol}`]));
  }, [
    liveFollowMode,
    isDraggingSelect,
    liveTelemetry.rpm,
    activeLiveRow,
    activeLiveCol,
    anchorCell?.r,
    anchorCell?.c,
    selectedCells.size,
  ]);

  // Focused cell readout for Bar 2 & bottom status strip
  const focusedCoord = anchorCell
    ? {
        r: Math.min(rows.length - 1, anchorCell.r),
        c: Math.min(cols.length - 1, anchorCell.c),
      }
    : null;
  const focusedRawVal = focusedCoord
    ? currentMatrix[focusedCoord.r]?.[focusedCoord.c] ?? 0
    : 0;
  const focusedRowLabel = focusedCoord
    ? isShiftTable
      ? String(rows[focusedCoord.r])
      : `TPS ${rows[focusedCoord.r]}%`
    : 'แตะเลือกช่อง';
  const focusedRpmLabel = focusedCoord
    ? `${cols[focusedCoord.c]?.toLocaleString()} RPM`
    : '-- RPM';
  const focusedValLabel =
    activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
      ? fuelUnit === 'LAMBDA'
        ? `${Number((trimToAfr(focusedRawVal) / 14.7).toFixed(2))} λ`
        : `AFR ${trimToAfr(focusedRawVal)}`
      : activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS' && focusedCoord
      ? `${trimToInjMs(focusedRawVal, focusedCoord.r, focusedCoord.c, rows.length, cols.length).toFixed(2)} ms (${focusedRawVal > 0 ? `+${focusedRawVal}` : focusedRawVal}%)`
      : activeLayer === 'IGNITION'
      ? ignDisplayMode === 'BTDC' && focusedCoord
        ? `${offsetToBtdc(focusedRawVal, focusedCoord.c, cols.length).toFixed(1)}° BTDC`
        : `${focusedRawVal > 0 ? `+${focusedRawVal}` : focusedRawVal}°`
      : activeLayer === 'SHIFT_IGN'
      ? `${focusedRawVal > 0 ? `+${focusedRawVal}` : focusedRawVal}°`
      : `${focusedRawVal > 0 ? `+${focusedRawVal}` : focusedRawVal}%`;

  const lastEmittedSelectedCellSigRef = useRef<string>('');
  const onSelectedCellChangeRef = useRef(onSelectedCellChange);
  onSelectedCellChangeRef.current = onSelectedCellChange;

  // Emit active ROM matrix coordinate & value whenever selection/layer/matrix changes
  useEffect(() => {
    if (!onSelectedCellChangeRef.current) return;
    const srcRows = Math.max(1, rawMatrix.length);
    const srcCols = Math.max(1, rawMatrix[0]?.length ?? 1);
    const baseR = focusedCoord
      ? isHighRes && !isShiftTable
        ? srcRows <= 1
          ? 0
          : Math.min(srcRows - 1, Math.floor((focusedCoord.r / 7) * (srcRows - 1)))
        : Math.min(srcRows - 1, focusedCoord.r)
      : 0;
    const baseC = focusedCoord
      ? isHighRes && !isShiftTable
        ? srcCols <= 1
          ? 0
          : Math.min(srcCols - 1, Math.floor((focusedCoord.c / 11) * (srcCols - 1)))
        : Math.min(srcCols - 1, focusedCoord.c)
      : 0;
    const baseVal = rawMatrix[baseR]?.[baseC] ?? 0;
    const tpsOrGearLabel = isShiftTable
      ? String(standardRows[baseR] ?? `Gear ${baseR + 1}`)
      : `TPS ${standardRows[baseR] ?? 0}%`;
    const rpmVal = standardCols[baseC] ?? 0;
    const sig = `${activeLayer}|${baseR}|${baseC}|${tpsOrGearLabel}|${rpmVal}|${baseVal}`;
    if (sig === lastEmittedSelectedCellSigRef.current) return;
    lastEmittedSelectedCellSigRef.current = sig;
    onSelectedCellChangeRef.current({
      layer: activeLayer,
      rowIdx: baseR,
      colIdx: baseC,
      tpsOrGearLabel,
      rpmVal,
      boardValue: baseVal,
    });
  }, [
    activeLayer,
    focusedCoord?.r,
    focusedCoord?.c,
    isHighRes,
    isShiftTable,
    rawMatrix,
    standardRows,
    standardCols,
  ]);

  const stepOptions =
    activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
      ? [0.05, 0.1, 0.2, 0.5]
      : activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS'
      ? [0.05, 0.1, 0.25, 0.5]
      : activeLayer === 'IGNITION' || activeLayer === 'SHIFT_IGN'
      ? [0.5, 1, 2, 5]
      : [0.5, 1, 2, 5];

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
    <div
      ref={tableWrapRef}
      data-hscroll="true"
      data-touch-drag-mode={touchDragMode ? 'true' : undefined}
      data-drag-active={isDraggingSelect ? 'true' : undefined}
      className={`w-full overflow-x-auto border-y bg-[#05030A] transition-colors ${
        touchDragMode || isDraggingSelect
          ? 'border-purple-400/80 shadow-[inset_0_0_24px_-8px_rgba(168,85,247,0.45)]'
          : 'border-purple-500/25'
      }`}
    >
      <table
        className={`${
          isShiftTable ? 'min-w-[380px]' : 'min-w-[600px] sm:min-w-[680px]'
        } w-full table-fixed border-collapse font-mono-num text-[11px] sm:text-xs select-none [-webkit-user-select:none] [-webkit-touch-callout:none] ${
          touchDragMode || isDraggingSelect ? 'touch-none' : ''
        }`}
      >
        <thead>
          <tr className="border-b border-purple-500/25 bg-[#090512]">
            <th className="sticky left-0 z-20 w-[62px] sm:w-[76px] bg-[#090512] px-1.5 py-1.5 text-center text-[10px] sm:text-[11px] text-neutral-400 font-bold border-r border-purple-500/20 whitespace-nowrap">
              {isShiftTable ? 'เกียร์\\RPM' : 'TPS\\RPM'}
            </th>
            {cols.map((rpmVal, cIdx) => {
              const isColLive = cIdx === activeLiveCol;
              const isColFocus = focusedCoord?.c === cIdx;
              const canEditHeader = !isHighRes || isShiftTable;
              return (
                <th
                  key={cIdx}
                  className={`px-0.5 py-1.5 text-center border-r border-[#1A102B] last:border-r-0 min-w-[44px] ${
                    isColLive || isColFocus
                      ? 'bg-purple-500/25 border-b-2 border-b-purple-400'
                      : ''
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
                        className="w-12 rounded border border-purple-400 bg-[#06030C] px-1 py-0.5 text-center text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRpmHeader(cIdx)}
                        className="rounded bg-violet-600 p-0.5 text-white"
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
                      className={`w-full rounded px-0.5 py-0.5 font-bold truncate ${
                        isColLive || isColFocus
                          ? 'text-purple-200'
                          : canEditHeader
                          ? 'text-purple-300/90 hover:bg-purple-500/15'
                          : 'text-purple-300/90 cursor-default'
                      }`}
                      title={
                        canEditHeader
                          ? `${rpmVal.toLocaleString()} RPM (คลิกเพื่อแก้ไข)`
                          : `${rpmVal.toLocaleString()} RPM`
                      }
                    >
                      {formatRpmCompact(rpmVal)}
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
            const isRowFocus = focusedCoord?.r === rIdx;
            return (
              <tr key={rIdx} className="border-b border-[#181028] last:border-b-0">
                <td
                  onClick={() => selectEntireRow(rIdx)}
                  title="คลิกเพื่อเลือกทั้งแถว"
                  className={`sticky left-0 z-10 cursor-pointer px-1.5 py-1.5 text-center text-[11px] font-bold border-r border-purple-500/20 whitespace-nowrap ${
                    isRowLive || isRowFocus
                      ? 'bg-[#1D1032] text-purple-200'
                      : 'bg-[#090512] text-purple-300/85 hover:bg-[#160C28] hover:text-purple-100'
                  }`}
                >
                  {isShiftTable ? rowLabel : `${rowLabel}%`}
                </td>
                {cols.map((_, cIdx) => {
                  const cellKey = `${rIdx}-${cIdx}`;
                  const isSelected = selectedCells.has(cellKey);
                  const isLiveCell = rIdx === activeLiveRow && cIdx === activeLiveCol;
                  const cell = precomputedCells[rIdx]?.[cIdx];

                  return (
                    <td
                      key={cIdx}
                      data-cell-r={rIdx}
                      data-cell-c={cIdx}
                      onPointerDown={(e) => handleCellPointerDown(rIdx, cIdx, e)}
                      onClick={(e) => handleCellClick(rIdx, cIdx, e)}
                      style={
                        cell
                          ? {
                              backgroundColor: cell.backgroundColor,
                              color: cell.color,
                            }
                          : undefined
                      }
                      className={`cursor-pointer border-r border-[#181028] last:border-r-0 px-0.5 py-1.5 text-center select-none [-webkit-user-select:none] [-webkit-touch-callout:none] ${
                        isSelected
                          ? 'ring-2 ring-white ring-inset z-10 font-extrabold shadow-[inset_0_0_8px_rgba(255,255,255,0.45)]'
                          : isLiveCell
                          ? 'ring-2 ring-purple-300 ring-inset font-extrabold'
                          : ''
                      }`}
                    >
                      <span className="font-semibold tracking-tight">
                        {cell?.text ?? '0'}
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
      {/* MAIN PRO HEATMAP WORKSPACE (SINGLE-ELEVATION PURPLE-BLACK CARBON) */}
      <div className="w-full rounded-2xl border border-purple-500/35 carbon-purple-panel overflow-hidden">
        {/* BAR 1: Compact Mode Switcher + Live AFR + Presets + Undo + Resolution */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b border-purple-500/20 ${
            isLandscapeMode ? 'px-2 py-1.5' : 'px-2.5 py-2 sm:px-3'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Clean Purple Segmented Mode Tabs */}
            <div className="flex flex-wrap items-center rounded-xl border border-purple-500/25 bg-[#06030C]/95 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('FUEL');
                  setFuelDisplayMode('TRIM');
                  setSelectedCells(new Set());
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'FUEL' && fuelDisplayMode === 'TRIM'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                น้ำมัน (%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('FUEL');
                  setFuelDisplayMode('TARGET');
                  setSelectedCells(new Set());
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'FUEL' && fuelDisplayMode === 'TARGET'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                เป้า {fuelUnit}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('FUEL');
                  setFuelDisplayMode('INJ_MS');
                  setSelectedCells(new Set());
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS'
                    ? 'bg-cyan-500 text-[#030a0e]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                เวลาฉีด (ms)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('IGNITION');
                  setSelectedCells(new Set());
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'IGNITION'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ไฟ (°)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveLayer('SHIFT_IGN');
                  setSelectedCells(new Set());
                }}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'SHIFT_IGN'
                    ? 'bg-violet-600 text-white font-bold'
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
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeLayer === 'SHIFT_FUEL'
                    ? 'bg-violet-600 text-white font-bold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                น้ำมันต่อเกียร์
              </button>
            </div>

            {activeLayer === 'IGNITION' && (
              <div className="flex items-center rounded-xl border border-amber-500/30 bg-[#06030C]/95 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setIgnDisplayMode('BTDC')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 ${
                    ignDisplayMode === 'BTDC'
                      ? 'bg-amber-500 text-[#05030A]'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  องศาจริง (°BTDC)
                </button>
                <button
                  type="button"
                  onClick={() => setIgnDisplayMode('OFFSET')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    ignDisplayMode === 'OFFSET'
                      ? 'bg-violet-600 text-white'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  ชดเชย (±°)
                </button>
              </div>
            )}

            {/* Live AFR / Lambda Readout Chip */}
            <div className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-purple-500/25 bg-[#06030C]/90 px-3 py-1.5 font-mono-num text-xs">
              {liveAfrVisual.isOptimal && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                />
              )}
              <span className="text-neutral-400">{fuelUnit === 'LAMBDA' ? 'λ' : 'AF'}</span>
              <strong
                className={`bwj-afr-transition ${
                  isEngineRunning ? liveAfrVisual.textColorClass : 'text-neutral-500'
                }`}
              >
                {isEngineRunning ? formatFuelValue(displayLiveAfr, fuelUnit) : '--.--'}
              </strong>
              <span className="text-neutral-600" aria-hidden="true">·</span>
              <span className="text-neutral-400">
                {liveTelemetry.rpm > 0 ? `${liveTelemetry.rpm.toLocaleString()} RPM` : 'รอเชื่อม'}
              </span>
            </div>
          </div>

          {/* Right Bar 1 Tools */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={toggleLiveFollowMode}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-bold transition-colors whitespace-nowrap shrink-0 ${
                liveFollowMode
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                  : 'border-purple-500/35 bg-[#06030C]/90 text-cyan-200 hover:border-cyan-400/60 hover:bg-cyan-500/10'
              }`}
              title="ล็อกเคอร์เซอร์ตามช่อง RPM × TPS ที่เครื่องกำลังทำงานขณะสตาร์ทเพื่อกด +/- จูนได้ทันที"
            >
              <Crosshair className={`h-3.5 w-3.5 ${liveFollowMode ? 'text-cyan-300' : ''}`} />
              <span>{liveFollowMode ? 'ตามรอบสด: ON' : 'จูนตอนสตาร์ท (ตามรอบ)'}</span>
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-[#06030C]/90 px-2.5 py-1.5 font-bold text-purple-300 hover:bg-purple-500/15 disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              title="ย้อนกลับการแก้ตารางล่าสุด"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>ย้อนกลับ{undoStack.length > 0 ? ` (${undoStack.length})` : ''}</span>
            </button>

            {onOpenIgnitionBuilder && (
              <button
                type="button"
                onClick={onOpenIgnitionBuilder}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 font-bold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Flame className="h-3.5 w-3.5" />
                <span>สร้างตารางไฟ</span>
              </button>
            )}

            {onOpenAfrBuilder && (
              <button
                type="button"
                onClick={onOpenAfrBuilder}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-500/45 bg-purple-500/15 px-2.5 py-1.5 font-bold text-purple-200 hover:bg-purple-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>จูน AFR ออโต้</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowColorDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-bold transition-colors whitespace-nowrap shrink-0 ${
                showColorDrawer
                  ? 'border-white bg-white/15 text-white'
                  : 'border-purple-500/35 bg-[#06030C]/90 text-purple-200 hover:bg-purple-500/20'
              }`}
              title="กำหนดสีตารางเอง (ไล่เฉดสี หนา · พอดี · บาง)"
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span>สีตาราง</span>
              <span
                className="h-2.5 w-6 rounded-sm border border-white/25 shrink-0"
                style={{
                  background: `linear-gradient(to right, ${activeTableGradient.richColor}, ${activeTableGradient.idealColor}, ${activeTableGradient.leanColor})`,
                }}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => setShowPresetDrawer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-bold transition-colors whitespace-nowrap shrink-0 ${
                showPresetDrawer
                  ? 'border-purple-400 bg-violet-600 text-white'
                  : 'border-purple-500/35 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>สูตรจูนด่วน</span>
            </button>

            {!isShiftTable && (
              <button
                type="button"
                onClick={() => {
                  setIsHighRes((v) => !v);
                  setSelectedCells(new Set());
                }}
                className={`rounded-lg border px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isHighRes
                    ? 'border-purple-500/45 bg-purple-500/15 text-purple-200'
                    : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-300 hover:text-white'
                }`}
              >
                {isHighRes ? '12×8' : '7×5'}
              </button>
            )}

            {!isLandscapeMode && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-[#06030C]/90 px-2.5 py-1.5 font-bold text-purple-200 hover:bg-purple-500/15 transition-colors whitespace-nowrap shrink-0"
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

        {/* Optional Clean Preset Drawer */}
        {showPresetDrawer && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-purple-500/20 bg-[#06030C]/90 px-3 py-2 text-xs">
            <span className="text-neutral-400 mr-1 font-semibold">สูตรสำเร็จ:</span>
            <button
              type="button"
              onClick={() => handleQuickStagePreset('STAGE1')}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1 font-bold text-purple-200 hover:bg-purple-500/25"
            >
              <Sparkles className="h-3 w-3" />
              <span>สูตรขับสนุก (Stage 1)</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickStagePreset('STAGE2')}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-400/45 bg-purple-500/25 px-2.5 py-1 font-bold text-white hover:bg-purple-500/35"
            >
              <Flame className="h-3 w-3 text-purple-300" />
              <span>สูตรดันโล (Stage 2)</span>
            </button>
            <button
              type="button"
              onClick={handleQuickIdleLope}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold transition-colors ${
                sensorFlags?.lopeIdleEnabled
                  ? 'border-purple-400 bg-violet-600 text-white'
                  : 'border-purple-500/35 bg-[#0A0514] text-purple-300 hover:bg-purple-500/15'
              }`}
            >
              <AudioWaveform className="h-3 w-3" />
              <span>{sensorFlags?.lopeIdleEnabled ? 'เดินหอบ: ON' : 'เปิดเดินหอบด่วน'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickStagePreset('STOCK')}
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 font-semibold text-red-200 hover:bg-red-500/20"
            >
              <RotateCcw className="h-3 w-3" />
              <span>รีเซ็ตเดิม 0%</span>
            </button>
          </div>
        )}

        {/* BAR 2: Sleek Pro Stepper + Step Size ("ทีละ") + Zone Picker & Smooth ("เกลี่ยค่า") */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 bg-[#07040E]/90 ${
            isLandscapeMode ? 'px-2 py-1.5' : 'px-2.5 py-2 sm:px-3'
          }`}
        >
          {/* Coordinate + [-] [input] [+] Stepper */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-mono-num leading-tight pr-1">
              <div className="text-[11px] font-bold text-purple-300 whitespace-nowrap">
                {selectedCells.size > 1
                  ? `คลุม ${selectedCells.size} ช่อง`
                  : `${focusedRowLabel} @ ${focusedRpmLabel}`}
              </div>
              <div className="text-[10px] text-neutral-400 whitespace-nowrap">
                ค่า: <strong className="text-white">{selectedCells.size > 0 ? focusedValLabel : '--'}</strong>
              </div>
            </div>

            <form
              onSubmit={handleDirectSetSubmit}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/25 bg-[#05030A] p-0.5"
            >
              <button
                type="button"
                disabled={selectedCells.size === 0}
                onClick={() => applyBatchDelta(-stepSize)}
                aria-label="ลดค่า"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-purple-500/25 bg-[#0E081A] text-purple-300 hover:bg-purple-500/20 disabled:opacity-35 transition-colors"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                step="any"
                disabled={selectedCells.size === 0}
                value={directSetInput}
                onFocus={() => {
                  isDirectInputFocusedRef.current = true;
                }}
                onBlur={() => {
                  isDirectInputFocusedRef.current = false;
                }}
                onChange={(e) => setDirectSetInput(e.target.value)}
                placeholder={
                  selectedCells.size > 0
                    ? activeLayer === 'IGNITION' && ignDisplayMode === 'BTDC' && focusedCoord
                      ? String(offsetToBtdc(focusedRawVal, focusedCoord.c, cols.length))
                      : activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS' && focusedCoord
                      ? trimToInjMs(focusedRawVal, focusedCoord.r, focusedCoord.c, rows.length, cols.length).toFixed(2)
                      : String(focusedRawVal)
                    : '--'
                }
                className="w-16 h-8 bg-transparent px-1 text-center font-mono-num text-xs font-bold text-white placeholder:text-neutral-400 focus:outline-none disabled:opacity-40"
              />
              <button
                type="button"
                disabled={selectedCells.size === 0}
                onClick={() => applyBatchDelta(stepSize)}
                aria-label="เพิ่มค่า"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-violet-600 hover:bg-violet-500 text-white font-bold disabled:opacity-35 transition-colors"
              >
                <Plus className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* Step Increment Selector ("ทีละ") */}
          <div className="inline-flex items-center gap-1 rounded-lg border border-purple-500/25 bg-[#05030A] p-0.5 font-mono-num text-xs">
            <span className="px-1.5 text-[11px] text-neutral-400 font-sans">ทีละ</span>
            {stepOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setStepSize(opt)}
                className={`rounded-md px-2 py-1 text-xs font-bold transition-colors min-w-[34px] ${
                  stepSize === opt
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white hover:bg-purple-500/15'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          {/* Quick Multi-Cell Drag, Zone Selector & Smooth */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTouchDragMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-bold transition-colors whitespace-nowrap shrink-0 ${
                touchDragMode
                  ? 'border-purple-400 bg-violet-600 text-white'
                  : 'border-purple-500/30 bg-[#06030C] text-purple-300 hover:bg-purple-500/15'
              }`}
              title="เปิดเพื่อให้ใช้นิ้วลากคลุมหลายช่องในมือถือได้ทันที"
            >
              <Hand className="h-3.5 w-3.5" />
              <span>{touchDragMode ? 'ลากคลุม: ON' : 'ลากคลุม'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowZoneDrawer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showZoneDrawer
                  ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                  : 'border-purple-500/25 bg-[#06030C] text-neutral-200 hover:border-purple-400/50'
              }`}
            >
              <Grid className="h-3.5 w-3.5 text-purple-400" />
              <span>เลือกช่วง</span>
            </button>

            <button
              type="button"
              disabled={selectedCells.size < 2}
              onClick={handleSmoothSelection}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-[#06030C] px-2.5 py-1.5 font-semibold text-purple-200 hover:bg-purple-500/15 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              title="เกลี่ยค่าช่วงที่คลุมให้ไล่ระดับเนียนสม่ำเสมอ"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
              <span>เกลี่ยค่า</span>
            </button>
          </div>
        </div>

        {/* Collapsible 1-Tap Quick Zone Picker */}
        {showZoneDrawer && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-purple-500/20 bg-[#06030C]/90 px-3 py-1.5 text-[11px]">
            <span className="text-neutral-400 mr-0.5">เลือกช่วงเร็ว:</span>
            <button
              type="button"
              onClick={() => selectQuickZone('IDLE')}
              className="rounded-md border border-purple-500/30 bg-[#0E081A] px-2.5 py-1 font-semibold text-purple-200 hover:bg-purple-500/20"
            >
              เดินเบา
            </button>
            <button
              type="button"
              onClick={() => selectQuickZone('LOW')}
              className="rounded-md border border-purple-500/25 bg-[#0E081A] px-2.5 py-1 text-neutral-200 hover:bg-purple-500/15"
            >
              ช่วงต้น
            </button>
            <button
              type="button"
              onClick={() => selectQuickZone('MID')}
              className="rounded-md border border-purple-500/25 bg-[#0E081A] px-2.5 py-1 text-neutral-200 hover:bg-purple-500/15"
            >
              ช่วงกลาง
            </button>
            <button
              type="button"
              onClick={() => selectQuickZone('HIGH')}
              className="rounded-md border border-purple-500/25 bg-[#0E081A] px-2.5 py-1 text-neutral-200 hover:bg-purple-500/15"
            >
              ช่วงปลาย
            </button>
            <button
              type="button"
              onClick={() => selectQuickZone('WOT')}
              className="rounded-md border border-purple-400/40 bg-purple-500/15 px-2.5 py-1 font-semibold text-purple-200 hover:bg-purple-500/25"
            >
              {isShiftTable ? 'เกียร์ปลาย' : 'คันเร่ง 100%'}
            </button>
            <button
              type="button"
              onClick={selectAllCells}
              className="rounded-md border border-purple-500/25 bg-[#0E081A] px-2.5 py-1 text-neutral-200 hover:bg-purple-500/15"
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => applyBatchSet(0, true)}
              disabled={selectedCells.size === 0}
              className="rounded-md border border-purple-500/25 bg-[#0E081A] px-2.5 py-1 text-neutral-300 hover:text-white disabled:opacity-40"
            >
              ตั้งเป็นเดิม (0)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCells(new Set())}
              className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-red-300 hover:bg-red-500/20"
            >
              ล้างคลุม
            </button>
          </div>
        )}

        {quickStatusNote && (
          <div className="border-t border-purple-500/25 bg-purple-500/15 px-3 py-1.5 text-xs text-purple-200 flex items-center justify-between gap-2">
            <span>{quickStatusNote}</span>
            <button
              type="button"
              onClick={() => setQuickStatusNote(null)}
              className="text-[11px] text-neutral-400 hover:text-white"
            >
              ปิด
            </button>
          </div>
        )}

        {showColorDrawer && (
          <TableGradientCustomizerPanel
            config={activeTableGradient}
            onChange={handleGradientChange}
            onClose={() => setShowColorDrawer(false)}
          />
        )}

        {/* FULL-WIDTH 100% GRADIENT HEATMAP TABLE */}
        {gridTable}

        {/* BOTTOM STATUS STRIP (Custom Rich-Ideal-Lean Gradient Scale + Live Coordinate Readout) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] font-mono-num bg-[#07040E]/90">
          <div className="flex flex-wrap items-center gap-2 text-neutral-300">
            <span className="inline-flex items-center gap-1.5">
              {liveAfrVisual.isOptimal && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                />
              )}
              <span>{fuelUnit === 'LAMBDA' ? 'λ สด:' : 'AFR สด:'} </span>
              <strong
                className={`bwj-afr-transition ${
                  isEngineRunning ? liveAfrVisual.textColorClass : 'text-neutral-500'
                }`}
              >
                {isEngineRunning ? formatFuelValue(displayLiveAfr, fuelUnit) : '--.--'}
              </strong>
            </span>
            <span className="text-white/80 font-sans font-semibold">
              {activeLayer === 'IGNITION' ? 'แก่ (+)' : 'หนา'}
            </span>
            <div
              className="h-2.5 w-28 sm:w-36 rounded-full border border-white/20"
              style={{
                background: `linear-gradient(to right, ${activeTableGradient.richColor} 0%, ${activeTableGradient.idealColor} 50%, ${activeTableGradient.leanColor} 100%)`,
              }}
              aria-hidden="true"
            />
            <span className="text-neutral-300 font-sans">
              พอดี → {activeLayer === 'IGNITION' ? 'อ่อน (-)' : 'บาง'}
            </span>
          </div>

          <span className="text-neutral-300">
            พิกัด:{' '}
            <strong className="text-white">
              {focusedRowLabel} × {focusedRpmLabel}
            </strong>{' '}
            <span className="text-neutral-500">|</span> ค่า{' '}
            <strong className="text-purple-300">
              {selectedCells.size > 0 ? focusedValLabel : '--'}
            </strong>
          </span>
        </div>
      </div>

      {/* CLEAN LIVE ENGINE-START MOVING CURSOR BAR UNDER TABLE */}
      <section className="w-full rounded-2xl border border-purple-500/25 carbon-purple-panel px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Activity
              className={`h-4 w-4 shrink-0 ${isEngineRunning ? 'text-amber-300' : 'text-neutral-500'}`}
            />
            <span className="font-bold text-white">เคอร์เซอร์วิ่งตอนสตาร์ท</span>
            <span className="text-neutral-600">·</span>
            <span
              className={`font-mono-num ${
                isEngineRunning ? 'text-amber-200 font-semibold' : 'text-neutral-400'
              }`}
            >
              {isEngineRunning
                ? `${liveTelemetry.rpm.toLocaleString()} RPM · TPS ${liveTelemetry.tpsPct}%`
                : 'รอสตาร์ทเครื่อง (เสียบ OTG)'}
            </span>
          </div>

          {liveTelemetry.rpm > 0 && activeLiveRow >= 0 && activeLiveCol >= 0 ? (
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs text-neutral-300">
              <span>
                ช่องวิ่ง{' '}
                <strong className="text-cyan-300">
                  {isShiftTable ? rows[activeLiveRow] : `${rows[activeLiveRow]}%`} ×{' '}
                  {cols[activeLiveCol]?.toLocaleString()} RPM
                </strong>
                <span className="text-neutral-600 mx-1.5">·</span>
                ค่า{' '}
                <strong className="text-purple-300">
                  {activeLayer === 'FUEL' && fuelDisplayMode === 'INJ_MS'
                    ? `${trimToInjMs(liveCellRawVal, activeLiveRow, activeLiveCol, rows.length, cols.length).toFixed(2)} ms`
                    : `${liveCellRawVal > 0 ? `+${liveCellRawVal}` : liveCellRawVal}${activeLayer === 'FUEL' ? '%' : '°'}`}
                </strong>
              </span>

              {/* Instant Live-Run +/- Adjust Buttons for the running cell */}
              <div className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-[#040914] p-0.5">
                <button
                  type="button"
                  onClick={() => applyDeltaToCell(activeLiveRow, activeLiveCol, -stepSize)}
                  title={`ลดค่าช่องที่เครื่องกำลังวิ่ง (-${stepSize})`}
                  aria-label="ลดค่าช่องที่เครื่องวิ่งอยู่"
                  className="inline-flex h-7 w-7 items-center justify-center rounded bg-purple-950/70 hover:bg-purple-800/70 text-purple-200 transition-colors"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-bold text-cyan-200">
                  ±{stepSize}
                </span>
                <button
                  type="button"
                  onClick={() => applyDeltaToCell(activeLiveRow, activeLiveCol, stepSize)}
                  title={`เพิ่มค่าช่องที่เครื่องกำลังวิ่ง (+${stepSize})`}
                  aria-label="เพิ่มค่าช่องที่เครื่องวิ่งอยู่"
                  className="inline-flex h-7 w-7 items-center justify-center rounded bg-cyan-500/25 hover:bg-cyan-500/40 text-cyan-100 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={toggleLiveFollowMode}
                className={`rounded-lg border px-2 py-1 text-[11px] font-sans font-bold transition-colors ${
                  liveFollowMode
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/15 bg-white/5 text-neutral-300 hover:text-white'
                }`}
              >
                {liveFollowMode ? 'ตามรอบ: ON' : 'ตามรอบ: OFF'}
              </button>

              {!liveFollowMode && (
                <button
                  type="button"
                  onClick={() => {
                    setAnchorCell({ r: activeLiveRow, c: activeLiveCol });
                    setSelectedCells(new Set([`${activeLiveRow}-${activeLiveCol}`]));
                  }}
                  className="text-cyan-300 hover:text-white font-sans font-bold underline underline-offset-2"
                >
                  เลือกช่องนี้
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
              <span>
                ปรับค่าตารางรอไว้ขณะสตาร์ทเครื่องได้ทันที · เมื่อดับเครื่อง (0 RPM) กดอัดไฟล์ลงกล่อง ECU
              </span>
              <button
                type="button"
                onClick={toggleLiveFollowMode}
                className={`rounded-lg border px-2 py-1 font-bold transition-colors ${
                  liveFollowMode
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/15 bg-white/5 text-neutral-300 hover:text-white'
                }`}
              >
                {liveFollowMode ? 'ตามรอบสด: ON' : 'ตามรอบสด: OFF'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono-num text-[11px]">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-neutral-300">
              <span className="flex items-center gap-1">
                <Gauge className="h-3.5 w-3.5 text-purple-400" />
                <span>รอบเครื่อง (RPM)</span>
              </span>
              <strong className="text-purple-300">
                {isEngineRunning ? `${liveTelemetry.rpm.toLocaleString()} RPM` : '0 RPM'}
              </strong>
            </div>
            <div className="relative h-3 rounded-full border border-white/10 bg-[#090514] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500/45 via-purple-500/60 to-amber-400/75"
                style={{ width: `${rpmCursorPct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-sm bg-amber-300 border border-black"
                style={{ left: `${rpmCursorPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-neutral-300">
              <span>คันเร่ง (TPS%)</span>
              <strong className="text-cyan-300">
                {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '0%'}
                {isEngineRunning && displayLiveAfr > 5 ? (
                  <>
                    {' · '}
                    <span className={`bwj-afr-transition ${liveAfrVisual.textColorClass}`}>
                      {formatFuelValue(displayLiveAfr, fuelUnit)}
                    </span>
                  </>
                ) : (
                  ''
                )}
              </strong>
            </div>
            <div className="relative h-3 rounded-full border border-white/10 bg-[#060916] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-500/45 via-cyan-400/65 to-rose-500/70"
                style={{ width: `${tpsCursorPct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-sm bg-white border border-cyan-700"
                style={{ left: `${tpsCursorPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* FULL-WIDTH HORIZONTAL REV LIMITER BAR */}
      <section className="w-full rounded-2xl border border-purple-500/35 carbon-purple-panel px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-white whitespace-nowrap">
            ปลดรอบ (Rev Limit):
          </span>
          <span className="font-mono-num text-sm font-bold text-purple-300 whitespace-nowrap">
            {revLimit.toLocaleString()} RPM
          </span>
          <div className="flex items-center gap-1 font-mono-num text-xs">
            <button
              type="button"
              onClick={() => handleRevChange(Math.max(8000, revLimit - 100))}
              className="rounded-md border border-purple-500/25 bg-[#06030C]/90 px-2.5 py-1 font-bold text-purple-300 hover:bg-purple-950/60"
            >
              -100
            </button>
            <input
              type="number"
              min={8000}
              max={15000}
              step={100}
              value={revDraft}
              onFocus={() => setIsEditingRev(true)}
              onChange={(e) => setRevDraft(e.target.value)}
              onBlur={commitRevDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitRevDraft();
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setIsEditingRev(false);
                  setRevDraft(String(revLimit));
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="w-20 rounded-md border border-purple-500/25 bg-[#06030C]/90 px-1.5 py-1 text-center font-bold text-white focus:border-purple-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleRevChange(Math.min(15000, revLimit + 100))}
              className="rounded-md border border-purple-500/25 bg-[#06030C]/90 px-2.5 py-1 font-bold text-purple-300 hover:bg-purple-950/60"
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
            className="w-full accent-purple-400 cursor-pointer touch-auto"
          />
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-300 whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoScaleRpm}
              onChange={(e) => setAutoScaleRpm(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-purple-500/30 bg-[#06030C] accent-purple-500"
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

      {/* COLOR LEGEND GUIDE */}
      <section className="w-full rounded-2xl border border-purple-500/25 carbon-purple-panel overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLegend((v) => !v)}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-purple-950/40 transition-colors"
        >
          <span className="flex items-center gap-2">
            <HelpCircle className="h-3.5 w-3.5 text-purple-400 shrink-0" />
            <span>คู่มืออธิบายสีตาราง หนา – พอดี – บาง (Color Legend Guide)</span>
          </span>
          {showLegend ? (
            <ChevronUp className="h-4 w-4 text-neutral-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-neutral-400" />
          )}
        </button>

        {showLegend && (
          <div className="border-t border-purple-500/20 p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] bg-[#06030C]/85">
            <div className="space-y-1">
              <p className="font-semibold text-purple-300">ตารางน้ำมัน / เป้า AFR</p>
              <p className="text-neutral-400">
                กดปุ่ม &quot;สีตาราง&quot; เพื่อกำหนดสีฝั่งหนา (+% / AFR ต่ำ), สีโซนพอดี (0% / 13.4–13.8) และสีฝั่งบาง (-% / AFR สูง) พร้อมไล่เฉดสีอัตโนมัติ
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-purple-300">ตารางไฟจุดระเบิด (IGN°)</p>
              <p className="text-neutral-400">
                สีโซนพอดี = ค่าเดิม (0°) · ไล่เฉดฝั่งแรก = ไฟแก่ (+) เพิ่มแรงบิด/อัตราเร่ง · ไล่เฉดอีกฝั่ง = ไฟอ่อน (-) ลดอาการเขก
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-purple-300">วิธีใช้งานด่วน</p>
              <p className="text-neutral-400">
                แตะค้างหรือกด &quot;ลากคลุม&quot; เพื่อคลุมหลายช่อง ใช้ปุ่ม -/+ ปรับตามขั้น &quot;ทีละ&quot; หรือกด &quot;เกลี่ยค่า&quot; ให้ไล่ระดับเรียบอัตโนมัติ
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );

  if (isFullscreenLandscape) {
    return (
      <div
        data-vscroll="true"
        className="fixed inset-0 z-[60] carbon-purple-surface p-2 sm:p-3.5 pb-12 overflow-y-auto overscroll-contain"
      >
        <div className="w-full space-y-2.5">
          <div className="flex items-center justify-between gap-3 border-b border-purple-500/25 pb-2">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25"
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

export const TuningHeatmapGrid = React.memo(TuningHeatmapGridInner);
