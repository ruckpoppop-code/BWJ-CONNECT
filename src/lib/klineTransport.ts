import { KlineLinkAdapter } from './hondaEcuFlash';
import type { LiveTelemetrySample } from '../types/remap';

/* =============================================================================
 * klineTransport.ts — Real Web Serial API (10400 baud K-line) + WebUSB FTDI/CH340
 * + Web Bluetooth (BLE UART/OBD) + Wi-Fi (WebSocket & HTTP JSON Telemetry/K-Line)
 * Adapter implementing KlineLinkAdapter for HondaEcuFlasher.
 * ========================================================================== */

export interface SerialPortLike {
  open(options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
    flowControl?: string;
  }): Promise<void>;
  close(): Promise<void>;
  setSignals(signals: {
    break?: boolean;
    dataTerminalReady?: boolean;
    requestToSend?: boolean;
  }): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

export interface NavigatorWithSerial extends Omit<Navigator, 'serial'> {
  serial?: {
    requestPort: (options?: unknown) => Promise<SerialPortLike>;
    getPorts?: () => Promise<SerialPortLike[]>;
    addEventListener?: (
      type: 'connect' | 'disconnect',
      listener: (ev: Event & { target?: unknown; port?: SerialPortLike }) => void
    ) => void;
    removeEventListener?: (
      type: 'connect' | 'disconnect',
      listener: (ev: Event & { target?: unknown; port?: SerialPortLike }) => void
    ) => void;
  };
}

export interface UsbDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: {
    configurationValue: number;
    interfaces: Array<{
      interfaceNumber: number;
      alternates: Array<{
        endpoints: Array<{
          endpointNumber: number;
          direction: 'in' | 'out';
          type: string;
        }>;
      }>;
    }>;
  } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  controlTransferOut(
    setup: {
      requestType: 'vendor' | 'class' | 'standard';
      recipient: 'device' | 'interface' | 'endpoint' | 'other';
      request: number;
      value: number;
      index: number;
    },
    data?: BufferSource
  ): Promise<{ status: string }>;
  controlTransferIn?(
    setup: {
      requestType: 'vendor' | 'class' | 'standard';
      recipient: 'device' | 'interface' | 'endpoint' | 'other';
      request: number;
      value: number;
      index: number;
    },
    length: number
  ): Promise<{ status: string; data?: DataView }>;
  transferIn(
    endpointNumber: number,
    length: number
  ): Promise<{ status: string; data?: DataView }>;
  transferOut(
    endpointNumber: number,
    data: BufferSource
  ): Promise<{ status: string; bytesWritten: number }>;
  clearHalt?: (direction: 'in' | 'out', endpointNumber: number) => Promise<void>;
}

export type UsbFilterItem =
  | { vendorId: number; productId?: number }
  | { classCode: number; subclassCode?: number; protocolCode?: number };

export interface NavigatorWithUsb extends Navigator {
  usb?: {
    requestDevice: (options: {
      filters: UsbFilterItem[];
    }) => Promise<UsbDeviceLike>;
    getDevices?: () => Promise<UsbDeviceLike[]>;
    addEventListener?: (
      type: 'connect' | 'disconnect',
      listener: (ev: Event & { device?: UsbDeviceLike }) => void
    ) => void;
    removeEventListener?: (
      type: 'connect' | 'disconnect',
      listener: (ev: Event & { device?: UsbDeviceLike }) => void
    ) => void;
  };
}

export interface BluetoothRemoteGATTCharacteristicLike extends EventTarget {
  uuid: string;
  value?: DataView | null;
  properties?: {
    broadcast?: boolean;
    read?: boolean;
    writeWithoutResponse?: boolean;
    write?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
  readValue?: () => Promise<DataView>;
  writeValue?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  startNotifications: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
  stopNotifications?: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
}

export interface BluetoothRemoteGATTServiceLike {
  uuid: string;
  getCharacteristic: (uuid: string) => Promise<BluetoothRemoteGATTCharacteristicLike>;
  getCharacteristics: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

export interface BluetoothRemoteGATTServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothRemoteGATTServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<BluetoothRemoteGATTServiceLike>;
  getPrimaryServices: () => Promise<BluetoothRemoteGATTServiceLike[]>;
}

export interface BluetoothDeviceLike extends EventTarget {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
}

export interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      filters?: Array<{ services?: string[]; namePrefix?: string }>;
      optionalServices?: string[];
      acceptAllDevices?: boolean;
    }) => Promise<BluetoothDeviceLike>;
    getAvailability?: () => Promise<boolean>;
  };
}

export interface NetworkInformationLike extends EventTarget {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

export interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
  mozConnection?: NetworkInformationLike;
  webkitConnection?: NetworkInformationLike;
}

export interface BrowserNetworkInfo {
  online: boolean;
  type: string;
  effectiveType: string;
  downlinkMbps: number | null;
  rttMs: number | null;
}

export interface WirelessPacketEvent {
  id: string;
  timestamp: number;
  source: 'BLUETOOTH' | 'WIFI';
  direction: 'RX' | 'TX';
  byteLength: number;
  hexPreview: string;
  textPreview: string;
  parsedTelemetry?: LiveTelemetrySample | null;
}

export type WifiProtocolMode = 'WS' | 'HTTP';

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

interface NativeBleCharacteristicInfo {
  uuid: string;
  properties?: {
    read?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
}

interface NativeBleServiceInfo {
  uuid: string;
  characteristics: NativeBleCharacteristicInfo[];
}

interface BwjNativeBleClient {
  initialize: () => Promise<void>;
  requestDevice: (options?: {
    optionalServices?: string[];
  }) => Promise<{ deviceId: string; name?: string }>;
  connect: (
    deviceId: string,
    onDisconnect?: (deviceId: string) => void
  ) => Promise<void>;
  disconnect: (deviceId: string) => Promise<void>;
  getServices: (deviceId: string) => Promise<NativeBleServiceInfo[]>;
  getMtu?: (deviceId: string) => Promise<number>;
  read?: (
    deviceId: string,
    service: string,
    characteristic: string
  ) => Promise<DataView>;
  write: (
    deviceId: string,
    service: string,
    characteristic: string,
    value: DataView
  ) => Promise<void>;
  writeWithoutResponse: (
    deviceId: string,
    service: string,
    characteristic: string,
    value: DataView
  ) => Promise<void>;
  startNotifications: (
    deviceId: string,
    service: string,
    characteristic: string,
    callback: (value: DataView) => void
  ) => Promise<void>;
  stopNotifications: (
    deviceId: string,
    service: string,
    characteristic: string
  ) => Promise<void>;
}

function getNativeBleClient(): BwjNativeBleClient | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { BwjNativeBle?: BwjNativeBleClient };
  return win.BwjNativeBle ?? null;
}

export function isWebBluetoothSupported(): boolean {
  return (
    Boolean(getNativeBleClient()) ||
    (typeof navigator !== 'undefined' && 'bluetooth' in navigator)
  );
}

export function getBrowserNetworkInfo(): BrowserNetworkInfo {
  if (typeof navigator === 'undefined') {
    return {
      online: true,
      type: 'unknown',
      effectiveType: '-',
      downlinkMbps: null,
      rttMs: null,
    };
  }
  const nav = navigator as NavigatorWithConnection;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  return {
    online: navigator.onLine !== false,
    type: typeof conn?.type === 'string' && conn.type ? conn.type : 'unknown',
    effectiveType:
      typeof conn?.effectiveType === 'string' && conn.effectiveType
        ? conn.effectiveType
        : '-',
    downlinkMbps:
      typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink)
        ? conn.downlink
        : null,
    rttMs:
      typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt)
        ? conn.rtt
        : null,
  };
}

export function isFeatureAllowedInContext(
  feature: 'usb' | 'serial' | 'bluetooth'
): boolean {
  if (feature === 'bluetooth' && getNativeBleClient()) return true;
  if (typeof document === 'undefined') return true;
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
    featurePolicy?: { allowsFeature?: (name: string) => boolean };
  };
  try {
    if (typeof doc.permissionsPolicy?.allowsFeature === 'function') {
      return doc.permissionsPolicy.allowsFeature(feature);
    }
    if (typeof doc.featurePolicy?.allowsFeature === 'function') {
      return doc.featurePolicy.allowsFeature(feature);
    }
  } catch {
    // Ignore unsupported policy introspection
  }
  return true;
}

export async function getAuthorizedSerialPorts(): Promise<SerialPortLike[]> {
  if (!isWebSerialSupported()) return [];
  const nav = navigator as NavigatorWithSerial;
  try {
    return (await nav.serial?.getPorts?.()) ?? [];
  } catch {
    return [];
  }
}

export type UsbChipFamily =
  | 'FTDI'
  | 'WCH_CH340'
  | 'WCH_CDC'
  | 'CP210X'
  | 'PL2303'
  | 'STM32_VCP'
  | 'MCP2221'
  | 'CDC_ACM';

export interface UsbSerialAdapterProfile {
  vendorId: number;
  productId: number;
  family: UsbChipFamily;
  label: string;
}

export const CH340_LEGACY_PIDS = new Set<number>([
  0x7523,
  0x5523,
  0x7522,
  0x7521,
  0x752d,
  0x0000,
]);

export function identifyUsbSerialAdapter(
  vendorId: number,
  productId: number
): UsbSerialAdapterProfile {
  if (vendorId === 0x0403) {
    return { vendorId, productId, family: 'FTDI', label: 'FTDI FT232' };
  }
  if (vendorId === 0x1a86) {
    return CH340_LEGACY_PIDS.has(productId)
      ? { vendorId, productId, family: 'WCH_CH340', label: 'WCH CH340 / CH341' }
      : { vendorId, productId, family: 'WCH_CDC', label: 'WCH CH343 / CH9102 CDC' };
  }
  if (vendorId === 0x10c4) {
    return { vendorId, productId, family: 'CP210X', label: 'Silicon Labs CP210x' };
  }
  if (vendorId === 0x067b) {
    return { vendorId, productId, family: 'PL2303', label: 'Prolific PL2303' };
  }
  if (vendorId === 0x0483) {
    return { vendorId, productId, family: 'STM32_VCP', label: 'STM32 VCP' };
  }
  if (vendorId === 0x04d8) {
    return { vendorId, productId, family: 'MCP2221', label: 'Microchip MCP2221' };
  }
  return { vendorId, productId, family: 'CDC_ACM', label: 'USB CDC-ACM' };
}

