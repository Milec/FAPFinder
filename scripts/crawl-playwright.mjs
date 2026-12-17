#!/usr/bin/env node
// Controlled headless-Chromium Playwright crawler for JS-rendered hospital billing hubs.
// Usage: node scripts/crawl-playwright.mjs [--concurrency 4] [--limit N] [--timeout 18000] [--stats-out path]
// Targets fetchStrategy "playwright" hospitals with no FAP. FAP_CHROME=/path/to/chrome uses an installed browser
// instead of Playwright's bundled headless shell. A re-crawl never downgrades a stored FAP.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFederalMilitaryOrIhs } from '../assets/directory-logic.js';
import { auditPdfBuffer, passesStrictFapGate } from './audit-blobs.mjs';
import {
  atomicWriteShard,
  fapEntryCombinedFlags,
  keepBetterPolicies,
  classifyPolicyCandidate,
  isAssistancePage,
  detectWafBlock,
  emptyEntry,
  extractPdfTextSample,
  extractPolicyDate,
  isSubstantivePolicyHtml,
  MULTI_HOSPITAL_SYSTEM_DOMAINS,
  normalizeUrl,
  registrableDomain,
  savePdfWithArchive,
  scoreBillingHubLink,
} from './crawl-policies.mjs';
import { htmlPolicyUrlProblem, isValidHttpUrl, validateRecord } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const EXPAND_RE = /financial\s+assistance|charity\s+care|billing|polic(?:y|ies)|paying\s+for\s+care|uninsured|self[\s-]*pay|discount|documents?|downloads?/i;

const PW_FALLBACK_PATHS = [
  '/financial-assistance',
  '/patients-visitors/financial-assistance',
  '/patients/financial-assistance',
  '/charity-care',
];

const pdfCache = new Map();

async function downloadAndValidatePdf(url, { context, timeoutMs = 15000 }) {
  if (pdfCache.has(url)) return pdfCache.get(url);

  const attempt = async () => {
    // Try direct fetch first; fall back to browser context APIRequestContext (shares cookies/session)
    for (const mode of ['fetch', 'context']) {
      try {
        let status = null;
        let etag = null;
        let lastModified = null;
        let finalUrl = url;
        let buf = null;

        if (mode === 'fetch') {
          const r = await fetch(url, {
            redirect: 'follow',
            signal: AbortSignal.timeout(timeoutMs),
            headers: {
              'User-Agent': USER_AGENT,
              Accept: 'application/pdf,application/octet-stream,*/*;q=0.8',
            },
          });
          status = r.status;
          etag = r.headers.get('etag') || null;
          lastModified = r.headers.get('last-modified') || null;
          finalUrl = normalizeUrl(r.url) || url;
          if (!r.ok) {
            try { await r.body?.cancel(); } catch {}
            continue;
          }
          const cl = Number(r.headers.get('content-length') || 0);
          if (cl > MAX_PDF_BYTES) {
            try { await r.body?.cancel(); } catch {}
            return { ok: false, httpStatus: status, error: 'too_large' };
          }
          const ab = await r.arrayBuffer();
          if (ab.byteLength > MAX_PDF_BYTES) return { ok: false, httpStatus: status, error: 'too_large' };
          buf = Buffer.from(ab);
        } else if (context) {
          const r = await context.request.get(url, {
            timeout: timeoutMs,
            headers: { Accept: 'application/pdf,application/octet-stream,*/*;q=0.8' },
          });
          status = r.status();
          const hdrs = r.headers();
          etag = hdrs.etag || null;
          lastModified = hdrs['last-modified'] || null;
          finalUrl = normalizeUrl(r.url()) || url;
          if (!r.ok()) continue;
          const b = await r.body();
          if (b.length > MAX_PDF_BYTES) return { ok: false, httpStatus: status, error: 'too_large' };
          buf = Buffer.from(b);
        }

        if (buf && buf.length > 1024 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
          const contentAudit = auditPdfBuffer(buf);
          const pdfText = extractPdfTextSample(buf);
          return {
            ok: true,
            url: finalUrl,
            httpStatus: status,
            etag,
            lastModified,
            buf,
            pdfText,
            contentAudit,
          };
        }
      } catch {}
    }
    return { ok: false, httpStatus: null, error: 'not_pdf_or_failed' };
  };

  const res = await attempt();
  if (pdfCache.size >= 200) pdfCache.clear();
  pdfCache.set(url, res);
  return res;
}

