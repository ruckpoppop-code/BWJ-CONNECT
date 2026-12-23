import type { LiveTelemetrySample } from '../types/remap';

/**
 * Generates realistic Honda CVT / ECU telemetry frames exclusively for
 * explicit user-triggered "Wireless Simulation Mode" UI testing.
 */
export function generateSimulatedWirelessSample(
  elapsedMs: number,
  revLimitRpm: number
): LiveTelemetrySample {
  const ceiling = Math.max(8500, Math.min(13000, revLimitRpm || 10200));
  const tSec = (elapsedMs / 1000) % 18;
  const microJitter = Math.sin(elapsedMs * 0.017) * 45 + Math.cos(elapsedMs * 0.031) * 25;

  let rpm = 1650;
  let tpsPct = 1;
  let afr = 14.5;
  let o2Voltage = 0.48;
  let mapKpa = 34;

  if (tSec < 2.5) {
    // Smooth idle
    rpm = 1650 + microJitter * 0.6;
    tpsPct = 0.8 + Math.max(0, Math.sin(tSec * 2) * 0.6);
    afr = 14.4 + Math.sin(tSec * 3.1) * 0.25;
    o2Voltage = 0.46 + Math.sin(tSec * 3.1) * 0.14;
    mapKpa = 33;
  } else if (tSec < 6.0) {
    // Progressive throttle roll-on
    const p = (tSec - 2.5) / 3.5;
    rpm = 1700 + p * (ceiling * 0.56 - 1700) + microJitter;
    tpsPct = 5 + p * 50;
    afr = 14.1 - p * 0.9 + Math.sin(tSec * 4) * 0.15;
    o2Voltage = 0.62 + p * 0.18;
    mapKpa = Math.round(38 + p * 46);
  } else if (tSec < 11.0) {
    // Full WOT pull toward rev limit
    const p = (tSec - 6.0) / 5.0;
    const peakRpm = ceiling * 0.94;
    rpm = ceiling * 0.56 + p * (peakRpm - ceiling * 0.56) + microJitter * 1.2;
    tpsPct = 72 + Math.min(28, p * 36);
    afr = 12.75 + Math.sin(tSec * 5.2) * 0.18;
    o2Voltage = 0.86 + Math.sin(tSec * 4.7) * 0.04;
    mapKpa = Math.round(88 + Math.min(11, p * 12));
  } else if (tSec < 14.0) {
    // Decel / closed throttle engine brake
    const p = (tSec - 11.0) / 3.0;
    const startRpm = ceiling * 0.92;
    rpm = startRpm - p * (startRpm - 3400) + microJitter * 0.8;
    tpsPct = 0.5;
    afr = 15.2 + Math.sin(tSec * 2.5) * 0.3;
    o2Voltage = 0.18 + Math.sin(tSec * 2.5) * 0.06;
    mapKpa = 27;
  } else {
    // Steady mid-range cruise
    const p = (tSec - 14.0) / 4.0;
    rpm = 3400 + Math.sin(p * Math.PI) * 2100 + microJitter;
    tpsPct = 18 + Math.sin(p * Math.PI) * 18;
    afr = 13.7 + Math.cos(tSec * 3.4) * 0.25;
    o2Voltage = 0.58 + Math.cos(tSec * 3.4) * 0.1;
    mapKpa = 58;
  }

  const clampedRpm = Math.max(900, Math.min(ceiling, Math.round(rpm)));
  const clampedTps = Math.max(0, Math.min(100, Number(tpsPct.toFixed(1))));
  const clampedAfr = Math.max(10.8, Math.min(17.5, Number(afr.toFixed(2))));
  const ignAdvanceDeg = Number(
    Math.max(10, Math.min(34, 11 + (clampedRpm / ceiling) * 19 - clampedTps * 0.04)).toFixed(1)
  );
  const injectorMs = Number(
    Math.max(1.6, Math.min(6.4, 1.7 + (clampedTps / 100) * 3.4 + (clampedRpm / ceiling) * 0.9)).toFixed(2)
  );

  return {
    timestamp: Date.now(),
    rpm: clampedRpm,
    tpsPct: clampedTps,
    afr: clampedAfr,
    ectC: Number((83.4 + Math.sin(elapsedMs * 0.0005) * 0.8).toFixed(1)),
    iatC: 34.2,
    batteryV: Number((13.9 + Math.sin(elapsedMs * 0.0011) * 0.15).toFixed(1)),
    ignAdvanceDeg,
    injectorMs,
    mapKpa,
    o2Voltage: Number(Math.max(0.08, Math.min(0.95, o2Voltage)).toFixed(2)),
  };
}
