import React, { useState } from 'react';

export const BWJ_CIRCLE_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_m46p0jm46p0jm46p_60b7240c_60b7240c.jpeg';

export type BwjAnimatedLogoSize = 'sm' | 'md' | 'lg' | 'hero';

interface BwjAnimatedLogoProps {
  size?: BwjAnimatedLogoSize;
  /** Optional 0–100 progress value to render the outer progress arc */
  progressPct?: number | null;
  /** Visual color theme: default emerald BWJ or neon violet-cyan laser for flashing */
  accentVariant?: 'emerald' | 'laser';
  className?: string;
}

const SIZE_PRESETS: Record<
  BwjAnimatedLogoSize,
  {
    outerClass: string;
    ringInsetClass: string;
    ringPadClass: string;
    innerClass: string;
    fallbackTextClass: string;
    glowClass: string;
    showSvgRing: boolean;
    svgStrokeWidth: number;
  }
> = {
  sm: {
    outerClass: 'h-12 w-12',
    ringInsetClass: 'inset-0',
    ringPadClass: 'p-[2.5px]',
    innerClass: 'h-[43px] w-[43px] border',
    fallbackTextClass: 'text-xs',
    glowClass: 'inset-0.5 blur-md opacity-80',
    showSvgRing: false,
    svgStrokeWidth: 3,
  },
  md: {
    outerClass: 'h-32 w-32 sm:h-36 sm:w-36',
    ringInsetClass: 'inset-[4px]',
    ringPadClass: 'p-[3px]',
    innerClass: 'h-[112px] w-[112px] sm:h-[126px] sm:w-[126px] border',
    fallbackTextClass: 'text-2xl',
    glowClass: 'inset-2 blur-xl opacity-90',
    showSvgRing: false,
    svgStrokeWidth: 3.5,
  },
  hero: {
    outerClass: 'h-40 w-40 sm:h-48 sm:w-48',
    ringInsetClass: 'inset-[5px]',
    ringPadClass: 'p-[3.5px]',
    innerClass: 'h-[140px] w-[140px] sm:h-[168px] sm:w-[168px] border',
    fallbackTextClass: 'text-3xl',
    glowClass: 'inset-2.5 blur-2xl opacity-95',
    showSvgRing: false,
    svgStrokeWidth: 4,
  },
  lg: {
    outerClass: 'h-48 w-48 sm:h-52 sm:w-52',
    ringInsetClass: 'inset-[10px]',
    ringPadClass: 'p-[4px]',
    innerClass: 'h-[156px] w-[156px] sm:h-[172px] sm:w-[172px] border',
    fallbackTextClass: 'text-4xl',
    glowClass: 'inset-3 blur-2xl opacity-100',
    showSvgRing: true,
    svgStrokeWidth: 4,
  },
};

export const BWJ_MENU_BANNER_SRC =
  '/assets/aistudio/Gemini_Generated_Image_m46p0jm46p0jm46p_60b7240c_60b7240c_60b7240c.jpeg';

interface BwjMenuBannerLogoProps {
  subtitle?: string;
  className?: string;
}

