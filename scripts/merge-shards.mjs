#!/usr/bin/env node
// Merge regional shards into data/hospitals.json + data/meta.json.
// Usage: node scripts/merge-shards.mjs [--input-dir data/shards] [--out-dir data]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareCanonical, computeStats, normalizeText } from '../assets/directory-logic.js';
import { formatErrors, validateRecords } from './validate-data.mjs';

export const SHARDS = ['east', 'central', 'west'];
export const SOURCES = ['CMS Hospital General Information', 'HIFLD Open Hospitals', 'Wikidata', 'CareCarta'];

const MINOR_WORDS = new Set(['of', 'and', 'at', 'for', 'in', 'on']);

/**
 * Normalize display text from mixed sources: collapse runs of whitespace and,
 * for names, lowercase Title-case connective words after the first word
 * ("Hospital Of The Valley" -> "Hospital of the Valley"). "The" is lowercased
 * only right after another connective, so place names like "The Woodlands"
 * keep their capital; all-caps tokens ("IN" for Indiana) are never touched.
 */
export function tidyText(value, { minorWords = false } = {}) {
  const words = String(value).trim().split(/\s+/);
  if (!minorWords) return words.join(' ');
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (!/^[A-Z][a-z]+$/.test(w)) continue;
    const lower = w.toLowerCase();
    if (MINOR_WORDS.has(lower) || (lower === 'the' && MINOR_WORDS.has(words[i - 1]))) words[i] = lower;
  }
  return words.join(' ');
}

const tidyRecord = (r) => ({ ...r, name: tidyText(r.name, { minorWords: true }), city: tidyText(r.city) });

/** Higher score wins a dedupe collision: CMS-backed first, then data completeness. */
export function recordScore(r) {
  let s = 0;
  if (r.cmsId) s += 100;
  if (r.hifldId) s += 10;
  if (r.website) s += 5;
  if (r.zip) s += 2;
  if (r.ownership !== 'unknown') s += 1;
  if (r.funding !== 'unknown') s += 1;
  return s;
}

/** Fill the winner's null fields from the loser; keep `source` and `policies` consistent. */
function combine(winner, loser) {
  const out = { ...winner };
  for (const f of ['website', 'zip', 'cmsId', 'hifldId']) if (out[f] == null && loser[f] != null) out[f] = loser[f];
  if (out.ownership === 'unknown' && loser.ownership !== 'unknown') out.ownership = loser.ownership;
  if (out.funding === 'unknown' && loser.funding !== 'unknown') out.funding = loser.funding;
  if ((!out.policies || out.policies.checkedAt == null) && loser.policies && loser.policies.checkedAt != null) {
    out.policies = loser.policies;
  } else if (!out.policies && loser.policies) {
    out.policies = loser.policies;
  }
  const suffix = [winner.source, loser.source].join('+');
  const base = out.cmsId && out.hifldId ? 'cms+hifld' : out.cmsId ? 'cms' : 'hifld';
  out.source = base + (suffix.includes('wikidata') ? '+wikidata' : '') + (suffix.includes('web') ? '+web' : '');
  return out;
}

function pick(a, b) {
  return recordScore(b) > recordScore(a) ? combine(b, a) : combine(a, b);
}

export const dedupeKey = (r) => `${normalizeText(r.name)}|${normalizeText(r.city)}|${r.state}`;

/**
 * Deduplicate: (1) by id; (2) by normalized name|city|state, unless both
 * records are distinct CMS facilities (different cmsIds), which are kept.
 */
export function dedupe(records) {
  const byId = new Map();
  let idCollisions = 0;
  for (const r of records) {
    if (byId.has(r.id)) {
      idCollisions++;
      byId.set(r.id, pick(byId.get(r.id), r));
    } else byId.set(r.id, r);
  }
  const byKey = new Map(); // key -> array of kept records
  let keyCollisions = 0;
  for (const r of byId.values()) {
    const key = dedupeKey(r);
    const bucket = byKey.get(key) || [];
    const i = bucket.findIndex((x) => !(x.cmsId && r.cmsId && x.cmsId !== r.cmsId));
    if (i === -1) bucket.push(r);
    else {
      keyCollisions++;
      bucket[i] = pick(bucket[i], r);
    }
    byKey.set(key, bucket);
  }
  return { records: [...byKey.values()].flat(), idCollisions, keyCollisions };
}

