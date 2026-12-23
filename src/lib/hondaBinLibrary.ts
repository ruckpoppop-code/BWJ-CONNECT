/* =============================================================================
 * hondaBinLibrary.ts — Tunable .BIN + .XDF Builder (Wave · Lead · Giorno+ · PCX · Click)
 * แยกไฟล์แต่ละรุ่น แต่ละปี (2014–2026) และแต่ละรหัสกล่อง ECU เป็นของตัวเอง 100%
 * ========================================================================== */

import {
  HONDA_PER_YEAR_CATALOG,
  INITIAL_ECU_PROFILES,
  getDefaultMapDataForCode,
  getDefaultSensorFlagsForCode,
} from '../data/seedData';
import { TuneFileItem } from '../types/remap';
import {
  ECM_DATABASE,
  HondaEcuFlasher,
  lookupEcmByPartCode,
  lookupEcmDatabase,
} from './hondaEcuFlash';
import { ParsedXdfDocument, parseXdfXml } from './xdfParser';

export interface HondaTuneSpec {
  id: string;
  ecuCode: string;
  ccLabel: '110cc' | '125cc' | '150cc' | '160cc';
  fileName: string;
  modelHeader: string;
  stageLabel: string;
  fuelSpec: string;
  notes: string;
  romSizeBytes: number;
  mapBaseAddress: number;
  isShindengen?: boolean;
  isStock?: boolean;
  revLimitRpm: number;
  fuelBiasPct: number;
  ignBiasDeg: number;
}

export const HONDA_110_160_TUNE_SPECS: HondaTuneSpec[] = HONDA_PER_YEAR_CATALOG.flatMap((entry) => {
  const sizeKb = Math.round(entry.romSizeBytes / 1024);
  const safeSeries = entry.seriesName
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9+]/g, '');
  const partSlug = entry.partNumber.replace(/[^A-Za-z0-9]/g, '_');
  const stockId = `bin-${entry.code.toLowerCase().replace(/[^a-z0-9]/g, '-')}-stock`;
  const tunedId = `bin-${entry.code.toLowerCase().replace(/[^a-z0-9]/g, '-')}-stage1`;

  const stockSpec: HondaTuneSpec = {
    id: stockId,
    ecuCode: entry.code,
    ccLabel: entry.ccLabel,
    fileName: `${partSlug}_${safeSeries || 'Honda'}_${entry.year}_${sizeKb}KB_STOCK.bin`,
    modelHeader: entry.partNumber,
    stageLabel: `เดิมโรงงาน (Stock) · ปี ${entry.year} · ${sizeKb} KB`,
    fuelSpec: `เดิมโรงงาน (${entry.stockRevLimitRpm.toLocaleString()} RPM)`,
    notes: `ไฟล์เดิมโรงงานเฉพาะรุ่น ${entry.seriesName} ปี ${entry.year} รหัสกล่อง ${entry.partNumber} (${sizeKb} KB)`,
    romSizeBytes: entry.romSizeBytes,
    mapBaseAddress: entry.mapBaseAddress,
    isShindengen: entry.isShindengen,
    isStock: true,
    revLimitRpm: entry.stockRevLimitRpm,
    fuelBiasPct: 0,
    ignBiasDeg: 0,
  };

  const tunedSpec: HondaTuneSpec = {
    id: tunedId,
    ecuCode: entry.code,
    ccLabel: entry.ccLabel,
    fileName: `${partSlug}_${safeSeries || 'Honda'}_${entry.year}_${sizeKb}KB_Stage1_E20.bin`,
    modelHeader: entry.partNumber,
    stageLabel: `จูนปลดรอบ · ปี ${entry.year} · ${sizeKb} KB`,
    fuelSpec: 'E20 / 95 RON',
    notes: `ไฟล์จูนเฉพาะรุ่น ${entry.seriesName} ปี ${entry.year} รหัสกล่อง ${entry.partNumber} · ปลดรอบ ${entry.revLimitRpm.toLocaleString()} RPM + XDF`,
    romSizeBytes: entry.romSizeBytes,
    mapBaseAddress: entry.mapBaseAddress,
    isShindengen: entry.isShindengen,
    revLimitRpm: entry.revLimitRpm,
    fuelBiasPct: 2,
    ignBiasDeg: 1.5,
  };

  return [stockSpec, tunedSpec];
});

