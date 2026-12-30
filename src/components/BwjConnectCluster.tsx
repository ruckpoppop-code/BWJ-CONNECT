import React from 'react';
import {
  Activity,
  AlertTriangle,
  Pause,
  Play,
  Satellite,
} from 'lucide-react';
import {
  BwjActiveRunState,
  FuelMixUnit,
  GnssConstellations,
  GnssTrackingState,
  LiveTelemetrySample,
} from '../types/remap';
import { formatDistance, formatDuration, formatFuelValue } from '../utils/storage';
import { resolveCalibratedAfr } from '../lib/scooterAfHelper';
import { resolveAfrGaugeVisual } from '../lib/afrGaugeVisuals';

interface BwjConnectClusterProps {
  activeEcuCode: string;
  activeBikeName: string;
  openedBinRevLimitRpm: number | null;
  openedBinFileName: string;
  fuelUnit: FuelMixUnit;
  otgConnected: boolean;
  gnssState: GnssTrackingState;
  gpsAccuracyMeters: number | null;
  gpsError: string | null;
  constellations: GnssConstellations;
  totalSatellites: number;
  liveTelemetry: LiveTelemetrySample;
  activeRun: BwjActiveRunState;
  onStartTracking: () => void;
  onPauseTracking: () => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const BwjConnectCluster: React.FC<BwjConnectClusterProps> = ({
  activeEcuCode,
  activeBikeName,
  openedBinRevLimitRpm,
  openedBinFileName,
  fuelUnit,
  otgConnected,
  gnssState,
  gpsAccuracyMeters,
  gpsError,
  totalSatellites,
  liveTelemetry,
  activeRun,
  onStartTracking,
  onPauseTracking,
}) => {
  const isRecording = activeRun.isRecording;
  const isEngineRunning = otgConnected && liveTelemetry.timestamp > 0;
  const maxGaugeSpeed = 180;
  const speedRatio = Math.min(1, Math.max(0, activeRun.currentSpeedKmh / maxGaugeSpeed));
  const topSpeedRatio = Math.min(1, Math.max(0, activeRun.topSpeedKmh / maxGaugeSpeed));

  const startArc = -130;
  const endArc = 130;
  const totalSweep = endArc - startArc;
  const currentSpeedAngle = startArc + speedRatio * totalSweep;
  const topSpeedAngle = startArc + topSpeedRatio * totalSweep;

  const effectiveRevLimit = openedBinRevLimitRpm ?? 10000;
  const rpmRatio = isEngineRunning
    ? Math.min(1, Math.max(0, liveTelemetry.rpm / Math.max(1000, effectiveRevLimit)))
    : 0;
  const rpmPct = Math.round(rpmRatio * 100);
  const displayAfr = resolveCalibratedAfr(liveTelemetry, 'NARROWBAND_STOCK') || liveTelemetry.afr;
  const afrVisual = resolveAfrGaugeVisual(displayAfr, isEngineRunning, fuelUnit);
  const isHotEct = isEngineRunning && liveTelemetry.ectC >= 102;
  const isLeanUnderLoad =
    isEngineRunning && liveTelemetry.tpsPct >= 60 && displayAfr > 14.5;

  // Shift light segments (16 LEDs across RPM range)
  const shiftSegments = Array.from({ length: 16 }, (_, idx) => {
    const threshold = (idx + 1) / 16;
    const lit = isEngineRunning && rpmRatio >= threshold - 0.03;
    const colorClass =
      idx >= 12
        ? lit
          ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.65)]'
          : 'bg-red-950/40'
        : idx >= 8
        ? lit
          ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]'
          : 'bg-amber-950/40'
        : lit
        ? 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.5)]'
        : 'bg-[#1D222D]';
    return { idx, colorClass };
  });

  const statusText = isRecording
    ? 'กำลังจับระยะ GPS จริง'
    : gnssState === 'PAUSED'
    ? 'บันทึกเข้าระบบเรียบร้อยแล้ว'
    : 'พร้อมจับความเร็วและระยะทาง (GPS จริง)';

  const topMarkerPt = polarToCartesian(110, 106, 82, topSpeedAngle);

  return (
    <section
      aria-label="BWJ.CONNECT Motorsport Telemetry Cluster"
      className="rounded-2xl border border-emerald-500/25 carbon-panel overflow-hidden"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 carbon-black-surface px-4 sm:px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Satellite className="h-4 w-4 text-emerald-400 shrink-0" />
          <h2 className="font-display text-base font-semibold text-white">
            BWJ.CONNECT
          </h2>
          <span className="text-neutral-600" aria-hidden="true">·</span>
          <span className="text-xs text-neutral-300">{statusText}</span>
          {gpsAccuracyMeters !== null && (
            <>
              <span className="text-neutral-600" aria-hidden="true">·</span>
              <span className="font-mono-num text-xs text-emerald-400">
                {totalSatellites} ดาวเทียม (±{gpsAccuracyMeters.toFixed(1)}m)
              </span>
            </>
          )}
        </div>

        <span className="font-mono-num text-xs text-emerald-300">
          {otgConnected ? 'GPS มือถือจริง + สาย OTG 10400 bps' : 'GPS มือถือจริง · พร้อมรับข้อมูล OTG'}
        </span>
      </div>

      {/* Live Recording Strip */}
      {isRecording && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/30 bg-red-950/25 px-4 sm:px-5 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-red-300">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
            กำลังจับความเร็วและระยะทาง GPS — กดปุ่ม &quot;หยุด &amp; บันทึก&quot; เมื่อวิ่งเสร็จ
          </span>
          <span className="font-mono-num text-xs text-amber-300">
            เวลา {formatDuration(activeRun.elapsedMillis)} · Top {activeRun.topSpeedKmh.toFixed(1)} km/h
          </span>
        </div>
      )}

      {gpsError && (
        <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-950/30 px-4 sm:px-5 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Cockpit Gauges & Telemetry */}
      <div className="p-4 sm:p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left: Radial Motorsport Speedometer */}
          <div className="lg:col-span-7 rounded-xl border border-emerald-500/20 carbon-card p-5 flex flex-col justify-center">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
              {/* SVG Radial Speedometer Gauge */}
              <div className="relative w-[220px] h-[185px] shrink-0">
                <svg viewBox="0 0 220 190" className="w-full h-full">
                  <defs>
                    <linearGradient id="speedGaugeGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#06B6D4" />
                      <stop offset="65%" stopColor="#22D3EE" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>

                  {/* Track Arc */}
                  <path
                    d={describeArc(110, 106, 82, startArc, endArc)}
                    fill="none"
                    stroke="#1D222D"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />

                  {/* Tick Marks every 20 km/h */}
                  {[0, 20, 40, 60, 80, 100, 120, 140, 160, 180].map((val) => {
                    const ratio = val / maxGaugeSpeed;
                    const angle = startArc + ratio * totalSweep;
                    const inner = polarToCartesian(110, 106, 67, angle);
                    const outer = polarToCartesian(110, 106, 73, angle);
                    const labelPos = polarToCartesian(110, 106, 56, angle);
                    return (
                      <g key={val}>
                        <line
                          x1={inner.x}
                          y1={inner.y}
                          x2={outer.x}
                          y2={outer.y}
                          stroke={val >= 140 ? '#F59E0B' : '#4B5563'}
                          strokeWidth="1.5"
                        />
                        {val % 40 === 0 && (
                          <text
                            x={labelPos.x}
                            y={labelPos.y + 3}
                            textAnchor="middle"
                            fill="#6B7280"
                            fontSize="8.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {val}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Active Speed Arc */}
                  {speedRatio > 0.005 && (
                    <path
                      d={describeArc(110, 106, 82, startArc, currentSpeedAngle)}
                      fill="none"
                      stroke="url(#speedGaugeGrad)"
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Top Speed Peak Pin */}
                  {activeRun.topSpeedKmh > 1 && (
                    <circle
                      cx={topMarkerPt.x}
                      cy={topMarkerPt.y}
                      r="4"
                      fill="#F59E0B"
                      stroke="#0B0D12"
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Center Readout */}
                  <text
                    x="110"
                    y="102"
                    textAnchor="middle"
                    fill="#F9FAFB"
                    fontSize="34"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {activeRun.currentSpeedKmh.toFixed(1)}
                  </text>
                  <text
                    x="110"
                    y="122"
                    textAnchor="middle"
                    fill="#22D3EE"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="Outfit, sans-serif"
                  >
                    KM/H · GPS
                  </text>
                </svg>
              </div>

              {/* 3 Big Telemetry Metrics */}
              <div className="flex-1 w-full grid grid-cols-3 sm:grid-cols-1 gap-3">
                <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/85 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs text-neutral-400">ความเร็วสูงสุด</span>
                  <span className="font-mono-num text-lg sm:text-xl font-bold text-amber-300">
                    {activeRun.topSpeedKmh.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-neutral-500">km/h</span>
                  </span>
                </div>
                <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/85 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs text-neutral-400">ระยะทาง GPS</span>
                  <span className="font-mono-num text-lg sm:text-xl font-bold text-emerald-400">
                    {formatDistance(activeRun.distanceMeters)}
                  </span>
                </div>
                <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/85 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs text-neutral-400">เวลาจับรอบ</span>
                  <span className="font-mono-num text-lg sm:text-xl font-bold text-white">
                    {formatDuration(activeRun.elapsedMillis)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Motorsport Shift-Light Tachometer & Engine Health (Active ONLY when OTG connected & Engine Started) */}
          <div className="lg:col-span-5 rounded-xl border border-emerald-500/20 carbon-card p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-200 truncate">
                <Activity
                  className={`h-4 w-4 shrink-0 ${
                    isEngineRunning
                      ? 'text-emerald-400'
                      : otgConnected
                      ? 'text-amber-400'
                      : 'text-neutral-500'
                  }`}
                />
                <span className="truncate">
                  {isEngineRunning
                    ? `ค่าเครื่องยนต์สด (${activeBikeName})`
                    : otgConnected
                    ? 'เชื่อม OTG แล้ว · รอสัญญาณกล่อง ECU'
                    : 'รอเชื่อมสาย OTG เข้ากล่อง ECU'}
                </span>
              </span>
              <span className="font-mono-num text-neutral-500 shrink-0">
                {openedBinFileName ? openedBinFileName.split('_')[0] : activeEcuCode}
              </span>
            </div>

            {/* 16-Segment LED Shift-Light Tachometer */}
            <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/90 p-3.5 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-neutral-400">วัดรอบเครื่องยนต์</span>
                <div className="font-mono-num text-right">
                  <span
                    className={`text-2xl font-bold ${
                      isEngineRunning ? 'text-white' : 'text-neutral-500'
                    }`}
                  >
                    {isEngineRunning ? liveTelemetry.rpm.toLocaleString() : '0'}
                  </span>
                  <span className="ml-1.5 text-xs text-neutral-500">
                    {openedBinRevLimitRpm !== null
                      ? `/ ${openedBinRevLimitRpm.toLocaleString()} RPM`
                      : '/ รอเปิด .BIN'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-16 gap-1">
                {shiftSegments.map((seg) => (
                  <div
                    key={seg.idx}
                    className={`h-3.5 rounded-sm transition-colors duration-100 ${seg.colorClass}`}
                  />
                ))}
              </div>
              <div className="flex justify-between font-mono-num text-[10px] text-neutral-500">
                <span>
                  {isEngineRunning
                    ? liveTelemetry.rpm > 0
                      ? 'ENGINE ON'
                      : 'KEY ON · LIVE'
                    : otgConnected
                    ? 'OTG CONNECTED'
                    : 'OTG DISCONNECTED'}
                </span>
                <span>POWERBAND</span>
                <span className={isEngineRunning ? 'text-red-400' : 'text-neutral-600'}>
                  SHIFT ({rpmPct}%)
                </span>
              </div>
            </div>

            {/* 3 Engine Metrics — displayed ONLY when OTG connected AND engine started */}
            <div className="grid grid-cols-3 gap-2.5">
              <div
                className={`relative overflow-hidden rounded-lg border px-3 py-2.5 bwj-afr-transition ${
                  afrVisual.isOptimal ? 'bwj-afr-gradient-flow' : ''
                }`}
                style={{
                  borderColor: afrVisual.borderColor,
                  backgroundColor: 'rgba(4, 9, 6, 0.85)',
                  backgroundImage: isEngineRunning ? afrVisual.surfaceGradient : undefined,
                  boxShadow: afrVisual.isOptimal
                    ? '0 0 18px rgba(16, 185, 129, 0.2), inset 0 0 14px rgba(16, 185, 129, 0.1)'
                    : 'none',
                }}
              >
                {afrVisual.isOptimal && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bwj-afr-optimal-aura"
                    style={{ background: afrVisual.auraGradient }}
                  />
                )}
                <div className="relative z-10 flex items-center justify-between gap-1 text-[11px] text-neutral-400">
                  <span>O2 พื้นฐาน ({fuelUnit})</span>
                  {isEngineRunning && (
                    <span
                      className={`inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold bwj-afr-transition ${
                        isLeanUnderLoad ? 'text-rose-300' : afrVisual.textColorClass
                      }`}
                    >
                      {afrVisual.isOptimal && !isLeanUnderLoad && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                        />
                      )}
                      <span>{isLeanUnderLoad ? 'บางมีโหลด' : afrVisual.label}</span>
                    </span>
                  )}
                </div>
                <p
                  className={`relative z-10 mt-0.5 font-mono-num text-base font-bold bwj-afr-transition ${
                    !isEngineRunning
                      ? 'text-neutral-500'
                      : isLeanUnderLoad
                      ? 'text-rose-300'
                      : afrVisual.textColorClass
                  }`}
                >
                  {isEngineRunning
                    ? typeof liveTelemetry.o2Voltage === 'number' && liveTelemetry.o2Voltage > 0
                      ? `${liveTelemetry.o2Voltage.toFixed(2)}V · ${formatFuelValue(displayAfr, fuelUnit)}`
                      : formatFuelValue(displayAfr, fuelUnit)
                    : '--'}
                </p>
                <div
                  className="relative z-10 mt-1.5 h-1.5 w-full rounded-full border border-white/10 bwj-afr-transition"
                  style={{ backgroundImage: afrVisual.spectrumGradient }}
                >
                  <div
                    aria-hidden="true"
                    className={`absolute inset-y-0 rounded-sm bg-emerald-200/30 bwj-afr-transition ${
                      afrVisual.zone === 'OPTIMAL_POWER' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
                    }`}
                    style={{
                      left: `${afrVisual.powerZoneRangePct.left}%`,
                      width: `${afrVisual.powerZoneRangePct.width}%`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className={`absolute inset-y-0 rounded-sm bg-teal-200/30 bwj-afr-transition ${
                      afrVisual.zone === 'OPTIMAL_STOICH' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
                    }`}
                    style={{
                      left: `${afrVisual.stoichZoneRangePct.left}%`,
                      width: `${afrVisual.stoichZoneRangePct.width}%`,
                    }}
                  />
                  {isEngineRunning && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-2.5 w-1 rounded-sm bg-white border border-[#040906] transition-[left] duration-300 ease-out"
                      style={{
                        left: `${afrVisual.markerPct}%`,
                        boxShadow: afrVisual.markerGlowShadow,
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/85 px-3 py-2.5">
                <p className="text-[11px] text-neutral-400">ความร้อนน้ำ</p>
                <p
                  className={`mt-0.5 font-mono-num text-base font-bold ${
                    !isEngineRunning
                      ? 'text-neutral-500'
                      : isHotEct
                      ? 'text-red-400'
                      : 'text-white'
                  }`}
                >
                  {isEngineRunning ? `${liveTelemetry.ectC.toFixed(0)}°C` : '--'}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-500/20 bg-[#040906]/85 px-3 py-2.5">
                <p className="text-[11px] text-neutral-400">คันเร่ง (TPS)</p>
                <p
                  className={`mt-0.5 font-mono-num text-base font-bold ${
                    isEngineRunning ? 'text-amber-300' : 'text-neutral-500'
                  }`}
                >
                  {isEngineRunning ? `${liveTelemetry.tpsPct}%` : '--'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-neutral-400">
            โหมด GPS จริง: กด &quot;เริ่มจับระยะ&quot; ก่อนออกตัว (ข้อมูลเครื่องยนต์และ AFR จะแสดงทันทีเมื่อเสียบสาย OTG เข้ากล่อง ECU)
          </p>

          <div className="flex items-center gap-3 shrink-0">
            {!isRecording ? (
              <button
                type="button"
                onClick={onStartTracking}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-7 py-3.5 text-base font-bold text-[#04110A] hover:bg-emerald-400 transition-colors whitespace-nowrap min-h-[52px]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>เริ่มจับระยะ (จับดาวเทียม)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onPauseTracking}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-7 py-3.5 text-base font-bold text-[#0A0B0E] hover:bg-amber-400 transition-colors whitespace-nowrap min-h-[52px]"
              >
                <Pause className="h-5 w-5 fill-current" />
                <span>หยุด &amp; บันทึก (พัก GPS)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
