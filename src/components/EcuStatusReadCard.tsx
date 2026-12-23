import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Cable,
  CheckCircle2,
  Cpu,
  Flame,
  Gauge,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Trash2,
  Usb,
  Wifi,
  Zap,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  ActiveKlineHeader,
  AttachInfoResult,
  lookupEcmDatabase,
} from '../lib/hondaEcuFlash';
import type { LiveTelemetrySample } from '../types/remap';

export interface LatestReadEcuSnapshot {
  ecmId: string;
  partCodeHint?: string;
  detectedSeriesLabel?: string;
  manufacturerHint?: 'KEIHIN' | 'SHINDENGEN';
  flashCount: number;
  isRecovery: boolean;
  activeHeader?: ActiveKlineHeader;
  rawProbeText?: string;
  matchedEcuCode?: string | null;
  matchedModelName?: string | null;
  readAt: number;
  connectionType?: string;
  deviceLabel?: string;
}

export const LATEST_READ_ECU_STORAGE_KEY = 'bwj_latest_read_ecu_v1';

export function loadLatestReadEcuSnapshot(): LatestReadEcuSnapshot | null {
  try {
    const raw = window.localStorage.getItem(LATEST_READ_ECU_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LatestReadEcuSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.readAt) return null;
    return {
      ecmId: typeof parsed.ecmId === 'string' && parsed.ecmId ? parsed.ecmId : '-',
      partCodeHint:
        typeof parsed.partCodeHint === 'string' ? parsed.partCodeHint : undefined,
      detectedSeriesLabel:
        typeof parsed.detectedSeriesLabel === 'string'
          ? parsed.detectedSeriesLabel
          : undefined,
      manufacturerHint:
        parsed.manufacturerHint === 'KEIHIN' || parsed.manufacturerHint === 'SHINDENGEN'
          ? parsed.manufacturerHint
          : undefined,
      flashCount:
        typeof parsed.flashCount === 'number' && Number.isFinite(parsed.flashCount)
          ? parsed.flashCount
          : 0,
      isRecovery: Boolean(parsed.isRecovery),
      activeHeader:
        parsed.activeHeader === '0x72' ||
        parsed.activeHeader === '0x7E' ||
        parsed.activeHeader === '0x7C'
          ? parsed.activeHeader
          : undefined,
      rawProbeText:
        typeof parsed.rawProbeText === 'string' ? parsed.rawProbeText : undefined,
      matchedEcuCode:
        typeof parsed.matchedEcuCode === 'string' ? parsed.matchedEcuCode : null,
      matchedModelName:
        typeof parsed.matchedModelName === 'string' ? parsed.matchedModelName : null,
      readAt: parsed.readAt,
      connectionType:
        typeof parsed.connectionType === 'string' ? parsed.connectionType : undefined,
      deviceLabel:
        typeof parsed.deviceLabel === 'string' ? parsed.deviceLabel : undefined,
    };
  } catch {
    return null;
  }
}

