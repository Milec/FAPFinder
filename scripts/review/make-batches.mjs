#!/usr/bin/env node
// Stage 2 of the policy-review workflow: split the documents that still need a valid review into
// disjoint batches for reviewer agents (one batch = one agent task).
//
//   node scripts/review/make-batches.mjs [--max-docs 25] [--max-chars 600000] [--limit N]
//
// Writes reviews/batches/batch-NNN.txt (one docId per line). Documents used by the most hospitals
// come first, so early batches cover the most hospitals. Existing batch files are replaced.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDoc } from './validate-reviews.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REV = join(ROOT, 'reviews');

export function planBatches(docs, { maxDocs = 25, maxChars = 600000 } = {}) {
  const sorted = [...docs].sort((a, b) => b.hospital_ids.length - a.hospital_ids.length || a.docId.localeCompare(b.docId));
  const batches = [];
  let cur = [];
  let chars = 0;
  for (const d of sorted) {
    const c = Math.max(d.chars || 0, 2000);
    if (cur.length && (cur.length >= maxDocs || chars + c > maxChars)) {
      batches.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(d);
    chars += c;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
  const queue = JSON.parse(readFileSync(join(REV, 'queue.json'), 'utf8')).documents;
  const todo = queue.filter((d) => (d.status === 'ready' || d.status === 'no_text') && validateDoc(d.docId).status !== 'valid');
  let batches = planBatches(todo, { maxDocs: opt('--max-docs', 25), maxChars: opt('--max-chars', 600000) });
  if (args.includes('--limit')) batches = batches.slice(0, opt('--limit', batches.length));
  const dir = join(REV, 'batches');
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (/^batch-\d+\.txt$/.test(f)) rmSync(join(dir, f));
  mkdirSync(dir, { recursive: true });
  batches.forEach((b, i) => writeFileSync(join(dir, `batch-${String(i + 1).padStart(3, '0')}.txt`), b.map((d) => d.docId).join('\n') + '\n'));
  const hosp = new Set(batches.flat().flatMap((d) => d.hospital_ids));
  console.log(`${todo.length} documents need review → ${batches.length} batches (${hosp.size} hospitals covered)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
