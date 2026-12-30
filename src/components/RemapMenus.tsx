import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Cable,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  FileUp,
  FolderCheck,
  Gauge,
  Palette,
  Play,
  Radio,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  ShieldAlert,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import { TableColorGradientConfig } from '../utils/themeColors';
import {
  DtcFaultCode,
  EcuProfile,
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
  TuneFileItem,
  XdfLibraryItem,
} from '../types/remap';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import { Tuning2DBarComparison } from './Tuning2DBarComparison';
import {
  HONDA_110_160_TUNE_SPECS,
  findHondaTuneSpec,
  generateTunableHondaRom,
} from '../lib/hondaBinLibrary';
import {
  HondaEcuFlasher,
  resolveAutoFlashParams,
  verifyBinMatchesConnectedEcu,
} from '../lib/hondaEcuFlash';
import { parseXdfXml } from '../lib/xdfParser';
import {
  detectEcuCodeFromXdf,
  matchesHondaSearchQuery,
} from '../lib/xdfMatcher';
import { formatFuelValue } from '../utils/storage';
import { HondaFlashPanel } from './HondaFlashPanel';
import { KlineLogComparePanel } from './KlineLogComparePanel';
import { LiveAfrTableGrid } from './LiveAfrTableGrid';
import { TuningHeatmapGrid } from './TuningHeatmapGrid';
import { RemapSignalPreview } from './RemapSignalPreview';
import {
  SelectedTuningCellInfo,
  SyncTuningLayer,
  decodeBinToMapAndScalars,
  getRecommendedRomSizeKb,
  resolveXdfForWorkspace,
} from '../lib/romCodeSync';
import { SensorDisablerPanel } from './SensorDisablerPanel';
import { EngineAutoTuneBuilder } from './EngineAutoTuneBuilder';
import { useAccess } from './AccessProvider';
import { AdminVaultUploaderPanel } from './AdminVaultUploaderPanel';
import { BinXdfLibraryBrowser } from './BinXdfLibraryBrowser';
import type { SharedVaultFileRecord } from '../lib/accessClient';
import { loadBinBlob } from '../utils/binBlobStore';
import type { AfRealtimeDelayMs } from '../hooks/useBwjTelemetry';
import { resolveCalibratedAfr } from '../lib/scooterAfHelper';
import { resolveAfrGaugeVisual } from '../lib/afrGaugeVisuals';
import { EcuStatusReadCard, LatestReadEcuSnapshot } from './EcuStatusReadCard';

export interface LoadedBinEntry {
  fileName: string;
  sizeBytes: number;
}

interface Menu1VaultProps {
  files: TuneFileItem[];
  ecuProfiles: EcuProfile[];
  activeEcuCode: string;
  otgConnected: boolean;
  kline: UseKlineAutoConnectReturn;
  customBinBytes?: Uint8Array | null;
  savedBinBlobs?: Record<string, Uint8Array>;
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
  onAddFile: (file: TuneFileItem) => void;
  onDeleteFile: (id: string) => void;
  onFlashFile: (file: TuneFileItem) => void;
  onOpenInTuning: (file: TuneFileItem) => void;
  onSelectSavedBinForFlash?: (file: TuneFileItem) => void;
  onClearBinFile?: (ecuCode: string) => void;
  onSelectEcuCode?: (ecuCode: string) => void;
  onBinFileLoaded?: (info: { ecuCode: string; fileName: string; sizeBytes: number; bytes?: Uint8Array }) => void;
  onUploadCustomBin?: (ecuCode: string, bytes: Uint8Array, fileName: string, fileId?: string) => void;
  onAddXdfItem?: (item: XdfLibraryItem) => void;
  onDeleteXdfItem?: (id: string) => void;
  onApplyXdf?: (item: XdfLibraryItem, openTuningAfter?: boolean) => void;
  sharedVaultFiles?: SharedVaultFileRecord[];
  onRefreshSharedVault?: () => Promise<void> | void;
  onSharedVaultChanged?: (files: SharedVaultFileRecord[]) => void;
  onEnsureSharedBinBytes?: (fileId: string) => Promise<Uint8Array | null>;
  onEnsureSharedXdfXml?: (item: XdfLibraryItem) => Promise<string>;
  onRebuildSavedBin?: (file: TuneFileItem) => Uint8Array | null;
  activeAccentHex?: string;
  onToggleColorPicker?: () => void;
  latestReadEcu?: LatestReadEcuSnapshot | null;
  onClearLatestReadEcu?: () => void;
  onOpenWirelessModal?: () => void;
  onOpenWirelessFlash?: () => void;
  wasLastPreFlashCancelled?: () => boolean;
  focusSavedSeq?: number;
  onGoToTuningLibrary?: () => void;
}

