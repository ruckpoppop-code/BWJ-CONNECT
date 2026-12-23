import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Monitor,
  Share,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import {
  useHideSignatureMode,
  useOnlineStatus,
  usePWAInstall,
} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isSafari,
    isAndroid,
    isDesktop,
    isWindows,
    isMac,
    isEdge,
    isInAppBrowser,
    isInIframe,
    chromeIntentUrl,
    install,
  } = usePWAInstall();
  const [hideSignature, setHideSignature] = useHideSignatureMode();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedCurrentUrl, setCopiedCurrentUrl] = useState(false);

  // Suppress install UI completely when already running inside installed standalone PWA or native APK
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

  const handleCopyUrl = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedCurrentUrl(true);
    window.setTimeout(() => setCopiedCurrentUrl(false), 2000);
  };

  const isMacSafari = isSafari && !isIOS;
  const label = isDesktop
    ? isInstallable
      ? 'ติดตั้งบน PC'
      : isMacSafari
      ? 'เพิ่มลง Dock (PC)'
      : 'ติดตั้งบน PC'
    : isInstallable
    ? 'ติดตั้งแอป'
    : isIOS
    ? 'ติดตั้งบน Safari (iOS)'
    : 'โหลดลงเครื่อง';

  const cardText = isDesktop
    ? isInstallable
      ? 'ติดตั้งลง PC ทันที (1 คลิก · ไม่ติดเตือนลายเซ็น)'
      : isMacSafari
      ? 'วิธีเพิ่มแอปลง Dock บน Mac (Safari)'
      : 'ติดตั้งบน PC (Windows / Mac · ไม่ติดเตือนลายเซ็น)'
    : isIOS
    ? 'วิธีติดตั้งแอปบน iPhone / iPad (เปิดใน Safari)'
    : isInstallable
    ? 'กดติดตั้งแอปลงมือถือทันที (1 คลิก)'
    : 'ติดตั้งแอปลงมือถือ (Android / iOS)';

  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';

  const buttonNode =
    variant === 'card' ? (
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition-colors ${
          isIOS || isMacSafari || isInstallable || isDesktop
            ? 'bg-emerald-500 hover:bg-emerald-400 text-[#04110A]'
            : 'border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200'
        } ${className}`}
      >
        {isDesktop ? (
          <Monitor className="h-4 w-4 shrink-0" />
        ) : (
          <Download className="h-4 w-4 shrink-0" />
        )}
        <span>{cardText}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => void handleClick()}
        title={
          isDesktop
            ? 'ติดตั้งโปรแกรมบน PC แบบหน้าต่างเดี่ยว (ไม่ติดเตือนลายเซ็น)'
            : 'ติดตั้งแอป RemapOTG ลงหน้าจอหลัก'
        }
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
          isIOS
            ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
            : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
        } ${className}`}
      >
        {isDesktop ? (
          <Monitor className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="hidden md:inline">{label}</span>
      </button>
    );

  return (
    <>
      {buttonNode}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-emerald-500/35 carbon-panel p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  {isDesktop ? (
                    <Monitor className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <Smartphone className="h-4 w-4 text-emerald-300" />
                  )}
                </div>
                <div>
                  <h3 id="pwa-guide-title" className="text-sm font-bold text-white">
                    {isIOS
                      ? 'วิธีติดตั้งบน iPhone / iPad (Safari)'
                      : isMacSafari
                      ? 'วิธีติดตั้งบน Mac (Safari)'
                      : isDesktop
                      ? `ติดตั้งโปรแกรมบน PC (${isWindows ? 'Windows' : isMac ? 'Mac' : 'Desktop'})`
                      : 'ติดตั้งลงมือถือ Android'}
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    {isDesktop
                      ? 'หน้าต่างเดี่ยว ไม่มีแถบเบราว์เซอร์ และไม่ติดเตือนลายเซ็นดิจิทัล'
                      : 'เพิ่มเป็นไอคอนแอปบนหน้าจอ ใช้งานเต็มจอทันที'}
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
              <div className="space-y-3">
                {isInAppBrowser ? (
                  <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-3.5 space-y-2 text-xs text-amber-200">
                    <p className="font-bold">คุณกำลังเปิดผ่านแอป LINE หรือ Facebook</p>
                    <p className="leading-relaxed">
                      ระบบ iOS ของ Apple ไม่อนุญาตให้ติดตั้งแอปจากในแอปแชท กรุณากดปุ่ม <strong>คัดลอกลิงก์</strong> ด้านล่าง แล้วนำไปเปิดในเบราว์เซอร์ <strong>Safari</strong> ครับ
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    เนื่องจาก Apple (iOS/iPadOS) ติดตั้งผ่านเบราว์เซอร์ Safari ทำตาม 2 ขั้นตอนด้านล่างนี้ได้เลยครับ:
                  </p>
                )}

                <ol className="space-y-2.5 rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 text-xs text-neutral-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">1.</span>
                    <span className="flex items-center gap-1 flex-wrap">
                      ที่แถบของเบราว์เซอร์ <strong>Safari</strong> กดปุ่ม <Share className="inline h-3.5 w-3.5 text-emerald-300" />{' '}
                      <strong>แชร์ (Share)</strong>
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">2.</span>
                    <span>
                      เลื่อนเมนูลงมาแล้วกดเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                    </span>
                  </li>
                </ol>
              </div>
            ) : isMacSafari ? (
              <div className="space-y-3">
                <p className="text-xs text-neutral-300 leading-relaxed">
                  บน <strong>Safari (macOS)</strong> สามารถติดตั้งเป็นแอปแยกบน Dock ได้ทันที โดยไม่ติดเตือน Gatekeeper/ลายเซ็น:
                </p>
                <ol className="space-y-2.5 rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 text-xs text-neutral-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">1.</span>
                    <span>
                      คลิกเมนู <strong>File (ไฟล์)</strong> ด้านบน หรือกดปุ่ม <Share className="inline h-3.5 w-3.5 text-emerald-300" /> <strong>Share</strong>
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">2.</span>
                    <span>
                      เลือก <strong>Add to Dock... (เพิ่มไปยัง Dock)</strong> แล้วกด Add
                    </span>
                  </li>
                </ol>
              </div>
            ) : isDesktop ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 flex items-start gap-2.5 text-xs text-emerald-100">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 leading-relaxed">
                    <p className="font-bold text-emerald-200">
                      ติดตั้งแบบไม่ติดเตือนลายเซ็นดิจิทัล (No SmartScreen)
                    </p>
                    <p className="text-[11px] text-neutral-300">
                      ใช้มาตรฐาน Standalone App ของ Chrome / Edge ลงไอคอนบน Desktop &amp; Start Menu ได้เลย ไม่ต้องใช้ไฟล์ .exe ไม่ขึ้นเตือน Unknown Publisher และเสียบสายจูน USB K-Line / Bluetooth ได้ทันที
                    </p>
                  </div>
                </div>

                {isInIframe && (
                  <a
                    href={currentHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#04110A] transition-colors"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    <span>เปิดหน้าต่างเต็มเพื่อกดติดตั้งลง PC ทันที</span>
                  </a>
                )}

                <ol className="space-y-2.5 rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 text-xs text-neutral-200 leading-relaxed">
                  {isEdge ? (
                    <>
                      <li className="flex items-start gap-2">
                        <span className="font-mono-num font-bold text-emerald-300">1.</span>
                        <span>
                          ใน <strong>Microsoft Edge</strong> คลิกไอคอน <strong>แอปพร้อมใช้งาน (App available)</strong> ที่มุมขวาของช่องใส่ลิงก์ หรือกดปุ่ม <strong>⋯</strong>
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="font-mono-num font-bold text-emerald-300">2.</span>
                        <span>
                          เลือก <strong>แอป (Apps) → ติดตั้งเว็บไซต์นี้เป็นแอป (Install this site as an app)</strong> แล้วติ๊กสร้าง Shortcut บน Desktop
                        </span>
                      </li>
                    </>
                  ) : (
                    <>
                      <li className="flex items-start gap-2">
                        <span className="font-mono-num font-bold text-emerald-300">1.</span>
                        <span>
                          ใน <strong>Google Chrome / Edge</strong> คลิกไอคอน <strong>ติดตั้ง (จอคอมมีลูกศร)</strong> ที่มุมขวาของช่องใส่ลิงก์ หรือกดจุดสามจุด <strong>⋮</strong>
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="font-mono-num font-bold text-emerald-300">2.</span>
                        <span>
                          เลือก <strong>บันทึกและแชร์ → ติดตั้งหน้านี้เป็นแอป... (Install page as app)</strong> จะได้ไอคอนบน Desktop เปิดใช้งานแบบไร้แถบเว็บทันที
                        </span>
                      </li>
                    </>
                  )}
                </ol>
              </div>
            ) : (
              <div className="space-y-3">
                {isAndroid && chromeIntentUrl && (
                  <a
                    href={chromeIntentUrl}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#04110A] transition-colors"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>เปิดหน้านี้ใน Google Chrome ทันที</span>
                  </a>
                )}

                <ol className="space-y-2.5 rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3.5 text-xs text-neutral-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">1.</span>
                    <span>
                      ใน Google Chrome กดจุดสามจุด <strong>⋮</strong> มุมขวาบน
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono-num font-bold text-emerald-300">2.</span>
                    <span>
                      กด <strong>ติดตั้งแอป (Install app)</strong> หรือ{' '}
                      <strong>เพิ่มลงหน้าจอหลัก</strong> เสร็จเลย
                    </span>
                  </li>
                </ol>
              </div>
            )}

            {/* Toggle for Clean / No-Signature Display Mode */}
            <div className="rounded-xl border border-white/10 bg-[#040906]/85 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <EyeOff className="h-4 w-4 text-neutral-300 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-white truncate">
                    ซ่อนลายเซ็น &amp; ป้ายสิทธิ์บนหน้าจอ
                  </span>
                  <span className="block text-[10px] text-neutral-400 truncate">
                    ปิดชื่อแบรนด์ / โลโก้ด้านบน / ป้ายวันใช้งาน (โหมดคลีน)
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hideSignature}
                onClick={() => setHideSignature(!hideSignature)}
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors shrink-0 ${
                  hideSignature
                    ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                    : 'border-white/20 bg-white/5 text-neutral-300 hover:text-white'
                }`}
              >
                {hideSignature ? 'กำลังซ่อน' : 'แสดงอยู่'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 py-2.5 text-xs font-bold text-emerald-200 transition-colors"
              >
                {copiedCurrentUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">คัดลอกลิงก์แล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-300" />
                    <span>
                      {isIOS
                        ? 'คัดลอกลิงก์ไปเปิดใน Safari'
                        : isDesktop
                        ? 'คัดลอกลิงก์ไปเปิดใน Chrome / Edge'
                        : 'คัดลอกลิงก์'}
                    </span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-xl border border-emerald-500/25 bg-[#040906]/90 px-4 py-2.5 text-xs text-neutral-300 hover:text-white transition-colors"
              >
                ปิด
              </button>
            </div>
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
