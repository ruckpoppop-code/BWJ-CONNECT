import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ClipboardCopy,
  ClipboardPaste,
  FileDiff,
  Radio,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import type { KlineLogEntry } from '../hooks/useKlineAutoConnect';
import {
  KlineBrandKey,
  KLINE_REFERENCE_PRESETS,
  compareKlineLogs,
  formatKlineComparisonForLine,
  getPresetsForBrand,
} from '../lib/klineLogAnalyzer';

export interface KlineLogComparePanelProps {
  currentLogs: KlineLogEntry[];
  activeHeader?: string;
  isConnected?: boolean;
  defaultCollapsed?: boolean;
  onOpenWirelessFlash?: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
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
}

export const KlineLogComparePanel: React.FC<KlineLogComparePanelProps> = ({
  currentLogs,
  activeHeader = '0x72',
  isConnected = false,
  defaultCollapsed = true,
  onOpenWirelessFlash,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(defaultCollapsed);
  const [activeBrand, setActiveBrand] = useState<KlineBrandKey>('SHINDENGEN');
  const [logAText, setLogAText] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('shin_ok');
  const [logBText, setLogBText] = useState<string>(
    () => getPresetsForBrand('SHINDENGEN')[0]?.rawText ?? ''
  );
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [showHexSamples, setShowHexSamples] = useState<boolean>(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);

  const brandPresets = useMemo(() => getPresetsForBrand(activeBrand), [activeBrand]);

  const comparison = useMemo(
    () => compareKlineLogs(logAText, logBText, activeBrand),
    [logAText, logBText, activeBrand]
  );

  const handleSelectBrand = (brand: KlineBrandKey) => {
    setActiveBrand(brand);
    const presets = getPresetsForBrand(brand);
    if (selectedPresetId !== 'custom' && presets.length > 0) {
      setSelectedPresetId(presets[0].id);
      setLogBText(presets[0].rawText);
    }
  };

  const handleLoadFromDeviceLogs = () => {
    if (currentLogs.length === 0) {
      setPasteNotice('ยังไม่มี Log ในเครื่อง — เปิด Debug: ON แล้วลองเชื่อมต่อหรือปลุกกล่องก่อน');
      return;
    }
    const text = currentLogs.map((entry) => entry.text).join('\n');
    setLogAText(text);
    setPasteNotice(null);
  };

  const handlePasteClipboardToA = async () => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        setPasteNotice('เบราว์เซอร์ไม่อนุญาตอ่านคลิปบอร์ดอัตโนมัติ — กดค้างในช่อง Log A แล้วเลือก "วาง (Paste)" ได้เลย');
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setPasteNotice('ไม่พบข้อความในคลิปบอร์ด');
        return;
      }
      setLogAText(clip);
      setPasteNotice(null);
    } catch {
      setPasteNotice('กรุณากดค้างในช่อง Log A แล้วเลือก "วาง (Paste)" ด้วยตนเอง');
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (presetId === 'custom') return;
    const found = KLINE_REFERENCE_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setLogBText(found.rawText);
    }
  };

  const handleSwapLogs = () => {
    const prevA = logAText;
    const prevB = logBText;
    setLogAText(prevB);
    setLogBText(prevA);
    setSelectedPresetId('custom');
  };

  const handleCopyComparison = async () => {
    const formatted = formatKlineComparisonForLine(comparison);
    const ok = await copyTextSafe(formatted);
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2500);
    }
  };

  const toneHeaderColor =
    comparison.verdictTone === 'ok'
      ? 'text-emerald-300'
      : comparison.verdictTone === 'error'
      ? 'text-red-300'
      : 'text-amber-300';

  const toneLabel =
    comparison.verdictTone === 'ok'
      ? 'สื่อสารปกติ'
      : comparison.verdictTone === 'error'
      ? 'พบจุดผิดปกติ'
      : 'รอเทียบ / ตรวจเพิ่มเติม';

  const suggestedSwitchBrand =
    comparison.summaryA.totalLines > 0 &&
    (comparison.summaryA.detectedBrand === 'KEIHIN' ||
      comparison.summaryA.detectedBrand === 'SHINDENGEN') &&
    comparison.summaryA.detectedBrand !== activeBrand
      ? comparison.summaryA.detectedBrand
      : null;

  return (
    <section className="carbon-panel rounded-2xl border border-emerald-500/25 overflow-hidden">
      {/* Header / Toggle */}
      <button
        type="button"
        onClick={() => setIsCollapsed((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors min-h-[56px]"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
            <FileDiff className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="font-semibold text-emerald-300">ช่องเทียบ Log แยกค่าย (ไคฮิน / ชินเดนเก้น)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num tabular-nums">
              {isConnected ? `ต่อสายอยู่ (${activeHeader})` : 'ยังไม่ต่อสาย'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num tabular-nums">
              Log เครื่อง: {currentLogs.length} บรรทัด
            </span>
          </div>
          <h3 className="font-display text-base font-bold text-white">
            เทียบ Log ค่ายไคฮิน (KEIHIN) &amp; ค่ายชินเดนเก้น (SHINDENGEN) ทีละขั้นตอน
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-semibold text-neutral-300 whitespace-nowrap">
          <span>{isCollapsed ? 'เปิดช่องเทียบ Log' : 'ซ่อนช่องเทียบ'}</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 ${
              isCollapsed ? '' : 'rotate-180'
            }`}
          />
        </div>
      </button>

      {!isCollapsed && (
        <div className="border-t border-emerald-500/15 p-4 sm:p-5 space-y-5">
          {/* Manufacturer Switcher + Quick Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-xl border border-emerald-500/30 bg-[#040906] p-1 gap-1 self-start">
              <button
                type="button"
                onClick={() => handleSelectBrand('KEIHIN')}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                  activeBrand === 'KEIHIN'
                    ? 'bg-emerald-500 text-[#04110A]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ค่ายไคฮิน (KEIHIN · 0x7D/0x7E)
              </button>
              <button
                type="button"
                onClick={() => handleSelectBrand('SHINDENGEN')}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                  activeBrand === 'SHINDENGEN'
                    ? 'bg-amber-400 text-[#04110A]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ค่ายชินเดนเก้น (SHINDENGEN · 0x7B/0x7C)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoadFromDeviceLogs}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Terminal className="h-3.5 w-3.5 shrink-0" />
                <span>ดึง Log ล่าสุดของเครื่อง ({currentLogs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteClipboardToA()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-[#050b08] hover:border-emerald-400/60 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
                <span>วางในช่อง A</span>
              </button>
              <button
                type="button"
                onClick={handleSwapLogs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#050b08] hover:border-white/30 px-3 py-2 text-xs font-semibold text-neutral-300 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                <span>สลับ A ↔ B</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogAText('');
                  setPasteNotice(null);
                }}
                disabled={!logAText}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#050b08] hover:border-white/30 px-3 py-2 text-xs font-semibold text-neutral-300 disabled:opacity-40 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span>ล้างช่อง A</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyComparison()}
                disabled={!logAText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3.5 py-2 text-xs font-bold text-amber-200 disabled:opacity-40 transition-colors whitespace-nowrap min-h-[40px]"
              >
                {copiedSummary ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{copiedSummary ? 'คัดลอกผลเทียบแล้ว' : 'คัดลอกผลเทียบส่งแอดมิน'}</span>
              </button>
              {onOpenWirelessFlash && (
                <button
                  type="button"
                  onClick={onOpenWirelessFlash}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-bold text-sky-200 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <Radio className="h-3.5 w-3.5 shrink-0" />
                  <span>อัดไฟล์ไร้สายด้วยคำสั่งล็อก</span>
                </button>
              )}
            </div>
          </div>

          {pasteNotice && (
            <p className="text-xs text-amber-300 font-medium">{pasteNotice}</p>
          )}

          {suggestedSwitchBrand && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-amber-500/30 py-2.5 text-xs text-amber-200">
              <span>
                ระบบตรวจพบว่า Log ในช่อง A เป็นค่าย{' '}
                <strong>
                  {suggestedSwitchBrand === 'KEIHIN'
                    ? 'ไคฮิน (KEIHIN)'
                    : 'ชินเดนเก้น (SHINDENGEN)'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => handleSelectBrand(suggestedSwitchBrand)}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-xs font-bold text-[#04110A] whitespace-nowrap"
              >
                สลับมาเทียบค่าย{' '}
                {suggestedSwitchBrand === 'KEIHIN' ? 'ไคฮิน (KEIHIN)' : 'ชินเดนเก้น (SHINDENGEN)'}
              </button>
            </div>
          )}

          {/* Two Textarea Columns: Log A vs Log B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Slot A */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white">ช่อง A · Log ของลูกค้า</span>
                <span className="font-mono-num tabular-nums text-neutral-400">
                  {comparison.summaryA.totalLines} บรรทัด · {comparison.summaryA.detectedBrandLabel}
                </span>
              </div>
              <textarea
                value={logAText}
                onChange={(e) => setLogAText(e.target.value)}
                rows={8}
                spellCheck={false}
                placeholder="วาง Log ของลูกค้าที่นี่ หรือกดปุ่ม 'ดึง Log ล่าสุดของเครื่อง' ด้านบน..."
                className="w-full rounded-xl border border-emerald-500/25 bg-[#030705] p-3 font-mono-num text-[11px] leading-relaxed text-emerald-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Slot B */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white">
                  ช่อง B · ต้นแบบค่าย{' '}
                  {activeBrand === 'KEIHIN' ? 'ไคฮิน (KEIHIN)' : 'ชินเดนเก้น (SHINDENGEN)'}
                </span>
                <span className="font-mono-num tabular-nums text-neutral-400">
                  {comparison.summaryB.totalLines} บรรทัด · {comparison.summaryB.stageLabel}
                </span>
              </div>

              {/* Preset segmented controls filtered by selected brand */}
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#040906] p-1">
                {brandPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                      selectedPresetId === preset.id
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/45'
                        : 'text-neutral-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPresetId('custom');
                    setLogBText('');
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                    selectedPresetId === 'custom'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/45'
                      : 'text-neutral-400 hover:text-white border border-transparent'
                  }`}
                >
                  วาง Log B เอง
                </button>
              </div>

              <textarea
                value={logBText}
                onChange={(e) => {
                  setSelectedPresetId('custom');
                  setLogBText(e.target.value);
                }}
                rows={6}
                spellCheck={false}
                placeholder="เลือกต้นแบบค่ายด้านบน หรือวาง Log รอบอื่นเพื่อเปรียบเทียบ..."
                className="w-full rounded-xl border border-white/15 bg-[#030705] p-3 font-mono-num text-[11px] leading-relaxed text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Comparison Verdict & Checklist */}
          <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className={`text-sm font-bold ${toneHeaderColor}`}>
                [{toneLabel}] {comparison.verdictTitle}
              </h4>
              <button
                type="button"
                onClick={() => setShowHexSamples((v) => !v)}
                className="text-xs font-semibold text-neutral-400 hover:text-emerald-300 underline-offset-4 hover:underline whitespace-nowrap"
              >
                {showHexSamples ? 'ซ่อนตัวอย่าง HEX' : 'ดูตัวอย่าง HEX ที่จับได้'}
              </button>
            </div>

            {comparison.diagnosisBullets.length > 0 && (
              <ul className="space-y-1.5 text-xs text-neutral-200 leading-relaxed">
                {comparison.diagnosisBullets.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            )}

            {comparison.summaryA.actionChecklist.length > 0 && (
              <div className="border-t border-white/10 pt-3 space-y-1.5">
                <p className="text-xs font-bold text-emerald-300">
                  แนวทางแก้ไขเบื้องต้นสำหรับช่อง A:
                </p>
                <ul className="space-y-1 text-xs text-neutral-300 leading-relaxed">
                  {comparison.summaryA.actionChecklist.map((step, idx) => (
                    <li key={idx}>
                      {idx + 1}. {step}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Step-by-Step Brand Protocol Table */}
          <div className="border-t border-white/10 pt-4 space-y-2 overflow-x-auto">
            <div className="flex items-center justify-between gap-2 text-xs">
              <h5 className="font-bold text-white">
                เทียบขั้นตอนค่าย{' '}
                {activeBrand === 'KEIHIN'
                  ? 'ไคฮิน (KEIHIN · 0x7D → 0x7E)'
                  : 'ชินเดนเก้น (SHINDENGEN · 0x7B → 0x7C)'}
              </h5>
              <span className="text-neutral-400">เช็กจุดที่ผ่าน / ติดค้างทีละสเต็ป</span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-neutral-400">
                  <th className="py-2 pr-3 font-semibold">ขั้นตอนโปรโตคอล</th>
                  <th className="py-2 px-3 font-semibold text-white">ช่อง A (ลูกค้า)</th>
                  <th className="py-2 px-3 font-semibold text-neutral-200">ช่อง B (เทียบ)</th>
                  <th className="py-2 pl-3 font-semibold text-right whitespace-nowrap">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono-num tabular-nums">
                {comparison.stepRows.map((step) => (
                  <tr key={step.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-sans text-neutral-200 whitespace-nowrap">
                      {step.label}
                    </td>
                    <td
                      className={`py-2.5 px-3 ${
                        step.doneA ? 'text-emerald-300' : 'text-neutral-400'
                      }`}
                    >
                      {step.doneA ? 'ผ่าน' : 'ไม่ผ่าน'} · {step.detailA}
                    </td>
                    <td
                      className={`py-2.5 px-3 ${
                        step.doneB ? 'text-emerald-300' : 'text-neutral-400'
                      }`}
                    >
                      {step.doneB ? 'ผ่าน' : 'ไม่ผ่าน'} · {step.detailB}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-sans font-semibold whitespace-nowrap ${
                        step.differs ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {step.differs ? 'จุดที่ต่าง' : 'ตรงกัน'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Overview Comparison Matrix */}
          <div className="border-t border-white/10 pt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-neutral-400">
                  <th className="py-2 pr-3 font-semibold">รายการภาพรวม</th>
                  <th className="py-2 px-3 font-semibold text-white">ช่อง A (ลูกค้า)</th>
                  <th className="py-2 px-3 font-semibold text-neutral-200">ช่อง B (เทียบ)</th>
                  <th className="py-2 pl-3 font-semibold text-right whitespace-nowrap">ผลเทียบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono-num tabular-nums">
                {comparison.differences.map((row) => (
                  <tr key={row.metric} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-sans text-neutral-300 whitespace-nowrap">
                      {row.metric}
                    </td>
                    <td className="py-2.5 px-3 text-white">{row.valueA}</td>
                    <td className="py-2.5 px-3 text-neutral-300">{row.valueB}</td>
                    <td
                      className={`py-2.5 pl-3 text-right font-sans font-semibold whitespace-nowrap ${
                        row.differs ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {row.differs ? 'ต่างกัน' : 'ตรงกัน'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showHexSamples && (
            <div className="border-t border-white/10 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11px] font-mono-num text-neutral-300">
              <div className="space-y-1">
                <p className="font-sans font-bold text-neutral-200">ตัวอย่างคำสั่ง ช่อง A:</p>
                <p>TX: {comparison.summaryA.sampleTxHex.join(' | ') || '-'}</p>
                <p>Echo: {comparison.summaryA.sampleEchoHex.join(' | ') || 'ไม่มี (rx=0B)'}</p>
                <p>RX กล่อง: {comparison.summaryA.sampleRxHex.join(' | ') || 'ไม่มี'}</p>
              </div>
              <div className="space-y-1">
                <p className="font-sans font-bold text-neutral-200">ตัวอย่างคำสั่ง ช่อง B:</p>
                <p>TX: {comparison.summaryB.sampleTxHex.join(' | ') || '-'}</p>
                <p>Echo: {comparison.summaryB.sampleEchoHex.join(' | ') || '-'}</p>
                <p>RX กล่อง: {comparison.summaryB.sampleRxHex.join(' | ') || '-'}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
