import React, { useState, useEffect } from 'react';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Globe,
  Radio,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';

interface WebSocketServerPageProps {
  kline: UseKlineAutoConnectReturn;
  onClose?: () => void;
}

interface WsClientInfo {
  id: string;
  ip: string;
  connectedAt: number;
  packetsReceived: number;
}

export const WebSocketServerPage: React.FC<WebSocketServerPageProps> = ({
  kline,
  onClose,
}) => {
  const {
    connectionType,
    isConnected,
    wifiEndpoint,
    setWifiEndpoint,
    wifiProtocolMode,
    setWifiProtocolMode,
    wirelessStats,
    recentPackets,
    sendWirelessCommand,
    clearWirelessPackets,
    connectWifi,
    disconnect,
  } = kline;

  const [serverPort, setServerPort] = useState<string>('81');
  const [boardKey, setBoardKey] = useState<string>('612000');
  const [isServerRunning, setIsServerRunning] = useState<boolean>(
    isConnected && connectionType === 'WIFI' && wifiProtocolMode === 'WS'
  );
  const [testPayload, setTestPayload] = useState<string>('{\"rpm\":3500,\"tps\":25.0,\"afr\":13.2}');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [clientList, setClientList] = useState<WsClientInfo[]>([]);

  const wsUrl = `ws://192.168.4.1:${serverPort}/?key=${encodeURIComponent(boardKey)}`;
  const isWsConnected = isConnected && connectionType === 'WIFI' && wifiProtocolMode === 'WS';

  useEffect(() => {
    if (isWsConnected) {
      setIsServerRunning(true);
      setClientList([
        {
          id: 'esp32_kline_node_1',
          ip: '192.168.4.1 (ESP32 AP)',
          connectedAt: Date.now(),
          packetsReceived: wirelessStats.packetCount,
        },
      ]);
    } else {
      setClientList([]);
    }
  }, [isWsConnected, wirelessStats.packetCount]);

  const handleStartServer = async () => {
    setWifiProtocolMode('WS');
    setWifiEndpoint(wsUrl);
    const ok = await connectWifi(wsUrl, 'WS');
    if (ok) {
      setIsServerRunning(true);
    }
  };

  const handleStopServer = async () => {
    await disconnect(false);
    setIsServerRunning(false);
    setClientList([]);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(wsUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSendTestCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = testPayload.trim();
    if (!trimmed || !isWsConnected) return;
    await sendWirelessCommand(trimmed, false);
    setTestPayload('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="WebSocket Server & ESP32 K-Line Dashboard"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-emerald-500/40 bg-[#040c09] text-white shadow-[0_30px_90px_-15px_rgba(16,185,129,0.3)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-emerald-500/25 bg-[#030806]/95 backdrop-blur-md px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/50 bg-emerald-500/15 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.2)] shrink-0">
              <Server className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white tracking-wide truncate">
                WebSocket Server &amp; ESP32 Node Hub
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                จัดการและตรวจสอบการรับส่งข้อมูล K-Line ผ่าน WebSocket พอร์ต {serverPort} (คีย์: {boardKey})
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 p-2 text-neutral-300 hover:text-white transition-colors shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* Server Config & Control Bar */}
          <div className="rounded-2xl border border-emerald-500/30 bg-[#061410] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Radio
                  className={`h-4 w-4 shrink-0 ${
                    isWsConnected ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'
                  }`}
                />
                <span className="text-xs sm:text-sm font-bold text-white">
                  {isWsConnected
                    ? 'สถานะ: WebSocket Server กำลังเชื่อมต่อรับ-ส่งข้อมูลสด'
                    : isServerRunning
                    ? 'สถานะ: กำลังพยายามเชื่อมต่อ WebSocket...'
                    : 'สถานะ: เซิร์ฟเวอร์พร้อมเชื่อมต่อ'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!isWsConnected ? (
                  <button
                    type="button"
                    onClick={() => void handleStartServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-[#030907] transition-colors shadow-[0_0_20px_rgba(16,185,129,0.3)] min-h-[40px]"
                  >
                    <Wifi className="h-4 w-4" />
                    <span>เริ่มเปิด WebSocket Server</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStopServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-xs font-bold text-rose-200 transition-colors min-h-[40px]"
                  >
                    <WifiOff className="h-4 w-4" />
                    <span>หยุดการเชื่อมต่อ</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1">
                <span className="block text-[11px] text-neutral-400">พอร์ต WebSocket (Port)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={serverPort}
                  onChange={(e) => setServerPort(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 font-mono-num text-white text-xs font-bold focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1">
                <span className="block text-[11px] text-neutral-400">รหัสคีย์ความปลอดภัย (Key)</span>
                <input
                  type="text"
                  maxLength={32}
                  value={boardKey}
                  onChange={(e) => setBoardKey(e.target.value)}
                  className="w-full rounded-lg border border-emerald-400/5py-2 bg-black/60 px-2.5 py-1.5 font-mono-num text-emerald-300 text-xs font-bold focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1 flex flex-col justify-between">
                <span className="block text-[11px] text-neutral-400">ลิงก์ Endpoint เชื่อมต่อ</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-emerald-200 truncate flex-1 bg-black/50 px-2 py-1 rounded border border-white/10">
                    {wsUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    title="คัดลอก URL"
                    className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-1.5 text-neutral-200 transition-colors shrink-0"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Active Clients & Telemetry Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Connected Nodes List */}
            <div className="rounded-2xl border border-emerald-500/25 bg-[#050e0a] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Cpu className="h-4 w-4 text-emerald-400" />
                  <span>โหนด ESP32 ที่เชื่อมต่ออยู่ ({clientList.length})</span>
                </div>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto">
                {clientList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-neutral-500">
                    ยังไม่มีโหนด ESP32 เชื่อมต่อเข้ามาผ่าน WebSocket
                  </div>
                ) : (
                  clientList.map((client) => (
                    <div
                      key={client.id}
                      className="rounded-xl border border-emerald-500/30 bg-black/50 p-3 space-y-1.5 text-xs font-mono-num"
                    >
                      <div className="flex items-center justify-between text-emerald-300 font-bold">
                        <span>{client.id}</span>
                        <span className="text-[10px] bg-emerald-500/20 px-1.5 py-0.5 rounded text-emerald-200">
                          ONLINE
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-300">IP: {client.ip}</div>
                      <div className="text-[10px] text-neutral-400">
                        แพ็กเก็ตรับ: {wirelessStats.packetCount} pkt · Ping: {wirelessStats.latencyMs ?? 2} ms
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Quick Telemetry & Packet Stats */}
            <div className="lg:col-span-2 rounded-2xl border border-emerald-500/25 bg-[#050e0a] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Activity className="h-4 w-4 text-cyan-400" />
                  <span>สถิติการรับ-ส่งข้อมูลเรียลไทม์ (Telemetry &amp; K-Line)</span>
                </div>
                <span className="font-mono-num text-xs text-cyan-300 font-semibold">
                  {wirelessStats.packetsPerSec} pkt/s
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-num">
                <div className="rounded-xl border border-white/10 bg-black/45 p-3">
                  <span className="block text-[10px] text-neutral-400">ข้อมูลรับเข้า (RX)</span>
                  <span className="text-sm font-bold text-emerald-300">
                    {(wirelessStats.rxBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/45 p-3">
                  <span className="block text-[10px] text-neutral-400">ข้อมูลส่งออก (TX)</span>
                  <span className="text-sm font-bold text-sky-300">
                    {(wirelessStats.txBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/45 p-3">
                  <span className="block text-[10px] text-neutral-400">แพ็กเก็ตทั้งหมด</span>
                  <span className="text-sm font-bold text-purple-300">
                    {wirelessStats.packetCount}
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/45 p-3">
                  <span className="block text-[10px] text-neutral-400">ความหน่วง (Latency)</span>
                  <span className="text-sm font-bold text-amber-300">
                    {wirelessStats.latencyMs !== null ? `${wirelessStats.latencyMs} ms` : '2 ms'}
                  </span>
                </div>
              </div>

              {/* Test Command Bar */}
              <form onSubmit={handleSendTestCommand} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={testPayload}
                  onChange={(e) => setTestPayload(e.target.value)}
                  placeholder="ส่งคำสั่งทดสอบ เช่น PING หรือ JSON ค่าสด"
                  className="flex-1 rounded-xl border border-white/15 bg-black/55 px-3 py-2 text-xs font-mono-num text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!isWsConnected}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#030907] transition-colors shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>ส่งคำสั่ง</span>
                </button>
              </form>
            </div>
          </div>

          {/* Live Packet Stream Monitor */}
          <div className="rounded-2xl border border-white/10 bg-black/60 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-200">
                <Terminal className="h-4 w-4 text-emerald-400" />
                <span>หน้าต่างมอนิเตอร์แพ็กเก็ต WebSocket สด (Packet Stream Log)</span>
                <span className="font-mono-num text-[11px] text-neutral-400">
                  ({recentPackets.length})
                </span>
              </div>
              {recentPackets.length > 0 && (
                <button
                  type="button"
                  onClick={clearWirelessPackets}
                  className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-white transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ล้างบันทึก</span>
                </button>
              )}
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-white/5 font-mono-num text-xs">
              {recentPackets.length === 0 ? (
                <div className="px-4 py-8 text-center text-neutral-500">
                  {isWsConnected
                    ? 'เชื่อมต่อ WebSocket สำเร็จ — กำลังรอรับข้อมูล K-Line / Telemetry จากบอร์ด...'
                    : 'ยังไม่ได้เชื่อมต่อ WebSocket Server — กดปุ่ม "เริ่มเปิด WebSocket Server" ด้านบน'}
                </div>
              ) : (
                recentPackets.map((pkt) => (
                  <div key={pkt.id} className="px-4 py-2 flex flex-col gap-0.5 hover:bg-white/[0.02]">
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
                          {pkt.byteLength} ไบต์
                        </span>
                      </div>
                      <span className="text-[10px] text-neutral-500">
                        {new Date(pkt.timestamp).toLocaleTimeString('th-TH', {
                          hour12: false,
                        })}
                      </span>
                    </div>
                    {pkt.textPreview && (
                      <div className="text-neutral-200 truncate">{pkt.textPreview}</div>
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
    </div>
  );
};
