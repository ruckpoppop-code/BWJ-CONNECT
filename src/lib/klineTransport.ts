import { KlineLinkAdapter } from './hondaEcuFlash';

/* =============================================================================
 * klineTransport.ts — Real Web Serial API (10400 baud K-line) + WebUSB FTDI/CH340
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

export interface NavigatorWithSerial extends Navigator {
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
  transferIn(
    endpointNumber: number,
    length: number
  ): Promise<{ status: string; data?: DataView }>;
  transferOut(
    endpointNumber: number,
    data: BufferSource
  ): Promise<{ status: string; bytesWritten: number }>;
}

export interface NavigatorWithUsb extends Navigator {
  usb?: {
    requestDevice: (options: {
      filters: Array<{ vendorId: number }>;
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

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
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

export async function getAuthorizedUsbDevices(): Promise<UsbDeviceLike[]> {
  if (!isWebUsbSupported()) return [];
  const nav = navigator as NavigatorWithUsb;
  try {
    const all = (await nav.usb?.getDevices?.()) ?? [];
    return all.filter((d) => d.vendorId === 0x0403 || d.vendorId === 0x1a86);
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
    const reader = this.port.readable.getReader();
    this.reader = reader;

    (async () => {
      try {
        while (this._isOpen) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            this.appendRx(value);
          }
        }
      } catch {
        // port closed or disconnected
      } finally {
        this._reading = false;
        try {
          reader.releaseLock();
        } catch {
          // ignore
        }
      }
    })();
  }

  async write(u8: Uint8Array): Promise<void> {
    if (!this._isOpen || !this.port) throw new Error('Port closed');
    if (!this.writer && this.port.writable) {
      this.writer = this.port.writable.getWriter();
    }
    if (!this.writer) throw new Error('Serial port is not writable');
    await this.writer.write(u8);
  }

  async purge(): Promise<void> {
    this.clearRx();
    await new Promise((r) => setTimeout(r, 2));
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!this._isOpen || !this.port) return;
    await this.port.setSignals({ break: on });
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
  private epIn = 1;
  private epOut = 2;
  private chipType: 'FTDI' | 'CH340' = 'FTDI';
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

  async connect(existingDevice?: UsbDeviceLike): Promise<void> {
    const nav = navigator as NavigatorWithUsb;
    if (!nav.usb) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ WebUSB OTG');
    }

    const device =
      existingDevice ??
      (await nav.usb.requestDevice({
        filters: [{ vendorId: 0x0403 }, { vendorId: 0x1a86 }],
      }));

    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const iface = device.configuration?.interfaces[0];
    if (!iface) throw new Error('ไม่พบ USB Interface บนสาย OTG');
    this.interfaceNumber = iface.interfaceNumber;
    await device.claimInterface(this.interfaceNumber);

    const endpoints = iface.alternates[0]?.endpoints || [];
    const inEp = endpoints.find((e) => e.direction === 'in');
    const outEp = endpoints.find((e) => e.direction === 'out');
    if (!inEp || !outEp) throw new Error('ไม่พบ Endpoint รับ-ส่งบนสาย OTG');
    this.epIn = inEp.endpointNumber;
    this.epOut = outEp.endpointNumber;

    this.chipType = device.vendorId === 0x1a86 ? 'CH340' : 'FTDI';
    this.deviceLabel = `${device.productName || this.chipType} OTG (10400 baud)`;
    this.device = device;

    if (this.chipType === 'FTDI') {
      // FTDI reset + 10400 baud (divisor = 3,000,000 / 10400 = 288 -> 0x0120) + 8N1
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value: 0x00,
        index: 0,
      });
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x03,
        value: 0x0120,
        index: 0,
      });
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x04,
        value: 0x0008,
        index: 0,
      });
    } else {
      // CH340 init & 10400 baud
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0xa1,
        value: 0,
        index: 0,
      });
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x9a,
        value: 0x1312,
        index: 0xb202,
      });
    }

    this._isOpen = true;
    this._rx = new Uint8Array(0);
    this._startUsbReadLoop();
  }

  private _startUsbReadLoop(): void {
    (async () => {
      while (this._isOpen && this.device) {
        try {
          const res = await this.device.transferIn(this.epIn, 64);
          if (res.status === 'ok' && res.data && res.data.byteLength > 0) {
            const raw = new Uint8Array(
              res.data.buffer,
              res.data.byteOffset,
              res.data.byteLength
            );
            // FTDI prepends 2 modem-status bytes on every IN packet
            if (this.chipType === 'FTDI') {
              if (raw.length > 2) {
                this.appendRx(raw.subarray(2));
              }
            } else {
              this.appendRx(raw);
            }
          }
        } catch {
          if (!this._isOpen) break;
          await new Promise((r) => setTimeout(r, 10));
        }
      }
    })();
  }

  async write(u8: Uint8Array): Promise<void> {
    if (!this._isOpen || !this.device) throw new Error('Port closed');
    const copy = new Uint8Array(u8);
    await this.device.transferOut(this.epOut, copy);
  }

  async purge(): Promise<void> {
    if (this.device && this._isOpen && this.chipType === 'FTDI') {
      await this.device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value: 0x01,
        index: 0,
      });
      await this.device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value: 0x02,
        index: 0,
      });
    }
    this.clearRx();
  }

  async setBreak(on: boolean): Promise<void> {
    if (!this.device || !this._isOpen) return;
    if (this.chipType === 'FTDI') {
      // bit 14 of SIO_SET_DATA (0x04): 0x4008 = break ON, 0x0008 = break OFF (8N1)
      await this.device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x04,
        value: on ? 0x4008 : 0x0008,
        index: 0,
      });
    } else {
      // CH340 break bit on register 0x18
      await this.device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x9a,
        value: 0x18,
        index: on ? 0x0001 : 0x00c3,
      });
    }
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
