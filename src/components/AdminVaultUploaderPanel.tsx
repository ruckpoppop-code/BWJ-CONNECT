import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileCode2,
  FileUp,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  SharedVaultFileRecord,
  VaultFileKind,
  adminDeleteVaultFile,
  adminUploadVaultFile,
  fetchSharedVaultFiles,
} from '../lib/accessClient';
import { HondaEcuFlasher } from '../lib/hondaEcuFlash';
import { detectEcuCodeFromXdf } from '../lib/xdfMatcher';
import { parseXdfXml } from '../lib/xdfParser';
import { EcuProfile } from '../types/remap';
import { useAccess } from './AccessProvider';

interface AdminVaultUploaderPanelProps {
  ecuProfiles: EcuProfile[];
  activeEcuCode?: string;
  sharedVaultFiles?: SharedVaultFileRecord[];
  onRefreshVault?: () => Promise<void> | void;
  onVaultChanged?: (files: SharedVaultFileRecord[]) => void;
}

const STAGE_PRESETS = [
  'เดิมโรงงาน (Stock)',
  'สเตจ 1 เปิดรอบ + ปรับน้ำมัน',
  'สเตจ 2 แคม + ท่อ + หัวฉีด',
  'สเตจ 3 ลูกโต + เปิดหอบ',
  'ไฟล์แอดมินพร้อมจูน',
];

const FUEL_OPTIONS = ['Gasohol 95 / E20', 'E85', 'เบนซิน 91 / 95', 'ทุกชนิดน้ำมัน'];

