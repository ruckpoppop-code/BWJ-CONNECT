export type KlineBrandKey = 'KEIHIN' | 'SHINDENGEN';

export type KlineLogStage =
  | 'EMPTY'
  | 'NO_ECHO_RX0'
  | 'ECHO_ONLY_NO_ECU'
  | 'BAD_CHECKSUM'
  | 'ECU_RESPONDING'
  | 'FLASH_ERROR'
  | 'FLASH_SUCCESS';

export interface BrandStepStatus {
  id: string;
  label: string;
  done: boolean;
  detail: string;
}

export interface ParsedKlineLogSummary {
  totalLines: number;
  txCount: number;
  rxReplyCount: number;
  badChecksumCount: number;
  timeoutCount: number;
  zeroByteTimeoutCount: number;
  echoTimeoutCount: number;
  detectedBrand: KlineBrandKey | 'MIXED' | 'UNKNOWN';
  detectedBrandLabel: string;
  headersDetected: Array<'0x72' | '0x7E/0x7D' | '0x7C/0x7B'>;
  stage: KlineLogStage;
  stageLabel: string;
  headline: string;
  explanation: string;
  actionChecklist: string[];
  sampleTxHex: string[];
  sampleRxHex: string[];
  sampleEchoHex: string[];
  hadFalseWakeStatus: boolean;
  stepsByBrand: Record<KlineBrandKey, BrandStepStatus[]>;
}

export interface KlineLogComparisonResult {
  activeBrand: KlineBrandKey;
  summaryA: ParsedKlineLogSummary;
  summaryB: ParsedKlineLogSummary;
  verdictTitle: string;
  verdictTone: 'ok' | 'warn' | 'error';
  differences: Array<{
    metric: string;
    valueA: string;
    valueB: string;
    differs: boolean;
  }>;
  stepRows: Array<{
    id: string;
    label: string;
    doneA: boolean;
    detailA: string;
    doneB: boolean;
    detailB: string;
    differs: boolean;
  }>;
  diagnosisBullets: string[];
}

export interface KlineLogPreset {
  id: string;
  brand: KlineBrandKey;
  shortLabel: string;
  label: string;
  description: string;
  rawText: string;
}