export const SUPPORTED_USB_VENDORS: UsbFilterItem[] = [
  { vendorId: 0x0403 }, // FTDI (FT232R / FT2232 / Tactrix OpenPort)
  { vendorId: 0x1a86 }, // WCH CH340 / CH341 / CH343 / CH9102
  { vendorId: 0x10c4 }, // Silicon Labs CP210x
  { vendorId: 0x067b }, // Prolific PL2303
  { vendorId: 0x0483 }, // STMicroelectronics Virtual COM / K-Line
  { vendorId: 0x04d8 }, // Microchip MCP2221 / K-Line
  { vendorId: 0x2341 }, // Arduino / ATmega USB-Serial
];

export const BROAD_USB_FILTERS: UsbFilterItem[] = [
  ...SUPPORTED_USB_VENDORS,
  { classCode: 0x02 }, // USB CDC Serial
  { classCode: 0xff }, // Vendor-Specific K-Line / J2534 Adapters
];

export function isSupportedUsbVendor(vendorId: number): boolean {
  return (
    vendorId === 0x0403 ||
    vendorId === 0x1a86 ||
    vendorId === 0x10c4 ||
    vendorId === 0x067b ||
    vendorId === 0x0483 ||
    vendorId === 0x04d8 ||
    vendorId === 0x2341
  );
}

export async function getAuthorizedUsbDevices(): Promise<UsbDeviceLike[]> {
  if (!isWebUsbSupported()) return [];
  const nav = navigator as NavigatorWithUsb;
  try {
    const all = (await nav.usb?.getDevices?.()) ?? [];
    const matched = all.filter((d) => isSupportedUsbVendor(d.vendorId));
    return matched.length > 0 ? matched : all;
  } catch {
    return [];
  }
}

/**
 * Web Serial API K-line transport (Chrome/Edge on Desktop & ChromeOS).
 * Drives 10400 baud 8N1 and hardware TX break signal (`setSignals({ break })`).
 */
export class WebSerialKlineTransport implements KlineLinkAdapter {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private _isOpen = false;
  private _rx = new Uint8Array(0);
  private _reading = false;
  public deviceLabel = 'Web Serial K-Line (10400 baud)';

  get isOpen(): boolean {
    return this._isOpen;
  }

  get rx(): Uint8Array {
    return this._rx;
  }

  getPort(): SerialPortLike | null {
    return this.port;
  }

  clearRx(): void {
    this._rx = new Uint8Array(0);
  }

  private appendRx(chunk: Uint8Array): void {
    if (!chunk.length) return;
    const merged = new Uint8Array(this._rx.length + chunk.length);
    merged.set(this._rx, 0);
    merged.set(chunk, this._rx.length);
    this._rx = merged;
  }

  async connect(existingPort?: SerialPortLike): Promise<void> {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      throw new Error(
        'เบราว์เซอร์นี้ไม่รองรับ Web Serial API (กรุณาใช้ Chrome/Edge บน PC หรือลอง WebUSB OTG บน Android)'
      );
    }
    const port = existingPort ?? (await nav.serial.requestPort());
    if (!port.readable || !port.writable) {
      await port.open({
        baudRate: 10400,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        flowControl: 'none',
      });
    }

    const info = port.getInfo?.();
    if (info?.usbVendorId) {
      this.deviceLabel = `USB Serial VID:0x${info.usbVendorId
        .toString(16)
        .toUpperCase()} (10400 baud)`;
    }

    // Assert DTR & RTS so bus-powered / opto-isolated K-Line cables wake up
    try {
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    } catch {
      // Some adapters do not support modem signals; continue
    }

    this.port = port;
    this._isOpen = true;
    this._rx = new Uint8Array(0);

    if (port.writable) {
      this.writer = port.writable.getWriter();
    }
    this._startReadLoop();
  }

  private _startReadLoop(): void {
    if (!this.port?.readable || this._reading) return;
    this._reading = true;

    (async () => {
      try {
        while (this._isOpen && this.port) {
          const readable = this.port.readable;
          if (!readable) {
            await new Promise((r) => setTimeout(r, 20));
            if (!this.port?.readable) break;
            continue;
          }
          let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
          try {
            reader = readable.getReader();
            this.reader = reader;
            while (this._isOpen) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value && value.length > 0) {
                this.appendRx(value);
              }
            }
          } catch (err) {
            if (!this._isOpen) break;
            const errName = err instanceof Error ? err.name : '';
            const errMsg = (err instanceof Error ? err.message : String(err)).toLowerCase();
            // Device physically unplugged or permanently lost
            if (
              errName === 'NotFoundError' ||
              errMsg.includes('device has been lost') ||
              errMsg.includes('port closed')
            ) {
              this._isOpen = false;
              break;
            }
            // Transient BreakError / FramingError / BufferOverrunError (happens on K-Line break or key OFF/ON):
            // Release errored reader lock and re-acquire the replacement port.readable stream!
            await new Promise((r) => setTimeout(r, 15));
          } finally {
            if (reader) {
              try {
                reader.releaseLock();
              } catch {
                // ignore
              }
              if (this.reader === reader) {
                this.reader = null;
              }
            }
          }
          if (!this._isOpen) break;
          await new Promise((r) => setTimeout(r, 10));
        }
      } finally {
        this._reading = false;
      }
    })();
  }

  async write(u8: Uint8Array): Promise<void> {
    if (!this._isOpen || !this.port) throw new Error('Port closed');
    if (!this.writer && this.port.writable) {
      this.writer = this.port.writable.getWriter();
    }
    if (!this.writer) throw new Error('Serial port is not writable');
    try {
      await this.writer.write(u8);
    } catch (err) {
      try {
        this.writer.releaseLock();
      } catch {
        // ignore
      }
      this.writer = null;
      if (this._isOpen && this.port.writable) {
        this.writer = this.port.writable.getWriter();
        await this.writer.write(u8);
        return;
      }
      throw err;
    }
  }

  async purge(): Promise<void> {
    this.clearRx();
    await new Promise((r) => setTimeout(r, 2));
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!this._isOpen || !this.port) return;
    try {
      await this.port.setSignals({ break: on });
    } catch {
      // Driver does not support hardware break signal; ignore gracefully
    }
  }

  async disconnect(): Promise<void> {
    this._isOpen = false;
    try {
      await this.reader?.cancel();
    } catch {
      // ignore
    }
    try {
      this.writer?.releaseLock();
    } catch {
      // ignore
    }
    try {
      await this.port?.close();
    } catch {
      // ignore
    }
    this.reader = null;
    this.writer = null;
    this.port = null;
    this.clearRx();
  }
}

/**
 * WebUSB FTDI (0x0403) / CH340 (0x1A86) K-Line OTG Transport (Android Chrome & Desktop).
 * Sets 10400 baud and drives FTDI/CH340 break signals over USB OTG.
 */
export class WebUsbKlineTransport implements KlineLinkAdapter {
  private device: UsbDeviceLike | null = null;
  private interfaceNumber = 0;
  private controlInterfaceNumber = 0;
  private ftdiPortIndex = 0;
  private epIn = 1;
  private epOut = 2;
  private chipType: 'FTDI' | 'CH340' | 'CP210X' | 'PL2303' | 'CDC' = 'FTDI';
  private chipFamily: UsbChipFamily = 'FTDI';
  private _isOpen = false;
  private _rx = new Uint8Array(0);
  public deviceLabel = 'USB OTG K-Line (10400 baud)';

  get isOpen(): boolean {
    return this._isOpen;
  }

  get rx(): Uint8Array {
    return this._rx;
  }

  getDevice(): UsbDeviceLike | null {
    return this.device;
  }

  clearRx(): void {
    this._rx = new Uint8Array(0);
  }

  private appendRx(chunk: Uint8Array): void {
    if (!chunk.length) return;
    const merged = new Uint8Array(this._rx.length + chunk.length);
    merged.set(this._rx, 0);
    merged.set(chunk, this._rx.length);
    this._rx = merged;
  }

  async connect(
    existingDevice?: UsbDeviceLike,
    useBroadFilters = false,
    beforeOpen?: () => Promise<void>
  ): Promise<void> {
    const nav = navigator as NavigatorWithUsb;
    if (!nav.usb) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ WebUSB OTG');
    }

