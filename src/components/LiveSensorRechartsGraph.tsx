import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FuelMixUnit, LiveTelemetrySample } from '../types/remap';
import { formatFuelValue } from '../utils/storage';

interface LiveSensorRechartsGraphProps {
  live: LiveTelemetrySample;
  history: LiveTelemetrySample[];
  fuelUnit: FuelMixUnit;
  revLimitRpm: number;
}

interface ChartPoint {
  sampleIndex: number;
  timeLabel: string;
  rpm: number;
  afrRaw: number;
  fuelValue: number;
  tpsPct: number;
  ectC: number;
  ignAdvanceDeg: number;
  injectorMs: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartPoint }>;
  fuelUnit: FuelMixUnit;
}

const SensorChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload, fuelUnit }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-emerald-500/30 bg-[#050C08]/95 px-3 py-2.5 shadow-xl backdrop-blur-sm text-xs">
      <div className="flex items-center justify-between gap-4 border-b border-emerald-500/20 pb-1.5 mb-1.5">
        <span className="font-mono-num text-neutral-400">เวลา {point.timeLabel}</span>
        <span className="font-mono-num text-neutral-500">#{point.sampleIndex + 1}</span>
      </div>
      <div className="space-y-1 font-mono-num">
        <div className="flex items-center justify-between gap-5">
          <span className="text-cyan-400">รอบเครื่อง (RPM)</span>
          <span className="font-bold text-white">{point.rpm.toLocaleString()} rpm</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-emerald-400">ส่วนผสม ({fuelUnit})</span>
          <span className="font-bold text-emerald-300">
            {formatFuelValue(point.afrRaw, fuelUnit)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-amber-300">คันเร่ง (TPS)</span>
          <span className="text-neutral-200">{point.tpsPct}%</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-neutral-400">เวลาฉีด / ไฟจุด</span>
          <span className="text-neutral-300">
            {point.injectorMs.toFixed(2)} ms · {point.ignAdvanceDeg.toFixed(1)}°
          </span>
        </div>
      </div>
    </div>
  );
};