export const KLINE_REFERENCE_PRESETS: KlineLogPreset[] = [
  // ---- KEIHIN (ไคฮิน) ----
  {
    id: 'keihin_ok',
    brand: 'KEIHIN',
    shortLabel: 'ไคฮินผ่านครบ',
    label: 'ต้นแบบค่ายไคฮิน (KEIHIN): ตอบรับและอัดสำเร็จ',
    description: 'เข้าโหมด 0x7D → นับถอยหลัง 10 วิ → ปลดล็อก 0x7E (C2/C3/C11/C14) → ลบและอัดไฟล์จบ',
    rawText: `[20:10:01] สถานะ: ส่งคำสั่งเข้าโหมดเขียน Keihin (0x7D)...
[20:10:01] [DEBUG] TX >> 7D 08 01 02 50 47 4D 94
[20:10:01] [DEBUG] RX << 0D 05 02 00 EC
[20:10:01] [DEBUG] TX >> 7D 08 01 03 2D 46 49 BB
[20:10:01] [DEBUG] RX << 0D 05 03 00 EB
[20:10:11] สถานะ: เตรียมกล่อง Keihin... 1s
[20:10:12] [DEBUG] TX >> 7E 06 01 01 00 7A
[20:10:12] [DEBUG] RX << 0E 05 01 00 EC
[20:10:12] สถานะ: เตรียมปลดล็อกหน่วยความจำ Keihin...
[20:10:12] [DEBUG] TX >> 7E 05 01 02 7A
[20:10:12] [DEBUG] RX << 0E 05 02 00 EB
[20:10:12] [DEBUG] TX >> 7E 07 01 03 00 00 77
[20:10:12] [DEBUG] RX << 0E 05 03 00 EA
[20:10:13] [DEBUG] TX >> 7E 0B 01 0B 00 00 00 FF FF FF 6E
[20:10:13] [DEBUG] RX << 0E 05 0B 00 E2
[20:10:13] [DEBUG] TX >> 7E 07 01 0E 01 90 DB
[20:10:13] [DEBUG] RX << 0E 05 0E 00 DF
[20:10:13] สถานะ: กำลังลบหน่วยความจำ Keihin (ห้ามปิดกุญแจ)...
[20:10:13] [DEBUG] TX >> 7E 06 01 04 FF 78
[20:10:14] [DEBUG] RX << 0E 05 04 00 E9
[20:10:15] [DEBUG] TX >> 7E 05 01 05 77
[20:10:15] [DEBUG] RX << 0E 05 05 00 E8
[20:10:15] สถานะ: ลบข้อมูลแฟลช Keihin สำเร็จ — พร้อมอัดไฟล์
[20:12:40] อัดไฟล์สำเร็จ! กรุณาปิด-เปิดสวิตช์กุญแจ`,
  },
  {
    id: 'keihin_echo_fail',
    brand: 'KEIHIN',
    shortLabel: 'ไคฮินมี Echo (ไม่ตอบ)',
    label: 'ค่ายไคฮิน (KEIHIN): สายมี Echo ปกติ (rx=6B) แต่กล่องไม่ตอบ',
    description: 'สายจูนและไฟ 12V ปกติ (เห็น raw=7E...) แต่กล่อง Keihin ยังไม่ตอบรับคำสั่งลบ',
    rawText: `[13:12:38] [DEBUG] TX >> 7E 05 01 02 7A
[13:12:38] [DEBUG] RX timeout (500ms, rx=5B raw=7E 05 01 02 7A)
[13:12:38] [DEBUG] TX >> 7E 07 01 03 00 00 77
[13:12:39] [DEBUG] RX timeout (500ms, rx=7B raw=7E 07 01 03 00 00 77)
[13:12:39] [DEBUG] TX >> 7E 06 01 01 00 7A
[13:12:40] [DEBUG] RX timeout (350ms, rx=6B raw=7E 06 01 01 00 7A)
[13:12:40] [DEBUG] TX >> 7E 07 01 0E 01 90 DB
[13:12:41] [DEBUG] RX timeout (600ms, rx=7B raw=7E 07 01 0E 01 90 DB)
[13:12:41] [DEBUG] TX >> 7E 06 01 04 FF 78
[13:12:43] [DEBUG] RX timeout (1500ms, rx=6B raw=7E 06 01 04 FF 78)
[13:12:43] ผิดพลาด: ลบล้มเหลว (Keihin Erase Error) เช็กโวลต์แบตเตอรี่ (ECU ไม่ตอบสนอง/Timeout · KA:NO C2:NO C3:NO C11:NO C14:NO)`,
  },
  {
    id: 'keihin_rx0',
    brand: 'KEIHIN',
    shortLabel: 'ไคฮินสายไม่ตอบ rx=0B',
    label: 'ค่ายไคฮิน (KEIHIN): สายไม่ตอบเลย (rx=0B)',
    description: 'ส่งคำสั่ง 0x72 / 0x7E ออกไปได้ แต่ไม่มีไบต์สะท้อนกลับ (rx=0B)',
    rawText: `[14:20:03] สถานะ: สายตอบสนองแล้ว กำลังอ่านข้อมูลและชื่อกล่อง ECU...
[14:20:03] [DEBUG] TX >> 72 05 00 F0 99
[14:20:03] [DEBUG] RX timeout (260ms, rx=0B)
[14:20:03] [DEBUG] TX >> 7E 06 01 01 00 7A
[14:20:03] [DEBUG] RX timeout (240ms, rx=0B)
[14:20:04] [DEBUG] TX >> 72 07 72 00 00 05 10
[14:20:04] [DEBUG] RX timeout (260ms, rx=0B)
[14:20:05] สถานะ: ต่อสาย OTG สำเร็จ — บังคับสถานะเชื่อมต่อแล้ว (กำลังรอกล่องตอบกลับ)`,
  },

  // ---- SHINDENGEN (ชินเดนเก้น / ชินิเก้น) ----
  {
    id: 'shin_ok',
    brand: 'SHINDENGEN',
    shortLabel: 'ชินเดนเก้นผ่านครบ (K60S 384KB)',
    label: 'ต้นแบบค่ายชินเดนเก้น (SHINDENGEN): อัดไฟล์ K60S 384KB ผ่านสมบูรณ์ 2,560 บล็อก',
    description: 'ล้างโค้ด → ตรวจสอบไฟล์ 384 KB → เข้าโหมด 0x7B → นับ 10 วิ → Seed-Key (04/05) → ลบแฟลช 0x7C → เขียน 2,560 บล็อก → ปิดงาน 08..0D สำเร็จ',
    rawText: `[21:29:46] สถานะ: กำลังส่งคำสั่งล้างโค้ดเสียเข้ากล่อง ECU...
[21:29:46] สถานะ: ส่งคำสั่งล้างโค้ดสำเร็จ กรุณาปิด-เปิดกุญแจหากไฟยังไม่ดับ
[21:29:46] ล้างโค้ดเสียในกล่อง ECU สำเร็จแล้ว
[21:30:08] ล้างไฟล์ .BIN ที่เลือกไว้แล้ว — เลือกไฟล์ใหม่ได้ตามรหัสกล่องที่อ่านได้
[21:30:15] [SHINDENGEN-30400-K12-901] เลือกไฟล์: BIN_30400-K60S-T71_.bin (384 KB)
[21:32:00] [KEIHIN-38770-K60-T61] เลือกไฟล์: BIN_30400-K60S-T71_.bin (384 KB)
[21:32:03] สถานะ: ไฟล์ 384.0 KB
[21:32:03] สถานะ: ✓ ไฟล์ .BIN ตรงกับกล่อง ECU (K60S-T71_Click125) พร้อมอัดอย่างปลอดภัย
[21:32:03] สถานะ: คำนวณและแก้ Checksum 32-bit ตระกูล SHINDENGEN (Sum32 == 0)...
[21:32:03] สถานะ: ปรับชุดหัวออโต้ (0x72 ↔ 0x7C): เตรียมเข้าโหมดเขียน...
[21:32:03] สถานะ: ส่งคำสั่งเข้าโหมดเขียน Shindengen (0x7B)...
[21:32:03] [DEBUG] TX >> 7B 08 02 02 50 19 76 9A
[21:32:03] [DEBUG] RX << 0B 05 02 00 EE
[21:32:03] [DEBUG] TX >> 7B 08 02 03 25 37 86 96
[21:32:03] [DEBUG] RX << 0B 05 03 00 ED
[21:32:03] สถานะ: เตรียม Seed-Key Shindengen... 10s
[21:32:04] สถานะ: เตรียม Seed-Key Shindengen... 9s
[21:32:05] สถานะ: เตรียม Seed-Key Shindengen... 8s
[21:32:06] สถานะ: เตรียม Seed-Key Shindengen... 7s
[21:32:07] สถานะ: เตรียม Seed-Key Shindengen... 6s
[21:32:08] สถานะ: เตรียม Seed-Key Shindengen... 5s
[21:32:09] สถานะ: เตรียม Seed-Key Shindengen... 4s
[21:32:10] สถานะ: เตรียม Seed-Key Shindengen... 3s
[21:32:11] สถานะ: เตรียม Seed-Key Shindengen... 2s
[21:32:12] สถานะ: เตรียม Seed-Key Shindengen... 1s
[21:32:14] สถานะ: กำลังขอรหัส Seed จากกล่อง Shindengen...
[21:32:14] [DEBUG] TX >> 7B 05 02 04 7A
[21:32:14] [DEBUG] RX << 0B 07 04 00 80 35 35
[21:32:14] [DEBUG] TX >> 7B 07 02 05 F7 6F 11
[21:32:14] [DEBUG] RX << 0B 05 05 00 EB
[21:32:14] สถานะ: ปลดล็อก Seed-Key สำเร็จ — กำลังเตรียมลบแฟลช Shindengen (0x7C)...
[21:32:14] [DEBUG] TX >> 7C 06 02 01 00 7B
[21:32:14] [DEBUG] RX << 0C 05 01 10 DE
[21:32:14] [DEBUG] TX >> 7C 0B 02 0B 00 00 00 FF FF FF 6F
[21:32:14] [DEBUG] RX << 0C 05 0B 00 E4
[21:32:14] [DEBUG] TX >> 7C 07 02 0E 01 00 6C
[21:32:14] [DEBUG] RX << 0C 04 0E E2
[21:32:14] สถานะ: กำลังลบข้อมูลแฟลชในกล่อง Shindengen (ห้ามปิดกุญแจ)...
[21:32:14] [DEBUG] TX >> 7C 06 02 04 FF 79
[21:32:14] [DEBUG] RX << 0C 05 04 00 EB
[21:32:16] [DEBUG] TX >> 7C 05 02 05 78
[21:32:16] [DEBUG] RX << 0C 05 05 00 EA
[21:32:16] สถานะ: ลบข้อมูลแฟลช Shindengen สำเร็จ — พร้อมอัดไฟล์
[21:32:16] สถานะ: โหมดอัดเต็มทุกบล็อก: เขียน 2,560 บล็อก (ไม่ข้าม 0xFF)
[21:32:16] สถานะ: กำลังเขียนข้อมูล...
[21:40:01] สถานะ: เขียนครบทั้งหมด 2,560 บล็อก
[21:40:01] สถานะ: กำลังยืนยัน Checksum และปิดงานกล่อง Shindengen (100%)...
[21:40:01] [DEBUG] TX >> 7C 05 02 08 75
[21:40:01] [DEBUG] RX << 0C 05 08 00 E7
[21:40:02] [DEBUG] TX >> 7C 05 02 09 74
[21:40:02] [DEBUG] RX << 0C 05 09 00 E6
[21:40:03] [DEBUG] TX >> 7C 05 02 0A 73
[21:40:03] [DEBUG] RX << 0C 05 0A 00 E5
[21:40:04] [DEBUG] TX >> 7C 05 02 0C 71
[21:40:04] [DEBUG] RX << 0C 05 0C 00 E3
[21:40:07] [DEBUG] TX >> 7C 05 02 0D 70
[21:40:07] [DEBUG] RX << 0C 05 0D 0F D3
[21:40:07] สถานะ: ยืนยัน Checksum และปิดงานกล่อง Shindengen สำเร็จ ✓
[21:40:07] สถานะ: เขียนเสร็จ!
[21:40:07] อัดไฟล์สำเร็จ! กรุณาปิด-เปิดสวิตช์กุญแจ`,
  },
  {
    id: 'shin_256_ok',
    brand: 'SHINDENGEN',
    shortLabel: 'ชินเดนเก้น 256KB (1,536 บล็อก)',
    label: 'ต้นแบบค่ายชินเดนเก้น (SHINDENGEN 256KB): อัดไฟล์ผ่านสมบูรณ์ 1,536 บล็อก',
    description: 'เริ่มเขียนที่ 0x10000 → เข้าโหมด 0x7B → Seed-Key → ลบแฟลช 0x7C → เขียน 1,536 บล็อก (จาก 256 KB) → ปิดงาน 08..0D สำเร็จ',
    rawText: `[14:10:03] [SHINDENGEN-30400-K20-003] เลือกไฟล์: BIN_256KB_SHINDENGEN.bin (256 KB)
[14:10:05] สถานะ: ไฟล์ 256.0 KB (เริ่มเขียน 0x10000 · 1,536 บล็อก)
[14:10:05] สถานะ: คำนวณและแก้ Checksum 32-bit ตระกูล SHINDENGEN (Sum32 == 0)...
[14:10:05] สถานะ: ส่งคำสั่งเข้าโหมดเขียน Shindengen (0x7B)...
[14:10:05] [DEBUG] TX >> 7B 08 02 02 50 19 76 9A
[14:10:05] [DEBUG] RX << 0B 05 02 00 EE
[14:10:05] [DEBUG] TX >> 7B 08 02 03 25 37 86 96
[14:10:05] [DEBUG] RX << 0B 05 03 00 ED
[14:10:15] สถานะ: กำลังขอรหัส Seed จากกล่อง Shindengen...
[14:10:15] [DEBUG] TX >> 7B 05 02 04 7A
[14:10:15] [DEBUG] RX << 0B 07 04 00 80 35 35
[14:10:15] [DEBUG] TX >> 7B 07 02 05 F7 6F 11
[14:10:15] [DEBUG] RX << 0B 05 05 00 EB
[14:10:15] สถานะ: ปลดล็อก Seed-Key สำเร็จ — กำลังเตรียมลบแฟลช Shindengen (0x7C)...
[14:10:15] [DEBUG] TX >> 7C 06 02 01 00 7B
[14:10:15] [DEBUG] RX << 0C 05 01 10 DE
[14:10:15] [DEBUG] TX >> 7C 0B 02 0B 00 00 00 FF FF FF 6F
[14:10:15] [DEBUG] RX << 0C 05 0B 00 E4
[14:10:15] [DEBUG] TX >> 7C 07 02 0E 01 00 6C
[14:10:15] [DEBUG] RX << 0C 04 0E E2
[14:10:15] [DEBUG] TX >> 7C 06 02 04 FF 79
[14:10:15] [DEBUG] RX << 0C 05 04 00 EB
[14:10:17] [DEBUG] TX >> 7C 05 02 05 78
[14:10:17] [DEBUG] RX << 0C 05 05 00 EA
[14:10:17] สถานะ: ลบข้อมูลแฟลช Shindengen สำเร็จ — พร้อมอัดไฟล์
[14:10:17] สถานะ: เขียนครบทั้งหมด 1,536 บล็อก
[14:15:16] สถานะ: กำลังยืนยัน Checksum และปิดงานกล่อง Shindengen (100%)...
[14:15:16] [DEBUG] TX >> 7C 05 02 08 75
[14:15:16] [DEBUG] RX << 0C 05 08 00 E7
[14:15:17] [DEBUG] TX >> 7C 05 02 09 74
[14:15:17] [DEBUG] RX << 0C 05 09 00 E6
[14:15:18] [DEBUG] TX >> 7C 05 02 0A 73
[14:15:18] [DEBUG] RX << 0C 05 0A 00 E5
[14:15:19] [DEBUG] TX >> 7C 05 02 0C 71
[14:15:19] [DEBUG] RX << 0C 05 0C 00 E3
[14:15:22] [DEBUG] TX >> 7C 05 02 0D 70
[14:15:22] [DEBUG] RX << 0C 05 0D 0F D3
[14:15:22] สถานะ: ยืนยัน Checksum และปิดงานกล่อง Shindengen สำเร็จ ✓
[14:15:22] อัดไฟล์สำเร็จ! กรุณาปิด-เปิดสวิตช์กุญแจ`,
  },
  {
    id: 'shin_echo_fail',
    brand: 'SHINDENGEN',
    shortLabel: 'ชินเดนเก้นมี Echo (ไม่ตอบ)',
    label: 'ค่ายชินเดนเก้น (SHINDENGEN): สายมี Echo แต่กล่องไม่ตอบ 0x7B/0x7C',
    description: 'สายส่งออกและสะท้อน Echo กลับมาปกติ แต่กล่องไม่ส่ง Seed/Ack กลับ',
    rawText: `[21:10:01] สถานะ: ส่งคำสั่งเข้าโหมดเขียน Shindengen (0x7B)...
[21:10:01] [DEBUG] TX >> 7B 08 02 02 50 19 76 9A
[21:10:01] [DEBUG] RX timeout (350ms, rx=8B raw=7B 08 02 02 50 19 76 9A)
[21:10:02] [DEBUG] TX >> 7B 08 02 03 25 37 86 96
[21:10:02] [DEBUG] RX timeout (350ms, rx=8B raw=7B 08 02 03 25 37 86 96)
[21:10:12] [DEBUG] TX >> 7B 05 02 04 7A
[21:10:13] [DEBUG] RX timeout (450ms, rx=5B raw=7B 05 02 04 7A)
[21:10:13] ผิดพลาด: ขอ Seed กล่อง Shindengen ไม่สำเร็จ (Timeout)`,
  },
  {
    id: 'shin_rx0',
    brand: 'SHINDENGEN',
    shortLabel: 'ชินเดนเก้นสายไม่ตอบ rx=0B',
    label: 'ค่ายชินเดนเก้น (SHINDENGEN): สายไม่ตอบเลย (rx=0B)',
    description: 'ส่งคำสั่ง 0x7C / 0x72 ออกไปได้ แต่ไม่มีสัญญาณ Echo กลับ (rx=0B)',
    rawText: `[14:20:03] สถานะ: สายตอบสนองแล้ว กำลังอ่านข้อมูลและชื่อกล่อง ECU...
[14:20:03] [DEBUG] TX >> 72 05 00 F0 99
[14:20:03] [DEBUG] RX timeout (260ms, rx=0B)
[14:20:04] [DEBUG] TX >> 7C 06 02 01 00 7B
[14:20:04] [DEBUG] RX timeout (240ms, rx=0B)
[14:20:05] สถานะ: ต่อสาย OTG สำเร็จ — บังคับสถานะเชื่อมต่อแล้ว (กำลังรอกล่องตอบกลับ)`,
  },
];

