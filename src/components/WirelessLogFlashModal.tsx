import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Cpu,
  FileUp,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  HondaEcuFlasher,
  resolveAutoFlashParams,
} from '../lib/hondaEcuFlash';
import {
  ExtractedLogCommand,
  SavedWirelessLogRecord,
  deleteCustomWirelessLog,
  extractFlashPlanFromSavedLog,
  loadSavedWirelessLogs,
  saveCustomWirelessLog,
} from '../lib/savedLogCommandRunner';
import type { LatestReadEcuSnapshot } from './EcuStatusReadCard';
import { DefiDualGauges } from './DefiDualGauges';
import { LaserFlashProgressBar, LaserScanCardFrame } from './LaserFlashProgress';

export interface WirelessLogFlashModalProps {
  isOpen: boolean;
  onClose: () => void;
  kline: UseKlineAutoConnectReturn;
  activeEcuCode: string;
  latestReadEcu: LatestReadEcuSnapshot | null;
  batteryV?: number | null;
  isOwner?: boolean;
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
}

const WIFI_BRIDGE_PRESETS: Array<{
  label: string;
  url: string;
  mode: 'WS' | 'HTTP';
}> = [
  { label: 'ESP32 K-Line WS', url: 'ws://192.168.4.1:81', mode: 'WS' },
  { label: 'OBD-II Wi-Fi Bridge', url: 'ws://192.168.0.10:35000', mode: 'WS' },
  { label: 'ESP32 HTTP Bridge', url: 'http://192.168.4.1/kline', mode: 'HTTP' },
];

