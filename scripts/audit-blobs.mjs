#!/usr/bin/env node
// Content-based PDF quality audit for policies/sha256/*.pdf.
// Usage: node scripts/audit-blobs.mjs [--purge] [--out tmp/blob-audit-report.json]
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { compareCanonical } from '../assets/directory-logic.js';
import { extractPdfPages } from './pdf-text.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

/* ---------- Accurate Pure-Node First-3-Pages PDF Text Extractor (with ToUnicode CMap) ---------- */

function decodeUnicodeHex(hex) {
  let out = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) {
    const code = parseInt(hex.slice(i, i + 4), 16);
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
    else if (code === 0x2013 || code === 0x2014) out += '-';
    else if (code === 0x2018 || code === 0x2019) out += "'";
    else if (code === 0x201c || code === 0x201d) out += '"';
    else if (code === 0x00a0) out += ' ';
  }
  return out;
}

function parseToUnicodeCMap(cmapStr) {
  const map = new Map();
  let codeBytes = 2;

  const csMatch = cmapStr.match(/begincodespacerange[\s\S]*?<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/);
  if (csMatch) codeBytes = Math.max(1, Math.min(2, csMatch[1].length / 2));

  // beginbfchar ... endbfchar
  const bfCharBlocks = cmapStr.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const blk of bfCharBlocks) {
    const pairs = blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const p of pairs) {
      const src = parseInt(p[1], 16);
      const dst = decodeUnicodeHex(p[2]);
      if (dst) map.set(src, dst);
    }
  }

  // beginbfrange ... endbfrange
  const bfRangeBlocks = cmapStr.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const blk of bfRangeBlocks) {
    const lines = blk[1].split(/\r?\n/);
    for (const line of lines) {
      const mRange = line.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/);
      if (mRange) {
        const start = parseInt(mRange[1], 16);
        const end = Math.min(parseInt(mRange[2], 16), start + 512);
        let dstCode = parseInt(mRange[3], 16);
        for (let c = start; c <= end; c++, dstCode++) {
          if (dstCode >= 32 && dstCode <= 126) map.set(c, String.fromCharCode(dstCode));
        }
        continue;
      }
      const mArr = line.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]+)\]/);
      if (mArr) {
        const start = parseInt(mArr[1], 16);
        const entries = [...mArr[3].matchAll(/<([0-9a-fA-F]+)>/g)];
        entries.forEach((e, idx) => {
          const dst = decodeUnicodeHex(e[1]);
          if (dst) map.set(start + idx, dst);
        });
      }
    }
  }

  return map.size > 0 ? { map, codeBytes } : null;
}

function decodeHexToken(hex, cmaps) {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';

  // Try parsed ToUnicode CMaps first
  if (cmaps.length > 0) {
    let best = '';
    let bestAlpha = 0;
    for (const cm of cmaps) {
      const step = cm.codeBytes * 2;
      if (clean.length % step !== 0) continue;
      let out = '';
      let hits = 0;
      const total = clean.length / step;
      for (let i = 0; i < clean.length; i += step) {
        const code = parseInt(clean.slice(i, i + step), 16);
        const mapped = cm.map.get(code);
        if (mapped) {
          out += mapped;
          hits++;
        }
      }
      if (hits >= Math.max(1, total * 0.4)) {
        const alpha = (out.match(/[a-zA-Z ]/g) || []).length;
        if (alpha > bestAlpha) {
          bestAlpha = alpha;
          best = out;
        }
      }
    }
    if (best) return best;
  }

  // Fallback: direct 1-byte ASCII or 2-byte UTF-16BE
  if (clean.length >= 4 && clean.length % 4 === 0 && clean.startsWith('00')) {
    const u16 = decodeUnicodeHex(clean);
    if (u16.length >= clean.length / 8) return u16;
  }
  let ascii = '';
  for (let i = 0; i + 2 <= clean.length; i += 2) {
    const b = parseInt(clean.slice(i, i + 2), 16);
    if (b >= 32 && b <= 126) ascii += String.fromCharCode(b);
  }
  return ascii;
}

