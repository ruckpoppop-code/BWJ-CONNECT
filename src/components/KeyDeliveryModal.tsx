import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  MessageCircle,
  MessageSquare,
  QrCode,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { AccessCodeRecord, buildKeyMagicLink } from '../lib/accessClient';

interface KeyDeliveryModalProps {
  codeRecord: AccessCodeRecord | null;
  shareUrl: string;
  apkDownloadUrl?: string;
  iosInstallUrl?: string;
  onClose: () => void;
  onMarkSent: (code: string, channel: string) => Promise<void>;
}

export const KeyDeliveryModal: React.FC<KeyDeliveryModalProps> = ({
  codeRecord,
  shareUrl,
  apkDownloadUrl = '',
  iosInstallUrl = '',
  onClose,
  onMarkSent,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [includeGuide, setIncludeGuide] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const magicLink = useMemo(() => {
    if (!codeRecord) return '';
    return buildKeyMagicLink(shareUrl, codeRecord.code);
  }, [codeRecord, shareUrl]);

  const deliveryMessage = useMemo(() => {
    if (!codeRecord) return '';
    if (includeGuide) {
      return [
        `🔑 คีย์เข้าใช้งานแอป RemapOTG — BWJ REMAP`,
        `ลูกค้า: ${codeRecord.customerName}`,
        `รหัสคีย์ (${codeRecord.planDays} วัน): ${codeRecord.code}`,
        ``,
        `👉 กดลิงก์นี้เพื่อเข้าใช้งานทันที (ไม่ต้องกรอกรหัสเอง):`,
        magicLink,
        ...(apkDownloadUrl
          ? [
              ``,
              `📦 โหลด/อัปเดตแอป Android (.APK กดติดตั้งทับตัวเก่าได้ทันที):`,
              apkDownloadUrl,
            ]
          : []),
        ...(iosInstallUrl ? [``, `📱 ติดตั้ง iPhone / iPad (iOS):`, iosInstallUrl] : []),
        ``,
        `📲 วิธีติดตั้งลงมือถือ: เปิดลิงก์ด้วย Chrome (Android) หรือ Safari (iPhone) แล้วกดปุ่ม "ติดตั้งแอปลงมือถือ"`,
        `⏳ ระบบจะเริ่มนับเวลา ${codeRecord.planDays} วัน เมื่อกดเข้าใช้งานครั้งแรก`,
      ].join('\n');
    }
    return [
      `🔑 คีย์ BWJ REMAP (${codeRecord.planDays} วัน): ${codeRecord.code}`,
      `กดลิงก์เข้าแอปทันที: ${magicLink}`,
      ...(apkDownloadUrl ? [`โหลด/อัปเดต APK: ${apkDownloadUrl}`] : []),
    ].join('\n');
  }, [apkDownloadUrl, codeRecord, includeGuide, iosInstallUrl, magicLink]);

  useEffect(() => {
    if (!magicLink) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(magicLink, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0A0B0E',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [magicLink]);

  const lineShareUrl = useMemo(
    () => `https://line.me/R/share?text=${encodeURIComponent(deliveryMessage)}`,
    [deliveryMessage]
  );

  const smsShareUrl = useMemo(
    () => `sms:?body=${encodeURIComponent(deliveryMessage)}`,
    [deliveryMessage]
  );

  if (!codeRecord) return null;

  const flashCopy = (id: string, msg: string) => {
    setCopiedId(id);
    setStatusFeedback(msg);
    window.setTimeout(() => setCopiedId(null), 1800);
    window.setTimeout(() => setStatusFeedback(null), 3200);
  };

  const handleCopy = async (text: string, id: string, msg: string, markChannel?: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Fallback ignored
    }
    flashCopy(id, msg);
    if (markChannel) {
      await onMarkSent(codeRecord.code, markChannel).catch(() => {});
    }
  };

  const handleMarkLineSent = () => {
    void onMarkSent(codeRecord.code, 'LINE').catch(() => {});
    setStatusFeedback(`เปิดหน้าต่างแชร์ LINE และบันทึกสถานะส่งคีย์ ${codeRecord.code} แล้ว`);
  };

  const handleMarkSmsSent = () => {
    void onMarkSent(codeRecord.code, 'SMS').catch(() => {});
    setStatusFeedback(`เปิดแอปส่งข้อความ SMS สำหรับคีย์ ${codeRecord.code} แล้ว`);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `คีย์ใช้งาน BWJ REMAP (${codeRecord.planDays} วัน)`,
          text: deliveryMessage,
          url: magicLink,
        });
        await onMarkSent(codeRecord.code, 'SHARE').catch(() => {});
        setStatusFeedback(`ส่งคีย์ ${codeRecord.code} ให้ลูกค้าเรียบร้อยแล้ว`);
        return;
      } catch {
        // User cancelled or blocked inside iframe -> copy instead
      }
    }
    await handleCopy(
      deliveryMessage,
      'share-fallback',
      'คัดลอกข้อความ + ลิงก์ส่งคีย์แล้ว นำไปวางในแชทได้เลย',
      'SHARE'
    );
  };

  const handleDownloadQr = async () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `BWJ-KEY-${codeRecord.code}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    await onMarkSent(codeRecord.code, 'QR').catch(() => {});
    setStatusFeedback(`ดาวน์โหลดรูป QR Code สำหรับคีย์ ${codeRecord.code} แล้ว`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-emerald-500/40 carbon-panel shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-emerald-500/20 carbon-black-surface px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <Send className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                ส่งคีย์ให้ลูกค้า · {codeRecord.customerName}
              </h2>
              <p className="text-[11px] text-emerald-300">
                ใช้งานได้ {codeRecord.planDays} วัน · ลูกค้ากดลิงก์หรือสแกน QR เข้าแอปได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-emerald-500/25 bg-[#040906]/85 p-2 text-neutral-400 hover:text-white hover:border-emerald-400/50"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {statusFeedback && (
            <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-3.5 py-2.5 flex items-center gap-2 text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{statusFeedback}</span>
            </div>
          )}

          {/* Key & QR Top Card */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center rounded-xl border border-emerald-500/25 bg-[#040906]/90 p-4">
            <div className="sm:col-span-8 space-y-3">
              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">รหัสคีย์ของลูกค้า</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-xl sm:text-2xl font-bold tracking-wider text-emerald-300">
                    <KeyRound className="h-5 w-5 text-amber-400" />
                    {codeRecord.code}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        codeRecord.code,
                        'key-only',
                        `คัดลอกรหัส ${codeRecord.code} แล้ว`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-[#07130D] hover:border-emerald-400/50 px-2.5 py-1 text-[11px] font-semibold text-neutral-200"
                  >
                    {copiedId === 'key-only' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>คัดลอกคีย์</span>
                  </button>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">
                  ลิงก์เข้าใช้งานอัตโนมัติ (Magic Link · กดแล้วเข้าแอปเลย)
                </span>
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#07130D] px-2.5 py-2">
                  <Link2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <code className="font-mono-num text-[11px] text-emerald-300 truncate flex-1 select-all">
                    {magicLink}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        magicLink,
                        'magic-link',
                        'คัดลอกลิงก์กดเข้าแอปอัตโนมัติแล้ว',
                        'LINK'
                      )
                    }
                    className="shrink-0 rounded bg-emerald-500/20 hover:bg-emerald-500/30 px-2 py-1 text-[10px] font-bold text-emerald-200"
                  >
                    {copiedId === 'magic-link' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                  </button>
                </div>
              </div>

              {apkDownloadUrl && (
                <div>
                  <span className="text-[11px] text-neutral-400 block mb-1">
                    ลิงก์โหลด / อัปเดตแอป Android (.APK ทับตัวเก่าได้)
                  </span>
                  <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#07130D] px-2.5 py-2">
                    <Download className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <code className="font-mono-num text-[11px] text-emerald-200 truncate flex-1 select-all">
                      {apkDownloadUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          apkDownloadUrl,
                          'apk-link',
                          'คัดลอกลิงก์โหลด/อัปเดต APK แล้ว'
                        )
                      }
                      className="shrink-0 rounded bg-emerald-500/20 hover:bg-emerald-500/30 px-2 py-1 text-[10px] font-bold text-emerald-200"
                    >
                      {copiedId === 'apk-link' ? 'คัดลอกแล้ว' : 'คัดลอก APK'}
                    </button>
                  </div>
                </div>
              )}

              {codeRecord.sentAtMs && (
                <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    ส่งให้ลูกค้าแล้ว ({codeRecord.sentChannel || 'SHARE'}) เมื่อ{' '}
                    {new Date(codeRecord.sentAtMs).toLocaleString('th-TH', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </p>
              )}
            </div>

            {/* QR Code */}
            <div className="sm:col-span-4 flex flex-col items-center justify-center gap-2 border-t sm:border-t-0 sm:border-l border-emerald-500/20 pt-3 sm:pt-0 sm:pl-3">
              {qrDataUrl ? (
                <div className="rounded-xl bg-white p-2 shadow-md">
                  <img
                    src={qrDataUrl}
                    alt={`QR ${codeRecord.code}`}
                    className="h-28 w-28 object-contain"
                  />
                </div>
              ) : (
                <div className="h-32 w-32 rounded-xl border border-dashed border-emerald-500/30 flex items-center justify-center text-neutral-500">
                  <QrCode className="h-8 w-8" />
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleDownloadQr()}
                disabled={!qrDataUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-[#07130D] hover:border-emerald-400/50 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>บันทึกรูป QR</span>
              </button>
            </div>
          </div>

          {/* 1-Tap Send Buttons */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-300">เลือกช่องทางส่งคีย์ให้ลูกค้า</span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGuide}
                  onChange={(e) => setIncludeGuide(e.target.checked)}
                  className="rounded border-emerald-500/35 bg-[#040906] accent-emerald-500"
                />
                <span>แนบวิธีติดตั้งแอปลงมือถือในข้อความ</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a
                href={lineShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleMarkLineSent}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#06C755] hover:bg-[#05b34c] px-3 py-2.5 font-bold text-white transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>ส่งทาง LINE</span>
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>

              <a
                href={smsShareUrl}
                onClick={handleMarkSmsSent}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2.5 font-bold text-amber-200 transition-colors"
              >
                <MessageSquare className="h-4 w-4" />
                <span>ส่ง SMS</span>
              </a>

              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2.5 font-bold text-emerald-200 transition-colors"
              >
                <Share2 className="h-4 w-4" />
                <span>แชร์แอปอื่น</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    deliveryMessage,
                    'full-msg',
                    'คัดลอกข้อความพร้อมส่งให้ลูกค้าแล้ว',
                    'COPY'
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2.5 font-bold text-[#04110A] transition-colors"
              >
                {copiedId === 'full-msg' ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>คัดลอกข้อความส่ง</span>
              </button>
            </div>
          </div>

          {/* Preview Message */}
          <div>
            <span className="block text-[11px] text-neutral-400 mb-1.5">
              ตัวอย่างข้อความที่จะส่งถึงลูกค้า:
            </span>
            <pre className="whitespace-pre-wrap rounded-xl border border-emerald-500/20 bg-[#040906]/90 p-3 font-sans text-[11px] leading-relaxed text-neutral-200 select-all">
              {deliveryMessage}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
