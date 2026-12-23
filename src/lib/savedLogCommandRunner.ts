import {
  KLINE_REFERENCE_PRESETS,
  KlineBrandKey,
  KlineLogPreset,
  ParsedKlineLogSummary,
  analyzeKlineLog,
} from './klineLogAnalyzer';

export type LogCommandPhase =
  | 'ENTER'
  | 'WAIT'
  | 'SEED_KEY'
  | 'UNLOCK'
  | 'ERASE'
  | 'WRITE'
  | 'FINALIZE'
  | 'OTHER';

export interface ExtractedLogCommand {
  id: string;
  index: number;
  phase: LogCommandPhase;
  phaseLabel: string;
  txHex: string;
  expectedRxHex: string | null;
  byteCount: number;
  headerHex: string;
  note: string;
  isDynamicSeedKey: boolean;
}

export interface ParsedSavedFlashCommandPlan {
  brand: KlineBrandKey;
  brandLabel: string;
  romSizeKbHint: number | null;
  expectedBlocks: number | null;
  startOffsetHexHint: string;
  skipBlankBlocks: boolean;
  preWaitSeconds: number;
  headerSequenceLabel: string;
  commands: ExtractedLogCommand[];
  summary: ParsedKlineLogSummary;
}

export interface SavedWirelessLogRecord {
  id: string;
  name: string;
  brand: KlineBrandKey;
  description: string;
  rawText: string;
  createdAt: number;
  isBuiltin?: boolean;
}

const SAVED_WIRELESS_LOGS_KEY = 'bwj_saved_wireless_flash_logs_v1';

export function getBuiltinFlashCommandLogs(): SavedWirelessLogRecord[] {
  const usableIds = new Set(['shin_ok', 'shin_256_ok', 'keihin_ok']);
  return KLINE_REFERENCE_PRESETS.filter((p: KlineLogPreset) => usableIds.has(p.id)).map(
    (preset, idx) => ({
      id: `builtin_${preset.id}`,
      name: preset.shortLabel,
      brand: preset.brand,
      description: preset.description,
      rawText: preset.rawText,
      createdAt: 1700000000000 + idx,
      isBuiltin: true,
    })
  );
}

export function loadSavedWirelessLogs(): SavedWirelessLogRecord[] {
  const builtins = getBuiltinFlashCommandLogs();
  try {
    const raw = window.localStorage.getItem(SAVED_WIRELESS_LOGS_KEY);
    if (!raw) return builtins;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return builtins;
    const custom: SavedWirelessLogRecord[] = parsed
      .filter(
        (item): item is SavedWirelessLogRecord =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as SavedWirelessLogRecord).id === 'string' &&
              typeof (item as SavedWirelessLogRecord).name === 'string' &&
              typeof (item as SavedWirelessLogRecord).rawText === 'string'
          )
      )
      .map((item) => ({
        ...item,
        brand: item.brand === 'KEIHIN' ? 'KEIHIN' : 'SHINDENGEN',
        isBuiltin: false,
      }));
    return [...custom, ...builtins];
  } catch {
    return builtins;
  }
}

export function saveCustomWirelessLog(
  record: Omit<SavedWirelessLogRecord, 'id' | 'createdAt' | 'isBuiltin'>
): SavedWirelessLogRecord[] {
  const nextItem: SavedWirelessLogRecord = {
    ...record,
    id: `custom_${Date.now()}`,
    createdAt: Date.now(),
    isBuiltin: false,
  };
  const currentCustom = loadSavedWirelessLogs().filter((item) => !item.isBuiltin);
  const updatedCustom = [nextItem, ...currentCustom].slice(0, 20);
  try {
    window.localStorage.setItem(SAVED_WIRELESS_LOGS_KEY, JSON.stringify(updatedCustom));
  } catch {
    // ignore storage errors
  }
  return [...updatedCustom, ...getBuiltinFlashCommandLogs()];
}

export function deleteCustomWirelessLog(id: string): SavedWirelessLogRecord[] {
  const currentCustom = loadSavedWirelessLogs().filter(
    (item) => !item.isBuiltin && item.id !== id
  );
  try {
    window.localStorage.setItem(SAVED_WIRELESS_LOGS_KEY, JSON.stringify(currentCustom));
  } catch {
    // ignore storage errors
  }
  return [...currentCustom, ...getBuiltinFlashCommandLogs()];
}

