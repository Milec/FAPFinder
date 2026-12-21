#!/usr/bin/env node
// Re-check already-located policy PDFs at their stored sourceUrl — no site discovery.
//
// Once a policy has been found (by the crawler, the headed browser or research), its exact
// URL, sha256 and ETag are in the record. A refresh only needs one conditional GET per
// *unique* URL (system PDFs shared by many hospitals are fetched once): an unchanged file
// answers 304 or hashes the same; a changed file is gate-checked, stored content-addressed,
// and the previous version moves to the entry's archive. Failures never discard a found
// policy — they only bump consecutiveFailures. Bot challenges are recorded, never bypassed.
//
// Usage: node scripts/refresh-policies.mjs [--shard east|central|west] [--ids a,b] [--strategy http|playwright]
//          [--limit N] [--concurrency 4] [--host-delay 3000] [--timeout 20000] [--report path] [--dry-run]
//          [--only <earlier report.json>]  re-check just the URLs that report listed as blocked/failed
//          [--browser [--profile ~/.fapfinder-browser] [--delay 45] [--executable P] [--no-sandbox]]
// --browser fetches through the same visible, persistent-profile Chromium as crawl-waf-headed.mjs,
// strictly one request at a time (--delay >= 10 s). Typical cycle:
//   node scripts/refresh-policies.mjs --report tmp/refresh.json
//   node scripts/refresh-policies.mjs --browser --only tmp/refresh.json   # needs a display
//   npm run merge && npm run validate
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPdfBuffer, passesStrictFapGate } from './audit-blobs.mjs';
import {
  atomicWriteShard,
  combinedFlagsForPdf,
  detectWafBlock,
  emptyEntry,
  extractPdfTextSample,
  extractPolicyDate,
  normalizeUrl,
  savePdfWithArchive,
} from './crawl-policies.mjs';
import { sha256Buffer, validateRecord } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];
const KINDS = ['fap', 'charityCare', 'uninsuredDiscount'];
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const USER_AGENT = 'FAPFinder-refresh/1.0 (+https://milec.github.io/FAPFinder/)';

export function parseArgs(argv) {
  const opts = { shards: SHARDS, ids: null, strategy: null, limit: Infinity, concurrency: 4, hostDelayMs: 3000, timeoutMs: 20000, report: null, dryRun: false, only: null, browser: false, profile: join(homedir(), '.fapfinder-browser'), delay: 45, executable: process.env.FAP_CHROME || null, noSandbox: false };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--shard') {
      const s = val();
      if (!SHARDS.includes(s)) throw new Error(`--shard must be one of ${SHARDS.join('|')}`);
      opts.shards = [s];
    } else if (flag === '--ids') opts.ids = new Set(String(val() || '').split(',').map((x) => x.trim()).filter(Boolean));
    else if (flag === '--strategy') opts.strategy = val();
    else if (flag === '--limit') opts.limit = Math.max(1, Number(val()) || Infinity);
    else if (flag === '--concurrency') opts.concurrency = Math.max(1, Number(val()) || 4);
    else if (flag === '--host-delay') opts.hostDelayMs = Math.max(1000, Number(val()) || 3000);
    else if (flag === '--timeout') opts.timeoutMs = Math.max(2000, Number(val()) || 20000);
    else if (flag === '--report') opts.report = val();
    else if (flag === '--dry-run') opts.dryRun = true;
    else if (flag === '--only') {
      const r = JSON.parse(readFileSync(val(), 'utf8'));
      opts.only = new Set((r.items || []).filter((i) => i.outcome === 'blocked' || i.outcome === 'failed').map((i) => i.url));
    } else if (flag === '--browser') opts.browser = true;
    else if (flag === '--profile') opts.profile = val();
    else if (flag === '--delay') opts.delay = Number(val());
    else if (flag === '--executable') opts.executable = val();
    else if (flag === '--no-sandbox') opts.noSandbox = true;
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (opts.browser) {
    if (!(opts.delay >= 10)) throw new Error('--delay must be >= 10 s in --browser mode (this mode is deliberately slow)');
    opts.concurrency = 1;
  }
  return opts;
}

/**
 * Group every found PDF entry by sourceUrl.
 * @returns {Map<string, {etag: string|null, sha256: string, kinds: Set<string>, refs: {shard: string, idx: number, kind: string}[]}>}
 */
export function planRefresh(shardRecords, { ids = null, strategy = null, only = null } = {}) {
  const byUrl = new Map();
  for (const [shard, records] of Object.entries(shardRecords)) {
    records.forEach((rec, idx) => {
      if (ids && !ids.has(rec.id)) return;
      if (strategy && rec.policies?.fetchStrategy !== strategy) return;
      for (const kind of KINDS) {
        const e = rec.policies?.[kind];
        if (e?.status !== 'found' || !e.sourceUrl || !e.sha256) continue;
        if (only && !only.has(e.sourceUrl)) continue;
        let job = byUrl.get(e.sourceUrl);
        if (!job) byUrl.set(e.sourceUrl, (job = { etag: e.etag ?? null, sha256: e.sha256, kinds: new Set(), refs: [] }));
        job.kinds.add(kind);
        job.refs.push({ shard, idx, kind });
      }
    });
  }
  return byUrl;
}