export const LiveSensorRechartsGraph: React.FC<LiveSensorRechartsGraphProps> = ({
  live,
  history,
  fuelUnit,
  revLimitRpm,
}) => {
  const [showTps, setShowTps] = useState(false);

  const isEngineRunning = live.rpm > 0;
  const maxRpmDomain = Math.max(revLimitRpm || 9500, 9000);
  const stoichTarget = fuelUnit === 'LAMBDA' ? 1.0 : 14.7;
  const powerTarget = fuelUnit === 'LAMBDA' ? 0.88 : 13.0;
  const fuelDomain: [number, number] = fuelUnit === 'LAMBDA' ? [0.7, 1.18] : [10.5, 17.0];

  const chartData = useMemo<ChartPoint[]>(() => {
    return history.map((sample, idx) => {
      const date = new Date(sample.timestamp);
      const timeLabel = date.toLocaleTimeString('th-TH', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const fuelValue =
        fuelUnit === 'LAMBDA'
          ? Number((sample.afr / 14.7).toFixed(3))
          : Number(sample.afr.toFixed(2));

      return {
        sampleIndex: idx,
        timeLabel,
        rpm: Math.round(sample.rpm),
        afrRaw: sample.afr,
        fuelValue,
        tpsPct: Math.round(sample.tpsPct),
        ectC: sample.ectC,
        ignAdvanceDeg: sample.ignAdvanceDeg,
        injectorMs: sample.injectorMs,
      };
    });
  }, [history, fuelUnit]);

  const stats = useMemo(() => {
    if (chartData.length === 0) {
      return { maxRpm: 0, avgAfr: null as number | null, minAfr: null as number | null };
    }
    let maxRpm = 0;
    let sumAfr = 0;
    let minAfr = Number.POSITIVE_INFINITY;
    for (const item of chartData) {
      if (item.rpm > maxRpm) maxRpm = item.rpm;
      sumAfr += item.afrRaw;
      if (item.afrRaw < minAfr) minAfr = item.afrRaw;
    }
    return {
      maxRpm,
      avgAfr: sumAfr / chartData.length,
      minAfr: Number.isFinite(minAfr) ? minAfr : null,
    };
  }, [chartData]);

  return (
    <div className="rounded-xl border border-emerald-500/25 carbon-panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            กราฟเรียลไทม์ RPM และ {fuelUnit} ขณะปรับจูน (50 Samples ล่าสุด)
          </h3>
          <p className="mt-0.5 font-mono-num text-xs text-neutral-400">
            บันทึกแล้ว {chartData.length}/50 จุด
            {stats.maxRpm > 0 ? ` · Max ${stats.maxRpm.toLocaleString()} RPM` : ''}
            {stats.avgAfr !== null
              ? ` · เฉลี่ย ${formatFuelValue(stats.avgAfr, fuelUnit)}`
              : ''}
            {stats.minAfr !== null
              ? ` · หนาสุด ${formatFuelValue(stats.minAfr, fuelUnit)}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-cyan-400">
            <span className="h-2.5 w-4 bg-cyan-400 inline-block rounded-sm" />
            RPM (ซ้าย)
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="h-2.5 w-4 bg-emerald-400 inline-block rounded-sm" />
            {fuelUnit} (ขวา)
          </span>
          <button
            type="button"
            onClick={() => setShowTps((prev) => !prev)}
            className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium transition-colors ${
              showTps
                ? 'border-amber-400/60 bg-amber-500/10 text-amber-300'
                : 'border-emerald-500/20 bg-[#040906]/90 text-neutral-400 hover:text-neutral-200'
            }`}
          >
            {showTps ? 'ซ่อน TPS %' : 'แสดง TPS %'}
          </button>
        </div>
      </div>

      <div className="relative h-72 w-full rounded-xl border border-emerald-500/20 bg-[#040906]/90 pt-3 pr-2 pb-1 pl-1">
        {chartData.length === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center px-4 text-center">
            <p className="text-sm font-medium text-neutral-300">
              {isEngineRunning
                ? 'กำลังรับค่า RPM และ AFR จากกล่อง ECU...'
                : 'เสียบสาย USB OTG เข้ากล่อง ECU เพื่อแสดงกราฟสด'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              เมื่อกล่อง ECU ตอบกลับ กราฟรอบเครื่องยนต์และค่า {fuelUnit} จะแสดงผลแบบเรียลไทม์ทันที
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 10, right: 10, left: 0, bottom: 4 }}
            >
              <defs>
                <linearGradient id="bwjRpmGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="#06B6D4" stopOpacity={0.02} />
                </linearGradient>
              </defs>

              <CartesianGrid stroke="#122B1E" strokeDasharray="3 3" vertical={false} />

              <XAxis
                dataKey="sampleIndex"
                tickFormatter={(val: number) => chartData[val]?.timeLabel ?? ''}
                tick={{ fill: '#6B7280', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#1B3B2B' }}
                tickLine={false}
                minTickGap={28}
              />

              <YAxis
                yAxisId="rpm"
                orientation="left"
                domain={[0, maxRpmDomain]}
                tickFormatter={(val: number) => `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`}
                tick={{ fill: '#22D3EE', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#1E293B' }}
                tickLine={false}
                width={42}
              />

              <YAxis
                yAxisId="afr"
                orientation="right"
                domain={fuelDomain}
                tickFormatter={(val: number) =>
                  fuelUnit === 'LAMBDA' ? val.toFixed(2) : val.toFixed(1)
                }
                tick={{ fill: '#10B981', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#1E293B' }}
                tickLine={false}
                width={44}
              />

              {showTps && (
                <YAxis
                  yAxisId="tps"
                  orientation="right"
                  domain={[0, 100]}
                  hide
                />
              )}

              <Tooltip
                cursor={{ stroke: '#374151', strokeDasharray: '4 4' }}
                content={<SensorChartTooltip fuelUnit={fuelUnit} />}
              />

              <ReferenceLine
                yAxisId="afr"
                y={stoichTarget}
                stroke="#4B5563"
                strokeDasharray="4 4"
                label={{
                  value: fuelUnit === 'LAMBDA' ? 'λ 1.00' : 'Stoich 14.7',
                  position: 'insideTopRight',
                  fill: '#9CA3AF',
                  fontSize: 10,
                }}
              />

              <ReferenceLine
                yAxisId="afr"
                y={powerTarget}
                stroke="#059669"
                strokeDasharray="2 4"
                label={{
                  value: fuelUnit === 'LAMBDA' ? 'Power 0.88' : 'Power 13.0',
                  position: 'insideBottomRight',
                  fill: '#34D399',
                  fontSize: 10,
                }}
              />

              <Area
                yAxisId="rpm"
                type="monotone"
                dataKey="rpm"
                name="RPM"
                stroke="#22D3EE"
                strokeWidth={2.5}
                fill="url(#bwjRpmGradient)"
                isAnimationActive={false}
                dot={chartData.length <= 2 ? { r: 3, fill: '#22D3EE' } : false}
                activeDot={{ r: 4, fill: '#22D3EE', stroke: '#0B0D12', strokeWidth: 2 }}
              />

              <Line
                yAxisId="afr"
                type="monotone"
                dataKey="fuelValue"
                name={fuelUnit}
                stroke="#10B981"
                strokeWidth={2.5}
                isAnimationActive={false}
                dot={chartData.length <= 2 ? { r: 3, fill: '#10B981' } : false}
                activeDot={{ r: 4, fill: '#10B981', stroke: '#0B0D12', strokeWidth: 2 }}
              />

              {showTps && (
                <Line
                  yAxisId="tps"
                  type="monotone"
                  dataKey="tpsPct"
                  name="TPS %"
                  stroke="#FBBF24"
                  strokeWidth={1.8}
                  strokeDasharray="5 3"
                  isAnimationActive={false}
                  dot={false}
                  activeDot={{ r: 3.5, fill: '#FBBF24', stroke: '#0B0D12', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-neutral-400">
        <span>เส้นประสีเทา: ค่าสมดุล ({fuelUnit === 'LAMBDA' ? '1.00 λ' : '14.7 AFR'})</span>
        <span>เส้นประสีเขียว: โซนแรงบิดสูงสุด ({fuelUnit === 'LAMBDA' ? '0.88 λ' : '13.0 AFR'})</span>
        <span>เพดานตัดรอบ: {maxRpmDomain.toLocaleString()} RPM</span>
      </div>
    </div>
  );
};
