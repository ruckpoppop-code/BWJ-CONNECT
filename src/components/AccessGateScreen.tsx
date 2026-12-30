import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Link2,
  Lock,
  Megaphone,
  MessageCircle,
  Phone,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  AccessBootstrapInfo,
  checkPendingRequestStatus,
  fetchAccessBootstrap,
  getSafeLineGroupUrl,
  getShareableAppUrl,
  requestAccessPermission,
} from '../lib/accessClient';
import { looksLikePhoneInput, sanitizeAccessInput, useAccess } from './AccessProvider';
import { PWAInstallButton } from './PWAInstallButton';
import { useHideSignatureMode } from '../hooks/usePWAInstall';
import { getRoomCodeFromUrl } from '../lib/giornoLiveChannel';
import { BwjAnimatedLogo } from './BwjAnimatedLogo';
import { NewYearAnnouncementBanner } from './NewYearAnnouncementBanner';

type GateTab = 'CUSTOMER' | 'ADMIN';

export const AccessGateScreen: React.FC = () => {
  const {
    enterAuto,
    claimAdmin,
    enterAsAdmin,
    autoKeyError,
    clearAutoKeyError,
    rememberKey,
    setRememberKey,
    forgetSavedKey,
  } = useAccess();
  const [hideSignature] = useHideSignatureMode();
  const pendingRoomCode = typeof window !== 'undefined' ? getRoomCodeFromUrl() : '';

  const [tab, setTab] = useState<GateTab>(pendingRoomCode ? 'ADMIN' : 'CUSTOMER');
  const [bootstrap, setBootstrap] = useState<AccessBootstrapInfo | null>(null);

  const [hasSavedKey, setHasSavedKey] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return (
          window.localStorage.getItem('bwj_remember_login_key') !== 'false' &&
          Boolean(window.localStorage.getItem('bwj_saved_login_key'))
        );
      } catch {
        return false;
      }
    }
    return false;
  });

  const [accessInput, setAccessInput] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const shouldRemember = window.localStorage.getItem('bwj_remember_login_key') !== 'false';
        const stored = shouldRemember ? window.localStorage.getItem('bwj_saved_login_key') : null;
        if (stored) return sanitizeAccessInput(stored);
      } catch {
        // ignore
      }
    }
    return '';
  });
  const [customerName, setCustomerName] = useState('');

  // Admin inputs
  const [adminPasscode, setAdminPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestSentMsg, setRequestSentMsg] = useState<string | null>(null);
  const [waitingKeyTarget, setWaitingKeyTarget] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [copiedRequest, setCopiedRequest] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (autoKeyError) {
      setErrorMsg(autoKeyError);
    }
  }, [autoKeyError]);

  useEffect(() => {
    fetchAccessBootstrap()
      .then((info) => setBootstrap(info))
      .catch(() => {
        // Fallback defaults handled gracefully
      });
  }, []);

  // Poll pending request approval so when admin sends a key or approves phone, customer enters automatically
  useEffect(() => {
    if (!waitingKeyTarget) return;
    let active = true;
    const checkNow = async () => {
      try {
        const st = await checkPendingRequestStatus(waitingKeyTarget);
        if (!active) return;
        if (st.status === 'APPROVED') {
          const targetKey = st.issuedCode || waitingKeyTarget;
          setWaitingKeyTarget(null);
          setRequestSentMsg(
            st.issuedCode
              ? `แอดมินอนุมัติและส่งคีย์ ${st.issuedCode} ให้คุณแล้ว! กำลังเข้าสู่ระบบ...`
              : 'แอดมินอนุมัติสิทธิ์ให้คุณแล้ว! กำลังเข้าสู่ระบบ...'
          );
          await enterAuto(targetKey, customerName.trim());
        } else if (st.status === 'REJECTED') {
          setWaitingKeyTarget(null);
          setRequestSentMsg(null);
          setErrorMsg('คำขอสิทธิ์นี้ถูกปฏิเสธ กรุณาทักแชทติดต่อแอดมินโดยตรง');
        }
      } catch {
        // Ignore transient poll error
      }
    };

    const timer = window.setInterval(() => {
      void checkNow();
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [waitingKeyTarget, enterAuto, customerName]);

  const shareUrl = getShareableAppUrl(bootstrap?.shareUrl);
  const apkDownloadUrl = bootstrap?.apkDownloadUrl?.trim() || '';
  const iosInstallUrl = bootstrap?.iosInstallUrl?.trim() || '';
  const lineGroupUrl = getSafeLineGroupUrl(bootstrap?.lineGroupUrl);
  const [copiedApkLink, setCopiedApkLink] = useState(false);
  const contactText =
    bootstrap?.contactText ||
    'ทักข้อความหาแอดมินเพื่อลงทะเบียนเบอร์โทรถาวร หรือขอรับรหัสเข้าใช้งาน';
  const maintenanceClosed = bootstrap?.maintenanceClosed ?? false;
  const maintenanceBannerTitle =
    bootstrap?.maintenanceBannerTitle?.trim() || 'ป้ายประกาศปิดปรับปรุงระบบชั่วคราว';
  const maintenanceBannerMessage =
    bootstrap?.maintenanceBannerMessage?.trim() ||
    'ปิดระบบการใช้งานทุกรหัสชั่วคราว · เปิดใช้งานวันอาทิตย์ เวลา 21.00 น. (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)';

  const handleCopyRequestMessage = () => {
    const msg = 'สวัสดีครับ ขอรับสิทธิ์ / รหัสเข้าใช้งาน BWJ REMAP ครับ';
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedRequest(true);
    window.setTimeout(() => setCopiedRequest(false), 2000);
  };

  const handleCopyShareLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyApkLink = () => {
    if (!apkDownloadUrl) return;
    navigator.clipboard?.writeText(apkDownloadUrl).catch(() => {});
    setCopiedApkLink(true);
    window.setTimeout(() => setCopiedApkLink(false), 2000);
  };

  const handleRequestAccess = async () => {
    if (requesting) return;
    const clean = sanitizeAccessInput(accessInput);
    if (clean.length < 4) {
      setErrorMsg('กรุณากรอกเบอร์โทรศัพท์หรือรหัสที่ต้องการส่งคำขอสิทธิ์');
      return;
    }
    setRequesting(true);
    setErrorMsg(null);
    clearAutoKeyError();
    setRequestSentMsg(null);
    try {
      const res = await requestAccessPermission(clean, customerName.trim());
      setWaitingKeyTarget(clean);
      setRequestSentMsg(
        (res.message || 'ส่งคำขออนุมัติสิทธิ์ให้แอดมินเรียบร้อยแล้ว!') +
          ' (ระบบจะอัปเดตและเข้าแอปให้อัตโนมัติทันทีที่แอดมินกดอนุมัติ)'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ส่งคำขอไม่สำเร็จ');
    } finally {
      setRequesting(false);
    }
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    clearAutoKeyError();
    setRequestSentMsg(null);
    const clean = sanitizeAccessInput(accessInput);
    if (clean.length < 4) {
      setErrorMsg('กรุณากรอกเบอร์โทรศัพท์ที่ลงทะเบียน หรือรหัสเข้าใช้งาน');
      return;
    }

    setSubmitting(true);
    try {
      await enterAuto(clean, customerName.trim(), { remember: rememberKey });
      setHasSavedKey(rememberKey);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'เบอร์โทรหรือรหัสเข้าใช้งานไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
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
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#0b1f16] via-[#040c08] to-[#020504] text-[#F3F4F6] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-emerald-500/35 bg-[#050d09]/95 shadow-[0_30px_70px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl overflow-hidden ring-1 ring-emerald-500/20">
        {/* Top ECU Circular Brand Header */}
        <div className="bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.18),_#050d09_70%)] border-b border-emerald-500/25 px-6 pt-6 pb-5 flex flex-col items-center text-center gap-3.5">
          {!hideSignature && <BwjAnimatedLogo size="md" />}
          <div className="space-y-1">
            <div className="text-[11px] font-mono-num font-bold uppercase tracking-wider text-emerald-300/90">
              ECU Studio · K-Line Secure
            </div>
            <h1 className="font-display text-xl font-bold tracking-tight text-white">
              {hideSignature ? 'RemapOTG · ECU Studio' : 'RemapOTG — BWJ REMAP'}
            </h1>
            <p className="text-xs text-neutral-300 font-medium">
              กรอกเบอร์สมาชิก (ใช้ถาวร) หรือรหัสจากแอดมิน · ล็อกอินอโต้อัตโนมัติ
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <NewYearAnnouncementBanner variant="compact" />
          {pendingRoomCode && (
            <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/50 p-3.5 space-y-1 text-xs">
              <div className="font-bold text-emerald-200 flex items-center justify-between gap-2">
                <span>กำลังเชื่อมเข้าห้องดูค่าสดอีกจอ (แอดมิน)</span>
                <span className="font-mono-num text-sm tracking-widest text-emerald-300 font-extrabold">
                  {pendingRoomCode}
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/85">
                กรุณากรอกรหัสแอดมินด้านล่างเพื่อเข้าสู่ระบบ จากนั้นหน้าจอจะเชื่อมเข้าห้อง {pendingRoomCode} ให้อัตโนมัติ
              </p>
            </div>
          )}

          {/* Prominent Maintenance / Reopening Announcement Banner */}
          {maintenanceClosed && (
            <div className="rounded-xl border-2 border-amber-400/70 bg-gradient-to-br from-red-950/80 via-[#1a0d08]/95 to-amber-950/60 p-4 space-y-2.5 shadow-[0_0_30px_-8px_rgba(245,158,11,0.45)]">
              <div className="flex items-start gap-2.5">
                <div className="rounded-lg bg-amber-500/20 border border-amber-400/50 p-2 text-amber-300 shrink-0">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded bg-red-500/25 border border-red-400/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-200">
                    <Lock className="h-3 w-3" />
                    <span>ประกาศปิดระบบชั่วคราว</span>
                  </span>
                  <h2 className="font-display text-sm sm:text-base font-bold text-amber-200 leading-snug">
                    {maintenanceBannerTitle}
                  </h2>
                </div>
              </div>

              <div className="rounded-lg border border-amber-400/40 bg-black/45 px-3 py-2.5 space-y-1">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <CalendarClock className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>เปิดใช้งานวันอาทิตย์ เวลา 21.00 น.</span>
                </p>
                <p className="text-xs font-semibold text-emerald-300 leading-relaxed">
                  (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)
                </p>
                <p className="text-[11px] text-amber-100/90 leading-relaxed pt-0.5">
                  {maintenanceBannerMessage}
                </p>
              </div>
            </div>
          )}

          {/* Quick 1-Tap Mobile Install right at top */}
          <PWAInstallButton variant="card" />

          {(apkDownloadUrl || iosInstallUrl) && (
            <div className="space-y-2">
              {apkDownloadUrl && (
                <div className="flex items-stretch gap-2">
                  <a
                    href={apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2.5 text-xs font-bold text-emerald-200 transition-colors"
                  >
                    <Download className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>ติดตั้ง / อัปเดตทับตัวเก่า (Android .APK)</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyApkLink}
                    title="คัดลอกลิงก์โหลด APK"
                    className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-500/30 bg-[#040906]/90 hover:border-emerald-400/55 px-3 text-[11px] font-semibold text-emerald-200 transition-colors shrink-0"
                  >
                    {copiedApkLink ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span className="hidden sm:inline">{copiedApkLink ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                  </button>
                </div>
              )}
              {iosInstallUrl && (
                <a
                  href={iosInstallUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-bold text-sky-200 transition-colors"
                >
                  <Smartphone className="h-4 w-4 text-sky-300 shrink-0" />
                  <span>ติดตั้ง / อัปเดตบน iPhone / iPad (iOS)</span>
                </a>
              )}
            </div>
          )}

          {/* Switch Tabs */}
          <div className="grid grid-cols-2 rounded-lg border border-emerald-500/25 bg-[#040906]/90 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('CUSTOMER');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                tab === 'CUSTOMER'
                  ? 'bg-emerald-500 text-[#030605]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              เข้าใช้งาน (เบอร์โทร / รหัส)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('ADMIN');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                tab === 'ADMIN'
                  ? 'bg-amber-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {bootstrap && !bootstrap.adminConfigured
                ? 'ตั้งรหัสแอดมินครั้งแรก'
                : 'สำหรับแอดมิน (จัดการสิทธิ์)'}
            </button>
          </div>

          {requestSentMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3 flex items-start gap-2.5 text-xs text-emerald-200 leading-relaxed">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{requestSentMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 space-y-3 text-xs text-red-200 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {!maintenanceClosed && (
                <button
                  type="button"
                  disabled={requesting}
                  onClick={handleRequestAccess}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-xs font-bold text-[#04110A] transition-colors"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>{requesting ? 'กำลังส่งคำขอ...' : 'ส่งคำขออนุมัติสิทธิ์ให้แอดมินทันที'}</span>
                </button>
              )}
            </div>
          )}

          {tab === 'CUSTOMER' ? (
            <div className="space-y-4">
              <form onSubmit={handleCustomerSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="access-code-input"
                    className="block text-xs font-medium text-neutral-300 mb-1.5"
                  >
                    {looksLikePhoneInput(accessInput) || accessInput.length <= 10
                      ? 'เบอร์โทรศัพท์สมาชิกถาวร (9-10 หลัก)'
                      : 'รหัสเข้าใช้งาน (BWJ-XXXX-XXXX)'}
                  </label>
                  <div className="relative">
                    {looksLikePhoneInput(accessInput) || accessInput.length <= 10 ? (
                      <Phone className="h-4 w-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    ) : (
                      <KeyRound className="h-4 w-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    )}
                    <input
                      id="access-code-input"
                      type="text"
                      required
                      maxLength={32}
                      value={accessInput}
                      onChange={(e) => {
                        const val = sanitizeAccessInput(e.target.value);
                        setAccessInput(val.toUpperCase());
                      }}
                      placeholder={
                        looksLikePhoneInput(accessInput) || accessInput.length <= 10
                          ? 'เช่น 0840473982 หรือเบอร์โทรศัพท์'
                          : 'เช่น BWJ-XXXX-XXXX'
                      }
                      className="w-full rounded-lg border border-emerald-500/35 bg-[#040906]/90 pl-9 pr-3 py-2.5 font-mono-num text-sm font-bold tracking-wider text-emerald-300 placeholder:text-neutral-500 placeholder:font-normal placeholder:tracking-normal focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-neutral-400">
                    {looksLikePhoneInput(accessInput) || accessInput.length <= 10
                      ? 'เบอร์ถาวรใช้งานได้ต่อเนื่องไม่จำกัดวัน · ล็อกอินอโต้อัตโนมัติ'
                      : 'คีย์ประจำเครื่อง 1 รหัสใช้งานต่อเนื่อง · ผูกประจำเครื่อง'}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="access-shop-name-input"
                    className="block text-[11px] font-medium text-neutral-400 mb-1"
                  >
                    ชื่อร้าน / ชื่อช่าง (ไม่บังคับ — ใช้กรณีส่งคำขอสิทธิ์ให้แอดมิน)
                  </label>
                  <div className="relative">
                    <Store className="h-4 w-4 text-emerald-400/80 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="access-shop-name-input"
                      type="text"
                      maxLength={80}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="กรอกชื่อร้าน / ชื่ออู่ของคุณ (ถ้ามี)..."
                      className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rememberKey}
                    onClick={() => {
                      const next = !rememberKey;
                      setRememberKey(next);
                      if (!next) {
                        setHasSavedKey(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 text-left text-xs font-semibold text-neutral-200 hover:text-white transition-colors min-h-[32px]"
                  >
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded border transition-colors shrink-0 ${
                        rememberKey
                          ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                          : 'border-neutral-600 bg-transparent text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                    <span>
                      จดจำรหัสไว้เข้าใช้งานอัตโนมัติ
                      <span className="block text-[10px] font-normal text-neutral-400">
                        {rememberKey
                          ? 'เปิดแอปครั้งหน้าจะเข้าสู่ระบบให้อัตโนมัติ (คีย์ >15 วันตรวจสอบตลอดเวลา)'
                          : 'ไม่บันทึกรหัสไว้ในเครื่องนี้'}
                      </span>
                    </span>
                  </button>

                  {hasSavedKey && (
                    <button
                      type="button"
                      onClick={() => {
                        forgetSavedKey();
                        setAccessInput('');
                        setHasSavedKey(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-700 hover:border-red-400/50 hover:text-red-300 px-2 py-1 text-[10px] font-medium text-neutral-400 transition-colors shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>ล้างที่จำไว้</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#030605] bg-emerald-500 hover:bg-emerald-400 transition-colors"
                >
                  <span>
                    {submitting
                      ? 'กำลังตรวจสอบสิทธิ์...'
                      : looksLikePhoneInput(accessInput) || accessInput.length <= 10
                      ? 'เข้าสู่ระบบด้วยเบอร์ถาวร'
                      : 'เข้าใช้งานด้วยรหัสคีย์'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {/* Contact Admin & 59 Baht/day Trial via LINE */}
              <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 p-3 space-y-2.5 text-xs">
                <a
                  href={lineGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#030605] transition-colors shadow-md shadow-emerald-500/20"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>ทดลองใช้งานวันละ 59 บาท (ทัก LINE แอดมิน)</span>
                </a>

                <a
                  href={lineGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-4 py-2 text-xs font-bold text-white transition-colors shadow-md shadow-[#06C755]/20"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>เข้าแชทกลุ่ม LINE (สอบถาม · แจ้งต่ออายุ)</span>
                </a>

                <div className="flex items-start gap-2">
                  <MessageCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-neutral-300 leading-relaxed">{contactText}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyRequestMessage}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-[11px] font-semibold text-emerald-200 transition-colors"
                  >
                    {copiedRequest ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>คัดลอกข้อความแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>คัดลอกข้อความทักแอดมิน</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#050b08] hover:border-emerald-400/45 px-3 py-2 text-[11px] font-medium text-neutral-300 transition-colors"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-300">คัดลอกลิงก์แอปแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                        <span>คัดลอกลิงก์ส่งให้เพื่อน</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAdminSubmit} className="space-y-3.5">
              {bootstrap && !bootstrap.adminConfigured ? (
                <div className="rounded-xl border border-amber-500/45 bg-amber-950/30 p-3 text-xs text-amber-200 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    ตั้งรหัสผ่านสำหรับแอดมินครั้งแรก เพื่อใช้สร้างรหัสเข้าใช้งานส่งให้ลูกค้าที่ทักเข้ามา
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/25 bg-[#040906]/90 p-3 text-xs text-neutral-300 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    เข้าสู่ระบบแอดมินเพื่อกดสร้างรหัสส่งให้ลูกค้า ต่ออายุ หรือระงับรหัส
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
                    className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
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
                      className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#04110A] transition-colors"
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
