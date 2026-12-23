import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  IssueReportRecord,
  IssueSeverity,
  IssueStatus,
  adminDeleteIssueReport,
  adminUpdateIssueReport,
  buildLineShareMessageUrl,
  fetchIssueReports,
  formatIssueReportForLine,
  getSafeLineGroupUrl,
  submitIssueReport,
} from '../lib/accessClient';
import { useAccess } from './AccessProvider';

export interface IssueReportGroupPanelProps {
  defaultVehicleModel?: string;
  defaultEcuCode?: string;
  defaultHeaderMode?: string;
  defaultEcmId?: string;
  otgConnected?: boolean;
  isAdminView?: boolean;
  hideCreateForm?: boolean;
  defaultCollapsed?: boolean;
  onIssuesCountChange?: (openCount: number, totalCount: number) => void;
}

const ISSUE_CATEGORIES = [
  'เชื่อมต่อสาย OTG / K-Line',
  'เปลี่ยน Header 0x72 / 0x7E',
  'ไฟล์ .bin / .xdf ไม่ครบหรือเปิดไม่ได้',
  'ดูดรอม / แฟลช / แก้ Checksum',
  'หน้าจูน / เก็บค่า AF Live',
  'คีย์ใช้งาน / สิทธิ์เข้าใช้',
  'อื่นๆ',
];

const QUICK_ISSUE_PRESETS: Array<{
  label: string;
  category: string;
  severity: IssueSeverity;
  template: string;
}> = [
  {
    label: 'เสียบ OTG แล้วอ่านกล่องไม่ติด',
    category: 'เชื่อมต่อสาย OTG / K-Line',
    severity: 'HIGH',
    template: 'เสียบสาย OTG แล้วระบบยังไม่ตอบสนองกับกล่อง ช่วยเช็กขา TX/RX หรือ Header ให้หน่อยครับ',
  },
  {
    label: 'สลับ Header 0x72 / 0x7E แล้วไม่ผ่าน',
    category: 'เปลี่ยน Header 0x72 / 0x7E',
    severity: 'HIGH',
    template: 'ลองสลับโหมดหัวข้อ 0x72 และ 0x7E แล้ว ยังไม่สามารถ Init กล่องได้ครับ',
  },
  {
    label: 'หาไฟล์ .bin / .xdf รุ่นรถไม่เจอ',
    category: 'ไฟล์ .bin / .xdf ไม่ครบหรือเปิดไม่ได้',
    severity: 'MEDIUM',
    template: 'ตรวจสอบรุ่นรถแล้วไม่พบไฟล์ปรับจูน หรือไฟล์ XDF ยังไม่ตรงรุ่นครับ',
  },
  {
    label: 'แฟลชกล่อง / ดูดรอมไม่ผ่าน',
    category: 'ดูดรอม / แฟลช / แก้ Checksum',
    severity: 'HIGH',
    template: 'ดำเนินการอ่านหรือแฟลชไฟล์ลงกล่องแล้วค้างหรือติดปัญหา Checksum ครับ',
  },
  {
    label: 'ค่า AF / เซนเซอร์เพี้ยน',
    category: 'หน้าจูน / เก็บค่า AF Live',
    severity: 'MEDIUM',
    template: 'เปิดหน้าเก็บค่า AF หรืออ่านค่าเซนเซอร์แล้วค่าไม่นิ่งครับ',
  },
];

