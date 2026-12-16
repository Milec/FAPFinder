#!/usr/bin/env node
// Resumable, concurrent hospital financial assistance policy crawler.
// Usage: node scripts/crawl-policies.mjs --shard east|central|west [--concurrency 20] [--limit N] [--timeout 12000] [--checkpoint 25] [--recheck-not-found]
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { compareCanonical, isFederalMilitaryOrIhs } from '../assets/directory-logic.js';
import { auditPdfBuffer } from './audit-blobs.mjs';
import { isValidHttpUrl, sha256Buffer, validateRecord } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_HTML_BYTES = 1.5 * 1024 * 1024;
const MAX_PDF_BYTES = 12 * 1024 * 1024; // 12 MB single-file safety cap
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MULTI_HOSPITAL_SYSTEM_DOMAINS = new Set([
  'hcahealthcare.com', 'hcadam.com', 'ascension.org', 'commonspirit.org', 'dignityhealth.org',
  'catholichealthinitiatives.org', 'trinity-health.org', 'adventhealth.com', 'providence.org',
  'sutterhealth.org', 'kaiserpermanente.org', 'bannerhealth.com', 'bswhealth.com', 'texashealth.org',
  'memorialhermann.org', 'advocatehealth.org', 'atriumhealth.org', 'aurorahealthcare.org',
  'bonsecours.com', 'mercy.com', 'mercy.net', 'ssmhealth.com', 'intermountainhealth.org',
  'intermountainhealthcare.org', 'sanfordhealth.org', 'avera.org', 'northwell.edu', 'ynhhs.org',
  'hartfordhealthcare.org', 'upmc.com', 'clevelandclinic.org', 'mayoclinic.org', 'iuhealth.org',
  'corewellhealth.org', 'spectrumhealth.org', 'henryford.com', 'baptisthealth.com', 'baptisthealthal.com',
  'baptisthealth.net', 'baptist-health.com', 'novanthealth.org', 'sentara.com', 'inova.org',
  'medstarhealth.org', 'piedmont.org', 'wellstar.org', 'emoryhealthcare.org', 'ochsner.org',
  'uhhospitals.org', 'ohiohealth.com', 'mountsinai.org', 'nyulangone.org', 'nyp.org',
  'massgeneralbrigham.org', 'rwjbh.org', 'hackensackmeridianhealth.org', 'geisinger.org',
  'pennmedicine.org', 'jeffersonhealth.org', 'mainlinehealth.org', 'towerhealth.org', 'wellspan.org',
  'christushealth.org', 'tenethealth.com', 'chs.net', 'lifepointhealth.net', 'scionhealth.com',
  'primehealthcare.com', 'uhsinc.com', 'essentiahealth.org', 'allinahealth.org', 'mhealthfairview.org',
  'healthpartners.com', 'marshfieldclinic.org', 'froedtert.com', 'uwhealth.org', 'unitypoint.org',
  'bjc.org', 'integrishealth.org', 'munsonhealthcare.org', 'mclaren.org', 'franciscanhealth.org',
  'parkview.com', 'ecommunity.com', 'deaconess.com', 'nortonhealthcare.com', 'balladhealth.org',
  'vumc.org', 'prismahealth.org', 'muschealth.org', 'unchealth.org', 'dukehealth.org',
  'ecuhealth.org', 'carilionclinic.org', 'wvumedicine.org', 'lvhn.org', 'ahn.org',
  'rochesterregional.org', 'endeavorhealth.org', 'osfhealthcare.org', 'mercyone.org', 'chihealth.com',
  'peacehealth.org', 'multicare.org', 'legacyhealth.org', 'vmfh.org', 'honorhealth.com',
  'uchealth.org', 'adventisthealth.org', 'scripps.org', 'sharp.com', 'memorialcare.org',
  'nuvancehealth.org', 'orlandohealth.com', 'baycare.org', 'adventhealth.org', 'nm.org',
  'advocateaurorahealth.org', 'aurora.org', 'stlukesonline.org', 'mountainstar.com', 'hcafloridahealthcare.com',
  'hcavirginia.com', 'hcamidwest.com', 'hcamidsouth.com', 'hcahoustonhealthcare.com', 'medicalcityhealthcare.com',
  'methodisthealthsystem.org', 'methodisthealth.org', 'steward.org', 'ardenthealth.com', 'quorumhealth.com',
]);

/* ---------- URL & Domain Helpers ---------- */

function registrableDomain(urlStr) {
  try {
    const parts = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '').split('.');
    if (parts.length <= 2) return parts.join('.');
    const sld = parts[parts.length - 2];
    const tld = parts[parts.length - 1];
    if (['co', 'org', 'gov', 'edu', 'ac', 'com', 'net'].includes(sld) && tld.length === 2 && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  } catch {
    return '';
  }
}

