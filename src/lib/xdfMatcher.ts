/* =============================================================================
 * xdfMatcher.ts — Separate XDF Catalog + Automatic BIN -> XDF Recommendation
 * ========================================================================== */

import { HONDA_PER_YEAR_CATALOG } from '../data/seedData';
import { EcuProfile, XdfLibraryItem } from '../types/remap';
import {
  HONDA_110_160_TUNE_SPECS,
  buildHondaXdfXml,
} from './hondaBinLibrary';
import { ParsedXdfDocument, parseXdfXml } from './xdfParser';

export interface XdfRecommendation {
  item: XdfLibraryItem;
  score: number;
  reason: string;
}

const BUILTIN_XDF_CACHE: XdfLibraryItem[] = HONDA_PER_YEAR_CATALOG.map((entry) => {
  const sizeKb = Math.round(entry.romSizeBytes / 1024);
  const safeSeries = entry.seriesName
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9+]/g, '');
  const partSlug = entry.partNumber.replace(/[^A-Za-z0-9]/g, '_');

  return {
    id: `xdf-builtin-${entry.code.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
    fileName: `${partSlug}_${safeSeries || 'Honda'}_${entry.year}_${sizeKb}KB.xdf`,
    ecuCode: entry.code,
    modelLabel: `${entry.seriesName} ${entry.year}`,
    romSizeKb: sizeKb,
    tableCount: 4,
    scalarCount: 3,
    updatedAt: `${entry.year}`,
    isUserUploaded: false,
    notes: `${entry.manufacturer} · รหัส ${entry.partNumber} · ${sizeKb} KB`,
  };
});

export function getBuiltinXdfCatalog(): XdfLibraryItem[] {
  return BUILTIN_XDF_CACHE;
}

export function getXdfXmlForItem(item: XdfLibraryItem): string {
  if (item.xmlContent && item.xmlContent.trim().length > 0) {
    return item.xmlContent;
  }
  const spec =
    HONDA_110_160_TUNE_SPECS.find(
      (s) => s.ecuCode === item.ecuCode && !s.isStock
    ) ?? HONDA_110_160_TUNE_SPECS.find((s) => s.ecuCode === item.ecuCode);

  if (spec) {
    return buildHondaXdfXml(spec);
  }
  const fallbackSpec = HONDA_110_160_TUNE_SPECS[0];
  return buildHondaXdfXml(fallbackSpec);
}

export function parseXdfItemDocument(item: XdfLibraryItem): ParsedXdfDocument {
  const xml = getXdfXmlForItem(item);
  return parseXdfXml(xml);
}

/**
 * Extracts potential Honda part-code tokens such as K1Z, KWW, K2P, K3M, 38770, 30400, 645, 901, etc.
 */
function extractCodeTokens(raw: string): string[] {
  const upper = raw.toUpperCase();
  const matches = upper.match(/[A-Z0-9]{3,5}/g) ?? [];
  const stopWords = new Set(['BIN', 'ROM', 'XDF', 'XML', 'ECU', 'HONDA', 'KEIHIN', 'SHINDENGEN', 'STAGE1', 'STOCK', 'FIXED', 'DUMP', 'THE', 'AND', 'FOR']);
  return Array.from(
    new Set(
      matches.filter(
        (t) =>
          !stopWords.has(t) &&
          (/[A-Z]/.test(t) || /^\d{3}$/.test(t))
      )
    )
  );
}

const THAI_MODEL_ALIASES: Array<[string, string[]]> = [
  ['เวฟ', ['wave']],
  ['ปลาวาฬ', ['kyz', 'wave 125i', 'ปลาวาฬ']],
  ['บังลม', ['kvl', 'wave 125i', 'บังลม']],
  ['หลีด', ['lead']],
  ['จีออโน่', ['giorno']],
  ['คลิก', ['click']],
  ['พีซีเอ็กซ์', ['pcx']],
  ['ดรีม', ['dream', 'k03']],
  ['เดิม', ['stock']],
  ['ปลดรอบ', ['stage1']],
];

export function expandHondaSearchTerms(raw: string): string[] {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const tokens = q
    .split(/[\s_\-./]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const aliases = new Set(tokens);
  for (const [thaiKey, replacements] of THAI_MODEL_ALIASES) {
    if (q.includes(thaiKey)) {
      aliases.delete(thaiKey);
      for (const rep of replacements) {
        aliases.add(rep);
      }
    }
  }
  return Array.from(aliases);
}

export function matchesHondaSearchQuery(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hayLower = haystack.toLowerCase();
  if (hayLower.includes(q)) return true;

  let expanded = q;
  const aliasGroups: Array<{ marker: string; terms: string[] }> = [];
  THAI_MODEL_ALIASES.forEach(([thaiKey, replacements], idx) => {
    if (expanded.includes(thaiKey)) {
      const marker = `§alias${idx}§`;
      aliasGroups.push({ marker, terms: replacements });
      expanded = expanded.split(thaiKey).join(` ${marker} `);
    }
  });

  const tokens = expanded
    .split(/[\s_\-./]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return hayLower.includes(q);

  return tokens.every((tok) => {
    const group = aliasGroups.find((g) => g.marker === tok);
    if (group) {
      return group.terms.some((rep) => hayLower.includes(rep));
    }
    return hayLower.includes(tok);
  });
}

function normalizeQueryAliases(raw: string): string[] {
  return expandHondaSearchTerms(raw);
}

/**
 * Automatically recommends matching .XDF definitions whenever the user searches for a .BIN
 * or loads/selects a .BIN file.
 */
export function recommendXdfForBin(params: {
  searchQuery?: string;
  binFileName?: string;
  binModelLabel?: string;
  binSizeKb?: number | null;
  activeEcuCode?: string;
  customXdfItems?: XdfLibraryItem[];
  ecuProfiles?: EcuProfile[];
  limit?: number;
}): XdfRecommendation[] {
  const {
    searchQuery = '',
    binFileName = '',
    binModelLabel = '',
    binSizeKb = null,
    activeEcuCode = '',
    customXdfItems = [],
    limit = 4,
  } = params;

  const combinedText = `${searchQuery} ${binFileName} ${binModelLabel}`.trim();
  const hasExplicitSearchOrFile = Boolean(searchQuery.trim() || binFileName.trim());
  const codeTokens = extractCodeTokens(combinedText);
  const queryAliases = normalizeQueryAliases(combinedText);

  // Extract explicit KB hint from query/filename e.g. "256KB" or "56KB"
  const kbMatch = combinedText.match(/\b(32|48|56|64|96|128|256|384|512|768|1024)\s*kb\b/i);
  const inferredKb = binSizeKb ?? (kbMatch ? Number(kbMatch[1]) : null);

  const allCandidates: XdfLibraryItem[] = [...customXdfItems, ...BUILTIN_XDF_CACHE];
  const results: XdfRecommendation[] = [];

  for (const item of allCandidates) {
    let score = 0;
    const reasons: string[] = [];

    const haystack = `${item.fileName} ${item.ecuCode} ${item.modelLabel} ${item.notes ?? ''}`.toUpperCase();
    const haystackLower = haystack.toLowerCase();

    // 1. User-uploaded XDF boost
    if (item.isUserUploaded) {
      score += 18;
    }

    // 2. Part-code token match (e.g. K1Z, KWW, K3M, K2T, K59)
    let matchedToken = '';
    for (const tok of codeTokens) {
      if (haystack.includes(tok)) {
        score += tok.length >= 4 ? 75 : 65;
        matchedToken = tok;
        break;
      }
    }
    if (matchedToken) {
      reasons.push(`ตรงรหัส ${matchedToken}`);
    }

    // 3. Text / Thai alias keyword match
    let keywordHits = 0;
    for (const kw of queryAliases) {
      if (haystackLower.includes(kw)) {
        keywordHits += 1;
      }
    }
    if (keywordHits > 0) {
      score += keywordHits * 25;
      if (!matchedToken) {
        reasons.push(`ตรงรุ่นที่ค้นหา`);
      }
    }

    // 4. Exact active ECU profile match
    if (activeEcuCode && item.ecuCode === activeEcuCode) {
      score += hasExplicitSearchOrFile ? 20 : 60;
      reasons.push(`ตรงกับกล่อง ECU (${activeEcuCode})`);
    }

    // 5. ROM Size match
    if (inferredKb && item.romSizeKb === inferredKb) {
      score += 22;
      reasons.push(`${inferredKb} KB`);
    }

    if (score >= 22) {
      if (item.isUserUploaded) {
        reasons.unshift('XDF ที่คุณอัปโหลด');
      }
      results.push({
        item,
        score,
        reason: reasons.slice(0, 3).join(' · ') || `${item.modelLabel} · ${item.romSizeKb} KB`,
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

/**
 * Automatically guesses the best matching ECU code for an uploaded XDF filename or XML header.
 */
export function detectEcuCodeFromXdf(
  fileName: string,
  doc: ParsedXdfDocument,
  fallbackEcuCode: string
): { ecuCode: string; modelLabel: string } {
  const probe = `${fileName} ${doc.title}`.toUpperCase();
  for (const entry of HONDA_PER_YEAR_CATALOG) {
    const shortCode = entry.partNumber.split('-')[1] ?? '';
    if (
      probe.includes(entry.partNumber.toUpperCase()) ||
      (shortCode && probe.includes(shortCode.toUpperCase()))
    ) {
      return {
        ecuCode: entry.code,
        modelLabel: `${entry.seriesName} ${entry.year}`,
      };
    }
  }
  const fallbackEntry = HONDA_PER_YEAR_CATALOG.find((e) => e.code === fallbackEcuCode);
  return {
    ecuCode: fallbackEcuCode,
    modelLabel: fallbackEntry ? `${fallbackEntry.seriesName} ${fallbackEntry.year}` : fallbackEcuCode,
  };
}
