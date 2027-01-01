import React, { useEffect, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Bluetooth,
  BluetoothConnected,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Gauge,
  Globe,
  KeyRound,
  Maximize2,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Signal,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  ESP32_BLE_BRIDGE_SKETCH,
  Esp32WifiBoardConfig,
  buildEsp32BridgeSketch,
  buildEsp32WifiEndpointUrl,
  loadEsp32WifiBoardConfig,
  saveEsp32WifiBoardConfig,
} from '../lib/esp32WifiBuilder';

interface WirelessConnectPanelProps {
  kline: UseKlineAutoConnectReturn;
  onClose?: () => void;
  defaultTab?: 'BLUETOOTH' | 'WIFI';
  onOpenWirelessFlash?: () => void;
  onOpenGiornoMonitor?: () => void;
  onOpenSyncQr?: () => void;
  isSimulating?: boolean;
  onToggleSimulating?: () => void;
}

const WIFI_PRESETS: Array<{
  label: string;
  url: string;
  mode: 'WS' | 'HTTP';
}> = [
  {
    label: 'BWJ-WIFI WS (คีย์ 612000)',
    url: 'ws://192.168.4.1:81/?key=612000',
    mode: 'WS',
  },
  {
    label: 'BWJ-WIFI HTTP (คีย์ 612000)',
    url: 'http://192.168.4.1/telemetry?key=612000',
    mode: 'HTTP',
  },
  {
    label: 'ESP32 K-Line WS',
    url: 'ws://192.168.4.1:81',
    mode: 'WS',
  },
];

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const WirelessConnectPanel: React.FC<WirelessConnectPanelProps> = ({
  kline,
  onClose,
  defaultTab,
  onOpenWirelessFlash,
  onOpenGiornoMonitor,
  onOpenSyncQr,
  isSimulating = false,
  onToggleSimulating,
}) => {
  const {
    connectionType,
    isConnected,
    isAutoScanning,
    deviceLabel,
    lastError,
    connectBluetooth,
    connectWifi,
    disconnect,
    wifiEndpoint,
    setWifiEndpoint,
    wifiProtocolMode,
    setWifiProtocolMode,
    wirelessKlineBridgeMode,
    setWirelessKlineBridgeMode,
    wirelessStats,
    recentPackets,
    sendWirelessCommand,
    clearWirelessPackets,
    refreshSignalInfo,
  } = kline;

  const [activeTab, setActiveTab] = useState<'BLUETOOTH' | 'WIFI'>(
    defaultTab ?? 'WIFI'
  );
  const [commandText, setCommandText] = useState('');
  const [sendAsHex, setSendAsHex] = useState(false);
  const [showBridgeSketch, setShowBridgeSketch] = useState(false);
  const [showBleSketch, setShowBleSketch] = useState(false);
  const [showGuideSign, setShowGuideSign] = useState(false);
  const [copiedSketch, setCopiedSketch] = useState(false);
  const [copiedBleSketch, setCopiedBleSketch] = useState(false);
  const [copiedLocalUrl, setCopiedLocalUrl] = useState(false);
  const [copiedBluefyUrl, setCopiedBluefyUrl] = useState(false);
  const [permState, setPermState] = useState<{
    ble: 'granted' | 'prompt' | 'denied' | 'unsupported';
    geo: 'granted' | 'prompt' | 'denied' | 'unsupported';
    localNet: 'granted' | 'prompt' | 'denied' | 'unsupported';
  }>({
    ble: 'prompt',
    geo: 'prompt',
    localNet: 'prompt',
  });
  const [permMsg, setPermMsg] = useState<string | null>(null);
  const [permBusy, setPermBusy] = useState(false);
  const [boardConfig, setBoardConfig] = useState<Esp32WifiBoardConfig>(() =>
    loadEsp32WifiBoardConfig()
  );

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isMixedContentBlocked =
    isHttpsPage && /^(ws|http):\/\//i.test(wifiEndpoint.trim());
  const isIosDevice =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const localBoardUrl = `http://${boardConfig.apIp || '192.168.4.1'}/`;
  const BLUEFY_APP_STORE_URL =
    'https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055';

  const handleCopyLocalUrl = async () => {
    try {
      await navigator.clipboard.writeText(localBoardUrl);
      setCopiedLocalUrl(true);
      window.setTimeout(() => setCopiedLocalUrl(false), 1800);
    } catch {
      setCopiedLocalUrl(false);
    }
  };

  const handleCopyBluefyUrl = async () => {
    const target = typeof window !== 'undefined' ? window.location.href : '';
    if (!target) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(target);
      } else {
        const ta = document.createElement('textarea');
        ta.value = target;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed opacity-0 pointer-events-none';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedBluefyUrl(true);
      window.setTimeout(() => setCopiedBluefyUrl(false), 2000);
    } catch {
      setCopiedBluefyUrl(false);
    }
  };

  const handleCopySketch = async () => {
    try {
      await navigator.clipboard.writeText(buildEsp32BridgeSketch(boardConfig));
      setCopiedSketch(true);
      window.setTimeout(() => setCopiedSketch(false), 1800);
    } catch {
      setCopiedSketch(false);
    }
  };

  const handleCopyBleSketch = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ESP32_BLE_BRIDGE_SKETCH);
      } else {
        const ta = document.createElement('textarea');
        ta.value = ESP32_BLE_BRIDGE_SKETCH;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed opacity-0 pointer-events-none';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedBleSketch(true);
      window.setTimeout(() => setCopiedBleSketch(false), 1800);
    } catch {
      setCopiedBleSketch(false);
    }
  };

  const updateBoardConfig = (patch: Partial<Esp32WifiBoardConfig>) => {
    setBoardConfig((prev) => {
      const next = saveEsp32WifiBoardConfig({ ...prev, ...patch });
      if (
        'boardKey' in patch ||
        'apIp' in patch ||
        'protocolMode' in patch
      ) {
        setWifiProtocolMode(next.protocolMode);
        setWifiEndpoint(buildEsp32WifiEndpointUrl(next));
      }
      return next;
    });
  };

  useEffect(() => {
    refreshSignalInfo();
  }, [refreshSignalInfo]);

  const checkPermissions = async () => {
    const queryOne = async (
      name: string
    ): Promise<'granted' | 'prompt' | 'denied' | 'unsupported'> => {
      if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
        return 'unsupported';
      }
      try {
        const res = await navigator.permissions.query({
          name: name as PermissionName,
        });
        return res.state;
      } catch {
        return 'unsupported';
      }
    };
    const [geo, localNet] = await Promise.all([
      queryOne('geolocation'),
      queryOne('local-network-access'),
    ]);
    const ble: 'granted' | 'prompt' | 'denied' | 'unsupported' = !wirelessStats.bluetoothSupported
      ? 'unsupported'
      : !wirelessStats.bluetoothAllowed
      ? 'denied'
      : isConnected && connectionType === 'BLUETOOTH'
      ? 'granted'
      : await queryOne('bluetooth').then((s) =>
          s === 'unsupported' ? 'prompt' : s
        );
    setPermState({ ble, geo, localNet });
  };

  useEffect(() => {
    void checkPermissions();
  }, [wirelessStats.bluetoothSupported, wirelessStats.bluetoothAllowed, isConnected, connectionType]);

  const handleRequestGeoPermission = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermMsg('เบราว์เซอร์นี้ไม่รองรับสิทธิ์ตำแหน่ง (Geolocation)');
      return;
    }
    setPermBusy(true);
    setPermMsg(null);
    navigator.geolocation.getCurrentPosition(
      () => {
        setPermBusy(false);
        setPermMsg('อนุญาตสิทธิ์ตำแหน่งเรียบร้อยแล้ว (พร้อมช่วยสแกน Wi-Fi / BLE)');
        void checkPermissions();
      },
      (err) => {
        setPermBusy(false);
        setPermMsg(
          err.code === 1
            ? 'สิทธิ์ตำแหน่งถูกปฏิเสธ — กรุณากดเปิดที่ไอคอนกุญแจ/ตั้งค่าเว็บไซต์'
            : 'ขอสิทธิ์ตำแหน่งไม่สำเร็จชั่วคราว กรุณาลองอีกครั้ง'
        );
        void checkPermissions();
      },
      { timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleRequestLocalWifiPermission = async () => {
    setPermBusy(true);
    setPermMsg(null);
    const targetUrl = localBoardUrl;
    if (isHttpsPage && /^http:\/\//i.test(targetUrl)) {
      try {
        const ctrl = new AbortController();
        const tid = window.setTimeout(() => ctrl.abort(), 2500);
        try {
          await fetch(targetUrl, {
            method: 'GET',
            mode: 'no-cors',
            cache: 'no-store',
            signal: ctrl.signal,
          });
          setPermMsg(
            `ส่งคำขอสิทธิ์เครือข่ายภายในไปที่ ${targetUrl} แล้ว — หากเบราว์เซอร์เด้งถามให้อนุญาต กรุณากด "อนุญาต"`
          );
        } finally {
          window.clearTimeout(tid);
        }
      } catch {
        setPermMsg(
          `เว็บ HTTPS เรียก ${targetUrl} ตรง ๆ ไม่ได้ (เบราว์เซอร์บล็อก HTTP) — บน iPhone ให้เปิด ${targetUrl} ในแท็บ Safari ใหม่, ใช้ BLE ผ่านแอป Bluefy หรือใช้แอป BWJ reMAP (iOS/Android) เพื่อให้เด้งกดอนุญาตได้โดยตรง`
        );
      } finally {
        setPermBusy(false);
        void checkPermissions();
      }
      return;
    }
    try {
      const ctrl = new AbortController();
      const tid = window.setTimeout(() => ctrl.abort(), 2500);
      try {
        await fetch(targetUrl, {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
          signal: ctrl.signal,
        });
        setPermMsg(`ติดต่อเครือข่ายภายใน ${targetUrl} ได้แล้ว`);
      } finally {
        window.clearTimeout(tid);
      }
    } catch {
      setPermMsg(
        `ยังไม่พบบอร์ดที่ ${targetUrl} — ตรวจสอบว่าต่อ Wi-Fi "BWJ-WIFI" แล้วและปิด 4G/5G ชั่วคราว`
      );
    } finally {
      setPermBusy(false);
      void checkPermissions();
    }
  };

  const handleRequestBlePermission = async () => {
    setPermMsg(null);
    setActiveTab('BLUETOOTH');
    if (!wirelessStats.bluetoothSupported) {
      setPermMsg(
        'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth (เช่น iPhone Safari) — ให้โหลดและเปิดลิงก์แอปนี้ใน Bluefy เพื่อเชื่อม Bluetooth ได้ทันที'
      );
      return;
    }
    if (!wirelessStats.bluetoothAllowed) {
      setPermMsg(
        'สิทธิ์ Bluetooth ถูกปิดโดยกรอบหน้าเว็บนี้ — ให้กดเปิดแท็บเต็มหน้าต่าง (นอกกรอบ Preview) หรือติดตั้งแอป APK'
      );
      return;
    }
    await connectBluetooth();
    void checkPermissions();
  };

  const permBadgeText = (s: 'granted' | 'prompt' | 'denied' | 'unsupported') => {
    if (s === 'granted') return 'อนุญาตแล้ว';
    if (s === 'denied') return 'ถูกบล็อก';
    if (s === 'unsupported') return 'ไม่รองรับเช็ก';
    return 'รอขอสิทธิ์';
  };

  useEffect(() => {
    if (defaultTab) setActiveTab(defaultTab);
  }, [defaultTab]);

  const isBleConnected = isConnected && connectionType === 'BLUETOOTH';
  const isWifiConnected = isConnected && connectionType === 'WIFI';
  const isWirelessConnected = isBleConnected || isWifiConnected;
  const netInfo = wirelessStats.browserNetInfo;
  const latestTel = wirelessStats.lastTelemetry;

  const handleSendCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandText.trim();
    if (!trimmed) return;
    const ok = await sendWirelessCommand(trimmed, sendAsHex);
    if (ok) {
      setCommandText('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="เชื่อมต่อไร้สาย Bluetooth และ Wi-Fi"
    >
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-emerald-500/35 bg-[#070d0a] text-white shadow-[0_24px_70px_-10px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2.5 border-b border-emerald-500/20 bg-[#050907]/95 backdrop-blur-md px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-300 shrink-0">
              <Radio className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                สัญญาณและรับข้อมูล Bluetooth / Wi-Fi
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                {isWirelessConnected
                  ? `เชื่อมต่ออยู่: ${deviceLabel}`
                  : 'เชื่อมต่อกล่องจูนหรือตัวส่งข้อมูลไร้สายเพื่อรับค่าเรียลไทม์'}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center sm:justify-end gap-2 sm:ml-auto">
            {onOpenGiornoMonitor && (
              <button
                type="button"
                onClick={onOpenGiornoMonitor}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/55 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold text-cyan-100 transition-colors min-h-[38px]"
              >
                <Gauge className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <span>หน้าต่าง BWJ WIFI-BLE &amp; AFR สด</span>
              </button>
            )}
            {onOpenWirelessFlash && (
              <button
                type="button"
                onClick={onOpenWirelessFlash}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold text-[#030805] transition-colors min-h-[38px]"
              >
                <Radio className="h-3.5 w-3.5 shrink-0" />
                <span>อัดไฟล์ไร้สาย</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-2 text-neutral-300 hover:text-white transition-colors shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Channel Selector Tabs */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('BLUETOOTH')}
              className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-left transition-colors min-w-0 ${
                activeTab === 'BLUETOOTH'
                  ? 'border-sky-400/70 bg-sky-500/15 text-white'
                  : 'border-white/10 bg-black/35 text-neutral-300 hover:border-white/25'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {isBleConnected ? (
                  <BluetoothConnected className="h-4 w-4 text-sky-400 shrink-0" />
                ) : (
                  <Bluetooth className="h-4 w-4 text-sky-400 shrink-0" />
                )}
                <span className="min-w-0">
                  <span className="block text-[11px] sm:text-sm font-bold leading-tight">
                    Bluetooth (BLE)
                  </span>
                  <span className="block text-[10px] text-neutral-400 truncate">
                    {isBleConnected
                      ? 'เชื่อมต่อแล้ว'
                      : wirelessStats.bluetoothSupported
                      ? 'พร้อมสแกน'
                      : 'ไม่รองรับ'}
                  </span>
                </span>
              </span>
              <span
                className={`hidden sm:inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                  isBleConnected
                    ? 'bg-emerald-400'
                    : wirelessStats.bluetoothSupported
                    ? 'bg-sky-400/70'
                    : 'bg-neutral-600'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('WIFI')}
              className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-left transition-colors min-w-0 ${
                activeTab === 'WIFI'
                  ? 'border-emerald-400/70 bg-emerald-500/15 text-white'
                  : 'border-white/10 bg-black/35 text-neutral-300 hover:border-white/25'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {netInfo.online ? (
                  <Wifi className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="h-4 w-4 text-red-400 shrink-0" />
                )}
                <span className="min-w-0">
                  <span className="block text-[11px] sm:text-sm font-bold leading-tight">
                    Wi-Fi ({wifiProtocolMode})
                  </span>
                  <span className="block text-[10px] text-neutral-400 truncate font-mono-num">
                    {isWifiConnected
                      ? `Ping ${wirelessStats.latencyMs ?? '-'} ms`
                      : netInfo.online
                      ? netInfo.type !== 'unknown'
                        ? netInfo.type.toUpperCase()
                        : 'ONLINE'
                      : 'ออฟไลน์'}
                  </span>
                </span>
              </span>
              <span
                className={`hidden sm:inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                  isWifiConnected
                    ? 'bg-emerald-400'
                    : netInfo.online
                    ? 'bg-emerald-400/60'
                    : 'bg-red-500'
                }`}
              />
            </button>
          </div>

          {/* Permissions Request Bar (Wi-Fi / BLE / Location) */}
          <div className="rounded-xl border border-white/10 bg-black/35 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <KeyRound className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>ขออนุญาตสิทธิ์ Wi-Fi / Bluetooth (BLE)</span>
              </div>
              <button
                type="button"
                onClick={() => void checkPermissions()}
                className="text-[11px] font-semibold text-neutral-300 hover:text-white underline underline-offset-2"
              >
                เช็กสถานะล่าสุด
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={permBusy}
                onClick={() => void handleRequestBlePermission()}
                className="flex items-center justify-between gap-2 rounded-lg border border-sky-500/35 bg-sky-500/12 hover:bg-sky-500/22 disabled:opacity-50 px-3 py-2 text-left text-xs transition-colors min-h-[44px]"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-sky-100">Bluetooth (BLE)</span>
                  <span className="block text-[10px] text-sky-300/90">
                    {permBadgeText(permState.ble)}
                  </span>
                </span>
                <Bluetooth className="h-4 w-4 text-sky-300 shrink-0" />
              </button>

              <button
                type="button"
                disabled={permBusy}
                onClick={() => void handleRequestLocalWifiPermission()}
                className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 disabled:opacity-50 px-3 py-2 text-left text-xs transition-colors min-h-[44px]"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-emerald-100">Wi-Fi ภายใน</span>
                  <span className="block text-[10px] text-emerald-300/90">
                    {permBadgeText(permState.localNet)}
                  </span>
                </span>
                <Wifi className="h-4 w-4 text-emerald-300 shrink-0" />
              </button>

              <button
                type="button"
                disabled={permBusy}
                onClick={handleRequestGeoPermission}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 hover:bg-amber-500/22 disabled:opacity-50 px-3 py-2 text-left text-xs transition-colors min-h-[44px]"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-amber-100">ตำแหน่ง (Location)</span>
                  <span className="block text-[10px] text-amber-300/90">
                    {permBadgeText(permState.geo)}
                  </span>
                </span>
                <Signal className="h-4 w-4 text-amber-300 shrink-0" />
              </button>
            </div>

            {permMsg && (
              <p className="text-[11px] leading-relaxed text-amber-100/95">
                {permMsg}
              </p>
            )}
          </div>

          {lastError && (
            <div className="rounded-xl border border-red-500/45 bg-red-950/35 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-200">
              <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{lastError}</p>
            </div>
          )}

          {/* BLUETOOTH TAB */}
          {activeTab === 'BLUETOOTH' && (
            <div className="rounded-xl border border-sky-500/25 bg-[#08131d]/70 p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Signal className="h-4 w-4 text-sky-400" />
                    <h3 className="text-sm font-bold text-white">
                      การเชื่อมต่อ Bluetooth พลังงานต่ำ (BLE)
                    </h3>
                  </div>
                  <p className="text-xs text-neutral-300">
                    รองรับบอร์ด ESP32 BLE UART, HM-10, JDY และอะแดปเตอร์ ELM327 BLE
                  </p>
                </div>

                {!isBleConnected ? (
                  !wirelessStats.bluetoothSupported ? (
                    <a
                      href={BLUEFY_APP_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2.5 text-xs font-bold text-[#031018] transition-colors min-h-[42px] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      <span>เปิดโหลด Bluefy (App Store)</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={isAutoScanning}
                      onClick={() => void connectBluetooth()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-[#031018] transition-colors min-h-[42px] whitespace-nowrap shrink-0"
                    >
                      {isAutoScanning ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Bluetooth className="h-4 w-4" />
                      )}
                      <span>
                        {isAutoScanning
                          ? 'กำลังเชื่อมต่อ...'
                          : 'ค้นหาและเชื่อม Bluetooth'}
                      </span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => void disconnect(false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 px-4 py-2 text-xs font-bold text-red-200 min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <span>ตัดการเชื่อมต่อ BLE</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    สถานะ Bluetooth
                  </span>
                  <span className="font-semibold text-sky-200">
                    {isBleConnected
                      ? 'เชื่อมต่อแล้ว'
                      : !wirelessStats.bluetoothSupported
                      ? 'ไม่รองรับ Web Bluetooth'
                      : !wirelessStats.bluetoothAllowed
                      ? 'ถูกปิดสิทธิ์ในกรอบหน้าจอ'
                      : 'พร้อมค้นหาอุปกรณ์'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    GATT Service UUID
                  </span>
                  <span className="font-mono-num text-[11px] text-neutral-200 truncate block">
                    {wirelessStats.bleServiceUuid || '-'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    แบตเตอรี่อุปกรณ์ BLE
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num text-emerald-300 font-semibold">
                    <BatteryCharging className="h-3.5 w-3.5" />
                    <span>
                      {wirelessStats.bleBatteryPct !== null
                        ? `${wirelessStats.bleBatteryPct}%`
                        : '-'}
                    </span>
                  </span>
                </div>
              </div>
              {!wirelessStats.bluetoothSupported && (
                <div className="rounded-lg border border-sky-500/35 bg-sky-950/30 px-3 py-2.5 text-[11px] leading-relaxed text-sky-100 space-y-2">
                  <div>
                    <strong className="block font-bold text-sky-300">
                      iPhone / iOS Safari ไม่รองรับ Web Bluetooth — ใช้แอป Bluefy แทนได้เลย
                    </strong>
                    <span className="block mt-1">
                      • <strong>BLE ผ่านแอป Bluefy (ฟรี ใช้เน็ต 4G/5G ได้ตลอด):</strong> กดโหลดแอป <strong>Bluefy</strong> จาก App Store แล้วคัดลอกลิงก์นี้ไปเปิดใน Bluefy จากนั้นกดเชื่อม <strong>BWJ-FLASH-BLE</strong> ได้ทันที <em>(อย่าจับคู่ใน ตั้งค่า → บลูทูธ ก่อน)</em>
                    </span>
                    <span className="block mt-0.5">
                      • <strong>Wi-Fi ใน Safari โดยตรง:</strong> ต่อ Wi-Fi <strong>BWJ-WIFI</strong> → กด “ใช้ Wi-Fi ต่อ” → ปิด 4G/5G ชั่วคราว → เปิด{' '}
                      <span className="font-mono-num">{localBoardUrl}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={BLUEFY_APP_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-2 text-[11px] font-bold text-[#031018] min-h-[40px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>โหลดแอป Bluefy (App Store)</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyBluefyUrl()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-black/40 hover:bg-black/60 px-3 py-2 text-[11px] font-bold text-sky-100 min-h-[40px]"
                    >
                      {copiedBluefyUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedBluefyUrl ? 'คัดลอกลิงก์แล้ว! ไปวางใน Bluefy' : 'คัดลอกลิงก์เปิดใน Bluefy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('WIFI')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-2 text-[11px] font-bold text-emerald-200 min-h-[40px]"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      <span>ไปแท็บ Wi-Fi</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Copyable ESP32 BLE K-Line Bridge Sketch (.ino) */}
              <div className="rounded-xl border border-sky-500/25 bg-black/45 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Code2 className="h-4 w-4 text-sky-300 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-white truncate">
                        โค้ด ESP32 BLE K-Line Bridge (.ino) — แฟลชครั้งเดียวจบ
                      </span>
                      <span className="block text-[10px] text-neutral-400 truncate font-mono-num">
                        BWJ-FLASH-BLE · ส่งตรงไม่ตัด Echo · RX16 / TX17 / LED2 · 10,400 bps
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowBleSketch((prev) => !prev)}
                      className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 transition-colors min-h-[36px]"
                    >
                      {showBleSketch ? 'ซ่อนโค้ด' : 'ดูโค้ด'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyBleSketch()}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-[11px] font-bold text-[#031018] transition-colors min-h-[36px]"
                    >
                      {copiedBleSketch ? (
                        <>
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                          <span>คัดลอกโค้ด</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                {showBleSketch && (
                  <pre className="max-h-72 overflow-auto border-t border-sky-500/20 bg-[#03070a] p-3 text-[11px] leading-relaxed font-mono-num text-sky-200">
                    <code>{ESP32_BLE_BRIDGE_SKETCH}</code>
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* WI-FI TAB */}
          {activeTab === 'WIFI' && (
            <div className="rounded-xl border border-emerald-500/25 bg-[#07150f]/75 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">
                    การเชื่อมต่อสัญญาณ Wi-Fi &amp; IP กล่องรับส่งข้อมูล
                  </h3>
                </div>

                <div className="inline-flex rounded-lg border border-white/10 bg-black/40 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setWifiProtocolMode('WS')}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      wifiProtocolMode === 'WS'
                        ? 'bg-emerald-500 text-[#030a06]'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    WebSocket (สด)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWifiProtocolMode('HTTP')}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      wifiProtocolMode === 'HTTP'
                        ? 'bg-emerald-500 text-[#030a06]'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    HTTP JSON
                  </button>
                </div>
              </div>

              {isMixedContentBlocked && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-950/35 px-3 py-2.5 text-[11px] leading-relaxed text-amber-100 space-y-2">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold text-amber-200">
                        หน้าเว็บ HTTPS บล็อกการเชื่อม Wi-Fi ภายใน ({localBoardUrl})
                      </strong>
                      <span>
                        เชื่อม Wi-Fi <strong>BWJ-WIFI</strong> → ปิด 4G/5G ชั่วคราว → เปิด{' '}
                        <span className="font-mono-num">{localBoardUrl}</span> ในเบราว์เซอร์โดยตรง (หรือสลับไปใช้ Bluetooth BLE บนหน้านี้)
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLocalUrl()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-black/40 hover:bg-black/60 px-2.5 py-1.5 text-[11px] font-bold text-amber-100 min-h-[36px]"
                    >
                      {copiedLocalUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLocalUrl ? 'คัดลอกแล้ว' : `คัดลอก ${localBoardUrl}`}</span>
                    </button>
                    {wirelessStats.bluetoothSupported && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('BLUETOOTH')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 px-2.5 py-1.5 text-[11px] font-bold text-[#031018] min-h-[36px]"
                      >
                        <Bluetooth className="h-3.5 w-3.5" />
                        <span>สลับใช้ Bluetooth (BLE)</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {isIosDevice && !isMixedContentBlocked && (
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/30 px-3 py-2.5 text-[11px] leading-relaxed text-sky-100 space-y-2">
                  <div>
                    <strong className="block font-bold text-sky-200">
                      วิธีต่อ Wi-Fi บน iPhone / iPad (Safari โดยตรง)
                    </strong>
                    <span className="block mt-0.5">
                      1. ต่อ Wi-Fi บอร์ด <strong>BWJ-WIFI</strong> (เวลามีป๊อปอัปไม่มีเน็ต ให้กด <strong>“ใช้ Wi-Fi ต่อ”</strong>)
                    </span>
                    <span className="block">
                      2. ปิด 4G/5G ชั่วคราว แล้วเปิด <span className="font-mono-num">{localBoardUrl}</span> ใน Safari
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyLocalUrl()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-black/40 hover:bg-black/60 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 min-h-[36px]"
                  >
                    {copiedLocalUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedLocalUrl ? 'คัดลอกแล้ว' : `คัดลอก ${localBoardUrl}`}</span>
                  </button>
                </div>
              )}

              {/* Quick Signal Metrics from Browser */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    เครือข่ายเครื่อง
                  </span>
                  <span
                    className={`font-semibold ${
                      netInfo.online ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {netInfo.online ? 'ออนไลน์' : 'ออฟไลน์'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    ชนิดสัญญาณ
                  </span>
                  <span className="font-mono-num text-neutral-200 uppercase">
                    {netInfo.type !== 'unknown'
                      ? netInfo.type
                      : netInfo.effectiveType !== '-'
                      ? netInfo.effectiveType
                      : '-'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    ความเร็วลิงก์
                  </span>
                  <span className="font-mono-num text-neutral-200">
                    {netInfo.downlinkMbps !== null
                      ? `${netInfo.downlinkMbps} Mbps`
                      : '-'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                  <span className="block text-[10px] text-neutral-400">
                    RTT เครือข่าย
                  </span>
                  <span className="font-mono-num text-neutral-200">
                    {netInfo.rttMs !== null ? `${netInfo.rttMs} ms` : '-'}
                  </span>
                </div>
              </div>

              {/* Compact Workshop Guide Sign (ป้ายแนะนำการเชื่อมต่อ) */}
              <div
                className={`rounded-xl border px-3.5 py-3 text-xs space-y-2.5 ${
                  isMixedContentBlocked
                    ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                    : 'border-emerald-500/30 bg-[#04100b] text-emerald-50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isMixedContentBlocked ? (
                      <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0" />
                    ) : (
                      <BookOpen className="h-4 w-4 text-emerald-300 shrink-0" />
                    )}
                    <strong
                      className={`text-xs font-bold truncate ${
                        isMixedContentBlocked ? 'text-amber-200' : 'text-emerald-200'
                      }`}
                    >
                      {isMixedContentBlocked
                        ? `ป้ายแนะนำด่วน: iPhone บล็อก ${wifiEndpoint.trim().split('://')[0].toUpperCase()}:// จากหน้า HTTPS`
                        : 'ป้ายแนะนำวิธีเชื่อมต่อ BWJ-WIFI (iPhone / Android)'}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGuideSign(true)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors min-h-[34px] shrink-0 ${
                      isMixedContentBlocked
                        ? 'bg-amber-400 hover:bg-amber-300 text-[#1a1102]'
                        : 'border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200'
                    }`}
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                    <span>เปิดป้ายเต็มจอ / พิมพ์</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] leading-relaxed">
                  <div className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-2">
                    <span className="font-bold text-white">1. ต่อ Wi-Fi บอร์ด</span>
                    <div className="font-mono-num text-emerald-300 font-bold mt-0.5">
                      {boardConfig.ssid} · รหัส {boardConfig.wifiPassword}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-2">
                    <span className="font-bold text-white">2. กด “อนุญาต” (Allow)</span>
                    <div className="text-neutral-300 mt-0.5">
                      ถ้า iPhone เด้งถามสิทธิ์เครือข่ายภายในให้กด <strong>อนุญาต</strong> (หากเผลอปิด ให้ไปเปิดใน ตั้งค่า → ความเป็นส่วนตัว → เครือข่ายภายใน → Safari)
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-2">
                    <span className="font-bold text-white">3. เปิดหน้าในตัวบอร์ด</span>
                    <div className="font-mono-num text-amber-200 font-bold mt-0.5">
                      {localBoardUrl}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyLocalUrl()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-black/45 hover:bg-black/65 px-3 py-1.5 text-[11px] font-bold text-emerald-200 transition-colors min-h-[36px]"
                  >
                    {copiedLocalUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>คัดลอกลิงก์แล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 shrink-0" />
                        <span>คัดลอก {localBoardUrl}</span>
                      </>
                    )}
                  </button>
                  <span className="text-[11px] text-neutral-400">
                    คีย์ <strong className="font-mono-num text-white">{boardConfig.boardKey}</strong> · กด “ใช้ Wi-Fi ต่อโดยไม่มีอินเทอร์เน็ต” (ปิด 4G/5G ชั่วคราวหากเด้งหลุด)
                  </span>
                </div>
              </div>

              {/* Endpoint Input + Connect Button */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={wifiEndpoint}
                  onChange={(e) => setWifiEndpoint(e.target.value)}
                  placeholder={
                    wifiProtocolMode === 'WS'
                      ? 'ws://192.168.4.1:81'
                      : 'http://192.168.4.1/telemetry'
                  }
                  className="flex-1 rounded-xl border border-emerald-500/30 bg-black/50 px-3.5 py-2.5 text-xs sm:text-sm font-mono-num text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                />
                {!isWifiConnected ? (
                  <button
                    type="button"
                    disabled={isAutoScanning}
                    onClick={() => void connectWifi()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#030805] transition-colors min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    {isAutoScanning ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wifi className="h-4 w-4" />
                    )}
                    <span>
                      {isAutoScanning ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ Wi-Fi'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void disconnect(false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 px-4 py-2.5 text-xs font-bold text-red-200 min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <span>ตัดการเชื่อมต่อ Wi-Fi</span>
                  </button>
                )}
              </div>

              {/* Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-neutral-400 mr-1">
                  ค่ามาตรฐาน:
                </span>
                {WIFI_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setWifiEndpoint(preset.url);
                      setWifiProtocolMode(preset.mode);
                    }}
                    className="rounded-lg border border-white/10 bg-black/40 hover:border-emerald-400/50 px-2.5 py-1 text-[11px] font-medium text-neutral-200 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Compact Key + Auto-Connect Settings */}
              <div className="border-t border-emerald-500/20 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                    <span>คีย์เชื่อมบอร์ด Wi-Fi (Key)</span>
                  </span>
                  <input
                    type="text"
                    maxLength={32}
                    value={boardConfig.boardKey}
                    onChange={(e) => updateBoardConfig({ boardKey: e.target.value })}
                    className="w-full rounded-lg border border-emerald-400/45 bg-black/55 px-2.5 py-2 font-mono-num font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/35 px-3 py-2 cursor-pointer">
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-white">
                      เชื่อมต่อ Wi-Fi อัตโนมัติด้วยคีย์นี้
                    </span>
                    <span className="block text-[11px] text-neutral-400 truncate">
                      {buildEsp32WifiEndpointUrl(boardConfig)}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={boardConfig.autoConnectWifi}
                    onChange={(e) =>
                      updateBoardConfig({ autoConnectWifi: e.target.checked })
                    }
                    className="h-4 w-4 accent-emerald-500 shrink-0"
                  />
                </label>
              </div>

              {/* Quick Bridge Commands (PING / WAKE) */}
              <div className="flex flex-wrap items-center gap-2 border-t border-emerald-500/20 pt-3">
                <button
                  type="button"
                  disabled={!isWifiConnected}
                  onClick={() => void sendWirelessCommand('PING', false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 disabled:cursor-not-allowed px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[40px]"
                >
                  <Activity className="h-3.5 w-3.5 shrink-0" />
                  <span>ทดสอบ PING</span>
                </button>
                <button
                  type="button"
                  disabled={!isWifiConnected}
                  onClick={() => void sendWirelessCommand('WAKE', false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 disabled:cursor-not-allowed px-3 py-2 text-xs font-bold text-cyan-200 transition-colors min-h-[40px]"
                >
                  <Radio className="h-3.5 w-3.5 shrink-0" />
                  <span>ปลุกสาย K-Line (WAKE 75/130ms)</span>
                </button>
              </div>

              {/* Copyable ESP32 Wi-Fi K-Line Bridge Sketch (.ino) */}
              <div className="rounded-xl border border-emerald-500/25 bg-black/45 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Code2 className="h-4 w-4 text-emerald-300 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-white truncate">
                        โค้ด ESP32 Wi-Fi K-Line Bridge (.ino)
                      </span>
                      <span className="block text-[10px] text-neutral-400 truncate font-mono-num">
                        {boardConfig.ssid} · Key {boardConfig.boardKey || '(ไม่ล็อก)'} · ws://{boardConfig.apIp}:81 · RX{boardConfig.rxPin} / TX{boardConfig.txPin} / LED2 · {boardConfig.klineBaud.toLocaleString()} bps
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowBridgeSketch((prev) => !prev)}
                      className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 transition-colors min-h-[36px]"
                    >
                      {showBridgeSketch ? 'ซ่อนโค้ด' : 'ดูโค้ด'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopySketch()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-[#030805] transition-colors min-h-[36px]"
                    >
                      {copiedSketch ? (
                        <>
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                          <span>คัดลอกโค้ด</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                {showBridgeSketch && (
                  <pre className="max-h-72 overflow-auto border-t border-emerald-500/20 bg-[#030705] p-3 text-[11px] leading-relaxed font-mono-num text-emerald-200">
                    <code>{buildEsp32BridgeSketch(boardConfig)}</code>
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* Optional K-Line Bridge Polling Toggle */}
          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5 cursor-pointer">
            <div>
              <span className="block text-xs font-semibold text-white">
                โหมดสะพาน K-Line ECU อัตโนมัติ (Wi-Fi WS Bridge)
              </span>
              <span className="block text-[11px] text-neutral-400">
                เปิดเมื่อต่อกับบอร์ด BWJ-WIFI (ws://192.168.4.1:81) เพื่อส่ง-รับไบต์ K-Line 10,400 bps โดยตรง
              </span>
            </div>
            <input
              type="checkbox"
              checked={wirelessKlineBridgeMode}
              onChange={(e) => setWirelessKlineBridgeMode(e.target.checked)}
              className="h-4 w-4 accent-emerald-500 shrink-0"
            />
          </label>

          {/* Real-time Reception Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-emerald-500/20 bg-black/40 px-3 py-2.5">
              <span className="block text-[10px] text-neutral-400">
                ข้อมูลรับเข้า (RX)
              </span>
              <span className="font-mono-num text-sm font-bold text-emerald-300">
                {formatBytesLabel(wirelessStats.rxBytes)}
              </span>
            </div>
            <div className="rounded-xl border border-sky-500/20 bg-black/40 px-3 py-2.5">
              <span className="block text-[10px] text-neutral-400">
                ข้อมูลส่งออก (TX)
              </span>
              <span className="font-mono-num text-sm font-bold text-sky-300">
                {formatBytesLabel(wirelessStats.txBytes)}
              </span>
            </div>
            <div className="rounded-xl border border-purple-500/20 bg-black/40 px-3 py-2.5">
              <span className="block text-[10px] text-neutral-400">
                อัตราแพ็กเก็ต
              </span>
              <span className="font-mono-num text-sm font-bold text-purple-300">
                {wirelessStats.packetsPerSec} pkt/s
              </span>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-black/40 px-3 py-2.5">
              <span className="block text-[10px] text-neutral-400">
                ความหน่วงสัญญาณ (Ping)
              </span>
              <span className="font-mono-num text-sm font-bold text-amber-300">
                {wirelessStats.latencyMs !== null
                  ? `${wirelessStats.latencyMs} ms`
                  : isBleConnected
                  ? 'BLE สด'
                  : '-'}
              </span>
            </div>
          </div>

          {/* Latest Decoded ECU Telemetry Strip + Giorno Live Window Shortcut */}
          {onOpenGiornoMonitor && (
            <div className="rounded-xl border border-cyan-500/35 bg-[#040c12] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
                  <Gauge className="h-4 w-4 text-cyan-300 shrink-0" />
                  <span>หน้าต่างอ่านค่าสดไร้สาย (BWJ WIFI-BLE &amp; ตาราง AFR)</span>
                </div>
                <p className="text-[11px] text-neutral-400">
                  แสดงค่า RPM / TPS% แบบตัวเลขดิจิตอล BWJ WIFI-BLE พร้อมตาราง AFR สดแบบแอปขณะต่อ Bluetooth หรือ Wi-Fi
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onToggleSimulating && !kline.isConnected && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSimulating) {
                        onToggleSimulating();
                      }
                      onOpenGiornoMonitor();
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
                      isSimulating
                        ? 'border-amber-400 bg-amber-500 text-[#041016]'
                        : 'border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100'
                    }`}
                  >
                    <Radio className="h-4 w-4 shrink-0" />
                    <span>{isSimulating ? 'กำลังจำลอง (เปิดจอ)' : 'จำลองเชื่อมไร้สาย'}</span>
                  </button>
                )}
                {onOpenSyncQr && (
                  <button
                    type="button"
                    onClick={onOpenSyncQr}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-100 transition-colors whitespace-nowrap min-h-[38px]"
                  >
                    <QrCode className="h-4 w-4 shrink-0 text-emerald-300" />
                    <span>QR เชื่อมอีกจอ (แอดมิน)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenGiornoMonitor}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 px-3.5 py-2 text-xs font-bold text-[#041016] transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <Gauge className="h-4 w-4 shrink-0" />
                  <span>เรียวไทม์ไร้สาย</span>
                </button>
              </div>
            </div>
          )}

          {latestTel && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>ค่าข้อมูลเครื่องยนต์ล่าสุดที่ถอดรหัสได้</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs font-mono-num">
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">RPM</span>
                  <span className="font-bold text-white">{Math.round(latestTel.rpm)}</span>
                </div>
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">TPS</span>
                  <span className="font-bold text-white">{latestTel.tpsPct.toFixed(1)}%</span>
                </div>
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">AFR</span>
                  <span className="font-bold text-emerald-300">{latestTel.afr.toFixed(2)}</span>
                </div>
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">ECT</span>
                  <span className="font-bold text-amber-300">{latestTel.ectC.toFixed(0)}°C</span>
                </div>
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">BATT</span>
                  <span className="font-bold text-sky-300">{latestTel.batteryV.toFixed(1)}V</span>
                </div>
                <div className="rounded-lg bg-black/45 px-2.5 py-1.5">
                  <span className="block text-[10px] text-neutral-400">IGN</span>
                  <span className="font-bold text-purple-300">{latestTel.ignAdvanceDeg.toFixed(1)}°</span>
                </div>
              </div>
            </div>
          )}

          {/* Send Command Bar */}
          <form onSubmit={handleSendCommand} className="flex flex-col sm:flex-row gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-black/45 p-0.5 text-[11px] font-bold shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setSendAsHex(false)}
                className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                  !sendAsHex
                    ? 'bg-emerald-500 text-[#030805]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ข้อความ
              </button>
              <button
                type="button"
                onClick={() => setSendAsHex(true)}
                className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                  sendAsHex
                    ? 'bg-emerald-500 text-[#030805]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                HEX
              </button>
            </div>
            <input
              type="text"
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              disabled={!isWirelessConnected}
              placeholder={
                isWirelessConnected
                  ? sendAsHex
                    ? 'ส่งไบต์ HEX เช่น 72 05 00 F0 99'
                    : 'ส่งคำสั่ง เช่น ATZ หรือ PING'
                  : 'เชื่อมต่อ Bluetooth หรือ Wi-Fi ก่อนส่งข้อมูล'
              }
              className="flex-1 rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs font-mono-num text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!isWirelessConnected || !commandText.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500 px-4 py-2 text-xs font-bold text-[#030805] transition-colors shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>ส่ง</span>
            </button>
          </form>

          {/* Live Packet Receiver Monitor */}
          <div className="rounded-xl border border-white/10 bg-black/50 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-200">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                <span>หน้าต่างรับข้อมูลสด (Packet Monitor)</span>
                <span className="font-mono-num text-[11px] text-neutral-400">
                  ({recentPackets.length})
                </span>
              </div>
              {recentPackets.length > 0 && (
                <button
                  type="button"
                  onClick={clearWirelessPackets}
                  className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white transition-colors"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>ล้างรายการ</span>
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto divide-y divide-white/5 font-mono-num text-[11px]">
              {recentPackets.length === 0 ? (
                <div className="px-4 py-6 text-center text-neutral-500">
                  {isWirelessConnected
                    ? 'เชื่อมต่อแล้ว — กำลังรอรับข้อมูลจริงจากอุปกรณ์...'
                    : 'ยังไม่มีข้อมูลรับเข้า — เลือก Bluetooth หรือ Wi-Fi ด้านบนเพื่อเริ่มรับข้อมูล'}
                </div>
              ) : (
                recentPackets.map((pkt) => (
                  <div
                    key={pkt.id}
                    className="px-3.5 py-2 flex flex-col gap-0.5 hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            pkt.direction === 'RX'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {pkt.direction}
                        </span>
                        <span className="text-[10px] text-neutral-400">
                          {pkt.source === 'BLUETOOTH' ? 'BLE' : 'Wi-Fi'} · {pkt.byteLength} B
                        </span>
                      </div>
                      <span className="text-[10px] text-neutral-500">
                        {new Date(pkt.timestamp).toLocaleTimeString('th-TH', {
                          hour12: false,
                        })}
                      </span>
                    </div>
                    {pkt.textPreview && (
                      <div className="text-neutral-200 truncate">
                        {pkt.textPreview}
                      </div>
                    )}
                    <div className="text-[10px] text-neutral-500 truncate">
                      HEX: {pkt.hexPreview}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Printable Workshop Guide Sign Overlay */}
      {showGuideSign && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-6 print:static print:bg-white print:p-0"
          role="dialog"
          aria-modal="true"
          aria-label="ป้ายแนะนำวิธีเชื่อมต่อกล่อง BWJ-WIFI"
        >
          <div className="w-full max-w-2xl max-h-[94dvh] overflow-y-auto rounded-2xl border-2 border-emerald-400/60 bg-[#060f0b] text-white shadow-[0_28px_90px_rgba(0,0,0,0.95)] print:max-w-none print:max-h-none print:rounded-none print:border-2 print:border-neutral-900 print:bg-white print:text-neutral-900 print:shadow-none">
            {/* Poster Header */}
            <div className="flex items-start justify-between gap-3 border-b border-emerald-500/30 bg-emerald-950/50 px-5 py-4 sm:px-6 sm:py-5 print:border-neutral-300 print:bg-neutral-100">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300 print:text-emerald-800">
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>คู่มือเชื่อมต่อไร้สายหน้าร้าน</span>
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white print:text-neutral-900">
                  วิธีเชื่อมกล่อง {boardConfig.ssid}
                </h3>
                <p className="text-xs sm:text-sm text-emerald-100/80 print:text-neutral-600">
                  รองรับ iPhone (Safari) และ Android (Chrome) · สาย K-Line 10,400 bps
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideSign(false)}
                aria-label="ปิดป้ายแนะนำ"
                className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 p-2.5 text-neutral-300 hover:text-white transition-colors shrink-0 print:hidden"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Key Credentials Strip */}
            <div className="grid grid-cols-3 gap-2.5 px-5 pt-4 sm:px-6 print:gap-3">
              <div className="rounded-xl border border-emerald-400/35 bg-black/50 p-3 text-center print:border-neutral-400 print:bg-neutral-50">
                <span className="block text-[10px] sm:text-xs font-semibold text-neutral-400 print:text-neutral-600">
                  ชื่อ Wi-Fi
                </span>
                <strong className="block mt-0.5 font-mono-num text-sm sm:text-lg font-black text-emerald-300 print:text-neutral-900">
                  {boardConfig.ssid}
                </strong>
              </div>
              <div className="rounded-xl border border-emerald-400/35 bg-black/50 p-3 text-center print:border-neutral-400 print:bg-neutral-50">
                <span className="block text-[10px] sm:text-xs font-semibold text-neutral-400 print:text-neutral-600">
                  รหัสผ่าน
                </span>
                <strong className="block mt-0.5 font-mono-num text-sm sm:text-lg font-black text-white print:text-neutral-900">
                  {boardConfig.wifiPassword}
                </strong>
              </div>
              <div className="rounded-xl border border-emerald-400/35 bg-black/50 p-3 text-center print:border-neutral-400 print:bg-neutral-50">
                <span className="block text-[10px] sm:text-xs font-semibold text-neutral-400 print:text-neutral-600">
                  คีย์บอร์ด (Key)
                </span>
                <strong className="block mt-0.5 font-mono-num text-sm sm:text-lg font-black text-cyan-300 print:text-neutral-900">
                  {boardConfig.boardKey}
                </strong>
              </div>
            </div>

            {/* 4 Clear Steps */}
            <div className="px-5 py-4 sm:px-6 space-y-3">
              {[
                {
                  n: '1',
                  title: `เชื่อมต่อ Wi-Fi "${boardConfig.ssid}"`,
                  desc: `ใส่รหัส ${boardConfig.wifiPassword} หากมือถือขึ้นไม่มีอินเทอร์เน็ต ให้กด "ใช้ Wi-Fi ต่อ" (แนะนำปิดข้อมูลมือถือ 4G/5G ชั่วคราวหากเด้งหลุด)`,
                },
                {
                  n: '2',
                  title: 'กด “อนุญาต” (Allow) เมื่อขึ้นถามสิทธิ์บน iPhone',
                  desc: 'ครั้งแรกที่เปิดหน้าเว็บในเครื่อง iPhone จะเด้งถามสิทธิ์เครือข่ายภายใน (Local Network) ให้กด “อนุญาต / Allow” · หากเผลอกดไม่อนุญาต ให้ไปเปิดคืนที่ ตั้งค่า (Settings) → ความเป็นส่วนตัว → เครือข่ายภายใน → Safari',
                },
                {
                  n: '3',
                  title: `พิมพ์ ${localBoardUrl} ใน Safari / Chrome`,
                  desc: 'เปิดผ่าน Safari หรือ Chrome โดยตรง (ห้ามเปิดผ่านลิงก์ https:// เพราะ iPhone จะบล็อกการเชื่อมต่อ ws://)',
                },
                {
                  n: '4',
                  title: 'กดเชื่อมต่อ WS:81 แล้วทดสอบ PING / WAKE',
                  desc: `กดปุ่ม "เชื่อมต่อ WS:81" → กด "PING" เพื่อยืนยันบอร์ดตอบกลับ → กด "WAKE" ปลุกสาย K-Line (RX16 / TX17 / LED ขา 2 กะพริบ)`,
                },
              ].map((step) => (
                <div
                  key={step.n}
                  className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-black/40 p-3.5 print:border-neutral-300 print:bg-white"
                >
                  <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-emerald-500 text-[#03100a] font-black text-sm sm:text-base shrink-0 print:bg-neutral-900 print:text-white">
                    {step.n}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm sm:text-base font-bold text-white print:text-neutral-900">
                      {step.title}
                    </div>
                    <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed print:text-neutral-700">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}

              {/* Important Notice Strip */}
              <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 px-4 py-3 text-xs sm:text-sm text-amber-100 leading-relaxed print:border-neutral-700 print:bg-neutral-100 print:text-neutral-900">
                <strong className="text-amber-300 print:text-neutral-900">ข้อควรระวัง: </strong>
                iPhone Safari ไม่รองรับ Web Bluetooth และบล็อก ws:// บนหน้า https:// ให้เชื่อมต่อผ่าน <strong>Wi-Fi {localBoardUrl}</strong> เท่านั้น · ปิดแอปอื่นที่แย่งเชื่อม Wi-Fi บอร์ดอยู่ก่อนใช้งาน
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/40 px-5 py-3.5 sm:px-6 print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLocalUrl()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2.5 text-xs font-bold text-emerald-200 transition-colors min-h-[42px]"
                >
                  {copiedLocalUrl ? (
                    <>
                      <Check className="h-4 w-4 shrink-0" />
                      <span>คัดลอกลิงก์แล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" />
                      <span>คัดลอก {localBoardUrl}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-[#03100a] transition-colors min-h-[42px]"
                >
                  <Printer className="h-4 w-4 shrink-0" />
                  <span>พิมพ์ป้ายแนะนำ</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideSign(false)}
                className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-bold text-neutral-200 transition-colors min-h-[42px]"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
