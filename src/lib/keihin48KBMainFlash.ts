// ============================================================================
// ตัวจัดการแฟลชกล่อง Honda Keihin หลักขนาด 48KB (49,152 ไบต์) ผ่าน Wi-Fi ESP32
// อ้างอิง Log จริง: 38770-K03-T61 | Start Offset: 0x4000 | Checksum Offset: 0x7600
// ============================================================================

export function calcHondaPacketChecksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) {
    sum = (sum + bytes[i]) & 0xff;
  }
  return (0x100 - sum) & 0xff;
}

/**
 * ตรวจสอบและแก้ Checksum ของไฟล์ Keihin 48KB (ตำแหน่ง ck 0x7600)
 * คำนวณผลรวมช่วงข้อมูล 0x4000 ถึง 0xBFFF ให้ผลรวมทั้งหมดเป็น 0x0000 (16-bit Big-Endian)
 */
export function fixKeihin48KBChecksum(binFile: Uint8Array): Uint8Array {
  const data = new Uint8Array(binFile); // สำเนาไฟล์เพื่อไม่ให้กระทบต้นฉบับ
  const startAddr = 0x4000;
  const endAddr = 0xc000;   // 49,152 (0xC000)
  const ckOffset = 0x7600;  // ตำแหน่งเก็บ Checksum 2 ไบต์ตาม Log (ck 7600)

  // ล้างค่า Checksum เดิมเป็น 0x0000 ก่อนคำนวณใหม่
  data[ckOffset] = 0x00;
  data[ckOffset + 1] = 0x00;

  let sum16 = 0;
  for (let i = startAddr; i < endAddr; i += 2) {
    const word = (data[i] << 8) | data[i + 1];
    sum16 = (sum16 + word) & 0xffff;
  }

  const fixVal = (0x10000 - sum16) & 0xffff;
  data[ckOffset] = (fixVal >> 8) & 0xff;
  data[ckOffset + 1] = fixVal & 0xff;

  return data;
}

// 1. ชุดคำสั่งเข้าโหมดเขียน + ลบ ROM (เริ่มต้นที่ 10400 bps เสมอ)
const INIT_ERASE_SEQ = [
  { cmd: 'FE04728C', expect: '0E0472' },
  { cmd: '7205710018', expect: '020F71' },
  { cmd: '720500F099', expect: '020400' },
  { cmd: '7D08010250474D94', expect: '0D050200' }, // PGM
  { cmd: '7D0801032D4649BB', expect: '0D050300' }, // -FI
  { cmd: '7E060101007A', expect: '0E0501' },
  { cmd: '7E0501027A', expect: '0E070200' },
  { cmd: '7E070103000077', expect: '0E050300' },
  { cmd: '7E060101007A', expect: '0E050110' },
  { cmd: '7E0B010B000000FFFFFF6E', expect: '0E050B00' },
  { cmd: '7E060101007A', expect: '0E050120' },
  { cmd: '7E07010E0190DB', expect: '0E040EE0' },
  { cmd: '7E060104FF78', expect: '0E050400' },       // ลบ ROM
  { cmd: '7E05010577', expect: '0E050500' },
  { cmd: '7E060101007A', expect: '0E050130' },       // พร้อมเขียน
];

// 2. ชุดคำสั่งปิดงาน
const FINALIZE_SEQ = [
  { cmd: '7E05010874', expect: '0E050800' },
  { cmd: '7E060101007A', expect: '0E050140' },
  { cmd: '7E05010973', expect: '0E050900' },
  { cmd: '7E060101007A', expect: '0E050150' },
  { cmd: '7E05010A72', expect: '0E050A00' },
  { cmd: '7E060101007A', expect: '0E050150' },
  { cmd: '7E05010C70', expect: '0E050C00' },
  { cmd: '7E060101007A', expect: '0E05010F' },
  { cmd: '7E05010D6F', expect: '0E050D0F' },
];

// สร้างแพ็กเก็ตเขียนข้อมูลขนาด 139 ไบต์
function buildWritePacket139(address: number, chunk128: Uint8Array): Uint8Array {
  const pkt = new Uint8Array(139);
  pkt[0] = 0x7e;
  pkt[1] = 0x8b;
  pkt[2] = 0x01;
  pkt[3] = 0x06;
  pkt[4] = (address >> 16) & 0xff;
  pkt[5] = (address >> 8) & 0xff;
  pkt[6] = address & 0xff;
  pkt[7] = 0x00;
  pkt[8] = 0x00;
  pkt[9] = 0x80;
  pkt.set(chunk128, 10);
  pkt[138] = calcHondaPacketChecksum(pkt.subarray(0, 138));
  return pkt;
}

export interface Flash48KOptions {
  wsUrl?: string;        // ค่าเริ่มต้น: 'ws://192.168.4.1:81/?key=612000'
  fastMode?: boolean;    // ค่าเริ่มต้น: true (เปิดอัดไว 115200 bps และสลับกลับ 10400 อัตโนมัติถ้ากล่องไม่รองรับ)
  autoFixCk?: boolean;   // ค่าเริ่มต้น: true (แก้ Checksum ck 0x7600 อัตโนมัติก่อนแฟลช)
  onProgress: (percent: number, logText: string) => void;
}