/**
 * Decide what a fetch result means for the stored copy.
 * @returns {{outcome: 'unchanged'|'changed'|'rejected'|'blocked'|'failed', ...}}
 */
export function classifyFetch(job, res) {
  if (res.httpStatus === 304) return { outcome: 'unchanged', httpStatus: 304, etag: job.etag };
  if (!res.ok) {
    const waf = detectWafBlock({ httpStatus: res.httpStatus, text: res.text || '' });
    return { outcome: waf ? 'blocked' : 'failed', httpStatus: res.httpStatus ?? null, reason: waf || res.error };
  }
  if (!res.buf || res.buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    const waf = detectWafBlock({ httpStatus: res.httpStatus, text: res.text || '' });
    return { outcome: waf ? 'blocked' : 'failed', httpStatus: res.httpStatus, reason: waf || 'not_pdf' };
  }
  const sha = sha256Buffer(res.buf);
  if (sha === job.sha256) return { outcome: 'unchanged', httpStatus: res.httpStatus, etag: res.etag ?? job.etag };
  if (job.kinds.has('fap') && !passesStrictFapGate(auditPdfBuffer(res.buf))) {
    return { outcome: 'rejected', httpStatus: res.httpStatus, reason: 'new_version_fails_fap_gate' };
  }
  return { outcome: 'changed', httpStatus: res.httpStatus, etag: res.etag ?? null, sha256: sha };
}

async function fetchPdf(url, { etag, timeoutMs }) {
  try {
    const headers = { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*;q=0.8' };
    if (etag) headers['If-None-Match'] = etag;
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers });
    const base = { httpStatus: r.status, url: normalizeUrl(r.url) || url, etag: r.headers.get('etag'), lastModified: r.headers.get('last-modified') };
    if (r.status === 304) {
      await r.body?.cancel().catch(() => {});
      return { ...base, ok: false };
    }
    if (Number(r.headers.get('content-length')) > MAX_PDF_BYTES) {
      await r.body?.cancel().catch(() => {});
      return { ...base, ok: false, error: 'too_large' };
    }
    const ab = await r.arrayBuffer();
    if (ab.byteLength > MAX_PDF_BYTES) return { ...base, ok: false, error: 'too_large' };
    const buf = Buffer.from(ab);
    const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
    return { ...base, ok: r.ok, buf: isPdf ? buf : null, text: isPdf ? '' : buf.subarray(0, 32768).toString('utf8'), error: r.ok ? null : `HTTP ${r.status}` };
  } catch (err) {
    return { ok: false, httpStatus: null, url, error: err?.cause?.code || err?.name || 'fetch_error' };
  }
}

/** Same contract as fetchPdf, through a Playwright browser context (cookies of the persistent profile). */
async function fetchPdfInBrowser(context, url, { etag, timeoutMs }) {
  try {
    const r = await context.request.get(url, { timeout: timeoutMs, maxRedirects: 5, headers: etag ? { 'If-None-Match': etag } : {} });
    const h = r.headers();
    const base = { httpStatus: r.status(), url: normalizeUrl(r.url()) || url, etag: h.etag ?? null, lastModified: h['last-modified'] ?? null };
    if (r.status() === 304) return { ...base, ok: false };
    const buf = Buffer.from(await r.body());
    if (buf.length > MAX_PDF_BYTES) return { ...base, ok: false, error: 'too_large' };
    const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
    return { ...base, ok: r.ok(), buf: isPdf ? buf : null, text: isPdf ? '' : buf.subarray(0, 32768).toString('utf8'), error: r.ok() ? null : `HTTP ${r.status()}` };
  } catch (err) {
    return { ok: false, httpStatus: null, url, error: String(err?.message || 'browser_fetch_error').slice(0, 80) };
  }
}

