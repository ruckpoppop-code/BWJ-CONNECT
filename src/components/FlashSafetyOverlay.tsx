import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { FlashProgressEvent } from '../lib/hondaEcuFlash';
import { BwjAnimatedLogo } from './BwjAnimatedLogo';
import { DefiDualGauges } from './DefiDualGauges';
import { LaserFlashProgressBar, LaserScanCardFrame } from './LaserFlashProgress';

interface FlashSafetyOverlayProps {
  isFlashing: boolean;
  progress: FlashProgressEvent | null;
  batteryV?: number | null;
  isDemo?: boolean;
  onStopDemo?: () => void;
}

export const FlashSafetyOverlay: React.FC<FlashSafetyOverlayProps> = ({
  isFlashing,
  progress,
  batteryV,
  isDemo = false,
  onStopDemo,
}) => {
  const [backBlockedCount, setBackBlockedCount] = useState(0);
  const [returnedFromBackground, setReturnedFromBackground] = useState(false);
  const [heldBatteryV, setHeldBatteryV] = useState<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const guardPushedRef = useRef(false);

  useEffect(() => {
    if (typeof batteryV === 'number' && Number.isFinite(batteryV) && batteryV > 0.5) {
      setHeldBatteryV(batteryV);
    } else if (!isFlashing) {
      setHeldBatteryV(null);
    }
  }, [batteryV, isFlashing]);

  useEffect(() => {
    if (!isFlashing || isDemo) {
      setBackBlockedCount(0);
      setReturnedFromBackground(false);
      if (wakeLockRef.current) {
        const lock = wakeLockRef.current;
        wakeLockRef.current = null;
        void lock.release().catch(() => {});
      }
      if (guardPushedRef.current) {
        guardPushedRef.current = false;
        try {
          if (
            window.history.state &&
            (window.history.state as { bwjFlashLock?: boolean }).bwjFlashLock
          ) {
            window.history.back();
          }
        } catch {
          // ignore history errors
        }
      }
      return;
    }

    // 1. Acquire screen wake lock and re-acquire when returning from background
    const acquireWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: {
            request: (type: 'screen') => Promise<{
              release: () => Promise<void>;
              addEventListener?: (type: 'release', cb: () => void) => void;
            }>;
          };
        };
        if (nav.wakeLock && document.visibilityState === 'visible' && !wakeLockRef.current) {
          const lock = await nav.wakeLock.request('screen');
          wakeLockRef.current = lock;
          lock.addEventListener?.('release', () => {
            if (wakeLockRef.current === lock) wakeLockRef.current = null;
          });
        }
      } catch {
        // Wake lock unsupported or blocked; continue safely
      }
    };
    void acquireWakeLock();

    // 2. Warn before closing tab, refreshing, or navigating away
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'กำลังอัดไฟล์ลงกล่อง ECU ห้ามปิดหน้าจอหรือรีเฟรชจนกว่าจะเสร็จ';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    // 3. Intercept Android Back button / swipe-back gesture
    if (!guardPushedRef.current) {
      try {
        window.history.pushState({ bwjFlashLock: true }, '');
        guardPushedRef.current = true;
      } catch {
        // ignore
      }
    }
    const handlePopState = () => {
      if (!isFlashing) return;
      setBackBlockedCount((n) => n + 1);
      try {
        window.history.pushState({ bwjFlashLock: true }, '');
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);

    // 4. Detect app-switch / screen-off and re-acquire wake lock on return
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setReturnedFromBackground(true);
      } else if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isFlashing, isDemo]);

  if (!isFlashing) return null;

  const pct =
    typeof progress?.percentage === 'number' && Number.isFinite(progress.percentage)
      ? Math.max(0, Math.min(100, Math.round(progress.percentage)))
      : null;

  const isPreWrite = progress?.phase === 'pre-write';
  const phaseTitle = isPreWrite
    ? 'กำลังเตรียมและลบข้อมูลกล่อง ECU'
    : 'กำลังเขียนข้อมูลลงกล่อง ECU';

  const etaSec =
    typeof progress?.etaSeconds === 'number' &&
    Number.isFinite(progress.etaSeconds) &&
    progress.etaSeconds > 0
      ? Math.ceil(progress.etaSeconds)
      : null;

  const activeBatteryV =
    typeof batteryV === 'number' && Number.isFinite(batteryV) && batteryV > 0.5
      ? batteryV
      : heldBatteryV;

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-[#02030a]/95 backdrop-blur-sm p-3 sm:p-6 select-none overflow-hidden"
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label="กำลังอัดไฟล์ลงกล่อง ECU กรุณาอย่าปิดหน้านี้"
    >
      <LaserScanCardFrame
        active={true}
        fast={isPreWrite}
        className="w-full max-w-lg"
        innerClassName="bg-[#05040f] p-4 sm:p-6 flex flex-col items-center text-center gap-4 max-h-[94dvh] overflow-y-auto"
      >
        {/* Header with compact BWJ laser logo + phase readout */}
        <div className="w-full flex items-center gap-3 text-left">
          <BwjAnimatedLogo size="sm" progressPct={pct} accentVariant="laser" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug truncate">
              {phaseTitle}
            </h2>
            <p className="text-xs font-mono-num text-violet-100/80 tabular-nums truncate">
              {isPreWrite && typeof progress?.countdown === 'number' && progress.countdown > 0
                ? `กำลังเริ่มเขียนใน ${progress.countdown} วินาที`
                : typeof progress?.writtenBlocks === 'number' &&
                  typeof progress?.totalBlocks === 'number'
                ? `บล็อก ${progress.writtenBlocks.toLocaleString()} / ${progress.totalBlocks.toLocaleString()}`
                : 'กรุณารอสักครู่...'}
              {etaSec !== null ? ` · เหลือประมาณ ${etaSec} วินาที` : ''}
            </p>
          </div>
          <div className="font-mono-num text-2xl sm:text-3xl font-extrabold bg-gradient-to-r from-violet-300 via-white to-cyan-300 bg-clip-text text-transparent tabular-nums shrink-0">
            {pct !== null ? `${pct}%` : '0%'}
          </div>
        </div>

        {/* Dual Defi racing gauges: Battery Voltage (8–16V) + Flash Progress (0–100%) */}
        <DefiDualGauges
          batteryV={activeBatteryV}
          percentage={pct}
          isPreWrite={isPreWrite}
          size="md"
        />

        {/* Neon laser bar */}
        <LaserFlashProgressBar
          percentage={pct}
          isPreWrite={isPreWrite}
          size="lg"
          className="pt-0.5 pb-0.5"
        />

        {/* Safety warning */}
        <div className="w-full rounded-xl border border-amber-500/35 bg-amber-950/30 p-3.5 space-y-1 text-left text-xs text-amber-100">
          <p className="font-bold flex items-center gap-1.5 text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>ห้ามปิดหน้านี้หรือพับแอป</span>
          </p>
          <p className="leading-relaxed">
            ห้ามกดย้อนกลับ · ห้ามรีเฟรช · ห้ามปิดกุญแจรถ · ห้ามถอดสาย OTG จนกว่าจะเสร็จ 100%
          </p>
        </div>

        {backBlockedCount > 0 && (
          <div className="w-full rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-xs font-semibold text-red-200 flex items-center justify-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
            <span>ป้องกันการกดย้อนกลับแล้ว กรุณารอให้อัดไฟล์เสร็จก่อน</span>
          </div>
        )}

        {returnedFromBackground && (
          <div className="w-full rounded-xl border border-sky-500/40 bg-sky-950/35 px-3.5 py-2.5 text-xs text-sky-100 leading-relaxed">
            ระบบเปิดกันจอดับให้ใหม่แล้ว กรุณาเปิดหน้านี้ค้างไว้ หากเปอร์เซ็นต์ค้างหรือสายหลุดอย่าปิดแอป รอจนระบบแจ้งเตือนแล้วกดกู้กล่อง
          </div>
        )}

        {isDemo && onStopDemo && (
          <button
            type="button"
            onClick={onStopDemo}
            className="w-full rounded-xl border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-4 py-2.5 text-xs font-bold text-cyan-100 transition-colors min-h-[42px]"
          >
            โหมดทดลองอัด (ไม่มีการเขียนกล่องจริง) · แตะเพื่อปิดตัวอย่าง
          </button>
        )}
      </LaserScanCardFrame>
    </div>
  );
};
