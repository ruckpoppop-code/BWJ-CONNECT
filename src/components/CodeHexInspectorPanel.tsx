import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Binary,
  CheckCircle2,
  Cpu,
  Download,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  EcuProfile,
  MapTableData,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
} from '../types/remap';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import { generateTunableHondaRom } from '../lib/hondaBinLibrary';
import { resolveAutoFlashParams } from '../lib/hondaEcuFlash';
import {
  SelectedTuningCellInfo,
  SyncTuningLayer,
  decodeBinToMapAndScalars,
  findXdfTableForLayer,
  getRecommendedRomSizeKb,
  getTableStrideBytes,
  getXdfTableDimensions,
  resolveCellRomLocation,
  resolveHondaSpecForProfile,
  resolveXdfForWorkspace,
  writeEngineValueToRomCell,
  writeRawValueToRomCell,
} from '../lib/romCodeSync';
import {
  evaluateXdfEquation,
  readNumberFromBin,
} from '../lib/xdfParser';

interface CodeHexInspectorPanelProps {
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  workspace: ModelBinXdfWorkspace;
  sensorFlags: SensorDisableFlags;
  kline: UseKlineAutoConnectReturn;
  selectedCell: SelectedTuningCellInfo | null;
  activeLayer: SyncTuningLayer;
  isExpanded?: boolean;
  showCellPicker?: boolean;
  onToggleExpand?: () => void;
  onSelectLayer?: (layer: SyncTuningLayer) => void;
  onSelectCellCoord?: (rowIdx: number, colIdx: number) => void;
  onUpdateWorkspace: (
    updater:
      | ModelBinXdfWorkspace
      | ((prev: ModelBinXdfWorkspace) => ModelBinXdfWorkspace)
  ) => void;
  onUpdateMap: (next: MapTableData) => void;
  onUpdateRevLimit: (rpm: number, autoScale?: boolean) => void;
  onUpdateSensorFlags: (next: SensorDisableFlags) => void;
}

const LAYER_LABELS: Record<SyncTuningLayer, string> = {
  FUEL: 'น้ำมันหลัก (%)',
  IGNITION: 'ไฟจุดระเบิด (°)',
  SHIFT_IGN: 'ไฟต่อเกียร์ (°)',
  SHIFT_FUEL: 'น้ำมันต่อเกียร์ (%)',
};

const QUICK_FORMULAS = ['X', 'X-50', 'X*0.5', 'X*0.5-20', 'X*0.1', 'X/10'];

function formatHexOffset(addr: number, digits = 6): string {
  return `0x${Math.max(0, addr).toString(16).toUpperCase().padStart(digits, '0')}`;
}

function toAsciiChar(byte: number): string {
  return byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.';
}

