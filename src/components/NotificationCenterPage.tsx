import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Cable,
  CheckCheck,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Megaphone,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Thermometer,
  Zap,
} from 'lucide-react';
import {
  AccessCodeRecord,
  AdminAuditLogRecord,
  adminFetchOverview,
  getSafeLineGroupUrl,
} from '../lib/accessClient';
import { DtcFaultCode, EcuProfile, LiveTelemetrySample } from '../types/remap';
import { useAccess } from './AccessProvider';
import { IssueReportGroupPanel } from './IssueReportGroupPanel';

interface NotificationCenterPageProps {
  hasUnreadAnnouncement: boolean;
  onMarkAnnouncementRead: () => void;
  ecuProfile: EcuProfile;
  dtcCodes: DtcFaultCode[];
  klineConnected: boolean;
  klineHeaderSummary?: string;
  klineEcmId?: string;
  liveTelemetry: LiveTelemetrySample;
  onBackHome: () => void;
  onNavigateDtc: () => void;
  onNavigateTuning: () => void;
  onNavigateAdmin: () => void;
}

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

export const NotificationCenterPage: React.FC<NotificationCenterPageProps> = ({
  hasUnreadAnnouncement,
  onMarkAnnouncementRead,
  ecuProfile,
  dtcCodes,
  klineConnected,
  klineHeaderSummary,
  klineEcmId,
  liveTelemetry,
  onBackHome,
  onNavigateDtc,
  onNavigateTuning,
  onNavigateAdmin,
}) => {
  const { session, systemConfig, accessState } = useAccess();
  const [adminCodes, setAdminCodes] = useState<AccessCodeRecord[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminAuditLogRecord[]>([]);

  useEffect(() => {
    if (!accessState.isAdmin) {
      setAdminCodes([]);
      setAdminLogs([]);
      return;
    }

    let cancelled = false;
    const loadOverview = async () => {
      try {
        const res = await adminFetchOverview();
        if (!cancelled) {
          setAdminCodes(res.codes);
          setAdminLogs(res.adminLogs.slice(0, 8));
        }
      } catch {
        // Ignore transient poll failure
      }
    };
    void loadOverview();
    const timer = window.setInterval(() => {
      void loadOverview();
    }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [accessState.isAdmin]);

  const nowMs = Date.now();

  const adminCodeAlerts = useMemo(() => {
    if (!accessState.isAdmin) {
      return { expiring: [] as AccessCodeRecord[], expiredOrSuspended: [] as AccessCodeRecord[] };
    }
    const expiring: AccessCodeRecord[] = [];
    const expiredOrSuspended: AccessCodeRecord[] = [];

    adminCodes.forEach((c) => {
      if (c.status === 'SUSPENDED') {
        expiredOrSuspended.push(c);
        return;
      }
      if (c.activatedAtMs === null || c.expiresAtMs === null) return;
      const rem = c.expiresAtMs - nowMs;
      if (rem <= 0) {
        expiredOrSuspended.push(c);
      } else if (rem <= 2 * 24 * 60 * 60 * 1000) {
        expiring.push(c);
      }
    });

    return { expiring, expiredOrSuspended };
  }, [accessState.isAdmin, adminCodes, nowMs]);

  const announcementText = systemConfig?.announcement?.trim() || '';
  const highTempAlert = liveTelemetry.ectC >= 105;
  const lowBatteryAlert = liveTelemetry.batteryV > 0 && liveTelemetry.batteryV < 11.8;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <Bell className="h-3.5 w-3.5" />
            <span>Notification Center · ศูนย์แจ้งเตือนรหัสใช้งานและสถานะกล่อง ECU</span>
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            แจ้งเตือนระบบ &amp; สถานะรหัสใช้งาน
          </h1>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors self-start sm:self-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>กลับหน้าหลัก</span>
        </button>
      </div>

      {/* Admin Broadcast Announcement */}
      <section
        className={`carbon-panel rounded-2xl border p-5 space-y-3 ${
          announcementText
            ? hasUnreadAnnouncement
              ? 'border-emerald-400/70 shadow-[0_16px_40px_-15px_rgba(16,185,129,0.4)]'
              : 'border-emerald-500/35'
            : 'border-emerald-500/20'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`rounded-xl border p-2.5 shrink-0 ${
                announcementText
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-400'
              }`}
            >
              <Megaphone className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-white">
                  ประกาศจากแอดมิน
                </h2>
                {announcementText && hasUnreadAnnouncement && (
                  <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-[#030605]">
                    ประกาศใหม่
                  </span>
                )}
                {announcementText && !hasUnreadAnnouncement && (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <CheckCheck className="h-3 w-3" />
                    รับทราบแล้ว
                  </span>
                )}
              </div>
              {systemConfig?.updatedAtMs && (
                <p className="text-[11px] font-mono-num text-neutral-400">
                  อัปเดตเมื่อ: {formatDateTh(systemConfig.updatedAtMs)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {announcementText && hasUnreadAnnouncement && (
              <button
                type="button"
                onClick={onMarkAnnouncementRead}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold text-[#030605] transition-colors"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>รับทราบ / อ่านแล้ว</span>
              </button>
            )}
            {accessState.isAdmin && (
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors"
              >
                แก้ไขประกาศ / ออกรหัส
              </button>
            )}
          </div>
        </div>

        {announcementText ? (
          <div className="rounded-xl border border-emerald-500/25 bg-[#040906]/85 p-4 text-sm text-emerald-50 leading-relaxed whitespace-pre-line">
            {announcementText}
          </div>
        ) : (
          <p className="text-xs text-neutral-400 pl-1">
            ยังไม่มีประกาศจากแอดมินในขณะนี้
          </p>
        )}
      </section>

      {/* Access Code / Permanent Phone Status */}
      <section
        className={`carbon-panel rounded-2xl border p-5 space-y-3 ${
          accessState.isAdmin
            ? 'border-amber-500/35'
            : accessState.isPermanent
            ? 'border-emerald-500/40'
            : accessState.remainingDays <= 2
            ? 'border-amber-500/50'
            : 'border-emerald-500/30'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`rounded-xl border p-2.5 shrink-0 ${
              accessState.isAdmin
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : accessState.isPermanent
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : accessState.remainingDays <= 2
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {accessState.isAdmin || accessState.isPermanent ? (
              <ShieldCheck className="h-5 w-5" />
            ) : accessState.remainingDays <= 2 ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <Clock className="h-5 w-5" />
            )}
          </div>

          <div className="flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-white">
                {accessState.isAdmin
                  ? 'สิทธิ์แอดมิน (ผู้ดูแลระบบออกรหัส & เบอร์ถาวร)'
                  : accessState.isPermanent
                  ? 'สิทธิ์สมาชิกถาวร (เบอร์โทร · ไม่ต้องลงวัน)'
                  : accessState.remainingDays <= 2
                  ? 'แจ้งเตือน: รหัสใช้งานของคุณใกล้หมดอายุแล้ว'
                  : 'สถานะระยะเวลาใช้งานรหัสของคุณ'}
              </h2>
              <span
                className={`font-mono-num text-xs font-bold px-2.5 py-1 rounded-lg border ${
                  accessState.isAdmin
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : accessState.isPermanent
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : accessState.remainingDays <= 2
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {accessState.isAdmin
                  ? 'Admin · ไม่จำกัดวัน'
                  : accessState.isPermanent
                  ? 'ถาวร · ไม่จำกัดวัน'
                  : `เหลือ ${formatRemainingTime(accessState.remainingMs)}`}
              </span>
            </div>

            {accessState.isAdmin ? (
              <p className="text-xs text-neutral-300 leading-relaxed">
                คุณเข้าสู่ระบบในฐานะ Admin สามารถลงทะเบียนเบอร์ถาวร ออกรหัสเข้าใช้งาน ต่ออายุ ระงับสิทธิ์ และแก้ไขช่องทางการติดต่อได้ทั้งหมด
              </p>
            ) : accessState.isPermanent ? (
              <p className="text-xs text-neutral-300 leading-relaxed">
                เบอร์โทรศัพท์{' '}
                <span className="font-mono-num font-bold text-emerald-300">
                  {session?.phone || session?.code}
                </span>{' '}
                ({session?.customerName}) อยู่ในรายชื่อสมาชิกถาวร — ใช้งานได้ต่อเนื่องไม่จำกัดวัน และล็อกอินให้อัตโนมัติทุกครั้งที่เปิดแอป
              </p>
            ) : (
              <div className="text-xs text-neutral-300 space-y-1 leading-relaxed">
                <p>
                  รหัส <span className="font-mono-num font-bold text-emerald-300">{session?.code}</span> ({session?.customerName}) · แพ็กเกจ{' '}
                  <span className="font-mono-num text-white font-semibold">{accessState.planDays} วัน</span> · หมดอายุ{' '}
                  <span className="font-mono-num text-white font-semibold">
                    {formatDateTh(accessState.expiresAtMs)}
                  </span>
                </p>
                {accessState.remainingDays <= 2 && (
                  <p className="text-amber-300 font-semibold">
                    {systemConfig?.contactText || 'กรุณาทักหาแอดมินเพื่อขอต่ออายุหรือรับรหัสใหม่'}
                  </p>
                )}
              </div>
            )}

            <div className="pt-2">
              <a
                href={getSafeLineGroupUrl(systemConfig?.lineGroupUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3.5 py-2 text-xs font-bold text-white transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>เข้าแชทกลุ่ม LINE</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Admin Live Code Alerts */}
      {accessState.isAdmin && (
        <section className="carbon-panel rounded-2xl border border-amber-500/35 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/15 pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              <h2 className="font-display text-base font-bold text-white">
                แจ้งเตือนรหัสลูกค้าที่ใกล้หมด / หมดอายุแล้ว
              </h2>
            </div>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#04110A] transition-colors"
            >
              เปิดหน้าออกรหัส &amp; จัดการลูกค้า
            </button>
          </div>

          {adminCodeAlerts.expiring.length === 0 &&
          adminCodeAlerts.expiredOrSuspended.length === 0 ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3 flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>ยังไม่มีรหัสลูกค้าที่ใกล้หมดอายุ หมดอายุ หรือถูกระงับในขณะนี้</span>
            </div>
          ) : (
            <div className="space-y-2">
              {adminCodeAlerts.expiring.map((c) => (
                <div
                  key={c.code}
                  className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono-num font-bold text-emerald-300 mr-2">{c.code}</span>
                    <span className="text-white">{c.customerName}</span>
                    <span className="ml-2 text-amber-300 font-semibold">
                      ใกล้หมด · เหลือ {formatRemainingTime((c.expiresAtMs ?? 0) - nowMs)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateAdmin}
                    className="rounded-md border border-amber-500/40 px-2.5 py-1 font-semibold text-amber-200 hover:bg-amber-500/20"
                  >
                    ต่ออายุ
                  </button>
                </div>
              ))}

              {adminCodeAlerts.expiredOrSuspended.map((c) => (
                <div
                  key={c.code}
                  className="rounded-xl border border-red-500/35 bg-red-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono-num font-bold text-emerald-300 mr-2">{c.code}</span>
                    <span className="text-white">{c.customerName}</span>
                    <span className="ml-2 text-red-300 font-semibold">
                      {c.status === 'SUSPENDED' ? 'ถูกระงับ' : 'หมดอายุแล้ว'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateAdmin}
                    className="rounded-md border border-red-500/40 px-2.5 py-1 font-semibold text-red-200 hover:bg-red-500/20"
                  >
                    ต่ออายุ / ปลดระงับ
                  </button>
                </div>
              ))}
            </div>
          )}

          {adminLogs.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                <History className="h-3.5 w-3.5 text-emerald-400" />
                <span>ความเคลื่อนไหวล่าสุด</span>
              </div>
              <div className="space-y-1.5">
                {adminLogs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-emerald-500/15 bg-[#040906]/85 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="text-neutral-200">
                      <strong className="font-mono-num text-emerald-300 mr-1.5">[{log.action}]</strong>
                      {log.targetCode} · {log.detail}
                    </span>
                    <span className="font-mono-num text-neutral-500">{formatDateTh(log.createdAtMs)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ECU & OTG Live Notifications */}
      <section className="carbon-panel rounded-2xl border border-emerald-500/25 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`rounded-xl border p-2.5 shrink-0 ${
                klineConnected
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-500/25 bg-[#040906]/85 text-emerald-300/80'
              }`}
            >
              <Cable className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                สถานะสาย K-Line OTG &amp; กล่อง {ecuProfile.code}
              </h2>
              <p className="text-xs text-neutral-400">{ecuProfile.modelName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigateDtc}
              className="rounded-lg border border-emerald-500/25 bg-[#040906]/85 hover:border-emerald-400/50 px-3 py-1.5 text-xs font-semibold text-neutral-200"
            >
              โค้ด DTC ({dtcCodes.length})
            </button>
            <button
              type="button"
              onClick={onNavigateTuning}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold text-[#030605]"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>ปรับจูน</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 p-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-neutral-300">
              <Cpu className="h-3.5 w-3.5 text-emerald-400" />
              สาย OTG
            </span>
            <span className="font-mono-num font-bold text-white">
              {klineConnected ? 'เชื่อมต่อ 10400 bps' : 'รอเสียบสาย'}
            </span>
          </div>
          <div
            className={`rounded-xl border p-3 flex items-center justify-between ${
              highTempAlert
                ? 'border-red-500/50 bg-red-950/25 text-red-200'
                : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-200'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Thermometer className="h-3.5 w-3.5 text-amber-400" />
              ECT
            </span>
            <span className="font-mono-num font-bold">{liveTelemetry.ectC.toFixed(0)} °C</span>
          </div>
          <div
            className={`rounded-xl border p-3 flex items-center justify-between ${
              lowBatteryAlert
                ? 'border-amber-500/50 bg-amber-950/25 text-amber-200'
                : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-200'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-emerald-400" />
              BAT
            </span>
            <span className="font-mono-num font-bold">{liveTelemetry.batteryV.toFixed(1)} V</span>
          </div>
        </div>
      </section>

      <IssueReportGroupPanel
        defaultVehicleModel={ecuProfile.modelName}
        defaultEcuCode={ecuProfile.code}
        defaultHeaderMode={klineHeaderSummary || 'AUTO'}
        defaultEcmId={klineEcmId || ''}
        otgConnected={klineConnected}
      />
    </div>
  );
};
