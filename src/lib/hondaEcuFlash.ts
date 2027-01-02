/* =============================================================================
 * hondaEcuFlash.ts — Honda K-line ECU flasher (Seed-Key + Write Bootloader)
 * Byte-for-byte TypeScript port of honda-ecu-flash.js (Honda Flash Studio).
 * ========================================================================== */

import type { DtcFaultCode, LiveTelemetrySample } from '../types/remap';
import {
  resolveShindengenStartOffset,
  SHINDENGEN_KEY_MARKER_FALLBACK,
  SHINDENGEN_KEY_MARKER_PRIMARY,
  SHINDENGEN_RECOVERY_MARKER,
  SHINDENGEN_RH850_SIG,
  SHINDENGEN_RH850B_MARKER,
  SHINDENGEN_TAIL_SIG,
  SHINDENGEN_V850_SIG,
  shindengenAutoChecksum,
  shindengenConfigureWritePacket,
  shindengenFinalizeWrite,
  shindengenPreWrite,
  shindengenRecoveryKey,
  shindengenValidateChecksum,
  shindengenWriteKey,
  type ShindengenFlashContext,
} from './shindengenEcuFlash';

export interface KlineLinkAdapter {
  readonly isOpen: boolean;
  readonly rx: Uint8Array;
  write(u8: Uint8Array): Promise<void>;
  purge(): Promise<void>;
  setBreak(on: boolean): Promise<void>;
  clearRx(): void;
}

export interface FlashProgressEvent {
  phase: 'pre-write' | 'writing' | 'reading';
  countdown?: number;
  bytesSent?: number;
  totalBytes?: number;
  percentage?: number;
  speedKbs?: number;
  etaSeconds?: number;
  elapsedSeconds?: number;
  writtenBlocks?: number;
  skippedBlocks?: number;
  totalBlocks?: number;
  skipBlankBlocks?: boolean;
}

export interface BinSkipAnalysis {
  totalBlocks: number;
  blankBlocks: number;
  writeBlocks: number;
  blockSize: number;
  skippedKb: number;
  writeKb: number;
  savedPercent: number;
  supportsSkip: boolean;
}

export type KlineHeaderMode = 'auto' | '0x72' | '0x7E';
export type ActiveKlineHeader = '0x72' | '0x7E' | '0x7C';

export interface AttachInfoResult {
  success: boolean;
  ecmId: string;
  flashCount: number;
  isRecovery: boolean;
  isForcedFallback?: boolean;
  manufacturerHint?: 'KEIHIN' | 'SHINDENGEN';
  partCodeHint?: string;
  rawProbeText?: string;
  detectedSeriesLabel?: string;
  activeHeader?: ActiveKlineHeader;
}

export interface EcmDatabaseEntry {
  part_code: string;
  start_offset: string;
  checksum_offset: string;
  type: 'KEIHIN' | 'SHINDENGEN';
}

// ==========================================
// 1. ฐานข้อมูลรุ่นรถแยกตระกูลอัตโนมัติ (ECM ID)
// ==========================================
export const ECU_DATABASE: Record<
  string,
  { model: string; family: 'KEIHIN' | 'SHINDENGEN'; size: number }
> = {
  '004105': { model: 'Wave 110i (K03/KWW)', family: 'KEIHIN', size: 49152 },
  '004B02': { model: 'Wave 110i LED (K58)', family: 'KEIHIN', size: 65536 },
  '005401': { model: 'Wave 110i 2021+ (K1M)', family: 'KEIHIN', size: 65536 },
  '004201': { model: 'Dream Super Cub (KZV)', family: 'KEIHIN', size: 49152 },
  '004403': { model: 'MSX 125 / SF (K26)', family: 'KEIHIN', size: 65536 },
  '003E02': { model: 'PCX 150 (K36)', family: 'SHINDENGEN', size: 393216 },
  '004F01': { model: 'PCX 150 LED (K97)', family: 'SHINDENGEN', size: 393216 },
  '004501': { model: 'Wave 125i ปลาวาฬ (KYZ)', family: 'KEIHIN', size: 49152 },
  '004E02': { model: 'Wave 125i LED (K73)', family: 'KEIHIN', size: 65536 },
  '004302': { model: 'Click 125i (KZR/K60)', family: 'SHINDENGEN', size: 393216 },
  '004601': { model: 'Scoopy i (K16/K44)', family: 'KEIHIN', size: 49152 },
  '004701': { model: 'Zoomer-X eSP (K20J)', family: 'SHINDENGEN', size: 262144 },
};

export function normalizeKeihinChecksumOffset(checksumOffset: number, binSize: number): number {
  if (binSize === 524288 && (checksumOffset <= 0 || checksumOffset >= binSize)) {
    return 0x7fff8;
  }
  if (binSize === 262144 && (checksumOffset < 0 || checksumOffset >= binSize)) {
    return 0x3fff8;
  }
  if (binSize === 1048576 && (checksumOffset < 0 || checksumOffset >= binSize)) {
    return 0xffff8;
  }
  if (checksumOffset < 0 || checksumOffset >= binSize) {
    if (binSize === 32768) return 0x7fef;
    if (binSize === 49152) return 0x9fef;
    if (binSize === 57344) return 0xdfef;
    if (binSize === 131072) return 0xb000;
    return 0;
  }
  return checksumOffset;
}

export function keihinAutoChecksumBytes(raw: Uint8Array, checksumOffset = 0): Uint8Array {
  const bb = raw.slice();
  const n = bb.length;
  if (n <= 1) return bb;
  const off = normalizeKeihinChecksumOffset(checksumOffset, n);
  let s = 0;
  if (off !== 0) {
    for (let i = 0; i < off; i++) s = (s + bb[i]) & 0xff;
    for (let i = off + 1; i < n; i++) s = (s + bb[i]) & 0xff;
  } else {
    for (let i = 1; i < n; i++) s = (s + bb[i]) & 0xff;
  }
  bb[off] = (0x100 - s) & 0xff;
  return bb;
}

export function calcKlineChecksum(bytes: Uint8Array | number[]): number {
  const arr = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum = (sum + arr[i]) & 0xff;
  }
  return (0x100 - sum) & 0xff;
}

export function buildFrame(payload: Uint8Array | number[]): Uint8Array {
  const p = payload instanceof Uint8Array ? payload : Uint8Array.from(payload);
  const frame = new Uint8Array(p.length + 1);
  frame.set(p);
  frame[p.length] = calcKlineChecksum(p);
  return frame;
}

/**
 * Safe Honda ROM checksum fixer (replaces previous destructive 16-bit tail overwrite).
 * - SHINDENGEN: true 32-bit little-endian Sum32 == 0 checksum (preserves 5A 5A 5A 5A tail)
 * - KEIHIN: true 8-bit Sum8 == 0 checksum at the model's valid checksum offset
 */
export function fixBinChecksum(
  rawBuffer: Uint8Array | ArrayBuffer,
  family: 'KEIHIN' | 'SHINDENGEN',
  checksumOffset?: number
): Uint8Array {
  const src = rawBuffer instanceof Uint8Array ? rawBuffer : new Uint8Array(rawBuffer);
  if (src.length < 4) return src.slice();
  if (family === 'SHINDENGEN') {
    return shindengenAutoChecksum(src);
  }
  const n = src.length;
  const defaultOff =
    n === 32768
      ? 0x7fef
      : n === 49152
      ? 0x9fef
      : n === 57344
      ? 0xdfef
      : n === 131072
      ? 0xb000
      : n === 262144
      ? 0x3fff8
      : n === 524288
      ? 0x7fff8
      : n === 1048576
      ? 0xffff8
      : 0;
  const off = typeof checksumOffset === 'number' && Number.isFinite(checksumOffset)
    ? normalizeKeihinChecksumOffset(checksumOffset, n)
    : defaultOff;
  return keihinAutoChecksumBytes(src, off);
}