export const Menu1Vault: React.FC<Menu1VaultProps> = ({
  files,
  ecuProfiles,
  activeEcuCode,
  otgConnected,
  kline,
  customBinBytes = null,
  savedBinBlobs = {},
  customXdfItems = [],
  activeXdfFileName = '',
  activeTuningBin = null,
  onAddFile,
  onDeleteFile,
  onFlashFile,
  onOpenInTuning,
  onSelectSavedBinForFlash,
  onClearBinFile,
  onSelectEcuCode,
  onBinFileLoaded,
  onUploadCustomBin,
  onAddXdfItem,
  onDeleteXdfItem,
  onApplyXdf,
  sharedVaultFiles,
  onRefreshSharedVault,
  onSharedVaultChanged,
  onEnsureSharedBinBytes,
  onEnsureSharedXdfXml,
  onRebuildSavedBin,
  activeAccentHex = '#10b981',
  onToggleColorPicker,
  latestReadEcu = null,
  onClearLatestReadEcu,
  onOpenWirelessModal,
  onOpenWirelessFlash,
  wasLastPreFlashCancelled,
  focusSavedSeq = 0,
  onGoToTuningLibrary,
}) => {
  const { accessState } = useAccess();
  const isAdmin = accessState.isAdmin;
  const [flashingId, setFlashingId] = useState<string | null>(null);
  const [flashProgress, setFlashProgress] = useState<number>(0);
  const [flashStatusText, setFlashStatusText] = useState<string | null>(null);
  const [failedFlashFile, setFailedFlashFile] = useState<TuneFileItem | null>(null);

  // Focused saved-file picker right below HondaFlashPanel step 2
  const [vaultTab, setVaultTab] = useState<'SAVED' | 'ADMIN'>('SAVED');
  const [vaultSearchQuery, setVaultSearchQuery] = useState('');
  const [loadedFlashId, setLoadedFlashId] = useState<string | null>(null);

  // Easy Customer Mode vs Pro Mode (persisted locally, defaults to EASY for customers)
  const [uiMode, setUiMode] = useState<'EASY' | 'PRO'>(() => {
    try {
      const saved = window.localStorage.getItem('bwj_flash_ui_mode');
      return saved === 'PRO' ? 'PRO' : 'EASY';
    } catch {
      return 'EASY';
    }
  });
  const [easyOnlyMatching, setEasyOnlyMatching] = useState(true);
  const [easySelectedId, setEasySelectedId] = useState<string | null>(null);
  const [easyFlashSuccess, setEasyFlashSuccess] = useState<string | null>(null);

  const handleSetUiMode = (mode: 'EASY' | 'PRO') => {
    setUiMode(mode);
    try {
      window.localStorage.setItem('bwj_flash_ui_mode', mode);
      window.dispatchEvent(new CustomEvent('bwj-ui-mode-change', { detail: mode }));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const syncUiMode = (event: Event) => {
      const custom = event as CustomEvent<'EASY' | 'PRO'>;
      if (custom.detail === 'EASY' || custom.detail === 'PRO') {
        setUiMode(custom.detail);
        return;
      }
      try {
        const saved = window.localStorage.getItem('bwj_flash_ui_mode');
        setUiMode(saved === 'PRO' ? 'PRO' : 'EASY');
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('bwj-ui-mode-change', syncUiMode);
    window.addEventListener('storage', syncUiMode);
    return () => {
      window.removeEventListener('bwj-ui-mode-change', syncUiMode);
      window.removeEventListener('storage', syncUiMode);
    };
  }, []);

  useEffect(() => {
    if (focusSavedSeq > 0) {
      setVaultTab('SAVED');
      document.getElementById('saved-vault-picker')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [focusSavedSeq]);

  useEffect(() => {
    setFailedFlashFile(null);
  }, [activeEcuCode]);

  useEffect(() => {
    if (!activeTuningBin?.binBytes) {
      setLoadedFlashId(null);
    }
  }, [activeTuningBin?.binBytes]);

  const personalSavedFiles = useMemo(
    () => files.filter((f) => f.isUserSaved && !f.id.startsWith('vf_')),
    [files]
  );

  const adminVaultFiles = useMemo(
    () => files.filter((f) => f.id.startsWith('vf_')),
    [files]
  );

  const trimmedVaultQuery = vaultSearchQuery.trim().toLowerCase();
  const visibleVaultFiles = useMemo(() => {
    const base = vaultTab === 'SAVED' ? personalSavedFiles : adminVaultFiles;
    if (!trimmedVaultQuery) return base;
    return base.filter((f) => {
      const text = `${f.fileName} ${f.ecuCode} ${f.stageLabel} ${f.notes} ${f.binModelLabel ?? ''}`;
      return matchesHondaSearchQuery(text, trimmedVaultQuery);
    });
  }, [vaultTab, personalSavedFiles, adminVaultFiles, trimmedVaultQuery]);

  // Connected real ECU info (ignore fallback/unidentified placeholder codes)
  const connectedPartHint =
    kline.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback
      ? (kline.ecmInfo.partCodeHint || kline.ecmInfo.detectedSeriesLabel || '').trim()
      : '';

  const normalizeEcuToken = (raw: string) =>
    raw
      .toUpperCase()
      .replace(/^(KEIHIN|SHINDENGEN)[-_\s]*/i, '')
      .replace(/^(38770|30400)[-_\s]*/i, '')
      .replace(/[^A-Z0-9]/g, '');

  const isFileMatchingConnectedEcu = (file: TuneFileItem): boolean | null => {
    if (!connectedPartHint) return null;
    const target = normalizeEcuToken(connectedPartHint);
    if (!target) return null;
    const fileCode = normalizeEcuToken(file.ecuCode || '');
    const fileName = normalizeEcuToken(file.fileName || '');
    const shortTarget = target.slice(0, 3);
    if (fileCode && (fileCode.includes(target) || target.includes(fileCode))) return true;
    if (shortTarget.length >= 3 && (fileCode.includes(shortTarget) || fileName.includes(shortTarget))) {
      return true;
    }
    return false;
  };

  const getEasyThaiTitle = (file: TuneFileItem): string => {
    const matchedProfile = ecuProfiles.find(
      (p) => p.code.toUpperCase() === (file.ecuCode || '').toUpperCase()
    );
    const modelName = file.binModelLabel || matchedProfile?.modelName || file.ecuCode;
    const stageShort = file.stageLabel ? ` · ${file.stageLabel}` : '';
    return `${modelName}${stageShort}`;
  };

  const easyBaseFiles = vaultTab === 'SAVED' ? personalSavedFiles : adminVaultFiles;
  const easyFilteredFiles = useMemo(() => {
    if (!connectedPartHint || !easyOnlyMatching) return easyBaseFiles;
    return easyBaseFiles.filter((f) => isFileMatchingConnectedEcu(f) === true);
  }, [easyBaseFiles, connectedPartHint, easyOnlyMatching]);

  const easySelectedFile = useMemo(() => {
    const pool = easyFilteredFiles;
    if (easySelectedId) {
      const found = pool.find((f) => f.id === easySelectedId);
      if (found) return found;
    }
    if (loadedFlashId) {
      const found = pool.find((f) => f.id === loadedFlashId);
      if (found) return found;
    }
    return null;
  }, [easyFilteredFiles, easySelectedId, loadedFlashId]);

  const easySelectedMismatch = easySelectedFile
    ? isFileMatchingConnectedEcu(easySelectedFile) === false
    : false;

  const liveFlashPercent =
    flashingId || kline.isFlashing
      ? Math.max(
          5,
          Math.min(
            99,
            typeof kline.progress?.percentage === 'number' && Number.isFinite(kline.progress.percentage)
              ? Math.round(kline.progress.percentage)
              : flashProgress
          )
        )
      : flashProgress;

  const selectFileIntoFlasher = (file: TuneFileItem) => {
    if (!onSelectSavedBinForFlash) return;
    onSelectSavedBinForFlash(file);
    setLoadedFlashId(file.id);
    setFlashStatusText(
      `เลือก ${file.fileName} เข้าขั้นที่ 2 ด้านบนแล้ว — กด "อัดลงกล่อง ECU" ได้เลย`
    );
    document.getElementById('honda-flash-panel')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const resolveBytesForVaultFile = async (
    file: TuneFileItem
  ): Promise<{
    bytes: Uint8Array | null;
    startOffsetHex?: string;
    checksumOffsetHex?: string;
  }> => {
    let bytesToFlash: Uint8Array | null = null;
    let startOff: string | undefined = file.startOffsetHex;
    let csOff: string | undefined = file.checksumOffsetHex;

    if (savedBinBlobs[file.id] && savedBinBlobs[file.id].length > 0) {
      bytesToFlash = savedBinBlobs[file.id];
    } else {
      const idbBytes = await loadBinBlob(file.id);
      if (idbBytes && idbBytes.length > 0) {
        bytesToFlash = idbBytes;
      } else if (file.id.startsWith('vf_') && onEnsureSharedBinBytes) {
        bytesToFlash = await onEnsureSharedBinBytes(file.id);
      } else if (file.isUserSaved && onRebuildSavedBin) {
        bytesToFlash = onRebuildSavedBin(file);
      } else {
        const spec = findHondaTuneSpec(file.id, file.ecuCode);
        if (spec) {
          const pkg = generateTunableHondaRom(spec);
          bytesToFlash = pkg.binBytes;
          startOff = startOff || pkg.startOffsetHex;
          csOff = csOff || pkg.checksumOffsetHex;
        } else if (customBinBytes && customBinBytes.length > 0 && file.ecuCode === activeEcuCode) {
          bytesToFlash = customBinBytes;
        } else if (
          activeTuningBin?.binBytes &&
          activeTuningBin.binBytes.length > 0 &&
          file.ecuCode === activeEcuCode
        ) {
          bytesToFlash = activeTuningBin.binBytes;
          startOff = startOff || activeTuningBin.startOffsetHex;
          csOff = csOff || activeTuningBin.checksumOffsetHex;
        } else if (onRebuildSavedBin) {
          bytesToFlash = onRebuildSavedBin(file);
        }
      }
    }

    if (bytesToFlash && bytesToFlash.length > 0) {
      const resolved = resolveAutoFlashParams(bytesToFlash, csOff, file.ecuCode);
      if (!startOff || /^auto$/i.test(startOff)) startOff = resolved.startOffsetHex;
      if (!csOff || /^auto$/i.test(csOff)) csOff = resolved.checksumOffsetHex;
    }

    return { bytes: bytesToFlash, startOffsetHex: startOff, checksumOffsetHex: csOff };
  };

  const startFlash = async (file: TuneFileItem, useRecovery = false) => {
    if (!kline.isConnected || flashingId || kline.isFlashing) {
      setFlashStatusText('กรุณาต่อสาย OTG ในขั้นที่ 1 ด้านบนก่อนอัดไฟล์');
      return;
    }
    setFlashingId(file.id);
    setFailedFlashFile(null);
    setFlashProgress(15);
    setFlashStatusText(
      useRecovery
        ? `กำลังกู้กล่องด้วย Recovery Mode: ${file.fileName}...`
        : `กำลังแก้ Checksum อัตโนมัติและอัด ${file.fileName} ลงกล่อง...`
    );

    const { bytes: bytesToFlash, startOffsetHex: startOff, checksumOffsetHex: csOff } =
      await resolveBytesForVaultFile(file);

    if (!bytesToFlash || bytesToFlash.length === 0) {
      setFlashStatusText('ไม่พบข้อมูลไฟล์ .BIN ของรายการนี้ กรุณาเลือกไฟล์จากเครื่องในขั้นที่ 2');
      setFlashingId(null);
      return;
    }

    try {
      const ok = await kline.startFlash(bytesToFlash, {
        startOffsetHex: startOff,
        checksumOffsetHex: csOff,
        forceRecovery: useRecovery || Boolean(kline.ecmInfo?.isRecovery),
        fixChecksum: true,
        binFileName: file.fileName,
        ecmInfo: kline.ecmInfo,
      });
      setFlashProgress(ok ? 100 : 0);
      if (ok) {
        const displayName = getEasyThaiTitle(file);
        setFlashStatusText(
          `อัดไฟล์ ${file.fileName} สำเร็จ! ปิดกุญแจ 3 วินาที แล้วเปิดใหม่ก่อนสตาร์ท`
        );
        setEasyFlashSuccess(displayName);
        setFailedFlashFile(null);
        onFlashFile(file);
      } else if (wasLastPreFlashCancelled?.()) {
        setFlashStatusText(
          'ยกเลิกการอัดไฟล์ก่อนยืนยันปิด-เปิดกุญแจ (ยังไม่ได้เขียนข้อมูลลงกล่อง)'
        );
        setEasyFlashSuccess(null);
        setFailedFlashFile(null);
      } else {
        setFlashStatusText(
          `อัดไฟล์ ${file.fileName} ไม่สำเร็จ — กดปุ่ม Recovery Mode เพื่อกู้กล่องและอัดซ้ำได้`
        );
        setEasyFlashSuccess(null);
        setFailedFlashFile(file);
      }
    } finally {
      setFlashingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Header + Model Picker */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-emerald-400">
            เมนูย่อย 1.1 · ภายใต้เมนู 1 ปรับจูนเครื่องยนต์ &amp; จัดการไฟล์ BIN / XDF
          </p>
          <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white">
            1.1 คลังไฟล์จูน &amp; อัดไฟล์ BIN / XDF
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Easy Customer / Pro Mode Switch */}
          <div
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-[#040906] p-1 shrink-0"
            role="tablist"
            aria-label="เลือกรูปแบบหน้าจออัดไฟล์"
          >
            <button
              type="button"
              role="tab"
              aria-selected={uiMode === 'EASY'}
              onClick={() => handleSetUiMode('EASY')}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                uiMode === 'EASY'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              ลูกค้า (ง่าย)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={uiMode === 'PRO'}
              onClick={() => handleSetUiMode('PRO')}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                uiMode === 'PRO'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              ช่างจูน (ขั้นสูง)
            </button>
          </div>

          {uiMode === 'PRO' && (
            <>
              <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-[#040906] px-3.5 py-2 text-xs font-semibold text-white min-h-[44px] max-w-full">
                {activeTuningBin?.binFileName ? (
                  <FileCode2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : kline.isConnected ? (
                  <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Cable className="h-4 w-4 text-neutral-400 shrink-0" />
                )}
                <span className="truncate font-mono-num">
                  {activeTuningBin?.binFileName
                    ? `ไฟล์กล่อง: ${activeTuningBin.binFileName}`
                    : kline.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback
                    ? `กล่อง ECU: ${kline.ecmInfo.partCodeHint || kline.ecmInfo.detectedSeriesLabel || activeEcuCode} (${kline.ecmInfo.ecmId})`
                    : kline.isConnected
                    ? 'ต่อสาย OTG แล้ว · รอเชื่อมไฟล์จากกล่องหรือเลือก .BIN'
                    : 'รอเชื่อมกล่อง ECU หรือเลือกไฟล์ .BIN'}
                </span>
              </div>

              {onOpenWirelessFlash && (
                <button
                  type="button"
                  onClick={onOpenWirelessFlash}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-bold text-sky-200 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <Radio className="h-3.5 w-3.5 shrink-0" />
                  <span>อัดไฟล์ไร้สาย (คำสั่งล็อก)</span>
                </button>
              )}

              {onToggleColorPicker && (
                <button
                  type="button"
                  onClick={onToggleColorPicker}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <Palette className="h-3.5 w-3.5 shrink-0" />
                  <span>สีหัวข้อ 1.1</span>
                  <span
                    className="h-3 w-3 rounded-sm border border-white/25"
                    style={{ backgroundColor: activeAccentHex }}
                    aria-hidden="true"
                  />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {uiMode === 'EASY' ? (
        <div className="space-y-4">
          {/* Step 1: Connect OTG */}
          <section className="rounded-2xl border border-emerald-500/30 carbon-panel p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-emerald-400">ขั้นตอนที่ 1</p>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  {kline.isConnected ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  ) : (
                    <Cable className="h-5 w-5 text-amber-300 shrink-0" />
                  )}
                  <span>
                    {kline.isConnected ? 'ต่อสาย OTG เรียบร้อย' : 'ยังไม่ได้ต่อสาย OTG'}
                  </span>
                </h2>
                <p className="text-xs text-neutral-300">
                  {kline.isConnected && connectedPartHint
                    ? `ตรวจพบกล่อง: ${connectedPartHint}${kline.ecmInfo?.ecmId ? ` · รหัส ${kline.ecmInfo.ecmId}` : ''}`
                    : kline.isConnected
                    ? 'เปิดกุญแจ ON ไว้ แล้วเลือกไฟล์ในขั้นตอนที่ 2'
                    : 'เปิดกุญแจรถ ON เสียบสาย OTG แล้วกดปุ่มต่อสาย'}
                </p>
              </div>

              <button
                type="button"
                disabled={Boolean(flashingId) || kline.isFlashing}
                onClick={() =>
                  void (kline.isConnected ? kline.disconnect() : kline.connectAuto())
                }
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition-colors min-h-[48px] whitespace-nowrap shrink-0 ${
                  kline.isConnected
                    ? 'border border-emerald-500/40 bg-[#050b08] text-emerald-200 hover:bg-emerald-500/15'
                    : 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400'
                }`}
              >
                <Cable className="h-4 w-4 shrink-0" />
                <span>{kline.isConnected ? 'ตัดการเชื่อมต่อ' : 'ต่อสาย OTG'}</span>
              </button>
            </div>
          </section>

          {/* Step 2: Pick Matching File */}
          <section
            id="saved-vault-picker"
            className="rounded-2xl border border-emerald-500/30 carbon-panel p-4 sm:p-5 space-y-3.5 scroll-mt-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <p className="text-xs font-semibold text-emerald-400">ขั้นตอนที่ 2</p>
                <h2 className="font-display text-lg font-bold text-white">เลือกไฟล์ที่จะอัด</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/25 bg-[#040906] p-1">
                  <button
                    type="button"
                    onClick={() => setVaultTab('SAVED')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                      vaultTab === 'SAVED'
                        ? 'bg-emerald-500 text-[#04110A]'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    คลังบันทึกไฟล์ ({personalSavedFiles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVaultTab('ADMIN')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                      vaultTab === 'ADMIN'
                        ? 'bg-emerald-500 text-[#04110A]'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    ไฟล์พร้อมใช้ ({adminVaultFiles.length})
                  </button>
                </div>

                {connectedPartHint && (
                  <button
                    type="button"
                    onClick={() => setEasyOnlyMatching((prev) => !prev)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[44px] ${
                      easyOnlyMatching
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                        : 'border-emerald-500/25 bg-[#040906] text-neutral-300 hover:text-white'
                    }`}
                  >
                    {easyOnlyMatching ? 'เฉพาะรุ่นกล่องนี้' : 'แสดงทุกรุ่น'}
                  </button>
                )}
              </div>
            </div>

            {easyFilteredFiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-500/25 bg-[#040906]/70 px-4 py-6 text-center space-y-3">
                <p className="text-sm text-neutral-300">
                  {connectedPartHint && easyOnlyMatching && easyBaseFiles.length > 0
                    ? `ไม่พบไฟล์ที่ตรงกับกล่อง ${connectedPartHint} ในแท็บนี้`
                    : vaultTab === 'SAVED'
                    ? 'ยังไม่มีไฟล์ในคลังบันทึกไฟล์ — ไปปรับจูนและบันทึกไฟล์ในหน้า 1 ก่อนครับ'
                    : 'ยังไม่มีไฟล์พร้อมใช้ในคลังแอดมิน'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {connectedPartHint && easyOnlyMatching && easyBaseFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEasyOnlyMatching(false)}
                      className="rounded-xl border border-emerald-500/35 bg-[#050b08] px-4 py-2.5 text-xs font-bold text-emerald-200 min-h-[44px]"
                    >
                      แสดงไฟล์ทั้งหมด
                    </button>
                  )}
                  {onGoToTuningLibrary && (
                    <button
                      type="button"
                      onClick={onGoToTuningLibrary}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#04110A] min-h-[44px]"
                    >
                      <Sliders className="h-4 w-4 shrink-0" />
                      <span>ไปหน้า 1. เลือกไฟล์และจูน</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-emerald-500/15 rounded-xl border border-emerald-500/20 bg-[#040906]/80 overflow-hidden">
                {easyFilteredFiles.map((file) => {
                  const isSelected = easySelectedFile?.id === file.id;
                  const matchState = isFileMatchingConnectedEcu(file);
                  return (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => {
                        setEasySelectedId(file.id);
                        setEasyFlashSuccess(null);
                      }}
                      className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors min-h-[64px] ${
                        isSelected
                          ? 'bg-emerald-500/15'
                          : 'hover:bg-emerald-500/5'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm sm:text-base font-bold text-white truncate">
                          {getEasyThaiTitle(file)}
                        </p>
                        <p className="text-xs font-mono-num text-neutral-400 truncate">
                          {file.fileName} · {file.sizeKb} KB
                          {file.revLimitRpm ? ` · รอบ ${file.revLimitRpm.toLocaleString()}` : ''}
                        </p>
                        {matchState === false && (
                          <p className="text-xs font-semibold text-red-300">
                            คำเตือน: ไฟล์นี้ไม่ตรงกับกล่องที่ต่ออยู่ ({connectedPartHint})
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5">
                        {isSelected ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 whitespace-nowrap">
                            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            <span>เลือกแล้ว</span>
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-neutral-400 whitespace-nowrap">
                            แตะเลือก
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 3: Flash Single Action */}
          <section className="rounded-2xl border border-emerald-500/35 carbon-panel p-4 sm:p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold text-emerald-400">ขั้นตอนที่ 3</p>
              <h2 className="font-display text-lg font-bold text-white">อัดไฟล์ลงกล่อง ECU</h2>
              <p className="mt-1 text-xs text-neutral-300">
                เช็กก่อนกด: แบตไม่ต่ำกว่า 12V · เปิดกุญแจ ON · ห้ามถอดสาย OTG ระหว่างอัด
              </p>
            </div>

            {easySelectedFile && (
              <div className="text-xs text-neutral-200 border-t border-b border-emerald-500/15 py-2.5">
                <span className="text-neutral-400">ไฟล์ที่เลือก: </span>
                <strong className="text-white">{getEasyThaiTitle(easySelectedFile)}</strong>
                <span className="text-neutral-400"> · ระบบจะแก้ Checksum ให้อัตโนมัติ</span>
              </div>
            )}

            {(flashingId || kline.isFlashing) && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-emerald-200">
                    กำลังอัดไฟล์... ห้ามปิดกุญแจหรือถอดสาย
                  </span>
                  <span className="font-mono-num text-3xl font-bold text-emerald-300 tabular-nums">
                    {liveFlashPercent}%
                  </span>
                </div>
                <div className="h-3 w-full rounded-full bg-[#040906] overflow-hidden border border-emerald-500/25">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-200"
                    style={{ width: `${liveFlashPercent}%` }}
                  />
                </div>
                {typeof kline.progress?.etaSeconds === 'number' && kline.progress.etaSeconds > 0 && (
                  <p className="text-xs font-mono-num text-neutral-400 tabular-nums">
                    เหลือเวลาประมาณ {Math.ceil(kline.progress.etaSeconds)} วินาที
                  </p>
                )}
              </div>
            )}

            {easyFlashSuccess && !flashingId && !kline.isFlashing && (
              <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/40 p-4 space-y-1">
                <p className="text-base font-bold text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  <span>เสร็จแล้ว! ปิดกุญแจ 3 วินาที แล้วเปิดใหม่ก่อนสตาร์ท</span>
                </p>
                <p className="text-xs text-neutral-300">{easyFlashSuccess}</p>
              </div>
            )}

            {failedFlashFile && !flashingId && !kline.isFlashing && (
              <div className="rounded-xl border border-amber-500/45 bg-amber-950/35 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                      <span>อัดไฟล์ไม่สำเร็จ หรือสายอาจหลุดระหว่างทาง</span>
                    </p>
                    <p className="text-xs text-amber-100/85">
                      อย่าเพิ่งตกใจหรือดึงสายออกทันที ทำตามขั้นตอนด้านล่างแล้วกดกู้กล่องได้เลยครับ
                    </p>
                  </div>
                  {kline.isConnected && (
                    <button
                      type="button"
                      onClick={() => void startFlash(failedFlashFile, true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#040906] min-h-[44px] whitespace-nowrap shrink-0"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>กู้กล่อง (Recovery Mode)</span>
                    </button>
                  )}
                </div>

                <ol className="list-decimal list-inside space-y-1.5 rounded-lg border border-amber-500/25 bg-[#050b08]/80 px-3.5 py-3 text-xs text-neutral-200 leading-relaxed">
                  <li>เช็กหัวสาย OTG ทั้งฝั่งมือถือและปลั๊กใต้เบาะว่าเสียบแน่น ไม่หลวมหรือเอียง</li>
                  <li>ตรวจแบตเตอรี่รถให้อยู่ไม่ต่ำกว่า 12V (ปิดไฟหน้า/พัดลมชั่วคราวช่วยได้)</li>
                  <li>ปิดสวิตช์กุญแจ OFF รอ 3–5 วินาที แล้วเปิด ON ใหม่ (อย่าสตาร์ทรถ)</li>
                  <li>กดปุ่ม <strong className="text-emerald-300">ต่อสาย OTG</strong> ในขั้นตอนที่ 1 แล้วกด <strong className="text-amber-300">กู้กล่อง (Recovery Mode)</strong> เพื่ออัดซ้ำจนครบ 100%</li>
                </ol>
              </div>
            )}

            <button
              type="button"
              disabled={
                !kline.isConnected ||
                !easySelectedFile ||
                easySelectedMismatch ||
                Boolean(flashingId) ||
                kline.isFlashing
              }
              onClick={() => {
                if (easySelectedFile) {
                  setEasyFlashSuccess(null);
                  void startFlash(easySelectedFile, false);
                }
              }}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-base font-bold transition-colors min-h-[52px] ${
                !kline.isConnected ||
                !easySelectedFile ||
                easySelectedMismatch ||
                Boolean(flashingId) ||
                kline.isFlashing
                  ? 'bg-[#0b120e] text-neutral-500 cursor-not-allowed border border-emerald-500/15'
                  : 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400'
              }`}
            >
              <Cpu className="h-5 w-5 shrink-0" />
              <span>
                {flashingId || kline.isFlashing
                  ? `กำลังอัดไฟล์ (${liveFlashPercent}%)`
                  : !kline.isConnected
                  ? 'ต่อสาย OTG ในขั้นตอนที่ 1 ก่อน'
                  : !easySelectedFile
                  ? 'เลือกไฟล์ในขั้นตอนที่ 2 ก่อน'
                  : easySelectedMismatch
                  ? 'ไฟล์ไม่ตรงรุ่นกล่องที่ต่ออยู่'
                  : 'อัดไฟล์ลงกล่อง'}
              </span>
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => handleSetUiMode('PRO')}
                className="text-xs font-medium text-neutral-400 hover:text-emerald-300 underline-offset-4 hover:underline min-h-[40px] px-3"
              >
                สำหรับช่าง: สลับไปโหมดขั้นสูง (ดูตาราง/Offset/Log)
              </button>
            </div>
          </section>

          {/* Compact Thai troubleshooting accordion for cable disconnect / flash failures */}
          <details className="rounded-2xl border border-emerald-500/25 carbon-panel overflow-hidden group">
            <summary className="cursor-pointer list-none px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-emerald-200 hover:bg-emerald-500/5 min-h-[48px]">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>วิธีแก้ปัญหาเบื้องต้น: ต่อสายไม่ติด / สายหลุด / อัดไม่ผ่าน</span>
              </span>
              <span className="text-[11px] font-medium text-neutral-400 group-open:hidden">
                แตะดู
              </span>
              <span className="text-[11px] font-medium text-emerald-400 hidden group-open:inline">
                ซ่อน
              </span>
            </summary>
            <div className="border-t border-emerald-500/15 px-4 sm:px-5 py-4 space-y-3 text-xs text-neutral-200 leading-relaxed">
              <div className="space-y-1">
                <p className="font-bold text-white">1) กดต่อสาย OTG แล้วขึ้นไม่พบอุปกรณ์</p>
                <p className="text-neutral-300">
                  เช็กว่าเปิดโหมด OTG ในตั้งค่ามือถือ Android แล้ว ถอดหัวแปลง Type-C/Micro-USB ออกเสียบใหม่ให้สุด แล้วกดอนุญาต USB เมื่อมีหน้าต่างเด้งขึ้น
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-white">2) สายหลุดหรือเปอร์เซ็นต์หยุดกลางคันระหว่างอัด</p>
                <p className="text-neutral-300">
                  ห้ามรีบปิดแอปหรือสตาร์ทรถ ให้รอจนหน้าจอล็อกแจ้งผล จากนั้นเสียบสายกลับให้แน่น ปิดกุญแจ OFF 3 วินาที เปิด ON ใหม่ แล้วกดปุ่ม <strong className="text-amber-300">กู้กล่อง (Recovery Mode)</strong>
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-white">3) อัดครบ 100% แล้วรถยังไม่ติดหรือไฟเอนจิ้นโชว์</p>
                <p className="text-neutral-300">
                  ปิดกุญแจ OFF รอ 5 วินาทีแล้วเปิด ON ใหม่ก่อนสตาร์ท หากยังขึ้นไฟโชว์ให้เข้าไปลบโค้ดในเมนู <strong className="text-emerald-300">เช็คโค้ด DTC</strong> หรือตรวจสอบว่าไฟล์ตรงกับรหัสกล่องรถ
                </p>
              </div>
            </div>
          </details>
        </div>
      ) : (
        <>
          {/* ECU Connection Status & Latest Read ECU Code */}
          <EcuStatusReadCard
            kline={kline}
            latestReadEcu={latestReadEcu}
            onClearLatestReadEcu={onClearLatestReadEcu}
            onOpenWirelessModal={onOpenWirelessModal}
            compact
          />

      {/* Simple 1 → 2 → 3 ECU Flasher */}
      <HondaFlashPanel
        kline={kline}
        activeEcuCode={activeEcuCode}
        ecuProfiles={ecuProfiles}
        customXdfItems={customXdfItems}
        activeXdfFileName={activeXdfFileName}
        activeTuningBin={activeTuningBin}
        onBinFileLoaded={onBinFileLoaded}
        onClearBinFile={onClearBinFile}
        onApplyXdf={onApplyXdf}
      />

      {flashStatusText && (
        <div
          className={`rounded-xl border p-3.5 space-y-2 ${
            failedFlashFile && !flashingId
              ? 'border-amber-500/45 bg-amber-950/30'
              : 'border-emerald-500/40 bg-emerald-950/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`font-medium ${
                failedFlashFile && !flashingId ? 'text-amber-200' : 'text-emerald-200'
              }`}
            >
              {flashStatusText}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {failedFlashFile && !flashingId && kline.isConnected && (
                <button
                  type="button"
                  onClick={() => void startFlash(failedFlashFile, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#040906] whitespace-nowrap min-h-[36px]"
                >
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>กู้กล่อง (Recovery Mode)</span>
                </button>
              )}
              {flashingId && (
                <span className="font-mono-num text-emerald-300 font-bold">
                  {flashProgress}%
                </span>
              )}
            </div>
          </div>
          {flashingId && (
            <div className="h-2 w-full rounded-full bg-[#040906] overflow-hidden border border-emerald-500/20">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${flashProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* 2. Saved File Vault Picker (Replaces local device picker for step 2 flashing) */}
      <section
        id="saved-vault-picker"
        className="rounded-2xl border border-emerald-500/35 carbon-panel overflow-hidden scroll-mt-4"
      >
        <div className="carbon-black-surface border-b border-emerald-500/20 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <FolderCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>2. เลือกไฟล์ .BIN ที่จะอัด — จากคลังบันทึกไฟล์</span>
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-neutral-300 leading-relaxed">
              เลือกไฟล์จาก <strong className="text-emerald-300">คลังบันทึกไฟล์</strong> แทนการเลือกจากเครื่อง (แตะ &quot;เลือกไปอัด&quot; เพื่อนำไปใส่ขั้นตอนที่ 2 ด้านบน)
            </p>
          </div>

          {onGoToTuningLibrary && (
            <button
              type="button"
              onClick={onGoToTuningLibrary}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-500/45 bg-purple-500/15 hover:bg-purple-500/25 px-3.5 py-2 text-xs font-bold text-purple-200 transition-colors min-h-[40px] whitespace-nowrap shrink-0"
            >
              <Sliders className="h-3.5 w-3.5 shrink-0" />
              <span>ไปหน้า 1. จูน (เลือก .BIN / .XDF)</span>
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Tabs + Search */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-xl border border-emerald-500/25 bg-[#040906]/90 p-1 shrink-0">
              <button
                type="button"
                onClick={() => setVaultTab('SAVED')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
                  vaultTab === 'SAVED'
                    ? 'bg-emerald-500 text-[#04110A]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <FolderCheck className="h-3.5 w-3.5 shrink-0" />
                <span>คลังบันทึกไฟล์ ({personalSavedFiles.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setVaultTab('ADMIN')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
                  vaultTab === 'ADMIN'
                    ? 'bg-emerald-500 text-[#04110A]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5 shrink-0" />
                <span>ไฟล์คลังแอดมิน ({adminVaultFiles.length})</span>
              </button>
            </div>

            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 text-emerald-400/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={vaultSearchQuery}
                onChange={(e) => setVaultSearchQuery(e.target.value)}
                placeholder={
                  vaultTab === 'SAVED'
                    ? 'ค้นหาไฟล์ในคลังบันทึกไฟล์...'
                    : 'ค้นหาไฟล์ .BIN คลังกลางแอดมิน...'
                }
                className="w-full rounded-xl border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-14 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[42px]"
              />
              {vaultSearchQuery && (
                <button
                  type="button"
                  onClick={() => setVaultSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-emerald-300 hover:text-white"
                >
                  ล้าง
                </button>
              )}
            </div>
          </div>

          {visibleVaultFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-500/25 bg-[#040906]/75 px-4 py-7 text-center space-y-3">
              <p className="text-xs text-neutral-300 leading-relaxed">
                {vaultTab === 'SAVED'
                  ? 'ยังไม่มีไฟล์ในคลังบันทึกไฟล์ — ไปเลือกไฟล์ .BIN / .XDF ปรับจูนในหน้า 1 แล้วกด "บันทึกเข้าคลัง (.BIN)" เพื่อนำมาอัดที่นี่ได้เลย'
                  : 'ไม่พบไฟล์ .BIN ที่ตรงกับคำค้นหาในคลังกลางแอดมิน'}
              </p>
              {vaultTab === 'SAVED' && onGoToTuningLibrary && (
                <button
                  type="button"
                  onClick={onGoToTuningLibrary}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2.5 text-xs font-bold text-white transition-colors min-h-[42px]"
                >
                  <Sliders className="h-4 w-4 shrink-0" />
                  <span>ไปหน้า 1. ปรับจูนเครื่องยนต์ (เลือก .BIN / .XDF)</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleVaultFiles.map((file) => {
                const isLoadedInFlasher =
                  loadedFlashId === file.id ||
                  (Boolean(activeTuningBin?.binFileName) &&
                    activeTuningBin?.binFileName === file.fileName);
                return (
                  <div
                    key={file.id}
                    className={`rounded-xl border p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0 ${
                      isLoadedInFlasher
                        ? 'border-emerald-400 bg-emerald-950/30'
                        : 'border-emerald-500/20 bg-[#040906]/85'
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <h3 className="font-mono-num text-xs sm:text-sm font-bold text-white break-all sm:truncate">
                        {file.fileName}
                      </h3>
                      <p className="text-[11px] font-mono-num text-neutral-400 break-words leading-relaxed">
                        <span className="text-amber-300 font-semibold">{file.ecuCode}</span>
                        {' · '}
                        <span>{file.stageLabel}</span>
                        {file.revLimitRpm
                          ? ` · Rev ${file.revLimitRpm.toLocaleString()} RPM`
                          : ''}
                        {' · '}
                        <span>{file.sizeKb} KB</span>
                        {file.updatedAt ? ` · ${file.updatedAt}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onSelectSavedBinForFlash && (
                        <button
                          type="button"
                          onClick={() => selectFileIntoFlasher(file)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                            isLoadedInFlasher
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                              : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{isLoadedInFlasher ? 'พร้อมอัดด้านบนแล้ว' : 'เลือกไปอัด'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={flashingId === file.id || !otgConnected}
                        onClick={() => void startFlash(file)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap shrink-0 ${
                          !otgConnected
                            ? 'bg-[#0b120e] text-neutral-500 cursor-not-allowed border border-emerald-500/15'
                            : 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400'
                        }`}
                      >
                        <Cpu className="h-3.5 w-3.5 shrink-0" />
                        <span>{flashingId === file.id ? 'กำลังอัด...' : 'อัดทันที'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenInTuning(file)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#050b08] hover:border-emerald-400/50 px-3 py-2 text-xs font-semibold text-neutral-200 min-h-[40px] whitespace-nowrap shrink-0"
                      >
                        <Sliders className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span>เปิดจูน</span>
                      </button>

                      {(!file.id.startsWith('vf_') || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => onDeleteFile(file.id)}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                          title="ลบไฟล์ออกจากคลัง"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

          <KlineLogComparePanel
            currentLogs={kline.logs}
            activeHeader={kline.activeHeader}
            isConnected={kline.isConnected}
            defaultCollapsed={false}
            onOpenWirelessFlash={onOpenWirelessFlash}
          />
        </>
      )}
    </div>
  );
};

interface Menu2DtcProps {
  codes: DtcFaultCode[];
  activeEcuCode: string;
  otgConnected: boolean;
  kline: UseKlineAutoConnectReturn;
  latestReadEcu?: LatestReadEcuSnapshot | null;
  liveTelemetry?: LiveTelemetrySample;
  onClearLatestReadEcu?: () => void;
  onOpenWirelessModal?: () => void;
  onOpenSensors?: () => void;
  activeAccentHex?: string;
  onToggleColorPicker?: () => void;
  onClearCodes: () => Promise<void> | void;
  onRescanCodes: () => Promise<void> | void;
}

export const Menu2Dtc: React.FC<Menu2DtcProps> = ({
  codes,
  activeEcuCode,
  otgConnected,
  kline,
  latestReadEcu = null,
  liveTelemetry,
  onClearLatestReadEcu,
  onOpenWirelessModal,
  onOpenSensors,
  activeAccentHex = '#10b981',
  onToggleColorPicker,
  onClearCodes,
  onRescanCodes,
}) => {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-400">
            เมนู 2 · สแกนและลบโค้ดอาการเสีย DTC จริงผ่าน K-Line · รุ่น {activeEcuCode}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">2. เช็คโค้ด DTC &amp; ลบไฟโชว์</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!otgConnected && (
            <button
              type="button"
              onClick={() => void kline.connectAuto()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-[#04110A] hover:bg-emerald-400 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Cable className="h-4 w-4" />
              <span>ต่อสาย OTG</span>
            </button>
          )}
          <button
            type="button"
            disabled={!otgConnected || kline.isScanningDtc || kline.isClearingDtc || kline.isFlashing}
            onClick={() => void onRescanCodes()}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap ${
              otgConnected
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-emerald-500/15 bg-[#040906]/85 text-neutral-500 cursor-not-allowed'
            }`}
          >
            <RefreshCw className={`h-4 w-4 ${kline.isScanningDtc ? 'animate-spin' : ''}`} />
            <span>{kline.isScanningDtc ? 'กำลังสแกน...' : 'สแกนโค้ดจากกล่อง ECU'}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={!otgConnected || kline.isClearingDtc || kline.isScanningDtc || kline.isFlashing}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap ${
              otgConnected
                ? 'bg-amber-500 text-[#0A0B0E] hover:bg-amber-400'
                : 'bg-[#040906]/85 text-neutral-500 cursor-not-allowed border border-emerald-500/15'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>{kline.isClearingDtc ? 'กำลังลบโค้ด...' : 'ล้างโค้ดเสีย (Clear DTC)'}</span>
          </button>
          {onToggleColorPicker && (
            <button
              type="button"
              onClick={onToggleColorPicker}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[40px] whitespace-nowrap shrink-0"
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span>สีหัวข้อ 2</span>
              <span
                className="h-3 w-3 rounded-sm border border-white/25"
                style={{ backgroundColor: activeAccentHex }}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>

      <EcuStatusReadCard
        kline={kline}
        latestReadEcu={latestReadEcu}
        liveTelemetry={liveTelemetry}
        showRealtimeTelemetry={true}
        onClearLatestReadEcu={onClearLatestReadEcu}
        onOpenWirelessModal={onOpenWirelessModal}
        onOpenSensors={onOpenSensors}
      />

      {kline.dtcScanMessage && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span>{kline.dtcScanMessage}</span>
          {kline.ecmInfo?.ecmId && kline.ecmInfo.ecmId !== '-' && (
            <span className="font-mono-num text-emerald-300 shrink-0">
              ECM ID: {kline.ecmInfo.ecmId}
            </span>
          )}
        </div>
      )}

      {confirmClearOpen && (
        <div className="rounded-xl border border-amber-500/45 bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              ยืนยันการส่งคำสั่ง Clear DTC (0x60) เพื่อลบประวัติไฟรูปเครื่องบนกล่อง ECU?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="rounded-lg border border-emerald-500/25 bg-[#040906]/85 px-3.5 py-2 text-xs text-neutral-300 hover:text-white"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmClearOpen(false);
                await onClearCodes();
              }}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-[#0A0B0E] hover:bg-amber-400"
            >
              ยืนยันลบโค้ดจริง
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {codes.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/25 carbon-panel p-8 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">
              {otgConnected ? 'ไม่พบโค้ดข้อผิดพลาดในกล่อง (DTC Clean)' : 'รอสแกนโค้ดจากกล่อง ECU'}
            </h3>
            <p className="text-xs text-neutral-400">
              {otgConnected
                ? 'กด "สแกนโค้ดจากกล่อง ECU" เพื่อตรวจเช็กตาราง 0x73 / 0x74 จากกล่องจริงอีกครั้ง'
                : 'เชื่อมต่อสาย OTG เพื่อดึงข้อมูลรหัสความผิดปกติจากกล่อง ECU'}
            </p>
          </div>
        ) : (
          codes.map((item) => (
            <div
              key={item.code}
              className="rounded-xl border border-amber-500/35 carbon-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 font-mono-num text-xs font-bold text-amber-300">
                    {item.code}
                  </span>
                  {item.isPending && (
                    <span className="rounded-md bg-[#040906]/90 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-neutral-300">
                      Stored / อดีต
                    </span>
                  )}
                  <span className="text-xs text-neutral-400 font-mono-num">
                    RPM: {item.freezeRpm} · ECT: {item.freezeEctC}°C · Batt: {item.freezeBatteryV}V
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-white">{item.descriptionTh}</h3>
                <p className="text-xs text-neutral-400">{item.descriptionEn}</p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold w-fit shrink-0 ${
                  item.severity === 'HIGH'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                ระดับความรุนแรง: {item.severity}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface Menu3SensorsProps {
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  ecuCode?: string;
  ecuModelName?: string;
  isRotated90?: boolean;
  afDelayMs?: AfRealtimeDelayMs;
  onChangeAfDelayMs?: (next: AfRealtimeDelayMs) => void;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
  onApplySuggestedFuelTrim?: (nextFuelTrimPct: number[][]) => void;
  onUpdateMap?: (next: MapTableData) => void;
  onOpenRealFuelTable?: () => void;
  onOpenGiornoMonitor?: () => void;
  activeAccentHex?: string;
  onToggleColorPicker?: () => void;
  onToggleRotate90?: () => void;
  onBackHome?: () => void;
}

export const Menu3Sensors: React.FC<Menu3SensorsProps> = ({
  live,
  history,
  mapData,
  fuelUnit,
  revLimitRpm,
  ecuCode,
  ecuModelName,
  isRotated90 = false,
  afDelayMs = 20,
  onChangeAfDelayMs,
  tableGradient,
  onUpdateTableGradient,
  onApplySuggestedFuelTrim,
  onUpdateMap,
  onOpenRealFuelTable,
  onOpenGiornoMonitor,
  activeAccentHex = '#06b6d4',
  onToggleColorPicker,
  onToggleRotate90,
  onBackHome,
}) => {
  const [realtimeGraphMode, setRealtimeGraphMode] = useState<'2D' | 'HIDDEN'>('HIDDEN');
  const isEngineRunning =
    live.timestamp > 0 &&
    (live.rpm > 0 || live.batteryV > 0 || live.ectC > 0 || live.tpsPct > 0 || live.afr > 0);
  const displayAfr = resolveCalibratedAfr(live, 'NARROWBAND_STOCK') || live.afr;
  const afrVisual = resolveAfrGaugeVisual(displayAfr, isEngineRunning, fuelUnit);
  const afrGaugePct = afrVisual.markerPct;

  return (
    <div className="space-y-2.5">
      {/* Compact Horizontal Top Bar: Title + Live Sensors Strip + Stoichiometry Meter + Rotate Toggle */}
      <section
        className="relative overflow-hidden rounded-2xl border carbon-panel p-2.5 sm:px-4 sm:py-2.5 space-y-2 bwj-afr-transition"
        style={{
          borderColor: afrVisual.isOptimal ? afrVisual.borderColor : 'rgba(16, 185, 129, 0.3)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:border-emerald-400"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-emerald-400" />
                <span>หน้าหลัก</span>
              </button>
            )}
            <h1 className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap">
              3. ตาราง AF &amp; เซ็นเซอร์เรียลไทม์
            </h1>
            {ecuModelName && (
              <span className="text-[11px] font-mono-num text-neutral-300 truncate max-w-[220px]">
                · {ecuModelName}
              </span>
            )}
            <span className="hidden xl:inline text-[11px] text-emerald-400">
              แสดงค่าสดจากกล่อง ECU ทันทีเมื่อเสียบสาย OTG
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Horizontal Live Sensor Readout Strip */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-500/20 bg-[#040906]/90 px-3 py-1.5 font-mono-num text-xs">
              <span>
                <span className="text-neutral-400">RPM </span>
                <strong className="text-emerald-300">
                  {isEngineRunning ? live.rpm.toLocaleString() : '0'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">O2 พื้นฐาน </span>
                <strong className="text-cyan-300">
                  {isEngineRunning && typeof live.o2Voltage === 'number' && live.o2Voltage > 0
                    ? `${live.o2Voltage.toFixed(2)}V`
                    : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span className="inline-flex items-center gap-1.5">
                {afrVisual.isOptimal && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                  />
                )}
                <span className="text-neutral-400">{fuelUnit} </span>
                <strong
                  className={`bwj-afr-transition ${
                    isEngineRunning ? afrVisual.textColorClass : 'text-neutral-500'
                  }`}
                >
                  {isEngineRunning ? formatFuelValue(displayAfr, fuelUnit) : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">TPS </span>
                <strong className="text-amber-300">
                  {isEngineRunning ? `${live.tpsPct}%` : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">น้ำ </span>
                <strong className="text-white">
                  {isEngineRunning ? `${live.ectC.toFixed(1)}°C` : '--'}
                </strong>
              </span>
              <span className="hidden md:inline text-neutral-700">·</span>
              <span className="hidden md:inline">
                <span className="text-neutral-400">ไฟ </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.ignAdvanceDeg.toFixed(1)}°` : '--'}
                </strong>
              </span>
              <span className="hidden lg:inline text-neutral-700">·</span>
              <span className="hidden lg:inline">
                <span className="text-neutral-400">หัวฉีด </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.injectorMs.toFixed(2)}ms` : '--'}
                </strong>
              </span>
              <span className="hidden xl:inline text-neutral-700">·</span>
              <span className="hidden xl:inline">
                <span className="text-neutral-400">MAP </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.mapKpa}kPa` : '--'}
                </strong>
              </span>
              <span className="hidden sm:inline text-neutral-700">·</span>
              <span className="hidden sm:inline">
                <span className="text-neutral-400">แบต </span>
                <strong className="text-neutral-200">
                  {live.batteryV > 0 ? `${live.batteryV.toFixed(1)}V` : '--'}
                </strong>
              </span>
            </div>

            {onOpenGiornoMonitor && (
              <button
                type="button"
                onClick={onOpenGiornoMonitor}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1.5 text-xs font-bold text-cyan-100 transition-colors min-h-[34px] whitespace-nowrap shrink-0"
              >
                <Gauge className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                <span>หน้าต่าง BWJ WIFI-BLE</span>
              </button>
            )}

            {onToggleColorPicker && (
              <button
                type="button"
                onClick={onToggleColorPicker}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1.5 text-xs font-bold text-emerald-200 transition-colors min-h-[34px] whitespace-nowrap shrink-0"
              >
                <Palette className="h-3.5 w-3.5 shrink-0" />
                <span>สีหัวข้อ 3</span>
                <span
                  className="h-2.5 w-2.5 rounded-sm border border-white/25"
                  style={{ backgroundColor: activeAccentHex }}
                  aria-hidden="true"
                />
              </button>
            )}

            {onToggleRotate90 && (
              <button
                type="button"
                onClick={onToggleRotate90}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] ${
                  isRotated90
                    ? 'border-emerald-400 bg-emerald-500 text-[#04110A]'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{isRotated90 ? 'จอตั้งตรง' : 'หมุนจอแนวนอน'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Horizontal AFR Stoichiometry Meter */}
        <div
          className={`relative overflow-hidden flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-1.5 pb-1 px-2 rounded-xl border border-transparent bwj-afr-transition ${
            afrVisual.isOptimal ? 'bwj-afr-gradient-flow' : ''
          }`}
          style={{
            backgroundImage: afrVisual.isOptimal ? afrVisual.surfaceGradient : undefined,
            borderColor: afrVisual.isOptimal ? afrVisual.borderColor : 'rgba(16, 185, 129, 0.14)',
            boxShadow: afrVisual.isOptimal
              ? '0 0 18px rgba(16, 185, 129, 0.18)'
              : 'none',
          }}
        >
          {afrVisual.isOptimal && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bwj-afr-optimal-aura"
              style={{ background: afrVisual.auraGradient }}
            />
          )}
          <div className="relative z-10 flex items-center gap-2 whitespace-nowrap">
            <span className="text-[11px] font-semibold text-neutral-300">
              แถบหนา-บาง ({fuelUnit}):
            </span>
            {isEngineRunning && (
              <span
                className={`inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold bwj-afr-transition ${afrVisual.textColorClass}`}
              >
                {afrVisual.isOptimal && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                  />
                )}
                <span>{afrVisual.label}</span>
              </span>
            )}
          </div>
          <div className="relative z-10 flex-1 flex items-center gap-3">
            <span className="font-mono-num text-[10px] text-cyan-300 whitespace-nowrap">
              {afrVisual.scaleMinLabel}
            </span>
            <div
              className="relative flex-1 h-3 rounded-full border border-white/15 bwj-afr-transition"
              style={{
                backgroundImage: tableGradient
                  ? `linear-gradient(to right, ${tableGradient.richColor} 0%, ${tableGradient.idealColor} 50%, ${tableGradient.leanColor} 100%)`
                  : afrVisual.spectrumGradient,
              }}
            >
              {/* Optimal Torque / Power Target Band */}
              <div
                aria-hidden="true"
                className={`absolute inset-y-0 rounded-sm border border-emerald-200/75 bg-emerald-300/25 bwj-afr-transition ${
                  afrVisual.zone === 'OPTIMAL_POWER' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
                }`}
                style={{
                  left: `${afrVisual.powerZoneRangePct.left}%`,
                  width: `${afrVisual.powerZoneRangePct.width}%`,
                }}
              />
              {/* Optimal Stoich Target Band */}
              <div
                aria-hidden="true"
                className={`absolute inset-y-0 rounded-sm border border-teal-200/75 bg-teal-300/25 bwj-afr-transition ${
                  afrVisual.zone === 'OPTIMAL_STOICH' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
                }`}
                style={{
                  left: `${afrVisual.stoichZoneRangePct.left}%`,
                  width: `${afrVisual.stoichZoneRangePct.width}%`,
                }}
              />
              {isEngineRunning && (
                <>
                  {afrVisual.isOptimal && (
                    <div
                      aria-hidden="true"
                      className="absolute top-1/2 h-5 w-5 rounded-full bg-emerald-300/50 blur-[3px] bwj-afr-marker-pulse pointer-events-none"
                      style={{ left: `${afrGaugePct}%` }}
                    />
                  )}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4.5 w-1.5 rounded-sm bg-white border border-[#040906] transition-[left] duration-300 ease-out"
                    style={{
                      left: `${afrGaugePct}%`,
                      boxShadow: afrVisual.markerGlowShadow,
                    }}
                  />
                </>
              )}
            </div>
            <span className="font-mono-num text-[10px] text-red-300 whitespace-nowrap">
              {afrVisual.scaleMaxLabel}
            </span>
          </div>
          {onChangeAfDelayMs && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-[#040906]/90 p-0.5 text-[11px] font-mono-num shrink-0">
              <span className="px-1.5 text-neutral-400 whitespace-nowrap">
                หน่วง AF:
              </span>
              {([
                { ms: 0 as AfRealtimeDelayMs, label: '0ms สด' },
                { ms: 20 as AfRealtimeDelayMs, label: '20ms ไว' },
                { ms: 50 as AfRealtimeDelayMs, label: '50ms' },
                { ms: 100 as AfRealtimeDelayMs, label: '100ms นิ่ง' },
              ]).map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => onChangeAfDelayMs(opt.ms)}
                  className={`rounded-md px-2 py-1 font-bold transition-colors whitespace-nowrap min-h-[28px] ${
                    afDelayMs === opt.ms
                      ? 'bg-emerald-500 text-[#04110A]'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          <span className="font-mono-num text-[11px] text-emerald-300 whitespace-nowrap hidden xl:inline">
            เป้าแรงบิด: 12.8–13.2 · สมดุล: 14.7
          </span>
        </div>
      </section>

      <LiveAfrTableGrid
        live={live}
        history={history}
        mapData={mapData}
        fuelUnit={fuelUnit}
        revLimitRpm={revLimitRpm}
        ecuCode={ecuCode}
        ecuModelName={ecuModelName}
        isLandscapeMode={isRotated90}
        afDelayMs={afDelayMs}
        tableGradient={tableGradient}
        onUpdateTableGradient={onUpdateTableGradient}
        onApplySuggestedFuelTrim={onApplySuggestedFuelTrim}
      />

      {/* Optional 2D Bar Comparison Graph (Collapsed by default so Sensors/AF stays clean) */}
      <div className="pt-2 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-cyan-400 shrink-0" />
              <span>กราฟแท่ง 2D เปรียบเทียบค่าจูนสด</span>
            </h2>
            <span className="text-xs text-slate-400">
              ดูเทียบค่าเดิมกับค่าจูนใหม่แบบแท่ง 2D เข้าใจง่าย
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setRealtimeGraphMode((m) => (m === 'HIDDEN' ? '2D' : 'HIDDEN'))
              }
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors"
            >
              {realtimeGraphMode === 'HIDDEN' ? 'เปิดกราฟแท่ง 2D' : 'พับกราฟ 2D'}
            </button>
          </div>
        </div>

        {realtimeGraphMode === '2D' && (
          <Tuning2DBarComparison
            mapData={mapData}
            ecuCode={ecuCode || 'ECU'}
            onUpdateMapData={(next) => {
              if (onUpdateMap) {
                onUpdateMap(next);
              } else {
                onApplySuggestedFuelTrim?.(next.fuelTrimPct);
              }
            }}
            liveTelemetry={live}
            revLimitRpm={revLimitRpm}
            fuelUnit={fuelUnit}
            compact={true}
            onOpenRealFuelTable={onOpenRealFuelTable}
            accentHex={activeAccentHex}
          />
        )}
      </div>
    </div>
  );
};

interface Menu4TuningProps {
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  workspace: ModelBinXdfWorkspace;
  liveTelemetry: LiveTelemetrySample;
  sensorHistory?: LiveTelemetrySample[];
  fuelUnit: FuelMixUnit;
  kline: UseKlineAutoConnectReturn;
  sensorFlags: SensorDisableFlags;
  isRotated90?: boolean;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
  activeAccentHex?: string;
  onToggleColorPicker?: () => void;
  onToggleRotate90?: () => void;
  onBackHome?: () => void;
  onUpdateWorkspace: (updater: ModelBinXdfWorkspace | ((prev: ModelBinXdfWorkspace) => ModelBinXdfWorkspace)) => void;
  onUpdateMap: (next: MapTableData) => void;
  onUpdateRevLimit: (rpm: number, autoScale?: boolean) => void;
  onUpdateSensorFlags: (next: SensorDisableFlags) => void;
  onApplyIdleLope?: (enabled: boolean, level: number, recommendedIdleRpm?: number) => void;
  onSaveTunedFile?: (payload: {
    fileName: string;
    stageLabel: string;
    notes: string;
  }) => Promise<TuneFileItem | null> | TuneFileItem | null;
  onGoToFlashVault?: () => void;
  savedFiles?: TuneFileItem[];
  onOpenSavedFile?: (file: TuneFileItem) => void;
  onSelectSavedFileForFlash?: (file: TuneFileItem) => void;
  onDeleteSavedFile?: (id: string) => void;
  files?: TuneFileItem[];
  ecuProfiles?: EcuProfile[];
  customXdfItems?: XdfLibraryItem[];
  activeXdfFileName?: string;
  savedBinBlobs?: Record<string, Uint8Array>;
  sharedVaultFiles?: SharedVaultFileRecord[];
  onRefreshSharedVault?: () => Promise<void> | void;
  onSharedVaultChanged?: (files: SharedVaultFileRecord[]) => void;
  onSelectEcuCode?: (ecuCode: string) => void;
  onAddLibraryBin?: (file: TuneFileItem) => void;
  onDeleteLibraryBin?: (id: string) => void;
  onUploadCustomBin?: (ecuCode: string, bytes: Uint8Array, fileName: string, fileId?: string) => void;
  onAddXdfItem?: (item: XdfLibraryItem) => void;
  onDeleteXdfItem?: (id: string) => void;
  onApplyXdf?: (item: XdfLibraryItem, openTuningAfter?: boolean) => void;
  onEnsureSharedBinBytes?: (fileId: string) => Promise<Uint8Array | null>;
  onEnsureSharedXdfXml?: (item: XdfLibraryItem) => Promise<string>;
  onRebuildSavedBin?: (file: TuneFileItem) => Uint8Array | null;
  openBrowserSeq?: number;
  autoJumpAfOnStop?: boolean;
  onToggleAutoJumpAfOnStop?: () => void;
  externalAfLiveTrigger?: { seq: number; reason?: string } | null;
  onLandscapeTabChange?: (
    tab: 'MAPS' | '2D_GRAPH' | 'IGNITION_BUILDER' | 'AFR_AUTO' | 'AF_LIVE' | 'SENSORS'
  ) => void;
  wasLastPreFlashCancelled?: () => boolean;
}

const TUNING_ECU_LABELS: Record<number, string> = {
  0: 'Keihin (Auto 128/64B)',
  1: 'Keihin 56KB/32KB (64B)',
  2: 'Keihin 256KB (128B)',
  3: 'Shindengen SV850 / 128B',
  4: 'Shindengen SH850 (0x10000)',
  5: 'Shindengen SH850 (0xA000)',
};

export const Menu4Tuning: React.FC<Menu4TuningProps> = ({
  mapData,
  ecuProfile,
  workspace,
  liveTelemetry,
  sensorHistory = [],
  fuelUnit,
  kline,
  sensorFlags,
  isRotated90 = false,
  tableGradient,
  onUpdateTableGradient,
  activeAccentHex = '#8b5cf6',
  onToggleColorPicker,
  onToggleRotate90,
  onBackHome,
  onUpdateWorkspace,
  onUpdateMap,
  onUpdateRevLimit,
  onUpdateSensorFlags,
  onApplyIdleLope,
  onSaveTunedFile,
  onGoToFlashVault,
  savedFiles = [],
  onOpenSavedFile,
  onSelectSavedFileForFlash,
  onDeleteSavedFile,
  files = [],
  ecuProfiles = [],
  customXdfItems = [],
  activeXdfFileName = '',
  savedBinBlobs = {},
  sharedVaultFiles,
  onRefreshSharedVault,
  onSharedVaultChanged,
  onSelectEcuCode,
  onAddLibraryBin,
  onDeleteLibraryBin,
  onUploadCustomBin,
  onAddXdfItem,
  onDeleteXdfItem,
  onApplyXdf,
  onEnsureSharedBinBytes,
  onEnsureSharedXdfXml,
  onRebuildSavedBin,
  openBrowserSeq = 0,
  autoJumpAfOnStop = true,
  onToggleAutoJumpAfOnStop,
  externalAfLiveTrigger = null,
  onLandscapeTabChange,
  wasLastPreFlashCancelled,
}) => {
  const { accessState } = useAccess();
  const isAdmin = accessState.isAdmin;
  const binBytes = workspace.binBytes;
  const binFileName = workspace.binFileName;
  const binEcuType = workspace.binEcuType;
  const binModelLabel = workspace.binModelLabel;
  const xdfDoc = workspace.xdfDoc;
  const xdfFileName = workspace.xdfFileName;

  const handleTuningBinLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const resolved = resolveAutoFlashParams(bytes, undefined, ecuProfile.code);
    const { xdfDoc: resolvedXdf } = resolveXdfForWorkspace(workspace, ecuProfile);
    const decoded = decodeBinToMapAndScalars(bytes, resolvedXdf, mapData, sensorFlags);

    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: bytes,
      binFileName: file.name,
      binEcuType: resolved.ecuType,
      binModelLabel: resolved.modelLabel || 'ไม่พบป้ายกำกับในหัวไฟล์',
      startOffsetHex: resolved.startOffsetHex,
      checksumOffsetHex: resolved.checksumOffsetHex,
      xdfDoc: prev.xdfDoc ?? resolvedXdf,
      binNotice: `โหลดไฟล์ ${file.name} (${resolved.romSizeKb} KB · Checksum ${resolved.checksumOffsetHex}) และถอดรหัส ${decoded.decodedTablesCount} ตารางแล้ว`,
    }));
    onUpdateMap(decoded.mapData);
    if (typeof decoded.revLimitRpm === 'number') {
      onUpdateRevLimit(decoded.revLimitRpm, false);
    }
    if (decoded.sensorFlagsPatch) {
      onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
    }
    e.target.value = '';
  };

  const handleTuningXdfLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const doc = parseXdfXml(text);
    onUpdateWorkspace((prev) => ({
      ...prev,
      xdfDoc: doc,
      xdfFileName: file.name,
      xdfError: doc ? null : 'ไม่สามารถอ่านไฟล์ .XDF ได้',
      activeXdfTableId: doc?.tables[0]?.id ?? '',
    }));
    if (doc && binBytes) {
      const decoded = decodeBinToMapAndScalars(binBytes, doc, mapData, sensorFlags);
      onUpdateMap(decoded.mapData);
      if (typeof decoded.revLimitRpm === 'number') {
        onUpdateRevLimit(decoded.revLimitRpm, false);
      }
      if (decoded.sensorFlagsPatch) {
        onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
      }
    }
    e.target.value = '';
  };

  const handlePrepareChecksumOnly = () => {
    if (!binBytes) return;
    const flasher = new HondaEcuFlasher({
      isOpen: false,
      rx: new Uint8Array(0),
      write: async () => {},
      purge: async () => {},
      setBreak: async () => {},
      clearRx: () => {},
    });
    const res = flasher.applyAutoChecksum(binBytes, workspace.checksumOffsetHex);
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: res.data,
      binNotice: `คำนวณและแก้ไข Checksum สำเร็จ (ไฟล์สะอาดพร้อมอัดลงกล่อง)`,
    }));
  };

  const handleQuickPullFromEcuTop = async () => {
    if (!kline.isConnected) {
      await kline.connectAuto();
      return;
    }
    const sizeKb = getRecommendedRomSizeKb(ecuProfile, workspace);
    const res = await kline.readRom({
      romSizeKb: sizeKb,
      checksumOffsetHex: workspace.checksumOffsetHex || 'auto',
    });
    if (!res.ok || !res.bytes) return;
    const { xdfDoc: resolvedXdf } = resolveXdfForWorkspace(workspace, ecuProfile);
    const decoded = decodeBinToMapAndScalars(res.bytes, resolvedXdf, mapData, sensorFlags);
    const resolved = resolveAutoFlashParams(res.bytes, undefined, ecuProfile.code);
    const stamp = new Date().toISOString().slice(11, 16).replace(':', '');
    const ecuTagSource =
      kline.ecmInfo && !kline.ecmInfo.isForcedFallback
        ? kline.ecmInfo.partCodeHint || kline.ecmInfo.ecmId || ecuProfile.code
        : ecuProfile.code;
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: res.bytes!,
      binFileName: `ECU_${ecuTagSource.replace(/[^A-Za-z0-9_-]/g, '_')}_${resolved.romSizeKb}KB_${stamp}.bin`,
      binEcuType: resolved.ecuType,
      binModelLabel: resolved.modelLabel || ecuTagSource,
      startOffsetHex: resolved.startOffsetHex,
      checksumOffsetHex: resolved.checksumOffsetHex,
      xdfDoc: prev.xdfDoc ?? resolvedXdf,
      binNotice: `ดึงรอมจาก ECU (${resolved.romSizeKb} KB · Checksum ${resolved.checksumOffsetHex}) และซิงค์ขึ้นตารางจูนแล้ว`,
    }));
    onUpdateMap(decoded.mapData);
    if (typeof decoded.revLimitRpm === 'number') {
      onUpdateRevLimit(decoded.revLimitRpm, false);
    }
    if (decoded.sensorFlagsPatch) {
      onUpdateSensorFlags({ ...sensorFlags, ...decoded.sensorFlagsPatch });
    }
    setLandscapeTab('MAPS');
  };

  const [landscapeTab, setLandscapeTab] = useState<'MAPS' | '2D_GRAPH' | 'IGNITION_BUILDER' | 'AFR_AUTO' | 'AF_LIVE' | 'SENSORS'>('MAPS');
  const [activeTuningLayer, setActiveTuningLayer] = useState<SyncTuningLayer>('FUEL');
  const [selectedCellInfo, setSelectedCellInfo] = useState<SelectedTuningCellInfo | null>(null);
  const [externalFocusCoord, setExternalFocusCoord] = useState<{ r: number; c: number; seq: number } | null>(null);
  const [showMain2DBarGraph, setShowMain2DBarGraph] = useState<boolean>(true);
  const [confirmDirectFlash, setConfirmDirectFlash] = useState(false);
  const [directFlashFailed, setDirectFlashFailed] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [savePanelOpen, setSavePanelOpen] = useState(false);
  const [savedVaultOpen, setSavedVaultOpen] = useState(false);
  const [libraryBrowserOpen, setLibraryBrowserOpen] = useState(openBrowserSeq > 0);
  const [saveFileName, setSaveFileName] = useState('');
  const [saveStageLabel, setSaveStageLabel] = useState('Tuned · Custom Map');
  const [saveNotes, setSaveNotes] = useState('');
  const [savingFile, setSavingFile] = useState(false);
  const [savedSuccessFile, setSavedSuccessFile] = useState<TuneFileItem | null>(null);
  const [autoOpenedAfNotice, setAutoOpenedAfNotice] = useState<string | null>(null);

  useEffect(() => {
    if (openBrowserSeq > 0) {
      setSavePanelOpen(false);
      setSavedVaultOpen(false);
      setLibraryBrowserOpen(true);
    }
  }, [openBrowserSeq]);

  const handleAdminUploadBinInTuning = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const newFileId = `tune-custom-${Date.now()}`;
      onUploadCustomBin?.(ecuProfile.code, bytes, file.name, newFileId);
      onAddLibraryBin?.({
        id: newFileId,
        fileName: file.name,
        ecuCode: ecuProfile.code,
        stageLabel: 'ไฟล์ .BIN จากแอดมิน',
        fuelSpec: 'Gasohol 95 / E20',
        checksumHex: '0xAUTO',
        sizeKb: Math.round(bytes.length / 1024),
        updatedAt: new Date().toLocaleString('sv-SE').slice(0, 16),
        notes: `อัปโหลดไฟล์ .BIN (${file.name})`,
        isUserSaved: true,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleAdminUploadXdfInTuning = async (file: File): Promise<string | null> => {
    try {
      const xmlContent = await file.text();
      const doc = parseXdfXml(xmlContent);
      if (doc.tables.length === 0 && doc.scalars.length === 0) {
        return `ไม่พบตารางหรือค่าจูนในไฟล์ ${file.name}`;
      }
      const guessed = detectEcuCodeFromXdf(file.name, doc, ecuProfile.code);
      const newXdf: XdfLibraryItem = {
        id: `xdf-user-${Date.now()}`,
        fileName: file.name,
        ecuCode: guessed.ecuCode,
        modelLabel: guessed.modelLabel,
        romSizeKb: getRecommendedRomSizeKb(ecuProfile, workspace),
        tableCount: doc.tables.length,
        scalarCount: doc.scalars.length,
        updatedAt: new Date().toLocaleString('sv-SE').slice(0, 16),
        isUserUploaded: true,
        xmlContent,
        notes: doc.title || `XDF อัปโหลด (${doc.tables.length} ตาราง)`,
      };
      onAddXdfItem?.(newXdf);
      onApplyXdf?.(newXdf, false);
      return null;
    } catch (err) {
      console.error(err);
      return `อ่านไฟล์ ${file.name} ไม่สำเร็จ กรุณาตรวจสอบว่าเป็นไฟล์ .XDF XML`;
    }
  };

  const canUseDirectRecovery = directFlashFailed || Boolean(kline.ecmInfo?.isRecovery);

  const directPreFlashMatch = useMemo(
    () =>
      verifyBinMatchesConnectedEcu(binBytes, {
        ecmInfo: kline.ecmInfo,
        ecmId: kline.ecmInfo?.ecmId,
        manufacturerHint: kline.ecmInfo?.isForcedFallback
          ? undefined
          : kline.ecmInfo?.manufacturerHint,
        binFileName,
        binModelLabel,
        forceRecovery:
          (canUseDirectRecovery && recoveryMode) || Boolean(kline.ecmInfo?.isRecovery),
      }),
    [binBytes, kline.ecmInfo, binFileName, binModelLabel, canUseDirectRecovery, recoveryMode]
  );

  useEffect(() => {
    setDirectFlashFailed(false);
    setRecoveryMode(false);
    setConfirmDirectFlash(false);
  }, [ecuProfile.code]);

  useEffect(() => {
    if (directPreFlashMatch.blocked) {
      setConfirmDirectFlash(false);
    }
  }, [directPreFlashMatch.blocked]);

  useEffect(() => {
    onLandscapeTabChange?.(landscapeTab);
  }, [landscapeTab, onLandscapeTabChange]);

  const lastHandledAfTriggerSeqRef = React.useRef<number>(0);
  useEffect(() => {
    const seq = externalAfLiveTrigger?.seq;
    if (!seq || seq === lastHandledAfTriggerSeqRef.current) return;
    lastHandledAfTriggerSeqRef.current = seq;
    if (Date.now() - seq > 4000) return;
    setLandscapeTab('AF_LIVE');
    setAutoOpenedAfNotice(
      externalAfLiveTrigger.reason
        ? `${externalAfLiveTrigger.reason} — เปิดหน้า AF เรียลไทม์ของรอบล่าสุดให้อัตโนมัติ`
        : 'ตรวจพบการดับเครื่องยนต์ — เปิดหน้า AF เรียลไทม์ให้อัตโนมัติ'
    );
  }, [externalAfLiveTrigger?.seq, externalAfLiveTrigger?.reason]);

  const handleSelectCellFrom2D = React.useCallback((r: number, c: number) => {
    setExternalFocusCoord({ r, c, seq: Date.now() });
  }, []);
  const handleOpenIgnitionBuilder = React.useCallback(() => {
    setLandscapeTab('IGNITION_BUILDER');
  }, []);
  const handleOpenAfrBuilder = React.useCallback(() => {
    setLandscapeTab('AFR_AUTO');
  }, []);

  const isEngineRunning =
    liveTelemetry.timestamp > 0 &&
    (liveTelemetry.rpm > 0 ||
      liveTelemetry.batteryV > 0 ||
      liveTelemetry.ectC > 0 ||
      liveTelemetry.tpsPct > 0 ||
      liveTelemetry.afr > 0);
  const calibratedMenu1Afr =
    resolveCalibratedAfr(liveTelemetry, 'NARROWBAND_STOCK') || liveTelemetry.afr;
  const menu1AfrVisual = resolveAfrGaugeVisual(
    calibratedMenu1Afr,
    isEngineRunning,
    fuelUnit
  );
  const flashPct = kline.progress?.percentage
    ? Math.round(kline.progress.percentage * 100)
    : 0;

  const openSavePanel = () => {
    const rawBase = binFileName
      ? binFileName.replace(/\.(bin|rom)$/i, '')
      : ecuProfile.code.replace(/^(KEIHIN|SHINDENGEN)-/i, '');
    setSaveFileName(`${rawBase}_${ecuProfile.revLimitRpm}RPM.bin`);
    setSaveStageLabel(`Tuned · ${ecuProfile.revLimitRpm.toLocaleString()} RPM`);
    setSaveNotes(
      binBytes
        ? `บันทึกจากหน้าปรับจูน (${binFileName || ecuProfile.code} · ปลดรอบ ${ecuProfile.revLimitRpm.toLocaleString()} RPM)`
        : `บันทึกตารางจูน (${ecuProfile.modelName} · ปลดรอบ ${ecuProfile.revLimitRpm.toLocaleString()} RPM)`
    );
    setSavedVaultOpen(false);
    setSavePanelOpen((v) => !v);
  };

  const handleSaveFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveTunedFile || savingFile) return;
    setSavingFile(true);
    try {
      const saved = await onSaveTunedFile({
        fileName: saveFileName.trim(),
        stageLabel: saveStageLabel.trim(),
        notes: saveNotes.trim(),
      });
      if (saved) {
        setSavedSuccessFile(saved);
        setSavePanelOpen(false);
      }
    } finally {
      setSavingFile(false);
    }
  };

  const handleDirectFlashEditedBin = async () => {
    if (!binBytes || !kline.isConnected || kline.isFlashing || directPreFlashMatch.blocked) return;
    setConfirmDirectFlash(false);
    const ok = await kline.startFlash(binBytes, {
      startOffsetHex: workspace.startOffsetHex,
      checksumOffsetHex: workspace.checksumOffsetHex,
      forceRecovery:
        (canUseDirectRecovery && recoveryMode) || Boolean(kline.ecmInfo?.isRecovery),
      fixChecksum: true,
      binFileName,
      ecmInfo: kline.ecmInfo,
    });
    if (ok) {
      setDirectFlashFailed(false);
      setRecoveryMode(false);
    } else if (!wasLastPreFlashCancelled?.()) {
      setDirectFlashFailed(true);
    }
  };

  return (
    <div className="space-y-2.5">
      {landscapeTab === 'AF_LIVE' ? (
        <section className="rounded-2xl border border-emerald-500/30 carbon-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLandscapeTab('MAPS')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-[#06030C]/90 hover:border-purple-400 px-3 py-1.5 text-xs font-bold text-purple-200 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-purple-400" />
              <span>กลับหน้าตารางจูน</span>
            </button>
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:border-emerald-400"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-emerald-400" />
                <span>หน้าหลัก</span>
              </button>
            )}
            <span className="font-display text-sm font-bold text-white whitespace-nowrap">
              ตารางเก็บค่า AF เรียลไทม์
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-1.5 font-mono-num text-xs">
              <span>
                <span className="text-neutral-400">RPM </span>
                <strong className="text-emerald-300">
                  {isEngineRunning ? liveTelemetry.rpm.toLocaleString() : '0'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span className="inline-flex items-center gap-1.5">
                {menu1AfrVisual.isOptimal && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                  />
                )}
                <span className="text-neutral-400">{fuelUnit} </span>
                <strong
                  className={`bwj-afr-transition ${
                    isEngineRunning ? menu1AfrVisual.textColorClass : 'text-neutral-500'
                  }`}
                >
                  {isEngineRunning ? formatFuelValue(calibratedMenu1Afr, fuelUnit) : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">TPS </span>
                <strong className="text-amber-300">
                  {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '--'}
                </strong>
              </span>
            </div>

            {onToggleAutoJumpAfOnStop && (
              <button
                type="button"
                onClick={onToggleAutoJumpAfOnStop}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] whitespace-nowrap ${
                  autoJumpAfOnStop
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    : 'border-white/15 bg-[#040906]/90 text-neutral-400 hover:text-white'
                }`}
              >
                <span>เด้ง AF เมื่อดับรถ: {autoJumpAfOnStop ? 'ON' : 'OFF'}</span>
              </button>
            )}

            {onToggleRotate90 && (
              <button
                type="button"
                onClick={onToggleRotate90}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] whitespace-nowrap ${
                  isRotated90
                    ? 'border-emerald-400 bg-emerald-500 text-[#04110A]'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{isRotated90 ? 'จอตั้งตรง' : 'หมุนจอแนวนอน'}</span>
              </button>
            )}
          </div>

          {autoOpenedAfNotice && (
            <div className="w-full rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>{autoOpenedAfNotice}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAutoOpenedAfNotice(null);
                    setLandscapeTab('MAPS');
                  }}
                  className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-[#04110A]"
                >
                  กลับไปปรับตาราง
                </button>
                <button
                  type="button"
                  onClick={() => setAutoOpenedAfNotice(null)}
                  className="text-[11px] text-neutral-300 hover:text-white px-1.5 py-1"
                >
                  ปิด
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
      /* Compact Horizontal Top Bar: Model + Live Strip + BIN/XDF Controls + Direct Flash */
      <section className="rounded-2xl border border-purple-500/35 carbon-purple-panel p-2.5 sm:px-4 sm:py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-[#06030C]/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:border-purple-400"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-purple-400" />
                <span>หน้าหลัก</span>
              </button>
            )}
            <h1 className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap">
              1. ปรับจูนเครื่องยนต์
            </h1>
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-[#06030C]/90 px-2.5 py-1.5 text-xs font-semibold text-purple-100 max-w-[260px] sm:max-w-[340px]">
              {binBytes ? (
                <FileCode2 className="h-3.5 w-3.5 text-purple-400 shrink-0" />
              ) : kline.isConnected ? (
                <Cpu className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Cable className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
              )}
              <span className="truncate font-mono-num">
                {binBytes && binFileName
                  ? binFileName
                  : kline.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback
                  ? `กล่อง ${kline.ecmInfo.partCodeHint || kline.ecmInfo.detectedSeriesLabel || ecuProfile.code} (${kline.ecmInfo.ecmId})`
                  : kline.isConnected
                  ? 'ต่อสายแล้ว · รอดูด/เลือก .BIN'
                  : 'รอต่อกล่อง ECU · เลือก .BIN'}
              </span>
              {binBytes && kline.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback && (
                <span className="hidden sm:inline text-[11px] text-emerald-300 shrink-0">
                  · {kline.ecmInfo.partCodeHint || kline.ecmInfo.ecmId}
                </span>
              )}
            </div>
          </div>

          {/* Live Engine Telemetry Strip + Quick BIN/XDF & Direct OTG Flash Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-lg border border-purple-500/25 bg-[#06030C]/90 px-3 py-1.5 font-mono-num text-xs">
              <span>
                <span className="text-neutral-400">RPM </span>
                <strong className="text-purple-300">
                  {isEngineRunning ? liveTelemetry.rpm.toLocaleString() : '0'}
                </strong>
              </span>
              <span className="text-neutral-600">·</span>
              <span className="inline-flex items-center gap-1.5">
                {menu1AfrVisual.isOptimal && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                  />
                )}
                <span className="text-neutral-400">{fuelUnit} </span>
                <strong
                  className={`bwj-afr-transition ${
                    isEngineRunning ? menu1AfrVisual.textColorClass : 'text-neutral-500'
                  }`}
                >
                  {isEngineRunning ? formatFuelValue(calibratedMenu1Afr, fuelUnit) : '--'}
                </strong>
              </span>
              <span className="text-neutral-600">·</span>
              <span>
                <span className="text-neutral-400">TPS </span>
                <strong className="text-amber-300">
                  {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '--'}
                </strong>
              </span>
              <span className="hidden sm:inline text-neutral-600">·</span>
              <span className="hidden sm:inline">
                <span className="text-neutral-400">น้ำ </span>
                <strong className="text-white">
                  {isEngineRunning ? `${liveTelemetry.ectC.toFixed(0)}°C` : '--'}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setSavePanelOpen(false);
                setSavedVaultOpen(false);
                setLibraryBrowserOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold min-h-[34px] whitespace-nowrap transition-colors ${
                libraryBrowserOpen
                  ? 'border-purple-400 bg-violet-600 text-white'
                  : 'border-purple-500/50 bg-purple-500/20 text-purple-100 hover:bg-purple-500/30'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>เลือก .BIN &amp; .XDF ({files.length})</span>
            </button>

            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-purple-500/45 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25 min-h-[34px] whitespace-nowrap">
              <FileUp className="h-3.5 w-3.5" />
              <span>{binBytes ? `BIN: ${binFileName}` : 'เลือก .BIN'}</span>
              <input type="file" accept=".bin,.rom" onChange={handleTuningBinLoad} className="sr-only" />
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-purple-500/35 bg-[#0A0514] px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/20 min-h-[34px] whitespace-nowrap">
              <FileCode2 className="h-3.5 w-3.5" />
              <span>{xdfDoc ? 'เปลี่ยน .XDF' : 'เลือก .XDF'}</span>
              <input type="file" accept=".xdf,.xml" onChange={handleTuningXdfLoad} className="sr-only" />
            </label>

            {binBytes && (
              <button
                type="button"
                onClick={handlePrepareChecksumOnly}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25 min-h-[34px] whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Checksum</span>
              </button>
            )}

            {onSaveTunedFile && (
              <button
                type="button"
                onClick={openSavePanel}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs font-bold text-white min-h-[34px] whitespace-nowrap transition-colors"
              >
                <Save className="h-3.5 w-3.5" />
                <span>บันทึกเข้าคลัง (.BIN)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSavePanelOpen(false);
                setLibraryBrowserOpen(false);
                setSavedVaultOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold min-h-[34px] whitespace-nowrap transition-colors ${
                savedVaultOpen
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                  : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
              }`}
            >
              <FolderCheck className="h-3.5 w-3.5" />
              <span>1.1 คลังบันทึกไฟล์ ({savedFiles.length})</span>
            </button>

            {!kline.isConnected ? (
              <button
                type="button"
                onClick={() => void kline.connectAuto()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-500/20 hover:bg-purple-500/30 px-3 py-1.5 text-xs font-bold text-purple-100 min-h-[34px] whitespace-nowrap transition-colors"
              >
                <Cable className="h-3.5 w-3.5" />
                <span>ต่อสาย OTG</span>
              </button>
            ) : kline.isFlashing || kline.isReadingRom ? (
              <button
                type="button"
                onClick={kline.abortFlash}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-bold text-white min-h-[34px] whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>{kline.isReadingRom ? 'หยุดดึง' : 'หยุดแฟลช'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleQuickPullFromEcuTop()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-500/20 hover:bg-purple-500/30 px-3 py-1.5 text-xs font-bold text-purple-100 min-h-[34px] whitespace-nowrap transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>ดึงจาก ECU</span>
                </button>
                <button
                  type="button"
                  disabled={!binBytes || directPreFlashMatch.blocked}
                  onClick={() => setConfirmDirectFlash(true)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold min-h-[34px] whitespace-nowrap transition-colors ${
                    binBytes && directPreFlashMatch.blocked
                      ? 'bg-red-950/60 text-red-300 border border-red-500/50 cursor-not-allowed'
                      : binBytes
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-[#06030C]/90 text-neutral-500 cursor-not-allowed border border-purple-500/20'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>
                    {binBytes && directPreFlashMatch.blocked
                      ? 'บล็อก (ไฟล์ไม่ตรงกล่อง)'
                      : 'อัดไฟล์ที่จูนลงกล่อง'}
                  </span>
                </button>
              </>
            )}

            {onToggleColorPicker && (
              <button
                type="button"
                onClick={onToggleColorPicker}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-2.5 py-1.5 text-xs font-bold text-purple-200 transition-colors min-h-[34px] whitespace-nowrap"
              >
                <Palette className="h-3.5 w-3.5 shrink-0" />
                <span>สีหัวข้อ 1</span>
                <span
                  className="h-2.5 w-2.5 rounded-sm border border-white/25"
                  style={{ backgroundColor: activeAccentHex }}
                  aria-hidden="true"
                />
              </button>
            )}

            {onToggleRotate90 && (
              <button
                type="button"
                onClick={onToggleRotate90}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] whitespace-nowrap ${
                  isRotated90
                    ? 'border-purple-400 bg-violet-600 text-white'
                    : 'border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{isRotated90 ? 'จอตั้งตรง' : 'หมุนจอแนวนอน'}</span>
              </button>
            )}
          </div>
        </div>

        {!binBytes && !libraryBrowserOpen && (
          <div className="rounded-lg border border-purple-500/25 bg-[#06030C]/85 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-300">
            <span>
              <strong className="text-purple-300">ขั้นตอนง่ายๆ:</strong> ① กด <strong>เลือก .BIN &amp; .XDF</strong> เพื่อเลือกไฟล์ก่อนปรับจูน → ② ปรับตาราง/ปลดรอบ/ปิดเซ็นเซอร์ → ③ กด <strong>บันทึกเข้าคลัง (.BIN)</strong> แล้วไปหน้าอัดไฟล์เลือกจาก <strong>คลังบันทึกไฟล์</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setSavePanelOpen(false);
                setSavedVaultOpen(false);
                setLibraryBrowserOpen(true);
              }}
              className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-[11px] font-bold text-white whitespace-nowrap shrink-0"
            >
              เปิดคลังเลือก .BIN &amp; .XDF
            </button>
          </div>
        )}

        {/* Inline BIN & XDF Library Browser (Moved into Tuning Page) */}
        {libraryBrowserOpen && (
          <div className="space-y-3 pt-1">
            {isAdmin && ecuProfiles.length > 0 && (
              <AdminVaultUploaderPanel
                ecuProfiles={ecuProfiles}
                activeEcuCode={ecuProfile.code}
                sharedVaultFiles={sharedVaultFiles}
                onRefreshVault={onRefreshSharedVault}
                onVaultChanged={onSharedVaultChanged}
              />
            )}

            <BinXdfLibraryBrowser
              files={files}
              ecuProfiles={ecuProfiles.length > 0 ? ecuProfiles : [ecuProfile]}
              activeEcuCode={ecuProfile.code}
              customXdfItems={customXdfItems}
              activeXdfFileName={activeXdfFileName || xdfFileName}
              activeBinFileName={binFileName}
              activeBinModelLabel={binModelLabel}
              activeBinSizeKb={binBytes ? Math.round(binBytes.length / 1024) : null}
              isAdmin={isAdmin}
              kline={kline}
              accentTheme="purple"
              title="เลือก .BIN & .XDF สำหรับปรับจูน"
              subtitle="เลือกไฟล์ .BIN และจับคู่ไฟล์ .XDF จากคลังที่นี่ก่อนปรับตาราง · บันทึกเข้าคลังแอปได้เท่านั้น (ห้ามบันทึกลงเครื่อง)"
              onSelectEcuCode={onSelectEcuCode}
              onSelectBinForTuning={(file) => {
                onOpenSavedFile?.(file);
                setLibraryBrowserOpen(false);
              }}
              showFlashActions={Boolean(onSelectSavedFileForFlash)}
              onSelectBinForFlash={onSelectSavedFileForFlash}
              onDeleteBinFile={onDeleteLibraryBin}
              onUploadBinFile={isAdmin ? handleAdminUploadBinInTuning : undefined}
              onApplyXdf={(item, closeAfter) => {
                onApplyXdf?.(item, false);
                if (closeAfter) setLibraryBrowserOpen(false);
              }}
              onDeleteXdfItem={onDeleteXdfItem}
              onUploadXdfFile={isAdmin ? handleAdminUploadXdfInTuning : undefined}
              onClose={() => setLibraryBrowserOpen(false)}
              compact
            />
          </div>
        )}

        {/* Inline Save File to In-App Vault Form */}
        {savePanelOpen && (
          <form
            onSubmit={handleSaveFileSubmit}
            className="rounded-xl border border-purple-500/45 bg-purple-950/35 p-3 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-purple-300 flex items-center gap-1.5">
                <Save className="h-3.5 w-3.5" />
                <span>บันทึกเข้าคลังบันทึกไฟล์ ({ecuProfile.code}) · แก้ Checksum อัตโนมัติ · ไม่เซฟลงเครื่อง</span>
              </span>
              <button
                type="button"
                onClick={() => setSavePanelOpen(false)}
                className="text-neutral-400 hover:text-white text-[11px]"
              >
                ปิด
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-4">
                <label className="block text-[10px] text-neutral-300 mb-1">ชื่อไฟล์ในคลัง (.bin)</label>
                <input
                  type="text"
                  required
                  value={saveFileName}
                  onChange={(e) => setSaveFileName(e.target.value)}
                  className="w-full rounded-lg border border-purple-500/25 bg-[#06030C]/90 px-2.5 py-1.5 font-mono-num text-xs font-semibold text-purple-300 focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-neutral-300 mb-1">สเตจ / รอบตัด</label>
                <input
                  type="text"
                  value={saveStageLabel}
                  onChange={(e) => setSaveStageLabel(e.target.value)}
                  className="w-full rounded-lg border border-purple-500/25 bg-[#06030C]/90 px-2.5 py-1.5 text-xs text-white focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-neutral-300 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  value={saveNotes}
                  onChange={(e) => setSaveNotes(e.target.value)}
                  placeholder="รายละเอียดการจูน..."
                  className="w-full rounded-lg border border-purple-500/25 bg-[#06030C]/90 px-2.5 py-1.5 text-xs text-white focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={savingFile}
                  className="w-full rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-1.5 text-xs font-bold text-white min-h-[34px] whitespace-nowrap"
                >
                  {savingFile ? 'กำลังบันทึก...' : 'บันทึกเข้าคลัง'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Inline Saved Files Vault Drawer */}
        {savedVaultOpen && (
          <div className="rounded-xl border border-emerald-500/40 bg-[#04100b]/95 p-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <FolderCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>1.1 คลังไฟล์จูน ({savedFiles.length} ไฟล์)</span>
              </div>
              <div className="flex items-center gap-2">
                {onGoToFlashVault && (
                  <button
                    type="button"
                    onClick={onGoToFlashVault}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-[11px] font-bold text-emerald-200 whitespace-nowrap"
                  >
                    <Cpu className="h-3 w-3 shrink-0" />
                    <span>ไปหน้าอัดไฟล์</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSavedVaultOpen(false)}
                  className="text-neutral-400 hover:text-white text-[11px] px-1.5 py-1"
                >
                  ปิด
                </button>
              </div>
            </div>

            {savedFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-emerald-500/25 bg-[#020806]/80 px-3 py-5 text-center text-[11px] text-neutral-400">
                ยังไม่มีไฟล์ที่บันทึกไว้ในคลัง — ปรับตารางเสร็จแล้วกดปุ่ม <strong>บันทึกเข้าคลัง (.BIN)</strong> ด้านบนได้เลย
              </div>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                {savedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="rounded-lg border border-emerald-500/25 bg-[#020806]/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono-num text-xs font-bold text-white truncate">
                        {file.fileName}
                      </div>
                      <div className="text-[10px] font-mono-num text-neutral-400 truncate">
                        <span className="text-amber-300 font-semibold">{file.ecuCode}</span>
                        {' · '}
                        <span>{file.stageLabel}</span>
                        {' · '}
                        <span>{file.sizeKb} KB</span>
                        {file.updatedAt ? ` · ${file.updatedAt}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onOpenSavedFile && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSavedFile(file);
                            setSavedVaultOpen(false);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-2.5 py-1 text-[11px] font-bold text-purple-200 whitespace-nowrap"
                        >
                          <Sliders className="h-3 w-3 shrink-0" />
                          <span>จูนต่อ</span>
                        </button>
                      )}
                      {onSelectSavedFileForFlash && (
                        <button
                          type="button"
                          onClick={() => onSelectSavedFileForFlash(file)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-[#04110A] whitespace-nowrap"
                        >
                          <Cpu className="h-3 w-3 shrink-0" />
                          <span>เลือกไปอัด</span>
                        </button>
                      )}
                      {onDeleteSavedFile && (
                        <button
                          type="button"
                          onClick={() => onDeleteSavedFile(file.id)}
                          className="rounded-md border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 p-1 text-red-300"
                          title="ลบไฟล์ออกจากคลังบันทึกไฟล์"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {savedSuccessFile && (
          <div className="rounded-xl border border-purple-500/45 bg-purple-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-purple-200">
              <CheckCircle2 className="h-4 w-4 text-purple-400 shrink-0" />
              <span>
                บันทึกเข้าคลังบันทึกไฟล์ <strong className="font-mono-num text-white">{savedSuccessFile.fileName}</strong> ({savedSuccessFile.sizeKb} KB · ครบทุกตาราง + Checksum) เรียบร้อย — พร้อมอัดเข้ากล่องจากคลังได้ทันที
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSavePanelOpen(false);
                  setSavedVaultOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 font-bold text-emerald-200 whitespace-nowrap"
              >
                <FolderCheck className="h-3.5 w-3.5 shrink-0" />
                <span>เปิดคลังบันทึกไฟล์</span>
              </button>
              {onGoToFlashVault && (
                <button
                  type="button"
                  onClick={onGoToFlashVault}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 font-bold text-white whitespace-nowrap"
                >
                  <Cpu className="h-3.5 w-3.5 shrink-0" />
                  <span>ไปหน้าอัดไฟล์จากคลัง</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSavedSuccessFile(null)}
                className="text-neutral-400 hover:text-white px-1.5 py-1"
              >
                ปิด
              </button>
            </div>
          </div>
        )}

        {binBytes && directPreFlashMatch.blocked && !kline.isFlashing && (
          <div className="rounded-xl border border-red-500/60 bg-red-950/45 px-3.5 py-2 flex items-center gap-2 text-xs text-red-100">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
            <span>
              <strong className="text-red-200">บล็อกก่อนลบกล่อง: </strong>
              {directPreFlashMatch.reason}
            </span>
          </div>
        )}

        {kline.isAntiSleepActive && !kline.isFlashing && kline.isConnected && (
          <div className="rounded-xl border border-amber-400/55 bg-amber-950/40 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <span>
              <strong className="text-white">เลี้ยงสัญญาณ 0x7E กันกล่องหลับอยู่ — </strong>
              สามารถกดอัดกู้กล่องซ้ำได้ทันที
            </span>
            <button
              type="button"
              onClick={kline.stopAntiSleepHold}
              className="rounded-lg border border-amber-400/40 bg-[#06030C] px-2.5 py-1 text-xs font-semibold text-amber-200 hover:text-white"
            >
              หยุดเลี้ยง 0x7E
            </button>
          </div>
        )}

        {/* Post-Failure / Dead-Box Recovery Banner */}
        {canUseDirectRecovery && !confirmDirectFlash && binBytes && !kline.isFlashing && !directPreFlashMatch.blocked && (
          <div className="rounded-xl border border-amber-500/45 bg-amber-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 font-semibold text-amber-200">
                <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  {kline.ecmInfo?.isRecovery
                    ? 'ตรวจพบกล่องอยู่ในสถานะ Recovery (ลงท้าย 0000) — พร้อมอัดกู้กล่องด้วย Recovery Mode'
                    : 'การอัดไฟล์ล่าสุดไม่สำเร็จ — สามารถกดใช้ Recovery Mode เพื่อกู้กล่องได้'}
                </span>
              </div>
              <p className="text-[11px] text-amber-100/90 pl-6">
                คำแนะนำ: เลี้ยงไฟแบตให้นิ่งที่ <strong className="text-white">12.2V–12.6V+</strong> (ห้ามโหลดลง 11V) · เปิดกุญแจ <strong className="text-white">ON</strong> ค้างไว้ · ใช้ไฟล์ .BIN ตรงรุ่น แล้วกดกู้กล่อง
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRecoveryMode(true);
                setConfirmDirectFlash(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#040906] whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>กู้กล่องด้วย Recovery Mode</span>
            </button>
          </div>
        )}

        {/* Inline Direct-Flash Confirmation + Progress Bar */}
        {confirmDirectFlash && binBytes && !kline.isFlashing && (
          <div className="rounded-xl border border-red-500/45 bg-red-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-red-100">
              <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
              <span>
                ยืนยันเขียนไฟล์จูน <strong>{binFileName}</strong> ({(binBytes.length / 1024).toFixed(0)} KB) ลงกล่อง {kline.ecmInfo?.ecmId || ecuProfile.code}? (แก้ Checksum อัตโนมัติ --fix-checksum) ห้ามปิดสวิตช์กุญแจ!
              </span>
              {canUseDirectRecovery && (
                <button
                  type="button"
                  onClick={() => setRecoveryMode((v) => !v)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                    recoveryMode || kline.ecmInfo?.isRecovery
                      ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                      : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-400'
                  }`}
                >
                  Recovery Mode: {recoveryMode || kline.ecmInfo?.isRecovery ? 'ON' : 'OFF'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDirectFlash(false)}
                className="rounded-lg border border-purple-500/25 bg-[#06030C]/90 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void handleDirectFlashEditedBin()}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-500"
              >
                {canUseDirectRecovery && (recoveryMode || kline.ecmInfo?.isRecovery)
                  ? 'เริ่มกู้กล่องด้วย Recovery Mode'
                  : 'เริ่มเขียนลงกล่องเลย'}
              </button>
            </div>
          </div>
        )}

        {kline.isFlashing && (
          <div className="rounded-xl border border-purple-500/45 bg-purple-950/35 px-3.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono-num text-purple-200">
              <span>
                {kline.progress?.phase === 'pre-write'
                  ? `เตรียมปลดล็อก Seed-Key / Erase (${kline.progress.countdown ?? 0}s)`
                  : kline.progress?.phase === 'reading'
                  ? `กำลังดูดไฟล์ ROM ${((kline.progress?.bytesSent ?? 0) / 1024).toFixed(1)} / ${(
                      (kline.progress?.totalBytes ?? 0) / 1024
                    ).toFixed(1)} KB`
                  : `กำลังเขียนลงกล่อง ${((kline.progress?.bytesSent ?? 0) / 1024).toFixed(1)} / ${(
                      (kline.progress?.totalBytes ?? 0) / 1024
                    ).toFixed(1)} KB`}
              </span>
              <span>
                {kline.progress?.phase === 'writing' || kline.progress?.phase === 'reading'
                  ? `${flashPct}% · ${(kline.progress.speedKbs ?? 0).toFixed(2)} KB/s`
                  : `${flashPct}%`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#06030C] overflow-hidden border border-purple-500/25">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-purple-400 transition-all duration-150"
                style={{
                  width: `${
                    kline.progress?.phase === 'pre-write'
                      ? Math.min(
                          100,
                          Math.max(
                            0,
                            (kline.progress.countdown ?? 0) > 3
                              ? ((10 - (kline.progress.countdown ?? 10)) / 10) * 100
                              : ((3 - (kline.progress.countdown ?? 3)) / 3) * 100
                          )
                        )
                      : flashPct
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Horizontal Sub-Workspace Tabs + 80/20 Code/Table Toggle + File Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-purple-500/20">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-purple-500/25 bg-[#06030C]/90 p-0.5">
              <button
                type="button"
                onClick={() => setLandscapeTab('MAPS')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  landscapeTab === 'MAPS'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ตารางจูน · ปลดรอบ &amp; ปิดเซ็นเซอร์
              </button>
              <button
                type="button"
                onClick={() => setLandscapeTab('IGNITION_BUILDER')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  landscapeTab === 'IGNITION_BUILDER'
                    ? 'bg-amber-500 text-[#05030A] font-bold'
                    : 'text-amber-200 hover:text-white'
                }`}
              >
                สร้างตารางไฟ (°BTDC)
              </button>
              <button
                type="button"
                onClick={() => setLandscapeTab('AFR_AUTO')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  landscapeTab === 'AFR_AUTO'
                    ? 'bg-violet-600 text-white font-bold'
                    : 'text-purple-200 hover:text-white'
                }`}
              >
                จูน AFR ออโต้ (ลูก·ชัก)
              </button>
              <button
                type="button"
                onClick={() => setLandscapeTab('AF_LIVE')}
                className="px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-neutral-300 hover:text-white"
              >
                ตารางเอเอฟเรียลไทม์
              </button>
              <button
                type="button"
                onClick={() => setLandscapeTab('2D_GRAPH')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  landscapeTab === '2D_GRAPH'
                    ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-[#030605] font-bold'
                    : 'text-cyan-300 hover:text-white'
                }`}
              >
                กราฟแท่ง 2D · เทียบค่าเดิม-ใหม่
              </button>
              <button
                type="button"
                onClick={() => setLandscapeTab('SENSORS')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  landscapeTab === 'SENSORS'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ชุดปิดเซ็นเซอร์ (เฉพาะแผง)
              </button>
            </div>

            {onToggleAutoJumpAfOnStop && (
              <button
                type="button"
                onClick={onToggleAutoJumpAfOnStop}
                title="เมื่อดับเครื่องยนต์ ระบบจะเด้งไปหน้าตารางเอเอฟเรียลไทม์ให้อัตโนมัติ"
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  autoJumpAfOnStop
                    ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-400 hover:text-white'
                }`}
              >
                เด้ง AF เมื่อดับรถ: {autoJumpAfOnStop ? 'ON' : 'OFF'}
              </button>
            )}
          </div>

          <p className="text-[11px] font-mono-num text-neutral-400 truncate max-w-full">
            {binBytes
              ? `ไฟล์ที่คอนเน็ค: ${binFileName} · ${(binBytes.length / 1024).toFixed(0)} KB · ${TUNING_ECU_LABELS[binEcuType] || 'Keihin'}`
              : kline.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback
              ? `กล่องที่คอนเน็ค: ${kline.ecmInfo.partCodeHint || kline.ecmInfo.detectedSeriesLabel || ecuProfile.code}`
              : kline.isConnected
              ? 'ต่อสาย OTG แล้ว · กด "ดึงจาก ECU" หรือ "เลือก .BIN" เพื่อเชื่อมไฟล์กับกล่อง'
              : 'ยังไม่ได้ต่อสายกล่อง ECU · ต่อสาย OTG หรือเลือกไฟล์ .BIN'}
            {kline.isConnected && kline.ecmInfo?.ecmId && kline.ecmInfo.ecmId !== '-' && !kline.ecmInfo.isForcedFallback
              ? ` · กล่องจริง: ${kline.ecmInfo.partCodeHint ? `${kline.ecmInfo.partCodeHint} (` : ''}${kline.ecmInfo.ecmId}${kline.ecmInfo.partCodeHint ? ')' : ''}`
              : ''}
            {xdfDoc ? ` · XDF ${xdfDoc.tables.length} ตาราง` : ' · Auto XDF พร้อมใช้'}
          </p>
        </div>
      </section>
      )}

      {landscapeTab === '2D_GRAPH' && (
        <Tuning2DBarComparison
          mapData={mapData}
          ecuCode={ecuProfile.code}
          onUpdateMapData={onUpdateMap}
          liveTelemetry={liveTelemetry}
          revLimitRpm={ecuProfile.revLimitRpm}
          fuelUnit={fuelUnit}
          onOpenRealFuelTable={() => setLandscapeTab('MAPS')}
          accentHex={activeAccentHex}
        />
      )}

      {landscapeTab === 'MAPS' && (
        <div className="space-y-4">
          {/* Synced 2D Luminous Comparison Bar Graph directly paired with the Main Tuning Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span>กราฟแท่ง 2D เปรียบเทียบค่าเดิมกับค่าจูนใหม่</span>
                </h2>
                <span className="text-[11px] text-slate-400">
                  แก้ตัวเลขในตารางด้านล่างแล้วกราฟอัปเดตตามทันที
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowMain2DBarGraph((v) => !v)}
                  className="rounded-xl border border-slate-800 bg-[#050811] hover:border-cyan-500/40 px-3 py-1 text-xs font-semibold text-slate-300 transition-colors"
                >
                  {showMain2DBarGraph ? 'พับกราฟ 2D' : 'เปิดกราฟแท่ง 2D'}
                </button>
              </div>
            </div>

            {showMain2DBarGraph && (
              <Tuning2DBarComparison
                mapData={mapData}
                ecuCode={ecuProfile.code}
                onUpdateMapData={onUpdateMap}
                liveTelemetry={liveTelemetry}
                revLimitRpm={ecuProfile.revLimitRpm}
                fuelUnit={fuelUnit}
                compact={true}
                hideEditableTable={true}
                syncLayer={
                  activeTuningLayer === 'IGNITION' || activeTuningLayer === 'SHIFT_IGN'
                    ? 'IGNITION'
                    : 'FUEL'
                }
                syncTpsRowIdx={selectedCellInfo?.rowIdx}
                syncFocusColIdx={selectedCellInfo?.colIdx}
                onSelectCell={handleSelectCellFrom2D}
                onLayerChange={setActiveTuningLayer}
                accentHex={activeAccentHex}
              />
            )}
          </div>

          <TuningHeatmapGrid
            mapData={mapData}
            ecuProfile={ecuProfile}
            liveTelemetry={liveTelemetry}
            fuelUnit={fuelUnit}
            sensorFlags={sensorFlags}
            isLandscapeMode={isRotated90}
            externalActiveLayer={activeTuningLayer}
            externalFocusCoord={externalFocusCoord}
            onActiveLayerChange={setActiveTuningLayer}
            onSelectedCellChange={setSelectedCellInfo}
            onUpdateMap={onUpdateMap}
            onUpdateRevLimit={onUpdateRevLimit}
            onApplyIdleLope={onApplyIdleLope}
            tableGradient={tableGradient}
            onUpdateTableGradient={onUpdateTableGradient}
            onOpenIgnitionBuilder={handleOpenIgnitionBuilder}
            onOpenAfrBuilder={handleOpenAfrBuilder}
          />

          <SensorDisablerPanel
            flags={sensorFlags}
            ecuCode={ecuProfile.code}
            theme="purple"
            onUpdateFlags={onUpdateSensorFlags}
            onApplyIdleLope={onApplyIdleLope}
          />
        </div>
      )}

      {landscapeTab === 'IGNITION_BUILDER' && (
        <EngineAutoTuneBuilder
          section="IGNITION"
          mapData={mapData}
          ecuProfile={ecuProfile}
          fuelUnit={fuelUnit}
          sensorHistory={sensorHistory}
          tableGradient={tableGradient}
          onApplyMap={(nextMap, opts) => {
            onUpdateMap(nextMap);
            if (opts?.targetLayer) {
              setActiveTuningLayer(opts.targetLayer);
            }
            setLandscapeTab('MAPS');
          }}
        />
      )}

      {landscapeTab === 'AFR_AUTO' && (
        <EngineAutoTuneBuilder
          section="AFR"
          mapData={mapData}
          ecuProfile={ecuProfile}
          fuelUnit={fuelUnit}
          sensorHistory={sensorHistory}
          tableGradient={tableGradient}
          onApplyMap={(nextMap, opts) => {
            onUpdateMap(nextMap);
            if (opts?.targetLayer) {
              setActiveTuningLayer(opts.targetLayer);
            }
            setLandscapeTab('MAPS');
          }}
        />
      )}

      {landscapeTab === 'AF_LIVE' && (
        <RemapSignalPreview
          mapData={mapData}
          fuelUnit={fuelUnit}
          revLimitRpm={ecuProfile.revLimitRpm}
          ecuCode={ecuProfile.code}
          liveTelemetry={liveTelemetry}
          sensorHistory={sensorHistory}
        />
      )}

      {landscapeTab === 'SENSORS' && (
        <SensorDisablerPanel
          flags={sensorFlags}
          ecuCode={ecuProfile.code}
          theme="purple"
          onUpdateFlags={onUpdateSensorFlags}
          onApplyIdleLope={onApplyIdleLope}
        />
      )}
    </div>
  );
};