function extractNonEmptyLines(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function getPresetsForBrand(brand: KlineBrandKey): KlineLogPreset[] {
  return KLINE_REFERENCE_PRESETS.filter((p) => p.brand === brand);
}

export function analyzeKlineLog(rawText: string): ParsedKlineLogSummary {
  const lines = extractNonEmptyLines(rawText);
  const emptySteps: Record<KlineBrandKey, BrandStepStatus[]> = {
    KEIHIN: [
      { id: 'k_echo', label: '1. สาย K-Line มี Echo / ตอบกลับ', done: false, detail: 'รอ Log' },
      { id: 'k_init', label: '2. เข้าโหมดเขียน 0x7D (I1/I2)', done: false, detail: 'รอ Log' },
      { id: 'k_unlock', label: '3. ปลดล็อก 0x7E (C2/C3/C11/C14)', done: false, detail: 'รอ Log' },
      { id: 'k_erase', label: '4. ลบแฟลช Keihin (0x04 / 0x05)', done: false, detail: 'รอ Log' },
      { id: 'k_finish', label: '5. อัดไฟล์และปิดงานสำเร็จ', done: false, detail: 'รอ Log' },
    ],
    SHINDENGEN: [
      { id: 's_echo', label: '1. สาย K-Line มี Echo / ตอบกลับ', done: false, detail: 'รอ Log' },
      { id: 's_enter', label: '2. เข้าโหมดเขียน 0x7B (02 / 03)', done: false, detail: 'รอ Log' },
      { id: 's_seed', label: '3. ขอ Seed & ปลดล็อก Key (04 / 05)', done: false, detail: 'รอ Log' },
      { id: 's_erase', label: '4. เตรียม & ลบแฟลช 0x7C (01/0B/0E/04/05)', done: false, detail: 'รอ Log' },
      { id: 's_finish', label: '5. เขียนบล็อก & ปิดงาน (08..0D สำเร็จ)', done: false, detail: 'รอ Log' },
    ],
  };

  if (lines.length === 0) {
    return {
      totalLines: 0,
      txCount: 0,
      rxReplyCount: 0,
      badChecksumCount: 0,
      timeoutCount: 0,
      zeroByteTimeoutCount: 0,
      echoTimeoutCount: 0,
      detectedBrand: 'UNKNOWN',
      detectedBrandLabel: 'ยังไม่ทราบค่าย',
      headersDetected: [],
      stage: 'EMPTY',
      stageLabel: 'ยังไม่มีข้อมูล Log',
      headline: 'วาง Log หรือกดดึง Log จากเครื่องเพื่อเริ่มวิเคราะห์',
      explanation: 'เลือกค่ายด้านบน (ไคฮิน / ชินเดนเก้น) แล้ววาง Log ของลูกค้าในช่อง A เพื่อเทียบกับต้นแบบค่ายนั้น',
      actionChecklist: [],
      sampleTxHex: [],
      sampleRxHex: [],
      sampleEchoHex: [],
      hadFalseWakeStatus: false,
      stepsByBrand: emptySteps,
    };
  }

  let txCount = 0;
  let rxReplyCount = 0;
  let badChecksumCount = 0;
  let timeoutCount = 0;
  let zeroByteTimeoutCount = 0;
  let echoTimeoutCount = 0;
  let sawSuccess = false;
  let sawError = false;
  let sawWakeStatus = false;

  // Brand-specific protocol markers
  let keihinHintScore = 0;
  let shinHintScore = 0;
  let kInitReply = false;
  let kUnlockReply = false;
  let kEraseReply = false;
  let sEnterReply = false;
  let sSeedReply = false;
  let sKeyReply = false;
  let sEraseReply = false;
  let sFinalizeReply = false;

  const headerSet = new Set<'0x72' | '0x7E/0x7D' | '0x7C/0x7B'>();
  const sampleTxHex: string[] = [];
  const sampleRxHex: string[] = [];
  const sampleEchoHex: string[] = [];

  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper.includes('KEIHIN') || upper.includes('0X7E') || upper.includes('0X7D')) {
      keihinHintScore += 1;
    }
    if (upper.includes('SHINDENGEN') || upper.includes('0X7C') || upper.includes('0X7B')) {
      shinHintScore += 1;
    }

    const txMatch = line.match(/TX\s*>>\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})*)/);
    if (txMatch) {
      txCount += 1;
      const hex = txMatch[1].toUpperCase();
      if (sampleTxHex.length < 6 && !sampleTxHex.includes(hex)) {
        sampleTxHex.push(hex);
      }
      const firstByte = hex.slice(0, 2);
      if (firstByte === '72' || firstByte === 'FE') {
        headerSet.add('0x72');
      } else if (firstByte === '7E' || firstByte === '7D') {
        headerSet.add('0x7E/0x7D');
        keihinHintScore += 2;
      } else if (firstByte === '7C' || firstByte === '7B') {
        headerSet.add('0x7C/0x7B');
        shinHintScore += 2;
      }
    }

    const badCsMatch = line.match(/RX!\s*bad-cs\s*<<\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})*)/i);
    if (badCsMatch) {
      badChecksumCount += 1;
    }

    const rxMatch = line.match(/RX[~pt]?\s*<<\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})*)/);
    if (rxMatch && !badCsMatch) {
      rxReplyCount += 1;
      const hex = rxMatch[1].toUpperCase();
      const parts = hex.split(/\s+/);
      if (sampleRxHex.length < 6 && !sampleRxHex.includes(hex)) {
        sampleRxHex.push(hex);
      }
      const hdr = parts[0];
      const cmd = parts[2];
      const st = parts[3];

      // Keihin replies: 0D xx (from 7D) / 0E xx (from 7E)
      if (hdr === '0D') {
        keihinHintScore += 3;
        if (cmd === '02' || cmd === '03') kInitReply = true;
      } else if (hdr === '0E') {
        keihinHintScore += 3;
        if (cmd === '02' || cmd === '03' || cmd === '0B' || cmd === '0E') kUnlockReply = true;
        if ((cmd === '04' || cmd === '05') && st === '00') kEraseReply = true;
      }

      // Shindengen replies: 0B xx (from 7B) / 0C xx (from 7C)
      if (hdr === '0B') {
        shinHintScore += 3;
        if ((cmd === '02' || cmd === '03') && st === '00') sEnterReply = true;
        if (cmd === '04' && st === '00') sSeedReply = true;
        if (cmd === '05' && st === '00') sKeyReply = true;
      } else if (hdr === '0C') {
        shinHintScore += 3;
        if ((cmd === '04' || cmd === '05') && st === '00') sEraseReply = true;
        if (cmd === '08' || cmd === '09' || cmd === '0A' || cmd === '0C' || cmd === '0D') {
          sFinalizeReply = true;
        }
      }
    }

    const timeoutMatch = line.match(
      /RX\s+timeout\s*\([^)]*rx=(\d+)B(?:\s+raw=([0-9A-Fa-f\s]+))?\)/i
    );
    if (timeoutMatch) {
      timeoutCount += 1;
      const rxBytes = Number(timeoutMatch[1] || '0');
      if (rxBytes === 0) {
        zeroByteTimeoutCount += 1;
      } else {
        echoTimeoutCount += 1;
        const echoHex = (timeoutMatch[2] || '').trim().toUpperCase();
        if (echoHex && sampleEchoHex.length < 4 && !sampleEchoHex.includes(echoHex)) {
          sampleEchoHex.push(echoHex);
        }
      }
    }

    if (
      line.includes('อัดไฟล์สำเร็จ') ||
      line.includes('ยืนยัน Checksum และปิดงานกล่อง')
    ) {
      sawSuccess = true;
    }
    if (line.includes('ลบข้อมูลแฟลช Keihin สำเร็จ')) kEraseReply = true;
    if (line.includes('ลบข้อมูลแฟลช Shindengen สำเร็จ')) sEraseReply = true;
    if (line.includes('ปลดล็อก Seed-Key สำเร็จ')) {
      sSeedReply = true;
      sKeyReply = true;
    }

    if (
      line.includes('ผิดพลาด:') ||
      line.includes('ลบล้มเหลว') ||
      line.includes('อัดไฟล์ล้มเหลว')
    ) {
      sawError = true;
    }
    if (line.includes('สายตอบสนองแล้ว กำลังอ่านข้อมูลและชื่อกล่อง ECU')) {
      sawWakeStatus = true;
    }
  }

  let detectedBrand: ParsedKlineLogSummary['detectedBrand'] = 'UNKNOWN';
  let detectedBrandLabel = 'กลาง (0x72 / ยังไม่ระบุค่าย)';
  if (keihinHintScore > 0 && shinHintScore > 0) {
    // Compare strength (auto-scan probes both 0x7E & 0x7C once; real replies dominate)
    if (keihinHintScore >= shinHintScore + 4) {
      detectedBrand = 'KEIHIN';
      detectedBrandLabel = 'ค่ายไคฮิน (KEIHIN · 0x7D/0x7E)';
    } else if (shinHintScore >= keihinHintScore + 4) {
      detectedBrand = 'SHINDENGEN';
      detectedBrandLabel = 'ค่ายชินเดนเก้น (SHINDENGEN · 0x7B/0x7C)';
    } else {
      detectedBrand = 'MIXED';
      detectedBrandLabel = 'สลับโพรบ 2 ค่าย (0x7E + 0x7C)';
    }
  } else if (keihinHintScore > 0) {
    detectedBrand = 'KEIHIN';
    detectedBrandLabel = 'ค่ายไคฮิน (KEIHIN · 0x7D/0x7E)';
  } else if (shinHintScore > 0) {
    detectedBrand = 'SHINDENGEN';
    detectedBrandLabel = 'ค่ายชินเดนเก้น (SHINDENGEN · 0x7B/0x7C)';
  }

  const hasWireSignal = rxReplyCount > 0 || echoTimeoutCount > 0;
  const stepsByBrand: Record<KlineBrandKey, BrandStepStatus[]> = {
    KEIHIN: [
      {
        id: 'k_echo',
        label: '1. สาย K-Line มี Echo / ตอบกลับ',
        done: hasWireSignal,
        detail:
          rxReplyCount > 0
            ? `ผ่าน (กล่องตอบ ${rxReplyCount} เฟรม)`
            : echoTimeoutCount > 0
            ? `มี Echo ${echoTimeoutCount} ครั้ง`
            : zeroByteTimeoutCount > 0
            ? `ไม่ผ่าน (rx=0B × ${zeroByteTimeoutCount})`
            : 'ไม่พบข้อมูล',
      },
      {
        id: 'k_init',
        label: '2. เข้าโหมดเขียน 0x7D (I1/I2)',
        done: kInitReply || kUnlockReply || sawSuccess,
        detail: kInitReply
          ? 'ตอบ 0D xx ปกติ'
          : kUnlockReply || sawSuccess
          ? 'เข้าโหมด 0x7E แล้ว'
          : 'ยังไม่ตอบ 0x7D',
      },
      {
        id: 'k_unlock',
        label: '3. ปลดล็อก 0x7E (C2/C3/C11/C14)',
        done: kUnlockReply || kEraseReply || sawSuccess,
        detail: kUnlockReply || kEraseReply || sawSuccess ? 'ปลดล็อก 0E xx ผ่าน' : 'ยังไม่ผ่าน',
      },
      {
        id: 'k_erase',
        label: '4. ลบแฟลช Keihin (0x04 / 0x05)',
        done: kEraseReply || sawSuccess,
        detail: kEraseReply || sawSuccess ? 'ลบแฟลชผ่าน' : sawError ? 'ลบล้มเหลว' : 'ยังไม่ถึงขั้นลบ',
      },
      {
        id: 'k_finish',
        label: '5. อัดไฟล์และปิดงานสำเร็จ',
        done: sawSuccess && detectedBrand !== 'SHINDENGEN',
        detail: sawSuccess && detectedBrand !== 'SHINDENGEN' ? 'อัดไฟล์สำเร็จ ✓' : 'ยังไม่จบ',
      },
    ],
    SHINDENGEN: [
      {
        id: 's_echo',
        label: '1. สาย K-Line มี Echo / ตอบกลับ',
        done: hasWireSignal,
        detail:
          rxReplyCount > 0
            ? `ผ่าน (กล่องตอบ ${rxReplyCount} เฟรม)`
            : echoTimeoutCount > 0
            ? `มี Echo ${echoTimeoutCount} ครั้ง`
            : zeroByteTimeoutCount > 0
            ? `ไม่ผ่าน (rx=0B × ${zeroByteTimeoutCount})`
            : 'ไม่พบข้อมูล',
      },
      {
        id: 's_enter',
        label: '2. เข้าโหมดเขียน 0x7B (02 / 03)',
        done: sEnterReply || sSeedReply || sEraseReply || sawSuccess,
        detail: sEnterReply ? 'ตอบ 0B 05 02/03 ผ่าน' : 'ยังไม่ตอบ 0x7B',
      },
      {
        id: 's_seed',
        label: '3. ขอ Seed & ปลดล็อก Key (04 / 05)',
        done: (sSeedReply && sKeyReply) || sEraseReply || sawSuccess,
        detail:
          sSeedReply && sKeyReply
            ? 'Seed-Key ผ่าน'
            : sSeedReply
            ? 'ได้ Seed แล้ว รอ Key'
            : 'ยังไม่ได้ Seed',
      },
      {
        id: 's_erase',
        label: '4. เตรียม & ลบแฟลช 0x7C (01/0B/0E/04/05)',
        done: sEraseReply || sFinalizeReply || sawSuccess,
        detail: sEraseReply ? 'ลบ 0C 05 04/05 ผ่าน' : 'ยังไม่ผ่านขั้นลบ',
      },
      {
        id: 's_finish',
        label: '5. เขียนบล็อก & ปิดงาน (08..0D สำเร็จ)',
        done: (sFinalizeReply && sawSuccess) || (sawSuccess && detectedBrand === 'SHINDENGEN'),
        detail:
          sFinalizeReply && sawSuccess
            ? '0C 05 0D ปิดงานสำเร็จ ✓'
            : sFinalizeReply
            ? 'กำลังปิดงาน 0x7C'
            : 'ยังไม่ถึงขั้นปิดงาน',
      },
    ],
  };

  const headersDetected = Array.from(headerSet);
  const hadFalseWakeStatus =
    sawWakeStatus && rxReplyCount === 0 && echoTimeoutCount === 0 && zeroByteTimeoutCount > 0;

  let stage: KlineLogStage;
  let stageLabel: string;
  let headline: string;
  let explanation: string;
  let actionChecklist: string[];

  if (sawSuccess && rxReplyCount > 0) {
    stage = 'FLASH_SUCCESS';
    stageLabel = 'อัดไฟล์สำเร็จครบขั้นตอน';
    headline = `กล่อง ${detectedBrand === 'KEIHIN' ? 'Keihin' : detectedBrand === 'SHINDENGEN' ? 'Shindengen' : 'ECU'} ตอบกลับและอัดไฟล์จบสมบูรณ์`;
    explanation = `ส่ง ${txCount} คำสั่ง กล่องตอบกลับถูกต้อง ${rxReplyCount} เฟรม`;
    actionChecklist = ['ปิด-เปิดสวิตช์กุญแจ 1 รอบก่อนสตาร์ทรถ'];
  } else if (sawError && echoTimeoutCount > 0 && rxReplyCount === 0) {
    stage = 'FLASH_ERROR';
    stageLabel = 'สายมี Echo แต่ลบ/อัดล้มเหลว';
    headline = 'สายจูนสื่อสารได้ (มี Echo) แต่กล่อง ECU ยังไม่ยอมตอบรับคำสั่งลบ/อัด';
    explanation = `พบ Echo จากสาย ${echoTimeoutCount} ครั้ง (${sampleEchoHex[0] || 'raw OK'}) แสดงว่าสายจูนและไฟ 12V ปกติ แต่กล่องไม่ตอบรับคำสั่งในโหมดนี้`;
    actionChecklist = [
      'เช็กโวลต์แบตเตอรี่ให้เกิน 12.2V (ต่อสายชาร์จแบตช่วยถ้าไฟอ่อน)',
      'ลองสลับชุดหัว K-Line หรือใช้โหมดกู้กล่อง (Recovery Mode) และปิด-เปิดกุญแจใหม่',
      'เช็กให้ชัวร์ว่าไฟล์ .BIN ตรงค่าย/ตรงรุ่น (เช่น Keihin 38770 vs Shindengen 30400)',
    ];
  } else if (rxReplyCount > 0) {
    stage = sawError ? 'FLASH_ERROR' : 'ECU_RESPONDING';
    stageLabel = sawError ? 'กล่องตอบช่วงแรกแต่ติดขัดกลางทาง' : 'กล่อง ECU ตอบกลับปกติ';
    headline = sawError
      ? 'กล่อง ECU ตอบกลับแล้วบางส่วน แต่เกิดข้อผิดพลาดระหว่างทำงาน'
      : 'สายจูนและกล่อง ECU เชื่อมต่อตอบสนองตรงกันแล้ว';
    explanation = `พบคำตอบจริงจากกล่อง (RX <<) จำนวน ${rxReplyCount} เฟรม จากคำสั่งส่ง ${txCount} เฟรม`;
    actionChecklist = sawError
      ? ['ตรวจไฟแบตเตอรี่และห้ามขยับสาย OTG ระหว่างอัด', 'เปิดโหมดกู้กล่อง (Recovery) หากกล่องค้าง']
      : ['พร้อมอ่านรอม สแกนโค้ด หรืออัดไฟล์เข้ากล่องได้ทันที'];
  } else if (badChecksumCount > 0 && echoTimeoutCount === 0) {
    stage = 'BAD_CHECKSUM';
    stageLabel = 'สัญญาณรบกวน / Baud เพี้ยน';
    headline = 'พบสัญญาณตอบกลับผิดเพี้ยน (Checksum ไม่ตรง)';
    explanation = `พบ RX! bad-cs ${badChecksumCount} ครั้ง อาจเกิดจากไฟรถตก หน้าสัมผัสสายหลวม หรือสัญญาณรบกวน`;
    actionChecklist = ['ขยับปลั๊ก OTG และปลั๊ก DLC ให้แน่น', 'เช็กไฟเลี้ยง 12V และกราวด์ของสายจูน'];
  } else if (echoTimeoutCount > 0) {
    stage = 'ECHO_ONLY_NO_ECU';
    stageLabel = 'สาย Echo ปกติ · รอกล่องตอบ';
    headline = 'สาย OTG และไฟ 12V ปกติ (มี Echo) แต่กล่อง ECU ยังไม่ตอบกลับ';
    explanation = `ได้รับ Echo สะท้อนกลับ ${echoTimeoutCount} ครั้ง (เช่น ${sampleEchoHex[0] || 'rx>0B'}) แต่ยังไม่มีข้อมูลตอบจากตัวกล่อง (RX << = 0)`;
    actionChecklist = [
      'ปิดสวิตช์กุญแจ OFF 3 วินาที แล้วบิด ON ใหม่ (ลองปลุกซ้ำ)',
      'เช็กว่าขั้วสาย K-Line ที่ปลั๊ก DLC เข้าตรงพินของรุ่นรถคันนี้หรือไม่',
      'ถ้ากล่องหลับจากการอัดพลาด ให้ลองโหมดกู้กล่อง Recovery Mode ตามค่ายรถ',
    ];
  } else if (zeroByteTimeoutCount > 0 || txCount > 0) {
    stage = 'NO_ECHO_RX0';
    stageLabel = 'ไม่พบ Echo เลย (rx=0B)';
    headline = 'สายส่งออกได้แต่ไม่ได้รับ Echo กลับแม้แต่ไบต์เดียว (rx=0B)';
    explanation = hadFalseWakeStatus
      ? 'พบ rx=0B ทุกคำสั่ง (ไม่มีข้อมูลกลับมาเลย) ข้อความ "สายตอบสนองแล้ว" เกิดจากแอปบังคับเปิดพอร์ต OTG รอไว้ แต่สาย K-Line จริงยังไม่ตอบ'
      : `ส่งออก ${txCount} คำสั่ง และหมดเวลาที่ rx=0B จำนวน ${zeroByteTimeoutCount} ครั้ง แปลว่าขารับ RX ยังไม่ได้รับสัญญาณใดๆ`;
    actionChecklist = [
      'ตรวจสอบว่าบิดสวิตช์กุญแจ ON แล้ว และมีไฟ +12V เข้าปลั๊ก DLC',
      'ตรวจความแน่นของหัว OTG กับมือถือ และปลั๊ก DLC กับรถ',
      'ลองถอดสาย OTG แล้วเสียบใหม่ หรือเช็กว่าเลือกพอร์ต USB ถูกต้อง (ไม่ชนกับแอปอื่น)',
    ];
  } else {
    stage = 'NO_ECHO_RX0';
    stageLabel = 'ไม่พบคำสั่ง DEBUG TX/RX';
    headline = 'Log นี้ยังไม่มีบรรทัด [DEBUG] TX/RX ให้ตรวจสอบ';
    explanation = 'กรุณาเปิดปุ่ม "Debug: ON" ในแผงอัดกล่องก่อนลองเชื่อมต่อ แล้วคัดลอก Log มาวางใหม่อีกครั้ง';
    actionChecklist = ['กดเปิด "Debug: ON" ในหน้าอัดกล่อง แล้วกดปลุกกล่องซ้ำ 1 รอบ'];
  }

  return {
    totalLines: lines.length,
    txCount,
    rxReplyCount,
    badChecksumCount,
    timeoutCount,
    zeroByteTimeoutCount,
    echoTimeoutCount,
    detectedBrand,
    detectedBrandLabel,
    headersDetected,
    stage,
    stageLabel,
    headline,
    explanation,
    actionChecklist,
    sampleTxHex,
    sampleRxHex,
    sampleEchoHex,
    hadFalseWakeStatus,
    stepsByBrand,
  };
}