function formatDateTh(ms: number | null | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export const AdminVaultUploaderPanel: React.FC<AdminVaultUploaderPanelProps> = ({
  ecuProfiles,
  activeEcuCode,
  sharedVaultFiles,
  onRefreshVault,
  onVaultChanged,
}) => {
  const { accessState } = useAccess();

  const [internalFiles, setInternalFiles] = useState<SharedVaultFileRecord[]>([]);
  const files = sharedVaultFiles ?? internalFiles;

  const [loadingList, setLoadingList] = useState(false);
  const [selectedEcuCode, setSelectedEcuCode] = useState<string>(
    activeEcuCode || ecuProfiles[0]?.code || 'CUSTOM'
  );
  const [customModelText, setCustomModelText] = useState('');
  const [stageLabel, setStageLabel] = useState(STAGE_PRESETS[1]);
  const [fuelSpec, setFuelSpec] = useState(FUEL_OPTIONS[0]);
  const [revLimitInput, setRevLimitInput] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [pendingBin, setPendingBin] = useState<{
    fileName: string;
    bytes: Uint8Array;
    sizeKb: number;
    checksumHex: string;
    modelLabelHint: string;
  } | null>(null);

  const [pendingXdf, setPendingXdf] = useState<{
    fileName: string;
    xmlContent: string;
    tableCount: number;
    scalarCount: number;
    ecuHint: string;
    modelHint: string;
  } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | VaultFileKind>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (activeEcuCode) {
      setSelectedEcuCode(activeEcuCode);
    }
  }, [activeEcuCode]);

  const loadFiles = useCallback(async () => {
    if (!accessState.isAdmin) return;
    setLoadingList(true);
    setErrorMsg(null);
    try {
      if (onRefreshVault) {
        await onRefreshVault();
      } else {
        const list = await fetchSharedVaultFiles();
        setInternalFiles(list);
        onVaultChanged?.(list);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถโหลดคลังไฟล์กลางได้');
    } finally {
      setLoadingList(false);
    }
  }, [accessState.isAdmin, onRefreshVault, onVaultChanged]);

  useEffect(() => {
    if (!accessState.isAdmin) return;
    if (!sharedVaultFiles) {
      void loadFiles();
    }
  }, [accessState.isAdmin, sharedVaultFiles, loadFiles]);

  const selectedProfile = useMemo(
    () => ecuProfiles.find((e) => e.code === selectedEcuCode) ?? null,
    [ecuProfiles, selectedEcuCode]
  );

  const handlePickBin = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 1024 || bytes.length > 2 * 1024 * 1024) {
        setErrorMsg('ไฟล์ .BIN ต้องมีขนาดระหว่าง 1 KB – 2,048 KB');
        e.target.value = '';
        return;
      }
      const flasher = new HondaEcuFlasher({
        isOpen: false,
        rx: new Uint8Array(0),
        write: async () => {},
        purge: async () => {},
        setBreak: async () => {},
        clearRx: () => {},
      });
      const det = flasher.detectEcuType(bytes);
      const modelHint = flasher.readBinModelLabel(bytes) || '';
      const offsets = flasher.getAutoOffsets(bytes);
      setPendingBin({
        fileName: file.name,
        bytes,
        sizeKb: Math.max(1, Math.round(bytes.length / 1024)),
        checksumHex: offsets.checksumOffset || (det.ecuType !== 1 ? 'SHINDENGEN' : '0xAUTO'),
        modelLabelHint: modelHint,
      });
    } catch {
      setErrorMsg(`อ่านไฟล์ ${file.name} ไม่สำเร็จ`);
    }
    e.target.value = '';
  };

  const handlePickXdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const xmlContent = await file.text();
      const doc = parseXdfXml(xmlContent);
      if (doc.tables.length === 0 && doc.scalars.length === 0) {
        setErrorMsg(`ไม่พบตารางจูนในไฟล์ ${file.name}`);
        e.target.value = '';
        return;
      }
      const guessed = detectEcuCodeFromXdf(file.name, doc, selectedEcuCode);
      setPendingXdf({
        fileName: file.name,
        xmlContent,
        tableCount: doc.tables.length,
        scalarCount: doc.scalars.length,
        ecuHint: guessed.ecuCode,
        modelHint: guessed.modelLabel,
      });
      if (ecuProfiles.some((p) => p.code === guessed.ecuCode)) {
        setSelectedEcuCode(guessed.ecuCode);
      }
    } catch {
      setErrorMsg(`อ่านไฟล์ .XDF ${file.name} ไม่สำเร็จ`);
    }
    e.target.value = '';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingBin && !pendingXdf) {
      setErrorMsg('กรุณาเลือกไฟล์รถ (.BIN / .ROM หรือ .XDF) อย่างน้อย 1 ไฟล์ก่อนอัปโหลด');
      return;
    }

    const resolvedEcuCode =
      selectedEcuCode === 'CUSTOM'
        ? customModelText.trim().slice(0, 40) || 'CUSTOM'
        : selectedEcuCode;
    const resolvedModelLabel =
      selectedEcuCode === 'CUSTOM'
        ? customModelText.trim() || 'รุ่นรถเพิ่มเติม (Admin)'
        : selectedProfile?.modelName || resolvedEcuCode;
    const parsedRev = Number(revLimitInput);
    const revLimitRpm =
      revLimitInput.trim() && Number.isFinite(parsedRev) && parsedRev >= 5000 && parsedRev <= 18000
        ? Math.round(parsedRev)
        : null;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const createdList: SharedVaultFileRecord[] = [];
      if (pendingBin) {
        const uploadedBin = await adminUploadVaultFile({
          kind: 'BIN',
          fileName: pendingBin.fileName,
          ecuCode: resolvedEcuCode,
          modelLabel: resolvedModelLabel,
          stageLabel: stageLabel.trim() || 'ไฟล์รถจากแอดมิน',
          fuelSpec,
          revLimitRpm,
          checksumHex: pendingBin.checksumHex,
          notes:
            notes.trim() ||
            (pendingBin.modelLabelHint ? `ROM: ${pendingBin.modelLabelHint}` : ''),
          binBytes: pendingBin.bytes,
        });
        createdList.push(uploadedBin);
      }
      if (pendingXdf) {
        const uploadedXdf = await adminUploadVaultFile({
          kind: 'XDF',
          fileName: pendingXdf.fileName,
          ecuCode: resolvedEcuCode,
          modelLabel: resolvedModelLabel,
          stageLabel: stageLabel.trim() || 'ไฟล์ XDF จากแอดมิน',
          fuelSpec,
          tableCount: pendingXdf.tableCount,
          scalarCount: pendingXdf.scalarCount,
          notes: notes.trim() || `${pendingXdf.tableCount} ตาราง · ${pendingXdf.scalarCount} ค่าจูน`,
          xmlContent: pendingXdf.xmlContent,
        });
        createdList.push(uploadedXdf);
      }

      const nextFiles = [...createdList, ...files];
      if (!sharedVaultFiles) {
        setInternalFiles(nextFiles);
      }
      onVaultChanged?.(nextFiles);
      if (onRefreshVault) {
        await onRefreshVault();
      }
      setPendingBin(null);
      setPendingXdf(null);
      setNotes('');
      setRevLimitInput('');
      setSuccessMsg(
        `อัปโหลดเข้าคลังไฟล์กลางแล้ว ${createdList.length} ไฟล์ (${createdList.map((f) => f.fileName).join(', ')})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'อัปโหลดไฟล์ลงคลังไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteVaultFile = async (id: string) => {
    setBusyDeleteId(id);
    setErrorMsg(null);
    try {
      await adminDeleteVaultFile(id);
      const nextFiles = files.filter((f) => f.id !== id);
      if (!sharedVaultFiles) {
        setInternalFiles(nextFiles);
      }
      onVaultChanged?.(nextFiles);
      if (onRefreshVault) {
        await onRefreshVault();
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ลบไฟล์จากคลังไม่สำเร็จ');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((item) => {
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        item.fileName.toLowerCase().includes(q) ||
        item.ecuCode.toLowerCase().includes(q) ||
        item.modelLabel.toLowerCase().includes(q) ||
        item.stageLabel.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [files, kindFilter, searchQuery]);

  // Strict Admin-only visibility guard
  if (!accessState.isAdmin) {
    return null;
  }

  return (
    <section className="carbon-panel rounded-2xl border border-amber-500/40 p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Admin Only · ตัวอัปโหลดไฟล์รถลงคลังไฟล์กลาง</span>
          </p>
          <h2 className="font-display text-lg font-bold text-white">
            อัปโหลดไฟล์ .BIN / .XDF แยกรุ่นรถเข้าคลัง (เห็นเฉพาะแอดมิน)
          </h2>
          <p className="text-xs text-neutral-300">
            ไฟล์ที่แอดมินอัปโหลดลงที่นี่จะถูกเก็บไว้บนเซิร์ฟเวอร์และแสดงให้ลูกค้าทุกเครื่องเลือกอัดหรือเปิดจูนได้ทันที (ลูกค้าจะไม่เห็นตัวอัปโหลดนี้)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadFiles()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[#040906]/90 hover:border-emerald-400 px-3.5 py-2 text-xs font-semibold text-neutral-200 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto min-h-[40px]"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${loadingList ? 'animate-spin' : ''}`} />
          <span>รีเฟรชคลังกลาง ({files.length})</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/45 bg-red-950/35 px-4 py-2.5 flex items-center gap-2 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleUploadSubmit} className="border-t border-emerald-500/15 pt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-neutral-400 mb-1">รุ่นรถ / รหัสกล่อง ECU</label>
            <select
              value={selectedEcuCode}
              onChange={(e) => setSelectedEcuCode(e.target.value)}
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs font-semibold text-white focus:border-emerald-400 focus:outline-none min-h-[40px]"
            >
              {ecuProfiles.map((ecu) => (
                <option key={ecu.code} value={ecu.code}>
                  {ecu.modelName} ({ecu.code})
                </option>
              ))}
              <option value="CUSTOM">+ ระบุรุ่นรถ / รหัสกล่องเอง...</option>
            </select>
          </div>

          {selectedEcuCode === 'CUSTOM' && (
            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">ระบุรุ่น / รหัสกล่องใหม่</label>
              <input
                type="text"
                value={customModelText}
                onChange={(e) => setCustomModelText(e.target.value)}
                maxLength={80}
                placeholder="เช่น 38770-K0J-N01 / Scoopy i"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-neutral-400 mb-1">ป้ายสเตจ / รายละเอียดไฟล์</label>
            <input
              type="text"
              value={stageLabel}
              onChange={(e) => setStageLabel(e.target.value)}
              maxLength={80}
              placeholder="เช่น สเตจ 1 เปิดรอบ+น้ำมัน"
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-neutral-400 mb-1">สเปคน้ำมัน</label>
            <select
              value={fuelSpec}
              onChange={(e) => setFuelSpec(e.target.value)}
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none min-h-[40px]"
            >
              {FUEL_OPTIONS.map((fuel) => (
                <option key={fuel} value={fuel}>
                  {fuel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-neutral-400 mb-1">รอบตัด RPM (ถ้ามี)</label>
            <input
              type="number"
              min={5000}
              max={18000}
              step={100}
              value={revLimitInput}
              onChange={(e) => setRevLimitInput(e.target.value)}
              placeholder="เช่น 11500"
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 font-mono-num text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[40px]"
            />
          </div>
        </div>

        {/* Quick stage preset chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-neutral-400 mr-1">เลือกสเตจด่วน:</span>
          {STAGE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setStageLabel(preset)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                stageLabel === preset
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-300 hover:border-emerald-400/50'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        {/* File pickers for .BIN & .XDF */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="rounded-xl border border-dashed border-emerald-500/40 bg-[#040906]/85 hover:border-emerald-400 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Cpu className="h-4 w-4 shrink-0" />
                <span>เลือกไฟล์รถ .BIN / .ROM</span>
              </div>
              <p className="text-[11px] font-mono-num text-neutral-400 truncate">
                {pendingBin
                  ? `${pendingBin.fileName} · ${pendingBin.sizeKb} KB · ${pendingBin.checksumHex}`
                  : 'กดเพื่อเลือกไฟล์รอมรถจากเครื่อง (สูงสุด 2 MB)'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-3 py-1.5 text-xs font-bold text-emerald-200 whitespace-nowrap shrink-0">
              <FileUp className="h-3.5 w-3.5" />
              <span>เลือก .BIN</span>
            </span>
            <input
              type="file"
              accept=".bin,.rom"
              onChange={handlePickBin}
              className="sr-only"
            />
          </label>

          <label className="rounded-xl border border-dashed border-amber-500/40 bg-[#040906]/85 hover:border-amber-400 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <FileCode2 className="h-4 w-4 shrink-0" />
                <span>เลือกไฟล์ตาราง .XDF / .XML</span>
              </div>
              <p className="text-[11px] font-mono-num text-neutral-400 truncate">
                {pendingXdf
                  ? `${pendingXdf.fileName} · ${pendingXdf.tableCount} ตาราง · ${pendingXdf.scalarCount} ค่าจูน`
                  : 'กดเพื่อเลือกไฟล์ XDF จูนคู่กับรถ (ถ้ามี)'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 px-3 py-1.5 text-xs font-bold text-amber-200 whitespace-nowrap shrink-0">
              <FileUp className="h-3.5 w-3.5" />
              <span>เลือก .XDF</span>
            </span>
            <input
              type="file"
              accept=".xdf,.xml"
              onChange={handlePickXdf}
              className="sr-only"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-[11px] text-neutral-400 mb-1">หมายเหตุถึงลูกค้า / แอดมิน (ไม่บังคับ)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
              placeholder="เช่น ใส่ท่อผ่า แคม 1 ตัว เติมแก๊สโซฮอล์ 95 จูนเดินเบาหอบ"
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[42px]"
            />
          </div>

          <button
            type="submit"
            disabled={uploading || (!pendingBin && !pendingXdf)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <FileUp className="h-4 w-4 shrink-0" />
            <span>{uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดลงคลังไฟล์กลาง'}</span>
          </button>
        </div>
      </form>

      {/* Admin Vault Table */}
      <div className="border-t border-emerald-500/15 pt-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="inline-flex items-center rounded-lg border border-emerald-500/25 bg-[#040906]/90 p-1 text-xs self-start">
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${files.length})` },
                { id: 'BIN', label: `BIN (${files.filter((f) => f.kind === 'BIN').length})` },
                { id: 'XDF', label: `XDF (${files.filter((f) => f.kind === 'XDF').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  kindFilter === tab.id
                    ? 'bg-emerald-500 text-[#04110A]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาไฟล์รถในคลังกลาง..."
              className="w-full rounded-lg border border-emerald-500/25 bg-[#040906]/90 pl-8 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none min-h-[38px]"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#040906]/85">
          {filteredFiles.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-neutral-400">
              {files.length === 0
                ? 'ยังไม่มีไฟล์ที่แอดมินอัปโหลดลงคลังกลาง — เลือกไฟล์ .BIN หรือ .XDF ด้านบนเพื่อเพิ่มเข้าระบบ'
                : 'ไม่พบไฟล์ที่ตรงกับคำค้นหา'}
            </div>
          ) : (
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-500/20 bg-[#07130D] text-[11px] font-semibold text-neutral-300">
                  <th className="py-2.5 px-3 whitespace-nowrap">วันที่อัปโหลด</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ชนิด / ชื่อไฟล์</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">รุ่นรถ / กล่อง ECU</th>
                  <th className="py-2.5 px-3">รายละเอียด / สเตจ</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">ขนาด</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-500/15">
                {filteredFiles.map((item) => {
                  const isConfirmDelete = confirmDeleteId === item.id;
                  const isBusy = busyDeleteId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-emerald-500/5 transition-colors">
                      <td className="py-2.5 px-3 font-mono-num tabular-nums text-[11px] text-neutral-400 whitespace-nowrap">
                        {formatDateTh(item.uploadedAtMs)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono-num font-bold text-white truncate max-w-[230px]">
                          {item.fileName}
                        </div>
                        <div className="text-[11px] font-mono-num text-emerald-300">
                          {item.kind}
                          {item.kind === 'XDF' && item.tableCount > 0
                            ? ` · ${item.tableCount} ตาราง`
                            : item.revLimitRpm
                            ? ` · Rev ${item.revLimitRpm.toLocaleString()} RPM`
                            : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-neutral-100">{item.modelLabel}</div>
                        <div className="font-mono-num text-[11px] text-amber-300">{item.ecuCode}</div>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-semibold text-neutral-200">{item.stageLabel}</div>
                        <div className="text-[11px] text-neutral-400 truncate">
                          {item.fuelSpec}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num tabular-nums text-neutral-300 whitespace-nowrap">
                        {item.sizeKb} KB
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteVaultFile(item.id)}
                              className="rounded-lg bg-red-500 hover:bg-red-400 px-2.5 py-1.5 text-[11px] font-bold text-white whitespace-nowrap"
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
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-950/20 hover:bg-red-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
};
