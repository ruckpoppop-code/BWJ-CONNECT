import React from 'react';
import { ShieldAlert, Zap, Cpu, Settings2, CheckCircle2 } from 'lucide-react';
import { SensorDisableFlags } from '../types/remap';

interface SensorDisablerPanelProps {
  flags: SensorDisableFlags;
  ecuCode: string;
  onUpdateFlags: (next: SensorDisableFlags) => void;
}

export const SensorDisablerPanel: React.FC<SensorDisablerPanelProps> = ({
  flags,
  ecuCode,
  onUpdateFlags,
}) => {
  const handleToggle = (key: keyof SensorDisableFlags) => {
    if (typeof flags[key] === 'boolean') {
      onUpdateFlags({
        ...flags,
        [key]: !flags[key],
      });
    }
  };

  const handleNumberChange = (key: keyof SensorDisableFlags, val: number) => {
    onUpdateFlags({
      ...flags,
      [key]: val,
    });
  };

  return (
    <section className="rounded-2xl border border-amber-500/30 bg-[#12141A] p-5 space-y-5 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E232D] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 font-mono-num text-xs font-bold text-amber-300">
              Sensor Disablers &amp; ECU Bypasses
            </span>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              แผงปิดเซ็นเซอร์และระบบตัดแต่งพิเศษ ({ecuCode})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-neutral-400">
            ปิดระบบเซ็นเซอร์ที่ไม่จำเป็น บายพาสระบบไอเสีย และตั้งค่ารอบเดินเบา-พัดลมหม้อน้ำแบบเรียลไทม์
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>พร้อมอัดลงกล่องผ่าน OTG</span>
          </span>
        </div>
      </div>

      {/* Toggles Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* 1. O2 Sensor */}
        <div
          onClick={() => handleToggle('o2SensorOff')}
          className={`cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.o2SensorOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:border-neutral-500'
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
        </div>

        {/* 2. EVAP Purge */}
        <div
          onClick={() => handleToggle('evapPurgeOff')}
          className={`cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.evapPurgeOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:border-neutral-500'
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
        </div>

        {/* 3. EGR / PAIR Valve */}
        <div
          onClick={() => handleToggle('egrValveOff')}
          className={`cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.egrValveOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:border-neutral-500'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-xs">
              <Cpu className={`h-4 w-4 ${flags.egrValveOff ? 'text-amber-400' : 'text-neutral-500'}`} />
              <span>ปิดวาล์วอากาศไอเสีย (PAIR / EGR Off)</span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              ปิดระบบเป่าลมไอเสีย ตัดเสียงระเบิดปะทุในท่อไอเสีย (Backfire) เวลาถอนคันเร่ง
            </p>
          </div>
          <div className="shrink-0 pt-0.5">
            <span
              className={`inline-block h-5 w-9 rounded-full p-0.5 transition-colors ${
                flags.egrValveOff ? 'bg-amber-500' : 'bg-neutral-700'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  flags.egrValveOff ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </div>
        </div>

        {/* 4. Immobilizer Bypass */}
        <div
          onClick={() => handleToggle('immobilizerBypass')}
          className={`cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.immobilizerBypass
              ? 'border-red-500/50 bg-red-500/10 text-white'
              : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:border-neutral-500'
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
        </div>

        {/* 5. Bank Angle Sensor */}
        <div
          onClick={() => handleToggle('bankAngleOff')}
          className={`cursor-pointer rounded-xl border p-4 transition-all flex items-start justify-between gap-3 ${
            flags.bankAngleOff
              ? 'border-amber-500/50 bg-amber-500/10 text-white'
              : 'border-[#252A34] bg-[#0A0B0E] text-neutral-300 hover:border-neutral-500'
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
        </div>
      </div>

      {/* Numeric Thresholds / Target Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#1E232D]">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-neutral-300">
            รอบเดินเบาเป้าหมาย (Idle Target RPM)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step={50}
              min={1100}
              max={2200}
              value={flags.idleTargetRpm}
              onChange={(e) => handleNumberChange('idleTargetRpm', parseInt(e.target.value, 10) || 1500)}
              className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-xs font-mono-num font-bold text-white focus:border-amber-500 focus:outline-none"
            />
            <span className="text-xs text-neutral-400 shrink-0 font-mono-num">RPM</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-neutral-300">
            อุณหภูมิพัดลมทำงาน (Fan On Temp)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step={1}
              min={80}
              max={110}
              value={flags.fanTempOnC}
              onChange={(e) => handleNumberChange('fanTempOnC', parseInt(e.target.value, 10) || 94)}
              className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-xs font-mono-num font-bold text-white focus:border-amber-500 focus:outline-none"
            />
            <span className="text-xs text-neutral-400 shrink-0 font-mono-num">°C</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-neutral-300">
            เวลาตัดไฟสับเกียร์ (QuickShifter Cut)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step={5}
              min={30}
              max={150}
              value={flags.quickShifterCutMs}
              onChange={(e) => handleNumberChange('quickShifterCutMs', parseInt(e.target.value, 10) || 60)}
              className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-3 py-2 text-xs font-mono-num font-bold text-white focus:border-amber-500 focus:outline-none"
            />
            <span className="text-xs text-neutral-400 shrink-0 font-mono-num">ms</span>
          </div>
        </div>
      </div>
    </section>
  );
};
