import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  GripVertical,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  DashboardDisplayMode,
  SENSOR_CHART_META,
  SensorChartConfig,
  SensorChartId,
} from '../lib/dashboardLayout';
import { FuelMixUnit, LiveTelemetrySample } from '../types/remap';
import { LiveSensorRechartsGraph } from './LiveSensorRechartsGraph';
import { resolveCalibratedAfr } from '../lib/scooterAfHelper';
import { resolveAfrGaugeVisual } from '../lib/afrGaugeVisuals';

interface DashboardSensorChartsWidgetProps {
  charts: SensorChartConfig[];
  displayMode: DashboardDisplayMode;
  isEditing: boolean;
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  isConnected: boolean;
  onReorderCharts: (fromIndex: number, toIndex: number) => void;
  onMoveChart: (index: number, delta: number) => void;
  onToggleChartVisibility: (id: SensorChartId) => void;
  onToggleChartSpan: (id: SensorChartId) => void;
}

interface MiniPoint {
  idx: number;
  timeLabel: string;
  value: number;
}

function extractSensorValue(
  sample: LiveTelemetrySample,
  id: Exclude<SensorChartId, 'rpm_afr'>,
  fuelUnit: FuelMixUnit
): number {
  switch (id) {
    case 'rpm':
      return Math.round(sample.rpm);
    case 'afr':
      return fuelUnit === 'LAMBDA'
        ? Number((sample.afr / 14.7).toFixed(3))
        : Number(sample.afr.toFixed(2));
    case 'tps':
      return Math.round(sample.tpsPct);
    case 'ect':
      return Math.round(sample.ectC);
    case 'ign':
      return Number(sample.ignAdvanceDeg.toFixed(1));
    case 'inj':
      return Number(sample.injectorMs.toFixed(2));
    case 'battery':
      return Number(sample.batteryV.toFixed(2));
    case 'map':
      return Math.round(sample.mapKpa);
  }
}

function formatSensorDisplay(
  value: number,
  id: Exclude<SensorChartId, 'rpm_afr'>,
  fuelUnit: FuelMixUnit
): string {
  switch (id) {
    case 'rpm':
      return `${Math.round(value).toLocaleString()} rpm`;
    case 'afr':
      return fuelUnit === 'LAMBDA' ? `${value.toFixed(2)} λ` : `${value.toFixed(1)} AFR`;
    case 'tps':
      return `${Math.round(value)}%`;
    case 'ect':
      return `${Math.round(value)} °C`;
    case 'ign':
      return `${value.toFixed(1)}°`;
    case 'inj':
      return `${value.toFixed(2)} ms`;
    case 'battery':
      return `${value.toFixed(1)} V`;
    case 'map':
      return `${Math.round(value)} kPa`;
  }
}

function getSensorDomain(
  id: Exclude<SensorChartId, 'rpm_afr'>,
  fuelUnit: FuelMixUnit,
  revLimitRpm: number
): [number | 'auto', number | 'auto'] {
  switch (id) {
    case 'rpm':
      return [0, Math.max(revLimitRpm || 9500, 9000)];
    case 'afr':
      return fuelUnit === 'LAMBDA' ? [0.7, 1.2] : [10.5, 17.5];
    case 'tps':
      return [0, 100];
    case 'ect':
      return [20, 125];
    case 'ign':
      return [0, 50];
    case 'inj':
      return [0, 16];
    case 'battery':
      return [10, 15.5];
    case 'map':
      return [0, 120];
  }
}

interface SingleSensorChartCardProps {
  id: Exclude<SensorChartId, 'rpm_afr'>;
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
  isConnected: boolean;
  chartHeightClass: string;
}