export const WirelessLogFlashModal: React.FC<WirelessLogFlashModalProps> = ({
  isOpen,
  onClose,
  kline,
  activeEcuCode,
  latestReadEcu,
  batteryV,
  isOwner = false,
  activeTuningBin = null,
  onBinFileLoaded,
}) => {
  const [heldBatteryV, setHeldBatteryV] = useState<number | null>(null);
  useEffect(() => {
    if (typeof batteryV === 'number' && Number.isFinite(batteryV) && batteryV > 0.5) {
      setHeldBatteryV(batteryV);
    } else if (!kline.isFlashing) {
      setHeldBatteryV(null);
    }
  }, [batteryV, kline.isFlashing]);
  const activeBatteryV =
    typeof batteryV === 'number' && Number.isFinite(batteryV) && batteryV > 0.5
      ? batteryV
      : heldBatteryV;

  const [savedLogs, setSavedLogs] = useState<SavedWirelessLogRecord[]>(
    loadSavedWirelessLogs
  );
  const [demoFlash, setDemoFlash] = useState<{
    active: boolean;
    percentage: number;
    writtenBlocks: number;
    totalBlocks: number;
    phase: 'pre-write' | 'writing';
    batteryV: number;
  }>({
    active: false,
    percentage: 0,
    writtenBlocks: 0,
    totalBlocks: 512,
    phase: 'pre-write',
    batteryV: 12.6,
  });

  useEffect(() => {
    if (!isOpen && demoFlash.active) {
      setDemoFlash((prev) => ({ ...prev, active: false }));
    }
  }, [isOpen, demoFlash.active]);

  useEffect(() => {
    if (!demoFlash.active) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 2200) {
        const volt = Number((12.6 + Math.sin(elapsed / 320) * 0.12).toFixed(2));
        setDemoFlash({
          active: true,
          percentage: 0,
          writtenBlocks: 0,
          totalBlocks: 512,
          phase: 'pre-write',
          batteryV: volt,
        });
        return;
      }
      const writeElapsed = elapsed - 2200;
      const writeDuration = 8000;
      if (writeElapsed < writeDuration) {
        const ratio = writeElapsed / writeDuration;
        const pct = Math.min(100, Math.round(ratio * 100));
        const blocks = Math.min(512, Math.round(ratio * 512));
        const volt = Number((12.52 + Math.sin(elapsed / 420) * 0.14).toFixed(2));
        setDemoFlash({
          active: true,
          percentage: pct,
          writtenBlocks: blocks,
          totalBlocks: 512,
          phase: 'writing',
          batteryV: volt,
        });
        return;
      }
      if (writeElapsed < writeDuration + 1200) {
        setDemoFlash({
          active: true,
          percentage: 100,
          writtenBlocks: 512,
          totalBlocks: 512,
          phase: 'writing',
          batteryV: 12.7,
        });
        return;
      }
      window.clearInterval(timer);
      setDemoFlash((prev) => ({ ...prev, active: false }));
    }, 100);
    return () => window.clearInterval(timer);
  }, [demoFlash.active]);
  const [selectedLogId, setSelectedLogId] = useState<string>(() => {
    const all = loadSavedWirelessLogs();
    return all[0]?.id ?? 'builtin_shin_ok';
  });

  const [wirelessChannel, setWirelessChannel] = useState<'BLUETOOTH' | 'WIFI'>(
    kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH'
  );
  const [localBinBytes, setLocalBinBytes] = useState<Uint8Array | null>(null);
  const [localBinName, setLocalBinName] = useState<string>('');
  const [forceRecovery, setForceRecovery] = useState<boolean>(false);

  const [showAddCustomLog, setShowAddCustomLog] = useState<boolean>(false);
  const [customLogName, setCustomLogName] = useState<string>('');
  const [customLogText, setCustomLogText] = useState<string>('');

  const [sendingCmdId, setSendingCmdId] = useState<string | null>(null);
  const [isTestingSequence, setIsTestingSequence] = useState<boolean>(false);
  const testAbortRef = useRef<boolean>(false);
  const [actionMessage, setActionMessage] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSavedLogs(loadSavedWirelessLogs());
    if (kline.connectionType === 'WIFI') {
      setWirelessChannel('WIFI');
    } else if (kline.connectionType === 'BLUETOOTH') {
      setWirelessChannel('BLUETOOTH');
    }
    setActionMessage(null);
  }, [isOpen, kline.connectionType]);

  const selectedLog = useMemo(
    () => savedLogs.find((item) => item.id === selectedLogId) ?? savedLogs[0] ?? null,
    [savedLogs, selectedLogId]
  );

  const commandPlan = useMemo(
    () => extractFlashPlanFromSavedLog(selectedLog?.rawText ?? ''),
    [selectedLog]
  );

  const effectiveBinBytes = localBinBytes ?? activeTuningBin?.binBytes ?? null;
  const effectiveBinName =
    (localBinBytes ? localBinName : activeTuningBin?.binFileName) || '';

  const binAnalysis = useMemo(() => {
    if (!effectiveBinBytes || effectiveBinBytes.length === 0) return null;
    const probe = new HondaEcuFlasher({
      isOpen: false,
      rx: new Uint8Array(0),
      write: async () => {},
      purge: async () => {},
      setBreak: async () => {},
      clearRx: () => {},
    });
    const det = probe.detectEcuType(effectiveBinBytes);
    const params = resolveAutoFlashParams(
      effectiveBinBytes,
      activeTuningBin?.checksumOffsetHex,
      activeEcuCode
    );
    const cs = kline.validateBinChecksum(
      effectiveBinBytes,
      params.checksumOffsetHex
    );
    const isShindengenBin = det.ecuType >= 3 || cs.isShindengen;
    return {
      sizeKb: Math.round(effectiveBinBytes.length / 1024),
      ecuType: det.ecuType,
      isShindengen: isShindengenBin,
      params,
      checksum: cs,
      brandMatchesLog:
        (commandPlan.brand === 'SHINDENGEN' && isShindengenBin) ||
        (commandPlan.brand === 'KEIHIN' && !isShindengenBin),
    };
  }, [
    effectiveBinBytes,
    activeTuningBin?.checksumOffsetHex,
    activeEcuCode,
    kline,
    commandPlan.brand,
  ]);

  const isWirelessConnected =
    kline.isConnected &&
    (kline.connectionType === 'BLUETOOTH' || kline.connectionType === 'WIFI');
  const isBleConnected = kline.isConnected && kline.connectionType === 'BLUETOOTH';
  const isWifiConnected = kline.isConnected && kline.connectionType === 'WIFI';

  if (!isOpen) return null;

  const handleUploadBin = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length === 0) return;
    setLocalBinBytes(bytes);
    setLocalBinName(file.name);
    setActionMessage({
      tone: 'ok',
      text: `โหลดไฟล์ ${file.name} (${Math.round(bytes.length / 1024)} KB) พร้อมตรวจสอบคำสั่งแล้ว`,
    });
    onBinFileLoaded?.({
      ecuCode: activeEcuCode,
      fileName: file.name,
      sizeBytes: bytes.length,
      bytes,
    });
    e.target.value = '';
  };

  const handleImportCurrentLogs = () => {
    if (kline.logs.length === 0) {
      setActionMessage({
        tone: 'warn',
        text: 'ยังไม่มี Log ล่าสุดในเครื่อง — สามารถวางข้อความ Log เองในช่องด้านล่างได้',
      });
      return;
    }
    setCustomLogText(kline.logs.map((entry) => entry.text).join('\n'));
    if (!customLogName.trim()) {
      setCustomLogName(`ล็อกอัดรถ ${new Date().toLocaleTimeString('th-TH', { hour12: false })}`);
    }
  };

  const handleSaveCustomLog = () => {
    const raw = customLogText.trim();
    if (!raw) {
      setActionMessage({ tone: 'warn', text: 'กรุณาวางข้อความ Log ที่มีคำสั่ง TX >> ก่อนบันทึก' });
      return;
    }
    const parsed = extractFlashPlanFromSavedLog(raw);
    if (parsed.commands.length === 0) {
      setActionMessage({
        tone: 'warn',
        text: 'ไม่พบบรรทัดคำสั่ง TX >> ใน Log นี้ — กรุณาใช้ Log ที่เปิด Debug: ON',
      });
      return;
    }
    const nextList = saveCustomWirelessLog({
      name: customLogName.trim() || `ล็อกที่บันทึก (${parsed.brand})`,
      brand: parsed.brand,
      description: `${parsed.commands.length} คำสั่ง TX · ${parsed.headerSequenceLabel}`,
      rawText: raw,
    });
    setSavedLogs(nextList);
    setSelectedLogId(nextList[0].id);
    setShowAddCustomLog(false);
    setCustomLogName('');
    setCustomLogText('');
    setActionMessage({
      tone: 'ok',
      text: `บันทึกล็อก "${nextList[0].name}" สำเร็จ (ดึงได้ ${parsed.commands.length} คำสั่ง TX)`,
    });
  };

  const handleDeleteSavedLog = (id: string) => {
    const nextList = deleteCustomWirelessLog(id);
    setSavedLogs(nextList);
    if (selectedLogId === id) {
      setSelectedLogId(nextList[0]?.id ?? '');
    }
  };

  const handleConnectWireless = async (channel: 'BLUETOOTH' | 'WIFI') => {
    setActionMessage(null);
    kline.setWirelessKlineBridgeMode(true);
    const ok =
      channel === 'BLUETOOTH'
        ? await kline.connectBluetooth()
        : await kline.connectWifi();
    if (ok) {
      kline.setWirelessKlineBridgeMode(true);
      setActionMessage({
        tone: 'ok',
        text: `เชื่อมต่อ${channel === 'BLUETOOTH' ? ' Bluetooth BLE ' : ' Wi-Fi Bridge '}สำเร็จ และเปิดโหมดสะพาน K-Line อัตโนมัติแล้ว`,
      });
    }
  };

  const handleSendSingleCommand = async (cmd: ExtractedLogCommand) => {
    if (!isWirelessConnected) {
      setActionMessage({
        tone: 'warn',
        text: 'กรุณาเชื่อมต่อ Bluetooth หรือ Wi-Fi ก่อนส่งคำสั่งไร้สาย',
      });
      return;
    }
    kline.setWirelessKlineBridgeMode(true);
    setSendingCmdId(cmd.id);
    setActionMessage(null);
    try {
      const ok = await kline.sendWirelessCommand(cmd.txHex, true);
      if (ok) {
        kline.appendLog('info', `[ไร้สาย] ส่งคำสั่งจากล็อก (${cmd.phaseLabel}): ${cmd.txHex}`);
        setActionMessage({
          tone: 'ok',
          text: `ส่งเฟรม ${cmd.txHex} ผ่านไร้สายแล้ว — ดูผลตอบกลับในหน้าต่างรับข้อมูลด้านล่าง`,
        });
      }
    } finally {
      setSendingCmdId(null);
    }
  };

  const handleTestEnterSequenceFromLog = async () => {
    if (!isWirelessConnected) {
      setActionMessage({
        tone: 'warn',
        text: 'กรุณาเชื่อมต่อ Bluetooth หรือ Wi-Fi ก่อนทดสอบส่งคำสั่ง',
      });
      return;
    }
    const enterCmds = commandPlan.commands.filter((c) => c.phase === 'ENTER');
    if (enterCmds.length === 0) {
      setActionMessage({
        tone: 'warn',
        text: 'ไม่พบคำสั่งเข้าโหมดเขียน (ENTER) ในล็อกที่เลือก',
      });
      return;
    }
    kline.setWirelessKlineBridgeMode(true);
    testAbortRef.current = false;
    setIsTestingSequence(true);
    setActionMessage(null);
    try {
      for (const cmd of enterCmds) {
        if (testAbortRef.current) break;
        setSendingCmdId(cmd.id);
        await kline.sendWirelessCommand(cmd.txHex, true);
        kline.appendLog('info', `[ไร้สาย · ล็อก] TX >> ${cmd.txHex} (${cmd.phaseLabel})`);
        await new Promise((r) => setTimeout(r, 120));
      }
      setActionMessage({
        tone: 'ok',
        text: `ส่งชุดคำสั่งปลุก/เข้าโหมด (${enterCmds.length} เฟรม) ตามล็อกเรียบร้อย — ตรวจสอบ RX ในตารางด้านล่าง`,
      });
    } finally {
      setSendingCmdId(null);
      setIsTestingSequence(false);
    }
  };

  const handleStartWirelessFlash = async () => {
    if (!isWirelessConnected) {
      setActionMessage({
        tone: 'warn',
        text: 'กรุณาเชื่อมต่อ Bluetooth (BLE) หรือ Wi-Fi K-Line Bridge ก่อนเริ่มอัดไฟล์ไร้สาย',
      });
      return;
    }
    if (!effectiveBinBytes || effectiveBinBytes.length === 0) {
      setActionMessage({
        tone: 'warn',
        text: 'กรุณาเลือกไฟล์ .BIN ก่อนกดอัดไฟล์ไร้สาย',
      });
      return;
    }

    kline.setWirelessKlineBridgeMode(true);
    kline.setPreferredManufacturer(commandPlan.brand);
    kline.setHeaderMode('auto');

    const startOffsetHex =
      binAnalysis?.params.startOffsetHex || commandPlan.startOffsetHexHint;
    const checksumOffsetHex =
      binAnalysis?.params.checksumOffsetHex ||
      activeTuningBin?.checksumOffsetHex ||
      'auto';

    kline.appendLog(
      'info',
      `[อัดไฟล์ไร้สาย] ใช้ต้นแบบคำสั่งจากล็อก "${selectedLog?.name ?? commandPlan.brand}" (${commandPlan.headerSequenceLabel}) · Start ${startOffsetHex} · ${
        commandPlan.skipBlankBlocks ? 'ข้ามบล็อกว่าง' : 'อัดเต็มทุกบล็อก'
      }`
    );

    const ok = await kline.startFlash(effectiveBinBytes, {
      startOffsetHex,
      checksumOffsetHex,
      forceRecovery,
      fixChecksum: true,
      skipBlankBlocks: commandPlan.skipBlankBlocks,
      debug: true,
      binFileName: effectiveBinName || 'wireless_flash.bin',
    });

    if (ok) {
      setActionMessage({
        tone: 'ok',
        text: 'อัดไฟล์ไร้สายด้วยชุดคำสั่งจากล็อกสำเร็จ! กรุณาปิด-เปิดสวิตช์กุญแจรถ',
      });
    } else {
      setActionMessage({
        tone: 'err',
        text: `อัดไฟล์ไร้สายไม่สำเร็จ${kline.lastError ? `: ${kline.lastError}` : ''} — ตรวจสัญญาณ/แบตเตอรี่ แล้วลองใหม่หรือเปิด Recovery`,
      });
    }
  };

  const recentLogsTail = kline.logs.slice(-6);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wireless-log-flash-title"
    >
      <div className="w-full max-w-4xl max-h-[93dvh] overflow-y-auto rounded-2xl border border-emerald-500/35 bg-[#070c09] text-white shadow-[0_24px_80px_-10px_rgba(0,0,0,0.95)]">
        {/* Sticky Top Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-emerald-500/20 bg-[#050907]/95 backdrop-blur-md px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 shrink-0">
              <Radio className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="wireless-log-flash-title"
                className="font-display text-sm sm:text-base font-bold text-white truncate"
              >
                อัดไฟล์ไร้สายด้วยคำสั่งจากล็อกที่บันทึกไว้
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-400">
                <span className={isWirelessConnected ? 'text-emerald-300 font-semibold' : ''}>
                  {isBleConnected
                    ? `Bluetooth: ${kline.deviceLabel}`
                    : isWifiConnected
                    ? `Wi-Fi: ${kline.deviceLabel}`
                    : 'ยังไม่เชื่อมต่อไร้สาย'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  ล็อก: {selectedLog?.name || '-'} ({commandPlan.headerSequenceLabel})
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างอัดไฟล์ไร้สาย"
            className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-2 text-neutral-300 hover:text-white transition-colors shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 text-xs">
          {actionMessage && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 ${
                actionMessage.tone === 'ok'
                  ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-100'
                  : actionMessage.tone === 'warn'
                  ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                  : 'border-red-500/45 bg-red-950/35 text-red-100'
              }`}
            >
              {actionMessage.tone === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{actionMessage.text}</span>
            </div>
          )}

          {/* SECTION 1: Wireless Channel Connection */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  1. เชื่อมต่อช่องทางไร้สาย (Bluetooth BLE / Wi-Fi Bridge)
                </h3>
                <p className="text-[11px] text-neutral-400">
                  เชื่อมต่อบอร์ด ESP32 K-Line / BLE UART / Wi-Fi WebSocket Bridge เพื่อส่งคำสั่งชุดเดียวกับล็อกออกไปยังกล่อง ECU
                </p>
              </div>

              <div className="inline-flex rounded-xl border border-white/10 bg-[#040906] p-1 gap-1 self-start shrink-0">
                <button
                  type="button"
                  onClick={() => setWirelessChannel('BLUETOOTH')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                    wirelessChannel === 'BLUETOOTH'
                      ? 'bg-sky-500 text-[#031018]'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  <Bluetooth className="h-3.5 w-3.5 shrink-0" />
                  <span>Bluetooth BLE</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWirelessChannel('WIFI')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                    wirelessChannel === 'WIFI'
                      ? 'bg-emerald-500 text-[#030a06]'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  <Wifi className="h-3.5 w-3.5 shrink-0" />
                  <span>Wi-Fi Bridge</span>
                </button>
              </div>
            </div>

            {wirelessChannel === 'BLUETOOTH' ? (
              <div className="rounded-xl border border-sky-500/25 bg-[#06111a]/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-white">
                    {isBleConnected
                      ? `เชื่อมต่อ Bluetooth แล้ว: ${kline.deviceLabel}`
                      : 'พร้อมสแกนบอร์ด ESP32 BLE / HM-10 / อะแดปเตอร์ไร้สาย'}
                  </div>
                  <div className="text-[11px] text-neutral-400 font-mono-num tabular-nums">
                    RX {kline.wirelessStats.rxBytes} B · TX {kline.wirelessStats.txBytes} B ·{' '}
                    {kline.wirelessStats.bluetoothSupported ? 'Web Bluetooth พร้อม' : 'เบราว์เซอร์นี้ไม่รองรับ BLE'}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isBleConnected ? (
                    <button
                      type="button"
                      disabled={!kline.wirelessStats.bluetoothSupported || kline.isAutoScanning}
                      onClick={() => void handleConnectWireless('BLUETOOTH')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-neutral-800 disabled:text-neutral-500 px-4 py-2 text-xs font-bold text-[#031018] transition-colors min-h-[40px] whitespace-nowrap"
                    >
                      {kline.isAutoScanning ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Bluetooth className="h-4 w-4" />
                      )}
                      <span>{kline.isAutoScanning ? 'กำลังเชื่อมต่อ...' : 'สแกนเชื่อม Bluetooth'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void kline.disconnect(false)}
                      className="inline-flex items-center justify-center rounded-xl border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 px-3.5 py-2 text-xs font-bold text-red-200 min-h-[40px] whitespace-nowrap"
                    >
                      ตัดการเชื่อมต่อ
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/25 bg-[#06140d]/70 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={kline.wifiEndpoint}
                    onChange={(e) => kline.setWifiEndpoint(e.target.value)}
                    placeholder="ws://192.168.4.1:81"
                    className="flex-1 rounded-xl border border-emerald-500/30 bg-black/50 px-3.5 py-2 font-mono-num text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
                  />
                  {!isWifiConnected ? (
                    <button
                      type="button"
                      disabled={kline.isAutoScanning}
                      onClick={() => void handleConnectWireless('WIFI')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 px-4 py-2 text-xs font-bold text-[#030805] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
                    >
                      {kline.isAutoScanning ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Wifi className="h-4 w-4" />
                      )}
                      <span>{kline.isAutoScanning ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ Wi-Fi'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void kline.disconnect(false)}
                      className="inline-flex items-center justify-center rounded-xl border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 px-3.5 py-2 text-xs font-bold text-red-200 min-h-[40px] whitespace-nowrap shrink-0"
                    >
                      ตัด Wi-Fi
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-neutral-400 mr-1">ค่าด่วน:</span>
                  {WIFI_BRIDGE_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        kline.setWifiEndpoint(preset.url);
                        kline.setWifiProtocolMode(preset.mode);
                      }}
                      className="rounded-lg border border-white/10 bg-black/40 hover:border-emerald-400/50 px-2.5 py-1 text-[11px] font-medium text-neutral-200 transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* SECTION 2: Saved Log Selection & Add Custom Log */}
          <section className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  2. เลือกล็อกที่บันทึกไว้เพื่อใช้ชุดคำสั่งอัดไฟล์
                </h3>
                <p className="text-[11px] text-neutral-400">
                  ดึงหัวโปรโตคอล, คำสั่งเปิดโหมด, Seed-Key, ลบแฟลช, จำนวนบล็อก และปิดงานจากล็อกจริงที่บันทึกไว้
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAddCustomLog((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3 py-1.5 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap min-h-[38px]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>{showAddCustomLog ? 'ปิดช่องวางล็อก' : 'บันทึกล็อกใหม่เพิ่ม'}</span>
              </button>
            </div>

            {showAddCustomLog && (
              <div className="rounded-xl border border-emerald-500/30 bg-[#040906] p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={customLogName}
                    onChange={(e) => setCustomLogName(e.target.value)}
                    placeholder="ตั้งชื่อล็อก เช่น ล็อกอัด Lead 125 256KB..."
                    className="flex-1 rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[38px]"
                  />
                  <button
                    type="button"
                    onClick={handleImportCurrentLogs}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-semibold text-neutral-200 whitespace-nowrap min-h-[38px]"
                  >
                    <span>ดึงจาก Log เครื่อง ({kline.logs.length})</span>
                  </button>
                </div>
                <textarea
                  value={customLogText}
                  onChange={(e) => setCustomLogText(e.target.value)}
                  rows={5}
                  spellCheck={false}
                  placeholder="วางข้อความ Log ที่มี [DEBUG] TX >> ... และ RX << ..."
                  className="w-full rounded-lg border border-white/15 bg-black/60 p-2.5 font-mono-num text-[11px] text-emerald-100 placeholder:text-neutral-600 focus:border-emerald-400 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleSaveCustomLog}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-[#04110A] whitespace-nowrap min-h-[38px]"
                  >
                    <Save className="h-3.5 w-3.5 shrink-0" />
                    <span>บันทึกล็อกนี้</span>
                  </button>
                </div>
              </div>
            )}

            {/* Saved Logs Selector Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {savedLogs.map((logItem) => {
                const active = logItem.id === selectedLog?.id;
                return (
                  <div
                    key={logItem.id}
                    className={`rounded-xl border p-3 transition-colors flex flex-col justify-between gap-2 ${
                      active
                        ? 'border-emerald-400/75 bg-emerald-950/35'
                        : 'border-white/10 bg-[#040906]/90 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedLogId(logItem.id)}
                      className="text-left space-y-1 w-full"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">
                          {logItem.name}
                        </span>
                        <span
                          className={`text-[10px] font-mono-num shrink-0 ${
                            logItem.brand === 'SHINDENGEN'
                              ? 'text-amber-300'
                              : 'text-sky-300'
                          }`}
                        >
                          {logItem.brand}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 line-clamp-2 leading-snug">
                        {logItem.description}
                      </p>
                    </button>
                    {!logItem.isBuiltin && (
                      <div className="flex justify-end border-t border-white/5 pt-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedLog(logItem.id)}
                          className="inline-flex items-center gap-1 text-[10px] text-neutral-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>ลบล็อก</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Extracted Command Plan Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num tabular-nums">
              <div className="rounded-xl border border-white/10 bg-[#040906] px-3 py-2">
                <span className="block font-sans text-[10px] text-neutral-400">
                  โปรโตคอลจากล็อก
                </span>
                <span className="text-xs font-bold text-emerald-300">
                  {commandPlan.brand} ({commandPlan.headerSequenceLabel})
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#040906] px-3 py-2">
                <span className="block font-sans text-[10px] text-neutral-400">
                  Start Offset / รอ Seed
                </span>
                <span className="text-xs font-bold text-white">
                  {commandPlan.startOffsetHexHint} · {commandPlan.preWaitSeconds}s
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#040906] px-3 py-2">
                <span className="block font-sans text-[10px] text-neutral-400">
                  จำนวนบล็อก &amp; โหมดเขียน
                </span>
                <span className="text-xs font-bold text-amber-300">
                  {commandPlan.expectedBlocks
                    ? `${commandPlan.expectedBlocks.toLocaleString()} บล็อก`
                    : commandPlan.romSizeKbHint
                    ? `${commandPlan.romSizeKbHint} KB`
                    : 'อัตโนมัติ'}{' '}
                  · {commandPlan.skipBlankBlocks ? 'ข้าม 0xFF' : 'เต็มทุกบล็อก'}
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#040906] px-3 py-2">
                <span className="block font-sans text-[10px] text-neutral-400">
                  ชุดคำสั่งในล็อก
                </span>
                <span className="text-xs font-bold text-white">
                  {commandPlan.commands.length} เฟรม TX
                </span>
              </div>
            </div>
          </section>

          {/* SECTION 3: Target .BIN Selection & Validation */}
          <section className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  3. ไฟล์ .BIN ที่ต้องการอัดแบบไร้สาย
                </h3>
                <p className="text-[11px] text-neutral-400">
                  ใช้ไฟล์ .BIN ที่เลือกไว้ในเครื่อง หรืออัปโหลดไฟล์ .BIN ใหม่จากหน้าต่างนี้ได้ทันที
                </p>
              </div>

              <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-200 transition-colors cursor-pointer whitespace-nowrap min-h-[40px] self-start">
                <FileUp className="h-4 w-4 shrink-0" />
                <span>{effectiveBinBytes ? 'เปลี่ยนไฟล์ .BIN' : 'เลือกไฟล์ .BIN'}</span>
                <input
                  type="file"
                  accept=".bin,.rom"
                  onChange={(e) => void handleUploadBin(e)}
                  className="sr-only"
                />
              </label>
            </div>

            {effectiveBinBytes && binAnalysis ? (
              <div className="rounded-xl border border-emerald-500/25 bg-[#040906] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="font-mono-num font-bold text-white truncate">
                      {effectiveBinName || 'selected_tune.bin'}
                    </span>
                  </div>
                  <div className="font-mono-num tabular-nums text-[11px] text-neutral-300">
                    {binAnalysis.sizeKb} KB ({effectiveBinBytes.length.toLocaleString()} bytes) ·{' '}
                    {binAnalysis.isShindengen ? 'SHINDENGEN' : 'KEIHIN'} · Start{' '}
                    {binAnalysis.params.startOffsetHex} · {binAnalysis.checksum.message}
                  </div>
                  {!binAnalysis.brandMatchesLog && (
                    <div className="text-[11px] text-amber-300 font-semibold">
                      คำเตือน: ไฟล์ .BIN นี้เป็นตระกูล{' '}
                      {binAnalysis.isShindengen ? 'SHINDENGEN' : 'KEIHIN'} แต่ล็อกที่เลือกเป็นค่าย{' '}
                      {commandPlan.brand} — แนะนำให้เลือกล็อกหรือไฟล์ให้ตรงค่ายกัน
                    </div>
                  )}
                </div>

                {latestReadEcu && (
                  <div className="font-mono-num text-[11px] text-neutral-400 shrink-0 text-left sm:text-right">
                    <div>รหัสกล่องล่าสุด: {latestReadEcu.partCodeHint || latestReadEcu.ecmId}</div>
                    <div>ECM ID: {latestReadEcu.ecmId}</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-emerald-500/25 bg-[#040906]/70 px-4 py-4 text-center text-neutral-400">
                ยังไม่ได้เลือกไฟล์ .BIN — กดปุ่ม &quot;เลือกไฟล์ .BIN&quot; ด้านขวาบน หรือเลือกจากคลังก่อนเริ่มอัดไฟล์ไร้สาย
              </div>
            )}
          </section>

          {/* SECTION 4: Extracted Command Sequence Table */}
          <section className="border-t border-white/10 pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  4. รายการคำสั่ง HEX จากล็อก ({commandPlan.commands.length} คำสั่ง)
                </h3>
                <p className="text-[11px] text-neutral-400">
                  กดส่งทดสอบทีละเฟรม หรือกด &quot;ทดสอบชุดปลุก 0x7B/0x7D&quot; ก่อนสั่งอัดไฟล์เต็มระบบไร้สายได้
                </p>
              </div>

              <button
                type="button"
                disabled={!isWirelessConnected || isTestingSequence || kline.isFlashing}
                onClick={() => void handleTestEnterSequenceFromLog()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-45 px-3 py-2 text-xs font-bold text-sky-200 transition-colors whitespace-nowrap min-h-[38px]"
              >
                {isTestingSequence ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                ) : (
                  <Send className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>ทดสอบส่งชุดเข้าโหมดจากล็อก</span>
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#030705] overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-[#050b08] border-b border-white/10 text-neutral-400">
                  <tr>
                    <th className="py-2 px-3 font-semibold">#</th>
                    <th className="py-2 px-3 font-semibold">ขั้นตอนจากล็อก</th>
                    <th className="py-2 px-3 font-semibold">คำสั่งส่ง TX &gt;&gt;</th>
                    <th className="py-2 px-3 font-semibold">คำตอบคาดหวัง RX &lt;&lt;</th>
                    <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">ส่งเดี่ยว</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] font-mono-num tabular-nums">
                  {commandPlan.commands.map((cmd) => (
                    <tr key={cmd.id} className="hover:bg-white/[0.02]">
                      <td className="py-2 px-3 text-neutral-500">{cmd.index}</td>
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-white whitespace-nowrap">
                          {cmd.phaseLabel}
                        </div>
                        <div className="text-[10px] text-neutral-400">{cmd.note}</div>
                      </td>
                      <td className="py-2 px-3 text-emerald-300 whitespace-nowrap">
                        {cmd.txHex}
                      </td>
                      <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">
                        {cmd.expectedRxHex || '-'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          disabled={
                            !isWirelessConnected ||
                            sendingCmdId === cmd.id ||
                            kline.isFlashing
                          }
                          onClick={() => void handleSendSingleCommand(cmd)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:border-emerald-400/50 hover:text-emerald-200 disabled:opacity-40 px-2.5 py-1 font-sans text-[11px] font-semibold text-neutral-200 whitespace-nowrap min-h-[30px]"
                        >
                          <Send className="h-3 w-3 shrink-0" />
                          <span>{sendingCmdId === cmd.id ? 'ส่ง...' : 'ส่ง'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 5: Live Wireless Flash Progress & Logs */}
          {(kline.isFlashing || demoFlash.active || kline.progress || recentLogsTail.length > 0 || kline.recentPackets.length > 0) && (
            <section className="border-t border-white/10 pt-4 space-y-3">
              {((kline.isFlashing && kline.progress) || demoFlash.active) && (() => {
                const isDemoRun = !kline.isFlashing && demoFlash.active;
                const activePhase = isDemoRun
                  ? demoFlash.phase
                  : kline.progress?.phase ?? 'writing';
                const activePct = isDemoRun
                  ? demoFlash.percentage
                  : kline.progress?.percentage ?? 0;
                const activeWritten = isDemoRun
                  ? demoFlash.writtenBlocks
                  : kline.progress?.writtenBlocks ?? 0;
                const activeTotal = isDemoRun
                  ? demoFlash.totalBlocks
                  : kline.progress?.totalBlocks ?? 0;
                const shownBattery = isDemoRun ? demoFlash.batteryV : activeBatteryV;

                return (
                  <LaserScanCardFrame
                    active={true}
                    fast={activePhase === 'pre-write'}
                    roundedClassName="rounded-xl"
                    innerRoundedClassName="rounded-[10px]"
                    innerClassName="bg-[#06040f] p-3.5 sm:p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-cyan-200">
                        {isDemoRun
                          ? `ทดลองอัดไฟล์ไร้สาย (จำลอง) · ${activePhase}`
                          : `กำลังอัดไฟล์ไร้สาย (${kline.connectionType}) · ${activePhase}`}
                      </span>
                      <span className="font-mono-num tabular-nums font-bold text-white">
                        {activeWritten}/{activeTotal} บล็อก ·{' '}
                        <span className="text-cyan-300">{Math.round(activePct)}%</span>
                      </span>
                    </div>
                    <DefiDualGauges
                      batteryV={shownBattery}
                      percentage={activePct}
                      isPreWrite={activePhase === 'pre-write'}
                      size="sm"
                    />
                    <LaserFlashProgressBar
                      percentage={activePct}
                      isPreWrite={activePhase === 'pre-write'}
                      size="sm"
                      className="py-1"
                    />
                  </LaserScanCardFrame>
                );
              })()}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-[#030705] p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-300">
                    <Activity className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>แพ็กเก็ตไร้สายสด ({kline.recentPackets.length})</span>
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1 font-mono-num text-[10px]">
                    {kline.recentPackets.length === 0 ? (
                      <p className="text-neutral-500">ยังไม่มีแพ็กเก็ตส่ง-รับไร้สาย</p>
                    ) : (
                      kline.recentPackets.slice(0, 8).map((pkt) => (
                        <div key={pkt.id} className="truncate text-neutral-300">
                          <span
                            className={
                              pkt.direction === 'RX' ? 'text-emerald-300' : 'text-sky-300'
                            }
                          >
                            {pkt.direction}
                          </span>{' '}
                          ({pkt.byteLength}B): {pkt.hexPreview}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#030705] p-3 space-y-1.5">
                  <div className="text-[11px] font-bold text-neutral-300">
                    บันทึกระบบล่าสุด
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1 font-mono-num text-[10px]">
                    {recentLogsTail.length === 0 ? (
                      <p className="text-neutral-500">รอเริ่มงาน...</p>
                    ) : (
                      recentLogsTail.map((entry, idx) => (
                        <div
                          key={idx}
                          className={`truncate ${
                            entry.type === 'error'
                              ? 'text-red-300'
                              : entry.type === 'ok'
                              ? 'text-emerald-300'
                              : 'text-neutral-300'
                          }`}
                        >
                          {entry.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Sticky Footer CTA Bar */}
        <div className="sticky bottom-0 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-emerald-500/20 bg-[#050907]/95 backdrop-blur-md px-4 sm:px-6 py-3.5">
          <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={forceRecovery}
              onChange={(e) => setForceRecovery(e.target.checked)}
              className="h-4 w-4 accent-amber-400 rounded"
            />
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>โหมดกู้กล่อง (Recovery Mode)</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-semibold text-neutral-200 transition-colors min-h-[42px] whitespace-nowrap"
            >
              ปิดหน้าต่าง
            </button>

            {!kline.isFlashing && isOwner && (
              <button
                type="button"
                onClick={() =>
                  setDemoFlash((prev) => ({
                    ...prev,
                    active: !prev.active,
                    percentage: 0,
                    writtenBlocks: 0,
                    phase: 'pre-write',
                    batteryV: 12.6,
                  }))
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/50 bg-violet-500/15 hover:bg-violet-500/25 px-3.5 py-2 text-xs font-bold text-violet-100 transition-colors min-h-[42px] whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 shrink-0" />
                <span>{demoFlash.active ? 'หยุดทดลองอัด' : 'ทดลองอัดดูเข็ม'}</span>
              </button>
            )}

            {kline.isFlashing ? (
              <button
                type="button"
                onClick={kline.abortFlash}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 px-5 py-2 text-xs font-bold text-white transition-colors min-h-[42px] whitespace-nowrap"
              >
                <Square className="h-4 w-4 shrink-0" />
                <span>ยกเลิกอัดไฟล์</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isWirelessConnected || !effectiveBinBytes}
                onClick={() => void handleStartWirelessFlash()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2 text-xs font-bold transition-colors min-h-[42px] whitespace-nowrap ${
                  isWirelessConnected && effectiveBinBytes
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-[#030a06]'
                    : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                }`}
              >
                <Play className="h-4 w-4 shrink-0 fill-current" />
                <span>เริ่มอัดไฟล์ไร้สายตามคำสั่งล็อก</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
