import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  FileUp,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Usb,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  ChecksumValidationResult,
  ECM_DATABASE,
  formatChecksumHexString,
  lookupEcmByPartCode,
  lookupEcmDatabase,
  resolveAutoFlashParams,
  verifyBinMatchesConnectedEcu,
} from '../lib/hondaEcuFlash';
import { HONDA_110_160_TUNE_SPECS } from '../lib/hondaBinLibrary';
import {
  isWebSerialSupported,
  isWebUsbSupported,
} from '../lib/klineTransport';
import { submitFlashSessionLog } from '../lib/accessClient';
import { recommendXdfForBin } from '../lib/xdfMatcher';
import { EcuProfile, XdfLibraryItem } from '../types/remap';

interface HondaFlashPanelProps {
  kline: UseKlineAutoConnectReturn;
  activeEcuCode: string;
  ecuProfiles?: EcuProfile[];
  customXdfItems?: XdfLibraryItem[];
  activeXdfFileName?: string;
  activeTuningBin?: {
    binBytes: Uint8Array;
    binFileName: string;
    binModelLabel: string;
    binEcuType: number;
    startOffsetHex: string;
    checksumOffsetHex: string;
  } | null;
  onBinFileLoaded?: (info: {
    ecuCode: string;
    fileName: string;
    sizeBytes: number;
    bytes?: Uint8Array;
  }) => void;
  onClearBinFile?: (ecuCode: string) => void;
  onApplyXdf?: (xdf: XdfLibraryItem, openTuningAfter?: boolean) => void;
}

interface FlashPanelBinEntry {
  binBytes: Uint8Array;
  binFileName: string;
  binModelLabel: string;
  detectedEcuType: number;
  startOffsetHex: string;
  checksumOffsetHex: string;
}

const ROM_SIZE_OPTIONS_KB = [32, 48, 56, 64, 96, 128, 256, 368, 384, 512, 768, 1024];

const CHECKSUM_PRESETS = [
  { label: 'Auto (ตามไฟล์)', value: 'auto' },
  { label: '0x3FFF8 (256KB)', value: '0x3FFF8' },
  { label: '0x7FFF8 (512KB)', value: '0x7FFF8' },
  { label: '0xFFFF8 (1MB)', value: '0xFFFF8' },
  { label: '0xDFEF (56KB)', value: '0xDFEF' },
  { label: '0x9FEF (48KB K03/KYZ)', value: '0x9FEF' },
  { label: '0x7600 (48KB)', value: '0x7600' },
  { label: '0x7FEF (32KB KWW)', value: '0x7FEF' },
  { label: '0xB000 (128KB)', value: '0xB000' },
  { label: '0x0 (Base)', value: '0x0' },
];

function getModelDefaultFlashParams(ecuCode: string): {
  romSizeKb: number;
  checksumOffsetHex: string;
  startOffsetHex: string;
} {
  const spec = HONDA_110_160_TUNE_SPECS.find((s) => s.ecuCode === ecuCode);
  if (spec) {
    const romSizeKb = Math.max(16, Math.round(spec.romSizeBytes / 1024));
    if (spec.isShindengen) {
      return { romSizeKb, checksumOffsetHex: 'auto', startOffsetHex: '0x10000' };
    }
    const dbMatch =
      lookupEcmByPartCode(ecuCode) || lookupEcmByPartCode(spec.modelHeader);
    if (dbMatch && dbMatch.entry.checksum_offset !== 'auto') {
      const so = dbMatch.entry.start_offset
        ? `0x${dbMatch.entry.start_offset.replace(/^0x/i, '')}`
        : romSizeKb <= 48
          ? '0x4000'
          : '0x0';
      return {
        romSizeKb,
        checksumOffsetHex: formatChecksumHexString(dbMatch.entry.checksum_offset),
        startOffsetHex: so,
      };
    }
    const sizeMap: Record<number, string> = {
      32: '0x7FEF',
      48: '0x9FEF',
      56: '0xDFEF',
      64: '0x0',
      96: '0x0',
      128: '0xB000',
      256: '0x3FFF8',
      512: '0x7FFF8',
      1024: '0xFFFF8',
    };
    return {
      romSizeKb,
      checksumOffsetHex: sizeMap[romSizeKb] ?? '0x3FFF8',
      startOffsetHex: romSizeKb <= 48 ? '0x4000' : '0x0',
    };
  }
  const db = lookupEcmDatabase(ecuCode) ?? lookupEcmByPartCode(ecuCode)?.entry;
  if (db) {
    const isShin = db.type === 'SHINDENGEN';
    const romSizeKb = isShin ? 256 : db.start_offset === '0' ? 56 : 256;
    const so = db.start_offset
      ? `0x${db.start_offset.replace(/^0x/i, '')}`
      : isShin
        ? '0x10000'
        : romSizeKb <= 48
          ? '0x4000'
          : '0x0';
    return {
      romSizeKb,
      checksumOffsetHex: formatChecksumHexString(db.checksum_offset),
      startOffsetHex: so,
    };
  }
  return { romSizeKb: 256, checksumOffsetHex: '0x3FFF8', startOffsetHex: '0x0' };
}