    // Request device synchronously inside user gesture without double-prompting
    let device = existingDevice;
    if (!device) {
      try {
        device = await nav.usb.requestDevice({
          filters: useBroadFilters ? [] : SUPPORTED_USB_VENDORS,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('user gesture')) {
          throw new Error('กรุณากดปุ่ม "ต่อสาย OTG / USB" โดยตรงอีกครั้งเพื่อเปิดหน้าต่างขอสิทธิ์ USB');
        }
        throw new Error('ไม่พบอุปกรณ์ USB หรือผู้ใช้ยกเลิกการเลือกพอร์ต OTG');
      }
    }

    if (beforeOpen) {
      await beforeOpen().catch(() => {});
    }

    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const interfaces = device.configuration?.interfaces || [];
    let selectedIface: (typeof interfaces)[number] | undefined;
    let inEpNumber: number | undefined;
    let outEpNumber: number | undefined;
    let selectedAltClass: number | undefined;

    for (const iface of interfaces) {
      for (const alt of iface.alternates || []) {
        const eps = alt.endpoints || [];
        const inEp =
          eps.find((e) => e.direction === 'in' && e.type === 'bulk') ??
          eps.find((e) => e.direction === 'in');
        const outEp =
          eps.find((e) => e.direction === 'out' && e.type === 'bulk') ??
          eps.find((e) => e.direction === 'out');
        if (inEp && outEp) {
          selectedIface = iface;
          inEpNumber = inEp.endpointNumber;
          outEpNumber = outEp.endpointNumber;
          selectedAltClass = (alt as { interfaceClass?: number }).interfaceClass;
          break;
        }
      }
      if (selectedIface) break;
    }

    if (!selectedIface || inEpNumber === undefined || outEpNumber === undefined) {
      throw new Error('ไม่พบ Interface/Endpoint รับ-ส่งข้อมูลบนสาย OTG');
    }

    this.interfaceNumber = selectedIface.interfaceNumber;
    this.controlInterfaceNumber =
      this.interfaceNumber > 0 ? this.interfaceNumber - 1 : this.interfaceNumber;
    this.ftdiPortIndex =
      this.controlInterfaceNumber > 0 ? this.controlInterfaceNumber + 1 : 0;

    try {
      await device.claimInterface(this.interfaceNumber);
    } catch {
      throw new Error(
        'ไม่สามารถเข้าถึงพอร์ต USB ได้ (อาจมีแอปอื่นเปิดค้างอยู่ กรุณาถอดแล้วเสียบสาย OTG ใหม่)'
      );
    }

    if (this.controlInterfaceNumber !== this.interfaceNumber) {
      await device.claimInterface(this.controlInterfaceNumber).catch(() => {});
    }

    this.epIn = inEpNumber;
    this.epOut = outEpNumber;

    // Identify USB-Serial chip family using exact VID/PID catalog
    // Legacy WCH CH340/CH341: PID in {0x7523, 0x5523, 0x7522, 0x7521, 0x752D, 0x0000}
    // Other 0x1A86 PIDs (or CDC data interface class 0x0A): CH343/CH9102 CDC-ACM
    const profile = identifyUsbSerialAdapter(device.vendorId, device.productId);
    const forceWchCdc = device.vendorId === 0x1a86 && selectedAltClass === 0x0a;
    this.chipFamily = forceWchCdc ? 'WCH_CDC' : profile.family;
    this.chipType =
      this.chipFamily === 'FTDI'
        ? 'FTDI'
        : this.chipFamily === 'WCH_CH340'
        ? 'CH340'
        : this.chipFamily === 'CP210X'
        ? 'CP210X'
        : this.chipFamily === 'PL2303'
        ? 'PL2303'
        : 'CDC';
    this.deviceLabel = `${device.productName || profile.label} OTG (10400 baud)`;
    this.device = device;

    await this.configureSerialLine(10400, true);

    this._isOpen = true;
    this._rx = new Uint8Array(0);
    this._startUsbReadLoop();
  }

  private static encodeLe32(value: number): Uint8Array<ArrayBuffer> {
    const buf = new ArrayBuffer(4);
    const view = new Uint8Array(buf);
    view[0] = value & 0xff;
    view[1] = (value >>> 8) & 0xff;
    view[2] = (value >>> 16) & 0xff;
    view[3] = (value >>> 24) & 0xff;
    return view;
  }

  private async configureCdcAcm(
    device: UsbDeviceLike,
    safeBaud: number,
    setDtrRts: boolean
  ): Promise<void> {
    const baudLe = WebUsbKlineTransport.encodeLe32(safeBaud);
    const lineCoding = new Uint8Array([
      baudLe[0],
      baudLe[1],
      baudLe[2],
      baudLe[3],
      0x00, // 1 stop bit
      0x00, // no parity
      0x08, // 8 data bits
    ]);
    const targets =
      this.controlInterfaceNumber !== this.interfaceNumber
        ? [this.controlInterfaceNumber, this.interfaceNumber]
        : [this.interfaceNumber];
    for (const ifaceIdx of targets) {
      await device
        .controlTransferOut(
          {
            requestType: 'class',
            recipient: 'interface',
            request: 0x20,
            value: 0x0000,
            index: ifaceIdx,
          },
          lineCoding
        )
        .catch(() => {});
      if (setDtrRts) {
        await device
          .controlTransferOut({
            requestType: 'class',
            recipient: 'interface',
            request: 0x22,
            value: 0x0003,
            index: ifaceIdx,
          })
          .catch(() => {});
      }
    }
  }

  /**
   * Configures chip-specific USB-Serial registers for Honda K-Line (default 10,400 bps 8N1).
   * Pass initVendor = false when switching baud temporarily (e.g. 130 bps baudBreakWake).
   * Allows rates down to 50 bps so 130 bps wake pulse (~69.2ms LOW) is not clamped away.
   */
  async configureSerialLine(baudRate = 10400, initVendor = true): Promise<void> {
    const device = this.device;
    if (!device) return;

    const safeBaud = Math.max(50, Math.floor(baudRate));
    const ctrlIdx = this.controlInterfaceNumber;

    if (this.chipType === 'FTDI') {
      const ftdiPortIndex = this.ftdiPortIndex;
      if (initVendor) {
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0x00,
            value: 0x0000,
            index: ftdiPortIndex,
          })
          .catch(() => {});
      }
      // Exact FTDI divisor for 10,400 bps is 0x4120 (288.5 -> 10,398.6 bps, 0.013% error)
      const divisor =
        safeBaud === 10400
          ? 0x4120
          : Math.min(16383, Math.max(1, Math.floor(3_000_000 / safeBaud))) & 0x3fff;
      await device
        .controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x03,
          value: divisor,
          index: ftdiPortIndex,
        })
        .catch(() => {});
      await device
        .controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x04,
          value: 0x0008, // 8N1
          index: ftdiPortIndex,
        })
        .catch(() => {});
      if (initVendor) {
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0x09,
            value: 0x0001, // 1ms latency timer
            index: ftdiPortIndex,
          })
          .catch(() => {});
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0x01,
            value: 0x0303, // DTR & RTS
            index: ftdiPortIndex,
          })
          .catch(() => {});
      }
    } else if (this.chipType === 'CP210X') {
      try {
        if (initVendor) {
          await device.controlTransferOut({
            requestType: 'vendor',
            recipient: 'interface',
            request: 0x00,
            value: 0x0001, // Enable UART
            index: ctrlIdx,
          });
        }
        await device.controlTransferOut(
          {
            requestType: 'vendor',
            recipient: 'interface',
            request: 0x1e,
            value: 0x0000,
            index: ctrlIdx,
          },
          WebUsbKlineTransport.encodeLe32(safeBaud)
        );
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'interface',
            request: 0x03,
            value: 0x0800, // Line Ctrl 8N1
            index: ctrlIdx,
          })
          .catch(() => {});
        if (initVendor) {
          await device
            .controlTransferOut({
              requestType: 'vendor',
              recipient: 'interface',
              request: 0x07,
              value: 0x0303, // DTR & RTS
              index: ctrlIdx,
            })
            .catch(() => {});
        }
      } catch {
        await this.configureCdcAcm(device, safeBaud, initVendor);
      }
    } else if (this.chipType === 'CH340') {
      try {
        if (initVendor) {
          await device.controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0xa1,
            value: 0x0000,
            index: 0,
          });
        }
        let factor = Math.floor(1_532_620_800 / safeBaud);
        let divisor = 3;
        while (factor > 0xfff0 && divisor > 0) {
          factor = Math.floor(factor / 8);
          divisor--;
        }
        factor = Math.min(0xffff, Math.max(0, 0x10000 - factor));
        const baudVal = (factor & 0xff00) | divisor | 0x0080;
        await device.controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x9a,
          value: 0x1312,
          index: baudVal,
        });
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0x9a,
            value: 0x0f2c,
            index: Math.min(255, Math.max(1, Math.floor(76_800 / safeBaud))),
          })
          .catch(() => {});
        await device
          .controlTransferOut({
            requestType: 'vendor',
            recipient: 'device',
            request: 0x9a,
            value: 0x2518, // LCR 8N1 RX+TX
            index: 0x00c3,
          })
          .catch(() => {});
        if (initVendor) {
          await device
            .controlTransferOut({
              requestType: 'vendor',
              recipient: 'device',
              request: 0xa4,
              value: 0x009f, // DTR & RTS
              index: 0,
            })
            .catch(() => {});
        }
      } catch {
        // Fallback to CDC-ACM if 0x1A86 device speaks CDC instead of CH340 vendor protocol
        this.chipType = 'CDC';
        this.chipFamily = 'WCH_CDC';
        await this.configureCdcAcm(device, safeBaud, initVendor);
      }
    } else if (this.chipType === 'PL2303') {
      if (initVendor) {
        const readIn = (value: number) =>
          device.controlTransferIn
            ? device
                .controlTransferIn(
                  { requestType: 'vendor', recipient: 'device', request: 0x01, value, index: 0 },
                  1
                )
                .catch(() => {})
            : Promise.resolve();
        const writeOut = (value: number, index: number) =>
          device
            .controlTransferOut({
              requestType: 'vendor',
              recipient: 'device',
              request: 0x01,
              value,
              index,
            })
            .catch(() => {});
        // 6-step Prolific PL2303 vendor init sequence
        await readIn(0x8484);
        await writeOut(0x0404, 0);
        await readIn(0x8484);
        await readIn(0x8383);
        await readIn(0x8484);
        await writeOut(0x0404, 1);
      }
      await this.configureCdcAcm(device, safeBaud, initVendor);
    } else {
      await this.configureCdcAcm(device, safeBaud, initVendor);
    }
  }

  private _startUsbReadLoop(): void {
    (async () => {
      let consecutiveErrors = 0;
      while (this._isOpen && this.device) {
        try {
          const res = await this.device.transferIn(this.epIn, 64);
          consecutiveErrors = 0;
          if (res.status === 'stall') {
            await this.device.clearHalt?.('in', this.epIn).catch(() => {});
          } else if (res.status === 'ok' && res.data && res.data.byteLength > 0) {
            const raw = new Uint8Array(
              res.data.buffer,
              res.data.byteOffset,
              res.data.byteLength
            );
            // FTDI prepends 2 modem-status bytes on every 64-byte IN packet
            if (this.chipType === 'FTDI') {
              const stripped = stripFtdiModemStatusBytes(raw, 64);
              if (stripped.length > 0) {
                this.appendRx(stripped);
              }
            } else {
              this.appendRx(raw);
            }
          }
        } catch (err) {
          if (!this._isOpen) break;
          consecutiveErrors += 1;
          const errName = err instanceof Error ? err.name : '';
          if (errName === 'NotFoundError' || !this.device?.opened || consecutiveErrors >= 25) {
            this._isOpen = false;
            break;
          }
          await this.device?.clearHalt?.('in', this.epIn).catch(() => {});
          await new Promise((r) => setTimeout(r, 15));
        }
      }
    })();
  }

  async write(u8: Uint8Array): Promise<void> {
    if (!this._isOpen || !this.device) throw new Error('Port closed');
    const copy = new Uint8Array(u8);
    try {
      await this.device.transferOut(this.epOut, copy);
    } catch (err) {
      await this.device.clearHalt?.('out', this.epOut).catch(() => {});
      if (!this._isOpen || !this.device.opened) throw err;
      await this.device.transferOut(this.epOut, copy);
    }
  }

  async purge(): Promise<void> {
    if (this.device && this._isOpen && this.chipType === 'FTDI') {
      await this.device
        .controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x00,
          value: 0x01,
          index: this.ftdiPortIndex,
        })
        .catch(() => {});
      await this.device
        .controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x00,
          value: 0x02,
          index: this.ftdiPortIndex,
        })
        .catch(() => {});
    }
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!this.device || !this._isOpen) return;
    try {
      if (this.chipType === 'FTDI') {
        // bit 14 of SIO_SET_DATA (0x04): 0x4008 = break ON, 0x0008 = break OFF (8N1)
        await this.device.controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x04,
          value: on ? 0x4008 : 0x0008,
          index: this.ftdiPortIndex,
        });
      } else if (this.chipType === 'CH340') {
        // Read-modify-write CH340 break/LCR registers (0xC0, 0x95, 0x1805, 0, regBuf[2])
        let baseBreakReg = 0x01;
        let baseLcrReg = 0xc3;
        if (this.device.controlTransferIn) {
          try {
            const res = await this.device.controlTransferIn(
              {
                requestType: 'vendor',
                recipient: 'device',
                request: 0x95,
                value: 0x1805,
                index: 0,
              },
              2
            );
            if (res.status === 'ok' && res.data && res.data.byteLength >= 2) {
              baseBreakReg = res.data.getUint8(0) & 0xff;
              baseLcrReg = res.data.getUint8(1) & 0xff;
            }
          } catch {
            // Fall back to default register bits above
          }
        }
        const nextBreakReg = on ? baseBreakReg & 0xfe : baseBreakReg | 0x01;
        const nextLcrReg = on ? baseLcrReg & 0xbf : baseLcrReg | 0x40;
        const word = ((nextLcrReg & 0xff) << 8) | (nextBreakReg & 0xff);
        await this.device.controlTransferOut({
          requestType: 'vendor',
          recipient: 'device',
          request: 0x9a,
          value: 0x1805,
          index: word,
        });
      } else if (this.chipType === 'CP210X') {
        await this.device.controlTransferOut({
          requestType: 'vendor',
          recipient: 'interface',
          request: 0x05,
          value: on ? 0x0001 : 0x0000,
          index: this.controlInterfaceNumber,
        });
      } else if (this.chipType === 'PL2303' || this.chipType === 'CDC') {
        const targets =
          this.controlInterfaceNumber !== this.interfaceNumber
            ? [this.controlInterfaceNumber, this.interfaceNumber]
            : [this.interfaceNumber];
        for (const ifaceIdx of targets) {
          await this.device
            .controlTransferOut({
              requestType: 'class',
              recipient: 'interface',
              request: 0x23,
              value: on ? 0xffff : 0x0000,
              index: ifaceIdx,
            })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore unsupported break control
    }
  }

  /**
   * Baud-Break Wake Fallback for adapters without hardware SEND_BREAK support:
   * 130 bps -> flush RX -> send 0x00 (~69.2ms continuous LOW pulse) -> wait 70ms ->
   * restore 10,400 bps -> wait 120ms -> flush RX.
   */
  async baudBreakWake(): Promise<void> {
    if (!this.device || !this._isOpen) return;
    await this.configureSerialLine(130, false);
    this.clearRx();
    await this.write(new Uint8Array([0x00]));
    await new Promise((r) => setTimeout(r, 70));
    await this.configureSerialLine(10400, false);
    await new Promise((r) => setTimeout(r, 120));
    this.clearRx();
  }

  /**
   * Executes one K-Line request/reply transaction using TX Echo filtering,
   * Tail-Anchor Guard (for 75B/139B flash blocks), and strict write-block ACK validation.
   */
  async xfer(
    tx: Uint8Array,
    listenMs = 800,
    maxRx = 64
  ): Promise<Uint8Array | null> {
    if (!this.device || !this._isOpen) return null;
    await this.purge();
    await this.write(tx);

    const hardCap = maxRx + tx.length + 32;
    const deadline = Date.now() + listenMs;
    while (Date.now() < deadline && this._rx.length < hardCap) {
      const cur = this._rx;
      if (cur.length > 0 && !stillReceivingOnlyTxEcho(cur, tx)) {
        const extracted = extractValidKlineReplyFrame(cur, tx);
        if (extracted) {
          this.clearRx();
          return extracted;
        }
      }
      await new Promise((r) => setTimeout(r, 4));
    }

    const finalReply = extractValidKlineReplyFrame(this._rx, tx);
    this.clearRx();
    return finalReply;
  }

  async disconnect(): Promise<void> {
    this._isOpen = false;
    try {
      await this.device?.close();
    } catch {
      // ignore
    }
    this.device = null;
    this.clearRx();
  }
}