/** Apply one URL's verdict to every entry that points at it. Returns the records touched. */
export function applyVerdict({ job, verdict, res, shardRecords, rootDir, nowIso }) {
  const touched = [];
  let saved = null;
  let flags = null;
  for (const { shard, idx, kind } of job.refs) {
    const rec = shardRecords[shard][idx];
    const prev = rec.policies[kind];
    let next;
    if (verdict.outcome === 'unchanged') {
      next = { ...prev, etag: verdict.etag ?? prev.etag ?? null, httpStatus: verdict.httpStatus === 304 ? 200 : verdict.httpStatus, consecutiveFailures: 0 };
    } else if (verdict.outcome === 'changed') {
      // Writes the new blob once; the previous blob is already content-addressed under policies/sha256.
      saved ??= savePdfWithArchive({ rootDir, pdfBuf: res.buf, prevEntry: null, nowIso });
      const archive = [...(prev.archive || [])];
      if (prev.sha256 && prev.sha256 !== saved.sha256 && !archive.some((a) => a.sha256 === prev.sha256)) {
        archive.push({ localPath: prev.localPath, sha256: prev.sha256, lastUpdated: prev.lastUpdated ?? null, archivedAt: nowIso });
      }
      const date = extractPolicyDate({ text: extractPdfTextSample(res.buf), url: res.url, pdfBuf: res.buf, lastModified: res.lastModified });
      next = { ...prev, sourceUrl: res.url || prev.sourceUrl, localPath: saved.localPath, sha256: saved.sha256, ...date, etag: verdict.etag, httpStatus: verdict.httpStatus, consecutiveFailures: 0, archive };
    } else {
      next = { ...prev, httpStatus: verdict.httpStatus ?? prev.httpStatus, consecutiveFailures: (prev.consecutiveFailures || 0) + 1 };
    }
    const candidate = { ...rec, policies: { ...rec.policies, [kind]: next, ...(verdict.outcome === 'unchanged' || verdict.outcome === 'changed' ? { checkedAt: nowIso } : {}) } };
    if (verdict.outcome === 'changed' && kind === 'fap') {
      // A new FAP version may now cover charity care / uninsured discounts (upgrade not_found only).
      flags ??= combinedFlagsForPdf(res.buf);
      for (const [k, on] of [['charityCare', flags.charity], ['uninsuredDiscount', flags.discount]]) {
        const cur = candidate.policies[k];
        if (on && cur?.status === 'not_found') candidate.policies[k] = emptyEntry({ status: 'combined_in_fap', archive: cur.archive || [] });
      }
    }
    const before = new Set(validateRecord(rec));
    if (validateRecord(candidate).some((e) => !before.has(e))) continue; // never introduce a schema error
    shardRecords[shard][idx] = candidate;
    touched.push(rec.id);
  }
  return touched;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 20).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  const shardRecords = Object.fromEntries(opts.shards.map((s) => [s, JSON.parse(readFileSync(join(ROOT, 'data', 'shards', `${s}.json`), 'utf8'))]));
  const plan = [...planRefresh(shardRecords, opts)].slice(0, opts.limit);
  const entries = plan.reduce((n, [, j]) => n + j.refs.length, 0);
  console.log(`Refreshing ${plan.length} unique URL(s) covering ${entries} policy entries${opts.dryRun ? ' (dry run)' : ''}`);

  let context = null;
  if (opts.browser && plan.length) {
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && process.platform === 'linux') throw new Error('--browser needs a display (DISPLAY/WAYLAND_DISPLAY unset)');
    const { chromium } = await import('playwright');
    mkdirSync(opts.profile, { recursive: true });
    context = await chromium.launchPersistentContext(opts.profile, {
      headless: false,
      viewport: null,
      ...(opts.executable ? { executablePath: opts.executable } : {}),
      ...(opts.noSandbox ? { args: ['--no-sandbox'] } : {}),
    });
  }
  const get = (url, o) => (context ? fetchPdfInBrowser(context, url, o) : fetchPdf(url, o));

  // One queue per host, hosts in parallel, requests to the same host spaced by hostDelayMs.
  const byHost = new Map();
  for (const [url, job] of plan) {
    const host = new URL(url).host;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push([url, job]);
  }
  const hosts = [...byHost.values()];
  const counts = { unchanged: 0, changed: 0, rejected: 0, blocked: 0, failed: 0 };
  const report = [];
  const nowIso = new Date().toISOString();
  let done = 0;
  const worker = async () => {
    for (let q; (q = hosts.shift()); ) {
      for (let i = 0; i < q.length; i++) {
        // Plain mode: space requests to the same host. Browser mode: one request every --delay seconds overall.
        if (context ? done : i) await new Promise((r) => setTimeout(r, context ? opts.delay * 1000 : opts.hostDelayMs));
        const [url, job] = q[i];
        const res = await get(url, { etag: job.etag, timeoutMs: opts.timeoutMs });
        const verdict = classifyFetch(job, res);
        counts[verdict.outcome]++;
        const ids = job.refs.map((r) => shardRecords[r.shard][r.idx].id);
        if (verdict.outcome !== 'unchanged') report.push({ url, outcome: verdict.outcome, httpStatus: verdict.httpStatus ?? null, reason: verdict.reason ?? null, ids });
        if (!opts.dryRun) applyVerdict({ job, verdict, res, shardRecords, rootDir: ROOT, nowIso });
        if (++done % 50 === 0) console.log(`  ${done}/${plan.length} ${JSON.stringify(counts)}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(opts.concurrency, hosts.length) }, worker));
  } finally {
    await context?.close().catch(() => {});
  }

  if (!opts.dryRun) for (const s of opts.shards) atomicWriteShard(join(ROOT, 'data', 'shards', `${s}.json`), shardRecords[s]);
  if (opts.report) {
    const p = resolve(ROOT, opts.report);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify({ checkedAt: nowIso, counts, items: report }, null, 2) + '\n');
  }
  console.log(`Done: ${JSON.stringify(counts)}${opts.dryRun ? '' : ' — run `npm run merge && npm run validate` next'}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