export const ECM_DATABASE: Record<string, EcmDatabaseEntry> = {
  // Wave 110i & K58 / K2J / K3F / K03
  'K58-T81': { part_code: '38770-K58-T81', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  'K58-TC1': { part_code: '38770-K58-TC1', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0105550D01': { part_code: '38770-K2J-TH1', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01047B0D01': { part_code: '38770-K3F-T01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0101610D01': { part_code: '38770-K03-T61', start_offset: '4000', checksum_offset: '9FEF', type: 'KEIHIN' },
  '0101880D01': { part_code: '38770-K03-H01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0103FA0D01': { part_code: '38770-K1M-T01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01040F0D01': { part_code: '38770-K2J-T01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0100990D01': { part_code: '38770-KVL-N01', start_offset: '0', checksum_offset: '7FEF', type: 'KEIHIN' },

  // Giorno / Lead / Click / PCX / ADV / Zoomer (Shindengen)
  '01052A0D01': { part_code: 'K3MF-T01 Gionro 125', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104780D01': { part_code: 'K2TA-T02_LEAD125_4V', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01030A0D01': { part_code: 'K60S-T71_Click125', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103070D01': { part_code: 'K59K-T11_Click150', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0101990D01': { part_code: 'K36F-T01_PCX150', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01037C0D01': { part_code: 'K0WF-T01_ADV150', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103D00D01': { part_code: 'K1ZF-T01_PCX160', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103CF0D01': { part_code: 'K1ZF-T11_PCX160', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0101FF0D01': { part_code: 'K20J-T21_Zoomer-X', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102180D01': { part_code: 'K36S-T31_PCX150', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0101D00D01': { part_code: 'K60F-T01_Click125', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102990D01': { part_code: 'K97F-T01_PCX150', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103960D01': { part_code: 'K12M-J61_LEAD125_2V', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105050D01': { part_code: 'K1ZP-T51 PCX 160', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105040D01': { part_code: 'K1ZP-T71 PCX 160 abs', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01046D0D01': { part_code: 'K2SF-T01 Click 160', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01048E0D01': { part_code: 'K0WM-TA1', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01048D0D01': { part_code: 'K0WL-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104F20D01': { part_code: 'K2F_T91 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104080F01': { part_code: '30400-K2F-T01 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104130F01': { part_code: '30400-K2F-N11 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104140D01': { part_code: '30400-K2F-T21 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104F30D01': { part_code: '30400-K2F-T81 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104F50D01': { part_code: '30400-K2F-TB1 Scoopy', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0106900D11': { part_code: '30400-K2TK-T51 Lead 125 ABS', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },

  // Keihin Models (Wave 110i, 125i, CBR, Dream, Super Cub, MSX)
  '01034C0D11': { part_code: '38770-K58M-TC1', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01034C0D01': { part_code: '38770-K58-TC2', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102580D01': { part_code: '38770-K73-T32', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01033E0D01': { part_code: '38770-K73-T61', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01034F1801': { part_code: '38770-K73-TC2', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102B50D01': { part_code: '38770-K76-T62', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102A00D01': { part_code: '38770-K94-T02', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0100C50D02': { part_code: '38770-KPP-T03', start_offset: '0', checksum_offset: 'DFEF', type: 'KEIHIN' },
  '0101BA0D01': { part_code: '38770-KZV-A61', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01010E0D01': { part_code: '38770-KYZ-T03', start_offset: '4000', checksum_offset: '9FEF', type: 'KEIHIN' },
  '0100B20D01': { part_code: '38770-KWW-601', start_offset: '0', checksum_offset: '7FEF', type: 'KEIHIN' },
  '0100CE0D01': { part_code: '38770-KWW-642', start_offset: '4000', checksum_offset: '9FEF', type: 'KEIHIN' },
  '0100CE0D02': { part_code: '38770-KWW-643', start_offset: '4000', checksum_offset: '9FEF', type: 'KEIHIN' },
  '0100CE0D03': { part_code: '38770-KWW-645', start_offset: '4000', checksum_offset: '9FEF', type: 'KEIHIN' },
  '0102350D01': { part_code: '38770-KWW-B21', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102350D02': { part_code: '38770-KWW-B22', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102350D03': { part_code: '38770-KWW-B23', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0103750D01': { part_code: '38770-K2P-T01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0103750D02': { part_code: '38770-K2P-T02', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0105310D01': { part_code: '38770-K2P-T11', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0105310D02': { part_code: '38770-K2P-T12', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01016A0D01': { part_code: '38770-KYZ-901', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01016A0D02': { part_code: '38770-KYZ-902', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102140D01': { part_code: '38770-KYZ-T01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102140D02': { part_code: '38770-KYZ-T02', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01035D0D01': { part_code: '38770-K73-TA1', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01035D0D02': { part_code: '38770-K73-TA2', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01038E0D01': { part_code: '38770-K73-TE1', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0101E20D01': { part_code: '38770-KZR-601', start_offset: '0', checksum_offset: 'DFEF', type: 'KEIHIN' },
  '01020E0D01': { part_code: '30400-K60-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01020E0D02': { part_code: '30400-K60-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102710D01': { part_code: '30400-K60-T61', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0101820D01': { part_code: '30400-K35-V01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0101820D02': { part_code: '30400-K35-V02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102210D01': { part_code: '30400-K36-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102430D01': { part_code: '30400-K36-H81', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01041B0D01': { part_code: '30400-K1Z-J11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01041C0D01': { part_code: '30400-K1Z-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01041C0D02': { part_code: '30400-K1Z-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01045E0D01': { part_code: '30400-K2S-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01045E0D02': { part_code: '30400-K2S-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01051F0D01': { part_code: '30400-K2S-T11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01051F0D02': { part_code: '30400-K2S-T12', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01054C0D01': { part_code: '30400-K2S-T21', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01047A0D01': { part_code: '30400-K3M-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01047A0D02': { part_code: '30400-K3M-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105290D01': { part_code: '30400-K3M-T11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105290D02': { part_code: '30400-K3M-T12', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104770D01': { part_code: '30400-K2T-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0104770D02': { part_code: '30400-K2T-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105210D01': { part_code: '30400-K2T-T11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105210D02': { part_code: '30400-K2T-T12', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105440D01': { part_code: '30400-K2T-T21', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103210D01': { part_code: '30400-K59-A71', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103210D02': { part_code: '30400-K59-A72', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103E50D01': { part_code: '30400-K59-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103E50D02': { part_code: '30400-K59-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01046A0D01': { part_code: '30400-K59-T11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01046A0D02': { part_code: '30400-K59-T12', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0105150D01': { part_code: '30400-K59-T21', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103320D01': { part_code: '30400-K59-T61', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103320D02': { part_code: '30400-K59-T62', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103FD0D01': { part_code: '30400-K0S-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103FD0D02': { part_code: '30400-K0S-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01030B0D01': { part_code: '30400-K97-T01', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '01030B0D02': { part_code: '30400-K97-T02', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0103F50D01': { part_code: '30400-K97-T11', start_offset: 'auto', checksum_offset: 'auto', type: 'SHINDENGEN' },
  '0102CD0D01': { part_code: '38770-K26-901', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '0102CD0D02': { part_code: '38770-K26-B01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
  '01035A0D01': { part_code: '38770-K26-G01', start_offset: '8000', checksum_offset: '0', type: 'KEIHIN' },
};

function normalizeHondaCalibrationCode(raw: string): string {
  return raw
    .replace(/[^0-9A-Za-z]/g, '')
    .toUpperCase()
    .replace(/^(?:38770|30400)/, '')
    .replace(/^K3MF/, 'K3M')
    .replace(/^K2TA/, 'K2T')
    .replace(/^K60S/, 'K60')
    .replace(/^K60F/, 'K60')
    .replace(/^K59K/, 'K59')
    .replace(/^K36F/, 'K36')
    .replace(/^K36S/, 'K36')
    .replace(/^K1ZF/, 'K1Z')
    .replace(/^K1ZP/, 'K1Z')
    .replace(/^K97F/, 'K97')
    .replace(/^K12M/, 'K12')
    .replace(/^K2SF/, 'K2S')
    .replace(/^K0WF/, 'K0W')
    .replace(/^K20J/, 'K20')
    .replace(/^K58M/, 'K58');
}

export function lookupEcmDatabase(ecmId: string): EcmDatabaseEntry | undefined {
  if (!ecmId) return undefined;
  const directKey = ecmId.trim().toUpperCase();
  if (ECM_DATABASE[directKey]) return ECM_DATABASE[directKey];
  const clean = ecmId.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (clean.length < 8) return undefined;
  if (ECM_DATABASE[clean]) return ECM_DATABASE[clean];
  if (clean.length >= 10) {
    const hwPrefix = clean.slice(0, 8);
    for (const [k, v] of Object.entries(ECM_DATABASE)) {
      if (k.slice(0, 8) === hwPrefix) return v;
    }
  }
  return undefined;
}

export function lookupEcmByPartCode(partCode: string): { ecmId: string; entry: EcmDatabaseEntry } | undefined {
  if (!partCode) return undefined;
  const clean = partCode.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (clean.length < 4) return undefined;
  const normInput = normalizeHondaCalibrationCode(partCode);

  for (const [ecmId, entry] of Object.entries(ECM_DATABASE)) {
    const entryClean = entry.part_code.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    if (entryClean === clean || entryClean.includes(clean) || clean.includes(entryClean)) {
      return { ecmId, entry };
    }
  }

  if (normInput.length >= 5) {
    for (const [ecmId, entry] of Object.entries(ECM_DATABASE)) {
      const entryToken = entry.part_code.split(/[\s_]/)[0] || entry.part_code;
      const entryNorm = normalizeHondaCalibrationCode(entryToken);
      if (entryNorm.length >= 5 && (entryNorm === normInput || entryNorm.includes(normInput) || normInput.includes(entryNorm))) {
        return { ecmId, entry };
      }
    }
  }
  return undefined;
}

const HONDA_SERIES_LABELS: Record<string, string> = {
  KWB: 'Wave 110i รุ่นแรก (KWB)',
  KWW: 'Wave 110i (KWW)',
  K58: 'Wave 110i / LED (K58)',
  K58M: 'Wave 110i LED (K58M)',
  K1M: 'Wave 110i ใหม่ (K1M)',
  K03: 'Wave 110i / Dream (K03)',
  K2J: 'Wave 110i (K2J)',
  K3F: 'Wave 110i (K3F)',
  KVL: 'Wave 125i บังลม (KVL)',
  KYZ: 'Wave 125i ปลาวาฬ (KYZ)',
  KZV: 'Wave 125i (KZV)',
  K73: 'Wave 125i LED (K73)',
  K2P: 'Wave 125i ใหม่ (K2P)',
  K76: 'Super Cub 110 / Wave (K76)',
  K26: 'MSX 125 (K26)',
  K12: 'Lead 125 2V (K12)',
  K2T: 'Lead 125 4V eSP+ (K2T)',
  K3M: 'Giorno+ 125 eSP+ (K3M)',
  KZR: 'Click 125i ไฟเดี่ยว (KZR)',
  K60: 'Click 125i LED (K60)',
  K59: 'Click 125i/150i LED (K59)',
  K0S: 'Click 150i SmartKey (K0S)',
  K2S: 'Click 160 eSP+ (K2S)',
  K2F: 'Scoopy i (K2F)',
  K0W: 'ADV 150/160 (K0W)',
  K20: 'Zoomer-X (K20)',
  K35: 'PCX 150 LED (K35)',
  K36: 'PCX 150 LED (K36)',
  K97: 'PCX 150 SmartKey (K97)',
  K1Z: 'PCX 160 eSP+ (K1Z)',
};

export function normalizeHondaSeriesFamily(seriesCode?: string | null): string {
  if (!seriesCode) return '';
  const norm = normalizeHondaCalibrationCode(seriesCode);
  const m = norm.match(
    /^(KWB|KWW|K58|K1M|K03|K2J|K3F|KVL|KYZ|KZV|K73|K2P|K76|K26|K12|K2T|K3M|KZR|K60|K59|K0S|K2S|K2F|K0W|K20|K35|K36|K97|K1Z|K44|K81|K93|K29|K96)/
  );
  if (m) return m[1];
  return norm.slice(0, 3);
}

const SCOOTER_SERIES_FAMILIES = new Set([
  'K12',
  'K2T',
  'K3M',
  'KZR',
  'K60',
  'K59',
  'K0S',
  'K2S',
  'K2F',
  'K0W',
  'K20',
  'K35',
  'K36',
  'K97',
  'K1Z',
  'K44',
  'K81',
  'K93',
  'K29',
  'K96',
]);

export function extractHondaPartToken(text: string): {
  partCodeHint?: string;
  seriesCode?: string;
  seriesLabel?: string;
} {
  const upper = text.toUpperCase();
  const fullMatch = upper.match(
    /(?:38770|30400)[- ]?(K[0-9A-Z]{2,3})(?:[- ]?([0-9A-Z]{3}))?/
  );
  if (fullMatch) {
    const prefix = fullMatch[0].startsWith('30400') ? '30400' : '38770';
    const seriesCode = fullMatch[1];
    const sub = fullMatch[2];
    const fam = normalizeHondaSeriesFamily(seriesCode);
    const formatted = sub ? `${prefix}-${seriesCode}-${sub}` : `${prefix}-${seriesCode}`;
    return {
      partCodeHint: formatted,
      seriesCode,
      seriesLabel: HONDA_SERIES_LABELS[seriesCode] || HONDA_SERIES_LABELS[fam] || `Honda ${seriesCode}`,
    };
  }

  const seriesMatch = upper.match(
    /(KWB|KWW|K58M|K58|K1M|K03|K2J|K3F|KVL|KYZ|KZV|K73|K2P|K76|K26|K12M|K12|K2TA|K2T|K3MF|K3M|KZR|K60S|K60F|K60|K59K|K59|K0S|K2SF|K2S|K2F|K0WF|K0WM|K0WL|K0W|K20J|K20|K35|K36F|K36S|K36|K97F|K97|K1ZF|K1ZP|K1Z|K44|K81|K93|K29|K96)(?:[- _]?([0-9A-Z]{3}))?/
  );
  if (seriesMatch) {
    const seriesCode = seriesMatch[1];
    const sub = seriesMatch[2];
    const fam = normalizeHondaSeriesFamily(seriesCode);
    return {
      partCodeHint: sub ? `${seriesCode}-${sub}` : seriesCode,
      seriesCode,
      seriesLabel: HONDA_SERIES_LABELS[seriesCode] || HONDA_SERIES_LABELS[fam] || `Honda ${seriesCode}`,
    };
  }

  return {};
}

export interface EcuDetectResult {
  ecuType: number;
  startOffset: string;
}

export interface AutoOffsetsResult {
  startOffset: string;
  checksumOffset: string;
}

export interface ChecksumValidationResult {
  valid: boolean;
  ecuType: number;
  isShindengen: boolean;
  checksumOffsetHex: string;
  currentHex: string;
  expectedHex: string;
  message: string;
}

export interface ReadRomResult {
  ok: boolean;
  bytes: Uint8Array | null;
  validation?: ChecksumValidationResult;
  message: string;
}

export interface FlashEventsMap {
  status: string;
  progress: FlashProgressEvent;
  error: string;
  complete: boolean;
  debug: string;
  header: ActiveKlineHeader;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const b = (arr: number[]) => Uint8Array.from(arr);

function toHexLine(buf: Uint8Array, maxBytes = 32): string {
  const slice = buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf;
  const hex = Array.from(slice)
    .map((v) => v.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
  return buf.length > maxBytes ? `${hex} ... (+${buf.length - maxBytes}B)` : hex;
}

function u8eq(a: Uint8Array, c: Uint8Array): boolean {
  if (a.length !== c.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== c[i]) return false;
  return true;
}

export class HondaEcuFlasher {
  private L: KlineLinkAdapter;
  private _isFlashing = false;
  private _abort = false;
  private _debugMode = false;
  public ecmId = '';
  public flashCount = 0;
  public ecuType = 0;
  private _keepAlive: Uint8Array = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
  private _keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private _hadError = false;
  private _liveTableMode: '11_20' | '11_16' | '17_22' | null = null;
  private _headerMode: KlineHeaderMode = 'auto';
  private _activeHeader: ActiveKlineHeader = '0x72';
  private _lastInitResponded = false;
  private _lastAttachInfo: AttachInfoResult | null = null;
  public manufacturerHint: 'KEIHIN' | 'SHINDENGEN' | null = null;
  private _listeners: {
    [K in keyof FlashEventsMap]?: Array<(val: FlashEventsMap[K]) => void>;
  } = {};

  constructor(link: KlineLinkAdapter) {
    if (!link) throw new Error('HondaEcuFlasher needs a link adapter');
    this.L = link;
    this._keepAlive = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
  }

  // ==========================================
  // 2. คำนวณ Checksum ของเฟรม K-Line และไฟล์ .BIN
  // ==========================================
  calcKlineChecksum(bytes: Uint8Array | number[]): number {
    return calcKlineChecksum(bytes);
  }

  buildFrame(payload: Uint8Array | number[]): Uint8Array {
    return buildFrame(payload);
  }

  fixBinChecksum(
    rawBuffer: Uint8Array | ArrayBuffer,
    family: 'KEIHIN' | 'SHINDENGEN',
    checksumOffset?: number
  ): Uint8Array {
    return fixBinChecksum(rawBuffer, family, checksumOffset);
  }

  toHex(uint8Array: Uint8Array): string {
    return toHexLine(uint8Array, uint8Array.length);
  }

  // ==========================================
  // 3. ส่งคำสั่ง + ตัดสัญญาณสะท้อน (Echo) บนสาย K-Line
  // ==========================================
  async sendAndReceive(
    payload: Uint8Array | number[],
    expectedRespLen = 0,
    timeoutMs = 1000,
    onDebug?: (msg: string) => void
  ): Promise<Uint8Array> {
    const frame = this.buildFrame(payload);
    if (!this.L.isOpen) return new Uint8Array(0);

    // Send frame ONCE via _send (which handles purge, echo stripping & Honda checksum validation)
    if (expectedRespLen <= 0) {
      await this._purge();
      this.L.clearRx();
      await this._writeDrain(frame);
      if (onDebug) {
        onDebug(`TX >> ${this.toHex(frame)}`);
      }
      return new Uint8Array(0);
    }

    const resp = await this._send(frame, frame.length, 0, timeoutMs);
    const res = resp || new Uint8Array(0);
    if (onDebug) {
      onDebug(`TX >> ${this.toHex(frame)} | RX << ${this.toHex(res)}`);
    }
    return res;
  }

  // ==========================================
  // 4. ระบบเลี้ยงกล่อง (Keep-Alive) ที่ปลอดภัย (แก้บั๊ก 7E ชนกัน)
  // ==========================================
  startKeepAlive(onDebug?: (msg: string) => void): void {
    this.stopKeepAlive();
    this.keepAliveTimer = setInterval(async () => {
      if (this._isFlashing) return; // ห้ามส่งแทรกเด็ดขาดขณะกำลังอัดไฟล์!
      try {
        // ใช้คำสั่งเลี้ยงโหมดวินิจฉัย 72 05 00 F0 99 (ห้ามใช้ 7E 06 01 เด็ดขาด)
        const frame = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
        await this._send(frame, 5, 0, 500);
        if (onDebug) {
          onDebug(`TX KeepAlive >> 72 05 00 F0 99`);
        }
      } catch {
        // ข้ามหากติดจังหวะสื่อสาร
      }
    }, 1500);
  }

  stopKeepAlive(): void {
    if (this._keepAliveTimer) {
      clearInterval(this._keepAliveTimer);
      this._keepAliveTimer = null;
    }
  }

  // Property alias for timer
  get keepAliveTimer(): ReturnType<typeof setInterval> | null {
    return this._keepAliveTimer;
  }

  set keepAliveTimer(val: ReturnType<typeof setInterval> | null) {
    this._keepAliveTimer = val;
  }

  // ==========================================
  // 5. ปลุกกล่องและอ่านรหัส (Fast Init + Auto Detect)
  // ==========================================
  async initAndDetect(onDebug?: (msg: string) => void): Promise<{
    model: string;
    family: 'KEIHIN' | 'SHINDENGEN';
    size: number;
    ecmId: string;
  }> {
    const L = this.L;
    // Fast Init: ดึง Low 70ms -> High 120ms
    try {
      await this._setBreak(true);
      await this._delay(70);
      await this._setBreak(false);
      await this._delay(120);
    } catch {
      // Ignore break error on unsupported devices
    }
    await this._purge();
    L.clearRx();

    // Wake Up
    const wakeResp = await this._send(b([0xfe, 0x04, 0x72, 0x8c]), 4, 0, 1000);
    if (!wakeResp || (wakeResp[0] !== 0x0e && wakeResp[0] !== 0x02 && wakeResp[0] !== 0x72)) {
      if (onDebug) {
        onDebug('Wake up probe response: ' + (wakeResp ? toHexLine(wakeResp) : 'no response'));
      }
    }

    // Start Diagnostic
    await this._send(b([0x72, 0x05, 0x00, 0xf0, 0x99]), 5, 0, 1000);

    // อ่านรหัส ECM ID
    const idResp = await this._send(b([0x72, 0x07, 0x72, 0x00, 0x00, 0x05, 0x10]), 7, 0, 1000);
    let midKey = '';
    if (idResp && idResp.length >= 8) {
      midKey = toHexLine(idResp.subarray(5, 8)).replace(/\s/g, '');
    } else if (idResp && idResp.length >= 4) {
      midKey = toHexLine(idResp.subarray(1, 4)).replace(/\s/g, '');
    }

    const info = (ECU_DATABASE as Record<string, { model: string; family: 'KEIHIN' | 'SHINDENGEN'; size: number }>)[midKey] || {
      model: 'ไม่ทราบรุ่น (Honda PGM-FI)',
      family: 'KEIHIN' as const,
      size: 49152,
    };

    if (midKey) {
      this.ecmId = midKey;
    }
    this.startKeepAlive(onDebug); // เริ่มเลี้ยงกล่องรอผู้ใช้งานกดปุ่มอัด
    return { ...info, ecmId: this.ecmId || midKey };
  }

  // ==========================================
  // 6. ฟังก์ชันหลักสำหรับอัดไฟล์ลงกล่อง (Keihin & Shindengen)
  // ==========================================
  async flashEcu(
    binArrayBuffer: ArrayBuffer | Uint8Array,
    options: {
      family?: 'KEIHIN' | 'SHINDENGEN';
      isRecovery?: boolean;
      onProgress?: (progress: FlashProgressEvent) => void;
      onDebug?: (msg: string) => void;
    } = {}
  ): Promise<boolean> {
    const isRecovery = Boolean(options.isRecovery);
    const binBytes =
      binArrayBuffer instanceof Uint8Array
        ? binArrayBuffer
        : new Uint8Array(binArrayBuffer);
    // หยุดสัญญาณเลี้ยงกล่องทันทีก่อนเริ่มอัด (ให้ startFlash เป็นคนจัดการ _isFlashing และ Checksum)
    this.stopKeepAlive();
    if (options.onDebug) {
      this.on('debug', options.onDebug);
    }
    if (options.onProgress) {
      this.on('progress', options.onProgress);
    }
    return await this.startFlash(binBytes, {
      forceRecovery: isRecovery,
      fixChecksum: true,
      debug: Boolean(options.onDebug),
    });
  }

  get isFlashing(): boolean {
    return this._isFlashing;
  }

  getHeaderMode(): KlineHeaderMode {
    return this._headerMode;
  }

  getActiveHeader(): ActiveKlineHeader {
    return this._activeHeader;
  }

  setHeaderMode(mode: KlineHeaderMode): void {
    this._headerMode = mode;
    if (mode === '0x72' || mode === '0x7E') {
      this._setActiveHeader(mode);
    }
  }

  private _setActiveHeader(header: ActiveKlineHeader): void {
    if (this._activeHeader !== header) {
      this._activeHeader = header;
      this._emit('header', header);
    }
  }

  setPreferredManufacturer(mfg?: 'KEIHIN' | 'SHINDENGEN' | null): void {
    if (mfg && this.manufacturerHint !== mfg) {
      this.manufacturerHint = mfg;
      this._liveTableMode = null;
    }
  }

  setDebug(on: boolean): void {
    this._debugMode = on;
  }

  on<K extends keyof FlashEventsMap>(
    ev: K,
    fn: (val: FlashEventsMap[K]) => void
  ): this {
    const list = (this._listeners[ev] ??= []) as Array<
      (val: FlashEventsMap[K]) => void
    >;
    list.push(fn);
    return this;
  }

  private _emit<K extends keyof FlashEventsMap>(ev: K, v: FlashEventsMap[K]): void {
    if (ev === 'error') this._hadError = true;
    const list = this._listeners[ev] as
      | Array<(val: FlashEventsMap[K]) => void>
      | undefined;
    (list || []).forEach((fn) => {
      try {
        fn(v);
      } catch {
        // ignore listener errors
      }
    });
  }

  private _delay(ms: number): Promise<void> {
    return sleep(ms);
  }

  // ---- plumbing over the injected link ----
  private async _writeDrain(buf: Uint8Array): Promise<void> {
    if (!this.L.isOpen) throw new Error('Port closed');
    await this.L.write(buf);
  }

  private async _purge(): Promise<void> {
    await this.L.purge();
  }

  private async _setBreak(on: boolean): Promise<void> {
    await this.L.setBreak(on);
  }

  private async _doInit(forceFullInit = false): Promise<boolean> {
    const L = this.L;
    this._lastInitResponded = false;
    if (!L.isOpen) return false;
    try {
      if (!forceFullInit && this._headerMode === 'auto' && this._activeHeader === '0x7E') {
        const quick7E = await this._send(b([126, 6, 1, 1, 0, 122]), 6, 0, 240);
        if (quick7E && quick7E.length >= 4) {
          this._setActiveHeader('0x7E');
          this._lastInitResponded = true;
          return true;
        }
      }
      if (!forceFullInit && this._headerMode === 'auto' && this._activeHeader === '0x7C') {
        const quick7C = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 240);
        if (quick7C && quick7C.length >= 4) {
          this._setActiveHeader('0x7C');
          this._lastInitResponded = true;
          return true;
        }
      }

      try {
        await this._setBreak(true);
        await this._delay(75);
        await this._setBreak(false);
      } catch {
        // Continue even if adapter doesn't support hardware break
      }
      await this._purge();
      await this._delay(130);

      // Explicit 0x7E mode
      if (this._headerMode === '0x7E') {
        const r7E = await this._send(b([126, 6, 1, 1, 0, 122]), 0, 0, 320);
        if (r7E && r7E.length >= 4) {
          this._setActiveHeader('0x7E');
          this._lastInitResponded = true;
          return true;
        }
        await this._delay(60);
        const r7E2 = await this._send(b([126, 6, 1, 1, 0, 122]), 0, 0, 320);
        if (r7E2 && r7E2.length >= 4) {
          this._setActiveHeader('0x7E');
          this._lastInitResponded = true;
          return true;
        }
        return L.isOpen;
      }

      // Standard Honda 0x72 wakeup (FE 04 72 8C -> 72 05 00 F0 99)
      L.clearRx();
      await this._writeDrain(b([254, 4, 114, 140]));
      await this._delay(135);
      L.clearRx();
      await this._writeDrain(b([114, 5, 0, 240, 153]));

      const t0 = Date.now();
      let lastLen = 0;
      let lastGrowthAt = t0;
      while (Date.now() - t0 < 450) {
        const rawRx = L.rx;
        let offset = 0;
        while (offset < rawRx.length && (rawRx[offset] === 0x00 || rawRx[offset] === 0xff)) {
          offset++;
        }
        const rx = offset > 0 ? rawRx.subarray(offset) : rawRx;
        const len = rx.length;
        const hasEcho =
          len >= 5 &&
          rx[0] === 114 &&
          rx[1] === 5 &&
          rx[2] === 0 &&
          rx[3] === 240;
        if ((hasEcho && len >= 9) || (!hasEcho && len >= 4 && rx[0] === 0x02)) {
          this._setActiveHeader('0x72');
          this._lastInitResponded = true;
          return true;
        }
        if (rawRx.length !== lastLen) {
          lastLen = rawRx.length;
          lastGrowthAt = Date.now();
        } else if (len >= 7 && Date.now() - lastGrowthAt >= 20) {
          this._setActiveHeader('0x72');
          this._lastInitResponded = true;
          return true;
        }
        await this._delay(3);
      }

      if (this._headerMode === '0x72') {
        return L.isOpen;
      }

      // Auto fallback: check if ECU responds on Keihin 0x7E or Shindengen 0x7C bootloader Keep-Alive
      const kaReply = await this._send(b([126, 6, 1, 1, 0, 122]), 6, 0, 280);
      if (kaReply && kaReply.length >= 4 && kaReply[3] !== 15) {
        this._setActiveHeader('0x7E');
        this._lastInitResponded = true;
        return true;
      }
      const shinKaReply = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 280);
      if (shinKaReply && shinKaReply.length >= 4 && shinKaReply[3] !== 15) {
        this._setActiveHeader('0x7C');
        this._lastInitResponded = true;
        return true;
      }

      // Forced-connected guarantee: keep open OTG link marked connected even if ECU has not answered yet
      return L.isOpen;
    } catch {
      return L.isOpen;
    }
  }

  private async _send(
    cmd: Uint8Array | number[],
    echoLen = 0,
    preDelay = 0,
    timeoutMs = 0,
    options?: { allowPartialOnIdle?: boolean; fastClearRx?: boolean; tracePreWrite?: boolean }
  ): Promise<Uint8Array | null> {
    const L = this.L;
    if (!L.isOpen) return null;
    const cmdBuf = cmd instanceof Uint8Array ? cmd : Uint8Array.from(cmd);
    if (echoLen <= 0) echoLen = cmdBuf.length;
    const timeout = timeoutMs > 0 ? timeoutMs : Math.max(240, 140 + echoLen * 4);
    const allowPartialOnIdle = Boolean(options?.allowPartialOnIdle);
    const fastClearRx = Boolean(options?.fastClearRx);
    const shouldTrace = this._debugMode || Boolean(options?.tracePreWrite);

    if (fastClearRx) {
      L.clearRx();
    } else {
      await this._purge();
      if (L.rx.length > 0) {
        await this._delay(2);
        L.clearRx();
      }
    }

    const txSlice =
      cmdBuf.length > 200 && echoLen > 0 && echoLen < cmdBuf.length
        ? cmdBuf.subarray(0, echoLen)
        : cmdBuf;
    try {
      if (shouldTrace) {
        this._emit('debug', `TX >> ${toHexLine(txSlice)}`);
      }
      await this._writeDrain(txSlice);
    } catch {
      return null;
    }
    if (preDelay > 0) await this._delay(preDelay);
    const start = Date.now();
    let searchOffset = 0;
    let frameBase = 0;
    let replyStart = -1;
    let replyLen = 0;
    let lastRxLen = 0;
    let lastRxAt = start;

    const doneCleanup = async () => {
      if (fastClearRx) L.clearRx();
      else await this._purge();
    };

    while (true) {
      const now = Date.now();
      const rx = L.rx;
      const total = rx.length;

      if (total !== lastRxLen) {
        lastRxLen = total;
        lastRxAt = now;
      }

      // Detect start of ECU reply (trim leading 0x00/0xFF break framing noise from searchOffset)
      if (replyStart < 0) {
        frameBase = searchOffset;
        if (cmdBuf[0] !== 0x00 && cmdBuf[0] !== 0xff) {
          while (frameBase < total && (rx[frameBase] === 0x00 || rx[frameBase] === 0xff)) {
            frameBase++;
          }
        }
        const avail = total - frameBase;
        if (avail >= 2 && rx[frameBase] === 0x02 && cmdBuf[0] !== 0x02) {
          replyStart = frameBase;
        } else if (avail >= 2) {
          const cmpLen = Math.min(avail, echoLen, 6);
          let matchesTxEcho = cmpLen > 0;
          for (let i = 0; i < cmpLen; i++) {
            if (rx[frameBase + i] !== txSlice[i]) {
              matchesTxEcho = false;
              break;
            }
          }
          if (!matchesTxEcho) {
            // If stray bus-noise byte(s) precede the actual TX echo, resync onto TX echo instead of misreading rx[frameBase+1] as length
            let shiftedToEcho = -1;
            const probeSigLen = Math.min(txSlice.length, 3);
            if (probeSigLen >= 2 && avail >= probeSigLen + 1) {
              const maxShift = Math.min(4, total - frameBase - probeSigLen);
              for (let k = 1; k <= maxShift; k++) {
                let sigMatch = true;
                for (let j = 0; j < probeSigLen; j++) {
                  if (rx[frameBase + k + j] !== txSlice[j]) {
                    sigMatch = false;
                    break;
                  }
                }
                if (sigMatch) {
                  shiftedToEcho = frameBase + k;
                  break;
                }
              }
            }
            if (shiftedToEcho > frameBase) {
              searchOffset = shiftedToEcho;
              continue;
            }
            // Adapter stripped TX echo -> ECU reply begins at frameBase
            replyStart = frameBase;
          } else if (avail >= echoLen) {
            // ตัดไบต์ Echo บนสาย K-Line ออกก่อนอ่านคำตอบจริงจาก ECU เสมอ
            replyStart = frameBase + echoLen;
            while (
              replyStart < total &&
              (rx[replyStart] === 0x00 || rx[replyStart] === 0xff)
            ) {
              replyStart++;
            }
          } else if (
            cmdBuf[0] !== 0x72 &&
            cmdBuf[0] !== 0xfe &&
            avail >= 4 &&
            avail === rx[frameBase + 1] &&
            now - lastRxAt >= 20
          ) {
            // Non-echo adapter replied to a bootloader command (0x7E/0x7D/0x7C/0x7B) with same header byte
            replyStart = frameBase;
          } else if (
            allowPartialOnIdle &&
            avail >= 7 &&
            cmdBuf[0] !== 0x02 &&
            rx[frameBase] !== cmdBuf[0] &&
            now - lastRxAt >= 10
          ) {
            const partial = rx.subarray(frameBase).slice();
            await doneCleanup();
            return partial;
          }
        }
      }

      if (replyStart >= 0 && total >= replyStart + 2 && replyLen === 0) {
        const candidateLen = rx[replyStart + 1];
        const maxSaneLen = !allowPartialOnIdle && echoLen < 16 && cmdBuf[0] !== 0x82 ? 64 : 200;
        if (candidateLen >= 3 && candidateLen <= maxSaneLen) {
          replyLen = candidateLen;
        } else if (!allowPartialOnIdle) {
          // Resync forward past stray length/framing byte instead of aborting prematurely
          searchOffset = replyStart + 1;
          replyStart = -1;
          replyLen = 0;
          continue;
        } else {
          await this._purge();
          return null;
        }
      }

      // Return immediately once full checksummed frame arrives
      if (replyStart >= 0 && replyLen > 0 && total - replyStart >= replyLen) {
        const reply = rx.subarray(replyStart, replyStart + replyLen).slice();
        if (this._validateChecksum(reply, replyLen)) {
          if (shouldTrace) {
            this._emit('debug', `RX << ${toHexLine(reply)}`);
          }
          await doneCleanup();
          return reply;
        }
        if (allowPartialOnIdle) {
          if (shouldTrace) {
            this._emit('debug', `RX~ << ${toHexLine(reply)}`);
          }
          await doneCleanup();
          return reply;
        }
        if (shouldTrace) {
          this._emit('debug', `RX! bad-cs << ${toHexLine(reply)}`);
        }
        // Slide past misaligned/glitched byte and continue waiting/resyncing within timeout
        searchOffset = replyStart + 1;
        replyStart = -1;
        replyLen = 0;
        continue;
      }

      // In live telemetry mode, return ECU response immediately on 10ms inter-frame idle
      if (
        allowPartialOnIdle &&
        replyStart >= 0 &&
        total - replyStart >= 7 &&
        now - lastRxAt >= 10
      ) {
        const partial = rx.subarray(replyStart).slice();
        if (this._debugMode) {
          this._emit('debug', `RXp << ${toHexLine(partial)}`);
        }
        await doneCleanup();
        return partial;
      }

      if (now - start >= timeout) {
        if (allowPartialOnIdle && replyStart >= 0 && total - replyStart >= 7) {
          const partial = rx.subarray(replyStart).slice();
          if (this._debugMode) {
            this._emit('debug', `RXt << ${toHexLine(partial)}`);
          }
          await doneCleanup();
          return partial;
        }
        if (shouldTrace) {
          const sampleHex = total > 0 ? ` raw=${toHexLine(rx.subarray(0, 24))}` : '';
          this._emit('debug', `RX timeout (${timeout}ms, rx=${total}B${sampleHex})`);
        }
        await this._purge();
        return null;
      }

      await this._delay(1);
    }
  }

  private _validateChecksum(buf: Uint8Array, len: number): boolean {
    let s = 0;
    for (let i = 0; i < len; i++) s += buf[i];
    return (s & 255) === 0;
  }

  private _csHonda(buf: Uint8Array, len: number, start = 0): number {
    let s = 0;
    for (let i = start; i < start + len && i < buf.length; i++) s += buf[i];
    return ((s ^ 255) + 1) & 255;
  }

  private _cs8(buf: Uint8Array, len: number, start = 0): number {
    let s = 0;
    for (let i = start; i < start + len && i < buf.length; i++) s += buf[i];
    return (255 - (((s - 1) >> 8) & 255)) & 255;
  }

  // ---- checksum writers (applied to the BIN before flashing) ----
  private _keihinAutoChecksum(bin: Uint8Array, off: number): Uint8Array {
    return keihinAutoChecksumBytes(bin, off);
  }

  private _shindengenAutoChecksum(bin: Uint8Array, ecuType?: number): Uint8Array {
    return shindengenAutoChecksum(bin, ecuType);
  }

  // ---- SEED-KEY (key is derived from the BIN itself, keyed by the ECU seed) ----
  private _shindengenWriteKey(
    bin: Uint8Array,
    sh: number,
    sl: number
  ): { success: boolean; keyHigh: number; keyLow: number } {
    return shindengenWriteKey(bin, sh, sl);
  }

  private _shindengenRecoveryKey(
    bin: Uint8Array,
    sh: number,
    sl: number
  ): { success: boolean; keyHigh: number; keyLow: number } {
    return shindengenRecoveryKey(bin, sh, sl);
  }

  private _extractPrintableAscii(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      if (
        (c >= 48 && c <= 57) ||
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122) ||
        c === 45 ||
        c === 95 ||
        c === 43
      ) {
        out += String.fromCharCode(c);
      } else if (out.length > 0 && !out.endsWith(' ')) {
        out += ' ';
      }
    }
    return out.trim();
  }

  // ---- attach to an already-open link + read info (ecmId, flashCount, model hint) ----
  async attachAndReadInfo(presetEcmId?: string): Promise<AttachInfoResult | null> {
    try {
      if (!this.L.isOpen) {
        this._emit('error', 'ยังไม่เชื่อมต่อ');
        return null;
      }
      this._emit('status', 'Init ECM...');
      let ok = await this._doInit();
      if (!ok || (!this._lastInitResponded && this.L.isOpen)) {
        this._emit('status', 'ลองปลุกกล่องซ้ำ...');
        await this._delay(120);
        ok = await this._doInit(true);
      }
      if (!ok) {
        this._emit(
          'error',
          'สายไม่ตอบสนอง Echo K-Line — เช็กสายจูน K-Line / ไฟเลี้ยง 12V / สวิตช์กุญแจ ON'
        );
        return null;
      }
      this._emit('status', 'สายตอบสนองแล้ว กำลังอ่านข้อมูลและชื่อกล่อง ECU...');

      let manufacturerHint: 'KEIHIN' | 'SHINDENGEN' | undefined;
      let kaOk: Uint8Array | null = null;
      if (this._headerMode === '0x7E' || (this._activeHeader === '0x7E' && this._lastInitResponded)) {
        const r = await this._send(b([126, 6, 1, 1, 0, 122]), 6, 0, 260);
        if (r && r[3] !== 15) {
          this._keepAlive = b([126, 6, 1, 1, 0, 122]);
          this._setActiveHeader('0x7E');
          manufacturerHint = 'KEIHIN';
          kaOk = r;
        } else if (this._headerMode === 'auto') {
          const kaFallback = await this._send(b([114, 5, 0, 240, 153]), 5, 0, 260);
          if (kaFallback) {
            this._keepAlive = b([114, 5, 0, 240, 153]);
            this._setActiveHeader('0x72');
            // 0x72 diagnostic wake is shared by BOTH Keihin and Shindengen — do NOT force manufacturerHint here!
            kaOk = kaFallback;
          } else {
            const rShin = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 260);
            if (rShin && rShin[3] !== 15) {
              this._keepAlive = b([124, 6, 2, 1, 0, 123]);
              this._setActiveHeader('0x7C');
              manufacturerHint = 'SHINDENGEN';
              kaOk = rShin;
            } else {
              this._keepAlive = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
            }
          }
        } else {
          this._keepAlive = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
        }
      } else if (this._activeHeader === '0x7C' && this._lastInitResponded) {
        const rShin = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 260);
        if (rShin && rShin[3] !== 15) {
          this._keepAlive = b([124, 6, 2, 1, 0, 123]);
          this._setActiveHeader('0x7C');
          manufacturerHint = 'SHINDENGEN';
          kaOk = rShin;
        } else {
          const kaFallback = await this._send(b([114, 5, 0, 240, 153]), 5, 0, 260);
          if (kaFallback) {
            this._keepAlive = b([114, 5, 0, 240, 153]);
            this._setActiveHeader('0x72');
            kaOk = kaFallback;
          } else {
            this._keepAlive = b([0x72, 0x05, 0x00, 0xf0, 0x99]);
          }
        }
      } else {
        // Send standard Honda 0x72 keep-alive (shared by BOTH Keihin & Shindengen — neutral manufacturer!)
        const ka = await this._send(b([114, 5, 0, 240, 153]), 5, 0, 260);
        if (ka) {
          this._keepAlive = b([114, 5, 0, 240, 153]);
          this._setActiveHeader('0x72');
          kaOk = ka;
        } else {
          const rKeihinBoot = await this._send(b([126, 6, 1, 1, 0, 122]), 6, 0, 240);
          if (rKeihinBoot && rKeihinBoot[3] !== 15) {
            this._keepAlive = b([126, 6, 1, 1, 0, 122]);
            this._setActiveHeader('0x7E');
            manufacturerHint = 'KEIHIN';
            kaOk = rKeihinBoot;
          } else {
            const rShinBoot = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 240);
            if (rShinBoot && rShinBoot[3] !== 15) {
              this._keepAlive = b([124, 6, 2, 1, 0, 123]);
              this._setActiveHeader('0x7C');
              manufacturerHint = 'SHINDENGEN';
              kaOk = rShinBoot;
            } else {
              this._keepAlive = b([114, 5, 0, 240, 153]);
            }
          }
        }
      }

      const chk = kaOk ?? (await this._send(this._keepAlive, this._keepAlive[1], 0, 240));
      this.ecmId = presetEcmId || '-';
      const idr =
        (this._activeHeader === '0x7E' && this._headerMode === '0x7E') || this._activeHeader === '0x7C'
          ? null
          : await this._send(b([114, 7, 114, 0, 0, 5, 16]), 7, 0, 260);

      if (!chk && !idr) {
        // Fallback probe on live tables 0x11 (Keihin) / 0x17 (Shindengen eSP+) before fallback state
        const liveProbe11 = b([0x72, 0x07, 0x72, 0x11, 0x00, 0x14, 0]);
        liveProbe11[6] = this._csHonda(liveProbe11, 6, 0);
        const liveOk11 = await this._send(liveProbe11, 7, 0, 150, {
          allowPartialOnIdle: true,
          fastClearRx: true,
        });
        let liveOk = liveOk11;
        if (!liveOk) {
          const liveProbe17 = b([0x72, 0x07, 0x72, 0x17, 0x00, 0x16, 0]);
          liveProbe17[6] = this._csHonda(liveProbe17, 6, 0);
          liveOk = await this._send(liveProbe17, 7, 0, 150, {
            allowPartialOnIdle: true,
            fastClearRx: true,
          });
          if (liveOk) manufacturerHint = 'SHINDENGEN';
        }

        if (!liveOk) {
          // Probe bootloader recovery signals ("กล่องหลับ" / In-Bootloader bricked ECU)
          let bootKeihin = false;
          let bootShin = false;
          const kaProbe = await this._send(b([126, 6, 1, 1, 0, 122]), 6, 0, 180);
          if (kaProbe && kaProbe.length >= 4 && kaProbe[3] !== 15) {
            bootKeihin = true;
            manufacturerHint = 'KEIHIN';
            this._setActiveHeader('0x7E');
          } else {
            const c1Probe = await this._send(b([124, 6, 2, 1, 0, 123]), 6, 0, 180);
            if (c1Probe && c1Probe.length >= 4 && c1Probe[3] !== 15) {
              bootShin = true;
              manufacturerHint = 'SHINDENGEN';
              this._setActiveHeader('0x7C');
            }
          }

          if (bootKeihin || bootShin || presetEcmId) {
            const assignedId = presetEcmId || (bootShin ? 'SHIN-BOOT-0000' : 'KEIHIN-BOOT-0000');
            this.ecmId = assignedId;
            const dbMatch = lookupEcmDatabase(this.ecmId) || (presetEcmId ? lookupEcmByPartCode(presetEcmId)?.entry : undefined);
            const mfg = dbMatch?.type || manufacturerHint || (bootShin ? 'SHINDENGEN' : 'KEIHIN');
            const partCode = dbMatch?.part_code || presetEcmId || (bootShin ? 'Shindengen eSP+ (Recovery)' : 'Keihin PGM-FI (Recovery)');
            this._emit(
              'status',
              `ตรวจพบกล่องหลับ (${mfg} / Bootloader) — พร้อมอัดไฟล์กู้คืน (Recovery Mode)`
            );
            const recRes: AttachInfoResult = {
              success: true,
              ecmId: this.ecmId,
              flashCount: 0,
              isRecovery: true,
              isForcedFallback: false,
              manufacturerHint: mfg,
              partCodeHint: partCode,
              rawProbeText: 'BOOTLOADER_RECOVERY',
              detectedSeriesLabel: `${partCode} · กล่องหลับ (โหมดกู้คืน)`,
              activeHeader: this._activeHeader,
            };
            this._lastAttachInfo = recRes;
            return recRes;
          }

          this._emit(
            'status',
            'ต่อสาย OTG สำเร็จ — บังคับสถานะเชื่อมต่อแล้ว (กำลังรอกล่องตอบกลับ)'
          );
          const fallbackRes: AttachInfoResult = {
            success: true,
            ecmId: presetEcmId || 'HONDA-PGMFI-CONNECTED',
            flashCount: 1,
            isRecovery: false,
            isForcedFallback: true,
            manufacturerHint: 'KEIHIN',
            partCodeHint: presetEcmId || 'ต่อสาย OTG แล้ว (รอปลุกกล่อง / เปิดกุญแจ ON)',
            rawProbeText: 'UNIVERSAL_FALLBACK',
            detectedSeriesLabel: 'ต่อสายแล้ว (รอกล่องตอบกลับ · เปิดกุญแจ ON)',
            activeHeader: this._activeHeader,
          };
          this._lastAttachInfo = fallbackRes;
          return fallbackRes;
        }
      }

      const asciiSnippets: string[] = [];
      if (presetEcmId) asciiSnippets.push(presetEcmId);

      if (
        idr &&
        idr.length >= 10 &&
        idr[0] === 0x02 &&
        idr[2] === 0x72 &&
        idr[3] === 0x00
      ) {
        let parsedId = '';
        for (let i = 5; i < 10; i++) {
          parsedId += idr[i].toString(16).toUpperCase().padStart(2, '0');
        }
        if (parsedId !== '0000000000' && parsedId !== 'FFFFFFFFFF') {
          this.ecmId = parsedId;
          const idAscii = this._extractPrintableAscii(idr.subarray(5, 10));
          if (idAscii.length >= 4 && /(?:38770|30400|K[0-9A-Z]{2,3}-)/.test(idAscii.toUpperCase())) {
            asciiSnippets.push(idAscii);
          }

          // Instant lookup against full ECM database
          const dbEntry = lookupEcmDatabase(this.ecmId);
          if (dbEntry) {
            manufacturerHint = dbEntry.type;
            asciiSnippets.push(dbEntry.part_code);
          }
        }
      }

      this.flashCount = 0;
      // 0x7D (target 0x01) = KEIHIN FlashCount; 0x7B (target 0x02) = SHINDENGEN FlashCount
      let fc = await this._send(b([125, 6, 1, 1, 3, 120]), 6, 0, 260);
      if (fc && fc.length >= 7 && fc[0] !== 127) {
        this.flashCount = fc[6];
        if (!manufacturerHint) manufacturerHint = 'KEIHIN';
      } else {
        fc = await this._send(b([123, 6, 2, 1, 3, 121]), 6, 0, 260);
        if (fc && fc.length >= 7 && fc[0] !== 127) {
          this.flashCount = fc[6];
          if (!manufacturerHint) manufacturerHint = 'SHINDENGEN';
        }
      }

      // Match ECM ID database first; only probe ID tables (never live sensor tables 0x01/0x02)
      let tokenMatch = extractHondaPartToken(asciiSnippets.join(' '));
      const dbMatch =
        lookupEcmDatabase(this.ecmId) ||
        (tokenMatch.partCodeHint ? lookupEcmByPartCode(tokenMatch.partCodeHint)?.entry : undefined);
      if (dbMatch) {
        if (!manufacturerHint) manufacturerHint = dbMatch.type;
        if (!tokenMatch.partCodeHint) {
          tokenMatch = {
            partCodeHint: dbMatch.part_code,
            seriesCode: dbMatch.part_code.split(/[-_ ]/)[0],
            seriesLabel: dbMatch.part_code,
          };
        }
      }

      if (!tokenMatch.partCodeHint) {
        const probeTargets: Array<[number, number, number]> = [
          [0x00, 0x05, 0x10],
          [0x7e, 0x00, 0x10],
          [0xf0, 0x00, 0x10],
        ];
        for (const [table, offset, count] of probeTargets) {
          const cmd = b([0x72, 0x07, 0x72, table, offset, count, 0]);
          cmd[6] = this._csHonda(cmd, 6, 0);
          const reply = await this._send(cmd, 7, 0, 75, {
            allowPartialOnIdle: true,
            fastClearRx: true,
          });
          if (reply && reply.length >= 7 && reply[0] === 0x02 && reply[2] === 0x72 && reply[3] === table) {
            const payload = reply.subarray(5, Math.max(5, reply.length - 1));
            const txt = this._extractPrintableAscii(payload);
            if (txt.length >= 5) {
              if (txt.includes('SV850') || txt.includes('SH850')) {
                manufacturerHint = 'SHINDENGEN';
                asciiSnippets.push(txt);
              }
              const parsed = extractHondaPartToken(txt);
              // Require explicit Honda prefix/hyphenated part code from raw diagnostic bytes
              if (parsed.partCodeHint && (parsed.partCodeHint.includes('-') || txt.includes('38770') || txt.includes('30400'))) {
                asciiSnippets.push(txt);
                tokenMatch = parsed;
                break;
              }
            }
          }
        }
      }

      const rawProbeText = asciiSnippets.join(' ').trim() || undefined;
      const detectedSeriesLabel =
        dbMatch?.part_code ||
        tokenMatch.seriesLabel ||
        (manufacturerHint === 'SHINDENGEN'
          ? 'Shindengen PGM-FI / eSP+'
          : manufacturerHint === 'KEIHIN'
          ? 'Keihin PGM-FI'
          : undefined);

      this.manufacturerHint = manufacturerHint ?? this.manufacturerHint;
      this._liveTableMode = null;

      const recovery = this.ecmId.length >= 4 && (this.ecmId.endsWith('0000') || this.ecmId.includes('BOOT'));
      this._emit(
        'status',
        `อ่านกล่องสำเร็จ — ${
          tokenMatch.partCodeHint || detectedSeriesLabel || 'Honda ECU'
        } · ECM ID: ${this.ecmId}`
      );
      const liveRes: AttachInfoResult = {
        success: true,
        ecmId: this.ecmId,
        flashCount: this.flashCount,
        isRecovery: recovery,
        isForcedFallback: false,
        manufacturerHint,
        partCodeHint: tokenMatch.partCodeHint,
        rawProbeText,
        detectedSeriesLabel,
        activeHeader: this._activeHeader,
      };
      this._lastAttachInfo = liveRes;
      return liveRes;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this._emit('error', 'เตรียมแฟลชล้มเหลว: ' + msg);
      return null;
    }
  }

  /**
   * Send one 0x7E Keihin bootloader Keep-Alive frame (7E 06 01 01 00 7A) to hold ECU awake
   * and prevent bootloader sleep after interrupted flash / voltage dip.
   */
  public async pulseKeepAlive0x7E(): Promise<boolean> {
    if (!this.L.isOpen || this._isFlashing) return false;
    try {
      const ka = b([126, 6, 1, 1, 0, 122]);
      const r = await this._send(ka, 6, 0, 220, { fastClearRx: true });
      this._setActiveHeader('0x7E');
      return Boolean(r && r.length >= 4);
    } catch {
      return false;
    }
  }

  /**
   * Send one 0x7C Shindengen bootloader Keep-Alive frame (7C 06 02 01 00 7B).
   */
  public async pulseKeepAlive0x7C(): Promise<boolean> {
    if (!this.L.isOpen || this._isFlashing) return false;
    try {
      const ka = b([124, 6, 2, 1, 0, 123]);
      const r = await this._send(ka, 6, 0, 220, { fastClearRx: true });
      this._setActiveHeader('0x7C');
      return Boolean(r && r.length >= 4);
    } catch {
      return false;
    }
  }

  /**
   * Send one Keep-Alive frame matching the active header:
   * - '0x72': 72 05 00 F0 99 (diagnostic)
   * - '0x7E': 7E 06 01 01 00 7A (Keihin bootloader)
   * - '0x7C': 7C 06 02 01 00 7B (Shindengen bootloader)
   */
  public async pulseKeepAlive(header?: ActiveKlineHeader): Promise<boolean> {
    if (!this.L.isOpen || this._isFlashing) return false;
    try {
      const target = header ?? this._activeHeader;
      const ka =
        target === '0x7C'
          ? b([124, 6, 2, 1, 0, 123])
          : target === '0x7E'
          ? b([126, 6, 1, 1, 0, 122])
          : b([0x72, 0x05, 0x00, 0xf0, 0x99]);
      const r = await this._send(ka, ka.length, 0, 220, { fastClearRx: true });
      return Boolean(r && r.length >= 4);
    } catch {
      return false;
    }
  }

  private _parseLiveReply(
    reply: Uint8Array,
    tableId: number
  ): LiveTelemetrySample {
    const isShindengenEsp = this.manufacturerHint === 'SHINDENGEN' || tableId === 0x17;
    const rpm = ((reply[5] ?? 0) << 8) | (reply[6] ?? 0);

    // Honda 0x11 / 0x17: reply[7] = TPS voltage (0..255 = 0..5V), reply[8] = TPS angle/pct (0..200 = 0..100% or 0..160 = 0..80 deg)
    const tpsVoltByte = reply[7] ?? 0;
    const tpsRawByte = reply.length > 8 ? (reply[8] ?? 0) : tpsVoltByte;
    let tpsPct: number;
    if (tpsRawByte === 0 && tpsVoltByte < 28) {
      tpsPct = 0;
    } else if (isShindengenEsp) {
      // Shindengen eSP+ (Lead / Giorno) encodes 0..200 (0.5%/bit) or 0..160 (0.5 deg); anchor WOT by voltage >= 4.2V (214)
      if (tpsVoltByte >= 214 && tpsRawByte >= 145) {
        tpsPct = Math.min(100, Math.round((tpsRawByte / 162) * 100));
      } else if (tpsRawByte <= 200) {
        tpsPct = Math.min(100, Math.round(tpsRawByte * 0.5));
      } else {
        tpsPct = Math.min(100, Math.round((tpsRawByte / 255) * 100));
      }
    } else if (tpsVoltByte >= 218 && tpsRawByte >= 145 && tpsRawByte <= 205) {
      tpsPct = Math.min(100, Math.round((tpsRawByte / Math.max(160, tpsRawByte)) * 100));
    } else {
      tpsPct = Math.min(100, Math.max(0, Math.round((tpsRawByte / 255) * 100)));
    }

    // Honda 0x11 / 0x17: reply[9] is ECT voltage, reply[10] is ECT temp (val - 40 °C)
    const ectByteCandidate10 = reply.length > 10 ? reply[10] : undefined;
    const ectByteCandidate9 = reply[9] ?? 0;
    const ectByte =
      ectByteCandidate10 !== undefined &&
      ectByteCandidate10 >= 50 &&
      ectByteCandidate10 <= 190 &&
      (ectByteCandidate9 < 55 || ectByteCandidate9 > 180)
        ? ectByteCandidate10
        : ectByteCandidate9;

    const iatByteCandidate12 = reply.length > 12 ? reply[12] : undefined;
    const iatByteCandidate11 = reply[11] ?? 0;
    const iatByte =
      iatByteCandidate12 !== undefined &&
      iatByteCandidate12 >= 50 &&
      iatByteCandidate12 <= 135 &&
      (iatByteCandidate11 < 45 || iatByteCandidate11 > 140)
        ? iatByteCandidate12
        : iatByteCandidate11;

    const mapByte = reply[13] ?? 0;
    const battByte = reply[14] ?? 0;
    const injRaw =
      reply.length >= 17 ? ((reply[15] ?? 0) << 8) | (reply[16] ?? 0) : 0;
    const ignByte = reply.length >= 18 ? (reply[17] ?? 128) : 128;

    // Never fall back to reply[14] (battery voltage) for O2 sensor reading
    // Full 0x11 (20B) / 0x17 (22B) frames expose O2 voltage at reply[20] (or reply[18]/reply[19] on shorter 19-20B replies)
    let o2Raw = 0;
    if (reply.length >= 21 && (reply[20] ?? 0) > 0) {
      o2Raw = reply[20];
    } else if (reply.length >= 20 && (reply[19] ?? 0) > 0) {
      o2Raw = reply[19];
    } else if (reply.length >= 19) {
      o2Raw = reply[18] ?? 0;
    }

    const stftByte = reply.length >= 22 ? reply[21] : 0;
    const stftPct =
      stftByte > 0 && stftByte < 255
        ? Number((((stftByte - 128) / 128) * 25).toFixed(1))
        : undefined;

    const ectC = ectByte > 0 ? Number((ectByte - 40).toFixed(1)) : 0;
    const iatC = iatByte > 0 ? Number((iatByte - 40).toFixed(1)) : 0;
    const batteryV = Number((battByte / 10).toFixed(1));
    const injectorMs = Number((injRaw * 0.004).toFixed(2));
    const ignAdvanceDeg = Number(((ignByte - 128) * 0.5).toFixed(1));

    const o2Voltage =
      o2Raw > 0 ? Number(((o2Raw / 255) * 5.0).toFixed(2)) : undefined;

    const afr =
      o2Raw > 0 && o2Raw < 255
        ? Number((10.0 + (o2Raw / 255) * 8.0).toFixed(2))
        : o2Raw === 255
        ? 18.0
        : 0;

    return {
      timestamp: Date.now(),
      rpm: rpm >= 0 && rpm <= 20000 ? rpm : 0,
      tpsPct,
      afr,
      ectC,
      iatC,
      batteryV,
      ignAdvanceDeg,
      injectorMs,
      mapKpa: mapByte,
      o2Voltage,
      stftPct,
    };
  }

  /**
   * Poll real-time Honda PGM-FI / eSP+ K-Line live sensor tables (0x11 20B / 0x17 22B / 0x11 16B).
   * Prioritizes Table 0x17 first on Shindengen eSP+ ECUs (Lead 125, Giorno+ 125).
   * Returns null if link is closed or ECM does not reply.
   */
  async readLiveSensors(): Promise<LiveTelemetrySample | null> {
    if (!this.L.isOpen || this._isFlashing) return null;
    if (this._headerMode === '0x7E') return null;
    try {
      const preferShindengen = this.manufacturerHint === 'SHINDENGEN';
      const modesToTry: Array<{
        key: '11_20' | '11_16' | '17_22';
        table: number;
        count: number;
      }> =
        this._liveTableMode === '17_22'
          ? [
              { key: '17_22', table: 0x17, count: 22 },
              { key: '11_20', table: 0x11, count: 20 },
            ]
          : this._liveTableMode === '11_16'
          ? [
              { key: '11_16', table: 0x11, count: 16 },
              { key: '11_20', table: 0x11, count: 20 },
              { key: '17_22', table: 0x17, count: 22 },
            ]
          : this._liveTableMode === '11_20'
          ? [
              { key: '11_20', table: 0x11, count: 20 },
              { key: '17_22', table: 0x17, count: 22 },
            ]
          : preferShindengen
          ? [
              { key: '17_22', table: 0x17, count: 22 },
              { key: '11_20', table: 0x11, count: 20 },
              { key: '11_16', table: 0x11, count: 16 },
            ]
          : [
              { key: '11_20', table: 0x11, count: 20 },
              { key: '17_22', table: 0x17, count: 22 },
              { key: '11_16', table: 0x11, count: 16 },
            ];

      for (const m of modesToTry) {
        const cmd = b([0x72, 0x07, 0x72, m.table, 0x00, m.count, 0]);
        cmd[6] = this._csHonda(cmd, 6, 0);
        const reply = await this._send(cmd, 7, 0, 90, {
          allowPartialOnIdle: true,
          fastClearRx: true,
        });
        if (reply && reply.length >= 12) {
          this._liveTableMode = m.key;
          return this._parseLiveReply(reply, m.table);
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private _describeHondaMilCode(
    mainCode: number,
    subCode: number,
    isPending: boolean,
    freeze: { rpm: number; ectC: number; batteryV: number }
  ): DtcFaultCode {
    const codeStr = subCode > 0 ? `${mainCode}-${subCode}` : `${mainCode}`;
    const catalog: Record<
      number,
      { th: string; en: string; severity: 'HIGH' | 'MEDIUM' | 'LOW' }
    > = {
      1: {
        th: 'เซ็นเซอร์แรงดันท่อไอดี (MAP Sensor) สัญญาณผิดปกติ',
        en: 'MAP Sensor Circuit Malfunction',
        severity: 'HIGH',
      },
      7: {
        th: 'เซ็นเซอร์อุณหภูมิน้ำ/เครื่องยนต์ (ECT/EOT) วงจรผิดปกติ',
        en: 'ECT / EOT Engine Temp Sensor Circuit Fault',
        severity: 'HIGH',
      },
      8: {
        th: 'เซ็นเซอร์เร่ง/ตำแหน่งลิ้นเร่ง (TPS Sensor) แรงดันผิดปกติ',
        en: 'Throttle Position Sensor (TPS) Circuit Fault',
        severity: 'HIGH',
      },
      9: {
        th: 'เซ็นเซอร์อุณหภูมิไอดี (IAT Sensor) สัญญาณขาด/ช็อต',
        en: 'Intake Air Temperature (IAT) Sensor Circuit Fault',
        severity: 'MEDIUM',
      },
      11: {
        th: 'เซ็นเซอร์วัดความเร็วรถ (VS Sensor) ไม่มีสัญญาณ',
        en: 'Vehicle Speed (VS) Sensor Circuit Fault',
        severity: 'MEDIUM',
      },
      12: {
        th: 'วงจรหัวฉีดน้ำมันเชื้อเพลิง (Injector) ขาดหรือช็อต',
        en: 'Fuel Injector Circuit Malfunction',
        severity: 'HIGH',
      },
      21: {
        th: 'เซ็นเซอร์ออกซิเจนท่อไอเสีย (O2 Sensor) ผิดปกติ',
        en: 'O2 Sensor Circuit Fault',
        severity: 'MEDIUM',
      },
      23: {
        th: 'ฮีตเตอร์เซ็นเซอร์ออกซิเจน (O2 Heater) ผิดปกติ',
        en: 'O2 Sensor Heater Circuit Fault',
        severity: 'LOW',
      },
      29: {
        th: 'มอเตอร์เดินเบา (IACV) ทำงานผิดปกติ',
        en: 'Idle Air Control Valve (IACV) Circuit Fault',
        severity: 'MEDIUM',
      },
      33: {
        th: 'หน่วยความจำกล่อง ECU (EEPROM) เกิดข้อผิดพลาด',
        en: 'ECM EEPROM Memory Error',
        severity: 'HIGH',
      },
      52: {
        th: 'เซ็นเซอร์ตำแหน่งเพลาข้อเหวี่ยง (CKP Sensor) ไม่มีสัญญาณ',
        en: 'Crankshaft Position (CKP) Sensor Fault',
        severity: 'HIGH',
      },
      54: {
        th: 'เซ็นเซอร์เอียงรถ (Bank Angle Sensor) ตัดการทำงาน',
        en: 'Bank Angle Sensor Circuit Fault',
        severity: 'HIGH',
      },
      67: {
        th: 'ระบบคอยล์จุดระเบิด / สัญญาณจุดระเบิดผิดปกติ',
        en: 'Ignition Coil Primary/Secondary Fault',
        severity: 'HIGH',
      },
      86: {
        th: 'ระบบสื่อสาร SmartKey / ABS / หน้าปัดผิดปกติ',
        en: 'Instrument Cluster / SmartKey Comm Fault',
        severity: 'MEDIUM',
      },
    };

    const meta = catalog[mainCode] ?? {
      th: `รหัสความผิดปกติ Honda PGM-FI (${codeStr})`,
      en: `Honda PGM-FI Fault Code ${codeStr}`,
      severity: 'MEDIUM' as const,
    };

    return {
      code: `MIL ${codeStr}`,
      descriptionTh: meta.th,
      descriptionEn: meta.en,
      severity: meta.severity,
      freezeRpm: freeze.rpm,
      freezeEctC: freeze.ectC,
      freezeBatteryV: freeze.batteryV,
      isPending,
    };
  }

  private _parseDtcPayload(
    reply: Uint8Array,
    isPending: boolean,
    freeze: { rpm: number; ectC: number; batteryV: number }
  ): DtcFaultCode[] {
    if (reply.length <= 5) return [];
    const payload = reply.subarray(4, reply.length - 1);
    const out: DtcFaultCode[] = [];
    const seen = new Set<string>();

    // Honda K-Line 0x73/0x74 commonly packs [mainCode, subCode] pairs or single MIL bytes
    if (payload.length >= 2 && payload.length % 2 === 0) {
      for (let i = 0; i < payload.length; i += 2) {
        const b0 = payload[i];
        const b1 = payload[i + 1];
        if (b0 === 0 && b1 === 0) continue;
        // If packed as nibble pair (e.g. 0x71 = main 7, sub 1) and b1 is another code > 10
        const isPair = b0 > 0 && b1 <= 9;
        if (isPair) {
          const item = this._describeHondaMilCode(b0, b1, isPending, freeze);
          if (!seen.has(item.code)) {
            seen.add(item.code);
            out.push(item);
          }
        } else {
          for (const single of [b0, b1]) {
            if (single === 0 || single === 0xff) continue;
            const main = single > 15 ? (single >> 4) * 10 + (single & 0x0f) : single;
            const sub = single > 15 ? single & 0x0f : 0;
            const resolvedMain = main > 99 ? single : main;
            const item = this._describeHondaMilCode(resolvedMain, sub, isPending, freeze);
            if (!seen.has(item.code)) {
              seen.add(item.code);
              out.push(item);
            }
          }
        }
      }
      return out;
    }

    for (let i = 0; i < payload.length; i++) {
      const val = payload[i];
      if (val === 0 || val === 0xff) continue;
      const item = this._describeHondaMilCode(val, 0, isPending, freeze);
      if (!seen.has(item.code)) {
        seen.add(item.code);
        out.push(item);
      }
    }
    return out;
  }

  /**
   * Scan real DTCs from Honda ECU over K-Line (Table 0x73 active + 0x74 stored).
   */
  async readDtcCodes(): Promise<{
    ok: boolean;
    codes: DtcFaultCode[];
    message: string;
  }> {
    if (!this.L.isOpen) {
      return { ok: false, codes: [], message: 'ยังไม่ได้เชื่อมต่อสาย OTG K-Line' };
    }
    if (this._isFlashing) {
      return { ok: false, codes: [], message: 'กำลังแฟลชไฟล์อยู่ ไม่สามารถอ่านโค้ดได้' };
    }

    try {
      this._emit('status', 'กำลังสแกนโค้ด DTC จากกล่อง ECU...');
      const sample = await this.readLiveSensors();
      const freeze = {
        rpm: sample?.rpm ?? 0,
        ectC: sample?.ectC ?? 0,
        batteryV: sample?.batteryV ?? 0,
      };

      const activeCmd = b([0x72, 0x05, 0x73, 0x00, 0x16]);
      const storedCmd = b([0x72, 0x05, 0x74, 0x00, 0x15]);

      let activeReply = await this._send(activeCmd, 5, 20, 320);
      if (!activeReply) {
        await this._doInit();
        activeReply = await this._send(activeCmd, 5, 20, 320);
      }
      const storedReply = await this._send(storedCmd, 5, 20, 320);

      if (!activeReply && !storedReply) {
        return {
          ok: false,
          codes: [],
          message: 'กล่อง ECU ไม่ตอบคำสั่งอ่าน DTC (เช็กสวิตช์กุญแจ ON และสาย K-Line)',
        };
      }

      const activeList = activeReply
        ? this._parseDtcPayload(activeReply, false, freeze)
        : [];
      const storedList = storedReply
        ? this._parseDtcPayload(storedReply, true, freeze)
        : [];

      const merged = [...activeList];
      for (const item of storedList) {
        if (!merged.some((x) => x.code === item.code)) {
          merged.push(item);
        }
      }

      this._emit(
        'status',
        merged.length > 0
          ? `ตรวจพบโค้ด DTC จริงจากกล่อง ${merged.length} รายการ`
          : 'สแกนกล่องแล้ว: ไม่พบโค้ดข้อผิดพลาด (DTC Clean)'
      );
      return {
        ok: true,
        codes: merged,
        message:
          merged.length > 0
            ? `สแกนพบโค้ดเสียจากกล่อง ECU จริง ${merged.length} รายการ`
            : 'สแกนกล่อง ECU จริงแล้ว — ไม่พบโค้ดเสีย (ปกติ)',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, codes: [], message: `อ่านโค้ดล้มเหลว: ${msg}` };
    }
  }

  /**
   * Clear stored & active DTCs on Honda ECU via K-Line (0x72 0x05 0x60 0x00 0x29).
   */
  async clearDtcCodes(): Promise<{ ok: boolean; message: string }> {
    if (!this.L.isOpen) {
      return { ok: false, message: 'ยังไม่ได้เชื่อมต่อสาย OTG K-Line' };
    }
    if (this._isFlashing) {
      return { ok: false, message: 'กำลังแฟลชไฟล์อยู่ ไม่สามารถล้างโค้ดได้' };
    }

    try {
      this._emit('status', 'กำลังส่งคำสั่งล้างโค้ดเสียเข้ากล่อง ECU...');
      const clearCmd0 = b([0x72, 0x05, 0x60, 0x00, 0x29]);
      const clearCmd1 = b([0x72, 0x05, 0x60, 0x01, 0x28]);
      let r = await this._send(clearCmd0, 5, 30, 400);
      if (!r) {
        r = await this._send(clearCmd1, 5, 30, 400);
      }
      if (!r) {
        await this._doInit();
        r = await this._send(clearCmd0, 5, 30, 400);
      }
      if (!r) {
        return {
          ok: false,
          message: 'กล่อง ECU ไม่ตอบรับคำสั่งลบโค้ด — เช็กสวิตช์กุญแจ ON แล้วลองอีกครั้ง',
        };
      }
      this._emit('status', 'ส่งคำสั่งล้างโค้ดสำเร็จ กรุณาปิด-เปิดกุญแจหากไฟยังไม่ดับ');
      return {
        ok: true,
        message: 'ล้างโค้ดเสียในกล่อง ECU สำเร็จแล้ว',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `ล้างโค้ดล้มเหลว: ${msg}` };
    }
  }

  // ---- ECU type / offset auto-detect from the BIN (matches Form1.cs GetEcuType) ----
  detectEcuType(bin: Uint8Array): EcuDetectResult {
    const n = bin.length;
    const at = (o: number, sig: readonly number[]) => {
      if (o < 0 || o + sig.length > n) return false;
      for (let i = 0; i < sig.length; i++) if (bin[o + i] !== sig[i]) return false;
      return true;
    };
    const FF2 = [255, 255, 170, 170];
    const FF7 = [255, 255, 255, 170, 170, 170, 170];

    // 1. Shindengen ROMs end with 5A 5A 5A 5A (and scan FULL ROM, NOT truncated at 64 KB!)
    const hasShinTail = n >= 131072 && at(n - SHINDENGEN_TAIL_SIG.length, SHINDENGEN_TAIL_SIG);
    if (hasShinTail) {
      let hasKeyMarker = false;
      const maxScan = n - 5;
      for (let i = 0; i <= maxScan; i++) {
        if (
          !hasKeyMarker &&
          (at(i, SHINDENGEN_KEY_MARKER_PRIMARY) || at(i, SHINDENGEN_KEY_MARKER_FALLBACK))
        ) {
          hasKeyMarker = true;
        }
        if (at(i, SHINDENGEN_V850_SIG)) {
          const startHex = resolveShindengenStartOffset(bin, 3).toString(16).toUpperCase();
          return { ecuType: 3, startOffset: startHex };
        }
        if (at(i, SHINDENGEN_RH850_SIG)) {
          if (at(40960, SHINDENGEN_RH850B_MARKER)) {
            return { ecuType: 5, startOffset: 'A000' };
          }
          return { ecuType: 4, startOffset: '10000' };
        }
      }
      if (hasKeyMarker) {
        const startOff = resolveShindengenStartOffset(bin, 3);
        return {
          ecuType: startOff === 0xa000 ? 5 : 3,
          startOffset: startOff.toString(16).toUpperCase(),
        };
      }
    }

    // Fallback scan for Shindengen ROMs >= 128 KB even if tail bytes were modified
    if (n >= 131072) {
      let hasKeyMarker = false;
      let hasRecMarker = false;
      const maxScan = n - 5;
      for (let i = 0; i <= maxScan; i++) {
        if (
          !hasKeyMarker &&
          (at(i, SHINDENGEN_KEY_MARKER_PRIMARY) || at(i, SHINDENGEN_KEY_MARKER_FALLBACK))
        ) {
          hasKeyMarker = true;
        }
        if (!hasRecMarker && at(i, SHINDENGEN_RECOVERY_MARKER)) {
          hasRecMarker = true;
        }
        if (at(i, SHINDENGEN_V850_SIG)) {
          const startHex = resolveShindengenStartOffset(bin, 3).toString(16).toUpperCase();
          return { ecuType: 3, startOffset: startHex };
        }
        if (at(i, SHINDENGEN_RH850_SIG)) {
          return at(40960, SHINDENGEN_RH850B_MARKER)
            ? { ecuType: 5, startOffset: 'A000' }
            : { ecuType: 4, startOffset: '10000' };
        }
      }
      if (hasKeyMarker && hasRecMarker) {
        const startOff = resolveShindengenStartOffset(bin, 3);
        return {
          ecuType: startOff === 0xa000 ? 5 : 3,
          startOffset: startOff.toString(16).toUpperCase(),
        };
      }
    }

    // 2. 56 KB (57344 bytes) ALWAYS Keihin H8C (64-byte blocks + 0x07 flush — Form1.cs:10804)
    if (n === 57344) {
      return { ecuType: 1, startOffset: '0' };
    }
    if (n === 32768 && at(n - FF2.length, FF2)) {
      return { ecuType: 1, startOffset: '0' };
    }
    if (n === 262144 && at(n - FF7.length, FF7)) {
      return { ecuType: 2, startOffset: '0' };
    }
    return { ecuType: 0, startOffset: this._keihinStart(n) };
  }

  private _keihinStart(n: number): string {
    const map: Record<number, string> = {
      32768: '0',
      49152: '4000',
      57344: '0',
      65536: '8000',
      98304: '8000',
      131072: 'E0000',
    };
    return map[n] || '0';
  }

  getAutoOffsets(bin: Uint8Array): AutoOffsetsResult {
    const n = bin.length;
    const det = this.detectEcuType(bin);
    if (det.ecuType >= 3) {
      // Shindengen eSP+ (Lead 125 4V, Giorno+ 125, Click 160, PCX 160, ADV 160, Forza)
      // Program memory starts at 0x10000 (chunk 512) or 0xA000 (Type 5)
      const startOff = det.startOffset || '10000';
      return { startOffset: startOff, checksumOffset: 'auto' };
    }
    const tail = (sig: number[]) => {
      if (n < sig.length) return false;
      const bse = n - sig.length;
      for (let i = 0; i < sig.length; i++) if (bin[bse + i] !== sig[i]) return false;
      return true;
    };
    const A = [255, 255, 255, 0, 0, 0, 0];
    const B = [255, 255, 255, 170, 170, 170, 170];
    const C = [255, 255, 255, 255, 255, 255, 255];
    if (n === 32768) return { startOffset: '0', checksumOffset: '7FEF' };
    if (n === 49152) return { startOffset: '4000', checksumOffset: '9FEF' };
    if (n === 57344) return { startOffset: '0', checksumOffset: 'DFEF' };
    if (n === 65536 || n === 98304) return { startOffset: '8000', checksumOffset: '0' };
    if (n === 131072) return { startOffset: 'E0000', checksumOffset: 'B000' };
    if (n < 262144) return { startOffset: det.startOffset || '0', checksumOffset: '0' };
    if (n === 262144) {
      return { startOffset: det.startOffset || '0', checksumOffset: '3FFF8' };
    }
    if (n === 524288) return { startOffset: '0', checksumOffset: '7FFF8' };
    if (n === 1048576) {
      return tail(B)
        ? { startOffset: '0', checksumOffset: 'FFFF8' }
        : { startOffset: '0', checksumOffset: '7FFF8' };
    }
    return { startOffset: det.startOffset || '0', checksumOffset: '0' };
  }

  readBinModelLabel(bin: Uint8Array): string {
    let binModel = '';
    for (let i = 1; i < 16 && i < bin.length; i++) {
      const c = bin[i];
      if (c >= 32 && c < 127) binModel += String.fromCharCode(c);
      else break;
    }
    const cleanDirect = binModel.trim();
    if (/(?:38770|30400|K[0-9A-Z]{2,3})/i.test(cleanDirect)) {
      return cleanDirect;
    }

    // Fallback scan across standard Honda header/calibration regions for OEM BIN files
    const regions: Array<[number, number]> = [
      [0x0000, 0x0200],
      [0x1000, 0x1200],
      [0x8000, 0x8200],
      [0x10000, 0x10200],
    ];
    for (const [start, end] of regions) {
      if (start >= bin.length) continue;
      const limit = Math.min(bin.length, end);
      const text = this._extractPrintableAscii(bin.subarray(start, limit));
      if (!text) continue;
      const found = extractHondaPartToken(text);
      if (found.partCodeHint && found.partCodeHint.includes('-')) {
        return found.partCodeHint;
      }
    }
    return cleanDirect;
  }

  abort(): void {
    this._abort = true;
  }

  // ---- main flash entry: seed-key + erase + write + finalize ----
  async startFlash(
    bin: Uint8Array,
    {
      startOffsetHex,
      checksumOffsetHex,
      forceRecovery = false,
      fixChecksum = true,
      skipBlankBlocks = false,
      debug,
      binFileName,
      ecmInfo,
    }: {
      startOffsetHex?: string;
      checksumOffsetHex?: string;
      forceRecovery?: boolean;
      fixChecksum?: boolean;
      skipBlankBlocks?: boolean;
      debug?: boolean;
      binFileName?: string;
      ecmInfo?: AttachInfoResult | null;
    } = {}
  ): Promise<boolean> {
    if (typeof debug === 'boolean') {
      this._debugMode = debug;
    }
    if (this._isFlashing) {
      this._emit('error', 'กำลังทำงานกับกล่อง ECU อยู่');
      return false;
    }
    if (!this.L.isOpen) {
      this._emit('error', 'ยังไม่เชื่อมต่อ ECM');
      this._emit('complete', false);
      return false;
    }
    if (!bin || !bin.length) {
      this._emit('error', 'ไม่มีไฟล์ให้แฟลช');
      this._emit('complete', false);
      return false;
    }
    const KNOWN_SIZES = [
      32768, 49152, 57344, 65536, 98304, 131072, 262144, 376832, 393216, 524288, 1048576,
    ];
    this._emit(
      'status',
      'ไฟล์ ' +
        (bin.length / 1024).toFixed(1) +
        ' KB' +
        (KNOWN_SIZES.includes(bin.length)
          ? ''
          : ' (ขนาดไม่มาตรฐาน — ตรวจให้แน่ใจว่าเป็นไฟล์เต็มของกล่องรุ่นนี้)')
    );
    const binModel = this.readBinModelLabel(bin);
    if (binModel.length >= 3) {
      this._emit(
        'status',
        'รุ่นในไฟล์: "' +
          binModel +
          '" · กล่องที่เชื่อมต่อ (ECM ID: ' +
          this.ecmId +
          ')'
      );
    }

    const activeAttachInfo = ecmInfo ?? this._lastAttachInfo;
    const recovery =
      Boolean(forceRecovery) ||
      Boolean(activeAttachInfo?.isRecovery) ||
      (this.ecmId.length >= 4 && (this.ecmId.endsWith('0000') || this.ecmId.includes('BOOT')));

    // Strict Pre-Flash Guard: evaluate BEFORE Erase/Init commands are ever sent
    const preGuard = verifyBinMatchesConnectedEcu(bin, {
      ecmInfo: activeAttachInfo,
      ecmId: this.ecmId,
      manufacturerHint: activeAttachInfo?.isForcedFallback ? undefined : this.manufacturerHint,
      binFileName,
      binModelLabel: binModel,
      forceRecovery: recovery,
    });
    if (preGuard.blocked) {
      this._emit('error', `⛔ บล็อกก่อนลบกล่อง: ${preGuard.reason}`);
      this._emit('complete', false);
      return false;
    }
    if (preGuard.status === 'MATCHED') {
      this._emit('status', `✓ ${preGuard.reason}`);
    }

    if (recovery) {
      this._emit('status', 'เปิดโหมด Recovery Mode (กู้กล่องหลับ / Seed-Key พิเศษ)');
    }
    // 1. หยุดสัญญาณเลี้ยงกล่องทันทีก่อนเริ่มอัด! ป้องกันคำสั่งแทรกเด็ดขาด
    this.stopKeepAlive();
    this._isFlashing = true;
    this._abort = false;
    this._hadError = false;
    let flashCompletedOk = false;
    try {
      const dbEntry =
        lookupEcmDatabase(this.ecmId) ||
        (binModel ? lookupEcmByPartCode(binModel)?.entry : undefined);

      // Inspect raw BIN bytes first — the ROM's binary signature is ground truth for architecture
      const rawDet = detectRawBinEcuType(bin);
      const et = rawDet.ecuType;
      this.ecuType = et;
      const isShin = et >= 3;
      const auto = this.getAutoOffsets(bin);
      const soHex =
        startOffsetHex && !/^auto$/i.test(startOffsetHex)
          ? startOffsetHex
          : !isShin && dbEntry && dbEntry.type === 'KEIHIN' && dbEntry.start_offset !== 'auto'
          ? dbEntry.start_offset
          : auto.startOffset && !/^auto$/i.test(auto.startOffset)
          ? auto.startOffset
          : isShin
          ? rawDet.startOffset || '10000'
          : '0';
      const coHex =
        checksumOffsetHex && !/^auto$/i.test(checksumOffsetHex)
          ? checksumOffsetHex
          : !isShin && dbEntry && dbEntry.type === 'KEIHIN' && dbEntry.checksum_offset !== 'auto'
          ? dbEntry.checksum_offset
          : auto.checksumOffset;
      const cleanedSo = (soHex ?? '').replace(/^0x/i, '').trim();
      let startOff =
        !cleanedSo || /^auto$/i.test(cleanedSo)
          ? isShin
            ? resolveShindengenStartOffset(bin, et)
            : 0
          : parseInt(cleanedSo, 16) || 0;

      // Safety offset guards (matches Form1.cs:6038-6042 & 5288-5300)
      if (isShin) {
        const defaultShinStart = resolveShindengenStartOffset(bin, et);
        if (startOff < 0xa000 || (et !== 5 && startOff === 0x8000) || startOff >= bin.length) {
          startOff = defaultShinStart;
        }
      } else if ((bin.length === 65536 || bin.length === 98304) && startOff === 0 && !startOffsetHex) {
        startOff = 0x8000;
      }

      const cleanedCo = (coHex ?? '').replace(/^0x/i, '').trim();
      let csOff =
        !cleanedCo || /^auto$/i.test(cleanedCo)
          ? 0
          : parseInt(cleanedCo, 16) || 0;
      if (!isShin) {
        if (!cleanedCo || /^auto$/i.test(cleanedCo) || csOff < 0 || csOff >= bin.length) {
          const autoCsOff = parseInt((auto.checksumOffset ?? '0').replace(/^0x/i, ''), 16) || 0;
          csOff = autoCsOff >= 0 && autoCsOff < bin.length ? autoCsOff : 0;
        }
        csOff = normalizeKeihinChecksumOffset(csOff, bin.length);
      }

      let data: Uint8Array;
      if (fixChecksum) {
        const family: 'KEIHIN' | 'SHINDENGEN' = isShin ? 'SHINDENGEN' : 'KEIHIN';
        this._emit(
          'status',
          isShin
            ? `คำนวณและแก้ Checksum 32-bit ตระกูล ${family} (Sum32 == 0)...`
            : `คำนวณและแก้ Checksum 8-bit ตระกูล ${family} (@ 0x${csOff.toString(16).toUpperCase()})...`
        );
        data = isShin
          ? this._shindengenAutoChecksum(bin, et)
          : this._keihinAutoChecksum(bin, csOff);
      } else {
        const check = this.validateChecksum(bin, checksumOffsetHex);
        if (!check.valid) {
          this._emit(
            'status',
            `⚠ ปิด --fix-checksum และ Checksum ไม่ตรง (${check.currentHex} != ${check.expectedHex}) — เขียนไฟล์ดิบตามต้นฉบับ`
          );
        } else {
          this._emit('status', 'Checksum ไฟล์ถูกต้อง ✓ (ข้ามการแก้ไขอัตโนมัติ)');
        }
        data = bin.slice();
      }

      const bootKeepAlive = isShin
        ? b([124, 6, 2, 1, 0, 123]) // 0x7C Shindengen bootloader
        : b([126, 6, 1, 1, 0, 122]); // 0x7E Keihin bootloader
      const bootHeader: ActiveKlineHeader = isShin ? '0x7C' : '0x7E';

      await this._purge();
      if (this._headerMode === '0x7E' && !isShin) {
        this._emit('status', 'ชุดหัว 0x7E: ปลุกสัญญาณ Bootloader/Flash โดยตรง...');
        try {
          await this._setBreak(true);
          await this._delay(75);
          await this._setBreak(false);
        } catch {
          // Ignore if adapter doesn't support break
        }
        await this._purge();
        await this._delay(130);
        await this._send(bootKeepAlive, bootKeepAlive.length, 0, 300);
        this._setActiveHeader(bootHeader);
        await this._delay(80);
      } else if (this._headerMode === '0x72') {
        this._emit('status', 'ชุดหัว 0x72: ปลุกสัญญาณ K-Line (Init 0x72)...');
        await this._doInit(true);
        await this._send(b([114, 5, 0, 240, 153]), 5, 0, 240);
        this._setActiveHeader('0x72');
        await this._delay(60);
      } else if (!recovery) {
        if (this._activeHeader === bootHeader) {
          const kaStay = await this._send(bootKeepAlive, bootKeepAlive.length, 0, 260, {
            tracePreWrite: true,
          });
          if (kaStay && kaStay.length >= 4) {
            this._emit(
              'status',
              `ตรวจพบสัญญาณ ${bootHeader} ค้างพร้อมเขียน — เลี้ยง Bootloader ต่อเนื่อง...`
            );
            this._setActiveHeader(bootHeader);
            await this._delay(60);
          } else {
            this._emit('status', `ปรับชุดหัวออโต้ (0x72 ↔ ${bootHeader}): เตรียมเข้าโหมดเขียน...`);
            await this._doInit(true);
            await this._delay(60);
          }
        } else {
          this._emit('status', `ปรับชุดหัวออโต้ (0x72 ↔ ${bootHeader}): เตรียมเข้าโหมดเขียน...`);
          await this._doInit(true);
          await this._delay(60);
        }
      } else {
        this._emit('status', `ปรับชุดหัวออโต้ (Recovery → ${bootHeader}): ปลุกกล่องหลับ...`);
        try {
          await this._setBreak(true);
          await this._delay(75);
          await this._setBreak(false);
        } catch {
          // Continue even if adapter doesn't support hardware break
        }
        await this._purge();
        await this._delay(130);
        await this._send(bootKeepAlive, bootKeepAlive.length, 0, 280);
        this._setActiveHeader(bootHeader);
        await this._delay(100);
      }

      let pre = isShin
        ? await this._shindengenPreWrite(data, et, recovery)
        : await this._keihinPreWrite(recovery, data.length);
      if (!pre && !recovery && !this._abort && this.L.isOpen) {
        this._hadError = false;
        this._emit(
          'status',
          `กล่องไม่ตอบสนองโหมดปกติ — เลี้ยงสัญญาณ ${bootHeader} กันหลับและสลับเข้า Recovery Mode กู้กล่องทันที...`
        );
        try {
          await this._setBreak(true);
          await this._delay(75);
          await this._setBreak(false);
        } catch {
          // Hardware break might not be supported on all adapters
        }
        await this._purge();
        await this._delay(130);
        await this._send(bootKeepAlive, bootKeepAlive.length, 0, 300);
        this._setActiveHeader(bootHeader);
        await this._delay(100);
        pre = isShin
          ? await this._shindengenPreWrite(data, et, true)
          : await this._keihinPreWrite(true, data.length);
      }
      if (!pre) {
        // Hold bootloader awake with matching 0x7E/0x7C Keep-Alive if port is still open
        if (!this._abort && this.L.isOpen) {
          await this._send(bootKeepAlive, bootKeepAlive.length, 0, 280);
          this._setActiveHeader(bootHeader);
        }
        this._emit('complete', false);
        return false;
      }
      const effectiveSoHex = startOff.toString(16).toUpperCase();
      const analysis = analyzeBinSkipBlocks(data, effectiveSoHex, this.ecmId);
      if (skipBlankBlocks && analysis.supportsSkip) {
        this._emit(
          'status',
          `โหมดข้ามบล็อกว่าง (0xFF): เขียน ${analysis.writeBlocks.toLocaleString()} / ${analysis.totalBlocks.toLocaleString()} บล็อก · ข้าม ${analysis.blankBlocks.toLocaleString()} บล็อก (ประหยัด ~${analysis.savedPercent}%)`
        );
      } else {
        this._emit(
          'status',
          `โหมดอัดเต็มทุกบล็อก: เขียน ${analysis.totalBlocks.toLocaleString()} บล็อก (ไม่ข้าม 0xFF)`
        );
      }
      this._emit('status', 'กำลังเขียนข้อมูล...');
      let ok = await this._writeFlash(data, startOff, et, skipBlankBlocks);

      // Mid-flash stall / voltage drop recovery: keep bootloader alive and switch immediately into recovery flash
      if (!ok && !this._abort && this.L.isOpen) {
        this._hadError = false;
        this._emit(
          'status',
          `⚠ สัญญาณสะดุดกลางทาง — เลี้ยงสัญญาณ ${bootHeader} กันกล่องหลับและสลับกู้กล่องทันที (Auto-Recovery)...`
        );
        await this._purge();
        await this._send(bootKeepAlive, bootKeepAlive.length, 0, 300);
        this._setActiveHeader(bootHeader);
        await this._delay(120);

        const recPre = isShin
          ? await this._shindengenPreWrite(data, et, true)
          : await this._keihinPreWrite(true, data.length);
        if (recPre) {
          this._emit('status', 'เข้าสู่โหมดกู้กล่องสำเร็จ — กำลังอัดซ้ำอัตโนมัติ...');
          ok = await this._writeFlash(data, startOff, et, skipBlankBlocks);
        }
        if (!ok && !this._abort && this.L.isOpen) {
          await this._send(bootKeepAlive, bootKeepAlive.length, 0, 300);
          this._setActiveHeader(bootHeader);
        }
      }

      if (ok) {
        flashCompletedOk = true;
        this._emit('status', 'เขียนเสร็จ!');
        this._emit('complete', true);
      } else {
        if (this._abort) this._emit('error', 'ยกเลิกแล้ว');
        else if (!this._hadError) this._emit('error', `เขียนล้มเหลว (เลี้ยงสัญญาณ ${bootHeader} กันกล่องหลับไว้แล้ว)`);
        this._emit('complete', false);
      }
      return ok;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!this._abort && this.L.isOpen) {
        try {
          const isShinCatch = this.ecuType >= 3 || this.manufacturerHint === 'SHINDENGEN';
          const kaCatch = isShinCatch
            ? b([124, 6, 2, 1, 0, 123])
            : b([126, 6, 1, 1, 0, 122]);
          await this._send(kaCatch, kaCatch.length, 0, 260);
          this._setActiveHeader(isShinCatch ? '0x7C' : '0x7E');
        } catch {
          // ignore recovery pulse error
        }
      }
      this._emit('error', 'เขียนล้มเหลว: ' + msg);
      this._emit('complete', false);
      return false;
    } finally {
      this.stopKeepAlive();
      this._isFlashing = false;
      this._liveTableMode = null;
      if (this._headerMode === 'auto' && flashCompletedOk) {
        this._setActiveHeader('0x72');
      }
    }
  }

  // ---- Keihin: enter write mode, 10s wall-clock wait, erase & erase-poll (matches Form1.cs) ----
  private async _keihinPreWrite(recovery = false, binSize = 65536): Promise<boolean> {
    await this._purge();
    const I1 = b([125, 8, 1, 2, 80, 71, 77, 148]);
    const I2 = b([125, 8, 1, 3, 45, 70, 73, 187]);
    const C2 = b([126, 5, 1, 2, 122]);
    const C3 = b([126, 7, 1, 3, 0, 0, 119]);
    const C11 = b([126, 11, 1, 11, 0, 0, 0, 255, 255, 255, 110]);
    const C14 = b([126, 7, 1, 14, 1, 144, 219]);
    const ERASE = b([126, 6, 1, 4, 255, 120]);
    const START = b([126, 5, 1, 5, 119]);
    const KA = b([126, 6, 1, 1, 0, 122]);
    const isSmallKeihin = binSize > 0 && binSize <= 65536;

    let i1Ok = recovery;
    let i2Ok = recovery;
    let kaOk = false;
    let c2Ok = false;
    let c3Ok = false;
    let c11Ok = false;
    let c14Ok = false;

    if (!recovery) {
      this._emit('status', 'ส่งคำสั่งเข้าโหมดเขียน Keihin (0x7D)...');
      let r1 = await this._send(I1, I1.length, 0, 500, { tracePreWrite: true });
      if (!r1 && !this._abort) {
        await this._delay(200);
        await this._doInit(true);
        r1 = await this._send(I1, I1.length, 0, 500, { tracePreWrite: true });
      }
      i1Ok = Boolean(r1 && r1.length >= 4);
      await this._delay(30);
      let r2 = await this._send(I2, I2.length, 0, 500, { tracePreWrite: true });
      if (!r2 && !this._abort) {
        await this._delay(120);
        r2 = await this._send(I2, I2.length, 0, 500, { tracePreWrite: true });
      }
      i2Ok = Boolean(r2 && r2.length >= 4);
      if (!i1Ok && !i2Ok) {
        this._emit('status', '⚠ กล่องไม่ตอบคำสั่ง I1/I2 (0x7D) — รอจังหวะ 10 วินาทีและลองเข้าโหมด 0x7E ต่อ');
      }
      await this._delay(isSmallKeihin ? 100 : 200);
    } else {
      const kaPre = await this._send(KA, KA.length, 0, 450, { tracePreWrite: true });
      if (kaPre && kaPre.length >= 4) {
        kaOk = true;
      } else {
        // Always wake 0x72 and send I1 & I2 even in Recovery when ECU is not yet in 0x7E bootloader (matches Shindengen flow)
        this._emit('status', 'ส่งคำสั่งปลุก Keihin Bootloader (0x72 → 0x7D)...');
        await this._doInit(true);
        let r1 = await this._send(I1, I1.length, 0, 500, { tracePreWrite: true });
        if (!r1 && !this._abort) {
          await this._delay(200);
          r1 = await this._send(I1, I1.length, 0, 500, { tracePreWrite: true });
        }
        i1Ok = Boolean(r1 && r1.length >= 4);
        await this._delay(30);
        let r2 = await this._send(I2, I2.length, 0, 500, { tracePreWrite: true });
        if (!r2 && !this._abort) {
          await this._delay(120);
          r2 = await this._send(I2, I2.length, 0, 500, { tracePreWrite: true });
        }
        i2Ok = Boolean(r2 && r2.length >= 4);
        await this._delay(isSmallKeihin ? 100 : 200);
      }
    }
    this._setActiveHeader('0x7E');

    // Exact 10-second wall-clock security timer (clean wait without interrupting ECU bootloader timer — matches proven Shindengen flow)
    const cdStart = Date.now();
    for (let i = 0; i < 10; i++) {
      if (this._abort) {
        this._emit('error', 'ยกเลิก');
        return false;
      }
      const remain = 10 - i;
      this._emit(
        'status',
        (recovery ? 'กู้กล่อง Keihin (Recovery)... ' : 'เตรียมกล่อง Keihin... ') + remain + 's'
      );
      this._emit('progress', { countdown: remain, phase: 'pre-write' });
      const due = cdStart + (i + 1) * 1000;
      while (Date.now() < due) {
        if (this._abort) {
          this._emit('error', 'ยกเลิก');
          return false;
        }
        await this._delay(Math.min(100, Math.max(1, due - Date.now())));
      }
    }
    this._emit('progress', { countdown: 0, phase: 'pre-write' });
    await this._delay(isSmallKeihin ? 150 : 300);

    if (!kaOk) {
      const kaAfterWait = await this._send(KA, KA.length, 0, 450, { tracePreWrite: true });
      if (kaAfterWait && kaAfterWait.length >= 4) kaOk = true;
    }

    this._emit('status', 'เตรียมปลดล็อกหน่วยความจำ Keihin...');
    const runSecuritySeq = async () => {
      // Retry C2 up to 4 times if ECU replies 0xF0 (10s timer still has 1 tick left — Form1.cs:8281)
      for (let c2Try = 0; c2Try < 4 && !this._abort; c2Try++) {
        const rC2 = await this._send(C2, C2.length, 0, 500, { tracePreWrite: true });
        if (rC2 && rC2.length >= 4) {
          c2Ok = true;
          if (rC2[3] !== 0xf0) break;
        }
        await this._delay(120);
      }
      const rC3 = await this._send(C3, C3.length, 0, 500, { tracePreWrite: true });
      if (rC3 && rC3.length >= 4) c3Ok = true;
      const kaMid1 = await this._send(KA, KA.length, 0, 350, { tracePreWrite: true });
      if (kaMid1 && kaMid1.length >= 4) kaOk = true;
      const rC11 = await this._send(C11, C11.length, 0, 500, { tracePreWrite: true });
      if (rC11 && rC11.length >= 4) c11Ok = true;
      const kaMid2 = await this._send(KA, KA.length, 0, 350);
      if (kaMid2 && kaMid2.length >= 4) kaOk = true;
      const rC14 = await this._send(C14, C14.length, 0, 600, { tracePreWrite: true });
      if (rC14 && rC14.length >= 4) c14Ok = true;
    };

    await runSecuritySeq();
    await this._delay(50);

    this._emit('status', 'กำลังลบหน่วยความจำ Keihin (ห้ามปิดกุญแจ)...');
    let eraseAccepted = false;
    let lastEraseRep: Uint8Array | null = null;
    for (let eraseTry = 0; eraseTry < 3 && !this._abort; eraseTry++) {
      const rep = await this._send(ERASE, ERASE.length, 0, 1500, { tracePreWrite: true });
      lastEraseRep = rep;
      if (rep && rep.length >= 4 && rep[3] === 0) {
        eraseAccepted = true;
        break;
      }
      if (rep && rep.length >= 4 && rep[3] === 250) {
        // Retry once with full security seq before giving up on 0xFA
        if (eraseTry === 0) {
          await this._delay(250);
          await this._send(KA, KA.length, 0, 400, { tracePreWrite: true });
          await runSecuritySeq();
          await this._delay(60);
          continue;
        }
        break;
      }
      await this._delay(180);
      await this._purge();
      const kaRetry = await this._send(KA, KA.length, 0, 350, { tracePreWrite: true });
      if (kaRetry && kaRetry.length >= 4) kaOk = true;
      if (eraseTry === 1) {
        await runSecuritySeq();
      }
    }

    const stageSummary = recovery
      ? `KA:${kaOk ? 'OK' : 'NO'} C2:${c2Ok ? 'OK' : 'NO'} C3:${c3Ok ? 'OK' : 'NO'} C11:${c11Ok ? 'OK' : 'NO'} C14:${c14Ok ? 'OK' : 'NO'}`
      : `I1:${i1Ok ? 'OK' : 'NO'} I2:${i2Ok ? 'OK' : 'NO'} KA:${kaOk ? 'OK' : 'NO'} C2:${c2Ok ? 'OK' : 'NO'} C14:${c14Ok ? 'OK' : 'NO'}`;

    if (!eraseAccepted) {
      const errDetail = !lastEraseRep
        ? 'ECU ไม่ตอบสนอง/Timeout'
        : lastEraseRep[3] === 250
        ? 'ECU ติดล็อก (0xFA Locked — ต้องใช้ Recovery Mode)'
        : `รหัส 0x${(lastEraseRep[3] ?? 0).toString(16).toUpperCase()}`;
      this._emit(
        'error',
        `ลบล้มเหลว (Keihin Erase Error) เช็กโวลต์แบตเตอรี่ (${errDetail} · ${stageSummary})`
      );
      return false;
    }

    // Poll 7E 05 01 05 77 until ECU reports Erase Complete (r[3] === 0) — exact Form1.cs:8320-8362!
    const initEraseWaitMs = isSmallKeihin ? 250 : 2000;
    const waitDeadline = Date.now() + initEraseWaitMs;
    while (Date.now() < waitDeadline) {
      if (this._abort) {
        this._emit('error', 'ยกเลิก');
        return false;
      }
      await this._delay(Math.min(100, Math.max(1, waitDeadline - Date.now())));
    }

    let eraseOk = false;
    let gotPollReply = false;
    let lastPollStatus = 0;
    let blockErrorReplies = 0;
    const maxErasePolls = binSize >= 524288 ? 55 : isSmallKeihin ? 60 : 35;
    const erasePollSleepMs = isSmallKeihin ? 100 : 350;
    const erasePollTimeoutMs = isSmallKeihin ? 300 : 500;

    for (let poll = 0; poll < maxErasePolls && !this._abort; poll++) {
      const pollRep = await this._send(START, START.length, 0, erasePollTimeoutMs, {
        tracePreWrite: poll === 0 || poll % 10 === 0,
      });
      if (pollRep && pollRep.length >= 4) {
        gotPollReply = true;
        lastPollStatus = pollRep[3];
        if (lastPollStatus === 0) {
          eraseOk = true;
          break;
        }
        if (lastPollStatus === 250) {
          blockErrorReplies++;
          if (blockErrorReplies >= 8) break;
        } else {
          blockErrorReplies = 0;
        }
      }
      await this._delay(erasePollSleepMs);
    }

    if (eraseOk) {
      this._emit('status', 'ลบข้อมูลแฟลช Keihin สำเร็จ — พร้อมอัดไฟล์');
      await this._send(KA, KA.length, 0, 400);
      return true;
    }

    this._emit(
      'error',
      gotPollReply && lastPollStatus === 250
        ? `ลบแฟลชล้มเหลว (Block Error 0xFA) — ปิด-เปิดกุญแจแล้วใช้ Recovery Mode · ${stageSummary}`
        : `ลบแฟลช Keihin ไม่สำเร็จ (${gotPollReply ? `รหัส 0x${lastPollStatus.toString(16).toUpperCase()}` : 'Timeout'} · ${stageSummary})`
    );
    return false;
  }

  private _shindengenContext(): ShindengenFlashContext {
    const self = this;
    return {
      get isAbort() {
        return self._abort;
      },
      get headerMode() {
        return self._headerMode;
      },
      send: (cmdBuf, echoLen, preDelay, timeoutMs, options) =>
        this._send(cmdBuf, echoLen, preDelay, timeoutMs, options),
      delay: (ms) => this._delay(ms),
      purge: () => this._purge(),
      setBreak: (on) => this._setBreak(on),
      setActiveHeader: (header) => this._setActiveHeader(header),
      csHonda: (buf, len, start) => this._csHonda(buf, len, start),
      emitStatus: (msg) => this._emit('status', msg),
      emitError: (msg) => this._emit('error', msg),
      emitProgress: (progress) => this._emit('progress', progress),
    };
  }

  // ---- Shindengen: seed-key unlock, then erase, start ----
  private async _shindengenPreWrite(
    bin: Uint8Array,
    et: number,
    recovery = false
  ): Promise<boolean> {
    return await shindengenPreWrite(this._shindengenContext(), bin, et, recovery);
  }

  // ---- block write loop + finalize (Keihin & Shindengen — matches Form1.cs WriteFlash) ----
  private async _writeFlash(
    data: Uint8Array,
    startOff: number,
    et: number,
    skipBlankBlocksOpt = false
  ): Promise<boolean> {
    const len = data.length;
    const isShin = et >= 3;
    const isLargeKeihin = !isShin && len >= 262144;
    let chunkSize = 128;
    let addrStep = 8;
    let addr = startOff / 16;
    let nextAddr = 0;
    let chunk = 0;
    let chunks = Math.floor(len / 128);
    let skipBlanks = Boolean(skipBlankBlocksOpt);
    let interBlockDelayMs = 0;
    const pkt = new Uint8Array(256);
    pkt[0] = 126;
    pkt[1] = 139;
    pkt[2] = 1;
    pkt[3] = 6;
    const blank = new Uint8Array(128).fill(255);
    let preDelay = 0;
    if (et === 1) {
      chunkSize = 64;
      addrStep = 4;
      chunks = Math.floor(len / 64);
      pkt[0] = 126;
      pkt[1] = 75;
      pkt[2] = 1;
      pkt[3] = 6;
      skipBlanks = false;
    } else if (et === 2 || isLargeKeihin) {
      skipBlanks = false;
      if (len >= 524288) interBlockDelayMs = 4;
    } else if (isShin) {
      const shinCfg = shindengenConfigureWritePacket(
        pkt,
        startOff,
        chunkSize,
        skipBlankBlocksOpt,
        et
      );
      chunk = shinCfg.chunk;
      skipBlanks = shinCfg.skipBlanks;
      preDelay = shinCfg.preDelay;
      interBlockDelayMs = shinCfg.interBlockDelayMs;
    }
    const startChunk = chunk;
    let totalBlocks = Math.max(0, chunks - startChunk);
    let writtenBlocks = 0;
    let skippedBlocks = 0;

    // For Shindengen V850E2, allow skipping leading 0xFF blocks after startOff
    if (skipBlanks && et === 3 && chunk < chunks) {
      let nonBlankIdx = chunk;
      while (nonBlankIdx < chunks) {
        const o = nonBlankIdx * chunkSize;
        if (!u8eq(data.subarray(o, o + chunkSize), blank)) break;
        nonBlankIdx++;
      }
      if (nonBlankIdx > chunk && nonBlankIdx < chunks) {
        const leadSkip = nonBlankIdx - chunk;
        addr += leadSkip * addrStep;
        chunk = nonBlankIdx;
        skippedBlocks += leadSkip;
      }
    }

    const keihinFlush = b([126, 5, 1, 7, 117]);
    const bootPing = isShin
      ? b([124, 6, 2, 1, 0, 123]) // 0x7C Shindengen
      : b([126, 6, 1, 1, 0, 122]); // 0x7E Keihin
    const maxBusy = isShin || isLargeKeihin ? 60 : 40;
    const maxBlockRetry = isLargeKeihin ? 5 : 4;
    const maxNoReplyRetry = 12;

    const t0 = Date.now();
    let lastProg = 0;
    let busyCount = 0;
    let blockRetry = 0;
    let noReplyRetry = 0;

    while (chunk < chunks) {
      if (this._abort) {
        this._emit('error', 'ยกเลิกที่ chunk ' + chunk + '/' + chunks);
        return false;
      }
      pkt[4] = (addr >> 8) & 255;
      pkt[5] = addr & 255;
      pkt.set(data.subarray(chunk * chunkSize, chunk * chunkSize + chunkSize), 6);

      // Compute jump target in local vars so a failed send retry never corrupts chunk/addr
      let nextChunk = chunk + 1;
      let skippedHere = 0;
      if (skipBlanks) {
        let adv = false;
        for (let k = 1; k < chunks - chunk; k++) {
          const o = (chunk + k) * chunkSize;
          const slice = data.subarray(o, o + chunkSize);
          if (!u8eq(slice, blank)) {
            nextAddr = addr + k * addrStep;
            nextChunk = chunk + k;
            skippedHere = k - 1;
            adv = true;
            break;
          }
          if (chunk + k + 1 === chunks) {
            nextChunk = chunks;
            skippedHere = k;
          }
        }
        if (!adv) {
          nextAddr = nextChunk >= chunks ? 0 : addr + addrStep;
        }
      } else {
        nextAddr = addr + addrStep;
      }
      if (nextChunk >= chunks) nextAddr = 0;
      const tail = 6 + chunkSize;
      pkt[tail] = (nextAddr >> 8) & 255;
      pkt[tail + 1] = nextAddr & 255;
      pkt[tail + 2] = this._cs8(pkt, chunkSize + 4, 4);
      pkt[tail + 3] = this._csHonda(pkt, chunkSize + 4, 4);
      pkt[tail + 4] = this._csHonda(pkt, pkt[1] - 1, 0);

      const writeTimeoutMs =
        isShin || isLargeKeihin ? 1500 : pkt[1] >= 100 ? 1000 : 600;
      const reply = await this._send(pkt, pkt[1], preDelay, writeTimeoutMs);

      if (reply) {
        noReplyRetry = 0;
        if (reply[1] === 5) {
          busyCount = 0;
          blockRetry = 0;
          if (chunkSize === 64 && (chunk + 1) % 2 === 0) {
            await this._send(keihinFlush, keihinFlush[1], 0, 500);
            await this._delay(100);
          }
          addr = nextAddr;
          chunk = nextChunk;
          writtenBlocks += 1;
          skippedBlocks += skippedHere;

          const el = Date.now() - t0;
          if (el - lastProg > 30 || chunk >= chunks) {
            lastProg = el;
            const sent = Math.max(0, (chunk - startChunk) * chunkSize);
            const total = Math.max(chunkSize, totalBlocks * chunkSize);
            const pct = Math.min(1, sent / total);
            const secs = el / 1000;
            const actualBytesWritten = writtenBlocks * chunkSize;
            const spd = secs > 0.1 ? actualBytesWritten / 1024 / secs : 0;
            const remainingBytes = Math.max(0, total - sent);
            const effectiveRateKbs = secs > 0.1 ? sent / 1024 / secs : 0;
            const eta =
              pct > 0.001 && effectiveRateKbs > 0
                ? remainingBytes / 1024 / effectiveRateKbs
                : 0;
            this._emit('progress', {
              phase: 'writing',
              bytesSent: sent,
              totalBytes: total,
              percentage: pct,
              speedKbs: spd,
              etaSeconds: eta,
              elapsedSeconds: secs,
              writtenBlocks,
              skippedBlocks,
              totalBlocks,
              skipBlankBlocks: skipBlanks,
            });
          }
          if (interBlockDelayMs > 0 && chunk < chunks) {
            await this._delay(interBlockDelayMs);
          }
          continue;
        }

        if (reply[1] === 7) {
          if (skipBlanks && skippedHere > 0 && blockRetry === 0 && busyCount === 0) {
            skipBlanks = false;
            blockRetry++;
            this._emit(
              'status',
              'กล่องไม่รองรับการกระโดดบล็อกที่ช่วงนี้ — สลับไปเขียนเรียงลำดับอัตโนมัติ'
            );
            continue;
          }
          // Normal Flash-pump BUSY (reply[1] === 7 && reply[4] === 0 && reply[5] === 0)
          if (reply[4] === 0 && reply[5] === 0 && busyCount < maxBusy) {
            busyCount++;
            await this._delay(isShin ? 40 : 30);
            continue;
          }
        }

        // Transient block error / unexpected reply -> purge & retry up to maxBlockRetry (Form1.cs:6462)
        if (blockRetry < maxBlockRetry) {
          blockRetry++;
          busyCount = 0;
          await this._purge();
          await this._delay(150);
          continue;
        }
        this._emit(
          'error',
          `ECU ปฏิเสธการเขียนที่บล็อก ${chunk}/${chunks} (len=${reply.length}, b1=${reply[1]}, b3=${reply[3]})`
        );
        return false;
      }

      // No reply from ECU
      if (!isShin && et === 0 && chunk === 0 && chunkSize === 128) {
        chunkSize = 64;
        addrStep = 4;
        chunks = Math.floor(len / 64);
        totalBlocks = Math.max(0, chunks - startChunk);
        addr = startOff / 16;
        skipBlanks = false;
        noReplyRetry = 0;
        pkt[0] = 126;
        pkt[1] = 75;
        pkt[2] = 1;
        pkt[3] = 6;
        continue;
      }

      noReplyRetry++;
      if (noReplyRetry > maxNoReplyRetry) {
        this._emit('error', `เขียนล้มเหลวที่บล็อก ${chunk}/${chunks} — หมดเวลาเชื่อมต่อ`);
        return false;
      }
      if (noReplyRetry % 3 === 0) {
        await this._purge();
        await this._delay(isShin ? 100 : 80);
        await this._send(bootPing, bootPing.length, 0, 450);
        await this._delay(isShin ? 60 : 40);
      } else {
        await this._delay(isShin || isLargeKeihin ? 80 : 50);
      }
    }

    if (skippedBlocks > 0) {
      this._emit(
        'status',
        `เขียนบล็อกข้อมูล ${writtenBlocks.toLocaleString()} บล็อก · ข้ามบล็อกว่าง (0xFF) ${skippedBlocks.toLocaleString()} บล็อก`
      );
    } else {
      this._emit(
        'status',
        `เขียนครบทั้งหมด ${writtenBlocks.toLocaleString()} บล็อก`
      );
    }

    // Finalize & commit flash checksum
    if (isShin) {
      return await shindengenFinalizeWrite(this._shindengenContext(), preDelay);
    } else {
      const KA = b([126, 6, 1, 1, 0, 122]);
      const CMD_08 = b([126, 5, 1, 8, 116]);
      const CMD_09 = b([126, 5, 1, 9, 115]);
      const CMD_0A = b([126, 5, 1, 10, 114]);
      const CMD_0C = b([126, 5, 1, 12, 112]);
      const CMD_0D = b([126, 5, 1, 13, 111]);

      this._emit('status', 'กำลังยืนยันข้อมูลและรีเซ็ตกล่อง Keihin (100%)...');
      if (chunkSize === 64) {
        await this._send(keihinFlush, keihinFlush.length, 0, 500);
        await this._delay(100);
      }
      if (this._abort) return false;

      const isKeihin48or64Finish = et === 0 && chunkSize === 128 && (len === 49152 || len === 65536);
      if (isKeihin48or64Finish) {
        await this._send(CMD_08, CMD_08.length, 0, 500);
        await this._delay(60);
        for (let p5 = 0; p5 < 12 && !this._abort; p5++) {
          await this._send(KA, KA.length, 0, 300);
          const r09 = await this._send(CMD_09, CMD_09.length, 0, 300);
          if (r09 && r09.length >= 4 && r09[3] === 0) break;
          await this._delay(50);
        }
        if (this._abort) return false;
        await this._delay(30);
        await this._send(KA, KA.length, 0, 300);
        await this._send(CMD_0A, CMD_0A.length, 0, 500);
        await this._delay(60);
        for (let p7 = 0; p7 < 12 && !this._abort; p7++) {
          await this._send(KA, KA.length, 0, 300);
          const r0C = await this._send(CMD_0C, CMD_0C.length, 0, 300);
          if (r0C && r0C.length >= 4 && r0C[3] === 0) break;
          await this._delay(50);
        }
        if (this._abort) return false;
        await this._delay(30);
        await this._send(KA, KA.length, 0, 300);
        await this._send(CMD_0D, CMD_0D.length, 0, 800);
      } else {
        await this._send(CMD_08, CMD_08.length, 0, 600);
        await this._delay(1000);
        if (this._abort) return false;
        await this._send(KA, KA.length, 0, 400);
        await this._send(CMD_09, CMD_09.length, 0, 600);
        await this._delay(1000);
        if (this._abort) return false;
        await this._send(KA, KA.length, 0, 400);
        await this._send(CMD_0A, CMD_0A.length, 0, 600);
        await this._delay(1000);
        if (this._abort) return false;
        await this._send(KA, KA.length, 0, 400);
        await this._send(CMD_0C, CMD_0C.length, 0, 600);
        await this._delay(1000);
        if (this._abort) return false;
        await this._send(KA, KA.length, 0, 400);
        await this._send(CMD_0D, CMD_0D.length, 0, 800);
      }
      if (this._abort) return false;

      const KEIHIN_TRANSFER_EXIT = b([0x7e, 0x05, 0x04, 0x01, 0x78]);
      const KEIHIN_ECU_RESET = b([0x7e, 0x05, 0x05, 0x01, 0x77]);
      await this._send(KEIHIN_TRANSFER_EXIT, KEIHIN_TRANSFER_EXIT.length, 0, 800);
      await this._delay(200);
      if (this._abort) return false;
      await this._send(KEIHIN_ECU_RESET, KEIHIN_ECU_RESET.length, 0, 800);

      this._emit('status', 'เขียนข้อมูลและปิดงานกล่อง Keihin สำเร็จ 100% ✓');
      return true;
    }
  }

  public applyAutoChecksum(
    bin: Uint8Array,
    checksumOffsetHex?: string
  ): { data: Uint8Array; ecuType: number; checksumOffset: string } {
    const det = this.detectEcuType(bin);
    const et = det.ecuType;
    const isShin = et >= 3;
    const auto = this.getAutoOffsets(bin);
    const coHex =
      checksumOffsetHex && !/^auto$/i.test(checksumOffsetHex)
        ? checksumOffsetHex
        : auto.checksumOffset;
    let resolvedCoHex = coHex;
    let csOff = parseInt(resolvedCoHex.replace(/^0x/i, ''), 16) || 0;
    if (!isShin) {
      if (/^auto$/i.test(resolvedCoHex) || csOff < 0 || csOff >= bin.length) {
        resolvedCoHex = auto.checksumOffset;
        const autoOff = parseInt(resolvedCoHex.replace(/^0x/i, ''), 16) || 0;
        csOff = autoOff >= 0 && autoOff < bin.length ? autoOff : 0;
      }
      csOff = normalizeKeihinChecksumOffset(csOff, bin.length);
      resolvedCoHex = csOff.toString(16).toUpperCase();
    }
    const data = isShin
      ? this._shindengenAutoChecksum(bin, et)
      : this._keihinAutoChecksum(bin, csOff);
    return { data, ecuType: et, checksumOffset: resolvedCoHex };
  }

  /**
   * HondaECU validate_checksum equivalent: verifies Keihin 8-bit or Shindengen 32-bit ROM checksum.
   */
  public validateChecksum(
    bin: Uint8Array,
    checksumOffsetHex?: string
  ): ChecksumValidationResult {
    const det = this.detectEcuType(bin);
    const et = det.ecuType;
    const isShin = et >= 3;
    const auto = this.getAutoOffsets(bin);
    const coHex =
      checksumOffsetHex && !/^auto$/i.test(checksumOffsetHex)
        ? checksumOffsetHex
        : auto.checksumOffset;

    if (isShin) {
      return shindengenValidateChecksum(bin, et);
    }

    const rawOff = parseInt(coHex.replace(/^0x/i, ''), 16);
    const csOff = normalizeKeihinChecksumOffset(
      Number.isFinite(rawOff) ? rawOff : -1,
      bin.length
    );
    let sumWithout = 0;
    for (let i = 0; i < bin.length; i++) {
      if (i !== csOff) sumWithout = (sumWithout + bin[i]) & 255;
    }
    const currentByte = bin[csOff] ?? 0;
    const expectedByte = (256 - sumWithout) & 255;
    const valid = ((sumWithout + currentByte) & 255) === 0;
    const offsetStr = '0x' + csOff.toString(16).toUpperCase();
    const curHex = '0x' + currentByte.toString(16).toUpperCase().padStart(2, '0');
    const expHex = '0x' + expectedByte.toString(16).toUpperCase().padStart(2, '0');
    return {
      valid,
      ecuType: et,
      isShindengen: false,
      checksumOffsetHex: offsetStr,
      currentHex: curHex,
      expectedHex: expHex,
      message: valid
        ? `Checksum Keihin ถูกต้อง ✓ (${curHex} @ ${offsetStr})`
        : `Checksum Keihin ไม่ตรง! ปัจจุบัน ${curHex} ควรเป็น ${expHex} (@ ${offsetStr})`,
    };
  }

  /**
   * HondaECU fix_checksum equivalent: recalculates checksum and returns updated BIN + before/after validation.
   */
  public fixChecksum(
    bin: Uint8Array,
    checksumOffsetHex?: string
  ): {
    fixedBytes: Uint8Array;
    changed: boolean;
    beforeValidation: ChecksumValidationResult;
    afterValidation: ChecksumValidationResult;
  } {
    const beforeValidation = this.validateChecksum(bin, checksumOffsetHex);
    const { data } = this.applyAutoChecksum(bin, checksumOffsetHex);
    const changed = !u8eq(bin, data);
    const afterValidation = this.validateChecksum(data, checksumOffsetHex);
    return { fixedBytes: data, changed, beforeValidation, afterValidation };
  }

  /**
   * HondaECU `read` equivalent (--rom-size in KB, default 256 KB):
   * Attempts K-Line ROM read via Honda 0x82 memory read commands (32-bit & 24-bit addressing).
   * Note: Factory read-protected ECUs (most Thai Honda Wave/Click/PCX & Shindengen) reject read commands.
   */
  async readFlashRom({
    romSizeKb = 256,
    checksumOffsetHex = 'auto',
    debug,
  }: {
    romSizeKb?: number;
    checksumOffsetHex?: string;
    debug?: boolean;
  } = {}): Promise<ReadRomResult> {
    if (typeof debug === 'boolean') {
      this._debugMode = debug;
    }
    if (this._isFlashing) {
      return { ok: false, bytes: null, message: 'กำลังทำงานกับกล่อง ECU อยู่' };
    }
    if (!this.L.isOpen) {
      const msg = 'ยังไม่เชื่อมต่อสาย OTG K-Line';
      this._emit('error', msg);
      return { ok: false, bytes: null, message: msg };
    }

    const totalBytes = Math.max(16, Math.round(romSizeKb)) * 1024;
    this._isFlashing = true;
    this._abort = false;
    this._hadError = false;

    try {
      this._emit('status', `เริ่มโหมด Read ROM (${romSizeKb} KB / ${totalBytes.toLocaleString()} bytes)...`);
      const okInit = await this._doInit();
      if (!okInit) {
        const msg = 'ปลุกกล่องไม่สำเร็จ — เช็กสวิตช์กุญแจ ON และสาย K-Line';
        this._emit('error', msg);
        return { ok: false, bytes: null, message: msg };
      }

      await this._send(b([0xfe, 0x04, 0x72, 0x8c]));
      await this._send(b([0x72, 0x05, 0x00, 0xf0, 0x99]));

      type ReadProto = 'cmd82_32bit' | 'cmd82_24bit';
      let activeProto: ReadProto | null = null;
      const chunkLen = 16;

      // Probe 32-bit memory read frame: [0x82, 0x0A, 0x82, 0x00, a3, a2, a1, a0, size, cs]
      const probe32 = b([0x82, 0x0a, 0x82, 0x00, 0x00, 0x00, 0x00, 0x00, chunkLen, 0]);
      probe32[9] = this._csHonda(probe32, 9, 0);
      const r32 = await this._send(probe32, 10, 10, 260);
      if (r32 && r32.length >= chunkLen + 5 && r32[3] !== 0x7f && r32[3] !== 0xfa) {
        activeProto = 'cmd82_32bit';
      }

      // Fallback probe 24-bit memory read frame: [0x82, 0x09, 0x82, 0x00, a2, a1, a0, size, cs]
      if (!activeProto) {
        const probe24 = b([0x82, 0x09, 0x82, 0x00, 0x00, 0x00, 0x00, chunkLen, 0]);
        probe24[8] = this._csHonda(probe24, 8, 0);
        const r24 = await this._send(probe24, 9, 10, 260);
        if (r24 && r24.length >= chunkLen + 5 && r24[3] !== 0x7f && r24[3] !== 0xfa) {
          activeProto = 'cmd82_24bit';
        }
      }

      if (!activeProto) {
        const msg =
          'กล่อง ECU ปฏิเสธคำสั่งดูดไฟล์ ROM (Read-Protected หรือ Shindengen ล็อกการอ่านผ่าน K-Line — รองรับเฉพาะ Write/Recover หรือกล่อง Keihin ที่เปิด Read)';
        this._emit('error', msg);
        return { ok: false, bytes: null, message: msg };
      }

      this._emit('status', `ECU ตอบรับคำสั่ง Read (${activeProto}) — กำลังดูดข้อมูล ${romSizeKb} KB...`);
      const out = new Uint8Array(totalBytes);
      const t0 = Date.now();
      let offset = 0;
      let retries = 0;
      let lastProg = 0;

      while (offset < totalBytes) {
        if (this._abort) {
          const msg = `ยกเลิกการดูดไฟล์ที่ ${(offset / 1024).toFixed(1)} KB`;
          this._emit('error', msg);
          return { ok: false, bytes: null, message: msg };
        }

        const reqLen = Math.min(chunkLen, totalBytes - offset);
        const cmd =
          activeProto === 'cmd82_32bit'
            ? b([
                0x82,
                0x0a,
                0x82,
                0x00,
                (offset >>> 24) & 0xff,
                (offset >>> 16) & 0xff,
                (offset >>> 8) & 0xff,
                offset & 0xff,
                reqLen,
                0,
              ])
            : b([
                0x82,
                0x09,
                0x82,
                0x00,
                (offset >>> 16) & 0xff,
                (offset >>> 8) & 0xff,
                offset & 0xff,
                reqLen,
                0,
              ]);
        cmd[cmd.length - 1] = this._csHonda(cmd, cmd.length - 1, 0);

        const reply = await this._send(cmd, cmd.length, 4, 260);
        const payloadOffset = reply && reply.length >= reqLen + 5 ? reply.length - 1 - reqLen : -1;
        if (reply && payloadOffset >= 4 && reply[3] !== 0x7f && reply[3] !== 0xfa) {
          out.set(reply.subarray(payloadOffset, payloadOffset + reqLen), offset);
          offset += reqLen;
          retries = 0;

          const el = Date.now() - t0;
          if (el - lastProg > 40 || offset === totalBytes) {
            lastProg = el;
            const pct = offset / totalBytes;
            const secs = el / 1000;
            const spd = secs > 0.1 ? offset / 1024 / secs : 0;
            const eta = pct > 0.001 && spd > 0 ? (totalBytes - offset) / 1024 / spd : 0;
            this._emit('progress', {
              phase: 'reading',
              bytesSent: offset,
              totalBytes,
              percentage: pct,
              speedKbs: spd,
              etaSeconds: eta,
              elapsedSeconds: secs,
            });
          }
        } else {
          retries++;
          if (retries > 4) {
            const msg = `ดูดไฟล์ไม่สำเร็จที่ offset 0x${offset.toString(16).toUpperCase()} — ECU หยุดตอบสนอง`;
            this._emit('error', msg);
            return { ok: false, bytes: null, message: msg };
          }
          await this._delay(40);
        }
      }

      const validation = this.validateChecksum(out, checksumOffsetHex);
      const okMsg = `ดูดไฟล์ ROM สำเร็จ ${(totalBytes / 1024).toFixed(0)} KB · ${validation.message}`;
      this._emit('status', okMsg);
      return {
        ok: true,
        bytes: out,
        validation,
        message: okMsg,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this._emit('error', `ดูดไฟล์ล้มเหลว: ${msg}`);
      return { ok: false, bytes: null, message: msg };
    } finally {
      this._isFlashing = false;
    }
  }
}

export function formatChecksumHexString(raw?: string | null): string {
  const val = (raw ?? '').trim();
  if (!val || /^auto$/i.test(val)) return 'auto';
  const stripped = val.replace(/^0x/i, '');
  if (/^[0-9a-f]+$/i.test(stripped)) {
    return `0x${stripped.toUpperCase()}`;
  }
  return val;
}

export function resolveAutoFlashParams(
  bin: Uint8Array,
  preferredChecksumHex?: string | null,
  ecuCodeHint?: string | null
): {
  romSizeKb: number;
  ecuType: number;
  startOffsetHex: string;
  checksumOffsetHex: string;
  modelLabel: string;
} {
  const probe = new HondaEcuFlasher({
    isOpen: false,
    rx: new Uint8Array(0),
    write: async () => {},
    purge: async () => {},
    setBreak: async () => {},
    clearRx: () => {},
  });
  const det = probe.detectEcuType(bin);
  const offsets = probe.getAutoOffsets(bin);
  const modelLabel = probe.readBinModelLabel(bin);
  const romSizeKb = Math.max(16, Math.round(bin.length / 1024));

  const prefFormatted = formatChecksumHexString(preferredChecksumHex);
  let resolvedCs = formatChecksumHexString(offsets.checksumOffset);

  if (det.ecuType >= 3) {
    const valRes = probe.validateChecksum(bin, 'auto');
    if (valRes.checksumOffsetHex && valRes.checksumOffsetHex !== 'N/A') {
      resolvedCs = formatChecksumHexString(valRes.checksumOffsetHex);
    } else if (prefFormatted !== 'auto') {
      resolvedCs = prefFormatted;
    } else {
      resolvedCs = 'auto';
    }
  } else if (prefFormatted !== 'auto' && prefFormatted !== '0x0') {
    resolvedCs = prefFormatted;
  } else {
    const sizeCandidateMap: Record<number, string> = {
      32768: '0x7FEF',
      49152: '0x9FEF',
      57344: '0xDFEF',
      131072: '0xB000',
      262144: '0x3FFF8',
      524288: '0x7FFF8',
      1048576: '0xFFFF8',
    };
    const candidate = sizeCandidateMap[bin.length];
    if (candidate) {
      resolvedCs = candidate;
    }
    if (ecuCodeHint || modelLabel) {
      const dbMatch =
        lookupEcmByPartCode(ecuCodeHint ?? '') ||
        lookupEcmByPartCode(modelLabel);
      if (dbMatch && dbMatch.entry.checksum_offset !== 'auto') {
        const dbOff = parseInt(dbMatch.entry.checksum_offset, 16);
        if (dbOff < bin.length) {
          const isDbSmallEcu = dbOff < 0x10000;
          if (bin.length >= 262144 && isDbSmallEcu) {
            // Keep candidate 0x3FFF8 / 0x7FFF8 for large Keihin binaries
          } else {
            resolvedCs = formatChecksumHexString(dbMatch.entry.checksum_offset);
          }
        }
      }
    }
  }

  const rawStart =
    det.ecuType >= 3
      ? det.startOffset || '10000'
      : offsets.startOffset && !/^auto$/i.test(offsets.startOffset)
        ? offsets.startOffset
        : '0';
  const resolvedStart = `0x${rawStart.replace(/^0x/i, '').toUpperCase()}`;

  return {
    romSizeKb,
    ecuType: det.ecuType,
    startOffsetHex: resolvedStart,
    checksumOffsetHex: resolvedCs,
    modelLabel,
  };
}

export function analyzeBinSkipBlocks(
  bin: Uint8Array,
  startOffsetHex?: string | null,
  ecmId?: string | null
): BinSkipAnalysis {
  const probe = new HondaEcuFlasher({
    isOpen: false,
    rx: new Uint8Array(0),
    write: async () => {},
    purge: async () => {},
    setBreak: async () => {},
    clearRx: () => {},
  });
  const modelLabel = probe.readBinModelLabel(bin);
  const dbEntry =
    (ecmId ? lookupEcmDatabase(ecmId) : undefined) ||
    (modelLabel ? lookupEcmByPartCode(modelLabel)?.entry : undefined);

  const det = probe.detectEcuType(bin);
  const et = det.ecuType;
  const isShin = et >= 3;
  const auto = probe.getAutoOffsets(bin);
  const soHex =
    startOffsetHex && !/^auto$/i.test(startOffsetHex)
      ? startOffsetHex
      : !isShin && dbEntry && dbEntry.type === 'KEIHIN' && dbEntry.start_offset !== 'auto'
      ? dbEntry.start_offset
      : auto.startOffset;
  let startOff = parseInt(soHex.replace(/^0x/i, ''), 16) || 0;
  if (isShin && (startOff < 0xa000 || (et !== 5 && startOff === 0x8000))) {
    startOff = resolveShindengenStartOffset(bin, et);
  }

  const blockSize = et === 1 ? 64 : 128;
  // Only small Keihin R8C (<256KB) and Shindengen V850E2 support safe 0xFF skip; RH850/H8C/M32R/large Keihin must write sequentially
  const supportsSkip = (et === 0 && bin.length < 262144) || et === 3;
  const chunks = Math.floor(bin.length / blockSize);
  const startChunk = et >= 3 ? Math.min(chunks, Math.floor(startOff / blockSize)) : 0;
  const totalBlocks = Math.max(0, chunks - startChunk);

  let blankBlocks = 0;
  if (supportsSkip && totalBlocks > 0) {
    for (let i = startChunk; i < chunks; i++) {
      // Keep et === 0 chunk 0 as writable probe block for 128/64-byte auto fallback
      if (et === 0 && i === startChunk) continue;
      const base = i * blockSize;
      let isBlank = true;
      for (let j = 0; j < blockSize; j++) {
        if (bin[base + j] !== 0xff) {
          isBlank = false;
          break;
        }
      }
      if (isBlank) blankBlocks++;
    }
  }

  const writeBlocks = Math.max(0, totalBlocks - blankBlocks);
  const skippedKb = Math.round((blankBlocks * blockSize) / 1024);
  const writeKb = Math.max(1, Math.round((writeBlocks * blockSize) / 1024));
  const savedPercent =
    totalBlocks > 0 ? Math.round((blankBlocks / totalBlocks) * 100) : 0;

  return {
    totalBlocks,
    blankBlocks,
    writeBlocks,
    blockSize,
    skippedKb,
    writeKb,
    savedPercent,
    supportsSkip,
  };
}

export type PreFlashMatchStatus =
  | 'MATCHED'
  | 'RECOVERY_READY'
  | 'MISMATCH'
  | 'UNVERIFIED';

export interface PreFlashMatchResult {
  status: PreFlashMatchStatus;
  blocked: boolean;
  isScooter: boolean;
  autoUnlockScooter: boolean;
  ecuMfg?: 'KEIHIN' | 'SHINDENGEN';
  binMfg: 'KEIHIN' | 'SHINDENGEN';
  ecuSeries?: string;
  binSeries?: string;
  ecuLabel: string;
  binLabel: string;
  reason: string;
}

function findByteSequence(bin: Uint8Array, sig: number[], maxScanLen = bin.length): boolean {
  const limit = Math.min(bin.length, maxScanLen) - sig.length;
  for (let i = 0; i <= limit; i++) {
    let ok = true;
    for (let j = 0; j < sig.length; j++) {
      if (bin[i + j] !== sig[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

export function detectRawBinEcuType(bin: Uint8Array): EcuDetectResult {
  const probe = new HondaEcuFlasher({
    isOpen: false,
    rx: new Uint8Array(0),
    write: async () => {},
    purge: async () => {},
    setBreak: async () => {},
    clearRx: () => {},
  });
  return probe.detectEcuType(bin);
}

export function verifyBinMatchesConnectedEcu(
  bin: Uint8Array | null | undefined,
  ctx: {
    ecmInfo?: AttachInfoResult | null;
    ecmId?: string;
    manufacturerHint?: 'KEIHIN' | 'SHINDENGEN' | null;
    binFileName?: string;
    binModelLabel?: string;
    forceRecovery?: boolean;
  } = {}
): PreFlashMatchResult {
  if (!bin || bin.length < 16384) {
    return {
      status: 'MISMATCH',
      blocked: true,
      isScooter: false,
      autoUnlockScooter: false,
      binMfg: 'KEIHIN',
      ecuLabel: ctx.ecmInfo?.ecmId || ctx.ecmId || '-',
      binLabel: ctx.binFileName || '-',
      reason: 'ไฟล์ .BIN ไม่สมบูรณ์หรือขนาดเล็กกว่า 16 KB — บล็อกเพื่อความปลอดภัย',
    };
  }

  const probe = new HondaEcuFlasher({
    isOpen: false,
    rx: new Uint8Array(0),
    write: async () => {},
    purge: async () => {},
    setBreak: async () => {},
    clearRx: () => {},
  });

  const rawDet = probe.detectEcuType(bin);
  const binMfg: 'KEIHIN' | 'SHINDENGEN' = rawDet.ecuType >= 3 ? 'SHINDENGEN' : 'KEIHIN';
  const hasShinWriteSig =
    binMfg === 'SHINDENGEN' &&
    (findByteSequence(bin, [...SHINDENGEN_KEY_MARKER_PRIMARY]) ||
      findByteSequence(bin, [...SHINDENGEN_KEY_MARKER_FALLBACK]) ||
      findByteSequence(bin, [...SHINDENGEN_V850_SIG]) ||
      findByteSequence(bin, [...SHINDENGEN_RH850_SIG]));
  const hasShinRecSig =
    binMfg === 'SHINDENGEN' && findByteSequence(bin, [...SHINDENGEN_RECOVERY_MARKER]);

  const detectedBinModel = ctx.binModelLabel || probe.readBinModelLabel(bin);
  const binText = `${detectedBinModel} ${ctx.binFileName || ''}`.trim();
  const binToken = extractHondaPartToken(binText);
  const binFam = normalizeHondaSeriesFamily(binToken.seriesCode);
  const binLabel =
    binToken.partCodeHint || detectedBinModel || ctx.binFileName || `${Math.round(bin.length / 1024)}KB`;

  const upperBinText = binText.toUpperCase();
  const isScooter =
    binMfg === 'SHINDENGEN' ||
    (Boolean(binFam) && SCOOTER_SERIES_FAMILIES.has(binFam)) ||
    /LEAD|GIORNO|CLICK|PCX|SCOOPY|ADV|ZOOMER|SHINDENGEN/.test(upperBinText);

  const liveInfo = ctx.ecmInfo ?? null;
  const liveEcmId = (liveInfo?.ecmId || ctx.ecmId || '').trim();
  const isForcedFallback = Boolean(liveInfo?.isForcedFallback);
  const isRecoveryBox = Boolean(
    ctx.forceRecovery ||
      liveInfo?.isRecovery ||
      (liveEcmId.length >= 4 && (liveEcmId.endsWith('0000') || liveEcmId.includes('BOOT')))
  );
  const isRealConnectedEcu = Boolean(
    !isForcedFallback &&
      liveEcmId &&
      liveEcmId !== '-' &&
      liveEcmId !== 'HONDA-PGMFI-CONNECTED'
  );

  const ecuDb = liveEcmId ? lookupEcmDatabase(liveEcmId) : undefined;
  const ecuMfg: 'KEIHIN' | 'SHINDENGEN' | undefined =
    ecuDb?.type ||
    (!isForcedFallback ? liveInfo?.manufacturerHint || ctx.manufacturerHint || undefined : undefined);

  const ecuPartRaw =
    ecuDb?.part_code ||
    (!isForcedFallback ? liveInfo?.partCodeHint || liveInfo?.detectedSeriesLabel || '' : '');
  const ecuToken = extractHondaPartToken(ecuPartRaw);
  const ecuFam = normalizeHondaSeriesFamily(ecuToken.seriesCode);
  const ecuLabel = ecuPartRaw || liveEcmId || 'ยังไม่ระบุกล่อง';

  // 1. Manufacturer mismatch check whenever real ECM manufacturer is known (even in recovery)
  if (ecuMfg && ecuMfg !== binMfg) {
    return {
      status: 'MISMATCH',
      blocked: true,
      isScooter,
      autoUnlockScooter: false,
      ecuMfg,
      binMfg,
      ecuSeries: ecuFam || undefined,
      binSeries: binFam || undefined,
      ecuLabel,
      binLabel,
      reason: `ค่ายกล่องไม่ตรงกัน: กล่องที่ต่ออยู่เป็น ${ecuMfg} (${ecuLabel}) แต่ไฟล์ .BIN เป็น ${binMfg} (${binLabel}) — บล็อกก่อนลบ Flash เพื่อป้องกันกล่องหลับ`,
    };
  }

  // 2. Real Shindengen ROM must contain valid Seed-Key / Recovery signature
  if (binMfg === 'SHINDENGEN' && !hasShinWriteSig && !hasShinRecSig) {
    return {
      status: 'MISMATCH',
      blocked: true,
      isScooter: true,
      autoUnlockScooter: false,
      ecuMfg,
      binMfg,
      ecuSeries: ecuFam || undefined,
      binSeries: binFam || undefined,
      ecuLabel,
      binLabel,
      reason: 'ไฟล์ Shindengen ไม่มีลายเซ็น Seed-Key / Recovery Key ที่ถูกต้อง — บล็อกก่อนลบกล่อง',
    };
  }

  // 3. Recovery Mode ready (0000 / BOOT / user Recovery toggle)
  if (isRecoveryBox) {
    return {
      status: 'RECOVERY_READY',
      blocked: false,
      isScooter,
      autoUnlockScooter: true,
      ecuMfg,
      binMfg,
      ecuSeries: ecuFam || undefined,
      binSeries: binFam || undefined,
      ecuLabel,
      binLabel,
      reason: `โหมดกู้กล่อง (Recovery) พร้อมอัดไฟล์กู้คืน (${binLabel})`,
    };
  }

  // 4. Connected live ECU checks (series family & Keihin ROM size)
  if (isRealConnectedEcu) {
    if (ecuFam && binFam && ecuFam !== binFam) {
      return {
        status: 'MISMATCH',
        blocked: true,
        isScooter,
        autoUnlockScooter: false,
        ecuMfg,
        binMfg,
        ecuSeries: ecuFam,
        binSeries: binFam,
        ecuLabel,
        binLabel,
        reason: `รุ่นไฟล์ไม่ตรงกับกล่อง ECU: กล่องที่ต่ออยู่คือ ${ecuLabel} (${ecuFam}) แต่ไฟล์ .BIN เป็น ${binLabel} (${binFam}) — บล็อกก่อนลบ Flash`,
      };
    }

    if (ecuDb && ecuDb.type === 'KEIHIN') {
      const cs = ecuDb.checksum_offset.toUpperCase();
      const expectedBytes =
        cs === '7FEF' ? 32768 : cs === '9FEF' ? 49152 : cs === 'DFEF' ? 57344 : null;
      if (expectedBytes && bin.length !== expectedBytes) {
        return {
          status: 'MISMATCH',
          blocked: true,
          isScooter,
          autoUnlockScooter: false,
          ecuMfg,
          binMfg,
          ecuSeries: ecuFam || undefined,
          binSeries: binFam || undefined,
          ecuLabel,
          binLabel,
          reason: `ขนาดไฟล์ไม่ตรงกับกล่อง ${ecuLabel} (กล่องนี้ใช้ ${Math.round(expectedBytes / 1024)} KB แต่ไฟล์เป็น ${Math.round(bin.length / 1024)} KB) — บล็อกก่อนลบ Flash`,
        };
      }
    }

    return {
      status: 'MATCHED',
      blocked: false,
      isScooter,
      autoUnlockScooter: true,
      ecuMfg,
      binMfg,
      ecuSeries: ecuFam || undefined,
      binSeries: binFam || undefined,
      ecuLabel,
      binLabel,
      reason: `ไฟล์ .BIN ตรงกับกล่อง ECU (${ecuLabel}) พร้อมอัดอย่างปลอดภัย`,
    };
  }

  // 5. Fallback or disconnected state (ECU hasn't answered real ID yet)
  return {
    status: 'UNVERIFIED',
    blocked: false,
    isScooter,
    autoUnlockScooter: false,
    ecuMfg,
    binMfg,
    ecuSeries: ecuFam || undefined,
    binSeries: binFam || undefined,
    ecuLabel,
    binLabel,
    reason: 'ยังไม่พบรหัสกล่อง ECU จริง (เปิดสวิตช์กุญแจ ON หรือกดปลุกซ้ำ เพื่อยืนยันไฟล์ตรงกล่อง)',
  };
}