function classifyTxFrame(
  hex: string,
  brand: KlineBrandKey
): {
  phase: LogCommandPhase;
  phaseLabel: string;
  note: string;
  isDynamicSeedKey: boolean;
} {
  const parts = hex.trim().toUpperCase().split(/\s+/);
  const hdr = parts[0] || '';
  const cmd = parts[3] || '';

  if (brand === 'SHINDENGEN') {
    if (hdr === '7B') {
      if (cmd === '02') {
        return {
          phase: 'ENTER',
          phaseLabel: 'เข้าโหมดเขียน 0x7B (I1)',
          note: 'ส่งชุดเปิดโหมดเขียน Shindengen ขั้นที่ 1',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '03') {
        return {
          phase: 'ENTER',
          phaseLabel: 'เข้าโหมดเขียน 0x7B (I2)',
          note: 'ส่งชุดเปิดโหมดเขียน Shindengen ขั้นที่ 2 ก่อนนับ 10 วินาที',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '04') {
        return {
          phase: 'SEED_KEY',
          phaseLabel: 'ขอรหัส Seed (0x04)',
          note: 'ขอค่า Seed 2 ไบต์จากกล่อง ECU เพื่อนำมาคำนวณ Key',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '05') {
        return {
          phase: 'SEED_KEY',
          phaseLabel: 'ส่งรหัส Key ปลดล็อก (0x05)',
          note: 'ตอนอัดจริงระบบจะคำนวณ Key จาก Seed ของกล่อง + ไฟล์ .BIN อัตโนมัติ',
          isDynamicSeedKey: true,
        };
      }
    }

    if (hdr === '7C') {
      if (cmd === '01' || cmd === '0B' || cmd === '0E') {
        return {
          phase: 'UNLOCK',
          phaseLabel: `เตรียมหน่วยความจำ 0x7C (${cmd})`,
          note: 'ตั้งค่าขอบเขตหน่วยความจำแฟลชก่อนสั่งลบ',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '04') {
        return {
          phase: 'ERASE',
          phaseLabel: 'สั่งลบแฟลช (Erase 0x04)',
          note: 'ลบข้อมูลเก่าในแฟลชกล่อง ECU (ห้ามปิดกุญแจ)',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '05') {
        return {
          phase: 'ERASE',
          phaseLabel: 'เช็กสถานะลบแฟลช (0x05)',
          note: 'รอคำตอบ 0C 05 05 00 EA เพื่อยืนยันลบเสร็จ',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '06') {
        return {
          phase: 'WRITE',
          phaseLabel: 'เขียนบล็อกข้อมูล (0x06)',
          note: 'ส่งข้อมูล ROM ทีละ 128 ไบต์ตามตำแหน่ง Start Offset',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '08' || cmd === '09' || cmd === '0A' || cmd === '0C' || cmd === '0D') {
        return {
          phase: 'FINALIZE',
          phaseLabel: `ปิดงาน & ยืนยัน Checksum (${cmd})`,
          note:
            cmd === '0D'
              ? 'คำสั่งปิดงานสุดท้าย (0x0D) ยืนยัน Checksum หลังเขียนครบ 100%'
              : 'ลำดับปิดงานกล่อง Shindengen หลังเขียนบล็อกครบ',
          isDynamicSeedKey: false,
        };
      }
    }
  } else {
    if (hdr === '7D') {
      return {
        phase: 'ENTER',
        phaseLabel: `เข้าโหมดเขียน Keihin 0x7D (${cmd || 'INIT'})`,
        note: 'ส่งชุดคำสั่งเข้าโหมดเขียน Keihin ก่อนนับถอยหลัง 10 วินาที',
        isDynamicSeedKey: false,
      };
    }
    if (hdr === '7E') {
      if (cmd === '01' || cmd === '02' || cmd === '03' || cmd === '0B' || cmd === '0E') {
        return {
          phase: 'UNLOCK',
          phaseLabel: `ปลดล็อกหน่วยความจำ 0x7E (${cmd})`,
          note: 'ส่งคำสั่งปลดล็อก Security & ตั้งช่วงหน่วยความจำ Keihin',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '04' || cmd === '05') {
        return {
          phase: 'ERASE',
          phaseLabel: cmd === '04' ? 'สั่งลบแฟลช Keihin (0x04)' : 'เช็กสถานะลบ Keihin (0x05)',
          note: 'ลบหน่วยความจำ Keihin และรอตอบ 0E 05 xx 00',
          isDynamicSeedKey: false,
        };
      }
      if (cmd === '06') {
        return {
          phase: 'WRITE',
          phaseLabel: 'เขียนบล็อก Keihin (0x06)',
          note: 'ส่งข้อมูล ROM เข้ากล่อง Keihin ทีละบล็อก',
          isDynamicSeedKey: false,
        };
      }
    }
  }

  return {
    phase: 'OTHER',
    phaseLabel: `คำสั่ง K-Line (${hdr || 'RAW'})`,
    note: 'คำสั่งจากล็อกที่บันทึกไว้',
    isDynamicSeedKey: false,
  };
}

export function extractFlashPlanFromSavedLog(rawText: string): ParsedSavedFlashCommandPlan {
  const summary = analyzeKlineLog(rawText);
  const brand: KlineBrandKey =
    summary.detectedBrand === 'KEIHIN' ? 'KEIHIN' : 'SHINDENGEN';

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const commands: ExtractedLogCommand[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const txMatch = line.match(/TX\s*>>\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})*)/);
    if (!txMatch) continue;
    const txHex = txMatch[1].trim().toUpperCase().replace(/\s+/g, ' ');
    let expectedRxHex: string | null = null;
    for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
      if (/TX\s*>>/.test(lines[j])) break;
      const rxMatch = lines[j].match(/RX[~pt]?\s*<<\s*([0-9A-Fa-f]{2}(?:\s+[0-9A-Fa-f]{2})*)/);
      if (rxMatch) {
        expectedRxHex = rxMatch[1].trim().toUpperCase().replace(/\s+/g, ' ');
        break;
      }
    }
    const meta = classifyTxFrame(txHex, brand);
    const bytes = txHex.split(' ');
    commands.push({
      id: `cmd-${i}-${commands.length}`,
      index: commands.length + 1,
      phase: meta.phase,
      phaseLabel: meta.phaseLabel,
      txHex,
      expectedRxHex,
      byteCount: bytes.length,
      headerHex: `0x${bytes[0] || '72'}`,
      note: meta.note,
      isDynamicSeedKey: meta.isDynamicSeedKey,
    });
  }

  let romSizeKbHint: number | null = null;
  const sizeMatch = rawText.match(/(\d+(?:\.\d+)?)\s*KB/i);
  if (sizeMatch) {
    const n = Math.round(Number(sizeMatch[1]));
    if (Number.isFinite(n) && n >= 32 && n <= 2048) {
      romSizeKbHint = n;
    }
  }

  let expectedBlocks: number | null = null;
  const blockMatch = rawText.match(/([\d,]+)\s*บล็อก/);
  if (blockMatch) {
    const n = parseInt(blockMatch[1].replace(/,/g, ''), 10);
    if (Number.isFinite(n) && n > 0) {
      expectedBlocks = n;
    }
  }

  let startOffsetHexHint = brand === 'KEIHIN' ? '0x0' : '0x10000';
  const offsetMatch = rawText.match(/เริ่มเขียน\s*(0x[0-9a-fA-F]+)/);
  if (offsetMatch) {
    startOffsetHexHint = offsetMatch[1].toUpperCase().replace('0X', '0x');
  }

  const skipBlankBlocks = !(
    rawText.includes('ไม่ข้าม 0xFF') ||
    rawText.includes('อัดเต็มทุกบล็อก') ||
    brand === 'SHINDENGEN'
  );

  let preWaitSeconds = 10;
  const waitMatches = Array.from(rawText.matchAll(/(?:Seed-Key|เตรียมกล่อง).*?(\d+)s/gi));
  if (waitMatches.length > 0) {
    const parsedMax = Math.max(...waitMatches.map((m) => parseInt(m[1], 10) || 0));
    if (parsedMax > 0 && parsedMax <= 30) {
      preWaitSeconds = parsedMax;
    }
  }

  return {
    brand,
    brandLabel:
      brand === 'SHINDENGEN'
        ? 'ค่ายชินเดนเก้น (SHINDENGEN · 0x7B → 0x7C)'
        : 'ค่ายไคฮิน (KEIHIN · 0x7D → 0x7E)',
    romSizeKbHint,
    expectedBlocks,
    startOffsetHexHint,
    skipBlankBlocks,
    preWaitSeconds,
    headerSequenceLabel: brand === 'SHINDENGEN' ? '0x7B → 0x7C' : '0x7D → 0x7E',
    commands,
    summary,
  };
}
