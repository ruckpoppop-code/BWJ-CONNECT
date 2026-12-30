import React from 'react';

interface LaserScanCardFrameProps {
  children: React.ReactNode;
  active?: boolean;
  fast?: boolean;
  className?: string;
  innerClassName?: string;
  roundedClassName?: string;
  innerRoundedClassName?: string;
}

/**
 * Wraps a flashing card with an animated neon violet-to-cyan perimeter scan line
 * and subtle ambient glow using GPU-composited conic rotation.
 */
export const LaserScanCardFrame: React.FC<LaserScanCardFrameProps> = ({
  children,
  active = true,
  fast = false,
  className = '',
  innerClassName = '',
  roundedClassName = 'rounded-2xl',
  innerRoundedClassName = 'rounded-[14px]',
}) => {
  return (
    <div className={`relative ${className}`}>
      {active && (
        <div
          aria-hidden="true"
          className={`bwj-laser-aura pointer-events-none absolute -inset-1.5 ${roundedClassName} bg-gradient-to-r from-violet-600/30 via-fuchsia-500/20 to-cyan-400/30 blur-xl`}
        />
      )}

      <div
        className={`relative p-[2px] overflow-hidden ${roundedClassName} ${
          active
            ? 'shadow-[0_24px_64px_-16px_rgba(56,189,248,0.45)]'
            : 'bg-violet-500/30'
        }`}
      >
        {active && (
          <div
            aria-hidden="true"
            className={`bwj-laser-border-runner pointer-events-none absolute inset-[-160%] ${
              fast ? 'bwj-laser-border-runner-fast' : ''
            }`}
          />
        )}
        <div className={`relative z-10 ${innerRoundedClassName} ${innerClassName}`}>
          {children}
        </div>
      </div>
    </div>
  );
};

interface LaserFlashProgressBarProps {
  percentage: number | null;
  isPreWrite?: boolean;
  size?: 'lg' | 'sm';
  className?: string;
}

/**
 * Shared high-contrast neon violet-to-cyan laser progress bar with running
 * beam sweep, center optical core line, scale ticks, and edge flare spark.
 */
export const LaserFlashProgressBar: React.FC<LaserFlashProgressBarProps> = ({
  percentage,
  isPreWrite = false,
  size = 'lg',
  className = '',
}) => {
  const validPct =
    typeof percentage === 'number' && Number.isFinite(percentage)
      ? Math.max(0, Math.min(100, percentage))
      : null;

  const isScanning = isPreWrite || validPct === null;
  const fillWidthPct = isScanning ? 100 : Math.max(validPct === 0 ? 0 : 2, validPct);
  const showTipSpark = !isScanning && validPct !== null && validPct > 1 && validPct < 100;

  const trackHeight = size === 'lg' ? 'h-4' : 'h-3';
  const sparkSize = size === 'lg' ? 'h-8 w-8' : 'h-6 w-6';
  const sparkBarHeight = size === 'lg' ? 'h-5' : 'h-4';

  return (
    <div
      className={`relative w-full ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={validPct !== null ? Math.round(validPct) : undefined}
    >
      {/* Outer track with subtle neon rail glow and scale ticks */}
      <div
        className={`relative ${trackHeight} w-full rounded-full bg-[#06040f] border border-violet-400/35 overflow-hidden shadow-[inset_0_1px_6px_rgba(0,0,0,0.85)]`}
      >
        {/* Subtle 25% / 50% / 75% optical distance ticks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex justify-evenly"
        >
          <span className="h-full w-px bg-violet-300/15" />
          <span className="h-full w-px bg-cyan-300/20" />
          <span className="h-full w-px bg-violet-300/15" />
        </div>

        {isScanning ? (
          /* Pre-write / indeterminate bidirectional laser scanner */
          <div
            aria-hidden="true"
            className="bwj-laser-scan-track absolute inset-y-0 left-0 w-2/5 rounded-full"
          />
        ) : (
          /* Active writing laser bar fill */
          <div
            className="bwj-laser-fill relative h-full rounded-full overflow-hidden transition-[width] duration-200 ease-out"
            style={{ width: `${fillWidthPct}%` }}
          >
            {/* Thin horizontal white-cyan optical laser core */}
            <div
              aria-hidden="true"
              className="bwj-laser-core-line pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] opacity-85"
            />
            {/* Running diagonal neon laser beam sweep */}
            <div
              aria-hidden="true"
              className="bwj-laser-beam pointer-events-none absolute inset-y-0 left-0 w-2/5 min-w-[48px]"
            />
          </div>
        )}
      </div>

      {/* Tip flare / spark anchored at the leading progress edge */}
      {showTipSpark && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 transition-[left] duration-200 ease-out"
          style={{ left: `${Math.min(98.5, Math.max(1.5, fillWidthPct))}%` }}
        >
          <div
            className={`bwj-laser-tip-spark absolute top-1/2 left-1/2 ${sparkSize} rounded-full`}
          />
          <div
            className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${sparkBarHeight} w-[2.5px] rounded-full bg-white shadow-[0_0_10px_#e0f2fe,0_0_18px_#22d3ee]`}
          />
        </div>
      )}
    </div>
  );
};
