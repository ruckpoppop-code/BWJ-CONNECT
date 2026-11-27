import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Clock,
  KeyRound,
  LogOut,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { useAccess } from './AccessProvider';

export const AccessExpiredScreen: React.FC = () => {
  const { session, systemConfig, accessState, enterWithCode, refreshSession, signOut } =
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
    const clean = newCode.trim().toUpperCase();
    if (clean.length < 4) {
      setErrorMsg('กรุณากรอกรหัสใหม่ที่ได้รับจากแอดมิน');
      return;
    }
    setChecking(true);
    try {
      await enterWithCode(clean);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถใช้รหัสนี้ได้');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F3F4F6] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#12141A] p-6 space-y-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-red-500/40 bg-red-500/15 p-3 text-red-400 shrink-0">
            {isSuspended ? (
              <Ban className="h-6 w-6" />
            ) : (
              <Clock className="h-6 w-6" />
            )}
          </div>
          <div>
            <h1 className="font-display text-lg font-bold text-white">
              {isSuspended
                ? 'รหัสนี้ถูกระงับการใช้งาน'
                : `ครบกำหนดใช้งาน ${accessState.planDays} วันแล้ว`}
            </h1>
            <p className="text-xs text-neutral-400 mt-1 font-mono-num">
              รหัส: {session?.code} ({session?.customerName})
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#252A34] bg-[#0B0D12] p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-neutral-400">สถานะปัจจุบัน</span>
            <span className="font-bold text-red-400">
              {isSuspended ? 'ถูกระงับ (Suspended)' : 'หมดอายุการใช้งาน (Expired)'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-neutral-400">วันครบกำหนด</span>
            <span className="font-mono-num text-neutral-200">{expiredDateText}</span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3.5 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
          <MessageCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {systemConfig?.contactText ||
              'กรุณาทักข้อความมาหาแอดมินเพื่อขอต่ออายุหรือรับรหัสใหม่ 10 วัน'}
          </span>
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
            กรอกรหัสใหม่ที่แอดมินส่งให้
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="renew-code-input"
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                placeholder="BWJ-XXXX-XXXX"
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] pl-9 pr-3 py-2 font-mono-num text-xs font-bold text-cyan-300 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-2 text-xs font-bold text-[#0A0B0E]"
            >
              <span>ใช้รหัสใหม่</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleRefresh}
            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-4 py-2 text-xs font-bold text-cyan-200 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            <span>แอดมินต่ออายุแล้ว (รีเฟรช)</span>
          </button>

          <button
            type="button"
            onClick={signOut}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#252A34] bg-[#0A0B0E] hover:border-red-500/40 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>กลับหน้ากรอกรหัส</span>
          </button>
        </div>
      </div>
    </div>
  );
};
