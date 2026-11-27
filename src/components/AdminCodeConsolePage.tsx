import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  KeyRound,
  Link2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  AccessCodeRecord,
  AdminAuditLogRecord,
  adminCreateAccessCode,
  adminExtendAccessCode,
  adminFetchOverview,
  adminSaveSystemPolicy,
  adminSetCodeStatus,
  adminUpdateCodeNote,
} from '../lib/accessClient';
import { useAccess } from './AccessProvider';

type AdminTab = 'CODES' | 'POLICY' | 'AUDIT';
type StatusFilter = 'ALL' | 'WAITING' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'SUSPENDED';

function formatDateTh(ms: number | null | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function formatRemainingTime(remainingMs: number): string {
  if (remainingMs <= 0) return 'หมดอายุแล้ว';
  const days = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
  const hours = Math.floor((remainingMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));
  if (days > 0) return `${days} วัน ${hours} ชม.`;
  if (hours > 0) return `${hours} ชม. ${mins} นาที`;
  return `${mins} นาที`;
}

export const AdminCodeConsolePage: React.FC = () => {
  const { accessState, systemConfig, shareUrl, refreshSession } = useAccess();

  const [activeTab, setActiveTab] = useState<AdminTab>('CODES');
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create new code form
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCodeDays, setNewCodeDays] = useState<number>(10);
  const [newCodeNote, setNewCodeNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [latestCreated, setLatestCreated] = useState<AccessCodeRecord | null>(null);

  // Filters & inline edit
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingNoteCode, setEditingNoteCode] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [customDaysInput, setCustomDaysInput] = useState<Record<string, number>>({});

  // System Policy form
  const [defaultDays, setDefaultDays] = useState<number>(10);
  const [contactText, setContactText] = useState<string>('');
  const [announcement, setAnnouncement] = useState<string>('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => {
    if (systemConfig) {
      setDefaultDays(systemConfig.defaultDays);
      setNewCodeDays(systemConfig.defaultDays);
      setContactText(systemConfig.contactText);
      setAnnouncement(systemConfig.announcement);
    }
  }, [systemConfig]);

  const loadOverview = useCallback(
    async (showSpinner = false) => {
      if (!accessState.isAdmin) return;
      if (showSpinner) setLoading(true);
      setErrorMsg(null);
      try {
        const res = await adminFetchOverview();
        setCodes(res.codes);
        setAuditLogs(res.adminLogs);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลรหัสได้'
        );
      } finally {
        setLoading(false);
      }
    },
    [accessState.isAdmin]
  );

  useEffect(() => {
    if (!accessState.isAdmin) return;
    void loadOverview(true);
    const timer = window.setInterval(() => {
      void loadOverview(false);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [accessState.isAdmin, loadOverview]);

  const nowMs = Date.now();

  const stats = useMemo(() => {
    let waiting = 0;
    let active = 0;
    let expiring = 0;
    let expiredOrSuspended = 0;
    codes.forEach((c) => {
      if (c.status === 'SUSPENDED') {
        expiredOrSuspended += 1;
      } else if (c.activatedAtMs === null || c.expiresAtMs === null) {
        waiting += 1;
      } else {
        const rem = c.expiresAtMs - nowMs;
        if (rem <= 0) {
          expiredOrSuspended += 1;
        } else {
          active += 1;
          if (rem <= 2 * 24 * 60 * 60 * 1000) expiring += 1;
        }
      }
    });
    return { total: codes.length, waiting, active, expiring, expiredOrSuspended };
  }, [codes, nowMs]);

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return codes.filter((c) => {
      const matches =
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.note.toLowerCase().includes(q);
      if (!matches) return false;

      const isWaiting = c.activatedAtMs === null || c.expiresAtMs === null;
      const rem = (c.expiresAtMs ?? 0) - nowMs;

      switch (statusFilter) {
        case 'WAITING':
          return c.status === 'ACTIVE' && isWaiting;
        case 'ACTIVE':
          return c.status === 'ACTIVE' && !isWaiting && rem > 0;
        case 'EXPIRING':
          return c.status === 'ACTIVE' && !isWaiting && rem > 0 && rem <= 2 * 24 * 60 * 60 * 1000;
        case 'EXPIRED':
          return c.status !== 'SUSPENDED' && !isWaiting && rem <= 0;
        case 'SUSPENDED':
          return c.status === 'SUSPENDED';
        default:
          return true;
      }
    });
  }, [codes, searchQuery, statusFilter, nowMs]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3200);
  };

  const copyText = (text: string, key: string, toast: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    notify(toast);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleShareDownloadLink = async () => {
    const shareTitle = 'RemapOTG — BWJ REMAP';
    const shareText = `ลิงก์ดาวน์โหลดแอป BWJ REMAP (เปิดใน Chrome/Safari แล้วกด "ติดตั้งแอปลงหน้าจอโฮม" ได้เลย)\n${shareUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        notify('เปิดหน้าต่างแชร์ลิงก์ดาวน์โหลดแล้ว');
        return;
      } catch {
        // User cancelled or Web Share blocked inside iframe -> fall back to clipboard
      }
    }
    copyText(shareUrl, 'share-url', 'คัดลอกลิงก์ดาวน์โหลดส่งให้เพื่อนแล้ว');
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await adminCreateAccessCode({
        customerName: newCustomerName.trim(),
        days: newCodeDays,
        note: newCodeNote.trim(),
      });
      setLatestCreated(created);
      setNewCustomerName('');
      setNewCodeNote('');
      await loadOverview(false);
      notify(`สร้างรหัส ${created.code} (${created.planDays} วัน) เรียบร้อยแล้ว`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'สร้างรหัสไม่สำเร็จ');
    } finally {
      setCreating(false);
    }
  };

  if (!accessState.isAdmin) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Admin Code Generator · ออกรหัสให้ลูกค้าที่ทักเข้ามา</span>
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            ระบบออกรหัสใช้งาน 10 วัน &amp; ตรวจสอบลูกค้า
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('CODES')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'CODES'
                  ? 'bg-amber-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>ออกรหัส &amp; ตรวจสอบ ({stats.total})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('POLICY')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'POLICY'
                  ? 'bg-cyan-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>ตั้งค่าวัน &amp; ช่องทางทัก</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('AUDIT')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'AUDIT'
                  ? 'bg-emerald-500 text-[#0A0B0E]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>ประวัติคำสั่ง</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              void loadOverview(false);
              void refreshSession();
              notify('อัปเดตข้อมูลล่าสุดแล้ว');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#12141A] hover:border-cyan-500/40 px-3 py-2 text-xs font-semibold text-neutral-200"
          >
            <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
            <span>รีเฟรช</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Shareable Friend Download Link Banner */}
      <section className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/30 via-[#12141A] to-[#12141A] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
              <Link2 className="h-4 w-4 shrink-0" />
              <span>ลิงก์ดาวน์โหลดแอปสำหรับส่งให้เพื่อน (ติดตั้งลงมือถือ Android / iPhone ได้ทันที)</span>
            </p>
            <p className="text-[11px] text-neutral-300">
              ส่งลิงก์นี้ให้เพื่อนเปิดผ่าน Chrome (Android) หรือ Safari (iPhone) แล้วกดปุ่ม &ldquo;ติดตั้งแอป&rdquo; ลงหน้าจอโฮมได้เลย
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <button
              type="button"
              onClick={() =>
                copyText(shareUrl, 'share-url', 'คัดลอกลิงก์ดาวน์โหลดแอปแล้ว')
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-2 font-bold text-[#0A0B0E] transition-colors"
            >
              {copiedKey === 'share-url' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>คัดลอกลิงก์ดาวน์โหลด</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareDownloadLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 font-bold text-emerald-200 transition-colors"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>แชร์ให้เพื่อน</span>
            </button>

            <button
              type="button"
              onClick={() =>
                copyText(
                  `ลิงก์ดาวน์โหลดแอป BWJ REMAP (RemapOTG):\n${shareUrl}\n\nวิธีติดตั้ง: เปิดลิงก์ใน Chrome (Android) หรือ Safari (iPhone) แล้วกดปุ่ม "ติดตั้งแอปลงมือถือ"\nติดตั้งเสร็จแล้วทักแชทขอรหัสใช้งาน ${defaultDays} วันได้เลยครับ`,
                  'share-invite',
                  'คัดลอกข้อความชวนโหลดแอป + วิธีติดตั้งแล้ว'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-[#0A0B0E] hover:border-cyan-400 px-3 py-2 font-semibold text-cyan-200 transition-colors"
            >
              {copiedKey === 'share-invite' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>คัดลอกข้อความชวนโหลด</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#252A34] bg-[#0A0B0E] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <code className="font-mono-num text-xs text-cyan-200 truncate select-all">
            {shareUrl}
          </code>
          <span className="text-[10px] font-mono-num uppercase text-emerald-400 shrink-0">
            PWA Ready
          </span>
        </div>

        <p className="text-[11px] text-amber-200/90 leading-relaxed">
          หากเปิดลิงก์ขึ้น <strong>404 Page not found</strong> แปลว่ายังไม่ได้กดเปิดเผยแพร่ (Share / Deploy): ให้กดปุ่ม <strong>Share</strong> หรือ <strong>Deploy</strong> มุมขวาบนของหน้าจอ Google AI Studio ก่อน แล้วจึงส่งลิงก์ที่ระบบสร้างให้เพื่อนใช้งานครับ
        </p>
      </section>

      {activeTab === 'CODES' && (
        <div className="space-y-5">
          {/* Quick 1-Click Code Generator */}
          <section className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/30 via-[#12141A] to-[#12141A] p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <PlusCircle className="h-4 w-4" />
              <span>สร้างรหัส 10 วันส่งให้ลูกค้าที่ทักเข้ามา</span>
            </div>

            <form
              onSubmit={handleCreateCode}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs"
            >
              <div className="md:col-span-4">
                <label className="block text-neutral-300 font-medium mb-1">
                  ชื่อลูกค้า / ชื่ออู่ (จะได้จำง่าย)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="เช่น ช่างเอก อยุธยา"
                  className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2.5 text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-neutral-300 font-medium mb-1">
                  จำนวนวันใช้งาน
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={newCodeDays}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setNewCodeDays(Number.isFinite(n) ? n : 10);
                  }}
                  className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2.5 font-mono-num font-bold text-cyan-300 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-neutral-300 font-medium mb-1">
                  หมายเหตุ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={newCodeNote}
                  onChange={(e) => setNewCodeNote(e.target.value)}
                  placeholder="เช่น ทักทาง Line / โอนแล้ว"
                  className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2.5 text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-[#0A0B0E] transition-colors"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>{creating ? 'กำลังสร้าง...' : 'ออกรหัสใหม่'}</span>
                </button>
              </div>
            </form>

            {latestCreated && (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-emerald-300 block">
                    รหัสใหม่พร้อมส่งให้ {latestCreated.customerName} ({latestCreated.planDays} วัน · เริ่มนับเมื่อลูกค้ากรอกครั้งแรก)
                  </span>
                  <p className="font-mono-num text-xl font-bold tracking-wider text-white">
                    {latestCreated.code}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        latestCreated.code,
                        `only-${latestCreated.code}`,
                        `คัดลอกรหัส ${latestCreated.code} แล้ว`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 hover:bg-emerald-500/30 px-3 py-2 font-bold text-emerald-200"
                  >
                    {copiedKey === `only-${latestCreated.code}` ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>คัดลอกรหัส</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `ลิงก์ดาวน์โหลดแอป BWJ REMAP:\n${shareUrl}\n\nรหัสเข้าใช้งาน (${latestCreated.planDays} วัน): ${latestCreated.code}\n(เปิดลิงก์ กดติดตั้งแอปลงมือถือ แล้วกรอกรหัสนี้ได้เลยครับ นับเวลา ${latestCreated.planDays} วันตั้งแต่เริ่มใช้งาน)`,
                        `msg-${latestCreated.code}`,
                        'คัดลอกลิงก์ดาวน์โหลด + รหัสส่งลูกค้าแล้ว'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-2 font-bold text-[#0A0B0E]"
                  >
                    {copiedKey === `msg-${latestCreated.code}` ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>คัดลอกลิงก์ + รหัสส่งแชทลูกค้า</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#252A34] bg-[#12141A] p-4">
              <span className="text-xs text-neutral-400">รหัสที่ออกทั้งหมด</span>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/15 p-4">
              <span className="text-xs text-cyan-300">รอเปิดใช้ (ยังไม่เริ่มนับ)</span>
              <p className="font-mono-num text-2xl font-bold text-cyan-300 mt-1">{stats.waiting}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4">
              <span className="text-xs text-emerald-300">กำลังใช้งาน (Active)</span>
              <p className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">{stats.active}</p>
            </div>
            <div className="rounded-xl border border-red-500/30 bg-red-950/15 p-4">
              <span className="text-xs text-red-300">หมดอายุ / ถูกระงับ</span>
              <p className="font-mono-num text-2xl font-bold text-red-400 mt-1">
                {stats.expiredOrSuspended}
              </p>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาด้วยรหัส BWJ-..., ชื่อลูกค้า หรือหมายเหตุ..."
                className="w-full rounded-lg border border-[#252A34] bg-[#12141A] pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#252A34] bg-[#12141A] p-1 text-xs">
              {(
                [
                  { id: 'ALL', label: 'ทั้งหมด' },
                  { id: 'WAITING', label: 'รอเปิดใช้' },
                  { id: 'ACTIVE', label: 'ใช้งานได้' },
                  { id: 'EXPIRING', label: 'ใกล้หมด' },
                  { id: 'EXPIRED', label: 'หมดอายุ' },
                  { id: 'SUSPENDED', label: 'ระงับ' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    statusFilter === f.id
                      ? 'bg-cyan-500 text-[#0A0B0E]'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Code List */}
          {loading ? (
            <div className="rounded-xl border border-[#252A34] bg-[#12141A] p-8 text-center text-xs text-neutral-400">
              กำลังโหลดรายการรหัสทั้งหมด...
            </div>
          ) : filteredCodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#252A34] bg-[#12141A] p-8 text-center text-xs text-neutral-400">
              ยังไม่มีรหัสที่ตรงกับเงื่อนไข — กดปุ่ม &ldquo;ออกรหัสใหม่&rdquo; ด้านบนเพื่อสร้างรหัส 10 วันให้ลูกค้าได้เลย
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredCodes.map((c) => {
                const isWaiting = c.activatedAtMs === null || c.expiresAtMs === null;
                const remMs = isWaiting ? c.planDays * 24 * 60 * 60 * 1000 : Math.max(0, (c.expiresAtMs ?? 0) - nowMs);
                const isExpired = !isWaiting && remMs <= 0;
                const isSusp = c.status === 'SUSPENDED';
                const isBusy = busyCode === c.code;
                const customVal = customDaysInput[c.code] ?? 10;

                return (
                  <div
                    key={c.code}
                    className="rounded-xl border border-[#252A34] bg-[#12141A] p-4 space-y-3"
                  >
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-sm font-bold tracking-wider text-cyan-300">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(c.code, `row-${c.code}`, `คัดลอกรหัส ${c.code} แล้ว`)
                            }
                            className="text-neutral-400 hover:text-cyan-300"
                            title="คัดลอกรหัส"
                          >
                            {copiedKey === `row-${c.code}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                `ลิงก์ดาวน์โหลดแอป BWJ REMAP:\n${shareUrl}\n\nรหัสเข้าใช้งาน (${c.planDays} วัน): ${c.code}`,
                                `invite-${c.code}`,
                                `คัดลอกลิงก์ + รหัส ${c.code} แล้ว`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200"
                            title="คัดลอกลิงก์ดาวน์โหลดพร้อมรหัสนี้ส่งให้เพื่อน"
                          >
                            {copiedKey === `invite-${c.code}` ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Link2 className="h-3 w-3" />
                            )}
                            <span>ส่งลิงก์+รหัส</span>
                          </button>
                          <span className="text-xs font-semibold text-white">
                            {c.customerName}
                          </span>

                          {isSusp ? (
                            <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              ถูกระงับ
                            </span>
                          ) : isWaiting ? (
                            <span className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 font-mono-num">
                              รอเปิดใช้ ({c.planDays} วัน)
                            </span>
                          ) : isExpired ? (
                            <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              หมดอายุแล้ว
                            </span>
                          ) : (
                            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 font-mono-num">
                              <Clock className="inline h-3 w-3 mr-1" />
                              เหลือ {formatRemainingTime(remMs)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-num text-neutral-400">
                          <span>สร้างเมื่อ: {formatDateTh(c.createdAtMs)}</span>
                          <span>เปิดใช้ครั้งแรก: {formatDateTh(c.activatedAtMs)}</span>
                          <span>เข้าล่าสุด: {formatDateTh(c.lastUsedAtMs)}</span>
                          {!isWaiting && (
                            <span className="text-cyan-300">
                              หมดอายุ: {formatDateTh(c.expiresAtMs)} ({c.planDays} วัน)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-xs">
                        <div className="flex items-center rounded-lg border border-[#252A34] bg-[#0A0B0E] overflow-hidden">
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={customVal}
                            onChange={(e) => {
                              const n = parseInt(e.target.value, 10);
                              setCustomDaysInput((prev) => ({
                                ...prev,
                                [c.code]: Number.isFinite(n) ? n : 10,
                              }));
                            }}
                            className="w-12 bg-transparent px-1.5 py-1.5 text-center font-mono-num text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyCode(c.code);
                              try {
                                await adminExtendAccessCode(c.code, customVal, false);
                                await loadOverview(false);
                                notify(`ต่ออายุ +${customVal} วันให้ ${c.code} แล้ว`);
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'ต่ออายุไม่สำเร็จ');
                              } finally {
                                setBusyCode(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500/30 border-l border-[#252A34] px-2.5 py-1.5 font-semibold text-emerald-200 disabled:opacity-50"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            <span>+{customVal} วัน</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            try {
                              await adminExtendAccessCode(c.code, defaultDays, true);
                              await loadOverview(false);
                              notify(`รีเซ็ตเป็น ${defaultDays} วันใหม่ให้ ${c.code} แล้ว`);
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'รีเซ็ตไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>รีเซ็ต {defaultDays} วัน</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            const next = isSusp ? 'ACTIVE' : 'SUSPENDED';
                            try {
                              await adminSetCodeStatus(c.code, next);
                              await loadOverview(false);
                              notify(
                                next === 'SUSPENDED'
                                  ? `ระงับรหัส ${c.code} แล้ว`
                                  : `ปลดระงับรหัส ${c.code} แล้ว`
                              );
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'เปลี่ยนสถานะไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold disabled:opacity-50 ${
                            isSusp
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                              : 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                          }`}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>{isSusp ? 'ปลดระงับ' : 'ระงับ'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (editingNoteCode === c.code) {
                              setEditingNoteCode(null);
                            } else {
                              setEditingNoteCode(c.code);
                              setNoteDraft(c.note || '');
                            }
                          }}
                          className="rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1.5 font-semibold text-neutral-300 hover:text-white"
                        >
                          หมายเหตุ
                        </button>
                      </div>
                    </div>

                    {c.note && editingNoteCode !== c.code && (
                      <p className="text-[11px] text-amber-300 border-t border-[#1E232D] pt-2">
                        หมายเหตุ: {c.note}
                      </p>
                    )}

                    {editingNoteCode === c.code && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#1E232D] pt-2.5">
                        <input
                          type="text"
                          maxLength={300}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="ใส่หมายเหตุของลูกค้าคนนี้..."
                          className="flex-1 min-w-[200px] rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            try {
                              await adminUpdateCodeNote(c.code, noteDraft);
                              setEditingNoteCode(null);
                              await loadOverview(false);
                              notify(`บันทึกหมายเหตุให้ ${c.code} แล้ว`);
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'บันทึกหมายเหตุไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-[#0A0B0E] hover:bg-cyan-400"
                        >
                          บันทึก
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNoteCode(null)}
                          className="rounded-lg border border-[#252A34] px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'POLICY' && (
        <section className="rounded-2xl border border-[#252A34] bg-[#12141A] p-5 sm:p-6 space-y-5 max-w-2xl">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              ตั้งค่าจำนวนวันเริ่มต้น &amp; ช่องทางทักขอรหัส
            </h2>
            <p className="text-xs text-neutral-400 mt-1">
              ข้อความช่องทางทักขอรหัสจะแสดงบนหน้าจอกรอกรหัสให้ลูกค้าทักมาขอรหัสกับคุณโดยตรง
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-neutral-300 mb-1.5">
                จำนวนวันเริ่มต้นต่อรหัส (วัน)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={defaultDays}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setDefaultDays(Number.isFinite(v) ? v : 10);
                  }}
                  className="w-28 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 font-mono-num text-sm font-bold text-cyan-300 focus:border-cyan-500 focus:outline-none"
                />
                <span className="text-neutral-400">วัน (ค่าแนะนำ: 10 วัน)</span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-300 mb-1.5">
                ช่องทางทักมาเอารหัส (เช่น Line ID, เพจ Facebook, เบอร์โทร)
              </label>
              <input
                type="text"
                maxLength={250}
                value={contactText}
                onChange={(e) => setContactText(e.target.value)}
                placeholder="เช่น ทัก Line @bwjremap หรือ Facebook ช่างบี..."
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-300 mb-1.5">
                ข้อความประกาศจากแอดมิน (แสดงในหน้าแจ้งเตือนของลูกค้าทุกคน)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                placeholder="เช่น แจ้งอัปเดตไฟล์จูนใหม่..."
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={savingPolicy}
              onClick={async () => {
                setSavingPolicy(true);
                try {
                  await adminSaveSystemPolicy({
                    defaultDays,
                    contactText,
                    announcement,
                  });
                  await refreshSession();
                  await loadOverview(false);
                  notify('บันทึกการตั้งค่าเรียบร้อยแล้ว');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
                } finally {
                  setSavingPolicy(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-[#0A0B0E] transition-colors"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{savingPolicy ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
            </button>
          </div>
        </section>
      )}

      {activeTab === 'AUDIT' && (
        <section className="rounded-2xl border border-[#252A34] bg-[#12141A] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1E232D] pb-3">
            <h2 className="font-display text-base font-bold text-white">
              ประวัติการออกรหัสและจัดการสิทธิ์ (ล่าสุด 60 รายการ)
            </h2>
            <span className="text-[11px] text-neutral-400 font-mono-num">Audit Log</span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-neutral-400">
              ยังไม่มีประวัติคำสั่ง
            </div>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-[#1E232D] bg-[#0B0D12] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-cyan-500/15 border border-cyan-500/35 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-cyan-300">
                        {log.action}
                      </span>
                      <span className="font-mono-num font-semibold text-white">
                        {log.targetCode}
                      </span>
                    </div>
                    <p className="text-neutral-300 text-[11px]">{log.detail}</p>
                  </div>
                  <div className="text-[10px] font-mono-num text-neutral-500 shrink-0">
                    {formatDateTh(log.createdAtMs)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