export const BwjMenuBannerLogo: React.FC<BwjMenuBannerLogoProps> = ({
  subtitle,
  className = '',
}) => {
  const [bannerFailed, setBannerFailed] = useState(false);

  return (
    <div className={`relative w-full max-w-[680px] mx-auto select-none ${className}`}>
      {/* Soft ambient emerald aura */}
      <div
        className="bwj-banner-glow-pulse pointer-events-none absolute -inset-1 rounded-2xl bg-emerald-500/20 blur-xl"
        aria-hidden="true"
      />

      {/* Running emerald laser light perimeter frame */}
      <div className="relative rounded-2xl p-[2.5px] overflow-hidden shadow-[0_18px_48px_-14px_rgba(16,185,129,0.55)]">
        <div
          className="bwj-banner-border-runner pointer-events-none absolute inset-[-160%]"
          aria-hidden="true"
        />

        {/* Inner 16:9 widescreen garage banner */}
        <div className="relative z-10 w-full aspect-[16/9] rounded-[13.5px] overflow-hidden bg-[#030705] flex items-center justify-center">
          {!bannerFailed ? (
            <img
              src={BWJ_MENU_BANNER_SRC}
              alt="BWJ By YaemNoy NIRUNDORN Performance Tuning"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-8 text-center">
              <span className="font-display text-4xl sm:text-5xl font-extrabold tracking-wider text-emerald-300">
                BWJ
              </span>
              <span className="text-xs sm:text-sm font-semibold text-emerald-200/90">
                By YaemNoy®~NIRUNDORN · PERFORMANCE TUNING
              </span>
            </div>
          )}

          {/* Running diagonal emerald light sweep */}
          <div
            className="bwj-banner-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-emerald-300/22 to-transparent"
            aria-hidden="true"
          />

          {/* Subtle bottom scrim & live ECU readout */}
          {subtitle && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#020504]/90 via-[#020504]/45 to-transparent px-4 pt-6 pb-2.5 flex items-center justify-center text-center">
              <span className="text-[11px] sm:text-xs font-mono-num font-semibold text-emerald-300 drop-shadow truncate max-w-full">
                {subtitle}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const BwjAnimatedLogo: React.FC<BwjAnimatedLogoProps> = ({
  size = 'md',
  progressPct,
  accentVariant = 'emerald',
  className = '',
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const preset = SIZE_PRESETS[size];
  const isLaser = accentVariant === 'laser';

  const hasProgress =
    typeof progressPct === 'number' && Number.isFinite(progressPct);
  const clampedPct = hasProgress
    ? Math.max(0, Math.min(100, Math.round(progressPct)))
    : null;
  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const arcOffset =
    clampedPct !== null
      ? ringCircumference - (clampedPct / 100) * ringCircumference
      : ringCircumference * 0.78;

  return (
    <div
      className={`relative flex items-center justify-center shrink-0 select-none ${preset.outerClass} ${className}`}
    >
      {/* Soft ambient glow behind circle */}
      <div
        className={`absolute rounded-full pointer-events-none ${
          isLaser
            ? 'bg-gradient-to-tr from-violet-600/35 via-fuchsia-500/20 to-cyan-400/35 bwj-laser-aura'
            : 'bg-emerald-500/20'
        } ${preset.glowClass}`}
        aria-hidden="true"
      />

      {/* Optional outer SVG progress arc (used on the ECU flashing screen) */}
      {(preset.showSvgRing || hasProgress) && (
        <svg
          className="absolute inset-0 h-full w-full -rotate-90 pointer-events-none"
          viewBox="0 0 184 184"
          aria-hidden="true"
        >
          {isLaser && (
            <defs>
              <linearGradient id="bwjLaserArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="55%" stopColor="#6366f1" />
                <stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
          )}
          <circle
            cx="92"
            cy="92"
            r={ringRadius}
            fill="none"
            stroke={isLaser ? 'rgba(139, 92, 246, 0.22)' : 'rgba(16, 185, 129, 0.16)'}
            strokeWidth={preset.svgStrokeWidth}
          />
          <circle
            cx="92"
            cy="92"
            r={ringRadius}
            fill="none"
            stroke={isLaser ? 'url(#bwjLaserArcGrad)' : '#34d399'}
            strokeWidth={preset.svgStrokeWidth}
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={arcOffset}
            className="transition-[stroke-dashoffset] duration-200"
            style={
              isLaser
                ? { filter: 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.8))' }
                : undefined
            }
          />
        </svg>
      )}

      {/* Spinning highlight runner ring */}
      <div
        className={`absolute rounded-full overflow-hidden ${
          isLaser
            ? 'shadow-[0_0_28px_rgba(168,85,247,0.5),0_0_18px_rgba(34,211,238,0.45)]'
            : 'shadow-[0_0_24px_rgba(34,197,94,0.42)]'
        } ${preset.ringInsetClass} ${preset.ringPadClass}`}
        aria-hidden="true"
      >
        <div
          className={`absolute inset-[-18%] ${
            isLaser ? 'bwj-logo-ring-runner-laser' : 'bwj-logo-ring-runner'
          }`}
        />
        <div className="relative h-full w-full rounded-full bg-[#03050a]" />
      </div>

      {/* Inner circular BWJ logo image */}
      <div
        className={`relative z-10 rounded-full overflow-hidden bg-[#030705] flex items-center justify-center shadow-inner ${
          isLaser ? 'border-cyan-300/60' : 'border-emerald-400/50'
        } ${preset.innerClass}`}
      >
        {!logoFailed ? (
          <img
            src={BWJ_CIRCLE_LOGO_SRC}
            alt="BWJ Performance Tuning"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="h-full w-full object-cover object-[center_46%] scale-[1.52]"
          />
        ) : (
          <span
            className={`font-display font-bold tracking-wider ${
              isLaser ? 'text-cyan-200' : 'text-emerald-300'
            } ${preset.fallbackTextClass}`}
          >
            BWJ
          </span>
        )}
      </div>
    </div>
  );
};

