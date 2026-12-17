#!/usr/bin/env node
// Ingest PDFs collected by `crawl-waf-headed.mjs --collect-dir` (parallel, shard-free runs).
// Each "collected" attempt in the log is ingested with ingestSystemPdf(), scoped to its hospital
// ids; hospitals whose FAP is already stored are skipped, so this is safe to re-run. Hospitals
// that receive a FAP are retagged fetchStrategy "waf_manual" -> "playwright" (reached by browser).
//
// Usage: node scripts/ingest-collected.mjs <log.json> <collect-dir> [--dry-run]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWriteShard } from './crawl-policies.mjs';
import { ingestSystemPdf } from './ingest-system-pdf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

function shardStatus() {
  const m = new Map();
  for (const s of SHARDS) for (const r of JSON.parse(readFileSync(join(ROOT, 'data', 'shards', `${s}.json`), 'utf8'))) m.set(r.id, r.policies);
  return m;
}

/** Retag hospitals reached by the headed browser: waf_manual + stored FAP -> playwright. */
export function retagBrowserReached(ids) {
  const want = new Set(ids);
  let n = 0;
  for (const s of SHARDS) {
    const p = join(ROOT, 'data', 'shards', `${s}.json`);
    const recs = JSON.parse(readFileSync(p, 'utf8'));
    let dirty = false;
    for (const r of recs) {
      if (want.has(r.id) && r.policies?.fetchStrategy === 'waf_manual' && r.policies.fap?.status === 'found') {
        r.policies.fetchStrategy = 'playwright';
        r.policies.accessNotes = null;
        dirty = true;
        n++;
      }
    }
    if (dirty) atomicWriteShard(p, recs);
  }
  return n;
}

function main() {
  const [logPath, dir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const dryRun = process.argv.includes('--dry-run');
  if (!logPath || !dir) {
    console.log('Usage: node scripts/ingest-collected.mjs <log.json> <collect-dir> [--dry-run]');
    process.exit(2);
  }
  const log = JSON.parse(readFileSync(logPath, 'utf8'));
  const status = shardStatus();
  const touched = [];
  let ok = 0;
  let failed = 0;
  for (const entry of log) {
    for (const a of entry.attempts || []) {
      if (a.outcome !== 'collected') continue;
      const ids = (a.ids || []).filter((id) => status.get(id)?.fap?.status !== 'found');
      if (!ids.length) continue;
      const file = join(dir, `${a.sha256}.pdf`);
      if (!existsSync(file)) {
        console.log(`✗ ${a.domain}: missing ${file}`);
        failed++;
        continue;
      }
      try {
        const r = ingestSystemPdf({ domain: a.domain || entry.domain, ids, filePath: file, sourceUrl: a.url, type: 'fap', billingHubUrl: a.billingHubUrl ?? null, dryRun });
        console.log(`✓ ${a.domain || entry.domain} [${r.updatedCount}] → ${r.localPath}`);
        ids.forEach((id) => status.set(id, { fap: { status: 'found' } }));
        touched.push(...ids);
        ok++;
      } catch (err) {
        console.log(`✗ ${a.domain || entry.domain}: ${err.message.slice(0, 160)}`);
        failed++;
      }
    }
  }
  const retagged = dryRun ? 0 : retagBrowserReached(touched);
  console.log(`\n${dryRun ? '[DRY RUN] ' : ''}${ok} document(s) ingested for ${touched.length} hospital(s); ${failed} failed; ${retagged} retagged waf_manual -> playwright.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
