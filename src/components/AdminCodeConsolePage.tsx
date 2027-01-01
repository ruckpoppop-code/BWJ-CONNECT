import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileUp,
  History,
  KeyRound,
  Link2,
  MessageCircle,
  Phone,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AccessCodeRecord,
  AdminAuditLogRecord,
  BulkExtendScope,
  CodeStatus,
  DEFAULT_LINE_GROUP_URL,
  FlashSessionLogRecord,
  KeyHealthCheckReport,
  PendingAccessRequestRecord,
  PermanentPhoneRecord,
  SharedVaultFileRecord,
  adminApprovePendingRequest,
  adminBatchUpdateCodeSlots,
  adminBulkExtendCodes,
  adminCheckAllKeys,
  adminCreateAccessCode,
  adminCreateAccessCodesBatch,
  adminDeleteFlashSessionLog,
  adminDeletePhone,
  adminExtendAccessCode,
  adminFetchOverview,
  adminFetchPendingRequests,
  adminMarkCodeSent,
  adminPushCustomerUpdate,
  adminRejectPendingRequest,
  adminResetCodeDevice,
  adminSavePermanentPhones,
  adminSaveSystemPolicy,
  adminSetCodeAutoExtend,
  adminSetCodeStatus,
  adminSetPhoneStatus,
  adminUpdateCodeNote,
  buildKeyMagicLink,
  fetchFlashSessionLogs,
  fetchIssueReports,
  fetchSharedVaultFiles,
  getSafeLineGroupUrl,
  getSafeOptionalHttpUrl,
  normalizeApkDownloadUrl,
} from '../lib/accessClient';
import { loadEcuProfiles } from '../utils/storage';
import { useAccess } from './AccessProvider';
import { AdminVaultUploaderPanel } from './AdminVaultUploaderPanel';
import { IssueReportGroupPanel } from './IssueReportGroupPanel';
import { KeyDeliveryModal } from './KeyDeliveryModal';
import { HomepageContentEditor } from './HomepageContentEditor';

type AdminTab =
  | 'PHONES'
  | 'USED_KEYS'
  | 'CODES'
  | 'PENDING'
  | 'FLASH_LOGS'
  | 'ISSUES'
  | 'VAULT'
  | 'POLICY'
  | 'AUDIT'
  | 'HOMEPAGE';
type StatusFilter = 'ALL' | 'LONG_TERM' | 'WAITING' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'SUSPENDED';

interface UsedKeySlotDraft {
  customerName: string;
  note: string;
  status: CodeStatus;
}

interface PhoneSlotDraft {
  slot: number;
  phone: string;
  customerName: string;
  note: string;
  status: CodeStatus;
  lastUsedAtMs: number | null;
}

const MAX_PHONE_SLOTS = 20;

function buildPhoneDrafts(records: PermanentPhoneRecord[]): PhoneSlotDraft[] {
  const bySlot = new Map<number, PermanentPhoneRecord>();
  const overflow: PermanentPhoneRecord[] = [];
  records.forEach((r) => {
    if (r.slot >= 1 && r.slot <= MAX_PHONE_SLOTS && !bySlot.has(r.slot)) {
      bySlot.set(r.slot, r);
    } else {
      overflow.push(r);
    }
  });

  const drafts: PhoneSlotDraft[] = [];
  for (let slot = 1; slot <= MAX_PHONE_SLOTS; slot += 1) {
    const rec = bySlot.get(slot) ?? overflow.shift();
    drafts.push({
      slot,
      phone: rec?.phone ?? '',
      customerName: rec?.customerName ?? '',
      note: rec?.note ?? '',
      status: rec?.status ?? 'ACTIVE',
      lastUsedAtMs: rec?.lastUsedAtMs ?? null,
    });
  }
  return drafts;
}

