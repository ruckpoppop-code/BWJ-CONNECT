import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Power,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import {
  LatestReadEcuSnapshot,
  formatEcuReadTimestamp,
  hasRealEcmIdentity,
} from './EcuStatusReadCard';

export interface PreFlashKeyCycleRequest {
  binFileName: string;
  sizeBytes: number;
  forceRecovery: boolean;
  startOffsetHex?: string;
  checksumOffsetHex?: string;
}

interface PreFlashKeyCycleModalProps {
  request: PreFlashKeyCycleRequest | null;
  kline: UseKlineAutoConnectReturn;
  latestReadEcu: LatestReadEcuSnapshot | null;
  onConfirmFlash: () => void;
  onCancelFlash: () => void;
}

export const PreFlashKeyCycleModal: React.FC<PreFlashKeyCycleModalProps> = ({
  request,
  kline,
  latestReadEcu,
  onConfirmFlash,
  onCancelFlash,
}) => {
  const [keyCycleAcknowledged, setKeyCycleAcknowledged] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [recheckDoneSeq, setRecheckDoneSeq] = useState(0);
  const [recheckNotice, setRecheckNotice] = useState<{
    tone: 'ok' | 'warn';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!request) return;
    setKeyCycleAcknowledged(false);
    setRechecking(false);
    setRecheckDoneSeq(0);
    setRecheckNotice(null);
  }, [request]);

  useEffect(() => {
    if (!request || recheckDoneSeq === 0) return;
    if (hasRealEcmIdentity(kline.ecmInfo) && kline.isConnected) {
      const label =
        kline.ecmInfo.partCodeHint ||
        kline.ecmInfo.detectedSeriesLabel ||
        `ECM ID ${kline.ecmInfo.ecmId}`;
      setRecheckNotice({
        tone: 'ok',
        text: `กล่อง ECU พร้อมอัดไฟล์แล้ว · อ่านรหัสล่าสุด: ${label} (${kline.ecmInfo.ecmId})`,
      });
    } else if (kline.isConnected) {
      setRecheckNotice({
        tone: 'warn',
        text: 'สาย OTG เชื่อมต่ออยู่ แต่กล่องยังไม่ตอบกลับ — ตรวจสอบว่าบิดกุญแจมาที่ ON แล้วและรอสักครู่ก่อนลองเช็กซ้ำ',
      });
    } else {
      setRecheckNotice({
        tone: 'warn',
        text: 'ยังไม่พบสาย OTG — ตรวจสอบสายต่อเข้ามือถือและเปิดกุญแจ ON แล้วลองอีกครั้ง',
      });
    }
  }, [request, recheckDoneSeq, kline.isConnected, kline.ecmInfo]);

  if (!request) return null;

  const liveInfo = hasRealEcmIdentity(kline.ecmInfo) ? kline.ecmInfo : null;
  const displayEcmId = liveInfo?.ecmId ?? latestReadEcu?.ecmId ?? '-';
  const displayPartCode =
    liveInfo?.partCodeHint ||
    latestReadEcu?.partCodeHint ||
    latestReadEcu?.matchedModelName ||
    liveInfo?.detectedSeriesLabel ||
    latestReadEcu?.detectedSeriesLabel ||
    '';
  const displayManufacturer =
    liveInfo?.manufacturerHint ?? latestReadEcu?.manufacturerHint;
  const displayFlashCount =
    liveInfo?.flashCount ?? latestReadEcu?.flashCount ?? null;

  const handleRecheckAfterKeyCycle = async () => {
    if (rechecking) return;
    setRechecking(true);
    setRecheckNotice(null);
    try {
      if (!kline.isConnected) {
        await kline.connectAuto();
      } else {
        await kline.reReadEcmInfo();
      }
      setRecheckDoneSeq((s) => s + 1);
    } finally {
      setRechecking(false);
    }
  };

  const canConfirm = keyCycleAcknowledged && kline.isConnected && !rechecking;
  const sizeKb = Math.max(1, Math.round(request.sizeBytes / 1024));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pre-flash-key-cycle-title"
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5"
    >
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-xs"
        onClick={onCancelFlash}
      />

      <div className="relative z-10 w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl border border-amber-500/55 bg-[#070b09] shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-amber-500/25 bg-[#100c05] px-4 sm:px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/45 bg-amber-500/15 text-amber-300">
              <Power className="h-5 w-5" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <h2
                id="pre-flash-key-cycle-title"
                className="font-display text-base sm:text-lg font-bold text-white leading-snug"
              >
                แจ้งเตือน: ปิด-เปิดสวิตช์กุญแจรถก่อนอัดไฟล์
              </h2>
              <p className="text-xs text-amber-200/90 leading-relaxed">
                กรุณาปิดสวิตช์กุญแจรถ (OFF) แล้วเปิดใหม่ (ON) ก่อนยืนยันเขียนไฟล์ลงกล่อง ECU
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancelFlash}
            aria-label="ปิดหน้าต่างแจ้งเตือน"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 bg-black/40 text-neutral-300 hover:border-neutral-500 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 text-xs">
          {/* 3 Clear Steps for Key OFF -> ON */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>ขั้นตอนเตรียมรถก่อนกดยืนยันอัดไฟล์</span>
            </div>
            <ol className="space-y-2 text-neutral-200">
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500/20 font-mono-num text-[11px] font-bold text-amber-300">
                  1
                </span>
                <span>
                  บิดสวิตช์กุญแจรถไปที่ <strong className="text-white">OFF</strong> (ปิดรถ) แล้วรอประมาณ <strong className="text-white font-mono-num">3 วินาที</strong> เพื่อรีเซ็ตระบบกล่อง ECU
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500/20 font-mono-num text-[11px] font-bold text-amber-300">
                  2
                </span>
                <span>
                  บิดสวิตช์กุญแจรถกลับมาที่ <strong className="text-white">ON</strong> (เปิดรถ · รอปั๊มติ๊กหยุด · <strong className="text-amber-200">ห้ามสตาร์ทเครื่อง</strong>) และตรวจให้สาย OTG / ไฟแบตนิ่ง
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500/20 font-mono-num text-[11px] font-bold text-amber-300">
                  3
                </span>
                <span>
                  กดปุ่ม <strong className="text-emerald-300">ตรวจสอบสถานะกล่องอีกครั้ง</strong> ด้านล่าง หรือติ๊กยืนยันเมื่อปิด-เปิดรถเรียบร้อยแล้ว
                </span>
              </li>
            </ol>
          </div>

          {/* Live ECU Status & Target File Summary */}
          <div className="rounded-xl border border-emerald-500/25 bg-[#040906] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>สถานะกล่อง &amp; ไฟล์ที่จะอัด</span>
              </div>
              <span
                className={`font-mono-num text-[11px] font-semibold ${
                  liveInfo
                    ? 'text-emerald-300'
                    : kline.isConnected
                    ? 'text-amber-300'
                    : 'text-red-300'
                }`}
              >
                {liveInfo
                  ? 'กล่องตอบกลับปกติ'
                  : kline.isConnected
                  ? 'สายเชื่อมต่อแล้ว · รอเช็กกล่อง'
                  : 'สายยังไม่เชื่อมต่อ'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
                <div className="text-neutral-400">ไฟล์ .BIN เป้าหมาย</div>
                <div className="mt-0.5 font-mono-num font-bold text-white truncate">
                  {request.binFileName || 'tuned_ecu.bin'}
                </div>
                <div className="font-mono-num text-neutral-300">
                  {sizeKb} KB · {request.sizeBytes.toLocaleString()} bytes
                  {request.forceRecovery ? ' · Recovery Mode' : ''}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/15 bg-[#07110b]/80 px-3 py-2">
                <div className="text-neutral-400">รหัสกล่องล่าสุดที่อ่านได้</div>
                <div className="mt-0.5 font-mono-num font-bold text-emerald-300 truncate">
                  {displayPartCode || (displayEcmId !== '-' ? `ECM ${displayEcmId}` : 'ยังไม่อ่านรหัส')}
                </div>
                <div className="font-mono-num text-neutral-300 truncate">
                  ID: {displayEcmId}
                  {displayManufacturer ? ` · ${displayManufacturer}` : ''}
                  {displayFlashCount !== null ? ` · อัด ${displayFlashCount} ครั้ง` : ''}
                  {!liveInfo && latestReadEcu ? ` (${formatEcuReadTimestamp(latestReadEcu.readAt)})` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={rechecking}
                onClick={() => void handleRecheckAfterKeyCycle()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[42px]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${rechecking ? 'animate-spin' : ''}`}
                />
                <span>
                  {rechecking
                    ? 'กำลังเช็กกล่องหลังเปิดกุญแจ...'
                    : 'ตรวจสอบสถานะ & อ่านรหัสกล่องอีกครั้ง'}
                </span>
              </button>

              {request.forceRecovery && (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>โหมดกู้กล่อง Recovery</span>
                </span>
              )}
            </div>

            {recheckNotice && (
              <div
                className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
                  recheckNotice.tone === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-100'
                    : 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                }`}
              >
                {recheckNotice.tone === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <span>{recheckNotice.text}</span>
              </div>
            )}
          </div>

          {/* Mandatory Mechanic Tap Confirmation */}
          <label
            className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors min-h-[48px] ${
              keyCycleAcknowledged
                ? 'border-emerald-400/70 bg-emerald-950/35'
                : 'border-neutral-700 bg-[#050807] hover:border-amber-400/60'
            }`}
          >
            <input
              type="checkbox"
              checked={keyCycleAcknowledged}
              onChange={(e) => setKeyCycleAcknowledged(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-emerald-500/50 bg-[#030605] text-emerald-500 focus:ring-emerald-400"
            />
            <span className="text-xs font-semibold text-white leading-relaxed">
              ฉันได้ปิดสวิตช์กุญแจรถ (OFF) รอ 3 วินาที แล้วเปิดใหม่ (ON) รวมถึงตรวจสายและแบตเตอรี่พร้อมสำหรับอัดไฟล์แล้ว
            </span>
          </label>

          {!kline.isConnected && (
            <div className="rounded-lg border border-red-500/45 bg-red-950/35 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
              <span>สาย OTG หลุดการเชื่อมต่อ กรุณากด "ตรวจสอบสถานะ &amp; อ่านรหัสกล่องอีกครั้ง" ก่อนเริ่มอัดไฟล์</span>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-neutral-800 bg-[#040705] px-4 sm:px-5 py-3.5">
          <button
            type="button"
            onClick={onCancelFlash}
            className="inline-flex items-center justify-center rounded-xl border border-neutral-700 bg-[#0b100d] hover:border-neutral-500 hover:text-white px-4 py-2.5 text-xs font-semibold text-neutral-200 transition-colors min-h-[44px]"
          >
            ยกเลิก (ยังไม่เริ่มอัด)
          </button>

          <button
            type="button"
            disabled={!canConfirm}
            onClick={onConfirmFlash}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
              canConfirm
                ? request.forceRecovery
                  ? 'bg-amber-500 hover:bg-amber-400 text-[#040906]'
                  : 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
            }`}
          >
            <Power className="h-4 w-4 shrink-0" />
            <span>
              {request.forceRecovery
                ? 'ยืนยันปิด-เปิดรถแล้ว · เริ่มกู้กล่อง Recovery'
                : 'ยืนยันปิด-เปิดรถแล้ว · เริ่มอัดไฟล์ลงกล่อง'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
