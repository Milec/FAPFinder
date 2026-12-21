#!/usr/bin/env node
// Ingest policy PDFs located by web-search research batches (docs/research/output-batch-N.json).
//
// For every researched domain, each hospital gets its hospitalOverrides URL if one is
// present, else the first FAP URL whose downloadCheck passed (only for result
// "pdf_downloadable"). Each distinct URL is fetched once with a plain GET (no
// header spoofing, no retries on 403/429, 1 s between requests) and passed to
// ingestSystemPdf(), scoped by --ids to exactly the researched hospitals, so
// hospitals on a shared domain that the research did not cover are never touched.
// The strict %PDF- + FAP content gate in ingestSystemPdf rejects non-policy files.
//
// Usage: node scripts/ingest-research-batch.mjs docs/research/output-batch-9.json [...more] [--dry-run]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestSystemPdf } from './ingest-system-pdf.mjs';
import { isValidHttpUrl } from './validate-data.mjs';

const UA = 'FAPFinder-research/1.0 (+https://milec.github.io/FAPFinder/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Plan [{ domain, type, url, ids, billingHubUrl }] jobs from one research output file. */
export function planJobs(entries) {
  const jobs = new Map();
  const add = (domain, type, url, id, billingHubUrl) => {
    const key = `${domain}|${type}|${url}`;
    if (!jobs.has(key)) jobs.set(key, { domain, type, url, ids: [], billingHubUrl });
    const j = jobs.get(key);
    if (!j.ids.includes(id)) j.ids.push(id);
  };
  for (const e of entries) {
    if (!e.domain || e.domain.startsWith('no-website:')) continue;
    const hub = isValidHttpUrl(e.billingHubUrl) ? e.billingHubUrl : null;
    const overrides = new Map((e.hospitalOverrides || []).filter((o) => isValidHttpUrl(o.fapPdfUrl)).map((o) => [o.id, o.fapPdfUrl]));
    const okFap = e.result === 'pdf_downloadable' ? (e.fapPdfUrls || []).find((u) => !u.isPls && u.downloadCheck?.ok && isValidHttpUrl(u.url))?.url : null;
    for (const id of e.hospitalIds || []) {
      const url = overrides.get(id) ?? okFap;
      if (url) add(e.domain, 'fap', url, id, hub);
      if (overrides.has(id)) continue; // separate CC/UD docs belong to the shared policy, not the override
      if (e.charityCarePdfUrl && e.charityCareDownloadCheck?.ok) add(e.domain, 'charityCare', e.charityCarePdfUrl, id, hub);
      if (e.uninsuredDiscountPdfUrl && e.uninsuredDiscountDownloadCheck?.ok) add(e.domain, 'uninsuredDiscount', e.uninsuredDiscountPdfUrl, id, hub);
    }
  }
  return [...jobs.values()];
}

async function download(url, dir, n) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/pdf,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error(`not a PDF (${res.headers.get('content-type')})`);
  const file = join(dir, `doc-${n}.pdf`);
  writeFileSync(file, buf);
  return file;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const files = args.filter((a) => !a.startsWith('--'));
  if (!files.length) {
    console.log('Usage: node scripts/ingest-research-batch.mjs <output-batch.json>... [--dry-run]');
    process.exit(2);
  }
  // Idempotent: skip hospitals whose document of that type is already stored.
  const status = new Map();
  for (const shard of ['east', 'central', 'west']) {
    for (const r of JSON.parse(readFileSync(`data/shards/${shard}.json`, 'utf8'))) status.set(r.id, r.policies);
  }
  const jobs = files
    .flatMap((f) => planJobs(JSON.parse(readFileSync(f, 'utf8'))))
    .map((j) => ({ ...j, ids: j.ids.filter((id) => status.get(id)?.[j.type]?.status !== 'found') }))
    .filter((j) => j.ids.length);
  const dir = mkdtempSync(join(tmpdir(), 'fap-research-'));
  const cache = new Map();
  const summary = { ingested: 0, hospitals: 0, rejected: 0, failed: 0 };
  try {
    for (const [n, job] of jobs.entries()) {
      const tag = `${job.type.padEnd(17)} ${job.domain} [${job.ids.join(',')}]`;
      try {
        if (!cache.has(job.url)) {
          await sleep(1000);
          cache.set(job.url, await download(job.url, dir, n).catch((err) => err));
        }
        const file = cache.get(job.url);
        if (file instanceof Error) throw file;
        const res = ingestSystemPdf({ domain: job.domain, ids: job.ids, filePath: file, sourceUrl: job.url, type: job.type, billingHubUrl: job.billingHubUrl, dryRun });
        if (res.updatedCount !== job.ids.length) console.warn(`  ! ${tag}: matched ${res.updatedCount}/${job.ids.length} hospitals`);
        summary.ingested++;
        summary.hospitals += job.type === 'fap' ? res.updatedCount : 0;
        console.log(`✓ ${tag} → ${res.localPath} (${res.lastUpdated ?? 'undated'})`);
      } catch (err) {
        const gate = /content validation gate/.test(err.message);
        summary[gate ? 'rejected' : 'failed']++;
        console.log(`✗ ${tag} ${gate ? 'REJECTED' : 'FAILED'}: ${err.message.slice(0, 200)}\n    ${job.url}`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${dryRun ? '[DRY RUN] ' : ''}${summary.ingested} document(s) ingested; FAP now found for ${summary.hospitals} hospital(s); ${summary.rejected} rejected by content gate; ${summary.failed} failed to download.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
