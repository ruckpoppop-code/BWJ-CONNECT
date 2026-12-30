import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Copy,
  Check,
  ExternalLink,
  Gauge,
  Link2,
  Pause,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  RotateCw,
  Wifi,
  X,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import type { AfRealtimeDelayMs } from '../hooks/useBwjTelemetry';
import {
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
} from '../types/remap';
import { formatFuelValue } from '../utils/storage';
import { TableColorGradientConfig } from '../utils/themeColors';
import { resolveCalibratedAfr } from '../lib/scooterAfHelper';
import { resolveAfrGaugeVisual } from '../lib/afrGaugeVisuals';
import { LiveAfrTableGrid } from './LiveAfrTableGrid';
import type { LatestReadEcuSnapshot } from './EcuStatusReadCard';
import {
  BwjEcuSyncMessage,
  GIORNO_LIVE_CHANNEL_NAME,
  GiornoBroadcastPayload,
  getGiornoStandaloneUrl,
  normalizeSyncRoomCode,
} from '../lib/giornoLiveChannel';
import type { CrossDeviceSyncController } from '../lib/crossDeviceSync';
import { generateSimulatedWirelessSample } from '../lib/wirelessTelemetrySim';
import { useAccess } from './AccessProvider';
import { AdminSyncQrBlock } from './AdminSyncQrModal';

interface GiornoLiveMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  kline: UseKlineAutoConnectReturn;
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  ecuCode?: string;
  ecuModelName?: string;
  latestReadEcu?: LatestReadEcuSnapshot | null;
  afDelayMs?: AfRealtimeDelayMs;
  onChangeAfDelayMs?: (next: AfRealtimeDelayMs) => void;
  tableGradient?: TableColorGradientConfig;
  onUpdateTableGradient?: (next: TableColorGradientConfig) => void;
  onApplySuggestedFuelTrim?: (nextFuelTrimPct: number[][]) => void;
  onOpenWirelessConnect?: (tab: 'BLUETOOTH' | 'WIFI') => void;
  standalonePage?: boolean;
  isSimulating?: boolean;
  onToggleSimulating?: () => void;
  crossDeviceSync?: CrossDeviceSyncController;
}

const RPM_SEGMENTS = 24;
const TPS_SEGMENTS = 20;
const EMPTY_HISTORY: LiveTelemetrySample[] = [];

