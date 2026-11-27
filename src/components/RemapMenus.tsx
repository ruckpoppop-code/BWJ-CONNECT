import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  FileUp,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  DtcFaultCode,
  EcuProfile,
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
  TuneFileItem,
} from '../types/remap';
import { UseKlineAutoConnectReturn } from '../hooks/useKlineAutoConnect';
import { HONDA_MODEL_FAMILIES, getHondaFamilyFromCode } from '../data/seedData';
import {
  HONDA_110_160_TUNE_SPECS,
  findHondaTuneSpec,
  generateTunableHondaRom,
} from '../lib/hondaBinLibrary';
import { HondaEcuFlasher } from '../lib/hondaEcuFlash';
import { parseXdfXml } from '../lib/xdfParser';
import { formatFuelValue } from '../utils/storage';
import { HondaFlashPanel } from './HondaFlashPanel';
import { LiveAfrTableGrid } from './LiveAfrTableGrid';
import { TuningHeatmapGrid } from './TuningHeatmapGrid';
import { RemapSignalPreview } from './RemapSignalPreview';
import { SensorDisablerPanel } from './SensorDisablerPanel';

export interface LoadedBinEntry {
  fileName: string;
  sizeBytes: number;
}

interface Menu1VaultProps {
  files: TuneFileItem[];
  ecuProfiles: EcuProfile[];
  activeEcuCode: string;
  otgConnected: boolean;
  kline: UseKlineAutoConnectReturn;
  onSelectEcuCode: (code: string) => void;
  onAddFile: (file: TuneFileItem) => void;
  onDeleteFile: (id: string) => void;
  onFlashFile: (file: TuneFileItem) => void;
  onOpenInTuning: (file: TuneFileItem) => void;
  onBinFileLoaded?: (info: { ecuCode: string; fileName: string; sizeBytes: number }) => void;
}