function buildUsedKeyDrafts(records: AccessCodeRecord[]): Record<string, UsedKeySlotDraft> {
  const drafts: Record<string, UsedKeySlotDraft> = {};
  records.forEach((c) => {
    if (c.activatedAtMs !== null || c.lastUsedAtMs !== null || Boolean(c.boundDeviceId)) {
      drafts[c.code] = {
        customerName: c.customerName ?? '',
        note: c.note ?? '',
        status: c.status,
      };
    }
  });
  return drafts;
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

export const AdminCodeConsolePage: React.FC = () => {
  const { accessState, systemConfig, shareUrl, apkDownloadUrl, iosInstallUrl, refreshSession } =
    useAccess();

  const [activeTab, setActiveTab] = useState<AdminTab>('PHONES');
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [permanentPhones, setPermanentPhones] = useState<PermanentPhoneRecord[]>([]);
  const [phoneDrafts, setPhoneDrafts] = useState<PhoneSlotDraft[]>(() => buildPhoneDrafts([]));
  const [phonesDirty, setPhonesDirty] = useState(false);
  const [savingPhones, setSavingPhones] = useState(false);
  const [usedKeyDrafts, setUsedKeyDrafts] = useState<Record<string, UsedKeySlotDraft>>({});
  const [usedKeysDirty, setUsedKeysDirty] = useState(false);
  const [savingUsedKeySlots, setSavingUsedKeySlots] = useState(false);
  const [busyPhone, setBusyPhone] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create new code form
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCodeDays, setNewCodeDays] = useState<number>(10);
  const [newCodeQuantity, setNewCodeQuantity] = useState<number>(1);
  const [newCodeNote, setNewCodeNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [latestCreated, setLatestCreated] = useState<AccessCodeRecord | null>(null);
  const [latestBatch, setLatestBatch] = useState<AccessCodeRecord[]>([]);
  const [deliveryTargetCode, setDeliveryTargetCode] = useState<AccessCodeRecord | null>(null);

  // Pending requests, issue reports, flash logs & shared vault
  const [pendingRequests, setPendingRequests] = useState<PendingAccessRequestRecord[]>([]);
  const [busyPendingId, setBusyPendingId] = useState<string | null>(null);
  const [openIssuesCount, setOpenIssuesCount] = useState<number>(0);
  const [flashLogs, setFlashLogs] = useState<FlashSessionLogRecord[]>([]);
  const [flashLogSearch, setFlashLogSearch] = useState<string>('');
  const [busyFlashLogId, setBusyFlashLogId] = useState<string | null>(null);
  const [vaultFiles, setVaultFiles] = useState<SharedVaultFileRecord[]>([]);

  // Filters & inline edit
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingNoteCode, setEditingNoteCode] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [customDaysInput, setCustomDaysInput] = useState<Record<string, number>>({});

  // System Policy & Auto-Extend form
  const [defaultDays, setDefaultDays] = useState<number>(10);
  const [autoExtendEnabled, setAutoExtendEnabled] = useState<boolean>(false);
  const [autoExtendDays, setAutoExtendDays] = useState<number>(10);
  const [autoExtendTriggerHours, setAutoExtendTriggerHours] = useState<number>(24);
  const [contactText, setContactText] = useState<string>('');
  const [lineGroupUrl, setLineGroupUrl] = useState<string>(DEFAULT_LINE_GROUP_URL);
  const [apkDownloadUrlInput, setApkDownloadUrlInput] = useState<string>('');
  const [iosInstallUrlInput, setIosInstallUrlInput] = useState<string>('');
  const [announcement, setAnnouncement] = useState<string>('');
  const [maintenanceClosed, setMaintenanceClosed] = useState<boolean>(false);
  const [maintenanceBannerTitle, setMaintenanceBannerTitle] = useState<string>(
    'ป้ายประกาศปิดปรับปรุงระบบชั่วคราว'
  );
  const [maintenanceBannerMessage, setMaintenanceBannerMessage] = useState<string>(
    'ปิดระบบการใช้งานทุกรหัสชั่วคราว · เปิดใช้งานวันอาทิตย์ เวลา 21.00 น. (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)'
  );
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [pushingUpdate, setPushingUpdate] = useState(false);

  // All-Key Audit & Bulk Extend
  const [checkingAllKeys, setCheckingAllKeys] = useState(false);
  const [bulkDays, setBulkDays] = useState<number>(10);
  const [bulkExtendingScope, setBulkExtendingScope] = useState<BulkExtendScope | null>(null);
  const [healthReport, setHealthReport] = useState<KeyHealthCheckReport | null>(null);

  useEffect(() => {
    if (systemConfig) {
      setDefaultDays(systemConfig.defaultDays);
      setNewCodeDays(systemConfig.defaultDays);
      setBulkDays(systemConfig.autoExtendDays ?? systemConfig.defaultDays ?? 10);
      setAutoExtendEnabled(Boolean(systemConfig.autoExtendEnabled));
      setAutoExtendDays(systemConfig.autoExtendDays ?? systemConfig.defaultDays ?? 10);
      setAutoExtendTriggerHours(systemConfig.autoExtendTriggerHours ?? 24);
      setContactText(systemConfig.contactText);
      setLineGroupUrl(getSafeLineGroupUrl(systemConfig.lineGroupUrl));
      setApkDownloadUrlInput(systemConfig.apkDownloadUrl ?? '');
      setIosInstallUrlInput(systemConfig.iosInstallUrl ?? '');
      setAnnouncement(systemConfig.announcement);
      setMaintenanceClosed(Boolean(systemConfig.maintenanceClosed));
      if (systemConfig.maintenanceBannerTitle) {
        setMaintenanceBannerTitle(systemConfig.maintenanceBannerTitle);
      }
      if (systemConfig.maintenanceBannerMessage) {
        setMaintenanceBannerMessage(systemConfig.maintenanceBannerMessage);
      }
    }
  }, [systemConfig]);

  const loadOverview = useCallback(
    async (showSpinner = false, forceSyncPhoneDrafts = false) => {
      if (!accessState.isAdmin) return;
      if (showSpinner) setLoading(true);
      setErrorMsg(null);
      try {
        const [res, pending, issueList, vaultList, flashLogList] = await Promise.all([
          adminFetchOverview(),
          adminFetchPendingRequests().catch(() => [] as PendingAccessRequestRecord[]),
          fetchIssueReports().catch(() => []),
          fetchSharedVaultFiles().catch(() => [] as SharedVaultFileRecord[]),
          fetchFlashSessionLogs().catch(() => [] as FlashSessionLogRecord[]),
        ]);
        setCodes(res.codes);
        setPermanentPhones(res.permanentPhones ?? []);
        setPendingRequests(pending);
        setOpenIssuesCount(issueList.filter((item) => item.status === 'OPEN').length);
        setVaultFiles(vaultList);
        setFlashLogs(flashLogList);
        if (forceSyncPhoneDrafts || !phonesDirty) {
          setPhoneDrafts(buildPhoneDrafts(res.permanentPhones ?? []));
          if (forceSyncPhoneDrafts) setPhonesDirty(false);
        }
        if (forceSyncPhoneDrafts || !usedKeysDirty) {
          setUsedKeyDrafts(buildUsedKeyDrafts(res.codes));
          if (forceSyncPhoneDrafts) setUsedKeysDirty(false);
        }
        setAuditLogs(res.adminLogs);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลรหัสได้'
        );
      } finally {
        setLoading(false);
      }
    },
    [accessState.isAdmin, phonesDirty, usedKeysDirty]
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

  const usedCodes = useMemo(() => {
    return codes
      .filter(
        (c) =>
          c.activatedAtMs !== null ||
          c.lastUsedAtMs !== null ||
          Boolean(c.boundDeviceId) ||
          Boolean(c.monitoredLongTerm) ||
          c.planDays > 15
      )
      .sort(
        (a, b) =>
          (b.lastUsedAtMs ?? b.activatedAtMs ?? b.createdAtMs) -
          (a.lastUsedAtMs ?? a.activatedAtMs ?? a.createdAtMs)
      );
  }, [codes]);

  const monitoredLongTermCodes = useMemo(() => {
    return codes
      .filter((c) => {
        const rem = (c.expiresAtMs ?? 0) - nowMs;
        return Boolean(
          c.monitoredLongTerm ||
            c.planDays > 15 ||
            (c.expiresAtMs !== null && rem > 15 * 24 * 60 * 60 * 1000)
        );
      })
      .sort(
        (a, b) =>
          (b.lastMonitoredAtMs ?? b.monitoredSinceMs ?? b.createdAtMs) -
          (a.lastMonitoredAtMs ?? a.monitoredSinceMs ?? a.createdAtMs)
      );
  }, [codes, nowMs]);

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
        case 'LONG_TERM':
          return Boolean(
            c.monitoredLongTerm ||
              c.planDays > 15 ||
              (c.expiresAtMs !== null && rem > 15 * 24 * 60 * 60 * 1000)
          );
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

  const pendingCount = useMemo(
    () => pendingRequests.filter((r) => r.status === 'PENDING').length,
    [pendingRequests]
  );

  const handleMarkSent = useCallback(
    async (code: string, channel: string) => {
      const updated = await adminMarkCodeSent(code, channel);
      setCodes((prev) => prev.map((c) => (c.code === updated.code ? updated : c)));
      setLatestCreated((prev) => (prev?.code === updated.code ? updated : prev));
      setLatestBatch((prev) => prev.map((c) => (c.code === updated.code ? updated : c)));
      setDeliveryTargetCode((prev) => (prev?.code === updated.code ? updated : prev));
    },
    []
  );

  const handlePushCustomerUpdate = async (customAnnouncement?: string) => {
    setPushingUpdate(true);
    try {
      const report = await adminCheckAllKeys();
      setHealthReport(report);
      setCodes(report.codes);

      const updated = await adminPushCustomerUpdate({
        announcement:
          (customAnnouncement ?? announcement).trim() ||
          'อัปเดตเวอร์ชันใหม่ทั้งหมด: ตาราง HEX Dump หัวข้อ 6, ช่องคีย์ที่เคยเข้าใช้งานแบบเบอร์ถาวร, ตรวจเช็คและเพิ่มวันอัตโนมัติ, แก้ Checksum อัตโนมัติ & Recovery Mode พร้อมใช้งานแล้ว!',
      });

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }

      await Promise.all([refreshSession(), loadOverview(false, true)]);
      notify(
        `อัปเดตทั้งหมดเรียบร้อย (${updated.appVersion ?? 'ล่าสุด'}) · ตรวจเช็ค ${report.totalCodes} คีย์ · ต่อวันอัตโนมัติ ${report.autoExtendedCount} คีย์ · แจ้งเตือนลูกค้าทุกคนแล้ว`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'อัปเดตทั้งหมดให้ลูกค้าไม่สำเร็จ');
    } finally {
      setPushingUpdate(false);
    }
  };

  const handleCheckAllKeys = async () => {
    setCheckingAllKeys(true);
    setErrorMsg(null);
    try {
      const report = await adminCheckAllKeys();
      setHealthReport(report);
      setCodes(report.codes);
      await loadOverview(false);
      notify(
        `ตรวจเช็คครบ ${report.totalCodes} คีย์ · ซ่อม ${report.repairedCount} รายการ · เพิ่มวันอัตโนมัติ ${report.autoExtendedCount} คีย์`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ตรวจเช็คทุกคีย์ไม่สำเร็จ');
    } finally {
      setCheckingAllKeys(false);
    }
  };

  const handleBulkExtend = async (scope: BulkExtendScope) => {
    setBulkExtendingScope(scope);
    setErrorMsg(null);
    try {
      const res = await adminBulkExtendCodes(scope, bulkDays);
      setCodes(res.codes);
      await loadOverview(false);
      notify(
        res.extendedCount > 0
          ? `เพิ่มวัน +${res.days} วันให้ ${res.extendedCount} คีย์เรียบร้อยแล้ว`
          : 'ไม่มีคีย์ที่เข้าเงื่อนไขในกลุ่มที่เลือก'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'เพิ่มวันแบบกลุ่มไม่สำเร็จ');
    } finally {
      setBulkExtendingScope(null);
    }
  };

  const handleToggleGlobalAutoExtend = async (nextEnabled: boolean) => {
    setSavingPolicy(true);
    setErrorMsg(null);
    try {
      const res = await adminSaveSystemPolicy({
        defaultDays,
        autoExtendEnabled: nextEnabled,
        autoExtendDays,
        autoExtendTriggerHours,
        contactText,
        lineGroupUrl,
        announcement,
      });
      setAutoExtendEnabled(Boolean(res.systemConfig.autoExtendEnabled));
      await Promise.all([refreshSession(), loadOverview(false)]);
      notify(
        nextEnabled
          ? `เปิดระบบเพิ่มวันอัตโนมัติ (+${autoExtendDays} วัน)${res.autoExtendedCount ? ` · เพิ่มวันทันที ${res.autoExtendedCount} คีย์` : ''}`
          : 'ปิดระบบเพิ่มวันอัตโนมัติทั้งระบบแล้ว'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'สลับสถานะระบบเพิ่มวันอัตโนมัติไม่สำเร็จ');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      if (newCodeQuantity <= 1) {
        const created = await adminCreateAccessCode({
          customerName: newCustomerName.trim(),
          days: newCodeDays,
          note: newCodeNote.trim(),
        });
        setLatestCreated(created);
        setLatestBatch([created]);
        setDeliveryTargetCode(created);
        setNewCustomerName('');
        setNewCodeNote('');
        await loadOverview(false);
        notify(
          created.planDays > 15
            ? `สร้างคีย์ ${created.code} (${created.planDays} วัน) และบันทึกลงตัวตรวจสอบข้อมูลเรียบร้อยแล้ว`
            : `สร้างคีย์ ${created.code} (${created.planDays} วัน) พร้อมส่งให้ลูกค้าแล้ว`
        );
      } else {
        const batch = await adminCreateAccessCodesBatch({
          customerName: newCustomerName.trim(),
          days: newCodeDays,
          note: newCodeNote.trim(),
          quantity: newCodeQuantity,
        });
        setLatestCreated(batch[0] ?? null);
        setLatestBatch(batch);
        setNewCustomerName('');
        setNewCodeNote('');
        await loadOverview(false);
        notify(
          newCodeDays > 15
            ? `สร้างคีย์ชุดใหม่ ${batch.length} คีย์ (${newCodeDays} วัน) และบันทึกลงตัวตรวจสอบข้อมูลเรียบร้อยแล้ว`
            : `สร้างคีย์ชุดใหม่ ${batch.length} คีย์ (${newCodeDays} วัน) เรียบร้อยแล้ว`
        );
      }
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
      <KeyDeliveryModal
        codeRecord={deliveryTargetCode}
        shareUrl={shareUrl}
        apkDownloadUrl={apkDownloadUrl}
        iosInstallUrl={iosInstallUrl}
        onClose={() => setDeliveryTargetCode(null)}
        onMarkSent={handleMarkSent}
      />
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Admin Code Generator · ออกรหัสให้ลูกค้าที่ทักเข้ามา</span>
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            ระบบออกรหัสเข้าใช้งาน &amp; ตรวจสอบลูกค้า
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('PHONES')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'PHONES'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>เบอร์ถาวร {MAX_PHONE_SLOTS} เบอร์ ({permanentPhones.length}/{MAX_PHONE_SLOTS})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('USED_KEYS')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'USED_KEYS'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>คีย์ที่เคยเข้าใช้ ({usedCodes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CODES')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'CODES'
                  ? 'bg-amber-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>สร้าง &amp; ส่งคีย์ให้ลูกค้า ({stats.total})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PENDING')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'PENDING'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>คำขอรออนุมัติ</span>
              {pendingCount > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-red-500 px-1.5 py-0.2 text-[10px] font-bold text-white font-mono-num">
                  {pendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('FLASH_LOGS')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'FLASH_LOGS'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>ดึง Log อัดกล่อง ({flashLogs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ISSUES')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'ISSUES'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>ตารางแจ้งปัญหา</span>
              {openIssuesCount > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-[#04110A] font-mono-num">
                  {openIssuesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('VAULT')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'VAULT'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>คลังไฟล์รถ ({vaultFiles.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HOMEPAGE')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'HOMEPAGE'
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>เนื้อหาหน้าแรก</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('POLICY')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeTab === 'POLICY'
                  ? 'bg-emerald-500 text-[#04110A]'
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
                  ? 'bg-emerald-500 text-[#04110A]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>
                ตัวตรวจสอบข้อมูล / ประวัติ
                {monitoredLongTermCodes.length > 0 ? ` (${monitoredLongTermCodes.length})` : ''}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              void loadOverview(false, true);
              void refreshSession();
              notify('อัปเดตข้อมูลล่าสุดแล้ว');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#07130D] hover:border-emerald-400/50 px-3 py-2 text-xs font-semibold text-neutral-200"
          >
            <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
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
      <section className="rounded-2xl border border-emerald-500/35 carbon-panel p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 font-bold text-[#04110A] transition-colors"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#040906]/90 hover:border-emerald-400/50 px-3 py-2 font-semibold text-emerald-200 transition-colors"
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

        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <code className="font-mono-num text-xs text-emerald-300 truncate select-all min-w-0 flex-1">
            {shareUrl}
          </code>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-[10px] font-mono-num uppercase text-emerald-400">
              {systemConfig?.appVersion ? `เวอร์ชัน ${systemConfig.appVersion}` : 'PWA Ready'}
            </span>
            <button
              type="button"
              disabled={pushingUpdate}
              onClick={() => void handlePushCustomerUpdate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-3 py-1.5 text-[11px] font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${pushingUpdate ? 'animate-spin' : ''}`} />
              <span>{pushingUpdate ? 'กำลังอัปเดตทั้งหมด...' : 'อัปเดตทั้งหมดให้ลูกค้าทุกคน'}</span>
            </button>
            <a
              href={getSafeLineGroupUrl(systemConfig?.lineGroupUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3 py-1.5 text-[11px] font-bold text-white transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              <span>เข้าแชทกลุ่ม LINE</span>
            </a>
          </div>
        </div>

        <p className="text-[11px] text-amber-200/90 leading-relaxed">
          หากเปิดลิงก์ขึ้น <strong>404 Page not found</strong> แปลว่ายังไม่ได้กดเปิดเผยแพร่ (Share / Deploy): ให้กดปุ่ม <strong>Share</strong> หรือ <strong>Deploy</strong> มุมขวาบนของหน้าจอ Google AI Studio ก่อน แล้วจึงส่งลิงก์ที่ระบบสร้างให้เพื่อนใช้งานครับ
        </p>
      </section>

      {activeTab === 'PHONES' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-emerald-500/40 carbon-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <Phone className="h-4 w-4" />
                <span>รายชื่อเบอร์โทรศัพท์สิทธิ์ถาวร (ลงไว้ได้ {MAX_PHONE_SLOTS} เบอร์ · ไม่ต้องลงวัน)</span>
              </p>
              <p className="text-xs text-neutral-300 leading-relaxed">
                เบอร์ที่ลงทะเบียนไว้ใน {MAX_PHONE_SLOTS} ช่องนี้ เมื่อลูกค้ากรอกเข้าใช้งานจะได้สิทธิ์ <strong className="text-emerald-300">ถาวรไม่จำกัดวัน</strong> และระบบจะจำการล็อกอินอัตโนมัติทุกครั้งที่เปิดแอป
              </p>
            </div>

            <button
              type="button"
              disabled={savingPhones}
              onClick={async () => {
                setSavingPhones(true);
                setErrorMsg(null);
                try {
                  const saved = await adminSavePermanentPhones(
                    phoneDrafts.map((d) => ({
                      slot: d.slot,
                      phone: d.phone.trim(),
                      customerName: d.customerName.trim(),
                      note: d.note.trim(),
                      status: d.status,
                    }))
                  );
                  setPermanentPhones(saved);
                  setPhoneDrafts(buildPhoneDrafts(saved));
                  setPhonesDirty(false);
                  await loadOverview(false, true);
                  notify(`บันทึกเบอร์ถาวรเรียบร้อยแล้ว (${saved.length}/${MAX_PHONE_SLOTS} เบอร์)`);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'บันทึกเบอร์ถาวรไม่สำเร็จ';
                  setErrorMsg(msg);
                  notify(msg);
                } finally {
                  setSavingPhones(false);
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-[#04110A] transition-colors shrink-0"
            >
              <Save className="h-4 w-4" />
              <span>{savingPhones ? 'กำลังบันทึก...' : `บันทึกทั้ง ${MAX_PHONE_SLOTS} เบอร์`}</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {phoneDrafts.map((draft, idx) => {
              const savedMatch = permanentPhones.find((p) => p.slot === draft.slot);
              const isSavedPhone = Boolean(savedMatch && savedMatch.phone === draft.phone.trim());
              const isSusp = draft.status === 'SUSPENDED';

              return (
                <div
                  key={draft.slot}
                  className={`rounded-xl border p-3.5 sm:p-4 space-y-3 ${
                    draft.phone.trim()
                      ? isSusp
                        ? 'border-red-500/35 carbon-card'
                        : 'border-emerald-500/35 carbon-card'
                      : 'border-emerald-500/15 bg-[#040906]/75'
                  }`}
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs">
                    <div className="md:col-span-1 flex items-center gap-2">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono-num text-xs font-bold ${
                          draft.phone.trim()
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-[#040906] text-neutral-400 border border-emerald-500/20'
                        }`}
                      >
                        {draft.slot}
                      </span>
                      <span className="md:hidden text-xs font-semibold text-neutral-300">
                        เบอร์ที่ {draft.slot}
                      </span>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[10px] text-neutral-400 mb-1">
                        เบอร์โทรศัพท์ (เช่น 0812345678)
                      </label>
                      <input
                        type="tel"
                        maxLength={20}
                        value={draft.phone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPhonesDirty(true);
                          setPhoneDrafts((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, phone: val } : item))
                          );
                        }}
                        placeholder={`เบอร์ถาวรช่องที่ ${draft.slot}`}
                        className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num font-bold text-emerald-300 placeholder:text-neutral-600 placeholder:font-normal focus:border-emerald-400 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[10px] text-neutral-400 mb-1">
                        ชื่อช่าง / ชื่ออู่
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={draft.customerName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPhonesDirty(true);
                          setPhoneDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, customerName: val } : item
                            )
                          );
                        }}
                        placeholder="เช่น อู่ช่างเอ็ม"
                        className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-white placeholder:text-neutral-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[10px] text-neutral-400 mb-1">
                        หมายเหตุ
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={draft.note}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPhonesDirty(true);
                          setPhoneDrafts((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, note: val } : item))
                          );
                        }}
                        placeholder="หมายเหตุ (ถ้ามี)"
                        className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-white placeholder:text-neutral-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-end justify-end gap-1.5 pt-2 md:pt-4">
                      <button
                        type="button"
                        disabled={!draft.phone.trim() || busyPhone === savedMatch?.phone}
                        onClick={async () => {
                          const nextStatus: CodeStatus = isSusp ? 'ACTIVE' : 'SUSPENDED';
                          if (isSavedPhone && savedMatch) {
                            setBusyPhone(savedMatch.phone);
                            try {
                              await adminSetPhoneStatus(savedMatch.phone, nextStatus);
                              await loadOverview(false, true);
                              notify(
                                nextStatus === 'SUSPENDED'
                                  ? `ระงับเบอร์ ${savedMatch.phone} แล้ว`
                                  : `เปิดใช้งานถาวรให้เบอร์ ${savedMatch.phone} แล้ว`
                              );
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'เปลี่ยนสถานะไม่สำเร็จ');
                            } finally {
                              setBusyPhone(null);
                            }
                          } else {
                            setPhonesDirty(true);
                            setPhoneDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, status: nextStatus } : item
                              )
                            );
                          }
                        }}
                        className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold disabled:opacity-40 ${
                          isSusp
                            ? 'border-red-500/45 bg-red-500/15 text-red-300'
                            : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {isSusp ? 'ถูกระงับ' : 'ถาวร'}
                      </button>

                      <button
                        type="button"
                        disabled={(!draft.phone.trim() && !savedMatch) || busyPhone === savedMatch?.phone}
                        onClick={async () => {
                          if (savedMatch) {
                            setBusyPhone(savedMatch.phone);
                            try {
                              await adminDeletePhone(savedMatch.phone);
                              await loadOverview(false, true);
                              notify(`ลบเบอร์ ${savedMatch.phone} ออกจากช่องที่ ${draft.slot} แล้ว`);
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'ลบเบอร์ไม่สำเร็จ');
                            } finally {
                              setBusyPhone(null);
                            }
                          } else {
                            setPhonesDirty(true);
                            setPhoneDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      slot: item.slot,
                                      phone: '',
                                      customerName: '',
                                      note: '',
                                      status: 'ACTIVE',
                                      lastUsedAtMs: null,
                                    }
                                  : item
                              )
                            );
                          }
                        }}
                        title="ล้างเบอร์ในช่องนี้"
                        className="rounded-lg border border-emerald-500/25 bg-[#040906]/90 hover:border-red-500/45 hover:text-red-300 p-2 text-neutral-400 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {savedMatch && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/15 pt-2 text-[11px] font-mono-num text-neutral-400">
                      <span className="text-emerald-300">
                        {savedMatch.status === 'ACTIVE'
                          ? 'สถานะ: ใช้งานถาวร (ไม่ต้องลงวัน)'
                          : 'สถานะ: ถูกระงับชั่วคราว'}
                      </span>
                      <span>เข้าใช้งานล่าสุด: {formatDateTh(savedMatch.lastUsedAtMs)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(activeTab === 'PHONES' || activeTab === 'USED_KEYS') && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-emerald-500/40 carbon-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 shrink-0" />
                <span>
                  ช่องคีย์ที่เคยเข้าใช้งานทั้งหมด ({usedCodes.length} ช่อง · เปิดเรียงช่องแบบเบอร์ถาวร)
                </span>
              </p>
              <p className="text-xs text-neutral-300 leading-relaxed">
                ทุกคีย์ที่ลูกค้าเคยกรอกเปิดใช้งานแล้วจะเปิดเป็นช่องเรียงลำดับอัตโนมัติ แก้ไขชื่อช่าง หมายเหตุ ต่อวัน เปิด/ปิดเพิ่มวันอัตโนมัติ หรือระงับสิทธิ์ได้ทันที
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={checkingAllKeys}
                onClick={() => void handleCheckAllKeys()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#07130D] hover:bg-emerald-500/20 disabled:opacity-50 px-3.5 py-2.5 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>{checkingAllKeys ? 'กำลังตรวจเช็ค...' : 'ตรวจเช็คทุกคีย์เดี๋ยวนี้'}</span>
              </button>

              <button
                type="button"
                disabled={savingUsedKeySlots || usedCodes.length === 0}
                onClick={async () => {
                  setSavingUsedKeySlots(true);
                  setErrorMsg(null);
                  try {
                    const payload = usedCodes.map((c) => {
                      const draft = usedKeyDrafts[c.code];
                      return {
                        code: c.code,
                        customerName: (draft?.customerName ?? c.customerName ?? '').trim(),
                        note: (draft?.note ?? c.note ?? '').trim(),
                        status: draft?.status ?? c.status,
                      };
                    });
                    const res = await adminBatchUpdateCodeSlots(payload);
                    setCodes(res.codes);
                    setUsedKeyDrafts(buildUsedKeyDrafts(res.codes));
                    setUsedKeysDirty(false);
                    await loadOverview(false, true);
                    notify(`บันทึกข้อมูลคีย์ที่เคยเข้าใช้งานครบทั้ง ${res.updatedCount} ช่องแล้ว`);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'บันทึกช่องคีย์ไม่สำเร็จ';
                    setErrorMsg(msg);
                    notify(msg);
                  } finally {
                    setSavingUsedKeySlots(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="h-4 w-4" />
                <span>
                  {savingUsedKeySlots
                    ? 'กำลังบันทึก...'
                    : `บันทึกทั้ง ${usedCodes.length} ช่องคีย์`}
                </span>
              </button>
            </div>
          </div>

          {usedCodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-500/25 carbon-card p-8 text-center text-xs text-neutral-400">
              ยังไม่มีคีย์ที่เคยเปิดใช้งานจากเครื่องลูกค้า — เมื่อลูกค้ากรอกคีย์เข้าใช้งานครั้งแรก ระบบจะเปิดช่องให้จัดการแบบเบอร์ถาวรโดยอัตโนมัติ
            </div>
          ) : (
            <div className="space-y-2.5">
              {usedCodes.map((c, idx) => {
                const slotNum = idx + 1;
                const draft = usedKeyDrafts[c.code] ?? {
                  customerName: c.customerName ?? '',
                  note: c.note ?? '',
                  status: c.status,
                };
                const isSusp = draft.status === 'SUSPENDED';
                const isWaiting = c.activatedAtMs === null || c.expiresAtMs === null;
                const remMs = isWaiting
                  ? c.planDays * 24 * 60 * 60 * 1000
                  : Math.max(0, (c.expiresAtMs ?? 0) - nowMs);
                const isExpired = !isWaiting && remMs <= 0;
                const isBusy = busyCode === c.code;
                const effectiveAutoExtend =
                  c.autoExtend === true ||
                  (Boolean(systemConfig?.autoExtendEnabled) && c.autoExtend !== false);

                return (
                  <div
                    key={c.code}
                    className={`rounded-xl border p-3.5 sm:p-4 space-y-3 ${
                      isSusp
                        ? 'border-red-500/35 carbon-card'
                        : isExpired
                        ? 'border-amber-500/35 carbon-card'
                        : 'border-emerald-500/35 carbon-card'
                    }`}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs">
                      <div className="md:col-span-1 flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono-num text-xs font-bold ${
                            isSusp
                              ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                              : isExpired
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          {slotNum}
                        </span>
                        <span className="md:hidden text-xs font-semibold text-neutral-300">
                          ช่องคีย์ที่ {slotNum}
                        </span>
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[10px] text-neutral-400 mb-1">
                          รหัสคีย์ที่เปิดใช้งาน
                        </label>
                        <div className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 flex items-center justify-between gap-2">
                          <span className="font-mono-num font-bold text-emerald-300 truncate select-all">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(c.code, `used-slot-${c.code}`, `คัดลอกรหัส ${c.code} แล้ว`)
                            }
                            className="text-neutral-400 hover:text-emerald-300 shrink-0"
                            title="คัดลอกรหัสคีย์"
                          >
                            {copiedKey === `used-slot-${c.code}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[10px] text-neutral-400 mb-1">
                          ชื่อช่าง / ชื่ออู่
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={draft.customerName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setUsedKeysDirty(true);
                            setUsedKeyDrafts((prev) => ({
                              ...prev,
                              [c.code]: {
                                ...(prev[c.code] ?? {
                                  customerName: c.customerName ?? '',
                                  note: c.note ?? '',
                                  status: c.status,
                                }),
                                customerName: val,
                              },
                            }));
                          }}
                          placeholder="เช่น อู่ช่างเอก"
                          className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-white placeholder:text-neutral-600 focus:border-emerald-400 focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[10px] text-neutral-400 mb-1">
                          หมายเหตุ
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={draft.note}
                          onChange={(e) => {
                            const val = e.target.value;
                            setUsedKeysDirty(true);
                            setUsedKeyDrafts((prev) => ({
                              ...prev,
                              [c.code]: {
                                ...(prev[c.code] ?? {
                                  customerName: c.customerName ?? '',
                                  note: c.note ?? '',
                                  status: c.status,
                                }),
                                note: val,
                              },
                            }));
                          }}
                          placeholder="หมายเหตุ (ถ้ามี)"
                          className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-white placeholder:text-neutral-600 focus:border-emerald-400 focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-1.5 pt-2 md:pt-4">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            try {
                              await adminExtendAccessCode(c.code, defaultDays, false);
                              await loadOverview(false);
                              notify(`ต่ออายุ +${defaultDays} วันให้ ${c.code} แล้ว`);
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'ต่ออายุไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          title={`เพิ่ม +${defaultDays} วัน`}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-2 text-[11px] font-bold text-emerald-200 disabled:opacity-40 whitespace-nowrap shrink-0"
                        >
                          +{defaultDays} วัน
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            const nextAuto = !effectiveAutoExtend;
                            try {
                              const res = await adminSetCodeAutoExtend(c.code, nextAuto);
                              await loadOverview(false);
                              notify(
                                nextAuto
                                  ? `เปิดต่อวันอัตโนมัติให้ ${c.code} แล้ว${res.autoExtendedNow ? ' (เพิ่มวันทันที)' : ''}`
                                  : `ปิดต่อวันอัตโนมัติให้ ${c.code} แล้ว`
                              );
                            } catch (err) {
                              notify(
                                err instanceof Error ? err.message : 'สลับต่อวันอัตโนมัติไม่สำเร็จ'
                              );
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          title="เปิด/ปิดระบบเพิ่มวันอัตโนมัติสำหรับคีย์นี้"
                          className={`rounded-lg border px-2 py-2 text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 ${
                            effectiveAutoExtend
                              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                              : 'border-emerald-500/25 bg-[#040906]/90 text-neutral-400 hover:text-white'
                          }`}
                        >
                          <Zap className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            const nextStatus: CodeStatus = isSusp ? 'ACTIVE' : 'SUSPENDED';
                            setBusyCode(c.code);
                            try {
                              await adminSetCodeStatus(c.code, nextStatus);
                              setUsedKeyDrafts((prev) => ({
                                ...prev,
                                [c.code]: {
                                  ...(prev[c.code] ?? {
                                    customerName: c.customerName ?? '',
                                    note: c.note ?? '',
                                    status: nextStatus,
                                  }),
                                  status: nextStatus,
                                },
                              }));
                              await loadOverview(false);
                              notify(
                                nextStatus === 'SUSPENDED'
                                  ? `ระงับคีย์ ${c.code} แล้ว`
                                  : `เปิดใช้งานคีย์ ${c.code} แล้ว`
                              );
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'เปลี่ยนสถานะไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 ${
                            isSusp
                              ? 'border-red-500/45 bg-red-500/15 text-red-300'
                              : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {isSusp ? 'ถูกระงับ' : 'ใช้งานอยู่'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/15 pt-2 text-[11px] font-mono-num text-neutral-400">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span
                          className={
                            isSusp
                              ? 'text-red-300 font-semibold'
                              : isExpired
                              ? 'text-amber-300 font-semibold'
                              : 'text-emerald-300'
                          }
                        >
                          {isSusp
                            ? 'สถานะ: ถูกระงับชั่วคราว'
                            : isWaiting
                            ? `สถานะ: รอเปิดใช้ (${c.planDays} วัน)`
                            : isExpired
                            ? 'สถานะ: หมดอายุแล้ว'
                            : `สถานะ: ใช้งานอยู่ (เหลือ ${formatRemainingTime(remMs)})`}
                        </span>
                        <span className={effectiveAutoExtend ? 'text-emerald-300' : 'text-neutral-500'}>
                          ต่ออัตโนมัติ: {effectiveAutoExtend ? 'เปิด' : 'ปิด'}
                          {(c.autoExtendCount ?? 0) > 0 ? ` (${c.autoExtendCount} ครั้ง)` : ''}
                        </span>
                        {(c.monitoredLongTerm || c.planDays > 15) && (
                          <span className="text-cyan-300 font-semibold">
                            บันทึกตรวจสอบ (&gt;15 วัน) · ตรวจแล้ว {c.monitorCheckCount ?? 1} ครั้ง
                          </span>
                        )}
                        {c.boundDeviceId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyCode(c.code);
                              try {
                                await adminResetCodeDevice(c.code);
                                await loadOverview(false);
                                notify(`ปลดล็อกเครื่องของคีย์ ${c.code} แล้ว`);
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'ปลดล็อกเครื่องไม่สำเร็จ');
                              } finally {
                                setBusyCode(null);
                              }
                            }}
                            className="text-amber-300 hover:underline disabled:opacity-40"
                          >
                            ผูกเครื่องแล้ว · กดปลดล็อกเครื่อง
                          </button>
                        )}
                      </div>

                      <span>
                        เปิดใช้ครั้งแรก: {formatDateTh(c.activatedAtMs)} · เข้าล่าสุด:{' '}
                        {formatDateTh(c.lastUsedAtMs)} · หมดอายุ: {formatDateTh(c.expiresAtMs)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'CODES' && (
        <div className="space-y-5">
          {/* Quick Key Generator & Customer Delivery */}
          <section className="rounded-2xl border border-amber-500/40 carbon-panel p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <Send className="h-4 w-4" />
                <span>ออกคีย์ใหม่ส่งให้ลูกค้า (กดส่ง LINE / SMS / ลิงก์กดเข้าแอปทันที / QR Code)</span>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-neutral-400 mr-1">วันด่วน:</span>
                {[1, 7, 10, 30, 365].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setNewCodeDays(d)}
                    className={`rounded-md px-2 py-1 font-mono-num font-semibold border transition-colors ${
                      newCodeDays === d
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-emerald-500/20 bg-[#040906]/90 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {d === 365 ? '1 ปี' : `${d} วัน`}
                  </button>
                ))}
              </div>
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
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-neutral-300 font-medium mb-1">
                  จำนวนวันใช้งาน
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={newCodeDays}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setNewCodeDays(Number.isFinite(n) ? n : 10);
                  }}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 font-mono-num font-bold text-emerald-300 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-neutral-300 font-medium mb-1">
                  จำนวนคีย์ (ชุด)
                </label>
                <select
                  value={newCodeQuantity}
                  onChange={(e) => setNewCodeQuantity(parseInt(e.target.value, 10) || 1)}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 font-mono-num font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                >
                  <option value={1}>1 คีย์ (ส่งทันที)</option>
                  <option value={3}>3 คีย์</option>
                  <option value={5}>5 คีย์</option>
                  <option value={10}>10 คีย์</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-neutral-300 font-medium mb-1">
                  หมายเหตุ
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={newCodeNote}
                  onChange={(e) => setNewCodeNote(e.target.value)}
                  placeholder="เช่น โอนแล้ว / Line"
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-2.5 text-xs font-bold text-[#04110A] transition-colors"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>{creating ? 'กำลังสร้าง...' : 'สร้างคีย์ส่งลูกค้า'}</span>
                </button>
              </div>
            </form>

            {latestBatch.length > 1 && (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-300">
                    สร้างคีย์ชุดใหม่ {latestBatch.length} คีย์สำเร็จ ({latestBatch[0]?.planDays} วัน)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const text = latestBatch
                        .map(
                          (item, idx) =>
                            `${idx + 1}. ${item.customerName}: ${item.code}\nลิงก์เข้าใช้งาน: ${buildKeyMagicLink(shareUrl, item.code)}`
                        )
                        .join('\n\n');
                      copyText(text, 'batch-all', `คัดลอกคีย์พร้อมลิงก์ทั้ง ${latestBatch.length} ชุดแล้ว`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold text-[#04110A]"
                  >
                    {copiedKey === 'batch-all' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>คัดลอกทั้งหมด ({latestBatch.length} คีย์)</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {latestBatch.map((item) => (
                    <div
                      key={item.code}
                      className="rounded-lg border border-emerald-500/20 bg-[#040906]/90 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-num text-xs font-bold text-emerald-300 truncate">
                          {item.code}
                        </p>
                        <p className="text-[10px] text-neutral-400 truncate">
                          {item.customerName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeliveryTargetCode(item)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-2 py-1 text-[10px] font-bold text-emerald-200"
                      >
                        <Send className="h-3 w-3" />
                        <span>ส่งคีย์</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {latestCreated && latestBatch.length <= 1 && (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-emerald-300 block">
                    คีย์พร้อมส่งให้ {latestCreated.customerName} ({latestCreated.planDays} วัน · เริ่มนับเมื่อลูกค้ากดเข้าใช้ครั้งแรก)
                  </span>
                  <p className="font-mono-num text-xl font-bold tracking-wider text-white">
                    {latestCreated.code}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => setDeliveryTargetCode(latestCreated)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3.5 py-2 font-bold text-white"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>ส่งคีย์ (LINE / SMS / QR)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const magic = buildKeyMagicLink(shareUrl, latestCreated.code);
                      copyText(
                        `🔑 คีย์เข้าใช้งานแอป BWJ REMAP (${latestCreated.planDays} วัน): ${latestCreated.code}\n👉 กดลิงก์นี้เข้าใช้งานทันที:\n${magic}`,
                        `msg-${latestCreated.code}`,
                        'คัดลอกลิงก์กดเข้าแอป + คีย์ส่งลูกค้าแล้ว'
                      );
                      void handleMarkSent(latestCreated.code, 'COPY').catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-2 font-bold text-[#04110A]"
                  >
                    {copiedKey === `msg-${latestCreated.code}` ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>คัดลอกลิงก์ + คีย์</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-emerald-500/20 carbon-card p-4">
              <span className="text-xs text-neutral-400">รหัสที่ออกทั้งหมด</span>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/25 p-4">
              <span className="text-xs text-emerald-200">รอเปิดใช้ (ยังไม่เริ่มนับ)</span>
              <p className="font-mono-num text-2xl font-bold text-emerald-300 mt-1">{stats.waiting}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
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

          {/* All-Key Audit & Automatic Day Extension Panel */}
          <section className="rounded-2xl border border-emerald-500/35 carbon-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ClipboardCheck className="h-4 w-4 shrink-0" />
                  <span>ตรวจเช็คทุกคีย์ &amp; ระบบเพิ่มวันอัตโนมัติ</span>
                </p>
                <p className="text-[11px] text-neutral-300">
                  สถานะเพิ่มวันอัตโนมัติทั้งระบบ:{' '}
                  <strong className={autoExtendEnabled ? 'text-emerald-300' : 'text-neutral-300'}>
                    {autoExtendEnabled
                      ? `เปิดใช้งาน (+${autoExtendDays} วัน เมื่อเหลือน้อยกว่า ${autoExtendTriggerHours} ชม.)`
                      : 'ปิดอยู่ (เลือกเปิดเฉพาะคีย์หรือเปิดทั้งระบบได้)'}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                <button
                  type="button"
                  disabled={checkingAllKeys}
                  onClick={() => void handleCheckAllKeys()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-3.5 py-2 font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>{checkingAllKeys ? 'กำลังตรวจเช็ค...' : 'ตรวจเช็คทุกคีย์เดี๋ยวนี้'}</span>
                </button>

                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() => void handleToggleGlobalAutoExtend(!autoExtendEnabled)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 font-bold transition-colors whitespace-nowrap shrink-0 ${
                    autoExtendEnabled
                      ? 'border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200'
                      : 'border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>
                    {autoExtendEnabled
                      ? 'ปิดเพิ่มวันอัตโนมัติทั้งระบบ'
                      : 'เปิดเพิ่มวันอัตโนมัติทั้งระบบ'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-emerald-500/15 pt-3 text-xs">
              <span className="text-neutral-300 font-medium">เพิ่มวันแบบกลุ่ม:</span>
              <div className="flex items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2 py-1">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={bulkDays}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setBulkDays(Number.isFinite(n) ? Math.max(1, Math.min(365, n)) : defaultDays);
                  }}
                  className="w-12 bg-transparent text-center font-mono-num font-bold text-emerald-300 focus:outline-none"
                />
                <span className="text-neutral-400 pr-1">วัน</span>
              </div>

              <button
                type="button"
                disabled={bulkExtendingScope !== null}
                onClick={() => void handleBulkExtend('EXPIRED_AND_EXPIRING')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 px-3 py-1.5 font-semibold text-amber-200 whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>
                  {bulkExtendingScope === 'EXPIRED_AND_EXPIRING'
                    ? 'กำลังเพิ่มวัน...'
                    : `เพิ่ม +${bulkDays} วัน (คีย์ใกล้หมด/หมดอายุ)`}
                </span>
              </button>

              <button
                type="button"
                disabled={bulkExtendingScope !== null}
                onClick={() => void handleBulkExtend('ALL_ACTIVE')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-[#07130D] hover:bg-emerald-500/20 disabled:opacity-50 px-3 py-1.5 font-semibold text-emerald-200 whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>
                  {bulkExtendingScope === 'ALL_ACTIVE'
                    ? 'กำลังเพิ่มวัน...'
                    : `เพิ่ม +${bulkDays} วัน (ทุกคีย์ที่ใช้งานได้)`}
                </span>
              </button>
            </div>

            {healthReport && (
              <div className="border-t border-emerald-500/15 pt-3 space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num text-neutral-300">
                  <span className="text-emerald-300 font-semibold">
                    ผลตรวจเช็คล่าสุด ({formatDateTh(healthReport.checkedAtMs)})
                  </span>
                  <span>คีย์ทั้งหมด {healthReport.totalCodes}</span>
                  <span>เบอร์ถาวร {healthReport.totalPhones}/10</span>
                  <span>ใช้งานได้ {healthReport.activeCount}</span>
                  <span>ใกล้หมด {healthReport.expiringCount}</span>
                  <span>หมดอายุ {healthReport.expiredCount}</span>
                  <span>ถูกระงับ {healthReport.suspendedCount}</span>
                  <span>ผูกเครื่อง {healthReport.boundDeviceCount}</span>
                  <span className="text-cyan-300 font-semibold">
                    ติดตาม &gt;15 วัน {healthReport.monitoredLongTermCount ?? 0} คีย์
                  </span>
                  <span>เปิดเพิ่มวันอัตโนมัติ {healthReport.autoExtendEnabledCount} คีย์</span>
                  <span className={healthReport.repairedCount > 0 ? 'text-amber-300 font-bold' : ''}>
                    ซ่อมข้อมูล {healthReport.repairedCount} รายการ
                  </span>
                  <span className={healthReport.autoExtendedCount > 0 ? 'text-emerald-300 font-bold' : ''}>
                    เพิ่มวันอัตโนมัติแล้ว {healthReport.autoExtendedCount} คีย์
                  </span>
                </div>

                {healthReport.autoExtendedCodes.length > 0 && (
                  <p className="text-emerald-300 font-mono-num">
                    คีย์ที่ระบบเพิ่มวันอัตโนมัติในรอบนี้: {healthReport.autoExtendedCodes.join(', ')}
                  </p>
                )}

                {healthReport.issues.length > 0 ? (
                  <ul className="space-y-0.5 text-amber-200">
                    {healthReport.issues.map((issue, idx) => (
                      <li key={`${idx}-${issue}`}>• {issue}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-emerald-300">
                    โครงสร้างคีย์และเบอร์ถาวรทุกรายการปกติ 100% ไม่พบความผิดพลาด
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Search & Filter */}
          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาด้วยรหัส BWJ-..., ชื่อลูกค้า หรือหมายเหตุ..."
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-emerald-500/25 carbon-panel p-1 text-xs">
              {(
                [
                  { id: 'ALL', label: 'ทั้งหมด' },
                  { id: 'LONG_TERM', label: 'ติดตาม >15 วัน' },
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
                      ? 'bg-emerald-500 text-[#04110A]'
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
            <div className="rounded-xl border border-emerald-500/20 carbon-card p-8 text-center text-xs text-neutral-400">
              กำลังโหลดรายการรหัสทั้งหมด...
            </div>
          ) : filteredCodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-500/25 carbon-card p-8 text-center text-xs text-neutral-400">
              ยังไม่มีรหัสที่ตรงกับเงื่อนไข — กดปุ่ม &ldquo;ออกรหัสใหม่&rdquo; ด้านบนเพื่อสร้างรหัสให้ลูกค้าได้เลย
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredCodes.map((c) => {
                const isWaiting = c.activatedAtMs === null || c.expiresAtMs === null;
                const remMs = isWaiting ? c.planDays * 24 * 60 * 60 * 1000 : Math.max(0, (c.expiresAtMs ?? 0) - nowMs);
                const isExpired = !isWaiting && remMs <= 0;
                const isSusp = c.status === 'SUSPENDED';
                const isBusy = busyCode === c.code;
                const customVal = customDaysInput[c.code] ?? defaultDays;
                const effectiveAutoExtend =
                  c.autoExtend === true ||
                  (Boolean(systemConfig?.autoExtendEnabled) && c.autoExtend !== false);

                return (
                  <div
                    key={c.code}
                    className="rounded-xl border border-emerald-500/25 carbon-card p-4 space-y-3"
                  >
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-sm font-bold tracking-wider text-emerald-300">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(c.code, `row-${c.code}`, `คัดลอกรหัส ${c.code} แล้ว`)
                            }
                            className="text-neutral-400 hover:text-emerald-300"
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
                            onClick={() => setDeliveryTargetCode(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200"
                            title="เปิดหน้าต่างส่งคีย์ (LINE / SMS / ลิงก์กดเข้าเลย / QR)"
                          >
                            <Send className="h-3 w-3" />
                            <span>ส่งคีย์ให้ลูกค้า</span>
                          </button>
                          <span className="text-xs font-semibold text-white">
                            {c.customerName}
                          </span>

                          {c.sentAtMs ? (
                            <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              ส่งแล้ว ({c.sentChannel || 'SHARE'})
                            </span>
                          ) : (
                            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              ยังไม่ส่ง
                            </span>
                          )}

                          {c.boundDeviceId ? (
                            <span
                              title={c.boundDeviceInfo || c.boundDeviceId}
                              className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200"
                            >
                              ผูกแล้ว (1 เครื่อง)
                            </span>
                          ) : (
                            <span className="rounded border border-emerald-500/20 bg-[#040906]/90 px-2 py-0.5 text-[10px] text-neutral-400">
                              ยังไม่ผูกเครื่อง
                            </span>
                          )}

                          {(c.monitoredLongTerm || c.planDays > 15) && (
                            <span className="rounded border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                              ติดตามตรวจสอบ (&gt;15 วัน)
                            </span>
                          )}

                          {isSusp ? (
                            <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              ถูกระงับ
                            </span>
                          ) : isWaiting ? (
                            <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 font-mono-num">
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
                            <span className="text-emerald-300">
                              หมดอายุ: {formatDateTh(c.expiresAtMs)} ({c.planDays} วัน)
                            </span>
                          )}
                          {(c.monitoredLongTerm || c.planDays > 15) && (
                            <span className="text-cyan-300">
                              ตรวจติดตามแล้ว {c.monitorCheckCount ?? 1} ครั้ง
                              {c.lastMonitoredAtMs
                                ? ` · ล่าสุด ${formatDateTh(c.lastMonitoredAtMs)}`
                                : ''}
                            </span>
                          )}
                          {(effectiveAutoExtend || (c.autoExtendCount ?? 0) > 0) && (
                            <span className={effectiveAutoExtend ? 'text-emerald-300' : 'text-neutral-400'}>
                              เพิ่มวันอัตโนมัติ: {effectiveAutoExtend ? 'เปิด' : 'ปิด'}
                              {(c.autoExtendCount ?? 0) > 0 ? ` · เพิ่มแล้ว ${c.autoExtendCount} ครั้ง` : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-xs">
                        <div className="flex items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 overflow-hidden">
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
                            className="inline-flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500/30 border-l border-emerald-500/25 px-2.5 py-1.5 font-semibold text-emerald-200 disabled:opacity-50"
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
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-[#07130D] px-2.5 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>รีเซ็ต {defaultDays} วัน</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyCode(c.code);
                            const nextAuto = !effectiveAutoExtend;
                            try {
                              const res = await adminSetCodeAutoExtend(c.code, nextAuto);
                              await loadOverview(false);
                              notify(
                                nextAuto
                                  ? `เปิดเพิ่มวันอัตโนมัติให้ ${c.code} แล้ว${res.autoExtendedNow ? ' (เพิ่มวันทันที)' : ''}`
                                  : `ปิดเพิ่มวันอัตโนมัติให้ ${c.code} แล้ว`
                              );
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'ตั้งค่าเพิ่มวันอัตโนมัติไม่สำเร็จ');
                            } finally {
                              setBusyCode(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 ${
                            effectiveAutoExtend
                              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                              : 'border-emerald-500/25 bg-[#040906]/90 text-neutral-300 hover:text-white'
                          }`}
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>{effectiveAutoExtend ? 'ต่อวันอัตโนมัติ: เปิด' : 'ต่อวันอัตโนมัติ: ปิด'}</span>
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

                        {c.boundDeviceId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyCode(c.code);
                              try {
                                await adminResetCodeDevice(c.code);
                                await loadOverview(false);
                                notify(`ปลดล็อกเครื่องของคีย์ ${c.code} แล้ว (พร้อมย้ายเครื่องใหม่)`);
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'ปลดล็อกเครื่องไม่สำเร็จ');
                              } finally {
                                setBusyCode(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            <span>ปลดล็อกเครื่อง</span>
                          </button>
                        )}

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
                          className="rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-1.5 font-semibold text-neutral-300 hover:text-white"
                        >
                          หมายเหตุ
                        </button>
                      </div>
                    </div>

                    {c.note && editingNoteCode !== c.code && (
                      <p className="text-[11px] text-amber-300 border-t border-emerald-500/15 pt-2">
                        หมายเหตุ: {c.note}
                      </p>
                    )}

                    {editingNoteCode === c.code && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-emerald-500/15 pt-2.5">
                        <input
                          type="text"
                          maxLength={300}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="ใส่หมายเหตุของลูกค้าคนนี้..."
                          className="flex-1 min-w-[200px] rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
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
                          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-[#04110A] hover:bg-emerald-400"
                        >
                          บันทึก
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNoteCode(null)}
                          className="rounded-lg border border-emerald-500/25 px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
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

      {activeTab === 'PENDING' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-emerald-500/35 carbon-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <UserCheck className="h-4 w-4" />
                <span>คำขอสิทธิ์ &amp; ขอรับคีย์จากหน้าจอลูกค้า ({pendingCount} รายการรออนุมัติ)</span>
              </p>
              <p className="text-xs text-neutral-300">
                เมื่อลูกค้ากดขอสิทธิ์เข้ามา แอดมินกดออกคีย์ {defaultDays} วัน (หรืออนุมัติเบอร์ถาวร) แล้วกดส่งคีย์กลับให้ลูกค้าได้ทันที
              </p>
            </div>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-500/25 carbon-card p-8 text-center text-xs text-neutral-400">
              ยังไม่มีคำขออนุมัติสิทธิ์จากลูกค้าเข้ามาในขณะนี้
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingRequests.map((reqItem) => {
                const isBusy = busyPendingId === reqItem.id;
                const looksPhone = /^0\d{8,9}$/.test(reqItem.phoneOrCode.trim()) || /^\+?66\d{8,9}$/.test(reqItem.phoneOrCode.trim());
                const issuedCodeRecord = reqItem.issuedCode
                  ? codes.find((c) => c.code === reqItem.issuedCode)
                  : undefined;

                return (
                  <div
                    key={reqItem.id}
                    className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      reqItem.status === 'PENDING'
                        ? 'border-amber-500/40 carbon-card'
                        : 'border-emerald-500/20 bg-[#040906]/80'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-sm font-bold text-white">
                          {reqItem.phoneOrCode}
                        </span>
                        <span className="text-xs font-semibold text-emerald-300">
                          {reqItem.customerName}
                        </span>
                        {reqItem.status === 'PENDING' ? (
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            รออนุมัติ
                          </span>
                        ) : reqItem.status === 'APPROVED' ? (
                          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            อนุมัติแล้ว
                          </span>
                        ) : (
                          <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                            ปฏิเสธแล้ว
                          </span>
                        )}
                        {reqItem.issuedCode && (
                          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-emerald-200">
                            คีย์ที่ออก: {reqItem.issuedCode}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-neutral-400 truncate">
                        ส่งคำขอเมื่อ: {formatDateTh(reqItem.createdAtMs)} · อุปกรณ์: {reqItem.deviceInfo}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                      {reqItem.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyPendingId(reqItem.id);
                              try {
                                const res = await adminApprovePendingRequest(reqItem.id, {
                                  mode: 'CODE',
                                  days: defaultDays,
                                });
                                await loadOverview(false, true);
                                if (res.issuedCode) {
                                  setDeliveryTargetCode(res.issuedCode);
                                  notify(`อนุมัติและออกคีย์ ${res.issuedCode.code} (${defaultDays} วัน) แล้ว`);
                                } else {
                                  notify(`อนุมัติคำขอ ${reqItem.phoneOrCode} แล้ว`);
                                }
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
                              } finally {
                                setBusyPendingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-3 py-2 font-bold text-[#04110A]"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>อนุมัติ &amp; ออกคีย์ {defaultDays} วัน</span>
                          </button>

                          {looksPhone && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyPendingId(reqItem.id);
                                try {
                                  await adminApprovePendingRequest(reqItem.id, { mode: 'PHONE' });
                                  await loadOverview(false, true);
                                  notify(`อนุมัติเบอร์ ${reqItem.phoneOrCode} เป็นสิทธิ์ถาวรแล้ว`);
                                } catch (err) {
                                  notify(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
                                } finally {
                                  setBusyPendingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 px-3 py-2 font-bold text-emerald-200"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              <span>อนุมัติเบอร์ถาวร</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyPendingId(reqItem.id);
                              try {
                                await adminRejectPendingRequest(reqItem.id);
                                await loadOverview(false);
                                notify(`ปฏิเสธคำขอ ${reqItem.phoneOrCode} แล้ว`);
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
                              } finally {
                                setBusyPendingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 px-3 py-2 font-semibold text-red-200"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>ปฏิเสธ</span>
                          </button>
                        </>
                      )}

                      {reqItem.status === 'APPROVED' && issuedCodeRecord && (
                        <button
                          type="button"
                          onClick={() => setDeliveryTargetCode(issuedCodeRecord)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3 py-2 font-bold text-white"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>ส่งคีย์ {issuedCodeRecord.code}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'POLICY' && (
        <section className="rounded-2xl border border-emerald-500/25 carbon-panel p-5 sm:p-6 space-y-5 max-w-2xl">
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
                    setDefaultDays(Number.isFinite(v) ? v : 1);
                  }}
                  className="w-28 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-sm font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                />
                <span className="text-neutral-400">วัน (ค่าเริ่มต้น: 1 วัน)</span>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-[#040906]/75 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5" />
                    <span>ระบบเพิ่มวันอัตโนมัติ (Auto-Extend)</span>
                  </p>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    เพิ่มวันให้อัตโนมัติเมื่อคีย์ที่ใช้งานอยู่ใกล้หมดอายุหรือหมดอายุแล้ว (ไม่ทำงานกับคีย์ที่ถูกระงับ)
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoExtendEnabled}
                    onChange={(e) => setAutoExtendEnabled(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 rounded"
                  />
                  <span className="text-xs font-bold text-white whitespace-nowrap">
                    {autoExtendEnabled ? 'เปิดทั้งระบบ' : 'ปิดทั้งระบบ'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 mb-1">
                    จำนวนวันที่เพิ่มให้อัตโนมัติต่อรอบ (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={autoExtendDays}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      setAutoExtendDays(Number.isFinite(v) ? Math.max(1, Math.min(365, v)) : 10);
                    }}
                    className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-sm font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 mb-1">
                    เริ่มเพิ่มวันอัตโนมัติล่วงหน้า (ชั่วโมงก่อนหมดอายุ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={autoExtendTriggerHours}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      setAutoExtendTriggerHours(
                        Number.isFinite(v) ? Math.max(0, Math.min(168, v)) : 24
                      );
                    }}
                    className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-sm font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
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
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <Smartphone className="h-4 w-4" />
                    <span>ลิงก์ส่งให้ลูกค้ากดติดตั้ง / อัปเดตทับตัวเก่า</span>
                  </p>
                  <p className="text-[11px] text-neutral-300 mt-0.5">
                    ลูกค้าเปิดลิงก์ได้เลยโดยไม่ต้องเข้า GitHub · อัปเดตเวอร์ชันใหม่ทับตัวเก่าโดยไม่เสียข้อมูลเดิม
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const resolvedApk = normalizeApkDownloadUrl(apkDownloadUrlInput) || apkDownloadUrl;
                    const resolvedIos = getSafeOptionalHttpUrl(iosInstallUrlInput) || iosInstallUrl;
                    const lines = [
                      '📲 ลิงก์ติดตั้ง / อัปเดตแอป BWJ REMAP',
                      '',
                      `1) กดเข้าใช้งาน / ติดตั้งหน้าเว็บ (iPhone · Android · PC · อัปเดตอัตโนมัติ):`,
                      shareUrl,
                      ...(resolvedApk
                        ? [
                            '',
                            '2) โหลดไฟล์ติดตั้งแอป Android (.APK กดติดตั้งทับตัวเก่าได้เลย):',
                            resolvedApk,
                          ]
                        : []),
                      ...(resolvedIos
                        ? ['', '3) ลิงก์ติดตั้ง iPhone / iPad (iOS):', resolvedIos]
                        : []),
                    ].join('\n');
                    copyText(lines, 'customer-install-bundle', 'คัดลอกลิงก์ + ข้อความส่งลูกค้าแล้ว');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-[11px] font-bold text-[#04110A] transition-colors shrink-0"
                >
                  {copiedKey === 'customer-install-bundle' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>คัดลอกข้อความ+ลิงก์ส่งลูกค้า</span>
                </button>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-300 block">
                  ลิงก์หลัก (เปิดบน Safari iPhone / Chrome Android / PC เพื่อติดตั้ง PWA &amp; อัปเดตอัตโนมัติ)
                </span>
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-2.5 py-2">
                  <Link2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <code className="font-mono-num text-[11px] text-emerald-300 truncate flex-1 select-all">
                    {shareUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(shareUrl, 'policy-share-url', 'คัดลอกลิงก์หลักแล้ว')}
                    className="rounded bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 text-[10px] font-bold text-emerald-200"
                  >
                    {copiedKey === 'policy-share-url' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-neutral-300">
                  ลิงก์ไฟล์ Android APK (ลูกค้ากดแล้วโหลดไฟล์ .apk ไปติดตั้งทับตัวเก่าได้ทันที)
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={apkDownloadUrlInput}
                  onChange={(e) => setApkDownloadUrlInput(e.target.value)}
                  placeholder="วางลิงก์ GitHub Repo เช่น https://github.com/ชื่อบัญชี/BWJ-CONNECT หรือลิงก์ .apk"
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-xs text-emerald-300 placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                />
                <p className="text-[11px] text-neutral-400">
                  แนะนำ: วางแค่ลิงก์ GitHub Repo ของคุณ ระบบจะแปลงเป็น{' '}
                  <code className="text-emerald-300">.../releases/latest/download/BWJ-reMAP.apk</code>{' '}
                  ให้อัตโนมัติเมื่อกดบันทึก
                </p>
                {normalizeApkDownloadUrl(apkDownloadUrlInput) && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#040906]/90 px-2.5 py-2">
                    <Download className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <code className="font-mono-num text-[11px] text-emerald-200 truncate flex-1 select-all">
                      {normalizeApkDownloadUrl(apkDownloadUrlInput)}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          normalizeApkDownloadUrl(apkDownloadUrlInput),
                          'policy-apk-url',
                          'คัดลอกลิงก์โหลด/อัปเดต APK แล้ว'
                        )
                      }
                      className="rounded bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 text-[10px] font-bold text-emerald-200"
                    >
                      {copiedKey === 'policy-apk-url' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์ APK'}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-neutral-300">
                  ลิงก์ติดตั้งแอป iPhone / iPad (ไม่บังคับ — เช่น TestFlight หรือ AltStore)
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={iosInstallUrlInput}
                  onChange={(e) => setIosInstallUrlInput(e.target.value)}
                  placeholder="https://testflight.apple.com/join/... (เว้นว่างได้ ถ้าให้ลูกค้าเปิดผ่าน Safari/Bluefy)"
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-xs text-emerald-300 placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-300 mb-1.5">
                ลิงก์แชทกลุ่ม LINE (แสดงปุ่ม &ldquo;เข้าแชทกลุ่ม LINE&rdquo; ให้ลูกค้ากดเข้าได้ทันที)
              </label>
              <input
                type="url"
                maxLength={300}
                value={lineGroupUrl}
                onChange={(e) => setLineGroupUrl(e.target.value)}
                placeholder="https://line.me/R/ti/g/F-QnZqgKJV"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2.5 font-mono-num text-xs text-emerald-300 placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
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
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-amber-300">
                    โหมดปิดระบบชั่วคราว &amp; ป้ายประกาศปิดระบบ
                  </p>
                  <p className="text-[11px] text-neutral-300 mt-0.5">
                    เมื่อเปิดโหมดนี้ ระบบจะปิดทุกคีย์และเบอร์โทร ยกเว้น RIDER REMAP และแอดมิน (0636417425)
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={maintenanceClosed}
                    onChange={(e) => setMaintenanceClosed(e.target.checked)}
                    className="h-4 w-4 accent-amber-500 rounded"
                  />
                  <span className="text-xs font-bold text-white whitespace-nowrap">
                    {maintenanceClosed ? 'ปิดระบบอยู่ (เฉพาะ VIP/แอดมิน)' : 'เปิดระบบปกติ'}
                  </span>
                </label>
              </div>

              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 mb-1">
                    หัวข้อป้ายประกาศปิดระบบ
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={maintenanceBannerTitle}
                    onChange={(e) => setMaintenanceBannerTitle(e.target.value)}
                    className="w-full rounded-lg border border-amber-500/30 bg-[#040906]/90 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-300 mb-1">
                    ข้อความป้ายประกาศปิดระบบ (หน้าล็อกอิน)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={maintenanceBannerMessage}
                    onChange={(e) => setMaintenanceBannerMessage(e.target.value)}
                    className="w-full rounded-lg border border-amber-500/30 bg-[#040906]/90 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savingPolicy}
                onClick={async () => {
                  setSavingPolicy(true);
                  try {
                    const normalizedApk = normalizeApkDownloadUrl(apkDownloadUrlInput);
                    const normalizedIos = getSafeOptionalHttpUrl(iosInstallUrlInput);
                    const res = await adminSaveSystemPolicy({
                      defaultDays,
                      autoExtendEnabled,
                      autoExtendDays,
                      autoExtendTriggerHours,
                      contactText,
                      lineGroupUrl,
                      apkDownloadUrl: normalizedApk,
                      iosInstallUrl: normalizedIos,
                      announcement,
                      maintenanceClosed,
                      maintenanceBannerTitle,
                      maintenanceBannerMessage,
                    });
                    setApkDownloadUrlInput(res.systemConfig.apkDownloadUrl ?? normalizedApk);
                    setIosInstallUrlInput(res.systemConfig.iosInstallUrl ?? normalizedIos);
                    await refreshSession();
                    await loadOverview(false);
                    notify(
                      res.autoExtendedCount
                        ? `บันทึกการตั้งค่าแล้ว · เพิ่มวันอัตโนมัติ ${res.autoExtendedCount} คีย์`
                        : 'บันทึกการตั้งค่าเรียบร้อยแล้ว'
                    );
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
                  } finally {
                    setSavingPolicy(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-[#04110A] transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{savingPolicy ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
              </button>

              <button
                type="button"
                disabled={pushingUpdate}
                onClick={() => void handlePushCustomerUpdate(announcement)}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${pushingUpdate ? 'animate-spin' : ''}`} />
                <span>
                  {pushingUpdate
                    ? 'กำลังอัปเดตทั้งหมด...'
                    : 'อัปเดตทั้งหมด & แจ้งลูกค้าทุกคนทันที'}
                </span>
              </button>
            </div>
            {systemConfig?.appVersion && (
              <p className="text-[11px] font-mono-num text-neutral-400">
                เวอร์ชันปัจจุบันที่ปล่อยให้ลูกค้า: <span className="text-emerald-300 font-bold">{systemConfig.appVersion}</span>
                {systemConfig.releaseUpdatedAtMs
                  ? ` · อัปเดตล่าสุด ${formatDateTh(systemConfig.releaseUpdatedAtMs)}`
                  : ''}
              </p>
            )}
          </div>
        </section>
      )}

      {activeTab === 'AUDIT' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-cyan-400/35 carbon-panel p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cyan-500/20 pb-3">
              <div className="space-y-0.5">
                <h2 className="font-display text-base font-bold text-cyan-200 flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-cyan-300 shrink-0" />
                  <span>ตัวตรวจสอบข้อมูลคีย์ระยะยาว (&gt;15 วัน) · {monitoredLongTermCodes.length} รายการ</span>
                </h2>
                <p className="text-[11px] text-neutral-300">
                  คีย์ที่ออกใหม่ ต่ออายุ หรือเปิดใช้งานเกิน 15 วันจะถูกบันทึกลงรายการนี้โดยอัตโนมัติเพื่อตรวจสอบสถานะตลอดเวลา
                </p>
              </div>
              <button
                type="button"
                disabled={checkingAllKeys}
                onClick={() => void handleCheckAllKeys()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 hover:bg-cyan-500/30 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-cyan-100 transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>{checkingAllKeys ? 'กำลังตรวจเช็ค...' : 'ตรวจเช็คและอัปเดตเดี๋ยวนี้'}</span>
              </button>
            </div>

            {monitoredLongTermCodes.length === 0 ? (
              <div className="py-6 text-center text-xs text-neutral-400">
                ยังไม่มีคีย์ระยะเวลาเกิน 15 วันที่บันทึกในตัวตรวจสอบข้อมูล
              </div>
            ) : (
              <div className="space-y-2">
                {monitoredLongTermCodes.map((c) => {
                  const isSusp = c.status === 'SUSPENDED';
                  const isWaiting = c.activatedAtMs === null || c.expiresAtMs === null;
                  const remMs = isWaiting
                    ? c.planDays * 24 * 60 * 60 * 1000
                    : Math.max(0, (c.expiresAtMs ?? 0) - nowMs);
                  const isExpired = !isWaiting && remMs <= 0;

                  return (
                    <div
                      key={`inspector-${c.code}`}
                      className="rounded-xl border border-cyan-500/25 bg-[#040a0e]/85 px-3.5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-sm font-bold tracking-wider text-cyan-300">
                            {c.code}
                          </span>
                          <span className="font-semibold text-white">{c.customerName}</span>
                          <span className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-cyan-200">
                            {c.planDays} วัน
                          </span>
                          {isSusp ? (
                            <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              ถูกระงับ
                            </span>
                          ) : isWaiting ? (
                            <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                              รอเปิดใช้
                            </span>
                          ) : isExpired ? (
                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                              หมดอายุแล้ว
                            </span>
                          ) : (
                            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                              เหลือ {formatRemainingTime(remMs)}
                            </span>
                          )}
                          <span className="rounded border border-neutral-700 bg-black/40 px-2 py-0.5 text-[10px] text-neutral-300">
                            {c.boundDeviceId ? 'ผูกเครื่องแล้ว (1 เครื่อง)' : 'ยังไม่ผูกเครื่อง'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] font-mono-num text-neutral-400">
                          <span>บันทึกเข้าตัวตรวจสอบ: {formatDateTh(c.monitoredSinceMs ?? c.createdAtMs)}</span>
                          <span className="text-cyan-300">
                            ตรวจแล้ว {c.monitorCheckCount ?? 1} ครั้ง
                          </span>
                          <span>ตรวจล่าสุด: {formatDateTh(c.lastMonitoredAtMs ?? c.updatedAtMs)}</span>
                          {!isWaiting && <span>หมดอายุ: {formatDateTh(c.expiresAtMs)}</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(c.code, `inspect-${c.code}`, `คัดลอกรหัส ${c.code} แล้ว`)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 transition-colors shrink-0 self-start lg:self-center"
                      >
                        {copiedKey === `inspect-${c.code}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === `inspect-${c.code}` ? 'คัดลอกแล้ว' : 'คัดลอกคีย์'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-emerald-500/25 carbon-panel p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-emerald-500/15 pb-3">
              <h2 className="font-display text-base font-bold text-white">
                ประวัติการออกรหัสและจัดการสิทธิ์ (ล่าสุด 200 รายการ)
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
                    className={`rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                      log.action === 'TRACK_LONG_KEY'
                        ? 'border-cyan-400/35 bg-cyan-950/20'
                        : 'border-emerald-500/20 bg-[#040906]/85'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                            log.action === 'TRACK_LONG_KEY'
                              ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                              : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          }`}
                        >
                          {log.action === 'TRACK_LONG_KEY' ? 'ตรวจสอบ >15 วัน' : log.action}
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
        </div>
      )}

      {activeTab === 'FLASH_LOGS' && (
        <section className="rounded-2xl border border-emerald-500/25 carbon-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/15 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-400" />
                <span>Log ตอนอัดกล่อง ECU อัตโนมัติ (ดึงข้อมูลรายเบอร์)</span>
              </h2>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                บันทึกรายละเอียด TX/RX, รหัสกล่อง, Header และสาเหตุทุกครั้งที่ลูกค้ากดอัดกล่อง
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={flashLogSearch}
                  onChange={(e) => setFlashLogSearch(e.target.value)}
                  placeholder="กรองเบอร์/ชื่อ/รหัสกล่อง เช่น 0827194569"
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#040906] text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none w-56"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const list = await fetchFlashSessionLogs(flashLogSearch).catch(() => []);
                  setFlashLogs(list);
                  notify(`ดึง Log อัดกล่องล่าสุดแล้ว (${list.length} รายการ)`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>ดึงข้อมูลล่าสุด</span>
              </button>
            </div>
          </div>

          {(() => {
            const q = flashLogSearch.trim().toLowerCase();
            const filtered = q
              ? flashLogs.filter(
                  (item) =>
                    item.reporterCode.toLowerCase().includes(q) ||
                    item.reporterName.toLowerCase().includes(q) ||
                    item.ecuCode.toLowerCase().includes(q) ||
                    item.ecmId.toLowerCase().includes(q) ||
                    item.fileName.toLowerCase().includes(q)
                )
              : flashLogs;
            if (filtered.length === 0) {
              return (
                <div className="py-10 text-center text-xs text-neutral-400 space-y-1">
                  <p>
                    {q
                      ? `ยังไม่พบประวัติการอัดกล่องของ "${flashLogSearch.trim()}"`
                      : 'ยังไม่มีข้อมูลการอัดกล่องที่ถูกบันทึกเข้ามา'}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    เมื่อลูกค้าอัปเดตเป็นเวอร์ชันนี้แล้วกดอัดกล่อง ระบบจะดึงข้อมูล TX/RX มาบันทึกให้อัตโนมัติทันที
                  </p>
                </div>
              );
            }
            return (
              <div className="space-y-3">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                      item.success
                        ? 'border-emerald-500/35 bg-[#040906]/90'
                        : 'border-amber-500/40 bg-amber-950/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              item.success
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-red-500/20 text-red-300 border border-red-500/40'
                            }`}
                          >
                            {item.success ? 'อัดสำเร็จ' : 'อัดล้มเหลว'}
                          </span>
                          <span className="font-mono-num font-bold text-white">
                            {item.reporterCode}
                          </span>
                          {item.reporterName && item.reporterName !== item.reporterCode && (
                            <span className="text-neutral-300">({item.reporterName})</span>
                          )}
                          <span className="font-mono-num text-[11px] text-emerald-300">
                            {item.ecuCode} · {item.vehicleModel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-neutral-400">
                          <span>ไฟล์: {item.fileName || '-'} ({item.fileSizeKb} KB)</span>
                          <span>Header: {item.headerMode} ({item.activeHeader})</span>
                          <span>Checksum: {item.checksumOffsetHex}</span>
                          {item.ecmId && <span>ECM ID: {item.ecmId}</span>}
                          {item.recoveryMode && (
                            <span className="text-amber-300 font-bold">Recovery</span>
                          )}
                          <span>เวลาใช้: {(item.durationMs / 1000).toFixed(1)}s</span>
                        </div>
                        {item.errorMessage && (
                          <p className="text-[11px] font-semibold text-amber-200">
                            สาเหตุ: {item.errorMessage}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono-num text-neutral-500">
                          {formatDateTh(item.createdAtMs)}
                        </span>
                        <button
                          type="button"
                          disabled={busyFlashLogId === item.id}
                          onClick={async () => {
                            setBusyFlashLogId(item.id);
                            try {
                              await adminDeleteFlashSessionLog(item.id);
                              setFlashLogs((prev) => prev.filter((x) => x.id !== item.id));
                            } finally {
                              setBusyFlashLogId(null);
                            }
                          }}
                          className="rounded-lg border border-red-500/30 bg-red-950/30 p-1.5 text-red-300 hover:bg-red-900/40"
                          title="ลบ Log นี้"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.logs.length > 0 && (
                      <div className="rounded-lg border border-emerald-500/20 bg-[#020504] p-2.5 max-h-40 overflow-y-auto space-y-1 font-mono-num text-[10px] text-neutral-300">
                        {item.logs.map((line, i) => (
                          <div
                            key={i}
                            className={
                              line.includes('ผิดพลาด') || line.includes('timeout') || line.includes('bad-cs')
                                ? 'text-red-300'
                                : line.includes('RX <<')
                                ? 'text-emerald-300'
                                : line.includes('TX >>')
                                ? 'text-sky-300'
                                : 'text-neutral-300'
                            }
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </section>
      )}

      {activeTab === 'ISSUES' && (
        <IssueReportGroupPanel
          isAdminView={true}
          onIssuesCountChange={(openCount) => setOpenIssuesCount(openCount)}
        />
      )}

      {activeTab === 'VAULT' && (
        <AdminVaultUploaderPanel
          ecuProfiles={loadEcuProfiles()}
          sharedVaultFiles={vaultFiles}
          onRefreshVault={async () => {
            const list = await fetchSharedVaultFiles();
            setVaultFiles(list);
          }}
          onVaultChanged={setVaultFiles}
        />
      )}

      {activeTab === 'HOMEPAGE' && (
        <section className="rounded-2xl border border-emerald-500/25 carbon-panel p-4 sm:p-5">
          <HomepageContentEditor />
        </section>
      )}
    </div>
  );
};
