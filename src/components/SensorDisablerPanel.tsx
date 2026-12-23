import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Zap,
  PowerOff,
  Settings2,
  CheckCircle2,
  AudioWaveform,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { SensorDisableFlags } from '../types/remap';
import { IDLE_LOPE_PRESETS, getIdleLopePreset } from '../utils/tuningHelpers';

interface SensorDisablerPanelProps {
  flags: SensorDisableFlags;
  ecuCode: string;
  theme?: 'green' | 'purple';
  onUpdateFlags: (next: SensorDisableFlags) => void;
  onApplyIdleLope?: (enabled: boolean, level: number, recommendedIdleRpm?: number) => void;
}

interface StableNumberStepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  theme?: 'green' | 'purple';
  onCommit: (val: number) => void;
}

const StableNumberStepper: React.FC<StableNumberStepperProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  theme = 'green',
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const isPurple = theme === 'purple';

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  const commitDraft = () => {
    setIsEditing(false);
    const parsed = parseInt(draft, 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <div
      className={`space-y-1.5 rounded-xl border p-3 ${
        isPurple
          ? 'border-purple-500/25 bg-[#06030C]/90'
          : 'border-emerald-500/20 bg-[#040906]/80'
      }`}
    >
      <label className="block text-xs font-semibold text-neutral-300">{label}</label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onCommit(Math.max(min, value - step))}
          aria-label={`ลด ${label}`}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            isPurple
              ? 'border-purple-500/30 bg-[#0E081A] text-purple-300 hover:bg-purple-500/20'
              : 'border-emerald-500/25 bg-[#07130D] text-emerald-300 hover:bg-emerald-500/20'
          }`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          value={draft}
          onFocus={() => setIsEditing(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitDraft();
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              setIsEditing(false);
              setDraft(String(value));
              (e.target as HTMLInputElement).blur();
            }
          }}
          className={`w-full min-w-0 rounded-lg border px-2.5 py-2 text-center text-xs font-mono-num font-bold text-white focus:outline-none ${
            isPurple
              ? 'border-purple-500/30 bg-[#06030C]/95 focus:border-purple-400'
              : 'border-emerald-500/25 bg-[#040906]/95 focus:border-emerald-400'
          }`}
        />
        <button
          type="button"
          onClick={() => onCommit(Math.min(max, value + step))}
          aria-label={`เพิ่ม ${label}`}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            isPurple
              ? 'border-purple-500/30 bg-[#0E081A] text-purple-300 hover:bg-purple-500/20'
              : 'border-emerald-500/25 bg-[#07130D] text-emerald-300 hover:bg-emerald-500/20'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <span className="text-xs text-neutral-400 shrink-0 font-mono-num pl-0.5">{unit}</span>
      </div>
    </div>
  );
};

export const SensorDisablerPanel: React.FC<SensorDisablerPanelProps> = ({
  flags,
  ecuCode,
  theme = 'green',
  onUpdateFlags,
  onApplyIdleLope,
}) => {
  const isPurple = theme === 'purple';
  const idleSurfaceClass = isPurple
    ? 'border-purple-500/20 bg-[#06030C]/90 text-neutral-300 hover:border-purple-400/50'
    : 'border-emerald-500/20 bg-[#040906]/85 text-neutral-300 hover:border-emerald-400/45';
  const [lopeFeedback, setLopeFeedback] = useState<string | null>(null);
  const currentLopePreset = getIdleLopePreset(flags.lopeIdleLevel);

  const handleToggle = (key: keyof SensorDisableFlags) => {
    if (typeof flags[key] === 'boolean') {
      onUpdateFlags({
        ...flags,
        [key]: !flags[key],
      });
    }
  };

  const handleNumberChange = (key: keyof SensorDisableFlags, val: number) => {
    if (!Number.isFinite(val)) return;
    onUpdateFlags({
      ...flags,
      [key]: val,
    });
  };

  const handleToggleIdleLope = () => {
    const nextEnabled = !flags.lopeIdleEnabled;
    const preset = getIdleLopePreset(flags.lopeIdleLevel);
    onUpdateFlags({
      ...flags,
      lopeIdleEnabled: nextEnabled,
      idleTargetRpm: nextEnabled ? preset.recommendedIdleRpm : flags.idleTargetRpm,
    });
    if (onApplyIdleLope) {
      onApplyIdleLope(
        nextEnabled,
        preset.level,
        nextEnabled ? preset.recommendedIdleRpm : undefined
      );
      setLopeFeedback(
        nextEnabled
          ? `เปิดเดินหอบ ${preset.shortLabel} และใส่ค่าลงตารางรอบเดินเบาเรียบร้อย`
          : 'ปิดโหมดเดินหอบและล้างค่าย่านเดินเบาในตารางเป็น 0% / 0° แล้ว'
      );
    }
  };

  const handleSelectLopeLevel = (level: number) => {
    const preset = getIdleLopePreset(level);
    onUpdateFlags({
      ...flags,
      lopeIdleEnabled: true,
      lopeIdleLevel: preset.level,
      idleTargetRpm: preset.recommendedIdleRpm,
    });
    if (onApplyIdleLope) {
      onApplyIdleLope(true, preset.level, preset.recommendedIdleRpm);
      setLopeFeedback(
        `ตั้งค่าเดินหอบ ${preset.shortLabel} (รอบเดินเบา ${preset.recommendedIdleRpm.toLocaleString()} RPM) ลงตารางแล้ว`
      );
    }
  };

  return (
    <section
      className={`rounded-2xl border p-4 sm:p-5 space-y-5 shadow-lg ${
        isPurple
          ? 'border-purple-500/35 carbon-purple-panel'
          : 'border-amber-500/35 carbon-panel'
      }`}
    >
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 ${
          isPurple ? 'border-purple-500/20' : 'border-emerald-500/15'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-bold ${
                isPurple
                  ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              Sensor Disablers &amp; Idle Lope
            </span>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              แผงปิดเซ็นเซอร์ · ปิดไอดีลิงค์ · ปรับเดินหอบ ({ecuCode})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-neutral-400">
            ปิดเซ็นเซอร์ O2 / EVAP / ปิดไอดีลิงค์ (Idling Stop Off) พร้อมตั้งโหมดเดินหอบและรอบเดินเบาในจุดเดียว
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${
              isPurple
                ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>พร้อมอัดลงกล่องผ่าน OTG</span>
          </span>
        </div>
      </div>

      {/* Toggles Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* 1. O2 Sensor */}
        <button
          type="button"
          onClick={() => handleToggle('o2SensorOff')}
          className={`text-left cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.o2SensorOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : idleSurfaceClass
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <ShieldAlert className={`h-4 w-4 ${flags.o2SensorOff ? 'text-amber-400' : 'text-neutral-500'}`} />
              <span>ปิดเซ็นเซอร์ O2 (Closed Loop Off)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              ปิดระบบออกซิเจนเซ็นเซอร์ จ่ายน้ำมันตามตาราง VE โดยไม่อิงค่าแลมบ์ดา เหมาะสำหรับรถท่อแต่งโล่ง
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.o2SensorOff ? 'bg-amber-500' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.o2SensorOff ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </button>

        {/* 2. EVAP Purge */}
        <button
          type="button"
          onClick={() => handleToggle('evapPurgeOff')}
          className={`text-left cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.evapPurgeOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : idleSurfaceClass
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <Zap className={`h-4 w-4 ${flags.evapPurgeOff ? 'text-amber-400' : 'text-neutral-500'}`} />
              <span>ปิดวาล์วไอระเหย (EVAP Purge Off)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              ปิดระบบคุมไอระเหยน้ำมันถังชาโคล ป้องกันอาการรอบเดินเบาสะดุดเวลาเครื่องร้อนจัด
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.evapPurgeOff ? 'bg-amber-500' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.evapPurgeOff ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </button>

        {/* 3. Idling Stop Off (ปิดไอดีลิงค์) */}
        <button
          type="button"
          onClick={() => handleToggle('idlingStopOff')}
          className={`text-left cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.idlingStopOff
              ? isPurple
                ? 'border-purple-400/70 bg-purple-500/20 text-white shadow-[0_0_20px_-8px_rgba(168,85,247,0.55)]'
                : 'border-emerald-500/60 bg-emerald-500/15 text-white shadow-[0_0_20px_-8px_rgba(16,185,129,0.5)]'
              : idleSurfaceClass
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <PowerOff
                className={`h-4 w-4 ${
                  flags.idlingStopOff
                    ? isPurple
                      ? 'text-purple-300'
                      : 'text-emerald-400'
                    : 'text-neutral-500'
                }`}
              />
              <span>ปิดไอดีลิงค์ (Idling Stop Off)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              ยกเลิกระบบดับเครื่องยนต์อัตโนมัติเวลาจอดติดไฟแดง รอบเดินเบานิ่งต่อเนื่อง ลดภาระแบตและชุดสตาร์ท
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.idlingStopOff
                  ? isPurple
                    ? 'bg-violet-500'
                    : 'bg-emerald-500'
                  : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.idlingStopOff ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </button>

        {/* 4. Immobilizer Bypass */}
        <button
          type="button"
          onClick={() => handleToggle('immobilizerBypass')}
          className={`text-left cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.immobilizerBypass
              ? 'border-red-500/50 bg-red-500/10 text-white'
              : idleSurfaceClass
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <ShieldAlert className={`h-4 w-4 ${flags.immobilizerBypass ? 'text-red-400' : 'text-neutral-500'}`} />
              <span>บายพาสอิมโมบิไลเซอร์ (SmartKey Emergency)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              โหมดฉุกเฉินปลดล็อกรหัสสมาร์ทคีย์ กรณีรีโมทแบตหมดหรือกล่องรับสัญญาณขัดข้องกลางทาง
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.immobilizerBypass ? 'bg-red-500' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.immobilizerBypass ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </button>

        {/* 5. Bank Angle Sensor */}
        <button
          type="button"
          onClick={() => handleToggle('bankAngleOff')}
          className={`text-left cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.bankAngleOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : idleSurfaceClass
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <Settings2 className={`h-4 w-4 ${flags.bankAngleOff ? 'text-amber-400' : 'text-neutral-500'}`} />
              <span>ปิดเซ็นเซอร์องศาล้ม (Bank Angle Bypass)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              ยกเลิกระบบตัดดับเครื่องยนต์อัตโนมัติเมื่อรถเอียงหรือล้ม เหมาะสำหรับรถแข่งเซอร์กิตในสนาม
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.bankAngleOff ? 'bg-amber-500' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.bankAngleOff ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </button>
      </div>

      {/* Dedicated Idle Lope Tuning Section (ปรับเดินหอบ) */}
      <div
        className={`rounded-2xl border p-4 space-y-3.5 transition-all ${
          flags.lopeIdleEnabled
            ? isPurple
              ? 'border-purple-400/60 bg-gradient-to-br from-purple-950/60 via-[#0E071B] to-[#06030C] shadow-[0_0_24px_-8px_rgba(168,85,247,0.45)]'
              : 'border-emerald-400/55 bg-gradient-to-br from-emerald-950/55 via-[#06140D] to-[#040906] shadow-[0_0_24px_-8px_rgba(16,185,129,0.45)]'
            : isPurple
            ? 'border-purple-500/25 bg-[#06030C]/90'
            : 'border-emerald-500/25 bg-[#040906]/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <AudioWaveform
                className={`h-4 w-4 ${
                  flags.lopeIdleEnabled
                    ? isPurple
                      ? 'text-purple-400'
                      : 'text-emerald-400'
                    : 'text-neutral-400'
                }`}
              />
              <h3 className="font-display text-sm sm:text-base font-bold text-white">
                ปรับเดินหอบ (Idle Lope / Chop Tuning)
              </h3>
              <span
                className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] font-bold ${
                  flags.lopeIdleEnabled
                    ? isPurple
                      ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                }`}
              >
                {flags.lopeIdleEnabled ? `ON · ระดับ ${flags.lopeIdleLevel}` : 'OFF'}
              </span>
            </div>
            <p className="text-xs text-neutral-400">
              แตะเลือกระดับความหอบ 1–5 ระบบจะจัดจังหวะน้ำมัน-ไฟรอบเดินเบาให้อัตโนมัติ พร้อมใช้งานทันที
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleIdleLope}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors min-h-[38px] ${
                flags.lopeIdleEnabled
                  ? isPurple
                    ? 'bg-violet-600 text-white hover:bg-violet-500'
                    : 'bg-emerald-500 text-[#04110A] hover:bg-emerald-400'
                  : isPurple
                  ? 'border border-purple-500/35 bg-[#0E081A] text-purple-200 hover:bg-purple-500/20'
                  : 'border border-emerald-500/35 bg-[#07130D] text-emerald-200 hover:bg-emerald-500/20'
              }`}
            >
              <span>{flags.lopeIdleEnabled ? 'เปิดเดินหอบอยู่ (แตะเพื่อปิด)' : 'เปิดโหมดเดินหอบ'}</span>
            </button>

            {onApplyIdleLope && flags.lopeIdleEnabled && (
              <button
                type="button"
                onClick={() => {
                  onApplyIdleLope(false, 0);
                  onUpdateFlags({ ...flags, lopeIdleEnabled: false });
                  setLopeFeedback('ล้างค่าย่านเดินเบาในตารางกลับเป็น 0% / 0° แล้ว');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 min-h-[38px]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>คืนเดินเบาเดิม</span>
              </button>
            )}
          </div>
        </div>

        {/* 5 Preset Level Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {IDLE_LOPE_PRESETS.map((preset) => {
            const isSelected = flags.lopeIdleEnabled && flags.lopeIdleLevel === preset.level;
            return (
              <button
                key={preset.level}
                type="button"
                onClick={() => handleSelectLopeLevel(preset.level)}
                className={`rounded-xl border p-2.5 text-left transition-all ${
                  isSelected
                    ? isPurple
                      ? 'border-purple-400 bg-purple-500/25 text-white ring-1 ring-purple-400/50'
                      : 'border-emerald-400 bg-emerald-500/20 text-white ring-1 ring-emerald-400/50'
                    : isPurple
                    ? 'border-purple-500/25 bg-[#0E081A]/80 text-neutral-300 hover:border-purple-400/50 hover:text-white'
                    : 'border-emerald-500/20 bg-[#07130D]/75 text-neutral-300 hover:border-emerald-400/45 hover:text-white'
                }`}
              >
                <div className={`font-bold text-xs ${isPurple ? 'text-purple-300' : 'text-emerald-300'}`}>
                  {preset.shortLabel}
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-neutral-300">
                  ไฟ {preset.col0IgnDeg}° / น้ำมัน {preset.col0FuelTrim > 0 ? `+${preset.col0FuelTrim}` : preset.col0FuelTrim}%
                </div>
                <div className="mt-0.5 font-mono-num text-[10px] text-neutral-400">
                  รอบแนะนำ {preset.recommendedIdleRpm.toLocaleString()} RPM
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300 pt-1">
          <span>
            <strong className={isPurple ? 'text-purple-300' : 'text-emerald-300'}>
              {currentLopePreset.label}:
            </strong>{' '}
            {currentLopePreset.description}
          </span>
          {onApplyIdleLope && (
            <button
              type="button"
              onClick={() => {
                onUpdateFlags({
                  ...flags,
                  lopeIdleEnabled: true,
                  idleTargetRpm: currentLopePreset.recommendedIdleRpm,
                });
                onApplyIdleLope(true, currentLopePreset.level, currentLopePreset.recommendedIdleRpm);
                setLopeFeedback(
                  `ซิงค์ค่าเดินหอบ ${currentLopePreset.shortLabel} ลงตารางน้ำมัน-ไฟเรียบร้อย`
                );
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                isPurple
                  ? 'border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              ซิงค์ค่าเดินหอบลงตารางอีกครั้ง
            </button>
          )}
        </div>

        {lopeFeedback && (
          <div
            className={`rounded-lg border px-3 py-1.5 text-xs flex items-center justify-between gap-2 ${
              isPurple
                ? 'border-purple-500/35 bg-purple-500/15 text-purple-200'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <span>{lopeFeedback}</span>
            <button
              type="button"
              onClick={() => setLopeFeedback(null)}
              className="text-[11px] text-neutral-400 hover:text-white"
            >
              ปิด
            </button>
          </div>
        )}
      </div>

      {/* Numeric Thresholds / Target Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
        <StableNumberStepper
          label="รอบเดินเบาเป้าหมาย (Idle Target RPM)"
          value={flags.idleTargetRpm}
          min={1100}
          max={3500}
          step={50}
          unit="RPM"
          theme={theme}
          onCommit={(val) => handleNumberChange('idleTargetRpm', val)}
        />

        <StableNumberStepper
          label="อุณหภูมิพัดลมทำงาน (Fan On Temp)"
          value={flags.fanTempOnC}
          min={75}
          max={115}
          step={1}
          unit="°C"
          theme={theme}
          onCommit={(val) => handleNumberChange('fanTempOnC', val)}
        />

        <StableNumberStepper
          label="เวลาตัดไฟสับเกียร์ (QuickShifter Cut)"
          value={flags.quickShifterCutMs}
          min={25}
          max={150}
          step={5}
          unit="ms"
          theme={theme}
          onCommit={(val) => handleNumberChange('quickShifterCutMs', val)}
        />
      </div>
    </section>
  );
};
