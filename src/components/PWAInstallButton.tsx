import React, { useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Suppress install UI completely when already running inside installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  // In compact mode (top bar), show when natively installable, on iOS Safari, or offer quick install action
  const label = isInstallable
    ? 'ติดตั้งแอป'
    : isIOS
    ? 'ติดตั้งบน iOS'
    : 'โหลดลงเครื่อง';

  const buttonNode =
    variant === 'card' ? (
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2.5 text-xs font-bold text-emerald-200 transition-colors ${className}`}
      >
        <Download className="h-4 w-4 text-emerald-300 shrink-0" />
        <span>
          {isInstallable
            ? 'ติดตั้งแอป BWJ REMAP ลงมือถือ / คอมพิวเตอร์'
            : isIOS
            ? 'วิธีติดตั้งลงหน้าจอ iPhone / iPad (Safari)'
            : 'ติดตั้งแอปลงมือถือ (Android Chrome / Safari)'}
        </span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => void handleClick()}
        title="ติดตั้งแอป RemapOTG ลงหน้าจอหลัก"
        className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition-colors min-h-[36px] ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
        <span className="hidden md:inline">{label}</span>
      </button>
    );

  return (
    <>
      {buttonNode}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-cyan-500/40 bg-[#12141A] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  <Smartphone className="h-4 w-4 text-emerald-300" />
                </div>
                <div>
                  <h3 id="pwa-guide-title" className="text-sm font-bold text-white">
                    {isIOS
                      ? 'ติดตั้งแอปลง iPhone / iPad'
                      : 'ติดตั้งแอปลงมือถือ Android / คอม'}
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    เปิดใช้งานเต็มจอจากหน้าโฮมได้ทันที ไม่ต้องเข้าเว็บซ้ำ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg p-1 text-neutral-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 rounded-xl border border-[#252A34] bg-[#0A0B0E] p-3.5 text-xs text-neutral-200 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">1.</span>
                  <span>
                    เปิดลิงก์นี้ในเบราว์เซอร์ <strong>Safari</strong> (หากเปิดจากแชท LINE/Facebook ให้กดเปิดด้วย Safari ก่อน)
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">2.</span>
                  <span className="flex items-center gap-1 flex-wrap">
                    กดปุ่ม <Share className="inline h-3.5 w-3.5 text-cyan-300" /> <strong>แชร์ (Share)</strong> ที่แถบด้านล่างของ Safari
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">3.</span>
                  <span>
                    เลื่อนลงแล้วกด <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 rounded-xl border border-[#252A34] bg-[#0A0B0E] p-3.5 text-xs text-neutral-200 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">1.</span>
                  <span>
                    หากเปิดจากแชท LINE / Messenger / Facebook ให้กดปุ่ม <strong>⋮</strong> มุมขวาบน แล้วเลือก{' '}
                    <strong className="inline-flex items-center gap-1">
                      เปิดใน Chrome <ExternalLink className="h-3 w-3 text-cyan-300" />
                    </strong>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">2.</span>
                  <span>
                    ใน Google Chrome กดปุ่มเมนู <strong>⋮</strong> มุมขวาบน (หรือไอคอนติดตั้งบนแถบ URL ของคอมพิวเตอร์)
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-cyan-300">3.</span>
                  <span>
                    เลือก <strong>ติดตั้งแอป (Install app)</strong> หรือ <strong>เพิ่มลงหน้าจอหลัก</strong> เพื่อใช้งานพร้อมสาย USB OTG
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 py-2.5 text-xs font-bold text-[#0A0B0E] transition-colors"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/95 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0 animate-pulse" />
      <span>โหมดออฟไลน์ — กำลังใช้ข้อมูลที่แคชไว้ในเครื่อง</span>
    </div>
  );
};