function formatDateTh(ms: number | null | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function getSeverityLabel(severity: IssueSeverity): string {
  if (severity === 'HIGH') return 'ด่วนมาก';
  if (severity === 'LOW') return 'ทั่วไป';
  return 'ปานกลาง';
}

export const IssueReportGroupPanel: React.FC<IssueReportGroupPanelProps> = ({
  defaultVehicleModel = '',
  defaultEcuCode = '',
  defaultHeaderMode = 'AUTO',
  defaultEcmId = '',
  otgConnected = false,
  isAdminView,
  hideCreateForm = false,
  defaultCollapsed,
  onIssuesCountChange,
}) => {
  const { accessState, session, systemConfig } = useAccess();
  const isAdmin = isAdminView ?? accessState.isAdmin;
  const lineGroupUrl = getSafeLineGroupUrl(systemConfig?.lineGroupUrl);

  const [isCollapsed, setIsCollapsed] = useState<boolean>(
    defaultCollapsed ?? !isAdminView
  );
  const [issues, setIssues] = useState<IssueReportRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | IssueStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form states
  const [vehicleModel, setVehicleModel] = useState(defaultVehicleModel);
  const [ecuCode, setEcuCode] = useState(defaultEcuCode);
  const [headerMode, setHeaderMode] = useState(defaultHeaderMode);
  const [category, setCategory] = useState(ISSUE_CATEGORIES[0]);
  const [severity, setSeverity] = useState<IssueSeverity>('HIGH');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<{
    id: string;
    formattedText: string;
    copied: boolean;
  } | null>(null);

  // Row interaction states
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (defaultVehicleModel) setVehicleModel(defaultVehicleModel);
  }, [defaultVehicleModel]);

  useEffect(() => {
    if (defaultEcuCode) setEcuCode(defaultEcuCode);
  }, [defaultEcuCode]);

  useEffect(() => {
    if (defaultHeaderMode) setHeaderMode(defaultHeaderMode);
  }, [defaultHeaderMode]);

  const onIssuesCountChangeRef = useRef(onIssuesCountChange);
  onIssuesCountChangeRef.current = onIssuesCountChange;

  const loadIssues = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchIssueReports();
      setIssues(list);
      const openCount = list.filter((item) => item.status === 'OPEN').length;
      onIssuesCountChangeRef.current?.(openCount, list.length);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถโหลดตารางแจ้งปัญหาได้');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIssues(true);
  }, [loadIssues]);

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMessage = message.trim();
    if (trimmedMessage.length < 3) {
      setErrorMsg('กรุณากรอกรายละเอียดอาการหรือปัญหาอย่างน้อย 3 ตัวอักษร');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await submitIssueReport({
        vehicleModel: vehicleModel.trim() || defaultVehicleModel || '-',
        ecuCode: ecuCode.trim() || defaultEcuCode || '-',
        headerMode: headerMode.trim() || defaultHeaderMode || 'AUTO',
        ecmId: defaultEcmId || '',
        otgConnected,
        category,
        severity,
        message: trimmedMessage,
      });
      const nextList = [created, ...issues];
      setIssues(nextList);
      onIssuesCountChange?.(
        nextList.filter((item) => item.status === 'OPEN').length,
        nextList.length
      );
      const formattedText = formatIssueReportForLine(created);
      const copied = await copyToClipboard(formattedText);
      setSubmittedNotice({
        id: created.id,
        formattedText,
        copied,
      });
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกแจ้งปัญหาไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRow = async (row: IssueReportRecord) => {
    const text = formatIssueReportForLine(row);
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedRowId(row.id);
      window.setTimeout(() => {
        setCopiedRowId((prev) => (prev === row.id ? null : prev));
      }, 2500);
    }
  };

  const handleAdminStatusToggle = async (row: IssueReportRecord) => {
    const nextStatus: IssueStatus = row.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
    setBusyRowId(row.id);
    setErrorMsg(null);
    try {
      const updated = await adminUpdateIssueReport(row.id, { status: nextStatus });
      const nextList = issues.map((item) => (item.id === updated.id ? updated : item));
      setIssues(nextList);
      onIssuesCountChange?.(
        nextList.filter((item) => item.status === 'OPEN').length,
        nextList.length
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleAdminSaveReply = async (row: IssueReportRecord) => {
    const reply = (replyDrafts[row.id] ?? row.adminReply ?? '').trim();
    setBusyRowId(row.id);
    setErrorMsg(null);
    try {
      const updated = await adminUpdateIssueReport(row.id, {
        adminReply: reply,
        status: reply ? 'RESOLVED' : row.status,
      });
      const nextList = issues.map((item) => (item.id === updated.id ? updated : item));
      setIssues(nextList);
      onIssuesCountChange?.(
        nextList.filter((item) => item.status === 'OPEN').length,
        nextList.length
      );
      setEditingReplyId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกคำตอบไม่สำเร็จ');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleAdminDeleteRow = async (id: string) => {
    setBusyRowId(id);
    setErrorMsg(null);
    try {
      await adminDeleteIssueReport(id);
      const nextList = issues.filter((item) => item.id !== id);
      setIssues(nextList);
      onIssuesCountChange?.(
        nextList.filter((item) => item.status === 'OPEN').length,
        nextList.length
      );
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ');
    } finally {
      setBusyRowId(null);
    }
  };

  const stats = useMemo(() => {
    const open = issues.filter((i) => i.status === 'OPEN').length;
    const resolved = issues.length - open;
    return { total: issues.length, open, resolved };
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return issues.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.vehicleModel.toLowerCase().includes(q) ||
        row.ecuCode.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        row.message.toLowerCase().includes(q) ||
        row.reporterName.toLowerCase().includes(q) ||
        row.reporterCode.toLowerCase().includes(q) ||
        row.headerMode.toLowerCase().includes(q) ||
        row.adminReply.toLowerCase().includes(q)
      );
    });
  }, [issues, searchQuery, statusFilter]);

  return (
    <section
      id="issue-report-group-table"
      className={`carbon-panel rounded-2xl border border-emerald-500/30 p-5 ${
        isCollapsed ? '' : 'space-y-5'
      }`}
    >
      {/* Header row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-[#06C755] shrink-0" />
            <span>ตารางแจ้งปัญหาเข้าแชทกลุ่ม</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300">
            <span>บันทึกรายการปัญหาพร้อมรุ่นรถ รหัสกล่อง และโหมด Header แล้วส่งเข้าแชทกลุ่ม LINE ทันที</span>
            <span aria-hidden="true" className="text-neutral-500">
              ·
            </span>
            <span className="font-mono-num tabular-nums text-amber-300">
              รอตรวจสอบ {stats.open} รายการ
            </span>
            <span aria-hidden="true" className="text-neutral-500">
              ·
            </span>
            <span className="font-mono-num tabular-nums text-emerald-300">
              แก้ไขแล้ว {stats.resolved} รายการ
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => void loadIssues(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-[#040906]/85 hover:border-emerald-400/50 px-3.5 py-2 text-xs font-semibold text-neutral-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${loading ? 'animate-spin' : ''}`} />
              <span>รีเฟรชตาราง</span>
            </button>
          )}

          <a
            href={lineGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-[#06C755] hover:bg-[#05b34c] px-4 py-2 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>เปิดแชทกลุ่ม LINE</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>

          <button
            type="button"
            onClick={() => setIsCollapsed((v) => !v)}
            aria-expanded={!isCollapsed}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3.5 py-2 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {isCollapsed ? (
              <>
                <ChevronDown className="h-4 w-4 shrink-0" />
                <span>เปิดตาราง</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-4 w-4 shrink-0" />
                <span>พับลง</span>
              </>
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/35 px-4 py-2.5 flex items-center gap-2 text-xs text-red-200">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

      {/* Create report form */}
      {!hideCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="border-t border-emerald-500/15 pt-4 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-300">
              แจ้งปัญหาใหม่ (ดึงข้อมูลรถและสาย OTG อัตโนมัติ)
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400 font-mono-num tabular-nums">
              <span>ผู้แจ้ง: {session?.customerName || session?.code || '-'}</span>
              <span aria-hidden="true">·</span>
              <span>OTG: {otgConnected ? 'เชื่อมต่อแล้ว' : 'ยังไม่เสียบสาย'}</span>
              {defaultEcmId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>ECM ID: {defaultEcmId}</span>
                </>
              )}
            </div>
          </div>

          {/* Quick symptom presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-neutral-400 mr-1">อาการที่พบบ่อย:</span>
            {QUICK_ISSUE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setCategory(preset.category);
                  setSeverity(preset.severity);
                  setMessage(preset.template);
                }}
                className="rounded-lg border border-emerald-500/25 bg-[#040906]/90 hover:border-emerald-400/60 hover:text-emerald-200 px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 transition-colors whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">รุ่นรถ / โปรไฟล์</label>
              <input
                type="text"
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                maxLength={100}
                placeholder="เช่น Wave 110i / PCX 160"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">รหัสกล่อง ECU</label>
              <input
                type="text"
                value={ecuCode}
                onChange={(e) => setEcuCode(e.target.value)}
                maxLength={40}
                placeholder="เช่น 38770-K1M-T01"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">โหมด Header OTG</label>
              <select
                value={headerMode}
                onChange={(e) => setHeaderMode(e.target.value)}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-xs text-white focus:border-emerald-400 focus:outline-none min-h-[40px]"
              >
                <option value={defaultHeaderMode || 'AUTO'}>
                  ค่าปัจจุบัน ({defaultHeaderMode || 'AUTO'})
                </option>
                <option value="AUTO (0x72 / 0x7E)">AUTO (0x72 / 0x7E)</option>
                <option value="0x72">Header 0x72 (มาตรฐาน)</option>
                <option value="0x7E">Header 0x7E (รุ่นใหม่ / พิเศษ)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">หมวดหมู่ปัญหา</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none min-h-[40px]"
              >
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">ระดับความเร่งด่วน</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none min-h-[40px]"
              >
                <option value="HIGH">ด่วนมาก (ใช้งานไม่ได้)</option>
                <option value="MEDIUM">ปานกลาง (ติดปัญหาบางจุด)</option>
                <option value="LOW">ทั่วไป / สอบถามเพิ่ม</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <label className="block text-[11px] text-neutral-400 mb-1">
                รายละเอียดอาการ / สิ่งที่เกิดขึ้น
              </label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={600}
                placeholder="พิมพ์อาการที่พบ เช่น เลือกไฟล์แล้วแฟลชไม่เข้า, อ่าน ECM ID ไม่ขึ้น, ต้องการไฟล์รุ่น..."
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Send className="h-4 w-4 shrink-0" />
              <span>{submitting ? 'กำลังบันทึก...' : 'บันทึกเข้าตาราง & คัดลอกส่งกลุ่ม'}</span>
            </button>
          </div>

          {submittedNotice && (
            <div className="rounded-xl border border-[#06C755]/45 bg-[#06C755]/10 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-[#06C755] shrink-0" />
                  <span>
                    บันทึกลงตารางแจ้งปัญหาเรียบร้อยแล้ว
                    {submittedNotice.copied
                      ? ' และคัดลอกข้อความพร้อมส่งเข้ากลุ่ม LINE แล้ว'
                      : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(submittedNotice.formattedText);
                      setSubmittedNotice((prev) => (prev ? { ...prev, copied: ok } : prev));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-[#040906]/90 hover:border-emerald-400 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 whitespace-nowrap shrink-0"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" />
                    <span>คัดลอกข้อความอีกครั้ง</span>
                  </button>
                  <a
                    href={buildLineShareMessageUrl(submittedNotice.formattedText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3 py-1.5 text-[11px] font-bold text-white whitespace-nowrap shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>แชร์ข้อความเข้า LINE ทันที</span>
                  </a>
                  <a
                    href={lineGroupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#06C755]/45 bg-[#040906]/90 hover:bg-[#06C755]/20 px-3 py-1.5 text-[11px] font-bold text-emerald-200 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>ไปที่แชทกลุ่มเพื่อวางข้อความ</span>
                  </a>
                </div>
              </div>
              <pre className="whitespace-pre-wrap rounded-lg border border-emerald-500/20 bg-[#040906]/90 px-3 py-2 text-[11px] font-mono-num text-neutral-300 leading-relaxed">
                {submittedNotice.formattedText}
              </pre>
            </div>
          )}
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="border-t border-emerald-500/15 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 p-1 text-xs self-start">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'ALL'
                ? 'bg-emerald-500 text-[#04110A]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            ทั้งหมด ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('OPEN')}
            className={`rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'OPEN'
                ? 'bg-amber-500 text-[#04110A]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            รอตรวจสอบ ({stats.open})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('RESOLVED')}
            className={`rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'RESOLVED'
                ? 'bg-emerald-500 text-[#04110A]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            แก้ไขแล้ว ({stats.resolved})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหารุ่นรถ / รหัสกล่อง / อาการ..."
            className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-8 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[38px]"
          />
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#040906]/85">
        {loading && issues.length === 0 ? (
          <div className="p-6 space-y-2.5">
            <div className="h-9 rounded-lg bg-emerald-500/10 animate-pulse" />
            <div className="h-9 rounded-lg bg-emerald-500/5 animate-pulse" />
            <div className="h-9 rounded-lg bg-emerald-500/5 animate-pulse" />
          </div>
        ) : filteredIssues.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-1.5">
            <p className="text-sm font-semibold text-neutral-200">
              {issues.length === 0
                ? 'ยังไม่มีรายการแจ้งปัญหาในตาราง'
                : 'ไม่พบรายการที่ตรงกับคำค้นหา'}
            </p>
            <p className="text-xs text-neutral-400">
              {issues.length === 0
                ? 'กรอกปัญหาจากฟอร์มด้านบนเพื่อบันทึกลงตารางและคัดลอกข้อความส่งเข้าแชทกลุ่ม LINE ได้ทันที'
                : 'ลองล้างคำค้นหาหรือเปลี่ยนตัวกรองสถานะ'}
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-500/20 bg-[#07130D] text-[11px] font-semibold text-neutral-300">
                <th className="py-2.5 px-3 whitespace-nowrap">วัน-เวลา</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ผู้แจ้ง</th>
                <th className="py-2.5 px-3 whitespace-nowrap">รถ / กล่อง / Header</th>
                <th className="py-2.5 px-3">หมวดหมู่ &amp; รายละเอียดปัญหา</th>
                <th className="py-2.5 px-3 whitespace-nowrap">สถานะ</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ส่งแชทกลุ่ม / จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-500/15">
              {filteredIssues.map((row) => {
                const isEditingReply = editingReplyId === row.id;
                const isConfirmDelete = confirmDeleteId === row.id;
                const isBusy = busyRowId === row.id;
                const formattedRowText = formatIssueReportForLine(row);

                return (
                  <tr
                    key={row.id}
                    className="hover:bg-emerald-500/5 transition-colors align-top"
                  >
                    <td className="py-3 px-3 font-mono-num tabular-nums text-[11px] text-neutral-400 whitespace-nowrap">
                      <div>{formatDateTh(row.createdAtMs)}</div>
                      <div className="text-neutral-500 mt-0.5">
                        {getSeverityLabel(row.severity)}
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-white">{row.reporterName}</div>
                      {row.reporterCode && row.reporterCode !== row.reporterName && (
                        <div className="font-mono-num tabular-nums text-[11px] text-neutral-400">
                          {row.reporterCode}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-semibold text-neutral-100">{row.vehicleModel}</div>
                      <div className="font-mono-num tabular-nums text-[11px] text-emerald-300 mt-0.5">
                        {row.ecuCode} · {row.headerMode}
                      </div>
                      <div className="font-mono-num text-[11px] text-neutral-500 mt-0.5">
                        OTG: {row.otgConnected ? 'เชื่อมต่อแล้ว' : 'ยังไม่ต่อสาย'}
                        {row.ecmId ? ` · ECM ${row.ecmId}` : ''}
                      </div>
                    </td>

                    <td className="py-3 px-3 max-w-md space-y-1.5">
                      <div className="text-[11px] font-semibold text-neutral-300">
                        {row.category}
                      </div>
                      <p className="text-xs text-white leading-relaxed whitespace-pre-wrap">
                        {row.message}
                      </p>

                      {row.adminReply && !isEditingReply && (
                        <div className="border-t border-emerald-500/15 pt-1.5 text-[11px] text-emerald-300">
                          <span className="font-bold">คำตอบแอดมิน: </span>
                          <span>{row.adminReply}</span>
                        </div>
                      )}

                      {isAdmin && isEditingReply && (
                        <div className="pt-1 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={replyDrafts[row.id] ?? row.adminReply ?? ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            maxLength={400}
                            placeholder="พิมพ์คำแนะนำ / วิธีแก้ไขให้ลูกค้า..."
                            className="flex-1 rounded-lg border border-emerald-500/35 bg-[#07130D] px-2.5 py-1.5 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdminSaveReply(row)}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1.5 text-[11px] font-bold text-[#04110A] whitespace-nowrap"
                            >
                              บันทึกคำตอบ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingReplyId(null)}
                              className="rounded-lg border border-emerald-500/25 px-2.5 py-1.5 text-[11px] text-neutral-300 hover:text-white whitespace-nowrap"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {row.status === 'RESOLVED' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>แก้ไขแล้ว</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>รอตรวจสอบ</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyRow(row)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-[#07130D] hover:border-emerald-400 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 transition-colors whitespace-nowrap"
                        >
                          {copiedRowId === row.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span className="text-emerald-300">คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="h-3 w-3 text-emerald-400" />
                              <span>คัดลอกส่งกลุ่ม</span>
                            </>
                          )}
                        </button>

                        <a
                          href={buildLineShareMessageUrl(formattedRowText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors whitespace-nowrap"
                        >
                          <Send className="h-3 w-3" />
                          <span>ส่งเข้า LINE</span>
                        </a>

                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingReplyId(isEditingReply ? null : row.id);
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [row.id]: prev[row.id] ?? row.adminReply ?? '',
                                }));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-[#07130D] hover:border-emerald-400 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 whitespace-nowrap"
                            >
                              <span>ตอบกลับ</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdminStatusToggle(row)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                                row.status === 'OPEN'
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                              }`}
                            >
                              <span>{row.status === 'OPEN' ? 'ปิดงาน' : 'เปิดใหม่'}</span>
                            </button>

                            {isConfirmDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAdminDeleteRow(row.id)}
                                  className="rounded-lg bg-red-500 hover:bg-red-400 px-2 py-1.5 text-[11px] font-bold text-white whitespace-nowrap"
                                >
                                  ยืนยันลบ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-neutral-600 px-2 py-1.5 text-[11px] text-neutral-300 whitespace-nowrap"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(row.id)}
                                aria-label="ลบรายการ"
                                className="inline-flex items-center justify-center rounded-lg border border-red-500/30 bg-red-950/20 hover:bg-red-500/20 px-2 py-1.5 text-red-300 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
        </>
      )}
    </section>
  );
};