/* =============================================================================
 * K-Line TX Echo Filtering & Tail-Anchor Guard Helpers (Chunk 96 / 102 Fix)
 * ========================================================================== */

const HONDA_REPLY_HEADERS = new Set<number>([
  0x02, 0x0b, 0x0c, 0x0d, 0x0e, 0x7b, 0x7c, 0x7d, 0x7e,
]);
const HONDA_WRITE_REPLY_HEADERS = new Set<number>([0x0e, 0x0c, 0x02, 0x7e, 0x7c]);
const HONDA_WRITE_REPLY_STATUS = new Set<number>([0x06, 0x01, 0x02, 0x00]);

function validateKlineFrameChecksum(frame: Uint8Array, len = frame.length): boolean {
  if (len <= 0 || len > frame.length) return false;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += frame[i] & 0xff;
  }
  return (sum & 0xff) === 0;
}

function indexOfByteSequence(
  haystack: Uint8Array,
  needle: Uint8Array,
  start: number,
  endExclusive: number
): number {
  if (needle.length === 0) return -1;
  const limit = Math.min(endExclusive, haystack.length) - needle.length;
  for (let i = Math.max(0, start); i <= limit; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

export function stripFtdiModemStatusBytes(raw: Uint8Array, packetSize = 64): Uint8Array {
  if (raw.length <= 0) return new Uint8Array(0);
  const step = Math.max(64, packetSize);
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  for (let off = 0; off < raw.length; off += step) {
    const chunkEnd = Math.min(raw.length, off + step);
    if (chunkEnd - off > 2) {
      const part = raw.subarray(off + 2, chunkEnd);
      chunks.push(part);
      totalLen += part.length;
    }
  }
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of chunks) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export function stillReceivingOnlyTxEcho(
  accumulated: Uint8Array,
  tx: Uint8Array
): boolean {
  if (accumulated.length === 0) return true;
  if (accumulated.length <= tx.length) {
    let allEqual = true;
    for (let i = 0; i < accumulated.length; i++) {
      if (accumulated[i] !== tx[i]) {
        allEqual = false;
        break;
      }
    }
    if (allEqual) return true;
  }
  if (tx.length >= 16 && accumulated.length >= 4 && accumulated.length < tx.length) {
    if (
      accumulated[0] === tx[0] &&
      accumulated[1] === tx[1] &&
      accumulated[2] === tx[2] &&
      accumulated[3] === tx[3]
    ) {
      return true;
    }
  }
  return false;
}

export function isHondaReplyHeader(byteVal: number): boolean {
  return HONDA_REPLY_HEADERS.has(byteVal & 0xff);
}

export function isFlashWriteBlockTx(tx: Uint8Array): boolean {
  if (tx.length < 16) return false;
  const h0 = tx[0] & 0xff;
  const h3 = tx[3] & 0xff;
  return (h0 === 0x7e || h0 === 0x7c) && h3 === 0x06;
}

export function isValidFlashWriteBlockReply(frame: Uint8Array): boolean {
  if (frame.length !== 4 && frame.length !== 5 && frame.length !== 7) return false;
  const h0 = frame[0] & 0xff;
  const len = frame[1] & 0xff;
  if (len !== frame.length) return false;
  if (!HONDA_WRITE_REPLY_HEADERS.has(h0)) return false;
  const b2 = frame[2] & 0xff;
  const statusOk =
    len === 4 ? b2 === 0x00 : HONDA_WRITE_REPLY_STATUS.has(b2);
  return statusOk && validateKlineFrameChecksum(frame, frame.length);
}

export function extractValidKlineReplyFrame(
  raw: Uint8Array,
  txSent: Uint8Array
): Uint8Array | null {
  if (raw.length === 0) return null;
  const isWriteBlock = isFlashWriteBlockTx(txSent);

  // 1. Strip up to 4 leading break-glitch 0x00 / 0xFF bytes
  let start = 0;
  while (start < raw.length && start < 4) {
    const v = raw[start] & 0xff;
    if (v === 0x00 || v === 0xff) start++;
    else break;
  }

  // 2. Strip repeated wake echo FE 04 72 8C if present
  while (
    start + 4 <= raw.length &&
    (raw[start] & 0xff) === 0xfe &&
    (raw[start + 1] & 0xff) === 0x04 &&
    (raw[start + 2] & 0xff) === 0x72 &&
    (raw[start + 3] & 0xff) === 0x8c
  ) {
    start += 4;
  }

  // 3. Exact prefix TX echo strip
  if (
    txSent.length > 0 &&
    indexOfByteSequence(raw, txSent, start, start + txSent.length) === start
  ) {
    start += txSent.length;
  } else if (txSent.length >= 16) {
    // 4. Tail-Anchor Guard for large flash write packets (75B / 139B)
    const headerPrefix = txSent.subarray(0, 4);
    const tailAnchor = txSent.subarray(txSent.length - 6, txSent.length);
    const hdrPos = indexOfByteSequence(raw, headerPrefix, start, raw.length);
    const minTailPos =
      hdrPos >= 0 ? hdrPos + Math.max(8, txSent.length - 24) : start;
    const tailPos = indexOfByteSequence(raw, tailAnchor, minTailPos, raw.length);

    if (tailPos >= 0) {
      start = tailPos + 6;
    } else if (hdrPos >= 0) {
      const expectedEnd = hdrPos + txSent.length;
      if (raw.length < expectedEnd + 4) return null;
      start = expectedEnd;
    } else if (
      isWriteBlock &&
      raw.length - start >= 16 &&
      raw.length - start <= txSent.length + 2
    ) {
      for (let txOff = 6; txOff <= txSent.length - 20; txOff += 16) {
        const midSlice = txSent.subarray(txOff, txOff + 16);
        if (indexOfByteSequence(raw, midSlice, start, raw.length) >= 0) {
          return null;
        }
      }
    }
  } else if (txSent.length > 0) {
    // Fallback search for short TX echo in first 64 bytes
    const echoPos = indexOfByteSequence(
      raw,
      txSent,
      start,
      Math.min(raw.length, start + 64)
    );
    if (echoPos >= 0) {
      start = echoPos + txSent.length;
    }
  }

  // 5. Scan remaining bytes for valid Honda reply header + length + checksum
  for (let i = start; i + 3 < raw.length; i++) {
    if (!isHondaReplyHeader(raw[i])) continue;
    const frameLen = raw[i + 1] & 0xff;
    if (frameLen >= 4 && frameLen <= 64 && i + frameLen <= raw.length) {
      const cand = raw.subarray(i, i + frameLen);
      if (isWriteBlock) {
        if (isValidFlashWriteBlockReply(cand)) return cand;
      } else if (validateKlineFrameChecksum(cand, frameLen)) {
        return cand;
      }
    }
  }
  return null;
}

/* =============================================================================
 * Wireless Helpers: Packet formatting, Telemetry parsing, URL safety
 * ========================================================================== */

function formatBytesHexPreview(bytes: Uint8Array, maxBytes = 32): string {
  const slice = bytes.length > maxBytes ? bytes.subarray(0, maxBytes) : bytes;
  const hex = Array.from(slice)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
  return bytes.length > maxBytes ? `${hex} ...` : hex;
}

function formatBytesTextPreview(bytes: Uint8Array): string {
  try {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const cleaned = text.replace(/[^\x20-\x7Eก-๛]/g, '').trim();
    return cleaned.slice(0, 120);
  } catch {
    return '';
  }
}

function toFiniteNum(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function parseWirelessTelemetryPacket(
  rawText: string
): LiveTelemetrySample | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const kv: Record<string, number> = {};

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          const num = toFiniteNum(value);
          if (num !== undefined) {
            kv[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = num;
          }
        }
      }
    } catch {
      // Fall through to KV regex parsing
    }
  }

  if (Object.keys(kv).length === 0) {
    const pairRegex = /([A-Za-z][A-Za-z0-9_]{0,18})\s*[:=]\s*(-?\d+(?:\.\d+)?)/g;
    let match: RegExpExecArray | null;
    while ((match = pairRegex.exec(trimmed)) !== null) {
      const num = Number(match[2]);
      if (Number.isFinite(num)) {
        kv[match[1].toLowerCase().replace(/[^a-z0-9]/g, '')] = num;
      }
    }
  }

  if (Object.keys(kv).length === 0) return null;

  const pick = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      if (k in kv) return kv[k];
    }
    return undefined;
  };

  const rpm = pick('rpm', 'enginerpm', 'rev');
  const tpsPct = pick('tps', 'tpspct', 'throttle');
  const lambdaVal = pick('lambda');
  const afrRaw = pick('afr', 'airfuel', 'airfuelratio');
  const afr =
    afrRaw !== undefined
      ? afrRaw
      : lambdaVal !== undefined
      ? Number((lambdaVal * 14.7).toFixed(2))
      : undefined;
  const ectC = pick('ect', 'ectc', 'temp', 'coolant', 'watertemp');
  const iatC = pick('iat', 'iatc', 'airtemp', 'intake');
  const batteryV = pick('batteryv', 'vbat', 'batt', 'bat', 'volt', 'voltage', 'v');
  const ignAdvanceDeg = pick('ign', 'ignadvancedeg', 'advance', 'timing', 'spark');
  const injectorMs = pick('inj', 'injectorms', 'injms', 'pw');
  const mapKpa = pick('map', 'mapkpa', 'kpa', 'pressure');
  const o2Voltage = pick('o2', 'o2voltage', 'o2v');
  const stftPct = pick('stft', 'stftpct', 'trim');

  const hasValidMetric =
    rpm !== undefined ||
    tpsPct !== undefined ||
    afr !== undefined ||
    ectC !== undefined ||
    batteryV !== undefined ||
    mapKpa !== undefined ||
    ignAdvanceDeg !== undefined ||
    injectorMs !== undefined;

  if (!hasValidMetric) return null;

  return {
    timestamp: Date.now(),
    rpm: rpm ?? 0,
    tpsPct: tpsPct ?? 0,
    afr: afr ?? 0,
    ectC: ectC ?? 0,
    iatC: iatC ?? 0,
    batteryV: batteryV ?? 0,
    ignAdvanceDeg: ignAdvanceDeg ?? 0,
    injectorMs: injectorMs ?? 0,
    mapKpa: mapKpa ?? 0,
    ...(o2Voltage !== undefined ? { o2Voltage } : {}),
    ...(stftPct !== undefined ? { stftPct } : {}),
  };
}

