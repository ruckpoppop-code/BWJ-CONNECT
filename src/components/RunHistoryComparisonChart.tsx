import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pause, Play, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { BwjSatelliteRun } from '../types/remap';
import { formatDistance, formatDuration } from '../utils/storage';

type ChartMetricMode = 'BOTH' | 'SPEED' | 'RPM';
type ChartScopeMode = 'ALL' | 'MODEL';

interface RunHistoryComparisonChartProps {
  runs: BwjSatelliteRun[];
  activeEcuCode: string;
  activeBikeName: string;
  hasActiveVehicle?: boolean;
  isRecording: boolean;
  activeRunElapsedMs: number;
  activeRunSpeedKmh: number;
  activeRunTopSpeedKmh: number;
  onStartTracking: () => void;
  onPauseTracking: () => void;
  onDeleteRun: (id: string) => void;
  onClearAllRuns?: () => void;
}

interface ComparisonPoint {
  id: string;
  runLabel: string;
  shortTime: string;
  fullDateTime: string;
  ecuCode: string;
  ecuShort: string;
  topSpeedKmh: number;
  avgSpeedKmh: number;
  maxRpm: number;
  distanceMeters: number;
  durationMillis: number;
  avgAfr: number | null;
  speedDelta: number | null;
  rpmDelta: number | null;
  isLatest: boolean;
  isBestSpeed: boolean;
  isBestRpm: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ComparisonPoint }>;
}

function shortEcuLabel(code: string): string {
  const parts = code.split('-');
  return parts.length >= 2 ? parts.slice(-2).join('-') : code;
}

function formatRunDateTime(ms: number): { shortTime: string; fullDateTime: string } {
  const d = new Date(ms);
  const shortTime = d.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const fullDateTime = d.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: false,
  });
  return { shortTime, fullDateTime };
}

