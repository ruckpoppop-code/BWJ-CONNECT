import { FuelMixUnit } from '../types/remap';

export type AfrZoneKey =
  | 'STANDBY'
  | 'RICH_HEAVY'
  | 'OPTIMAL_POWER'
  | 'SAFE_TRANSITION'
  | 'OPTIMAL_STOICH'
  | 'LEAN';

export interface AfrGaugeVisualState {
  zone: AfrZoneKey;
  isOptimal: boolean;
  label: string;
  targetHint: string;
  markerPct: number;
  scaleMinLabel: string;
  scaleMaxLabel: string;
  powerZoneRangePct: { left: number; width: number };
  stoichZoneRangePct: { left: number; width: number };
  textColorClass: string;
  accentHex: string;
  borderColor: string;
  surfaceGradient: string;
  auraGradient: string;
  spectrumGradient: string;
  markerGlowShadow: string;
}

const AFR_SCALE_MIN = 11.0;
const AFR_SCALE_MAX = 16.5;
const AFR_SCALE_SPAN = AFR_SCALE_MAX - AFR_SCALE_MIN;

function toScalePct(afr: number): number {
  const clamped = Math.max(AFR_SCALE_MIN, Math.min(AFR_SCALE_MAX, afr));
  return Number((((clamped - AFR_SCALE_MIN) / AFR_SCALE_SPAN) * 100).toFixed(2));
}

const POWER_MIN_AFR = 12.5;
const POWER_MAX_AFR = 13.5;
const STOICH_MIN_AFR = 14.3;
const STOICH_MAX_AFR = 15.0;

const POWER_ZONE_RANGE = {
  left: toScalePct(POWER_MIN_AFR),
  width: Number((toScalePct(POWER_MAX_AFR) - toScalePct(POWER_MIN_AFR)).toFixed(2)),
};

const STOICH_ZONE_RANGE = {
  left: toScalePct(STOICH_MIN_AFR),
  width: Number((toScalePct(STOICH_MAX_AFR) - toScalePct(STOICH_MIN_AFR)).toFixed(2)),
};