function normalizeUrl(raw, base = null) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/&amp;/g, '&');
  if (!trimmed || /^(mailto:|tel:|javascript:|data:|#)/i.test(trimmed)) return null;
  try {
    const u = base ? new URL(trimmed, base) : new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    const s = u.toString();
    return isValidHttpUrl(s) ? s : null;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function htmlToText(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

function extractLinks(html, baseUrl) {
  const links = [];
  const seen = new Set();
  const re = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const rawHref = m[1] ?? m[2] ?? m[3] ?? '';
    const url = normalizeUrl(rawHref, baseUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const text = decodeHtmlEntities(m[4].replace(/<[^>]+>/g, ' ')).slice(0, 220);
    links.push({ url, text });
  }
  return links;
}

/* ---------- Per-Host Polite Semaphore & Cached Fetch ---------- */

const hostQueues = new Map();
const MAX_PER_HOST = 3;

async function withHostLimit(urlStr, fn) {
  let host = 'unknown';
  try {
    host = new URL(urlStr).hostname.toLowerCase();
  } catch {}
  let state = hostQueues.get(host);
  if (!state) {
    state = { active: 0, queue: [] };
    hostQueues.set(host, state);
  }
  if (state.active >= MAX_PER_HOST) {
    await new Promise((r) => state.queue.push(r));
  }
  state.active++;
  try {
    return await fn();
  } finally {
    state.active--;
    const next = state.queue.shift();
    if (next) next();
    else if (state.active === 0) hostQueues.delete(host);
  }
}

async function readStreamLimited(response, maxBytes) {
  const cl = Number(response.headers.get('content-length') || 0);
  if (cl > maxBytes) {
    try { await response.body?.cancel(); } catch {}
    return { tooLarge: true, buf: null };
  }
  const reader = response.body?.getReader();
  if (!reader) return { tooLarge: false, buf: Buffer.alloc(0) };
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { tooLarge: true, buf: null };
      }
      chunks.push(Buffer.from(value));
    }
  } catch {
    return { tooLarge: false, buf: Buffer.concat(chunks) };
  }
  return { tooLarge: false, buf: Buffer.concat(chunks) };
}

const htmlCache = new Map();
const HTML_CACHE_MAX = 4000;

async function fetchUrl(url, { timeoutMs = 12000, expectPdf = false, useCache = true } = {}) {
  if (useCache && !expectPdf && htmlCache.has(url)) return htmlCache.get(url);

  const result = await withHostLimit(url, async () => {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent': USER_AGENT,
          Accept: expectPdf
            ? 'application/pdf,application/octet-stream,*/*;q=0.8'
            : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      const finalUrl = normalizeUrl(res.url) || url;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const etag = res.headers.get('etag') || null;
      const lastModified = res.headers.get('last-modified') || null;
      const httpStatus = res.status;

      if (!res.ok) {
        try { await res.body?.cancel(); } catch {}
        return { ok: false, url: finalUrl, httpStatus, etag, lastModified, contentType, buf: null, text: '', error: `HTTP ${httpStatus}` };
      }

      const isPdfResp = expectPdf || contentType.includes('application/pdf') || /\.pdf(\?|$)/i.test(finalUrl);
      const { tooLarge, buf } = await readStreamLimited(res, isPdfResp ? MAX_PDF_BYTES : MAX_HTML_BYTES);
      if (tooLarge || !buf) {
        return { ok: false, url: finalUrl, httpStatus, etag, lastModified, contentType, buf: null, text: '', error: 'too_large' };
      }
      const isPdfMagic = buf.length > 1024 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
      const text = isPdfMagic ? '' : buf.toString('utf8');
      return {
        ok: true,
        url: finalUrl,
        httpStatus,
        etag,
        lastModified,
        contentType,
        isPdf: isPdfMagic,
        buf: isPdfMagic ? buf : null,
        text,
        error: null,
      };
    } catch (err) {
      return { ok: false, url, httpStatus: null, etag: null, lastModified: null, contentType: '', isPdf: false, buf: null, text: '', error: err?.name || err?.message || 'fetch_error' };
    }
  });

  if (useCache && !expectPdf && !result.isPdf) {
    if (htmlCache.size >= HTML_CACHE_MAX) htmlCache.clear();
    htmlCache.set(url, result);
    if (result.url && result.url !== url) htmlCache.set(result.url, result);
  }
  return result;
}

/* ---------- Pure-Node PDF Text & Date Extraction ---------- */

const MONTHS = {
  jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
  apr: '04', april: '04', may: '05', jun: '06', june: '06',
  jul: '07', july: '07', aug: '08', august: '08', sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
};

function validYear(y) {
  const n = Number(y);
  return n >= 2010 && n <= 2027;
}

function validMonth(m) {
  const n = Number(m);
  return n >= 1 && n <= 12;
}

