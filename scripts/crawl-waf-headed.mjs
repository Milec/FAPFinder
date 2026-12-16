#!/usr/bin/env node
// Slow, headed, persistent-profile browser retry for WAF-blocked hospitals
// (policies.fetchStrategy === "waf_manual" with no stored FAP).
//
// Sanctioned per docs/access-resolution-guide.md: a real, visible Chromium with a persistent
// profile, one tab, strictly sequential, long global and per-host delays, the browser's own
// user agent and no stealth/evasion flags. Challenge pages (CAPTCHA, Turnstile, bot checks)
// are NEVER solved automatically: with --wait-for-human N the run pauses up to N minutes so a
// person at the screen can clear it, otherwise the domain is skipped without retrying.
//
// Candidate URLs per domain, in order: FAP PDFs found by web-search research
// (docs/research/output-batch-*.json, incl. per-hospital overrides), each hospital's billing hub,
// then the hospital website. On HTML pages, policy links are scored with the crawler's rules.
// PDFs are downloaded through the browser context (same cookies), pass the strict FAP content
// gate in ingestSystemPdf(), and are applied only to that domain's researched hospital ids.
//
// Requires a display (X11/Wayland/WSLg) and Playwright:
//   npm install --no-save playwright && npx playwright install chromium
// Usage:
//   node scripts/crawl-waf-headed.mjs [--profile ~/.fapfinder-browser] [--delay 45] [--host-delay 120]
//        [--wait-for-human 0] [--limit N] [--domains a.org,b.org] [--max-pdfs 3] [--dry-run]
//        [--executable /path/to/chrome] [--no-sandbox] [--resume] [--max-minutes M]
//   --resume skips domains already attempted in the log (a blocked host is never retried);
//   --max-minutes stops cleanly between domains so long runs can be split into chunks.
//   --collect-dir D: do not touch data/shards; save gate-passing PDFs as D/<sha256>.pdf and record
//   them in the log (outcome "collected"), for parallel runs. Ingest later, serially, with
//   node scripts/ingest-collected.mjs <log.json> <D>.   --domains-file F: domains to try (one per line).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyPolicyCandidate, detectWafBlock, registrableDomain } from './crawl-policies.mjs';
import { createHash } from 'node:crypto';
import { auditPdfBuffer, passesStrictFapGate } from './audit-blobs.mjs';
import { ingestSystemPdf } from './ingest-system-pdf.mjs';
import { isValidHttpUrl } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostOf = (u) => {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return null;
  }
};

export function parseArgs(argv) {
  const o = { profile: join(homedir(), '.fapfinder-browser'), delay: 45, hostDelay: 120, waitForHuman: 0, limit: Infinity, domains: null, maxPdfs: 3, dryRun: false, executable: process.env.FAP_CHROME || null, collectDir: null, domainsFile: null, noSandbox: false, resume: false, maxMinutes: Infinity, logOut: join(ROOT, 'tmp', 'waf-headed-log.json') };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--profile') o.profile = val();
    else if (flag === '--delay') o.delay = Number(val());
    else if (flag === '--host-delay') o.hostDelay = Number(val());
    else if (flag === '--wait-for-human') o.waitForHuman = Number(val());
    else if (flag === '--limit') o.limit = Number(val());
    else if (flag === '--domains') o.domains = new Set(val().split(',').map((d) => d.trim().toLowerCase()).filter(Boolean));
    else if (flag === '--max-pdfs') o.maxPdfs = Number(val());
    else if (flag === '--log-out') o.logOut = val();
    else if (flag === '--dry-run') o.dryRun = true;
    else if (flag === '--executable') o.executable = val();
    else if (flag === '--collect-dir') o.collectDir = val();
    else if (flag === '--domains-file') o.domains = new Set(readFileSync(val(), 'utf8').split(/[\s,]+/).map((d) => d.trim().toLowerCase()).filter(Boolean));
    else if (flag === '--no-sandbox') o.noSandbox = true;
    else if (flag === '--resume') o.resume = true;
    else if (flag === '--max-minutes') o.maxMinutes = Number(val());
    else if (flag === '-h' || flag === '--help') o.help = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (!(o.delay >= 10) || !(o.hostDelay >= 30)) throw new Error('--delay must be >= 10 s and --host-delay >= 30 s (this tool is deliberately slow)');
  return o;
}

