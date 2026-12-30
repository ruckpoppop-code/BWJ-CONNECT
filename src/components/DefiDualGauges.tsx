import React from 'react';

export interface DefiTickWithRatio {
  value: number;
  angleRatio: number;
  text?: string;
  major?: boolean;
}

interface DefiGaugeDialProps {
  label: string;
  sublabel: string;
  ticks: DefiTickWithRatio[];
  needleAngleDeg: number;
  readoutText: string;
  statusText: string;
  statusTone?: 'normal' | 'warn' | 'danger' | 'idle';
  arcGradientId: string;
  progressRatio: number; // 0..1
  size?: 'md' | 'sm';
  isScanning?: boolean;
  warningZones?: Array<{ fromRatio: number; toRatio: number; color: string }>;
}

const START_DEG = -135;
const SWEEP_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  // 0 deg = straight up (12 o'clock)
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
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = Math.abs(endAngle - startAngle) <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const DefiGaugeDial: React.FC<DefiGaugeDialProps> = ({
  label,
  sublabel,
  ticks,
  needleAngleDeg,
  readoutText,
  statusText,
  statusTone = 'normal',
  arcGradientId,
  progressRatio,
  size = 'md',
  isScanning = false,
  warningZones = [],
}) => {
  const cx = 100;
  const cy = 100;
  const clampedRatio = Math.max(0, Math.min(1, progressRatio));
  const arcRadius = 77;
  const totalArcLen = (2 * Math.PI * arcRadius * SWEEP_DEG) / 360;
  const arcDashOffset = totalArcLen * (1 - clampedRatio);

  const toneClass =
    statusTone === 'danger'
      ? 'text-red-300'
      : statusTone === 'warn'
      ? 'text-amber-300'
      : statusTone === 'idle'
      ? 'text-neutral-400'
      : 'text-cyan-300';

  const boxSizeClass =
    size === 'sm' ? 'max-w-[168px] sm:max-w-[186px]' : 'max-w-[196px] sm:max-w-[216px]';

  return (
    <div className={`mx-auto w-full ${boxSizeClass} flex flex-col items-center select-none`}>
      <div className="relative w-full aspect-square">
        {/* Subtle Defi bezel halo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-tr from-violet-600/20 via-indigo-500/10 to-cyan-400/20 blur-md"
        />

        <svg viewBox="0 0 200 200" className="relative z-10 h-full w-full">
        <defs>
          <radialGradient id={`${arcGradientId}_face`} cx="50%" cy="42%" r="58%">
            <stop offset="0%" stopColor="#14132a" />
            <stop offset="58%" stopColor="#080814" />
            <stop offset="100%" stopColor="#030308" />
          </radialGradient>
          <linearGradient id={`${arcGradientId}_bezel`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3b2f63" />
            <stop offset="35%" stopColor="#161829" />
            <stop offset="70%" stopColor="#1e3a52" />
            <stop offset="100%" stopColor="#2c244d" />
          </linearGradient>
          <linearGradient id={arcGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="52%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
          <linearGradient id={`${arcGradientId}_needle`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>

        {/* Metallic dark anodized outer Defi bezel */}
        <circle
          cx={cx}
          cy={cy}
          r="97"
          fill={`url(#${arcGradientId}_bezel)`}
          stroke="rgba(167, 139, 250, 0.35)"
          strokeWidth="1.5"
        />
        <circle
          cx={cx}
          cy={cy}
          r="90"
          fill={`url(#${arcGradientId}_face)`}
          stroke="rgba(34, 211, 238, 0.25)"
          strokeWidth="1"
        />

        {/* Background scale track */}
        <path
          d={describeArc(cx, cy, arcRadius, START_DEG, START_DEG + SWEEP_DEG)}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Warning / optimal colored zone segments */}
        {warningZones.map((zone, idx) => {
          const zStart = START_DEG + zone.fromRatio * SWEEP_DEG;
          const zEnd = START_DEG + zone.toRatio * SWEEP_DEG;
          return (
            <path
              key={idx}
              d={describeArc(cx, cy, 83, zStart, zEnd)}
              fill="none"
              stroke={zone.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity={0.75}
            />
          );
        })}

        {/* Active illuminated Defi progress arc */}
        <path
          d={describeArc(cx, cy, arcRadius, START_DEG, START_DEG + SWEEP_DEG)}
          fill="none"
          stroke={`url(#${arcGradientId})`}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={totalArcLen}
          strokeDashoffset={arcDashOffset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
          style={{ filter: 'drop-shadow(0 0 5px rgba(34, 211, 238, 0.65))' }}
        />

        {/* Scanning pulse arc during pre-write phase */}
        {isScanning && (
          <path
            d={describeArc(cx, cy, 83, START_DEG, START_DEG + SWEEP_DEG)}
            fill="none"
            stroke="#a855f7"
            strokeWidth="2"
            strokeDasharray="18 22"
            strokeLinecap="round"
            opacity="0.85"
          >
            <animate
              attributeName="stroke-dashoffset"
              from="0"
              to="-80"
              dur="0.9s"
              repeatCount="indefinite"
            />
          </path>
        )}

        {/* Scale ticks & numbers */}
        {ticks.map((t, i) => {
          const ratio = Math.max(0, Math.min(1, t.angleRatio));
          const angle = START_DEG + ratio * SWEEP_DEG;
          const pOut = polarToCartesian(cx, cy, 74, angle);
          const pIn = polarToCartesian(cx, cy, t.major ? 65 : 69, angle);
          const pTxt = polarToCartesian(cx, cy, 55, angle);
          return (
            <g key={i}>
              <line
                x1={pOut.x}
                y1={pOut.y}
                x2={pIn.x}
                y2={pIn.y}
                stroke={t.major ? '#e2e8f0' : 'rgba(148, 163, 184, 0.55)'}
                strokeWidth={t.major ? '1.8' : '1'}
                strokeLinecap="round"
              />
              {t.text && (
                <text
                  x={pTxt.x}
                  y={pTxt.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#cbd5e1"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t.text}
                </text>
              )}
            </g>
          );
        })}

        {/* Upper dial label */}
        <text
          x={cx}
          y="74"
          textAnchor="middle"
          fill="#a5b4fc"
          fontSize="9"
          fontWeight="700"
          letterSpacing="0.8"
          fontFamily="Outfit, Plus Jakarta Sans, sans-serif"
        >
          {label}
        </text>
        <text
          x={cx}
          y="84"
          textAnchor="middle"
          fill="#64748b"
          fontSize="7.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {sublabel}
        </text>

          {/* Digital OLED inset window inside lower face */}
          <rect
            x="56"
            y="134"
            width="88"
            height="26"
            rx="6"
            fill="#03040c"
            stroke="rgba(99, 102, 241, 0.45)"
            strokeWidth="1"
          />
          <text
            x={cx}
            y="148.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize="14"
            fontWeight="800"
            fontFamily="JetBrains Mono, monospace"
          >
            {readoutText}
          </text>
        </svg>

        {/* Smooth 60fps CSS-rotated illuminated Defi needle overlay */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-20 ${
            isScanning
              ? 'bwj-defi-needle-scan'
              : 'transition-transform duration-300 ease-out'
          }`}
          style={
            isScanning
              ? { filter: 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.85))' }
              : {
                  transform: `rotate(${needleAngleDeg}deg)`,
                  filter: 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.85))',
                }
          }
        >
          <svg viewBox="0 0 200 200" className="h-full w-full">
            <defs>
              <linearGradient id={`${arcGradientId}_needle_ov`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="35%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#a855f7" />
              </linearGradient>
            </defs>
            {/* Counterweight tail */}
            <polygon
              points={`${cx - 3.2},${cy} ${cx + 3.2},${cy} ${cx + 1.8},${cy + 19} ${cx - 1.8},${cy + 19}`}
              fill="#4c1d95"
            />
            {/* Illuminated laser blade */}
            <polygon
              points={`${cx - 2.6},${cy} ${cx + 2.6},${cy} ${cx + 0.6},${cy - 67} ${cx - 0.6},${cy - 67}`}
              fill={`url(#${arcGradientId}_needle_ov)`}
            />
            {/* White laser core line */}
            <line
              x1={cx}
              y1={cy - 6}
              x2={cx}
              y2={cy - 65}
              stroke="#ffffff"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.92"
            />
          </svg>
        </div>

        {/* Center brushed metallic hub cap above needle */}
        <svg
          viewBox="0 0 200 200"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 h-full w-full"
        >
          <circle
            cx={cx}
            cy={cy}
            r="9.5"
            fill="#0f1020"
            stroke="rgba(168, 85, 247, 0.75)"
            strokeWidth="1.5"
          />
          <circle cx={cx} cy={cy} r="4" fill="#22d3ee" />
        </svg>
      </div>

      {/* Bottom status caption beneath dial */}
      <div className={`mt-1.5 text-center text-[11px] font-semibold leading-tight ${toneClass}`}>
        {statusText}
      </div>
    </div>
  );
};

export interface DefiDualGaugesProps {
  batteryV?: number | null;
  percentage: number | null;
  isPreWrite?: boolean;
  size?: 'md' | 'sm';
  className?: string;
}

const BATTERY_MIN = 8;
const BATTERY_MAX = 16;

const BATTERY_TICKS: DefiTickWithRatio[] = [
  { value: 8, angleRatio: 0, text: '8', major: true },
  { value: 9, angleRatio: 1 / 8, major: false },
  { value: 10, angleRatio: 2 / 8, text: '10', major: true },
  { value: 11, angleRatio: 3 / 8, major: false },
  { value: 12, angleRatio: 4 / 8, text: '12', major: true },
  { value: 13, angleRatio: 5 / 8, major: false },
  { value: 14, angleRatio: 6 / 8, text: '14', major: true },
  { value: 15, angleRatio: 7 / 8, major: false },
  { value: 16, angleRatio: 1, text: '16', major: true },
];

const PERCENT_TICKS: DefiTickWithRatio[] = [
  { value: 0, angleRatio: 0, text: '0', major: true },
  { value: 10, angleRatio: 0.1, major: false },
  { value: 20, angleRatio: 0.2, text: '20', major: true },
  { value: 30, angleRatio: 0.3, major: false },
  { value: 40, angleRatio: 0.4, text: '40', major: true },
  { value: 50, angleRatio: 0.5, text: '50', major: true },
  { value: 60, angleRatio: 0.6, text: '60', major: true },
  { value: 70, angleRatio: 0.7, major: false },
  { value: 80, angleRatio: 0.8, text: '80', major: true },
  { value: 90, angleRatio: 0.9, major: false },
  { value: 100, angleRatio: 1, text: '100', major: true },
];

export const DefiDualGauges: React.FC<DefiDualGaugesProps> = ({
  batteryV,
  percentage,
  isPreWrite = false,
  size = 'md',
  className = '',
}) => {
  const hasBattery =
    typeof batteryV === 'number' && Number.isFinite(batteryV) && batteryV > 0.5;
  const clampedBatt = hasBattery
    ? Math.max(BATTERY_MIN, Math.min(BATTERY_MAX, batteryV))
    : BATTERY_MIN;
  const battRatio = (clampedBatt - BATTERY_MIN) / (BATTERY_MAX - BATTERY_MIN);
  const battAngle = START_DEG + battRatio * SWEEP_DEG;

  let battStatus = 'รอค่าไฟแบต';
  let battTone: 'normal' | 'warn' | 'danger' | 'idle' = 'idle';
  if (hasBattery) {
    if (batteryV < 11.4) {
      battStatus = 'แบตต่ำมาก! ควรชาร์จ';
      battTone = 'danger';
    } else if (batteryV < 12.0) {
      battStatus = 'แรงดันค่อนข้างต่ำ';
      battTone = 'warn';
    } else if (batteryV > 15.0) {
      battStatus = 'แรงดันไฟสูงเกิน';
      battTone = 'danger';
    } else {
      battStatus = 'ไฟแบตพร้อมอัด';
      battTone = 'normal';
    }
  }

  const validPct =
    typeof percentage === 'number' && Number.isFinite(percentage)
      ? Math.max(0, Math.min(100, percentage))
      : 0;
  const pctRatio = isPreWrite && validPct === 0 ? 0.04 : validPct / 100;
  const pctAngle = START_DEG + pctRatio * SWEEP_DEG;

  const pctStatus = isPreWrite
    ? 'กำลังเตรียม / ลบกล่อง'
    : validPct >= 100
    ? 'เขียนข้อมูลครบ 100%'
    : 'กำลังเขียนบล็อกข้อมูล';

  return (
    <div
      className={`grid grid-cols-2 gap-3 sm:gap-5 w-full items-start ${className}`}
    >
      <DefiGaugeDial
        label="BATTERY"
        sublabel="VOLT (8–16V)"
        ticks={BATTERY_TICKS}
        needleAngleDeg={battAngle}
        readoutText={hasBattery ? `${batteryV.toFixed(1)} V` : '--.- V'}
        statusText={battStatus}
        statusTone={battTone}
        arcGradientId="bwjDefiBattGrad"
        progressRatio={hasBattery ? battRatio : 0}
        size={size}
        warningZones={[
          { fromRatio: 0, toRatio: (11.5 - 8) / 8, color: '#ef4444' },
          { fromRatio: (11.5 - 8) / 8, toRatio: (12.0 - 8) / 8, color: '#f59e0b' },
          { fromRatio: (12.0 - 8) / 8, toRatio: (14.8 - 8) / 8, color: '#22d3ee' },
          { fromRatio: (14.8 - 8) / 8, toRatio: 1, color: '#ef4444' },
        ]}
      />

      <DefiGaugeDial
        label="FLASH PROG"
        sublabel="PROGRESS %"
        ticks={PERCENT_TICKS}
        needleAngleDeg={pctAngle}
        readoutText={`${Math.round(validPct)}%`}
        statusText={pctStatus}
        statusTone={isPreWrite ? 'warn' : 'normal'}
        arcGradientId="bwjDefiFlashGrad"
        progressRatio={pctRatio}
        size={size}
        isScanning={isPreWrite}
        warningZones={[
          { fromRatio: 0, toRatio: 0.3, color: '#8b5cf6' },
          { fromRatio: 0.3, toRatio: 0.75, color: '#38bdf8' },
          { fromRatio: 0.75, toRatio: 1, color: '#22d3ee' },
        ]}
      />
    </div>
  );
};