function validDay(d) {
  const n = Number(d);
  return n >= 1 && n <= 31;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function extractPdfStringsFromChunk(str) {
  // Linear-time O(n) PDF TJ/Tj text extractor (no backtracking regexes!)
  const out = [];
  const len = Math.min(str.length, 400000);
  let i = 0;
  let inArr = false;
  let arrBuf = '';

  const readLiteral = () => {
    // str[i] === '('
    i++;
    let depth = 1;
    let s = '';
    while (i < len && depth > 0) {
      const ch = str[i++];
      if (ch === '\\' && i < len) {
        const nxt = str[i++];
        if (nxt === 'n') s += '\n';
        else if (nxt === 'r' || nxt === 't') s += ' ';
        else if (nxt >= '0' && nxt <= '7') {
          let oct = nxt;
          if (i < len && str[i] >= '0' && str[i] <= '7') oct += str[i++];
          if (i < len && str[i] >= '0' && str[i] <= '7') oct += str[i++];
          const code = parseInt(oct, 8);
          if (code >= 32 && code <= 126) s += String.fromCharCode(code);
        } else {
          s += nxt;
        }
      } else if (ch === '(') {
        depth++;
        s += ch;
      } else if (ch === ')') {
        depth--;
        if (depth > 0) s += ch;
      } else {
        const code = ch.charCodeAt(0);
        if (code >= 32 && code <= 126) s += ch;
      }
    }
    return s;
  };

  while (i < len && out.length < 10000) {
    const ch = str[i];
    if (ch === '[') {
      inArr = true;
      arrBuf = '';
      i++;
    } else if (ch === ']' && inArr) {
      inArr = false;
      i++;
      if (arrBuf.trim()) out.push(arrBuf);
      arrBuf = '';
    } else if (ch === '(') {
      const lit = readLiteral();
      if (inArr) arrBuf += lit;
      else if (lit.trim()) out.push(lit);
    } else if (inArr && (ch === '-' || (ch >= '0' && ch <= '9'))) {
      let numStr = ch;
      i++;
      while (i < len && ((str[i] >= '0' && str[i] <= '9') || str[i] === '.')) numStr += str[i++];
      if (Number(numStr) < -120) arrBuf += ' ';
    } else {
      i++;
    }
  }
  return out.join(' ');
}

export function extractPdfTextSample(buf) {
  if (!buf || buf.length < 100) return '';
  const pieces = [];
  const rawLatin = buf.toString('latin1');

  // 1. Decompress up to first 35 FlateDecode streams (usually covers pages 1-6 + headers/footers)
  let pos = 0;
  let streamsDecoded = 0;
  while (streamsDecoded < 35 && pos < buf.length) {
    const sIdx = rawLatin.indexOf('stream', pos);
    if (sIdx === -1) break;
    const eIdx = rawLatin.indexOf('endstream', sIdx + 6);
    if (eIdx === -1) break;
    let start = sIdx + 6;
    if (buf[start] === 0x0d && buf[start + 1] === 0x0a) start += 2;
    else if (buf[start] === 0x0a || buf[start] === 0x0d) start += 1;
    const len = eIdx - start;
    pos = eIdx + 9;
    if (len <= 8 || len > 512 * 1024) continue;
    const slice = buf.subarray(start, eIdx);
    let inflated = null;
    try {
      inflated = inflateSync(slice);
    } catch {
      try {
        inflated = inflateRawSync(slice);
      } catch {}
    }
    if (inflated && inflated.length > 0 && inflated.length < 2 * 1024 * 1024) {
      const txt = extractPdfStringsFromChunk(inflated.toString('latin1'));
      if (txt.length > 10) {
        pieces.push(txt);
        streamsDecoded++;
      }
    }
  }

  // Also capture any uncompressed text chunks near start/end of PDF
  const headText = extractPdfStringsFromChunk(rawLatin.slice(0, 60000));
  if (headText) pieces.push(headText);
  return pieces.join(' ').replace(/\s+/g, ' ').slice(0, 120000);
}

function parseDateCandidatesFromText(text) {
  if (!text) return [];
  const results = [];
  // Prioritize dates appearing within 120 chars after a policy date keyword
  const kwRe = /\b(effective(?:\s+date)?|last\s+revised|revised(?:\s+date)?|revision(?:\s+date)?|board\s+approv(?:ed|al)(?:\s+date)?|approved(?:\s+date)?|last\s+updated|updated|review(?:ed)?(?:\s+date)?|policy\s+date|adopted|origination|effective\s+as\s+of|date\s+effective)\b[\s:.\-–—]{0,20}([^;|\n]{4,60})/gi;
  let m;
  while ((m = kwRe.exec(text)) !== null) {
    const parsed = parseSingleDate(m[2]);
    if (parsed) results.push(parsed);
  }
  return results;
}

function parseSingleDate(snippet) {
  if (!snippet) return null;
  // YYYY-MM-DD or YYYY/MM/DD
  let m = snippet.match(/\b(20[12]\d)[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (m && validYear(m[1])) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;

  // MM/DD/YYYY or MM-DD-YYYY
  m = snippet.match(/\b(0?[1-9]|1[0-2])[/-](0?[1-9]|[12]\d|3[01])[/-](20[12]\d)\b/);
  if (m && validYear(m[3])) return `${m[3]}-${pad2(m[1])}-${pad2(m[2])}`;

  // Month DD, YYYY (e.g., January 1, 2026 or Oct. 15, 2025)
  m = snippet.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?,?\s+(20[12]\d)\b/i);
  if (m && validYear(m[3])) return `${m[3]}-${MONTHS[m[1].toLowerCase()]}-${pad2(m[2])}`;

  // DD Month YYYY
  m = snippet.match(/\b(0?[1-9]|[12]\d|3[01])\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+(20[12]\d)\b/i);
  if (m && validYear(m[3])) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${pad2(m[1])}`;

  // Month YYYY
  m = snippet.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+(20[12]\d)\b/i);
  if (m && validYear(m[2])) return `${m[2]}-${MONTHS[m[1].toLowerCase()]}`;

  // MM/YYYY
  m = snippet.match(/\b(0?[1-9]|1[0-2])\/(20[12]\d)\b/);
  if (m && validYear(m[2])) return `${m[2]}-${pad2(m[1])}`;

  // FY 2025 / 2026
  m = snippet.match(/\b(?:fy\s*)?(20[12]\d)\b/i);
  if (m && validYear(m[1])) return m[1];

  return null;
}

function pickMostRecentDate(dates) {
  if (!dates.length) return null;
  const padSort = (d) => (d.length === 4 ? `${d}-00-00` : d.length === 7 ? `${d}-00` : d);
  return [...dates].sort((a, b) => (padSort(b) > padSort(a) ? 1 : padSort(b) < padSort(a) ? -1 : b.length - a.length))[0];
}

function extractDateFromUrl(urlStr) {
  if (!urlStr) return null;
  let pathPart = urlStr;
  try {
    pathPart = decodeURIComponent(new URL(urlStr).pathname);
  } catch {}
  let m = pathPart.match(/(?:^|[^0-9])(20[12]\d)[-_](0[1-9]|1[0-2])[-_](0[1-9]|[12]\d|3[01])(?:[^0-9]|$)/);
  if (m && validYear(m[1])) return `${m[1]}-${m[2]}-${m[3]}`;
  m = pathPart.match(/(?:^|[^0-9])(0[1-9]|1[0-2])[-_](0[1-9]|[12]\d|3[01])[-_](20[12]\d)(?:[^0-9]|$)/);
  if (m && validYear(m[3])) return `${m[3]}-${m[1]}-${m[2]}`;
  m = pathPart.match(/(?:^|[^0-9])(20[12]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:[^0-9]|$)/);
  if (m && validYear(m[1])) return `${m[1]}-${m[2]}-${m[3]}`;
  m = pathPart.match(/(?:^|[^0-9])(20[12]\d)[-_/](0[1-9]|1[0-2])(?:[^0-9]|$)/);
  if (m && validYear(m[1])) return `${m[1]}-${m[2]}`;
  m = pathPart.match(/(?:^|[^0-9])(?:fy)?(20[12]\d)(?:[^0-9]|$)/i);
  if (m && validYear(m[1])) return m[1];
  return null;
}

function extractDateFromPdfMetadata(buf, lastModifiedHeader) {
  if (buf) {
    const raw = buf.toString('latin1');
    for (const tag of ['ModDate', 'CreationDate']) {
      const m = raw.match(new RegExp(`/${tag}\\s*\\(D:(20[12]\\d)(0[1-9]|1[0-2])?(0[1-9]|[12]\\d|3[01])?`));
      if (m && validYear(m[1])) {
        if (m[2] && m[3] && validMonth(m[2]) && validDay(m[3])) return `${m[1]}-${m[2]}-${m[3]}`;
        if (m[2] && validMonth(m[2])) return `${m[1]}-${m[2]}`;
        return m[1];
      }
    }
    // Check XMP XML dates (`<xmp:ModifyDate>2025-12-15T...`, `<xmp:CreateDate>`)
    for (const tag of ['xmp:ModifyDate', 'xmp:MetadataDate', 'xmp:CreateDate']) {
      const m = raw.match(new RegExp(`<${tag}>(20[12]\\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])`));
      if (m && validYear(m[1])) return `${m[1]}-${m[2]}-${m[3]}`;
    }
  }
  if (lastModifiedHeader) {
    const dt = new Date(lastModifiedHeader);
    if (!Number.isNaN(dt.getTime()) && validYear(dt.getUTCFullYear())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  return null;
}

export function extractPolicyDate({ text = '', url = '', pdfBuf = null, lastModified = null }) {
  const textDates = parseDateCandidatesFromText(text);
  const bestText = pickMostRecentDate(textDates);
  if (bestText) return { lastUpdated: bestText, dateSource: 'document_text' };

  const urlDate = extractDateFromUrl(url);
  if (urlDate) return { lastUpdated: urlDate, dateSource: 'filename' };

  const metaDate = extractDateFromPdfMetadata(pdfBuf, lastModified);
  if (metaDate) return { lastUpdated: metaDate, dateSource: 'file_metadata_only' };

  return { lastUpdated: null, dateSource: 'none' };
}

/* ---------- Link Scoring & Classification ---------- */

// Split camelCase and separators into word tokens alongside raw string matching so
// filenames like BurmeseFinancialAssistanceApplication.pdf or _Provider-List_ are caught reliably.
function expandForMatch(s) {
  return String(s || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
}

export const NON_ENGLISH_RE =
  /(?:spanish|espanol|español|chinese|vietnamese|russian|arabic|korean|tagalog|french|haitian|creole|portuguese|polish|somali|hmong|farsi|burmese|nepali|ukrainian|japanese|hindi|amharic|armenian|khmer|cambodian|punjabi|urdu|bengali|gujarati|italian|german|greek|hebrew|navajo|yupik|cantonese|mandarin|bosnian|croatian|serbian|albanian|swahili|tigrinya|marshallese|chuukese|samoan|tongan|ilocano|en[\s_-]*espa)|\b(lao|thai|karen)\b|(?:[\/_.-](es|sp|zh|vi|ru|ar|ko|tl|fr|pt|pl|so|ht|ja|hi|de|it|uk|fa|ur|bn|gu|pa|th|lo|km|am|hy|my|ne|el|he|sr|hr|bs|sq)(?:[\/_.-]|$))/i;

export const EXCLUDED_DOC_RE =
  /(?:application|apply[\s_-]*(?:for|now)|prescription|pharmacy|medication[\s_-]*assistance|provider[\s_-]*(?:list|listing|exclusion|exclusions|directory|roster|appendix|attachment)|providers?[\s_-]*(?:not[\s_-]*covered|excluded|covered|list|in[\s_-]*program)|(?:covered|participating|non[\s_-]*covered|excluded)[\s_-]*providers?|physician[\s_-]*list|list[\s_-]*of[\s_-]*providers|agb[\s_-]*(?:calc|calculation|english|rate|percent|percentage|summary|table|schedule|methodology|letter)|amt[\s_-]*gen[\s_-]*billed|amounts?[\s_-]*generally[\s_-]*billed[\s_-]*(?:calc|calculation|rate|percent|table|summary|english)|good[\s_-]*faith[\s_-]*estimate|no[\s_-]*surprises|surprise[\s_-]*bill|balance[\s_-]*billing[\s_-]*protection|privacy[\s_-]*practices?|hipaa|notice[\s_-]*of[\s_-]*privacy|patient[\s_-]*rights|medical[\s_-]*records?|advance[\s_-]*directive|charity[\s_-]*(?:application|app\b|form|cover[\s_-]*letter|screening[\s_-]*form)|financial[\s_-]*assistance[\s_-]*(?:form|directory|faq|contact)|fap[\s_-]*(?:application|app\b)|required[\s_-]*document(?:ation|s)?|screening[\s_-]*checklist|cover[\s_-]*letter|4506[\s_-]*t|faq[\s_-]*for[\s_-]*financial|indigent[\s_-]*care[\s_-]*report|worksheet|attestation|affidavit|income[\s_-]*verification|machine[\s_-]*readable|standard[\s_-]*charges|chargemaster|price[\s_-]*estimator|pay[\s_-]*online|mychart|patient[\s_-]*portal|bill[\s_-]*pay[\s_-]*portal)/i;

const PLS_RE =
  /\b(plain[\s_-]*language|pls\b|summary[\s_-]*of[\s_-]*financial|financial[\s_-]*assistance[\s_-]*summary|brochure|flyer|fact[\s_-]*sheet|at[\s_-]*a[\s_-]*glance|quick[\s_-]*guide)\b/i;

const BILLING_COLL_ONLY_RE =
  /\b(billing[\s_-]*(?:and|&)[\s_-]*collection|collections[\s_-]*policy|credit[\s_-]*(?:and|&)[\s_-]*collection|bad[\s_-]*debt)\b/i;

function isLikelyPdfUrl(url) {
  return /\.pdf(\?|#|$)/i.test(url) || /\/pdf\//i.test(url) || /[?&](format|type)=pdf\b/i.test(url) || /\/download\b/i.test(url);
}

function scoreBillingHubLink({ url, text }) {
  const rawHay = `${text} ${url}`;
  const hay = `${rawHay} ${expandForMatch(rawHay)}`.toLowerCase();
  if (NON_ENGLISH_RE.test(hay)) return -100;
  if (/\.(jpg|jpeg|png|gif|svg|css|js|mp4|zip|csv|json|xlsx)(\?|$)/i.test(url)) return -100;
  if (/(facebook|twitter|instagram|linkedin|youtube|tiktok|yelp)\.com/i.test(url)) return -100;
  if (/(mychart|pay\.|billpay|paymentportal|epay)/i.test(hay) && !/financial[\s_-]*assist|charity/i.test(hay)) return -20;

  let score = 0;
  if (/financial[\s_-]*assist/i.test(hay)) score += 60;
  if (/charity[\s_-]*care/i.test(hay)) score += 55;
  if (/financial[\s_-]*counsel|financial[\s_-]*help|financial[\s_-]*support|financial[\s_-]*aid/i.test(hay)) score += 40;
  if (/uninsured|self[\s_-]*pay/i.test(hay)) score += 35;
  if (/billing[\s_-]*(?:and|&)[\s_-]*(?:financial|insurance)/i.test(hay)) score += 35;
  if (/patient[\s_-]*financial/i.test(hay)) score += 35;
  if (/\bbilling\b/i.test(hay)) score += 22;
  if (/pay[\s_-]*(?:my|your|a)?[\s_-]*bill/i.test(hay)) score += 18;
  if (/price[\s_-]*transparency/i.test(hay)) score += 15;
  if (/patients?[\s_-]*(?:and|&)?[\s_-]*visitors?/i.test(hay) && score === 0) score += 6;
  if (isLikelyPdfUrl(url)) score -= 25; // hubs are HTML pages, not PDFs
  return score;
}

export function classifyPolicyCandidate({ url, text }) {
  const decoded = `${text} ${decodeURIComponentSafe(url)}`;
  const hay = `${decoded} ${expandForMatch(decoded)}`;
  if (NON_ENGLISH_RE.test(hay)) return null;
  if (/\.(jpg|jpeg|png|gif|svg|css|js|mp4|zip|csv|json|xlsx|docx?|pptx?)(\?|$)/i.test(url)) return null;

  const isPdf = isLikelyPdfUrl(url);
  const hasPolicyWord = /\b(policy|policies|fap\b|501\s*\(?r\)?|guidelines|program)\b/i.test(hay);
  if (EXCLUDED_DOC_RE.test(hay)) return null;

  const isBillingCollOnly = BILLING_COLL_ONLY_RE.test(hay) && !/financial[\s_-]*assist/i.test(hay);
  if (isBillingCollOnly) return null;

  const isPls = PLS_RE.test(hay);
  const hasFap = /financial[\s_-]*assist|\bfap\b|501\s*\(?r\)?|charity[\s_-]*care[\s_-]*(?:and|&)[\s_-]*financial/i.test(hay);
  const hasCharity = /\bcharity[\s_-]*care\b|\bindigent[\s_-]*care\b|\bfree[\s_-]*care\b/i.test(hay);
  const hasDiscount = /\b(uninsured|self[\s_-]*pay|selfpay|prompt[\s_-]*pay|cash[\s_-]*pay)\b.*\b(discount|policy|pricing|program)\b|\b(discount[\s_-]*policy|uninsured[\s_-]*policy|self[\s_-]*pay[\s_-]*policy)\b/i.test(hay);

  if (!hasFap && !hasCharity && !hasDiscount) return null;

  let kind = 'fap';
  let score = isPdf ? 50 : 10;

  if (hasDiscount && !hasFap) {
    kind = 'uninsuredDiscount';
    score += 30;
  } else if (hasCharity && !hasFap) {
    kind = 'charityCare';
    score += 30;
  } else {
    kind = 'fap';
    if (/financial[\s_-]*assistance[\s_-]*policy/i.test(hay)) score += 45;
    else if (/\bfap\b/i.test(hay)) score += 35;
    else if (/financial[\s_-]*assist/i.test(hay)) score += 25;
    if (hasPolicyWord) score += 15;
    if (isPls) score -= 30;
  }

  return { kind, url, text, isPdf, isPls, score };
}

function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function isSubstantivePolicyHtml(htmlText, kind) {
  if (!htmlText || htmlText.length < 700) return false;
  const lower = htmlText.toLowerCase();
  if (kind === 'fap') {
    const signals = [
      'financial assistance', 'federal poverty', 'fpl', 'charity care',
      'amounts generally billed', 'agb', 'eligible', 'eligibility',
      'emergency medical care', 'discount', 'uninsured', 'apply',
    ];
    let hits = 0;
    for (const s of signals) if (lower.includes(s)) hits++;
    return hits >= 4;
  }
  if (kind === 'charityCare') {
    return lower.includes('charity care') && (lower.includes('eligib') || lower.includes('poverty') || lower.includes('free care'));
  }
  if (kind === 'uninsuredDiscount') {
    return (lower.includes('uninsured') || lower.includes('self-pay') || lower.includes('self pay')) &&
      lower.includes('discount') && (lower.includes('%') || lower.includes('percent') || lower.includes('eligib'));
  }
  return false;
}

function checkCombinedInFap(fapText) {
  const lower = (fapText || '').toLowerCase();
  if (!lower) return { charity: false, discount: false };
  const charity = /\b(charity\s+care|free\s+care|100%\s+(?:discount|assistance|write[\s-]*off)|indigent\s+care|medically\s+indigent)\b/i.test(lower);
  const discount = /\b(uninsured|self[\s-]*pay|amounts?\s+generally\s+billed|\bagb\b|sliding[\s-]*scale\s+discount|partial\s+discount)\b/i.test(lower);
  return { charity, discount };
}

/* ---------- Entry Construction & Archiving ---------- */

function emptyEntry(overrides = {}) {
  return {
    status: 'not_found',
    sourceUrl: null,
    localPath: null,
    lastUpdated: null,
    dateSource: 'none',
    sha256: null,
    etag: null,
    httpStatus: null,
    consecutiveFailures: 0,
    archive: [],
    ...overrides,
  };
}

export function savePdfWithArchive({ rootDir, hospitalId, slug, pdfBuf, prevEntry, nowIso }) {
  const newSha = sha256Buffer(pdfBuf);
  const localPath = `policies/sha256/${newSha}.pdf`;
  const fullPath = join(rootDir, localPath);
  const archive = Array.isArray(prevEntry?.archive) ? [...prevEntry.archive] : [];

  if (prevEntry?.localPath && existsSync(join(rootDir, prevEntry.localPath))) {
    const oldFull = join(rootDir, prevEntry.localPath);
    const oldBuf = readFileSync(oldFull);
    const oldSha = prevEntry.sha256 || sha256Buffer(oldBuf);
    if (oldSha !== newSha) {
      let archRel = prevEntry.localPath;
      if (!archRel.startsWith('policies/sha256/')) {
        archRel = `policies/sha256/${oldSha}.pdf`;
        const archFull = join(rootDir, archRel);
        mkdirSync(dirname(archFull), { recursive: true });
        if (!existsSync(archFull)) writeFileSync(archFull, oldBuf);
      }
      archive.push({
        localPath: archRel,
        sha256: oldSha,
        lastUpdated: prevEntry.lastUpdated ?? null,
        archivedAt: nowIso,
      });
    }
  }

  mkdirSync(dirname(fullPath), { recursive: true });
  if (!existsSync(fullPath)) writeFileSync(fullPath, pdfBuf);
  return { localPath, sha256: newSha, archive };
}

/* ---------- System Hub Result Cache ---------- */

// Cache discovered policy artifacts by canonical billing hub URL so multi-hospital systems don't re-crawl
const hubDiscoveryCache = new Map();
const pdfDownloadCache = new Map(); // url -> { ok, url, httpStatus, etag, lastModified, isPdf, buf, text, pdfText, error }
const PDF_CACHE_MAX = 250;

async function fetchPdfCached(url, timeoutMs) {
  if (pdfDownloadCache.has(url)) return pdfDownloadCache.get(url);
  const res = await fetchUrl(url, { timeoutMs, expectPdf: true, useCache: false });
  if (res.ok && res.isPdf && res.buf) {
    res.pdfText = extractPdfTextSample(res.buf);
    res.contentAudit = auditPdfBuffer(res.buf);
  }
  if (pdfDownloadCache.size >= PDF_CACHE_MAX) pdfDownloadCache.clear();
  pdfDownloadCache.set(url, res);
  return res;
}

/* ---------- Core Hospital Audit ---------- */

const COMMON_HUB_PATHS = [
  '/financial-assistance',
  '/patients-visitors/financial-assistance',
  '/patients-and-visitors/financial-assistance',
  '/patients/financial-assistance',
  '/patients-visitors/billing-and-insurance/financial-assistance',
  '/patients/billing-and-insurance/financial-assistance',
  '/billing/financial-assistance',
  '/billing-and-financial-assistance',
  '/charity-care',
  '/financial-assistance-policy',
  '/billing',
  '/patient-financial-services',
  '/price-transparency',
];

async function discoverForHospital(record, { rootDir, timeoutMs }) {
  const nowIso = new Date().toISOString();
  const prev = record.policies || null;
  const startUrl = record.website;
  const origDomain = registrableDomain(startUrl);

  let homeRes = await fetchUrl(startUrl, { timeoutMs });
  if (!homeRes.ok && startUrl.startsWith('http://')) {
    const httpsTry = await fetchUrl(startUrl.replace(/^http:\/\//i, 'https://'), { timeoutMs });
    if (httpsTry.ok) homeRes = httpsTry;
  } else if (!homeRes.ok && startUrl.startsWith('https://')) {
    const httpTry = await fetchUrl(startUrl.replace(/^https:\/\//i, 'http://'), { timeoutMs });
    if (httpTry.ok) homeRes = httpTry;
  }

  let finalDomain = registrableDomain(homeRes.url || startUrl);
  let systemLevelPolicy =
    (finalDomain && origDomain && finalDomain !== origDomain) ||
    MULTI_HOSPITAL_SYSTEM_DOMAINS.has(finalDomain);

  const visitedPages = new Set();
  const allCandidates = [];
  let billingHubUrl = null;
  let billingHubHtmlText = '';
  let billingHubRes = null;

  const collectFromPage = (pageRes) => {
    if (!pageRes || !pageRes.ok || !pageRes.text) return [];
    const links = extractLinks(pageRes.text, pageRes.url);
    for (const lk of links) {
      const c = classifyPolicyCandidate(lk);
      if (c) allCandidates.push(c);
    }
    return links;
  };

  if (homeRes.ok && homeRes.text) {
    visitedPages.add(homeRes.url);
    const homeLinks = collectFromPage(homeRes);

    // Step 1: Click 1 — top billing / financial assistance hub links from homepage
    const hubLinks = homeLinks
      .map((lk) => ({ ...lk, score: scoreBillingHubLink(lk) }))
      .filter((lk) => lk.score >= 15)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const click2Queue = [];
    for (const hl of hubLinks) {
      if (visitedPages.has(hl.url)) continue;
      visitedPages.add(hl.url);
      const r = await fetchUrl(hl.url, { timeoutMs });
      if (!r.ok) continue;
      if (r.isPdf) {
        const c = classifyPolicyCandidate({ url: r.url, text: hl.text });
        if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 40 });
        continue;
      }
      const d = registrableDomain(r.url);
      if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
        systemLevelPolicy = true;
      }
      if (!billingHubUrl || hl.score >= 40) {
        if (!billingHubUrl) {
          billingHubUrl = r.url;
          billingHubRes = r;
          billingHubHtmlText = htmlToText(r.text);
        } else if (/financial[\s_-]*assist|charity/i.test(r.url) && !/financial[\s_-]*assist|charity/i.test(billingHubUrl)) {
          billingHubUrl = r.url;
          billingHubRes = r;
          billingHubHtmlText = htmlToText(r.text);
        }
      }
      const subLinks = collectFromPage(r);
      for (const sl of subLinks) {
        const sScore = scoreBillingHubLink(sl);
        if (sScore >= 35 && !visitedPages.has(sl.url)) {
          click2Queue.push({ ...sl, score: sScore });
        }
      }
    }

    // Click 2: top deeper financial assistance pages
    click2Queue.sort((a, b) => b.score - a.score);
    for (const c2 of click2Queue.slice(0, 3)) {
      if (visitedPages.has(c2.url)) continue;
      visitedPages.add(c2.url);
      const r = await fetchUrl(c2.url, { timeoutMs });
      if (!r.ok) continue;
      if (r.isPdf) {
        const c = classifyPolicyCandidate({ url: r.url, text: c2.text });
        if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 40 });
        continue;
      }
      const d = registrableDomain(r.url);
      if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
        systemLevelPolicy = true;
      }
      if (!billingHubUrl || (/financial[\s_-]*assist/i.test(r.url) && !/financial[\s_-]*assist/i.test(billingHubUrl))) {
        billingHubUrl = r.url;
        billingHubRes = r;
        billingHubHtmlText = htmlToText(r.text);
      }
      collectFromPage(r);
    }
  }

  // Step 2: Fallback common path probing + sitemap if no PDF candidate yet
  const hasFapPdfCandidate = () => allCandidates.some((c) => c.kind === 'fap' && c.isPdf && !c.isPls);
  if (!hasFapPdfCandidate()) {
    let origin = null;
    try {
      origin = new URL(homeRes.url || startUrl).origin;
    } catch {}
    if (origin) {
      // Probe common paths in small batch (concurrency 4)
      for (let i = 0; i < COMMON_HUB_PATHS.length && !hasFapPdfCandidate(); i += 4) {
        const batch = COMMON_HUB_PATHS.slice(i, i + 4);
        const results = await Promise.all(
          batch.map((p) => {
            const u = origin + p;
            if (visitedPages.has(u)) return Promise.resolve(null);
            visitedPages.add(u);
            return fetchUrl(u, { timeoutMs: Math.min(timeoutMs, 8000) });
          }),
        );
        for (const r of results) {
          if (!r || !r.ok || !r.text) continue;
          const txt = htmlToText(r.text);
          if (/page\s+not\s+found|404\s+error/i.test(txt.slice(0, 400))) continue;
          if (!billingHubUrl && /financial\s+assistance|charity\s+care|billing/i.test(txt)) {
            billingHubUrl = r.url;
            billingHubRes = r;
            billingHubHtmlText = txt;
          }
          collectFromPage(r);
        }
      }

      // Check sitemap.xml if still no FAP PDF candidate
      if (!hasFapPdfCandidate()) {
        const smRes = await fetchUrl(`${origin}/sitemap.xml`, { timeoutMs: Math.min(timeoutMs, 8000) });
        if (smRes.ok && smRes.text && smRes.text.includes('<loc>')) {
          const locs = [];
          const locRe = /<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi;
          let lm;
          while ((lm = locRe.exec(smRes.text)) !== null && locs.length < 20) {
            const u = lm[1].trim();
            if (/financial[-_]?assist|charity[-_]?care|uninsured|self[-_]?pay|\bfap\b/i.test(u) && !NON_ENGLISH_RE.test(u)) {
              locs.push(u);
            }
          }
          for (const u of locs.slice(0, 3)) {
            if (visitedPages.has(u)) continue;
            visitedPages.add(u);
            const r = await fetchUrl(u, { timeoutMs: Math.min(timeoutMs, 9000) });
            if (!r.ok) continue;
            if (r.isPdf) {
              const c = classifyPolicyCandidate({ url: r.url, text: u });
              if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 40 });
            } else {
              if (!billingHubUrl) {
                billingHubUrl = r.url;
                billingHubRes = r;
                billingHubHtmlText = htmlToText(r.text);
              }
              collectFromPage(r);
            }
          }
        }
      }
    }
  }

  // Dedupe candidates by URL keeping highest score
  const byUrl = new Map();
  for (const c of allCandidates) {
    const existing = byUrl.get(c.url);
    if (!existing || c.score > existing.score) byUrl.set(c.url, c);
  }
  const ranked = [...byUrl.values()].sort((a, b) => b.score - a.score);

  // Check if we can resolve each policy kind
  const resolveKind = async (kind, slug, prevEntry, excludeUrl = null) => {
    const candidates = ranked.filter((c) => c.kind === kind && c.url !== excludeUrl);
    const pdfCandidates = candidates.filter((c) => c.isPdf);
    const fullPdfs = pdfCandidates.filter((c) => !c.isPls);
    const plsPdfs = pdfCandidates.filter((c) => c.isPls);

    let lastHttpStatus = null;
    let lastFailed = false;

    // Try full PDF candidates first (top 3)
    for (const cand of fullPdfs.slice(0, 3)) {
      const res = await fetchPdfCached(cand.url, timeoutMs);
      lastHttpStatus = res.httpStatus ?? lastHttpStatus;
      if (res.ok && res.isPdf && res.buf) {
        if (res.contentAudit?.classification === 'reject_junk') continue;
        const d = registrableDomain(res.url);
        if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
          systemLevelPolicy = true;
        }
        const saved = savePdfWithArchive({ rootDir, hospitalId: record.id, slug, pdfBuf: res.buf, prevEntry, nowIso });
        const { lastUpdated, dateSource } = extractPolicyDate({
          text: res.pdfText || '',
          url: res.url,
          pdfBuf: res.buf,
          lastModified: res.lastModified,
        });
        return {
          entry: emptyEntry({
            status: 'found',
            sourceUrl: res.url,
            localPath: saved.localPath,
            lastUpdated,
            dateSource,
            sha256: saved.sha256,
            etag: res.etag,
            httpStatus: res.httpStatus,
            consecutiveFailures: 0,
            archive: saved.archive,
          }),
          policyText: res.pdfText || '',
        };
      }
      if (!res.ok) lastFailed = true;
    }

    // Check HTML policy candidates (or billing hub itself for FAP)
    const htmlCandidates = candidates.filter((c) => !c.isPdf && !c.isPls);
    for (const cand of htmlCandidates.slice(0, 2)) {
      const res = await fetchUrl(cand.url, { timeoutMs });
      lastHttpStatus = res.httpStatus ?? lastHttpStatus;
      if (res.ok && res.isPdf && res.buf) {
        // Sometimes non-.pdf URLs redirect directly to a PDF!
        if (auditPdfBuffer(res.buf).classification === 'reject_junk') continue;
        const pdfText = extractPdfTextSample(res.buf);
        const saved = savePdfWithArchive({ rootDir, hospitalId: record.id, slug, pdfBuf: res.buf, prevEntry, nowIso });
        const { lastUpdated, dateSource } = extractPolicyDate({
          text: pdfText,
          url: res.url,
          pdfBuf: res.buf,
          lastModified: res.lastModified,
        });
        return {
          entry: emptyEntry({
            status: 'found',
            sourceUrl: res.url,
            localPath: saved.localPath,
            lastUpdated,
            dateSource,
            sha256: saved.sha256,
            etag: res.etag,
            httpStatus: res.httpStatus,
            consecutiveFailures: 0,
            archive: saved.archive,
          }),
          policyText: pdfText,
        };
      }
      if (res.ok && res.text) {
        const txt = htmlToText(res.text);
        if (isSubstantivePolicyHtml(txt, kind)) {
          const { lastUpdated, dateSource } = extractPolicyDate({
            text: txt,
            url: res.url,
            lastModified: res.lastModified,
          });
          return {
            entry: emptyEntry({
              status: 'html_only',
              sourceUrl: res.url,
              localPath: null,
              lastUpdated,
              dateSource,
              sha256: null,
              etag: res.etag,
              httpStatus: res.httpStatus,
              consecutiveFailures: 0,
              archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
            }),
            policyText: txt,
          };
        }
      }
    }

    // For FAP only: check if billingHubUrl itself is a substantive HTML policy
    if (kind === 'fap' && billingHubRes && billingHubRes.ok && isSubstantivePolicyHtml(billingHubHtmlText, 'fap')) {
      const { lastUpdated, dateSource } = extractPolicyDate({
        text: billingHubHtmlText,
        url: billingHubRes.url,
        lastModified: billingHubRes.lastModified,
      });
      return {
        entry: emptyEntry({
          status: 'html_only',
          sourceUrl: billingHubRes.url,
          localPath: null,
          lastUpdated,
          dateSource,
          sha256: null,
          etag: billingHubRes.etag,
          httpStatus: billingHubRes.httpStatus,
          consecutiveFailures: 0,
          archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
        }),
        policyText: billingHubHtmlText,
      };
    }

    // For FAP only: fallback to Plain Language Summary PDF (`pls_only`) if no full FAP exists
    if (kind === 'fap') {
      for (const cand of plsPdfs.slice(0, 2)) {
        const res = await fetchPdfCached(cand.url, timeoutMs);
        lastHttpStatus = res.httpStatus ?? lastHttpStatus;
        if (res.ok && res.isPdf && res.buf) {
          if (res.contentAudit?.classification === 'reject_junk') continue;
          const saved = savePdfWithArchive({ rootDir, hospitalId: record.id, slug, pdfBuf: res.buf, prevEntry, nowIso });
          const { lastUpdated, dateSource } = extractPolicyDate({
            text: res.pdfText || '',
            url: res.url,
            pdfBuf: res.buf,
            lastModified: res.lastModified,
          });
          return {
            entry: emptyEntry({
              status: 'pls_only',
              sourceUrl: res.url,
              localPath: saved.localPath,
              lastUpdated,
              dateSource,
              sha256: saved.sha256,
              etag: res.etag,
              httpStatus: res.httpStatus,
              consecutiveFailures: 0,
              archive: saved.archive,
            }),
            policyText: res.pdfText || '',
          };
        }
      }
    }

    const prevFails = typeof prevEntry?.consecutiveFailures === 'number' ? prevEntry.consecutiveFailures : 0;
    const failedFetch = lastFailed || (!homeRes.ok && kind === 'fap');
    const finalStatus = lastHttpStatus ?? (!homeRes.ok && kind === 'fap' ? homeRes.httpStatus : null);
    return {
      entry: emptyEntry({
        status: 'not_found',
        httpStatus: finalStatus,
        consecutiveFailures: failedFetch ? prevFails + 1 : 0,
        archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
      }),
      policyText: '',
    };
  };

  const fapOut = await resolveKind('fap', 'fap', prev?.fap);
  const fapUrl = fapOut.entry.sourceUrl;
  const combinedText = `${fapOut.policyText} ${billingHubHtmlText}`;
  const combinedFlags = fapOut.entry.status !== 'not_found' ? checkCombinedInFap(combinedText) : { charity: false, discount: false };

  let charityOut = await resolveKind('charityCare', 'charity', prev?.charityCare, fapUrl);
  if (charityOut.entry.status === 'not_found' && combinedFlags.charity) {
    charityOut = {
      entry: emptyEntry({
        status: 'combined_in_fap',
        archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [],
      }),
      policyText: '',
    };
  }

  let discountOut = await resolveKind('uninsuredDiscount', 'discount', prev?.uninsuredDiscount, fapUrl);
  if (discountOut.entry.status === 'not_found' && combinedFlags.discount) {
    discountOut = {
      entry: emptyEntry({
        status: 'combined_in_fap',
        archive: Array.isArray(prev?.uninsuredDiscount?.archive) ? prev.uninsuredDiscount.archive : [],
      }),
      policyText: '',
    };
  }

  if (!billingHubUrl && fapOut.entry.sourceUrl && fapOut.entry.status === 'html_only') {
    billingHubUrl = fapOut.entry.sourceUrl;
  }

  return {
    checkedAt: nowIso,
    billingHubUrl: billingHubUrl && isValidHttpUrl(billingHubUrl) ? billingHubUrl : null,
    systemLevelPolicy: Boolean(systemLevelPolicy),
    fap: fapOut.entry,
    charityCare: charityOut.entry,
    uninsuredDiscount: discountOut.entry,
  };
}

/* ---------- Shard Runner ---------- */

function atomicWriteShard(shardPath, records) {
  const sorted = [...records].sort(compareCanonical);
  const tmpPath = `${shardPath}.tmp.${process.pid}`;
  writeFileSync(tmpPath, JSON.stringify(sorted, null, 2) + '\n');
  renameSync(tmpPath, shardPath);
}

function parseArgs(argv) {
  const opts = {
    shard: null,
    concurrency: 20,
    limit: Infinity,
    timeoutMs: 12000,
    checkpoint: 25,
    recheckNotFound: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--shard') opts.shard = val();
    else if (flag === '--concurrency') opts.concurrency = Math.max(1, Number(val()) || 20);
    else if (flag === '--limit') opts.limit = Math.max(1, Number(val()) || Infinity);
    else if (flag === '--timeout') opts.timeoutMs = Math.max(2000, Number(val()) || 12000);
    else if (flag === '--checkpoint') opts.checkpoint = Math.max(1, Number(val()) || 25);
    else if (flag === '--recheck-not-found') opts.recheckNotFound = true;
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !['east', 'central', 'west'].includes(opts.shard)) {
    console.log('Usage: node scripts/crawl-policies.mjs --shard east|central|west [--concurrency 20] [--limit N] [--timeout 12000] [--checkpoint 25] [--recheck-not-found]');
    process.exit(opts.help ? 0 : 2);
  }

  const shardPath = join(ROOT, 'data', 'shards', `${opts.shard}.json`);
  const records = JSON.parse(readFileSync(shardPath, 'utf8'));

  const targetIndices = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!r.website || isFederalMilitaryOrIhs(r)) continue;
    const unchecked = !r.policies || r.policies.checkedAt == null;
    const isNotFound = opts.recheckNotFound && r.policies?.fap?.status === 'not_found';
    if (unchecked || isNotFound) {
      targetIndices.push(i);
      if (targetIndices.length >= opts.limit) break;
    }
  }

  console.log(`[${opts.shard}] Starting crawl: ${targetIndices.length} target hospitals (concurrency=${opts.concurrency}, timeout=${opts.timeoutMs}ms)`);
  if (!targetIndices.length) {
    console.log(`[${opts.shard}] Nothing to process.`);
    return;
  }

  let cursor = 0;
  let completed = 0;
  let fapFound = 0;
  let fapHtml = 0;
  let fapPls = 0;
  let fapNotFound = 0;
  let dirty = false;
  const startedAt = Date.now();

  const saveCheckpoint = (force = false) => {
    if (!dirty && !force) return;
    atomicWriteShard(shardPath, records);
    dirty = false;
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    const rate = (completed / Math.max(0.1, (Date.now() - startedAt) / 1000)).toFixed(2);
    console.log(
      `[${opts.shard}] Checkpoint ${completed}/${targetIndices.length} (${elapsed}s, ${rate}/s) | fap: pdf=${fapFound}, html=${fapHtml}, pls=${fapPls}, none=${fapNotFound}`,
    );
  };

  let stopping = false;
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      if (stopping) return;
      stopping = true;
      console.error(`[${opts.shard}] Caught ${sig} — saving checkpoint...`);
      saveCheckpoint(true);
      process.exit(130);
    });
  }

  const worker = async () => {
    while (!stopping) {
      const pos = cursor++;
      if (pos >= targetIndices.length) return;
      const idx = targetIndices[pos];
      const rec = records[idx];
      try {
        const policies = await discoverForHospital(rec, { rootDir: ROOT, timeoutMs: opts.timeoutMs });
        const candidateRec = { ...rec, policies };
        const errs = validateRecord(candidateRec);
        if (errs.length) {
          console.error(`[${opts.shard}] Schema error on ${rec.id}: ${errs.join('; ')}`);
          // Clean up any non-shared per-hospital partial file if invalid
          for (const k of ['fap', 'charityCare', 'uninsuredDiscount']) {
            const lp = policies[k]?.localPath;
            if (lp && !lp.startsWith('policies/sha256/') && existsSync(join(ROOT, lp))) {
              try { unlinkSync(join(ROOT, lp)); } catch {}
            }
          }
          continue;
        }
        rec.policies = policies;
        dirty = true;
        if (policies.fap.status === 'found') fapFound++;
        else if (policies.fap.status === 'html_only') fapHtml++;
        else if (policies.fap.status === 'pls_only') fapPls++;
        else fapNotFound++;
      } catch (err) {
        console.error(`[${opts.shard}] Unexpected error on ${rec.id}: ${err.message}`);
      }
      completed++;
      if (completed % opts.checkpoint === 0) saveCheckpoint();
    }
  };

  await Promise.all(Array.from({ length: Math.min(opts.concurrency, targetIndices.length) }, () => worker()));
  saveCheckpoint(true);
  console.log(`[${opts.shard}] Done! Processed ${completed} hospitals.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
