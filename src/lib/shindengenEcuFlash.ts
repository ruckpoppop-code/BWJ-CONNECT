/* =============================================================================
 * shindengenEcuFlash.ts — Shindengen K-Line ECU Flash Protocol (V850E2 & RH850)
 * Aligned byte-for-byte with proven V5 ULTRA hardware protocol:
 *  - True 32-bit little-endian Sum32 == 0 checksum (preserving 5A 5A 5A 5A tail)
 *  - Exact WriteKey & RecoveryKey derivation with automatic key-mode fallback
 *  - Full 0x7B / 0x7C Pre-Write sequence (10s timer, SEED polling, Erase polling)
 *  - RH850 ECC-safe block write configuration & verified 0x7C Finalize polling
 * ========================================================================== */

import type {
  ActiveKlineHeader,
  ChecksumValidationResult,
  FlashProgressEvent,
  KlineHeaderMode,
} from './hondaEcuFlash';

export interface ShindengenKeyResult {
  success: boolean;
  keyHigh: number;
  keyLow: number;
}

export interface ShindengenFlashContext {
  readonly isAbort: boolean;
  readonly headerMode: KlineHeaderMode;
  send(
    cmdBuf: Uint8Array,
    echoLen?: number,
    preDelay?: number,
    timeoutMs?: number,
    options?: { allowPartialOnIdle?: boolean; fastClearRx?: boolean; tracePreWrite?: boolean }
  ): Promise<Uint8Array | null>;
  delay(ms: number): Promise<void>;
  purge(): Promise<void>;
  setBreak(on: boolean): Promise<void>;
  setActiveHeader(header: ActiveKlineHeader): void;
  csHonda(buf: Uint8Array, len: number, start?: number): number;
  emitStatus(msg: string): void;
  emitError(msg: string): void;
  emitProgress(progress: FlashProgressEvent): void;
}

const b = (arr: number[]) => Uint8Array.from(arr);

export const SHINDENGEN_WRITE_PACKET_HEADER = [124, 139, 2, 6] as const;
export const SHINDENGEN_WRITE_PRE_DELAY_MS = 0;

export const SHINDENGEN_TAIL_SIG = [90, 90, 90, 90] as const; // 5A 5A 5A 5A
export const SHINDENGEN_KEY_MARKER_PRIMARY = [17, 18, 19, 20, 21, 21, 23] as const;
export const SHINDENGEN_KEY_MARKER_FALLBACK = [17, 18, 19, 20, 21, 22, 23] as const;
export const SHINDENGEN_V850_SIG = [83, 86, 56, 53, 48] as const; // "SV850"
export const SHINDENGEN_RH850_SIG = [83, 72, 56, 53, 48] as const; // "SH850"
export const SHINDENGEN_RH850B_MARKER = [165, 165, 165, 165, 0] as const; // A5 A5 A5 A5 00 @ 0xA000
export const SHINDENGEN_RECOVERY_MARKER = [145, 145, 13, 0, 158, 141] as const;

