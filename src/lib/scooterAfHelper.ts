import { getHondaFamilyFromCode } from '../data/seedData';
import { LiveTelemetrySample, MapTableData } from '../types/remap';

export type O2CalibrationMode = 'NARROWBAND_STOCK' | 'AUTO' | 'WIDEBAND_5V';
export type AfrGridProfile = 'SCOOTER_ESP' | 'HIGH_RES' | 'MAP_DEFAULT';

export interface AfrCollectionFilters {
  filterColdEct: boolean;
  filterDecelFuelCut: boolean;
  filterTransientTps: boolean;
}

export const DEFAULT_SCOOTER_AF_FILTERS: AfrCollectionFilters = {
  filterColdEct: true,
  filterDecelFuelCut: true,
  filterTransientTps: true,
};

export type AfrSkipReason =
  | 'OK'
  | 'INVALID_SIGNAL'
  | 'COLD_ENGINE'
  | 'DECEL_FUEL_CUT'
  | 'TRANSIENT_TPS';

export interface AfrFilterStats {
  accepted: number;
  coldSkipped: number;
  decelSkipped: number;
  transientSkipped: number;
  invalidSkipped: number;
}

export const EMPTY_FILTER_STATS: AfrFilterStats = {
  accepted: 0,
  coldSkipped: 0,
  decelSkipped: 0,
  transientSkipped: 0,
  invalidSkipped: 0,
};

export function isLeadOrGiornoEcu(ecuCode?: string): boolean {
  if (!ecuCode) return false;
  const family = getHondaFamilyFromCode(ecuCode);
  return family === 'LEAD_125' || family === 'GIORNO_125';
}

export function isScooterCvtEcu(ecuCode?: string): boolean {
  if (!ecuCode) return false;
  const family = getHondaFamilyFromCode(ecuCode);
  return (
    family === 'LEAD_125' ||
    family === 'GIORNO_125' ||
    family === 'CLICK_125' ||
    family === 'CLICK_150' ||
    family === 'CLICK_160' ||
    family === 'PCX_150' ||
    family === 'PCX_160'
  );
}

function mapNarrowbandVoltToAfr(volt: number): number {
  const v = Math.max(0, Math.min(1.2, volt));
  let afr: number;
  if (v <= 0.12) {
    afr = 16.2 - (v / 0.12) * 0.4; // 16.2 -> 15.8 (lean)
  } else if (v <= 0.45) {
    afr = 15.8 - ((v - 0.12) / 0.33) * 1.1; // 15.8 -> 14.7 (stoich)
  } else if (v <= 0.78) {
    afr = 14.7 - ((v - 0.45) / 0.33) * 1.7; // 14.7 -> 13.0 (power)
  } else {
    afr = 13.0 - Math.min(1, (v - 0.78) / 0.32) * 1.0; // 13.0 -> 12.0 (rich)
  }
  return Number(Math.max(10.5, Math.min(18.5, afr)).toFixed(2));
}

export function resolveCalibratedAfr(
  sample: LiveTelemetrySample,
  _mode?: O2CalibrationMode
): number {
  if (sample.afr <= 5) return 0;

  if (typeof sample.o2Voltage === 'number' && sample.o2Voltage > 0 && sample.o2Voltage <= 1.25) {
    return mapNarrowbandVoltToAfr(sample.o2Voltage);
  }
  return Number(Math.max(9.5, Math.min(20.0, sample.afr)).toFixed(2));
}