async function renderPageAndExtract(page, url, { timeoutMs = 18000 } = {}) {
  const interceptedPdfs = new Set();
  const onResponse = (resp) => {
    try {
      const ct = (resp.headers()['content-type'] || '').toLowerCase();
      const rUrl = normalizeUrl(resp.url());
      if (rUrl && (ct.includes('application/pdf') || /\.pdf(\?|$)/i.test(rUrl))) {
        interceptedPdfs.add(rUrl);
      }
    } catch {}
  };
  page.on('response', onResponse);

  let httpStatus = null;
  let finalUrl = url;
  let rawHtml = '';
  let bodyText = '';
  let domLinks = [];

  try {
    let resp = null;
    try {
      resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: Math.min(timeoutMs, 10000) });
      await page.waitForLoadState('networkidle', { timeout: 4500 }).catch(() => {});
    } catch {
      return { ok: false, httpStatus: null, url, waf: null, bodyText: '', links: [], interceptedPdfs: [...interceptedPdfs] };
    }

    httpStatus = resp ? resp.status() : null;
    finalUrl = normalizeUrl(page.url()) || url;
    const ct = resp ? (resp.headers()['content-type'] || '').toLowerCase() : '';
    if (ct.includes('application/pdf') || /\.pdf(\?|$)/i.test(finalUrl)) {
      interceptedPdfs.add(finalUrl);
      return { ok: true, httpStatus, url: finalUrl, waf: null, isPdf: true, bodyText: '', links: [], interceptedPdfs: [...interceptedPdfs] };
    }

    rawHtml = await page.content().catch(() => '');
    const waf = detectWafBlock({ httpStatus, text: rawHtml });
    if (waf) {
      return { ok: false, httpStatus, url: finalUrl, waf, bodyText: '', links: [], interceptedPdfs: [...interceptedPdfs] };
    }
    if (httpStatus && httpStatus >= 400) {
      return { ok: false, httpStatus, url: finalUrl, waf: null, bodyText: '', links: [], interceptedPdfs: [...interceptedPdfs] };
    }

    // Scroll to trigger lazy-loaded sections
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight * 0.4);
      await new Promise((r) => setTimeout(r, 250));
      window.scrollTo(0, document.body.scrollHeight * 0.85);
      await new Promise((r) => setTimeout(r, 250));
    }).catch(() => {});

    // Expand accordions/tabs/buttons related to Financial Assistance, Charity Care, Billing, Policies
    await page.evaluate((reSource) => {
      const re = new RegExp(reSource, 'i');
      const els = document.querySelectorAll('button, summary, [role="button"], [aria-expanded="false"], .accordion-header, .accordion-button');
      let clicked = 0;
      for (const el of els) {
        if (clicked >= 12) break;
        const txt = (el.textContent || '').trim();
        if (!txt || txt.length > 140 || !re.test(txt)) continue;
        // Skip navigation links that would leave the page
        if (el.tagName === 'A') continue;
        try {
          el.click();
          clicked++;
        } catch {}
      }
    }, EXPAND_RE.source).catch(() => {});

    await page.waitForTimeout(800);

    const extracted = await page.evaluate(() => {
      const seen = new Set();
      const links = [];
      const add = (href, text) => {
        if (!href) return;
        if (seen.has(href)) return;
        seen.add(href);
        links.push({ href, text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 220) });
      };
      for (const a of document.querySelectorAll('a[href]')) {
        add(a.href, a.textContent || a.getAttribute('aria-label') || a.getAttribute('title') || '');
      }
      for (const f of document.querySelectorAll('iframe[src], embed[src], object[data]')) {
        const src = f.src || f.getAttribute('data') || '';
        if (src) add(src, f.getAttribute('title') || 'embedded document');
      }
      const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80000);
      return { links, text };
    }).catch(() => ({ links: [], text: '' }));

    bodyText = extracted.text || '';
    for (const lk of extracted.links) {
      const nu = normalizeUrl(lk.href, finalUrl);
      if (nu) domLinks.push({ url: nu, text: lk.text });
    }

    return {
      ok: true,
      httpStatus,
      url: finalUrl,
      waf: null,
      isPdf: false,
      bodyText,
      links: domLinks,
      interceptedPdfs: [...interceptedPdfs],
    };
  } finally {
    page.off('response', onResponse);
  }
}