function formatDeltaText(delta: number | null, unit: string, decimals = 1): string {
  if (delta === null || !Number.isFinite(delta)) return 'รอบแรกในชุดนี้';
  if (Math.abs(delta) < 0.05) return `คงที่ (0 ${unit})`;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(decimals)} ${unit}`;
}

const RunHistoryTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-[#050C08]/95 px-3.5 py-3 shadow-2xl backdrop-blur-sm text-xs min-w-[230px]">
      <div className="flex items-center justify-between gap-4 border-b border-emerald-500/20 pb-2 mb-2">
        <span className="font-semibold text-white">
          {pt.runLabel}
          {pt.isLatest ? ' (ล่าสุด)' : ''}
        </span>
        <span className="font-mono-num text-[11px] text-neutral-400">{pt.shortTime}</span>
      </div>

      <div className="space-y-1.5 font-mono-num">
        <div className="flex items-center justify-between gap-4">
          <span className="text-cyan-400">Top Speed</span>
          <span className="font-bold text-white">
            {pt.topSpeedKmh.toFixed(1)} km/h
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-amber-300">Max RPM</span>
          <span className="font-bold text-amber-200">
            {pt.maxRpm > 0 ? `${pt.maxRpm.toLocaleString()} rpm` : 'ไม่มีข้อมูล OTG'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-neutral-400">ระยะทาง / เวลา</span>
          <span className="text-neutral-200">
            {formatDistance(pt.distanceMeters)} · {formatDuration(pt.durationMillis)}
          </span>
        </div>
        {pt.avgAfr !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-emerald-400">AFR เฉลี่ย</span>
            <span className="text-emerald-300">{pt.avgAfr.toFixed(2)} AFR</span>
          </div>
        )}
        <div className="border-t border-[#252A34] pt-1.5 mt-1.5 text-[11px] text-neutral-400 flex items-center justify-between gap-3">
          <span>{pt.ecuShort}</span>
          <span
            className={
              pt.speedDelta === null
                ? 'text-neutral-400'
                : pt.speedDelta >= 0
                ? 'text-emerald-300'
                : 'text-red-300'
            }
          >
            {formatDeltaText(pt.speedDelta, 'km/h', 1)}
          </span>
        </div>
      </div>
    </div>
  );
};

export const RunHistoryComparisonChart: React.FC<RunHistoryComparisonChartProps> = ({
  runs,
  activeEcuCode,
  activeBikeName,
  hasActiveVehicle = false,
  isRecording,
  activeRunElapsedMs,
  activeRunSpeedKmh,
  activeRunTopSpeedKmh,
  onStartTracking,
  onPauseTracking,
  onDeleteRun,
  onClearAllRuns,
}) => {
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('BOTH');
  const [scopeMode, setScopeMode] = useState<ChartScopeMode>('ALL');

  const scopedRuns = useMemo(() => {
    const filtered =
      scopeMode === 'MODEL'
        ? runs.filter((r) => r.ecuCode === activeEcuCode)
        : runs;
    return [...filtered]
      .sort((a, b) => b.startedAtMillis - a.startedAtMillis)
      .slice(0, 5)
      .reverse(); // Chronological left -> right so progression reads naturally
  }, [runs, scopeMode, activeEcuCode]);

  const chartPoints = useMemo<ComparisonPoint[]>(() => {
    if (scopedRuns.length === 0) return [];
    const bestSpeed = Math.max(...scopedRuns.map((r) => r.topSpeedKmh));
    const bestRpm = Math.max(...scopedRuns.map((r) => r.maxRpm));

    return scopedRuns.map((run, idx) => {
      const prev = idx > 0 ? scopedRuns[idx - 1] : null;
      const { shortTime, fullDateTime } = formatRunDateTime(run.startedAtMillis);
      const speedDelta = prev ? Number((run.topSpeedKmh - prev.topSpeedKmh).toFixed(1)) : null;
      const rpmDelta = prev ? Math.round(run.maxRpm - prev.maxRpm) : null;
      const isLatest = idx === scopedRuns.length - 1;

      return {
        id: run.id,
        runLabel: isLatest ? `รอบ ${idx + 1} · ล่าสุด` : `รอบ ${idx + 1}`,
        shortTime,
        fullDateTime,
        ecuCode: run.ecuCode,
        ecuShort: shortEcuLabel(run.ecuCode),
        topSpeedKmh: Number(run.topSpeedKmh.toFixed(1)),
        avgSpeedKmh: Number(run.avgSpeedKmh.toFixed(1)),
        maxRpm: Math.round(run.maxRpm),
        distanceMeters: run.distanceMeters,
        durationMillis: run.durationMillis,
        avgAfr: run.avgAfr,
        speedDelta,
        rpmDelta,
        isLatest,
        isBestSpeed: run.topSpeedKmh > 0 && run.topSpeedKmh === bestSpeed,
        isBestRpm: run.maxRpm > 0 && run.maxRpm === bestRpm,
      };
    });
  }, [scopedRuns]);

  const summary = useMemo(() => {
    if (chartPoints.length === 0) {
      return {
        peakSpeed: 0,
        peakRpm: 0,
        latestSpeed: 0,
        latestRpm: 0,
        speedDelta: null as number | null,
        rpmDelta: null as number | null,
        speedAxisMax: 160,
        rpmAxisMax: 12000,
      };
    }
    const peakSpeed = Math.max(...chartPoints.map((p) => p.topSpeedKmh));
    const peakRpm = Math.max(...chartPoints.map((p) => p.maxRpm));
    const latest = chartPoints[chartPoints.length - 1];
    const previous = chartPoints.length > 1 ? chartPoints[chartPoints.length - 2] : null;

    return {
      peakSpeed,
      peakRpm,
      latestSpeed: latest.topSpeedKmh,
      latestRpm: latest.maxRpm,
      speedDelta: previous
        ? Number((latest.topSpeedKmh - previous.topSpeedKmh).toFixed(1))
        : null,
      rpmDelta: previous ? Math.round(latest.maxRpm - previous.maxRpm) : null,
      speedAxisMax: Math.max(120, Math.ceil((peakSpeed + 18) / 20) * 20),
      rpmAxisMax: Math.max(10000, Math.ceil((peakRpm + 1200) / 2000) * 2000),
    };
  }, [chartPoints]);

  return (
    <section
      aria-label="กราฟเปรียบเทียบผลการอัดล่าสุด 5 รายการ"
      className="rounded-2xl border border-emerald-500/25 carbon-panel p-4 sm:p-6 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-emerald-400 font-medium">
            หัวข้อที่ 4 · กราฟผลการวิ่ง &amp; สถิติการจูน ({chartPoints.length}/5 รอบ)
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white">
            กราฟเปรียบเทียบ Top Speed &amp; Max RPM
          </h2>
          <p className="text-xs text-neutral-400">
            {chartPoints.length === 0
              ? 'กราฟว่างเปล่า — ข้อมูลจะเริ่มบันทึกและพล็อตอัตโนมัติเมื่อลูกค้าใช้งานจับรอบจริง'
              : scopeMode === 'MODEL' && hasActiveVehicle
              ? `แสดงเฉพาะไฟล์/กล่องที่คอนเน็ค: ${activeBikeName}`
              : 'เรียงตามเวลาจากซ้ายไปขวา เพื่อเปรียบเทียบพัฒนาการก่อนและหลังปรับจูน'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scope Segmented Toggle */}
          <div
            role="group"
            aria-label="กรองรุ่นรถในกราฟ"
            className="flex items-center rounded-lg border border-emerald-500/20 bg-[#040906]/90 p-1 text-xs"
          >
            <button
              type="button"
              onClick={() => setScopeMode('ALL')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                scopeMode === 'ALL'
                  ? 'bg-emerald-500/25 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              ทุกรุ่น
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('MODEL')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                scopeMode === 'MODEL'
                  ? 'bg-emerald-500/25 text-emerald-300'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              รุ่นนี้ ({shortEcuLabel(activeEcuCode)})
            </button>
          </div>

          {/* Metric Segmented Toggle */}
          <div
            role="group"
            aria-label="เลือกค่าที่แสดงบนกราฟ"
            className="flex items-center rounded-lg border border-emerald-500/20 bg-[#040906]/90 p-1 text-xs"
          >
            {(
              [
                { id: 'BOTH', label: 'เปรียบเทียบคู่' },
                { id: 'SPEED', label: 'Top Speed' },
                { id: 'RPM', label: 'Max RPM' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetricMode(opt.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  metricMode === opt.id
                    ? 'bg-emerald-500 text-[#04110A] font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Live GPS Run Action */}
          {!isRecording ? (
            <button
              type="button"
              onClick={onStartTracking}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>จับรอบ GPS ใหม่</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPauseTracking}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-[#0A0B0E] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Pause className="h-3.5 w-3.5 fill-current" />
              <span className="font-mono-num">
                หยุด &amp; บันทึก ({formatDuration(activeRunElapsedMs)})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Live GPS Strip while recording */}
      {isRecording && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-amber-200">
            กำลังบันทึกผลการวิ่ง GPS รอบใหม่ — เมื่อวิ่งเสร็จกด &ldquo;หยุด &amp; บันทึก&rdquo; กราฟจะอัปเดตทันที
          </span>
          <span className="font-mono-num text-amber-300 font-semibold">
            ความเร็วขณะนี้ {activeRunSpeedKmh.toFixed(1)} km/h · สูงสุด {activeRunTopSpeedKmh.toFixed(1)} km/h
          </span>
        </div>
      )}

      {/* 4-Column Summary Strip (Single Elevation Hairline Dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 px-4 py-3">
          <span className="text-xs text-neutral-400 block">Top Speed รอบล่าสุด</span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono-num text-xl font-bold text-emerald-300">
              {chartPoints.length > 0 ? `${summary.latestSpeed.toFixed(1)} km/h` : '--'}
            </span>
            {summary.speedDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-mono-num text-xs font-semibold ${
                  summary.speedDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {summary.speedDelta >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {summary.speedDelta > 0 ? '+' : ''}
                {summary.speedDelta.toFixed(1)}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 px-4 py-3">
          <span className="text-xs text-neutral-400 block">Max RPM รอบล่าสุด</span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono-num text-xl font-bold text-amber-300">
              {chartPoints.length > 0 && summary.latestRpm > 0
                ? `${summary.latestRpm.toLocaleString()} rpm`
                : '--'}
            </span>
            {summary.rpmDelta !== null && summary.latestRpm > 0 && (
              <span
                className={`inline-flex items-center gap-0.5 font-mono-num text-xs font-semibold ${
                  summary.rpmDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {summary.rpmDelta >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {summary.rpmDelta > 0 ? '+' : ''}
                {summary.rpmDelta.toLocaleString()}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 px-4 py-3">
          <span className="text-xs text-neutral-400 block">สถิติ Top Speed สูงสุด (ใน 5 รอบ)</span>
          <p className="mt-1 font-mono-num text-xl font-bold text-white">
            {chartPoints.length > 0 ? `${summary.peakSpeed.toFixed(1)} km/h` : '--'}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-[#040906]/85 px-4 py-3">
          <span className="text-xs text-neutral-400 block">สถิติ Max RPM สูงสุด (ใน 5 รอบ)</span>
          <p className="mt-1 font-mono-num text-xl font-bold text-white">
            {chartPoints.length > 0 && summary.peakRpm > 0
              ? `${summary.peakRpm.toLocaleString()} rpm`
              : '--'}
          </p>
        </div>
      </div>

      {/* Always-Graph Area (Empty Grid when no customer runs yet, Plotted Graph when runs exist) */}
      <div className="space-y-4">
        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
          <div className="flex flex-wrap items-center gap-5">
            {(metricMode === 'BOTH' || metricMode === 'SPEED') && (
              <span className="inline-flex items-center gap-2 text-cyan-300">
                <span className="h-2.5 w-4 rounded-sm bg-cyan-400 inline-block" />
                <span>Top Speed (km/h)</span>
              </span>
            )}
            {(metricMode === 'BOTH' || metricMode === 'RPM') && (
              <span className="inline-flex items-center gap-2 text-amber-300">
                <span className="h-0.5 w-4 bg-amber-400 inline-block" />
                <span>Max RPM (รอบ/นาที)</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-[11px] text-neutral-500">
              เก่าสุด (ซ้าย) → ล่าสุด (ขวา)
            </span>
            {runs.length > 0 && onClearAllRuns && (
              <button
                type="button"
                onClick={onClearAllRuns}
                className="text-[11px] text-neutral-400 hover:text-red-300 underline transition-colors"
              >
                ล้างประวัติ
              </button>
            )}
          </div>
        </div>

        {/* Recharts Dual-Metric Progression Chart */}
        <div className="relative h-64 sm:h-72 w-full rounded-xl border border-emerald-500/20 bg-[#040906]/90 pt-4 pr-2 pb-1 pl-1">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={
                (chartPoints.length > 0
                  ? chartPoints
                  : [
                      { runLabel: 'รอบ 1', topSpeedKmh: null, maxRpm: null },
                      { runLabel: 'รอบ 2', topSpeedKmh: null, maxRpm: null },
                      { runLabel: 'รอบ 3', topSpeedKmh: null, maxRpm: null },
                      { runLabel: 'รอบ 4', topSpeedKmh: null, maxRpm: null },
                      { runLabel: 'รอบ 5', topSpeedKmh: null, maxRpm: null },
                    ]) as Array<Record<string, unknown>>
              }
              margin={{ top: 18, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid stroke="#122B1E" strokeDasharray="3 3" vertical={false} />

              <XAxis
                dataKey="runLabel"
                tick={{ fill: '#9CA3AF', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#1B3B2B' }}
                tickLine={false}
              />

              {(metricMode === 'BOTH' || metricMode === 'SPEED') && (
                <YAxis
                  yAxisId="speed"
                  orientation="left"
                  domain={[0, summary.speedAxisMax]}
                  tickFormatter={(v: number) => `${v}`}
                  tick={{ fill: '#22D3EE', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#1B3B2B' }}
                  tickLine={false}
                  width={40}
                />
              )}

              {(metricMode === 'BOTH' || metricMode === 'RPM') && (
                <YAxis
                  yAxisId="rpm"
                  orientation={metricMode === 'RPM' ? 'left' : 'right'}
                  domain={[0, summary.rpmAxisMax]}
                  tickFormatter={(v: number) => `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`}
                  tick={{ fill: '#F59E0B', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#1B3B2B' }}
                  tickLine={false}
                  width={42}
                />
              )}

              {chartPoints.length > 0 && (
                <Tooltip
                  cursor={{ fill: 'rgba(16,185,129,0.06)' }}
                  content={<RunHistoryTooltip />}
                />
              )}

              {chartPoints.length > 0 && (metricMode === 'BOTH' || metricMode === 'SPEED') && (
                <Bar
                  yAxisId="speed"
                  dataKey="topSpeedKmh"
                  name="Top Speed (km/h)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  isAnimationActive={false}
                >
                  {chartPoints.map((pt) => (
                    <Cell
                      key={pt.id}
                      fill={
                        pt.isLatest
                          ? '#22D3EE'
                          : pt.isBestSpeed
                          ? '#10B981'
                          : '#0E7490'
                      }
                    />
                  ))}
                  <LabelList
                    dataKey="topSpeedKmh"
                    position="top"
                    formatter={(val: unknown) =>
                      typeof val === 'number' ? val.toFixed(1) : String(val ?? '')
                    }
                    style={{
                      fill: '#CFFAFE',
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                </Bar>
              )}

              {chartPoints.length > 0 && metricMode === 'RPM' && (
                <Bar
                  yAxisId="rpm"
                  dataKey="maxRpm"
                  name="Max RPM"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  isAnimationActive={false}
                >
                  {chartPoints.map((pt) => (
                    <Cell
                      key={pt.id}
                      fill={pt.isLatest ? '#F59E0B' : pt.isBestRpm ? '#FBBF24' : '#B45309'}
                    />
                  ))}
                  <LabelList
                    dataKey="maxRpm"
                    position="top"
                    formatter={(val: unknown) =>
                      typeof val === 'number' && val > 0 ? val.toLocaleString() : ''
                    }
                    style={{
                      fill: '#FDE68A',
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                </Bar>
              )}

              {chartPoints.length > 0 && metricMode === 'BOTH' && (
                <Line
                  yAxisId="rpm"
                  type="monotone"
                  dataKey="maxRpm"
                  name="Max RPM"
                  stroke="#F59E0B"
                  strokeWidth={3}
                  isAnimationActive={false}
                  dot={{ r: 5, fill: '#F59E0B', stroke: '#040906', strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: '#FBBF24', stroke: '#040906', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>

          {chartPoints.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center">
              <div className="pointer-events-auto rounded-xl border border-emerald-500/25 carbon-panel px-5 py-4 space-y-2.5 max-w-md">
                <p className="text-xs sm:text-sm font-semibold text-neutral-200">
                  กราฟยังว่างเปล่า — มีข้อมูลต่อเมื่อลูกค้าเริ่มใช้งาน
                </p>
                <p className="text-[11px] text-neutral-400">
                  {scopeMode === 'MODEL' && runs.length > 0
                    ? `ยังไม่มีข้อมูลสำหรับรุ่น ${activeBikeName} — กดเริ่มจับรอบใหม่หรือสลับดูทุกรุ่น`
                    : 'เมื่อลูกค้ากด "จับรอบ GPS ใหม่" หรือขับทดสอบพร้อมสาย OTG กราฟจะแสดงผลอัตโนมัติ'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  {!isRecording && (
                    <button
                      type="button"
                      onClick={onStartTracking}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-[#04110A] transition-colors"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>เริ่มจับรอบ GPS</span>
                    </button>
                  )}
                  {scopeMode === 'MODEL' && runs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScopeMode('ALL')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#040906]/90 hover:border-emerald-400/50 px-3.5 py-2 text-xs font-medium text-neutral-200 transition-colors"
                    >
                      <span>ดูประวัติทุกรุ่น ({Math.min(5, runs.length)} รอบ)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* High-Density 5-Run Breakdown Table (only when customer has runs) */}
        {chartPoints.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-emerald-500/20 bg-[#040906]/90">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-500/20 text-[11px] text-neutral-400">
                  <th className="py-2.5 px-3 font-medium">รอบ / เวลา</th>
                  <th className="py-2.5 px-3 font-medium">รหัสกล่อง</th>
                  <th className="py-2.5 px-3 font-medium text-right">Top Speed</th>
                  <th className="py-2.5 px-3 font-medium text-right">Max RPM</th>
                  <th className="py-2.5 px-3 font-medium text-right hidden sm:table-cell">ระยะ / เวลาวิ่ง</th>
                  <th className="py-2.5 px-3 font-medium text-right">เทียบก่อนหน้า</th>
                  <th className="py-2.5 px-2 w-9" aria-label="ลบรายการ" />
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-500/15 font-mono-num">
                {[...chartPoints].reverse().map((pt) => (
                  <tr
                    key={pt.id}
                    className={`transition-colors hover:bg-emerald-950/35 ${
                      pt.isLatest ? 'bg-emerald-950/25' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={pt.isLatest ? 'font-bold text-cyan-300' : 'text-white'}>
                        {pt.runLabel}
                      </span>
                      <span className="text-neutral-500 mx-1.5" aria-hidden="true">·</span>
                      <span className="text-[11px] text-neutral-400">{pt.shortTime}</span>
                    </td>
                    <td className="py-2.5 px-3 text-neutral-300 whitespace-nowrap">
                      {pt.ecuShort}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          pt.isBestSpeed ? 'text-emerald-400' : 'text-cyan-200'
                        }`}
                      >
                        {pt.topSpeedKmh.toFixed(1)} km/h
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          pt.isBestRpm ? 'text-amber-300' : 'text-neutral-200'
                        }`}
                      >
                        {pt.maxRpm > 0 ? `${pt.maxRpm.toLocaleString()} rpm` : '--'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-neutral-300 whitespace-nowrap hidden sm:table-cell">
                      {formatDistance(pt.distanceMeters)} · {formatDuration(pt.durationMillis)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {pt.speedDelta === null ? (
                        <span className="text-neutral-500">ฐานเริ่มต้น</span>
                      ) : (
                        <span
                          className={
                            pt.speedDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }
                        >
                          {pt.speedDelta > 0 ? '+' : ''}
                          {pt.speedDelta.toFixed(1)} km/h
                          {pt.rpmDelta !== null && pt.maxRpm > 0
                            ? ` / ${pt.rpmDelta > 0 ? '+' : ''}${pt.rpmDelta.toLocaleString()} rpm`
                            : ''}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRun(pt.id)}
                        title="ลบผลการอัดรอบนี้"
                        aria-label={`ลบผลการอัด ${pt.runLabel}`}
                        className="rounded-md p-1.5 text-neutral-500 hover:bg-red-500/15 hover:text-red-300 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
