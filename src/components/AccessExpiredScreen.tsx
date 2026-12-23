import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Clock,
  KeyRound,
  LogOut,
  Megaphone,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { getSafeLineGroupUrl } from '../lib/accessClient';
import { useAccess } from './AccessProvider';
import { BwjAnimatedLogo } from './BwjAnimatedLogo';

export const AccessExpiredScreen: React.FC = () => {
  const { session, systemConfig, accessState, enterAuto, refreshSession, signOut } =
    useAccess();
  const [newCode, setNewCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSuspended = accessState.isSuspended;
  const expiredDateText = session?.expiresAtMs
    ? new Date(session.expiresAtMs).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '-';

  const handleRefresh = async () => {
    setChecking(true);
    setErrorMsg(null);
    await refreshSession();
    setChecking(false);
  };

  const handleActivateNewCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const clean = newCode.trim();
    if (clean.length < 4) {
      setErrorMsg('กรุณากรอกเบอร์โทรสมาชิก หรือรหัสใหม่ที่ได้รับจากแอดมิน');
      return;
    }
    setChecking(true);
    try {
      await enterAuto(clean);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถใช้รหัสหรือเบอร์นี้ได้');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen text-[#F3F4F6] flex items-center justify-center p-4">
      <div className="carbon-panel w-full max-w-md rounded-2xl border border-red-500/40 p-6 space-y-5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)]">
        {systemConfig?.maintenanceClosed && (
          <div className="rounded-xl border border-amber-400/60 bg-amber-950/40 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-amber-200">
              <Megaphone className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                {systemConfig.maintenanceBannerTitle || 'ป้ายประกาศปิดปรับปรุงระบบชั่วคราว'}
              </span>
            </div>
            <p className="font-bold text-white">
              เปิดใช้งานวันอาทิตย์ เวลา 21.00 น.{' '}
              <span className="text-emerald-300">
                (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)
              </span>
            </p>
            <p className="text-[11px] text-amber-100/85">
              {systemConfig.maintenanceBannerMessage ||
                'ปิดระบบการใช้งานทุกรหัสชั่วคราว · เปิดใช้งานวันอาทิตย์ เวลา 21.00 น. (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)'}
            </p>
          </div>
        )}

        <div className="flex items-center gap-3.5">
          <BwjAnimatedLogo size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-red-400">
              {isSuspended ? (
                <Ban className="h-4 w-4 shrink-0" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" />
              )}
              <span className="text-[11px] font-bold uppercase tracking-wider">
                {isSuspended ? 'บัญชีถูกระงับ' : 'หมดอายุการใช้งาน'}
              </span>
            </div>
            <h1 className="font-display text-lg font-bold text-white leading-snug">
              {isSuspended
                ? 'สิทธิ์นี้ถูกระงับการใช้งาน'
                : `ครบกำหนดใช้งาน ${accessState.planDays} วันแล้ว`}
            </h1>
            <p className="text-xs text-neutral-400 mt-1 font-mono-num">
              บัญชี: {session?.phone || session?.code} ({session?.customerName})
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-[#050b08]/85 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-neutral-400">สถานะปัจจุบัน</span>
            <span className="font-bold text-red-400">
              {isSuspended ? 'ถูกระงับ (Suspended)' : 'หมดอายุการใช้งาน (Expired)'}
            </span>
          </div>
          {!session?.isPermanent && (
            <div className="flex items-center justify-between">
              <span className="text-neutral-400">วันครบกำหนด</span>
              <span className="font-mono-num text-neutral-200">{expiredDateText}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3.5 space-y-2.5 text-xs text-amber-200 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <MessageCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {systemConfig?.contactText ||
                'กรุณาทักข้อความมาหาแอดมินเพื่อขอต่ออายุหรือลงทะเบียนเบอร์โทรถาวร'}
            </span>
          </div>
          <a
            href={getSafeLineGroupUrl(systemConfig?.lineGroupUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-4 py-2 text-xs font-bold text-white transition-colors"
          >
            <MessageCircle className="h-4 w-4" />
            <span>เข้าแชทกลุ่ม LINE (แจ้งต่ออายุ)</span>
          </a>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 flex items-center gap-2 text-xs text-red-200">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleActivateNewCode} className="space-y-2.5">
          <label
            htmlFor="renew-code-input"
            className="block text-xs font-medium text-neutral-300"
          >
            กรอกเบอร์โทรถาวร หรือรหัสใหม่ที่แอดมินส่งให้
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="renew-code-input"
                type="text"
                value={newCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewCode(/[a-zA-Z]/.test(val) ? val.toUpperCase() : val);
                }}
                placeholder="08xxxxxxxx หรือ BWJ-XXXX-XXXX"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-3 py-2 font-mono-num text-xs font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-[#030605] transition-colors"
            >
              <span>เข้าใช้งาน</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleRefresh}
            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2 text-xs font-bold text-emerald-200 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            <span>แอดมินต่ออายุแล้ว (รีเฟรช)</span>
          </button>

          <button
            type="button"
            onClick={signOut}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#050b08]/85 hover:border-red-500/40 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>กลับหน้ากรอกรหัส</span>
          </button>
        </div>
      </div>
    </div>
  );
};
