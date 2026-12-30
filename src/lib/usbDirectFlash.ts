import {
  detectRawBinEcuType,
  HondaEcuFlasher,
  keihinAutoChecksumBytes,
  normalizeKeihinChecksumOffset,
} from './hondaEcuFlash';
import {
  resolveShindengenStartOffset,
  shindengenAutoChecksum,
  shindengenRecoveryKey,
  shindengenWriteKey,
} from './shindengenEcuFlash';

export interface UsbSerialDeviceLike {
  open(options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
  }): Promise<void>;
  onData(callback: (bytes: number[] | Uint8Array) => void): void;
  setBreak(state: boolean): Promise<void>;
  setBaudRate?(baudRate: number): Promise<void>;
  write(uint8Array: Uint8Array): Promise<void>;
}

export enum EcuFamily {
  AUTO = 'AUTO',
  SHINDENGEN = 'SHINDENGEN',
  KEIHIN = 'KEIHIN',
}

export interface KeyResult {
  success: boolean;
  keyHigh: number;
  keyLow: number;
}

export interface DirectEcuDetectResult {
  ecuType: number;
  startOffset: number;
  checksumOffset: number;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// ==========================================
// 7. ตัวเชื่อมต่อพอร์ต USB OTG Serial (Adapter)
// ==========================================
export class UsbOtgPortAdapter {
  private device: UsbSerialDeviceLike;
  private rxBuffer: number[] = [];

  constructor(usbSerialDevice: UsbSerialDeviceLike) {
    this.device = usbSerialDevice;
  }

  // ตั้งค่าพอร์ต 10400 bps (มาตรฐาน K-Line Honda)
  async open(): Promise<void> {
    await this.device.open({
      baudRate: 10400,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
    });

    // ดักรับข้อมูลที่วิ่งเข้ามาเก็บลง Buffer
    this.device.onData((bytes) => {
      const arr = Array.from(bytes);
      this.rxBuffer.push(...arr);
    });
  }

  async setBreak(state: boolean): Promise<void> {
    await this.device.setBreak(state);
  }

  async setBaudRate(baudRate: number): Promise<void> {
    if (this.device.setBaudRate) {
      await this.device.setBaudRate(baudRate);
      return;
    }
    await this.device.open({
      baudRate,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
    });
  }

  async flushInput(): Promise<void> {
    this.rxBuffer = [];
  }

  async write(uint8Array: Uint8Array): Promise<void> {
    await this.device.write(uint8Array);
  }

  async read(expectedLen: number, timeoutMs: number): Promise<Uint8Array> {
    const startTime = Date.now();
    while (this.rxBuffer.length < expectedLen) {
      if (Date.now() - startTime > timeoutMs) {
        break;
      }
      await delay(2);
    }
    return new Uint8Array(this.rxBuffer.splice(0, expectedLen));
  }

  readAvailable(maxLen = 256): Uint8Array {
    if (this.rxBuffer.length === 0) return new Uint8Array(0);
    return new Uint8Array(this.rxBuffer.splice(0, maxLen));
  }

  get isOpen(): boolean {
    return true;
  }

  get rx(): Uint8Array {
    return new Uint8Array(this.rxBuffer);
  }

  clearRx(): void {
    this.rxBuffer = [];
  }

  async purge(): Promise<void> {
    this.rxBuffer = [];
  }
}

export class DirectKlineFlasher {
  private link: UsbOtgPortAdapter;
  public abort = false;

  constructor(link: UsbOtgPortAdapter) {
    this.link = link;
  }

  csHonda(data: Uint8Array, length: number, start = 0): number {
    let sum = 0;
    const end = Math.min(start + length, data.length);
    for (let i = start; i < end; i++) {
      sum += data[i] & 0xff;
    }
    return ((sum ^ 0xff) + 1) & 0xff;
  }