export function saveLatestReadEcuSnapshot(
  snapshot: LatestReadEcuSnapshot | null
): void {
  try {
    if (!snapshot) {
      window.localStorage.removeItem(LATEST_READ_ECU_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        LATEST_READ_ECU_STORAGE_KEY,
        JSON.stringify(snapshot)
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function hasRealEcmIdentity(
  info: AttachInfoResult | null | undefined
): info is AttachInfoResult {
  if (!info || info.isForcedFallback) return false;
  const hasId = Boolean(info.ecmId && info.ecmId.trim() && info.ecmId.trim() !== '-');
  const hasHint = Boolean(
    info.partCodeHint?.trim() ||
      info.detectedSeriesLabel?.trim() ||
      info.rawProbeText?.trim()
  );
  return info.success && (hasId || hasHint);
}

export function buildLatestReadEcuSnapshot(
  info: AttachInfoResult,
  meta?: {
    matchedEcuCode?: string | null;
    matchedModelName?: string | null;
    connectionType?: string;
    deviceLabel?: string;
    activeHeader?: ActiveKlineHeader;
  }
): LatestReadEcuSnapshot {
  return {
    ecmId: info.ecmId && info.ecmId.trim() ? info.ecmId.trim() : '-',
    partCodeHint: info.partCodeHint,
    detectedSeriesLabel: info.detectedSeriesLabel,
    manufacturerHint: info.manufacturerHint,
    flashCount: Number.isFinite(info.flashCount) ? info.flashCount : 0,
    isRecovery: Boolean(info.isRecovery),
    activeHeader: info.activeHeader ?? meta?.activeHeader,
    rawProbeText: info.rawProbeText,
    matchedEcuCode: meta?.matchedEcuCode ?? null,
    matchedModelName: meta?.matchedModelName ?? null,
    readAt: Date.now(),
    connectionType: meta?.connectionType,
    deviceLabel: meta?.deviceLabel,
  };
}

export function formatEcuReadTimestamp(ts: number): string {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${mm}:${ss} · ${dd}/${mo}`;
  } catch {
    return '-';
  }
}

function formatTransportLabel(type: string | undefined): string {
  switch (type) {
    case 'USB_OTG':
      return 'สาย USB OTG';
    case 'SERIAL':
      return 'สาย Serial USB';
    case 'BLUETOOTH':
      return 'Bluetooth BLE';
    case 'WIFI':
      return 'Wi-Fi K-Line';
    default:
      return 'ยังไม่เชื่อมต่อสาย';
  }
}

interface EcuStatusReadCardProps {
  kline: UseKlineAutoConnectReturn;
  latestReadEcu: LatestReadEcuSnapshot | null;
  liveTelemetry?: LiveTelemetrySample;
  showRealtimeTelemetry?: boolean;
  onClearLatestReadEcu?: () => void;
  onOpenWirelessModal?: () => void;
  onOpenSensors?: () => void;
  compact?: boolean;
}

export const EcuStatusReadCard: React.FC<EcuStatusReadCardProps> = ({
  kline,
  latestReadEcu,
  liveTelemetry,
  showRealtimeTelemetry = false,
  onClearLatestReadEcu,
  onOpenWirelessModal,
  onOpenSensors,
  compact = false,
}) => {
  const [checking, setChecking] = useState(false);
  const [manualCheckDoneSeq, setManualCheckDoneSeq] = useState(0);
  const [checkFeedback, setCheckFeedback] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const liveInfo = hasRealEcmIdentity(kline.ecmInfo) ? kline.ecmInfo : null;
  const isWaitingReply =
    kline.isConnected && (!kline.ecmInfo || Boolean(kline.ecmInfo.isForcedFallback));

  const displayEcmId = liveInfo?.ecmId ?? latestReadEcu?.ecmId ?? '-';
  const dbMatch =
    displayEcmId && displayEcmId !== '-' ? lookupEcmDatabase(displayEcmId) : null;

  const displayPartCode =
    liveInfo?.partCodeHint ||
    dbMatch?.part_code ||
    latestReadEcu?.partCodeHint ||
    latestReadEcu?.matchedModelName ||
    liveInfo?.detectedSeriesLabel ||
    latestReadEcu?.detectedSeriesLabel ||
    '';

  const displayManufacturer =
    liveInfo?.manufacturerHint ??
    dbMatch?.type ??
    latestReadEcu?.manufacturerHint;

  const displayHeader =
    liveInfo?.activeHeader ??
    (kline.isConnected ? kline.activeHeader : latestReadEcu?.activeHeader);

  const displayFlashCount =
    liveInfo?.flashCount ?? latestReadEcu?.flashCount ?? null;

  const displayIsRecovery =
    liveInfo?.isRecovery ?? latestReadEcu?.isRecovery ?? false;

  React.useEffect(() => {
    if (manualCheckDoneSeq === 0) return;
    if (hasRealEcmIdentity(kline.ecmInfo) && kline.isConnected) {
      const label =
        kline.ecmInfo.partCodeHint ||
        kline.ecmInfo.detectedSeriesLabel ||
        `ECM ID ${kline.ecmInfo.ecmId}`;
      setCheckFeedback({
        tone: 'ok',
        text: `เชื่อมต่อกล่อง ECU สำเร็จ · อ่านรหัสล่าสุดได้: ${label} (${kline.ecmInfo.ecmId})`,
      });
    } else if (kline.lastError) {
      setCheckFeedback({
        tone: 'err',
        text: kline.lastError,
      });
    } else if (kline.isConnected) {
      setCheckFeedback({
        tone: 'warn',
        text: 'พบสายเชื่อมต่อแล้ว แต่กล่อง ECU ยังไม่ตอบกลับ — กรุณาปิด-เปิดสวิตช์กุญแจรถเป็น ON แล้วลองกดตรวจอีกครั้ง',
      });
    } else {
      setCheckFeedback({
        tone: 'warn',
        text: 'ยังไม่พบสาย OTG หรืออุปกรณ์อัตโนมัติ — กด "เลือกสาย / พอร์ตเอง" หรือเช็กสายกับกุญแจรถ (ON)',
      });
    }
  }, [manualCheckDoneSeq, kline.isConnected, kline.ecmInfo, kline.lastError]);

  const handleVerifyConnection = async () => {
    if (checking || kline.isFlashing || kline.isReadingRom) return;
    setChecking(true);
    setCheckFeedback(null);
    try {
      if (!kline.isConnected) {
        await kline.connectAuto();
      } else {
        await kline.reReadEcmInfo();
      }
      setManualCheckDoneSeq((s) => s + 1);
    } catch (err) {
      setCheckFeedback({
        tone: 'err',
        text:
          err instanceof Error
            ? `ตรวจสอบไม่สำเร็จ: ${err.message}`
            : 'ตรวจสอบการเชื่อมต่อไม่สำเร็จ',
      });
    } finally {
      setChecking(false);
    }
  };

  const handlePickPortManual = async () => {
    if (checking || kline.isFlashing || kline.isReadingRom) return;
    setChecking(true);
    setCheckFeedback(null);
    const isAndroid =
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    try {
      await kline.connectInteractive(isAndroid ? 'USB_ALL' : 'SERIAL');
      setManualCheckDoneSeq((s) => s + 1);
    } finally {
      setChecking(false);
    }
  };

  const connectionTone = !kline.isConnected
    ? kline.isAutoScanning
      ? 'scanning'
      : 'offline'
    : liveInfo
    ? displayIsRecovery
      ? 'recovery'
      : 'ready'
    : 'waiting';

  const borderClass =
    connectionTone === 'ready'
      ? 'border-emerald-500/45'
      : connectionTone === 'recovery'
      ? 'border-amber-500/60'
      : connectionTone === 'waiting'
      ? 'border-amber-500/45'
      : connectionTone === 'scanning'
      ? 'border-sky-500/45'
      : 'border-emerald-500/25';

  const statusHeadline =
    connectionTone === 'ready'
      ? 'เชื่อมต่อกล่อง ECU แล้ว · กล่องตอบกลับปกติ'
      : connectionTone === 'recovery'
      ? 'เชื่อมต่อกล่อง ECU แล้ว · ตรวจพบโหมด Recovery (0000)'
      : connectionTone === 'waiting'
      ? 'ต่อสายแล้ว · รอกล่อง ECU ตอบกลับ (กรุณาเปิดสวิตช์กุญแจ ON)'
      : connectionTone === 'scanning'
      ? 'กำลังสแกนค้นหาสาย OTG / พอร์ต K-Line...'
      : 'ยังไม่เชื่อมต่อสาย / กล่อง ECU';

  const statusTextColor =
    connectionTone === 'ready'
      ? 'text-emerald-300'
      : connectionTone === 'recovery' || connectionTone === 'waiting'
      ? 'text-amber-300'
      : connectionTone === 'scanning'
      ? 'text-sky-300'
      : 'text-neutral-300';

  const isBusy = checking || kline.isBusyReading || kline.isAutoScanning;
  const hasAnyCodeRecord = Boolean(liveInfo || latestReadEcu);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!kline.isConnected && !liveTelemetry?.timestamp) return;
    const tid = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tid);
  }, [kline.isConnected, liveTelemetry?.timestamp]);

  const hasLiveSensorData = Boolean(
    liveTelemetry &&
      liveTelemetry.timestamp > 0 &&
      (kline.isConnected || nowMs - liveTelemetry.timestamp < 5000)
  );
  const lastPacketAgeSec =
    kline.wirelessStats.lastPacketAt !== null
      ? Math.max(0, Math.round((nowMs - kline.wirelessStats.lastPacketAt) / 1000))
      : null;
  const latestKlineLog = kline.logs.length > 0 ? kline.logs[0] : null;

  return (
    <section
      aria-label="สถานะการเชื่อมต่อกล่อง ECU และรหัสกล่องล่าสุด"
      className={`carbon-panel rounded-2xl border ${borderClass} ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      } space-y-3.5`}
    >
      {/* Top Row: Live ECU Connection Status & Check Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            {kline.connectionType === 'BLUETOOTH' ? (
              <Bluetooth className="h-4 w-4 text-sky-400 shrink-0" />
            ) : kline.connectionType === 'WIFI' ? (
              <Wifi className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : kline.isConnected ? (
              <Usb className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Cable className="h-4 w-4 text-neutral-400 shrink-0" />
            )}
            <h2 className="font-display text-sm sm:text-base font-bold text-white">
              สถานะการเชื่อมต่อกล่อง ECU
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className={`font-semibold ${statusTextColor}`}>
              {statusHeadline}
            </span>
            <span className="text-neutral-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-neutral-300">
              {formatTransportLabel(kline.connectionType)}
              {kline.isConnected && kline.deviceLabel ? ` (${kline.deviceLabel})` : ''}
            </span>
            {displayHeader && (
              <>
                <span className="text-neutral-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-neutral-300">
                  Header {displayHeader}
                  {kline.isConnected
                    ? kline.headerMode === 'auto'
                      ? ' (AUTO)'
                      : ' (FIX)'
                    : ''}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBusy || kline.isFlashing || kline.isReadingRom}
            onClick={() => void handleVerifyConnection()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 px-4 py-2 text-xs font-bold text-[#030605] transition-colors min-h-[44px] whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${isBusy ? 'animate-spin' : ''}`} />
            <span>
              {isBusy
                ? 'กำลังตรวจสอบกล่อง...'
                : kline.isConnected
                ? 'ตรวจสอบสถานะ & อ่านรหัสล่าสุด'
                : 'ตรวจหาสาย & อ่านรหัสกล่อง'}
            </span>
          </button>

          {!kline.isConnected && (
            <button
              type="button"
              disabled={isBusy || kline.isFlashing || kline.isReadingRom}
              onClick={() => void handlePickPortManual()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-[#050b08]/90 hover:border-emerald-400 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors min-h-[44px] whitespace-nowrap"
            >
              <Usb className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>เลือกสาย / พอร์ตเอง</span>
            </button>
          )}

          {!kline.isConnected && onOpenWirelessModal && (
            <button
              type="button"
              onClick={onOpenWirelessModal}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/12 hover:bg-sky-500/22 px-3 py-2 text-xs font-semibold text-sky-200 transition-colors min-h-[44px] whitespace-nowrap"
            >
              <Bluetooth className="h-3.5 w-3.5 shrink-0" />
              <span>BT / Wi-Fi</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner from Manual Check or Last K-Line Error */}
      {checkFeedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-xs ${
            checkFeedback.tone === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-100'
              : checkFeedback.tone === 'warn'
              ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
              : 'border-red-500/45 bg-red-950/35 text-red-100'
          }`}
        >
          {checkFeedback.tone === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{checkFeedback.text}</span>
        </div>
      )}

      {!checkFeedback && kline.lastError && (
        <div className="rounded-xl border border-red-500/35 bg-red-950/25 px-3.5 py-2 flex items-start gap-2 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{kline.lastError}</span>
        </div>
      )}

      {/* Latest Read ECU Code & Identity Readout */}
      <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>ข้อมูลรหัสกล่องล่าสุดที่อ่านได้</span>
            {liveInfo ? (
              <span className="text-[11px] font-medium text-emerald-300">
                · อ่านสดจากรถตอนนี้
              </span>
            ) : latestReadEcu ? (
              <span className="text-[11px] font-medium text-neutral-400">
                · บันทึกจากการอ่านล่าสุด ({formatEcuReadTimestamp(latestReadEcu.readAt)})
              </span>
            ) : null}
          </div>

          {!liveInfo && latestReadEcu && onClearLatestReadEcu && (
            <button
              type="button"
              onClick={onClearLatestReadEcu}
              className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-red-300 transition-colors"
            >
              <Trash2 className="h-3 w-3" />
              <span>ล้างค่าล่าสุด</span>
            </button>
          )}
        </div>

        {hasAnyCodeRecord ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
              <div className="text-[11px] text-neutral-400">รหัสกล่อง / รุ่นรถ</div>
              <div className="mt-0.5 font-mono-num text-sm font-bold text-white truncate">
                {displayPartCode || 'ตรวจจับได้ (รอจับคู่รุ่น)'}
              </div>
              {latestReadEcu?.matchedEcuCode && !liveInfo && (
                <div className="text-[11px] font-mono-num text-emerald-300 truncate">
                  โปรไฟล์: {latestReadEcu.matchedEcuCode}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
              <div className="text-[11px] text-neutral-400">รหัส ECM ID ล่าสุด</div>
              <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-300 truncate">
                {displayEcmId !== '-' ? displayEcmId : 'ไม่ระบุ (ตอบรับ Header)'}
              </div>
              {(liveInfo?.rawProbeText || latestReadEcu?.rawProbeText) && (
                <div className="text-[11px] font-mono-num text-neutral-400 truncate">
                  {liveInfo?.rawProbeText || latestReadEcu?.rawProbeText}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
              <div className="text-[11px] text-neutral-400">ตระกูลกล่อง &amp; สถานะ</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-sm font-bold text-white">
                {displayIsRecovery && (
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                )}
                <span className="truncate">
                  {displayManufacturer || 'Honda PGM-FI'}
                  {displayHeader ? ` · ${displayHeader}` : ''}
                </span>
              </div>
              <div
                className={`text-[11px] ${
                  displayIsRecovery ? 'text-amber-300 font-semibold' : 'text-neutral-400'
                }`}
              >
                {displayIsRecovery ? 'สถานะ Recovery (0000)' : 'โหมดกล่องปกติ'}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
              <div className="text-[11px] text-neutral-400">จำนวนครั้งที่อัด / เวลาอ่าน</div>
              <div className="mt-0.5 font-mono-num text-sm font-bold text-white">
                {displayFlashCount !== null ? `อัดแล้ว ${displayFlashCount} ครั้ง` : '-'}
              </div>
              <div className="text-[11px] font-mono-num text-neutral-400">
                {liveInfo
                  ? `อ่านล่าสุด ${formatEcuReadTimestamp(latestReadEcu?.readAt ?? Date.now())}`
                  : latestReadEcu
                  ? formatEcuReadTimestamp(latestReadEcu.readAt)
                  : '-'}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400 py-1">
            <span>
              {isWaitingReply
                ? 'ต่อสายแล้ว แต่ยังไม่ได้รับรหัสจากกล่อง — กรุณาเปิดสวิตช์กุญแจรถเป็น ON แล้วกด "ตรวจสอบสถานะ & อ่านรหัสล่าสุด"'
                : 'ยังไม่มีข้อมูลรหัสกล่องที่อ่านได้ — ต่อสาย OTG และเปิดกุญแจรถ (ON) จากนั้นกดปุ่มตรวจสอบด้านบน'}
            </span>
          </div>
        )}
      </div>

      {/* Real-Time K-Line Signal & Live ECU Sensor Monitor */}
      {showRealtimeTelemetry && !compact && (
        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Activity
                className={`h-4 w-4 shrink-0 ${
                  kline.isConnected ? 'text-emerald-400' : 'text-neutral-400'
                }`}
              />
              <span>สัญญาณ K-Line &amp; ข้อมูลกล่อง ECU แบบเรียลไทม์</span>
              <span
                className={`text-[11px] font-mono-num font-normal ${
                  hasLiveSensorData
                    ? 'text-emerald-300'
                    : kline.isConnected
                    ? 'text-sky-300'
                    : 'text-neutral-400'
                }`}
              >
                {hasLiveSensorData
                  ? `· อัปเดตสด (${formatEcuReadTimestamp(liveTelemetry!.timestamp)})`
                  : kline.isConnected
                  ? '· พร้อมรับข้อมูลสด 10,400 bps'
                  : '· สแตนด์บายรอเชื่อมต่อ'}
              </span>
            </div>

            {onOpenSensors && (
              <button
                type="button"
                onClick={onOpenSensors}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 transition-colors"
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>เปิดหน้าดูค่าสดเต็มจอ</span>
              </button>
            )}
          </div>

          {/* K-Line Transport Diagnostics Strip */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-neutral-300 border-y border-emerald-500/12 py-2">
            <span>
              บัส:{' '}
              <strong className="text-white">
                {kline.connectionType === 'BLUETOOTH'
                  ? 'BLE K-Line'
                  : kline.connectionType === 'WIFI'
                  ? `Wi-Fi ${kline.wifiProtocolMode}`
                  : '10,400 bps · 8N1'}
              </strong>
            </span>
            <span className="text-neutral-600" aria-hidden="true">/</span>
            <span>
              TX/RX:{' '}
              <strong className="text-emerald-300">
                {kline.wirelessStats.txBytes.toLocaleString()} /{' '}
                {kline.wirelessStats.rxBytes.toLocaleString()} B
              </strong>
            </span>
            <span className="text-neutral-600" aria-hidden="true">/</span>
            <span>
              แพ็กเก็ต:{' '}
              <strong className="text-white">
                {kline.wirelessStats.packetCount.toLocaleString()}
              </strong>
              {kline.isConnected
                ? ` (${kline.wirelessStats.packetsPerSec}/วินาที)`
                : ''}
            </span>
            <span className="text-neutral-600" aria-hidden="true">/</span>
            <span>
              ความหน่วง:{' '}
              <strong className="text-white">
                {kline.wirelessStats.latencyMs !== null
                  ? `${kline.wirelessStats.latencyMs} ms`
                  : '-'}
              </strong>
            </span>
            <span className="text-neutral-600" aria-hidden="true">/</span>
            <span>
              Keep-Alive:{' '}
              <strong
                className={
                  kline.isAntiSleepActive ? 'text-emerald-300' : 'text-neutral-400'
                }
              >
                {kline.isAntiSleepActive ? 'กำลังรักษาสาย' : 'ปกติ'}
              </strong>
            </span>
            {lastPacketAgeSec !== null && kline.isConnected && (
              <>
                <span className="text-neutral-600" aria-hidden="true">/</span>
                <span>เฟรมล่าสุด: {lastPacketAgeSec} วิ</span>
              </>
            )}
          </div>

          {/* 6 Real-Time ECU Sensor Readout Cells */}
          {liveTelemetry && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Gauge className="h-3 w-3 text-emerald-400 shrink-0" />
                  <span>รอบเครื่อง</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-white tabular-nums">
                  {hasLiveSensorData
                    ? `${Math.round(liveTelemetry.rpm).toLocaleString()} rpm`
                    : '-'}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Zap className="h-3 w-3 text-amber-400 shrink-0" />
                  <span>แบตเตอรี่</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-300 tabular-nums">
                  {hasLiveSensorData && liveTelemetry.batteryV > 0
                    ? `${liveTelemetry.batteryV.toFixed(1)} V`
                    : '-'}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Activity className="h-3 w-3 text-sky-400 shrink-0" />
                  <span>คันเร่ง TPS</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-white tabular-nums">
                  {hasLiveSensorData
                    ? `${Math.round(liveTelemetry.tpsPct)}%`
                    : '-'}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Thermometer className="h-3 w-3 text-orange-400 shrink-0" />
                  <span>อุณหภูมิเครื่อง</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-white tabular-nums">
                  {hasLiveSensorData
                    ? `${Math.round(liveTelemetry.ectC)} °C`
                    : '-'}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Flame className="h-3 w-3 text-yellow-400 shrink-0" />
                  <span>องศาไฟจุด</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-white tabular-nums">
                  {hasLiveSensorData
                    ? `${liveTelemetry.ignAdvanceDeg.toFixed(1)}°`
                    : '-'}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Cpu className="h-3 w-3 text-emerald-400 shrink-0" />
                  <span>AFR / หัวฉีด</span>
                </div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-300 tabular-nums truncate">
                  {hasLiveSensorData && liveTelemetry.afr > 0
                    ? `${liveTelemetry.afr.toFixed(1)} · ${liveTelemetry.injectorMs.toFixed(2)}ms`
                    : '-'}
                </div>
              </div>
            </div>
          )}

          {latestKlineLog && (
            <div
              className={`text-[11px] font-mono-num truncate ${
                latestKlineLog.type === 'error'
                  ? 'text-red-300'
                  : latestKlineLog.type === 'ok'
                  ? 'text-emerald-300'
                  : 'text-neutral-400'
              }`}
            >
              เหตุการณ์ล่าสุด: {latestKlineLog.text}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