export function resolveAfrGaugeVisual(
  afrValue: number,
  isLive: boolean,
  fuelUnit: FuelMixUnit = 'AFR'
): AfrGaugeVisualState {
  const isValid = isLive && Number.isFinite(afrValue) && afrValue > 6 && afrValue <= 22;
  const markerPct = isValid ? toScalePct(afrValue) : 0;

  const scaleMinLabel = fuelUnit === 'LAMBDA' ? 'หนา 0.75 λ' : 'หนา 11.0';
  const scaleMaxLabel = fuelUnit === 'LAMBDA' ? 'บาง 1.12 λ' : 'บาง 16.5';
  const targetHint =
    fuelUnit === 'LAMBDA'
      ? 'แรงบิด 0.85–0.92 λ · สมดุล 0.97–1.02 λ'
      : 'แรงบิด 12.5–13.5 · สมดุล 14.3–15.0';

  const baseSpectrum =
    'linear-gradient(90deg, #06b6d4 0%, #22d3ee 20%, #10b981 36%, #14b8a6 55%, #34d399 68%, #f59e0b 84%, #ef4444 100%)';

  if (!isValid) {
    return {
      zone: 'STANDBY',
      isOptimal: false,
      label: 'รอค่า O2',
      targetHint,
      markerPct: 0,
      scaleMinLabel,
      scaleMaxLabel,
      powerZoneRangePct: POWER_ZONE_RANGE,
      stoichZoneRangePct: STOICH_ZONE_RANGE,
      textColorClass: 'text-slate-400',
      accentHex: '#64748b',
      borderColor: 'rgba(16, 185, 129, 0.2)',
      surfaceGradient:
        'linear-gradient(145deg, rgba(4, 12, 10, 0.94) 0%, rgba(2, 7, 11, 0.98) 100%)',
      auraGradient:
        'radial-gradient(circle at 50% 40%, rgba(16, 185, 129, 0.14), transparent 72%)',
      spectrumGradient: baseSpectrum,
      markerGlowShadow: '0 0 8px rgba(255, 255, 255, 0.45)',
    };
  }

  if (afrValue < POWER_MIN_AFR) {
    return {
      zone: 'RICH_HEAVY',
      isOptimal: false,
      label: 'หนาจัด',
      targetHint,
      markerPct,
      scaleMinLabel,
      scaleMaxLabel,
      powerZoneRangePct: POWER_ZONE_RANGE,
      stoichZoneRangePct: STOICH_ZONE_RANGE,
      textColorClass: 'text-cyan-300',
      accentHex: '#22d3ee',
      borderColor: 'rgba(34, 211, 238, 0.45)',
      surfaceGradient:
        'linear-gradient(145deg, rgba(6, 48, 66, 0.42) 0%, rgba(4, 15, 24, 0.95) 68%, rgba(2, 7, 11, 0.98) 100%)',
      auraGradient:
        'radial-gradient(circle at 50% 35%, rgba(34, 211, 238, 0.26), transparent 70%)',
      spectrumGradient: baseSpectrum,
      markerGlowShadow: '0 0 10px rgba(34, 211, 238, 0.85)',
    };
  }

  if (afrValue <= POWER_MAX_AFR) {
    return {
      zone: 'OPTIMAL_POWER',
      isOptimal: true,
      label: 'แรงบิดเหมาะสม',
      targetHint,
      markerPct,
      scaleMinLabel,
      scaleMaxLabel,
      powerZoneRangePct: POWER_ZONE_RANGE,
      stoichZoneRangePct: STOICH_ZONE_RANGE,
      textColorClass: 'text-emerald-300',
      accentHex: '#10b981',
      borderColor: 'rgba(16, 185, 129, 0.72)',
      surfaceGradient:
        'linear-gradient(135deg, rgba(16, 185, 129, 0.28) 0%, rgba(6, 182, 212, 0.18) 48%, rgba(3, 14, 12, 0.96) 100%)',
      auraGradient:
        'radial-gradient(circle at 50% 40%, rgba(16, 185, 129, 0.42) 0%, rgba(34, 211, 238, 0.18) 48%, transparent 76%)',
      spectrumGradient: baseSpectrum,
      markerGlowShadow: '0 0 14px rgba(16, 185, 129, 0.95), 0 0 24px rgba(34, 211, 238, 0.6)',
    };
  }

  if (afrValue < STOICH_MIN_AFR) {
    return {
      zone: 'SAFE_TRANSITION',
      isOptimal: false,
      label: 'สมดุลรอบกลาง',
      targetHint,
      markerPct,
      scaleMinLabel,
      scaleMaxLabel,
      powerZoneRangePct: POWER_ZONE_RANGE,
      stoichZoneRangePct: STOICH_ZONE_RANGE,
      textColorClass: 'text-teal-200',
      accentHex: '#2dd4bf',
      borderColor: 'rgba(45, 212, 191, 0.42)',
      surfaceGradient:
        'linear-gradient(145deg, rgba(13, 62, 58, 0.34) 0%, rgba(4, 14, 14, 0.94) 68%, rgba(2, 7, 11, 0.98) 100%)',
      auraGradient:
        'radial-gradient(circle at 50% 40%, rgba(45, 212, 191, 0.22), transparent 72%)',
      spectrumGradient: baseSpectrum,
      markerGlowShadow: '0 0 10px rgba(45, 212, 191, 0.8)',
    };
  }

  if (afrValue <= STOICH_MAX_AFR) {
    return {
      zone: 'OPTIMAL_STOICH',
      isOptimal: true,
      label: 'สมดุลเหมาะสม',
      targetHint,
      markerPct,
      scaleMinLabel,
      scaleMaxLabel,
      powerZoneRangePct: POWER_ZONE_RANGE,
      stoichZoneRangePct: STOICH_ZONE_RANGE,
      textColorClass: 'text-emerald-200',
      accentHex: '#34d399',
      borderColor: 'rgba(52, 211, 153, 0.72)',
      surfaceGradient:
        'linear-gradient(135deg, rgba(20, 184, 166, 0.28) 0%, rgba(16, 185, 129, 0.22) 50%, rgba(3, 14, 12, 0.96) 100%)',
      auraGradient:
        'radial-gradient(circle at 50% 40%, rgba(52, 211, 153, 0.4) 0%, rgba(20, 184, 166, 0.18) 48%, transparent 76%)',
      spectrumGradient: baseSpectrum,
      markerGlowShadow: '0 0 14px rgba(52, 211, 153, 0.95), 0 0 22px rgba(20, 184, 166, 0.6)',
    };
  }

  return {
    zone: 'LEAN',
    isOptimal: false,
    label: afrValue >= 15.6 ? 'บางมาก' : 'บาง',
    targetHint,
    markerPct,
    scaleMinLabel,
    scaleMaxLabel,
    powerZoneRangePct: POWER_ZONE_RANGE,
    stoichZoneRangePct: STOICH_ZONE_RANGE,
    textColorClass: afrValue >= 15.6 ? 'text-rose-300' : 'text-amber-300',
    accentHex: afrValue >= 15.6 ? '#fb7185' : '#fbbf24',
    borderColor: afrValue >= 15.6 ? 'rgba(244, 63, 94, 0.58)' : 'rgba(245, 158, 11, 0.5)',
    surfaceGradient:
      afrValue >= 15.6
        ? 'linear-gradient(145deg, rgba(94, 22, 34, 0.44) 0%, rgba(22, 8, 12, 0.95) 68%, rgba(6, 5, 8, 0.98) 100%)'
        : 'linear-gradient(145deg, rgba(84, 52, 12, 0.4) 0%, rgba(18, 12, 6, 0.95) 68%, rgba(5, 6, 8, 0.98) 100%)',
    auraGradient:
      afrValue >= 15.6
        ? 'radial-gradient(circle at 50% 40%, rgba(244, 63, 94, 0.28), transparent 72%)'
        : 'radial-gradient(circle at 50% 40%, rgba(245, 158, 11, 0.24), transparent 72%)',
    spectrumGradient: baseSpectrum,
    markerGlowShadow:
      afrValue >= 15.6
        ? '0 0 11px rgba(244, 63, 94, 0.88)'
        : '0 0 10px rgba(245, 158, 11, 0.85)',
  };
}
