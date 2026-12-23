/* =============================================================================
 * xdfParser.ts — Safe TunerPro .XDF XML parser + .BIN table/scalar reader & writer
 * ========================================================================== */

export interface XdfMathDef {
  equation: string;
}

export interface XdfEmbeddedDef {
  address: number;
  bits: 8 | 16 | 32;
  signed: boolean;
  littleEndian: boolean;
  rows: number;
  cols: number;
  majorStrideBits: number;
  minorStrideBits: number;
}

export interface XdfAxisDef {
  id: 'x' | 'y' | 'z';
  indexCount: number;
  unit: string;
  labels: string[];
  embedded: XdfEmbeddedDef | null;
  equation: string;
  decimalPlaces: number;
}

export interface XdfTableDef {
  id: string;
  title: string;
  description: string;
  xAxis: XdfAxisDef | null;
  yAxis: XdfAxisDef | null;
  zAxis: XdfAxisDef;
}

export interface XdfScalarDef {
  id: string;
  title: string;
  description: string;
  unit: string;
  decimalPlaces: number;
  embedded: XdfEmbeddedDef;
  equation: string;
}

export interface ParsedXdfDocument {
  title: string;
  description: string;
  baseOffset: number;
  tables: XdfTableDef[];
  scalars: XdfScalarDef[];
}

/**
 * Safe recursive-descent arithmetic evaluator supporting +, -, *, /, parentheses, and X.
 */