export const GiornoLiveMonitorModal: React.FC<GiornoLiveMonitorModalProps> = ({
  isOpen,
  onClose,
  kline,
  live,
  history,
  mapData,
  fuelUnit,
  revLimitRpm,
  ecuCode,
  ecuModelName,
  latestReadEcu,
  afDelayMs = 20,
  onChangeAfDelayMs,
  tableGradient,
  onUpdateTableGradient,
  onApplySuggestedFuelTrim,
  onOpenWirelessConnect,
  standalonePage = false,
  isSimulating = false,
  onToggleSimulating,
  crossDeviceSync,
}) => {
  const [isFrozen, setIsFrozen] = useState(false);
  const [frozenLive, setFrozenLive] = useState<LiveTelemetrySample>(live);
  const [frozenHistory, setFrozenHistory] = useState<LiveTelemetrySample[]>(history);
  const [peakRpm, setPeakRpm] = useState(0);
  const [isWideTable, setIsWideTable] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [syncedPayload, setSyncedPayload] = useState<GiornoBroadcastPayload | null>(null);
  const [syncedHistory, setSyncedHistory] = useState<LiveTelemetrySample[]>([]);
  const [localSimOn, setLocalSimOn] = useState(false);
  const [localSimSample, setLocalSimSample] = useState<LiveTelemetrySample>(live);
  const [localSimHistory, setLocalSimHistory] = useState<LiveTelemetrySample[]>([]);
  const [localSimPkt, setLocalSimPkt] = useState(0);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  // Receive live telemetry, tuning mapData & ECU status over BroadcastChannel ('bwj_ecu_sync')
  // and immediately request latest snapshot as soon as the pop-out page finishes loading
  useEffect(() => {
    if (!standalonePage || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(GIORNO_LIVE_CHANNEL_NAME);
    syncChannelRef.current = ch;
    ch.onmessage = (ev: MessageEvent<BwjEcuSyncMessage>) => {
      const msg = ev.data;
      if (!msg || msg.type !== 'TELEMETRY_SYNC') return;
      setSyncedPayload(msg);
      if (msg.historySnapshot && msg.historySnapshot.length > 0) {
        setSyncedHistory(msg.historySnapshot.slice(-800));
      } else if (msg.isConnected && msg.live.timestamp > 0) {
        setSyncedHistory((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.timestamp === msg.live.timestamp) return prev;
          const next = [...prev, msg.live];
          return next.length > 800 ? next.slice(-800) : next;
        });
      }
    };
    ch.postMessage({ type: 'REQUEST_LATEST', requestedAt: Date.now() } satisfies BwjEcuSyncMessage);
    return () => {
      ch.close();
      syncChannelRef.current = null;
    };
  }, [standalonePage]);

  const { accessState } = useAccess();
  const isAdminUser = accessState.isAdmin;

  const usingRemoteRoomSync =
    isAdminUser &&
    !kline.isConnected &&
    !(isAdminUser && localSimOn) &&
    crossDeviceSync?.mode === 'viewer' &&
    Boolean(crossDeviceSync.remotePayload);

  const usingMainTabSync =
    standalonePage &&
    !kline.isConnected &&
    !(isAdminUser && localSimOn) &&
    !usingRemoteRoomSync &&
    Boolean(syncedPayload);

  const activeSyncedPayload = usingRemoteRoomSync
    ? crossDeviceSync?.remotePayload ?? null
    : usingMainTabSync
    ? syncedPayload
    : null;

  const activeSyncedHistory = usingRemoteRoomSync
    ? crossDeviceSync?.remoteHistory ?? EMPTY_HISTORY
    : usingMainTabSync
    ? syncedHistory
    : EMPTY_HISTORY;

  const effectiveSimActive =
    isAdminUser &&
    !kline.isConnected &&
    (isSimulating || localSimOn || Boolean(activeSyncedPayload?.isSimulating));

  // Local fallback simulator when admin toggles simulation directly inside standalone pop-out tab
  useEffect(() => {
    if (!isAdminUser || !localSimOn || kline.isConnected) return;
    const startMs = Date.now();
    const timer = window.setInterval(() => {
      const sample = generateSimulatedWirelessSample(Date.now() - startMs, revLimitRpm || 10200);
      setLocalSimSample(sample);
      setLocalSimPkt((p) => p + 1);
      setLocalSimHistory((prev) => {
        const next = [...prev, sample];
        return next.length > 600 ? next.slice(-600) : next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isAdminUser, localSimOn, kline.isConnected, revLimitRpm]);

  // Merge latest wireless telemetry packet, cross-device WebSocket room, BroadcastChannel, or standalone admin sim
  const effectiveIncomingLive = useMemo(() => {
    if (isAdminUser && localSimOn && !kline.isConnected) {
      return localSimSample;
    }
    const wirelessTel = kline.wirelessStats.lastTelemetry;
    if (wirelessTel && wirelessTel.timestamp > live.timestamp) {
      return wirelessTel;
    }
    if (activeSyncedPayload) {
      return activeSyncedPayload.live;
    }
    return live;
  }, [isAdminUser, localSimOn, localSimSample, kline.isConnected, kline.wirelessStats.lastTelemetry, live, activeSyncedPayload]);

  const incomingHistory = useMemo(() => {
    if (isAdminUser && localSimOn && !kline.isConnected) {
      return localSimHistory;
    }
    if (activeSyncedPayload && activeSyncedHistory.length > 0) {
      return activeSyncedHistory;
    }
    return history;
  }, [isAdminUser, localSimOn, localSimHistory, kline.isConnected, activeSyncedPayload, activeSyncedHistory, history]);

  const activeLive = isFrozen ? frozenLive : effectiveIncomingLive;
  const activeHistory = isFrozen ? frozenHistory : incomingHistory;

  useEffect(() => {
    setPeakRpm((prev) => (activeLive.rpm > prev ? activeLive.rpm : prev));
  }, [activeLive.rpm]);

  useEffect(() => {
    if (!isOpen || standalonePage) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, standalonePage, onClose]);

  if (!isOpen && !standalonePage) return null;

  const effectiveConnected =
    kline.isConnected ||
    (isAdminUser && (localSimOn || isSimulating)) ||
    Boolean(activeSyncedPayload?.isConnected);
  const effectiveConnType =
    kline.isConnected
      ? kline.connectionType
      : isAdminUser && (localSimOn || isSimulating)
      ? 'WIFI'
      : activeSyncedPayload
      ? activeSyncedPayload.connectionType
      : 'NONE';
  const effectiveDeviceLabel =
    kline.isConnected
      ? kline.deviceLabel
      : isAdminUser && (localSimOn || isSimulating)
      ? 'SIM BWJ WIFI-BLE (จำลอง)'
      : activeSyncedPayload
      ? `${activeSyncedPayload.deviceLabel} (${usingRemoteRoomSync ? `ข้ามเครื่อง ห้อง ${crossDeviceSync?.roomCode}` : 'ซิงก์แท็บหลัก'})`
      : '';
  const effectiveLatencyMs =
    kline.isConnected
      ? kline.wirelessStats.latencyMs
      : isAdminUser && (localSimOn || isSimulating)
      ? 14
      : activeSyncedPayload
      ? activeSyncedPayload.latencyMs
      : null;
  const effectivePacketCount =
    kline.isConnected
      ? kline.wirelessStats.packetCount
      : isAdminUser && localSimOn
      ? localSimPkt
      : activeSyncedPayload
      ? activeSyncedPayload.packetCount
      : isAdminUser && isSimulating
      ? history.length
      : 0;

  const isWirelessBle = effectiveConnected && effectiveConnType === 'BLUETOOTH';
  const isWirelessWifi = effectiveConnected && effectiveConnType === 'WIFI';
  const isWired =
    effectiveConnected &&
    (effectiveConnType === 'USB_OTG' || effectiveConnType === 'SERIAL');
  const hasSignal =
    effectiveConnected &&
    (activeLive.timestamp > 0 ||
      activeLive.rpm > 0 ||
      activeLive.batteryV > 0 ||
      activeLive.tpsPct > 0);
  const isEngineDataPresent =
    activeLive.timestamp > 0 &&
    (activeLive.rpm > 0 ||
      activeLive.batteryV > 0 ||
      activeLive.ectC > 0 ||
      activeLive.tpsPct > 0 ||
      activeLive.afr > 0);

  const effectiveEcuModelName =
    activeSyncedPayload?.ecuModelName
      ? activeSyncedPayload.ecuModelName
      : ecuModelName;
  const effectiveEcuCode =
    activeSyncedPayload?.ecuCode ? activeSyncedPayload.ecuCode : ecuCode;
  const effectiveRevLimit =
    activeSyncedPayload?.revLimitRpm
      ? activeSyncedPayload.revLimitRpm
      : revLimitRpm;
  const effectiveFuelUnit =
    activeSyncedPayload?.fuelUnit ? activeSyncedPayload.fuelUnit : fuelUnit;
  const effectiveMapData =
    activeSyncedPayload?.mapData ? activeSyncedPayload.mapData : mapData;
  const effectiveAfDelayMs =
    typeof activeSyncedPayload?.afDelayMs === 'number'
      ? activeSyncedPayload.afDelayMs
      : afDelayMs;
  const effectiveTableGradient =
    activeSyncedPayload?.tableGradient
      ? activeSyncedPayload.tableGradient
      : tableGradient;

  const safeRevCeiling = Math.max(8500, effectiveRevLimit || 10500);
  const clampedRpm = Math.max(0, activeLive.rpm);
  const rpmRatio = Math.min(1, clampedRpm / safeRevCeiling);
  const litRpmSegments = isEngineDataPresent
    ? Math.round(rpmRatio * RPM_SEGMENTS)
    : 0;

  const clampedTps = Math.max(0, Math.min(100, activeLive.tpsPct));
  const litTpsSegments = isEngineDataPresent
    ? Math.round((clampedTps / 100) * TPS_SEGMENTS)
    : 0;

  const displayAfr = resolveCalibratedAfr(activeLive, 'NARROWBAND_STOCK') || activeLive.afr;
  const afrValid = isEngineDataPresent && displayAfr > 6 && displayAfr <= 22;
  const afrVisual = resolveAfrGaugeVisual(displayAfr, isEngineDataPresent, effectiveFuelUnit);

  const afrTone = !afrValid
    ? { label: 'รอค่า O2', colorClass: 'text-slate-400', barColor: 'bg-slate-600' }
    : displayAfr < 12.2
    ? { label: 'หนาจัด', colorClass: 'text-cyan-300', barColor: 'bg-cyan-400' }
    : displayAfr <= 13.5
    ? { label: 'แรงบิด', colorClass: 'text-emerald-300', barColor: 'bg-emerald-400' }
    : displayAfr <= 15.0
    ? { label: 'สมดุล', colorClass: 'text-teal-200', barColor: 'bg-teal-400' }
    : { label: 'บาง', colorClass: 'text-amber-300', barColor: 'bg-amber-400' };

  const tpsStageLabel = !isEngineDataPresent
    ? 'STANDBY'
    : clampedTps <= 2
    ? 'IDLE'
    : clampedTps < 30
    ? 'CRUISE'
    : clampedTps < 75
    ? 'MID LOAD'
    : 'FULL WOT';

  const activeEcuLabel =
    kline.ecmInfo?.detectedSeriesLabel ||
    kline.ecmInfo?.partCodeHint ||
    latestReadEcu?.matchedModelName ||
    latestReadEcu?.detectedSeriesLabel ||
    latestReadEcu?.partCodeHint ||
    effectiveEcuModelName ||
    effectiveEcuCode ||
    'Honda ECU';

  const connectionLabel = effectiveSimActive
    ? `โหมดจำลองไร้สาย (ทดสอบ) · ${effectiveDeviceLabel || 'SIM WIFI-BLE'}`
    : isWirelessBle
    ? `Bluetooth · ${effectiveDeviceLabel || 'BLE'}`
    : isWirelessWifi
    ? `Wi-Fi · ${effectiveDeviceLabel || kline.wifiEndpoint}`
    : isWired
    ? `สาย K-Line · ${effectiveDeviceLabel || 'USB OTG'}`
    : 'ยังไม่เชื่อมต่อไร้สาย / OTG';

  const rpmTicks = [
    0,
    Math.round(safeRevCeiling * 0.25 / 1000),
    Math.round(safeRevCeiling * 0.5 / 1000),
    Math.round(safeRevCeiling * 0.75 / 1000),
    Math.round(safeRevCeiling / 1000),
  ];

  const standaloneUrl =
    crossDeviceSync?.mode === 'host' && crossDeviceSync.shareUrl
      ? crossDeviceSync.shareUrl
      : getGiornoStandaloneUrl(crossDeviceSync?.roomCode);

  const handleCopyStandaloneUrl = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleToggleHostShare = () => {
    if (!crossDeviceSync) return;
    if (crossDeviceSync.mode !== 'host') {
      setShowSharePanel(true);
      void crossDeviceSync.startHostRoom();
    } else {
      setShowSharePanel((v) => !v);
    }
  };

  return (
    <div
      className={
        standalonePage
          ? 'min-h-[100dvh] w-full bg-[#03070b] text-white flex flex-col'
          : 'fixed inset-0 z-[75] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4'
      }
      role={standalonePage ? 'main' : 'dialog'}
      aria-modal={standalonePage ? undefined : true}
      aria-label="หน้าต่างอ่านค่าสด BWJ WIFI-BLE ดิจิตอล และตาราง AFR"
    >
      <div
        className={
          standalonePage
            ? 'w-full flex-1 flex flex-col bg-[#05090d] text-white'
            : 'w-full max-w-6xl max-h-[95dvh] flex flex-col rounded-2xl border border-cyan-500/35 bg-[#05090d] text-white shadow-[0_28px_90px_-12px_rgba(0,0,0,0.95)] overflow-hidden'
        }
      >
        {/* Top Control Bar */}
        <header className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-cyan-500/20 bg-[#04070a] px-3.5 sm:px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/12 text-cyan-300 shrink-0">
              <Gauge className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  {standalonePage
                    ? 'BWJ WIFI-BLE · หน้าปัดดิจิตอล & ตาราง AFR เต็มจอ'
                    : 'หน้าต่างอ่านค่าสด · BWJ WIFI-BLE & ตาราง AFR'}
                </h2>
                <span className="font-mono-num text-[11px] text-cyan-300/90 truncate">
                  {activeEcuLabel}
                </span>
              </div>
              <p className="font-mono-num text-[11px] text-neutral-400 truncate">
                {connectionLabel}
                {isWirelessWifi && effectiveLatencyMs !== null
                  ? ` · Ping ${effectiveLatencyMs}ms`
                  : ''}
                {effectivePacketCount > 0
                  ? ` · RX ${effectivePacketCount.toLocaleString()} pkt`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdminUser && !kline.isConnected && (
              <button
                type="button"
                onClick={() => {
                  if (onToggleSimulating && !standalonePage) {
                    onToggleSimulating();
                  } else if (onToggleSimulating && !usingMainTabSync) {
                    onToggleSimulating();
                  } else {
                    setLocalSimOn((prev) => !prev);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                  effectiveSimActive
                    ? 'border-amber-400 bg-amber-500 text-[#05090d] hover:bg-amber-400'
                    : 'border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100'
                }`}
              >
                <Radio className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {effectiveSimActive ? 'หยุดจำลอง (แอดมิน)' : 'จำลองไร้สาย (แอดมิน)'}
                </span>
              </button>
            )}

            {!standalonePage && onOpenWirelessConnect && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenWirelessConnect('BLUETOOTH')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                    isWirelessBle
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200'
                  }`}
                >
                  <Bluetooth className="h-3.5 w-3.5 shrink-0" />
                  <span>{isWirelessBle ? 'BLE เชื่อมต่ออยู่' : 'ต่อ Bluetooth'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWirelessConnect('WIFI')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                    isWirelessWifi
                      ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                      : 'border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5 shrink-0" />
                  <span>{isWirelessWifi ? 'Wi-Fi เชื่อมต่ออยู่' : 'ต่อ Wi-Fi'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isFrozen) {
                  setFrozenLive(effectiveIncomingLive);
                  setFrozenHistory(incomingHistory);
                }
                setIsFrozen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                isFrozen
                  ? 'border-amber-400 bg-amber-500 text-[#05090d]'
                  : 'border-white/15 bg-white/5 hover:bg-white/10 text-neutral-200'
              }`}
            >
              {isFrozen ? (
                <>
                  <Play className="h-3.5 w-3.5 shrink-0" />
                  <span>อ่านสดต่อ</span>
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 shrink-0" />
                  <span>พักหน้าจอ</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsWideTable((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                isWideTable
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/15 bg-white/5 hover:bg-white/10 text-neutral-200'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5 shrink-0" />
              <span>{isWideTable ? 'ตารางปกติ' : 'ตารางกว้าง'}</span>
            </button>

            {isAdminUser && crossDeviceSync && crossDeviceSync.mode !== 'viewer' && (
              <button
                type="button"
                onClick={handleToggleHostShare}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                  crossDeviceSync.mode === 'host'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                    : 'border-violet-400/45 bg-violet-500/15 hover:bg-violet-500/25 text-violet-100'
                }`}
              >
                <QrCode className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {crossDeviceSync.mode === 'host' && crossDeviceSync.roomCode
                    ? `ซิงก์ ${crossDeviceSync.roomCode} · ดู ${crossDeviceSync.viewerCount}`
                    : 'แชร์ข้ามเครื่อง QR (แอดมิน)'}
                </span>
              </button>
            )}

            {!standalonePage && (
              <>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 px-3 py-1.5 text-xs font-bold text-[#041016] transition-colors whitespace-nowrap min-h-[36px]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>เปิดหน้าต่างตาราง AFR แยกจอ</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyStandaloneUrl}
                  title="คัดลอกลิงก์เปิดเว็บแยก"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-neutral-200 transition-colors whitespace-nowrap min-h-[36px]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                      <span className="text-emerald-200">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>ลิงก์</span>
                    </>
                  )}
                </button>
              </>
            )}

            {!standalonePage && (
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-2 text-neutral-300 hover:text-white transition-colors min-h-[36px]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
          {/* Cross-Device Host Share Card (QR Code + Room Code + Viewer Count, Admin only) */}
          {isAdminUser &&
            crossDeviceSync &&
            crossDeviceSync.mode !== 'viewer' &&
            (showSharePanel || crossDeviceSync.mode === 'host') && (
              <section
                aria-label="แชร์ดูค่าสดข้ามเครื่อง"
                className="rounded-2xl border border-emerald-500/35 bg-[#041114]/95 p-3.5 sm:p-4 shadow-[0_12px_36px_-14px_rgba(16,185,129,0.35)]"
              >
                <AdminSyncQrBlock
                  crossDeviceSync={crossDeviceSync}
                  compact={true}
                  onStopped={() => setShowSharePanel(false)}
                />
              </section>
            )}

          {/* Cross-Device Viewer Status / Join Bar (on second screen or when standalone, Admin only) */}
          {isAdminUser &&
            crossDeviceSync &&
            (crossDeviceSync.mode === 'viewer' || (standalonePage && !usingMainTabSync)) && (
              <section
                aria-label="เชื่อมต่อห้องซิงก์จากเครื่องหลัก"
                className="rounded-xl border border-cyan-500/30 bg-[#040d14]/95 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
              >
                {crossDeviceSync.mode === 'viewer' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Radio className="h-4 w-4 text-cyan-300 shrink-0" />
                      <span className="font-bold text-white">
                        ซิงก์ข้ามเครื่อง · ห้อง{' '}
                        <span className="font-mono-num text-cyan-300">
                          {crossDeviceSync.roomCode}
                        </span>
                      </span>
                      <span
                        className={`font-mono-num font-semibold ${
                          crossDeviceSync.status === 'connected'
                            ? crossDeviceSync.hostCount > 0
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                            : crossDeviceSync.status === 'error'
                            ? 'text-rose-300'
                            : 'text-cyan-200'
                        }`}
                      >
                        {crossDeviceSync.status === 'connected'
                          ? crossDeviceSync.hostCount > 0
                            ? '· เครื่องหลักออนไลน์ กำลังรับค่าสด'
                            : '· เชื่อมต่อห้องแล้ว (รอเครื่องหลักส่งค่า)'
                          : crossDeviceSync.status === 'reconnecting'
                          ? '· กำลังเชื่อมต่อใหม่อัตโนมัติ...'
                          : crossDeviceSync.status === 'connecting'
                          ? '· กำลังเชื่อมห้องซิงก์...'
                          : crossDeviceSync.error || '· ขาดการเชื่อมต่อ'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => crossDeviceSync.stopRoom()}
                      className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-xs font-semibold text-neutral-200 transition-colors"
                    >
                      ออกจากห้อง
                    </button>
                  </>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void crossDeviceSync.joinViewerRoom(joinCodeInput);
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 w-full"
                  >
                    <div className="flex items-center gap-2 text-cyan-100">
                      <Link2 className="h-4 w-4 text-cyan-300 shrink-0" />
                      <span className="font-semibold">
                        ดูค่าสดจากเครื่องหลัก (ข้ามเครื่อง):
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(normalizeSyncRoomCode(e.target.value))}
                        placeholder="ใส่รหัสห้อง เช่น K7M9P2"
                        maxLength={10}
                        className="font-mono-num uppercase rounded-lg border border-cyan-500/35 bg-[#02070b] px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-cyan-400 w-44"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-cyan-400 hover:bg-cyan-300 px-3 py-1.5 text-xs font-bold text-[#041016] transition-colors whitespace-nowrap"
                      >
                        เชื่อมต่อห้อง
                      </button>
                    </div>
                    {crossDeviceSync.error && (
                      <p className="w-full text-[11px] text-rose-300">
                        {crossDeviceSync.error}
                      </p>
                    )}
                  </form>
                )}
              </section>
            )}
          {/* BWJ WIFI-BLE Reverse-LCD Digital Instrument Bezel */}
          <section
            aria-label="หน้าปัดดิจิตอล BWJ WIFI-BLE"
            className="rounded-[26px] border-2 border-[#33414c]/80 bg-gradient-to-b from-[#1a2229] via-[#10161c] to-[#0a0f14] p-2 sm:p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_18px_40px_-14px_rgba(0,0,0,0.9)]"
          >
            {/* Inner Dark Reverse-LCD Screen */}
            <div className="rounded-[18px] border border-cyan-400/25 bg-[#040a0f] px-3.5 py-3.5 sm:px-5 sm:py-4 shadow-[inset_0_0_32px_rgba(6,182,212,0.08)] space-y-3.5">
              {/* LCD Top Status Strip & RPM Bar Tachometer */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
                  <div className="flex items-center gap-2 text-cyan-200/90">
                    <Radio className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <span className="font-bold tracking-wider uppercase text-cyan-100">
                      BWJ WIFI-BLE LCD CLUSTER
                    </span>
                    <span className="text-neutral-600">·</span>
                    <span
                      className={
                        effectiveSimActive
                          ? 'text-amber-300 font-bold'
                          : hasSignal
                          ? 'text-emerald-300 font-bold'
                          : 'text-neutral-400'
                      }
                    >
                      {isFrozen
                        ? 'HOLD'
                        : effectiveSimActive
                        ? 'SIM WIFI-BLE'
                        : isWirelessBle
                        ? 'BLE LIVE'
                        : isWirelessWifi
                        ? 'WIFI LIVE'
                        : isWired
                        ? 'OTG LIVE'
                        : 'NO LINK'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-neutral-300">
                    <span>
                      PEAK{' '}
                      <strong className="text-amber-300">
                        {peakRpm > 0 ? peakRpm.toLocaleString() : '0'}
                      </strong>
                    </span>
                    {peakRpm > 0 && (
                      <button
                        type="button"
                        onClick={() => setPeakRpm(0)}
                        className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 hover:bg-white/10 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:text-white"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>รีเซ็ต</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Segmented LCD Tachometer Bar */}
                <div className="space-y-1">
                  <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1">
                    {Array.from({ length: RPM_SEGMENTS }).map((_, idx) => {
                      const active = idx < litRpmSegments;
                      const zoneRatio = (idx + 1) / RPM_SEGMENTS;
                      let segBg = 'bg-[#0c1a24] border-[#132634]';
                      if (active) {
                        if (zoneRatio >= 0.88) {
                          segBg = 'bg-rose-500 border-rose-300 shadow-[0_0_8px_rgba(244,63,94,0.65)]';
                        } else if (zoneRatio >= 0.72) {
                          segBg = 'bg-amber-400 border-amber-200 shadow-[0_0_7px_rgba(251,191,36,0.55)]';
                        } else {
                          segBg = 'bg-cyan-300 border-cyan-100 shadow-[0_0_7px_rgba(103,232,249,0.5)]';
                        }
                      }
                      const heightClass =
                        idx < 4
                          ? 'h-3'
                          : idx < 10
                          ? 'h-4'
                          : idx < 18
                          ? 'h-5'
                          : 'h-6';
                      return (
                        <div key={idx} className="flex items-end h-6">
                          <div
                            className={`w-full rounded-[2px] border transition-colors duration-75 ${heightClass} ${segBg}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between font-mono-num text-[10px] text-cyan-200/60 px-0.5">
                    {rpmTicks.map((k, idx) => (
                      <span key={idx}>{k}k</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Primary Digital Trio: RPM + TPS + AFR */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                {/* RPM Digital Block */}
                <div className="md:col-span-5 rounded-xl border border-cyan-500/20 bg-[#02070b] px-4 py-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-cyan-300/80">
                    <span className="font-bold tracking-wider">RPM</span>
                    <span>LIMIT {safeRevCeiling.toLocaleString()}</span>
                  </div>
                  <div className="my-1.5 flex items-baseline justify-between gap-2">
                    <span className="font-mono-num tabular-nums text-5xl sm:text-6xl font-bold tracking-tight text-white leading-none">
                      {isEngineDataPresent ? Math.round(clampedRpm).toLocaleString() : '0'}
                    </span>
                    <span className="font-mono-num text-xs font-semibold text-cyan-300/80">
                      r/min
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-neutral-400">
                    <span>โหลดรอบเครื่อง</span>
                    <span className="text-cyan-200">
                      {isEngineDataPresent ? `${Math.round(rpmRatio * 100)}%` : '0%'}
                    </span>
                  </div>
                </div>

                {/* TPS Digital Block */}
                <div className="md:col-span-4 rounded-xl border border-amber-400/20 bg-[#02070b] px-4 py-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className="font-bold tracking-wider text-amber-300/90">
                      TPS คันเร่ง
                    </span>
                    <span className="text-amber-200/80 font-bold">{tpsStageLabel}</span>
                  </div>
                  <div className="my-1.5 flex items-baseline justify-between gap-2">
                    <span className="font-mono-num tabular-nums text-4xl sm:text-5xl font-bold tracking-tight text-amber-300 leading-none">
                      {isEngineDataPresent ? clampedTps.toFixed(0) : '0'}
                    </span>
                    <span className="font-mono-num text-lg font-bold text-amber-200/80">
                      %
                    </span>
                  </div>
                  {/* Segmented LCD TPS Bar */}
                  <div className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-1 pt-1">
                    {Array.from({ length: TPS_SEGMENTS }).map((_, idx) => {
                      const active = idx < litTpsSegments;
                      return (
                        <div
                          key={idx}
                          className={`h-2.5 rounded-[2px] border transition-colors duration-75 ${
                            active
                              ? idx >= 15
                                ? 'bg-orange-400 border-orange-200'
                                : 'bg-amber-300 border-amber-100'
                              : 'bg-[#15120a] border-[#292110]'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* AFR / LAMBDA Digital Block */}
                <div
                  className={`md:col-span-3 relative overflow-hidden rounded-xl border px-4 py-3 flex flex-col justify-between bwj-afr-transition ${
                    afrVisual.isOptimal ? 'bwj-afr-gradient-flow' : ''
                  }`}
                  style={{
                    borderColor: afrVisual.borderColor,
                    backgroundImage: afrVisual.surfaceGradient,
                    boxShadow: afrVisual.isOptimal
                      ? '0 0 26px rgba(16, 185, 129, 0.22), inset 0 0 18px rgba(16, 185, 129, 0.12)'
                      : 'none',
                  }}
                >
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 bwj-afr-transition ${
                      afrVisual.isOptimal ? 'bwj-afr-optimal-aura opacity-100' : 'opacity-20'
                    }`}
                    style={{ background: afrVisual.auraGradient }}
                  />

                  <div className="relative z-10 flex items-center justify-between text-[11px] font-mono-num">
                    <span className="font-bold tracking-wider text-emerald-300">
                      {effectiveFuelUnit}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold bwj-afr-transition ${afrTone.colorClass}`}
                    >
                      {afrVisual.isOptimal && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                        />
                      )}
                      <span>{afrVisual.isOptimal ? afrVisual.label : afrTone.label}</span>
                    </span>
                  </div>

                  <div className="relative z-10 my-1.5 flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono-num tabular-nums text-4xl sm:text-5xl font-bold tracking-tight leading-none bwj-afr-transition ${
                        afrValid ? afrVisual.textColorClass : 'text-neutral-500'
                      }`}
                    >
                      {afrValid ? formatFuelValue(displayAfr, effectiveFuelUnit) : '--.-'}
                    </span>
                  </div>

                  {/* Embedded live AFR/Lambda stoichiometry bar with optimal sweet-spot bands */}
                  <div className="relative z-10 my-1.5 space-y-1">
                    <div
                      className="relative h-2 w-full rounded-full border border-white/15 bwj-afr-transition"
                      style={{ backgroundImage: afrVisual.spectrumGradient }}
                    >
                      <div
                        aria-hidden="true"
                        className={`absolute inset-y-0 rounded-sm border border-emerald-200/70 bg-emerald-300/25 bwj-afr-transition ${
                          afrVisual.zone === 'OPTIMAL_POWER' ? 'bwj-afr-zone-band-pulse' : 'opacity-50'
                        }`}
                        style={{
                          left: `${afrVisual.powerZoneRangePct.left}%`,
                          width: `${afrVisual.powerZoneRangePct.width}%`,
                        }}
                      />
                      <div
                        aria-hidden="true"
                        className={`absolute inset-y-0 rounded-sm border border-teal-200/70 bg-teal-300/25 bwj-afr-transition ${
                          afrVisual.zone === 'OPTIMAL_STOICH' ? 'bwj-afr-zone-band-pulse' : 'opacity-50'
                        }`}
                        style={{
                          left: `${afrVisual.stoichZoneRangePct.left}%`,
                          width: `${afrVisual.stoichZoneRangePct.width}%`,
                        }}
                      />
                      {afrValid && (
                        <>
                          {afrVisual.isOptimal && (
                            <div
                              aria-hidden="true"
                              className="absolute top-1/2 h-4 w-4 rounded-full bg-emerald-300/45 blur-[3px] bwj-afr-marker-pulse pointer-events-none"
                              style={{ left: `${afrVisual.markerPct}%` }}
                            />
                          )}
                          <div
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-1.5 rounded-sm bg-white border border-[#02070b] transition-[left] duration-300 ease-out"
                            style={{
                              left: `${afrVisual.markerPct}%`,
                              boxShadow: afrVisual.markerGlowShadow,
                            }}
                          />
                        </>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center justify-between text-[11px] font-mono-num text-neutral-400">
                    <span>O2 Sensor</span>
                    <span className="text-cyan-200">
                      {isEngineDataPresent &&
                      typeof activeLive.o2Voltage === 'number' &&
                      activeLive.o2Voltage > 0
                        ? `${activeLive.o2Voltage.toFixed(2)} V`
                        : '-- V'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Secondary LCD Sub-Cells Row */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono-num">
                {[
                  {
                    label: 'อุณหภูมิน้ำ (ECT)',
                    value: isEngineDataPresent ? `${activeLive.ectC.toFixed(1)} °C` : '--',
                    tone: activeLive.ectC >= 105 ? 'text-rose-300' : 'text-white',
                  },
                  {
                    label: 'อุณหภูมิไอดี (IAT)',
                    value: isEngineDataPresent ? `${activeLive.iatC.toFixed(1)} °C` : '--',
                    tone: 'text-neutral-200',
                  },
                  {
                    label: 'แบตเตอรี่',
                    value:
                      activeLive.batteryV > 0 ? `${activeLive.batteryV.toFixed(1)} V` : '--',
                    tone:
                      activeLive.batteryV > 0 && activeLive.batteryV < 11.8
                        ? 'text-amber-300'
                        : 'text-emerald-300',
                  },
                  {
                    label: 'ยกหัวฉีด',
                    value: isEngineDataPresent
                      ? `${activeLive.injectorMs.toFixed(2)} ms`
                      : '--',
                    tone: 'text-cyan-200',
                  },
                  {
                    label: 'ไฟจุดระเบิด',
                    value: isEngineDataPresent
                      ? `${activeLive.ignAdvanceDeg.toFixed(1)} °`
                      : '--',
                    tone: 'text-amber-200',
                  },
                  {
                    label: 'แรงดันท่อไอดี (MAP)',
                    value: isEngineDataPresent ? `${activeLive.mapKpa} kPa` : '--',
                    tone: 'text-neutral-200',
                  },
                ].map((cell) => (
                  <div
                    key={cell.label}
                    className="rounded-lg border border-cyan-500/15 bg-[#02070b] px-3 py-2 flex flex-col gap-0.5"
                  >
                    <span className="text-[10px] text-neutral-400 truncate">{cell.label}</span>
                    <span className={`text-sm font-bold tabular-nums ${cell.tone}`}>
                      {cell.value}
                    </span>
                  </div>
                ))}
              </div>

              {!effectiveConnected && (
                <div className="rounded-lg border border-sky-500/25 bg-sky-950/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-100">
                  <span>
                    ยังไม่ได้เชื่อมต่อไร้สาย — แตะปุ่มต่อ Bluetooth / Wi-Fi ด้านบน หรือเชื่อมต่อในหน้าต่างหลักเพื่อให้เลขหน้าปัดและตาราง AFR วิ่งแบบเรียลไทม์
                  </span>
                  {onOpenWirelessConnect && (
                    <button
                      type="button"
                      onClick={() => onOpenWirelessConnect('BLUETOOTH')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-xs font-bold text-[#03070b] transition-colors whitespace-nowrap"
                    >
                      <Bluetooth className="h-3.5 w-3.5 shrink-0" />
                      <span>เปิดหน้าต่างเชื่อมไร้สาย</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* AF Delay Quick Selector Bar */}
          {onChangeAfDelayMs && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-[#040906]/90 px-3.5 py-2 text-xs">
              <span className="font-semibold text-neutral-300">
                ความไวตาราง AFR เรียลไทม์
              </span>
              <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-black/50 p-0.5 font-mono-num">
                {(
                  [
                    { ms: 0 as AfRealtimeDelayMs, label: '0ms สด' },
                    { ms: 20 as AfRealtimeDelayMs, label: '20ms ไว' },
                    { ms: 50 as AfRealtimeDelayMs, label: '50ms' },
                    { ms: 100 as AfRealtimeDelayMs, label: '100ms นิ่ง' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.ms}
                    type="button"
                    onClick={() => onChangeAfDelayMs(opt.ms)}
                    className={`rounded-md px-2.5 py-1 font-bold transition-colors whitespace-nowrap ${
                      afDelayMs === opt.ms
                        ? 'bg-emerald-500 text-[#04110A]'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Embedded App-Style Real-Time AFR Matrix Table */}
          <LiveAfrTableGrid
            live={activeLive}
            history={activeHistory}
            mapData={effectiveMapData}
            fuelUnit={effectiveFuelUnit}
            revLimitRpm={effectiveRevLimit}
            ecuCode={effectiveEcuCode}
            ecuModelName={effectiveEcuModelName}
            isLandscapeMode={isWideTable}
            afDelayMs={effectiveAfDelayMs}
            tableGradient={effectiveTableGradient}
            onUpdateTableGradient={onUpdateTableGradient}
            onApplySuggestedFuelTrim={(nextFuelTrimPct) => {
              if (usingRemoteRoomSync && crossDeviceSync) {
                crossDeviceSync.sendFuelTrim(nextFuelTrimPct);
              }
              if (standalonePage && syncChannelRef.current) {
                syncChannelRef.current.postMessage({
                  type: 'APPLY_FUEL_TRIM',
                  nextFuelTrimPct,
                } satisfies BwjEcuSyncMessage);
              }
              onApplySuggestedFuelTrim?.(nextFuelTrimPct);
            }}
          />
        </div>
      </div>
    </div>
  );
};
