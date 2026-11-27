import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AttachInfoResult,
  FlashProgressEvent,
  HondaEcuFlasher,
  KlineLinkAdapter,
} from '../lib/hondaEcuFlash';
import {
  getAuthorizedSerialPorts,
  getAuthorizedUsbDevices,
  isWebSerialSupported,
  isWebUsbSupported,
  NavigatorWithSerial,
  NavigatorWithUsb,
  SerialPortLike,
  UsbDeviceLike,
  WebSerialKlineTransport,
  WebUsbKlineTransport,
} from '../lib/klineTransport';

import type { LiveTelemetrySample } from '../types/remap';

const AUTO_CONNECT_STORAGE_KEY = 'bwj_kline_auto_connect_v1';

function loadAutoConnectSetting(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_CONNECT_STORAGE_KEY);
    if (raw === null) return true; // Default ON: work automatically
    return raw === 'true';
  } catch {
    return true;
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
  const [isFlashing, setIsFlashing] = useState<boolean>(false);
  const [deviceLabel, setDeviceLabel] = useState<string>('');
  const [ecmInfo, setEcmInfo] = useState<AttachInfoResult | null>(null);
  const [progress, setProgress] = useState<FlashProgressEvent | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [logs, setLogs] = useState<KlineLogEntry[]>([]);

  const transportRef = useRef<
    WebSerialKlineTransport | WebUsbKlineTransport | null
  >(null);
  const flasherRef = useRef<HondaEcuFlasher | null>(null);
  const connectingLockRef = useRef<boolean>(false);
  const autoRetryCooldownRef = useRef<number>(0);
  const autoConnectRef = useRef<boolean>(autoConnectEnabled);
  autoConnectRef.current = autoConnectEnabled;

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

  const appendLog = useCallback(
    (type: KlineLogEntry['type'], text: string) => {
      const time = new Date().toLocaleTimeString('th-TH', { hour12: false });
      setLogs((prev) =>
        [{ type, text: `[${time}] ${text}` }, ...prev].slice(0, 60)
      );
    },
    []
  );

  const attachFlasherListeners = useCallback(
    (link: KlineLinkAdapter) => {
      const flasher = new HondaEcuFlasher(link);
      flasher.on('status', (msg) => appendLog('info', `สถานะ: ${msg}`));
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
      mode: 'SERIAL' | 'USB',
      existingPort?: SerialPortLike,
      existingDevice?: UsbDeviceLike,
      isAuto = false
    ): Promise<boolean> => {
      if (connectingLockRef.current) return false;
      connectingLockRef.current = true;
      setLastError(null);
      if (isAuto) {
        setIsAutoScanning(true);
      }

      try {
        if (transportRef.current) {
          await transportRef.current.disconnect();
        }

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
        } else {
          await (transport as WebUsbKlineTransport).connect(existingDevice);
        }

        transportRef.current = transport;
        setIsConnected(true);
        setDeviceLabel(transport.deviceLabel);
        setEcmInfo(null);
        onHwChangeRef.current?.(true);

        const flasher = attachFlasherListeners(transport);
        appendLog(
          'ok',
          `เชื่อมต่อสายสำเร็จ (${transport.deviceLabel}) กำลังปลุกกล่อง ECU อัตโนมัติ...`
        );

        setIsBusyReading(true);
        const res = await flasher.attachAndReadInfo();
        setIsBusyReading(false);
        if (res) {
          setEcmInfo(res);
          onEcmInfoReadRef.current?.(res);
          appendLog(
            'ok',
            `อ่านกล่องสำเร็จ · ECM ID: ${res.ecmId} · จำนวนครั้งที่แฟลช: ${res.flashCount}`
          );
        }
        return true;
      } catch (err) {
        setIsBusyReading(false);
        if (isAuto) {
          autoRetryCooldownRef.current = Date.now() + 5000;
        }
        const msg = err instanceof Error ? err.message : String(err);
        // Ignore silent cancel when user dismissed browser picker
        if (!isAuto || !msg.includes('No port selected')) {
          setLastError(msg);
          appendLog('error', `เชื่อมต่อไม่สำเร็จ: ${msg}`);
        }
        return false;
      } finally {
        setIsAutoScanning(false);
        connectingLockRef.current = false;
      }
    },
    [appendLog, attachFlasherListeners]
  );

  const disconnect = useCallback(
    async (silent = false) => {
      try {
        flasherRef.current?.abort();
        await transportRef.current?.disconnect();
      } finally {
        transportRef.current = null;
        flasherRef.current = null;
        setIsConnected(false);
        setIsFlashing(false);
        setIsBusyReading(false);
        setEcmInfo(null);
        setDeviceLabel('');
        onHwChangeRef.current?.(false);
        if (!silent) {
          appendLog('info', 'ตัดการเชื่อมต่อสาย K-Line แล้ว');
        }
      }
    },
    [appendLog]
  );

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

  // Smart 1-click Auto-Connect: tries known cables silently first, else prompts once on the best transport
  const connectAuto = useCallback(async () => {
    setLastError(null);
    const connectedKnown = await tryAutoConnectKnown();
    if (connectedKnown) return;

    const isAndroid =
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    const serialOk = isWebSerialSupported();
    const usbOk = isWebUsbSupported();

    if (isAndroid && usbOk) {
      await openAndWakeTransport('USB', undefined, undefined, false);
      return;
    }
    if (serialOk) {
      await openAndWakeTransport('SERIAL', undefined, undefined, false);
      return;
    }
    if (usbOk) {
      await openAndWakeTransport('USB', undefined, undefined, false);
      return;
    }

    const msg =
      'เบราว์เซอร์นี้ไม่รองรับ Web Serial / WebUSB — กรุณาเปิดผ่าน Chrome หรือ Edge';
    setLastError(msg);
    appendLog('error', msg);
  }, [appendLog, openAndWakeTransport, tryAutoConnectKnown]);

  const connectInteractive = useCallback(
    async (mode: 'SERIAL' | 'USB') => {
      await openAndWakeTransport(mode, undefined, undefined, false);
    },
    [openAndWakeTransport]
  );

  const reReadEcmInfo = useCallback(async () => {
    if (!flasherRef.current || !isConnected || isBusyReading || isFlashing) {
      return;
    }
    setIsBusyReading(true);
    try {
      const res = await flasherRef.current.attachAndReadInfo();
      if (res) {
        setEcmInfo(res);
        onEcmInfoReadRef.current?.(res);
      }
    } finally {
      setIsBusyReading(false);
    }
  }, [isBusyReading, isConnected, isFlashing]);

  const startFlash = useCallback(
    async (
      binBytes: Uint8Array,
      options?: { startOffsetHex?: string; checksumOffsetHex?: string }
    ) => {
      if (!flasherRef.current || !isConnected) return false;
      setIsFlashing(true);
      setProgress(null);
      return flasherRef.current.startFlash(binBytes, options);
    },
    [isConnected]
  );

  const abortFlash = useCallback(() => {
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
      if (dev && (dev.vendorId === 0x0403 || dev.vendorId === 0x1a86)) {
        void openAndWakeTransport('USB', undefined, dev, true);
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

  // Real K-Line live sensor polling when OTG is physically connected and idle
  useEffect(() => {
    if (!isConnected || isBusyReading || isFlashing) return;
    let cancelled = false;
    let busy = false;

    const timer = window.setInterval(async () => {
      if (cancelled || busy || !flasherRef.current) return;
      busy = true;
      try {
        const sample = await flasherRef.current.readLiveSensors();
        if (!cancelled && sample) {
          onLiveTelemetryRef.current?.(sample);
        }
      } finally {
        busy = false;
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isConnected, isBusyReading, isFlashing]);

  return {
    autoConnectEnabled,
    setAutoConnectEnabled,
    isConnected,
    isAutoScanning,
    isBusyReading,
    isFlashing,
    deviceLabel,
    ecmInfo,
    progress,
    lastError,
    logs,
    appendLog,
    connectAuto,
    connectInteractive,
    reReadEcmInfo,
    disconnect,
    startFlash,
    abortFlash,
  };
}

export type UseKlineAutoConnectReturn = ReturnType<typeof useKlineAutoConnect>;