function matchesAt(buf: Uint8Array, offset: number, sig: readonly number[]): boolean {
  if (offset < 0 || offset + sig.length > buf.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

/**
 * Resolve default flash start offset for Shindengen ECUs:
 * - RH850B (A5 A5 A5 A5 00 at 0xA000, e.g. PCX 160 / ADV 160 / Lead 125 4V / Giorno+): 0xA000
 * - V850E2 / RH850 standard: 0x10000
 */
export function resolveShindengenStartOffset(bin: Uint8Array, ecuType?: number): number {
  if (ecuType === 5) return 0xa000;
  if (bin.length >= 40960 + SHINDENGEN_RH850B_MARKER.length && matchesAt(bin, 40960, SHINDENGEN_RH850B_MARKER)) {
    return 0xa000;
  }
  return 0x10000;
}

/**
 * Sum 32-bit little-endian unsigned words across [start, start + len).
 * Matches BitConverter.ToUInt32 on x86/ARM little-endian (V850E2 & RH850 native endianness).
 */
export function shindengenSum32LE(buf: Uint8Array, len: number, start = 0): number {
  const end = Math.min(buf.length, start + len);
  let sum = 0;
  for (let k = start; k + 4 <= end; k += 4) {
    const word =
      ((buf[k] & 0xff) |
        ((buf[k + 1] & 0xff) << 8) |
        ((buf[k + 2] & 0xff) << 16) |
        (((buf[k + 3] & 0xff) << 24) >>> 0)) >>>
      0;
    sum = (sum + word) >>> 0;
  }
  return sum;
}

/**
 * Locate the 4-byte 32-bit checksum slot inside a Shindengen ROM.
 * Searches the active application region (0xA000 or 0x10000) first so bootloader
 * duplicates never shadow the real application checksum table.
 */
export function findShindengenChecksumSlot(
  bin: Uint8Array,
  ecuType?: number
): { slotOffset: number; afterOffset: number } | null {
  const n = bin.length;
  if (n < 16 || (n & 3) !== 0) return null;

  const preferredStart = resolveShindengenStartOffset(bin, ecuType);
  const sigList = [SHINDENGEN_KEY_MARKER_PRIMARY, SHINDENGEN_KEY_MARKER_FALLBACK] as const;

  for (const sig of sigList) {
    const searchStarts =
      preferredStart > 0 && preferredStart < n - sig.length ? [preferredStart, 0] : [0];

    for (const searchStart of searchStarts) {
      const searchEnd =
        searchStart > 0 ? n - sig.length : Math.min(preferredStart, n - sig.length);
      for (let i = searchStart; i < searchEnd; i++) {
        if (!matchesAt(bin, i, sig)) continue;
        for (let j = i + sig.length; j < n - 6; j++) {
          if ((j & 1) === 0 && bin[j] === 208 && bin[j + 1] === 7) {
            const afterOffset = (j & 3) === 2 ? j - 6 : j;
            if (afterOffset < 4 || afterOffset > n) continue;
            const slotOffset = afterOffset - 4;
            return { slotOffset, afterOffset };
          }
        }
      }
    }
  }
  return null;
}

export function shindengenAutoChecksum(bin: Uint8Array, ecuType?: number): Uint8Array {
  const bb = bin.slice();
  const n = bb.length;
  const found = findShindengenChecksumSlot(bb, ecuType);
  if (!found) return bb;

  const { slotOffset, afterOffset } = found;
  const sumBefore = shindengenSum32LE(bb, slotOffset, 0);
  const sumAfter = shindengenSum32LE(bb, n - afterOffset, afterOffset);
  const totalWithout = (sumBefore + sumAfter) >>> 0;
  const cs = (0 - totalWithout) >>> 0;

  bb[slotOffset] = cs & 0xff;
  bb[slotOffset + 1] = (cs >>> 8) & 0xff;
  bb[slotOffset + 2] = (cs >>> 16) & 0xff;
  bb[slotOffset + 3] = (cs >>> 24) & 0xff;
  return bb;
}

export function shindengenValidateChecksum(
  bin: Uint8Array,
  ecuType: number
): ChecksumValidationResult {
  const n = bin.length;
  const found = findShindengenChecksumSlot(bin, ecuType);
  if (found) {
    const { slotOffset, afterOffset } = found;
    const sumBefore = shindengenSum32LE(bin, slotOffset, 0);
    const sumAfter = shindengenSum32LE(bin, n - afterOffset, afterOffset);
    const totalWithout = (sumBefore + sumAfter) >>> 0;
    const expected = (0 - totalWithout) >>> 0;
    const current =
      ((bin[slotOffset] & 0xff) |
        ((bin[slotOffset + 1] & 0xff) << 8) |
        ((bin[slotOffset + 2] & 0xff) << 16) |
        (((bin[slotOffset + 3] & 0xff) << 24) >>> 0)) >>>
      0;
    const valid = current === expected;
    const offsetStr = '0x' + slotOffset.toString(16).toUpperCase();
    const curHex = '0x' + current.toString(16).toUpperCase().padStart(8, '0');
    const expHex = '0x' + expected.toString(16).toUpperCase().padStart(8, '0');
    return {
      valid,
      ecuType,
      isShindengen: true,
      checksumOffsetHex: offsetStr,
      currentHex: curHex,
      expectedHex: expHex,
      message: valid
        ? `Checksum Shindengen ถูกต้อง ✓ (${curHex} @ ${offsetStr})`
        : `Checksum Shindengen ไม่ตรง! ปัจจุบัน ${curHex} ควรเป็น ${expHex} (@ ${offsetStr})`,
    };
  }
  return {
    valid: false,
    ecuType,
    isShindengen: true,
    checksumOffsetHex: 'N/A',
    currentHex: '-',
    expectedHex: '-',
    message: 'ไม่พบตารางหัวไฟล์ Shindengen สำหรับตรวจ Checksum',
  };
}

// ---- SEED-KEY (derived from the BIN itself, keyed by the 16-bit ECU seed) ----
export function shindengenWriteKey(
  bin: Uint8Array,
  sh: number,
  sl: number
): ShindengenKeyResult {
  const n = bin.length;
  const seed = ((sh & 0xff) << 8) | (sl & 0xff);
  const sigList = [SHINDENGEN_KEY_MARKER_PRIMARY, SHINDENGEN_KEY_MARKER_FALLBACK] as const;

  for (const sig of sigList) {
    for (let i = 0; i < n - sig.length; i++) {
      if (!matchesAt(bin, i, sig)) continue;
      let p = i + sig.length;
      while (p < n - 10) {
        if (bin[p + 8] === 238 && (bin[p + 9] === 0 || bin[p + 9] === 255)) {
          const a = ((bin[p + 1] & 0xff) << 8) | (bin[p] & 0xff);
          const mul = ((bin[p + 3] & 0xff) << 8) | (bin[p + 2] & 0xff);
          const mod = ((bin[p + 5] & 0xff) << 8) | (bin[p + 4] & 0xff);
          const k = (mul * ((seed + a) & 0xffff)) & 0xffff;
          const r = mod > 0 ? (k + (seed % mod)) & 0xffff : (k + seed) & 0xffff;
          return {
            success: true,
            keyHigh: (r >> 8) & 0xff,
            keyLow: r & 0xff,
          };
        }
        p++;
      }
    }
  }
  return { success: false, keyHigh: 0, keyLow: 0 };
}

export function shindengenRecoveryKey(
  bin: Uint8Array,
  sh: number,
  sl: number
): ShindengenKeyResult {
  const n = bin.length;
  const seed = ((sh & 0xff) << 8) | (sl & 0xff);
  const sig = SHINDENGEN_RECOVERY_MARKER;

  for (let i = 0; i < n - sig.length - 6; i++) {
    if (!matchesAt(bin, i + 6, sig)) continue;
    const a = ((bin[i + 1] & 0xff) << 8) | (bin[i] & 0xff);
    const mul = ((bin[i + 3] & 0xff) << 8) | (bin[i + 2] & 0xff);
    const mod = ((bin[i + 5] & 0xff) << 8) | (bin[i + 4] & 0xff);
    const k = (mul * ((seed + a) & 0xffff)) & 0xffff;
    const r = mod > 0 ? (k + (seed % mod)) & 0xffff : (k + seed) & 0xffff;
    return {
      success: true,
      keyHigh: (r >> 8) & 0xff,
      keyLow: r & 0xff,
    };
  }
  return { success: false, keyHigh: 0, keyLow: 0 };
}

async function sleepAbortable(ctx: ShindengenFlashContext, totalMs: number): Promise<boolean> {
  const deadline = Date.now() + totalMs;
  while (Date.now() < deadline) {
    if (ctx.isAbort) return false;
    const left = deadline - Date.now();
    if (left <= 0) break;
    await ctx.delay(Math.min(100, left));
  }
  return !ctx.isAbort;
}

async function sendShinPreWithRetry(
  ctx: ShindengenFlashContext,
  cmd: Uint8Array,
  retries: number,
  timeoutMs: number,
  validator?: (reply: Uint8Array) => boolean
): Promise<Uint8Array | null> {
  for (let attempt = 0; attempt < retries && !ctx.isAbort; attempt++) {
    const r = await ctx.send(cmd, cmd.length, 0, timeoutMs, { tracePreWrite: true });
    if (r && (!validator || validator(r))) {
      return r;
    }
    if (attempt + 1 < retries && !ctx.isAbort) {
      await ctx.purge();
      await ctx.delay(250);
    }
  }
  return null;
}

// ---- Shindengen: 0x7B seed-key unlock, then 0x7C unlock + erase + erase-poll ----
export async function shindengenPreWrite(
  ctx: ShindengenFlashContext,
  bin: Uint8Array,
  _et: number,
  recovery = false
): Promise<boolean> {
  await ctx.purge();

  const I1 = b([123, 8, 2, 2, 80, 25, 118, 154]); // 7B 08 02 02 50 19 76 9A
  const I2 = b([123, 8, 2, 3, 37, 55, 134, 150]); // 7B 08 02 03 25 37 86 96
  const SEED = b([123, 5, 2, 4, 122]); // 7B 05 02 04 7A
  const KEY = b([123, 7, 2, 5, 0, 0, 0]); // 7B 07 02 05 KH KL CS
  const C1 = b([124, 6, 2, 1, 0, 123]); // 7C 06 02 01 00 7B
  const C11 = b([124, 11, 2, 11, 0, 0, 0, 255, 255, 255, 111]); // 7C 0B 02 0B ...
  const C14 = b([124, 7, 2, 14, 1, 0, 108]); // 7C 07 02 0E 01 00 6C
  const ERASE = b([124, 6, 2, 4, 255, 121]); // 7C 06 02 04 FF 79
  const START = b([124, 5, 2, 5, 120]); // 7C 05 02 05 78 (Erase status poll)

  // Always send Shindengen I1 & I2 first (both Normal & Recovery mode — exact Form1.cs behavior)
  ctx.emitStatus(
    recovery
      ? 'ส่งคำสั่งปลุก Shindengen Bootloader (Recovery 0x7B)...'
      : 'ส่งคำสั่งเข้าโหมดเขียน Shindengen (0x7B)...'
  );
  await sendShinPreWithRetry(ctx, I1, 2, 450);
  if (ctx.isAbort) {
    ctx.emitError('ยกเลิก');
    return false;
  }
  await ctx.delay(30);
  await sendShinPreWithRetry(ctx, I2, 2, 450);
  if (ctx.isAbort) {
    ctx.emitError('ยกเลิก');
    return false;
  }

  // Exact 10-second wall-clock security timer (V850 opens Seed at ~10s, RH850 at ~12s).
  // NEVER inject Keihin 0x7E frames during Shindengen wait!
  const cdStart = Date.now();
  for (let i = 0; i < 10; i++) {
    if (ctx.isAbort) {
      ctx.emitError('ยกเลิก');
      return false;
    }
    const remain = 10 - i;
    ctx.emitStatus(
      (recovery ? 'เตรียม Seed-Key Shindengen (Recovery)... ' : 'เตรียม Seed-Key Shindengen... ') +
        remain +
        's'
    );
    ctx.emitProgress({ countdown: remain, phase: 'pre-write' });

    const due = cdStart + (i + 1) * 1000;
    while (Date.now() < due) {
      if (ctx.isAbort) {
        ctx.emitError('ยกเลิก');
        return false;
      }
      await ctx.delay(Math.min(100, Math.max(1, due - Date.now())));
    }
  }
  ctx.emitProgress({ countdown: 0, phase: 'pre-write' });
  if (!(await sleepAbortable(ctx, 350))) {
    ctx.emitError('ยกเลิก');
    return false;
  }

  // Poll SEED up to 12 tries x 350ms (covers both 10s V850E2 and 12.5s+ RH850 ECUs)
  ctx.emitStatus('กำลังขอรหัส Seed จากกล่อง Shindengen...');
  let r: Uint8Array | null = null;
  for (let sTry = 0; sTry < 12 && !ctx.isAbort; sTry++) {
    const cand = await ctx.send(SEED, SEED.length, 0, 500, { tracePreWrite: true });
    if (cand && cand.length >= 7 && cand[1] === 7 && cand[3] === 0) {
      r = cand;
      break;
    }
    if (sTry + 1 < 12) {
      await ctx.purge();
      if (!(await sleepAbortable(ctx, 350))) break;
    }
  }

  // Fallback recovery wake if first SEED polling cycle timed out
  if (!r && !ctx.isAbort) {
    ctx.emitStatus('กล่อง Shindengen ยังไม่ส่ง Seed — ส่ง Break + 0x7B ปลุกซ้ำ...');
    try {
      await ctx.setBreak(true);
      await ctx.delay(75);
      await ctx.setBreak(false);
    } catch {
      // Ignore break error on unsupported bridges
    }
    await ctx.purge();
    await ctx.delay(130);
    await sendShinPreWithRetry(ctx, I1, 2, 450);
    await ctx.delay(30);
    await sendShinPreWithRetry(ctx, I2, 2, 450);
    if (!(await sleepAbortable(ctx, 2500))) {
      ctx.emitError('ยกเลิก');
      return false;
    }
    for (let sTry = 0; sTry < 8 && !ctx.isAbort; sTry++) {
      const cand = await ctx.send(SEED, SEED.length, 0, 500, { tracePreWrite: true });
      if (cand && cand.length >= 7 && cand[1] === 7 && cand[3] === 0) {
        r = cand;
        break;
      }
      if (sTry + 1 < 8) {
        await ctx.purge();
        if (!(await sleepAbortable(ctx, 350))) break;
      }
    }
  }

  if (ctx.isAbort) {
    ctx.emitError('ยกเลิก');
    return false;
  }
  if (!r || r.length < 7 || r[1] !== 7 || r[3] !== 0) {
    ctx.emitError('ขอ Seed Shindengen ไม่สำเร็จ — กล่องไม่ตอบสนอง (เช็กสาย K-Line / ปิด-เปิดกุญแจแล้วลองใหม่)');
    return false;
  }

  const sh = r[4];
  const sl = r[5];
  const isPcxHybrid =
    !recovery &&
    bin.length === 786432 &&
    bin.length >= 16794 &&
    bin[16790] === 86 &&
    bin[16791] === 50 &&
    bin[16792] === 49 &&
    bin[16793] === 49;
  const preferRecoveryKey = recovery || isPcxHybrid;

  let key = preferRecoveryKey
    ? shindengenRecoveryKey(bin, sh, sl)
    : shindengenWriteKey(bin, sh, sl);
  let usedAltKey = false;
  if (!key.success) {
    key = preferRecoveryKey
      ? shindengenWriteKey(bin, sh, sl)
      : shindengenRecoveryKey(bin, sh, sl);
    usedAltKey = key.success;
  }
  if (!key.success) {
    ctx.emitError('คำนวณ Seed-Key ไม่ได้ — ไฟล์ BIN ไม่มีตาราง Key Shindengen หรือผิดรุ่น');
    return false;
  }

  KEY[4] = key.keyHigh;
  KEY[5] = key.keyLow;
  KEY[6] = ctx.csHonda(KEY, KEY.length - 1, 0);

  let keyReply = await sendShinPreWithRetry(
    ctx,
    KEY,
    3,
    600,
    (rep) => rep.length >= 5 && rep[1] === 5 && rep[3] === 0
  );

  // Auto-fallback: if ECU is actually in Bootloader Recovery Mode (or Normal Mode) and rejected first key,
  // automatically retry the alternate key table (exact Form1.cs:7628 behavior)!
  if (!keyReply && !usedAltKey && !ctx.isAbort) {
    const altKey = preferRecoveryKey
      ? shindengenWriteKey(bin, sh, sl)
      : shindengenRecoveryKey(bin, sh, sl);
    if (altKey.success && (altKey.keyHigh !== key.keyHigh || altKey.keyLow !== key.keyLow)) {
      ctx.emitStatus('กำลังลอง Seed-Key สำรองอัตโนมัติ (Normal ↔ Recovery Key)...');
      KEY[4] = altKey.keyHigh;
      KEY[5] = altKey.keyLow;
      KEY[6] = ctx.csHonda(KEY, KEY.length - 1, 0);
      keyReply = await sendShinPreWithRetry(
        ctx,
        KEY,
        2,
        600,
        (rep) => rep.length >= 5 && rep[1] === 5 && rep[3] === 0
      );
    }
  }

  if (!keyReply) {
    ctx.emitError('ยืนยัน Seed-Key Shindengen ไม่ผ่าน — ไฟล์ BIN ไม่ตรงรุ่นกล่อง หรือลองเปิด Recovery Mode');
    return false;
  }

  ctx.setActiveHeader('0x7C');
  ctx.emitStatus('ปลดล็อก Seed-Key สำเร็จ — กำลังเตรียมลบแฟลช Shindengen (0x7C)...');

  await ctx.send(C1, C1.length, 0, 500, { tracePreWrite: true });
  await ctx.delay(40);
  await ctx.send(C11, C11.length, 0, 500, { tracePreWrite: true });
  await ctx.delay(40);
  await ctx.send(C14, C14.length, 0, 500, { tracePreWrite: true });
  await ctx.delay(40);

  ctx.emitStatus('กำลังลบข้อมูลแฟลชในกล่อง Shindengen (ห้ามปิดกุญแจ)...');
  const eraseAck = await sendShinPreWithRetry(
    ctx,
    ERASE,
    3,
    1200,
    (rep) => rep.length >= 4 && rep[3] === 0
  );
  if (!eraseAck) {
    ctx.emitError('คำสั่งลบแฟลช Shindengen (Erase) ไม่ถูกตอบรับ — เช็กโวลต์แบตเตอรี่ 12V+ แล้วลองใหม่');
    return false;
  }

  // Initial flash-pump erase settle (1.5s), then poll 7C 05 02 05 78 until r[3] === 0 (up to ~18s for RH850 384KB)
  if (!(await sleepAbortable(ctx, 1500))) {
    ctx.emitError('ยกเลิก');
    return false;
  }

  let eraseOk = false;
  let gotReply = false;
  let lastStatus = 0;
  let blockErrorReplies = 0;
  const maxErasePolls = 60;
  const erasePollGapMs = 300;

  for (let poll = 0; poll < maxErasePolls && !ctx.isAbort; poll++) {
    const pollRep = await ctx.send(START, START.length, 0, 500, {
      tracePreWrite: poll === 0 || poll % 10 === 0,
    });
    if (pollRep && pollRep.length >= 4) {
      gotReply = true;
      lastStatus = pollRep[3];
      if (lastStatus === 0) {
        eraseOk = true;
        break;
      }
      if (lastStatus === 250) {
        blockErrorReplies++;
        if (blockErrorReplies >= 6) {
          break;
        }
      } else {
        blockErrorReplies = 0;
      }
    }
    if (!(await sleepAbortable(ctx, erasePollGapMs))) {
      ctx.emitError('ยกเลิก');
      return false;
    }
  }

  if (eraseOk) {
    ctx.emitStatus('ลบข้อมูลแฟลช Shindengen สำเร็จ — พร้อมอัดไฟล์');
    return true;
  }
  if (gotReply && lastStatus === 250) {
    ctx.emitError('ลบข้อมูลแฟลช Shindengen ล้มเหลว (Block Error 0xFA) — กรุณาปิด-เปิดกุญแจแล้วลองในโหมด Recovery');
    return false;
  }
  ctx.emitError(
    `ลบข้อมูลแฟลช Shindengen ไม่สำเร็จ (${gotReply ? `รหัส 0x${lastStatus.toString(16).toUpperCase()}` : 'หมดเวลาเชื่อมต่อ'}) — เช็กไฟแบตแล้วลองใหม่`
  );
  return false;
}

export function shindengenConfigureWritePacket(
  pkt: Uint8Array,
  startOff: number,
  chunkSize: number,
  skipBlankBlocksOpt: boolean,
  ecuType = 3
): { chunk: number; skipBlanks: boolean; preDelay: number; interBlockDelayMs: number } {
  pkt[0] = SHINDENGEN_WRITE_PACKET_HEADER[0];
  pkt[1] = SHINDENGEN_WRITE_PACKET_HEADER[1];
  pkt[2] = SHINDENGEN_WRITE_PACKET_HEADER[2];
  pkt[3] = SHINDENGEN_WRITE_PACKET_HEADER[3];

  const isRh850 = ecuType === 4 || ecuType === 5;
  return {
    chunk: Math.floor(startOff / chunkSize),
    // NEVER skip 0xFF blocks on RH850 (64-bit ECC requires every block programmed sequentially)
    skipBlanks: isRh850 ? false : Boolean(skipBlankBlocksOpt),
    preDelay: 0,
    // Steady 12ms inter-block pacing on RH850 prevents flash-pump BUSY storms (matches Form1.cs:6507)
    interBlockDelayMs: isRh850 ? 12 : 0,
  };
}

export async function shindengenFinalizeWrite(
  ctx: ShindengenFlashContext,
  preDelay = 0
): Promise<boolean> {
  ctx.emitStatus('กำลังยืนยัน Checksum และปิดงานกล่อง Shindengen (100%)...');
  await ctx.send(b([124, 5, 2, 8, 117]), 5, preDelay, 600, { tracePreWrite: true });
  if (!(await sleepAbortable(ctx, 1000))) return false;
  await ctx.send(b([124, 5, 2, 9, 116]), 5, preDelay, 600, { tracePreWrite: true });
  if (!(await sleepAbortable(ctx, 1000))) return false;
  await ctx.send(b([124, 5, 2, 10, 115]), 5, preDelay, 600, { tracePreWrite: true });
  if (!(await sleepAbortable(ctx, 1000))) return false;
  await ctx.send(b([124, 5, 2, 12, 113]), 5, preDelay, 600, { tracePreWrite: true });
  if (!(await sleepAbortable(ctx, 3000))) return false;

  // Poll 7C 05 02 0D 70 up to 12 times (exact Form1.cs:6566-6595 verify check)
  let verifyRejected = false;
  let gotVerifyReply = false;
  const cmdVerify = b([124, 5, 2, 13, 112]);
  for (let vPoll = 0; vPoll < 12 && !ctx.isAbort; vPoll++) {
    const v = await ctx.send(cmdVerify, 5, preDelay, 600, { tracePreWrite: vPoll === 0 });
    if (v && v.length >= 4) {
      gotVerifyReply = true;
      if (v[3] === 15 || v[3] === 0) {
        verifyRejected = false;
        break;
      }
      verifyRejected = v[1] === 7 || v[3] === 250;
      if (verifyRejected && vPoll >= 4) break;
    }
    if (!(await sleepAbortable(ctx, 350))) return false;
  }

  if (verifyRejected) {
    ctx.emitError(
      'กล่อง Shindengen ปฏิเสธการยืนยัน Checksum หลังเขียนครบ 100% — ห้ามปิดกุญแจ กดอัดซ้ำในโหมด Recovery ทันที'
    );
    return false;
  }

  if (!(await sleepAbortable(ctx, 100))) return false;
  await ctx.send(b([0x72, 0x04, 0x37, 0x53]), 4, preDelay, 800, { tracePreWrite: true });
  if (!(await sleepAbortable(ctx, 200))) return false;
  await ctx.send(b([0x72, 0x05, 0x11, 0x01, 0x77]), 5, preDelay, 800, { tracePreWrite: true });

  if (!gotVerifyReply) {
    ctx.emitStatus(
      'เขียนข้อมูลครบ 100% แล้ว ✓ (กล่องรีเซ็ตตัวเองหลังปิดงาน — ปิด-เปิดกุญแจใหม่)'
    );
  } else {
    ctx.emitStatus('ยืนยัน Checksum และปิดงานกล่อง Shindengen สำเร็จ ✓');
  }
  return true;
}
