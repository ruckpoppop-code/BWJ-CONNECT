import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Link2,
  MessageCircle,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  AccessBootstrapInfo,
  fetchAccessBootstrap,
  getShareableAppUrl,
} from '../lib/accessClient';
import { useAccess } from './AccessProvider';
import { PWAInstallButton } from './PWAInstallButton';

type GateTab = 'CUSTOMER' | 'ADMIN';

export const AccessGateScreen: React.FC = () => {
  const { enterWithCode, claimAdmin, enterAsAdmin } = useAccess();

  const [tab, setTab] = useState<GateTab>('CUSTOMER');
  const [bootstrap, setBootstrap] = useState<AccessBootstrapInfo | null>(null);

  // Customer inputs
  const [accessCode, setAccessCode] = useState('');
  const [customerName, setCustomerName] = useState('');

  // Admin inputs
  const [adminPasscode, setAdminPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedRequest, setCopiedRequest] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    fetchAccessBootstrap()
      .then((info) => setBootstrap(info))
      .catch(() => {
        // Fallback defaults handled gracefully
      });
  }, []);

  const defaultDays = bootstrap?.defaultDays ?? 10;
  const shareUrl = getShareableAppUrl(bootstrap?.shareUrl);
  const contactText =
    bootstrap?.contactText ||
    'ทักข้อความหาแอดมินเพื่อขอรับรหัสเข้าใช้งาน (ใช้งานได้ครั้งละ 10 วัน)';

  const handleCopyRequestMessage = () => {
    const msg = `สวัสดีครับ ขอรับรหัสเข้าใช้งานแอป BWJ REMAP (${defaultDays} วัน) ครับ`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedRequest(true);
    window.setTimeout(() => setCopiedRequest(false), 2000);
  };

  const handleCopyShareLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const clean = accessCode.trim().toUpperCase();
    if (clean.length < 4) {
      setErrorMsg('กรุณากรอกรหัสเข้าใช้งานที่ได้รับจากแอดมิน');
      return;
    }

    setSubmitting(true);
    try {
      await enterWithCode(clean, customerName.trim());
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'รหัสเข้าใช้งานไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanPass = adminPasscode.trim();
    if (cleanPass.length < 4) {
      setErrorMsg('กรุณากรอกรหัสแอดมินอย่างน้อย 4 ตัวอักษร');
      return;
    }

    const isClaimMode = bootstrap && !bootstrap.adminConfigured;
    if (isClaimMode && cleanPass !== confirmPasscode.trim()) {
      setErrorMsg('รหัสแอดมินทั้งสองช่องไม่ตรงกัน');
      return;
    }

    setSubmitting(true);
    try {
      if (isClaimMode) {
        await claimAdmin(cleanPass);
      } else {
        await enterAsAdmin(cleanPass);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'เข้าสู่ระบบแอดมินไม่สำเร็จ'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F3F4F6] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-cyan-500/35 bg-[#12141A] shadow-2xl overflow-hidden">
        {/* Top Banner */}
        <div className="bg-[#0D0F14] border-b border-[#252A34] px-6 py-5 flex items-center gap-3.5">
          <img
            src="/assets/aistudio/39114_0a5ea63f.jpg"
            alt="BWJ REMAP"
            className="h-12 w-auto rounded-lg object-contain border border-cyan-500/40 shrink-0"
          />
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-white">
              RemapOTG — BWJ REMAP
            </h1>
            <p className="text-xs text-cyan-400">
              เปิดใช้งานครั้งละ {defaultDays} วัน · กรอกรหัสที่ได้รับจากแอดมิน
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Switch Tabs */}
          <div className="grid grid-cols-2 rounded-lg border border-[#252A34] bg-[#0A0B0E] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('CUSTOMER');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                tab === 'CUSTOMER'
                  ? 'bg-cyan-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              กรอกรหัสใช้งาน ({defaultDays} วัน)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('ADMIN');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                tab === 'ADMIN'
                  ? 'bg-amber-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {bootstrap && !bootstrap.adminConfigured
                ? 'ตั้งรหัสแอดมินครั้งแรก'
                : 'สำหรับแอดมิน (ออกรหัส)'}
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'CUSTOMER' ? (
            <div className="space-y-4">
              {/* Contact Admin to Request Access Code */}
              <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/25 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <MessageCircle className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-white">
                      ยังไม่มีรหัส? ทักแชทมาขอรหัสเข้าใช้งานได้ที่เรา
                    </p>
                    <p className="text-cyan-100/90 leading-relaxed">{contactText}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRequestMessage}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors"
                >
                  {copiedRequest ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>คัดลอกข้อความทักขอรหัสแล้ว นำไปวางส่งแอดมินได้เลย</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>คัดลอกข้อความทักขอรหัส {defaultDays} วัน</span>
                    </>
                  )}
                </button>
              </div>

              <form onSubmit={handleCustomerSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="access-code-input"
                    className="block text-xs font-medium text-neutral-300 mb-1.5"
                  >
                    รหัสเข้าใช้งาน (ได้จากการทักขอแอดมิน)
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="access-code-input"
                      type="text"
                      required
                      maxLength={32}
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                      placeholder="เช่น BWJ-XXXX-XXXX"
                      className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] pl-9 pr-3 py-2.5 font-mono-num text-sm font-bold tracking-wider text-cyan-300 placeholder:text-neutral-500 placeholder:font-normal placeholder:tracking-normal focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="customer-name-input"
                    className="block text-xs font-medium text-neutral-300 mb-1.5"
                  >
                    ชื่อช่าง / ชื่ออู่ (ไม่บังคับ)
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="customer-name-input"
                      type="text"
                      maxLength={80}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="เช่น ช่างบี Remap"
                      className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#0A0B0E] transition-colors"
                >
                  <span>
                    {submitting ? 'กำลังตรวจสอบรหัส...' : `เข้าใช้งาน (${defaultDays} วัน)`}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {/* Install PWA & Share Download Link */}
              <div className="pt-2 border-t border-[#1E232D] space-y-2">
                <PWAInstallButton variant="card" />
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#252A34] bg-[#0A0B0E] hover:border-cyan-500/40 px-3 py-2 text-xs font-medium text-neutral-300 transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">คัดลอกลิงก์ดาวน์โหลดแอปแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5 text-cyan-400" />
                      <span>คัดลอกลิงก์ดาวน์โหลดส่งต่อให้เพื่อน</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAdminSubmit} className="space-y-3.5">
              {bootstrap && !bootstrap.adminConfigured ? (
                <div className="rounded-xl border border-amber-500/45 bg-amber-950/30 p-3 text-xs text-amber-200 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    ตั้งรหัสผ่านสำหรับแอดมินครั้งแรก เพื่อใช้สร้างรหัส 10 วันส่งให้ลูกค้าที่ทักเข้ามา
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-[#252A34] bg-[#0A0B0E] p-3 text-xs text-neutral-300 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    เข้าสู่ระบบแอดมินเพื่อกดสร้างรหัส 10 วันส่งให้ลูกค้า ต่ออายุ หรือระงับรหัส
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-passcode-input"
                  className="block text-xs font-medium text-neutral-300 mb-1.5"
                >
                  {bootstrap && !bootstrap.adminConfigured
                    ? 'ตั้งรหัสแอดมิน (อย่างน้อย 4 ตัว)'
                    : 'กรอกรหัสแอดมิน'}
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-passcode-input"
                    type="password"
                    required
                    minLength={4}
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {bootstrap && !bootstrap.adminConfigured && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-medium text-neutral-300 mb-1.5"
                  >
                    ยืนยันรหัสแอดมินอีกครั้ง
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-passcode-confirm"
                      type="password"
                      required
                      minLength={4}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#0A0B0E] transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {submitting
                    ? 'กำลังเข้าสู่ระบบ...'
                    : bootstrap && !bootstrap.adminConfigured
                    ? 'ตั้งรหัสแอดมินและเริ่มใช้งาน'
                    : 'เข้าสู่ระบบแอดมิน'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