export function buildAfrGridAxes(
  profile: AfrGridProfile,
  mapData: MapTableData,
  revLimitRpm: number
): { cols: number[]; rows: number[] } {
  const rpmCeiling = Math.max(revLimitRpm || 10300, 8500);

  if (profile === 'MAP_DEFAULT') {
    return {
      cols: mapData.rpmBins,
      rows: mapData.tpsBins,
    };
  }

  if (profile === 'SCOOTER_ESP') {
    // Optimized for Honda Lead 125 & Giorno+ 125 CVT powerband:
    // Idle (1500-2200), CVT bite (3000-4000), Cruise (5000-6000), Pull/Top-end (7000-revLimit)
    const baseCols = [1500, 2200, 3000, 4000, 5000, 6000, 7000, 7800, 8500, 9100, 9700, rpmCeiling];
    const cols: number[] = [];
    for (let i = 0; i < baseCols.length; i++) {
      let val = baseCols[i];
      if (i === baseCols.length - 1) {
        val = rpmCeiling;
      } else if (val >= rpmCeiling) {
        const prev = cols[cols.length - 1] ?? 1500;
        val = Math.min(rpmCeiling - 50, prev + Math.max(150, Math.round((rpmCeiling - prev) / 2 / 50) * 50));
      }
      if (cols.length > 0 && val <= cols[cols.length - 1]) {
        val = cols[cols.length - 1] + 200;
      }
      cols.push(val);
    }
    return {
      cols,
      // Fine low/mid throttle steps critical for Lead & Giorno CVT response
      rows: [0, 5, 12, 25, 40, 60, 80, 100],
    };
  }

  // HIGH_RES 12x8
  const step = Math.round((rpmCeiling - 1000) / 11 / 50) * 50;
  return {
    cols: Array.from({ length: 12 }, (_, i) => Math.min(rpmCeiling, 1000 + i * step)),
    rows: [0, 15, 30, 45, 60, 75, 90, 100],
  };
}

export function evaluateSampleForAfrLog(
  sample: LiveTelemetrySample,
  prevSample: LiveTelemetrySample | null,
  filters: AfrCollectionFilters,
  o2Mode: O2CalibrationMode
): { accept: boolean; afr: number; reason: AfrSkipReason } {
  const calibratedAfr = resolveCalibratedAfr(sample, o2Mode);
  if (calibratedAfr <= 5 || calibratedAfr > 20.5 || sample.rpm < 700) {
    return { accept: false, afr: calibratedAfr, reason: 'INVALID_SIGNAL' };
  }

  // Reject cold-engine auto-choke enrichment before coolant reaches 65°C
  if (filters.filterColdEct && sample.ectC > 0 && sample.ectC < 65) {
    return { accept: false, afr: calibratedAfr, reason: 'COLD_ENGINE' };
  }

  // Reject CVT deceleration fuel-cut overrun (throttle closed at high RPM -> bogus lean >16.0)
  if (
    filters.filterDecelFuelCut &&
    sample.tpsPct <= 3 &&
    sample.rpm >= 2600 &&
    (calibratedAfr >= 16.0 || (sample.injectorMs > 0 && sample.injectorMs < 0.75))
  ) {
    return { accept: false, afr: calibratedAfr, reason: 'DECEL_FUEL_CUT' };
  }

  // Reject rapid TPS snap tip-in/tip-out gas-transit lag spikes (tight 250ms window for snappy AF realtime tracking)
  if (
    filters.filterTransientTps &&
    prevSample &&
    sample.timestamp > prevSample.timestamp &&
    sample.timestamp - prevSample.timestamp <= 250 &&
    Math.abs(sample.tpsPct - prevSample.tpsPct) >= 18
  ) {
    return { accept: false, afr: calibratedAfr, reason: 'TRANSIENT_TPS' };
  }

  return { accept: true, afr: calibratedAfr, reason: 'OK' };
}

export function computeSuggestedTrimDeltaPct(
  measuredAfr: number,
  targetAfr: number
): number {
  const safeTarget = Math.max(9.5, targetAfr);
  const rawPct = ((measuredAfr / safeTarget) - 1) * 100;
  return Math.max(-25, Math.min(25, Math.round(rawPct)));
}

export function getCellConfidenceLevel(count: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (count >= 12) return 'HIGH';
  if (count >= 4) return 'MEDIUM';
  return 'LOW';
}