function maybeDecodeLiteralWithCMap(rawBytes, cmaps) {
  // Check if literal string already looks like readable ASCII
  let asciiText = '';
  let alphaSpace = 0;
  for (const b of rawBytes) {
    if (b >= 32 && b <= 126) {
      const ch = String.fromCharCode(b);
      asciiText += ch;
      if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || b === 32) alphaSpace++;
    }
  }
  if (rawBytes.length === 0) return '';
  if (alphaSpace / rawBytes.length >= 0.65 || cmaps.length === 0) return asciiText;

  // Try 1-byte CMap decoding for custom-encoded PDF fonts (e.g., !""#$%...)
  let best = asciiText;
  let bestAlpha = alphaSpace;
  for (const cm of cmaps) {
    if (cm.codeBytes !== 1) continue;
    let out = '';
    for (const b of rawBytes) {
      const mapped = cm.map.get(b);
      if (mapped) out += mapped;
    }
    const a = (out.match(/[a-zA-Z ]/g) || []).length;
    if (a > bestAlpha) {
      bestAlpha = a;
      best = out;
    }
  }
  return best;
}

function extractTextFromContentStream(streamStr, cmaps) {
  // Only scan inside BT ... ET text blocks so binary graphics/fonts are ignored
  const out = [];
  let pos = 0;
  const len = Math.min(streamStr.length, 400000);
  while (pos < len && out.length < 8000) {
    const bt = streamStr.indexOf('BT', pos);
    if (bt === -1) break;
    // Verify BT is a standalone operator token
    const before = bt > 0 ? streamStr[bt - 1] : ' ';
    const after = bt + 2 < len ? streamStr[bt + 2] : ' ';
    if (!/[\s\]>)/]/.test(before) || !/[\s\[</(]/.test(after)) {
      pos = bt + 2;
      continue;
    }
    const et = streamStr.indexOf('ET', bt + 2);
    const end = et === -1 ? Math.min(bt + 50000, len) : et;
    pos = et === -1 ? end : et + 2;

    let i = bt + 2;
    let inArr = false;
    let buf = '';
    const flush = () => {
      if (buf.trim()) out.push(buf);
      buf = '';
    };

    while (i < end) {
      const ch = streamStr[i];
      if (ch === '[') {
        inArr = true;
        buf = '';
        i++;
      } else if (ch === ']' && inArr) {
        inArr = false;
        i++;
        flush();
      } else if (ch === '(') {
        i++;
        let depth = 1;
        const bytes = [];
        while (i < end && depth > 0) {
          const c = streamStr[i++];
          if (c === '\\' && i < end) {
            const nxt = streamStr[i++];
            if (nxt === 'n' || nxt === 'r' || nxt === 't') bytes.push(32);
            else if (nxt >= '0' && nxt <= '7') {
              let oct = nxt;
              if (i < end && streamStr[i] >= '0' && streamStr[i] <= '7') oct += streamStr[i++];
              if (i < end && streamStr[i] >= '0' && streamStr[i] <= '7') oct += streamStr[i++];
              bytes.push(parseInt(oct, 8));
            } else {
              bytes.push(nxt.charCodeAt(0));
            }
          } else if (c === '(') {
            depth++;
            bytes.push(40);
          } else if (c === ')') {
            depth--;
            if (depth > 0) bytes.push(41);
          } else {
            bytes.push(c.charCodeAt(0));
          }
        }
        const decoded = maybeDecodeLiteralWithCMap(bytes, cmaps);
        if (inArr) buf += decoded;
        else if (decoded.trim()) out.push(decoded);
      } else if (ch === '<' && streamStr[i + 1] !== '<') {
        const close = streamStr.indexOf('>', i + 1);
        if (close === -1 || close > end) {
          i++;
          continue;
        }
        const hex = streamStr.slice(i + 1, close);
        i = close + 1;
        if (/^[0-9a-fA-F\s]+$/.test(hex)) {
          const decoded = decodeHexToken(hex, cmaps);
          if (inArr) buf += decoded;
          else if (decoded.trim()) out.push(decoded);
        }
      } else if (inArr && (ch === '-' || (ch >= '0' && ch <= '9'))) {
        let numStr = ch;
        i++;
        while (i < end && ((streamStr[i] >= '0' && streamStr[i] <= '9') || streamStr[i] === '.')) numStr += streamStr[i++];
        if (Number(numStr) < -200) buf += ' ';
      } else {
        i++;
      }
    }
    flush();
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

const alphaCount = (t) => (t.match(/[a-zA-Z]/g) || []).length;

/**
 * Extract readable text from the first `maxPages` pages of a PDF buffer.
 * Primary path: the object-graph reader in scripts/pdf-text.mjs (page order, per-font
 * ToUnicode/Differences decoding, width-based word spacing). Falls back to the legacy
 * stream scan when that yields less readable text (malformed or unusual files).
 * Returns { fullText, page1Text, pageCount }.
 */
export function extractFirstPagesText(buf, { maxPages = 3 } = {}) {
  if (!buf || buf.length < 100) return { fullText: '', page1Text: '', pageCount: 0 };
  const { pages } = extractPdfPages(buf, { maxPages });
  const structured = pages.join('\n');
  const legacy = legacyExtractFirstPagesText(buf, { maxPages });
  if (alphaCount(structured) >= 200 && alphaCount(structured) >= alphaCount(legacy.fullText) * 0.5) {
    const nonEmpty = pages.filter((p) => p.trim());
    let page1Text = nonEmpty[0] || '';
    if (page1Text.length < 1500 && nonEmpty[1]) page1Text += `\n${nonEmpty[1]}`;
    return { fullText: structured.slice(0, 60000), page1Text: page1Text.slice(0, 4500), pageCount: nonEmpty.length };
  }
  return legacy;
}

/** Legacy stream-scan extractor (kept as a fallback for files the structured reader cannot parse). */
export function legacyExtractFirstPagesText(buf, { maxPages = 3 } = {}) {
  if (!buf || buf.length < 100) return { fullText: '', page1Text: '', pageCount: 0 };
  const rawLatin = buf.toString('latin1');

  const cmaps = [];
  const candidateStreams = [];

  let pos = 0;
  let totalStreams = 0;
  while (pos < buf.length && totalStreams < 400) {
    const sIdx = rawLatin.indexOf('stream', pos);
    if (sIdx === -1) break;
    const eIdx = rawLatin.indexOf('endstream', sIdx + 6);
    if (eIdx === -1) break;
    let start = sIdx + 6;
    if (buf[start] === 0x0d && buf[start + 1] === 0x0a) start += 2;
    else if (buf[start] === 0x0a || buf[start] === 0x0d) start += 1;
    const len = eIdx - start;
    pos = eIdx + 9;
    totalStreams++;
    if (len <= 8 || len > 1024 * 1024) continue;

    // Inspect preceding dict header to skip obvious image/font binary streams quickly
    const dictHead = rawLatin.slice(Math.max(0, sIdx - 320), sIdx);
    if (/\/Subtype\s*\/Image\b|\/DCTDecode\b|\/JPXDecode\b|\/CCITTFaxDecode\b|\/JBIG2Decode\b|\/FontFile/.test(dictHead)) {
      continue;
    }

    const slice = buf.subarray(start, eIdx);
    let content = null;
    if (/\/FlateDecode\b/.test(dictHead) || slice[0] === 0x78) {
      try {
        content = inflateSync(slice).toString('latin1');
      } catch {
        try {
          content = inflateRawSync(slice).toString('latin1');
        } catch {}
      }
    } else {
      content = slice.toString('latin1');
    }
    if (!content) continue;

    if (content.includes('begincmap') || content.includes('beginbfchar') || content.includes('beginbfrange')) {
      const parsed = parseToUnicodeCMap(content);
      if (parsed && cmaps.length < 12) cmaps.push(parsed);
      continue;
    }

    if (content.includes('BT') && (content.includes('Tj') || content.includes('TJ') || content.includes("'") || content.includes('"'))) {
      candidateStreams.push(content);
    }
  }

  // Extract text from up to the first ~3 pages (cap at maxPages * 4 streams or 24,000 chars)
  const pageTexts = [];
  let charBudget = 0;
  const maxStreams = Math.max(maxPages, maxPages * 4);
  for (const st of candidateStreams) {
    const txt = extractTextFromContentStream(st, cmaps);
    const alphaLen = (txt.match(/[a-zA-Z]/g) || []).length;
    if (alphaLen >= 20) {
      pageTexts.push(txt);
      charBudget += txt.length;
      if (pageTexts.length >= maxStreams || charBudget >= 24000) break;
    }
  }

  const page1Text = pageTexts.slice(0, 2).join(' ').slice(0, 4500);
  const fullText = pageTexts.join('\n').slice(0, 60000);
  return { fullText, page1Text, pageCount: pageTexts.length };
}

/* ---------- Positive & Instant-Reject Classification Rules ---------- */

export const POSITIVE_SIGNALS = [
  { id: 'federal_poverty', strong: true, re: /\bfederal\s+poverty\b/i },
  { id: 'fpl', strong: true, re: /\bfpl\b/i },
  { id: 'fpg', strong: true, re: /\bfpg\b/i },
  { id: 'poverty_guidelines', strong: true, re: /\bpoverty\s+guidelines?\b/i },
  { id: 'amounts_generally_billed', strong: true, re: /\bamounts?\s+generally\s+billed\b/i },
  { id: 'agb', strong: false, re: /\bagb\b/i },
  { id: '501r', strong: true, re: /\b501\s*\(\s*r\s*\)|\b501r\b/i },
  { id: 'financial_assistance_policy', strong: false, re: /\bfinancial\s+assistance\s+policy\b/i },
  { id: 'charity_care', strong: false, re: /\bcharity\s+care\b/i },
  { id: 'indigent_care', strong: false, re: /\bindigent\s+care\b/i },
  { id: 'medically_necessary', strong: false, re: /\bmedically\s+necessary\b/i },
  { id: 'emergency_medical_care', strong: false, re: /\bemergency\s+medical\s+care\b/i },
  { id: 'sliding_scale', strong: false, re: /\bsliding[\s-]+scale\b/i },
  { id: 'uninsured_discount', strong: false, re: /\buninsured\s+(?:patient\s+)?discount\b/i },
  { id: 'self_pay_discount', strong: false, re: /\bself[\s-]+pay\s+discount\b/i },
];

export const JUNK_CATEGORIES = [
  {
    id: 'prescription_pharmacy',
    label: 'Prescription / Pharmacy Assistance',
    re: /\b(prescription\s+assistance|pharmacy\s+assistance|medication\s+assistance|rx\s+assistance|drug\s+assistance)\b/i,
    secondaryRe: /\bpatient\s+assistance\s+program\b/i,
    secondaryContextRe: /\b(prescription|pharmacy|medication|medications|drug|drugs|rx|pharmaceutical|refill|copay\s+card)\b/i,
  },
  {
    id: 'price_transparency_nsa',
    label: 'Price Transparency / NSA / Pricing Sheet',
    re: /\b(good\s+faith\s+estimate|no\s+surprises\s+act|surprise\s+(?:medical\s+)?billing|surprise\s+medical\s+bills|balance\s+billing\s+protection|your\s+rights\s+and\s+protections\s+against\s+surprise|cpt\s+mod\s+description\s+amount)\b/i,
  },
  {
    id: 'privacy_admin',
    label: 'Privacy / HIPAA / Admin / State Financial Report',
    re: /\b(notice\s+of\s+privacy\s+practices|hipaa|authorization\s+for\s+(?:the\s+)?release\s+of|medical\s+records?\s+request|patient\s+rights\s+and\s+responsibilities|advance\s+directive|living\s+will|health\s+care\s+proxy|provider\s+medicaid\s+number\s+provider\s+medicare\s+number)\b/i,
  },
  {
    id: 'provider_list_or_agb_sheet',
    label: 'Provider List / Directory / AGB-Only Sheet',
    re: /\b(participating\s+providers?|participating\s+physician\s+practices|providers?\s+covered\s*[\/|l]\s*not\s+covered|providers?\s+covered|providers?\s+not\s+covered|provider\s+services\s+not\s+covered|providers?\s+who\s+(?:do\s+)?follow\s+financial\s+assistance|provider\s+l\s*ist|provider\s+listing|provider\s+exclusion\s+list|provider\s+directory\s+by\s+specialty|list\s+of\s+(?:financial\s+assistance\s+policy\s+)?providers|covered\s+providers?|non[\s-]+covered\s+providers?|financial\s+assistance\s+participation|billing\s+and\s+collection\s+policy\s+location\s+listing|dba\s+name\s+address\s+city\s+state|all\s+physicians\s+in\s+the\s+following\s+specialties|agb\s+calculation|amounts?\s+generally\s+billed\s+calculation|look[\s-]+back\s+method\s+calculation)\b/i,
  },
  {
    id: 'non_english',
    label: 'Non-English Document',
    re: /\b(pol[ií]?tica\s+de\s+asistencia\s+financiera|solicitud\s+de\s+asistencia\s+financiera|formulario\s+de\s+solicitud\s+de\s+asistencia|brinda\s+atenci[oó]?n\s+hospitalaria|instrucciones\s+para\s+el\s+formulario)\b/i,
  },
];

const SPANISH_WORDS_RE =
  /\b(asistencia|financiera|paciente|pacientes|hospitalaria|solicitud|elegibilidad|ingresos|factura|servicios|pol[ií]?tica|descuento|pobreza|emergencia|gratuit[ao]s?|atenci[oó]?n|cuidado|m[eé]?dic[ao]s?|formulario)\b/gi;

const BLANK_APP_FORM_SIGNALS = [
  /\bsocial\s+security\b|\bssn\b/i,
  /\bapplicant\s+signature\b|\bpatient\s+signature\b|\bsignature\s+of\s+applicant\b/i,
  /\bdate\s+of\s+birth\b|\bdob\b/i,
  /\bemployer\s+name\b|\bcurrent\s+employer\b/i,
  /\bmonthly\s+income\b|\bgross\s+monthly\b|\bannual\s+household\s+income\b/i,
  /\bhousehold\s+members?\b|\bnumber\s+of\s+dependents\b/i,
  /\bmarital\s+status\b|\bspouse(?:'s)?\s+name\b/i,
  /\bpay\s+stubs?\b|\btax\s+return\b|\bw-?2\b/i,
  /\bfinancial\s+assistance\s+application\b|\bcharity\s+care\s+application\b/i,
];

const NON_POLICY_AUX_DOC_RE =
  /\b(form\s+4506-?t|request\s+for\s+transcript\s+of\s+tax\s+return|required\s+document(?:ation|s)\s+for\s+financial\s+assistance|screening\s+checklist|faq\s+for\s+(?:hospital\s+)?financial\s+assistance|financial\s+assistance\s+contact\s+information|confidential\s+financial\s+statement\s*\(\s*application\s*\)|dear\s+(?:patient\s*\/\s*)?applicant\b|completing\s+this\s+application\s+will\s+help)\b/i;

const POLICY_STRUCTURE_RE =
  /\b(policy\s+number|policy\s+#|effective\s+date|purpose\s*:|policy\s+statement|eligibility\s+criteria|scope\s*:|definitions\s*:|billing\s+and\s+collection|extraordinary\s+collection\s+actions|\beca\b)\b/i;

const COMMON_EN_WORDS_RE =
  /\b(the|and|for|of|to|in|is|be|or|with|that|this|are|not|will|from|patient|hospital|care|policy|financial|medical|services|assistance|income|billing|discount|eligible|application)\b/gi;

function readableWordCount(text) {
  return (text.match(/[a-zA-Z]{2,}/g) || []).length;
}

function readableCharLength(text) {
  return text.replace(/[^a-zA-Z0-9\s.,;:'"()/%$-]/g, '').replace(/\s+/g, ' ').trim().length;
}

function commonEnglishWordCount(text) {
  return (text.match(COMMON_EN_WORDS_RE) || []).length;
}

/**
 * Classify extracted PDF text into:
 * - needs_ocr_check (< 200 readable chars or custom-encoded unreadable font stream)
 * - reject_junk (matches Instant-Reject signals and fails strong-FAP safeguard)
 * - valid (>= 2 positive signals OR >= 1 strong signal without overriding junk dominance)
 * - borderline (everything else)
 */
export function classifyPolicyPdfText(fullText, page1Text = '') {
  const cleanFull = String(fullText || '').replace(/\s+/g, ' ').trim();
  const cleanP1 = String(page1Text || cleanFull.slice(0, 3500)).replace(/\s+/g, ' ').trim();
  // Collapse single-letter spacing (e.g. "F i n a n c i a l" -> "Financial") for matching
  const deSpacedFull = cleanFull.replace(/\b(?:[A-Za-z]\s+){3,}[A-Za-z]\b/g, (m) => m.replace(/\s+/g, ''));
  const deSpacedP1 = cleanP1.replace(/\b(?:[A-Za-z]\s+){3,}[A-Za-z]\b/g, (m) => m.replace(/\s+/g, ''));
  const searchFull = deSpacedFull !== cleanFull ? `${cleanFull}\n${deSpacedFull}` : cleanFull;
  const searchP1 = deSpacedP1 !== cleanP1 ? `${cleanP1}\n${deSpacedP1}` : cleanP1;
  const headerSlice = searchP1.slice(0, 1500);
  const titleSlice = searchP1.slice(0, 600);
  const readableLen = readableCharLength(cleanFull);
  const words = readableWordCount(cleanFull);
  const enWords = commonEnglishWordCount(searchFull);

  // Detect non-English first so Spanish/etc. documents aren't mistaken for unreadable OCR or valid English FAPs
  const nonEnglishCat = JUNK_CATEGORIES.find((c) => c.id === 'non_english');
  const spanishHits = (searchFull.match(SPANISH_WORDS_RE) || []).length;
  if (nonEnglishCat && nonEnglishCat.re.test(searchP1) && (enWords < 40 || spanishHits >= 8)) {
    return {
      classification: 'reject_junk',
      positiveSignals: [],
      strongSignals: [],
      junkCategories: ['non_english'],
      readableLen,
      preview: cleanFull.slice(0, 200),
    };
  }

  if (readableLen < 200 || words < 25 || enWords < 8) {
    return {
      classification: 'needs_ocr_check',
      positiveSignals: [],
      strongSignals: [],
      junkCategories: [],
      readableLen,
      preview: cleanFull.slice(0, 200),
    };
  }

  const positiveSignals = [];
  const strongSignals = [];
  for (const sig of POSITIVE_SIGNALS) {
    if (sig.re.test(searchFull)) {
      positiveSignals.push(sig.id);
      if (sig.strong) strongSignals.push(sig.id);
    }
  }

  // Non-AGB strong signals (important so an AGB-only sheet isn't saved solely by "amounts generally billed")
  const corePolicySignals = positiveSignals.filter((s) => !['agb', 'amounts_generally_billed'].includes(s));
  const strongCoreFap = strongSignals.some((s) => ['501r', 'federal_poverty', 'fpl', 'fpg', 'poverty_guidelines'].includes(s));

  const junkCategories = [];
  for (const cat of JUNK_CATEGORIES) {
    const primaryHit = cat.re.test(headerSlice) || cat.re.test(searchP1);
    const secondaryHit =
      cat.secondaryRe &&
      (cat.secondaryRe.test(headerSlice) || cat.secondaryRe.test(searchP1)) &&
      cat.secondaryContextRe.test(searchFull);
    if (primaryHit || secondaryHit) {
      junkCategories.push(cat.id);
    }
  }

  // Blank application / form / checklist / cover letter / IRS 4506-T / FAQ detection
  let formHits = 0;
  for (const re of BLANK_APP_FORM_SIGNALS) {
    if (re.test(searchFull)) formHits++;
  }
  const hasAppTitle = /\b(financial\s+assistance|charity\s+care|discount|indigent)\s+application\b|\bapplication\s+for\s+(?:financial\s+assistance|charity\s+care)\b/i.test(headerSlice);
  const compactHeader = headerSlice.toLowerCase().replace(/[^a-z0-9]/g, '');
  const hasAuxNonPolicyTitle =
    NON_POLICY_AUX_DOC_RE.test(headerSlice) ||
    compactHeader.includes('requireddocumentationforfinancialassistance') ||
    compactHeader.includes('requireddocumentsforfinancialassistance');
  const hasPolicyStructure = POLICY_STRUCTURE_RE.test(searchFull);
  const isBlankApp =
    (formHits >= 4 && !strongCoreFap && !hasPolicyStructure) ||
    (hasAppTitle && formHits >= 3 && !strongCoreFap && positiveSignals.length < 3) ||
    (hasAuxNonPolicyTitle && !strongCoreFap && positiveSignals.length < 2);
  if (isBlankApp) {
    junkCategories.push('blank_application');
  }

  const titleIsRxNsaPrivacy =
    JUNK_CATEGORIES.slice(0, 3).some((c) => c.re.test(titleSlice)) &&
    strongSignals.length === 0;
  const titleIsProviderList =
    /\b(covered\s+providers?|providers?\s+not\s+covered|full\s+list\s+of\s+financial\s+assistance\s+policy\s+providers|provider\s+list|provider\s+listing|provider\s+directory)\b/i.test(titleSlice.slice(0, 260)) &&
    !strongCoreFap &&
    !hasPolicyStructure;
  const isProviderListOnly =
    (junkCategories.includes('provider_list_or_agb_sheet') &&
      !strongCoreFap &&
      !hasPolicyStructure &&
      corePolicySignals.length < 3) ||
    titleIsProviderList;
  if (titleIsProviderList && !junkCategories.includes('provider_list_or_agb_sheet')) {
    junkCategories.push('provider_list_or_agb_sheet');
  }

  if (
    (junkCategories.length > 0 && positiveSignals.length < 2 && strongSignals.length === 0) ||
    isBlankApp ||
    titleIsRxNsaPrivacy ||
    isProviderListOnly
  ) {
    return {
      classification: 'reject_junk',
      positiveSignals,
      strongSignals,
      junkCategories,
      readableLen,
      preview: cleanFull.slice(0, 200),
    };
  }

  if (positiveSignals.length >= 2 || strongSignals.length >= 1) {
    return {
      classification: 'valid',
      positiveSignals,
      strongSignals,
      junkCategories,
      readableLen,
      preview: cleanFull.slice(0, 200),
    };
  }

  return {
    classification: 'borderline',
    positiveSignals,
    strongSignals,
    junkCategories,
    readableLen,
    preview: cleanFull.slice(0, 200),
  };
}

/** Convenience wrapper for post-download validation in scripts/crawl-policies.mjs. */
export function auditPdfBuffer(buf) {
  const { fullText, page1Text, pageCount } = extractFirstPagesText(buf, { maxPages: 10 });
  return { ...classifyPolicyPdfText(fullText, page1Text), pageCount };
}

const HARD_JUNK_CATEGORIES = new Set([
  'prescription_pharmacy',
  'price_transparency_nsa',
  'privacy_admin',
  'non_english',
  'blank_application',
]);

// Topics a real FAP often mentions in passing on page 1 (HIPAA, prescription programs, No Surprises Act)
const INCIDENTAL_JUNK_CATEGORIES = new Set(['prescription_pharmacy', 'price_transparency_nsa', 'privacy_admin']);
const CORE_FAP_SIGNALS = new Set(['501r', 'federal_poverty', 'fpl', 'fpg', 'poverty_guidelines']);

/**
 * Strict post-download FAP validation gate:
 * requires positive 501(r)/FPL/AGB/charity signals (`classification === 'valid'`)
 * and zero hard junk category matches (Rx assistance, NSA, HIPAA, non-English, blank form).
 * Exception: Rx/NSA/HIPAA mentions are treated as incidental when the document is
 * unmistakably a FAP (a core 501(r)/poverty-guideline signal and >= 6 positive signals).
 * Non-English and blank-application matches are always fatal.
 */
export function passesStrictFapGate(audit) {
  if (!audit || audit.classification !== 'valid') return false;
  const hard = (audit.junkCategories || []).filter((c) => HARD_JUNK_CATEGORIES.has(c));
  if (!hard.length) return true;
  const unmistakableFap =
    (audit.strongSignals || []).some((s) => CORE_FAP_SIGNALS.has(s)) && (audit.positiveSignals || []).length >= 6;
  return unmistakableFap && hard.every((c) => INCIDENTAL_JUNK_CATEGORIES.has(c));
}

/* ---------- CLI Runner ---------- */

function buildReferenceIndex() {
  const refs = new Map(); // sha256 -> [{ shard, hospitalId, hospitalName, policyKey, sourceUrl }]
  for (const shard of SHARDS) {
    const data = JSON.parse(readFileSync(join(ROOT, 'data', 'shards', `${shard}.json`), 'utf8'));
    for (const r of data) {
      if (!r.policies) continue;
      for (const k of ['fap', 'charityCare', 'uninsuredDiscount']) {
        const e = r.policies[k];
        if (!e?.sha256) continue;
        if (!refs.has(e.sha256)) refs.set(e.sha256, []);
        refs.get(e.sha256).push({
          shard,
          hospitalId: r.id,
          hospitalName: r.name,
          state: r.state,
          policyKey: k,
          sourceUrl: e.sourceUrl,
        });
      }
    }
  }
  return refs;
}

function purgeRejectedBlobs(rejectedSet) {
  let deletedBlobs = 0;
  let deletedBytes = 0;
  for (const sha of rejectedSet) {
    const p = join(ROOT, 'policies', 'sha256', `${sha}.pdf`);
    if (existsSync(p)) {
      deletedBytes += readFileSync(p).length;
      unlinkSync(p);
      deletedBlobs++;
    }
  }

  let resetEntries = 0;
  const affectedHospitals = new Set();
  for (const shard of SHARDS) {
    const shardPath = join(ROOT, 'data', 'shards', `${shard}.json`);
    const records = JSON.parse(readFileSync(shardPath, 'utf8'));
    let shardChanged = false;
    for (const r of records) {
      if (!r.policies) continue;
      for (const k of ['fap', 'charityCare', 'uninsuredDiscount']) {
        const e = r.policies[k];
        if (!e?.sha256 || !rejectedSet.has(e.sha256)) continue;
        e.status = 'not_found';
        e.sourceUrl = null;
        e.localPath = null;
        e.sha256 = null;
        e.etag = null;
        e.lastUpdated = null;
        e.dateSource = 'none';
        resetEntries++;
        affectedHospitals.add(r.id);
        shardChanged = true;
      }
      // If FAP was reset to not_found, also reset any secondary policies that were combined_in_fap
      if (r.policies.fap?.status === 'not_found') {
        for (const k of ['charityCare', 'uninsuredDiscount']) {
          const e = r.policies[k];
          if (e?.status === 'combined_in_fap') {
            e.status = 'not_found';
            e.sourceUrl = null;
            e.localPath = null;
            e.sha256 = null;
            e.etag = null;
            e.lastUpdated = null;
            e.dateSource = 'none';
            shardChanged = true;
          }
        }
      }
    }
    if (shardChanged) {
      records.sort(compareCanonical);
      writeFileSync(shardPath, JSON.stringify(records, null, 2) + '\n');
    }
  }

  return { deletedBlobs, deletedMB: Math.round((deletedBytes / 1048576) * 100) / 100, resetEntries, affectedHospitals: affectedHospitals.size };
}

function parseArgs(argv) {
  const opts = { purge: false, out: 'tmp/blob-audit-report.json' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--purge') opts.purge = true;
    else if (a === '--out') opts.out = argv[++i];
    else if (a.startsWith('--out=')) opts.out = a.slice('--out='.length);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const shaDir = join(ROOT, 'policies', 'sha256');
  const files = readdirSync(shaDir).filter((f) => f.endsWith('.pdf')).sort();
  const refs = buildReferenceIndex();

  const counts = { total: files.length, valid: 0, reject_junk: 0, borderline: 0, needs_ocr_check: 0 };
  const categoryStats = {};
  const rejected = [];
  const borderline = [];
  const needsOcr = [];

  for (const filename of files) {
    const sha256 = filename.replace(/\.pdf$/, '');
    const fullPath = join(shaDir, filename);
    const buf = readFileSync(fullPath);
    const res = auditPdfBuffer(buf);
    counts[res.classification]++;

    const refList = refs.get(sha256) || [];
    const hospitalIds = [...new Set(refList.map((x) => x.hospitalId))];
    const sampleUrl = refList[0]?.sourceUrl || null;
    const item = {
      sha256,
      filename,
      sizeBytes: buf.length,
      classification: res.classification,
      hospitalCount: hospitalIds.length,
      referenceCount: refList.length,
      sampleHospital: refList[0]?.hospitalName || null,
      sampleUrl,
      positiveSignals: res.positiveSignals,
      junkCategories: res.junkCategories,
      readableLen: res.readableLen,
      preview: res.preview,
    };

    if (res.classification === 'reject_junk') {
      rejected.push(item);
      for (const cat of res.junkCategories) {
        if (!categoryStats[cat]) categoryStats[cat] = { blobs: 0, hospitals: new Set(), examples: [] };
        categoryStats[cat].blobs++;
        for (const hid of hospitalIds) categoryStats[cat].hospitals.add(hid);
        if (categoryStats[cat].examples.length < 5) {
          categoryStats[cat].examples.push({
            sha256: sha256.slice(0, 12),
            hospitals: hospitalIds.length,
            sampleUrl,
            preview: res.preview.slice(0, 120),
          });
        }
      }
    } else if (res.classification === 'borderline') {
      borderline.push(item);
    } else if (res.classification === 'needs_ocr_check') {
      needsOcr.push(item);
    }
  }

  const categorySummary = Object.entries(categoryStats)
    .map(([category, info]) => ({
      category,
      blobs: info.blobs,
      affectedHospitals: info.hospitals.size,
      examples: info.examples,
    }))
    .sort((a, b) => b.affectedHospitals - a.affectedHospitals || b.blobs - a.blobs);

  const report = {
    generatedAt: new Date().toISOString(),
    counts,
    categorySummary,
    rejected: rejected.sort((a, b) => b.hospitalCount - a.hospitalCount),
    borderline: borderline.sort((a, b) => b.hospitalCount - a.hospitalCount),
    needsOcrCheck: needsOcr.sort((a, b) => b.hospitalCount - a.hospitalCount),
  };

  const outPath = resolve(ROOT, opts.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');

  console.log(`Audited ${counts.total} blobs: valid=${counts.valid}, reject_junk=${counts.reject_junk}, borderline=${counts.borderline}, needs_ocr_check=${counts.needs_ocr_check}`);
  console.log(`Wrote report to ${opts.out}`);
  for (const c of categorySummary) {
    console.log(`  [junk] ${c.category}: ${c.blobs} blobs, ${c.affectedHospitals} hospitals`);
  }

  if (opts.purge && rejected.length > 0) {
    const purgeStats = purgeRejectedBlobs(new Set(rejected.map((x) => x.sha256)));
    console.log(`Purged ${purgeStats.deletedBlobs} blobs (${purgeStats.deletedMB} MB); reset ${purgeStats.resetEntries} policy entries across ${purgeStats.affectedHospitals} hospitals.`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
