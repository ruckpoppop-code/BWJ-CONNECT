import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FileCode2,
  FileUp,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EcuProfile, TuneFileItem, XdfLibraryItem } from '../types/remap';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  extractHondaPartToken,
  lookupEcmDatabase,
  normalizeHondaSeriesFamily,
} from '../lib/hondaEcuFlash';
import {
  getBuiltinXdfCatalog,
  matchesHondaSearchQuery,
  recommendXdfForBin,
} from '../lib/xdfMatcher';

export interface BinXdfLibraryBrowserProps {
  files: TuneFileItem[];
  ecuProfiles: EcuProfile[];
  activeEcuCode: string;
  customXdfItems?: XdfLibraryItem[];
  activeXdfFileName?: string;
  activeBinFileName?: string;
  activeBinModelLabel?: string;
  activeBinSizeKb?: number | null;
  isAdmin: boolean;
  kline?: UseKlineAutoConnectReturn;
  defaultTab?: 'BIN' | 'XDF';
  accentTheme?: 'purple' | 'emerald';
  title?: string;
  subtitle?: string;
  loadedFlashId?: string | null;
  flashingId?: string | null;
  otgConnected?: boolean;
  onSelectEcuCode?: (ecuCode: string) => void;
  onSelectBinForTuning?: (file: TuneFileItem) => void;
  onSelectBinForFlash?: (file: TuneFileItem) => void;
  onStartFlashBin?: (file: TuneFileItem) => void;
  onDeleteBinFile?: (id: string) => void;
  onUploadBinFile?: (file: File) => Promise<void> | void;
  onApplyXdf?: (item: XdfLibraryItem, closeOrOpenTuning?: boolean) => void;
  onDeleteXdfItem?: (id: string) => void;
  onUploadXdfFile?: (file: File) => Promise<string | null | void> | void;
  onClose?: () => void;
  primaryBinActionLabel?: string;
  secondaryXdfActionLabel?: string;
  showFlashActions?: boolean;
  compact?: boolean;
}

