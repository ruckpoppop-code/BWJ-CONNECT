import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import { SyncTuningLayer } from '../lib/romCodeSync';
import {
  EcuProfile,
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
} from '../types/remap';
import {
  BORE_STROKE_PRESETS,
  EngineAutoTuneConfig,
  FuelOctaneGrade,
  IGNITION_CURVE_PRESETS,
  IgnitionCurveStyle,
  TransmissionType,
  buildAutoEngineTuneResult,
  calcDisplacementCc,
  getDefaultEngineSpecForEcu,
} from '../utils/tuningHelpers';
import {
  DEFAULT_SCOOTER_AF_FILTERS,
  evaluateSampleForAfrLog,
} from '../lib/scooterAfHelper';

import {
  DEFAULT_TABLE_GRADIENT,
  TableColorGradientConfig,
  getTableGradientCellStyle,
  mapTuningValueToGradientPos,
} from '../utils/themeColors';

export type AutoTuneSectionMode = 'IGNITION' | 'AFR';

interface EngineAutoTuneBuilderProps {
  section: AutoTuneSectionMode;
  mapData: MapTableData;
  ecuProfile: EcuProfile;
  fuelUnit: FuelMixUnit;
  sensorHistory: LiveTelemetrySample[];
  tableGradient?: TableColorGradientConfig;
  onApplyMap: (
    nextMap: MapTableData,
    options?: { targetLayer?: SyncTuningLayer; summaryNote?: string }
  ) => void;
}