  cs8(data: Uint8Array, length: number, start = 0): number {
    let sum = 0;
    const end = Math.min(start + length, data.length);
    for (let i = start; i < end; i++) {
      sum += data[i] & 0xff;
    }
    return (255 - (((sum - 1) >> 8) & 0xff)) & 0xff;
  }

  private validateFrameChecksum(buf: Uint8Array, len: number): boolean {
    if (len <= 0 || len > buf.length) return false;
    let sum = 0;
    for (let i = 0; i < len; i++) {
      sum += buf[i] & 0xff;
    }
    return (sum & 0xff) === 0;
  }

  detectEcuType(bin: Uint8Array): DirectEcuDetectResult {
    const n = bin.length;
    const raw = detectRawBinEcuType(bin);
    if (raw.ecuType >= 3) {
      return {
        ecuType: raw.ecuType,
        startOffset: resolveShindengenStartOffset(bin, raw.ecuType),
        checksumOffset: -1,
      };
    }

    const keihinStart = parseInt(raw.startOffset, 16) || 0;
    const keihinCs = normalizeKeihinChecksumOffset(-1, n);
    return { ecuType: raw.ecuType, startOffset: keihinStart, checksumOffset: keihinCs };
  }

  prepareRomWithAutoChecksum(
    rawBin: Uint8Array,
    detect: DirectEcuDetectResult = this.detectEcuType(rawBin)
  ): Uint8Array {
    if (rawBin.length < 4) return rawBin.slice();
    if (detect.ecuType >= 3) {
      return shindengenAutoChecksum(rawBin, detect.ecuType);
    }
    return keihinAutoChecksumBytes(rawBin, detect.checksumOffset);
  }

  shindengenWriteKey(rom: Uint8Array, seedHigh: number, seedLow: number): KeyResult {
    return shindengenWriteKey(rom, seedHigh, seedLow);
  }

  shindengenRecoveryKey(rom: Uint8Array, seedHigh: number, seedLow: number): KeyResult {
    return shindengenRecoveryKey(rom, seedHigh, seedLow);
  }

  async sendCmd(
    packet: Uint8Array | number[],
    preDelay = 0,
    timeoutMs = 500
  ): Promise<Uint8Array | null> {
    const pkt = packet instanceof Uint8Array ? packet : Uint8Array.from(packet);
    if (preDelay > 0) await delay(preDelay);

    await this.link.purge();
    await this.link.write(pkt);

    const wireTimeMs = pkt.length * 2 + timeoutMs;
    const raw: number[] = [];
    const startMs = Date.now();

    while (Date.now() - startMs < wireTimeMs) {
      const chunk = this.link.readAvailable(256);
      if (chunk.length > 0) {
        for (let i = 0; i < chunk.length; i++) raw.push(chunk[i]);
      }

      let base = 0;
      if (pkt.length > 0 && pkt[0] !== 0x00 && pkt[0] !== 0xff) {
        while (base < raw.length && (raw[base] === 0x00 || raw[base] === 0xff)) {
          base++;
        }
      }

      const avail = raw.length - base;
      if (avail >= 2) {
        const cmpLen = Math.min(avail, pkt.length, 6);
        let isEcho = cmpLen > 0;
        for (let i = 0; i < cmpLen; i++) {
          if (raw[base + i] !== pkt[i]) {
            isEcho = false;
            break;
          }
        }
        let replyStart = base;
        if (isEcho) {
          if (avail < pkt.length) {
            await delay(2);
            continue;
          }
          replyStart = base + pkt.length;
          while (replyStart < raw.length && (raw[replyStart] === 0x00 || raw[replyStart] === 0xff)) {
            replyStart++;
          }
        }

        if (raw.length >= replyStart + 2) {
          const replyLen = raw[replyStart + 1] & 0xff;
          if (replyLen >= 3 && replyLen <= 200 && raw.length >= replyStart + replyLen) {
            const reply = Uint8Array.from(raw.slice(replyStart, replyStart + replyLen));
            if (this.validateFrameChecksum(reply, replyLen)) {
              return reply;
            }
          }
        }
      }
      await delay(2);
    }
    return null;
  }

