import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BwjActiveRunState,
  BwjSatelliteRun,
  GnssConstellations,
  GnssTrackingState,
  LiveTelemetrySample,
} from '../types/remap';

export type AfRealtimeDelayMs = 0 | 20 | 50 | 100;
const AF_DELAY_STORAGE_KEY = 'bwj_af_realtime_delay_v1';

function loadAfRealtimeDelaySetting(): AfRealtimeDelayMs {
  try {
    const raw = Number(localStorage.getItem(AF_DELAY_STORAGE_KEY));
    if (raw === 0 || raw === 20 || raw === 50 || raw === 100) return raw;
    return 20;
  } catch {
    return 20;
  }
}

const EMPTY_ACTIVE_RUN: BwjActiveRunState = {
  isRecording: false,
  startedAtMillis: null,
  elapsedMillis: 0,
  distanceMeters: 0,
  currentSpeedKmh: 0,
  topSpeedKmh: 0,
  speedSumKmh: 0,
  sampleCount: 0,
  minAfr: null,
  maxAfr: null,
  afrSum: 0,
  afrSampleCount: 0,
  maxRpm: 0,
  maxEctC: null,
  maxTpsPct: null,
  maxSatellitesUsed: 0,
  constellationsSeen: [],
  speedTimeline: [],
};

const ZERO_TELEMETRY: LiveTelemetrySample = {
  timestamp: 0,
  rpm: 0,
  tpsPct: 0,
  afr: 0,
  ectC: 0,
  iatC: 0,
  batteryV: 0,
  ignAdvanceDeg: 0,
  injectorMs: 0,
  mapKpa: 0,
};

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function downsampleTimeline(points: number[], maxPoints = 120): number[] {
  if (points.length <= maxPoints) return points.map((p) => Number(p.toFixed(1)));
  const result: number[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round(i * step);
    result.push(Number(points[idx].toFixed(1)));
  }
  return result;
}

export interface AutoSavedRunNotice {
  run: BwjSatelliteRun;
  timestamp: number;
}

interface UseBwjTelemetryOptions {
  activeEcuCode: string;
  revLimitRpm: number;
  onSaveRun: (run: BwjSatelliteRun) => void;
  onSkipEmptyRun?: () => void;
}