export function evaluateXdfEquation(equation: string, rawX: number): number {
  const expr = (equation || 'X').trim();
  if (!expr || expr.toUpperCase() === 'X') return rawX;

  let pos = 0;
  const len = expr.length;

  const skipWs = () => {
    while (pos < len && /\s/.test(expr[pos])) pos++;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (expr[pos] === '+') {
        pos++;
        val += parseTerm();
      } else if (expr[pos] === '-') {
        pos++;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (true) {
      skipWs();
      if (expr[pos] === '*') {
        pos++;
        val *= parseFactor();
      } else if (expr[pos] === '/') {
        pos++;
        const denom = parseFactor();
        val = denom === 0 ? val : val / denom;
      } else {
        break;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    skipWs();
    if (expr[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (expr[pos] === '(') {
      pos++;
      const inner = parseExpr();
      skipWs();
      if (expr[pos] === ')') pos++;
      return inner;
    }

    if (expr[pos] === 'X' || expr[pos] === 'x') {
      pos++;
      return rawX;
    }

    const start = pos;
    if (expr[pos] === '0' && (expr[pos + 1] === 'x' || expr[pos + 1] === 'X')) {
      pos += 2;
      while (pos < len && /[0-9a-fA-F]/.test(expr[pos])) pos++;
      return parseInt(expr.slice(start, pos), 16) || 0;
    }

    while (pos < len && /[0-9.]/.test(expr[pos])) pos++;
    if (start === pos) return rawX;
    const num = parseFloat(expr.slice(start, pos));
    return Number.isFinite(num) ? num : 0;
  };

  try {
    const out = parseExpr();
    return Number.isFinite(out) ? out : rawX;
  } catch {
    return rawX;
  }
}

/**
 * Invert an affine/linear XDF equation y = a*X + b back to raw integer X.
 */
export function invertXdfEquation(
  equation: string,
  targetVal: number,
  bits: 8 | 16 | 32,
  signed: boolean
): number {
  const f0 = evaluateXdfEquation(equation, 0);
  const f1 = evaluateXdfEquation(equation, 1000);
  const slope = (f1 - f0) / 1000;
  let raw = Math.abs(slope) > 1e-9 ? (targetVal - f0) / slope : targetVal;
  raw = Math.round(raw);

  const minVal = signed ? -(1 << (bits - 1)) : 0;
  const maxVal = signed ? (1 << (bits - 1)) - 1 : (bits === 32 ? 0xffffffff : (1 << bits) - 1);
  return Math.max(minVal, Math.min(maxVal, raw));
}

function parseHexOrDec(raw: string | null | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^0x/i.test(trimmed)) {
    const parsed = parseInt(trimmed, 16);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  const parsed = parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseEmbedded(
  el: Element | null,
  baseOffset: number,
  defaults: { bits: 8 | 16 | 32; signed: boolean; littleEndian: boolean }
): XdfEmbeddedDef | null {
  if (!el) return null;
  const addrAttr = el.getAttribute('mmedaddress');
  if (!addrAttr) return null;

  const bitsRaw = parseHexOrDec(el.getAttribute('mmedelementsizebits'), defaults.bits);
  const bits: 8 | 16 | 32 = bitsRaw === 32 ? 32 : bitsRaw === 16 ? 16 : 8;

  const typeFlagsAttr = el.getAttribute('mmedtypeflags');
  let signed = defaults.signed;
  let littleEndian = defaults.littleEndian;

  if (typeFlagsAttr !== null) {
    const flags = parseHexOrDec(typeFlagsAttr, 0);
    signed = (flags & 0x01) !== 0;
    littleEndian = (flags & 0x02) !== 0;
  } else {
    if (el.getAttribute('signed') !== null) {
      signed = el.getAttribute('signed') === '1';
    }
    if (el.getAttribute('lsbfirst') !== null) {
      littleEndian = el.getAttribute('lsbfirst') === '1';
    }
  }

  const rows = Math.max(1, parseHexOrDec(el.getAttribute('mmedrowcount'), 1));
  const cols = Math.max(1, parseHexOrDec(el.getAttribute('mmedcolcount'), 1));
  const majorStrideBits = parseHexOrDec(
    el.getAttribute('mmedmajorstridebits'),
    bits * cols
  );
  const minorStrideBits = parseHexOrDec(el.getAttribute('mmedminorstridebits'), bits);

  return {
    address: Math.max(0, parseHexOrDec(addrAttr, 0) + baseOffset),
    bits,
    signed,
    littleEndian,
    rows,
    cols,
    majorStrideBits,
    minorStrideBits,
  };
}

export function parseXdfXml(xmlText: string): ParsedXdfDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('ไฟล์ .XDF ไม่ใช่รูปแบบ XML ที่ถูกต้อง');
  }

  const header = doc.querySelector('XDFHEADER');
  const title = header?.querySelector('deftitle')?.textContent?.trim() || 'XDF Definition';
  const description = header?.querySelector('description')?.textContent?.trim() || '';

  const baseOffsetEl = header?.querySelector('BASEOFFSET');
  const rawBase = parseHexOrDec(baseOffsetEl?.getAttribute('offset'), 0);
  const subtract = baseOffsetEl?.getAttribute('subtract') === '1';
  const baseOffset = subtract ? -rawBase : rawBase;

  const defaultsEl = header?.querySelector('DEFAULTS');
  const defBitsRaw = parseHexOrDec(defaultsEl?.getAttribute('datasizeinbits'), 8);
  const defaults = {
    bits: (defBitsRaw === 32 ? 32 : defBitsRaw === 16 ? 16 : 8) as 8 | 16 | 32,
    signed: defaultsEl?.getAttribute('signed') === '1',
    littleEndian: defaultsEl?.getAttribute('lsbfirst') !== '0',
  };

  const tables: XdfTableDef[] = [];
  doc.querySelectorAll('XDFTABLE').forEach((tableEl, idx) => {
    const tTitle = tableEl.querySelector(':scope > title')?.textContent?.trim() || `Table ${idx + 1}`;
    const tDesc = tableEl.querySelector(':scope > description')?.textContent?.trim() || '';

    const axisElements = Array.from(tableEl.querySelectorAll(':scope > XDFAXIS'));
    const parseAxis = (axEl: Element | undefined, id: 'x' | 'y' | 'z'): XdfAxisDef | null => {
      if (!axEl) return null;
      const embedded = parseEmbedded(axEl.querySelector('EMBEDDEDDATA'), baseOffset, defaults);
      const mathEl = axEl.querySelector('MATH');
      const equation = mathEl?.getAttribute('equation')?.trim() || 'X';
      const unit = axEl.querySelector('units')?.textContent?.trim() || '';
      const decimalPlaces = parseHexOrDec(axEl.querySelector('decimalpl')?.textContent, 1);
      const indexCount = Math.max(
        1,
        parseHexOrDec(
          axEl.querySelector('indexcount')?.textContent,
          id === 'x' ? embedded?.cols ?? 1 : embedded?.rows ?? 1
        )
      );
      const labels: string[] = [];
      axEl.querySelectorAll('LABEL').forEach((lbl) => {
        const val = lbl.getAttribute('value');
        if (val !== null) labels.push(val);
      });
      return {
        id,
        indexCount,
        unit,
        labels,
        embedded,
        equation,
        decimalPlaces,
      };
    };

    const xAxis = parseAxis(
      axisElements.find((a) => a.getAttribute('id') === 'x'),
      'x'
    );
    const yAxis = parseAxis(
      axisElements.find((a) => a.getAttribute('id') === 'y'),
      'y'
    );
    const zAxis = parseAxis(
      axisElements.find((a) => a.getAttribute('id') === 'z'),
      'z'
    );

    if (zAxis?.embedded) {
      tables.push({
        id: tableEl.getAttribute('uniqueid') || `tbl-${idx}`,
        title: tTitle,
        description: tDesc,
        xAxis,
        yAxis,
        zAxis,
      });
    }
  });

  const scalars: XdfScalarDef[] = [];
  doc.querySelectorAll('XDFCONSTANT').forEach((constEl, idx) => {
    const sTitle = constEl.querySelector(':scope > title')?.textContent?.trim() || `Constant ${idx + 1}`;
    const sDesc = constEl.querySelector(':scope > description')?.textContent?.trim() || '';
    const unit = constEl.querySelector(':scope > units')?.textContent?.trim() || '';
    const decimalPlaces = parseHexOrDec(constEl.querySelector('decimalpl')?.textContent, 0);
    const embedded = parseEmbedded(constEl.querySelector('EMBEDDEDDATA'), baseOffset, defaults);
    const equation = constEl.querySelector('MATH')?.getAttribute('equation')?.trim() || 'X';

    if (embedded) {
      scalars.push({
        id: constEl.getAttribute('uniqueid') || `const-${idx}`,
        title: sTitle,
        description: sDesc,
        unit,
        decimalPlaces,
        embedded,
        equation,
      });
    }
  });

  return {
    title,
    description,
    baseOffset,
    tables,
    scalars,
  };
}

export function readNumberFromBin(
  bin: Uint8Array,
  addr: number,
  bits: 8 | 16 | 32,
  signed: boolean,
  littleEndian: boolean
): number {
  const byteSize = bits / 8;
  if (addr < 0 || addr + byteSize > bin.length) return 0;

  let raw = 0;
  if (bits === 8) {
    raw = bin[addr];
    if (signed && raw >= 0x80) raw -= 0x100;
  } else if (bits === 16) {
    raw = littleEndian
      ? bin[addr] | (bin[addr + 1] << 8)
      : (bin[addr] << 8) | bin[addr + 1];
    if (signed && raw >= 0x8000) raw -= 0x10000;
  } else {
    const v = new DataView(bin.buffer, bin.byteOffset + addr, 4);
    raw = signed ? v.getInt32(0, littleEndian) : v.getUint32(0, littleEndian);
  }
  return raw;
}

export function writeNumberToBin(
  bin: Uint8Array,
  addr: number,
  rawVal: number,
  bits: 8 | 16 | 32,
  littleEndian: boolean
): void {
  const byteSize = bits / 8;
  if (addr < 0 || addr + byteSize > bin.length) return;

  if (bits === 8) {
    bin[addr] = rawVal & 0xff;
  } else if (bits === 16) {
    if (littleEndian) {
      bin[addr] = rawVal & 0xff;
      bin[addr + 1] = (rawVal >> 8) & 0xff;
    } else {
      bin[addr] = (rawVal >> 8) & 0xff;
      bin[addr + 1] = rawVal & 0xff;
    }
  } else {
    const v = new DataView(bin.buffer, bin.byteOffset + addr, 4);
    v.setUint32(0, rawVal >>> 0, littleEndian);
  }
}

export function readXdfTableMatrix(bin: Uint8Array, table: XdfTableDef): number[][] {
  const z = table.zAxis.embedded;
  if (!z) return [];
  const rows = table.yAxis?.indexCount ?? z.rows;
  const cols = table.xAxis?.indexCount ?? z.cols;
  const rowStepBytes = Math.max(1, Math.round(z.majorStrideBits / 8));
  const colStepBytes = Math.max(1, Math.round(z.minorStrideBits / 8));

  const matrix: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowVals: number[] = [];
    for (let c = 0; c < cols; c++) {
      const cellAddr = z.address + r * rowStepBytes + c * colStepBytes;
      const raw = readNumberFromBin(bin, cellAddr, z.bits, z.signed, z.littleEndian);
      const val = evaluateXdfEquation(table.zAxis.equation, raw);
      rowVals.push(Number(val.toFixed(table.zAxis.decimalPlaces)));
    }
    matrix.push(rowVals);
  }
  return matrix;
}

export function writeXdfTableCell(
  bin: Uint8Array,
  table: XdfTableDef,
  row: number,
  col: number,
  newValue: number
): void {
  const z = table.zAxis.embedded;
  if (!z) return;
  const rows = Math.max(1, table.yAxis?.indexCount ?? z.rows);
  const cols = Math.max(1, table.xAxis?.indexCount ?? z.cols);
  if (row < 0 || col < 0 || row >= rows || col >= cols) return;
  const rowStepBytes = Math.max(1, Math.round(z.majorStrideBits / 8));
  const colStepBytes = Math.max(1, Math.round(z.minorStrideBits / 8));
  const cellAddr = z.address + row * rowStepBytes + col * colStepBytes;
  const raw = invertXdfEquation(table.zAxis.equation, newValue, z.bits, z.signed);
  writeNumberToBin(bin, cellAddr, raw, z.bits, z.littleEndian);
}

export function readXdfAxisLabels(bin: Uint8Array, axis: XdfAxisDef | null, fallbackCount: number): string[] {
  if (!axis) {
    return Array.from({ length: fallbackCount }, (_, i) => String(i + 1));
  }
  if (axis.labels.length >= axis.indexCount) {
    return axis.labels.slice(0, axis.indexCount);
  }
  if (axis.embedded) {
    const stepBytes = Math.max(1, Math.round(axis.embedded.minorStrideBits / 8));
    const out: string[] = [];
    for (let i = 0; i < axis.indexCount; i++) {
      const addr = axis.embedded.address + i * stepBytes;
      const raw = readNumberFromBin(
        bin,
        addr,
        axis.embedded.bits,
        axis.embedded.signed,
        axis.embedded.littleEndian
      );
      const val = evaluateXdfEquation(axis.equation, raw);
      out.push(Number(val.toFixed(axis.decimalPlaces)).toString());
    }
    return out;
  }
  return Array.from({ length: axis.indexCount }, (_, i) => String(i + 1));
}
