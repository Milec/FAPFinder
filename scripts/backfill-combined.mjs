#!/usr/bin/env node
// Re-derive "combined_in_fap" for charity care / uninsured discount from every stored FAP PDF.
//
// Many FAPs cover free care and uninsured discounts in the same document. That is detected from the
// FAP's text at ingest time, so records ingested before a reader or pattern improvement can still say
// not_found. This pass reads each stored FAP once (shared system PDFs are read once) and upgrades
// not_found -> combined_in_fap where the full document covers it. It never downgrades anything and
// never touches entries with their own document (found / html_only / pls_only).
//
// Usage: node scripts/backfill-combined.mjs [--dry-run]   then: npm run merge && npm run validate
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWriteShard, combinedFlagsForPdf, emptyEntry } from './crawl-policies.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

/** Mutates records in place; returns { charity, discount } upgrade counts. */
export function backfillCombined(records, { rootDir = ROOT, flagsFor = null } = {}) {
  const cache = new Map();
  const getFlags =
    flagsFor ||
    ((localPath) => {
      if (!cache.has(localPath)) {
        const p = join(rootDir, localPath);
        cache.set(localPath, existsSync(p) ? combinedFlagsForPdf(readFileSync(p)) : { charity: false, discount: false });
      }
      return cache.get(localPath);
    });
  const counts = { charity: 0, discount: 0 };
  for (const r of records) {
    const p = r.policies;
    if (p?.fap?.status !== 'found' || !p.fap.localPath) continue;
    const needCharity = p.charityCare?.status === 'not_found';
    const needDiscount = p.uninsuredDiscount?.status === 'not_found';
    if (!needCharity && !needDiscount) continue;
    const flags = getFlags(p.fap.localPath);
    if (needCharity && flags.charity) {
      p.charityCare = emptyEntry({ status: 'combined_in_fap', archive: p.charityCare.archive || [] });
      counts.charity++;
    }
    if (needDiscount && flags.discount) {
      p.uninsuredDiscount = emptyEntry({ status: 'combined_in_fap', archive: p.uninsuredDiscount.archive || [] });
      counts.discount++;
    }
  }
  return counts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dryRun = process.argv.includes('--dry-run');
  const total = { charity: 0, discount: 0 };
  for (const s of SHARDS) {
    const path = join(ROOT, 'data', 'shards', `${s}.json`);
    const records = JSON.parse(readFileSync(path, 'utf8'));
    const c = backfillCombined(records);
    console.log(`[${s}] charityCare +${c.charity}, uninsuredDiscount +${c.discount} -> combined_in_fap`);
    total.charity += c.charity;
    total.discount += c.discount;
    if (!dryRun && (c.charity || c.discount)) atomicWriteShard(path, records);
  }
  console.log(`Total: charityCare +${total.charity}, uninsuredDiscount +${total.discount}${dryRun ? ' (dry run)' : ''}`);
}
