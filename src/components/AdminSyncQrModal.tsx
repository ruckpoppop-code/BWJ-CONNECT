import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Gauge,
  Link2,
  QrCode,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react';
import type { CrossDeviceSyncController } from '../lib/crossDeviceSync';

interface AdminSyncQrBlockProps {
  crossDeviceSync: CrossDeviceSyncController;
  onOpenMonitor?: () => void;
  onStopped?: () => void;
  compact?: boolean;
}

export const AdminSyncQrBlock: React.FC<AdminSyncQrBlockProps> = ({
  crossDeviceSync,
  onOpenMonitor,
  onStopped,
  compact = false,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopy = async (value: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const chars = (crossDeviceSync.roomCode || '------').split('');
  const isReady = crossDeviceSync.mode === 'host' && Boolean(crossDeviceSync.roomCode);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className={`h-4 w-4 shrink-0 ${
              crossDeviceSync.status === 'connected'
                ? 'text-emerald-300'
                : 'text-amber-300'
            }`}
          />
          <span className="text-xs sm:text-sm font-bold text-white truncate">
            {crossDeviceSync.status === 'connected'
              ? `ห้องซิงก์แอดมินพร้อมใช้งาน · เครื่องที่ดูอยู่ ${crossDeviceSync.viewerCount} เครื่อง`
              : crossDeviceSync.status === 'connecting' ||
                crossDeviceSync.status === 'reconnecting'
              ? 'กำลังเชื่อมต่อห้องซิงก์ข้ามเครื่อง...'
              : 'กำลังเตรียมรหัสห้องและ QR Code...'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void crossDeviceSync.startHostRoom()}
            title="สร้างรหัสห้องใหม่"
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-neutral-200 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>รหัสใหม่</span>
          </button>
          {isReady && (
            <button
              type="button"
              onClick={() => {
                crossDeviceSync.stopRoom();
                onStopped?.();
              }}
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1.5 text-xs font-bold text-rose-200 transition-colors"
            >
              หยุดแชร์
            </button>
          )}
        </div>
      </div>

      {crossDeviceSync.error && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-950/45 px-3.5 py-2.5 text-xs text-rose-200">
          {crossDeviceSync.error}
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-5 rounded-2xl border border-emerald-500/35 bg-[#030b0e] p-4 sm:p-5">
        {/* Crisp High-Contrast QR Box */}
        <div className="shrink-0 flex flex-col items-center gap-2">
          <div className="rounded-2xl bg-white p-3 border-2 border-emerald-400 shadow-[0_0_28px_rgba(16,185,129,0.28)]">
            {crossDeviceSync.qrDataUrl ? (
              <img
                src={crossDeviceSync.qrDataUrl}
                alt={`QR สำหรับซิงก์ห้อง ${crossDeviceSync.roomCode}`}
                className={`${compact ? 'h-36 w-36' : 'h-44 w-44 sm:h-48 sm:w-48'} block`}
              />
            ) : (
              <div
                className={`${
                  compact ? 'h-36 w-36' : 'h-44 w-44 sm:h-48 sm:w-48'
                } flex flex-col items-center justify-center gap-2 text-neutral-500`}
              >
                <QrCode className="h-10 w-10 animate-pulse text-emerald-600" />
                <span className="text-[11px] font-semibold">กำลังสร้าง QR...</span>
              </div>
            )}
          </div>
          <span className="text-[11px] font-semibold text-emerald-300">
            สแกนจากกล้องมือถืออีกเครื่องได้ทันที
          </span>
        </div>

        {/* Oversized Separated Room Code + Copy Actions */}
        <div className="flex-1 min-w-0 w-full space-y-3.5 text-center sm:text-left">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wider text-neutral-300">
              รหัสห้องเชื่อมอีกจอ (สำหรับแอดมิน)
            </span>
            <div
              className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2"
              aria-label={`รหัสห้อง ${crossDeviceSync.roomCode}`}
            >
              {chars.map((ch, idx) => (
                <span
                  key={idx}
                  className="inline-flex h-12 w-10 sm:h-14 sm:w-12 items-center justify-center rounded-xl border-2 border-emerald-400/60 bg-[#06181f] font-mono-num text-2xl sm:text-3xl font-extrabold text-emerald-300 shadow-[inset_0_0_14px_rgba(16,185,129,0.16)]"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <button
              type="button"
              disabled={!isReady}
              onClick={() => void handleCopy(crossDeviceSync.roomCode, 'code')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 px-3.5 py-2 text-xs font-bold text-emerald-100 transition-colors min-h-[40px]"
            >
              {copiedCode ? (
                <>
                  <Check className="h-4 w-4 text-emerald-300" />
                  <span>คัดลอกรหัสแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>คัดลอกรหัสห้อง</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!crossDeviceSync.shareUrl}
              onClick={() => void handleCopy(crossDeviceSync.shareUrl, 'link')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 px-4 py-2 text-xs font-bold text-[#031410] transition-colors min-h-[40px]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>คัดลอกลิงก์แล้ว</span>
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4" />
                  <span>คัดลอกลิงก์อีกจอ</span>
                </>
              )}
            </button>

            {onOpenMonitor && (
              <button
                type="button"
                onClick={onOpenMonitor}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2 text-xs font-bold text-cyan-100 transition-colors min-h-[40px]"
              >
                <Gauge className="h-4 w-4 text-cyan-300" />
                <span>เปิดหน้าจอ BWJ WIFI-BLE</span>
              </button>
            )}
          </div>

          <p className="text-[11px] sm:text-xs text-neutral-300 leading-relaxed">
            บนมือถือหรือแท็บเล็ตอีกเครื่อง ให้สแกน QR Code นี้หรือนำรหัสห้อง 6 หลักไปกรอก แล้วเข้าสู่ระบบด้วย <strong className="text-amber-300">รหัสแอดมิน</strong> ค่า RPM, TPS, AFR และตารางจูนจะแสดงแบบเรียลไทม์ทันที
          </p>
        </div>
      </div>
    </div>
  );
};

interface AdminSyncQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  crossDeviceSync: CrossDeviceSyncController;
  onOpenMonitor?: () => void;
}

export const AdminSyncQrModal: React.FC<AdminSyncQrModalProps> = ({
  isOpen,
  onClose,
  crossDeviceSync,
  onOpenMonitor,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    if (crossDeviceSync.mode !== 'host') {
      void crossDeviceSync.startHostRoom();
    }
  }, [isOpen, crossDeviceSync.mode, crossDeviceSync.startHostRoom]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="QR Code และรหัสห้องเชื่อมอีกจอสำหรับแอดมิน"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-emerald-500/45 bg-[#050c0f] text-white shadow-[0_28px_90px_-12px_rgba(0,0,0,0.95)] overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-emerald-500/25 bg-[#04090c] px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/45 bg-emerald-500/15 text-emerald-300 shrink-0">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                QR Code &amp; รหัสเชื่อมอีกจอ (เฉพาะแอดมิน)
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                สแกนหรือนำรหัสไปเชื่อมหน้าปัด BWJ WIFI-BLE &amp; ตาราง AFR บนเครื่องที่ 2
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง QR"
            className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-2 text-neutral-300 hover:text-white transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="p-4 sm:p-5">
          <AdminSyncQrBlock
            crossDeviceSync={crossDeviceSync}
            onOpenMonitor={onOpenMonitor}
            onStopped={onClose}
          />
        </div>
      </div>
    </div>
  );
};