  // เพิ่มฟังก์ชันปลุกกล่องแบบชัวร์ 100% (ใช้ Break + สำรองด้วย Baudrate ต่ำ)
  async wakeUpEcu(
    setBaudRate: ((baudRate: number) => Promise<void>) | null = null,
    onLog: (msg: string) => void = () => {}
  ): Promise<boolean> {
    // วิธีที่ 1: Hardware Break (75ms Low -> 130ms High)
    try {
      await this.link.setBreak(true);
      await delay(75);
      await this.link.setBreak(false);
    } catch {
      // ชิป OTG บางรุ่นไม่รองรับ setBreak — ไปยังวิธีสำรองด้านล่าง
    }
    await delay(130);
    await this.link.purge();

    // ส่ง Fast Init Wakeup + Start Diagnostic
    await this.sendCmd([0xfe, 0x04, 0x72, 0x8c], 0, 300);
    const resp1 = await this.sendCmd([0x72, 0x05, 0x00, 0xf0, 0x99], 0, 350);
    if (resp1) {
      const hex1 = Array.from(resp1)
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ');
      onLog(`ปลุกกล่องสำเร็จ (Hardware Break): ${hex1}`);
      return true;
    }

    // วิธีที่ 2: Fallback สำหรับชิป OTG ที่ไม่รองรับ setBreak (ใช้วิธีลด Baudrate ส่ง 0x00)
    const baudSwitcher =
      setBaudRate ?? ((rate: number) => this.link.setBaudRate(rate));
    onLog('ลองปลุกสำรองด้วยโหมด Baudrate ต่ำ...');
    try {
      await baudSwitcher(360); // 1 byte ที่ 360 bps = ~27.7ms, ส่ง 3 bytes = ~83ms Low
      await this.link.write(Uint8Array.from([0x00, 0x00, 0x00]));
      await delay(90);
      await baudSwitcher(10400);
      await delay(120);
      await this.link.purge();

      await this.sendCmd([0xfe, 0x04, 0x72, 0x8c], 0, 300);
      const resp2 = await this.sendCmd([0x72, 0x05, 0x00, 0xf0, 0x99], 0, 350);
      if (resp2) {
        const hex2 = Array.from(resp2)
          .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
          .join(' ');
        onLog(`ปลุกกล่องสำเร็จ (Baudrate Wake): ${hex2}`);
        return true;
      }
    } catch {
      try {
        await baudSwitcher(10400);
      } catch {
        // ignore restore error
      }
    }
    return false;
  }