export const CodeHexInspectorPanel: React.FC<CodeHexInspectorPanelProps> = ({
  mapData,
  ecuProfile,
  workspace,
  sensorFlags,
  kline,
  selectedCell,
  activeLayer,
  isExpanded = false,
  showCellPicker = false,
  onToggleExpand,
  onSelectLayer,
  onSelectCellCoord,
  onUpdateWorkspace,
  onUpdateMap,
  onUpdateRevLimit,
  onUpdateSensorFlags,
}) => {
  const { xdfDoc, isAutoXdf } = useMemo(
    () => resolveXdfForWorkspace(workspace, ecuProfile),
    [workspace, ecuProfile]
  );

  const recommendedRomKb = useMemo(
    () => getRecommendedRomSizeKb(ecuProfile, workspace),
    [ecuProfile, workspace]
  );

  const [romSizeChoiceKb, setRomSizeChoiceKb] = useState<number>(recommendedRomKb);
  useEffect(() => {
    setRomSizeChoiceKb(recommendedRomKb);
  }, [recommendedRomKb]);

  // Active XDF table synced with tuning grid layer (or user manual pick)
  const [customTableId, setCustomTableId] = useState<string>('');
  const activeTable = useMemo(() => {
    if (customTableId) {
      const picked = xdfDoc.tables.find((t) => t.id === customTableId);
      if (picked) return picked;
    }
    return findXdfTableForLayer(xdfDoc, activeLayer);
  }, [xdfDoc, activeLayer, customTableId]);

  // Clear custom table override when main board layer changes
  useEffect(() => {
    setCustomTableId('');
  }, [activeLayer]);

  const activeCoord = useMemo(() => {
    const dims = activeTable ? getXdfTableDimensions(activeTable) : { rows: 5, cols: 7 };
    const maxR = Math.max(0, dims.rows - 1);
    const maxC = Math.max(0, dims.cols - 1);
    return {
      r: Math.min(maxR, Math.max(0, selectedCell?.rowIdx ?? 0)),
      c: Math.min(maxC, Math.max(0, selectedCell?.colIdx ?? 0)),
    };
  }, [selectedCell, activeTable]);

  // Editable formula override for inspection/conversion testing
  const [formulaInput, setFormulaInput] = useState<string>(
    activeTable?.zAxis.equation ?? 'X'
  );
  useEffect(() => {
    setFormulaInput(activeTable?.zAxis.equation ?? 'X');
  }, [activeTable?.id, activeTable?.zAxis.equation]);

  const cellLoc = useMemo(
    () =>
      resolveCellRomLocation(
        workspace.binBytes,
        activeTable,
        activeCoord.r,
        activeCoord.c,
        formulaInput
      ),
    [workspace.binBytes, activeTable, activeCoord.r, activeCoord.c, formulaInput]
  );

  // Sync status banner & pull feedback
  const [syncMessage, setSyncMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Hex Dump state
  const bytesPerRow = isExpanded ? 16 : 8;
  const visibleHexRows = isExpanded ? 24 : 14;
  const [hexStartAddr, setHexStartAddr] = useState<number>(0);
  const [jumpOffsetInput, setJumpOffsetInput] = useState<string>('');
  const [selectedHexByteAddr, setSelectedHexByteAddr] = useState<number | null>(
    null
  );
  const [hexByteEditInput, setHexByteEditInput] = useState<string>('');
  const [rawDecEditInput, setRawDecEditInput] = useState<string>('');
  const [boardValEditInput, setBoardValEditInput] = useState<string>('');
  const [romSourceTag, setRomSourceTag] = useState<'NONE' | 'TEMPLATE' | 'FILE' | 'ECU'>(
    workspace.binBytes ? 'FILE' : 'NONE'
  );

  const hexContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!workspace.binBytes) {
      setRomSourceTag('NONE');
    } else if (workspace.binFileName?.includes('ECU_PULL')) {
      setRomSourceTag('ECU');
    } else if (romSourceTag === 'NONE') {
      setRomSourceTag('FILE');
    }
  }, [workspace.binBytes, workspace.binFileName, romSourceTag]);

  // Keep hex viewport aligned near selected TPS × RPM cell automatically
  useEffect(() => {
    if (!cellLoc || !workspace.binBytes) return;
    const windowSize = bytesPerRow * visibleHexRows;
    const addr = Math.min(workspace.binBytes.length - 1, cellLoc.cellOffset);
    setSelectedHexByteAddr(addr);
    if (addr < hexStartAddr || addr >= hexStartAddr + windowSize) {
      const alignedRow = Math.floor(addr / bytesPerRow);
      const contextStart = Math.max(0, (alignedRow - 3) * bytesPerRow);
      setHexStartAddr(contextStart);
    }
  }, [cellLoc?.cellOffset, bytesPerRow, visibleHexRows, workspace.binBytes]);

  // Keep inspector quick-edit inputs synced when selected cell/byte changes
  useEffect(() => {
    if (selectedHexByteAddr !== null && workspace.binBytes && selectedHexByteAddr < workspace.binBytes.length) {
      setHexByteEditInput(
        workspace.binBytes[selectedHexByteAddr].toString(16).toUpperCase().padStart(2, '0')
      );
    } else {
      setHexByteEditInput('');
    }
    if (cellLoc) {
      setRawDecEditInput(String(cellLoc.rawInt));
      setBoardValEditInput(
        selectedCell ? String(selectedCell.boardValue) : String(cellLoc.decodedXdfValue)
      );
    }
  }, [selectedHexByteAddr, cellLoc, selectedCell, workspace.binBytes]);

  const checksumInfo = useMemo(() => {
    if (!workspace.binBytes) return null;
    return kline.validateBinChecksum(workspace.binBytes, workspace.checksumOffsetHex);
  }, [workspace.binBytes, workspace.checksumOffsetHex, kline]);

  // Decode ROM bytes -> TPS/RPM Numeric Board
  const applyBytesAndDecodeToBoard = (
    bytes: Uint8Array,
    fileName: string,
    sourceLabel: 'ECU' | 'FILE' | 'TEMPLATE'
  ) => {
    const resolved = resolveAutoFlashParams(bytes, undefined, ecuProfile.code);

    const decoded = decodeBinToMapAndScalars(bytes, xdfDoc, mapData, sensorFlags);

    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: bytes,
      binFileName: fileName,
      binEcuType: resolved.ecuType,
      binModelLabel: resolved.modelLabel || ecuProfile.code,
      startOffsetHex: resolved.startOffsetHex,
      checksumOffsetHex: resolved.checksumOffsetHex,
      xdfDoc: prev.xdfDoc ?? xdfDoc,
      xdfFileName:
        prev.xdfFileName || `${ecuProfile.code.replace(/[^A-Za-z0-9_-]/g, '_')}.xdf`,
      binNotice:
        sourceLabel === 'ECU'
          ? `ดึงข้อมูลจากกล่อง ECU (${resolved.romSizeKb} KB · Checksum ${resolved.checksumOffsetHex}) และถอดรหัสเข้าตาราง ${decoded.decodedTablesCount} ตารางเรียบร้อย`
          : `โหลดไฟล์ ROM (${resolved.romSizeKb} KB · Checksum ${resolved.checksumOffsetHex}) เข้า Hex Dump และบอร์ดเรียบร้อย`,
    }));

    onUpdateMap(decoded.mapData);
    if (typeof decoded.revLimitRpm === 'number') {
      onUpdateRevLimit(decoded.revLimitRpm, false);
    }
    if (decoded.sensorFlagsPatch) {
      onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
    }
    setRomSourceTag(sourceLabel);
    if (activeTable?.zAxis.embedded) {
      const aligned = Math.floor(activeTable.zAxis.embedded.address / bytesPerRow) * bytesPerRow;
      setHexStartAddr(Math.max(0, aligned - bytesPerRow));
    }
  };

  // Load model's built-in tunable ROM + XDF so Hex Dump & Offsets work anytime
  const handleInitModelRom = () => {
    const spec = resolveHondaSpecForProfile(ecuProfile);
    const pkg = generateTunableHondaRom(spec);
    applyBytesAndDecodeToBoard(pkg.binBytes, spec.fileName, 'TEMPLATE');
    setSyncMessage({
      ok: true,
      text: `สร้างฐาน ROM + XDF รุ่น ${ecuProfile.code} (${Math.round(pkg.binBytes.length / 1024)} KB) พร้อมแก้ไขและดู Hex Dump ทันที`,
    });
  };

  // Pull real ROM over OTG K-Line from ECU -> Update Map Board + Hex Dump
  const handlePullFromEcu = async () => {
    setSyncMessage(null);
    if (!kline.isConnected) {
      setSyncMessage({
        ok: false,
        text: 'กำลังเปิดหน้าต่างเลือกสาย OTG K-Line... กรุณาเลือกพอร์ต USB แล้วกด "ดึงจาก ECU" อีกครั้ง',
      });
      await kline.connectAuto();
      return;
    }

    const res = await kline.readRom({
      romSizeKb: romSizeChoiceKb,
      checksumOffsetHex: workspace.checksumOffsetHex || 'auto',
    });

    if (!res.ok || !res.bytes) {
      setSyncMessage({
        ok: false,
        text: res.message || 'ไม่สามารถอ่านข้อมูลจากกล่อง ECU ผ่าน K-Line ได้',
      });
      return;
    }

    const stamp = new Date().toISOString().slice(11, 16).replace(':', '');
    const ecuSlug = (kline.ecmInfo?.ecmId && kline.ecmInfo.ecmId !== '-'
      ? kline.ecmInfo.ecmId
      : ecuProfile.code
    ).replace(/[^A-Za-z0-9_-]/g, '_');

    applyBytesAndDecodeToBoard(
      res.bytes,
      `ECU_PULL_${ecuSlug}_${romSizeChoiceKb}KB_${stamp}.bin`,
      'ECU'
    );
    setSyncMessage({
      ok: true,
      text: `ดึงรอมจากกล่อง ECU สำเร็จ (${Math.round(res.bytes.length / 1024)} KB) อัปเดตตารางตัวเลขและ Hex Dump แล้ว`,
    });
  };

  // Sync ROM Bytes -> Numeric Board
  const handleSyncRomToBoard = () => {
    if (!workspace.binBytes) {
      handleInitModelRom();
      return;
    }
    const decoded = decodeBinToMapAndScalars(
      workspace.binBytes,
      xdfDoc,
      mapData,
      sensorFlags
    );
    onUpdateMap(decoded.mapData);
    if (typeof decoded.revLimitRpm === 'number') {
      onUpdateRevLimit(decoded.revLimitRpm, false);
    }
    if (decoded.sensorFlagsPatch) {
      onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
    }
    setSyncMessage({
      ok: true,
      text: `ซิงค์ค่าจาก Hex ROM เข้าสู่บอร์ดตารางจูน (${decoded.decodedTablesCount} ตาราง) แล้ว`,
    });
  };

  // Apply formula change to active XDF table (and re-decode if BIN loaded)
  const handleApplyFormula = (nextFormula: string) => {
    const clean = nextFormula.trim() || 'X';
    setFormulaInput(clean);
    if (!activeTable) return;
    const nextXdf = {
      ...xdfDoc,
      tables: xdfDoc.tables.map((t) =>
        t.id === activeTable.id
          ? { ...t, zAxis: { ...t.zAxis, equation: clean } }
          : t
      ),
    };
    onUpdateWorkspace((prev) => ({
      ...prev,
      xdfDoc: nextXdf,
    }));
    if (workspace.binBytes) {
      const decoded = decodeBinToMapAndScalars(
        workspace.binBytes,
        nextXdf,
        mapData,
        sensorFlags
      );
      onUpdateMap(decoded.mapData);
      setSyncMessage({
        ok: true,
        text: `อัปเดตสูตร ${activeTable.id} = "${clean}" และคำนวณตารางใหม่แล้ว`,
      });
    }
  };

  // Ensure binBytes exist when editing from Code/Hex panel
  const getOrInitWritableBytes = (): Uint8Array => {
    if (workspace.binBytes) return new Uint8Array(workspace.binBytes);
    const spec = resolveHondaSpecForProfile(ecuProfile);
    const pkg = generateTunableHondaRom(spec);
    return new Uint8Array(pkg.binBytes);
  };

  // Commit edit of Raw Decimal / Board Value -> updates both ROM Hex Dump & TPS × RPM Board
  const commitCellCodeEdit = (mode: 'RAW' | 'BOARD') => {
    if (!activeTable) return;
    let baseBytes = getOrInitWritableBytes();
    const hadNoBin = !workspace.binBytes;

    let nextBytes: Uint8Array;
    if (mode === 'RAW') {
      const parsedRaw = parseInt(rawDecEditInput, 10);
      if (!Number.isFinite(parsedRaw)) return;
      nextBytes = writeRawValueToRomCell(
        baseBytes,
        activeTable,
        activeCoord.r,
        activeCoord.c,
        parsedRaw
      );
    } else {
      const parsedVal = parseFloat(boardValEditInput);
      if (!Number.isFinite(parsedVal)) return;
      // For ign_map using BTDC total (X*0.5), convert board offset back to BTDC deg if user enters offset
      const isBtdcIgn =
        activeTable.id === 'ign_map' &&
        formulaInput.replace(/\s+/g, '').toUpperCase() === 'X*0.5';
      const targetXdfVal = isBtdcIgn
        ? Math.max(0, Math.min(60, 12 + activeCoord.c * 2.5 + parsedVal))
        : parsedVal;
      nextBytes = writeEngineValueToRomCell(
        baseBytes,
        activeTable,
        activeCoord.r,
        activeCoord.c,
        targetXdfVal,
        formulaInput
      );
    }

    const decoded = decodeBinToMapAndScalars(nextBytes, xdfDoc, mapData, sensorFlags);
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: nextBytes,
      binFileName: hadNoBin ? `${ecuProfile.code}.bin` : prev.binFileName,
      xdfDoc: prev.xdfDoc ?? xdfDoc,
    }));
    onUpdateMap(decoded.mapData);
    setSyncMessage({
      ok: true,
      text: `เขียนค่าที่ Offset ${cellLoc ? formatHexOffset(cellLoc.cellOffset) : ''} ลง Hex และซิงค์ขึ้นตารางแล้ว`,
    });
  };

  // Commit direct single-byte Hex edit at `selectedHexByteAddr` -> updates Hex Dump & re-decodes board!
  const commitDirectHexByteEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (selectedHexByteAddr === null) return;
    const cleanHex = hexByteEditInput.trim().replace(/^0x/i, '');
    if (!/^[0-9a-f]{1,2}$/i.test(cleanHex)) return;
    const byteVal = parseInt(cleanHex, 16) & 0xff;

    const nextBytes = getOrInitWritableBytes();
    if (selectedHexByteAddr < 0 || selectedHexByteAddr >= nextBytes.length) return;
    nextBytes[selectedHexByteAddr] = byteVal;

    const decoded = decodeBinToMapAndScalars(nextBytes, xdfDoc, mapData, sensorFlags);
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: nextBytes,
      xdfDoc: prev.xdfDoc ?? xdfDoc,
    }));
    onUpdateMap(decoded.mapData);
    if (typeof decoded.revLimitRpm === 'number') {
      onUpdateRevLimit(decoded.revLimitRpm, false);
    }
    if (decoded.sensorFlagsPatch) {
      onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
    }
    setSyncMessage({
      ok: true,
      text: `แก้ไบต์ ${formatHexOffset(selectedHexByteAddr)} = 0x${byteVal
        .toString(16)
        .toUpperCase()
        .padStart(2, '0')} และซิงค์ตารางแล้ว`,
    });
  };

  const handleJumpToOffset = (targetAddr: number) => {
    const bytesLen = workspace.binBytes?.length ?? 65536;
    const clamped = Math.max(0, Math.min(bytesLen - 1, targetAddr));
    const alignedRow = Math.floor(clamped / bytesPerRow);
    setHexStartAddr(Math.max(0, (alignedRow - 1) * bytesPerRow));
    setSelectedHexByteAddr(clamped);
  };

  const handleJumpFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = jumpOffsetInput.trim().replace(/^0x/i, '');
    if (!cleaned || !/^[0-9a-f]+$/i.test(cleaned)) return;
    handleJumpToOffset(parseInt(cleaned, 16));
  };

  const handleFixChecksum = () => {
    if (!workspace.binBytes) return;
    const res = kline.fixBinChecksum(workspace.binBytes, workspace.checksumOffsetHex);
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: res.fixedBytes,
      binNotice: res.afterValidation.message,
    }));
    setSyncMessage({
      ok: res.afterValidation.valid,
      text: res.afterValidation.message,
    });
  };

  const handleTableSelectChange = (nextId: string) => {
    setCustomTableId(nextId);
    if (!onSelectLayer) return;
    if (nextId === 'fuel_map') onSelectLayer('FUEL');
    else if (nextId === 'ign_map') onSelectLayer('IGNITION');
    else if (nextId === 'shift_ign_map') onSelectLayer('SHIFT_IGN');
    else if (nextId === 'shift_fuel_map') onSelectLayer('SHIFT_FUEL');
  };

  const hexRows = useMemo(() => {
    const bytes = workspace.binBytes;
    if (!bytes || bytes.length === 0) return [];
    const maxOffset = bytes.length;
    const start = Math.max(
      0,
      Math.min(maxOffset - bytesPerRow, Math.floor(hexStartAddr / bytesPerRow) * bytesPerRow)
    );
    const rows: Array<{ addr: number; values: number[] }> = [];
    for (let r = 0; r < visibleHexRows; r++) {
      const addr = start + r * bytesPerRow;
      if (addr >= maxOffset) break;
      const values: number[] = [];
      for (let i = 0; i < bytesPerRow; i++) {
        if (addr + i < maxOffset) values.push(bytes[addr + i]);
      }
      rows.push({ addr, values });
    }
    return rows;
  }, [workspace.binBytes, hexStartAddr, bytesPerRow, visibleHexRows]);

  const scalarSummary = useMemo(() => {
    const bytes = workspace.binBytes;
    return xdfDoc.scalars.slice(0, 3).map((sc) => {
      const raw =
        bytes && sc.embedded.address < bytes.length
          ? readNumberFromBin(
              bytes,
              sc.embedded.address,
              sc.embedded.bits,
              sc.embedded.signed,
              sc.embedded.littleEndian
            )
          : null;
      const val = raw !== null ? evaluateXdfEquation(sc.equation, raw) : null;
      return {
        id: sc.id,
        title: sc.id === 'rev_limit' ? 'Rev Cut' : sc.id === 'idle_rpm' ? 'Idle' : 'Fan',
        addr: sc.embedded.address,
        valText:
          val !== null
            ? `${Math.round(val).toLocaleString()} ${sc.unit}`.trim()
            : sc.id === 'rev_limit'
            ? `${ecuProfile.revLimitRpm.toLocaleString()} RPM`
            : sc.id === 'idle_rpm'
            ? `${sensorFlags.idleTargetRpm} RPM`
            : `${sensorFlags.fanTempOnC}°C`,
      };
    });
  }, [xdfDoc.scalars, workspace.binBytes, ecuProfile.revLimitRpm, sensorFlags]);

  const flashPct = kline.progress?.percentage
    ? Math.round(kline.progress.percentage * 100)
    : 0;

  return (
    <aside className="rounded-2xl border border-purple-500/35 carbon-purple-panel flex flex-col overflow-hidden text-xs">
      {/* 1. HEADER: โค้ด / ตาราง & ดึงจาก ECU */}
      <div className="px-3 py-2.5 border-b border-purple-500/20 bg-[#07030E]/90 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Binary className="h-4 w-4 text-purple-400 shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-white truncate">
              โค้ด/ตาราง &amp; Hex Dump
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onToggleExpand && (
              <button
                type="button"
                onClick={onToggleExpand}
                title={isExpanded ? 'กลับเป็นโหมด 80/20' : 'ขยายแผงโค้ด & Hex เต็มกว้าง'}
                className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-[#0A0514] px-2 py-1 text-[10px] font-bold text-purple-200 hover:border-purple-400 whitespace-nowrap"
              >
                {isExpanded ? (
                  <>
                    <Minimize2 className="h-3 w-3" />
                    <span>80/20</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3 w-3" />
                    <span>ขยาย</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Pull from ECU via OTG K-Line + Sync Actions */}
        <div className="grid grid-cols-1 gap-1.5">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="ขนาด ROM (KB)"
              value={romSizeChoiceKb}
              onChange={(e) => setRomSizeChoiceKb(Number(e.target.value))}
              className="rounded-lg border border-purple-500/30 bg-[#06030C] px-2 py-1.5 font-mono-num text-[11px] font-semibold text-purple-200 focus:border-purple-400 focus:outline-none shrink-0"
            >
              <option value={56}>56 KB</option>
              <option value={64}>64 KB</option>
              <option value={128}>128 KB</option>
              <option value={256}>256 KB</option>
              <option value={512}>512 KB</option>
            </select>

            <button
              type="button"
              disabled={kline.isFlashing || kline.isReadingRom}
              onClick={() => void handlePullFromEcu()}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors ${
                kline.isReadingRom
                  ? 'bg-amber-600 text-white'
                  : kline.isConnected
                  ? 'bg-violet-600 hover:bg-violet-500 text-white'
                  : 'border border-purple-400/50 bg-purple-500/20 hover:bg-purple-500/30 text-purple-100'
              }`}
            >
              {kline.isReadingRom ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>กำลังดึง {flashPct}%</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>{kline.isConnected ? 'ดึงจาก ECU' : 'ต่อ OTG & ดึง ECU'}</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {!workspace.binBytes ? (
              <button
                type="button"
                onClick={handleInitModelRom}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-2.5 py-1.5 text-[11px] font-bold text-purple-100 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>เปิดฐาน ROM รุ่นนี้</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSyncRomToBoard}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-purple-500/35 bg-[#0A0514] hover:bg-purple-500/20 px-2.5 py-1.5 text-[11px] font-bold text-purple-200 whitespace-nowrap"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                <span>ซิงค์โค้ด ↔ ตาราง</span>
              </button>
            )}

            {workspace.binBytes && checksumInfo && (
              <button
                type="button"
                onClick={handleFixChecksum}
                title={checksumInfo.message}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-mono-num text-[10px] font-bold whitespace-nowrap ${
                  checksumInfo.valid
                    ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-300'
                    : 'border-amber-500/45 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                }`}
              >
                {checksumInfo.valid ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                ) : (
                  <ShieldAlert className="h-3 w-3 shrink-0" />
                )}
                <span>{checksumInfo.valid ? 'CS OK' : 'แก้ CS'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Status / Pull Feedback */}
        {syncMessage && (
          <div
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
              syncMessage.ok
                ? 'border-purple-400/40 bg-purple-950/45 text-purple-100'
                : 'border-amber-500/45 bg-amber-950/40 text-amber-100'
            }`}
          >
            {syncMessage.text}
          </div>
        )}
      </div>

      {/* 2. OFFSET & TABLE METADATA */}
      <div className="px-3 py-2.5 border-b border-purple-500/20 space-y-2 bg-[#06030C]/75">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
            ตาราง XDF &amp; ตำแหน่ง Offset
          </span>
          <span className="font-mono-num text-[10px] text-neutral-400">
            {isAutoXdf ? 'Auto XDF' : workspace.xdfFileName || 'XDF'} ·{' '}
            {romSourceTag === 'ECU'
              ? 'จากกล่อง ECU'
              : romSourceTag === 'FILE'
              ? 'จากไฟล์ .BIN'
              : romSourceTag === 'TEMPLATE'
              ? 'ฐาน ROM รุ่นนี้'
              : 'ยังไม่เปิด ROM'}
          </span>
        </div>

        <select
          aria-label="เลือกตาราง XDF"
          value={activeTable?.id ?? ''}
          onChange={(e) => handleTableSelectChange(e.target.value)}
          className="w-full rounded-lg border border-purple-500/30 bg-[#090414] px-2.5 py-1.5 text-[11px] font-semibold text-white focus:border-purple-400 focus:outline-none"
        >
          {xdfDoc.tables.map((t) => {
            const d = getXdfTableDimensions(t);
            return (
              <option key={t.id} value={t.id}>
                {t.title} ({d.rows}×{d.cols})
              </option>
            );
          })}
        </select>

        {showCellPicker && (
          <div className="space-y-1.5 pt-1">
            {onSelectLayer && (
              <div className="flex flex-wrap items-center gap-1">
                {(['FUEL', 'IGNITION', 'SHIFT_IGN', 'SHIFT_FUEL'] as SyncTuningLayer[]).map(
                  (layer) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => {
                        setCustomTableId('');
                        onSelectLayer(layer);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-colors whitespace-nowrap ${
                        activeLayer === layer && !customTableId
                          ? 'border-purple-400 bg-violet-600 text-white'
                          : 'border-purple-500/25 bg-[#090414] text-neutral-300 hover:text-white'
                      }`}
                    >
                      {LAYER_LABELS[layer]}
                    </button>
                  )
                )}
              </div>
            )}

            {activeTable && onSelectCellCoord && (
              <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
                <div>
                  <label className="block text-[10px] text-neutral-400 mb-0.5">
                    แถว ({activeLayer.startsWith('SHIFT_') ? 'เกียร์' : 'TPS %'})
                  </label>
                  <select
                    value={activeCoord.r}
                    onChange={(e) =>
                      onSelectCellCoord(parseInt(e.target.value, 10) || 0, activeCoord.c)
                    }
                    className="w-full rounded-md border border-purple-500/30 bg-[#090414] px-2 py-1 text-[11px] font-bold text-purple-200 focus:border-purple-400 focus:outline-none"
                  >
                    {Array.from(
                      { length: getXdfTableDimensions(activeTable).rows },
                      (_, rIdx) => {
                        const rowLabel = activeLayer.startsWith('SHIFT_')
                          ? mapData.shiftGearLabels?.[rIdx] ?? `Gear ${rIdx + 1}`
                          : typeof mapData.tpsBins[rIdx] === 'number'
                          ? `TPS ${mapData.tpsBins[rIdx]}%`
                          : `Row ${rIdx + 1}`;
                        return (
                          <option key={rIdx} value={rIdx}>
                            {rowLabel}
                          </option>
                        );
                      }
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-neutral-400 mb-0.5">
                    หลัก (RPM)
                  </label>
                  <select
                    value={activeCoord.c}
                    onChange={(e) =>
                      onSelectCellCoord(activeCoord.r, parseInt(e.target.value, 10) || 0)
                    }
                    className="w-full rounded-md border border-purple-500/30 bg-[#090414] px-2 py-1 text-[11px] font-bold text-amber-300 focus:border-purple-400 focus:outline-none"
                  >
                    {Array.from(
                      { length: getXdfTableDimensions(activeTable).cols },
                      (_, cIdx) => {
                        const rpmBins = activeLayer.startsWith('SHIFT_')
                          ? mapData.shiftRpmBins ?? mapData.rpmBins
                          : mapData.rpmBins;
                        const colLabel =
                          typeof rpmBins[cIdx] === 'number'
                            ? `${rpmBins[cIdx].toLocaleString()} RPM`
                            : `Col ${cIdx + 1}`;
                        return (
                          <option key={cIdx} value={cIdx}>
                            {colLabel}
                          </option>
                        );
                      }
                    )}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {cellLoc && activeTable && (
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 font-mono-num text-[11px] pt-0.5">
            <div>
              <span className="block text-[10px] text-neutral-400">Base Table</span>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.tableByteStart)}
                className="font-bold text-purple-300 hover:text-white hover:underline"
              >
                {formatHexOffset(cellLoc.tableByteStart)}
              </button>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400">Cell Offset (ที่เลือก)</span>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.cellOffset)}
                className="font-bold text-amber-300 hover:text-white hover:underline"
              >
                {formatHexOffset(cellLoc.cellOffset)}
              </button>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400">
                แกน X ({activeTable.xAxis?.unit || 'RPM'})
              </span>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.xAxisByteStart)}
                className="text-neutral-200 hover:text-purple-300"
              >
                {formatHexOffset(cellLoc.xAxisByteStart)}
              </button>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400">
                แกน Y ({activeTable.yAxis?.unit || 'TPS'})
              </span>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.yAxisByteStart)}
                className="text-neutral-200 hover:text-purple-300"
              >
                {formatHexOffset(cellLoc.yAxisByteStart)}
              </button>
            </div>
            <div className="col-span-2 flex items-center justify-between text-[10px] text-neutral-400 pt-0.5 border-t border-purple-500/15">
              <span>
                ขนาด:{' '}
                <strong className="text-neutral-200">
                  {activeTable.zAxis.embedded?.bits ?? 8}-bit
                </strong>{' '}
                {activeTable.zAxis.embedded?.signed ? 'Signed' : 'Unsigned'} ·{' '}
                {activeTable.zAxis.embedded?.littleEndian ? 'LE' : 'BE'}
              </span>
              <span className="text-purple-300">
                {selectedCell
                  ? `${selectedCell.tpsOrGearLabel} × ${selectedCell.rpmVal.toLocaleString()}`
                  : `Row ${activeCoord.r + 1} · Col ${activeCoord.c + 1}`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 3. FORMULA & BI-DIRECTIONAL CODE ⇄ BOARD EDITOR */}
      {cellLoc && activeTable && (
        <div className="px-3 py-2.5 border-b border-purple-500/20 space-y-2 bg-[#07030F]/90">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
              สูตรคำนวณ (Math Formula) &amp; แก้ค่าสด
            </span>
            <span className="font-mono-num text-[10px] text-neutral-400">
              {LAYER_LABELS[activeLayer]}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              aria-label="สูตรคำนวณ XDF"
              value={formulaInput}
              onChange={(e) => setFormulaInput(e.target.value)}
              onBlur={() => {
                if (formulaInput !== activeTable.zAxis.equation) {
                  handleApplyFormula(formulaInput);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyFormula(formulaInput);
              }}
              className="flex-1 rounded-md border border-purple-500/30 bg-[#06030C] px-2 py-1 font-mono-num text-xs font-bold text-purple-200 focus:border-purple-400 focus:outline-none"
              placeholder="เช่น X-50 หรือ X*0.5"
            />
            <select
              aria-label="สูตรสำเร็จ"
              value=""
              onChange={(e) => {
                if (e.target.value) handleApplyFormula(e.target.value);
              }}
              className="rounded-md border border-purple-500/25 bg-[#06030C] px-1.5 py-1 font-mono-num text-[10px] text-neutral-300 focus:border-purple-400 focus:outline-none"
            >
              <option value="">สูตรเร็ว</option>
              {QUICK_FORMULAS.map((eq) => (
                <option key={eq} value={eq}>
                  {eq}
                </option>
              ))}
            </select>
          </div>

          {/* Live Conversion Pipeline: Hex Byte ⇄ Raw X ⇄ Board Value */}
          <div className="rounded-lg border border-purple-500/25 bg-[#05020A] p-2 space-y-1.5 font-mono-num">
            <div className="flex items-center justify-between text-[10px] text-neutral-400">
              <span>
                Hex:{' '}
                <strong className="text-amber-300">
                  {cellLoc.hexBytes.length > 0 ? cellLoc.hexBytes.join(' ') : '--'}
                </strong>
              </span>
              <span>
                Raw X: <strong className="text-white">{workspace.binBytes ? cellLoc.rawInt : '--'}</strong>
              </span>
              <span>
                ผลลัพธ์:{' '}
                <strong className="text-purple-300">
                  {selectedCell ? selectedCell.boardValue : cellLoc.decodedXdfValue}{' '}
                  {activeTable.zAxis.unit}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={1}
                  aria-label="แก้ Raw Dec"
                  value={rawDecEditInput}
                  onChange={(e) => setRawDecEditInput(e.target.value)}
                  className="w-full min-w-0 rounded border border-purple-500/25 bg-[#0A0514] px-1.5 py-1 text-[11px] font-bold text-white focus:border-purple-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => commitCellCodeEdit('RAW')}
                  className="rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/40 px-1.5 py-1 text-[10px] font-bold text-purple-100 whitespace-nowrap"
                >
                  Raw
                </button>
              </div>

              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={0.5}
                  aria-label="แก้ค่าบอร์ด"
                  value={boardValEditInput}
                  onChange={(e) => setBoardValEditInput(e.target.value)}
                  className="w-full min-w-0 rounded border border-purple-500/25 bg-[#0A0514] px-1.5 py-1 text-[11px] font-bold text-purple-200 focus:border-purple-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => commitCellCodeEdit('BOARD')}
                  className="rounded bg-violet-600 hover:bg-violet-500 px-1.5 py-1 text-[10px] font-bold text-white whitespace-nowrap"
                >
                  ซิงค์
                </button>
              </div>
            </div>
          </div>

          {/* Scalars strip: Rev / Idle / Fan */}
          <div className="grid grid-cols-3 gap-1 font-mono-num text-[10px]">
            {scalarSummary.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => handleJumpToOffset(sc.addr)}
                className="rounded-md border border-purple-500/20 bg-[#06030C]/90 px-1.5 py-1 text-left hover:border-purple-400/50 transition-colors"
              >
                <span className="block text-[9px] text-neutral-400 truncate">
                  {sc.title} · 0x{sc.addr.toString(16).toUpperCase()}
                </span>
                <strong className="text-purple-200 block truncate">{sc.valText}</strong>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. ROM HEX DUMP (ALWAYS VISIBLE & INTERACTIVE) */}
      <div className="p-3 space-y-2 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Cpu className="h-3.5 w-3.5 text-purple-400 shrink-0" />
            <span className="text-[11px] font-bold text-white whitespace-nowrap">
              ROM Hex Dump
            </span>
          </div>

          <form onSubmit={handleJumpFormSubmit} className="flex items-center gap-1">
            <input
              type="text"
              aria-label="ไปยัง Offset Hex"
              value={jumpOffsetInput}
              onChange={(e) => setJumpOffsetInput(e.target.value)}
              placeholder="0x8240"
              className="w-16 rounded border border-purple-500/30 bg-[#06030C] px-1.5 py-0.5 font-mono-num text-[10px] text-purple-200 focus:border-purple-400 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="ค้นหา Offset"
              className="rounded border border-purple-500/35 bg-purple-500/15 hover:bg-purple-500/30 p-1 text-purple-200"
            >
              <Search className="h-3 w-3" />
            </button>
          </form>
        </div>

        {/* Quick Offset Jumps */}
        <div className="flex items-center gap-1 font-mono-num text-[10px] overflow-x-auto">
          <button
            type="button"
            onClick={() => handleJumpToOffset(0)}
            className="rounded border border-purple-500/25 bg-[#06030C] px-1.5 py-0.5 text-neutral-300 hover:text-white whitespace-nowrap"
          >
            Header
          </button>
          {cellLoc && (
            <>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.tableByteStart)}
                className="rounded border border-purple-500/25 bg-[#06030C] px-1.5 py-0.5 text-purple-300 hover:text-white whitespace-nowrap"
              >
                Base
              </button>
              <button
                type="button"
                onClick={() => handleJumpToOffset(cellLoc.cellOffset)}
                className="rounded border border-amber-500/35 bg-amber-950/30 px-1.5 py-0.5 text-amber-300 hover:text-white whitespace-nowrap"
              >
                Cell
              </button>
            </>
          )}
          {workspace.binBytes && (
            <button
              type="button"
              onClick={() =>
                handleJumpToOffset(Math.max(0, workspace.binBytes!.length - 64))
              }
              className="rounded border border-purple-500/25 bg-[#06030C] px-1.5 py-0.5 text-neutral-300 hover:text-white whitespace-nowrap"
            >
              Tail/CS
            </button>
          )}
        </div>

        {!workspace.binBytes ? (
          <div className="rounded-xl border border-purple-500/20 bg-[#05020A] p-3 text-center space-y-2">
            <p className="text-[11px] text-neutral-300">
              ยังไม่มีข้อมูล ROM ในพื้นที่ Hex Dump
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => void handlePullFromEcu()}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-2.5 py-1.5 text-[11px] font-bold text-white"
              >
                <Download className="h-3 w-3" />
                <span>ดึงจาก ECU</span>
              </button>
              <button
                type="button"
                onClick={handleInitModelRom}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 hover:bg-purple-500/25 px-2.5 py-1.5 text-[11px] font-bold text-purple-100"
              >
                <Sparkles className="h-3 w-3" />
                <span>โหลดฐาน ROM</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Scrollable Hex Matrix */}
            <div
              ref={hexContainerRef}
              data-vscroll="true"
              className={`rounded-xl border border-purple-500/25 bg-[#040208] p-1.5 font-mono-num overflow-y-auto overscroll-contain ${
                isExpanded ? 'max-h-[540px]' : 'max-h-[260px]'
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center gap-1 pb-1 mb-1 border-b border-purple-500/20 text-[9px] text-neutral-500">
                <span className="w-[46px] shrink-0">ADDR</span>
                <div className="flex-1 grid gap-0.5" style={{ gridTemplateColumns: `repeat(${bytesPerRow}, minmax(0, 1fr))` }}>
                  {Array.from({ length: bytesPerRow }, (_, i) => (
                    <span key={i} className="text-center">
                      {i.toString(16).toUpperCase().padStart(2, '0')}
                    </span>
                  ))}
                </div>
                {isExpanded && <span className="w-[105px] shrink-0 text-right">ASCII</span>}
              </div>

              <div className="space-y-0.5">
                {hexRows.map((row) => (
                  <div key={row.addr} className="flex items-center gap-1 text-[10px] leading-tight">
                    <span className="w-[46px] shrink-0 text-purple-400/80 font-semibold">
                      {row.addr.toString(16).toUpperCase().padStart(5, '0')}
                    </span>
                    <div
                      className="flex-1 grid gap-0.5"
                      style={{
                        gridTemplateColumns: `repeat(${bytesPerRow}, minmax(0, 1fr))`,
                      }}
                    >
                      {row.values.map((byteVal, idx) => {
                        const byteAddr = row.addr + idx;
                        const isCellByte =
                          cellLoc !== null &&
                          byteAddr >= cellLoc.cellOffset &&
                          byteAddr < cellLoc.cellOffset + cellLoc.byteLength;
                        const isTableByte =
                          cellLoc !== null &&
                          byteAddr >= cellLoc.tableByteStart &&
                          byteAddr <= cellLoc.tableByteEnd;
                        const isPickedByte = selectedHexByteAddr === byteAddr;

                        return (
                          <button
                            key={byteAddr}
                            type="button"
                            onClick={() => {
                              setSelectedHexByteAddr(byteAddr);
                              if (
                                activeTable &&
                                cellLoc &&
                                byteAddr >= cellLoc.tableByteStart &&
                                byteAddr <= cellLoc.tableByteEnd &&
                                onSelectCellCoord
                              ) {
                                const rel = byteAddr - cellLoc.tableByteStart;
                                const dims = getXdfTableDimensions(activeTable);
                                const { minorBytes, majorBytes } = getTableStrideBytes(activeTable);
                                const r = Math.floor(rel / majorBytes);
                                const c = Math.floor((rel % majorBytes) / minorBytes);
                                if (r >= 0 && r < dims.rows && c >= 0 && c < dims.cols) {
                                  onSelectCellCoord(r, c);
                                }
                              }
                            }}
                            className={`rounded-[3px] py-0.5 text-center transition-colors ${
                              isCellByte
                                ? 'bg-violet-600 text-white font-bold ring-1 ring-amber-300'
                                : isPickedByte
                                ? 'bg-amber-500/35 text-amber-200 font-bold ring-1 ring-amber-400'
                                : isTableByte
                                ? 'bg-purple-500/20 text-purple-100 hover:bg-purple-500/35'
                                : 'text-neutral-300 hover:bg-purple-900/30'
                            }`}
                          >
                            {byteVal.toString(16).toUpperCase().padStart(2, '0')}
                          </button>
                        );
                      })}
                    </div>
                    {isExpanded && (
                      <span className="w-[105px] shrink-0 text-right text-neutral-400 tracking-tight truncate">
                        {row.values.map(toAsciiChar).join('')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Paging + Direct Byte Hex Editor */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono-num">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setHexStartAddr((prev) => Math.max(0, prev - bytesPerRow * 6))
                  }
                  className="rounded border border-purple-500/30 bg-[#06030C] px-2 py-0.5 text-purple-200 hover:bg-purple-500/20"
                >
                  ▲ ขึ้น
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHexStartAddr((prev) =>
                      Math.min(
                        Math.max(0, workspace.binBytes!.length - bytesPerRow),
                        prev + bytesPerRow * 6
                      )
                    )
                  }
                  className="rounded border border-purple-500/30 bg-[#06030C] px-2 py-0.5 text-purple-200 hover:bg-purple-500/20"
                >
                  ▼ ลง
                </button>
              </div>

              {selectedHexByteAddr !== null &&
                selectedHexByteAddr < workspace.binBytes.length && (
                  <form
                    onSubmit={commitDirectHexByteEdit}
                    className="flex items-center gap-1"
                  >
                    <span className="text-neutral-400">
                      {formatHexOffset(selectedHexByteAddr, 4)}:
                    </span>
                    <input
                      type="text"
                      maxLength={2}
                      aria-label="แก้ค่า Hex Byte"
                      value={hexByteEditInput}
                      onChange={(e) => setHexByteEditInput(e.target.value.toUpperCase())}
                      className="w-9 rounded border border-purple-500/35 bg-[#06030C] px-1 py-0.5 text-center font-bold text-amber-300 focus:border-purple-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-violet-600 hover:bg-violet-500 px-1.5 py-0.5 font-bold text-white"
                    >
                      เขียน Hex
                    </button>
                  </form>
                )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