/** Group WAF-blocked hospitals without a FAP by website domain, with ordered candidate URLs. */
export function planTargets(records, researchEntries) {
  const research = new Map();
  for (const e of researchEntries) if (e?.domain) research.set(e.domain.toLowerCase(), e);
  const byDomain = new Map();
  for (const r of records) {
    const p = r.policies;
    if (!p || p.fetchStrategy !== 'waf_manual' || p.fap?.status === 'found' || !isValidHttpUrl(r.website)) continue;
    const host = hostOf(r.website).replace(/^www\./, '');
    if (!byDomain.has(host)) byDomain.set(host, { domain: host, ids: [], hubs: new Set(), sites: new Set(), pdfs: [] });
    const t = byDomain.get(host);
    t.ids.push(r.id);
    if (isValidHttpUrl(p.billingHubUrl)) t.hubs.add(p.billingHubUrl);
    t.sites.add(r.website);
  }
  for (const t of byDomain.values()) {
    const e = research.get(t.domain) || research.get(registrableDomain(`https://${t.domain}`));
    if (!e) continue;
    const overrides = new Map((e.hospitalOverrides || []).filter((o) => isValidHttpUrl(o.fapPdfUrl)).map((o) => [o.id, o.fapPdfUrl]));
    const shared = t.ids.filter((id) => !overrides.has(id));
    for (const u of e.fapPdfUrls || []) if (!u.isPls && isValidHttpUrl(u.url) && shared.length) t.pdfs.push({ url: u.url, ids: shared });
    for (const [id, url] of overrides) if (t.ids.includes(id)) t.pdfs.push({ url, ids: [id] });
    if (isValidHttpUrl(e.billingHubUrl)) t.hubs.add(e.billingHubUrl);
  }
  return [...byDomain.values()]
    .map((t) => ({ ...t, hubs: [...t.hubs], sites: [...t.sites] }))
    .sort((a, b) => b.ids.length - a.ids.length || a.domain.localeCompare(b.domain));
}