export function validateWifiEndpointUrl(
  rawUrl: string,
  mode: WifiProtocolMode
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('กรุณากรอกที่อยู่ IP หรือ URL ของอุปกรณ์ Wi-Fi');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      mode === 'WS'
        ? 'รูปแบบ URL ไม่ถูกต้อง (ตัวอย่าง: ws://192.168.4.1:81)'
        : 'รูปแบบ URL ไม่ถูกต้อง (ตัวอย่าง: http://192.168.4.1/telemetry)'
    );
  }
  if (mode === 'WS' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error('โหมด WebSocket ต้องขึ้นต้นด้วย ws:// หรือ wss://');
  }
  if (
    mode === 'HTTP' &&
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'https:'
  ) {
    throw new Error('โหมด HTTP Poll ต้องขึ้นต้นด้วย http:// หรือ https://');
  }
  return parsed.toString();
}

export function parseHexStringToBytes(hexText: string): Uint8Array {
  const cleaned = hexText.replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (!cleaned || cleaned.length % 2 !== 0) {
    throw new Error('รูปแบบ HEX ไม่ถูกต้อง (ต้องเป็นเลขฐาน 16 ครบคู่ เช่น 72 05 00 F0 99)');
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/* =============================================================================
 * Web Bluetooth (BLE) Transport — Nordic UART / HM-10 / ELM327 BLE / ESP32 BLE
 * ========================================================================== */

const BLE_KNOWN_PROFILES: Array<{
  name: string;
  service: string;
  notifyChar?: string;
  writeChar?: string;
}> = [
  {
    name: 'Nordic UART (ESP32 BLE)',
    service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    notifyChar: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
    writeChar: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  },
  {
    name: 'HM-10 / JDY Serial BLE',
    service: '0000ffe0-0000-1000-8000-00805f9b34fb',
    notifyChar: '0000ffe1-0000-1000-8000-00805f9b34fb',
    writeChar: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'ELM327 / OBD-II BLE (FFF0)',
    service: '0000fff0-0000-1000-8000-00805f9b34fb',
    notifyChar: '0000fff1-0000-1000-8000-00805f9b34fb',
    writeChar: '0000fff2-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Vgate / Carista OBD BLE',
    service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    notifyChar: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
    writeChar: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  },
  {
    name: 'Microchip Transparent UART',
    service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    notifyChar: '49535343-1e4d-4bd9-ba61-23c647249616',
    writeChar: '49535343-8841-43f4-a8d4-ecbe34729bb3',
  },
  {
    name: 'ESP32 K-Line Bridge (ABF0)',
    service: '0000abf0-0000-1000-8000-00805f9b34fb',
  },
];

const BLE_BATTERY_SERVICE = 'battery_service';
const BLE_BATTERY_LEVEL_CHAR = 'battery_level';

export interface WirelessTransportCallbacks {
  onPacket?: (packet: WirelessPacketEvent) => void;
  onTelemetry?: (sample: LiveTelemetrySample) => void;
  onDisconnect?: (reason: string) => void;
}

function parseBridgeControlJson(
  text: string
): 'INVALID_KEY' | 'CONTROL' | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.error === 'INVALID_KEY') return 'INVALID_KEY';
    if (
      obj.mode === 'BRIDGE' ||
      obj.mode === 'KLINE_BRIDGE' ||
      obj.wake === 'DONE'
    ) {
      return 'CONTROL';
    }
    return null;
  } catch {
    return null;
  }
}

const NORDIC_UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';

export class WebBluetoothKlineTransport implements KlineLinkAdapter {
  private device: BluetoothDeviceLike | null = null;
  private gatt: BluetoothRemoteGATTServerLike | null = null;
  private notifyChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  private _isOpen = false;
  private _rx = new Uint8Array(0);
  private _textLineBuf = '';
  private _notifyHandler: ((ev: Event) => void) | null = null;
  private _disconnectHandler: (() => void) | null = null;
  private nativeClient: BwjNativeBleClient | null = null;
  private nativeDeviceId: string | null = null;
  private nativeServiceUuid: string | null = null;
  private nativeNotifyUuid: string | null = null;
  private nativeWriteUuid: string | null = null;
  private nativeWriteNoResp = false;
  private nativeConnected = false;
  private nativeMtuPayload = 20;
  private callbacks: WirelessTransportCallbacks = {};

  public deviceLabel = 'Bluetooth BLE';
  public serviceUuid: string | null = null;
  public batteryPct: number | null = null;
  public rxBytes = 0;
  public txBytes = 0;
  public packetCount = 0;