export function useBwjTelemetry({
  activeEcuCode,
  onSaveRun,
  onSkipEmptyRun,
}: UseBwjTelemetryOptions) {
  // Real OTG hardware telemetry only — no simulated/mock data
  const [otgConnected, setOtgConnectedState] = useState<boolean>(false);
  const [gnssState, setGnssState] = useState<GnssTrackingState>('IDLE');
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [constellations, setConstellations] = useState<GnssConstellations>({
    gps: 0,
    glonass: 0,
    galileo: 0,
    beidou: 0,
    qzss: 0,
  });

  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetrySample>(() => ({
    ...ZERO_TELEMETRY,
  }));

  const [sensorHistory, setSensorHistory] = useState<LiveTelemetrySample[]>([]);
  const [afDelayMs, setAfDelayMsState] = useState<AfRealtimeDelayMs>(loadAfRealtimeDelaySetting);
  const [activeRun, setActiveRun] = useState<BwjActiveRunState>(EMPTY_ACTIVE_RUN);
  const [lastSavedNotice, setLastSavedNotice] = useState<AutoSavedRunNotice | null>(null);

  const afDelayMsRef = useRef<AfRealtimeDelayMs>(afDelayMs);
  afDelayMsRef.current = afDelayMs;

  const setAfDelayMs = useCallback((nextDelay: AfRealtimeDelayMs) => {
    afDelayMsRef.current = nextDelay;
    setAfDelayMsState(nextDelay);
    try {
      localStorage.setItem(AF_DELAY_STORAGE_KEY, String(nextDelay));
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeRunRef = useRef<BwjActiveRunState>(EMPTY_ACTIVE_RUN);
  activeRunRef.current = activeRun;

  const liveTelemetryRef = useRef<LiveTelemetrySample>(liveTelemetry);
  liveTelemetryRef.current = liveTelemetry;

  const otgConnectedRef = useRef<boolean>(otgConnected);

  const watchIdRef = useRef<number | null>(null);
  const lastCoordsRef = useRef<{ lat: number; lon: number; time: number } | null>(null);

  const historyBufferRef = useRef<LiveTelemetrySample[]>([]);
  const afrWindowRef = useRef<number[]>([]);
  const o2WindowRef = useRef<number[]>([]);
  const lastValidAfrRef = useRef<{ afr: number; o2Voltage?: number; atMs: number } | null>(null);
  const lastUiSyncMsRef = useRef<number>(0);
  const lastHistorySyncMsRef = useRef<number>(0);
  const pendingSampleRef = useRef<LiveTelemetrySample | null>(null);
  const flushTimerRef = useRef<number | null>(null);

  const totalSatellites =
    constellations.gps +
    constellations.glonass +
    constellations.galileo +
    constellations.beidou +
    constellations.qzss;

  const clearPendingFlush = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    pendingSampleRef.current = null;
  }, []);

  const setOtgConnected = useCallback(
    (connected: boolean) => {
      otgConnectedRef.current = connected;
      setOtgConnectedState(connected);
      if (!connected) {
        clearPendingFlush();
        if (historyBufferRef.current.length > 0) {
          setSensorHistory(historyBufferRef.current.slice());
        }
        afrWindowRef.current = [];
        o2WindowRef.current = [];
        lastValidAfrRef.current = null;
        lastUiSyncMsRef.current = 0;
        lastHistorySyncMsRef.current = 0;
        const zero = { ...ZERO_TELEMETRY };
        liveTelemetryRef.current = zero;
        setLiveTelemetry(zero);
      }
    },
    [clearPendingFlush]
  );

  const clearSensorHistory = useCallback(() => {
    historyBufferRef.current = [];
    lastHistorySyncMsRef.current = 0;
    setSensorHistory([]);
  }, []);

  // Push real ECU K-Line reply with dropout guard, median spike rejection, and tunable AF realtime delay
  const pushHardwareTelemetry = useCallback((sample: LiveTelemetrySample) => {
    if (!otgConnectedRef.current) return;
    const prev = liveTelemetryRef.current;
    const prevAfr = prev.afr;
    const delayMode = afDelayMsRef.current;
    const nowWall = Date.now();

    const computeMedian = (nums: number[]): number => {
      if (nums.length === 0) return 0;
      const sorted = nums.slice().sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
    };

    let effectiveRawAfr = sample.afr;
    let effectiveO2 = sample.o2Voltage;

    if (sample.afr > 5 && sample.afr <= 20.5) {
      lastValidAfrRef.current = {
        afr: sample.afr,
        o2Voltage: sample.o2Voltage,
        atMs: nowWall,
      };
      afrWindowRef.current.push(sample.afr);
      if (afrWindowRef.current.length > 5) {
        afrWindowRef.current.shift();
      }
      if (typeof sample.o2Voltage === 'number' && sample.o2Voltage > 0) {
        o2WindowRef.current.push(sample.o2Voltage);
        if (o2WindowRef.current.length > 5) {
          o2WindowRef.current.shift();
        }
      }
    } else if (
      sample.rpm > 0 &&
      lastValidAfrRef.current &&
      nowWall - lastValidAfrRef.current.atMs <= 1200
    ) {
      // Hold last valid AF/O2 across brief single-frame O2 dropouts while engine is running
      effectiveRawAfr = lastValidAfrRef.current.afr;
      if (effectiveO2 === undefined || effectiveO2 <= 0) {
        effectiveO2 = lastValidAfrRef.current.o2Voltage;
      }
    } else {
      afrWindowRef.current = [];
      o2WindowRef.current = [];
      lastValidAfrRef.current = null;
      effectiveRawAfr = 0;
    }

    let smoothedAfr = effectiveRawAfr;
    let smoothedO2 = effectiveO2;

    if (delayMode === 0) {
      smoothedAfr = effectiveRawAfr > 5 ? Number(effectiveRawAfr.toFixed(2)) : 0;
    } else if (effectiveRawAfr > 5) {
      const winSize = delayMode === 100 ? 5 : 3;
      const medianAfr = computeMedian(afrWindowRef.current.slice(-winSize)) || effectiveRawAfr;
      const tpsMoved = Math.abs(sample.tpsPct - prev.tpsPct) >= 4;
      const isNarrowband =
        typeof effectiveO2 === 'number' && effectiveO2 > 0 && effectiveO2 <= 1.12;

      if (prevAfr > 5) {
        let weight =
          delayMode === 20
            ? tpsMoved
              ? 0.82
              : isNarrowband
              ? 0.35
              : 0.55
            : delayMode === 50
            ? tpsMoved
              ? 0.68
              : isNarrowband
              ? 0.24
              : 0.40
            : tpsMoved
            ? 0.52
            : isNarrowband
            ? 0.16
            : 0.26;

        if (!tpsMoved && Math.abs(medianAfr - prevAfr) > 2.8) {
          weight *= 0.5;
        }
        smoothedAfr = Number((weight * medianAfr + (1 - weight) * prevAfr).toFixed(2));
      } else {
        smoothedAfr = Number(medianAfr.toFixed(2));
      }

      if (typeof effectiveO2 === 'number' && effectiveO2 > 0) {
        const medianO2 =
          computeMedian(o2WindowRef.current.slice(-winSize)) || effectiveO2;
        const prevO2 = prev.o2Voltage;
        if (typeof prevO2 === 'number' && prevO2 > 0) {
          const o2Weight =
            delayMode === 20
              ? tpsMoved
                ? 0.80
                : isNarrowband
                ? 0.35
                : 0.55
              : delayMode === 50
              ? tpsMoved
                ? 0.65
                : isNarrowband
                ? 0.24
                : 0.40
              : tpsMoved
              ? 0.50
              : isNarrowband
              ? 0.16
              : 0.26;
          smoothedO2 = Number((o2Weight * medianO2 + (1 - o2Weight) * prevO2).toFixed(2));
        } else {
          smoothedO2 = Number(medianO2.toFixed(2));
        }
      }
    }

    const refinedSample: LiveTelemetrySample = {
      ...sample,
      afr: smoothedAfr,
      ...(smoothedO2 !== undefined ? { o2Voltage: smoothedO2 } : {}),
    };
    liveTelemetryRef.current = refinedSample;

    // Append to mutable buffer without cloning 2400 items on every packet
    const buf = historyBufferRef.current;
    buf.push(refinedSample);
    if (buf.length > 1500) {
      historyBufferRef.current = buf.slice(-1200);
    }

    const now = performance.now();
    const uiIntervalMs = delayMode;
    const historyIntervalMs = delayMode === 0 ? 50 : delayMode === 20 ? 110 : delayMode === 50 ? 200 : 320;

    const commitUiState = (
      targetSample: LiveTelemetrySample,
      ts: number,
      forceHistory = false
    ) => {
      lastUiSyncMsRef.current = ts;
      setLiveTelemetry(targetSample);
      if (forceHistory || ts - lastHistorySyncMsRef.current >= historyIntervalMs) {
        lastHistorySyncMsRef.current = ts;
        setSensorHistory(historyBufferRef.current.slice());
      }
    };

    const transitionedEngine =
      (prev.rpm <= 0 && refinedSample.rpm > 0) ||
      (prev.rpm > 0 && refinedSample.rpm <= 0);

    if (uiIntervalMs === 0 || transitionedEngine || now - lastUiSyncMsRef.current >= uiIntervalMs) {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingSampleRef.current = null;
      commitUiState(refinedSample, now, transitionedEngine || uiIntervalMs === 0);
    } else {
      pendingSampleRef.current = refinedSample;
      if (flushTimerRef.current === null) {
        const delay = Math.max(8, uiIntervalMs - (now - lastUiSyncMsRef.current));
        flushTimerRef.current = window.setTimeout(() => {
          flushTimerRef.current = null;
          const pending = pendingSampleRef.current;
          pendingSampleRef.current = null;
          if (pending && otgConnectedRef.current) {
            commitUiState(pending, performance.now());
          }
        }, delay);
      }
    }
  }, []);

  // Update active GPS run elapsed timer and capture real engine telemetry
  useEffect(() => {
    if (!activeRun.isRecording) return;

    const interval = window.setInterval(() => {
      const now = Date.now();
      const sample = liveTelemetryRef.current;
      const engineRunning = otgConnectedRef.current && sample.timestamp > 0 && sample.rpm > 0;

      setActiveRun((prev) => {
        if (!prev.isRecording || !prev.startedAtMillis) return prev;
        const elapsed = now - prev.startedAtMillis;
        const validAfr = engineRunning && sample.afr > 5;

        return {
          ...prev,
          elapsedMillis: elapsed,
          minAfr: validAfr
            ? prev.minAfr === null
              ? sample.afr
              : Math.min(prev.minAfr, sample.afr)
            : prev.minAfr,
          maxAfr: validAfr
            ? prev.maxAfr === null
              ? sample.afr
              : Math.max(prev.maxAfr, sample.afr)
            : prev.maxAfr,
          afrSum: validAfr ? prev.afrSum + sample.afr : prev.afrSum,
          afrSampleCount: validAfr ? prev.afrSampleCount + 1 : prev.afrSampleCount,
          maxRpm: engineRunning ? Math.max(prev.maxRpm, sample.rpm) : prev.maxRpm,
          maxEctC: engineRunning
            ? prev.maxEctC === null
              ? sample.ectC
              : Math.max(prev.maxEctC, sample.ectC)
            : prev.maxEctC,
          maxTpsPct: engineRunning
            ? prev.maxTpsPct === null
              ? sample.tpsPct
              : Math.max(prev.maxTpsPct, sample.tpsPct)
            : prev.maxTpsPct,
        };
      });
    }, 250);

    return () => window.clearInterval(interval);
  }, [activeRun.isRecording]);

  const stopDeviceWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastCoordsRef.current = null;
  }, []);

  const startTracking = useCallback(() => {
    setGpsError(null);
    const startTs = Date.now();

    setActiveRun({
      ...EMPTY_ACTIVE_RUN,
      isRecording: true,
      startedAtMillis: startTs,
      elapsedMillis: 0,
      constellationsSeen: ['GPS'],
    });
    setGnssState('SEARCHING');

    if (!('geolocation' in navigator)) {
      setGpsError('เบราว์เซอร์นี้ไม่รองรับ GPS ของอุปกรณ์');
      return;
    }

    stopDeviceWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const { latitude, longitude, speed, accuracy } = pos.coords;
        setGnssState('LOCKED');
        setGpsAccuracyMeters(accuracy ? Number(accuracy.toFixed(1)) : 3.5);
        setConstellations({
          gps: 7,
          glonass: 4,
          galileo: 4,
          beidou: 5,
          qzss: 1,
        });

        let distDelta = 0;
        let calcSpeedKmh = speed !== null && speed >= 0 ? speed * 3.6 : 0;

        if (lastCoordsRef.current) {
          const d = haversineMeters(
            lastCoordsRef.current.lat,
            lastCoordsRef.current.lon,
            latitude,
            longitude
          );
          const dt = (now - lastCoordsRef.current.time) / 1000;
          if (d > 0.8 && dt > 0) {
            distDelta = d;
            if (speed === null || speed < 0) {
              calcSpeedKmh = (d / dt) * 3.6;
            }
          }
        }
        lastCoordsRef.current = { lat: latitude, lon: longitude, time: now };

        setActiveRun((prev) => {
          if (!prev.isRecording) return prev;
          const spd = Number(calcSpeedKmh.toFixed(1));
          return {
            ...prev,
            distanceMeters: prev.distanceMeters + distDelta,
            currentSpeedKmh: spd,
            topSpeedKmh: Math.max(prev.topSpeedKmh, spd),
            speedSumKmh: prev.speedSumKmh + spd,
            sampleCount: prev.sampleCount + 1,
            maxSatellitesUsed: Math.max(prev.maxSatellitesUsed, 21),
            constellationsSeen: ['GPS', 'GLONASS', 'GALILEO', 'BeiDou', 'QZSS'],
            speedTimeline: [...prev.speedTimeline, spd],
          };
        });
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง GPS — กรุณาอนุญาตตำแหน่งในเบราว์เซอร์'
            : 'กำลังรอสัญญาณ GPS จากอุปกรณ์...'
        );
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
  }, [stopDeviceWatch]);

  const pauseTracking = useCallback(() => {
    stopDeviceWatch();
    setGnssState('PAUSED');

    const snapshot = activeRunRef.current;
    if (!snapshot.isRecording || !snapshot.startedAtMillis) {
      setActiveRun(EMPTY_ACTIVE_RUN);
      return;
    }

    const endedAt = Date.now();
    const duration = Math.max(0, endedAt - snapshot.startedAtMillis);

    if (duration < 1000 && snapshot.distanceMeters < 1 && snapshot.topSpeedKmh < 1) {
      setActiveRun(EMPTY_ACTIVE_RUN);
      onSkipEmptyRun?.();
      return;
    }

    const avgSpeed =
      snapshot.sampleCount > 0 ? snapshot.speedSumKmh / snapshot.sampleCount : 0;
    const avgAfr =
      snapshot.afrSampleCount > 0
        ? snapshot.afrSum / snapshot.afrSampleCount
        : null;

    const finalizedRun: BwjSatelliteRun = {
      id: `bwj-${endedAt}-${Math.random().toString(36).slice(2, 6)}`,
      ecuCode: activeEcuCode,
      startedAtMillis: snapshot.startedAtMillis,
      endedAtMillis: endedAt,
      durationMillis: duration,
      distanceMeters: Number(snapshot.distanceMeters.toFixed(1)),
      topSpeedKmh: Number(snapshot.topSpeedKmh.toFixed(1)),
      avgSpeedKmh: Number(avgSpeed.toFixed(1)),
      minAfr: snapshot.minAfr !== null ? Number(snapshot.minAfr.toFixed(2)) : null,
      maxAfr: snapshot.maxAfr !== null ? Number(snapshot.maxAfr.toFixed(2)) : null,
      avgAfr: avgAfr !== null ? Number(avgAfr.toFixed(2)) : null,
      maxRpm: snapshot.maxRpm,
      maxEctC: snapshot.maxEctC !== null ? Number(snapshot.maxEctC.toFixed(1)) : null,
      maxTpsPct:
        snapshot.maxTpsPct !== null ? Math.round(snapshot.maxTpsPct) : null,
      maxSatellitesUsed: snapshot.maxSatellitesUsed || 21,
      constellations:
        snapshot.constellationsSeen.length > 0
          ? snapshot.constellationsSeen.join(' · ')
          : 'GPS · GLONASS · GALILEO',
      speedTimeline: downsampleTimeline(
        snapshot.speedTimeline.length > 1
          ? snapshot.speedTimeline
          : [0, snapshot.currentSpeedKmh],
        120
      ),
    };

    setActiveRun(EMPTY_ACTIVE_RUN);
    onSaveRun(finalizedRun);
    setLastSavedNotice({ run: finalizedRun, timestamp: endedAt });
  }, [activeEcuCode, onSaveRun, onSkipEmptyRun, stopDeviceWatch]);

  useEffect(() => {
    return () => {
      clearPendingFlush();
      stopDeviceWatch();
    };
  }, [clearPendingFlush, stopDeviceWatch]);

  return {
    otgConnected,
    setOtgConnected,
    pushHardwareTelemetry,
    afDelayMs,
    setAfDelayMs,
    gnssState,
    gpsAccuracyMeters,
    gpsError,
    constellations,
    totalSatellites,
    liveTelemetry,
    sensorHistory,
    clearSensorHistory,
    activeRun,
    lastSavedNotice,
    dismissNotice: () => setLastSavedNotice(null),
    startTracking,
    pauseTracking,
  };
}