function loadResearch() {
  const dir = join(ROOT, 'docs', 'research');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^output-batch-\d+\.json$/.test(f))
    .flatMap((f) => {
      try {
        return JSON.parse(readFileSync(join(dir, f), 'utf8'));
      } catch {
        return [];
      }
    });
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    return;
  }
  const records = SHARDS.flatMap((s) => JSON.parse(readFileSync(join(ROOT, 'data', 'shards', `${s}.json`), 'utf8')));
  let targets = planTargets(records, loadResearch());
  if (o.domains) targets = targets.filter((t) => o.domains.has(t.domain));
  const priorLog = o.resume && existsSync(o.logOut) ? JSON.parse(readFileSync(o.logOut, 'utf8')) : [];
  const attempted = new Set(priorLog.map((e) => e.domain));
  if (attempted.size) targets = targets.filter((t) => !attempted.has(t.domain));
  targets = targets.slice(0, o.limit);
  const hospitals = targets.reduce((n, t) => n + t.ids.length, 0);
  const estMin = Math.round((targets.reduce((n, t) => n + t.pdfs.length + Math.min(t.hubs.length + 1, 3), 0) * o.delay) / 60);
  console.log(`[headed] ${targets.length} domains / ${hospitals} hospitals; delay ${o.delay}s, per-host ${o.hostDelay}s; rough duration >= ${estMin} min`);
  if (o.dryRun) {
    for (const t of targets.slice(0, 20)) console.log(`  ${t.domain} [${t.ids.length}] pdfs=${t.pdfs.length} hubs=${t.hubs.length}`);
    return;
  }

  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && process.platform === 'linux') {
    console.error('✗ No display (DISPLAY/WAYLAND_DISPLAY unset). This tool needs a visible browser; run it from a desktop session or WSLg.');
    process.exit(2);
  }
  let playwright;
  try {
    playwright = await import('playwright');
  } catch (err) {
    console.error(`✗ Playwright is not installed (${err.message}). Install with: npm install --no-save playwright && npx playwright install chromium`);
    process.exit(2);
  }

  mkdirSync(o.profile, { recursive: true });
  mkdirSync(dirname(o.logOut), { recursive: true });
  const context = await playwright.chromium.launchPersistentContext(o.profile, {
    headless: false,
    acceptDownloads: true,
    viewport: null,
    ...(o.executable ? { executablePath: o.executable } : {}),
    ...(o.noSandbox ? { args: ['--no-sandbox'] } : {}),
  });
  const page = context.pages()[0] || (await context.newPage());
  const work = mkdtempSync(join(tmpdir(), 'fap-headed-'));
  const lastHit = new Map();
  let lastAny = 0;
  const log = [...priorLog];
  const startedAt = Date.now();
  let found = 0;

  const pace = async (url) => {
    const h = hostOf(url);
    const now = Date.now();
    const wait = Math.max(0, lastAny + o.delay * 1000 - now, (lastHit.get(h) ?? 0) + o.hostDelay * 1000 - now);
    if (wait) await sleep(wait);
    lastAny = Date.now();
    lastHit.set(h, lastAny);
  };

  /** Returns 'ok' | 'blocked'. Waits for a human only when --wait-for-human > 0. */
  const settleChallenge = async (status) => {
    const text = await page.content().catch(() => '');
    let block = detectWafBlock({ httpStatus: status, text });
    if (!block) return 'ok';
    if (!(o.waitForHuman > 0)) return 'blocked';
    console.log(`    ⏸ ${block}: waiting up to ${o.waitForHuman} min for a person to clear it in the browser window…`);
    const until = Date.now() + o.waitForHuman * 60000;
    while (Date.now() < until) {
      await sleep(5000);
      block = detectWafBlock({ httpStatus: null, text: await page.content().catch(() => '') });
      if (!block) return 'ok';
    }
    return 'blocked';
  };

  const tryPdf = async (t, url, ids, via) => {
    await pace(url);
    let res;
    try {
      res = await context.request.get(url, { timeout: 45000, maxRedirects: 5 });
    } catch (err) {
      return { url, via, outcome: `error: ${err.message.slice(0, 80)}` };
    }
    const buf = Buffer.from(await res.body().catch(() => Buffer.alloc(0)));
    if (!res.ok()) return { url, via, outcome: `http ${res.status()}` };
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return { url, via, outcome: 'not a pdf' };
    const file = join(work, `doc-${log.length}-${Math.random().toString(36).slice(2)}.pdf`);
    writeFileSync(file, buf);
    if (o.collectDir) {
      const audit = auditPdfBuffer(buf);
      if (!passesStrictFapGate(audit)) return { url, via, outcome: 'gate rejected' };
      const sha256 = createHash('sha256').update(buf).digest('hex');
      mkdirSync(o.collectDir, { recursive: true });
      writeFileSync(join(o.collectDir, `${sha256}.pdf`), buf);
      return { url, via, outcome: 'collected', sha256, ids, domain: t.domain, billingHubUrl: t.hubs[0] ?? null };
    }
    try {
      const r = ingestSystemPdf({ domain: t.domain, ids, filePath: file, sourceUrl: url, type: 'fap', billingHubUrl: t.hubs[0] ?? null });
      return { url, via, outcome: 'ingested', updated: r.updatedCount, localPath: r.localPath };
    } catch (err) {
      return { url, via, outcome: /content validation gate/.test(err.message) ? 'gate rejected' : `ingest error: ${err.message.slice(0, 80)}` };
    }
  };

  try {
    for (const [n, t] of targets.entries()) {
      if (Date.now() - startedAt > o.maxMinutes * 60000) {
        console.log(`[headed] --max-minutes reached; stopping before ${t.domain}. Re-run with --resume to continue.`);
        break;
      }
      console.log(`[${n + 1}/${targets.length}] ${t.domain} (${t.ids.length} hospital${t.ids.length > 1 ? 's' : ''})`);
      const entry = { domain: t.domain, ids: t.ids, attempts: [] };
      let remaining = new Set(t.ids);
      // 1. Researched PDF URLs
      for (const c of t.pdfs) {
        const ids = c.ids.filter((id) => remaining.has(id));
        if (!ids.length) continue;
        const a = await tryPdf(t, c.url, ids, 'research');
        entry.attempts.push(a);
        console.log(`    ${a.outcome === 'ingested' || a.outcome === 'collected' ? '✓' : '·'} ${a.outcome}  ${c.url.slice(0, 110)}`);
        if (a.outcome === 'ingested' || a.outcome === 'collected') ids.forEach((id) => remaining.delete(id));
      }
      // 2. Billing hub / website pages, scored policy links
      // At most 3 pages per domain (billing hubs first, then one hospital website)
      for (const pageUrl of [...new Set([...t.hubs, ...t.sites])].slice(0, 3)) {
        if (!remaining.size) break;
        await pace(pageUrl);
        let status = null;
        try {
          const resp = await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
          status = resp?.status() ?? null;
          await sleep(3000);
        } catch (err) {
          entry.attempts.push({ url: pageUrl, via: 'page', outcome: `error: ${err.message.slice(0, 80)}` });
          continue;
        }
        if ((await settleChallenge(status)) === 'blocked') {
          entry.attempts.push({ url: pageUrl, via: 'page', outcome: 'challenge (skipped domain)' });
          console.log('    ✗ challenge page; skipping domain (no retries)');
          break;
        }
        const links = await page.$$eval('a[href]', (as) => as.map((a) => ({ url: a.href, text: (a.innerText || a.title || '').trim().slice(0, 200) }))).catch(() => []);
        const onAssistancePage = /financial[\s_-]*assist|charity/i.test(`${page.url()} ${await page.title().catch(() => '')}`);
        const pdfs = links
          .map((l) => ({ ...l, c: classifyPolicyCandidate({ url: l.url, text: l.text, onAssistancePage }) }))
          .filter((l) => l.c && l.c.isPdf !== false && /\.pdf(\?|#|$)|\/pdf\b|download/i.test(l.url))
          .sort((a, b) => (b.c.score ?? 0) - (a.c.score ?? 0));
        const seen = new Set();
        for (const l of pdfs) {
          if (!remaining.size || seen.size >= o.maxPdfs) break;
          if (seen.has(l.url)) continue;
          seen.add(l.url);
          const a = await tryPdf(t, l.url, [...remaining], 'page');
          entry.attempts.push(a);
          console.log(`    ${a.outcome === 'ingested' || a.outcome === 'collected' ? '✓' : '·'} ${a.outcome}  ${l.url.slice(0, 110)}`);
          if (a.outcome === 'ingested' || a.outcome === 'collected') remaining = new Set();
        }
      }
      entry.resolved = t.ids.filter((id) => !remaining.has(id));
      found += entry.resolved.length;
      log.push(entry);
      writeFileSync(o.logOut, JSON.stringify(log, null, 2) + '\n');
    }
  } finally {
    await context.close().catch(() => {});
    rmSync(work, { recursive: true, force: true });
  }
  console.log(`\n[headed] FAP stored for ${found}/${hospitals} hospitals. Log: ${o.logOut}`);
  console.log('Next: node scripts/generate-waf-queue.mjs && npm run merge && npm run validate && npm test');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`✗ ${err.stack || err.message}`);
    process.exit(1);
  });
}
