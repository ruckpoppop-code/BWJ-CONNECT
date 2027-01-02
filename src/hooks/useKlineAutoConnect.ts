import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveKlineHeader,
  AttachInfoResult,
  ChecksumValidationResult,
  FlashProgressEvent,
  HondaEcuFlasher,
  KlineHeaderMode,
  KlineLinkAdapter,
  ReadRomResult,
} from '../lib/hondaEcuFlash';
import {
  BrowserNetworkInfo,
  getAuthorizedSerialPorts,
  getAuthorizedUsbDevices,
  getBrowserNetworkInfo,
  isFeatureAllowedInContext,
  isSupportedUsbVendor,
  isWebBluetoothSupported,
  isWebSerialSupported,
  isWebUsbSupported,
  NavigatorWithSerial,
  NavigatorWithUsb,
  parseHexStringToBytes,
  SerialPortLike,
  UsbDeviceLike,
  WebBluetoothKlineTransport,
  WebSerialKlineTransport,
  WebUsbKlineTransport,
  WifiProtocolMode,
  WifiSocketKlineTransport,
  WirelessPacketEvent,
} from '../lib/klineTransport';

import type { DtcFaultCode, LiveTelemetrySample } from '../types/remap';

const AUTO_CONNECT_STORAGE_KEY = 'bwj_kline_auto_connect_v1';
const HEADER_MODE_STORAGE_KEY = 'bwj_kline_header_mode_v1';
const WIFI_ENDPOINT_STORAGE_KEY = 'bwj_wifi_endpoint_v1';
const WIFI_MODE_STORAGE_KEY = 'bwj_wifi_mode_v1';

export type ConnectionTransportType =
  | 'NONE'
  | 'USB_OTG'
  | 'SERIAL'
  | 'BLUETOOTH'
  | 'WIFI';

export interface WirelessStats {
  connectionType: ConnectionTransportType;
  rxBytes: number;
  txBytes: number;
  packetCount: number;
  packetsPerSec: number;
  latencyMs: number | null;
  bleServiceUuid: string | null;
  bleBatteryPct: number | null;
  lastPacketAt: number | null;
  lastTelemetry: LiveTelemetrySample | null;
  bluetoothSupported: boolean;
  bluetoothAllowed: boolean;
  browserNetInfo: BrowserNetworkInfo;
}

function loadWifiEndpointSetting(): string {
  try {
    return localStorage.getItem(WIFI_ENDPOINT_STORAGE_KEY) || 'ws://192.168.4.1:81';
  } catch {
    return 'ws://192.168.4.1:81';
  }
}

function loadWifiModeSetting(): WifiProtocolMode {
  try {
    const raw = localStorage.getItem(WIFI_MODE_STORAGE_KEY);
    return raw === 'HTTP' ? 'HTTP' : 'WS';
  } catch {
    return 'WS';
  }
}

function loadAutoConnectSetting(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_CONNECT_STORAGE_KEY);
    if (raw === null) return true; // Default ON: work automatically
    return raw === 'true';
  } catch {
    return true;
  }
}