export const BinXdfLibraryBrowser: React.FC<BinXdfLibraryBrowserProps> = ({
  files,
  ecuProfiles,
  activeEcuCode,
  customXdfItems = [],
  activeXdfFileName = '',
  activeBinFileName = '',
  activeBinModelLabel = '',
  activeBinSizeKb = null,
  isAdmin,
  kline,
  defaultTab = 'BIN',
  accentTheme = 'purple',
  title,
  subtitle,
  loadedFlashId = null,
  flashingId = null,
  otgConnected = false,
  onSelectEcuCode,
  onSelectBinForTuning,
  onSelectBinForFlash,
  onStartFlashBin,
  onDeleteBinFile,
  onUploadBinFile,
  onApplyXdf,
  onDeleteXdfItem,
  onUploadXdfFile,
  onClose,
  primaryBinActionLabel = 'เลือกไปจูน',
  secondaryXdfActionLabel = 'ใช้ XDF + ปิดหน้าเลือก',
  showFlashActions = false,
  compact = false,
}) => {
  const [fileManagerTab, setFileManagerTab] = useState<'BIN' | 'XDF'>(defaultTab);
  const [binFilter, setBinFilter] = useState<'ALL' | 'SAVED' | 'PRESETS'>('ALL');
  const [binSearchQuery, setBinSearchQuery] = useState('');
  const [xdfFilter, setXdfFilter] = useState<'MODEL' | 'UPLOADED' | 'ALL'>('ALL');
  const [xdfSearchQuery, setXdfSearchQuery] = useState('');
  const [xdfUploadError, setXdfUploadError] = useState<string | null>(null);

  useEffect(() => {
    setFileManagerTab(defaultTab);
  }, [defaultTab]);

  const isPurple = accentTheme === 'purple';
  const accent = isPurple
    ? {
        sectionBorder: 'border-purple-500/35',
        headerBg: 'bg-[#090412]/95 border-purple-500/25',
        tabBar: 'border-purple-500/25 bg-[#05020A]/90',
        tabActive: 'bg-violet-600 text-white',
        inputBorder: 'border-purple-500/25 bg-[#05020A]/90 focus:border-purple-400',
        icon: 'text-purple-400',
        filterActive: 'bg-purple-500/25 text-purple-100',
        chipBtn:
          'border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25',
        solidBtn: 'bg-violet-600 text-white hover:bg-violet-500',
        cardActive: 'border-purple-400 bg-purple-950/35',
        cardIdle: 'border-purple-500/20 bg-[#05020A]/85',
        recBox: 'border-purple-500/35 bg-purple-950/25',
        recText: 'text-purple-200',
      }
    : {
        sectionBorder: 'border-emerald-500/25',
        headerBg: 'carbon-black-surface border-emerald-500/20',
        tabBar: 'border-emerald-500/25 bg-[#040906]/90',
        tabActive: 'bg-emerald-500 text-[#04110A]',
        inputBorder: 'border-emerald-500/25 bg-[#040906]/90 focus:border-emerald-400',
        icon: 'text-emerald-400',
        filterActive: 'bg-emerald-500/25 text-emerald-200',
        chipBtn:
          'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22',
        solidBtn: 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400',
        cardActive: 'border-emerald-400 bg-emerald-950/30',
        cardIdle: 'border-emerald-500/20 bg-[#040906]/85',
        recBox: 'border-emerald-500/35 bg-emerald-950/25',
        recText: 'text-emerald-300',
      };

  const hasReadEcuId = Boolean(
    kline?.isConnected && kline.ecmInfo && !kline.ecmInfo.isForcedFallback
  );
  const readEcmDb =
    hasReadEcuId && kline?.ecmInfo?.ecmId
      ? lookupEcmDatabase(kline.ecmInfo.ecmId)
      : undefined;
  const readEcuPartRaw = hasReadEcuId
    ? readEcmDb?.part_code ||
      kline?.ecmInfo?.partCodeHint ||
      kline?.ecmInfo?.detectedSeriesLabel ||
      ''
    : '';
  const readEcuToken = useMemo(
    () => extractHondaPartToken(readEcuPartRaw),
    [readEcuPartRaw]
  );
  const readEcuFamily = useMemo(
    () => normalizeHondaSeriesFamily(readEcuToken.seriesCode),
    [readEcuToken.seriesCode]
  );
  const readEcuSummary = hasReadEcuId
    ? [
        readEcmDb?.part_code ||
          kline?.ecmInfo?.partCodeHint ||
          kline?.ecmInfo?.detectedSeriesLabel ||
          activeEcuCode,
        kline?.ecmInfo?.ecmId && kline.ecmInfo.ecmId !== '-'
          ? `ECM ID: ${kline.ecmInfo.ecmId}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  useEffect(() => {
    if (hasReadEcuId) {
      setBinFilter('PRESETS');
    }
  }, [hasReadEcuId, kline?.ecmInfo?.ecmId]);

  const activeProfile = ecuProfiles.find((p) => p.code === activeEcuCode) ?? ecuProfiles[0];

  // BIN filtering
  const trimmedBinQuery = binSearchQuery.trim().toLowerCase();
  const userSavedFiles = useMemo(
    () => files.filter((f) => f.isUserSaved && !f.id.startsWith('vf_')),
    [files]
  );

  const matchedBinFiles = useMemo(() => {
    return files.filter((f) => {
      if (f.ecuCode === activeEcuCode) return true;
      if (!hasReadEcuId) return false;
      const text = `${f.ecuCode} ${f.fileName} ${f.binModelLabel ?? ''}`.toUpperCase();
      if (
        readEcuToken.partCodeHint &&
        text.includes(readEcuToken.partCodeHint.toUpperCase())
      ) {
        return true;
      }
      if (readEcuFamily) {
        const fTok = extractHondaPartToken(text);
        const fFam = normalizeHondaSeriesFamily(fTok.seriesCode);
        if (fFam && fFam === readEcuFamily) return true;
      }
      return false;
    });
  }, [files, activeEcuCode, hasReadEcuId, readEcuToken.partCodeHint, readEcuFamily]);

  const visibleBinFiles = useMemo(() => {
    let base: TuneFileItem[];
    if (trimmedBinQuery) {
      base = files;
    } else if (binFilter === 'SAVED') {
      base = userSavedFiles;
    } else if (binFilter === 'PRESETS') {
      base = matchedBinFiles;
    } else {
      const matchedIds = new Set(matchedBinFiles.map((f) => f.id));
      const restSaved = userSavedFiles.filter((f) => !matchedIds.has(f.id));
      const restPresets = files.filter(
        (f) => !matchedIds.has(f.id) && !(f.isUserSaved && !f.id.startsWith('vf_'))
      );
      base = [...matchedBinFiles, ...restSaved, ...restPresets];
    }

    if (!trimmedBinQuery) return base;
    return base.filter((f) => {
      const text = `${f.fileName} ${f.ecuCode} ${f.stageLabel} ${f.notes} ${f.binModelLabel ?? ''}`;
      return matchesHondaSearchQuery(text, trimmedBinQuery);
    });
  }, [files, userSavedFiles, matchedBinFiles, binFilter, trimmedBinQuery]);

  // Auto-recommend XDF whenever user searches for a BIN or has a BIN loaded
  const autoRecommendedXdfs = useMemo(() => {
    const queryHasText = binSearchQuery.trim().length > 0;
    const hasLoadedBin = Boolean(activeBinFileName);
    if (!queryHasText && !hasLoadedBin) return [];

    const firstMatchedBin = trimmedBinQuery ? visibleBinFiles[0] : undefined;
    return recommendXdfForBin({
      searchQuery: binSearchQuery,
      binFileName: firstMatchedBin?.fileName ?? activeBinFileName ?? '',
      binModelLabel: firstMatchedBin?.binModelLabel ?? activeBinModelLabel ?? '',
      binSizeKb: firstMatchedBin?.sizeKb ?? activeBinSizeKb ?? null,
      activeEcuCode: firstMatchedBin?.ecuCode ?? activeEcuCode,
      customXdfItems,
      ecuProfiles,
      limit: 3,
    });
  }, [
    binSearchQuery,
    trimmedBinQuery,
    visibleBinFiles,
    activeBinFileName,
    activeBinModelLabel,
    activeBinSizeKb,
    activeEcuCode,
    customXdfItems,
    ecuProfiles,
  ]);

  // Separate XDF catalog & filtering (keep duplicate XDF entries intact)
  const builtinXdfs = useMemo(() => getBuiltinXdfCatalog(), []);
  const trimmedXdfQuery = xdfSearchQuery.trim().toLowerCase();
  const visibleXdfItems = useMemo(() => {
    const combined = [...customXdfItems, ...builtinXdfs];
    let filtered = combined;
    if (trimmedXdfQuery) {
      filtered = combined.filter((x) => {
        const hay = `${x.fileName} ${x.ecuCode} ${x.modelLabel} ${x.notes ?? ''}`;
        return matchesHondaSearchQuery(hay, trimmedXdfQuery);
      });
    } else if (xdfFilter === 'UPLOADED') {
      filtered = customXdfItems;
    } else if (xdfFilter === 'MODEL') {
      filtered = combined.filter(
        (x) => x.ecuCode === activeEcuCode || x.isUserUploaded
      );
    }
    return filtered;
  }, [customXdfItems, builtinXdfs, xdfFilter, trimmedXdfQuery, activeEcuCode]);

  const handleBinInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadBinFile) return;
    await onUploadBinFile(file);
    setFileManagerTab('BIN');
    setBinSearchQuery(file.name.replace(/\.(bin|rom)$/i, ''));
    e.target.value = '';
  };

  const handleXdfInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadXdfFile) return;
    setXdfUploadError(null);
    const errMsg = await onUploadXdfFile(file);
    if (typeof errMsg === 'string' && errMsg) {
      setXdfUploadError(errMsg);
    } else {
      setFileManagerTab('XDF');
    }
    e.target.value = '';
  };

  return (
    <section className={`rounded-2xl border ${accent.sectionBorder} bg-[#06030C]/92 overflow-hidden`}>
      {(title || subtitle || onClose) && (
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            {title && (
              <h2 className="font-display text-sm sm:text-base font-bold text-white leading-snug">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-[11px] sm:text-xs text-neutral-300 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-neutral-200 shrink-0 min-h-[34px]"
              aria-label="ปิดหน้าต่างเลือกไฟล์"
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ปิด</span>
            </button>
          )}
        </div>
      )}

      {/* Top Tab Switcher (BIN vs XDF) */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b px-3.5 sm:px-5 py-3 ${accent.headerBg}`}>
        <div className={`grid grid-cols-2 sm:inline-flex items-center gap-1.5 rounded-xl border p-1 w-full sm:w-auto ${accent.tabBar}`}>
          <button
            type="button"
            onClick={() => setFileManagerTab('BIN')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
              fileManagerTab === 'BIN'
                ? accent.tabActive
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">จัดการไฟล์ .BIN ({files.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setFileManagerTab('XDF')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
              fileManagerTab === 'XDF'
                ? accent.tabActive
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              จัดการไฟล์ .XDF ({customXdfItems.length + builtinXdfs.length})
            </span>
          </button>
        </div>

        {isAdmin &&
          (fileManagerTab === 'BIN' && onUploadBinFile ? (
            <label className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[38px] ${accent.chipBtn}`}>
              <FileUp className="h-4 w-4 shrink-0" />
              <span>เพิ่มไฟล์ .BIN</span>
              <input
                type="file"
                accept=".bin,.rom"
                onChange={handleBinInputChange}
                className="sr-only"
              />
            </label>
          ) : fileManagerTab === 'XDF' && onUploadXdfFile ? (
            <label className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[38px] ${accent.chipBtn}`}>
              <FileUp className="h-4 w-4 shrink-0" />
              <span>เพิ่มไฟล์ .XDF</span>
              <input
                type="file"
                accept=".xdf,.xml"
                onChange={handleXdfInputChange}
                className="sr-only"
              />
            </label>
          ) : null)}
      </div>

      {/* TAB 1: BIN FILES + AUTO XDF RECOMMENDATIONS */}
      {fileManagerTab === 'BIN' && (
        <div className="p-3.5 sm:p-5 space-y-3.5">
          {/* Search BIN + Model Select + Filter */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className={`h-4 w-4 ${accent.icon} opacity-75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none`} />
              <input
                type="text"
                value={binSearchQuery}
                onChange={(e) => setBinSearchQuery(e.target.value)}
                placeholder="ค้นหาไฟล์ .BIN (เช่น K1Z, KWW, K03, Lead, PCX)..."
                className={`w-full rounded-xl border pl-9 pr-14 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none min-h-[42px] ${accent.inputBorder}`}
              />
              {binSearchQuery && (
                <button
                  type="button"
                  onClick={() => setBinSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-300 hover:text-white"
                >
                  ล้าง
                </button>
              )}
            </div>

            {!trimmedBinQuery && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 min-w-0">
                {onSelectEcuCode && (
                  <select
                    aria-label="เลือกรุ่นรถหรือรหัสกล่อง ECU"
                    value={activeEcuCode}
                    onChange={(e) => {
                      onSelectEcuCode(e.target.value);
                      setBinFilter('PRESETS');
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold text-neutral-100 focus:outline-none min-h-[42px] w-full sm:w-auto sm:max-w-[230px] ${accent.inputBorder}`}
                  >
                    {ecuProfiles.map((ecu) => (
                      <option key={ecu.code} value={ecu.code}>
                        {ecu.modelName}
                      </option>
                    ))}
                  </select>
                )}

                <div className={`flex items-center rounded-xl border p-1 text-[11px] sm:text-xs overflow-x-auto max-w-full ${accent.tabBar}`}>
                  {[
                    {
                      id: 'PRESETS' as const,
                      label: hasReadEcuId
                        ? `ตรงรหัสกล่อง (${matchedBinFiles.length})`
                        : `ตรงรุ่น (${matchedBinFiles.length})`,
                    },
                    {
                      id: 'SAVED' as const,
                      label: `คลังบันทึกไฟล์ (${userSavedFiles.length})`,
                    },
                    { id: 'ALL' as const, label: `ทุกรุ่น (${files.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBinFilter(tab.id)}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap min-h-[34px] shrink-0 ${
                        binFilter === tab.id
                          ? accent.filterActive
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {hasReadEcuId && (
            <div className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${accent.recBox}`}>
              <span className="font-mono-num text-neutral-100 min-w-0 break-words">
                อ่านรหัสกล่องได้: <strong className="text-white">{readEcuSummary}</strong> ·{' '}
                <span className={accent.recText}>
                  แสดงรายการไฟล์ .BIN ให้คุณเลือกเองตามรหัสกล่อง
                </span>
              </span>
              {binFilter !== 'PRESETS' && (
                <button
                  type="button"
                  onClick={() => setBinFilter('PRESETS')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${accent.chipBtn}`}
                >
                  เฉพาะตรงรหัสกล่อง
                </button>
              )}
            </div>
          )}

          {/* Auto Recommended XDF */}
          {autoRecommendedXdfs.length > 0 && (
            <div className={`rounded-xl border p-3 space-y-2 ${accent.recBox}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${accent.recText}`}>
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {trimmedBinQuery
                      ? `แนะนำไฟล์ .XDF อัตโนมัติสำหรับ "${binSearchQuery.trim()}"`
                      : `แนะนำไฟล์ .XDF คู่กับไฟล์ .BIN ที่กำลังเปิดจูน`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFileManagerTab('XDF');
                    if (trimmedBinQuery) setXdfSearchQuery(binSearchQuery.trim());
                  }}
                  className={`text-[11px] font-semibold hover:text-white whitespace-nowrap shrink-0 ${accent.recText}`}
                >
                  ดูคลัง XDF →
                </button>
              </div>

              <div className="space-y-2">
                {autoRecommendedXdfs.map(({ item, reason }) => {
                  const isCurrentXdf = activeXdfFileName === item.fileName;
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-white/10 bg-[#04060A]/85 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-mono-num text-xs font-bold text-white break-all sm:truncate">
                          {item.fileName}
                        </p>
                        <p className="text-[11px] text-neutral-400 font-mono-num break-words">
                          {reason} · {item.tableCount} ตาราง · {item.romSizeKb} KB
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {onApplyXdf && (
                          <>
                            <button
                              type="button"
                              onClick={() => onApplyXdf(item, false)}
                              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap min-h-[34px] ${
                                isCurrentXdf ? accent.cardActive + ' text-white' : accent.chipBtn
                              }`}
                            >
                              {isCurrentXdf ? 'กำลังใช้ ✓' : 'เลือกใช้ XDF'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onApplyXdf(item, true)}
                              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap min-h-[34px] ${accent.solidBtn}`}
                            >
                              {secondaryXdfActionLabel}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* BIN Files List */}
          {visibleBinFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#04060A]/75 px-4 py-6 text-center text-xs text-neutral-400">
              {isAdmin
                ? 'ไม่พบไฟล์ .BIN ที่ตรงกับคำค้นหา — กด "เพิ่มไฟล์ .BIN" ด้านบนเพื่ออัปโหลดได้'
                : 'ไม่พบไฟล์ .BIN ที่ตรงกับคำค้นหา — ลองค้นด้วยรหัสกล่องอื่นหรือเลือกแท็บ "ทุกรุ่น"'}
            </div>
          ) : (
            <div className={`space-y-2 ${compact ? 'max-h-[380px] overflow-y-auto pr-0.5' : 'max-h-[480px] overflow-y-auto pr-0.5'}`}>
              {visibleBinFiles.map((file) => {
                const isActiveBin =
                  loadedFlashId === file.id ||
                  (Boolean(activeBinFileName) && activeBinFileName === file.fileName);
                const isPersonalSaved = file.isUserSaved && !file.id.startsWith('vf_');
                return (
                  <div
                    key={file.id}
                    className={`rounded-xl border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0 ${
                      isActiveBin ? accent.cardActive : accent.cardIdle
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
                        {isPersonalSaved ? (
                          <span className="text-emerald-300"> · บันทึกไว้ในคลัง</span>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onSelectBinForTuning && (
                        <button
                          type="button"
                          onClick={() => onSelectBinForTuning(file)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                            isActiveBin
                              ? `border ${accent.cardActive} text-white`
                              : accent.solidBtn
                          }`}
                        >
                          <Sliders className="h-3.5 w-3.5 shrink-0" />
                          <span>{isActiveBin ? 'กำลังเปิดจูน ✓' : primaryBinActionLabel}</span>
                        </button>
                      )}

                      {showFlashActions && onSelectBinForFlash && (
                        <button
                          type="button"
                          onClick={() => onSelectBinForFlash(file)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${accent.chipBtn}`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>เลือกไปอัด</span>
                        </button>
                      )}

                      {showFlashActions && onStartFlashBin && (
                        <button
                          type="button"
                          disabled={flashingId === file.id || !otgConnected}
                          onClick={() => onStartFlashBin(file)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                            !otgConnected
                              ? 'bg-[#0b120e] text-neutral-500 cursor-not-allowed border border-white/10'
                              : 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400'
                          }`}
                        >
                          <Cpu className="h-3.5 w-3.5 shrink-0" />
                          <span>{flashingId === file.id ? 'กำลังอัด...' : 'อัดทันที'}</span>
                        </button>
                      )}

                      {onDeleteBinFile && (!file.id.startsWith('vf_') || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => onDeleteBinFile(file.id)}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                          title="ลบไฟล์ .BIN"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: XDF FILES */}
      {fileManagerTab === 'XDF' && (
        <div className="p-3.5 sm:p-5 space-y-3.5">
          {xdfUploadError && (
            <div className="rounded-xl border border-red-500/45 bg-red-950/35 px-3.5 py-2.5 text-xs text-red-200">
              {xdfUploadError}
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className={`h-4 w-4 ${accent.icon} opacity-75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none`} />
              <input
                type="text"
                value={xdfSearchQuery}
                onChange={(e) => setXdfSearchQuery(e.target.value)}
                placeholder="ค้นหาไฟล์ .XDF ตามชื่อไฟล์ รุ่นรถ หรือรหัสกล่อง เช่น K1Z, KWW, 256KB..."
                className={`w-full rounded-xl border pl-9 pr-14 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none min-h-[42px] ${accent.inputBorder}`}
              />
              {xdfSearchQuery && (
                <button
                  type="button"
                  onClick={() => setXdfSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-300 hover:text-white"
                >
                  ล้าง
                </button>
              )}
            </div>

            {!trimmedXdfQuery && (
              <div className={`flex items-center rounded-xl border p-1 text-[11px] sm:text-xs overflow-x-auto max-w-full shrink-0 ${accent.tabBar}`}>
                {[
                  { id: 'MODEL' as const, label: `ตรงกล่อง ${activeProfile?.code ?? ''}` },
                  { id: 'UPLOADED' as const, label: `อัปโหลดเอง (${customXdfItems.length})` },
                  {
                    id: 'ALL' as const,
                    label: `ทั้งหมด (${customXdfItems.length + builtinXdfs.length})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setXdfFilter(tab.id)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap min-h-[34px] shrink-0 ${
                      xdfFilter === tab.id
                        ? accent.filterActive
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleXdfItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#04060A]/75 px-4 py-6 text-center text-xs text-neutral-400">
              {isAdmin
                ? 'ยังไม่มีไฟล์ .XDF ในหมวดนี้ — กด "เพิ่มไฟล์ .XDF" ด้านบนเพื่ออัปโหลดได้'
                : 'ยังไม่มีไฟล์ .XDF ในหมวดนี้ — กดเลือกแท็บ "ทั้งหมด" เพื่อดูไฟล์ทั้งหมดในคลัง'}
            </div>
          ) : (
            <div className={`space-y-2 ${compact ? 'max-h-[380px] overflow-y-auto pr-0.5' : 'max-h-[480px] overflow-y-auto pr-0.5'}`}>
              {visibleXdfItems.map((xdf) => {
                const isActiveXdf = activeXdfFileName === xdf.fileName;
                return (
                  <div
                    key={xdf.id}
                    className={`rounded-xl border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0 ${
                      isActiveXdf ? accent.cardActive : accent.cardIdle
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-start gap-2 min-w-0">
                        <FileCode2 className={`h-4 w-4 ${accent.icon} shrink-0 mt-0.5`} />
                        <h3 className="font-mono-num text-xs sm:text-sm font-bold text-white break-all sm:truncate">
                          {xdf.fileName}
                        </h3>
                      </div>
                      <p className="text-[11px] font-mono-num text-neutral-400 break-words leading-relaxed">
                        <span className="text-amber-300 font-semibold">{xdf.ecuCode}</span>
                        {' · '}
                        <span>{xdf.modelLabel}</span>
                        {' · '}
                        <span>
                          {xdf.tableCount} ตาราง · {xdf.scalarCount} ค่าจูน
                        </span>
                        {' · '}
                        <span>{xdf.romSizeKb} KB</span>
                        {xdf.isUserUploaded ? ' · อัปโหลดเอง' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onApplyXdf && (
                        <>
                          <button
                            type="button"
                            onClick={() => onApplyXdf(xdf, false)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                              isActiveXdf ? `${accent.cardActive} text-white` : accent.chipBtn
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>{isActiveXdf ? 'กำลังใช้งาน ✓' : 'เลือกใช้ XDF นี้'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onApplyXdf(xdf, true)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${accent.solidBtn}`}
                          >
                            <Sliders className="h-3.5 w-3.5 shrink-0" />
                            <span>{secondaryXdfActionLabel}</span>
                          </button>
                        </>
                      )}

                      {xdf.isUserUploaded &&
                        onDeleteXdfItem &&
                        (!xdf.id.startsWith('vf_') || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => onDeleteXdfItem(xdf.id)}
                            className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                            title="ลบไฟล์ .XDF"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