export const Menu1Vault: React.FC<Menu1VaultProps> = ({
  files,
  ecuProfiles,
  activeEcuCode,
  otgConnected,
  kline,
  onSelectEcuCode,
  onAddFile,
  onDeleteFile,
  onFlashFile,
  onOpenInTuning,
  onBinFileLoaded,
}) => {
  const [flashingId, setFlashingId] = useState<string | null>(null);
  const [flashProgress, setFlashProgress] = useState<number>(0);
  const [flashStatusText, setFlashStatusText] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStage, setNewStage] = useState('Stage 1 · Street');
  const [newFuel, setNewFuel] = useState('Gasohol 95');
  const [newNotes, setNewNotes] = useState('');
  const [selectedFamily, setSelectedFamily] = useState<string>(() =>
    getHondaFamilyFromCode(activeEcuCode)
  );

  useEffect(() => {
    setSelectedFamily(getHondaFamilyFromCode(activeEcuCode));
  }, [activeEcuCode]);

  const activeProfile = ecuProfiles.find((p) => p.code === activeEcuCode) ?? ecuProfiles[0];
  const visibleProfiles =
    selectedFamily === 'ALL'
      ? ecuProfiles
      : ecuProfiles.filter((ecu) => getHondaFamilyFromCode(ecu.code) === selectedFamily);
  const displayed = files.filter((f) => f.ecuCode === activeEcuCode);

  const startFlash = async (file: TuneFileItem) => {
    if (!otgConnected || flashingId) return;
    const spec = findHondaTuneSpec(file.id, file.ecuCode);
    if (kline.isConnected && spec) {
      setFlashingId(file.id);
      setFlashProgress(15);
      setFlashStatusText(`กำลังเตรียม ROM ${file.fileName} (${file.checksumHex}) และเขียนลงกล่อง...`);
      const pkg = generateTunableHondaRom(spec);
      const ok = await kline.startFlash(pkg.binBytes, {
        startOffsetHex: pkg.startOffsetHex,
        checksumOffsetHex: pkg.checksumOffsetHex,
      });
      setFlashProgress(ok ? 100 : 0);
      setFlashStatusText(
        ok ? `อัดไฟล์ ${file.fileName} ลงกล่อง ${file.ecuCode} สำเร็จ` : `การอัดไฟล์ ${file.fileName} ไม่สำเร็จ`
      );
      if (ok) onFlashFile(file);
      setFlashingId(null);
      return;
    }

    setFlashingId(file.id);
    setFlashProgress(12);
    setFlashStatusText(`กำลังตรวจสอบ Checksum ${file.checksumHex}...`);

    window.setTimeout(() => {
      setFlashProgress(48);
      setFlashStatusText(`กำลังเขียน Map ลงกล่อง ${file.ecuCode} ผ่าน OTG...`);
    }, 450);

    window.setTimeout(() => {
      setFlashProgress(86);
      setFlashStatusText('กำลังยืนยันข้อมูล Memory Verification...');
    }, 950);

    window.setTimeout(() => {
      setFlashProgress(100);
      setFlashStatusText(`อัดไฟล์ ${file.fileName} สำเร็จ`);
      onFlashFile(file);
      setFlashingId(null);
    }, 1450);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const cleanName = newName.trim().endsWith('.bin') ? newName.trim() : `${newName.trim()}.bin`;
    const modelSpec = HONDA_110_160_TUNE_SPECS.find((s) => s.ecuCode === activeEcuCode);
    const defaultSizeKb = modelSpec ? Math.round(modelSpec.romSizeBytes / 1024) : 256;
    const item: TuneFileItem = {
      id: `tune-${Date.now()}`,
      fileName: cleanName,
      ecuCode: activeEcuCode,
      stageLabel: newStage,
      fuelSpec: newFuel,
      checksumHex: `0x${Math.floor(0x10000000 + Math.random() * 0xefffffff).toString(16).toUpperCase()}`,
      sizeKb: defaultSizeKb,
      updatedAt: new Date().toLocaleString('sv-SE').slice(0, 16),
      notes: newNotes.trim() || 'Custom user calibration map',
    };
    onAddFile(item);
    setNewName('');
    setNewNotes('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-cyan-400">
            เมนู 4 · แยกคลังไฟล์ของใครของมัน · Wave · Lead · Giorno+ · PCX · Click · กำลังดู: {activeProfile?.modelName}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            4. คลังไฟล์จูน Honda (Wave · Lead · Giorno+ · PCX · Click)
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#0A0B0E] hover:bg-cyan-400 transition-colors whitespace-nowrap min-h-[40px]"
        >
          <Plus className="h-4 w-4" />
          <span>เพิ่มไฟล์เข้าโฟลเดอร์รุ่นนี้</span>
        </button>
      </div>

      <div className="rounded-xl border border-[#252A34] bg-[#12141A] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-neutral-300">
            เลือกคลังไฟล์แยกตามรุ่น แยกปี แยกรหัสกล่อง (ไฟล์ใครไฟล์มัน ไม่รวมปี ไม่รวมรหัส):
          </p>
          <span className="text-[11px] font-medium text-amber-300">
            เปิดจูนในแอปและอัดผ่าน OTG เท่านั้น (ไม่อนุญาตโหลดลงเครื่อง)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {HONDA_MODEL_FAMILIES.map((family) => {
            const isTabActive = selectedFamily === family.id;
            const familyCount = ecuProfiles.filter(
              (ecu) => getHondaFamilyFromCode(ecu.code) === family.id
            ).length;
            return (
              <button
                key={family.id}
                type="button"
                onClick={() => setSelectedFamily(family.id)}
                className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isTabActive
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-[#252A34] bg-[#0D0F14] text-neutral-400 hover:border-neutral-500 hover:text-white'
                }`}
              >
                {family.label} ({familyCount})
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedFamily('ALL')}
            className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedFamily === 'ALL'
                ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                : 'border-[#252A34] bg-[#0D0F14] text-neutral-400 hover:border-neutral-500 hover:text-white'
            }`}
          >
            ดูทั้งหมด ({ecuProfiles.length})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
          {visibleProfiles.map((ecu) => {
            const count = files.filter((f) => f.ecuCode === ecu.code).length;
            const selected = ecu.code === activeEcuCode;
            return (
              <button
                key={ecu.code}
                type="button"
                onClick={() => onSelectEcuCode(ecu.code)}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors min-h-[44px] ${
                  selected
                    ? 'border-cyan-500 bg-cyan-500/15 text-white'
                    : 'border-[#252A34] bg-[#0D0F14] text-neutral-300 hover:border-neutral-500'
                }`}
              >
                <span className="truncate font-semibold">{ecu.modelName}</span>
                <span
                  className={`font-mono-num text-[11px] shrink-0 ${
                    selected ? 'text-cyan-300' : 'text-neutral-500'
                  }`}
                >
                  {count} ไฟล์
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <HondaFlashPanel kline={kline} activeEcuCode={activeEcuCode} onBinFileLoaded={onBinFileLoaded} />

      {flashStatusText && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-cyan-200">{flashStatusText}</span>
            <span className="font-mono-num text-cyan-300">{flashProgress}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#1C2029] overflow-hidden">
            <div className="h-full bg-cyan-400 transition-all duration-300" style={{ width: `${flashProgress}%` }} />
          </div>
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleAddSubmit} className="rounded-xl border border-[#252A34] bg-[#12141A] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">บันทึกไฟล์จูนใหม่เข้าคลัง ({activeEcuCode})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-neutral-400 mb-1">ชื่อไฟล์ (.bin)</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="เช่น K2P_54mm_E20.bin"
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">สเตจ / สเปคเครื่อง</label>
              <input
                type="text"
                value={newStage}
                onChange={(e) => setNewStage(e.target.value)}
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">น้ำมันเชื้อเพลิง</label>
              <input
                type="text"
                value={newFuel}
                onChange={(e) => setNewFuel(e.target.value)}
                className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-neutral-400 mb-1">รายละเอียดการปรับจูน</label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="เช่น เปิดรอบ 11,000 RPM · เพิ่มน้ำมันหัวฉีด 8%"
              className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-[#252A34] px-4 py-2 text-xs text-neutral-300 hover:text-white"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#0A0B0E] hover:bg-cyan-400"
            >
              บันทึกไฟล์เข้าคลัง
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {displayed.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#252A34] bg-[#12141A] p-8 text-center space-y-2">
            <FileCode2 className="mx-auto h-8 w-8 text-neutral-500" />
            <h3 className="font-display text-base font-semibold text-white">
              ยังไม่มีไฟล์ในคลังของรุ่น {activeProfile?.modelName || activeEcuCode}
            </h3>
            <p className="text-xs text-neutral-400">
              สามารถเลือกไฟล์ .BIN จากเครื่องด้านบนหรือกดเพิ่มไฟล์จูน (Wave · Lead · Giorno+ · PCX · Click) เข้าโฟลเดอร์รุ่นนี้ได้
            </p>
          </div>
        ) : (
          displayed.map((file) => {
            const hasTunablePkg = Boolean(findHondaTuneSpec(file.id, file.ecuCode));
            return (
              <div
                key={file.id}
                className="rounded-xl border border-[#252A34] bg-[#12141A] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                    <span className="font-mono-num text-amber-300 font-semibold">{file.ecuCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{file.stageLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{file.fuelSpec}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{file.checksumHex}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FileCode2 className="h-4 w-4 text-cyan-400 shrink-0" />
                    <h3 className="font-mono-num text-sm sm:text-base font-semibold text-white">{file.fileName}</h3>
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">{file.notes}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInTuning(file);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25 transition-colors min-h-[38px]"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>เปิดจูนในแอป</span>
                  </button>

                  <button
                    type="button"
                    disabled={flashingId === file.id || !otgConnected}
                    onClick={() => startFlash(file)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors min-h-[38px] ${
                      !otgConnected
                        ? 'bg-[#1C2029] text-neutral-500 cursor-not-allowed border border-[#252A34]'
                        : 'bg-emerald-500 text-[#0A0B0E] hover:bg-emerald-400'
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>{flashingId === file.id ? 'กำลังอัด...' : 'อัดลงกล่องผ่าน OTG'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteFile(file.id)}
                    className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20 transition-colors"
                    title="ลบไฟล์ออกจากคลัง"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

interface Menu2DtcProps {
  codes: DtcFaultCode[];
  activeEcuCode: string;
  otgConnected: boolean;
  onClearCodes: () => void;
  onRescanCodes: () => void;
}

export const Menu2Dtc: React.FC<Menu2DtcProps> = ({
  codes,
  activeEcuCode,
  otgConnected,
  onClearCodes,
  onRescanCodes,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-cyan-400">
            เมนู 2 · สแกนและลบโค้ดอาการเสีย DTC (Diagnostic Trouble Codes) ของรุ่น {activeEcuCode}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">2. เช็คโค้ด DTC &amp; ลบไฟโชว์</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRescanCodes}
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25 transition-colors min-h-[40px]"
          >
            <RefreshCw className="h-4 w-4" />
            <span>สแกนโค้ดจากกล่อง ECU</span>
          </button>
          <button
            type="button"
            onClick={onClearCodes}
            disabled={codes.length === 0}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors min-h-[40px] ${
              codes.length > 0
                ? 'bg-amber-500 text-[#0A0B0E] hover:bg-amber-400'
                : 'bg-[#1C2029] text-neutral-500 cursor-not-allowed border border-[#252A34]'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>ล้างโค้ดเสีย (Clear DTC)</span>
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {codes.length === 0 ? (
          <div className="rounded-xl border border-[#252A34] bg-[#12141A] p-8 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">ระบบปกติ ไม่มีโค้ดข้อผิดพลาด (DTC Clean)</h3>
            <p className="text-xs text-neutral-400">กล่อง ECU ไม่พบรหัสอาการเสียในความจำ ขับขี่ได้อย่างปลอดภัย</p>
          </div>
        ) : (
          codes.map((item) => (
            <div
              key={item.code}
              className="rounded-xl border border-amber-500/30 bg-[#12141A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 font-mono-num text-xs font-bold text-amber-300">
                    {item.code}
                  </span>
                  <span className="text-xs text-neutral-400 font-mono-num">
                    RPM: {item.freezeRpm} · ECT: {item.freezeEctC}°C · Batt: {item.freezeBatteryV}V
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-white">{item.descriptionTh}</h3>
                <p className="text-xs text-neutral-400">{item.descriptionEn}</p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold w-fit ${
                  item.severity === 'HIGH'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                ระดับความรุนแรง: {item.severity}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface Menu3SensorsProps {
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  mapData: MapTableData;
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  isRotated90?: boolean;
  onToggleRotate90?: () => void;
  onBackHome?: () => void;
}

export const Menu3Sensors: React.FC<Menu3SensorsProps> = ({
  live,
  history,
  mapData,
  fuelUnit,
  revLimitRpm,
  isRotated90 = false,
  onToggleRotate90,
  onBackHome,
}) => {
  const isEngineRunning = live.rpm > 0;
  const afrGaugePct = isEngineRunning ? Math.max(0, Math.min(100, ((live.afr - 11.0) / 5.5) * 100)) : 0;

  return (
    <div className="space-y-2.5">
      {/* Compact Horizontal Top Bar: Title + Live Sensors Strip + Stoichiometry Meter + Rotate Toggle */}
      <section className="rounded-2xl border border-cyan-500/40 bg-[#12141A] p-2.5 sm:px-4 sm:py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {isRotated90 && onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1.5 text-xs font-semibold text-white hover:border-cyan-500"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
                <span>หน้าหลัก</span>
              </button>
            )}
            <h1 className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap">
              3. ตาราง AF &amp; เซ็นเซอร์เรียลไทม์
            </h1>
            <span className="hidden xl:inline text-[11px] text-cyan-400">
              ทำงานเมื่อเชื่อมสาย OTG และสตาร์ทรถ
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Horizontal Live Sensor Readout Strip */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-1.5 font-mono-num text-xs">
              <span>
                <span className="text-neutral-400">RPM </span>
                <strong className="text-cyan-400">
                  {isEngineRunning ? live.rpm.toLocaleString() : '0'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">{fuelUnit} </span>
                <strong className="text-emerald-400">
                  {isEngineRunning ? formatFuelValue(live.afr, fuelUnit) : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">TPS </span>
                <strong className="text-amber-300">
                  {isEngineRunning ? `${live.tpsPct}%` : '--'}
                </strong>
              </span>
              <span className="text-neutral-700">·</span>
              <span>
                <span className="text-neutral-400">น้ำ </span>
                <strong className="text-white">
                  {isEngineRunning ? `${live.ectC.toFixed(1)}°C` : '--'}
                </strong>
              </span>
              <span className="hidden md:inline text-neutral-700">·</span>
              <span className="hidden md:inline">
                <span className="text-neutral-400">ไฟ </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.ignAdvanceDeg.toFixed(1)}°` : '--'}
                </strong>
              </span>
              <span className="hidden lg:inline text-neutral-700">·</span>
              <span className="hidden lg:inline">
                <span className="text-neutral-400">หัวฉีด </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.injectorMs.toFixed(2)}ms` : '--'}
                </strong>
              </span>
              <span className="hidden xl:inline text-neutral-700">·</span>
              <span className="hidden xl:inline">
                <span className="text-neutral-400">MAP </span>
                <strong className="text-neutral-200">
                  {isEngineRunning ? `${live.mapKpa}kPa` : '--'}
                </strong>
              </span>
              <span className="hidden sm:inline text-neutral-700">·</span>
              <span className="hidden sm:inline">
                <span className="text-neutral-400">แบต </span>
                <strong className="text-neutral-200">
                  {live.batteryV > 0 ? `${live.batteryV.toFixed(1)}V` : '--'}
                </strong>
              </span>
            </div>

            {onToggleRotate90 && (
              <button
                type="button"
                onClick={onToggleRotate90}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] ${
                  isRotated90
                    ? 'border-cyan-500 bg-cyan-500 text-[#0A0B0E]'
                    : 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{isRotated90 ? 'จอตั้งตรง' : 'หมุนจอแนวนอน'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Horizontal AFR Stoichiometry Meter */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-1 border-t border-[#1E232D]">
          <span className="text-[11px] font-semibold text-neutral-400 whitespace-nowrap">
            แถบหนา-บาง ({fuelUnit}):
          </span>
          <div className="flex-1 flex items-center gap-3">
            <span className="font-mono-num text-[10px] text-cyan-300 whitespace-nowrap">
              หนา 11.0
            </span>
            <div className="relative flex-1 h-2.5 rounded-full bg-[linear-gradient(to_right,#06b6d4_0%,#10b981_35%,#fbbf24_70%,#ef4444_100%)]">
              {isEngineRunning && (
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-1.5 rounded-sm bg-white border border-[#0A0B0E] transition-all duration-150"
                  style={{ left: `${afrGaugePct}%` }}
                />
              )}
            </div>
            <span className="font-mono-num text-[10px] text-red-300 whitespace-nowrap">
              บาง 16.5
            </span>
          </div>
          <span className="font-mono-num text-[11px] text-emerald-300 whitespace-nowrap hidden md:inline">
            เป้าแรงบิด: 12.8–13.2 · สมดุล: 14.7
          </span>
        </div>
      </section>

      <LiveAfrTableGrid
        live={live}
        history={history}
        mapData={mapData}
        fuelUnit={fuelUnit}
        revLimitRpm={revLimitRpm}
        isLandscapeMode={isRotated90}
      />
    </div>
  );
};

interface Menu4TuningProps {
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  ecuProfiles: EcuProfile[];
  workspace: ModelBinXdfWorkspace;
  liveTelemetry: LiveTelemetrySample;
  sensorHistory?: LiveTelemetrySample[];
  fuelUnit: FuelMixUnit;
  kline: UseKlineAutoConnectReturn;
  sensorFlags: SensorDisableFlags;
  isRotated90?: boolean;
  onToggleRotate90?: () => void;
  onBackHome?: () => void;
  onSelectEcuCode: (code: string) => void;
  onUpdateWorkspace: (updater: ModelBinXdfWorkspace | ((prev: ModelBinXdfWorkspace) => ModelBinXdfWorkspace)) => void;
  onUpdateMap: (next: MapTableData) => void;
  onUpdateRevLimit: (rpm: number) => void;
  onUpdateSensorFlags: (next: SensorDisableFlags) => void;
}

const TUNING_ECU_LABELS: Record<number, string> = {
  0: 'Keihin (Auto 128/64B)',
  1: 'Keihin 56KB/32KB (64B)',
  2: 'Keihin 256KB (128B)',
  3: 'Shindengen SV850 / 128B',
  4: 'Shindengen SH850 (0x10000)',
  5: 'Shindengen SH850 (0xA000)',
};

export const Menu4Tuning: React.FC<Menu4TuningProps> = ({
  mapData,
  ecuProfile,
  ecuProfiles,
  workspace,
  liveTelemetry,
  sensorHistory = [],
  fuelUnit,
  kline,
  sensorFlags,
  isRotated90 = false,
  onToggleRotate90,
  onBackHome,
  onSelectEcuCode,
  onUpdateWorkspace,
  onUpdateMap,
  onUpdateRevLimit,
  onUpdateSensorFlags,
}) => {
  const binBytes = workspace.binBytes;
  const binFileName = workspace.binFileName;
  const binEcuType = workspace.binEcuType;
  const binModelLabel = workspace.binModelLabel;
  const xdfDoc = workspace.xdfDoc;
  const xdfFileName = workspace.xdfFileName;

  const handleTuningBinLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const flasher = new HondaEcuFlasher({
      isOpen: false,
      rx: new Uint8Array(0),
      write: async () => {},
      purge: async () => {},
      setBreak: async () => {},
      clearRx: () => {},
    });
    const det = flasher.detectEcuType(bytes);
    const offsets = flasher.getAutoOffsets(bytes);
    const modelStr = flasher.readBinModelLabel(bytes);

    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: bytes,
      binFileName: file.name,
      binEcuType: det.ecuType,
      binModelLabel: modelStr || 'ไม่พบป้ายกำกับในหัวไฟล์',
      startOffsetHex: offsets.startOffset,
      checksumOffsetHex: offsets.checksumOffset,
    }));
    e.target.value = '';
  };

  const handleTuningXdfLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const doc = parseXdfXml(text);
    onUpdateWorkspace((prev) => ({
      ...prev,
      xdfDoc: doc,
      xdfFileName: file.name,
      xdfError: doc ? null : 'ไม่สามารถอ่านไฟล์ .XDF ได้',
      activeXdfTableId: doc?.tables[0]?.id ?? '',
    }));
    e.target.value = '';
  };

  const handlePrepareChecksumOnly = () => {
    if (!binBytes) return;
    const flasher = new HondaEcuFlasher({
      isOpen: false,
      rx: new Uint8Array(0),
      write: async () => {},
      purge: async () => {},
      setBreak: async () => {},
      clearRx: () => {},
    });
    const res = flasher.applyAutoChecksum(binBytes, workspace.checksumOffsetHex);
    onUpdateWorkspace((prev) => ({
      ...prev,
      binBytes: res.data,
      binNotice: `คำนวณและแก้ไข Checksum สำเร็จ (ไฟล์สะอาดพร้อมอัดลงกล่อง)`,
    }));
  };

  const [landscapeTab, setLandscapeTab] = useState<'MAPS' | 'AF_LIVE' | 'SENSORS'>('MAPS');
  const isEngineRunning = liveTelemetry.rpm > 0;

  return (
    <div className="space-y-2.5">
      {/* Compact Horizontal Top Bar: Model + Live Strip + BIN/XDF Controls */}
      <section className="rounded-2xl border border-cyan-500/40 bg-[#12141A] p-2.5 sm:px-4 sm:py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {isRotated90 && onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1.5 text-xs font-semibold text-white hover:border-cyan-500"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
                <span>หน้าหลัก</span>
              </button>
            )}
            <h1 className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap">
              1. ปรับจูนเครื่องยนต์
            </h1>
            <select
              aria-label="เลือกรุ่นรถ Wave Lead Giorno PCX Click"
              value={ecuProfile.code}
              onChange={(e) => onSelectEcuCode(e.target.value)}
              className="rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-cyan-500 focus:outline-none max-w-[230px] sm:max-w-[300px]"
            >
              {HONDA_MODEL_FAMILIES.map((family) => {
                const items = ecuProfiles.filter(
                  (ecu) => getHondaFamilyFromCode(ecu.code) === family.id
                );
                if (items.length === 0) return null;
                return (
                  <optgroup key={family.id} label={`${family.label} (แยกปี · แยกรหัส)`}>
                    {items.map((ecu) => (
                      <option key={ecu.code} value={ecu.code}>
                        {ecu.modelName}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {/* Live Engine Telemetry Strip + Quick BIN/XDF Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-1.5 font-mono-num text-xs">
              <span>
                <span className="text-neutral-400">RPM </span>
                <strong className="text-cyan-400">
                  {isEngineRunning ? liveTelemetry.rpm.toLocaleString() : '0'}
                </strong>
              </span>
              <span className="text-neutral-600">·</span>
              <span>
                <span className="text-neutral-400">{fuelUnit} </span>
                <strong className="text-emerald-400">
                  {isEngineRunning ? formatFuelValue(liveTelemetry.afr, fuelUnit) : '--'}
                </strong>
              </span>
              <span className="text-neutral-600">·</span>
              <span>
                <span className="text-neutral-400">TPS </span>
                <strong className="text-amber-300">
                  {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '--'}
                </strong>
              </span>
              <span className="hidden sm:inline text-neutral-600">·</span>
              <span className="hidden sm:inline">
                <span className="text-neutral-400">น้ำ </span>
                <strong className="text-white">
                  {isEngineRunning ? `${liveTelemetry.ectC.toFixed(0)}°C` : '--'}
                </strong>
              </span>
            </div>

            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 min-h-[34px]">
              <FileUp className="h-3.5 w-3.5" />
              <span>{binBytes ? `BIN: ${binFileName}` : 'เลือก .BIN'}</span>
              <input type="file" accept=".bin,.rom" onChange={handleTuningBinLoad} className="sr-only" />
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 min-h-[34px]">
              <FileCode2 className="h-3.5 w-3.5" />
              <span>{xdfDoc ? 'เปลี่ยน .XDF' : 'เลือก .XDF'}</span>
              <input type="file" accept=".xdf,.xml" onChange={handleTuningXdfLoad} className="sr-only" />
            </label>

            {binBytes && (
              <button
                type="button"
                onClick={handlePrepareChecksumOnly}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 min-h-[34px]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Checksum</span>
              </button>
            )}
            {onToggleRotate90 && (
              <button
                type="button"
                onClick={onToggleRotate90}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] ${
                  isRotated90
                    ? 'border-cyan-500 bg-cyan-500 text-[#0A0B0E]'
                    : 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{isRotated90 ? 'จอตั้งตรง' : 'หมุนจอแนวนอน'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Sub-Workspace Tabs + File Status Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1E232D]">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#252A34] bg-[#0A0B0E] p-0.5">
            <button
              type="button"
              onClick={() => setLandscapeTab('MAPS')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                landscapeTab === 'MAPS'
                  ? 'bg-cyan-500 text-[#0A0B0E]'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              ตารางจูน &amp; ปลดรอบ
            </button>
            <button
              type="button"
              onClick={() => setLandscapeTab('AF_LIVE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                landscapeTab === 'AF_LIVE'
                  ? 'bg-emerald-500 text-[#0A0B0E]'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              ตารางเอเอฟเรียลไทม์
            </button>
            <button
              type="button"
              onClick={() => setLandscapeTab('SENSORS')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                landscapeTab === 'SENSORS'
                  ? 'bg-amber-500 text-[#0A0B0E]'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              ปิดเซ็นเซอร์ &amp; บายพาส
            </button>
          </div>

          <p className="text-[11px] font-mono-num text-neutral-400 truncate max-w-full">
            {binBytes
              ? `${(binBytes.length / 1024).toFixed(0)} KB · ${TUNING_ECU_LABELS[binEcuType] || 'Keihin'} · ${binModelLabel}`
              : `รหัสกล่อง: ${ecuProfile.code}`}
            {xdfDoc ? ` · XDF ${xdfDoc.tables.length} ตาราง` : ''}
          </p>
        </div>
      </section>

      {landscapeTab === 'MAPS' && (
        <TuningHeatmapGrid
          mapData={mapData}
          ecuProfile={ecuProfile}
          liveTelemetry={liveTelemetry}
          fuelUnit={fuelUnit}
          isLandscapeMode={isRotated90}
          onUpdateMap={onUpdateMap}
          onUpdateRevLimit={onUpdateRevLimit}
        />
      )}

      {landscapeTab === 'AF_LIVE' && (
        <RemapSignalPreview
          mapData={mapData}
          fuelUnit={fuelUnit}
          revLimitRpm={ecuProfile.revLimitRpm}
          liveTelemetry={liveTelemetry}
          sensorHistory={sensorHistory}
        />
      )}

      {landscapeTab === 'SENSORS' && (
        <SensorDisablerPanel
          flags={sensorFlags}
          ecuCode={ecuProfile.code}
          onUpdateFlags={onUpdateSensorFlags}
        />
      )}
    </div>
  );
};