const SingleSensorChartCard: React.FC<SingleSensorChartCardProps> = ({
  id,
  live,
  history,
  fuelUnit,
  revLimitRpm,
  isConnected,
  chartHeightClass,
}) => {
  const meta = SENSOR_CHART_META[id];
  const data = useMemo<MiniPoint[]>(() => {
    return history.map((sample, idx) => ({
      idx,
      timeLabel: new Date(sample.timestamp).toLocaleTimeString('th-TH', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      value: extractSensorValue(sample, id, fuelUnit),
    }));
  }, [history, id, fuelUnit]);

  const stats = useMemo(() => {
    if (data.length === 0) return null;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const p of data) {
      if (p.value < min) min = p.value;
      if (p.value > max) max = p.value;
    }
    return { min, max };
  }, [data]);

  const isAfrCard = id === 'afr';
  const hasLiveAfrReading =
    live.timestamp > 0 &&
    (live.rpm > 0 || live.batteryV > 0 || live.ectC > 0 || live.tpsPct > 0 || live.afr > 0);
  const calibratedAfr = isAfrCard
    ? resolveCalibratedAfr(live, 'NARROWBAND_STOCK') || live.afr
    : live.afr;
  const afrVisual = isAfrCard
    ? resolveAfrGaugeVisual(calibratedAfr, hasLiveAfrReading, fuelUnit)
    : null;
  const liveVal = isAfrCard
    ? fuelUnit === 'LAMBDA'
      ? Number((calibratedAfr / 14.7).toFixed(3))
      : Number(calibratedAfr.toFixed(2))
    : extractSensorValue(live, id, fuelUnit);
  const domain = getSensorDomain(id, fuelUnit, revLimitRpm);
  const gradientId = `bwjDashSensor_${id}`;
  const chartAccentColor =
    afrVisual && hasLiveAfrReading ? afrVisual.accentHex : meta.color;

  return (
    <div
      className={`carbon-card relative overflow-hidden rounded-xl border p-4 flex flex-col gap-3 h-full bwj-afr-transition ${
        afrVisual ? (afrVisual.isOptimal ? 'bwj-afr-gradient-flow' : '') : 'border-emerald-500/20'
      }`}
      style={
        afrVisual
          ? {
              borderColor: afrVisual.borderColor,
              backgroundImage: hasLiveAfrReading ? afrVisual.surfaceGradient : undefined,
              boxShadow: afrVisual.isOptimal
                ? '0 0 22px rgba(16, 185, 129, 0.2), inset 0 0 16px rgba(16, 185, 129, 0.09)'
                : 'none',
            }
          : undefined
      }
    >
      {afrVisual && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bwj-afr-transition ${
            afrVisual.isOptimal ? 'bwj-afr-optimal-aura opacity-100' : 'opacity-15'
          }`}
          style={{ background: afrVisual.auraGradient }}
        />
      )}

      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
            <span>{meta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{meta.shortLabel}</span>
            {afrVisual && hasLiveAfrReading && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-mono-num font-semibold bwj-afr-transition ${afrVisual.textColorClass}`}
                >
                  {afrVisual.isOptimal && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-emerald-300 bwj-afr-dot-pulse"
                    />
                  )}
                  <span>{afrVisual.label}</span>
                </span>
              </>
            )}
          </div>
          <div
            className={`mt-1 font-mono-num text-xl font-bold tabular-nums bwj-afr-transition ${
              afrVisual && hasLiveAfrReading ? afrVisual.textColorClass : 'text-white'
            }`}
          >
            {afrVisual && !hasLiveAfrReading
              ? fuelUnit === 'LAMBDA'
                ? '-- λ'
                : '-- AFR'
              : formatSensorDisplay(liveVal, id, fuelUnit)}
          </div>
        </div>
        {stats && (
          <div className="text-right font-mono-num text-[11px] text-neutral-400 shrink-0 tabular-nums">
            <div>สูงสุด {formatSensorDisplay(stats.max, id, fuelUnit)}</div>
            <div>ต่ำสุด {formatSensorDisplay(stats.min, id, fuelUnit)}</div>
          </div>
        )}
      </div>

      {afrVisual && (
        <div className="relative z-10 space-y-1">
          <div
            className="relative h-2 w-full rounded-full border border-white/15 bwj-afr-transition"
            style={{ backgroundImage: afrVisual.spectrumGradient }}
          >
            <div
              aria-hidden="true"
              className={`absolute inset-y-0 rounded-sm border border-emerald-200/75 bg-emerald-300/25 bwj-afr-transition ${
                afrVisual.zone === 'OPTIMAL_POWER' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
              }`}
              style={{
                left: `${afrVisual.powerZoneRangePct.left}%`,
                width: `${afrVisual.powerZoneRangePct.width}%`,
              }}
            />
            <div
              aria-hidden="true"
              className={`absolute inset-y-0 rounded-sm border border-teal-200/75 bg-teal-300/25 bwj-afr-transition ${
                afrVisual.zone === 'OPTIMAL_STOICH' ? 'bwj-afr-zone-band-pulse' : 'opacity-45'
              }`}
              style={{
                left: `${afrVisual.stoichZoneRangePct.left}%`,
                width: `${afrVisual.stoichZoneRangePct.width}%`,
              }}
            />
            {hasLiveAfrReading && (
              <>
                {afrVisual.isOptimal && (
                  <div
                    aria-hidden="true"
                    className="absolute top-1/2 h-4 w-4 rounded-full bg-emerald-300/50 blur-[3px] bwj-afr-marker-pulse pointer-events-none"
                    style={{ left: `${afrVisual.markerPct}%` }}
                  />
                )}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-1.5 rounded-sm bg-white border border-[#040906] transition-[left] duration-300 ease-out"
                  style={{
                    left: `${afrVisual.markerPct}%`,
                    boxShadow: afrVisual.markerGlowShadow,
                  }}
                />
              </>
            )}
          </div>
          <div className="flex items-center justify-between font-mono-num text-[10px] text-neutral-400">
            <span className="text-cyan-300">{afrVisual.scaleMinLabel}</span>
            <span className="hidden sm:inline text-neutral-400">{afrVisual.targetHint}</span>
            <span className="text-rose-300">{afrVisual.scaleMaxLabel}</span>
          </div>
        </div>
      )}

      <div
        className={`relative z-10 w-full ${chartHeightClass} rounded-lg bg-[#040906]/90 border border-emerald-500/15 pt-2 pr-2 pb-1 pl-0`}
      >
        {data.length === 0 ? (
          <div className="flex h-full w-full items-center justify-center px-3 text-center">
            <p className="text-xs text-neutral-500">
              {isConnected
                ? `กำลังรอข้อมูล ${meta.shortLabel} จากกล่อง ECU...`
                : `เชื่อมต่อ OTG / BLE / Wi-Fi เพื่อแสดงกราฟ ${meta.shortLabel}`}
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={chartAccentColor} stopOpacity={0.34} />
                  <stop offset="100%" stopColor={chartAccentColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#122B1E" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="idx"
                tickFormatter={(val: number) => data[val]?.timeLabel ?? ''}
                tick={{ fill: '#6B7280', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#1B3B2B' }}
                tickLine={false}
                minTickGap={34}
              />
              <YAxis
                domain={domain}
                tick={{ fill: chartAccentColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                width={38}
              />
              <Tooltip
                cursor={{ stroke: '#374151', strokeDasharray: '4 4' }}
                contentStyle={{
                  backgroundColor: '#050C08',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#fff',
                }}
                labelFormatter={(val) => {
                  const pt = data[Number(val)];
                  return pt ? `เวลา ${pt.timeLabel}` : '';
                }}
                formatter={(val) => [
                  formatSensorDisplay(Number(val ?? 0), id, fuelUnit),
                  meta.shortLabel,
                ]}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={chartAccentColor}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
                dot={data.length <= 2 ? { r: 2.5, fill: chartAccentColor } : false}
                activeDot={{ r: 3.5, fill: chartAccentColor, stroke: '#050C08', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

export const DashboardSensorChartsWidget: React.FC<DashboardSensorChartsWidgetProps> = ({
  charts,
  displayMode,
  isEditing,
  live,
  history,
  fuelUnit,
  revLimitRpm,
  isConnected,
  onReorderCharts,
  onMoveChart,
  onToggleChartVisibility,
  onToggleChartSpan,
}) => {
  const [draggingId, setDraggingId] = useState<SensorChartId | null>(null);
  const [dragOverId, setDragOverId] = useState<SensorChartId | null>(null);

  const visibleCharts = charts.filter((c) => c.visible);
  const chartHeightClass =
    displayMode === 'compact' ? 'h-32' : displayMode === 'wide' ? 'h-56' : 'h-44';

  const handleDrop = (targetId: SensorChartId) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const fromIndex = charts.findIndex((c) => c.id === draggingId);
    const toIndex = charts.findIndex((c) => c.id === targetId);
    if (fromIndex !== -1 && toIndex !== -1) {
      onReorderCharts(fromIndex, toIndex);
    }
    setDraggingId(null);
    setDragOverId(null);
  };

  return (
    <section aria-label="กราฟเซ็นเซอร์สด" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white">
            กราฟเซ็นเซอร์สด
          </h2>
          <p className="text-xs text-neutral-400">
            แสดง {visibleCharts.length} กราฟ · บันทึกย้อนหลัง {history.length}/50 จุด
            {isEditing ? ' · ลากหรือกดปุ่มขึ้น-ลงเพื่อจัดเรียงกราฟแต่ละตัว' : ''}
          </p>
        </div>
      </div>

      {visibleCharts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-500/30 bg-black/30 p-6 text-center text-xs text-neutral-400">
          ซ่อนกราฟเซ็นเซอร์ไว้ทั้งหมดแล้ว — เปิดจากปุ่ม “จัดเรียงหน้าแดชบอร์ด” เพื่อแสดงกราฟกลับมา
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {visibleCharts.map((chart) => {
            const fullIndex = charts.findIndex((c) => c.id === chart.id);
            const meta = SENSOR_CHART_META[chart.id];
            const isFull = chart.span === 'full' || displayMode === 'wide';
            const isDragTarget = dragOverId === chart.id && draggingId !== chart.id;

            return (
              <div
                key={chart.id}
                draggable={isEditing}
                onDragStart={(e) => {
                  if (!isEditing) return;
                  e.stopPropagation();
                  setDraggingId(chart.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', `chart:${chart.id}`);
                }}
                onDragOver={(e) => {
                  if (!isEditing || !draggingId || draggingId === chart.id) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverId(chart.id);
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (dragOverId === chart.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  if (!isEditing) return;
                  e.preventDefault();
                  e.stopPropagation();
                  handleDrop(chart.id);
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                className={`relative rounded-xl transition-all ${
                  isFull ? 'lg:col-span-2' : 'lg:col-span-1'
                } ${
                  isEditing
                    ? isDragTarget
                      ? 'ring-2 ring-cyan-400 bg-cyan-500/5'
                      : draggingId === chart.id
                      ? 'opacity-50'
                      : 'ring-1 ring-dashed ring-emerald-500/40'
                    : ''
                }`}
              >
                {isEditing && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-emerald-500/20 bg-[#05120c]/95 rounded-t-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-200 cursor-grab active:cursor-grabbing min-w-0">
                      <GripVertical className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onMoveChart(fullIndex, -1)}
                        disabled={fullIndex <= 0}
                        title="เลื่อนขึ้น"
                        aria-label={`เลื่อนกราฟ ${meta.label} ขึ้น`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-200 hover:border-emerald-400/50 hover:text-emerald-200 disabled:opacity-30 transition-colors"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveChart(fullIndex, 1)}
                        disabled={fullIndex >= charts.length - 1}
                        title="เลื่อนลง"
                        aria-label={`เลื่อนกราฟ ${meta.label} ลง`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-200 hover:border-emerald-400/50 hover:text-emerald-200 disabled:opacity-30 transition-colors"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleChartSpan(chart.id)}
                        title={chart.span === 'full' ? 'ปรับเป็นครึ่งแถว' : 'ขยายเต็มแถว'}
                        aria-label={`สลับความกว้างกราฟ ${meta.label}`}
                        className="inline-flex h-8 px-2 items-center gap-1 rounded-lg border border-white/10 bg-white/5 text-[11px] font-medium text-neutral-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors"
                      >
                        {chart.span === 'full' ? (
                          <>
                            <Minimize2 className="h-3 w-3 shrink-0" />
                            <span>ครึ่งแถว</span>
                          </>
                        ) : (
                          <>
                            <Maximize2 className="h-3 w-3 shrink-0" />
                            <span>เต็มแถว</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleChartVisibility(chart.id)}
                        title="ซ่อนกราฟนี้"
                        aria-label={`ซ่อนกราฟ ${meta.label}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-300 hover:border-red-400/50 hover:text-red-300 transition-colors"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {chart.id === 'rpm_afr' ? (
                  <LiveSensorRechartsGraph
                    live={live}
                    history={history}
                    fuelUnit={fuelUnit}
                    revLimitRpm={revLimitRpm}
                  />
                ) : (
                  <SingleSensorChartCard
                    id={chart.id}
                    live={live}
                    history={history}
                    fuelUnit={fuelUnit}
                    revLimitRpm={revLimitRpm}
                    isConnected={isConnected}
                    chartHeightClass={chartHeightClass}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
