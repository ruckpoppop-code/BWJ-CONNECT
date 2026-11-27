import React, { useState } from 'react';
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  Cpu,
  FileUp,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Usb,
  Zap,
} from 'lucide-react';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import { HondaEcuFlasher } from '../lib/hondaEcuFlash';
import { isWebSerialSupported, isWebUsbSupported } from '../lib/klineTransport';

interface HondaFlashPanelProps {
  kline: UseKlineAutoConnectReturn;
  activeEcuCode: string;
  onBinFileLoaded?: (info: {
    ecuCode: string;
    fileName: string;
    sizeBytes: number;
  }) => void;
}

interface FlashPanelBinEntry {
  binBytes: Uint8Array;
  binFileName: string;
  binModelLabel: string;
  detectedEcuType: number;
  startOffsetHex: string;
  checksumOffsetHex: string;
}

const ECU_TYPE_LABELS: Record<number, string> = {
  0: 'Keihin (Auto 128/64B)',
  1: 'Keihin 56KB/32KB (64B)',
  2: 'Keihin 256KB (128B)',
  3: 'Shindengen SV850 / 128B',
  4: 'Shindengen SH850 (0x10000)',
  5: 'Shindengen SH850 (0xA000)',
};

export const HondaFlashPanel: React.FC<HondaFlashPanelProps> = ({
  kline,
  activeEcuCode,
  onBinFileLoaded,
}) => {
  const {
    autoConnectEnabled,
    setAutoConnectEnabled,
    isConnected,
    isAutoScanning,
    isBusyReading,
    isFlashing,
    deviceLabel,
    ecmInfo,
    progress,
    logs,
    appendLog,
    connectInteractive,
    reReadEcmInfo,
    disconnect,
    startFlash,
    abortFlash,
  } = kline;

  const [binsByModel, setBinsByModel] = useState<
    Record<string, FlashPanelBinEntry>
  >({});
  const [confirmFlashOpen, setConfirmFlashOpen] = useState(false);

  const activeBin = binsByModel[activeEcuCode] ?? null;
  const binBytes = activeBin?.binBytes ?? null;
  const binFileName = activeBin?.binFileName ?? '';
  const binModelLabel = activeBin?.binModelLabel ?? '';
  const detectedEcuType = activeBin?.detectedEcuType ?? 0;
  const startOffsetHex = activeBin?.startOffsetHex ?? 'auto';
  const checksumOffsetHex = activeBin?.checksumOffsetHex ?? 'auto';

  const setStartOffsetHex = (val: string) => {
    setBinsByModel((prev) =>
      prev[activeEcuCode]
        ? { ...prev, [activeEcuCode]: { ...prev[activeEcuCode], startOffsetHex: val } }
        : prev
    );
  };

  const setChecksumOffsetHex = (val: string) => {
    setBinsByModel((prev) =>
      prev[activeEcuCode]
        ? { ...prev, [activeEcuCode]: { ...prev[activeEcuCode], checksumOffsetHex: val } }
        : prev
    );
  };

  // Step 2: Load .BIN file for this model
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    setConfirmFlashOpen(false);

    const probeFlasher = new HondaEcuFlasher({
      isOpen: false,
      rx: new Uint8Array(0),
      write: async () => {},
      purge: async () => {},
      setBreak: async () => {},
      clearRx: () => {},
    });

    const det = probeFlasher.detectEcuType(bytes);
    const offsets = probeFlasher.getAutoOffsets(bytes);
    const modelStr = probeFlasher.readBinModelLabel(bytes);

    setBinsByModel((prev) => ({
      ...prev,
      [activeEcuCode]: {
        binBytes: bytes,
        binFileName: file.name,
        binModelLabel: modelStr || 'ไม่พบข้อความรุ่นในหัวไฟล์',
        detectedEcuType: det.ecuType,
        startOffsetHex: offsets.startOffset,
        checksumOffsetHex: offsets.checksumOffset,
      },
    }));
    onBinFileLoaded?.({
      ecuCode: activeEcuCode,
      fileName: file.name,
      sizeBytes: bytes.length,
    });
    appendLog(
      'info',
      `[${activeEcuCode}] โหลดไฟล์: ${file.name} (${bytes.length.toLocaleString()} bytes · ${
        ECU_TYPE_LABELS[det.ecuType] || 'Keihin'
      })`
    );
    e.target.value = '';
  };

  // Step 3: Start Flash
  const handleStartFlashConfirmed = async () => {
    if (!isConnected || !binBytes) return;
    setConfirmFlashOpen(false);
    await startFlash(binBytes, {
      startOffsetHex,
      checksumOffsetHex,
    });
  };

  const serialOk = isWebSerialSupported();
  const usbOk = isWebUsbSupported();
  const pct = progress?.percentage ? Math.round(progress.percentage * 100) : 0;

  return (
    <section
      aria-label="Honda ECU Flasher (K-Line)"
      className="rounded-2xl border border-cyan-500/35 bg-[#12141A] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A34] bg-[#161922] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Honda ECU Flasher (K-Line 10400 bps)
            </h2>
            <p className="text-xs text-neutral-400">
              ทำงานอัตโนมัติ: เสียบสายแล้วปลุกกล่องทันที · เลือกไฟล์ .BIN · อัดไฟล์ลงกล่อง
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
          <button
            type="button"
            onClick={() => setAutoConnectEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              autoConnectEnabled
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                : 'border-[#252A34] bg-[#0D0F14] text-neutral-400'
            }`}
          >
            <Zap className="h-3 w-3" />
            <span>เชื่อมอัตโนมัติ: {autoConnectEnabled ? 'เปิด' : 'ปิด'}</span>
          </button>

          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              {deviceLabel}
            </span>
          ) : isAutoScanning ? (
            <span className="inline-flex items-center gap-1.5 text-cyan-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              กำลังเชื่อมอัตโนมัติ...
            </span>
          ) : (
            <span className="text-neutral-400">รอเชื่อมต่อสาย</span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Card 1: Connect + Auto Read ECM ID & Flash Count */}
        <div className="rounded-xl border border-[#252A34] bg-[#0D0F14] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!isConnected ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!serialOk}
                  onClick={() => connectInteractive('SERIAL')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
                    serialOk
                      ? 'bg-cyan-500 text-[#0A0B0E] hover:bg-cyan-400'
                      : 'bg-[#1C2029] text-neutral-500 cursor-not-allowed'
                  }`}
                >
                  <Cable className="h-4 w-4" />
                  <span>1. เชื่อมต่อสายจูน (USB / PC)</span>
                </button>

                <button
                  type="button"
                  disabled={!usbOk}
                  onClick={() => connectInteractive('USB')}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
                    usbOk
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-[#252A34] bg-[#1C2029] text-neutral-500 cursor-not-allowed'
                  }`}
                >
                  <Usb className="h-4 w-4" />
                  <span>1. เชื่อมต่อสาย OTG (มือถือ Android)</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isBusyReading || isFlashing}
                  onClick={reReadEcmInfo}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#252A34] bg-[#161922] px-4 py-2.5 text-xs font-semibold text-white hover:border-cyan-500 min-h-[44px]"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${isBusyReading ? 'animate-spin text-cyan-400' : ''}`}
                  />
                  <span>{isBusyReading ? 'กำลังปลุกกล่อง...' : 'อ่านข้อมูลกล่องซ้ำ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => disconnect(false)}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 min-h-[44px]"
                >
                  <span>ตัดสายจูน</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 font-mono-num text-xs">
              <span className="text-neutral-300">
                รหัสกล่อง (ECM ID):{' '}
                <strong className="text-cyan-300 text-sm">
                  {ecmInfo?.ecmId || '-'}
                </strong>
              </span>
              <span className="text-neutral-600" aria-hidden="true">|</span>
              <span className="text-neutral-300">
                จำนวนครั้งที่แฟลช:{' '}
                <strong className="text-amber-300 text-sm">
                  {ecmInfo ? ecmInfo.flashCount : '-'}
                </strong>
              </span>
            </div>
          </div>

          {!serialOk && !usbOk && (
            <p className="text-xs text-amber-300">
              เบราว์เซอร์นี้ไม่รองรับ Web Serial / WebUSB — กรุณาเปิดผ่าน Google Chrome หรือ Edge เพื่อใช้งานสายจูนจริง
            </p>
          )}
        </div>

        {/* Card 2: Select .BIN + Card 3: Flash ECU */}
        <div className="rounded-xl border border-[#252A34] bg-[#0D0F14] p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">
                2. เลือกไฟล์จูน (.BIN)
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">
                {binBytes
                  ? `${binFileName} (${(binBytes.length / 1024).toFixed(1)} KB · ${
                      ECU_TYPE_LABELS[detectedEcuType] || 'Keihin'
                    } · รุ่นในไฟล์: ${binModelLabel})`
                  : 'ยังไม่ได้เลือกไฟล์จูนจากเครื่อง'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 transition-colors min-h-[44px]">
                <FileUp className="h-4 w-4" />
                <span>{binFileName ? 'เปลี่ยนไฟล์ .BIN' : 'เลือกไฟล์ .BIN'}</span>
                <input
                  type="file"
                  accept=".bin,.rom"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {isFlashing ? (
                <button
                  type="button"
                  onClick={abortFlash}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-500 min-h-[44px]"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>ยกเลิก (Abort)</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isConnected || !binBytes}
                  onClick={() => setConfirmFlashOpen(true)}
                  className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
                    isConnected && binBytes
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-[#1C2029] text-neutral-500 cursor-not-allowed'
                  }`}
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>3. อัดไฟล์ลงกล่อง (Flash ECU)</span>
                </button>
              )}
            </div>
          </div>

          {binBytes && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#1E232D] text-xs">
              <div>
                <span className="text-neutral-400 block">ชนิดกล่อง</span>
                <span className="font-mono-num text-cyan-300">
                  {ECU_TYPE_LABELS[detectedEcuType] || 'Keihin'}
                </span>
              </div>
              <div>
                <span className="text-neutral-400 block">รุ่นในหัวไฟล์</span>
                <span className="font-mono-num text-amber-300">{binModelLabel}</span>
              </div>
              <div>
                <label className="text-neutral-400 block mb-0.5">Start Offset (Hex)</label>
                <input
                  type="text"
                  value={startOffsetHex}
                  onChange={(e) => setStartOffsetHex(e.target.value)}
                  className="w-full rounded border border-[#252A34] bg-[#12141A] px-2.5 py-1 font-mono-num text-xs text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-0.5">Checksum Offset (Hex)</label>
                <input
                  type="text"
                  value={checksumOffsetHex}
                  onChange={(e) => setChecksumOffsetHex(e.target.value)}
                  className="w-full rounded border border-[#252A34] bg-[#12141A] px-2.5 py-1 font-mono-num text-xs text-white"
                />
              </div>
            </div>
          )}

          {/* Inline Safety Confirmation (replaces window.confirm for iframe compatibility) */}
          {confirmFlashOpen && !isFlashing && (
            <div className="rounded-xl border border-red-500/45 bg-red-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-red-100">
                <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  ยืนยันการเขียนไฟล์ลงกล่อง? ห้ามถอดสายหรือปิดสวิตช์กุญแจระหว่างทำ!
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmFlashOpen(false)}
                  className="rounded-lg border border-[#252A34] bg-[#161922] px-3.5 py-2 text-xs text-neutral-300 hover:text-white"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleStartFlashConfirmed}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
                >
                  ยืนยันเริ่มแฟลช
                </button>
              </div>
            </div>
          )}

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono-num text-neutral-400">
              <span>
                {progress
                  ? progress.phase === 'pre-write'
                    ? `เตรียม Seed-Key / Erase (${progress.countdown ?? 0}s)`
                    : `กำลังเขียน ${((progress.bytesSent ?? 0) / 1024).toFixed(1)} / ${(
                        (progress.totalBytes ?? 0) / 1024
                      ).toFixed(1)} KB`
                  : 'ความคืบหน้าการอัดไฟล์'}
              </span>
              <span className="text-cyan-300 font-semibold">
                {progress?.phase === 'writing'
                  ? `${pct}% · ${(progress.speedKbs ?? 0).toFixed(2)} KB/s`
                  : `${pct}%`}
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-[#161922] overflow-hidden border border-[#252A34]">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-150"
                style={{
                  width: `${
                    progress?.phase === 'pre-write'
                      ? ((10 - (progress.countdown ?? 10)) / 10) * 100
                      : pct
                  }%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Live Console Log */}
        <div className="rounded-xl border border-[#252A34] bg-[#07080A] p-3.5 h-44 overflow-y-auto space-y-1 font-mono-num text-xs">
          {logs.length === 0 ? (
            <p className="text-neutral-500">
              รอการเชื่อมต่อสายจูน... กดปุ่ม &quot;1. เชื่อมต่อสายจูน&quot; เพื่อเริ่มต้น
            </p>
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
    </section>
  );
};