  constructor(callbacks: WirelessTransportCallbacks = {}) {
    this.callbacks = callbacks;
  }

  get isOpen(): boolean {
    if (this.nativeClient) {
      return this._isOpen && this.nativeConnected;
    }
    return this._isOpen && Boolean(this.gatt?.connected);
  }

  get rx(): Uint8Array {
    return this._rx;
  }

  clearRx(): void {
    this._rx = new Uint8Array(0);
  }

  private appendRx(chunk: Uint8Array): void {
    if (!chunk.length) return;
    const merged = new Uint8Array(this._rx.length + chunk.length);
    merged.set(this._rx, 0);
    merged.set(chunk, this._rx.length);
    if (merged.length > 65536) {
      this._rx = merged.slice(merged.length - 32768);
    } else {
      this._rx = merged;
    }
  }

  private handleIncomingBytes(bytes: Uint8Array): void {
    if (!bytes.length) return;
    this.rxBytes += bytes.length;
    this.packetCount += 1;

    let decodedTelemetry: LiveTelemetrySample | null = null;
    let isControlReply = false;
    try {
      const chunkText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      isControlReply = parseBridgeControlJson(chunkText) !== null;
      if (!isControlReply) {
        this._textLineBuf += chunkText;
        if (this._textLineBuf.length > 2048) {
          this._textLineBuf = this._textLineBuf.slice(-1024);
        }

        if (this._textLineBuf.includes('\n') || this._textLineBuf.includes('\r')) {
          const lines = this._textLineBuf.split(/[\r\n]+/);
          this._textLineBuf = lines.pop() ?? '';
          for (const line of lines) {
            if (parseBridgeControlJson(line) !== null) continue;
            const parsed = parseWirelessTelemetryPacket(line);
            if (parsed) {
              decodedTelemetry = parsed;
              this.callbacks.onTelemetry?.(parsed);
            }
          }
        } else {
          const single = parseWirelessTelemetryPacket(chunkText);
          if (single) {
            decodedTelemetry = single;
            this.callbacks.onTelemetry?.(single);
            this._textLineBuf = '';
          }
        }
      }
    } catch {
      // Binary K-Line payload
    }

    if (!isControlReply) {
      this.appendRx(bytes);
    }

    this.callbacks.onPacket?.({
      id: `ble-rx-${Date.now()}-${this.packetCount}`,
      timestamp: Date.now(),
      source: 'BLUETOOTH',
      direction: 'RX',
      byteLength: bytes.length,
      hexPreview: formatBytesHexPreview(bytes),
      textPreview: formatBytesTextPreview(bytes),
      parsedTelemetry: decodedTelemetry,
    });
  }

  private async connectNative(client: BwjNativeBleClient): Promise<void> {
    await client.initialize();

    const optionalServices = [
      ...BLE_KNOWN_PROFILES.map((p) => p.service),
      '0000180f-0000-1000-8000-00805f9b34fb',
      '0000180a-0000-1000-8000-00805f9b34fb',
    ];

    const device = await client.requestDevice({ optionalServices });
    this.nativeClient = client;
    this.nativeDeviceId = device.deviceId;
    this.nativeConnected = true;

    await client.connect(device.deviceId, () => {
      const wasOpen = this._isOpen;
      this.nativeConnected = false;
      this._isOpen = false;
      if (wasOpen) {
        this.callbacks.onDisconnect?.('อุปกรณ์ Bluetooth ตัดการเชื่อมต่อแล้ว');
      }
    });

    const services = await client.getServices(device.deviceId);
    let foundServiceUuid: string | null = null;
    let foundNotifyUuid: string | null = null;
    let foundWriteUuid: string | null = null;
    let foundWriteNoResp = false;

    const norm = (uuid: string) => uuid.trim().toLowerCase();
    const matchesUuid = (a: string, b: string) => {
      const na = norm(a);
      const nb = norm(b);
      if (na === nb) return true;
      if (na.length === 4 && nb === `0000${na}-0000-1000-8000-00805f9b34fb`) return true;
      if (nb.length === 4 && na === `0000${nb}-0000-1000-8000-00805f9b34fb`) return true;
      return false;
    };

    for (const profile of BLE_KNOWN_PROFILES) {
      const svc = services.find((s) => matchesUuid(s.uuid, profile.service));
      if (!svc) continue;
      const chars = svc.characteristics ?? [];
      let nChar = profile.notifyChar
        ? chars.find((c) => matchesUuid(c.uuid, profile.notifyChar!)) ?? null
        : null;
      let wChar = profile.writeChar
        ? chars.find((c) => matchesUuid(c.uuid, profile.writeChar!)) ?? null
        : null;
      if (!nChar) {
        nChar = chars.find((c) => c.properties?.notify || c.properties?.indicate) ?? null;
      }
      if (!wChar) {
        wChar =
          chars.find((c) => c.properties?.write || c.properties?.writeWithoutResponse) ?? null;
      }
      if (nChar || wChar) {
        foundServiceUuid = svc.uuid;
        foundNotifyUuid = nChar?.uuid ?? null;
        foundWriteUuid = (wChar ?? nChar)?.uuid ?? null;
        foundWriteNoResp = Boolean((wChar ?? nChar)?.properties?.writeWithoutResponse);
        break;
      }
    }

    if (!foundServiceUuid) {
      for (const svc of services) {
        const chars = svc.characteristics ?? [];
        const nChar = chars.find((c) => c.properties?.notify || c.properties?.indicate) ?? null;
        const wChar =
          chars.find((c) => c.properties?.write || c.properties?.writeWithoutResponse) ?? null;
        if (nChar || wChar) {
          foundServiceUuid = svc.uuid;
          foundNotifyUuid = nChar?.uuid ?? null;
          foundWriteUuid = (wChar ?? nChar)?.uuid ?? null;
          foundWriteNoResp = Boolean((wChar ?? nChar)?.properties?.writeWithoutResponse);
          break;
        }
      }
    }

    if (!foundServiceUuid || (!foundNotifyUuid && !foundWriteUuid)) {
      await client.disconnect(device.deviceId).catch(() => undefined);
      this.nativeConnected = false;
      this.nativeDeviceId = null;
      this.nativeClient = null;
      throw new Error(
        'ไม่พบช่องรับ-ส่งข้อมูล BLE UART/OBD บนอุปกรณ์นี้ (รองรับ ESP32 Nordic UART, HM-10, ELM327 BLE)'
      );
    }

    try {
      const battSvc = services.find((s) => matchesUuid(s.uuid, '180f'));
      const battChar = battSvc?.characteristics?.find((c) => matchesUuid(c.uuid, '2a19'));
      if (battSvc && battChar && typeof client.read === 'function') {
        const dv = await client.read(device.deviceId, battSvc.uuid, battChar.uuid);
        if (dv && dv.byteLength >= 1) {
          this.batteryPct = dv.getUint8(0);
        }
      }
    } catch {
      this.batteryPct = null;
    }

    try {
      if (typeof client.getMtu === 'function') {
        const mtu = await client.getMtu(device.deviceId);
        if (Number.isFinite(mtu) && mtu > 23) {
          this.nativeMtuPayload = Math.min(182, Math.max(20, mtu - 3));
        }
      }
    } catch {
      this.nativeMtuPayload = 20;
    }

    this.serviceUuid = foundServiceUuid;
    this.nativeServiceUuid = foundServiceUuid;
    this.nativeNotifyUuid = foundNotifyUuid;
    this.nativeWriteUuid = foundWriteUuid;
    this.nativeWriteNoResp = foundWriteNoResp;
    this.deviceLabel = `${device.name?.trim() || 'BLE Device'} (Native BLE)`;
    this._rx = new Uint8Array(0);
    this._textLineBuf = '';
    this.rxBytes = 0;
    this.txBytes = 0;
    this.packetCount = 0;

    if (foundNotifyUuid) {
      await client.startNotifications(
        device.deviceId,
        foundServiceUuid,
        foundNotifyUuid,
        (val: DataView) => {
          if (!val || val.byteLength === 0) return;
          const bytes = new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
          this.handleIncomingBytes(new Uint8Array(bytes));
        }
      );
    }

    this._isOpen = true;
  }

  async connect(): Promise<void> {
    const nativeClient = getNativeBleClient();
    if (nativeClient) {
      await this.connectNative(nativeClient);
      return;
    }

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      throw new Error(
        'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth — บน iPhone ให้ต่อ Wi-Fi เปิด http://192.168.4.1/ ใน Safari หรือติดตั้งแอป BWJ reMAP iOS'
      );
    }