function downloadBinFile(bytes: Uint8Array, fileName: string): void {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes.buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const HondaFlashPanel: React.FC<HondaFlashPanelProps> = ({
  kline,
  activeEcuCode,
  ecuProfiles = [],
  customXdfItems = [],
  activeXdfFileName = '',
  activeTuningBin = null,
  onBinFileLoaded,
  onClearBinFile,
  onApplyXdf,
}) => {
  const {
    autoConnectEnabled,
    setAutoConnectEnabled,
    debugMode,
    setDebugMode,
    headerMode,
    setHeaderMode,
    activeHeader,
    isConnected,
    isAutoScanning,
    isBusyReading,
    isReadingRom,
    isFlashing,
    isAntiSleepActive,
    stopAntiSleepHold,
    deviceLabel,
    ecmInfo,
    progress,
    lastError,
    logs,
    appendLog,
    connectAuto,
    connectInteractive,
    reReadEcmInfo,
    disconnect,
    startFlash,
    readRom,
    validateBinChecksum,
    fixBinChecksum,
    abortFlash,
  } = kline;

  const [binsByModel, setBinsByModel] = useState<
    Record<string, FlashPanelBinEntry>
  >({});
  const initialDefaults = getModelDefaultFlashParams(activeEcuCode);
  const [romSizeKb, setRomSizeKb] = useState<number>(initialDefaults.romSizeKb);
  const [customChecksumHex, setCustomChecksumHex] = useState<string>(
    initialDefaults.checksumOffsetHex
  );
  const [customStartHex, setCustomStartHex] = useState<string>(
    initialDefaults.startOffsetHex
  );
  const [checksumValidation, setChecksumValidation] =
    useState<ChecksumValidationResult | null>(null);
  const [confirmFlashOpen, setConfirmFlashOpen] = useState(false);
  const [flashFailed, setFlashFailed] = useState(false);
  const [flashSuccess, setFlashSuccess] = useState(false);
  const [forceRecovery, setForceRecovery] = useState(false);
  const [scooterFlashLock, setScooterFlashLock] = useState(true);
  const [selectedRecoveryEcmId, setSelectedRecoveryEcmId] = useState<string>('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [sendingConnectLog, setSendingConnectLog] = useState(false);
  const [connectLogSentMsg, setConnectLogSentMsg] = useState<string | null>(null);
  const lastTuningBinRef = useRef<Uint8Array | null>(null);
  const latestLogsRef = useRef(logs);
  latestLogsRef.current = logs;
  const latestErrorRef = useRef(lastError);
  latestErrorRef.current = lastError;
  const latestHeaderRef = useRef(activeHeader);
  latestHeaderRef.current = activeHeader;

  useEffect(() => {
    const nextTuningBytes = activeTuningBin?.binBytes ?? null;
    if (nextTuningBytes && nextTuningBytes !== lastTuningBinRef.current) {
      lastTuningBinRef.current = nextTuningBytes;
      setFlashSuccess(false);
      setFlashFailed(false);
      setConfirmFlashOpen(false);
      setBinsByModel((prev) => {
        if (!(activeEcuCode in prev)) return prev;
        const copy = { ...prev };
        delete copy[activeEcuCode];
        return copy;
      });
    } else if (!nextTuningBytes) {
      lastTuningBinRef.current = null;
    }
  }, [activeTuningBin?.binBytes, activeEcuCode]);

  const activeBin = binsByModel[activeEcuCode] ?? null;
  const binBytes = activeBin?.binBytes ?? activeTuningBin?.binBytes ?? null;
  const binFileName = activeBin?.binFileName ?? activeTuningBin?.binFileName ?? '';
  const binModelLabel = activeBin?.binModelLabel ?? activeTuningBin?.binModelLabel ?? '';
  const detectedEcuType = activeBin?.detectedEcuType ?? activeTuningBin?.binEcuType ?? 0;
  const startOffsetHex = activeBin?.startOffsetHex ?? activeTuningBin?.startOffsetHex ?? customStartHex;
  const checksumOffsetHex = activeBin?.checksumOffsetHex ?? customChecksumHex;
  const detectedBinKb =
    binBytes && binBytes.length >= 1024
      ? Math.max(16, Math.round(binBytes.length / 1024))
      : null;

  const canUseRecovery = true;
  const effectiveRecovery = forceRecovery || Boolean(ecmInfo?.isRecovery);

  const preFlashMatch = useMemo(
    () =>
      verifyBinMatchesConnectedEcu(binBytes, {
        ecmInfo,
        ecmId: ecmInfo?.ecmId,
        manufacturerHint: ecmInfo?.isForcedFallback ? undefined : ecmInfo?.manufacturerHint,
        binFileName,
        binModelLabel,
        forceRecovery: effectiveRecovery,
      }),
    [binBytes, ecmInfo, binFileName, binModelLabel, effectiveRecovery]
  );

  const autoUnlockKeyRef = useRef('');
  const matchSyncKey = `${ecmInfo?.ecmId ?? ''}:${binFileName}:${binBytes?.length ?? 0}:${preFlashMatch.status}`;
  useEffect(() => {
    if (preFlashMatch.blocked) {
      setScooterFlashLock(true);
      setConfirmFlashOpen(false);
      autoUnlockKeyRef.current = '';
      return;
    }
    if (preFlashMatch.autoUnlockScooter && matchSyncKey !== autoUnlockKeyRef.current) {
      autoUnlockKeyRef.current = matchSyncKey;
      setScooterFlashLock(false);
    }
  }, [matchSyncKey, preFlashMatch.autoUnlockScooter, preFlashMatch.blocked]);

  const isScooterBin = useMemo(() => {
    if (!binBytes) return false;
    if (preFlashMatch.isScooter) return true;
    const name = binFileName.toUpperCase();
    const model = binModelLabel.toUpperCase();
    return (
      detectedEcuType >= 3 ||
      name.includes('LEAD') ||
      name.includes('GIORNO') ||
      name.includes('CLICK') ||
      name.includes('PCX') ||
      name.includes('SCOOPY') ||
      name.includes('ADV') ||
      name.includes('SHINDENGEN') ||
      model.includes('LEAD') ||
      model.includes('GIORNO') ||
      model.includes('CLICK') ||
      model.includes('PCX') ||
      model.includes('SCOOPY') ||
      model.includes('ADV')
    );
  }, [binBytes, binFileName, binModelLabel, detectedEcuType, preFlashMatch.isScooter]);

  const isMismatchBlocked = Boolean(binBytes && preFlashMatch.blocked);
  const isFlashBlocked = isMismatchBlocked || (scooterFlashLock && isScooterBin);

  const topRecommendedXdf = useMemo(() => {
    if (!binBytes && !binFileName) return null;
    const recs = recommendXdfForBin({
      binFileName,
      binModelLabel,
      binSizeKb: detectedBinKb,
      activeEcuCode,
      customXdfItems,
      ecuProfiles,
      limit: 1,
    });
    return recs[0] ?? null;
  }, [
    binBytes,
    binFileName,
    binModelLabel,
    detectedBinKb,
    activeEcuCode,
    customXdfItems,
    ecuProfiles,
  ]);

  const romSizeOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...ROM_SIZE_OPTIONS_KB,
          romSizeKb,
          ...(detectedBinKb ? [detectedBinKb] : []),
        ])
      ).sort((a, b) => a - b),
    [romSizeKb, detectedBinKb]
  );

  useEffect(() => {
    if (binBytes && binBytes.length > 0) {
      const preferredCs = activeBin
        ? activeBin.checksumOffsetHex
        : activeTuningBin?.checksumOffsetHex;
      const auto = resolveAutoFlashParams(binBytes, preferredCs, activeEcuCode);
      setRomSizeKb(auto.romSizeKb);
      setCustomChecksumHex(auto.checksumOffsetHex);
      setCustomStartHex(auto.startOffsetHex);
    } else {
      const modelDef = getModelDefaultFlashParams(activeEcuCode);
      setRomSizeKb(modelDef.romSizeKb);
      setCustomChecksumHex(modelDef.checksumOffsetHex);
      setCustomStartHex(modelDef.startOffsetHex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binBytes, activeTuningBin?.checksumOffsetHex, activeTuningBin?.startOffsetHex, activeEcuCode]);

  useEffect(() => {
    setFlashFailed(false);
    setFlashSuccess(false);
    setForceRecovery(false);
    setConfirmFlashOpen(false);
  }, [activeEcuCode]);

  const lastRealEcmIdRef = useRef<string>('');
  useEffect(() => {
    const nextId = ecmInfo?.isForcedFallback ? '' : ecmInfo?.ecmId ?? '';
    if (nextId && nextId !== lastRealEcmIdRef.current) {
      lastRealEcmIdRef.current = nextId;
      setFlashFailed(false);
      setFlashSuccess(false);
      setConfirmFlashOpen(false);
    } else if (!nextId) {
      lastRealEcmIdRef.current = '';
    }
  }, [ecmInfo?.ecmId, ecmInfo?.isForcedFallback]);

  useEffect(() => {
    if (ecmInfo?.isRecovery) {
      setForceRecovery(true);
    }
  }, [ecmInfo?.isRecovery]);

  useEffect(() => {
    if (!binBytes) {
      setChecksumValidation(null);
      return;
    }
    setChecksumValidation(validateBinChecksum(binBytes, checksumOffsetHex));
  }, [binBytes, checksumOffsetHex, validateBinChecksum]);

  const setStartOffsetHex = (val: string) => {
    setCustomStartHex(val);
    setBinsByModel((prev) => {
      const cur = prev[activeEcuCode];
      if (cur) {
        return { ...prev, [activeEcuCode]: { ...cur, startOffsetHex: val } };
      }
      if (binBytes) {
        return {
          ...prev,
          [activeEcuCode]: {
            binBytes,
            binFileName: binFileName || 'flash.bin',
            binModelLabel,
            detectedEcuType,
            startOffsetHex: val,
            checksumOffsetHex,
          },
        };
      }
      return prev;
    });
  };

  const setChecksumOffsetHex = (val: string) => {
    setCustomChecksumHex(val);
    setBinsByModel((prev) => {
      const cur = prev[activeEcuCode];
      if (cur) {
        return { ...prev, [activeEcuCode]: { ...cur, checksumOffsetHex: val } };
      }
      if (binBytes) {
        return {
          ...prev,
          [activeEcuCode]: {
            binBytes,
            binFileName: binFileName || 'flash.bin',
            binModelLabel,
            detectedEcuType,
            startOffsetHex,
            checksumOffsetHex: val,
          },
        };
      }
      return prev;
    });
  };

  const loadBytesIntoSlot = (bytes: Uint8Array, fileName: string) => {
    const resolved = resolveAutoFlashParams(bytes, undefined, activeEcuCode);
    setRomSizeKb(resolved.romSizeKb);
    setCustomChecksumHex(resolved.checksumOffsetHex);
    setCustomStartHex(resolved.startOffsetHex);

    setBinsByModel((prev) => ({
      ...prev,
      [activeEcuCode]: {
        binBytes: bytes,
        binFileName: fileName,
        binModelLabel: resolved.modelLabel || '',
        detectedEcuType: resolved.ecuType,
        startOffsetHex: resolved.startOffsetHex,
        checksumOffsetHex: resolved.checksumOffsetHex,
      },
    }));
    onBinFileLoaded?.({
      ecuCode: activeEcuCode,
      fileName,
      sizeBytes: bytes.length,
      bytes,
    });
  };

  const handleClearSelectedBin = () => {
    setConfirmFlashOpen(false);
    setFlashFailed(false);
    setFlashSuccess(false);
    setChecksumValidation(null);
    setBinsByModel((prev) => {
      if (!(activeEcuCode in prev)) return prev;
      const next = { ...prev };
      delete next[activeEcuCode];
      return next;
    });
    onClearBinFile?.(activeEcuCode);
    appendLog('info', 'ล้างไฟล์ .BIN ที่เลือกไว้แล้ว — เลือกไฟล์ใหม่ได้ตามรหัสกล่องที่อ่านได้');
  };

  const handleSelectRecoveryEcm = (ecmId: string) => {
    setSelectedRecoveryEcmId(ecmId);
    setForceRecovery(true);
    const entry = ECM_DATABASE[ecmId];
    if (entry) {
      if (entry.start_offset !== 'auto') {
        setStartOffsetHex(entry.start_offset);
      }
      if (entry.checksum_offset !== 'auto') {
        setChecksumOffsetHex(formatChecksumHexString(entry.checksum_offset));
      }
      appendLog(
        'info',
        `[กู้กล่อง] ตั้งค่ารหัสกล่องกู้ ${ecmId} (${entry.part_code}) — กรุณาเลือกไฟล์ .BIN ของกล่องนี้ในขั้นที่ 2`
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    setConfirmFlashOpen(false);
    setFlashFailed(false);
    setFlashSuccess(false);
    loadBytesIntoSlot(bytes, file.name);
    appendLog('info', `[${activeEcuCode}] เลือกไฟล์: ${file.name} (${Math.round(bytes.length / 1024)} KB)`);
    e.target.value = '';
  };

  const handleStartFlashConfirmed = async () => {
    if (!isConnected || !binBytes || isFlashing || isReadingRom) return;
    setConfirmFlashOpen(false);
    setFlashSuccess(false);
    setFlashFailed(false);
    const startedAt = Date.now();
    const ok = await startFlash(binBytes, {
      startOffsetHex,
      checksumOffsetHex,
      forceRecovery: effectiveRecovery,
      fixChecksum: true,
      skipBlankBlocks: false,
      debug: debugMode,
      binFileName,
      ecmInfo,
    });
    if (ok) {
      setFlashFailed(false);
      setFlashSuccess(true);
      setForceRecovery(false);
    } else {
      setFlashSuccess(false);
      setFlashFailed(true);
    }
    // Wait briefly so final error/status/debug log entries settle in state before uploading session trace
    setTimeout(() => {
      void submitFlashSessionLog({
        vehicleModel:
          ecmInfo?.partCodeHint ||
          ecmInfo?.detectedSeriesLabel ||
          binModelLabel ||
          activeEcuCode ||
          '-',
        ecuCode: activeEcuCode || '-',
        ecmId: ecmInfo?.ecmId || '',
        headerMode,
        activeHeader: latestHeaderRef.current,
        recoveryMode: effectiveRecovery,
        fileName: binFileName || 'flash.bin',
        fileSizeKb: Math.max(1, Math.round(binBytes.length / 1024)),
        checksumOffsetHex,
        success: ok,
        errorMessage: ok ? '' : latestErrorRef.current || 'อัดไฟล์ไม่สำเร็จ',
        durationMs: Math.max(0, Date.now() - startedAt),
        logs: latestLogsRef.current.slice(0, 60).map((item) => item.text),
      }).catch(() => {});
    }, 120);
  };

  const handleSendConnectDiagLog = async () => {
    if (sendingConnectLog) return;
    setSendingConnectLog(true);
    setConnectLogSentMsg(null);
    try {
      await submitFlashSessionLog({
        vehicleModel: 'ECU_CONNECT_CHECK',
        ecuCode: activeEcuCode || '-',
        ecmId: ecmInfo?.ecmId || '',
        headerMode,
        activeHeader: latestHeaderRef.current,
        recoveryMode: effectiveRecovery,
        fileName: binFileName || 'CONNECT_DIAG',
        fileSizeKb: binBytes ? Math.max(1, Math.round(binBytes.length / 1024)) : 0,
        checksumOffsetHex,
        success: false,
        errorMessage:
          latestErrorRef.current ||
          (isConnected && ecmInfo?.isForcedFallback
            ? `ต่อสายแล้ว (${deviceLabel || 'OTG'}) แต่ ECU ไม่ตอบกลับ (Forced Fallback)`
            : 'เชื่อมต่อกล่องไม่สำเร็จ'),
        durationMs: 0,
        logs: latestLogsRef.current.slice(0, 80).map((item) => item.text),
      });
      setConnectLogSentMsg('ส่ง Log เชื่อมต่อให้แอดมินเรียบร้อยแล้ว');
      appendLog('ok', 'ส่ง Log วินิจฉัยการเชื่อมต่อให้แอดมินเรียบร้อย');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่ง Log ไม่สำเร็จ';
      setConnectLogSentMsg(`ส่งไม่สำเร็จ: ${msg}`);
    } finally {
      setSendingConnectLog(false);
    }
  };

  const handleStartReadRom = async () => {
    if (!isConnected || isFlashing || isReadingRom) return;
    setConfirmFlashOpen(false);
    setFlashSuccess(false);
    const result = await readRom({
      romSizeKb,
      checksumOffsetHex,
      debug: debugMode,
    });
    if (result.ok && result.bytes) {
      const idTag =
        ecmInfo?.ecmId && ecmInfo.ecmId !== '-' ? ecmInfo.ecmId : activeEcuCode;
      const dumpName = `${idTag}_dump_${romSizeKb}KB.bin`;
      loadBytesIntoSlot(result.bytes, dumpName);
      appendLog('ok', `ดูดไฟล์สำเร็จ: ${dumpName}`);
    }
  };

  const handleValidateChecksumClick = () => {
    if (!binBytes) return;
    const res = validateBinChecksum(binBytes, checksumOffsetHex);
    setChecksumValidation(res);
    appendLog(res.valid ? 'ok' : 'error', `[Checksum] ${res.message}`);
  };

  const handleFixChecksumAndSave = (downloadToo: boolean) => {
    if (!binBytes) return;
    const { fixedBytes, changed, afterValidation } = fixBinChecksum(
      binBytes,
      checksumOffsetHex
    );
    const fixedName = binFileName
      ? binFileName.replace(/(\.bin|\.rom)$/i, '') + '_fixed.bin'
      : `${activeEcuCode}_fixed.bin`;

    setBinsByModel((prev) => ({
      ...prev,
      [activeEcuCode]: {
        binBytes: fixedBytes,
        binFileName: binFileName || fixedName,
        binModelLabel: binModelLabel || 'Honda ECU BIN',
        detectedEcuType,
        startOffsetHex,
        checksumOffsetHex:
          checksumOffsetHex === 'auto'
            ? afterValidation.checksumOffsetHex
            : checksumOffsetHex,
      },
    }));
    setChecksumValidation(afterValidation);
    appendLog(
      'ok',
      `[Checksum] ${changed ? 'แก้ Checksum สำเร็จ' : 'Checksum ถูกต้องอยู่แล้ว'}`
    );
    if (downloadToo) {
      downloadBinFile(fixedBytes, fixedName);
    }
  };

  const serialOk = isWebSerialSupported();
  const usbOk = isWebUsbSupported();
  const isBusyPort = isFlashing || isReadingRom;
  const pct = progress?.percentage ? Math.round(progress.percentage * 100) : 0;

  return (
    <section
      id="honda-flash-panel"
      aria-label="อัดไฟล์ลงกล่อง ECU 3 ขั้นตอน"
      className="carbon-panel rounded-2xl border border-emerald-500/35 overflow-hidden shadow-[0_20px_50px_-15px_rgba(0,0,0,0.75)]"
    >
      {/* Simple Top Header */}
      <div className="carbon-black-surface flex items-center justify-between gap-3 border-b border-emerald-500/20 px-5 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="h-5 w-5 text-emerald-400 shrink-0" />
          <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
            อัดไฟล์ลงกล่อง (1 → 2 → 3)
          </h2>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono-num shrink-0">
          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-[160px]">{deviceLabel || 'ต่อสายแล้ว'}</span>
            </span>
          ) : isAutoScanning ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>กำลังหาสาย...</span>
            </span>
          ) : (
            <span className="text-neutral-400">รอต่อสาย OTG</span>
          )}
        </div>
      </div>

      {lastError && (
        <div className="mx-4 mt-4 rounded-xl border border-red-500/50 bg-red-950/40 p-3 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <p className="min-w-0">{lastError}</p>
        </div>
      )}

      {/* Flat 3-Step List Separated by Hairline Dividers */}
      <div className="divide-y divide-emerald-500/15">
        {/* STEP 1 */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold font-mono-num shrink-0 ${
                  isConnected
                    ? 'bg-emerald-500 text-[#030805]'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {isConnected ? '✓' : '1'}
              </span>
              <h3 className="text-sm font-bold text-white">ต่อสาย OTG &amp; เปิดกุญแจ ON</h3>
            </div>
            <p className="text-xs text-neutral-400 font-mono-num pl-8">
              {isConnected
                ? `ECM ID: ${ecmInfo?.ecmId || '-'} · แฟลชแล้ว ${ecmInfo ? ecmInfo.flashCount : '-'} ครั้ง · Header: ${headerMode === 'auto' ? `ออโต้ (${activeHeader})` : headerMode}`
                : serialOk || usbOk
                ? `ใช้สาย FTDI / CH340 เสียบแล้วกดต่อสาย · Header: ${headerMode === 'auto' ? 'ออโต้ (0x72 ↔ 0x7E)' : headerMode}`
                : 'กรุณาเปิดผ่าน Google Chrome บน Android หรือ PC'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
            {!isConnected ? (
              <>
                <button
                  type="button"
                  disabled={!serialOk && !usbOk}
                  onClick={() => void connectAuto()}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors min-h-[48px] whitespace-nowrap shrink-0 ${
                    serialOk || usbOk
                      ? 'bg-emerald-500 text-[#030605] hover:bg-emerald-400'
                      : 'bg-[#0b120e] text-neutral-500 cursor-not-allowed border border-emerald-500/15'
                  }`}
                >
                  <Usb className="h-4 w-4 shrink-0" />
                  <span>ต่อสาย OTG / USB</span>
                </button>
                {serialOk && (
                  <button
                    type="button"
                    onClick={() => void connectInteractive('SERIAL')}
                    className="rounded-lg px-2.5 py-2 text-xs font-semibold text-neutral-400 hover:text-white min-h-[44px] whitespace-nowrap"
                  >
                    พอร์ต PC
                  </button>
                )}
                {usbOk && (
                  <button
                    type="button"
                    onClick={() => void connectInteractive('USB_ALL')}
                    className="rounded-lg px-2.5 py-2 text-xs font-semibold text-neutral-400 hover:text-white min-h-[44px] whitespace-nowrap"
                  >
                    สายอื่นๆ
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isBusyReading || isBusyPort}
                  onClick={() => void reReadEcmInfo()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[#040906] px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:border-emerald-400 min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isBusyReading ? 'animate-spin' : ''}`} />
                  <span>ปลุกซ้ำ</span>
                </button>
                <button
                  type="button"
                  disabled={isBusyPort}
                  onClick={() => disconnect(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <span>ตัดสาย</span>
                </button>
              </>
            )}
          </div>
        </div>

        {(Boolean(lastError) || (isConnected && Boolean(ecmInfo?.isForcedFallback))) && (
          <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-0">
            <div className="rounded-xl border border-amber-500/45 bg-amber-950/30 p-3.5 space-y-2.5 text-xs text-amber-100">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-amber-200">
                    {lastError
                      ? 'เชื่อมต่อหรืออ่านกล่องไม่สำเร็จ'
                      : 'ต่อสายติดแล้ว แต่กล่อง ECU ยังไม่ตอบกลับ (Forced Fallback)'}
                  </p>
                  <p className="text-[11px] text-amber-100/80">
                    ตรวจสอบกุญแจ ON + ไฟ 12V เข้ากล่อง แล้วกดเปิด Debug & ปลุกซ้ำ หรือส่ง Log ให้แอดมินตรวจ TX/RX ได้ทันที
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusyReading || isBusyPort}
                    onClick={() => {
                      setDebugMode(true);
                      setAdvancedOpen(true);
                      if (isConnected) {
                        void reReadEcmInfo();
                      } else {
                        void connectAuto();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-[#050b08] hover:border-amber-300 px-3 py-2 text-xs font-bold text-amber-200 whitespace-nowrap min-h-[40px]"
                  >
                    <Bug className="h-3.5 w-3.5" />
                    <span>{isConnected ? 'เปิด Debug & ปลุกซ้ำ' : 'เปิด Debug & ต่อสายใหม่'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={sendingConnectLog}
                    onClick={() => void handleSendConnectDiagLog()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-3 py-2 text-xs font-bold text-[#040906] whitespace-nowrap min-h-[40px]"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{sendingConnectLog ? 'กำลังส่ง...' : 'ส่ง Log เชื่อมต่อให้แอดมิน'}</span>
                  </button>
                </div>
              </div>

              {connectLogSentMsg && (
                <p className="text-[11px] font-semibold text-emerald-300">{connectLogSentMsg}</p>
              )}

              {logs.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-[#020504]/90 p-2.5 max-h-32 overflow-y-auto space-y-1 font-mono-num text-[10px]">
                  {logs.slice(0, 8).map((entry, idx) => (
                    <div
                      key={idx}
                      className={
                        entry.type === 'error'
                          ? 'text-red-300 break-words'
                          : entry.type === 'ok'
                          ? 'text-emerald-300 break-words'
                          : 'text-amber-100/85 break-words'
                      }
                    >
                      {entry.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2 */}
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold font-mono-num shrink-0 ${
                    binBytes
                      ? 'bg-emerald-500 text-[#030805]'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {binBytes ? '✓' : '2'}
                </span>
                <h3 className="text-sm font-bold text-white">เลือกไฟล์ .BIN ที่จะอัด</h3>
              </div>

              <p
                className={`text-xs font-mono-num text-neutral-300 pl-8 ${
                  binBytes ? 'truncate' : 'leading-relaxed break-words'
                }`}
              >
                {binBytes ? (
                  <>
                    <strong className="text-white">{binFileName}</strong>
                    {' · '}
                    <span>{(binBytes.length / 1024).toFixed(0)} KB ({binBytes.length.toLocaleString()} B)</span>
                    {activeXdfFileName ? ` · XDF: ${activeXdfFileName}` : ''}
                  </>
                ) : isConnected && ecmInfo && !ecmInfo.isForcedFallback ? (
                  <span className="text-emerald-300">
                    รหัสกล่องที่อ่านได้:{' '}
                    <strong className="text-white">
                      {ecmInfo.partCodeHint || ecmInfo.detectedSeriesLabel || activeEcuCode}
                    </strong>
                    {ecmInfo.ecmId && ecmInfo.ecmId !== '-' ? ` (ECM ID: ${ecmInfo.ecmId})` : ''}
                    {' — '}กรุณาเลือกไฟล์ .BIN จากเครื่องหรือจากรายการด้านล่างให้ตรงกับรหัสกล่อง
                  </span>
                ) : (
                  <span className="text-neutral-400">
                    ยังไม่ได้เลือกไฟล์ .BIN — กดเลือกไฟล์จากเครื่อง หรือเลือกรายการด้านล่างตามรหัสกล่อง (ไม่กำหนดไฟล์อัตโนมัติ)
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
              <label className="inline-flex items-center gap-2 cursor-pointer rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-4 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/22 transition-colors min-h-[44px] whitespace-nowrap shrink-0">
                <FileUp className="h-4 w-4 shrink-0" />
                <span>{binFileName ? 'เปลี่ยนไฟล์ .BIN จากเครื่อง' : 'เลือกไฟล์ .BIN จากเครื่อง'}</span>
                <input
                  type="file"
                  accept=".bin,.rom"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {isConnected && !isBusyPort && (
                <button
                  type="button"
                  onClick={() => void handleStartReadRom()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-[#040906] px-3.5 py-2.5 text-xs font-semibold text-neutral-200 hover:border-emerald-400 min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>ดูดจากกล่อง</span>
                </button>
              )}

              {binBytes && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBinFile(binBytes, binFileName || `${activeEcuCode}.bin`)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/20 bg-[#040906] px-3 py-2.5 text-xs font-semibold text-neutral-300 hover:text-white min-h-[44px] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>บันทึก</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelectedBin}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 min-h-[44px] whitespace-nowrap shrink-0"
                  >
                    <X className="h-3.5 w-3.5 shrink-0" />
                    <span>ล้างไฟล์</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Automatic XDF Recommendation for Loaded .BIN */}
          {topRecommendedXdf && onApplyXdf && (
            <div className="ml-8 rounded-xl border border-emerald-500/25 bg-[#040906]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-neutral-300 truncate">
                  XDF แนะนำ: <strong className="font-mono-num text-emerald-300">{topRecommendedXdf.item.fileName}</strong>
                  {' · '}
                  <span className="text-neutral-400">{topRecommendedXdf.reason}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onApplyXdf(topRecommendedXdf.item, true)}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 min-h-[36px]"
              >
                ใช้ XDF นี้เปิดจูน
              </button>
            </div>
          )}
        </div>

        {/* STEP 3 */}
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold font-mono-num shrink-0 ${
                    flashSuccess
                      ? 'bg-emerald-500 text-[#030805]'
                      : effectiveRecovery
                      ? 'bg-amber-500 text-[#040906]'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {flashSuccess ? '✓' : '3'}
                </span>
                <h3 className="text-sm font-bold text-white">
                  {effectiveRecovery ? 'กู้กล่องค้าง (Recovery Mode)' : 'กดอัดไฟล์ลงกล่อง ECU'}
                </h3>
              </div>
              <div className="pl-8">
                <p className="text-xs text-neutral-400">
                  {binBytes && !preFlashMatch.blocked && preFlashMatch.status === 'MATCHED'
                    ? `✓ ${preFlashMatch.reason} · แก้ Checksum อัตโนมัติ`
                    : 'แก้ Checksum ให้อัตโนมัติก่อนอัดทุกครั้ง (--fix-checksum) · ป้องกันไฟล์ไม่ตรงกล่องก่อนลบ Flash'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
              {canUseRecovery && !isBusyPort && (
                <button
                  type="button"
                  onClick={() => setForceRecovery((v) => !v)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[44px] ${
                    effectiveRecovery
                      ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                      : 'border-amber-500/30 bg-[#040906] text-amber-300'
                  }`}
                >
                  {effectiveRecovery ? 'Recovery: เปิด' : 'ใช้ Recovery'}
                </button>
              )}

              {isBusyPort ? (
                <button
                  type="button"
                  onClick={abortFlash}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-bold text-white hover:bg-red-500 min-h-[48px] whitespace-nowrap shrink-0"
                >
                  <Square className="h-4 w-4 fill-current shrink-0" />
                  <span>ยกเลิก</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isConnected || !binBytes || isFlashBlocked}
                  onClick={() => setConfirmFlashOpen(true)}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold transition-colors min-h-[48px] whitespace-nowrap shrink-0 ${
                    isMismatchBlocked
                      ? 'bg-red-950/60 text-red-300 border border-red-500/50 cursor-not-allowed'
                      : isFlashBlocked
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 cursor-not-allowed'
                      : isConnected && binBytes
                      ? effectiveRecovery
                        ? 'bg-amber-500 text-[#040906] hover:bg-amber-400'
                        : 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-[#0b120e] text-neutral-500 cursor-not-allowed border border-emerald-500/15'
                  }`}
                >
                  <Play className="h-4 w-4 fill-current shrink-0" />
                  <span>
                    {isMismatchBlocked
                      ? 'บล็อก — ไฟล์ไม่ตรงกล่อง'
                      : isFlashBlocked
                      ? 'ล็อกอัดรถออโต้ (Locked)'
                      : effectiveRecovery
                      ? 'กู้กล่องและอัดซ้ำ'
                      : 'อัดลงกล่อง ECU'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {isMismatchBlocked && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-red-500/60 bg-red-950/45 p-3.5 flex items-start gap-2.5 text-xs text-red-100 leading-relaxed">
              <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold text-red-200">
                  ระบบป้องกันกล่องหลับ: บล็อกการอัดก่อนลบ Flash
                </p>
                <p>{preFlashMatch.reason}</p>
              </div>
            </div>
          )}

          {!isMismatchBlocked && isScooterBin && (
            <div
              className={`ml-0 sm:ml-8 rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                scooterFlashLock
                  ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                  : 'border-emerald-500/45 bg-emerald-950/25 text-emerald-100'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {scooterFlashLock ? (
                  <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                )}
                <span className="min-w-0 leading-relaxed">
                  {scooterFlashLock ? (
                    <>
                      <strong className="text-white">ล็อกรถออโต้ (Scooter Flash Lock): </strong>
                      {preFlashMatch.reason}
                    </>
                  ) : (
                    <>
                      <strong className="text-emerald-200">ปลดล็อกรถออโต้อัตโนมัติแล้ว · </strong>
                      {preFlashMatch.autoUnlockScooter
                        ? preFlashMatch.reason
                        : 'ปลดล็อกพร้อมอัดไฟล์ลงกล่อง ECU'}
                    </>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setScooterFlashLock((v) => !v)}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  scooterFlashLock
                    ? 'bg-amber-500 text-[#040906] hover:bg-amber-400'
                    : 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                }`}
              >
                {scooterFlashLock ? 'ปลดล็อกอัดรถออโต้' : 'ล็อกกลับ'}
              </button>
            </div>
          )}

          {isAntiSleepActive && !isBusyPort && isConnected && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-amber-400/55 bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className="h-4 w-4 text-amber-400 animate-pulse shrink-0" />
                <span className="min-w-0">
                  <strong className="text-white">กำลังเลี้ยงสัญญาณ 0x7E กันกล่องหลับต่อเนื่อง — </strong>
                  ห้ามถอดสายหรือปิดกุญแจ สามารถกดปุ่มกู้กล่อง/อัดซ้ำได้ทันที
                </span>
              </div>
              <button
                type="button"
                onClick={stopAntiSleepHold}
                className="rounded-lg border border-amber-400/40 bg-[#040906] px-3 py-1.5 text-xs font-semibold text-amber-200 hover:text-white whitespace-nowrap min-h-[36px]"
              >
                หยุดเลี้ยง 0x7E
              </button>
            </div>
          )}

          {confirmFlashOpen && !isBusyPort && (!isFlashBlocked) && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-red-500/45 bg-red-950/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-red-100">
                ห้ามถอดสายหรือปิดสวิตช์กุญแจระหว่างอัดจนกว่าจะครบ 100%
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmFlashOpen(false)}
                  className="rounded-lg border border-emerald-500/20 bg-[#050b08] px-4 py-2 text-xs text-neutral-300 hover:text-white min-h-[40px]"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartFlashConfirmed()}
                  className="rounded-lg bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-500 min-h-[40px]"
                >
                  ยืนยันเริ่มอัด
                </button>
              </div>
            </div>
          )}

          {flashSuccess && !isBusyPort && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 py-3 flex items-center gap-2 text-xs text-emerald-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                <strong className="text-white">อัดไฟล์สำเร็จ!</strong> ปิดกุญแจ OFF 3 วินาที แล้วเปิด ON ใหม่ก่อนสตาร์ท
              </span>
            </div>
          )}

          {flashFailed && !isBusyPort && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-amber-500/45 bg-amber-950/35 px-4 py-3 space-y-2.5 text-xs text-amber-100">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-semibold text-amber-200 break-words">
                    {lastError ? `อัดไม่สำเร็จ: ${lastError}` : 'อัดไม่สำเร็จ'}
                  </p>
                  {!effectiveRecovery && (
                    <p className="text-[11px] text-amber-100/80">
                      กดใช้ Recovery Mode เพื่อกู้กล่องและอัดซ้ำ หรือเปิด Debug ดูเฟรม TX/RX ได้ทันที
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!debugMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setDebugMode(true);
                        setAdvancedOpen(true);
                        setConfirmFlashOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-[#050b08] hover:border-amber-300 px-3 py-2 text-xs font-bold text-amber-200 whitespace-nowrap min-h-[40px]"
                    >
                      <Bug className="h-3.5 w-3.5" />
                      <span>เปิด Debug & อัดใหม่</span>
                    </button>
                  )}
                  {!effectiveRecovery && (
                    <button
                      type="button"
                      onClick={() => {
                        setForceRecovery(true);
                        setConfirmFlashOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-[#040906] whitespace-nowrap min-h-[40px]"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>เปิด Recovery Mode</span>
                    </button>
                  )}
                </div>
              </div>

              {logs.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-[#020504]/90 p-2.5 max-h-32 overflow-y-auto space-y-1 font-mono-num text-[10px]">
                  {logs.slice(0, 8).map((entry, idx) => (
                    <div
                      key={idx}
                      className={
                        entry.type === 'error'
                          ? 'text-red-300 break-words'
                          : entry.type === 'ok'
                          ? 'text-emerald-300 break-words'
                          : 'text-amber-100/85 break-words'
                      }
                    >
                      {entry.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {effectiveRecovery && !isBusyPort && (
            <div className="ml-0 sm:ml-8 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-3 text-xs">
              <div className="space-y-1 text-amber-100 leading-relaxed">
                <p className="font-bold text-amber-200 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>คำแนะนำก่อนอัดกู้กล่อง (Recovery Mode):</span>
                </p>
                <p className="text-[11px] text-amber-100/90 pl-5">
                  1. เลี้ยงไฟแบตเตอรี่ให้นิ่งที่ <strong className="text-white">12.2V–12.6V+</strong> (<strong className="text-amber-300">ห้ามโหลดไฟลงเหลือ 11V</strong> ถ้าแบตอ่อนให้คีบแบตพ่วงและถอดไฟหน้า/พัดลม)
                </p>
                <p className="text-[11px] text-amber-100/90 pl-5">
                  2. เปิดสวิตช์กุญแจ <strong className="text-white">ON</strong> ค้างไว้ (หากกล่องเงียบให้ปิด OFF 3 วิ → เปิด ON แล้วกด <strong className="text-white">ปลุกกล่องหลับซ้ำ</strong>)
                </p>
                <p className="text-[11px] text-amber-100/90 pl-5">
                  3. เลือกรหัสกล่องกู้และใช้ไฟล์ <strong className="text-white">.BIN ที่ตรงรุ่นกล่อง</strong> เท่านั้น จากนั้นกด <strong className="text-white">กู้กล่องและอัดซ้ำ</strong> (ห้ามสลับแอปหรือถอดสายจนครบ 100%)
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedRecoveryEcmId}
                  onChange={(e) => handleSelectRecoveryEcm(e.target.value)}
                  className="w-full rounded-lg border border-amber-500/40 bg-[#060b08] px-3 py-2 font-mono-num text-xs text-white focus:outline-none min-h-[40px]"
                >
                  <option value="">-- เลือกรหัสกล่องกู้ (ถ้ากล่องไม่ตอบ) --</option>
                  {Object.entries(ECM_DATABASE).map(([id, item]) => (
                    <option key={id} value={id}>
                      {id} · {item.part_code} ({item.type})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isBusyReading || isBusyPort || !isConnected}
                  onClick={() => void reReadEcmInfo(selectedRecoveryEcmId || undefined)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30 min-h-[40px]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isBusyReading ? 'animate-spin' : ''}`} />
                  <span>ปลุกกล่องหลับซ้ำ</span>
                </button>
              </div>
            </div>
          )}

          {(isBusyPort || progress) && (
            <div className="pl-0 sm:pl-8 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-neutral-300">
                <span>
                  {progress?.phase === 'pre-write'
                    ? `เตรียมกล่อง (${progress.countdown ?? 0}s)`
                    : progress?.phase === 'reading'
                    ? `ดูดไฟล์ ${((progress.bytesSent ?? 0) / 1024).toFixed(0)}/${((progress.totalBytes ?? 0) / 1024).toFixed(0)} KB`
                    : `กำลังอัด ${((progress?.bytesSent ?? 0) / 1024).toFixed(0)}/${((progress?.totalBytes ?? 0) / 1024).toFixed(0)} KB`}
                </span>
                <span className="text-emerald-300 font-bold">
                  {pct}%{progress?.speedKbs ? ` · ${progress.speedKbs.toFixed(1)} KB/s` : ''}
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-[#040906] overflow-hidden border border-emerald-500/25">
                <div
                  className={`h-full transition-all duration-150 ${
                    effectiveRecovery
                      ? 'bg-gradient-to-r from-amber-500 to-amber-300'
                      : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                  }`}
                  style={{
                    width: `${
                      progress?.phase === 'pre-write'
                        ? Math.min(
                            100,
                            Math.max(
                              0,
                              ((10 - (progress.countdown ?? 10)) / 10) * 100
                            )
                          )
                        : pct
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Advanced Settings & Logs */}
      <details
        open={advancedOpen}
        onToggle={(e) => setAdvancedOpen((e.currentTarget as HTMLDetailsElement).open)}
        className="border-t border-emerald-500/15 bg-[#040906]/75"
      >
        <summary className="cursor-pointer list-none select-none px-5 py-3 flex items-center justify-between gap-3 text-xs text-neutral-400 hover:text-white min-h-[44px]">
          <span className="inline-flex items-center gap-2 font-semibold">
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>ตั้งค่าขั้นสูง · Checksum · Log</span>
          </span>
          <span className="inline-flex items-center gap-2 font-mono-num text-[11px] shrink-0">
            <span>{romSizeKb} KB · {headerMode === 'auto' ? `Auto(${activeHeader})` : headerMode} · {checksumOffsetHex} · Log ({logs.length})</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </summary>

        <div className="p-4 pt-3 border-t border-emerald-500/15 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-neutral-400 block mb-1">ROM Size (--rom-size)</label>
              <select
                value={romSizeKb}
                onChange={(e) => setRomSizeKb(Number(e.target.value))}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906] px-2.5 py-2 font-mono-num text-xs text-white min-h-[40px]"
              >
                {romSizeOptions.map((kb) => (
                  <option key={kb} value={kb}>
                    {kb} KB {detectedBinKb === kb ? '(ตรงไฟล์)' : kb === 256 ? '(Default)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-neutral-400 block mb-1">Checksum Offset (--checksum)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={checksumOffsetHex}
                  onChange={(e) => setChecksumOffsetHex(e.target.value)}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906] px-2.5 py-2 font-mono-num text-xs text-white min-h-[40px]"
                />
                <select
                  aria-label="ชุดค่า Checksum"
                  value={
                    CHECKSUM_PRESETS.find(
                      (p) => p.value.toLowerCase() === checksumOffsetHex.toLowerCase()
                    )?.value ?? ''
                  }
                  onChange={(e) => {
                    if (e.target.value) setChecksumOffsetHex(e.target.value);
                  }}
                  className="w-24 rounded-lg border border-emerald-500/25 bg-[#040906] px-1.5 py-2 text-[11px] text-emerald-300 min-h-[40px]"
                >
                  <option value="">ชุดค่า</option>
                  {CHECKSUM_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-neutral-400 block mb-1">Start Offset (Hex)</label>
              <input
                type="text"
                value={startOffsetHex}
                disabled={!binBytes}
                onChange={(e) => setStartOffsetHex(e.target.value)}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906] px-2.5 py-2 font-mono-num text-xs text-white disabled:opacity-50 min-h-[40px]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-emerald-500/25 bg-[#050b08] p-0.5 gap-0.5">
              <span className="px-2 text-[11px] font-semibold text-neutral-400">
                ชุดหัว K-Line:
              </span>
              {([
                { id: 'auto', label: `ออโต้ (${activeHeader})` },
                { id: '0x72', label: '0x72' },
                { id: '0x7E', label: '0x7E' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isBusyPort}
                  onClick={() => {
                    setHeaderMode(opt.id);
                    appendLog(
                      'info',
                      opt.id === 'auto'
                        ? 'ปรับชุดหัว K-Line เป็นออโต้ (0x72 Diag ↔ 0x7E Flash)'
                        : `สลับชุดหัว K-Line เป็น ${opt.id}`
                    );
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold font-mono-num transition-colors min-h-[34px] whitespace-nowrap ${
                    headerMode === opt.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                      : 'text-neutral-400 hover:text-white border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={!binBytes}
              onClick={handleValidateChecksumClick}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#050b08] px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40 min-h-[40px]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>ตรวจ Checksum</span>
            </button>
            <button
              type="button"
              disabled={!binBytes}
              onClick={() => handleFixChecksumAndSave(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#050b08] px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40 min-h-[40px]"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>แก้ Checksum & ดาวน์โหลด</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoConnectEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold min-h-[40px] ${
                autoConnectEnabled
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-500/20 bg-[#050b08] text-neutral-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>เชื่อมสายอัตโนมัติ: {autoConnectEnabled ? 'เปิด' : 'ปิด'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDebugMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold min-h-[40px] ${
                debugMode
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-emerald-500/20 bg-[#050b08] text-neutral-400'
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              <span>Debug: {debugMode ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {checksumValidation && (
            <div className="rounded-lg border border-emerald-500/25 bg-[#050b08] px-3 py-2 text-xs font-mono-num text-neutral-300">
              {checksumValidation.message} · {checksumValidation.checksumOffsetHex} ({checksumValidation.currentHex} / {checksumValidation.expectedHex})
            </div>
          )}

          <div className="rounded-lg border border-emerald-500/20 bg-[#020504] p-3 h-36 overflow-y-auto space-y-1 font-mono-num text-[11px]">
            {logs.length === 0 ? (
              <p className="text-neutral-500">ยังไม่มี Log การเชื่อมต่อ</p>
            ) : (
              logs.map((entry, idx) => (
                <div
                  key={idx}
                  className={
                    entry.type === 'error'
                      ? 'text-red-400 flex items-center gap-1.5'
                      : entry.type === 'ok'
                      ? 'text-emerald-400'
                      : 'text-emerald-300/90'
                  }
                >
                  {entry.type === 'error' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                  <span>{entry.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </details>
    </section>
  );
};
