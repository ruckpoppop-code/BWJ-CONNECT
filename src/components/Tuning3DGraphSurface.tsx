import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Flame,
  Gauge,
  Grid,
  HelpCircle,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  Redo2,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Table2,
  Undo2,
  Zap,
} from 'lucide-react';
import { FuelMixUnit, LiveTelemetrySample, MapTableData } from '../types/remap';
import { TableColorGradientConfig } from '../utils/themeColors';

export interface Tuning3DGraphSurfaceProps {
  mapData: MapTableData;
  ecuCode: string;
  onUpdateMapData: (next: MapTableData) => void;
  liveTelemetry?: LiveTelemetrySample;
  revLimitRpm?: number;
  fuelUnit?: FuelMixUnit;
  compact?: boolean;
  onOpenRealFuelTable?: () => void;
  onBackHome?: () => void;
  accentHex?: string;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
}

type GraphMetricMode = 'FUEL' | 'IGNITION' | 'TARGET_AFR' | 'SHIFT_IGN' | 'SHIFT_FUEL';
type GestureMode = 'PULL_VALUE' | 'SLIDE_PICK' | 'ORBIT';
type ColorPaletteId = 'SPECTRUM' | 'TUNERPRO_GREEN' | 'CUSTOM' | 'CYBER' | 'EMERALD' | 'MAGMA';
type CameraPresetId = 'TUNERPRO_ISO' | 'TOP' | 'SIDE_RPM' | 'SIDE_TPS';
type TunerThemeId = 'DARK' | 'CLASSIC';
type WireViewMode = 'SURFACE_WIRE' | 'WIREFRAME_ONLY';

const SURFACE_W = 12.0;
const SURFACE_D = 8.6;
const BASE_FLOOR_Y = 0.22;
const HEIGHT_RANGE = 4.2;

const _tempColor = new THREE.Color();
const _tempMatrix = new THREE.Matrix4();
const _tempPos = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();
const _tempScale = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (Number.isNaN(bigint)) return { r: 0.2, g: 0.6, b: 0.9 };
  return {
    r: ((bigint >> 16) & 255) / 255,
    g: ((bigint >> 8) & 255) / 255,
    b: (bigint & 255) / 255,
  };
}

function applyPaletteColor(
  t: number,
  palette: ColorPaletteId,
  out: THREE.Color,
  customGrad?: TableColorGradientConfig
): void {
  const x = THREE.MathUtils.clamp(t, 0, 1);

  if (palette === 'CUSTOM' && customGrad) {
    const cLow = hexToRgb(customGrad.richColor || '#2563eb');
    const cMid = hexToRgb(customGrad.idealColor || '#10b981');
    const cHigh = hexToRgb(customGrad.leanColor || '#ef4444');
    if (x <= 0.5) {
      const k = x / 0.5;
      out.setRGB(
        THREE.MathUtils.lerp(cLow.r, cMid.r, k),
        THREE.MathUtils.lerp(cLow.g, cMid.g, k),
        THREE.MathUtils.lerp(cLow.b, cMid.b, k)
      );
    } else {
      const k = (x - 0.5) / 0.5;
      out.setRGB(
        THREE.MathUtils.lerp(cMid.r, cHigh.r, k),
        THREE.MathUtils.lerp(cMid.g, cHigh.g, k),
        THREE.MathUtils.lerp(cMid.b, cHigh.b, k)
      );
    }
    return;
  }

  // TUNERPRO_GREEN (Replicated from TunerPro RT v5.00: Deep Cyan -> Turquoise -> Lime Green -> Vibrant Green Peaks)
  if (palette === 'TUNERPRO_GREEN') {
    if (x < 0.28) {
      const k = x / 0.28;
      out.setRGB(
        THREE.MathUtils.lerp(0.04, 0.08, k),
        THREE.MathUtils.lerp(0.32, 0.68, k),
        THREE.MathUtils.lerp(0.72, 0.78, k)
      );
    } else if (x < 0.65) {
      const k = (x - 0.28) / 0.37;
      out.setRGB(
        THREE.MathUtils.lerp(0.08, 0.28, k),
        THREE.MathUtils.lerp(0.68, 0.88, k),
        THREE.MathUtils.lerp(0.78, 0.24, k)
      );
    } else {
      const k = (x - 0.65) / 0.35;
      out.setRGB(
        THREE.MathUtils.lerp(0.28, 0.58, k),
        THREE.MathUtils.lerp(0.88, 0.98, k),
        THREE.MathUtils.lerp(0.24, 0.12, k)
      );
    }
    return;
  }

  if (palette === 'CYBER') {
    if (x < 0.25) {
      const k = x / 0.25;
      out.setRGB(
        THREE.MathUtils.lerp(0.1, 0.04, k),
        THREE.MathUtils.lerp(0.2, 0.72, k),
        THREE.MathUtils.lerp(0.88, 1.0, k)
      );
    } else if (x < 0.52) {
      const k = (x - 0.25) / 0.27;
      out.setRGB(
        THREE.MathUtils.lerp(0.04, 0.56, k),
        THREE.MathUtils.lerp(0.72, 0.36, k),
        THREE.MathUtils.lerp(1.0, 1.0, k)
      );
    } else if (x < 0.78) {
      const k = (x - 0.52) / 0.26;
      out.setRGB(
        THREE.MathUtils.lerp(0.56, 1.0, k),
        THREE.MathUtils.lerp(0.36, 0.16, k),
        THREE.MathUtils.lerp(1.0, 0.72, k)
      );
    } else {
      const k = (x - 0.78) / 0.22;
      out.setRGB(
        THREE.MathUtils.lerp(1.0, 1.0, k),
        THREE.MathUtils.lerp(0.16, 0.78, k),
        THREE.MathUtils.lerp(0.72, 0.34, k)
      );
    }
    return;
  }

  if (palette === 'EMERALD') {
    if (x < 0.3) {
      const k = x / 0.3;
      out.setRGB(
        THREE.MathUtils.lerp(0.03, 0.04, k),
        THREE.MathUtils.lerp(0.34, 0.88, k),
        THREE.MathUtils.lerp(0.58, 0.62, k)
      );
    } else if (x < 0.62) {
      const k = (x - 0.3) / 0.32;
      out.setRGB(
        THREE.MathUtils.lerp(0.04, 0.52, k),
        THREE.MathUtils.lerp(0.88, 1.0, k),
        THREE.MathUtils.lerp(0.62, 0.22, k)
      );
    } else {
      const k = (x - 0.62) / 0.38;
      out.setRGB(
        THREE.MathUtils.lerp(0.52, 1.0, k),
        THREE.MathUtils.lerp(1.0, 0.74, k),
        THREE.MathUtils.lerp(0.22, 0.1, k)
      );
    }
    return;
  }

  if (palette === 'MAGMA') {
    if (x < 0.26) {
      const k = x / 0.26;
      out.setRGB(
        THREE.MathUtils.lerp(0.16, 0.62, k),
        THREE.MathUtils.lerp(0.1, 0.12, k),
        THREE.MathUtils.lerp(0.68, 0.74, k)
      );
    } else if (x < 0.58) {
      const k = (x - 0.26) / 0.32;
      out.setRGB(
        THREE.MathUtils.lerp(0.62, 1.0, k),
        THREE.MathUtils.lerp(0.12, 0.26, k),
        THREE.MathUtils.lerp(0.74, 0.22, k)
      );
    } else {
      const k = (x - 0.58) / 0.42;
      out.setRGB(
        THREE.MathUtils.lerp(1.0, 1.0, k),
        THREE.MathUtils.lerp(0.26, 0.92, k),
        THREE.MathUtils.lerp(0.22, 0.26, k)
      );
    }
    return;
  }

  // SPECTRUM (Dyno Rainbow Heatmap - Default as requested by user)
  if (x < 0.2) {
    const k = x / 0.2;
    out.setRGB(
      THREE.MathUtils.lerp(0.08, 0.02, k),
      THREE.MathUtils.lerp(0.26, 0.82, k),
      THREE.MathUtils.lerp(0.96, 1.0, k)
    );
  } else if (x < 0.42) {
    const k = (x - 0.2) / 0.22;
    out.setRGB(
      THREE.MathUtils.lerp(0.02, 0.06, k),
      THREE.MathUtils.lerp(0.82, 0.96, k),
      THREE.MathUtils.lerp(1.0, 0.38, k)
    );
  } else if (x < 0.64) {
    const k = (x - 0.42) / 0.22;
    out.setRGB(
      THREE.MathUtils.lerp(0.06, 0.98, k),
      THREE.MathUtils.lerp(0.96, 0.9, k),
      THREE.MathUtils.lerp(0.38, 0.08, k)
    );
  } else if (x < 0.84) {
    const k = (x - 0.64) / 0.2;
    out.setRGB(
      THREE.MathUtils.lerp(0.98, 1.0, k),
      THREE.MathUtils.lerp(0.9, 0.36, k),
      THREE.MathUtils.lerp(0.08, 0.12, k)
    );
  } else {
    const k = (x - 0.84) / 0.16;
    out.setRGB(
      THREE.MathUtils.lerp(1.0, 1.0, k),
      THREE.MathUtils.lerp(0.36, 0.14, k),
      THREE.MathUtils.lerp(0.12, 0.48, k)
    );
  }
}