async function discoverWithPlaywright(record, { context, rootDir, timeoutMs }) {
  const nowIso = new Date().toISOString();
  const prev = record.policies || null;
  const startUrl = prev?.billingHubUrl || record.website;
  const origDomain = registrableDomain(record.website);

  const page = await context.newPage();
  // Block heavy media/fonts to speed up JS rendering cleanly
  await page.route('**/*', (route) => {
    const rt = route.request().resourceType();
    if (rt === 'image' || rt === 'media' || rt === 'font') return route.abort();
    return route.continue();
  });

  const visited = new Set();
  const allCandidates = [];
  let billingHubUrl = prev?.billingHubUrl || null;
  let billingHubText = '';
  let billingHubStatus = null;
  let systemLevelPolicy = Boolean(prev?.systemLevelPolicy) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(origDomain);
  let hitWaf = null;

  const ingestPage = (res, sourceText = '') => {
    if (!res) return;
    if (res.waf && !hitWaf) hitWaf = res.waf;
    if (!res.ok) return;
    const d = registrableDomain(res.url);
    if ((d && origDomain && d !== origDomain) || MULTI_HOSPITAL_SYSTEM_DOMAINS.has(d)) {
      systemLevelPolicy = true;
    }
    for (const pUrl of res.interceptedPdfs || []) {
      const c = classifyPolicyCandidate({ url: pUrl, text: sourceText || pUrl });
      if (c) allCandidates.push({ ...c, isPdf: true, score: c.score + 50 });
    }
    const onAssistancePage = isAssistancePage(res.url, res.title ? `<title>${res.title}</title>` : '');
    for (const lk of res.links || []) {
      const c = classifyPolicyCandidate({ ...lk, onAssistancePage });
      if (c) allCandidates.push(c);
    }
  };

  try {
    // 1. Render start page (existing billingHubUrl if available, else homepage)
    visited.add(startUrl);
    let firstRes = await renderPageAndExtract(page, startUrl, { timeoutMs });
    if (!firstRes.ok && startUrl !== record.website && !firstRes.waf) {
      visited.add(record.website);
      firstRes = await renderPageAndExtract(page, record.website, { timeoutMs });
    }
    ingestPage(firstRes);

    // If first page immediately hit WAF, stop and re-tag waf_manual
    if (firstRes.waf) {
      const prevFails = typeof prev?.fap?.consecutiveFailures === 'number' ? prev.fap.consecutiveFailures : 0;
      return {
        policies: {
          checkedAt: nowIso,
          billingHubUrl: prev?.billingHubUrl ?? null,
          systemLevelPolicy,
          fetchStrategy: 'waf_manual',
          accessNotes: firstRes.waf,
          fap: emptyEntry({
            status: 'not_found',
            httpStatus: firstRes.httpStatus ?? (firstRes.waf === 'rate_limit_429' ? 429 : 403),
            consecutiveFailures: prevFails + 1,
            archive: Array.isArray(prev?.fap?.archive) ? prev.fap.archive : [],
          }),
          charityCare: prev?.charityCare && prev.charityCare.status !== 'not_found' ? prev.charityCare : emptyEntry({ archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [] }),
          uninsuredDiscount: prev?.uninsuredDiscount && prev.uninsuredDiscount.status !== 'not_found' ? prev.uninsuredDiscount : emptyEntry({ archive: Array.isArray(prev?.uninsuredDiscount?.archive) ? prev.uninsuredDiscount.archive : [] }),
        },
        outcome: 'waf_retagged',
      };
    }

    if (firstRes.ok && firstRes.bodyText && /financial\s+assistance|charity\s+care/i.test(firstRes.bodyText)) {
      billingHubUrl = firstRes.url;
      billingHubText = firstRes.bodyText;
      billingHubStatus = firstRes.httpStatus;
    }

    // 2. Click-1 & Click-2 navigation on top rendered billing/FAP links
    const hubLinks = (firstRes.links || [])
      .map((lk) => ({ ...lk, score: scoreBillingHubLink(lk) }))
      .filter((lk) => lk.score >= 15 && !visited.has(lk.url))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const click2 = [];
    for (const hl of hubLinks) {
      if (visited.has(hl.url)) continue;
      visited.add(hl.url);
      const r = await renderPageAndExtract(page, hl.url, { timeoutMs });
      ingestPage(r, hl.text);
      if (!r.ok) continue;
      if (!billingHubUrl || /financial[\s_-]*assist|charity/i.test(r.url)) {
        billingHubUrl = r.url;
        billingHubText = r.bodyText;
        billingHubStatus = r.httpStatus;
      }
      for (const sl of r.links || []) {
        const sc = scoreBillingHubLink(sl);
        if (sc >= 30 && !visited.has(sl.url)) click2.push({ ...sl, score: sc });
      }
    }

    click2.sort((a, b) => b.score - a.score);
    for (const c2 of click2.slice(0, 2)) {
      if (visited.has(c2.url)) continue;
      visited.add(c2.url);
      const r = await renderPageAndExtract(page, c2.url, { timeoutMs });
      ingestPage(r, c2.text);
      if (!r.ok) continue;
      if (!billingHubUrl || /financial[\s_-]*assist/i.test(r.url)) {
        billingHubUrl = r.url;
        billingHubText = r.bodyText;
        billingHubStatus = r.httpStatus;
      }
    }

    // 3. Fallback common paths via Chromium if no PDF candidate and no substantive billingHubText
    const hasFapPdf = () => allCandidates.some((c) => c.kind === 'fap' && c.isPdf && !c.isPls);
    if (!hasFapPdf() && !isSubstantivePolicyHtml(billingHubText, 'fap')) {
      let origin = null;
      try {
        origin = new URL(firstRes.url || record.website).origin;
      } catch {}
      if (origin) {
        for (const p of PW_FALLBACK_PATHS) {
          if (hasFapPdf()) break;
          const u = origin + p;
          if (visited.has(u)) continue;
          visited.add(u);
          const r = await renderPageAndExtract(page, u, { timeoutMs: Math.min(timeoutMs, 12000) });
          ingestPage(r);
          if (r.ok && r.bodyText && !/page\s+not\s+found|404\s+error/i.test(r.bodyText.slice(0, 400))) {
            if (!billingHubUrl && /financial\s+assistance|charity\s+care/i.test(r.bodyText)) {
              billingHubUrl = r.url;
              billingHubText = r.bodyText;
              billingHubStatus = r.httpStatus;
            }
          }
        }
      }
    }

    // Dedupe candidates by URL keeping highest score
    const byUrl = new Map();
    for (const c of allCandidates) {
      const ex = byUrl.get(c.url);
      if (!ex || c.score > ex.score) byUrl.set(c.url, c);
    }
    const ranked = [...byUrl.values()].sort((a, b) => b.score - a.score);

    const resolveKind = async (kind, slug, prevEntry, excludeUrl = null) => {
      const cands = ranked.filter((c) => c.kind === kind && c.url !== excludeUrl);
      const pdfCands = cands.filter((c) => c.isPdf && !c.isPls);
      const plsCands = cands.filter((c) => c.isPdf && c.isPls);
      const htmlCands = cands.filter((c) => !c.isPdf && !c.isPls);

      for (const cand of pdfCands.slice(0, 4)) {
        const res = await downloadAndValidatePdf(cand.url, { context, timeoutMs });
        if (res.ok && res.buf && passesStrictFapGate(res.contentAudit)) {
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
              httpStatus: res.httpStatus ?? 200,
              consecutiveFailures: 0,
              archive: saved.archive,
            }),
            policyText: res.pdfText || '',
          };
        }
      }

      // Check HTML candidates (rendered via Playwright)
      for (const cand of htmlCands.slice(0, 2)) {
        // First see if non-.pdf URL redirects directly to a PDF
        const pdfTry = await downloadAndValidatePdf(cand.url, { context, timeoutMs: 10000 });
        if (pdfTry.ok && pdfTry.buf && passesStrictFapGate(pdfTry.contentAudit)) {
          const saved = savePdfWithArchive({ rootDir, hospitalId: record.id, slug, pdfBuf: pdfTry.buf, prevEntry, nowIso });
          const { lastUpdated, dateSource } = extractPolicyDate({
            text: pdfTry.pdfText || '',
            url: pdfTry.url,
            pdfBuf: pdfTry.buf,
            lastModified: pdfTry.lastModified,
          });
          return {
            entry: emptyEntry({
              status: 'found',
              sourceUrl: pdfTry.url,
              localPath: saved.localPath,
              lastUpdated,
              dateSource,
              sha256: saved.sha256,
              etag: pdfTry.etag,
              httpStatus: pdfTry.httpStatus ?? 200,
              consecutiveFailures: 0,
              archive: saved.archive,
            }),
            policyText: pdfTry.pdfText || '',
          };
        }

        const r = await renderPageAndExtract(page, cand.url, { timeoutMs });
        if (r.waf && !hitWaf) hitWaf = r.waf;
        if (r.ok && r.bodyText && !htmlPolicyUrlProblem(r.url) && isSubstantivePolicyHtml(r.bodyText, kind)) {
          const { lastUpdated, dateSource } = extractPolicyDate({ text: r.bodyText, url: r.url });
          return {
            entry: emptyEntry({
              status: 'html_only',
              sourceUrl: r.url,
              localPath: null,
              lastUpdated,
              dateSource,
              sha256: null,
              etag: null,
              httpStatus: r.httpStatus ?? 200,
              consecutiveFailures: 0,
              archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
            }),
            policyText: r.bodyText,
          };
        }
      }

      // Check rendered billingHubText itself for FAP
      if (kind === 'fap' && billingHubUrl && !htmlPolicyUrlProblem(billingHubUrl) && isSubstantivePolicyHtml(billingHubText, 'fap')) {
        const { lastUpdated, dateSource } = extractPolicyDate({ text: billingHubText, url: billingHubUrl });
        return {
          entry: emptyEntry({
            status: 'html_only',
            sourceUrl: billingHubUrl,
            localPath: null,
            lastUpdated,
            dateSource,
            sha256: null,
            etag: null,
            httpStatus: billingHubStatus ?? 200,
            consecutiveFailures: 0,
            archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
          }),
          policyText: billingHubText,
        };
      }

      // PLS fallback for FAP
      if (kind === 'fap') {
        for (const cand of plsCands.slice(0, 2)) {
          const res = await downloadAndValidatePdf(cand.url, { context, timeoutMs });
          if (res.ok && res.buf && passesStrictFapGate(res.contentAudit)) {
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
                httpStatus: res.httpStatus ?? 200,
                consecutiveFailures: 0,
                archive: saved.archive,
              }),
              policyText: res.pdfText || '',
            };
          }
        }
      }

      return {
        entry: emptyEntry({
          status: 'not_found',
          httpStatus: firstRes.httpStatus,
          consecutiveFailures: 0,
          archive: Array.isArray(prevEntry?.archive) ? prevEntry.archive : [],
        }),
        policyText: '',
      };
    };

    const fapOut = await resolveKind('fap', 'fap', prev?.fap);
    const fapUrl = fapOut.entry.sourceUrl;
    const combinedText = `${fapOut.policyText} ${billingHubText}`;
    const combinedFlags = fapEntryCombinedFlags(fapOut.entry, combinedText, rootDir);

    let charityOut =
      prev?.charityCare && prev.charityCare.status !== 'not_found'
        ? { entry: prev.charityCare, policyText: '' }
        : await resolveKind('charityCare', 'charity', prev?.charityCare, fapUrl);
    if (charityOut.entry.status === 'not_found' && combinedFlags.charity) {
      charityOut = { entry: emptyEntry({ status: 'combined_in_fap', archive: Array.isArray(prev?.charityCare?.archive) ? prev.charityCare.archive : [] }), policyText: '' };
    }

    let discountOut =
      prev?.uninsuredDiscount && prev.uninsuredDiscount.status !== 'not_found'
        ? { entry: prev.uninsuredDiscount, policyText: '' }
        : await resolveKind('uninsuredDiscount', 'discount', prev?.uninsuredDiscount, fapUrl);
    if (discountOut.entry.status === 'not_found' && combinedFlags.discount) {
      discountOut = { entry: emptyEntry({ status: 'combined_in_fap', archive: Array.isArray(prev?.uninsuredDiscount?.archive) ? prev.uninsuredDiscount.archive : [] }), policyText: '' };
    }

    let fetchStrategy = 'playwright';
    let accessNotes = 'js_rendered';
    let outcome = fapOut.entry.status !== 'not_found' ? 'found' : 'not_found';

    if (fapOut.entry.status === 'not_found' && hitWaf) {
      fetchStrategy = 'waf_manual';
      accessNotes = hitWaf;
      outcome = 'waf_retagged';
    }

    return {
      policies: {
        checkedAt: nowIso,
        billingHubUrl: billingHubUrl && isValidHttpUrl(billingHubUrl) ? billingHubUrl : (prev?.billingHubUrl ?? null),
        systemLevelPolicy: Boolean(systemLevelPolicy),
        fetchStrategy,
        accessNotes,
        fap: fapOut.entry,
        charityCare: charityOut.entry,
        uninsuredDiscount: discountOut.entry,
      },
      outcome,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

function parseArgs(argv) {
  const opts = { concurrency: 4, limit: Infinity, timeoutMs: 18000, statsOut: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--concurrency') opts.concurrency = Math.max(1, Number(val()) || 4);
    else if (flag === '--limit') opts.limit = Math.max(1, Number(val()) || Infinity);
    else if (flag === '--timeout') opts.timeoutMs = Math.max(4000, Number(val()) || 18000);
    else if (flag === '--stats-out') opts.statsOut = val();
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/crawl-playwright.mjs [--concurrency 4] [--limit N] [--timeout 18000] [--stats-out tmp/wave2-stats-playwright.json]');
    return;
  }

  let playwright;
  try {
    playwright = await import('playwright');
  } catch (err) {
    console.error(`✗ Playwright is not installed (${err.message}). Install with: npm install --no-save playwright && npx playwright install chromium`);
    process.exit(2);
  }

  const shardData = {};
  const targets = [];
  for (const s of SHARDS) {
    const p = join(ROOT, 'data', 'shards', `${s}.json`);
    shardData[s] = { path: p, records: JSON.parse(readFileSync(p, 'utf8')), dirty: false };
    shardData[s].records.forEach((r, idx) => {
      if (!r.website || isFederalMilitaryOrIhs(r)) return;
      if (r.policies?.fetchStrategy === 'playwright' && r.policies?.fap?.status === 'not_found') {
        targets.push({ shard: s, idx, record: r, domain: registrableDomain(r.website) });
      }
    });
  }

  // Sort non-profit first, and group same-domain records together so system-level cache hits!
  const domainCounts = new Map();
  for (const t of targets) domainCounts.set(t.domain, (domainCounts.get(t.domain) || 0) + 1);
  targets.sort((a, b) => {
    const pa = a.record.funding === 'non-profit' ? 0 : 1;
    const pb = b.record.funding === 'non-profit' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const dc = (domainCounts.get(b.domain) || 0) - (domainCounts.get(a.domain) || 0);
    if (dc !== 0) return dc;
    return a.domain.localeCompare(b.domain);
  });

  const selected = targets.slice(0, opts.limit);
  console.log(`[playwright] Targeting ${selected.length} JS-rendered hospitals across ${new Set(selected.map((t) => t.domain)).size} domains (concurrency=${opts.concurrency})`);
  if (!selected.length) return;

  const stats = {
    targeted: selected.length,
    processed: 0,
    newFap: { found: 0, html_only: 0, pls_only: 0, total: 0 },
    newCharityCare: 0,
    newUninsuredDiscount: 0,
    retaggedWaf: 0,
    stillNotFound: 0,
    systemCacheHits: 0,
  };

  // Dedupe work by domain for multi-hospital system domains: crawl first hospital per domain, reuse if systemLevelPolicy!
  const domainSystemCache = new Map(); // domain -> { policies, outcome }
  const domainInflight = new Map(); // domain -> Promise

  const browser = await playwright.chromium.launch({
    headless: true,
    // FAP_CHROME: use an installed Chromium/Chrome instead of Playwright's bundled headless shell.
    ...(process.env.FAP_CHROME ? { executablePath: process.env.FAP_CHROME } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const startedAt = Date.now();
  let cursor = 0;
  let completed = 0;

  const flushShards = () => {
    for (const s of SHARDS) {
      if (shardData[s].dirty) {
        atomicWriteShard(shardData[s].path, shardData[s].records);
        shardData[s].dirty = false;
      }
    }
  };

  const applyResult = (t, discovered, outcome) => {
    const rec = t.record;
    const policies = keepBetterPolicies(rec.policies, discovered);
    const prevFap = rec.policies?.fap?.status ?? 'not_found';
    const prevCharity = rec.policies?.charityCare?.status ?? 'not_found';
    const prevDiscount = rec.policies?.uninsuredDiscount?.status ?? 'not_found';
    const errs = validateRecord({ ...rec, policies });
    if (errs.length) {
      console.error(`[playwright] Schema error on ${rec.id}: ${errs.join('; ')}`);
      return;
    }
    rec.policies = policies;
    shardData[t.shard].dirty = true;
    stats.processed++;
    if (outcome === 'waf_retagged') stats.retaggedWaf++;
    else if (policies.fap.status === 'not_found') stats.stillNotFound++;
    if (prevFap === 'not_found' && policies.fap.status !== 'not_found') {
      stats.newFap.total++;
      if (policies.fap.status in stats.newFap) stats.newFap[policies.fap.status]++;
    }
    if (prevCharity === 'not_found' && policies.charityCare.status !== 'not_found') stats.newCharityCare++;
    if (prevDiscount === 'not_found' && policies.uninsuredDiscount.status !== 'not_found') stats.newUninsuredDiscount++;
  };

  const worker = async () => {
    const context = await browser.newContext({ userAgent: USER_AGENT, ignoreHTTPSErrors: true });
    try {
      while (true) {
        const pos = cursor++;
        if (pos >= selected.length) return;
        const t = selected[pos];
        const dom = t.domain;
        const isMultiDom = (domainCounts.get(dom) || 0) >= 2 && (MULTI_HOSPITAL_SYSTEM_DOMAINS.has(dom) || (domainCounts.get(dom) || 0) >= 3);

        try {
          if (isMultiDom && domainInflight.has(dom)) {
            await domainInflight.get(dom);
          }

          const cached = isMultiDom ? domainSystemCache.get(dom) : null;
          if (cached) {
            const cloned = structuredClone(cached.policies);
            cloned.checkedAt = new Date().toISOString();
            if (cloned.fap.status !== 'not_found') cloned.systemLevelPolicy = true;
            // Preserve any existing secondary policies on this hospital
            if (t.record.policies?.charityCare?.status && t.record.policies.charityCare.status !== 'not_found' && cloned.charityCare.status === 'not_found') {
              cloned.charityCare = t.record.policies.charityCare;
            }
            if (t.record.policies?.uninsuredDiscount?.status && t.record.policies.uninsuredDiscount.status !== 'not_found' && cloned.uninsuredDiscount.status === 'not_found') {
              cloned.uninsuredDiscount = t.record.policies.uninsuredDiscount;
            }
            applyResult(t, cloned, cached.outcome);
            stats.systemCacheHits++;
          } else {
            const p = discoverWithPlaywright(t.record, { context, rootDir: ROOT, timeoutMs: opts.timeoutMs });
            if (isMultiDom) domainInflight.set(dom, p);
            const res = await p;
            if (isMultiDom) {
              domainInflight.delete(dom);
              if (res.policies.fap.status !== 'not_found' || res.outcome === 'waf_retagged') {
                if (res.policies.fap.status !== 'not_found') res.policies.systemLevelPolicy = true;
                domainSystemCache.set(dom, res);
              }
            }
            applyResult(t, res.policies, res.outcome);
          }
        } catch (err) {
          domainInflight.delete(dom);
          console.error(`[playwright] Error on ${t.record.id} (${t.record.website}): ${err.message}`);
        }

        completed++;
        if (completed % 10 === 0) {
          flushShards();
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
          console.log(
            `[playwright] Progress ${completed}/${selected.length} (${elapsed}s) | fap: pdf=${stats.newFap.found}, html=${stats.newFap.html_only}, pls=${stats.newFap.pls_only} | waf=${stats.retaggedWaf} | cache=${stats.systemCacheHits}`,
          );
        }
      }
    } finally {
      await context.close().catch(() => {});
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(opts.concurrency, selected.length) }, () => worker()));
  } finally {
    await browser.close().catch(() => {});
    flushShards();
  }

  if (opts.statsOut) {
    const outPath = resolve(ROOT, opts.statsOut);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(stats, null, 2) + '\n');
  }
  console.log('[playwright] Done! Summary:', JSON.stringify(stats));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