export const EngineAutoTuneBuilder: React.FC<EngineAutoTuneBuilderProps> = ({
  section,
  mapData,
  ecuProfile,
  fuelUnit,
  sensorHistory,
  tableGradient = DEFAULT_TABLE_GRADIENT,
  onApplyMap,
}) => {
  const stockSpec = useMemo(
    () => getDefaultEngineSpecForEcu(ecuProfile.code),
    [ecuProfile.code]
  );

  const [config, setConfig] = useState<EngineAutoTuneConfig>(() => ({
    stockBoreMm: stockSpec.stockBoreMm,
    stockStrokeMm: stockSpec.stockStrokeMm,
    boreMm: stockSpec.stockBoreMm,
    strokeMm: stockSpec.stockStrokeMm,
    transmission: stockSpec.transmission,
    fuelGrade: 'G95',
    targetWotAfr: 12.6,
    targetCruiseAfr: 14.2,
    ignStyle: 'STREET_TORQUE',
    idleDeg: 13.5,
    midTorqueDeg: 29.5,
    peakHighRpmDeg: 32.5,
    wotRetardDeg: -1.5,
    applyFuelAuto: true,
    applyIgnitionBuilder: true,
    applyLiveAfrTrim: false,
  }));

  const [afrPreviewUnit, setAfrPreviewUnit] = useState<'TRIM' | 'TARGET'>('TARGET');
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  useEffect(() => {
    setConfig((prev) => ({
      ...prev,
      stockBoreMm: stockSpec.stockBoreMm,
      stockStrokeMm: stockSpec.stockStrokeMm,
      boreMm: stockSpec.stockBoreMm,
      strokeMm: stockSpec.stockStrokeMm,
      transmission: stockSpec.transmission,
    }));
    setAppliedBanner(null);
  }, [ecuProfile.code, stockSpec]);

  const validLiveSamplesCount = useMemo(() => {
    let count = 0;
    let prevSample: LiveTelemetrySample | null = null;
    for (const s of sensorHistory) {
      const verdict = evaluateSampleForAfrLog(
        s,
        prevSample,
        DEFAULT_SCOOTER_AF_FILTERS,
        'NARROWBAND_STOCK'
      );
      if (s.timestamp > 0) {
        prevSample = s;
      }
      if (verdict.accept && verdict.afr >= 9.5 && verdict.afr <= 18.0) {
        count += 1;
      }
    }
    return count;
  }, [sensorHistory]);

  const preview = useMemo(
    () =>
      buildAutoEngineTuneResult(
        mapData,
        {
          ...config,
          applyFuelAuto: section === 'AFR',
          applyIgnitionBuilder: section === 'IGNITION',
        },
        sensorHistory
      ),
    [mapData, config, section, sensorHistory]
  );

  const handleSelectBoreStrokePreset = (presetId: string) => {
    const p = BORE_STROKE_PRESETS.find((item) => item.id === presetId);
    if (!p) return;
    const nextBore = p.boreMm === 'STOCK' ? config.stockBoreMm : p.boreMm;
    const nextStroke = Number((config.stockStrokeMm + p.strokeAddMm).toFixed(1));
    setConfig((prev) => ({
      ...prev,
      boreMm: nextBore,
      strokeMm: nextStroke,
    }));
  };

  const handleSelectIgnStyle = (styleId: IgnitionCurveStyle) => {
    const preset = IGNITION_CURVE_PRESETS.find((p) => p.id === styleId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      ignStyle: styleId,
      idleDeg: preset.idleDeg,
      midTorqueDeg: preset.midTorqueDeg,
      peakHighRpmDeg: preset.peakHighRpmDeg,
      wotRetardDeg: preset.wotRetardDeg,
    }));
  };

  const handleFuelGradeChange = (grade: FuelOctaneGrade) => {
    setConfig((prev) => ({
      ...prev,
      fuelGrade: grade,
      targetWotAfr:
        grade === 'E85' ? 12.2 : grade === 'E20' ? 12.4 : 12.6,
    }));
  };

  const handleApplyCurrentSection = () => {
    const txLabel = config.transmission === 'AUTO' ? 'รถออโต้ CVT' : 'รถเกียร์';
    const note =
      section === 'IGNITION'
        ? `สร้างตารางองศาจุดระเบิด (${preview.btdcRangeDeg.min}°–${preview.btdcRangeDeg.max}° BTDC · ${txLabel}) ลงตารางไฟแล้ว`
        : `ปรับจูน AFR ออโต้ (${config.boreMm}×${config.strokeMm}mm · ${preview.newCc}cc · ${txLabel}) ลงตารางน้ำมันแล้ว`;

    setAppliedBanner(note);
    onApplyMap(preview.nextMap, {
      targetLayer: section === 'IGNITION' ? 'IGNITION' : 'FUEL',
      summaryNote: note,
    });
  };

  const handleResetSection = () => {
    if (section === 'IGNITION') {
      setConfig((prev) => ({
        ...prev,
        transmission: stockSpec.transmission,
        fuelGrade: 'G95',
        ignStyle: 'STREET_TORQUE',
        idleDeg: 13.5,
        midTorqueDeg: 29.5,
        peakHighRpmDeg: 32.5,
        wotRetardDeg: -1.5,
      }));
    } else {
      setConfig((prev) => ({
        ...prev,
        stockBoreMm: stockSpec.stockBoreMm,
        stockStrokeMm: stockSpec.stockStrokeMm,
        boreMm: stockSpec.stockBoreMm,
        strokeMm: stockSpec.stockStrokeMm,
        transmission: stockSpec.transmission,
        fuelGrade: 'G95',
        targetWotAfr: 12.6,
        targetCruiseAfr: 14.2,
        applyLiveAfrTrim: false,
      }));
    }
    setAppliedBanner(null);
  };

  // Build SVG polyline points for Ignition curve
  const chartGeom = useMemo(() => {
    const width = 440;
    const height = 172;
    const padL = 34;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const minDeg = 6;
    const maxDeg = 42;
    const cols = Math.max(2, mapData.rpmBins.length);
    const rows = preview.btdcMatrix.length;

    const toX = (c: number) => padL + (c / (cols - 1)) * plotW;
    const toY = (deg: number) => {
      const clamped = Math.max(minDeg, Math.min(maxDeg, deg));
      return padT + (1 - (clamped - minDeg) / (maxDeg - minDeg)) * plotH;
    };

    const rowLow = Math.min(rows - 1, 1);
    const rowMid = Math.min(rows - 1, Math.floor((rows - 1) / 2));
    const rowWot = rows - 1;

    const makePoints = (rIdx: number) =>
      (preview.btdcMatrix[rIdx] ?? [])
        .map((deg, cIdx) => `${toX(cIdx).toFixed(1)},${toY(deg).toFixed(1)}`)
        .join(' ');

    return {
      width,
      height,
      padL,
      padR,
      toX,
      toY,
      ptsLow: makePoints(rowLow),
      ptsMid: makePoints(rowMid),
      ptsWot: makePoints(rowWot),
      tpsMid: mapData.tpsBins[rowMid] ?? 50,
      tpsWot: mapData.tpsBins[rowWot] ?? 100,
    };
  }, [mapData.rpmBins, mapData.tpsBins, preview.btdcMatrix]);

  const trimToAfrStr = (trim: number) => {
    const afr = 14.7 / Math.max(0.2, 1 + trim / 100);
    if (fuelUnit === 'LAMBDA') return `${(afr / 14.7).toFixed(2)}λ`;
    return afr.toFixed(1);
  };

  const currentStrokeDelta = Number(
    (config.strokeMm - config.stockStrokeMm).toFixed(1)
  );

  // ============================================================================
  // VIEW 1: DEDICATED IGNITION TIMING TABLE BUILDER (แยกเฉพาะส่วนไฟจุดระเบิด)
  // ============================================================================
  if (section === 'IGNITION') {
    return (
      <section
        aria-label="สร้างตารางองศาจุดระเบิด"
        className="rounded-2xl border border-amber-500/35 carbon-purple-panel overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-purple-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
              <Zap className="h-4 w-4 shrink-0" />
              <span>สร้างตารางองศาจุดระเบิด (°BTDC) · แยกเฉพาะระบบไฟ</span>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              กำหนดโค้งไฟเดินเบา · แรงบิดกลาง · รอบปลาย · ลดไฟกันเขก
            </h2>
            <p className="text-xs text-neutral-400">
              ปรับค่าไฟ 4 จุดพร้อมดูกราฟและตารางองศาไฟจริง (°BTDC) แล้วส่งลงตารางไฟจุดระเบิดได้ทันที (ไม่กระทบค่าน้ำมัน)
            </p>
          </div>

          <div className="px-3.5 py-2 rounded-xl border border-amber-500/30 bg-[#06030C]/90 font-mono-num text-xs shrink-0">
            <span className="block text-[10px] text-neutral-400">ช่วงองศาไฟที่สร้าง</span>
            <span className="text-sm font-bold text-amber-300">
              {preview.btdcRangeDeg.min}° – {preview.btdcRangeDeg.max}° BTDC
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12">
          {/* Left Controls: Curve Presets + Transmission + Fuel Octane + 4 Sliders */}
          <div className="xl:col-span-5 p-4 sm:p-5 space-y-5 border-b xl:border-b-0 xl:border-r border-purple-500/20">
            {/* Presets */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-white">
                1. เลือกรูปแบบกราฟไฟจุดระเบิด
              </span>
              <div className="grid grid-cols-2 gap-2">
                {IGNITION_CURVE_PRESETS.map((preset) => {
                  const active = config.ignStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectIgnStyle(preset.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors min-h-[44px] ${
                        active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-300 hover:text-white'
                      }`}
                    >
                      <span className="block text-xs font-bold">{preset.label}</span>
                      <span className="block text-[10px] text-neutral-400 mt-0.5 line-clamp-1">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Transmission & Octane context */}
            <div className="pt-4 border-t border-purple-500/20 grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <span className="block text-neutral-300 font-semibold">ระบบรถ</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'GEAR' as TransmissionType, label: 'เกียร์' },
                    { id: 'AUTO' as TransmissionType, label: 'ออโต้ CVT' },
                  ]).map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() =>
                        setConfig((p) => ({ ...p, transmission: tx.id }))
                      }
                      className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                        config.transmission === tx.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-purple-500/25 bg-[#06030C] text-neutral-300'
                      }`}
                    >
                      {tx.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-neutral-300 font-semibold">น้ำมันที่ใช้</span>
                <div className="grid grid-cols-3 gap-1">
                  {([
                    { id: 'G95' as FuelOctaneGrade, label: '95' },
                    { id: 'E20' as FuelOctaneGrade, label: 'E20' },
                    { id: 'E85' as FuelOctaneGrade, label: 'E85' },
                  ]).map((fg) => (
                    <button
                      key={fg.id}
                      type="button"
                      onClick={() => handleFuelGradeChange(fg.id)}
                      className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                        config.fuelGrade === fg.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-purple-500/25 bg-[#06030C] text-neutral-300'
                      }`}
                    >
                      {fg.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4 Key Sliders */}
            <div className="pt-4 border-t border-purple-500/20 space-y-3 text-xs">
              <span className="block font-bold text-white">
                2. ปรับองศาไฟหลัก 4 ย่านรอบ (°BTDC)
              </span>

              <div className="space-y-1">
                <div className="flex justify-between font-mono-num">
                  <span className="font-sans text-neutral-300">ไฟเดินเบา (Idle °)</span>
                  <span className="font-bold text-amber-300">{config.idleDeg.toFixed(1)}°</span>
                </div>
                <input
                  type="range"
                  min={7}
                  max={20}
                  step={0.5}
                  value={config.idleDeg}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, idleDeg: parseFloat(e.target.value) }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono-num">
                  <span className="font-sans text-neutral-300">ไฟแรงบิดกลาง (Mid °)</span>
                  <span className="font-bold text-amber-300">{config.midTorqueDeg.toFixed(1)}°</span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={38}
                  step={0.5}
                  value={config.midTorqueDeg}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      midTorqueDeg: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono-num">
                  <span className="font-sans text-neutral-300">ไฟรอบปลาย (Peak °)</span>
                  <span className="font-bold text-amber-300">{config.peakHighRpmDeg.toFixed(1)}°</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={42}
                  step={0.5}
                  value={config.peakHighRpmDeg}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      peakHighRpmDeg: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono-num">
                  <span className="font-sans text-neutral-300">ลดไฟตอนบิดเต็ม 100% (กันเขก)</span>
                  <span className="font-bold text-purple-300">{config.wotRetardDeg.toFixed(1)}°</span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={0}
                  step={0.5}
                  value={config.wotRetardDeg}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      wotRetardDeg: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-purple-400 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Right Preview: SVG Timing Curve + Full °BTDC Matrix */}
          <div className="xl:col-span-7 p-4 sm:p-5 space-y-4 bg-[#06030C]/55">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
                <span className="font-sans font-bold text-white">
                  กราฟองศาไฟจุดระเบิด (°BTDC ตามรอบเครื่อง)
                </span>
                <span className="text-[11px] text-neutral-400">
                  TPS {chartGeom.tpsMid}% (เหลือง) · TPS {chartGeom.tpsWot}% บิดเต็ม (ม่วง)
                </span>
              </div>

              <div className="rounded-xl border border-purple-500/20 bg-[#040208] p-2.5">
                <svg
                  viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                  className="w-full h-40 sm:h-44 block"
                  role="img"
                  aria-label="กราฟองศาไฟจุดระเบิด °BTDC"
                >
                  {[10, 20, 30, 40].map((degLine) => {
                    const y = chartGeom.toY(degLine);
                    return (
                      <g key={degLine}>
                        <line
                          x1={chartGeom.padL}
                          x2={chartGeom.width - chartGeom.padR}
                          y1={y}
                          y2={y}
                          stroke="rgba(168,85,247,0.16)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={chartGeom.padL - 5}
                          y={y + 3}
                          textAnchor="end"
                          fill="#9ca3af"
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {degLine}°
                        </text>
                      </g>
                    );
                  })}

                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity="0.65"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    points={chartGeom.ptsLow}
                  />
                  <polyline
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2.5"
                    points={chartGeom.ptsMid}
                  />
                  <polyline
                    fill="none"
                    stroke="#a855f7"
                    strokeWidth="2.5"
                    points={chartGeom.ptsWot}
                  />

                  {mapData.rpmBins.map((rpm, c) => (
                    <text
                      key={c}
                      x={chartGeom.toX(c)}
                      y={chartGeom.height - 7}
                      textAnchor="middle"
                      fill="#9ca3af"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {rpm >= 1000 ? `${(rpm / 1000).toFixed(1).replace(/\.0$/, '')}k` : rpm}
                    </text>
                  ))}
                </svg>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-white">
                พรีวิวตารางองศาไฟ (°BTDC) ทุกช่อง
              </span>
              <div className="overflow-x-auto rounded-xl border border-purple-500/20 bg-[#040208]">
                <table className="w-full text-center font-mono-num text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-purple-500/20 text-neutral-400">
                      <th className="px-2.5 py-1.5 text-left">TPS\RPM</th>
                      {mapData.rpmBins.map((rpm, idx) => (
                        <th key={idx} className="px-2 py-1.5">
                          {rpm >= 1000 ? `${(rpm / 1000).toFixed(1).replace(/\.0$/, '')}k` : rpm}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mapData.tpsBins.map((tps, rIdx) => (
                      <tr key={rIdx} className="border-b border-purple-500/10 last:border-b-0">
                        <td className="px-2.5 py-1.5 text-left font-bold text-purple-300">
                          {tps}%
                        </td>
                        {(preview.btdcMatrix[rIdx] ?? []).map((deg, cIdx) => {
                          const offsetDeg = preview.nextMap.ignOffsetDeg[rIdx]?.[cIdx] ?? 0;
                          const st = getTableGradientCellStyle(
                            mapTuningValueToGradientPos(offsetDeg, 'IGNITION'),
                            tableGradient
                          );
                          return (
                            <td
                              key={cIdx}
                              style={{
                                backgroundColor: st.backgroundColor,
                                color: st.color,
                              }}
                              className="px-2 py-1.5 font-semibold border-l border-black/20"
                            >
                              {deg.toFixed(1)}°
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 sm:px-5 border-t border-purple-500/20 bg-[#05030A]/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs">
            {appliedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{appliedBanner}</span>
              </span>
            ) : (
              <span className="text-neutral-400">
                สร้างเฉพาะตารางไฟจุดระเบิด (ตารางน้ำมันของคุณจะยังอยู่เหมือนเดิม)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetSection}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-500/25 bg-[#06030C] px-3 py-2 text-xs font-semibold text-neutral-300 hover:text-white whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>รีเซ็ตค่าไฟ</span>
            </button>
            <button
              type="button"
              onClick={handleApplyCurrentSection}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs sm:text-sm font-bold text-[#05030A] whitespace-nowrap shrink-0 min-h-[44px] transition-colors"
            >
              <Zap className="h-4 w-4 shrink-0" />
              <span>สร้างตารางองศาไฟลงตารางจูน</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ============================================================================
  // VIEW 2: DEDICATED AUTO-AFR TUNER (แยกเฉพาะส่วนน้ำมัน AFR + ลูก·ชัก·เกียร์/ออโต้)
  // ============================================================================
  return (
    <section
      aria-label="ปรับจูน AFR ออโต้ กำหนดลูก ขนาดชัก เกียร์-ออโต้"
      className="rounded-2xl border border-purple-500/35 carbon-purple-panel overflow-hidden"
    >
      <div className="p-4 sm:p-5 border-b border-purple-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-purple-300 font-semibold">
            <Flame className="h-4 w-4 shrink-0" />
            <span>ปรับจูน AFR ออโต้ · แยกเฉพาะระบบน้ำมัน</span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-white">
            กำหนดขนาดลูกสูบ · ขนาดชัก · เกียร์ธรรมดา/ออโต้ CVT · เป้า AFR
          </h2>
          <p className="text-xs text-neutral-400">
            คำนวณปริมาตรกระบอกสูบจริง ({stockSpec.label}) เพื่อจูนตารางน้ำมันและเป้า AFR อัตโนมัติ (ไม่ทับค่าองศาไฟจุดระเบิด)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs shrink-0">
          <div className="px-3.5 py-2 rounded-xl border border-purple-500/25 bg-[#06030C]/90">
            <span className="block text-[10px] text-neutral-400">ความจุเครื่องใหม่</span>
            <span className="text-sm font-bold text-purple-200">
              {preview.newCc} cc{' '}
              <span className="text-[11px] text-emerald-300">
                ({preview.ccGainPct >= 0 ? `+${preview.ccGainPct}` : preview.ccGainPct}%)
              </span>
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-xl border border-purple-500/25 bg-[#06030C]/90">
            <span className="block text-[10px] text-neutral-400">ช่วงจ่ายน้ำมัน (%)</span>
            <span className="text-sm font-bold text-purple-200">
              {preview.fuelRangePct.min > 0 ? `+${preview.fuelRangePct.min}` : preview.fuelRangePct.min}% ถึง{' '}
              {preview.fuelRangePct.max > 0 ? `+${preview.fuelRangePct.max}` : preview.fuelRangePct.max}%
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* Left Controls: Transmission + Bore & Stroke + Fuel + Target AFR */}
        <div className="xl:col-span-6 p-4 sm:p-5 space-y-5 border-b xl:border-b-0 xl:border-r border-purple-500/20">
          {/* Transmission */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5 text-purple-400" />
                <span>1. เลือกระบบส่งกำลัง (เกียร์ธรรมดา / ออโต้ CVT)</span>
              </span>
              <span className="font-mono-num text-[11px] text-neutral-400">
                เดิมรุ่นนี้: {stockSpec.transmission === 'AUTO' ? 'ออโต้' : 'เกียร์'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {([
                {
                  id: 'GEAR' as TransmissionType,
                  title: 'รถเกียร์ธรรมดา (Gear)',
                  hint: 'ไล่รอบ 1-4 · เติมน้ำมันช่วงสับเกียร์และปลายรอบ',
                },
                {
                  id: 'AUTO' as TransmissionType,
                  title: 'รถออโต้สายพาน (CVT)',
                  hint: 'เพิ่มน้ำมันช่วงกลาง 4.5k–8k RPM รองรับโหลดชามต่อเนื่อง',
                },
              ]).map((tx) => {
                const active = config.transmission === tx.id;
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, transmission: tx.id }))
                    }
                    className={`rounded-xl border px-3 py-2.5 text-left transition-colors min-h-[44px] ${
                      active
                        ? 'border-purple-400 bg-violet-600/25 text-white'
                        : 'border-purple-500/20 bg-[#06030C]/80 text-neutral-300 hover:border-purple-400/50'
                    }`}
                  >
                    <span className="block text-xs font-bold">{tx.title}</span>
                    <span className="block text-[11px] text-neutral-400 mt-0.5">
                      {tx.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bore & Stroke */}
          <div className="pt-4 border-t border-purple-500/20 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-white flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                <span>2. กำหนดขนาดลูกสูบ (mm) &amp; ขนาดชัก (mm)</span>
              </span>
              <span className="font-mono-num text-[11px] text-neutral-400">
                เดิม {config.stockBoreMm} × {config.stockStrokeMm} mm ({preview.stockCc} cc)
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BORE_STROKE_PRESETS.map((preset) => {
                const targetBore =
                  preset.boreMm === 'STOCK' ? config.stockBoreMm : preset.boreMm;
                const targetStroke = Number(
                  (config.stockStrokeMm + preset.strokeAddMm).toFixed(1)
                );
                const isMatched =
                  Math.abs(config.boreMm - targetBore) < 0.05 &&
                  Math.abs(config.strokeMm - targetStroke) < 0.05;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectBoreStrokePreset(preset.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                      isMatched
                        ? 'border-purple-400 bg-violet-600 text-white'
                        : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-300 hover:border-purple-400/60 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono-num">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="bore-mm-input" className="text-neutral-300 font-sans">
                    ขนาดลูกสูบ (Bore)
                  </label>
                  <span className="font-bold text-purple-300">{config.boreMm.toFixed(1)} mm</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({
                        ...p,
                        boreMm: Math.max(44, Number((p.boreMm - 0.5).toFixed(1))),
                      }))
                    }
                    className="h-10 w-10 rounded-lg border border-purple-500/30 bg-[#06030C] text-purple-200 hover:bg-purple-500/20 font-bold"
                  >
                    -
                  </button>
                  <input
                    id="bore-mm-input"
                    type="number"
                    min={44}
                    max={85}
                    step={0.5}
                    value={config.boreMm}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) {
                        setConfig((p) => ({
                          ...p,
                          boreMm: Math.max(44, Math.min(85, val)),
                        }));
                      }
                    }}
                    className="w-full h-10 rounded-lg border border-purple-500/30 bg-[#06030C] px-2.5 text-center text-sm font-bold text-white focus:border-purple-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({
                        ...p,
                        boreMm: Math.min(85, Number((p.boreMm + 0.5).toFixed(1))),
                      }))
                    }
                    className="h-10 w-10 rounded-lg border border-purple-500/30 bg-[#06030C] text-purple-200 hover:bg-purple-500/20 font-bold"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="stroke-mm-input" className="text-neutral-300 font-sans">
                    ขนาดชัก (Stroke)
                  </label>
                  <span className="font-bold text-purple-300">
                    {config.strokeMm.toFixed(1)} mm{' '}
                    {currentStrokeDelta !== 0
                      ? `(${currentStrokeDelta > 0 ? `+${currentStrokeDelta}` : currentStrokeDelta})`
                      : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({
                        ...p,
                        strokeMm: Math.max(44, Number((p.strokeMm - 0.5).toFixed(1))),
                      }))
                    }
                    className="h-10 w-10 rounded-lg border border-purple-500/30 bg-[#06030C] text-purple-200 hover:bg-purple-500/20 font-bold"
                  >
                    -
                  </button>
                  <input
                    id="stroke-mm-input"
                    type="number"
                    min={44}
                    max={80}
                    step={0.5}
                    value={config.strokeMm}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) {
                        setConfig((p) => ({
                          ...p,
                          strokeMm: Math.max(44, Math.min(80, val)),
                        }));
                      }
                    }}
                    className="w-full h-10 rounded-lg border border-purple-500/30 bg-[#06030C] px-2.5 text-center text-sm font-bold text-white focus:border-purple-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({
                        ...p,
                        strokeMm: Math.min(80, Number((p.strokeMm + 0.5).toFixed(1))),
                      }))
                    }
                    className="h-10 w-10 rounded-lg border border-purple-500/30 bg-[#06030C] text-purple-200 hover:bg-purple-500/20 font-bold"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Fuel Type & AFR Targets */}
          <div className="pt-4 border-t border-purple-500/20 space-y-3">
            <span className="block text-xs font-bold text-white">
              3. ชนิดน้ำมัน &amp; เป้า AFR ออโต้
            </span>

            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'G95' as FuelOctaneGrade, label: 'เบนซิน 95 / 91' },
                { id: 'E20' as FuelOctaneGrade, label: 'E20 (+4%)' },
                { id: 'E85' as FuelOctaneGrade, label: 'E85 (+24%)' },
              ]).map((fg) => (
                <button
                  key={fg.id}
                  type="button"
                  onClick={() => handleFuelGradeChange(fg.id)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
                    config.fuelGrade === fg.id
                      ? 'border-purple-400 bg-violet-600 text-white'
                      : 'border-purple-500/25 bg-[#06030C]/90 text-neutral-300 hover:text-white'
                  }`}
                >
                  {fg.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-sans text-neutral-300">
                    เป้า WOT (บิดเต็ม 100%)
                  </span>
                  <span className="font-bold text-purple-300">
                    {fuelUnit === 'LAMBDA'
                      ? `${(config.targetWotAfr / 14.7).toFixed(2)} λ`
                      : `AFR ${config.targetWotAfr.toFixed(1)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={11.5}
                  max={13.6}
                  step={0.1}
                  value={config.targetWotAfr}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      targetWotAfr: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-purple-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono-num text-neutral-400">
                  <span>11.5 หนาจัด</span>
                  <span>12.6 แรงสุด</span>
                  <span>13.6 บาง</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-sans text-neutral-300">
                    เป้าเดินเบา / ขับชิล (Cruise)
                  </span>
                  <span className="font-bold text-purple-300">
                    {fuelUnit === 'LAMBDA'
                      ? `${(config.targetCruiseAfr / 14.7).toFixed(2)} λ`
                      : `AFR ${config.targetCruiseAfr.toFixed(1)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={13.2}
                  max={14.8}
                  step={0.1}
                  value={config.targetCruiseAfr}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      targetCruiseAfr: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-purple-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono-num text-neutral-400">
                  <span>13.2 หนา</span>
                  <span>14.2 นิ่งลื่น</span>
                  <span>14.8 ประหยัด</span>
                </div>
              </div>
            </div>

            {validLiveSamplesCount > 0 && (
              <label className="flex items-center gap-2 text-xs text-emerald-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.applyLiveAfrTrim}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, applyLiveAfrTrim: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-purple-500/40 bg-[#06030C] accent-emerald-500"
                />
                <span>
                  ดึงค่า O2 พื้นฐานที่วิ่งเก็บจริง ({validLiveSamplesCount} จุด) มาปรับชดเชยอัตโนมัติ
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Right Preview: Live Auto-AFR & Fuel Trim % Matrix Preview */}
        <div className="xl:col-span-6 p-4 sm:p-5 space-y-4 bg-[#06030C]/55">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">
              พรีวิวตารางน้ำมันที่คำนวณได้ ({calcDisplacementCc(config.boreMm, config.strokeMm)} cc)
            </span>

            <div className="flex items-center rounded-lg border border-purple-500/25 bg-[#040208] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAfrPreviewUnit('TARGET')}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors whitespace-nowrap ${
                  afrPreviewUnit === 'TARGET'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ดูเป็นเป้า {fuelUnit}
              </button>
              <button
                type="button"
                onClick={() => setAfrPreviewUnit('TRIM')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  afrPreviewUnit === 'TRIM'
                    ? 'bg-violet-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                ดูเป็น % น้ำมัน
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-purple-500/20 bg-[#040208]">
            <table className="w-full text-center font-mono-num text-xs border-collapse">
              <thead>
                <tr className="border-b border-purple-500/20 text-neutral-400">
                  <th className="px-2.5 py-2 text-left">TPS\RPM</th>
                  {mapData.rpmBins.map((rpm, idx) => (
                    <th key={idx} className="px-2 py-2">
                      {rpm >= 1000 ? `${(rpm / 1000).toFixed(1).replace(/\.0$/, '')}k` : rpm}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {mapData.tpsBins.map((tps, rIdx) => (
                  <tr key={rIdx} className="border-b border-purple-500/10 last:border-b-0">
                    <td className="px-2.5 py-2 text-left font-bold text-purple-300">
                      {tps}%
                    </td>
                    {(preview.nextMap.fuelTrimPct[rIdx] ?? []).map((trimVal, cIdx) => {
                      const afrVal = 14.7 / Math.max(0.25, 1 + trimVal / 100);
                      const pos =
                        afrPreviewUnit === 'TARGET'
                          ? mapTuningValueToGradientPos(afrVal, 'TARGET_AFR')
                          : mapTuningValueToGradientPos(trimVal, 'FUEL_TRIM');
                      const st = getTableGradientCellStyle(pos, tableGradient);
                      return (
                        <td
                          key={cIdx}
                          style={{
                            backgroundColor: st.backgroundColor,
                            color: st.color,
                          }}
                          className="px-2 py-2 font-semibold border-l border-black/20"
                        >
                          {afrPreviewUnit === 'TARGET'
                            ? trimToAfrStr(trimVal)
                            : `${trimVal > 0 ? `+${trimVal}` : trimVal}%`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 border-t border-purple-500/15 space-y-1 text-xs text-neutral-400">
            <p>
              · รถ{config.transmission === 'AUTO' ? 'ออโต้ CVT: เติมช่วงกำลังชาม 4,500–8,000 RPM ให้ลื่นไม่สะดุด' : 'เกียร์ธรรมดา: ปรับน้ำมันช่วงปลายและช่วงต่อเกียร์ให้ดึงต่อเนื่อง'}
            </p>
            <p>
              · ปริมาตรเครื่องขยับจาก <strong className="font-mono-num text-white">{preview.stockCc} cc</strong> เป็น{' '}
              <strong className="font-mono-num text-purple-300">{preview.newCc} cc</strong> (ชดเชยปริมาณอากาศอัตโนมัติ)
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:px-5 border-t border-purple-500/20 bg-[#05030A]/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs">
          {appliedBanner ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{appliedBanner}</span>
            </span>
          ) : (
            <span className="text-neutral-400">
              ปรับเฉพาะตารางน้ำมันและเป้า AFR (ไม่แก้ไขค่าองศาไฟจุดระเบิด)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetSection}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-500/25 bg-[#06030C] px-3 py-2 text-xs font-semibold text-neutral-300 hover:text-white whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>คืนค่าสเปคเดิม</span>
          </button>
          <button
            type="button"
            onClick={handleApplyCurrentSection}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2 text-xs sm:text-sm font-bold text-white whitespace-nowrap shrink-0 min-h-[44px] transition-colors"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>ปรับจูน AFR ออโต้ลงตารางน้ำมัน</span>
          </button>
        </div>
      </div>
    </section>
  );
};