export function computePolicyCoverage(records) {
  let checked = 0;
  let withFap = 0;
  let withCharityCare = 0;
  let withUninsuredDiscount = 0;
  let missingAll = 0;
  let linkErrors = 0;
  const byFetchStrategy = { http: 0, playwright: 0, waf_manual: 0 };
  for (const r of records) {
    const p = r.policies;
    if (!p || p.checkedAt == null) continue;
    checked++;
    const strat = p.fetchStrategy || 'http';
    if (strat in byFetchStrategy) byFetchStrategy[strat]++;
    const hasFap = p.fap && p.fap.status !== 'not_found';
    const hasCharity = p.charityCare && p.charityCare.status !== 'not_found';
    const hasDiscount = p.uninsuredDiscount && p.uninsuredDiscount.status !== 'not_found';
    if (hasFap) withFap++;
    if (hasCharity) withCharityCare++;
    if (hasDiscount) withUninsuredDiscount++;
    if (!hasFap && !hasCharity && !hasDiscount) missingAll++;
    if (strat !== 'waf_manual') {
      for (const k of ['fap', 'charityCare', 'uninsuredDiscount']) {
        if (p[k] && typeof p[k].consecutiveFailures === 'number' && p[k].consecutiveFailures >= 2) {
          linkErrors++;
        }
      }
    }
  }
  return { checked, withFap, withCharityCare, withUninsuredDiscount, missingAll, linkErrors, byFetchStrategy };
}

export function buildMeta(records, generatedAt = new Date().toISOString()) {
  const s = computeStats(records);
  return {
    generatedAt,
    total: s.total,
    statesCovered: s.statesCovered,
    withWebsite: s.withWebsite,
    byOwnership: s.byOwnership,
    byFunding: s.byFunding,
    policyCoverage: computePolicyCoverage(records),
    sources: SOURCES,
  };
}

/** Full pipeline. Throws an Error with `.validationErrors` on invalid input. */
export function mergeShards({ inputDir = 'data/shards', outDir = 'data', log = console.log } = {}) {
  const all = [];
  const perShard = {};
  const errors = [];
  let found = 0;
  for (const name of SHARDS) {
    const file = join(inputDir, `${name}.json`);
    if (!existsSync(file)) {
      log(`! ${file} not found — skipping`);
      continue;
    }
    found++;
    let data;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      errors.push({ index: -1, id: null, message: `${name}.json: invalid JSON (${err.message})` });
      continue;
    }
    if (Array.isArray(data) && data.length === 0) {
      log(`! ${file} is empty`);
      perShard[name] = 0;
      continue;
    }
    // Duplicates inside a shard are tolerated here and resolved by dedupe().
    const res = validateRecords(data, { requireUniqueIds: false, label: `${name}.json` });
    errors.push(...res.errors);
    if (res.ok) {
      perShard[name] = data.length;
      all.push(...data);
    }
  }
  if (!found) errors.push({ index: -1, id: null, message: `no shard files found in ${inputDir}` });
  else if (!errors.length && !all.length) errors.push({ index: -1, id: null, message: 'all shards are empty' });
  if (errors.length) {
    const err = new Error(`Schema validation failed with ${errors.length} error(s)`);
    err.validationErrors = errors;
    throw err;
  }

  const { records, idCollisions, keyCollisions } = dedupe(all.map(tidyRecord));
  records.sort(compareCanonical);
  const final = validateRecords(records);
  if (!final.ok) {
    const err = new Error('Merged output failed validation');
    err.validationErrors = final.errors;
    throw err;
  }
  const meta = buildMeta(records);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'hospitals.json'), JSON.stringify(records));
  writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  return { records, meta, perShard, inputCount: all.length, idCollisions, keyCollisions };
}

function parseArgs(argv) {
  const opts = { inputDir: 'data/shards', outDir: 'data' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--input-dir') opts.inputDir = val();
    else if (flag === '--out-dir') opts.outDir = val();
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  if (opts.help) {
    console.log('Usage: node scripts/merge-shards.mjs [--input-dir data/shards] [--out-dir data]');
    return;
  }
  try {
    const r = mergeShards(opts);
    const { meta } = r;
    const pct = meta.total ? ((meta.withWebsite / meta.total) * 100).toFixed(1) : '0.0';
    console.log(`✓ Merged ${r.inputCount} input records → ${meta.total} hospitals`);
    console.log(`  shards: ${Object.entries(r.perShard).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    console.log(`  dedupe: ${r.idCollisions} id collision(s), ${r.keyCollisions} name|city|state collision(s)`);
    console.log(`  states/territories: ${meta.statesCovered}`);
    console.log(`  ownership: ${Object.entries(meta.byOwnership).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    console.log(`  funding: ${Object.entries(meta.byFunding).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    console.log(`  website coverage: ${meta.withWebsite}/${meta.total} (${pct}%)`);
    const pc = meta.policyCoverage;
    const bfs = pc.byFetchStrategy;
    console.log(`  policy coverage: checked=${pc.checked}, withFap=${pc.withFap}, withCharityCare=${pc.withCharityCare}, withUninsuredDiscount=${pc.withUninsuredDiscount}, missingAll=${pc.missingAll}, linkErrors=${pc.linkErrors}`);
    console.log(`  fetch strategy: http=${bfs.http}, playwright=${bfs.playwright}, waf_manual=${bfs.waf_manual}`);
    console.log(`  wrote ${join(opts.outDir, 'hospitals.json')} and ${join(opts.outDir, 'meta.json')}`);
  } catch (err) {
    console.error(`✗ ${err.message}`);
    if (err.validationErrors) console.error(formatErrors(err.validationErrors));
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