    const optionalServices = [
      ...BLE_KNOWN_PROFILES.map((p) => p.service),
      BLE_BATTERY_SERVICE,
      'device_information',
    ];

    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices,
    });

    if (!device.gatt) {
      throw new Error('อุปกรณ์ Bluetooth นี้ไม่รองรับการเชื่อมต่อ GATT');
    }

    const server = await device.gatt.connect();

    let foundService: BluetoothRemoteGATTServiceLike | null = null;
    let foundNotify: BluetoothRemoteGATTCharacteristicLike | null = null;
    let foundWrite: BluetoothRemoteGATTCharacteristicLike | null = null;

    // 1) Try known UART / OBD BLE service profiles first
    for (const profile of BLE_KNOWN_PROFILES) {
      try {
        const svc = await server.getPrimaryService(profile.service);
        const chars = await svc.getCharacteristics();
        let nChar: BluetoothRemoteGATTCharacteristicLike | null = null;
        let wChar: BluetoothRemoteGATTCharacteristicLike | null = null;

        if (profile.notifyChar) {
          nChar =
            chars.find((c) => c.uuid.toLowerCase() === profile.notifyChar) ?? null;
        }
        if (profile.writeChar) {
          wChar =
            chars.find((c) => c.uuid.toLowerCase() === profile.writeChar) ?? null;
        }

        if (!nChar) {
          nChar =
            chars.find((c) => c.properties?.notify || c.properties?.indicate) ??
            null;
        }
        if (!wChar) {
          wChar =
            chars.find(
              (c) => c.properties?.write || c.properties?.writeWithoutResponse
            ) ?? null;
        }

        if (nChar || wChar) {
          foundService = svc;
          foundNotify = nChar;
          foundWrite = wChar ?? nChar;
          break;
        }
      } catch {
        // Service not present on this BLE device
      }
    }

    // 2) Fallback: scan any primary service exposing notify/write
    if (!foundService) {
      try {
        const allServices = await server.getPrimaryServices();
        for (const svc of allServices) {
          try {
            const chars = await svc.getCharacteristics();
            const nChar =
              chars.find((c) => c.properties?.notify || c.properties?.indicate) ??
              null;
            const wChar =
              chars.find(
                (c) => c.properties?.write || c.properties?.writeWithoutResponse
              ) ?? null;
            if (nChar || wChar) {
              foundService = svc;
              foundNotify = nChar;
              foundWrite = wChar ?? nChar;
              break;
            }
          } catch {
            // ignore inaccessible service
          }
        }
      } catch {
        // ignore if primary services blocked
      }
    }

    if (!foundService || (!foundNotify && !foundWrite)) {
      server.disconnect();
      throw new Error(
        'ไม่พบช่องรับ-ส่งข้อมูล BLE UART/OBD บนอุปกรณ์นี้ (รองรับ ESP32 Nordic UART, HM-10, ELM327 BLE)'
      );
    }

    // Optional battery level read
    try {
      const battSvc = await server.getPrimaryService(BLE_BATTERY_SERVICE);
      const battChar = await battSvc.getCharacteristic(BLE_BATTERY_LEVEL_CHAR);
      const dv = await battChar.readValue?.();
      if (dv && dv.byteLength >= 1) {
        this.batteryPct = dv.getUint8(0);
      }
    } catch {
      this.batteryPct = null;
    }

    this.device = device;
    this.gatt = server;
    this.serviceUuid = foundService.uuid;
    this.notifyChar = foundNotify;
    this.writeChar = foundWrite;
    this.deviceLabel = `${device.name?.trim() || 'BLE Device'} (Bluetooth)`;
    this._rx = new Uint8Array(0);
    this._textLineBuf = '';
    this.rxBytes = 0;
    this.txBytes = 0;
    this.packetCount = 0;

    if (this.notifyChar) {
      this._notifyHandler = (ev: Event) => {
        const target = ev.target as BluetoothRemoteGATTCharacteristicLike | null;
        const val = target?.value;
        if (!val || val.byteLength === 0) return;
        const bytes = new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
        this.handleIncomingBytes(new Uint8Array(bytes));
      };
      this.notifyChar.addEventListener('characteristicvaluechanged', this._notifyHandler);
      await this.notifyChar.startNotifications();
    }

    this._disconnectHandler = () => {
      const wasOpen = this._isOpen;
      this._isOpen = false;
      if (wasOpen) {
        this.callbacks.onDisconnect?.('อุปกรณ์ Bluetooth ตัดการเชื่อมต่อแล้ว');
      }
    };
    device.addEventListener('gattserverdisconnected', this._disconnectHandler);

    this._isOpen = true;
  }

  async write(u8: Uint8Array): Promise<void> {
    if (this.nativeClient && this.nativeDeviceId && this.nativeServiceUuid && this.nativeWriteUuid) {
      if (!this.isOpen) {
        throw new Error('อุปกรณ์ Bluetooth ยังไม่ได้เชื่อมต่อช่องส่งข้อมูล');
      }
      const chunkSize = this.nativeMtuPayload || 20;
      for (let offset = 0; offset < u8.length; offset += chunkSize) {
        const slice = u8.slice(offset, Math.min(offset + chunkSize, u8.length));
        const dv = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
        if (this.nativeWriteNoResp) {
          await this.nativeClient.writeWithoutResponse(
            this.nativeDeviceId,
            this.nativeServiceUuid,
            this.nativeWriteUuid,
            dv
          );
        } else {
          await this.nativeClient.write(
            this.nativeDeviceId,
            this.nativeServiceUuid,
            this.nativeWriteUuid,
            dv
          );
        }
      }
      this.txBytes += u8.length;
      this.packetCount += 1;
      this.callbacks.onPacket?.({
        id: `ble-tx-${Date.now()}-${this.packetCount}`,
        timestamp: Date.now(),
        source: 'BLUETOOTH',
        direction: 'TX',
        byteLength: u8.length,
        hexPreview: formatBytesHexPreview(u8),
        textPreview: formatBytesTextPreview(u8),
      });
      return;
    }

    if (!this.isOpen || !this.writeChar) {
      throw new Error('อุปกรณ์ Bluetooth ยังไม่ได้เชื่อมต่อช่องส่งข้อมูล');
    }
    const MTU_CHUNK = 20;
    for (let offset = 0; offset < u8.length; offset += MTU_CHUNK) {
      const slice = u8.slice(offset, Math.min(offset + MTU_CHUNK, u8.length));
      if (
        this.writeChar.properties?.writeWithoutResponse &&
        typeof this.writeChar.writeValueWithoutResponse === 'function'
      ) {
        await this.writeChar.writeValueWithoutResponse(slice);
      } else if (typeof this.writeChar.writeValueWithResponse === 'function') {
        await this.writeChar.writeValueWithResponse(slice);
      } else if (typeof this.writeChar.writeValue === 'function') {
        await this.writeChar.writeValue(slice);
      } else {
        throw new Error('Characteristic ไม่รองรับการเขียนข้อมูล');
      }
    }
    this.txBytes += u8.length;
    this.packetCount += 1;
    this.callbacks.onPacket?.({
      id: `ble-tx-${Date.now()}-${this.packetCount}`,
      timestamp: Date.now(),
      source: 'BLUETOOTH',
      direction: 'TX',
      byteLength: u8.length,
      hexPreview: formatBytesHexPreview(u8),
      textPreview: formatBytesTextPreview(u8),
    });
  }

  async writeText(text: string): Promise<void> {
    const encoded = new TextEncoder().encode(text);
    await this.write(encoded);
  }

  async purge(): Promise<void> {
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!on || !this.isOpen) return;
    if (this.serviceUuid?.toLowerCase() === NORDIC_UART_SERVICE_UUID) {
      await this.writeText('WAKE');
    }
  }

  async disconnect(): Promise<void> {
    this._isOpen = false;
    if (this.nativeClient && this.nativeDeviceId) {
      const client = this.nativeClient;
      const devId = this.nativeDeviceId;
      if (this.nativeServiceUuid && this.nativeNotifyUuid) {
        try {
          await client.stopNotifications(devId, this.nativeServiceUuid, this.nativeNotifyUuid);
        } catch {
          // ignore
        }
      }
      try {
        await client.disconnect(devId);
      } catch {
        // ignore
      }
      this.nativeConnected = false;
      this.nativeDeviceId = null;
      this.nativeServiceUuid = null;
      this.nativeNotifyUuid = null;
      this.nativeWriteUuid = null;
      this.nativeWriteNoResp = false;
      this.nativeMtuPayload = 20;
      this.nativeClient = null;
    }
    if (this.notifyChar && this._notifyHandler) {
      try {
        this.notifyChar.removeEventListener(
          'characteristicvaluechanged',
          this._notifyHandler
        );
        await this.notifyChar.stopNotifications?.();
      } catch {
        // ignore
      }
    }
    if (this.device && this._disconnectHandler) {
      try {
        this.device.removeEventListener(
          'gattserverdisconnected',
          this._disconnectHandler
        );
      } catch {
        // ignore
      }
    }
    try {
      this.gatt?.disconnect();
    } catch {
      // ignore
    }
    this._notifyHandler = null;
    this._disconnectHandler = null;
    this.notifyChar = null;
    this.writeChar = null;
    this.gatt = null;
    this.device = null;
    this.clearRx();
  }
}

/* =============================================================================
 * Wi-Fi Transport — WebSocket (ws:// / wss://) & HTTP JSON/Text Polling
 * ========================================================================== */

export class WifiSocketKlineTransport implements KlineLinkAdapter {
  private ws: WebSocket | null = null;
  private pollTimer: number | null = null;
  private pollAbort: AbortController | null = null;
  private _isOpen = false;
  private _rx = new Uint8Array(0);
  private _textLineBuf = '';
  private callbacks: WirelessTransportCallbacks = {};
  private lastBridgeError: string | null = null;

  public mode: WifiProtocolMode = 'WS';
  public endpointUrl = '';
  public deviceLabel = 'Wi-Fi ECU Bridge';
  public latencyMs: number | null = null;
  public rxBytes = 0;
  public txBytes = 0;
  public packetCount = 0;

  constructor(callbacks: WirelessTransportCallbacks = {}) {
    this.callbacks = callbacks;
  }

  get isOpen(): boolean {
    if (!this._isOpen) return false;
    if (this.mode === 'WS') {
      return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    }
    return true;
  }

  get rx(): Uint8Array {
    return this._rx;
  }

  clearRx(): void {
    this._rx = new Uint8Array(0);
  }

  private appendRx(chunk: Uint8Array): void {
    if (!chunk.length) return;
    const merged = new Uint8Array(this._rx.length + chunk.length);
    merged.set(this._rx, 0);
    merged.set(chunk, this._rx.length);
    if (merged.length > 65536) {
      this._rx = merged.slice(merged.length - 32768);
    } else {
      this._rx = merged;
    }
  }