function loadHeaderModeSetting(): KlineHeaderMode {
  try {
    const raw = localStorage.getItem(HEADER_MODE_STORAGE_KEY);
    if (raw === '0x72' || raw === '0x7E' || raw === 'auto') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export interface KlineLogEntry {
  type: 'info' | 'error' | 'ok';
  text: string;
}

interface UseKlineAutoConnectOptions {
  onEcmInfoRead?: (info: AttachInfoResult) => void;
  onHardwareConnectionChange?: (connected: boolean) => void;
  onLiveTelemetry?: (sample: LiveTelemetrySample) => void;
}

export function useKlineAutoConnect({
  onEcmInfoRead,
  onHardwareConnectionChange,
  onLiveTelemetry,
}: UseKlineAutoConnectOptions = {}) {
  const [autoConnectEnabled, setAutoConnectEnabled] = useState<boolean>(
    loadAutoConnectSetting
  );
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isAutoScanning, setIsAutoScanning] = useState<boolean>(false);
  const [isBusyReading, setIsBusyReading] = useState<boolean>(false);
  const [isReadingRom, setIsReadingRom] = useState<boolean>(false);
  const [isFlashing, setIsFlashing] = useState<boolean>(false);
  const [isAntiSleepActive, setIsAntiSleepActive] = useState<boolean>(false);
  const [debugMode, setDebugModeState] = useState<boolean>(false);
  const [isScanningDtc, setIsScanningDtc] = useState<boolean>(false);
  const [isClearingDtc, setIsClearingDtc] = useState<boolean>(false);
  const [dtcScanMessage, setDtcScanMessage] = useState<string | null>(null);
  const [deviceLabel, setDeviceLabel] = useState<string>('');
  const [ecmInfo, setEcmInfo] = useState<AttachInfoResult | null>(null);
  const [progress, setProgress] = useState<FlashProgressEvent | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [logs, setLogs] = useState<KlineLogEntry[]>([]);
  const [headerMode, setHeaderMode] = useState<KlineHeaderMode>(
    loadHeaderModeSetting
  );
  const [activeHeader, setActiveHeader] = useState<ActiveKlineHeader>(() => {
    const saved = loadHeaderModeSetting();
    return saved === '0x7E' ? '0x7E' : '0x72';
  });
  const [connectionType, setConnectionType] =
    useState<ConnectionTransportType>('NONE');
  const [wifiEndpoint, setWifiEndpoint] = useState<string>(
    loadWifiEndpointSetting
  );
  const [wifiProtocolMode, setWifiProtocolMode] = useState<WifiProtocolMode>(
    loadWifiModeSetting
  );
  const [wirelessKlineBridgeMode, setWirelessKlineBridgeMode] =
    useState<boolean>(false);
  const [recentPackets, setRecentPackets] = useState<WirelessPacketEvent[]>([]);
  const [wirelessStats, setWirelessStats] = useState<WirelessStats>(() => ({
    connectionType: 'NONE',
    rxBytes: 0,
    txBytes: 0,
    packetCount: 0,
    packetsPerSec: 0,
    latencyMs: null,
    bleServiceUuid: null,
    bleBatteryPct: null,
    lastPacketAt: null,
    lastTelemetry: null,
    bluetoothSupported: isWebBluetoothSupported(),
    bluetoothAllowed: isFeatureAllowedInContext('bluetooth'),
    browserNetInfo: getBrowserNetworkInfo(),
  }));

  const transportRef = useRef<
    | WebSerialKlineTransport
    | WebUsbKlineTransport
    | WebBluetoothKlineTransport
    | WifiSocketKlineTransport
    | null
  >(null);
  const flasherRef = useRef<HondaEcuFlasher | null>(null);
  const connectingLockRef = useRef<boolean>(false);
  const manualConnectingRef = useRef<boolean>(false);
  const connectEpochRef = useRef<number>(0);
  const inFlightOpenPromiseRef = useRef<Promise<boolean> | null>(null);
  const inFlightIsAutoRef = useRef<boolean>(false);
  const isBusyPortRef = useRef<boolean>(false);
  const flashAbortedRef = useRef<boolean>(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const pollPromiseRef = useRef<Promise<void> | null>(null);
  const pollEpochRef = useRef<number>(0);
  const autoRetryCooldownRef = useRef<number>(0);
  const autoConnectRef = useRef<boolean>(autoConnectEnabled);
  autoConnectRef.current = autoConnectEnabled;
  const ecmInfoRef = useRef<AttachInfoResult | null>(ecmInfo);
  ecmInfoRef.current = ecmInfo;
  const lastAutoWakeRef = useRef<number>(0);
  const packetWindowCountRef = useRef<number>(0);
  const recentPacketsBufferRef = useRef<WirelessPacketEvent[]>([]);
  const pendingWirelessMetaRef = useRef<{
    rxBytesDelta: number;
    txBytesDelta: number;
    packetCountDelta: number;
    lastPacketAt: number | null;
    lastTelemetry: LiveTelemetrySample | null;
  }>({
    rxBytesDelta: 0,
    txBytesDelta: 0,
    packetCountDelta: 0,
    lastPacketAt: null,
    lastTelemetry: null,
  });
  const lastWirelessFlushMsRef = useRef<number>(0);
  const wirelessFlushTimerRef = useRef<number | null>(null);

  const pauseLivePollBeforePortOp = useCallback(async () => {
    isBusyPortRef.current = true;
    pollEpochRef.current += 1;
    const inflight = pollPromiseRef.current;
    if (inflight) {
      await Promise.race([
        inflight.catch(() => {}),
        new Promise<void>((r) => setTimeout(r, 2500)),
      ]);
    }
  }, []);

  const onEcmInfoReadRef = useRef(onEcmInfoRead);
  onEcmInfoReadRef.current = onEcmInfoRead;
  const onHwChangeRef = useRef(onHardwareConnectionChange);
  onHwChangeRef.current = onHardwareConnectionChange;
  const onLiveTelemetryRef = useRef(onLiveTelemetry);
  onLiveTelemetryRef.current = onLiveTelemetry;

  useEffect(() => {
    try {
      localStorage.setItem(
        AUTO_CONNECT_STORAGE_KEY,
        String(autoConnectEnabled)
      );
    } catch {
      // ignore storage failure
    }
  }, [autoConnectEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(WIFI_ENDPOINT_STORAGE_KEY, wifiEndpoint);
    } catch {
      // ignore storage failure
    }
  }, [wifiEndpoint]);

  useEffect(() => {
    try {
      localStorage.setItem(WIFI_MODE_STORAGE_KEY, wifiProtocolMode);
    } catch {
      // ignore storage failure
    }
  }, [wifiProtocolMode]);

  const refreshSignalInfo = useCallback(() => {
    setWirelessStats((prev) => ({
      ...prev,
      bluetoothSupported: isWebBluetoothSupported(),
      bluetoothAllowed: isFeatureAllowedInContext('bluetooth'),
      browserNetInfo: getBrowserNetworkInfo(),
    }));
  }, []);

  useEffect(() => {
    const handleOnline = () => refreshSignalInfo();
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOnline);
    const navConn = (
      navigator as Navigator & {
        connection?: EventTarget;
        mozConnection?: EventTarget;
        webkitConnection?: EventTarget;
      }
    );
    const conn = navConn.connection || navConn.mozConnection || navConn.webkitConnection;
    conn?.addEventListener?.('change', handleOnline);

    const rateTimer = window.setInterval(() => {
      const pps = packetWindowCountRef.current;
      packetWindowCountRef.current = 0;
      const t = transportRef.current;
      if (!t?.isOpen && pps === 0) return;
      setWirelessStats((prev) => ({
        ...prev,
        packetsPerSec: pps,
        latencyMs:
          t instanceof WifiSocketKlineTransport ? t.latencyMs : prev.latencyMs,
        browserNetInfo: getBrowserNetworkInfo(),
      }));
    }, 1000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOnline);
      conn?.removeEventListener?.('change', handleOnline);
      window.clearInterval(rateTimer);
      if (wirelessFlushTimerRef.current !== null) {
        window.clearTimeout(wirelessFlushTimerRef.current);
        wirelessFlushTimerRef.current = null;
      }
    };
  }, [refreshSignalInfo]);

  const appendLog = useCallback(
    (type: KlineLogEntry['type'], text: string) => {
      const time = new Date().toLocaleTimeString('th-TH', { hour12: false });
      setLogs((prev) =>
        [{ type, text: `[${time}] ${text}` }, ...prev].slice(0, 150)
      );
    },
    []
  );

  const debugModeRef = useRef<boolean>(debugMode);
  debugModeRef.current = debugMode;
  const headerModeRef = useRef<KlineHeaderMode>(headerMode);
  headerModeRef.current = headerMode;
  const lastLiveDebugLogAtRef = useRef<number>(0);

  const setDebugMode = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      const next =
        typeof value === 'function' ? value(debugModeRef.current) : value;
      debugModeRef.current = next;
      flasherRef.current?.setDebug(next);
      setDebugModeState(next);
    },
    []
  );

  useEffect(() => {
    flasherRef.current?.setDebug(debugMode);
  }, [debugMode]);

  useEffect(() => {
    try {
      localStorage.setItem(HEADER_MODE_STORAGE_KEY, headerMode);
    } catch {
      // ignore storage failure
    }
    flasherRef.current?.setHeaderMode(headerMode);
    if (headerMode === '0x72' || headerMode === '0x7E') {
      setActiveHeader(headerMode);
    }
  }, [headerMode]);

  const attachFlasherListeners = useCallback(
    (link: KlineLinkAdapter) => {
      const flasher = new HondaEcuFlasher(link);
      flasher.setDebug(debugModeRef.current);
      flasher.setHeaderMode(headerModeRef.current);
      flasher.on('status', (msg) => appendLog('info', `สถานะ: ${msg}`));
      flasher.on('header', (hdr) => setActiveHeader(hdr));
      flasher.on('debug', (msg) => {
        const isLivePollFrame =
          !isBusyPortRef.current &&
          (msg.includes('TX >> 72 07 72 17') ||
            msg.includes('TX >> 72 07 72 11') ||
            msg.includes('72 17 00') ||
            msg.includes('72 11 00'));
        if (isLivePollFrame) {
          const now = Date.now();
          if (now - lastLiveDebugLogAtRef.current < 3000) return;
          lastLiveDebugLogAtRef.current = now;
        }
        appendLog('info', `[DEBUG] ${msg}`);
      });
      flasher.on('error', (msg) => {
        setLastError(msg);
        appendLog('error', `ผิดพลาด: ${msg}`);
      });
      flasher.on('progress', (ev) => setProgress(ev));
      flasher.on('complete', (ok) => {
        setIsFlashing(false);
        appendLog(
          ok ? 'ok' : 'error',
          ok
            ? 'อัดไฟล์สำเร็จ! กรุณาปิด-เปิดสวิตช์กุญแจ'
            : 'อัดไฟล์ล้มเหลว หรือถูกยกเลิก'
        );
      });
      flasherRef.current = flasher;
      return flasher;
    },
    [appendLog]
  );

  const openAndWakeTransport = useCallback(
    async (
      mode: 'SERIAL' | 'USB' | 'USB_ALL',
      existingPort?: SerialPortLike,
      existingDevice?: UsbDeviceLike,
      isAuto = false
    ): Promise<boolean> => {
      if (isAuto) {
        if (connectingLockRef.current || manualConnectingRef.current) return false;
      } else {
        if (manualConnectingRef.current) return false;
      }

      const previousAutoPromise =
        !isAuto && inFlightIsAutoRef.current ? inFlightOpenPromiseRef.current : null;

      pollEpochRef.current += 1;
      const myEpoch = ++connectEpochRef.current;
      connectingLockRef.current = true;
      inFlightIsAutoRef.current = isAuto;
      if (!isAuto) {
        manualConnectingRef.current = true;
      }
      setLastError(null);
      if (isAuto) {
        setIsAutoScanning(true);
      }

      const executeOpen = async (): Promise<boolean> => {
        try {
          // Close any previous open transport without awaiting before requestPort/requestDevice
          // so Chrome preserves synchronous transient user activation on click.
          const previousTransport = transportRef.current;
          let pendingDisconnect: Promise<void> | null = null;
          if (previousTransport) {
            transportRef.current = null;
            if (existingPort || existingDevice) {
              await previousTransport.disconnect();
              await new Promise((r) => setTimeout(r, 80));
            } else {
              pendingDisconnect = previousTransport.disconnect();
            }
          }

          const waitBeforeOpen =
            pendingDisconnect || previousAutoPromise
              ? async () => {
                  if (pendingDisconnect) {
                    await pendingDisconnect.catch(() => {});
                  }
                  if (previousAutoPromise) {
                    await previousAutoPromise.catch(() => {});
                  }
                  await new Promise((r) => setTimeout(r, 80));
                }
              : undefined;

          appendLog(
            'info',
            isAuto
              ? 'ตรวจพบสายจูน — กำลังเชื่อมต่ออัตโนมัติ 10400 bps...'
              : 'กำลังเปิดพอร์ต 10400 bps...'
          );

          const transport =
            mode === 'SERIAL'
              ? new WebSerialKlineTransport()
              : new WebUsbKlineTransport();

          if (mode === 'SERIAL') {
            await (transport as WebSerialKlineTransport).connect(existingPort);
            if (waitBeforeOpen) {
              await waitBeforeOpen();
            }
          } else {
            await (transport as WebUsbKlineTransport).connect(
              existingDevice,
              mode === 'USB_ALL',
              waitBeforeOpen
            );
          }

          if (connectEpochRef.current !== myEpoch) {
            void transport.disconnect();
            return false;
          }

          transportRef.current = transport;
          setConnectionType(mode === 'SERIAL' ? 'SERIAL' : 'USB_OTG');
          setIsConnected(true);
          setDeviceLabel(transport.deviceLabel);
          setEcmInfo(null);
          setWirelessStats((prev) => ({
            ...prev,
            connectionType: mode === 'SERIAL' ? 'SERIAL' : 'USB_OTG',
            rxBytes: 0,
            txBytes: 0,
            packetCount: 0,
            packetsPerSec: 0,
            latencyMs: null,
            bleServiceUuid: null,
            bleBatteryPct: null,
          }));
          onHwChangeRef.current?.(true);

          const flasher = attachFlasherListeners(transport);
          appendLog(
            'ok',
            `เชื่อมต่อสายสำเร็จ (${transport.deviceLabel}) กำลังปลุกกล่อง ECU อัตโนมัติ...`
          );

          lastAutoWakeRef.current = Date.now();
          setIsBusyReading(true);
          const res = await flasher.attachAndReadInfo();
          setIsBusyReading(false);
          if (connectEpochRef.current !== myEpoch) {
            return false;
          }
          if (res) {
            setLastError(null);
            setEcmInfo(res);
            if (res.activeHeader) setActiveHeader(res.activeHeader);
            onEcmInfoReadRef.current?.(res);
            const modelDesc = res.partCodeHint || res.detectedSeriesLabel;
            appendLog(
              'ok',
              res.isForcedFallback
                ? `ต่อสาย OTG แล้ว (${transport.deviceLabel}) — บังคับสถานะเชื่อมต่อพร้อมใช้งาน (กำลังรอกล่องตอบกลับ)`
                : `อ่านกล่องสำเร็จ${modelDesc ? ` (${modelDesc})` : ''} · ECM ID: ${res.ecmId} · จำนวนครั้งที่แฟลช: ${res.flashCount} · Header: ${res.activeHeader || (headerModeRef.current === '0x7E' ? '0x7E' : '0x72')}`
            );
          }
          return true;
        } catch (err) {
          if (connectEpochRef.current !== myEpoch) {
            return false;
          }
          setIsBusyReading(false);
          if (isAuto) {
            autoRetryCooldownRef.current = Date.now() + 5000;
          }
          const rawMsg = err instanceof Error ? err.message : String(err);
          const lower = rawMsg.toLowerCase();
          const msg = lower.includes('user gesture')
            ? 'กรุณากดปุ่ม "ต่อสาย OTG" โดยตรงอีกครั้งเพื่อเปิดหน้าต่างขอสิทธิ์ USB'
            : lower.includes('permissions policy') || lower.includes('disallowed')
            ? 'เบราว์เซอร์ยังไม่อนุญาตสิทธิ์ USB/Serial ในหน้าต่างนี้ — กรุณารีโหลดหน้าเว็บหลังเปิดสิทธิ์หรือตรวจการตั้งค่าสิทธิ์ USB ของเบราว์เซอร์'
            : rawMsg;
          // Ignore silent cancel when user dismissed browser picker
          if (!isAuto || (!msg.includes('No port selected') && !msg.includes('No device selected'))) {
            setLastError(msg);
            appendLog('error', `เชื่อมต่อไม่สำเร็จ: ${msg}`);
          }
          return false;
        } finally {
          if (connectEpochRef.current === myEpoch) {
            setIsAutoScanning(false);
            connectingLockRef.current = false;
            inFlightOpenPromiseRef.current = null;
          }
          if (!isAuto) {
            manualConnectingRef.current = false;
          }
        }
      };

      const runPromise = executeOpen();
      inFlightOpenPromiseRef.current = runPromise;
      return runPromise;
    },
    [appendLog, attachFlasherListeners]
  );

  const disconnect = useCallback(
    async (silent = false, expectedConnectEpoch?: number) => {
      if (
        expectedConnectEpoch !== undefined &&
        connectEpochRef.current !== expectedConnectEpoch
      ) {
        return;
      }
      if (expectedConnectEpoch === undefined) {
        connectEpochRef.current += 1;
      }
      pollEpochRef.current += 1;
      try {
        flasherRef.current?.abort();
        await transportRef.current?.disconnect();
      } finally {
        if (
          expectedConnectEpoch !== undefined &&
          connectEpochRef.current !== expectedConnectEpoch
        ) {
          return;
        }
        transportRef.current = null;
        flasherRef.current = null;
        isBusyPortRef.current = false;
        packetWindowCountRef.current = 0;
        if (wirelessFlushTimerRef.current !== null) {
          window.clearTimeout(wirelessFlushTimerRef.current);
          wirelessFlushTimerRef.current = null;
        }
        pendingWirelessMetaRef.current = {
          rxBytesDelta: 0,
          txBytesDelta: 0,
          packetCountDelta: 0,
          lastPacketAt: null,
          lastTelemetry: null,
        };
        setConnectionType('NONE');
        setIsConnected(false);
        setIsFlashing(false);
        setIsAntiSleepActive(false);
        setIsReadingRom(false);
        setIsBusyReading(false);
        setEcmInfo(null);
        setDeviceLabel('');
        setWirelessStats((prev) => ({
          ...prev,
          connectionType: 'NONE',
          packetsPerSec: 0,
          latencyMs: null,
          bleServiceUuid: null,
          bleBatteryPct: null,
        }));
        onHwChangeRef.current?.(false);
        if (!silent) {
          appendLog('info', 'ตัดการเชื่อมต่อแล้ว');
        }
      }
    },
    [appendLog]
  );

  const flushWirelessPacketUi = useCallback(() => {
    if (wirelessFlushTimerRef.current !== null) {
      window.clearTimeout(wirelessFlushTimerRef.current);
      wirelessFlushTimerRef.current = null;
    }
    lastWirelessFlushMsRef.current = performance.now();
    const snapshotPackets = recentPacketsBufferRef.current.slice(0, 35);
    const meta = pendingWirelessMetaRef.current;
    pendingWirelessMetaRef.current = {
      rxBytesDelta: 0,
      txBytesDelta: 0,
      packetCountDelta: 0,
      lastPacketAt: null,
      lastTelemetry: null,
    };
    setRecentPackets(snapshotPackets);
    const t = transportRef.current;
    setWirelessStats((prev) => ({
      ...prev,
      rxBytes:
        t instanceof WebBluetoothKlineTransport || t instanceof WifiSocketKlineTransport
          ? t.rxBytes
          : prev.rxBytes + meta.rxBytesDelta,
      txBytes:
        t instanceof WebBluetoothKlineTransport || t instanceof WifiSocketKlineTransport
          ? t.txBytes
          : prev.txBytes + meta.txBytesDelta,
      packetCount:
        t instanceof WebBluetoothKlineTransport || t instanceof WifiSocketKlineTransport
          ? t.packetCount
          : prev.packetCount + meta.packetCountDelta,
      latencyMs:
        t instanceof WifiSocketKlineTransport ? t.latencyMs : prev.latencyMs,
      lastPacketAt: meta.lastPacketAt ?? prev.lastPacketAt,
      lastTelemetry: meta.lastTelemetry ?? prev.lastTelemetry,
    }));
  }, []);

  const handleWirelessPacket = useCallback(
    (pkt: WirelessPacketEvent) => {
      packetWindowCountRef.current += 1;
      recentPacketsBufferRef.current.unshift(pkt);
      if (recentPacketsBufferRef.current.length > 35) {
        recentPacketsBufferRef.current.length = 35;
      }
      const meta = pendingWirelessMetaRef.current;
      if (pkt.direction === 'RX') meta.rxBytesDelta += pkt.byteLength;
      else if (pkt.direction === 'TX') meta.txBytesDelta += pkt.byteLength;
      meta.packetCountDelta += 1;
      meta.lastPacketAt = pkt.timestamp;
      if (pkt.parsedTelemetry) {
        meta.lastTelemetry = pkt.parsedTelemetry;
      }

      const elapsed = performance.now() - lastWirelessFlushMsRef.current;
      if (elapsed >= 200) {
        flushWirelessPacketUi();
      } else if (wirelessFlushTimerRef.current === null) {
        wirelessFlushTimerRef.current = window.setTimeout(() => {
          flushWirelessPacketUi();
        }, Math.max(20, 200 - elapsed));
      }
    },
    [flushWirelessPacketUi]
  );

  const handleWirelessTelemetry = useCallback((sample: LiveTelemetrySample) => {
    onLiveTelemetryRef.current?.(sample);
  }, []);

  const connectBluetooth = useCallback(async (): Promise<boolean> => {
    if (connectingLockRef.current) return false;
    connectingLockRef.current = true;
    setLastError(null);
    setIsAutoScanning(true);

    const myEpoch = ++connectEpochRef.current;

    try {
      const previousTransport = transportRef.current;
      if (previousTransport) {
        transportRef.current = null;
        await previousTransport.disconnect();
      }

      appendLog('info', 'กำลังสแกนและเชื่อมต่อ Bluetooth (BLE)...');
      const ble = new WebBluetoothKlineTransport({
        onPacket: handleWirelessPacket,
        onTelemetry: handleWirelessTelemetry,
        onDisconnect: (reason) => {
          if (connectEpochRef.current !== myEpoch) return;
          appendLog('info', reason);
          void disconnect(true, myEpoch);
        },
      });

      await ble.connect();
      if (connectEpochRef.current !== myEpoch) {
        await ble.disconnect().catch(() => {});
        return false;
      }
      transportRef.current = ble;
      setConnectionType('BLUETOOTH');
      setIsConnected(true);
      setDeviceLabel(ble.deviceLabel);
      setEcmInfo(null);
      setWirelessStats((prev) => ({
        ...prev,
        connectionType: 'BLUETOOTH',
        rxBytes: 0,
        txBytes: 0,
        packetCount: 0,
        packetsPerSec: 0,
        latencyMs: null,
        bleServiceUuid: ble.serviceUuid,
        bleBatteryPct: ble.batteryPct,
        lastPacketAt: null,
      }));
      onHwChangeRef.current?.(true);
      attachFlasherListeners(ble);
      appendLog(
        'ok',
        `เชื่อมต่อ ${ble.deviceLabel} สำเร็จ พร้อมรับข้อมูล Bluetooth แล้ว`
      );
      return true;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const lower = rawMsg.toLowerCase();
      const msg =
        lower.includes('cancelled') || lower.includes('canceled')
          ? 'ยกเลิกการเลือกอุปกรณ์ Bluetooth'
          : lower.includes('permissions policy') || lower.includes('disallowed')
          ? 'เบราว์เซอร์ยังไม่อนุญาตสิทธิ์ Bluetooth ในหน้าต่างนี้ กรุณารีโหลดหน้าเว็บหรือเปิดสิทธิ์ Bluetooth'
          : rawMsg;
      if (!lower.includes('cancelled') && !lower.includes('canceled')) {
        setLastError(msg);
        appendLog('error', `เชื่อมต่อ Bluetooth ไม่สำเร็จ: ${msg}`);
      }
      return false;
    } finally {
      setIsAutoScanning(false);
      connectingLockRef.current = false;
    }
  }, [
    appendLog,
    attachFlasherListeners,
    disconnect,
    handleWirelessPacket,
    handleWirelessTelemetry,
  ]);

  const connectWifi = useCallback(
    async (
      endpointOverride?: string,
      modeOverride?: WifiProtocolMode
    ): Promise<boolean> => {
      if (connectingLockRef.current) return false;
      connectingLockRef.current = true;
      setLastError(null);
      setIsAutoScanning(true);

      const targetUrl = endpointOverride ?? wifiEndpoint;
      const targetMode = modeOverride ?? wifiProtocolMode;
      const myEpoch = ++connectEpochRef.current;

      try {
        const previousTransport = transportRef.current;
        if (previousTransport) {
          transportRef.current = null;
          await previousTransport.disconnect();
        }

        appendLog(
          'info',
          `กำลังเชื่อมต่อ Wi-Fi (${targetMode}) ไปที่ ${targetUrl}...`
        );
        const wifi = new WifiSocketKlineTransport({
          onPacket: handleWirelessPacket,
          onTelemetry: handleWirelessTelemetry,
          onDisconnect: (reason) => {
            if (connectEpochRef.current !== myEpoch) return;
            if (reason.includes('INVALID_KEY')) {
              setLastError(reason);
              appendLog('error', reason);
            } else {
              appendLog('info', reason);
            }
            void disconnect(true, myEpoch);
          },
        });

        await wifi.connect(targetUrl, targetMode);
        if (endpointOverride) setWifiEndpoint(endpointOverride);
        if (modeOverride) setWifiProtocolMode(modeOverride);

        transportRef.current = wifi;
        setConnectionType('WIFI');
        setIsConnected(true);
        setDeviceLabel(wifi.deviceLabel);
        setEcmInfo(null);
        setWirelessStats((prev) => ({
          ...prev,
          connectionType: 'WIFI',
          rxBytes: wifi.rxBytes,
          txBytes: wifi.txBytes,
          packetCount: wifi.packetCount,
          packetsPerSec: 0,
          latencyMs: wifi.latencyMs,
          bleServiceUuid: null,
          bleBatteryPct: null,
          lastPacketAt: wifi.packetCount > 0 ? Date.now() : null,
        }));
        onHwChangeRef.current?.(true);
        attachFlasherListeners(wifi);
        appendLog(
          'ok',
          `เชื่อมต่อ ${wifi.deviceLabel} สำเร็จ (Ping ${wifi.latencyMs ?? '-'} ms) พร้อมรับข้อมูล Wi-Fi`
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setLastError(msg);
        appendLog('error', `เชื่อมต่อ Wi-Fi ไม่สำเร็จ: ${msg}`);
        return false;
      } finally {
        setIsAutoScanning(false);
        connectingLockRef.current = false;
      }
    },
    [
      appendLog,
      attachFlasherListeners,
      disconnect,
      handleWirelessPacket,
      handleWirelessTelemetry,
      wifiEndpoint,
      wifiProtocolMode,
    ]
  );

  const sendWirelessCommand = useCallback(
    async (payload: string, asHex = false): Promise<boolean> => {
      const transport = transportRef.current;
      if (!transport || !transport.isOpen) {
        setLastError('กรุณาเชื่อมต่อ Bluetooth หรือ Wi-Fi ก่อนส่งคำสั่ง');
        return false;
      }
      try {
        if (asHex) {
          const bytes = parseHexStringToBytes(payload);
          await transport.write(bytes);
        } else if (
          transport instanceof WebBluetoothKlineTransport ||
          transport instanceof WifiSocketKlineTransport
        ) {
          await transport.writeText(payload.endsWith('\n') ? payload : `${payload}\n`);
        } else {
          await transport.write(new TextEncoder().encode(payload));
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setLastError(msg);
        appendLog('error', `ส่งข้อมูลไม่สำเร็จ: ${msg}`);
        return false;
      }
    },
    [appendLog]
  );

  const clearWirelessPackets = useCallback(() => {
    recentPacketsBufferRef.current = [];
    setRecentPackets([]);
  }, []);

  // Try connecting to any already-authorized USB / Serial cable without user prompt
  const tryAutoConnectKnown = useCallback(async (): Promise<boolean> => {
    if (transportRef.current?.isOpen || connectingLockRef.current) return true;
    if (Date.now() < autoRetryCooldownRef.current) return false;

    const serialPorts = await getAuthorizedSerialPorts();
    if (serialPorts.length > 0) {
      return openAndWakeTransport('SERIAL', serialPorts[0], undefined, true);
    }

    const usbDevices = await getAuthorizedUsbDevices();
    if (usbDevices.length > 0) {
      return openAndWakeTransport('USB', undefined, usbDevices[0], true);
    }

    return false;
  }, [openAndWakeTransport]);

  // Smart 1-click Auto-Connect: synchronously triggers device picker while preserving user gesture
  const connectAuto = useCallback(async () => {
    setLastError(null);

    const isAndroid =
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    const hasSerial = isWebSerialSupported();
    const hasUsb = isWebUsbSupported();
    const serialAllowed = hasSerial && isFeatureAllowedInContext('serial');
    const usbAllowed = hasUsb && isFeatureAllowedInContext('usb');

    if (isAndroid && hasUsb) {
      await openAndWakeTransport('USB_ALL', undefined, undefined, false);
      return;
    }
    if (serialAllowed) {
      await openAndWakeTransport('SERIAL', undefined, undefined, false);
      return;
    }
    if (usbAllowed) {
      await openAndWakeTransport('USB_ALL', undefined, undefined, false);
      return;
    }
    if (hasSerial) {
      await openAndWakeTransport('SERIAL', undefined, undefined, false);
      return;
    }
    if (hasUsb) {
      await openAndWakeTransport('USB_ALL', undefined, undefined, false);
      return;
    }

    const msg =
      'เบราว์เซอร์นี้ไม่รองรับ Web Serial / WebUSB — กรุณาเปิดผ่าน Google Chrome หรือ Edge';
    setLastError(msg);
    appendLog('error', msg);
  }, [appendLog, openAndWakeTransport]);

  const connectInteractive = useCallback(
    async (mode: 'SERIAL' | 'USB' | 'USB_ALL') => {
      await openAndWakeTransport(mode, undefined, undefined, false);
    },
    [openAndWakeTransport]
  );

  const reReadEcmInfo = useCallback(async (presetEcmId?: string) => {
    if (!flasherRef.current || !isConnected || isBusyReading || isFlashing) {
      return;
    }
    lastAutoWakeRef.current = Date.now();
    setIsBusyReading(true);
    await pauseLivePollBeforePortOp();
    try {
      const res = await flasherRef.current.attachAndReadInfo(presetEcmId);
      if (res) {
        setLastError(null);
        setEcmInfo(res);
        onEcmInfoReadRef.current?.(res);
      }
    } finally {
      isBusyPortRef.current = false;
      setIsBusyReading(false);
    }
  }, [isBusyReading, isConnected, isFlashing, pauseLivePollBeforePortOp]);

  const scanDtcCodes = useCallback(async (): Promise<{
    ok: boolean;
    codes: DtcFaultCode[];
    message: string;
  }> => {
    if (!flasherRef.current || !isConnected || !transportRef.current?.isOpen) {
      const msg = 'กรุณาเชื่อมต่อสาย OTG เข้ากล่อง ECU ก่อนสแกนโค้ด';
      setDtcScanMessage(msg);
      return { ok: false, codes: [], message: msg };
    }
    if (isFlashing || isScanningDtc || isClearingDtc) {
      const msg = 'ระบบกำลังทำงานกับกล่อง ECU อยู่ กรุณารอสักครู่';
      return { ok: false, codes: [], message: msg };
    }
    setIsScanningDtc(true);
    setDtcScanMessage('กำลังอ่านโค้ด DTC จากกล่อง ECU ผ่าน K-Line...');
    await pauseLivePollBeforePortOp();
    try {
      const result = await flasherRef.current.readDtcCodes();
      setDtcScanMessage(result.message);
      appendLog(result.ok ? 'ok' : 'error', result.message);
      return result;
    } finally {
      isBusyPortRef.current = false;
      setIsScanningDtc(false);
    }
  }, [appendLog, isClearingDtc, isConnected, isFlashing, isScanningDtc, pauseLivePollBeforePortOp]);

  const clearDtcCodes = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!flasherRef.current || !isConnected || !transportRef.current?.isOpen) {
      const msg = 'กรุณาเชื่อมต่อสาย OTG เข้ากล่อง ECU ก่อนลบโค้ด';
      setDtcScanMessage(msg);
      return { ok: false, message: msg };
    }
    if (isFlashing || isScanningDtc || isClearingDtc) {
      const msg = 'ระบบกำลังทำงานกับกล่อง ECU อยู่ กรุณารอสักครู่';
      return { ok: false, message: msg };
    }
    setIsClearingDtc(true);
    setDtcScanMessage('กำลังส่งคำสั่งลบโค้ดเสีย (Clear DTC) เข้ากล่อง ECU...');
    await pauseLivePollBeforePortOp();
    try {
      const result = await flasherRef.current.clearDtcCodes();
      setDtcScanMessage(result.message);
      appendLog(result.ok ? 'ok' : 'error', result.message);
      return result;
    } finally {
      isBusyPortRef.current = false;
      setIsClearingDtc(false);
    }
  }, [appendLog, isClearingDtc, isConnected, isFlashing, isScanningDtc, pauseLivePollBeforePortOp]);

  const acquireFlashWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock && !wakeLockRef.current) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Ignore Wake Lock unsupported or denied
    }
  }, []);

  const releaseFlashWakeLock = useCallback(async () => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock) {
      try {
        await lock.release();
      } catch {
        // Ignore release errors
      }
    }
  }, []);

  const stopAntiSleepHold = useCallback(() => {
    setIsAntiSleepActive(false);
    appendLog('info', 'หยุดเลี้ยงสัญญาณ Bootloader (0x7E/0x7C) กันหลับแล้ว');
  }, [appendLog]);

  const startFlash = useCallback(
    async (
      binBytes: Uint8Array,
      options?: {
        startOffsetHex?: string;
        checksumOffsetHex?: string;
        forceRecovery?: boolean;
        fixChecksum?: boolean;
        skipBlankBlocks?: boolean;
        debug?: boolean;
        binFileName?: string;
        ecmInfo?: AttachInfoResult | null;
      }
    ) => {
      if (!flasherRef.current || !isConnected) {
        const msg = 'ยังไม่ได้เชื่อมต่อสาย OTG กับกล่อง — ต่อสายแล้วลองอัดใหม่';
        appendLog('error', msg);
        setLastError(msg);
        return false;
      }
      if (isReadingRom || isFlashing) {
        const msg = 'ระบบกำลังสื่อสารกับกล่องอยู่ — รอให้งานเดิมเสร็จก่อนแล้วลองใหม่';
        appendLog('error', msg);
        setLastError(msg);
        return false;
      }
      if (!transportRef.current?.isOpen) {
        const msg = 'พอร์ตสายจูนถูกตัดการเชื่อมต่อ — กำลังรีเซ็ตเพื่อเชื่อมใหม่';
        appendLog('error', msg);
        setLastError(msg);
        await disconnect(true);
        return false;
      }
      flashAbortedRef.current = false;
      setIsAntiSleepActive(false);
      setIsFlashing(true);
      setLastError(null);
      setProgress(null);
      await acquireFlashWakeLock();
      await pauseLivePollBeforePortOp();
      await new Promise((r) => setTimeout(r, 150));
      try {
        if (!flasherRef.current || !transportRef.current?.isOpen) {
          const msg = 'สายหลุดระหว่างเตรียมอัด — ต่อสายใหม่แล้วลองอีกครั้ง';
          appendLog('error', msg);
          setLastError(msg);
          return false;
        }
        const ok = await flasherRef.current.startFlash(binBytes, {
          ...options,
          ecmInfo: options?.ecmInfo ?? ecmInfoRef.current,
          debug: options?.debug ?? debugModeRef.current,
        });
        if (ok) {
          setIsAntiSleepActive(false);
          setEcmInfo((prev) =>
            prev
              ? {
                  ...prev,
                  flashCount: prev.flashCount + 1,
                  isRecovery: false,
                }
              : prev
          );
        } else if (!transportRef.current?.isOpen) {
          setIsAntiSleepActive(false);
          await disconnect(true);
        } else if (
          !flashAbortedRef.current &&
          (flasherRef.current.getActiveHeader() === '0x7E' ||
            flasherRef.current.getActiveHeader() === '0x7C')
        ) {
          const bootHdr = flasherRef.current.getActiveHeader();
          setIsAntiSleepActive(true);
          appendLog(
            'info',
            `เปิดโหมดเลี้ยงสัญญาณ ${bootHdr} กันกล่องหลับต่อเนื่องอัตโนมัติ (สามารถกดอัดกู้กล่องซ้ำได้ทันที)`
          );
        }
        return ok;
      } finally {
        isBusyPortRef.current = false;
        setIsFlashing(false);
        await releaseFlashWakeLock();
      }
    },
    [
      acquireFlashWakeLock,
      appendLog,
      disconnect,
      isConnected,
      isFlashing,
      isReadingRom,
      pauseLivePollBeforePortOp,
      releaseFlashWakeLock,
    ]
  );

  const readRom = useCallback(
    async (options?: {
      romSizeKb?: number;
      checksumOffsetHex?: string;
      debug?: boolean;
    }): Promise<ReadRomResult> => {
      if (!flasherRef.current || !isConnected || !transportRef.current?.isOpen) {
        return {
          ok: false,
          bytes: null,
          message: 'กรุณาเชื่อมต่อสายจูน K-Line ก่อนดูดไฟล์จากกล่อง',
        };
      }
      if (isFlashing || isReadingRom || isBusyReading) {
        return {
          ok: false,
          bytes: null,
          message: 'ระบบกำลังสื่อสารกับกล่อง ECU อยู่ กรุณารอสักครู่',
        };
      }
      setLastError(null);
      setProgress(null);
      setIsReadingRom(true);
      await pauseLivePollBeforePortOp();
      try {
        return await flasherRef.current.readFlashRom({
          romSizeKb: options?.romSizeKb ?? 256,
          checksumOffsetHex: options?.checksumOffsetHex ?? 'auto',
          debug: options?.debug ?? debugModeRef.current,
        });
      } finally {
        isBusyPortRef.current = false;
        setIsReadingRom(false);
      }
    },
    [isBusyReading, isConnected, isFlashing, isReadingRom, pauseLivePollBeforePortOp]
  );

  const validateBinChecksum = useCallback(
    (binBytes: Uint8Array, checksumOffsetHex?: string): ChecksumValidationResult => {
      const helper =
        flasherRef.current ??
        new HondaEcuFlasher({
          isOpen: false,
          rx: new Uint8Array(0),
          write: async () => {},
          purge: async () => {},
          setBreak: async () => {},
          clearRx: () => {},
        });
      return helper.validateChecksum(binBytes, checksumOffsetHex);
    },
    []
  );

  const fixBinChecksum = useCallback(
    (binBytes: Uint8Array, checksumOffsetHex?: string) => {
      const helper =
        flasherRef.current ??
        new HondaEcuFlasher({
          isOpen: false,
          rx: new Uint8Array(0),
          write: async () => {},
          purge: async () => {},
          setBreak: async () => {},
          clearRx: () => {},
        });
      return helper.fixChecksum(binBytes, checksumOffsetHex);
    },
    []
  );

  const abortFlash = useCallback(() => {
    flashAbortedRef.current = true;
    setIsAntiSleepActive(false);
    flasherRef.current?.abort();
    appendLog('error', 'กำลังส่งคำสั่งยกเลิก...');
  }, [appendLog]);

  // Automatic startup scan + hot-plug USB / Serial connect & disconnect listeners
  useEffect(() => {
    if (!autoConnectEnabled) return;

    // Initial silent auto-connect check on mount
    void tryAutoConnectKnown();

    const navSerial = (navigator as NavigatorWithSerial).serial;
    const navUsb = (navigator as NavigatorWithUsb).usb;

    const handleSerialConnect = (
      ev: Event & { target?: unknown; port?: SerialPortLike }
    ) => {
      if (!autoConnectRef.current || transportRef.current?.isOpen) return;
      const port = (ev.port ?? ev.target) as SerialPortLike | undefined;
      if (port) {
        void openAndWakeTransport('SERIAL', port, undefined, true);
      } else {
        void tryAutoConnectKnown();
      }
    };

    const handleSerialDisconnect = (
      ev: Event & { target?: unknown; port?: SerialPortLike }
    ) => {
      const current = transportRef.current;
      if (current instanceof WebSerialKlineTransport) {
        const port = (ev.port ?? ev.target) as SerialPortLike | undefined;
        if (!port || current.getPort() === port) {
          appendLog('info', 'ตรวจพบการถอดสาย USB Serial — ตัดการเชื่อมต่ออัตโนมัติ');
          void disconnect(true);
        }
      }
    };

    const handleUsbConnect = (ev: Event & { device?: UsbDeviceLike }) => {
      if (!autoConnectRef.current || transportRef.current?.isOpen) return;
      const dev = ev.device;
      if (dev) {
        void openAndWakeTransport(
          isSupportedUsbVendor(dev.vendorId) ? 'USB' : 'USB_ALL',
          undefined,
          dev,
          true
        );
      }
    };

    const handleUsbDisconnect = (ev: Event & { device?: UsbDeviceLike }) => {
      const current = transportRef.current;
      if (current instanceof WebUsbKlineTransport) {
        if (!ev.device || current.getDevice() === ev.device) {
          appendLog('info', 'ตรวจพบการถอดสาย USB OTG — ตัดการเชื่อมต่ออัตโนมัติ');
          void disconnect(true);
        }
      }
    };

    navSerial?.addEventListener?.('connect', handleSerialConnect);
    navSerial?.addEventListener?.('disconnect', handleSerialDisconnect);
    navUsb?.addEventListener?.('connect', handleUsbConnect);
    navUsb?.addEventListener?.('disconnect', handleUsbDisconnect);

    // Silent background check every 1.5s for browsers that delay USB/Serial connect events
    const pollId = window.setInterval(() => {
      if (autoConnectRef.current && !transportRef.current?.isOpen) {
        void tryAutoConnectKnown();
      }
    }, 1500);

    return () => {
      window.clearInterval(pollId);
      navSerial?.removeEventListener?.('connect', handleSerialConnect);
      navSerial?.removeEventListener?.('disconnect', handleSerialDisconnect);
      navUsb?.removeEventListener?.('connect', handleUsbConnect);
      navUsb?.removeEventListener?.('disconnect', handleUsbDisconnect);
    };
  }, [
    appendLog,
    autoConnectEnabled,
    disconnect,
    openAndWakeTransport,
    tryAutoConnectKnown,
  ]);

  // Real K-Line live sensor polling + auto-identify if ECU wakes up after OTG plugin
  useEffect(() => {
    if (!isConnected || isBusyReading || isReadingRom || isFlashing || isScanningDtc || isClearingDtc) return;
    if (
      (connectionType === 'BLUETOOTH' || connectionType === 'WIFI') &&
      !wirelessKlineBridgeMode
    ) {
      // Passive BLE / Wi-Fi telemetry mode receives packets via transport listeners
      return;
    }
    if (
      transportRef.current instanceof WifiSocketKlineTransport &&
      transportRef.current.mode === 'HTTP'
    ) {
      return;
    }
    let cancelled = false;
    const myPollEpoch = ++pollEpochRef.current;
    const myConnectEpoch = connectEpochRef.current;
    const isPollAborted = () =>
      cancelled || isBusyPortRef.current || pollEpochRef.current !== myPollEpoch;

    const pollLoop = async () => {
      try {
        while (!isPollAborted() && flasherRef.current) {
          if (!transportRef.current?.isOpen) {
            void disconnect(true, myConnectEpoch);
            break;
          }
          if (isAntiSleepActive) {
            await flasherRef.current.pulseKeepAlive(
              flasherRef.current.getActiveHeader()
            );
            if (isPollAborted()) break;
            await new Promise((r) => setTimeout(r, 850));
            continue;
          }
          const sample = await flasherRef.current.readLiveSensors();
          if (isPollAborted()) break;
          if (sample) {
            onLiveTelemetryRef.current?.(sample);
            // If ECU answers live data while still in fallback state, immediately read real ECM ID/model
            if (
              (!ecmInfoRef.current || ecmInfoRef.current.isForcedFallback) &&
              flasherRef.current &&
              !isPollAborted()
            ) {
              const wasFallback = Boolean(ecmInfoRef.current?.isForcedFallback);
              lastAutoWakeRef.current = Date.now();
              const res = await flasherRef.current.attachAndReadInfo();
              if (!isPollAborted() && res && (!wasFallback || !res.isForcedFallback)) {
                setLastError(null);
                setEcmInfo(res);
                if (res.activeHeader) setActiveHeader(res.activeHeader);
                onEcmInfoReadRef.current?.(res);
                if (wasFallback && !res.isForcedFallback) {
                  const modelDesc = res.partCodeHint || res.detectedSeriesLabel;
                  appendLog(
                    'ok',
                    `ปลุกกล่อง ECU จริงสำเร็จ${modelDesc ? ` (${modelDesc})` : ''} · ECM ID: ${res.ecmId}`
                  );
                }
              }
            }
            await new Promise((r) => setTimeout(r, 8));
          } else {
            // If cable is connected and ECU hasn't answered yet (or is in forced-connected fallback), auto-wake every 2.5s
            if (
              (!ecmInfoRef.current || ecmInfoRef.current.isForcedFallback) &&
              flasherRef.current &&
              !isPollAborted() &&
              Date.now() - lastAutoWakeRef.current >= 2500
            ) {
              const wasFallback = Boolean(ecmInfoRef.current?.isForcedFallback);
              lastAutoWakeRef.current = Date.now();
              const res = await flasherRef.current.attachAndReadInfo();
              if (!isPollAborted() && res && (!wasFallback || !res.isForcedFallback)) {
                setLastError(null);
                setEcmInfo(res);
                if (res.activeHeader) setActiveHeader(res.activeHeader);
                onEcmInfoReadRef.current?.(res);
                if (wasFallback && !res.isForcedFallback) {
                  const modelDesc = res.partCodeHint || res.detectedSeriesLabel;
                  appendLog(
                    'ok',
                    `ปลุกกล่อง ECU จริงสำเร็จ${modelDesc ? ` (${modelDesc})` : ''} · ECM ID: ${res.ecmId}`
                  );
                }
              }
            } else {
              await new Promise((r) => setTimeout(r, 60));
            }
          }
        }
      } finally {
        if (pollEpochRef.current === myPollEpoch) {
          pollPromiseRef.current = null;
        } else {
          pollPromiseRef.current = null;
        }
      }
    };

    pollPromiseRef.current = pollLoop();

    return () => {
      cancelled = true;
      pollEpochRef.current += 1;
    };
  }, [
    appendLog,
    connectionType,
    disconnect,
    isAntiSleepActive,
    isConnected,
    isBusyReading,
    isReadingRom,
    isFlashing,
    isScanningDtc,
    isClearingDtc,
    wirelessKlineBridgeMode,
  ]);

  const setPreferredManufacturer = useCallback(
    (mfg?: 'KEIHIN' | 'SHINDENGEN' | null) => {
      flasherRef.current?.setPreferredManufacturer(mfg ?? null);
    },
    []
  );

  return {
    autoConnectEnabled,
    setAutoConnectEnabled,
    debugMode,
    setDebugMode,
    headerMode,
    setHeaderMode,
    activeHeader,
    connectionType,
    isConnected,
    isAutoScanning,
    isBusyReading,
    isReadingRom,
    isFlashing,
    isAntiSleepActive,
    stopAntiSleepHold,
    isScanningDtc,
    isClearingDtc,
    dtcScanMessage,
    deviceLabel,
    ecmInfo,
    progress,
    lastError,
    logs,
    appendLog,
    connectAuto,
    connectInteractive,
    connectBluetooth,
    connectWifi,
    wifiEndpoint,
    setWifiEndpoint,
    wifiProtocolMode,
    setWifiProtocolMode,
    wirelessKlineBridgeMode,
    setWirelessKlineBridgeMode,
    wirelessStats,
    recentPackets,
    sendWirelessCommand,
    clearWirelessPackets,
    refreshSignalInfo,
    reReadEcmInfo,
    scanDtcCodes,
    clearDtcCodes,
    disconnect,
    startFlash,
    readRom,
    validateBinChecksum,
    fixBinChecksum,
    abortFlash,
    setPreferredManufacturer,
  };
}

export type UseKlineAutoConnectReturn = ReturnType<typeof useKlineAutoConnect>;
