#!/usr/bin/env node
// Resumable, concurrent hospital financial assistance policy crawler.
// Usage: node scripts/crawl-policies.mjs --shard east|central|west [--concurrency 20] [--limit N] [--timeout 12000] [--checkpoint 25]
//          [--recheck-not-found | --non-waf | --only-429 | --ids a,b] [--host-delay ms] [--stats-out path]
// A re-crawl never downgrades a stored FAP (keepBetterPolicies).
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { extractPdfPages } from './pdf-text.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { compareCanonical, isFederalMilitaryOrIhs } from '../assets/directory-logic.js';
import { auditPdfBuffer, passesStrictFapGate } from './audit-blobs.mjs';
import { htmlPolicyUrlProblem, isValidHttpUrl, sha256Buffer, validateRecord } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_HTML_BYTES = 1.5 * 1024 * 1024;
const MAX_PDF_BYTES = 12 * 1024 * 1024; // 12 MB single-file safety cap
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const MULTI_HOSPITAL_SYSTEM_DOMAINS = new Set([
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

export function registrableDomain(urlStr) {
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

export function normalizeUrl(raw, base = null) {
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

export function htmlToText(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

export function extractLinks(html, baseUrl) {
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

/* ---------- WAF, Parked Domain, and JS-Rendered Classification ---------- */

export const KNOWN_JS_RENDERED_DOMAINS = new Set([
  'novanthealth.org', 'carilionclinic.org', 'adventhealth.com', 'prismahealth.org',
  'hshs.org', 'jeffersonhealth.org', 'geisinger.org', 'nm.org', 'fairview.org',
  'mhealthfairview.org', 'promedica.org', 'centracare.com', 'northernlighthealth.org',
  'deaconess.com', 'valleyhealthlink.com', 'phs.org', 'gundersenhealth.org', 'nmhs.net',
  'intermountainhealth.org', 'intermountainhealthcare.org', 'sentara.com',
  'corewellhealth.org', 'inova.org', 'wellstar.org', 'emoryhealthcare.org',
  'texashealth.org', 'memorialhermann.org', 'advocatehealth.org', 'aurorahealthcare.org',
  'unitypoint.org', 'allinahealth.org', 'marshfieldclinic.org', 'froedtert.com',
  'uwhealth.org', 'bjc.org', 'integrishealth.org', 'nortonhealthcare.com',
  'unchealth.org', 'dukehealth.org', 'ecuhealth.org', 'lvhn.org',
  'rochesterregional.org', 'osfhealthcare.org', 'multicare.org', 'legacyhealth.org',
  'honorhealth.com', 'uchealth.org', 'adventisthealth.org', 'scripps.org',
  'sharp.com', 'memorialcare.org', 'nuvancehealth.org', 'orlandohealth.com',
  'baycare.org', 'stlukesonline.org', 'methodisthealthsystem.org', 'presencehealth.org',
  'phhealthcare.org', 'ahmchealth.com', 'hhsc.org', 'hcafloridahealthcare.com',
]);

const PARKED_HOST_DOMAINS = new Set([
  'hugedomains.com', 'sedoparking.com', 'sedo.com', 'dan.com', 'afternic.com',
  'parkingcrew.net', 'bodis.com', 'domainmarket.com', 'sav.com', 'buydomains.com',
  'godaddy.com', 'networksolutions.com', 'register.com', 'namecheap.com',
  'uniregistry.com', 'domainnamesales.com', 'undeveloped.com', 'epik.com',
  'parked.com', 'above.com', 'cashparking.com', 'domainlore.uk', 'dropcatch.com',
  'brandbucket.com', 'squadhelp.com', 'atom.com', 'spaceship.com',
]);

const NXDOMAIN_CODES = new Set(['ENOTFOUND', 'EAI_NONAME', 'ERR_NAME_NOT_RESOLVED']);

/**
 * Detect HTTP 403/429 or WAF bot-challenge HTML (Cloudflare, Akamai, Imperva, PerimeterX, etc.).
 * Returns 'rate_limit_429' | 'waf_403' | null.
 */
export function detectWafBlock({ httpStatus = null, text = '' } = {}) {
  if (httpStatus === 429) return 'rate_limit_429';
  if (httpStatus === 403) return 'waf_403';
  const raw = String(text || '');
  if (!raw) return null;
  const sample = raw.slice(0, 32000).toLowerCase();

  // Cloudflare challenge / block
  if (
    sample.includes('attention required! | cloudflare') ||
    sample.includes('cf-browser-verification') ||
    sample.includes('cf_chl_opt') ||
    sample.includes('/cdn-cgi/challenge-platform') ||
    (sample.includes('<title>just a moment...</title>') && sample.includes('cloudflare')) ||
    (sample.includes('just a moment...') && sample.includes('enable javascript and cookies to continue'))
  ) {
    return 'waf_403';
  }
  // Akamai Bot Manager / Ghost
  if (
    (sample.includes('access denied') && (sample.includes('reference #') || sample.includes('errors.edgesuite.net') || sample.includes('akamaiedge'))) ||
    sample.includes('akamaihd.net/akam/')
  ) {
    return 'waf_403';
  }
  // Imperva / Incapsula
  if (
    sample.includes('_incapsula_resource') ||
    sample.includes('incapsula incident id') ||
    sample.includes('request unsuccessful. incapsula')
  ) {
    return 'waf_403';
  }
  // PerimeterX / HUMAN Security
  if (
    sample.includes('px-captcha') ||
    sample.includes('perimeterx') ||
    (sample.includes('access to this page has been denied') && sample.includes('px-'))
  ) {
    return 'waf_403';
  }
  // Sucuri / DataDome / AWS WAF / Generic Bot Wall
  if (
    sample.includes('sucuri website firewall') ||
    sample.includes('geo.captcha-delivery.com') ||
    sample.includes('awswaf.com/awswaf') ||
    sample.includes('pardon our interruption')
  ) {
    return 'waf_403';
  }
  // Short explicit Access Denied / 403 / CAPTCHA pages
  const visible = htmlToText(raw.slice(0, 12000)).toLowerCase();
  if (
    visible.length < 2000 &&
    (
      /<title>\s*(?:access denied|403 forbidden|forbidden|attention required|bot verification|human verification|blocked)\s*<\/title>/i.test(sample) ||
      /\b(verify you are human|are you a robot|please complete the security check|bot protection|you have been blocked)\b/i.test(visible)
    )
  ) {
    return httpStatus === 429 ? 'rate_limit_429' : 'waf_403';
  }
  return null;
}

/**
 * Detect expired or parked domains (DNS NXDOMAIN, parking registrar redirect, or parking HTML).
 */
export function detectParkedDomain({ url = '', origDomain = '', text = '', errCode = null } = {}) {
  if (errCode && NXDOMAIN_CODES.has(String(errCode).toUpperCase())) return true;
  const finalDom = registrableDomain(url);
  if (finalDom && finalDom !== origDomain && PARKED_HOST_DOMAINS.has(finalDom)) {
    return true;
  }
  const raw = String(text || '');
  if (!raw) return false;
  const sample = raw.slice(0, 24000).toLowerCase();
  const visible = htmlToText(raw.slice(0, 24000)).toLowerCase();
  if (visible.length < 4000) {
    if (
      /\b(this domain (?:name )?is for sale|buy this domain|domain name is for sale|hugedomains\.com|sedo domain parking|this domain has expired|domain has expired|renew this domain|this web page is parked|is parked free|inquire about this domain|make an offer on this domain|get this domain|domain is available for purchase|courtesy of godaddy|parked by godaddy|parkingcrew)\b/i.test(visible) ||
      /(?:sedoparking\.com|parkingcrew\.net|bodis\.com|hugedomains\.com|dan\.com\/buy-domain|afternic\.com\/forsale)/i.test(sample)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Detect JS-rendered / SPA shells that returned HTTP 200 without static policy links.
 */
export function detectJsRendered({ url = '', text = '', links = [] } = {}) {
  const dom = registrableDomain(url);
  if (dom && KNOWN_JS_RENDERED_DOMAINS.has(dom)) return true;
  const raw = String(text || '');
  if (!raw) return false;
  if (links.length < 5) return true;

  const hasSpaMarker =
    /<div[^>]+id=["'](?:root|app|__next|__nuxt|gatsby-focus-wrapper|main-app|react-root)["'][^>]*>/i.test(raw) ||
    /<app-root\b/i.test(raw) ||
    /id=["']__NEXT_DATA__["']/i.test(raw) ||
    /window\.__NUXT__/i.test(raw) ||
    /\bng-version=/i.test(raw) ||
    /data-reactroot/i.test(raw) ||
    /(?:you need to|please)\s+enable\s+javascript/i.test(raw);

  if (hasSpaMarker) {
    const visible = htmlToText(raw);
    const hasBillingLink = links.some((lk) => /financial|charity|billing|pay|patient/i.test(`${lk.text} ${lk.url}`));
    if (links.length < 25 || visible.length < 1500 || !hasBillingLink) return true;
  }
  return false;
}

/* ---------- Per-Host Polite Semaphore & Cached Fetch ---------- */

const hostQueues = new Map();
const hostLastFinish = new Map();
let maxPerHost = 3;
let minHostDelayMs = 0;

export function parseRetryAfterMs(headerVal, { maxMs = 10000, defaultMs = 2000, nowMs = Date.now() } = {}) {
  if (headerVal == null || String(headerVal).trim() === '') return Math.min(defaultMs, maxMs);
  const raw = String(headerVal).trim();
  if (/^\d+$/.test(raw)) {
    const ms = Number(raw) * 1000;
    return Math.max(500, Math.min(ms, maxMs));
  }
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    const delta = parsed - nowMs;
    if (delta <= 0) return Math.min(defaultMs, maxMs);
    return Math.max(500, Math.min(delta, maxMs));
  }
  return Math.min(defaultMs, maxMs);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  if (state.active >= maxPerHost) {
    await new Promise((r) => state.queue.push(r));
  }
  state.active++;
  try {
    if (minHostDelayMs > 0) {
      const prev = hostLastFinish.get(host) || 0;
      const wait = prev + minHostDelayMs - Date.now();
      if (wait > 0) await sleep(wait);
    }
    return await fn();
  } finally {
    if (minHostDelayMs > 0) hostLastFinish.set(host, Date.now());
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
      let res = await fetch(url, {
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
      // Politely honor RFC 9110 Retry-After on HTTP 429 (single retry, capped at 10s; never bypass 403/WAF)
      if (res.status === 429) {
        const retryAfter = res.headers.get('retry-after');
        try { await res.body?.cancel(); } catch {}
        await sleep(parseRetryAfterMs(retryAfter, { maxMs: 10000, defaultMs: 2500 }));
        res = await fetch(url, {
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
      }
      const finalUrl = normalizeUrl(res.url) || url;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const etag = res.headers.get('etag') || null;
      const lastModified = res.headers.get('last-modified') || null;
      const httpStatus = res.status;

      if (!res.ok) {
        let errText = '';
        if (httpStatus === 403 || httpStatus === 429 || httpStatus === 503 || httpStatus === 406 || httpStatus === 409) {
          const { buf } = await readStreamLimited(res, 32768);
          errText = buf ? buf.toString('utf8') : '';
        } else {
          try { await res.body?.cancel(); } catch {}
        }
        return {
          ok: false,
          url: finalUrl,
          httpStatus,
          etag,
          lastModified,
          contentType,
          isPdf: false,
          buf: null,
          text: errText,
          errCode: null,
          error: `HTTP ${httpStatus}`,
        };
      }

      const isPdfResp = expectPdf || contentType.includes('application/pdf') || /\.pdf(\?|$)/i.test(finalUrl);
      const { tooLarge, buf } = await readStreamLimited(res, isPdfResp ? MAX_PDF_BYTES : MAX_HTML_BYTES);
      if (tooLarge || !buf) {
        return { ok: false, url: finalUrl, httpStatus, etag, lastModified, contentType, isPdf: false, buf: null, text: '', errCode: null, error: 'too_large' };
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
        errCode: null,
        error: null,
      };
    } catch (err) {
      const errCode = err?.cause?.code || err?.code || null;
      return {
        ok: false,
        url,
        httpStatus: null,
        etag: null,
        lastModified: null,
        contentType: '',
        isPdf: false,
        buf: null,
        text: '',
        errCode,
        error: err?.name || err?.message || 'fetch_error',
      };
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
  // Structured page-order text first (correct per-font decoding); legacy scan output follows.
  try {
    const structured = extractPdfPages(buf, { maxPages: 8 }).pages.join(' ');
    if (structured.trim()) pieces.push(structured);
  } catch {
    /* fall through to legacy scan */
  }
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

export function scoreBillingHubLink({ url, text }) {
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

/** True when a fetched page is itself a financial-assistance / charity-care page (by URL or <title>/<h1>). */
export function isAssistancePage(pageUrl, html = '') {
  const head = String(html).slice(0, 200000);
  const title = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') + ' ' + (head.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  const hay = `${decodeURIComponentSafe(pageUrl || '')} ${title}`;
  return /financial[\s_-]*assist|charity[\s_-]*care|financial[\s_-]*aid|patient[\s_-]*financial[\s_-]*assist/i.test(hay);
}

// A branded program PDF ("Allina Health Partners Care Program system-wide policy") on a financial-assistance
// page: the link names a policy/program but none of the standard FAP words. Privacy/terms/forms excluded.
const BRANDED_POLICY_RE = /\b(policy|policies|program)\b/i;
const BRANDED_POLICY_EXCLUDE_RE = /privacy|cookie|terms[\s_-]*(?:of|and)|website|accessib|non[\s_-]*discriminat|visitor|form\b|flier|flyer|statement[\s_-]*of[\s_-]*support|medicaid|insurance[\s_-]*(?:card|plan)|refund|estimate/i;

export function classifyPolicyCandidate({ url, text, onAssistancePage = false }) {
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

  if (!hasFap && !hasCharity && !hasDiscount) {
    // Branded FAPs: only PDFs, only from a financial-assistance page; the strict post-download content gate
    // (501(r)/FPL/AGB signals, zero junk) still decides whether it is really a FAP.
    if (onAssistancePage && isPdf && BRANDED_POLICY_RE.test(hay) && !BRANDED_POLICY_EXCLUDE_RE.test(hay) && !isPls) {
      return { kind: 'fap', url, text, isPdf, isPls, score: 50 + 10 };
    }
    return null;
  }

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

export function isSubstantivePolicyHtml(htmlText, kind) {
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

// Free care is phrased many ways in real FAPs: "charity care", "free healthcare", "qualify for 100% financial
// assistance", "eligible for 100% adjustment", "Account Balance Adjusted 100%", "liability will be $0".
const CHARITY_IN_FAP_RE = new RegExp(
  [
    // Not a bare "charity" (URLs, "501(r) charity requirements") nor "free of charge" (copies of the policy are free).
    String.raw`\bcharity\s+(?:care|discount|assistance|adjustment|write[\s-]*off|program)\b`,
    String.raw`\b(?:eligible|qualif(?:y|ies|ied))\s+for\s+charity\b`,
    String.raw`\bfree\s+(?:health\s*care|healthcare|medical\s+care|care)\b`,
    String.raw`\b100\s*(?:%|percent)\s+(?:of\s+(?:the\s+)?(?:charges|balance)\s+)?(?:discount|assistance|financial\s+assistance|write[\s-]*off|adjustment|reduction|charity|free|coverage)`,
    String.raw`\b(?:adjusted|discounted|reduced|written\s+off)\s+(?:by\s+)?100\s*(?:%|percent)`,
    String.raw`\b(?:liability|balance|responsibility)\s+(?:will\s+be|is|of)\s+\$\s?0(?:\.00)?\b`,
    String.raw`\bindigent\s+care\b`,
    String.raw`\bmedically\s+indigent\b`,
  ].join('|'),
  'i',
);
const DISCOUNT_IN_FAP_RE =
  /\b(uninsured|self[\s-]*pay|amounts?\s+generally\s+billed|agb|sliding[\s-]*scale(?:\s+discount)?|partial\s+discount)\b/i;

export function checkCombinedInFap(fapText) {
  const text = fapText || '';
  if (!text) return { charity: false, discount: false };
  return { charity: CHARITY_IN_FAP_RE.test(text), discount: DISCOUNT_IN_FAP_RE.test(text) };
}

/** Combined-in-FAP flags from the whole document (the sample used for dates stops after a few pages). */
export function combinedFlagsForPdf(pdfBuf, extraText = '') {
  let full = '';
  try {
    full = extractPdfPages(pdfBuf, { maxPages: 60 }).pages.join('\n');
  } catch {}
  return checkCombinedInFap(`${full}\n${extractPdfTextSample(pdfBuf)}\n${extraText}`);
}

/** Flags for a resolved FAP entry: the whole stored PDF when there is one, else the page/hub text. */
export function fapEntryCombinedFlags(entry, text, rootDir = ROOT) {
  if (!entry || entry.status === 'not_found') return { charity: false, discount: false };
  const pdfPath = entry.localPath ? join(rootDir, entry.localPath) : null;
  if (pdfPath && existsSync(pdfPath)) return combinedFlagsForPdf(readFileSync(pdfPath), text);
  return checkCombinedInFap(text);
}

/* ---------- Re-crawl safety ---------- */

const FAP_RANK = { not_found: 0, html_only: 1, pls_only: 1, found: 2 };

/**
 * A re-crawl must never make a record worse: if the new FAP result ranks below the stored one
 * (found > html_only/pls_only > not_found), keep the stored policies and only refresh checkedAt.
 */
export function keepBetterPolicies(prev, next) {
  if (!prev?.fap || !next?.fap) return next;
  if ((FAP_RANK[next.fap.status] ?? 0) >= (FAP_RANK[prev.fap.status] ?? 0)) return next;
  return { ...prev, checkedAt: next.checkedAt ?? prev.checkedAt };
}

/* ---------- Entry Construction & Archiving ---------- */

export function emptyEntry(overrides = {}) {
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

/* ---------- System-Domain Propagation Map ---------- */

const PROPAGATION_EXCLUDE_URL_RE =
  /(?:billing[-_]?and[-_]?collections?|non[-_]?hospital|self[-_]?pay[-_]?minimum[-_]?discounts?|credit[-_]?and[-_]?collection|plain[-_]?language|summary[-_]?only)/i;

/**
 * Build a verified lookup map of system-level FAP blobs across all shards,
 * keyed by normalized parent domain (`byDomain`) and `domain|state` (`byDomainState`).
 * Every candidate blob is verified to exist on disk and pass the strict PDF content gate.
 */
export function buildSystemDomainMap(rootDir = ROOT) {
  const groups = new Map(); // key -> Map(sha -> { count, sample })
  const auditCache = new Map(); // sha -> boolean

  const verifyBlob = (localPath, sha256) => {
    if (!localPath || !sha256 || !localPath.startsWith('policies/sha256/')) return false;
    if (auditCache.has(sha256)) return auditCache.get(sha256);
    const full = join(rootDir, localPath);
    if (!existsSync(full)) {
      auditCache.set(sha256, false);
      return false;
    }
    try {
      const buf = readFileSync(full);
      const ok = buf.length > 1024 && buf.subarray(0, 5).toString('ascii') === '%PDF-' && passesStrictFapGate(auditPdfBuffer(buf));
      auditCache.set(sha256, ok);
      return ok;
    } catch {
      auditCache.set(sha256, false);
      return false;
    }
  };

  const addCandidate = (key, rec) => {
    const fap = rec.policies.fap;
    if (!groups.has(key)) groups.set(key, new Map());
    const bySha = groups.get(key);
    const cur = bySha.get(fap.sha256) || {
      count: 0,
      fap: {
        sourceUrl: fap.sourceUrl,
        localPath: fap.localPath,
        sha256: fap.sha256,
        lastUpdated: fap.lastUpdated,
        dateSource: fap.dateSource,
        etag: fap.etag ?? null,
        httpStatus: fap.httpStatus ?? 200,
      },
      billingHubUrl: rec.policies.billingHubUrl ?? null,
      charityCare: rec.policies.charityCare ?? null,
      uninsuredDiscount: rec.policies.uninsuredDiscount ?? null,
    };
    cur.count++;
    if (!cur.billingHubUrl && rec.policies.billingHubUrl) cur.billingHubUrl = rec.policies.billingHubUrl;
    bySha.set(fap.sha256, cur);
  };

  for (const shard of ['east', 'central', 'west']) {
    const p = join(rootDir, 'data', 'shards', `${shard}.json`);
    if (!existsSync(p)) continue;
    const data = JSON.parse(readFileSync(p, 'utf8'));
    for (const r of data) {
      if (!r.website || !r.policies?.systemLevelPolicy) continue;
      const fap = r.policies.fap;
      if (!fap || fap.status !== 'found' || !fap.sourceUrl || !fap.localPath || !fap.sha256) continue;
      if (PROPAGATION_EXCLUDE_URL_RE.test(fap.sourceUrl)) continue;
      if (!verifyBlob(fap.localPath, fap.sha256)) continue;
      const dom = registrableDomain(r.website);
      if (!dom) continue;
      addCandidate(dom, r);
      if (r.state) addCandidate(`${dom}|${r.state}`, r);
    }
  }

  const pickBest = (bySha, dom, requireMulti) => {
    const sorted = [...bySha.values()].sort((a, b) => b.count - a.count);
    const best = sorted[0];
    if (!best) return null;
    if (requireMulti && best.count < 2 && !MULTI_HOSPITAL_SYSTEM_DOMAINS.has(dom)) return null;
    return best;
  };

  const byDomain = new Map();
  const byDomainState = new Map();
  for (const [key, bySha] of groups.entries()) {
    if (key.includes('|')) {
      const dom = key.split('|')[0];
      const best = pickBest(bySha, dom, false);
      if (best && (MULTI_HOSPITAL_SYSTEM_DOMAINS.has(dom) || best.count >= 2)) {
        byDomainState.set(key, best);
      }
    } else {
      const best = pickBest(bySha, key, true);
      if (best) byDomain.set(key, best);
    }
  }
  return { byDomain, byDomainState };
}

const sourceUrlVerifyCache = new Map();

async function verifyPolicySourceUrl(url, timeoutMs = 8000) {
  if (!url) return { ok: false, httpStatus: null };
  if (sourceUrlVerifyCache.has(url)) return sourceUrlVerifyCache.get(url);

  const res = await withHostLimit(url, async () => {
    try {
      let r = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'User-Agent': USER_AGENT },
      });
      if (r.status === 405 || r.status === 501 || r.status === 403) {
        try { await r.body?.cancel(); } catch {}
        r = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'User-Agent': USER_AGENT, Range: 'bytes=0-64' },
        });
      }
      const ok = r.ok || r.status === 206;
      const httpStatus = r.status;
      const etag = r.headers.get('etag') || null;
      try { await r.body?.cancel(); } catch {}
      return { ok, httpStatus, etag };
    } catch {
      return { ok: false, httpStatus: null, etag: null };
    }
  });

  sourceUrlVerifyCache.set(url, res);
  return res;
}

function buildPropagatedPolicies({ record, template, verifyRes, rootDir, nowIso }) {
  const prev = record.policies || null;
  const preserveSecondary = (key, tmplEntry) => {
    const existing = prev?.[key];
    if (existing && existing.status && existing.status !== 'not_found') return existing;
    if (tmplEntry?.status === 'combined_in_fap') {
      return emptyEntry({
        status: 'combined_in_fap',
        archive: Array.isArray(existing?.archive) ? existing.archive : [],
      });
    }
    if (tmplEntry?.status === 'found' && tmplEntry.localPath && tmplEntry.sha256 && existsSync(join(rootDir, tmplEntry.localPath))) {
      return emptyEntry({
        status: 'found',
        sourceUrl: tmplEntry.sourceUrl,
        localPath: tmplEntry.localPath,
        lastUpdated: tmplEntry.lastUpdated ?? null,
        dateSource: tmplEntry.dateSource ?? 'none',
        sha256: tmplEntry.sha256,
        etag: tmplEntry.etag ?? null,
        httpStatus: tmplEntry.httpStatus ?? 200,
        consecutiveFailures: 0,
        archive: Array.isArray(existing?.archive) ? existing.archive : [],
      });
    }
    return emptyEntry({
      status: 'not_found',
      archive: Array.isArray(existing?.archive) ? existing.archive : [],
    });
  };

  return {
    checkedAt: nowIso,
    billingHubUrl: template.billingHubUrl && isValidHttpUrl(template.billingHubUrl) ? template.billingHubUrl : (prev?.billingHubUrl ?? null),
    systemLevelPolicy: true,
    fetchStrategy: 'http',
    accessNotes: null,
    fap: emptyEntry({
      status: 'found',
      sourceUrl: template.fap.sourceUrl,
      localPath: template.fap.localPath,
      lastUpdated: template.fap.lastUpdated ?? null,
      dateSource: template.fap.dateSource ?? 'none',
      sha256: template.fap.sha256,
      etag: verifyRes?.etag ?? template.fap.etag ?? null,
      httpStatus: verifyRes?.httpStatus ?? template.fap.httpStatus ?? 200,
      consecutiveFailures: 0,
      archive: Array.isArray(prev?.fap?.archive) ? prev.fap.archive : [],
    }),
    charityCare: preserveSecondary('charityCare', template.charityCare),
    uninsuredDiscount: preserveSecondary('uninsuredDiscount', template.uninsuredDiscount),
  };
}

/* ---------- System Hub Result Cache & Robots/Sitemap Discovery ---------- */

const pdfDownloadCache = new Map(); // url -> { ok, url, httpStatus, etag, lastModified, isPdf, buf, text, pdfText, error }
const PDF_CACHE_MAX = 250;
const originSitemapCache = new Map(); // origin -> string[] candidate URLs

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

const SITEMAP_URL_RE =
  /financial[-_]?assist|charity[-_]?care|billing|patient[-_]?financial|\bfap\b|uninsured|self[-_]?pay|paying[-_]?for[-_]?care/i;

async function discoverFromRobotsAndSitemaps(origin, timeoutMs) {
  if (originSitemapCache.has(origin)) return originSitemapCache.get(origin);
  const discovered = new Set();
  const sitemapUrls = new Set([`${origin}/sitemap.xml`]);

  // 1. Check /robots.txt for Sitemap directives and matching Allow/Disallow paths
  const robotsRes = await fetchUrl(`${origin}/robots.txt`, { timeoutMs: Math.min(timeoutMs, 6000) });
  if (robotsRes.ok && robotsRes.text && !/<html\b/i.test(robotsRes.text.slice(0, 500))) {
    for (const line of robotsRes.text.split(/\r?\n/)) {
      const sm = line.match(/^\s*Sitemap:\s*(https?:\/\/\S+)/i);
      if (sm && sitemapUrls.size < 4) {
        const u = normalizeUrl(sm[1]);
        if (u) sitemapUrls.add(u);
      }
      const pm = line.match(/^\s*(?:Allow|Disallow):\s*(\/\S+)/i);
      if (pm && !pm[1].includes('*') && SITEMAP_URL_RE.test(pm[1]) && !NON_ENGLISH_RE.test(pm[1])) {
        const u = normalizeUrl(pm[1], origin);
        if (u) discovered.add(u);
      }
    }
  }

  // 2. Fetch sitemap(s) and expand up to 3 relevant child sitemaps if sitemapindex
  const scanSitemapXml = (xml) => {
    const childSitemaps = [];
    const isIndex = /<sitemapindex\b/i.test(xml);
    const locRe = /<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi;
    let m;
    let scanned = 0;
    while ((m = locRe.exec(xml)) !== null && scanned < 25000) {
      scanned++;
      const u = m[1].trim().replace(/&amp;/g, '&');
      if (isIndex) {
        if (!/news|blog|event|doctor|physician|provider|location|job|career|press|media|video|image/i.test(u)) {
          childSitemaps.push(u);
        }
      } else if (SITEMAP_URL_RE.test(u) && !NON_ENGLISH_RE.test(u) && !EXCLUDED_DOC_RE.test(u)) {
        const nu = normalizeUrl(u);
        if (nu) discovered.add(nu);
        if (discovered.size >= 40) break;
      }
    }
    return childSitemaps;
  };

  const childQueue = [];
  for (const smUrl of [...sitemapUrls].slice(0, 3)) {
    const smRes = await fetchUrl(smUrl, { timeoutMs: Math.min(timeoutMs, 7000) });
    if (smRes.ok && smRes.text && smRes.text.includes('<loc>')) {
      const children = scanSitemapXml(smRes.text);
      for (const c of children) childQueue.push(c);
    }
    if (discovered.size >= 25) break;
  }

  // Prioritize page/patient sitemaps in child queue
  childQueue.sort((a, b) => {
    const score = (s) => (/page|patient|main|general|site/i.test(s) ? 2 : /post/i.test(s) ? 1 : 0);
    return score(b) - score(a);
  });
  for (const childUrl of childQueue.slice(0, 3)) {
    if (discovered.size >= 25) break;
    const r = await fetchUrl(childUrl, { timeoutMs: Math.min(timeoutMs, 7000) });
    if (r.ok && r.text && r.text.includes('<loc>')) {
      scanSitemapXml(r.text);
    }
  }

  const rankedUrls = [...discovered]
    .map((u) => ({ url: u, score: scoreBillingHubLink({ url: u, text: u }) + (/\.pdf(\?|$)/i.test(u) ? 50 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.url);

  if (originSitemapCache.size >= 2000) originSitemapCache.clear();
  originSitemapCache.set(origin, rankedUrls);
  return rankedUrls;
}

/* ---------- Core Hospital Audit ---------- */

export const COMMON_HUB_PATHS = [
  '/financial-assistance',
  '/patients-visitors/billing',
  '/billing-insurance/financial-assistance',
  '/patients/financial-assistance',
  '/charity-care',
  '/paying-for-care',
  '/patients-visitors/financial-assistance',
  '/patients-and-visitors/financial-assistance',
  '/patients-visitors/billing-and-insurance/financial-assistance',
  '/patients/billing-and-insurance/financial-assistance',
  '/billing/financial-assistance',
  '/billing-and-insurance/financial-assistance',
  '/billing-and-financial-assistance',
  '/financial-assistance-policy',
  '/billing',
  '/patient-financial-services',
  '/patients-visitors/paying-for-care',
  '/price-transparency',
];

export async function discoverForHospital(record, { rootDir, timeoutMs, systemMap = null } = {}) {
  const nowIso = new Date().toISOString();
  const prev = record.policies || null;
  const startUrl = record.website;
  const origDomain = registrableDomain(startUrl);

  const lookupSystemTemplate = (dom) => {
    if (!systemMap || !dom) return null;
    return (record.state && systemMap.byDomainState.get(`${dom}|${record.state}`)) || systemMap.byDomain.get(dom) || null;
  };

  // Step 1: System-Domain Propagation (Zero-Fetch PDF reuse)
  const directTemplate = lookupSystemTemplate(origDomain);
  if (directTemplate) {
    const verifyRes = await verifyPolicySourceUrl(directTemplate.fap.sourceUrl, Math.min(timeoutMs, 8000));
    if (verifyRes.ok) {
      return {
        policies: buildPropagatedPolicies({ record, template: directTemplate, verifyRes, rootDir, nowIso }),
        resolutionMethod: 'system_propagation',
      };
    }
  }

  let homeRes = await fetchUrl(startUrl, { timeoutMs });
  if (!homeRes.ok && !detectWafBlock(homeRes) && !detectParkedDomain({ url: homeRes.url, origDomain, text: homeRes.text, errCode: homeRes.errCode })) {
    if (startUrl.startsWith('http://')) {
      const httpsTry = await fetchUrl(startUrl.replace(/^http:\/\//i, 'https://'), { timeoutMs });
      if (httpsTry.ok || detectWafBlock(httpsTry)) homeRes = httpsTry;
    } else if (startUrl.startsWith('https://')) {
      const httpTry = await fetchUrl(startUrl.replace(/^https:\/\//i, 'http://'), { timeoutMs });
      if (httpTry.ok || detectWafBlock(httpTry)) homeRes = httpTry;
    }
  }

  let finalDomain = registrableDomain(homeRes.url || startUrl);
  let systemLevelPolicy =
    (finalDomain && origDomain && finalDomain !== origDomain) ||
    MULTI_HOSPITAL_SYSTEM_DOMAINS.has(finalDomain);

  // Check if homepage redirect destination shares a verified system-level policy domain
  if (finalDomain && finalDomain !== origDomain) {
    const redirectTemplate = lookupSystemTemplate(finalDomain);
    if (redirectTemplate) {
      const verifyRes = await verifyPolicySourceUrl(redirectTemplate.fap.sourceUrl, Math.min(timeoutMs, 8000));
      if (verifyRes.ok) {
        return {
          policies: buildPropagatedPolicies({ record, template: redirectTemplate, verifyRes, rootDir, nowIso }),
          resolutionMethod: 'system_propagation',
        };
      }
    }
  }

  // Check WAF block or parked/expired domain immediately before probing subpaths
  const homeWaf = detectWafBlock(homeRes);
  // A re-crawl (--ids) of a hospital whose policy was already located (often by the headed browser
  // or research) must not throw that policy away just because the homepage now challenges us.
  // Stored policies are re-checked at their sourceUrl by scripts/refresh-policies.mjs instead.
  if (homeWaf && prev?.fap && prev.fap.status !== 'not_found') {
    return { policies: { ...prev, checkedAt: nowIso }, resolutionMethod: 'waf_blocked' };
  }
  if (homeWaf) {
    const prevFails = typeof prev?.fap?.consecutiveFailures === 'number' ? prev.fap.consecutiveFailures : 0;
    return {
      policies: {
        checkedAt: nowIso,
        billingHubUrl: prev?.billingHubUrl ?? null,
        systemLevelPolicy: Boolean(systemLevelPolicy),
        fetchStrategy: 'waf_manual',
        accessNotes: homeWaf,
        fap: emptyEntry({
          status: 'not_found',
          httpStatus: homeRes.httpStatus ?? (homeWaf === 'rate_limit_429' ? 429 : 403),
          consecutiveFailures: prevFails + 1,
          archive: Array.isArray(prev?.fap?.archive) ? prev.fap.archive : [],
        }),
        charityCare: prev?.charityCare && prev.charityCare.status !== 'not_found' ? prev.charityCare : emptyEntry({ archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [] }),
        uninsuredDiscount: prev?.uninsuredDiscount && prev.uninsuredDiscount.status !== 'not_found' ? prev.uninsuredDiscount : emptyEntry({ archive: Array.isArray(prev?.uninsuredDiscount?.archive) ? prev.uninsuredDiscount.archive : [] }),
      },
      resolutionMethod: 'waf_blocked',
    };
  }

  const homeParked = detectParkedDomain({
    url: homeRes.url || startUrl,
    origDomain,
    text: homeRes.text,
    errCode: homeRes.errCode,
  });
  if (homeParked) {
    const prevFails = typeof prev?.fap?.consecutiveFailures === 'number' ? prev.fap.consecutiveFailures : 0;
    return {
      policies: {
        checkedAt: nowIso,
        billingHubUrl: prev?.billingHubUrl ?? null,
        systemLevelPolicy: false,
        fetchStrategy: 'http',
        accessNotes: 'parked_domain',
        fap: emptyEntry({
          status: 'not_found',
          httpStatus: homeRes.httpStatus,
          consecutiveFailures: homeRes.ok ? 0 : prevFails + 1,
          archive: Array.isArray(prev?.fap?.archive) ? prev.fap.archive : [],
        }),
        charityCare: prev?.charityCare && prev.charityCare.status !== 'not_found' ? prev.charityCare : emptyEntry({ archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [] }),
        uninsuredDiscount: prev?.uninsuredDiscount && prev.uninsuredDiscount.status !== 'not_found' ? prev.uninsuredDiscount : emptyEntry({ archive: Array.isArray(prev?.uninsuredDiscount?.archive) ? prev.uninsuredDiscount.archive : [] }),
      },
      resolutionMethod: 'parked_domain',
    };
  }

  const visitedPages = new Set();
  const allCandidates = [];
  let billingHubUrl = null;
  let billingHubHtmlText = '';
  let billingHubRes = null;
  let homeLinks = [];
  let hubWafNote = null;

  const collectFromPage = (pageRes) => {
    if (!pageRes || !pageRes.ok || !pageRes.text) return [];
    const links = extractLinks(pageRes.text, pageRes.url);
    const onAssistancePage = isAssistancePage(pageRes.url, pageRes.text);
    for (const lk of links) {
      const c = classifyPolicyCandidate({ ...lk, onAssistancePage });
      if (c) allCandidates.push(c);
    }
    return links;
  };

  if (homeRes.ok && homeRes.text) {
    visitedPages.add(homeRes.url);
    homeLinks = collectFromPage(homeRes);

    // Step 2a: Click 1 — top billing / financial assistance hub links from homepage
    const hubLinks = homeLinks
      .map((lk) => ({ ...lk, score: scoreBillingHubLink(lk) }))
      .filter((lk) => lk.score >= 15)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const click2Queue = [];
    for (const hl of hubLinks) {
      if (visitedPages.has(hl.url)) continue;
      visitedPages.add(hl.url);
      const r = await fetchUrl(hl.url, { timeoutMs });
      const w = detectWafBlock(r);
      if (w && !hubWafNote) hubWafNote = w;
      if (!r.ok) continue;
      if (r.isPdf) {
        const c = classifyPolicyCandidate({ url: r.url, text: hl.text });
        if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 40 });
        continue;
      }
      const d = registrableDomain(r.url);
      if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
        systemLevelPolicy = true;
        if (d && d !== origDomain) {
          const hubTemplate = lookupSystemTemplate(d);
          if (hubTemplate) {
            const verifyRes = await verifyPolicySourceUrl(hubTemplate.fap.sourceUrl, Math.min(timeoutMs, 8000));
            if (verifyRes.ok) {
              return {
                policies: buildPropagatedPolicies({ record, template: hubTemplate, verifyRes, rootDir, nowIso }),
                resolutionMethod: 'system_propagation',
              };
            }
          }
        }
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
        if (sScore >= 30 && !visitedPages.has(sl.url)) {
          click2Queue.push({ ...sl, score: sScore });
        }
      }
    }

    // Click 2: top deeper financial assistance pages
    click2Queue.sort((a, b) => b.score - a.score);
    for (const c2 of click2Queue.slice(0, 4)) {
      if (visitedPages.has(c2.url)) continue;
      visitedPages.add(c2.url);
      const r = await fetchUrl(c2.url, { timeoutMs });
      const w = detectWafBlock(r);
      if (w && !hubWafNote) hubWafNote = w;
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

  // Step 2b: Broader HTTP Discovery — robots.txt, sitemap.xml, and common billing/FAP subpaths
  const hasFapPdfCandidate = () => allCandidates.some((c) => c.kind === 'fap' && c.isPdf && !c.isPls);
  if (!hasFapPdfCandidate()) {
    let origin = null;
    try {
      origin = new URL(homeRes.url || startUrl).origin;
    } catch {}
    if (origin) {
      // Check robots.txt + sitemap.xml first (cached per origin)
      const sitemapCandidates = await discoverFromRobotsAndSitemaps(origin, timeoutMs);
      for (const u of sitemapCandidates.slice(0, 5)) {
        if (hasFapPdfCandidate()) break;
        if (visitedPages.has(u)) continue;
        visitedPages.add(u);
        const r = await fetchUrl(u, { timeoutMs: Math.min(timeoutMs, 9000) });
        const w = detectWafBlock(r);
        if (w && !hubWafNote) hubWafNote = w;
        if (!r.ok) continue;
        if (r.isPdf) {
          const c = classifyPolicyCandidate({ url: r.url, text: u });
          if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 40 });
        } else {
          const d = registrableDomain(r.url);
          if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
            systemLevelPolicy = true;
          }
          if (!billingHubUrl) {
            billingHubUrl = r.url;
            billingHubRes = r;
            billingHubHtmlText = htmlToText(r.text);
          }
          collectFromPage(r);
        }
      }

      // Probe common billing/FAP paths in small batches (concurrency 4)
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
          if (!r) continue;
          const w = detectWafBlock(r);
          if (w && !hubWafNote) hubWafNote = w;
          if (!r.ok || !r.text) continue;
          const txt = htmlToText(r.text);
          if (/page\s+not\s+found|404\s+error/i.test(txt.slice(0, 400))) continue;
          const d = registrableDomain(r.url);
          if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
            systemLevelPolicy = true;
          }
          if (!billingHubUrl && /financial\s+assistance|charity\s+care|billing/i.test(txt)) {
            billingHubUrl = r.url;
            billingHubRes = r;
            billingHubHtmlText = txt;
          }
          collectFromPage(r);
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

    // Try full PDF candidates first (top 4)
    for (const cand of fullPdfs.slice(0, 4)) {
      const res = await fetchPdfCached(cand.url, timeoutMs);
      lastHttpStatus = res.httpStatus ?? lastHttpStatus;
      if (res.ok && res.isPdf && res.buf) {
        // Strict Post-Download Content Validation Gate
        if (!passesStrictFapGate(res.contentAudit)) continue;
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

    // Check HTML policy candidates (or non-.pdf URLs that redirect directly to a PDF)
    const htmlCandidates = candidates.filter((c) => !c.isPdf && !c.isPls);
    for (const cand of htmlCandidates.slice(0, 3)) {
      const res = await fetchUrl(cand.url, { timeoutMs });
      lastHttpStatus = res.httpStatus ?? lastHttpStatus;
      if (res.ok && res.isPdf && res.buf) {
        if (!passesStrictFapGate(auditPdfBuffer(res.buf))) continue;
        const d = registrableDomain(res.url);
        if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
          systemLevelPolicy = true;
        }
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
      if (res.ok && res.text && !htmlPolicyUrlProblem(res.url)) {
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
    if (
      kind === 'fap' &&
      billingHubRes &&
      billingHubRes.ok &&
      !htmlPolicyUrlProblem(billingHubRes.url) && // e.g. a price-transparency or Rx page picked as the "hub"
      isSubstantivePolicyHtml(billingHubHtmlText, 'fap')
    ) {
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
          if (!passesStrictFapGate(res.contentAudit)) continue;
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
  const combinedFlags = fapEntryCombinedFlags(fapOut.entry, combinedText, rootDir);

  let charityOut =
    prev?.charityCare && prev.charityCare.status !== 'not_found'
      ? { entry: prev.charityCare, policyText: '' }
      : await resolveKind('charityCare', 'charity', prev?.charityCare, fapUrl);
  if (charityOut.entry.status === 'not_found' && combinedFlags.charity) {
    charityOut = {
      entry: emptyEntry({
        status: 'combined_in_fap',
        archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [],
      }),
      policyText: '',
    };
  }

  let discountOut =
    prev?.uninsuredDiscount && prev.uninsuredDiscount.status !== 'not_found'
      ? { entry: prev.uninsuredDiscount, policyText: '' }
      : await resolveKind('uninsuredDiscount', 'discount', prev?.uninsuredDiscount, fapUrl);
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

  // Step 3: Classify WAF / JS-rendered if FAP still not_found
  let fetchStrategy = 'http';
  let accessNotes = null;
  let resolutionMethod = fapOut.entry.status !== 'not_found' ? 'http_discovery' : 'not_found';

  if (fapOut.entry.status === 'not_found') {
    if (hubWafNote) {
      fetchStrategy = 'waf_manual';
      accessNotes = hubWafNote;
      resolutionMethod = 'waf_blocked';
    } else if (
      homeRes.ok &&
      homeRes.httpStatus === 200 &&
      (detectJsRendered({ url: homeRes.url || startUrl, text: homeRes.text, links: homeLinks }) ||
        (billingHubRes?.ok &&
          detectJsRendered({
            url: billingHubRes.url,
            text: billingHubRes.text,
            links: extractLinks(billingHubRes.text, billingHubRes.url),
          })))
    ) {
      fetchStrategy = 'playwright';
      accessNotes = 'js_rendered';
      resolutionMethod = 'js_queued';
    }
  }

  return {
    policies: {
      checkedAt: nowIso,
      billingHubUrl: billingHubUrl && isValidHttpUrl(billingHubUrl) ? billingHubUrl : null,
      systemLevelPolicy: Boolean(systemLevelPolicy),
      fetchStrategy,
      accessNotes,
      fap: fapOut.entry,
      charityCare: charityOut.entry,
      uninsuredDiscount: discountOut.entry,
    },
    resolutionMethod,
  };
}

/* ---------- Shard Runner ---------- */

export function atomicWriteShard(shardPath, records) {
  const sorted = [...records].sort(compareCanonical);
  const tmpPath = `${shardPath}.tmp.${process.pid}`;
  writeFileSync(tmpPath, JSON.stringify(sorted, null, 2) + '\n');
  renameSync(tmpPath, shardPath);
}

function targetPriority(r) {
  if (r.funding === 'non-profit' && r.ownership === 'community') return 0;
  if (r.funding === 'non-profit') return 1;
  if (r.ownership === 'community') return 2;
  if (r.funding === 'profit') return 3;
  if (r.ownership === 'state') return 4;
  return 5;
}

function parseArgs(argv) {
  const opts = {
    shard: null,
    concurrency: 20,
    limit: Infinity,
    timeoutMs: 12000,
    checkpoint: 25,
    recheckNotFound: false,
    only429: false,
    hostDelayMs: 0,
    statsOut: null,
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
    else if (flag === '--only-429') opts.only429 = true;
    else if (flag === '--non-waf') opts.nonWaf = true;
    else if (flag === '--host-delay') opts.hostDelayMs = Math.max(0, Number(val()) || 0);
    else if (flag === '--stats-out') opts.statsOut = val();
    else if (flag === '--ids') opts.ids = new Set(String(val() || '').split(',').map((x) => x.trim()).filter(Boolean));
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !['east', 'central', 'west'].includes(opts.shard)) {
    console.log('Usage: node scripts/crawl-policies.mjs --shard east|central|west [--concurrency 20] [--limit N] [--timeout 12000] [--checkpoint 25] [--recheck-not-found] [--only-429] [--non-waf] [--host-delay ms] [--stats-out path] [--ids id1,id2 (re-crawl these records whatever their status)]');
    process.exit(opts.help ? 0 : 2);
  }
  if (opts.only429) {
    maxPerHost = 1;
    minHostDelayMs = Math.max(1000, opts.hostDelayMs || 1500);
  } else if (opts.hostDelayMs > 0) {
    minHostDelayMs = opts.hostDelayMs;
  }

  const shardPath = join(ROOT, 'data', 'shards', `${opts.shard}.json`);
  const records = JSON.parse(readFileSync(shardPath, 'utf8'));
  const systemMap = buildSystemDomainMap(ROOT);
  console.log(`[${opts.shard}] Loaded system-domain propagation map: ${systemMap.byDomain.size} domains, ${systemMap.byDomainState.size} domain+state entries`);

  const candidates = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!r.website || isFederalMilitaryOrIhs(r)) continue;
    if (opts.ids) {
      if (opts.ids.has(r.id)) candidates.push({ idx: i, prio: targetPriority(r) });
      continue;
    }
    if (opts.nonWaf) {
      // Recheck every hospital without a WAF block whose FAP is not yet a stored PDF. JS-rendered
      // not_found sites go to crawl-playwright.mjs; stored PDFs are re-checked by refresh-policies.mjs.
      const p = r.policies;
      const st = p?.fap?.status ?? 'not_found';
      if (p?.fetchStrategy === 'waf_manual' || p?.accessNotes === 'parked_domain' || st === 'found') continue;
      if (p?.fetchStrategy === 'playwright' && st === 'not_found') continue;
      candidates.push({ idx: i, prio: targetPriority(r) });
      continue;
    }
    if (opts.only429) {
      if (r.policies?.accessNotes === 'rate_limit_429' && r.policies?.fap?.status === 'not_found') {
        candidates.push({ idx: i, prio: targetPriority(r) });
      }
      continue;
    }
    const unchecked = !r.policies || r.policies.checkedAt == null;
    const isNotFound = opts.recheckNotFound && r.policies?.fap?.status === 'not_found';
    if (unchecked || isNotFound) {
      candidates.push({ idx: i, prio: targetPriority(r) });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio || a.idx - b.idx);
  const targetIndices = candidates.slice(0, opts.limit).map((c) => c.idx);

  console.log(`[${opts.shard}] Starting crawl: ${targetIndices.length} target hospitals (concurrency=${opts.concurrency}, timeout=${opts.timeoutMs}ms)`);
  if (!targetIndices.length) {
    console.log(`[${opts.shard}] Nothing to process.`);
    return;
  }

  const stats = {
    shard: opts.shard,
    targeted: targetIndices.length,
    processed: 0,
    byMethod: {
      kept_previous: 0,
      system_propagation: 0,
      http_discovery: 0,
      waf_blocked: 0,
      js_queued: 0,
      parked_domain: 0,
      not_found: 0,
    },
    newFap: { found: 0, html_only: 0, pls_only: 0, byPropagation: 0, byHttp: 0 },
    newCharityCare: { byPropagation: 0, byHttp: 0 },
    newUninsuredDiscount: { byPropagation: 0, byHttp: 0 },
    byFetchStrategy: { http: 0, playwright: 0, waf_manual: 0 },
    byAccessNotes: { waf_403: 0, rate_limit_429: 0, js_rendered: 0, parked_domain: 0, null: 0 },
  };

  let cursor = 0;
  let completed = 0;
  let dirty = false;
  const startedAt = Date.now();

  const saveCheckpoint = (force = false) => {
    if (!dirty && !force) return;
    atomicWriteShard(shardPath, records);
    dirty = false;
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    const rate = (completed / Math.max(0.1, (Date.now() - startedAt) / 1000)).toFixed(2);
    console.log(
      `[${opts.shard}] Checkpoint ${completed}/${targetIndices.length} (${elapsed}s, ${rate}/s) | prop=${stats.newFap.byPropagation} http=${stats.newFap.byHttp} waf=${stats.byMethod.waf_blocked} js=${stats.byMethod.js_queued} parked=${stats.byMethod.parked_domain}`,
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
      const prevFap = rec.policies?.fap?.status ?? 'not_found';
      const prevCharity = rec.policies?.charityCare?.status ?? 'not_found';
      const prevDiscount = rec.policies?.uninsuredDiscount?.status ?? 'not_found';
      try {
        const discovered = await discoverForHospital(rec, {
          rootDir: ROOT,
          timeoutMs: opts.timeoutMs,
          systemMap,
        });
        const policies = keepBetterPolicies(rec.policies, discovered.policies);
        const resolutionMethod = policies === discovered.policies ? discovered.resolutionMethod : 'kept_previous';
        const candidateRec = { ...rec, policies };
        const errs = validateRecord(candidateRec);
        if (errs.length) {
          console.error(`[${opts.shard}] Schema error on ${rec.id}: ${errs.join('; ')}`);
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
        stats.processed++;
        if (resolutionMethod in stats.byMethod) stats.byMethod[resolutionMethod]++;
        if (policies.fetchStrategy in stats.byFetchStrategy) stats.byFetchStrategy[policies.fetchStrategy]++;
        const noteKey = policies.accessNotes === null ? 'null' : policies.accessNotes;
        if (noteKey in stats.byAccessNotes) stats.byAccessNotes[noteKey]++;

        const isProp = resolutionMethod === 'system_propagation';
        if (prevFap === 'not_found' && policies.fap.status !== 'not_found') {
          if (policies.fap.status in stats.newFap) stats.newFap[policies.fap.status]++;
          if (isProp) stats.newFap.byPropagation++;
          else stats.newFap.byHttp++;
        }
        if (prevCharity === 'not_found' && policies.charityCare.status !== 'not_found') {
          if (isProp) stats.newCharityCare.byPropagation++;
          else stats.newCharityCare.byHttp++;
        }
        if (prevDiscount === 'not_found' && policies.uninsuredDiscount.status !== 'not_found') {
          if (isProp) stats.newUninsuredDiscount.byPropagation++;
          else stats.newUninsuredDiscount.byHttp++;
        }
      } catch (err) {
        console.error(`[${opts.shard}] Unexpected error on ${rec.id}: ${err.message}`);
      }
      completed++;
      if (completed % opts.checkpoint === 0) saveCheckpoint();
    }
  };

  await Promise.all(Array.from({ length: Math.min(opts.concurrency, targetIndices.length) }, () => worker()));
  saveCheckpoint(true);
  if (opts.statsOut) {
    const outPath = resolve(ROOT, opts.statsOut);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(stats, null, 2) + '\n');
  }
  console.log(`[${opts.shard}] Done! Summary:`, JSON.stringify(stats));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