  private emitIncomingData(
    bytes: Uint8Array,
    rawText: string | null,
    measuredRttMs?: number,
    isBinaryFrame = false
  ): void {
    if (measuredRttMs !== undefined && Number.isFinite(measuredRttMs)) {
      this.latencyMs = Math.max(1, Math.round(measuredRttMs));
    }
    if (!bytes.length) return;
    this.rxBytes += bytes.length;
    this.packetCount += 1;

    let decodedTelemetry: LiveTelemetrySample | null = null;
    const controlKind =
      !isBinaryFrame && rawText !== null ? parseBridgeControlJson(rawText) : null;
    if (controlKind === 'INVALID_KEY') {
      this.lastBridgeError =
        'คีย์เชื่อมบอร์ด Wi-Fi ไม่ถูกต้อง (INVALID_KEY) — ตรวจสอบคีย์ให้ตรงกับโค้ด ESP32';
    }
    const isControlReply = controlKind !== null;

    if (isBinaryFrame || !isControlReply) {
      this.appendRx(bytes);
    }

    const text = isBinaryFrame
      ? ''
      : rawText ?? new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (text && !isControlReply) {
      const direct = parseWirelessTelemetryPacket(text);
      if (direct) {
        decodedTelemetry = direct;
        this.callbacks.onTelemetry?.(direct);
        this._textLineBuf = '';
      } else {
        this._textLineBuf += text;
        if (this._textLineBuf.length > 2048) {
          this._textLineBuf = this._textLineBuf.slice(-1024);
        }
        if (this._textLineBuf.includes('\n') || this._textLineBuf.includes('\r')) {
          const lines = this._textLineBuf.split(/[\r\n]+/);
          this._textLineBuf = lines.pop() ?? '';
          for (const line of lines) {
            const parsed = parseWirelessTelemetryPacket(line);
            if (parsed) {
              decodedTelemetry = parsed;
              this.callbacks.onTelemetry?.(parsed);
            }
          }
        }
      }
    }

    this.callbacks.onPacket?.({
      id: `wifi-rx-${Date.now()}-${this.packetCount}`,
      timestamp: Date.now(),
      source: 'WIFI',
      direction: 'RX',
      byteLength: bytes.length,
      hexPreview: formatBytesHexPreview(bytes),
      textPreview: text ? text.replace(/[\r\n]+/g, ' ').slice(0, 120) : formatBytesTextPreview(bytes),
      parsedTelemetry: decodedTelemetry,
    });
  }

  async connect(rawUrl: string, mode: WifiProtocolMode): Promise<void> {
    const validUrl = validateWifiEndpointUrl(rawUrl, mode);
    this.mode = mode;
    this.endpointUrl = validUrl;
    this._rx = new Uint8Array(0);
    this._textLineBuf = '';
    this.rxBytes = 0;
    this.txBytes = 0;
    this.packetCount = 0;
    this.latencyMs = null;
    this.lastBridgeError = null;

    const hostLabel = new URL(validUrl).host;
    this.deviceLabel =
      mode === 'WS' ? `Wi-Fi WS (${hostLabel})` : `Wi-Fi HTTP (${hostLabel})`;

    if (mode === 'WS') {
      const isHttpsPage =
        typeof window !== 'undefined' && window.location.protocol === 'https:';
      if (isHttpsPage && validUrl.toLowerCase().startsWith('ws://')) {
        throw new Error(
          `เบราว์เซอร์ (โดยเฉพาะ iPhone Safari/Chrome) บล็อก ${validUrl} จากหน้า https:// — ให้เชื่อม Wi-Fi "BWJ-WIFI" แล้วเปิด http://192.168.4.1/ ใน Safari โดยตรง (และเปิด Local Network ให้ Safari)`
        );
      }
      await new Promise<void>((resolve, reject) => {
        const startedAt = performance.now();
        let settled = false;
        let ws: WebSocket;
        try {
          ws = new WebSocket(validUrl);
        } catch (err) {
          reject(
            new Error(
              `เบราว์เซอร์บล็อกการเชื่อม ${validUrl} (${err instanceof Error ? err.message : 'SecurityError'}) — บน iPhone ให้เปิด http://192.168.4.1/ ใน Safari โดยตรง`
            )
          );
          return;
        }
        ws.binaryType = 'arraybuffer';
        this.ws = ws;

        const timeoutId = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            try {
              ws.close();
            } catch {
              // ignore
            }
            reject(
              new Error(
                `เชื่อมต่อ Wi-Fi WebSocket ไม่สำเร็จภายใน 5 วินาที (${validUrl})`
              )
            );
          }
        }, 5000);

        ws.onopen = () => {
          window.clearTimeout(timeoutId);
          this.latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
          this._isOpen = true;
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        ws.onmessage = async (ev: MessageEvent) => {
          if (typeof ev.data === 'string') {
            const u8 = new TextEncoder().encode(ev.data);
            this.emitIncomingData(u8, ev.data, undefined, false);
          } else if (ev.data instanceof ArrayBuffer) {
            this.emitIncomingData(new Uint8Array(ev.data), null, undefined, true);
          } else if (ev.data instanceof Blob) {
            const buf = await ev.data.arrayBuffer();
            this.emitIncomingData(new Uint8Array(buf), null, undefined, true);
          }
        };

        ws.onerror = () => {
          window.clearTimeout(timeoutId);
          if (!settled) {
            settled = true;
            reject(
              new Error(
                `ไม่สามารถเชื่อมต่อไปยัง Wi-Fi WebSocket (${validUrl}) — ตรวจสอบว่าเชื่อม Wi-Fi ของกล่อง/ESP32 และรองรับ ws:// หรือ wss://`
              )
            );
          }
        };

        ws.onclose = () => {
          window.clearTimeout(timeoutId);
          const wasOpen = this._isOpen;
          this._isOpen = false;
          const bridgeErr = this.lastBridgeError;
          if (!settled) {
            settled = true;
            reject(new Error(bridgeErr ?? `การเชื่อมต่อ Wi-Fi ถูกปิด (${validUrl})`));
          } else if (wasOpen) {
            this.callbacks.onDisconnect?.(bridgeErr ?? 'การเชื่อมต่อ Wi-Fi ถูกตัดแล้ว');
          }
        };
      });
      return;
    }

    // HTTP JSON / Text Polling mode — verify first real response immediately
    await this.fetchHttpOnce(validUrl);
    this._isOpen = true;
    this.pollTimer = window.setInterval(() => {
      if (!this._isOpen) return;
      void this.fetchHttpOnce(validUrl).catch((err) => {
        if (!this._isOpen) return;
        const msg = err instanceof Error ? err.message : String(err);
        this._isOpen = false;
        this.callbacks.onDisconnect?.(`สัญญาณ Wi-Fi HTTP ขาดหาย: ${msg}`);
      });
    }, 300);
  }

  private async fetchHttpOnce(url: string): Promise<void> {
    const isHttpsPage =
      typeof window !== 'undefined' && window.location.protocol === 'https:';
    if (isHttpsPage && /^http:\/\//i.test(url.trim())) {
      const host = (() => {
        try {
          return new URL(url).host;
        } catch {
          return '192.168.4.1';
        }
      })();
      throw new Error(
        `หน้าเว็บนี้เปิดผ่าน HTTPS — เบราว์เซอร์บล็อกการเรียก http://${host} โดยตรง ให้เชื่อม Wi-Fi "BWJ-WIFI" แล้วปิด 4G/5G ชั่วคราว จากนั้นเปิด http://${host}/ ในเบราว์เซอร์โดยตรง หรือสลับไปใช้ Bluetooth (BLE)`
      );
    }

    this.pollAbort?.abort();
    const ctrl = new AbortController();
    this.pollAbort = ctrl;
    const timeoutId = window.setTimeout(() => ctrl.abort(), 3500);
    const startedAt = performance.now();
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      const rtt = performance.now() - startedAt;
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const text = await res.text();
      const u8 = new TextEncoder().encode(text);
      this.emitIncomingData(u8, text, rtt);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error(
          `หมดเวลาเชื่อมต่อ Wi-Fi HTTP (3.5 วิ) — ตรวจสอบว่าเชื่อม Wi-Fi "BWJ-WIFI" แล้วและปิด 4G/5G ชั่วคราว`
        );
      }
      if (err instanceof TypeError) {
        throw new Error(
          `เรียกข้อมูล Wi-Fi HTTP ไม่สำเร็จ (อาจถูกบล็อกจาก CORS/เครือข่าย หรือไม่ได้เชื่อม Wi-Fi "BWJ-WIFI") — ลองเปิด http://192.168.4.1/ ในเบราว์เซอร์โดยตรง หรือสลับใช้ Bluetooth (BLE)`
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async write(u8: Uint8Array): Promise<void> {
    if (!this.isOpen) {
      throw new Error('ยังไม่ได้เชื่อมต่อ Wi-Fi');
    }
    if (this.mode === 'WS' && this.ws) {
      this.ws.send(new Uint8Array(u8));
    } else if (this.mode === 'HTTP') {
      const startedAt = performance.now();
      const bodyText = new TextDecoder('utf-8', { fatal: false }).decode(u8);
      const res = await fetch(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
      });
      this.latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (!res.ok) {
        throw new Error(`HTTP POST ${res.status}`);
      }
      const replyText = await res.text();
      if (replyText.trim()) {
        this.emitIncomingData(new TextEncoder().encode(replyText), replyText);
      }
    }
    this.txBytes += u8.length;
    this.packetCount += 1;
    this.callbacks.onPacket?.({
      id: `wifi-tx-${Date.now()}-${this.packetCount}`,
      timestamp: Date.now(),
      source: 'WIFI',
      direction: 'TX',
      byteLength: u8.length,
      hexPreview: formatBytesHexPreview(u8),
      textPreview: formatBytesTextPreview(u8),
    });
  }

  async writeText(text: string): Promise<void> {
    if (!this.isOpen) {
      throw new Error('ยังไม่ได้เชื่อมต่อ Wi-Fi');
    }
    const u8 = new TextEncoder().encode(text);
    if (this.mode === 'WS' && this.ws) {
      this.ws.send(text);
      this.txBytes += u8.length;
      this.packetCount += 1;
      this.callbacks.onPacket?.({
        id: `wifi-tx-${Date.now()}-${this.packetCount}`,
        timestamp: Date.now(),
        source: 'WIFI',
        direction: 'TX',
        byteLength: u8.length,
        hexPreview: formatBytesHexPreview(u8),
        textPreview: text,
      });
      return;
    }
    await this.write(u8);
  }

  async purge(): Promise<void> {
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!on) return;
    if (this.mode === 'WS' && this.isOpen && this.ws) {
      await this.writeText('WAKE');
    }
  }

  async disconnect(): Promise<void> {
    this._isOpen = false;
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.pollAbort?.abort();
    this.pollAbort = null;
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // ignore
      }
    }
    this.clearRx();
  }
}