function findNearestBinIndex(bins: number[], value: number): number {
  if (bins.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(bins[0] - value);
  for (let i = 1; i < bins.length; i++) {
    const d = Math.abs(bins[i] - value);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function cloneMap(src: MapTableData): MapTableData {
  return {
    ...src,
    fuelTrimPct: src.fuelTrimPct.map((row) => [...row]),
    ignOffsetDeg: src.ignOffsetDeg.map((row) => [...row]),
    shiftIgnDeg: src.shiftIgnDeg?.map((row) => [...row]),
    shiftFuelPct: src.shiftFuelPct?.map((row) => [...row]),
  };
}

function estimateAfrFromTrim(trimPct: number): number {
  const base = 14.7;
  const afr = base / (1 + trimPct / 100);
  return Number(THREE.MathUtils.clamp(afr, 10.0, 18.0).toFixed(1));
}

function trimFromTargetAfr(targetAfr: number): number {
  const base = 14.7;
  const clamped = THREE.MathUtils.clamp(targetAfr, 10.0, 18.0);
  const trim = (base / clamped - 1) * 100;
  return Number(trim.toFixed(1));
}

function extractGridForMode(data: MapTableData, mode: GraphMetricMode): number[][] {
  if (mode === 'FUEL') return data.fuelTrimPct;
  if (mode === 'IGNITION') return data.ignOffsetDeg;
  if (mode === 'SHIFT_IGN') return data.shiftIgnDeg ?? data.ignOffsetDeg;
  if (mode === 'SHIFT_FUEL') return data.shiftFuelPct ?? data.fuelTrimPct;
  return data.fuelTrimPct.map((row) => row.map((v) => estimateAfrFromTrim(v)));
}

export const Tuning3DGraphSurface: React.FC<Tuning3DGraphSurfaceProps> = ({
  mapData,
  ecuCode,
  onUpdateMapData,
  liveTelemetry,
  revLimitRpm,
  fuelUnit = 'AFR',
  compact = false,
  onOpenRealFuelTable,
  onBackHome,
  tableGradient,
  onUpdateTableGradient,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [webglError, setWebglError] = useState(false);

  const surfaceMeshRef = useRef<THREE.Mesh | null>(null);
  const skirtMeshRef = useRef<THREE.Mesh | null>(null);
  const skirtWireframeRef = useRef<THREE.LineSegments | null>(null);
  const wireframeLinesRef = useRef<THREE.LineSegments | null>(null);
  const nodePinsRef = useRef<THREE.InstancedMesh | null>(null);
  const boundingCageGroupRef = useRef<THREE.Group | null>(null);
  const selectedQuadBoxRef = useRef<THREE.LineSegments | null>(null);

  const beaconGroupRef = useRef<THREE.Group | null>(null);
  const beaconBeamRef = useRef<THREE.Mesh | null>(null);
  const beaconHeadRef = useRef<THREE.Mesh | null>(null);
  const beaconRingRef = useRef<THREE.Mesh | null>(null);

  const liveCursorGroupRef = useRef<THREE.Group | null>(null);
  const liveCursorBeamRef = useRef<THREE.Mesh | null>(null);
  const liveCursorHeadRef = useRef<THREE.Mesh | null>(null);
  const liveCursorRingRef = useRef<THREE.Mesh | null>(null);
  const liveCursorUvRef = useRef<{ u: number; v: number }>({ u: 0, v: 0 });

  const [metricMode, setMetricMode] = useState<GraphMetricMode>('FUEL');
  const [gestureMode, setGestureMode] = useState<GestureMode>('PULL_VALUE');
  const [paletteId, setPaletteId] = useState<ColorPaletteId>('SPECTRUM');
  const [tunerTheme, setTunerTheme] = useState<TunerThemeId>('DARK');
  const [wireViewMode, setWireViewMode] = useState<WireViewMode>('SURFACE_WIRE');
  const [followRt, setFollowRt] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 2, c: 3 });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<'LAYER' | 'PALETTE' | 'PRESET' | null>(null);
  const [showEasyGuide, setShowEasyGuide] = useState<boolean>(false);
  const [show2DTablePanel, setShow2DTablePanel] = useState<boolean>(false);

  const [undoStack, setUndoStack] = useState<MapTableData[]>([]);
  const [redoStack, setRedoStack] = useState<MapTableData[]>([]);

  const [camAngles, setCamAngles] = useState<{ azDeg: number; polDeg: number; zoomStr: string }>({
    azDeg: 300,
    polDeg: 56,
    zoomStr: '0.70x',
  });

  const [rpmTicks2D, setRpmTicks2D] = useState<Array<{ label: string; x: number; y: number; visible: boolean }>>([]);
  const [tpsTicks2D, setTpsTicks2D] = useState<Array<{ label: string; x: number; y: number; visible: boolean }>>([]);
  const [zTicks2D, setZTicks2D] = useState<Array<{ label: string; x: number; y: number; visible: boolean }>>([]);
  const [hudTooltipPos, setHudTooltipPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [dragDeltaPreview, setDragDeltaPreview] = useState<number | null>(null);

  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;
  const liveTelemetryRef = useRef(liveTelemetry);
  liveTelemetryRef.current = liveTelemetry;
  const metricModeRef = useRef(metricMode);
  metricModeRef.current = metricMode;
  const gestureModeRef = useRef(gestureMode);
  gestureModeRef.current = gestureMode;
  const selectedCellRef = useRef(selectedCell);
  selectedCellRef.current = selectedCell;
  const tunerThemeRef = useRef(tunerTheme);
  tunerThemeRef.current = tunerTheme;

  const isShiftTable =
    (metricMode === 'SHIFT_IGN' || metricMode === 'SHIFT_FUEL') &&
    Boolean(mapData.shiftRpmBins?.length) &&
    Boolean(mapData.shiftGearLabels?.length);

  const activeXBins = useMemo(
    () => (isShiftTable && mapData.shiftRpmBins ? mapData.shiftRpmBins : mapData.rpmBins),
    [isShiftTable, mapData.shiftRpmBins, mapData.rpmBins]
  );

  const activeYLabels = useMemo(
    () =>
      isShiftTable && mapData.shiftGearLabels
        ? mapData.shiftGearLabels
        : mapData.tpsBins.map((t) => `${t}%`),
    [isShiftTable, mapData.shiftGearLabels, mapData.tpsBins]
  );

  const currentGrid = useMemo(() => extractGridForMode(mapData, metricMode), [metricMode, mapData]);
  const rows = Math.max(1, Math.min(activeYLabels.length, currentGrid.length));
  const cols = Math.max(1, Math.min(activeXBins.length, currentGrid[0]?.length ?? 1));

  const minMaxRange = useMemo(() => {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = currentGrid[r]?.[c] ?? 0;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      minVal = metricMode === 'IGNITION' || metricMode === 'SHIFT_IGN' ? 0 : -10;
      maxVal = metricMode === 'IGNITION' || metricMode === 'SHIFT_IGN' ? 35 : 20;
    }
    if (maxVal === minVal) maxVal = minVal + 1;
    return { minVal, maxVal, span: maxVal - minVal };
  }, [currentGrid, rows, cols, metricMode]);

  const minMaxRef = useRef(minMaxRange);
  minMaxRef.current = minMaxRange;
  const activeXBinsRef = useRef(activeXBins);
  activeXBinsRef.current = activeXBins;
  const activeYLabelsRef = useRef(activeYLabels);
  activeYLabelsRef.current = activeYLabels;

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2000);
  }, []);

  const pushToUndo = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-24), cloneMap(mapDataRef.current)]);
    setRedoStack([]);
  }, []);

  const handleUndo = () => {
    if (undoStack.length === 0) {
      notify('ไม่มีประวัติย้อนกลับ');
      return;
    }
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, cloneMap(mapData)]);
    onUpdateMapData(prev);
    notify('ย้อนกลับการแก้ไขแล้ว');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) {
      notify('ไม่มีประวัติทำซ้ำ');
      return;
    }
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, cloneMap(mapData)]);
    onUpdateMapData(next);
    notify('ทำซ้ำการแก้ไขแล้ว');
  };

  const clampVal = (val: number, mode: GraphMetricMode): number => {
    if (mode === 'FUEL' || mode === 'SHIFT_FUEL') return Number(Math.max(-30, Math.min(50, val)).toFixed(1));
    if (mode === 'IGNITION' || mode === 'SHIFT_IGN') return Number(Math.max(-15, Math.min(45, val)).toFixed(1));
    return Number(Math.max(9.5, Math.min(18.0, val)).toFixed(1));
  };

  const writeUpdatedGrid = useCallback(
    (nextGrid: number[][], mode: GraphMetricMode, sourceMap: MapTableData) => {
      if (mode === 'FUEL') {
        onUpdateMapData({ ...sourceMap, fuelTrimPct: nextGrid });
      } else if (mode === 'IGNITION') {
        onUpdateMapData({ ...sourceMap, ignOffsetDeg: nextGrid });
      } else if (mode === 'SHIFT_IGN') {
        onUpdateMapData({ ...sourceMap, shiftIgnDeg: nextGrid });
      } else if (mode === 'SHIFT_FUEL') {
        onUpdateMapData({ ...sourceMap, shiftFuelPct: nextGrid });
      } else {
        const converted = nextGrid.map((row) => row.map((afrVal) => trimFromTargetAfr(afrVal)));
        onUpdateMapData({ ...sourceMap, fuelTrimPct: converted });
      }
    },
    [onUpdateMapData]
  );

  const applyValueAtCell = useCallback(
    (targetR: number, targetC: number, nextVal: number, snapshot?: number[][]) => {
      const mode = metricModeRef.current;
      const curData = mapDataRef.current;
      const baseGrid = snapshot ?? extractGridForMode(curData, mode);
      const clamped = clampVal(nextVal, mode);
      const updated = baseGrid.map((row, r) =>
        row.map((val, c) => (r === targetR && c === targetC ? clamped : val))
      );
      writeUpdatedGrid(updated, mode, curData);
    },
    [writeUpdatedGrid]
  );

  const handleNudgeSelected = (amount: number) => {
    pushToUndo();
    const cur = currentGrid[safeR]?.[safeC] ?? 0;
    applyValueAtCell(safeR, safeC, cur + amount);
  };

  const handlePercentSelected = (pctDelta: number) => {
    pushToUndo();
    const cur = currentGrid[safeR]?.[safeC] ?? 0;
    const factor = 1 + pctDelta / 100;
    applyValueAtCell(safeR, safeC, Number((cur * factor).toFixed(1)));
  };

  const setCameraPreset = (preset: CameraPresetId) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    if (preset === 'TUNERPRO_ISO') {
      camera.position.set(2.8, 9.2, 14.2);
      controls.target.set(0.2, 1.8, 0);
    } else if (preset === 'TOP') {
      camera.position.set(0.01, 16.0, 0);
      controls.target.set(0, 1.8, 0);
    } else if (preset === 'SIDE_RPM') {
      camera.position.set(0, 4.0, 14.5);
      controls.target.set(0, 1.8, 0);
    } else {
      camera.position.set(15.0, 4.0, 0);
      controls.target.set(0, 1.8, 0);
    }
    controls.update();
  };

  const handleSmoothNearby = () => {
    pushToUndo();
    const src = currentGrid;
    const r = safeR;
    const c = safeC;
    let sum = 0;
    let cnt = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          sum += src[nr][nc];
          cnt++;
        }
      }
    }
    const smoothed = clampVal(sum / Math.max(1, cnt), metricMode);
    applyValueAtCell(r, c, smoothed);
    notify(`เกลี่ยจุดรอบข้าง (${selectedYLabel} × ${selectedRpm}) เรียบร้อย`);
  };

  const handleSmoothWholeMap = () => {
    pushToUndo();
    const src = currentGrid;
    const smoothed = src.map((row, r) =>
      row.map((_, c) => {
        let sum = 0;
        let cnt = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
              sum += src[nr][nc];
              cnt++;
            }
          }
        }
        return clampVal(sum / Math.max(1, cnt), metricMode);
      })
    );
    writeUpdatedGrid(smoothed, metricMode, mapData);
    notify('เกลี่ยพื้นผิวกราฟ 3D เรียบร้อย');
  };

  // Keyboard shortcut listener (Ctrl+Z, Ctrl+Y, ArrowUp/Down)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleNudgeSelected(e.shiftKey ? 1.0 : 0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNudgeSelected(e.shiftKey ? -1.0 : -0.1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Three.js Scene Setup (Replicating TunerPro RT v5.00 3D Bounding Cage & Exact 1:1 Mesh)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    const isClassic = tunerThemeRef.current === 'CLASSIC';
    scene.background = new THREE.Color(isClassic ? 0xf8fafc : 0x080c14);
    scene.fog = new THREE.FogExp2(isClassic ? 0xf8fafc : 0x080c14, 0.015);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 140);
    camera.position.set(2.8, 9.2, 14.2);
    cameraRef.current = camera;

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isClassic ? 1.05 : 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const onCtxLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onCtxRestored = () => setWebglError(false);
    renderer.domElement.addEventListener('webglcontextlost', onCtxLost);
    renderer.domElement.addEventListener('webglcontextrestored', onCtxRestored);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemiLight = new THREE.HemisphereLight(0xffffff, isClassic ? 0xcfd8dc : 0x070b14, isClassic ? 1.1 : 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, isClassic ? 1.4 : 1.6);
    keyLight.position.set(12, 18, 14);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, isClassic ? 0.6 : 0.8);
    fillLight.position.set(-14, 10, -10);
    scene.add(fillLight);

    // 1. TunerPro RT Bounding Cage Group
    const boundingCageGroup = new THREE.Group();
    scene.add(boundingCageGroup);
    boundingCageGroupRef.current = boundingCageGroup;

    // 2. 1:1 Surface Mesh (TunerPro RT Quad Grid)
    const segX = Math.max(1, cols - 1);
    const segZ = Math.max(1, rows - 1);
    const surfaceGeo = new THREE.PlaneGeometry(SURFACE_W, SURFACE_D, segX, segZ);
    surfaceGeo.rotateX(-Math.PI / 2);
    surfaceGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(surfaceGeo.attributes.position.count * 3), 3)
    );

    const surfaceMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.1,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
    });
    const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    scene.add(surfaceMesh);
    surfaceMeshRef.current = surfaceMesh;

    // 3. Drop Skirt Curtain Walls
    const skirtQuads = segX * 2 + segZ * 2;
    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(skirtQuads * 6 * 3), 3));
    skirtGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skirtQuads * 6 * 3), 3));
    const skirtMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.frustumCulled = false;
    scene.add(skirtMesh);
    skirtMeshRef.current = skirtMesh;

    // 4. Skirt Vertical Drop Lines
    const skirtLineCount = (cols + rows) * 2 * 2 * 3;
    const skirtWireGeo = new THREE.BufferGeometry();
    skirtWireGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(skirtLineCount), 3));
    const skirtWireMat = new THREE.LineBasicMaterial({
      color: isClassic ? 0x1e293b : 0x0f172a,
      transparent: true,
      opacity: 0.75,
    });
    const skirtWireMesh = new THREE.LineSegments(skirtWireGeo, skirtWireMat);
    scene.add(skirtWireMesh);
    skirtWireframeRef.current = skirtWireMesh;

    // 5. Crisp 1:1 Surface Quad Wireframe Lines (Signature TunerPro RT Grid with Vertex Colors)
    const lineVertTotal = (rows * (cols - 1) + cols * (rows - 1)) * 2;
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lineVertTotal * 3), 3));
    wireGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lineVertTotal * 3), 3));
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      polygonOffset: true,
      polygonOffsetFactor: -1.4,
      polygonOffsetUnits: -1.4,
    });
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    scene.add(wireLines);
    wireframeLinesRef.current = wireLines;

    // 6. Selected Quad Highlight Box (4 boundary line segments + floor projection)
    const quadBoxGeo = new THREE.BufferGeometry();
    quadBoxGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    const quadBoxMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      linewidth: 2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const quadBox = new THREE.LineSegments(quadBoxGeo, quadBoxMat);
    scene.add(quadBox);
    selectedQuadBoxRef.current = quadBox;

    // 7. Sleek Vertex Intersection Dots (subtle TunerPro RT node markers)
    const nodeGeo = new THREE.SphereGeometry(0.038, 8, 8);
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.2 });
    const nodeInst = new THREE.InstancedMesh(nodeGeo, nodeMat, rows * cols);
    nodeInst.frustumCulled = false;
    scene.add(nodeInst);
    nodePinsRef.current = nodeInst;

    // 8. 3D Target Pin / Beacon for Selected Cell
    const beaconGroup = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 10);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.85 });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beaconGroup.add(beamMesh);
    beaconBeamRef.current = beamMesh;

    const headGeo = new THREE.SphereGeometry(0.16, 14, 14);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    beaconGroup.add(headMesh);
    beaconHeadRef.current = headMesh;

    const ringGeo = new THREE.TorusGeometry(0.32, 0.035, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    beaconGroup.add(ringMesh);
    beaconRingRef.current = ringMesh;

    scene.add(beaconGroup);
    beaconGroupRef.current = beaconGroup;

    // 9. Real-Time Engine Tracer Bead (RT Tracking)
    const liveCursorGroup = new THREE.Group();
    liveCursorGroup.visible = false;
    const liveBeamGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 10);
    const liveBeamMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 });
    const liveBeamMesh = new THREE.Mesh(liveBeamGeo, liveBeamMat);
    liveCursorGroup.add(liveBeamMesh);
    liveCursorBeamRef.current = liveBeamMesh;

    const liveHeadGeo = new THREE.SphereGeometry(0.2, 14, 14);
    const liveHeadMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const liveHeadMesh = new THREE.Mesh(liveHeadGeo, liveHeadMat);
    liveCursorGroup.add(liveHeadMesh);
    liveCursorHeadRef.current = liveHeadMesh;

    const liveRingGeo = new THREE.TorusGeometry(0.42, 0.04, 10, 32);
    liveRingGeo.rotateX(Math.PI / 2);
    const liveRingMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 });
    const liveRingMesh = new THREE.Mesh(liveRingGeo, liveRingMat);
    liveCursorGroup.add(liveRingMesh);
    liveCursorRingRef.current = liveRingMesh;

    scene.add(liveCursorGroup);
    liveCursorGroupRef.current = liveCursorGroup;

    // 10. OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 6;
    controls.maxDistance = 28;
    controls.target.set(0.2, 1.8, 0);
    controls.enabled = gestureModeRef.current === 'ORBIT';
    controls.update();
    controlsRef.current = controls;

    // Raycaster for 1:1 Cell Picking
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();

    const pickCellAtPos = (clientX: number, clientY: number): { r: number; c: number } | null => {
      if (!surfaceMeshRef.current || !cameraRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, cameraRef.current);
      const hits = raycaster.intersectObject(surfaceMeshRef.current, false);
      if (hits.length === 0) return null;
      const pt = hits[0].point;
      const u = THREE.MathUtils.clamp((pt.x + SURFACE_W / 2) / SURFACE_W, 0, 1);
      const v = THREE.MathUtils.clamp((pt.z + SURFACE_D / 2) / SURFACE_D, 0, 1);
      const c = Math.min(cols - 1, Math.max(0, Math.round(u * (cols - 1))));
      const r = Math.min(rows - 1, Math.max(0, Math.round(v * (rows - 1))));
      return { r, c };
    };

    let activeDrag: {
      pointerId: number;
      r: number;
      c: number;
      startY: number;
      startValue: number;
      snapshot: number[][];
      hasMoved: boolean;
    } | null = null;

    const handlePointerDown = (e: PointerEvent) => {
      const mode = gestureModeRef.current;
      const hit = pickCellAtPos(e.clientX, e.clientY);
      if (hit) setSelectedCell(hit);

      if (mode === 'ORBIT') return;

      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      const targetR = hit ? hit.r : selectedCellRef.current.r;
      const targetC = hit ? hit.c : selectedCellRef.current.c;

      if (mode === 'SLIDE_PICK') {
        activeDrag = {
          pointerId: e.pointerId,
          r: targetR,
          c: targetC,
          startY: e.clientY,
          startValue: 0,
          snapshot: [],
          hasMoved: false,
        };
        return;
      }

      const curData = mapDataRef.current;
      const m = metricModeRef.current;
      const snap = extractGridForMode(curData, m).map((row) => [...row]);
      const startVal = snap[targetR]?.[targetC] ?? 0;

      activeDrag = {
        pointerId: e.pointerId,
        r: targetR,
        c: targetC,
        startY: e.clientY,
        startValue: startVal,
        snapshot: snap,
        hasMoved: false,
      };
      setDragDeltaPreview(0);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeDrag || activeDrag.pointerId !== e.pointerId) return;
      const mode = gestureModeRef.current;

      if (mode === 'SLIDE_PICK') {
        const hit = pickCellAtPos(e.clientX, e.clientY);
        if (hit && (hit.r !== selectedCellRef.current.r || hit.c !== selectedCellRef.current.c)) {
          setSelectedCell(hit);
        }
        return;
      }

      if (mode === 'PULL_VALUE') {
        const dy = activeDrag.startY - e.clientY;
        if (!activeDrag.hasMoved && Math.abs(dy) < 3) return;
        if (!activeDrag.hasMoved) {
          pushToUndo();
          activeDrag.hasMoved = true;
        }

        const stepFactor =
          metricModeRef.current === 'FUEL' || metricModeRef.current === 'SHIFT_FUEL'
            ? 0.08
            : metricModeRef.current === 'TARGET_AFR'
            ? -0.025
            : 0.05;
        const delta = Math.round(dy * stepFactor * 10) / 10;
        const nextVal = activeDrag.startValue + delta;
        setDragDeltaPreview(delta);
        applyValueAtCell(activeDrag.r, activeDrag.c, nextVal, activeDrag.snapshot);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (activeDrag && activeDrag.pointerId === e.pointerId) {
        activeDrag = null;
        setDragDeltaPreview(null);
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    dom.addEventListener('pointerup', handlePointerUp);
    dom.addEventListener('pointercancel', handlePointerUp);

    let animId = 0;
    let lastTime = performance.now();
    let angleThrottleTimer = 0;

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      if (controlsRef.current) {
        controlsRef.current.update();
      }

      if (controlsRef.current && cameraRef.current && now - angleThrottleTimer > 90) {
        angleThrottleTimer = now;
        const azRad = controlsRef.current.getAzimuthalAngle();
        const polRad = controlsRef.current.getPolarAngle();
        const degAz = Math.round(((azRad * 180 / Math.PI) % 360 + 360) % 360);
        const degPol = Math.round(polRad * 180 / Math.PI);
        const dist = cameraRef.current.position.distanceTo(controlsRef.current.target);
        const zoom = Math.max(0.2, Math.min(3.0, 15.0 / dist)).toFixed(2);
        setCamAngles({ azDeg: degAz, polDeg: degPol, zoomStr: `${zoom}x` });

        if (containerRef.current && containerRef.current.clientWidth > 0 && containerRef.current.clientHeight > 0) {
          const cw = containerRef.current.clientWidth;
          const ch = containerRef.current.clientHeight;

          const xBins = activeXBinsRef.current;
          const rpmTicks: Array<{ label: string; x: number; y: number; visible: boolean }> = [];
          for (let c = 0; c < Math.min(cols, xBins.length); c++) {
            const u = c / Math.max(1, cols - 1);
            const xW = (u - 0.5) * SURFACE_W;
            _projVec.set(xW, BASE_FLOOR_Y - 0.06, SURFACE_D / 2 + 0.35);
            _projVec.project(cameraRef.current);
            const px = (_projVec.x * 0.5 + 0.5) * cw;
            const py = (-_projVec.y * 0.5 + 0.5) * ch;
            const isVis = _projVec.z < 1 && px > 8 && px < cw - 8 && py > 8 && py < ch - 6;
            rpmTicks.push({ label: String(xBins[c]), x: px, y: py, visible: isVis });
          }
          setRpmTicks2D(rpmTicks);

          const yLabels = activeYLabelsRef.current;
          const tpsTicks: Array<{ label: string; x: number; y: number; visible: boolean }> = [];
          for (let r = 0; r < Math.min(rows, yLabels.length); r++) {
            const v = r / Math.max(1, rows - 1);
            const zW = (v - 0.5) * SURFACE_D;
            _projVec.set(-SURFACE_W / 2 - 0.38, BASE_FLOOR_Y - 0.06, zW);
            _projVec.project(cameraRef.current);
            const px = (_projVec.x * 0.5 + 0.5) * cw;
            const py = (-_projVec.y * 0.5 + 0.5) * ch;
            const isVis = _projVec.z < 1 && px > 8 && px < cw - 8 && py > 8 && py < ch - 6;
            tpsTicks.push({ label: yLabels[r], x: px, y: py, visible: isVis });
          }
          setTpsTicks2D(tpsTicks);

          const { minVal, maxVal } = minMaxRef.current;
          const stepVal = (maxVal - minVal) / 4;
          const zTicks: Array<{ label: string; x: number; y: number; visible: boolean }> = [];
          for (let i = 0; i <= 4; i++) {
            const val = minVal + stepVal * i;
            const norm = i / 4;
            const yW = BASE_FLOOR_Y + norm * HEIGHT_RANGE;
            _projVec.set(SURFACE_W / 2 + 0.22, yW, -SURFACE_D / 2 - 0.04);
            _projVec.project(cameraRef.current);
            const px = (_projVec.x * 0.5 + 0.5) * cw;
            const py = (-_projVec.y * 0.5 + 0.5) * ch;
            const isVis = _projVec.z < 1 && px > 8 && px < cw - 8 && py > 8 && py < ch - 6;
            zTicks.push({ label: val.toFixed(1), x: px, y: py, visible: isVis });
          }
          setZTicks2D(zTicks);
        }
      }

      // RT Live Tracer updates
      if (liveCursorGroupRef.current) {
        const telem = liveTelemetryRef.current;
        const isStarted = Boolean(telem && telem.rpm > 0);
        liveCursorGroupRef.current.visible = isStarted;
        if (isStarted && telem) {
          const xBins = activeXBinsRef.current;
          const tBins = mapDataRef.current.tpsBins;
          const minRpm = xBins[0] ?? 1200;
          const maxRpm = xBins[xBins.length - 1] ?? 10000;
          const minTps = tBins[0] ?? 0;
          const maxTps = tBins[tBins.length - 1] ?? 100;

          const targetU = THREE.MathUtils.clamp((telem.rpm - minRpm) / Math.max(1, maxRpm - minRpm), 0, 1);
          const targetV = THREE.MathUtils.clamp((telem.tpsPct - minTps) / Math.max(1, maxTps - minTps), 0, 1);

          liveCursorUvRef.current.u = THREE.MathUtils.lerp(liveCursorUvRef.current.u, targetU, Math.min(1, dt * 10));
          liveCursorUvRef.current.v = THREE.MathUtils.lerp(liveCursorUvRef.current.v, targetV, Math.min(1, dt * 10));

          const curC = Math.min(cols - 1, Math.max(0, Math.round(liveCursorUvRef.current.u * (cols - 1))));
          const curR = Math.min(rows - 1, Math.max(0, Math.round(liveCursorUvRef.current.v * (rows - 1))));
          const grid = extractGridForMode(mapDataRef.current, metricModeRef.current);
          const { minVal, span } = minMaxRef.current;
          const curVal = grid[curR]?.[curC] ?? 0;
          const normY = THREE.MathUtils.clamp((curVal - minVal) / span, 0, 1);
          const curY = BASE_FLOOR_Y + normY * HEIGHT_RANGE;

          liveCursorGroupRef.current.position.set(
            (liveCursorUvRef.current.u - 0.5) * SURFACE_W,
            0,
            (liveCursorUvRef.current.v - 0.5) * SURFACE_D
          );
          if (liveCursorHeadRef.current) liveCursorHeadRef.current.position.y = curY + 0.08;
          if (liveCursorRingRef.current) {
            liveCursorRingRef.current.position.y = curY + 0.08;
            liveCursorRingRef.current.rotation.z = -elapsed * 2.5;
          }
          if (liveCursorBeamRef.current) {
            const bH = curY + 0.9;
            liveCursorBeamRef.current.scale.set(1, bH, 1);
            liveCursorBeamRef.current.position.y = bH / 2;
          }
        }
      }

      if (beaconGroupRef.current && beaconRingRef.current && cameraRef.current) {
        beaconRingRef.current.rotation.z = elapsed * 1.8;
        if (beaconHeadRef.current && containerRef.current && containerRef.current.clientWidth > 0) {
          beaconHeadRef.current.getWorldPosition(_projVec);
          _projVec.y += 0.35;
          _projVec.project(cameraRef.current);
          const cw = containerRef.current.clientWidth;
          const ch = containerRef.current.clientHeight;
          const px = (_projVec.x * 0.5 + 0.5) * cw;
          const py = (-_projVec.y * 0.5 + 0.5) * ch;
          const isVis = _projVec.z < 1 && px > 12 && px < cw - 12 && py > 12 && py < ch - 12;
          setHudTooltipPos((prev) =>
            Math.abs(prev.x - px) > 1.5 || Math.abs(prev.y - py) > 1.5 || prev.visible !== isVis
              ? { x: px, y: py, visible: isVis }
              : prev
          );
        }
      }

      renderer.render(scene, camera);
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth || 800;
      const h = containerRef.current.clientHeight || 420;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animId);
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointercancel', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onCtxLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onCtxRestored);
      controls.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols, rows]);

  // Update theme colors on scene
  useEffect(() => {
    if (!sceneRef.current || !rendererRef.current) return;
    const isClassic = tunerTheme === 'CLASSIC';
    sceneRef.current.background = new THREE.Color(isClassic ? 0xf8fafc : 0x080c14);
    sceneRef.current.fog = new THREE.FogExp2(isClassic ? 0xf8fafc : 0x080c14, 0.015);
    rendererRef.current.toneMappingExposure = isClassic ? 1.05 : 1.25;
  }, [tunerTheme]);

  // Update Controls enabled flag
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = gestureMode === 'ORBIT';
    }
  }, [gestureMode]);

  // Follow RT tracking: automatically lock selected cell to live engine position
  useEffect(() => {
    if (!followRt || !liveTelemetry || liveTelemetry.rpm <= 0) return;
    const xBins = activeXBinsRef.current;
    const curC = findNearestBinIndex(xBins, liveTelemetry.rpm);
    const curR = isShiftTable
      ? Math.min(rows - 1, Math.max(0, Math.floor((liveTelemetry.tpsPct / 100) * rows)))
      : findNearestBinIndex(mapDataRef.current.tpsBins, liveTelemetry.tpsPct);
    setSelectedCell({ r: curR, c: curC });
  }, [followRt, liveTelemetry?.rpm, liveTelemetry?.tpsPct, isShiftTable, rows]);

  // Rebuild TunerPro RT 3-Wall Coordinate Box & Grid Cage (only when dimensions or theme change)
  useEffect(() => {
    const cageGroup = boundingCageGroupRef.current;
    if (!cageGroup) return;

    const disposeChildren = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const renderable = obj as THREE.Mesh | THREE.LineSegments;
        if (renderable.geometry) renderable.geometry.dispose();
        const mat = renderable.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      }
    };

    disposeChildren(cageGroup);
    const isClassic = tunerTheme === 'CLASSIC';
    const cageFloorY = BASE_FLOOR_Y;
    const cageTopY = BASE_FLOOR_Y + HEIGHT_RANGE + 0.35;
    const cageHeight = cageTopY - cageFloorY;
    const rearZ = -SURFACE_D / 2 - 0.04;
    const rightX = SURFACE_W / 2 + 0.04;
    const leftX = -SURFACE_W / 2 - 0.04;
    const frontZ = SURFACE_D / 2 + 0.04;

    // TunerPro RT 3-Plane Backdrop Panels (Floor, Rear X-Z Wall, Side Y-Z Wall)
    const backdropMat = new THREE.MeshBasicMaterial({
      color: isClassic ? 0xeef2f6 : 0x0b1322,
      transparent: true,
      opacity: isClassic ? 0.78 : 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const floorBackdropGeo = new THREE.PlaneGeometry(SURFACE_W + 0.08, SURFACE_D + 0.08);
    floorBackdropGeo.rotateX(-Math.PI / 2);
    const floorBackdrop = new THREE.Mesh(floorBackdropGeo, backdropMat);
    floorBackdrop.position.set(0, cageFloorY - 0.032, 0);
    cageGroup.add(floorBackdrop);

    const rearBackdropGeo = new THREE.PlaneGeometry(SURFACE_W + 0.08, cageHeight);
    const rearBackdrop = new THREE.Mesh(rearBackdropGeo, backdropMat.clone());
    rearBackdrop.position.set(0, cageFloorY + cageHeight / 2, rearZ - 0.015);
    cageGroup.add(rearBackdrop);

    const sideBackdropGeo = new THREE.PlaneGeometry(SURFACE_D + 0.08, cageHeight);
    sideBackdropGeo.rotateY(Math.PI / 2);
    const sideBackdrop = new THREE.Mesh(sideBackdropGeo, backdropMat.clone());
    sideBackdrop.position.set(rightX + 0.015, cageFloorY + cageHeight / 2, 0);
    cageGroup.add(sideBackdrop);

    // Major & Minor TunerPro RT Coordinate Grid Lines
    const minorGridMat = new THREE.LineBasicMaterial({
      color: isClassic ? 0xcbd5e1 : 0x1e293b,
      transparent: true,
      opacity: isClassic ? 0.75 : 0.72,
    });
    const majorGridMat = new THREE.LineBasicMaterial({
      color: isClassic ? 0x64748b : 0x475569,
      transparent: true,
      opacity: isClassic ? 0.88 : 0.82,
    });
    const frameLinesMat = new THREE.LineBasicMaterial({
      color: isClassic ? 0x1e293b : 0x94a3b8,
      transparent: true,
      opacity: 0.96,
    });
    const zAxisSpineMat = new THREE.LineBasicMaterial({
      color: isClassic ? 0x0284c7 : 0x38bdf8,
      transparent: true,
      opacity: 0.95,
    });

    const majorPoints: THREE.Vector3[] = [];
    const minorPoints: THREE.Vector3[] = [];

    // Z-Axis elevation horizontal lines (4 major + 4 half-step minor intervals)
    for (let i = 0; i <= 8; i++) {
      const yLvl = cageFloorY + (i / 8) * HEIGHT_RANGE;
      const target = i % 2 === 0 ? majorPoints : minorPoints;
      target.push(new THREE.Vector3(leftX, yLvl, rearZ), new THREE.Vector3(rightX, yLvl, rearZ));
      target.push(new THREE.Vector3(rightX, yLvl, rearZ), new THREE.Vector3(rightX, yLvl, frontZ));
      if (i % 2 === 0) {
        majorPoints.push(new THREE.Vector3(rightX, yLvl, rearZ), new THREE.Vector3(rightX + 0.24, yLvl, rearZ));
      }
    }

    // RPM Bin Columns (Rear wall verticals + Floor grid + Front tick notches)
    for (let c = 0; c < cols; c++) {
      const xLvl = (c / Math.max(1, cols - 1) - 0.5) * SURFACE_W;
      majorPoints.push(new THREE.Vector3(xLvl, cageFloorY, rearZ), new THREE.Vector3(xLvl, cageTopY, rearZ));
      majorPoints.push(new THREE.Vector3(xLvl, cageFloorY - 0.02, rearZ), new THREE.Vector3(xLvl, cageFloorY - 0.02, frontZ));
      majorPoints.push(new THREE.Vector3(xLvl, cageFloorY - 0.02, frontZ), new THREE.Vector3(xLvl, cageFloorY - 0.02, frontZ + 0.22));
    }

    // TPS / Load Bin Rows (Side wall verticals + Floor grid + Left tick notches)
    for (let r = 0; r < rows; r++) {
      const zLvl = (r / Math.max(1, rows - 1) - 0.5) * SURFACE_D;
      majorPoints.push(new THREE.Vector3(rightX, cageFloorY, zLvl), new THREE.Vector3(rightX, cageTopY, zLvl));
      majorPoints.push(new THREE.Vector3(leftX, cageFloorY - 0.02, zLvl), new THREE.Vector3(rightX, cageFloorY - 0.02, zLvl));
      majorPoints.push(new THREE.Vector3(leftX - 0.22, cageFloorY - 0.02, zLvl), new THREE.Vector3(leftX, cageFloorY - 0.02, zLvl));
    }

    if (minorPoints.length > 0) {
      cageGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(minorPoints), minorGridMat));
    }
    cageGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(majorPoints), majorGridMat));

    // Crisp Outer TunerPro RT Box Frame
    const framePoints: THREE.Vector3[] = [
      new THREE.Vector3(leftX, cageFloorY, rearZ), new THREE.Vector3(rightX, cageFloorY, rearZ),
      new THREE.Vector3(rightX, cageTopY, rearZ), new THREE.Vector3(leftX, cageTopY, rearZ),
      new THREE.Vector3(leftX, cageTopY, rearZ), new THREE.Vector3(leftX, cageFloorY, rearZ),
      new THREE.Vector3(rightX, cageTopY, rearZ), new THREE.Vector3(rightX, cageTopY, frontZ),
      new THREE.Vector3(rightX, cageFloorY, rearZ), new THREE.Vector3(rightX, cageFloorY, frontZ),
      new THREE.Vector3(rightX, cageFloorY, frontZ), new THREE.Vector3(rightX, cageTopY, frontZ),
      new THREE.Vector3(leftX, cageFloorY, frontZ), new THREE.Vector3(rightX, cageFloorY, frontZ),
      new THREE.Vector3(leftX, cageFloorY, rearZ), new THREE.Vector3(leftX, cageFloorY, frontZ),
    ];
    cageGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(framePoints), frameLinesMat));

    // Highlighted Z-Value Axis Spine
    const zSpinePoints: THREE.Vector3[] = [
      new THREE.Vector3(rightX, cageFloorY, rearZ),
      new THREE.Vector3(rightX, cageTopY, rearZ),
    ];
    cageGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(zSpinePoints), zAxisSpineMat));

    return () => disposeChildren(cageGroup);
  }, [rows, cols, tunerTheme]);

  // Update 1:1 Surface Mesh, Wireframes, Drop Skirts, and Selected Cell Highlight
  useEffect(() => {
    const surface = surfaceMeshRef.current;
    const wire = wireframeLinesRef.current;
    const skirt = skirtMeshRef.current;
    const skirtWire = skirtWireframeRef.current;
    const nodes = nodePinsRef.current;
    const beaconGroup = beaconGroupRef.current;
    const quadBox = selectedQuadBoxRef.current;
    if (!surface || !wire || !skirt || !skirtWire || !nodes || !beaconGroup) return;

    const { minVal, span } = minMaxRange;
    const grid = currentGrid;
    const isWireOnly = wireViewMode === 'WIREFRAME_ONLY';

    const surfaceMat = surface.material as THREE.MeshPhysicalMaterial;
    surfaceMat.opacity = isWireOnly ? 0.14 : 0.98;
    const skirtMat = skirt.material as THREE.MeshStandardMaterial;
    skirtMat.opacity = isWireOnly ? 0.24 : 0.94;
    const skirtWireMat = skirtWire.material as THREE.LineBasicMaterial;
    skirtWireMat.opacity = isWireOnly ? 0.85 : 0.72;
    skirtWireMat.color.setHex(isWireOnly ? (tunerTheme === 'CLASSIC' ? 0x0f172a : 0x64748b) : (tunerTheme === 'CLASSIC' ? 0x1e293b : 0x0f172a));


    // 2. Exact 1:1 Surface Positions & Vertex Colors
    const geo = surface.geometry as THREE.PlaneGeometry;
    const posAttr = geo.attributes.position;
    const colAttr = geo.attributes.color;

    for (let r = 0; r < rows; r++) {
      const v = r / Math.max(1, rows - 1);
      const z = (v - 0.5) * SURFACE_D;
      for (let c = 0; c < cols; c++) {
        const u = c / Math.max(1, cols - 1);
        const x = (u - 0.5) * SURFACE_W;
        const val = grid[r]?.[c] ?? 0;
        const normY = THREE.MathUtils.clamp((val - minVal) / span, 0, 1);
        const y = BASE_FLOOR_Y + normY * HEIGHT_RANGE;
        const vIdx = r * cols + c;

        posAttr.setXYZ(vIdx, x, y, z);
        applyPaletteColor(normY, paletteId, _tempColor, tableGradient);
        colAttr.setXYZ(vIdx, _tempColor.r, _tempColor.g, _tempColor.b);
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geo.computeVertexNormals();

    // 3. Drop Skirt Curtain Walls
    const sPos = skirt.geometry.attributes.position.array as Float32Array;
    const sCol = skirt.geometry.attributes.color.array as Float32Array;
    let spIdx = 0;
    let scIdx = 0;
    const floorBaseY = BASE_FLOOR_Y;

    const pushSkirtQuad = (
      x0: number, z0: number, r0Idx: number, c0Idx: number,
      x1: number, z1: number, r1Idx: number, c1Idx: number
    ) => {
      const val0 = grid[r0Idx]?.[c0Idx] ?? 0;
      const val1 = grid[r1Idx]?.[c1Idx] ?? 0;
      const n0 = THREE.MathUtils.clamp((val0 - minVal) / span, 0, 1);
      const n1 = THREE.MathUtils.clamp((val1 - minVal) / span, 0, 1);
      const y0 = BASE_FLOOR_Y + n0 * HEIGHT_RANGE;
      const y1 = BASE_FLOOR_Y + n1 * HEIGHT_RANGE;

      applyPaletteColor(n0, paletteId, _tempColor, tableGradient);
      const r0 = _tempColor.r; const g0 = _tempColor.g; const b0 = _tempColor.b;
      applyPaletteColor(n1, paletteId, _tempColor, tableGradient);
      const r1 = _tempColor.r; const g1 = _tempColor.g; const b1 = _tempColor.b;

      sPos[spIdx++] = x0; sPos[spIdx++] = y0; sPos[spIdx++] = z0;
      sCol[scIdx++] = r0; sCol[scIdx++] = g0; sCol[scIdx++] = b0;

      sPos[spIdx++] = x0; sPos[spIdx++] = floorBaseY; sPos[spIdx++] = z0;
      sCol[scIdx++] = r0 * 0.22; sCol[scIdx++] = g0 * 0.22; sCol[scIdx++] = b0 * 0.25;

      sPos[spIdx++] = x1; sPos[spIdx++] = y1; sPos[spIdx++] = z1;
      sCol[scIdx++] = r1; sCol[scIdx++] = g1; sCol[scIdx++] = b1;

      sPos[spIdx++] = x1; sPos[spIdx++] = y1; sPos[spIdx++] = z1;
      sCol[scIdx++] = r1; sCol[scIdx++] = g1; sCol[scIdx++] = b1;

      sPos[spIdx++] = x0; sPos[spIdx++] = floorBaseY; sPos[spIdx++] = z0;
      sCol[scIdx++] = r0 * 0.22; sCol[scIdx++] = g0 * 0.22; sCol[scIdx++] = b0 * 0.25;

      sPos[spIdx++] = x1; sPos[spIdx++] = floorBaseY; sPos[spIdx++] = z1;
      sCol[scIdx++] = r1 * 0.22; sCol[scIdx++] = g1 * 0.22; sCol[scIdx++] = b1 * 0.25;
    };

    // Front edge (r = rows - 1) & Rear edge (r = 0)
    for (let c = 0; c < cols - 1; c++) {
      const x0 = (c / Math.max(1, cols - 1) - 0.5) * SURFACE_W;
      const x1 = ((c + 1) / Math.max(1, cols - 1) - 0.5) * SURFACE_W;
      pushSkirtQuad(x0, SURFACE_D / 2, rows - 1, c, x1, SURFACE_D / 2, rows - 1, c + 1);
      pushSkirtQuad(x1, -SURFACE_D / 2, 0, c + 1, x0, -SURFACE_D / 2, 0, c);
    }
    // Left edge (c = 0) & Right edge (c = cols - 1)
    for (let r = 0; r < rows - 1; r++) {
      const z0 = (r / Math.max(1, rows - 1) - 0.5) * SURFACE_D;
      const z1 = ((r + 1) / Math.max(1, rows - 1) - 0.5) * SURFACE_D;
      pushSkirtQuad(-SURFACE_W / 2, z0, r, 0, -SURFACE_W / 2, z1, r + 1, 0);
      pushSkirtQuad(SURFACE_W / 2, z1, r + 1, cols - 1, SURFACE_W / 2, z0, r, cols - 1);
    }

    skirt.geometry.attributes.position.needsUpdate = true;
    skirt.geometry.attributes.color.needsUpdate = true;
    skirt.geometry.computeVertexNormals();

    // 4. Skirt Wireframe: Vertical Drop Lines at each boundary vertex
    const swArr = skirtWire.geometry.attributes.position.array as Float32Array;
    let swi = 0;
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const xW = (u - 0.5) * SURFACE_W;

      const valF = grid[rows - 1]?.[c] ?? 0;
      const yF = BASE_FLOOR_Y + THREE.MathUtils.clamp((valF - minVal) / span, 0, 1) * HEIGHT_RANGE;
      swArr[swi++] = xW; swArr[swi++] = yF; swArr[swi++] = SURFACE_D / 2;
      swArr[swi++] = xW; swArr[swi++] = BASE_FLOOR_Y; swArr[swi++] = SURFACE_D / 2;

      const valR = grid[0]?.[c] ?? 0;
      const yR = BASE_FLOOR_Y + THREE.MathUtils.clamp((valR - minVal) / span, 0, 1) * HEIGHT_RANGE;
      swArr[swi++] = xW; swArr[swi++] = yR; swArr[swi++] = -SURFACE_D / 2;
      swArr[swi++] = xW; swArr[swi++] = BASE_FLOOR_Y; swArr[swi++] = -SURFACE_D / 2;
    }
    for (let r = 0; r < rows; r++) {
      const v = r / Math.max(1, rows - 1);
      const zW = (v - 0.5) * SURFACE_D;

      const valL = grid[r]?.[0] ?? 0;
      const yL = BASE_FLOOR_Y + THREE.MathUtils.clamp((valL - minVal) / span, 0, 1) * HEIGHT_RANGE;
      swArr[swi++] = -SURFACE_W / 2; swArr[swi++] = yL; swArr[swi++] = zW;
      swArr[swi++] = -SURFACE_W / 2; swArr[swi++] = BASE_FLOOR_Y; swArr[swi++] = zW;

      const valR = grid[r]?.[cols - 1] ?? 0;
      const yR = BASE_FLOOR_Y + THREE.MathUtils.clamp((valR - minVal) / span, 0, 1) * HEIGHT_RANGE;
      swArr[swi++] = SURFACE_W / 2; swArr[swi++] = yR; swArr[swi++] = zW;
      swArr[swi++] = SURFACE_W / 2; swArr[swi++] = BASE_FLOOR_Y; swArr[swi++] = zW;
    }
    skirtWire.geometry.attributes.position.needsUpdate = true;

    // 5. Crisp 1:1 Surface Quad Wireframe Lines (Signature TunerPro RT Grid)
    const wArr = wire.geometry.attributes.position.array as Float32Array;
    const wCol = wire.geometry.attributes.color.array as Float32Array;
    let wi = 0;
    let wci = 0;

    const pushWireColor = (normVal: number) => {
      if (isWireOnly) {
        applyPaletteColor(normVal, paletteId, _tempColor, tableGradient);
        wCol[wci++] = _tempColor.r;
        wCol[wci++] = _tempColor.g;
        wCol[wci++] = _tempColor.b;
      } else {
        // High-contrast crisp TunerPro RT dark charcoal grid line over colored surface
        wCol[wci++] = 0.03;
        wCol[wci++] = 0.05;
        wCol[wci++] = 0.09;
      }
    };

    // Horizontal line segments along row r
    for (let r = 0; r < rows; r++) {
      const v = r / Math.max(1, rows - 1);
      const vz = (v - 0.5) * SURFACE_D;
      for (let c = 0; c < cols - 1; c++) {
        const u0 = c / Math.max(1, cols - 1);
        const u1 = (c + 1) / Math.max(1, cols - 1);
        const n0 = THREE.MathUtils.clamp(((grid[r]?.[c] ?? 0) - minVal) / span, 0, 1);
        const n1 = THREE.MathUtils.clamp(((grid[r]?.[c + 1] ?? 0) - minVal) / span, 0, 1);
        const y0 = BASE_FLOOR_Y + n0 * HEIGHT_RANGE + 0.018;
        const y1 = BASE_FLOOR_Y + n1 * HEIGHT_RANGE + 0.018;
        wArr[wi++] = (u0 - 0.5) * SURFACE_W; wArr[wi++] = y0; wArr[wi++] = vz;
        pushWireColor(n0);
        wArr[wi++] = (u1 - 0.5) * SURFACE_W; wArr[wi++] = y1; wArr[wi++] = vz;
        pushWireColor(n1);
      }
    }
    // Vertical line segments along col c
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const vx = (u - 0.5) * SURFACE_W;
      for (let r = 0; r < rows - 1; r++) {
        const v0 = r / Math.max(1, rows - 1);
        const v1 = (r + 1) / Math.max(1, rows - 1);
        const n0 = THREE.MathUtils.clamp(((grid[r]?.[c] ?? 0) - minVal) / span, 0, 1);
        const n1 = THREE.MathUtils.clamp(((grid[r + 1]?.[c] ?? 0) - minVal) / span, 0, 1);
        const y0 = BASE_FLOOR_Y + n0 * HEIGHT_RANGE + 0.018;
        const y1 = BASE_FLOOR_Y + n1 * HEIGHT_RANGE + 0.018;
        wArr[wi++] = vx; wArr[wi++] = y0; wArr[wi++] = (v0 - 0.5) * SURFACE_D;
        pushWireColor(n0);
        wArr[wi++] = vx; wArr[wi++] = y1; wArr[wi++] = (v1 - 0.5) * SURFACE_D;
        pushWireColor(n1);
      }
    }
    wire.geometry.attributes.position.needsUpdate = true;
    wire.geometry.attributes.color.needsUpdate = true;

    // 6. Selected Quad Highlight Box + Projected Floor Cell Frame
    if (quadBox) {
      const qArr = quadBox.geometry.attributes.position.array as Float32Array;
      const selR = Math.min(selectedCell.r, rows - 1);
      const selC = Math.min(selectedCell.c, cols - 1);
      const nextR = Math.min(rows - 1, selR + 1);
      const nextC = Math.min(cols - 1, selC + 1);

      const x0 = (selC / Math.max(1, cols - 1) - 0.5) * SURFACE_W;
      const x1 = (nextC / Math.max(1, cols - 1) - 0.5) * SURFACE_W;
      const z0 = (selR / Math.max(1, rows - 1) - 0.5) * SURFACE_D;
      const z1 = (nextR / Math.max(1, rows - 1) - 0.5) * SURFACE_D;

      const y00 = BASE_FLOOR_Y + THREE.MathUtils.clamp(((grid[selR]?.[selC] ?? 0) - minVal) / span, 0, 1) * HEIGHT_RANGE + 0.028;
      const y10 = BASE_FLOOR_Y + THREE.MathUtils.clamp(((grid[selR]?.[nextC] ?? 0) - minVal) / span, 0, 1) * HEIGHT_RANGE + 0.028;
      const y11 = BASE_FLOOR_Y + THREE.MathUtils.clamp(((grid[nextR]?.[nextC] ?? 0) - minVal) / span, 0, 1) * HEIGHT_RANGE + 0.028;
      const y01 = BASE_FLOOR_Y + THREE.MathUtils.clamp(((grid[nextR]?.[selC] ?? 0) - minVal) / span, 0, 1) * HEIGHT_RANGE + 0.028;

      let qi = 0;
      // Surface quad border
      qArr[qi++] = x0; qArr[qi++] = y00; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = y10; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = y10; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = y11; qArr[qi++] = z1;
      qArr[qi++] = x1; qArr[qi++] = y11; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = y01; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = y01; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = y00; qArr[qi++] = z0;

      // Floor projection quad (shows exact TunerPro RT floor cell under selected point)
      const fy = BASE_FLOOR_Y - 0.012;
      qArr[qi++] = x0; qArr[qi++] = fy; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = fy; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = fy; qArr[qi++] = z0;
      qArr[qi++] = x1; qArr[qi++] = fy; qArr[qi++] = z1;
      qArr[qi++] = x1; qArr[qi++] = fy; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = fy; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = fy; qArr[qi++] = z1;
      qArr[qi++] = x0; qArr[qi++] = fy; qArr[qi++] = z0;

      quadBox.geometry.attributes.position.needsUpdate = true;
    }

    // 7. Sleek Vertex Intersection Markers
    let ni = 0;
    const selR = Math.min(selectedCell.r, rows - 1);
    const selC = Math.min(selectedCell.c, cols - 1);

    for (let r = 0; r < rows; r++) {
      const v = r / Math.max(1, rows - 1);
      const z = (v - 0.5) * SURFACE_D;
      for (let c = 0; c < cols; c++) {
        const u = c / Math.max(1, cols - 1);
        const x = (u - 0.5) * SURFACE_W;
        const val = grid[r]?.[c] ?? 0;
        const normY = THREE.MathUtils.clamp((val - minVal) / span, 0, 1);
        const y = BASE_FLOOR_Y + normY * HEIGHT_RANGE + 0.02;

        const isSel = r === selR && c === selC;
        const scale = isSel ? 0.001 : 0.72;
        _tempPos.set(x, y, z);
        _tempQuat.identity();
        _tempScale.set(scale, scale, scale);
        _tempMatrix.compose(_tempPos, _tempQuat, _tempScale);
        nodes.setMatrixAt(ni, _tempMatrix);

        applyPaletteColor(normY, paletteId, _tempColor, tableGradient);
        nodes.setColorAt(ni, _tempColor);
        ni++;
      }
    }
    nodes.instanceMatrix.needsUpdate = true;
    if (nodes.instanceColor) nodes.instanceColor.needsUpdate = true;

    // 8. 3D Target Pin / Beacon for Selected Cell
    const selU = selC / Math.max(1, cols - 1);
    const selV = selR / Math.max(1, rows - 1);
    const selVal = grid[selR]?.[selC] ?? 0;
    const selNormY = THREE.MathUtils.clamp((selVal - minVal) / span, 0, 1);
    const selY = BASE_FLOOR_Y + selNormY * HEIGHT_RANGE;

    beaconGroup.position.set((selU - 0.5) * SURFACE_W, 0, (selV - 0.5) * SURFACE_D);
    if (beaconHeadRef.current) beaconHeadRef.current.position.y = selY + 0.05;
    if (beaconRingRef.current) beaconRingRef.current.position.y = selY + 0.05;
    if (beaconBeamRef.current) {
      const bH = selY + 0.5;
      beaconBeamRef.current.scale.set(1, bH, 1);
      beaconBeamRef.current.position.y = bH / 2;
    }
  }, [currentGrid, rows, cols, minMaxRange, paletteId, selectedCell, tableGradient, tunerTheme, wireViewMode]);

  const safeR = Math.min(selectedCell.r, rows - 1);
  const safeC = Math.min(selectedCell.c, cols - 1);
  const selectedVal = currentGrid[safeR]?.[safeC] ?? 0;
  const selectedYLabel = activeYLabels[safeR] ?? '0%';
  const selectedRpm = activeXBins[safeC] ?? 0;

  const isEngineStarted = Boolean(liveTelemetry && liveTelemetry.rpm > 0);
  const liveR =
    isEngineStarted && liveTelemetry && !isShiftTable
      ? findNearestBinIndex(mapData.tpsBins, liveTelemetry.tpsPct)
      : isEngineStarted && liveTelemetry && isShiftTable
      ? Math.min(rows - 1, Math.max(0, Math.floor((liveTelemetry.tpsPct / 100) * rows)))
      : -1;
  const liveC = isEngineStarted && liveTelemetry ? findNearestBinIndex(activeXBins, liveTelemetry.rpm) : -1;

  const activeTableName =
    metricMode === 'FUEL'
      ? 'ตารางน้ำมัน (Fuel Trim %)'
      : metricMode === 'IGNITION'
      ? 'ตารางไฟจุดระเบิด (°BTDC)'
      : metricMode === 'TARGET_AFR'
      ? 'ตารางเป้าหมาย AFR'
      : metricMode === 'SHIFT_IGN'
      ? 'ตารางไฟตัดเกียร์ (Shift Ign)'
      : 'ตารางน้ำมันตัดเกียร์ (Shift Fuel)';

  const isClassicTheme = tunerTheme === 'CLASSIC';

  return (
    <div
      className={`space-y-2.5 ${
        isFullscreen
          ? 'fixed inset-0 z-50 p-2 sm:p-4 overflow-y-auto ' + (isClassicTheme ? 'bg-[#f1f5f9]' : 'bg-[#060a12]')
          : ''
      }`}
    >
      {toastMsg && (
        <div className="fixed top-4 right-4 z-50 rounded-xl border border-emerald-500/40 bg-[#081812] px-4 py-2.5 text-xs font-bold text-emerald-200 shadow-xl flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {showEasyGuide && (
        <div className={`rounded-2xl border p-3 sm:p-4 text-xs space-y-2 shadow-sm ${
          isClassicTheme ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-emerald-500/30 bg-[#061410] text-emerald-200'
        }`}>
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>คู่มือหน้าจูนแบบเข้าใจง่าย (Easy Tuning Guide)</span>
            </span>
            <button
              type="button"
              onClick={() => setShowEasyGuide(false)}
              className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
            >
              ซ่อนคู่มือ
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] opacity-95">
            <div className="rounded-xl border border-emerald-500/20 p-2.5 bg-emerald-950/25">
              <strong>1. แก้ไขเลขในตาราง 2D:</strong> คลิกช่องตัวเลขด้านล่างแล้วพิมพ์เปลี่ยนค่าได้ทันที หรือใช้ปุ่ม + / - ปรับละเอียด
            </div>
            <div className="rounded-xl border border-emerald-500/20 p-2.5 bg-emerald-950/25">
              <strong>2. ดึงกราฟ 3D:</strong> คลิกและลากเม้าส์บนยอดกราฟ 3D เพื่อดึงค่าขึ้น-ลงได้อย่างรวดเร็วและเห็นภาพทันที
            </div>
            <div className="rounded-xl border border-emerald-500/20 p-2.5 bg-emerald-950/25">
              <strong>3. ล็อกตามเครื่อง (RT):</strong> กดปุ่ม "ล็อกตามเครื่อง" เพื่อให้เคอร์เซอร์วิ่งตามรอบเครื่องและคันเร่งจริง
            </div>
          </div>
        </div>
      )}

      {/* 1. Header Toolbar — TunerPro RT Style */}
      <div
        className={`rounded-2xl border p-2.5 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm ${
          isClassicTheme
            ? 'border-slate-300 bg-white text-slate-800'
            : 'border-slate-800 bg-[#090d16] text-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isClassicTheme
                  ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : 'border-slate-700 bg-[#0e1624] hover:bg-[#162338] text-white'
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>หน้าหลัก</span>
            </button>
          )}

          {/* Table Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((prev) => (prev === 'LAYER' ? null : 'LAYER'))}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-200 flex items-center gap-1.5 transition-colors"
            >
              <Grid className="h-3.5 w-3.5 text-emerald-500" />
              <span>{activeTableName}</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {openDropdown === 'LAYER' && (
              <div
                className={`absolute left-0 mt-1.5 w-60 rounded-xl border p-1.5 text-xs shadow-2xl z-40 space-y-1 ${
                  isClassicTheme ? 'border-slate-300 bg-white text-slate-800' : 'border-slate-700 bg-[#0c1322] text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMetricMode('FUEL');
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 ${
                    metricMode === 'FUEL' ? 'bg-emerald-500/25 text-emerald-600 dark:text-emerald-200 font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5 text-cyan-500" />
                  <span>ตารางน้ำมัน (Fuel Trim %)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetricMode('IGNITION');
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 ${
                    metricMode === 'IGNITION' ? 'bg-emerald-500/25 text-emerald-600 dark:text-emerald-200 font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Gauge className="h-3.5 w-3.5 text-amber-500" />
                  <span>ตารางไฟจุดระเบิด (°BTDC)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetricMode('TARGET_AFR');
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 ${
                    metricMode === 'TARGET_AFR' ? 'bg-emerald-500/25 text-emerald-600 dark:text-emerald-200 font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5 text-emerald-500" />
                  <span>ตารางเป้าหมาย AFR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetricMode('SHIFT_IGN');
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 ${
                    metricMode === 'SHIFT_IGN' ? 'bg-emerald-500/25 text-emerald-600 dark:text-emerald-200 font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-violet-500" />
                  <span>ตารางไฟตัดเกียร์ (Shift Ign)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetricMode('SHIFT_FUEL');
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 ${
                    metricMode === 'SHIFT_FUEL' ? 'bg-emerald-500/25 text-emerald-600 dark:text-emerald-200 font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 text-pink-500" />
                  <span>ตารางน้ำมันตัดเกียร์ (Shift Fuel)</span>
                </button>
              </div>
            )}
          </div>

          {/* Camera View Presets */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((prev) => (prev === 'PRESET' ? null : 'PRESET'))}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                isClassicTheme
                  ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : 'border-slate-700 bg-[#0e1624] hover:bg-[#162338] text-slate-200'
              }`}
              title="เปลี่ยนมุมมอง 3D"
            >
              <Compass className="h-3.5 w-3.5 text-sky-500" />
              <span>มุมมอง 3D</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {openDropdown === 'PRESET' && (
              <div
                className={`absolute left-0 mt-1.5 w-48 rounded-xl border p-1 text-xs shadow-xl z-40 space-y-0.5 ${
                  isClassicTheme ? 'border-slate-300 bg-white text-slate-800' : 'border-slate-700 bg-[#0c1322] text-slate-200'
                }`}
              >
                {[
                  { id: 'TUNERPRO_ISO', label: 'TunerPro ISO (300°/56°)' },
                  { id: 'SIDE_RPM', label: 'หน้าตรงแกน RPM (Front)' },
                  { id: 'SIDE_TPS', label: 'ด้านข้างแกน TPS (Side)' },
                  { id: 'TOP', label: 'มุมบนระนาบ 2D (Top-Down)' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCameraPreset(item.id as CameraPresetId);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors ${
                      isClassicTheme ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Gesture Modes & Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Interactive Gesture Switcher */}
          <div
            className={`inline-flex items-center rounded-xl border p-0.5 text-xs ${
              isClassicTheme ? 'border-slate-300 bg-slate-100' : 'border-slate-700 bg-[#070b14]'
            }`}
          >
            <button
              type="button"
              onClick={() => setGestureMode('PULL_VALUE')}
              className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                gestureMode === 'PULL_VALUE'
                  ? 'bg-emerald-500/25 text-emerald-700 dark:text-emerald-200 border border-emerald-400/40'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white border border-transparent'
              }`}
            >
              ↕ ดึงค่า 3D
            </button>
            <button
              type="button"
              onClick={() => setGestureMode('ORBIT')}
              className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                gestureMode === 'ORBIT'
                  ? 'bg-violet-500/30 text-violet-700 dark:text-violet-200 border border-violet-400/40'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white border border-transparent'
              }`}
            >
              🖐 หมุน 3D
            </button>
            <button
              type="button"
              onClick={() => setGestureMode('SLIDE_PICK')}
              className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                gestureMode === 'SLIDE_PICK'
                  ? 'bg-cyan-500/25 text-cyan-700 dark:text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white border border-transparent'
              }`}
            >
              🎯 เลือกจุด
            </button>
          </div>

          {/* Smooth whole graph */}
          <button
            type="button"
            onClick={handleSmoothWholeMap}
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1 transition-colors ${
              isClassicTheme
                ? 'border-cyan-400 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
                : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>เกลี่ยเรียบ</span>
          </button>

          {/* Undo / Redo */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className={`rounded-xl border p-1.5 transition-colors ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            } ${undoStack.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
            title="ย้อนกลับ (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className={`rounded-xl border p-1.5 transition-colors ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            } ${redoStack.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
            title="ทำซ้ำ (Ctrl+Y)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {/* Palette Selector — สีของเรา */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((prev) => (prev === 'PALETTE' ? null : 'PALETTE'))}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isClassicTheme
                  ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
              }`}
            >
              <Palette className="h-3.5 w-3.5 text-amber-500" />
              <span>สีของเรา</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {openDropdown === 'PALETTE' && (
              <div
                className={`absolute right-0 mt-1.5 w-64 rounded-xl border p-2.5 text-xs shadow-2xl z-40 space-y-2 ${
                  isClassicTheme ? 'border-slate-300 bg-white text-slate-800' : 'border-slate-700 bg-[#0c1322] text-slate-200'
                }`}
              >
                <span className="block text-[11px] font-bold">เลือกโทนสีกราฟ &amp; ตาราง:</span>
                <div className="space-y-1">
                  {[
                    { id: 'SPECTRUM', label: 'รุ้ง Dyno Rainbow (ค่าเริ่มต้น)', swatch: 'linear-gradient(to right, #0052d4, #00d2ff, #10b981, #facc15, #f97316, #ef4444)' },
                    { id: 'TUNERPRO_GREEN', label: 'เขียว-ฟ้า (TunerPro RT ตามแบบรูป)', swatch: 'linear-gradient(to right, #045278, #0e889a, #48c432, #98e82a)' },
                    {
                      id: 'CUSTOM',
                      label: 'สีตารางที่เราตั้ง (Custom)',
                      swatch: `linear-gradient(to right, ${tableGradient?.richColor || '#2563eb'}, ${tableGradient?.idealColor || '#10b981'}, ${tableGradient?.leanColor || '#ef4444'})`,
                    },
                    { id: 'CYBER', label: 'ไซเบอร์ นีออน', swatch: 'linear-gradient(to right, #00d2ff, #7928ca, #ff0080, #ff8a00)' },
                    { id: 'EMERALD', label: 'เรซซิ่ง เรซ', swatch: 'linear-gradient(to right, #0052d4, #10b981, #f59e0b)' },
                    { id: 'MAGMA', label: 'แมกม่า เปลวไฟ', swatch: 'linear-gradient(to right, #3b0764, #9333ea, #f97316, #facc15)' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPaletteId(p.id as ColorPaletteId);
                        if (p.id !== 'CUSTOM') setOpenDropdown(null);
                      }}
                      className={`w-full text-left p-1.5 rounded-lg border transition-all ${
                        paletteId === p.id
                          ? 'border-emerald-400 bg-emerald-500/20 font-bold'
                          : isClassicTheme
                          ? 'border-slate-200 bg-slate-50 hover:border-slate-400'
                          : 'border-slate-800 bg-[#070b14] hover:border-slate-600'
                      }`}
                    >
                      <div className="h-2 rounded-full mb-1" style={{ background: p.swatch }} />
                      <span className="text-[11px]">{p.label}</span>
                    </button>
                  ))}
                </div>

                {paletteId === 'CUSTOM' && onUpdateTableGradient && tableGradient && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-2 grid grid-cols-3 gap-1.5 text-[10px] text-slate-500">
                    <label className="flex flex-col items-center gap-1">
                      <span>ค่าต่ำ</span>
                      <input
                        type="color"
                        value={tableGradient.richColor}
                        onChange={(e) => onUpdateTableGradient({ ...tableGradient, richColor: e.target.value })}
                        className="h-6 w-full rounded cursor-pointer bg-transparent"
                      />
                    </label>
                    <label className="flex flex-col items-center gap-1">
                      <span>ค่ากลาง</span>
                      <input
                        type="color"
                        value={tableGradient.idealColor}
                        onChange={(e) => onUpdateTableGradient({ ...tableGradient, idealColor: e.target.value })}
                        className="h-6 w-full rounded cursor-pointer bg-transparent"
                      />
                    </label>
                    <label className="flex flex-col items-center gap-1">
                      <span>ค่าสูง</span>
                      <input
                        type="color"
                        value={tableGradient.leanColor}
                        onChange={(e) => onUpdateTableGradient({ ...tableGradient, leanColor: e.target.value })}
                        className="h-6 w-full rounded cursor-pointer bg-transparent"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Wireframe / Surface Cage Toggle (TunerPro RT Table Structure) */}
          <button
            type="button"
            onClick={() =>
              setWireViewMode((m) => (m === 'SURFACE_WIRE' ? 'WIREFRAME_ONLY' : 'SURFACE_WIRE'))
            }
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors ${
              wireViewMode === 'WIREFRAME_ONLY'
                ? 'border-sky-400 bg-sky-500/25 text-sky-700 dark:text-sky-200'
                : isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            }`}
            title="สลับดูโครงตาราง TunerPro RT ล้วน / พื้นผิวสี+โครงตาราง"
          >
            <Box className="h-3.5 w-3.5 text-sky-400" />
            <span>{wireViewMode === 'WIREFRAME_ONLY' ? 'โครงตาราง RT' : 'พื้นผิว+โครง'}</span>
          </button>

          {/* Theme Switcher: TunerPro Classic vs Dark */}
          <button
            type="button"
            onClick={() => setTunerTheme((t) => (t === 'CLASSIC' ? 'DARK' : 'CLASSIC'))}
            className={`rounded-xl border p-1.5 transition-colors ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            }`}
            title={isClassicTheme ? 'เปลี่ยนเป็นธีมมืด (Dark Racing)' : 'เปลี่ยนเป็นธีม TunerPro Classic (สว่าง)'}
          >
            {isClassicTheme ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5 text-amber-400" />}
          </button>

          {/* Easy Guide Toggle (Folded inside 3D Toolbar) */}
          <button
            type="button"
            onClick={() => setShowEasyGuide((v) => !v)}
            className={`rounded-xl border px-2 py-1.5 text-xs font-semibold flex items-center gap-1 transition-colors ${
              showEasyGuide
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                : isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-300'
            }`}
            title="พับ / กาง คู่มือวิธีจูน 3D"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>คู่มือ</span>
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className={`rounded-xl border p-1.5 transition-colors ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            }`}
            title="ขยายเต็มจอ / ย่อ"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* 2. 3D Viewport — 1:1 TunerPro RT Cage & Mesh */}
      <div
        className={`relative rounded-2xl border overflow-hidden shadow-2xl transition-colors ${
          isClassicTheme ? 'border-slate-300 bg-[#f8fafc]' : 'border-slate-800 bg-[#080c14]'
        }`}
      >
        {/* Top Title Banner — Replicated from TunerPro RT v5.00 */}
        <div className="absolute top-2.5 left-0 right-0 z-20 pointer-events-none text-center select-none space-y-0.5">
          <p
            className={`font-mono-num text-[10px] tracking-wide font-semibold ${
              isClassicTheme ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            TunerPro RT • ECU {ecuCode}
          </p>
          <h2
            className={`font-display text-sm sm:text-base font-bold ${
              isClassicTheme ? 'text-slate-900' : 'text-white'
            }`}
          >
            {activeTableName} • 3D SURFACE
          </h2>
        </div>

        {/* Camera Info */}
        <div
          className={`absolute top-3 right-4 z-20 pointer-events-none select-none font-mono-num text-[11px] ${
            isClassicTheme ? 'text-slate-500' : 'text-slate-400'
          }`}
        >
          หมุน {camAngles.azDeg}° / {camAngles.polDeg}° · {camAngles.zoomStr}
        </div>

        {/* 2D Projected RPM Ticks (Front Axis) */}
        {rpmTicks2D.map((t, idx) =>
          t.visible ? (
            <div
              key={`rpm-tick-${idx}`}
              style={{ left: `${t.x}px`, top: `${t.y}px`, transform: 'translate(-50%, 0)' }}
              className={`absolute z-10 pointer-events-none select-none font-mono-num text-[10px] sm:text-[11px] font-bold ${
                isClassicTheme
                  ? 'text-slate-800 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]'
                  : 'text-slate-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]'
              }`}
            >
              {t.label}
            </div>
          ) : null
        )}

        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 pointer-events-none select-none font-mono-num text-xs font-bold text-emerald-500 tracking-wider">
          RPM (รอบเครื่อง)
        </div>

        {/* 2D Projected TPS Ticks (Depth Axis) */}
        {tpsTicks2D.map((t, idx) =>
          t.visible ? (
            <div
              key={`tps-tick-${idx}`}
              style={{ left: `${t.x}px`, top: `${t.y}px`, transform: 'translate(-100%, -50%)' }}
              className={`absolute z-10 pointer-events-none pr-1 select-none font-mono-num text-[10px] sm:text-[11px] font-bold ${
                isClassicTheme
                  ? 'text-cyan-800 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]'
                  : 'text-cyan-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]'
              }`}
            >
              {t.label}
            </div>
          ) : null
        )}

        {/* 2D Projected Z Ticks (Height / Value Axis) */}
        {zTicks2D.map((t, idx) =>
          t.visible ? (
            <div
              key={`z-tick-${idx}`}
              style={{ left: `${t.x}px`, top: `${t.y}px`, transform: 'translate(0, -50%)' }}
              className={`absolute z-10 pointer-events-none pl-1.5 select-none font-mono-num text-[10px] sm:text-[11px] font-bold ${
                isClassicTheme
                  ? 'text-sky-800 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]'
                  : 'text-sky-400 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]'
              }`}
            >
              {t.label}
            </div>
          ) : null
        )}

        {/* Floating Tooltip during Drag Pull */}
        {hudTooltipPos.visible && dragDeltaPreview !== null && (
          <div
            style={{
              left: `${hudTooltipPos.x}px`,
              top: `${Math.max(48, hudTooltipPos.y - 14)}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className="absolute z-30 pointer-events-none px-3 py-1.5 rounded-xl border border-emerald-500/50 bg-[#081812]/95 text-xs font-mono-num whitespace-nowrap shadow-2xl"
          >
            <div className="text-center font-bold text-base text-white">
              {selectedVal.toFixed(1)}
              {dragDeltaPreview !== 0 && (
                <span className={`ml-1.5 text-xs ${dragDeltaPreview > 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                  ({dragDeltaPreview > 0 ? `+${dragDeltaPreview.toFixed(1)}` : dragDeltaPreview.toFixed(1)})
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-300 text-center">
              {selectedYLabel} × {selectedRpm} RPM
            </div>
          </div>
        )}

        {webglError ? (
          <div className="h-[320px] flex items-center justify-center text-xs text-slate-400 p-4">
            ไม่สามารถเปิดกราฟ 3D บนเบราว์เซอร์นี้ได้ — สามารถปรับค่าในตารางด้านล่างได้ตามปกติ
          </div>
        ) : (
          <div
            ref={containerRef}
            style={{ touchAction: 'none', outline: 'none' }}
            className={`w-full outline-none focus:outline-none select-none ${
              isFullscreen ? 'h-[500px] sm:h-[620px]' : compact ? 'h-[340px] sm:h-[400px]' : 'h-[380px] sm:h-[480px]'
            } ${
              gestureMode === 'PULL_VALUE'
                ? 'cursor-ns-resize'
                : gestureMode === 'SLIDE_PICK'
                ? 'cursor-crosshair'
                : 'cursor-grab active:cursor-grabbing'
            }`}
          />
        )}
      </div>

      {/* 3. Quick Value Adjustment Bar (บวกลบปรับค่าด่วน) */}
      <div
        className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm ${
          isClassicTheme
            ? 'border-slate-300 bg-white text-slate-800'
            : 'border-slate-800 bg-[#090d16] text-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 font-mono-num">
          <span className={isClassicTheme ? 'text-slate-600' : 'text-slate-300'}>
            จุดที่เลือก:{' '}
            <strong className={isClassicTheme ? 'text-cyan-700' : 'text-cyan-300'}>{selectedYLabel}</strong>
            <span className="mx-1 text-slate-400">×</span>
            <strong className={isClassicTheme ? 'text-emerald-700' : 'text-emerald-300'}>
              {selectedRpm.toLocaleString()} RPM
            </strong>
          </span>
          <span className="text-slate-400">|</span>
          <strong className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {metricMode === 'FUEL' || metricMode === 'SHIFT_FUEL'
              ? `${selectedVal >= 0 ? '+' : ''}${selectedVal.toFixed(1)}%`
              : metricMode === 'TARGET_AFR'
              ? `AFR ${selectedVal.toFixed(1)}`
              : `${selectedVal.toFixed(1)}°`}
          </strong>
          {metricMode === 'FUEL' && (
            <span className="text-[11px] text-slate-500">
              (เป้า{' '}
              {fuelUnit === 'LAMBDA'
                ? `${(estimateAfrFromTrim(selectedVal) / 14.7).toFixed(2)}λ`
                : `AFR ${estimateAfrFromTrim(selectedVal)}`}
              )
            </span>
          )}
        </div>

        {/* Nudge Buttons (-2, -1, -0.5, -0.1, +0.1, +0.5, +1, +2) */}
        <div className="flex flex-wrap items-center gap-1 font-mono-num">
          <button
            type="button"
            onClick={() => handleNudgeSelected(-2)}
            className="rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-2 py-1 font-bold text-red-600 dark:text-red-200"
          >
            -2.0
          </button>
          <button
            type="button"
            onClick={() => handleNudgeSelected(-0.5)}
            className="rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 px-1.5 py-1 font-bold text-red-600 dark:text-red-200"
          >
            -0.5
          </button>
          <button
            type="button"
            onClick={() => handleNudgeSelected(-0.1)}
            className="rounded-lg border border-red-500/20 bg-red-500/5 hover:bg-red-500/15 px-1.5 py-1 font-bold text-red-600 dark:text-red-200"
          >
            -0.1
          </button>

          {/* Direct Input */}
          <input
            type="number"
            step={0.1}
            value={selectedVal}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (!Number.isNaN(val)) {
                pushToUndo();
                applyValueAtCell(safeR, safeC, val);
              }
            }}
            className={`w-16 rounded-lg border px-1.5 py-1 text-center font-bold text-xs sm:text-sm ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-50 text-slate-900 focus:ring-1 focus:ring-emerald-500'
                : 'border-slate-700 bg-[#060a12] text-white focus:ring-1 focus:ring-emerald-400'
            }`}
          />

          <button
            type="button"
            onClick={() => handleNudgeSelected(0.1)}
            className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/15 px-1.5 py-1 font-bold text-emerald-600 dark:text-emerald-200"
          >
            +0.1
          </button>
          <button
            type="button"
            onClick={() => handleNudgeSelected(0.5)}
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-1.5 py-1 font-bold text-emerald-600 dark:text-emerald-200"
          >
            +0.5
          </button>
          <button
            type="button"
            onClick={() => handleNudgeSelected(2)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-1 font-bold text-emerald-600 dark:text-emerald-200"
          >
            +2.0
          </button>

          <span className="text-slate-400 mx-0.5">|</span>

          {/* Quick percent adjust */}
          <button
            type="button"
            onClick={() => handlePercentSelected(-5)}
            className={`rounded-lg border px-1.5 py-1 font-semibold ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-300'
            }`}
          >
            -5%
          </button>
          <button
            type="button"
            onClick={() => handlePercentSelected(5)}
            className={`rounded-lg border px-1.5 py-1 font-semibold ${
              isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-300'
            }`}
          >
            +5%
          </button>
          <button
            type="button"
            onClick={handleSmoothNearby}
            className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 px-2 py-1 text-cyan-600 dark:text-cyan-200 font-semibold"
            title="เกลี่ยจุดรอบข้างนี้ให้กลืนกับตาราง"
          >
            เกลี่ยจุดนี้
          </button>

          <span className="text-slate-400 mx-0.5">|</span>

          <button
            type="button"
            onClick={() => setFollowRt((v) => !v)}
            className={`rounded-lg border px-2 py-1 font-bold flex items-center gap-1 transition-colors ${
              followRt
                ? 'border-amber-400 bg-amber-500/25 text-amber-600 dark:text-amber-200'
                : isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-300'
            }`}
            title="ล็อกจุดที่เลือกตามรอบเครื่องและคันเร่งจริง"
          >
            <Crosshair className="h-3 w-3" />
            <span>{followRt ? 'RT On' : 'ล็อก RT'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShow2DTablePanel((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 font-bold flex items-center gap-1 transition-colors ${
              show2DTablePanel
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                : isClassicTheme
                ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-200'
            }`}
            title="พับ / กาง ตารางตัวเลข 2D ซิงก์สดร่วมกับ 3D"
          >
            <Table2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{show2DTablePanel ? 'พับตาราง 2D' : 'กางตาราง 2D'}</span>
            {show2DTablePanel ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* 4. Folded 2D Real-time Table Drawer (พับรวมในหน้า 3D — กางเมื่อต้องการดูเลขช่อง) */}
      {show2DTablePanel && (
      <div
        className={`rounded-2xl border p-3 sm:p-4 space-y-3 shadow-sm ${
          isClassicTheme
            ? 'border-slate-300 bg-white text-slate-800'
            : 'border-slate-800 bg-[#090d16] text-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{activeTableName} (ตารางตัวเลข 2D ซิงก์เรียลไทม์)</span>
            </h3>
            <span className="text-xs text-slate-500 font-mono-num">
              แตะช่องหรือแก้ตัวเลข กราฟ 3D จะขยับตัวตามทันที
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onOpenRealFuelTable && (
              <button
                type="button"
                onClick={onOpenRealFuelTable}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-600 dark:text-cyan-300 hover:underline transition-colors"
              >
                <span>เปิดตารางเต็ม</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShow2DTablePanel(false)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold flex items-center gap-1 ${
                isClassicTheme
                  ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                  : 'border-slate-700 bg-[#0e1624] hover:bg-slate-800 text-slate-300'
              }`}
            >
              <ChevronUp className="h-3.5 w-3.5" />
              <span>พับเก็บ</span>
            </button>
          </div>
        </div>

        {/* 2D Grid Table with Synchronized Cell Highlighting */}
        <div
          className={`overflow-x-auto rounded-xl border ${
            isClassicTheme ? 'border-slate-300 bg-slate-50' : 'border-slate-800 bg-[#060a12]'
          }`}
        >
          <table className="w-full text-xs sm:text-[13px] font-mono-num tabular-nums border-collapse">
            <thead>
              <tr
                className={`border-b ${
                  isClassicTheme ? 'border-slate-300 bg-slate-200/90 text-slate-700' : 'border-slate-700 bg-[#0e1626] text-emerald-300'
                }`}
              >
                <th
                  className={`px-2.5 py-2 text-left sticky left-0 z-10 border-r whitespace-nowrap text-xs font-bold ${
                    isClassicTheme ? 'border-slate-300 bg-slate-200 text-slate-600' : 'border-slate-700 bg-[#0e1626] text-slate-400'
                  }`}
                >
                  {isShiftTable ? 'Gear \\ RPM' : 'TPS \\ RPM'}
                </th>
                {activeXBins.slice(0, cols).map((rpm, c) => (
                  <th
                    key={c}
                    className={`px-2 py-2 text-center border-r whitespace-nowrap ${
                      isClassicTheme ? 'border-slate-300' : 'border-slate-800'
                    } ${
                      c === liveC
                        ? 'bg-amber-500/25 text-amber-700 dark:text-amber-200 font-bold'
                        : c === safeC
                        ? 'bg-emerald-500/25 text-emerald-800 dark:text-white font-bold'
                        : isClassicTheme
                        ? 'text-slate-700'
                        : 'text-slate-300 font-semibold'
                    }`}
                  >
                    {rpm}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeYLabels.slice(0, rows).map((yLbl, r) => (
                <tr
                  key={r}
                  className={`border-b last:border-b-0 ${
                    isClassicTheme ? 'border-slate-200' : 'border-slate-800/80'
                  }`}
                >
                  <td
                    className={`px-2.5 py-2 font-bold sticky left-0 z-10 border-r whitespace-nowrap ${
                      isClassicTheme ? 'border-slate-300' : 'border-slate-700'
                    } ${
                      r === liveR
                        ? 'bg-amber-200 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200'
                        : r === safeR
                        ? 'bg-emerald-200 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200'
                        : isClassicTheme
                        ? 'bg-slate-100 text-cyan-800'
                        : 'bg-[#0e1626] text-cyan-300'
                    }`}
                  >
                    {yLbl}
                  </td>
                  {activeXBins.slice(0, cols).map((_, c) => {
                    const val = currentGrid[r]?.[c] ?? 0;
                    const isSelected = safeR === r && safeC === c;
                    const isLiveCell = isEngineStarted && liveR === r && liveC === c;

                    const norm = THREE.MathUtils.clamp((val - minMaxRange.minVal) / minMaxRange.span, 0, 1);
                    applyPaletteColor(norm, paletteId, _tempColor, tableGradient);
                    const cr = Math.round(_tempColor.r * 255);
                    const cg = Math.round(_tempColor.g * 255);
                    const cb = Math.round(_tempColor.b * 255);

                    return (
                      <td
                        key={c}
                        onClick={() => setSelectedCell({ r, c })}
                        className={`p-1 text-center border-r last:border-r-0 transition-all cursor-pointer ${
                          isClassicTheme ? 'border-slate-200' : 'border-slate-800/60'
                        } ${
                          isLiveCell
                            ? 'ring-2 ring-amber-400 ring-inset bg-amber-500/25 z-10'
                            : isSelected
                            ? 'ring-2 ring-emerald-500 ring-inset bg-emerald-500/25 z-10'
                            : ''
                        }`}
                      >
                        <input
                          type="number"
                          step={0.5}
                          value={val}
                          onFocus={() => setSelectedCell({ r, c })}
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value);
                            if (!Number.isNaN(parsed)) {
                              pushToUndo();
                              applyValueAtCell(r, c, parsed);
                            }
                          }}
                          style={{
                            backgroundColor: isClassicTheme
                              ? `rgba(${cr}, ${cg}, ${cb}, 0.28)`
                              : `rgba(${cr}, ${cg}, ${cb}, 0.22)`,
                            borderColor: `rgba(${cr}, ${cg}, ${cb}, 0.6)`,
                            color: isClassicTheme ? '#0f172a' : '#ffffff',
                          }}
                          className="w-14 sm:w-16 rounded-lg border px-1.5 py-1.5 text-center font-bold text-xs sm:text-[13px] focus:outline-none focus:ring-1 focus:ring-emerald-400"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Real-time Engine Tracking Status Banner */}
        <div
          className={`border-t pt-2.5 space-y-2 ${
            isClassicTheme ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Activity
                className={`h-4 w-4 shrink-0 ${isEngineStarted ? 'text-amber-500' : 'text-slate-400'}`}
              />
              <span className="font-bold">เคอร์เซอร์วิ่งตามสัญญาณเครื่องยนต์ (RT Tracer)</span>
              <span className="text-slate-400">·</span>
              <span className={`font-mono-num ${isEngineStarted ? 'text-amber-600 dark:text-amber-200 font-semibold' : 'text-slate-500'}`}>
                {isEngineStarted && liveTelemetry
                  ? `${liveTelemetry.rpm.toLocaleString()} RPM · คันเร่ง ${liveTelemetry.tpsPct}%`
                  : 'รอสัญญาณสตาร์ทเครื่องยนต์ (OTG K-Line / Bluetooth / Wi-Fi)'}
              </span>
            </div>

            {isEngineStarted && liveR >= 0 && liveC >= 0 && (
              <div className="flex items-center gap-2 font-mono-num text-xs">
                <span>
                  ช่องวิ่งสด:{' '}
                  <strong className="text-cyan-600 dark:text-cyan-300">
                    {activeYLabels[liveR]} × {activeXBins[liveC]} RPM
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCell({ r: liveR, c: liveC })}
                  className="text-emerald-600 dark:text-emerald-300 hover:underline font-bold"
                >
                  เลือกช่องนี้
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