function createProbeFlasher(): HondaEcuFlasher {
  return new HondaEcuFlasher({
    isOpen: false,
    rx: new Uint8Array(0),
    write: async () => {},
    purge: async () => {},
    setBreak: async () => {},
    clearRx: () => {},
  });
}

function hexAddr(n: number): string {
  return `0x${n.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function buildHondaXdfXml(spec: HondaTuneSpec): string {
  const base = spec.mapBaseAddress;
  const rpmAddr = hexAddr(base);
  const tpsAddr = hexAddr(base + 0x20);
  const fuelAddr = hexAddr(base + 0x40);
  const ignAddr = hexAddr(base + 0x80);
  const revAddr = hexAddr(base + 0x100);
  const idleAddr = hexAddr(base + 0x102);
  const fanAddr = hexAddr(base + 0x104);
  const shiftRpmAddr = hexAddr(base + 0x110);
  const shiftGearAddr = hexAddr(base + 0x11c);
  const shiftIgnAddr = hexAddr(base + 0x120);
  const shiftFuelAddr = hexAddr(base + 0x140);

  return `<?xml version="1.0" encoding="UTF-8"?>
<XDFFORMAT version="1.60">
  <XDFHEADER>
    <deftitle>BWJ Honda ${spec.ccLabel} (${spec.modelHeader}) · ${Math.round(spec.romSizeBytes / 1024)} KB</deftitle>
    <description>${spec.notes}</description>
    <BASEOFFSET offset="0" subtract="0" />
    <DEFAULTS datasizeinbits="8" sigdigits="1" outputtype="1" signed="0" lsbfirst="0" float="0" />
  </XDFHEADER>

  <XDFCONSTANT uniqueid="rev_limit">
    <title>Rev Limiter (รอบตัดสูงสุด)</title>
    <description>ปลดรอบเครื่องยนต์สูงสุด (RPM)</description>
    <units>RPM</units>
    <decimalpl>0</decimalpl>
    <EMBEDDEDDATA mmedaddress="${revAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" />
    <MATH equation="X" />
  </XDFCONSTANT>

  <XDFCONSTANT uniqueid="idle_rpm">
    <title>Target Idle RPM (รอบเดินเบา)</title>
    <description>รอบเดินเบาเป้าหมาย</description>
    <units>RPM</units>
    <decimalpl>0</decimalpl>
    <EMBEDDEDDATA mmedaddress="${idleAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" />
    <MATH equation="X" />
  </XDFCONSTANT>

  <XDFCONSTANT uniqueid="fan_temp">
    <title>Fan On Temp (อุณหภูมิพัดลม)</title>
    <description>อุณหภูมิน้ำสั่งพัดลมหม้อน้ำทำงาน</description>
    <units>°C</units>
    <decimalpl>0</decimalpl>
    <EMBEDDEDDATA mmedaddress="${fanAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" />
    <MATH equation="X" />
  </XDFCONSTANT>

  <XDFTABLE uniqueid="fuel_map">
    <title>Fuel Trim Map (% น้ำมันหลัก)</title>
    <description>ปรับชดเชยปริมาณฉีดน้ำมันแยกตามรอบเครื่อง (RPM) และคันเร่ง (TPS%)</description>
    <XDFAXIS id="x">
      <indexcount>7</indexcount>
      <units>RPM</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${rpmAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" mmedminorstridebits="16" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="y">
      <indexcount>5</indexcount>
      <units>TPS%</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${tpsAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedminorstridebits="8" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="z">
      <units>%</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${fuelAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedrowcount="5" mmedcolcount="7" mmedmajorstridebits="56" mmedminorstridebits="8" />
      <MATH equation="X-50" />
    </XDFAXIS>
  </XDFTABLE>

  <XDFTABLE uniqueid="ign_map">
    <title>Ignition Advance Map (องศาไฟจุดระเบิด)</title>
    <description>ปรับองศาไฟจุดระเบิดล่วงหน้า (°BTDC)</description>
    <XDFAXIS id="x">
      <indexcount>7</indexcount>
      <units>RPM</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${rpmAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" mmedminorstridebits="16" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="y">
      <indexcount>5</indexcount>
      <units>TPS%</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${tpsAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedminorstridebits="8" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="z">
      <units>°</units>
      <decimalpl>1</decimalpl>
      <EMBEDDEDDATA mmedaddress="${ignAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedrowcount="5" mmedcolcount="7" mmedmajorstridebits="56" mmedminorstridebits="8" />
      <MATH equation="X*0.5" />
    </XDFAXIS>
  </XDFTABLE>

  <XDFTABLE uniqueid="shift_ign_map">
    <title>Shift Ignition Map (ตารางปรับจูนไฟต่อเกีย)</title>
    <description>ปรับองศาไฟช่วงสับเกียร์ / ช่วงต่อรอบ (°)</description>
    <XDFAXIS id="x">
      <indexcount>5</indexcount>
      <units>RPM</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftRpmAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" mmedminorstridebits="16" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="y">
      <indexcount>4</indexcount>
      <units>Gear</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftGearAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedminorstridebits="8" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="z">
      <units>°</units>
      <decimalpl>1</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftIgnAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedrowcount="4" mmedcolcount="5" mmedmajorstridebits="40" mmedminorstridebits="8" />
      <MATH equation="X*0.5-20" />
    </XDFAXIS>
  </XDFTABLE>

  <XDFTABLE uniqueid="shift_fuel_map">
    <title>Shift Fuel Map (ตารางปรับจูนน้ำมันช่วงต่อเกีย)</title>
    <description>ปรับชดเชยน้ำมันช่วงเปลี่ยนเกียร์ / ต่อรอบ (%)</description>
    <XDFAXIS id="x">
      <indexcount>5</indexcount>
      <units>RPM</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftRpmAddr}" mmedelementsizebits="16" mmedtypeflags="0x00" mmedminorstridebits="16" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="y">
      <indexcount>4</indexcount>
      <units>Gear</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftGearAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedminorstridebits="8" />
      <MATH equation="X" />
    </XDFAXIS>
    <XDFAXIS id="z">
      <units>%</units>
      <decimalpl>0</decimalpl>
      <EMBEDDEDDATA mmedaddress="${shiftFuelAddr}" mmedelementsizebits="8" mmedtypeflags="0x00" mmedrowcount="4" mmedcolcount="5" mmedmajorstridebits="40" mmedminorstridebits="8" />
      <MATH equation="X-50" />
    </XDFAXIS>
  </XDFTABLE>
</XDFFORMAT>`;
}

export interface GeneratedHondaRomPackage {
  spec: HondaTuneSpec;
  binBytes: Uint8Array;
  xdfXml: string;
  xdfDoc: ParsedXdfDocument;
  ecuType: number;
  startOffsetHex: string;
  checksumOffsetHex: string;
  revHexAddress: string;
  checksumHex: string;
}

export function buildFinalRomAndChecksum(spec: HondaTuneSpec) {
  const n = spec.romSizeBytes;
  const base = spec.mapBaseAddress;
  const raw = new Uint8Array(n);
  raw.fill(0xff);

  // 1. ASCII Honda Part Header at byte 1..15
  raw[0] = 0x00;
  for (let i = 0; i < 15; i++) {
    raw[1 + i] = i < spec.modelHeader.length ? spec.modelHeader.charCodeAt(i) : 0x00;
  }

  // 2. Embed RPM & TPS axis bins + Main Maps + Gear-Shift Maps + Scalars
  const map = getDefaultMapDataForCode(spec.ecuCode);
  const flags = getDefaultSensorFlagsForCode(spec.ecuCode);
  const profile = INITIAL_ECU_PROFILES.find((p) => p.code === spec.ecuCode);

  map.rpmBins.slice(0, 7).forEach((rpm, idx) => {
    const off = base + idx * 2;
    raw[off] = (rpm >> 8) & 0xff;
    raw[off + 1] = rpm & 0xff;
  });

  map.tpsBins.slice(0, 5).forEach((tps, idx) => {
    raw[base + 0x20 + idx] = tps & 0xff;
  });

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) {
      const baseTrim = spec.isStock ? 0 : map.fuelTrimPct[r]?.[c] ?? 0;
      const val = spec.isStock ? 0 : Math.max(-25, Math.min(35, baseTrim + spec.fuelBiasPct));
      raw[base + 0x40 + r * 7 + c] = (val + 50) & 0xff;
    }
  }

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) {
      const baseOffset = spec.isStock ? 0 : map.ignOffsetDeg[r]?.[c] ?? 0;
      const baseDeg = 12 + c * 2.5 + baseOffset + (spec.isStock ? 0 : spec.ignBiasDeg);
      raw[base + 0x80 + r * 7 + c] = Math.max(0, Math.min(255, Math.round(baseDeg * 2)));
    }
  }

  const rev = Math.round(spec.isStock && profile ? profile.stockRevLimitRpm : spec.revLimitRpm);
  raw[base + 0x100] = (rev >> 8) & 0xff;
  raw[base + 0x101] = rev & 0xff;

  const idle = Math.round(flags.idleTargetRpm);
  raw[base + 0x102] = (idle >> 8) & 0xff;
  raw[base + 0x103] = idle & 0xff;

  raw[base + 0x104] = Math.round(flags.fanTempOnC) & 0xff;

  const shiftRpms = map.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600];
  shiftRpms.slice(0, 5).forEach((rpm, idx) => {
    const off = base + 0x110 + idx * 2;
    raw[off] = (rpm >> 8) & 0xff;
    raw[off + 1] = rpm & 0xff;
  });
  for (let g = 0; g < 4; g++) {
    raw[base + 0x11c + g] = g + 1;
  }

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const shiftIgn = spec.isStock ? 0 : map.shiftIgnDeg?.[r]?.[c] ?? 0;
      const encoded = Math.max(0, Math.min(255, Math.round((shiftIgn + 20) * 2)));
      raw[base + 0x120 + r * 5 + c] = encoded;
    }
  }

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const shiftFuel = spec.isStock ? 0 : map.shiftFuelPct?.[r]?.[c] ?? 0;
      const clamped = Math.max(-25, Math.min(35, shiftFuel));
      raw[base + 0x140 + r * 5 + c] = (clamped + 50) & 0xff;
    }
  }

  if (spec.isShindengen) {
    const sig = [17, 18, 19, 20, 21, 21, 23];
    sig.forEach((v, i) => (raw[0x1000 + i] = v));
    raw[0x1010] = 0x12;
    raw[0x1011] = 0x34;
    raw[0x1012] = 0x56;
    raw[0x1013] = 0x78;
    raw[0x1014] = 0x00;
    raw[0x1015] = 0x1f;
    raw[0x1018] = 238;
    raw[0x1019] = 0;
    const sv8 = [83, 86, 56, 53, 48];
    sv8.forEach((v, i) => (raw[0x1020 + i] = v));
    raw[0x1040] = 208;
    raw[0x1041] = 7;
    raw[n - 4] = 90;
    raw[n - 3] = 90;
    raw[n - 2] = 90;
    raw[n - 1] = 90;
  } else if (n === 32768 || n === 57344) {
    raw[n - 4] = 255;
    raw[n - 3] = 255;
    raw[n - 2] = 170;
    raw[n - 1] = 170;
  } else if (n === 262144) {
    raw[n - 7] = 255;
    raw[n - 6] = 255;
    raw[n - 5] = 255;
    raw[n - 4] = 170;
    raw[n - 3] = 170;
    raw[n - 2] = 170;
    raw[n - 1] = 170;
  }

  const probe = createProbeFlasher();
  const det = probe.detectEcuType(raw);
  const offsets = probe.getAutoOffsets(raw);
  const csResult = probe.applyAutoChecksum(raw, offsets.checksumOffset);
  const finalBin = csResult.data;

  const csOffNum = parseInt(offsets.checksumOffset, 16) || 0;
  const csVal = spec.isShindengen
    ? ((finalBin[0x1042] |
        (finalBin[0x1043] << 8) |
        (finalBin[0x1044] << 16) |
        ((finalBin[0x1045] << 24) >>> 0)) >>>
        0)
    : finalBin[csOffNum] ?? 0;

  return {
    finalBin,
    ecuType: det.ecuType,
    startOffsetHex: offsets.startOffset,
    checksumOffsetHex: offsets.checksumOffset,
    checksumHex: `0x${csVal.toString(16).toUpperCase().padStart(spec.isShindengen ? 8 : 2, '0')}`,
  };
}

export function generateTunableHondaRom(spec: HondaTuneSpec): GeneratedHondaRomPackage {
  const built = buildFinalRomAndChecksum(spec);
  const xdfXml = buildHondaXdfXml(spec);
  const xdfDoc = parseXdfXml(xdfXml);

  return {
    spec,
    binBytes: built.finalBin,
    xdfXml,
    xdfDoc,
    ecuType: built.ecuType,
    startOffsetHex: built.startOffsetHex,
    checksumOffsetHex: built.checksumOffsetHex,
    revHexAddress: hexAddr(spec.mapBaseAddress + 0x100),
    checksumHex: built.checksumHex,
  };
}

export function buildInitialHondaTuneItems(): TuneFileItem[] {
  return HONDA_110_160_TUNE_SPECS.map((spec) => {
    const built = buildFinalRomAndChecksum(spec);
    return {
      id: spec.id,
      fileName: spec.fileName,
      ecuCode: spec.ecuCode,
      stageLabel: spec.stageLabel,
      fuelSpec: spec.fuelSpec,
      checksumHex: built.checksumHex,
      sizeKb: Math.round(spec.romSizeBytes / 1024),
      updatedAt: `${spec.romSizeBytes.toLocaleString()} bytes`,
      notes: spec.notes,
      revLimitRpm: spec.revLimitRpm,
      startOffsetHex: built.startOffsetHex,
      checksumOffsetHex: built.checksumOffsetHex,
      binEcuType: built.ecuType,
      binModelLabel: spec.modelHeader,
    };
  });
}

export function findHondaTuneSpec(
  fileId?: string,
  ecuCode?: string
): HondaTuneSpec | undefined {
  if (fileId) {
    const byId = HONDA_110_160_TUNE_SPECS.find((s) => s.id === fileId);
    if (byId) return byId;
  }
  if (ecuCode) {
    return HONDA_110_160_TUNE_SPECS.find((s) => s.ecuCode === ecuCode);
  }
  return undefined;
}

export function findTuneSpecForEcmId(ecmId: string): HondaTuneSpec | undefined {
  if (!ecmId) return undefined;
  const dbMatch = lookupEcmDatabase(ecmId);
  if (dbMatch) {
    const cleanPart = dbMatch.part_code.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    const found = HONDA_110_160_TUNE_SPECS.find((s) => {
      const sClean = s.ecuCode.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
      const mClean = s.modelHeader.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
      return (
        sClean.includes(cleanPart) ||
        cleanPart.includes(sClean) ||
        mClean.includes(cleanPart) ||
        cleanPart.includes(mClean)
      );
    });
    if (found) return found;
  }
  return undefined;
}