  async flashRomToEcu(
    rawBin: Uint8Array,
    isRecovery = false,
    onLog: (msg: string) => void = () => {},
    onProgress: (pct: number) => void = () => {},
    ecuFamily: EcuFamily = EcuFamily.AUTO,
    setBaudRate: ((baudRate: number) => Promise<void>) | null = null
  ): Promise<boolean> {
    this.abort = false;
    try {
      const det = this.detectEcuType(rawBin);
      const isShin =
        ecuFamily === EcuFamily.SHINDENGEN
          ? true
          : ecuFamily === EcuFamily.KEIHIN
          ? false
          : det.ecuType >= 3;
      const preparedBin = this.prepareRomWithAutoChecksum(rawBin, det);
      onLog(
        `ตระกูลกล่อง: ${isShin ? 'SHINDENGEN' : 'KEIHIN'} (${Math.round(rawBin.length / 1024)}KB)`
      );

      onLog('กำลังปลุกกล่อง ECU (Fast Init)...');
      const woken = await this.wakeUpEcu(setBaudRate, onLog);
      if (!woken && !isRecovery) {
        onLog('⚠ กล่องไม่ตอบโหมดวินิจฉัย ลองเข้า Bootloader ต่อ...');
      }

      const KA = [0x7e, 0x06, 0x01, 0x01, 0x00, 0x7a];
      const SHIN_KA = [0x7c, 0x06, 0x02, 0x01, 0x00, 0x7b];
      if (isShin) {
        const I1 = [0x7b, 0x08, 0x02, 0x02, 0x50, 0x19, 0x76, 0x9a];
        const I2 = [0x7b, 0x08, 0x02, 0x03, 0x25, 0x37, 0x86, 0x96];
        const SEED = [0x7b, 0x05, 0x02, 0x04, 0x7a];
        const KEY = [0x7b, 0x07, 0x02, 0x05, 0x00, 0x00, 0x00];
        const C1 = [0x7c, 0x06, 0x02, 0x01, 0x00, 0x7b];
        const C11 = [0x7c, 0x0b, 0x02, 0x0b, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x6f];
        const C14 = [0x7c, 0x07, 0x02, 0x0e, 0x01, 0x00, 0x6c];
        const ERASE = [0x7c, 0x06, 0x02, 0x04, 0xff, 0x79];
        const START = [0x7c, 0x05, 0x02, 0x05, 0x78];

        // Always send I1 & I2 even in Recovery Mode (matches Form1.cs:7547-7549)
        await this.sendCmd(I1, 0, 450);
        await delay(30);
        await this.sendCmd(I2, 0, 450);

        // Exact 10-second wall-clock security timer (NO Keihin 0x7E frames during Shindengen wait!)
        const cdStart = Date.now();
        for (let i = 0; i < 10; i++) {
          if (this.abort) return false;
          onLog(`เตรียม Seed-Key Shindengen... ${10 - i}s`);
          const due = cdStart + (i + 1) * 1000;
          while (Date.now() < due) {
            if (this.abort) return false;
            await delay(Math.min(100, Math.max(1, due - Date.now())));
          }
        }
        await delay(350);

        let seedReply: Uint8Array | null = null;
        for (let sTry = 0; sTry < 12 && !this.abort; sTry++) {
          const cand = await this.sendCmd(SEED, 0, 500);
          if (cand && cand.length >= 7 && cand[1] === 7 && cand[3] === 0) {
            seedReply = cand;
            break;
          }
          await delay(350);
        }
        if (!seedReply || seedReply[1] !== 7 || seedReply[3] !== 0) {
          onLog('ขอ Seed ไม่สำเร็จ — กล่อง Shindengen ไม่ตอบ');
          return false;
        }
        const sh = seedReply[4];
        const sl = seedReply[5];
        let keyRes = isRecovery
          ? this.shindengenRecoveryKey(preparedBin, sh, sl)
          : this.shindengenWriteKey(preparedBin, sh, sl);
        let usedAlt = false;
        if (!keyRes.success) {
          keyRes = isRecovery
            ? this.shindengenWriteKey(preparedBin, sh, sl)
            : this.shindengenRecoveryKey(preparedBin, sh, sl);
          usedAlt = keyRes.success;
        }
        if (!keyRes.success) {
          onLog('คำนวณ Key ไม่ได้ — ไฟล์ BIN อาจไม่ตรงรุ่น');
          return false;
        }
        KEY[4] = keyRes.keyHigh;
        KEY[5] = keyRes.keyLow;
        const keyBytes = Uint8Array.from(KEY);
        keyBytes[6] = this.csHonda(keyBytes, 6);
        let keyReply = await this.sendCmd(keyBytes, 0, 600);
        if ((!keyReply || keyReply[1] !== 5 || keyReply[3] !== 0) && !usedAlt) {
          const alt = isRecovery
            ? this.shindengenWriteKey(preparedBin, sh, sl)
            : this.shindengenRecoveryKey(preparedBin, sh, sl);
          if (alt.success) {
            onLog('ลอง Seed-Key สำรองอัตโนมัติ...');
            keyBytes[4] = alt.keyHigh;
            keyBytes[5] = alt.keyLow;
            keyBytes[6] = this.csHonda(keyBytes, 6);
            keyReply = await this.sendCmd(keyBytes, 0, 600);
          }
        }
        if (!keyReply || keyReply[1] !== 5 || keyReply[3] !== 0) {
          onLog('ปลดล็อก Seed-Key Shindengen ไม่ผ่าน');
          return false;
        }

        await this.sendCmd(C1, 0, 500);
        await delay(40);
        await this.sendCmd(C11, 0, 500);
        await delay(40);
        await this.sendCmd(C14, 0, 500);
        await delay(40);

        onLog('กำลังลบหน่วยความจำ Shindengen...');
        let eraseAck: Uint8Array | null = null;
        for (let eTry = 0; eTry < 3 && !this.abort; eTry++) {
          const cand = await this.sendCmd(ERASE, 0, 1200);
          if (cand && cand.length >= 4 && cand[3] === 0) {
            eraseAck = cand;
            break;
          }
          await delay(250);
        }
        if (!eraseAck) {
          onLog('ลบล้มเหลว (Shindengen Erase) เช็กไฟแบตเตอรี่');
          return false;
        }
        await delay(1500);
        let eraseDone = false;
        let blockErr = 0;
        for (let poll = 0; poll < 60 && !this.abort; poll++) {
          const st = await this.sendCmd(START, 0, 500);
          if (st && st.length >= 4) {
            if (st[3] === 0) {
              eraseDone = true;
              break;
            }
            if (st[3] === 250) {
              if (++blockErr >= 6) break;
            } else {
              blockErr = 0;
            }
          }
          await delay(300);
        }
        if (!eraseDone) {
          onLog('ลบแฟลช Shindengen ไม่สำเร็จ (Timeout / Block Error)');
          return false;
        }
      } else {
        const I1 = [0x7d, 0x08, 0x01, 0x02, 0x50, 0x47, 0x4d, 0x94];
        const I2 = [0x7d, 0x08, 0x01, 0x03, 0x2d, 0x46, 0x49, 0xbb];
        const C2 = [0x7e, 0x05, 0x01, 0x02, 0x7a];
        const C3 = [0x7e, 0x07, 0x01, 0x03, 0x00, 0x00, 0x77];
        const C11 = [0x7e, 0x0b, 0x01, 0x0b, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x6e];
        const C14 = [0x7e, 0x07, 0x01, 0x0e, 0x01, 0x90, 0xdb];
        const ERASE = [0x7e, 0x06, 0x01, 0x04, 0xff, 0x78];
        const START = [0x7e, 0x05, 0x01, 0x05, 0x77];
        const isSmallKeihin = preparedBin.length <= 65536;

        let kaOk = false;
        if (isRecovery) {
          const kaPre = await this.sendCmd(KA, 0, 450);
          if (kaPre && kaPre.length >= 4) kaOk = true;
        }
        if (!kaOk) {
          await this.sendCmd(I1, 0, 500);
          await delay(30);
          await this.sendCmd(I2, 0, 500);
          await delay(isSmallKeihin ? 100 : 200);
        }
        const cdStart = Date.now();
        for (let i = 0; i < 10; i++) {
          if (this.abort) return false;
          onLog(`รอเตรียมกล่อง Keihin... ${10 - i}s`);
          const due = cdStart + (i + 1) * 1000;
          while (Date.now() < due) {
            if (this.abort) return false;
            await delay(Math.min(100, Math.max(1, due - Date.now())));
          }
        }
        await delay(isSmallKeihin ? 150 : 300);
        if (!kaOk) {
          await this.sendCmd(KA, 0, 450);
        }

        for (let c2Try = 0; c2Try < 4 && !this.abort; c2Try++) {
          const r2 = await this.sendCmd(C2, 0, 500);
          if (r2 && r2.length >= 4 && r2[3] !== 0xf0) break;
          await delay(120);
        }
        await this.sendCmd(C3, 0, 500);
        await this.sendCmd(KA, 0, 350);
        await this.sendCmd(C11, 0, 500);
        await this.sendCmd(KA, 0, 350);
        await this.sendCmd(C14, 0, 600);
        await delay(50);

        onLog('กำลังลบหน่วยความจำ Keihin...');
        let eraseAck: Uint8Array | null = null;
        for (let eTry = 0; eTry < 3 && !this.abort; eTry++) {
          const cand = await this.sendCmd(ERASE, 0, 1500);
          if (cand && cand.length >= 4 && cand[3] === 0) {
            eraseAck = cand;
            break;
          }
          await delay(200);
          await this.sendCmd(KA, 0, 350);
        }
        if (!eraseAck) {
          onLog('ลบล้มเหลว (Keihin Erase Error) เช็กโวลต์แบตเตอรี่');
          return false;
        }
        await delay(isSmallKeihin ? 250 : 2000);
        let eraseDone = false;
        let blockErr = 0;
        const maxPolls = preparedBin.length >= 524288 ? 55 : isSmallKeihin ? 60 : 35;
        for (let poll = 0; poll < maxPolls && !this.abort; poll++) {
          const st = await this.sendCmd(START, 0, isSmallKeihin ? 300 : 500);
          if (st && st.length >= 4) {
            if (st[3] === 0) {
              eraseDone = true;
              break;
            }
            if (st[3] === 250) {
              if (++blockErr >= 8) break;
            } else {
              blockErr = 0;
            }
          }
          await delay(isSmallKeihin ? 100 : 350);
        }
        if (!eraseDone) {
          onLog('เริ่มเขียน Keihin ไม่สำเร็จ (Erase Poll Timeout)');
          return false;
        }
        await this.sendCmd(KA, 0, 400);
      }

      onLog('กำลังเขียนข้อมูลลงกล่อง ECU...');
      const isRh850 = det.ecuType === 4 || det.ecuType === 5;
      const isLargeKeihin = !isShin && preparedBin.length >= 262144;
      let chunkSize = !isShin && det.ecuType === 1 ? 64 : 128;
      let addrStep = chunkSize === 64 ? 4 : 8;
      let addr = det.startOffset / 16;
      let chunk = isShin ? Math.floor(det.startOffset / chunkSize) : 0;
      let chunks = Math.floor(preparedBin.length / chunkSize);
      const startChunk = chunk;
      const keihinFlush = [0x7e, 0x05, 0x01, 0x07, 0x75];
      const bootPing = isShin ? SHIN_KA : KA;
      const writeTimeoutMs = isShin || isLargeKeihin ? 1500 : 1000;
      const maxBusy = isShin || isLargeKeihin ? 60 : 40;
      const interBlockDelayMs = isRh850 ? 12 : preparedBin.length >= 524288 ? 4 : 0;

      while (chunk < chunks) {
        if (this.abort) return false;

        const pktLen = chunkSize + 11;
        const pkt = new Uint8Array(pktLen);
        pkt[0] = isShin ? 0x7c : 0x7e;
        pkt[1] = pktLen & 0xff;
        pkt[2] = isShin ? 0x02 : 0x01;
        pkt[3] = 0x06;
        pkt[4] = (addr >> 8) & 0xff;
        pkt[5] = addr & 0xff;

        const offset = chunk * chunkSize;
        pkt.set(preparedBin.subarray(offset, offset + chunkSize), 6);

        const nextChunk = chunk + 1;
        const nextAddr = nextChunk >= chunks ? 0 : addr + addrStep;
        const tail = 6 + chunkSize;
        pkt[tail] = (nextAddr >> 8) & 0xff;
        pkt[tail + 1] = nextAddr & 0xff;
        pkt[tail + 2] = this.cs8(pkt, chunkSize + 4, 4);
        pkt[tail + 3] = this.csHonda(pkt, chunkSize + 4, 4);
        pkt[tail + 4] = this.csHonda(pkt, pktLen - 1, 0);

        let blockOk = false;
        let busyCount = 0;
        let blockRetry = 0;
        let noReplyRetry = 0;
        let switchedTo64 = false;

        while (!this.abort) {
          const reply = await this.sendCmd(pkt, 0, writeTimeoutMs);
          if (!reply) {
            if (!isShin && det.ecuType === 0 && chunk === 0 && chunkSize === 128) {
              chunkSize = 64;
              addrStep = 4;
              chunks = Math.floor(preparedBin.length / 64);
              addr = det.startOffset / 16;
              switchedTo64 = true;
              break;
            }
            noReplyRetry++;
            if (noReplyRetry > 12) {
              onLog(`เขียนสะดุดที่บล็อก ${chunk}/${chunks} (Timeout)`);
              return false;
            }
            if (noReplyRetry % 3 === 0) {
              await this.link.purge();
              await delay(isShin ? 100 : 80);
              await this.sendCmd(bootPing, 0, 450);
              await delay(isShin ? 60 : 40);
            } else {
              await delay(isShin || isLargeKeihin ? 80 : 50);
            }
            continue;
          }

          noReplyRetry = 0;
          if (reply[1] === 5) {
            blockOk = true;
            break;
          }
          if (reply[1] === 7 && reply[4] === 0 && reply[5] === 0 && busyCount < maxBusy) {
            busyCount++;
            await delay(isShin ? 40 : 30);
            continue;
          }
          if (blockRetry < 4) {
            blockRetry++;
            busyCount = 0;
            await this.link.purge();
            await delay(150);
            continue;
          }
          onLog(`กล่องปฏิเสธการเขียนที่บล็อก ${chunk}/${chunks} (b1=${reply[1]}, b3=${reply[3]})`);
          return false;
        }

        if (switchedTo64) continue;
        if (!blockOk) return false;

        if (chunkSize === 64 && (chunk + 1) % 2 === 0) {
          await this.sendCmd(keihinFlush, 0, 400);
          await delay(100);
        }

        addr = nextAddr;
        chunk = nextChunk;
        const totalToSend = Math.max(1, chunks - startChunk);
        const pct = Math.max(0, Math.min(100, Math.round(((chunk - startChunk) * 100) / totalToSend)));
        onProgress(pct);
        if (interBlockDelayMs > 0 && chunk < chunks) {
          await delay(interBlockDelayMs);
        }
      }

      onLog('กำลังยืนยันข้อมูลหลังเขียน...');
      if (isShin) {
        await this.sendCmd([0x7c, 0x05, 0x02, 0x08, 0x75], 0, 600);
        await delay(1000);
        await this.sendCmd([0x7c, 0x05, 0x02, 0x09, 0x74], 0, 600);
        await delay(1000);
        await this.sendCmd([0x7c, 0x05, 0x02, 0x0a, 0x73], 0, 600);
        await delay(1000);
        await this.sendCmd([0x7c, 0x05, 0x02, 0x0c, 0x71], 0, 600);
        await delay(3000);
        let verifyRejected = false;
        for (let vPoll = 0; vPoll < 12 && !this.abort; vPoll++) {
          const v = await this.sendCmd([0x7c, 0x05, 0x02, 0x0d, 0x70], 0, 600);
          if (v && v.length >= 4) {
            if (v[3] === 15 || v[3] === 0) {
              verifyRejected = false;
              break;
            }
            verifyRejected = v[1] === 7 || v[3] === 250;
            if (verifyRejected && vPoll >= 4) break;
          }
          await delay(350);
        }
        if (verifyRejected) {
          onLog('กล่อง Shindengen ปฏิเสธการยืนยันหลังเขียน — กรุณาอัดซ้ำในโหมด Recovery');
          return false;
        }
        await this.sendCmd([0x72, 0x04, 0x37, 0x53], 0, 800);
        await delay(200);
        await this.sendCmd([0x72, 0x05, 0x11, 0x01, 0x77], 0, 800);
      } else {
        if (chunkSize === 64) {
          await this.sendCmd([0x7e, 0x05, 0x01, 0x07, 0x75], 0, 500);
          await delay(100);
        }
        await this.sendCmd([0x7e, 0x05, 0x01, 0x08, 0x74], 0, 600);
        await delay(1000);
        await this.sendCmd(KA, 0, 400);
        await this.sendCmd([0x7e, 0x05, 0x01, 0x09, 0x73], 0, 600);
        await delay(1000);
        await this.sendCmd(KA, 0, 400);
        await this.sendCmd([0x7e, 0x05, 0x01, 0x0a, 0x72], 0, 600);
        await delay(1000);
        await this.sendCmd(KA, 0, 400);
        await this.sendCmd([0x7e, 0x05, 0x01, 0x0c, 0x70], 0, 600);
        await delay(1000);
        await this.sendCmd(KA, 0, 400);
        await this.sendCmd([0x7e, 0x05, 0x01, 0x0d, 0x6f], 0, 800);
        await this.sendCmd([0x7e, 0x05, 0x04, 0x01, 0x78], 0, 800);
        await delay(200);
        await this.sendCmd([0x7e, 0x05, 0x05, 0x01, 0x77], 0, 800);
      }

      onLog('อัดไฟล์สำเร็จ 100%! ปิดกุญแจ 5 วินาทีแล้วเปิดใหม่');
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      onLog(`เกิดข้อผิดพลาด: ${msg}`);
      return false;
    }
  }
}

interface DirectFlashMenuCallbacks {
  onStatus: (msg: string) => void;
  onProgress: (pct: number) => void;
  onDebug: (msg: string) => void;
  onModelDetected: (info: { model: string; family: 'KEIHIN' | 'SHINDENGEN'; size: number; ecmId: string }) => void;
}

// ==========================================
// 8. ลอจิกเมนูที่ 1: เชื่อมต่อและอัดไฟล์ตรง (One-Click Flash)
// ==========================================
export async function runDirectFlashMenu1(
  usbDevice: UsbSerialDeviceLike,
  selectedFileBuffer: ArrayBuffer | Uint8Array,
  uiCallbacks: DirectFlashMenuCallbacks
): Promise<void> {
  const { onStatus, onProgress, onDebug, onModelDetected } = uiCallbacks;

  const portAdapter = new UsbOtgPortAdapter(usbDevice);
  const flasher = new HondaEcuFlasher(portAdapter);

  try {
    onStatus('กำลังเปิดพอร์ต USB OTG (10400 bps)...');
    await portAdapter.open();

    onStatus('กำลังปลุกกล่อง ECU และตรวจสอบรุ่นรถ...');
    const ecuInfo = await flasher.initAndDetect(onDebug);
    onModelDetected(ecuInfo);

    const binBytes =
      selectedFileBuffer instanceof Uint8Array
        ? selectedFileBuffer
        : new Uint8Array(selectedFileBuffer);

    const det = detectRawBinEcuType(binBytes);
    const detectedFamily: 'KEIHIN' | 'SHINDENGEN' = det.ecuType >= 3 ? 'SHINDENGEN' : 'KEIHIN';
    const ok = await flasher.flashEcu(binBytes, {
      family: detectedFamily,
      isRecovery: false,
      onProgress: (p) => {
        if (typeof p.percentage === 'number') {
          onProgress(p.percentage);
        }
      },
      onDebug: onDebug,
    });
    if (!ok) {
      throw new Error('อัดไฟล์ไม่สำเร็จ — ตรวจสอบ log และลองใหม่ในโหมด Recovery');
    }

    onStatus('สำเร็จ! ปิดสวิตช์กุญแจ 5 วินาทีแล้วเปิดใหม่ได้เลย');
  } catch (err) {
    flasher.stopKeepAlive();
    const errMsg = err instanceof Error ? err.message : String(err);
    onStatus(`เกิดข้อผิดพลาด: ${errMsg}`);
    onDebug(`[ERROR] ${errMsg}`);
  }
}