export function compareKlineLogs(
  rawA: string,
  rawB: string,
  activeBrand: KlineBrandKey = 'SHINDENGEN'
): KlineLogComparisonResult {
  const summaryA = analyzeKlineLog(rawA);
  const summaryB = analyzeKlineLog(rawB);

  const fmtHeaders = (arr: ParsedKlineLogSummary['headersDetected']) =>
    arr.length > 0 ? arr.join(', ') : 'ไม่พบ';

  const fmtEcho = (s: ParsedKlineLogSummary) => {
    if (s.totalLines === 0) return '-';
    if (s.rxReplyCount > 0) return `มี Echo + กล่องตอบ (${s.rxReplyCount} ครั้ง)`;
    if (s.echoTimeoutCount > 0) return `มี Echo ปกติ (${s.echoTimeoutCount} ครั้ง)`;
    if (s.zeroByteTimeoutCount > 0) return `ไม่มี Echo เลย (rx=0B × ${s.zeroByteTimeoutCount})`;
    return 'ไม่พบข้อมูล Timeout';
  };

  const differences = [
    {
      metric: 'ค่ายที่ตรวจพบใน Log',
      valueA: summaryA.totalLines > 0 ? summaryA.detectedBrandLabel : '-',
      valueB: summaryB.totalLines > 0 ? summaryB.detectedBrandLabel : '-',
      differs:
        summaryA.totalLines > 0 &&
        summaryB.totalLines > 0 &&
        summaryA.detectedBrand !== summaryB.detectedBrand,
    },
    {
      metric: 'ระดับผลการสื่อสาร',
      valueA: summaryA.stageLabel,
      valueB: summaryB.stageLabel,
      differs: summaryA.stage !== summaryB.stage,
    },
    {
      metric: 'คำตอบจากกล่อง (RX <<)',
      valueA: `${summaryA.rxReplyCount} เฟรม`,
      valueB: `${summaryB.rxReplyCount} เฟรม`,
      differs: summaryA.rxReplyCount !== summaryB.rxReplyCount,
    },
    {
      metric: 'สถานะ Echo บนสาย K-Line',
      valueA: fmtEcho(summaryA),
      valueB: fmtEcho(summaryB),
      differs: fmtEcho(summaryA) !== fmtEcho(summaryB),
    },
    {
      metric: 'จำนวนคำสั่งส่ง (TX >>)',
      valueA: `${summaryA.txCount} ครั้ง`,
      valueB: `${summaryB.txCount} ครั้ง`,
      differs: summaryA.txCount !== summaryB.txCount,
    },
    {
      metric: 'ชุดหัวโปรโตคอลที่ส่ง',
      valueA: fmtHeaders(summaryA.headersDetected),
      valueB: fmtHeaders(summaryB.headersDetected),
      differs: fmtHeaders(summaryA.headersDetected) !== fmtHeaders(summaryB.headersDetected),
    },
  ];

  const stepsA = summaryA.stepsByBrand[activeBrand];
  const stepsB = summaryB.stepsByBrand[activeBrand];
  const stepRows = stepsA.map((stA, idx) => {
    const stB = stepsB[idx];
    return {
      id: stA.id,
      label: stA.label,
      doneA: stA.done,
      detailA: stA.detail,
      doneB: stB?.done ?? false,
      detailB: stB?.detail ?? '-',
      differs: stA.done !== (stB?.done ?? false),
    };
  });

  const brandThai = activeBrand === 'KEIHIN' ? 'ไคฮิน (KEIHIN)' : 'ชินเดนเก้น (SHINDENGEN)';
  const diagnosisBullets: string[] = [];
  let verdictTitle = `ผลเทียบค่าย ${brandThai}`;
  let verdictTone: 'ok' | 'warn' | 'error' = 'warn';

  if (summaryA.totalLines === 0 || summaryB.totalLines === 0) {
    verdictTitle = `เลือกเทียบค่าย ${brandThai} — กรุณาวาง Log ในช่อง A เพื่อเริ่มเทียบ`;
    verdictTone = 'warn';
  } else if (
    (summaryA.detectedBrand === 'KEIHIN' && activeBrand === 'SHINDENGEN') ||
    (summaryA.detectedBrand === 'SHINDENGEN' && activeBrand === 'KEIHIN')
  ) {
    verdictTitle = `ระวังค่ายไม่ตรงกัน: Log A เป็นค่าย ${summaryA.detectedBrandLabel} แต่กำลังเทียบกับตารางค่าย ${brandThai}`;
    verdictTone = 'warn';
    diagnosisBullets.push(
      `ตรวจพบใน Log A ว่าเป็นชุดคำสั่งของ ${summaryA.detectedBrandLabel}`,
      'แนะนำให้กดสลับแท็บค่ายด้านบนให้ตรงกับกล่องรถ หรือตรวจเช็กว่าเลือกไฟล์ .BIN ตรงค่ายรถหรือไม่'
    );
  } else if (
    summaryA.stage === 'NO_ECHO_RX0' &&
    (summaryB.rxReplyCount > 0 || summaryB.echoTimeoutCount > 0)
  ) {
    verdictTitle = `[${brandThai}] Log A สายยังไม่สะท้อนกลับ (rx=0B) ต่างจากต้นแบบที่มีสัญญาณ`;
    verdictTone = 'error';
    diagnosisBullets.push(
      `Log ของคุณ (A) ขึ้น rx=0B จำนวน ${summaryA.zeroByteTimeoutCount} ครั้ง (ไม่ได้ Echo กลับมาเลย) ขณะที่ช่อง B มีสัญญาณปกติ`,
      'ให้เน้นตรวจฝั่งกายภาพก่อน: สวิตช์กุญแจ ON, ไฟ +12V/กราวด์ที่ปลั๊ก DLC, และความแน่นของหัวสาย OTG'
    );
  } else if (summaryA.stage === 'ECHO_ONLY_NO_ECU' && summaryB.rxReplyCount > 0) {
    verdictTitle = `[${brandThai}] สายจูนมี Echo ปกติแล้ว ต่างจากต้นแบบตรงที่กล่อง ECU ยังไม่ตอบ`;
    verdictTone = 'warn';
    diagnosisBullets.push(
      `Log A เห็นข้อมูลสะท้อนกลับ (${summaryA.sampleEchoHex[0] || 'rx>0B'}) แล้ว แสดงว่าสายจูนและไฟ 12V ใช้ได้`,
      activeBrand === 'KEIHIN'
        ? 'ค่ายไคฮิน (0x7D/0x7E): เช็กโวลต์แบต ปิด-เปิดกุญแจ 3 วิ แล้วลองโหมดกู้กล่อง (Recovery)'
        : 'ค่ายชินเดนเก้น (0x7B/0x7C): เช็กพิน K-Line ปลั๊ก DLC ปิด-เปิดกุญแจ 3 วิ แล้วลองโหมดกู้กล่อง (Recovery)'
    );
  } else if (summaryA.rxReplyCount > 0 && summaryB.rxReplyCount > 0) {
    verdictTitle = `[${brandThai}] ทั้ง Log A และ Log B มีกล่อง ECU ตอบกลับปกติ`;
    verdictTone = summaryA.stage === 'FLASH_ERROR' ? 'warn' : 'ok';
    diagnosisBullets.push(
      `Log A ได้รับคำตอบ ${summaryA.rxReplyCount} เฟรม เทียบกับ Log B ที่ ${summaryB.rxReplyCount} เฟรม`,
      summaryA.stage === 'FLASH_ERROR'
        ? 'Log A สื่อสารได้แต่สะดุดระหว่างทาง ให้ดูตารางขั้นตอนด้านล่างว่าหยุดที่ขั้นตอนไหน'
        : 'ขั้นตอนการสื่อสารตรงตามต้นแบบของค่ายนี้สมบูรณ์'
    );
  } else if (summaryA.stage === summaryB.stage) {
    verdictTitle = `[${brandThai}] ทั้ง Log A และ Log B อยู่ในสถานะเดียวกัน: ${summaryA.stageLabel}`;
    verdictTone = summaryA.stage === 'FLASH_SUCCESS' ? 'ok' : 'warn';
    diagnosisBullets.push(summaryA.explanation);
  } else {
    verdictTitle = `[${brandThai}] Log A: ${summaryA.stageLabel} · Log B: ${summaryB.stageLabel}`;
    verdictTone = summaryA.rxReplyCount > 0 ? 'ok' : 'warn';
    diagnosisBullets.push(`Log A: ${summaryA.explanation}`, `Log B: ${summaryB.explanation}`);
  }

  return {
    activeBrand,
    summaryA,
    summaryB,
    verdictTitle,
    verdictTone,
    differences,
    stepRows,
    diagnosisBullets,
  };
}

export function formatKlineComparisonForLine(res: KlineLogComparisonResult): string {
  const brandThai = res.activeBrand === 'KEIHIN' ? 'KEIHIN (ไคฮิน)' : 'SHINDENGEN (ชินเดนเก้น)';
  const rows = res.differences
    .map((d) => `- ${d.metric}: [A] ${d.valueA} | [B] ${d.valueB}`)
    .join('\n');
  const steps = res.stepRows
    .map((s) => `- ${s.label}: [A] ${s.detailA} | [B] ${s.detailB}`)
    .join('\n');
  return [
    `สรุปเทียบ Log ค่าย ${brandThai} (BWJ REMAP)`,
    `ผลสรุป: ${res.verdictTitle}`,
    rows,
    'เช็กขั้นตอน:',
    steps,
    res.diagnosisBullets.length > 0 ? `วิเคราะห์: ${res.diagnosisBullets.join(' / ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