// ฟังก์ชันตัวใช้งานหลัก (Default) สำหรับกล่อง 48KB (49,152 ไบต์)
export default async function runKeihinMainFlash48KB(rawBinFile: Uint8Array, opts: Flash48KOptions): Promise<void> {
  const SIZE_48K = 49152; // 48KB (0xC000)

  if (rawBinFile.length !== SIZE_48K) {
    throw new Error(`ขนาดไฟล์ไม่ถูกต้อง (${rawBinFile.length} ไบต์) ระบบหลักตั้งค่าไว้สำหรับไฟล์ 48KB (49,152 ไบต์)`);
  }

  const isFastMode = opts.fastMode !== undefined ? opts.fastMode : true;
  const shouldFixCk = opts.autoFixCk !== undefined ? opts.autoFixCk : true;
  const wsUrl = opts.wsUrl || 'ws://192.168.4.1:81/?key=612000';

  // แก้ Checksum 0x7600 อัตโนมัติก่อนเริ่มงาน
  const binFile = shouldFixCk ? fixKeihin48KBChecksum(rawBinFile) : rawBinFile;
  if (shouldFixCk) {
    const ckHex = ((binFile[0x7600] << 8) | binFile[0x7601]).toString(16).toUpperCase().padStart(4, '0');
    opts.onProgress(1, `[48KB หลัก] ตรวจสอบ & แก้ Checksum (0x7600 = ${ckHex}) เรียบร้อย`);
  }

  opts.onProgress(2, `กำลังเชื่อมต่อ ESP32 (${wsUrl})...`);

  const ws = new WebSocket(wsUrl);
  ws.binaryType = 'arraybuffer';

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('เชื่อมต่อ ESP32 ไม่สำเร็จ (เช็ก Wi-Fi BWJ-WIFI)')), 4000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve();
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('เกิดข้อผิดพลาดในการเชื่อมต่อ WebSocket'));
    };
  });

  const sendAndWait = (payload: string | ArrayBuffer, timeoutMs = 1500): Promise<string> => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.onmessage = null;
        reject(new Error('หมดเวลารอการตอบกลับจากกล่อง ECU (Timeout)'));
      }, timeoutMs);

      ws.onmessage = (ev) => {
        clearTimeout(timer);
        ws.onmessage = null;
        resolve(String(ev.data).trim());
      };

      ws.send(payload);
    });
  };

  try {
    // 1. ตั้งค่า ESP32 กลับเป็น 10400 และปลุกกล่อง
    await sendAndWait('BAUD:10400');
    const wakeRes = await sendAndWait('WAKE', 2000);
    opts.onProgress(5, `[48KB หลัก] ปลุกกล่อง ECU: ${wakeRes}`);

    // 2. เข้าโหมดเขียน + ลบข้อมูล ROM
    for (const step of INIT_ERASE_SEQ) {
      opts.onProgress(10, `TX: ${step.cmd}`);
      const waitMs = step.cmd.startsWith('7E060104') ? 5000 : 1500;
      const rx = await sendAndWait(step.cmd, waitMs);
      if (!rx.startsWith(step.expect)) {
        throw new Error(`คำสั่ง ${step.cmd} ล้มเหลว (คาดหวัง ${step.expect} แต่ได้ ${rx || 'ไม่ตอบ'})`);
      }
    }

    // 3. สลับความเร็วเป็น "อัดไว 115200 bps" (หากกล่องรองรับ)
    let activeFast = false;
    if (isFastMode) {
      opts.onProgress(15, 'กำลังลองสลับความเร็วเป็นโหมดอัดไว (115200 bps)...');
      const switchRx = await sendAndWait('7E0601070377', 1500);
      if (switchRx.startsWith('0E050700')) {
        await sendAndWait('BAUD:115200', 1000);
        activeFast = true;
        opts.onProgress(18, 'เข้าสู่โหมดอัดไว 115200 bps สำเร็จ!');
      } else {
        opts.onProgress(18, 'กล่องรุ่นนี้ใช้ความเร็วมาตรฐาน 10400 bps (เริ่มเขียนไฟล์)');
      }
    }

    // 4. เขียนไฟล์ 48KB ทีละ 128 ไบต์ (เริ่ม 0x4000 ถึง 0xC000 = 256 บล็อก)
    const startOffset = 0x4000;
    const blockSize = 128;
    const totalBlocks = (binFile.length - startOffset) / blockSize; // 256 บล็อก

    for (let i = 0; i < totalBlocks; i++) {
      const offset = startOffset + i * blockSize;
      const chunk = binFile.slice(offset, offset + blockSize);
      const packet = buildWritePacket139(offset, chunk);

      const rx = await sendAndWait(packet.buffer as ArrayBuffer, 1000);
      if (!rx.startsWith('0E050602')) {
        throw new Error(`เขียนพลาดที่บล็อก ${i + 1}/${totalBlocks} (0x${offset.toString(16)}) RX: ${rx}`);
      }

      const percent = 20 + Math.round(((i + 1) / totalBlocks) * 75);
      opts.onProgress(percent, `[48KB หลัก] เขียนบล็อก ${i + 1}/${totalBlocks} (${percent}%)`);
    }

    // 5. สลับความเร็วกลับมา 10400 bps ก่อนปิดงาน (เฉพาะกรณีที่เข้าอัดไวสำเร็จ)
    if (activeFast) {
      await sendAndWait('BAUD:10400', 1000);
    }

    // 6. ปิดงาน
    for (const step of FINALIZE_SEQ) {
      opts.onProgress(97, `ปิดงาน: ${step.cmd}`);
      const rx = await sendAndWait(step.cmd, 1500);
      if (!rx.startsWith(step.expect)) {
        throw new Error(`ปิดงานพลาดที่ ${step.cmd} (ได้: ${rx})`);
      }
    }

    opts.onProgress(100, 'แฟลชกล่อง 48KB สำเร็จสมบูรณ์! บิดกุญแจ OFF 10 วินาทีแล้วเปิดใหม่ได้เลย');
  } finally {
    ws.close();
  }
}
