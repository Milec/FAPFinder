#!/usr/bin/env node
// Enrich INCOMPLETE records in data/shards/west.json (missing website, or ownership/funding === "unknown").
// Usage: timeout 240 node scripts/enrich/enrich-west.mjs
// Node 24, zero external deps. Only fills missing/"unknown" fields; never overwrites a known value
// except through PATCHES (manually verified, each with an evidence URL). Never adds/removes records.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRecords, formatErrors } from '../validate-data.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SHARD = resolve(ROOT, 'data/shards/west.json');
const CARECARTA_CSV = 'https://raw.githubusercontent.com/carecarta/carecarta-mrf-catalog/main/data/facilities.csv';
const PROPUBLICA = 'https://projects.propublica.org/nonprofits/api/v2/search.json';
const UA = 'FAPFinder-enrich/1.0 (+https://github.com/Milec/FAPFinder)';
const FETCH_TIMEOUT = 5000;
const CONCURRENCY = 15;
const STATE_NAMES = {
  AK: 'alaska', AS: 'american samoa', AZ: 'arizona', CA: 'california', CO: 'colorado', GU: 'guam', HI: 'hawaii',
  ID: 'idaho', MP: 'northern mariana islands', MT: 'montana', NM: 'new mexico', NV: 'nevada', OK: 'oklahoma',
  OR: 'oregon', PW: 'palau', TX: 'texas', UT: 'utah', WA: 'washington', WY: 'wyoming',
};
// Known for-profit operators (ownership "community", funding "profit" per SCHEMA.md CMS "Proprietary" mapping).
const FOR_PROFIT_OPERATORS = [
  'HCA Healthcare', 'HCA', 'Tenet Healthcare', 'Tenet', 'Universal Health Services', 'UHS', 'Acadia Healthcare', 'Acadia',
  'Encompass Health', 'Encompass', 'Select Medical', 'Select Specialty', 'Kindred', 'ScionHealth', 'Vibra',
  'PAM Health', 'Ernest Health', 'LifePoint', 'Prime Healthcare', 'Oceans Healthcare', 'Cornerstone Healthcare',
  'Springstone', 'Summit BHC',
];
const OPERATOR_RE = new RegExp(
  `\\b(?:part of|member of|subsidiary of|owned by|operated by|managed by|affiliated with|affiliate of|facility of|a|an)\\s+(?:the\\s+)?(?:${FOR_PROFIT_OPERATORS.map((o) => o.replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'i',
);
const NONPROFIT_RE = /\b501\s*\(\s*c\s*\)\s*\(?\s*3\s*\)?|\b(?:is|are) (?:a |an )?(?:private )?(?:not[- ]for[- ]profit|non[- ]?profit)\s+(?:health|hospital|medical|organization|corporation|healthcare|system)\b/i;
const PUBLIC_RE = /\bowned and operated by (?:the )?[\w\s,.'-]{0,50}?(?:tribe|tribal|county|hospital district|health care district|healthcare district|hospital authority)\b/i;

// ---------------------------------------------------------------------------
// Manually verified updates (WebSearch pass). Each has an evidence URL; `website`/`ownership`/`funding`
// are applied only where the record's field is missing/"unknown" (or website missing). Source gets +web.
// ---------------------------------------------------------------------------
const PATCHES = {};

// ---------------------------------------------------------------------------
const norm = (s) => String(s ?? '').toLowerCase().replace(/&/g, ' and ').replace(/\bst\.?\b/g, 'saint')
  .replace(/\bmt\.?\b/g, 'mount').replace(/[^a-z0-9]+/g, ' ').replace(/\bthe\b/g, ' ').trim().replace(/\s+/g, ' ');

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', i = 0, quoted = false;
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { quoted = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, j) => [h, r[j] ?? ''])));
}

export function cleanUrl(value) {
  let s = String(value ?? '').trim();
  if (!s || /\s/.test(s) || /^(not available|n\/?a|none|null|unknown|-+)$/i.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return ['http:', 'https:'].includes(u.protocol) && u.hostname.includes('.') ? s : null;
  } catch { return null; }
}

const addWeb = (r) => { if (!r.source.endsWith('+web')) r.source += '+web'; };
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };

/** Ownership/funding from the website's domain alone (federal .mil/VA/IHS; state .gov health agencies). */
export function classifyDomain(url, state) {
  const host = hostOf(url);
  if (/(^|\.)(mil|va\.gov|ihs\.gov|health\.mil|tricare\.mil)$/.test(host)) return { ownership: 'federal', funding: 'non-profit' };
  const abbr = state.toLowerCase();
  const slug = STATE_NAMES[state]?.replace(/\s+/g, '');
  const stateGov = host.endsWith('.gov') && (host.endsWith(`.${abbr}.gov`) || (slug && host.includes(`${slug}.gov`)) || host.endsWith(`.state.${abbr}.us`));
  if (stateGov || host.endsWith(`.state.${abbr}.us`)) return { ownership: 'state', funding: 'non-profit' };
  return null;
}

/** Classify from homepage text. Only explicit wording counts; conflicting signals yield null. */
export function classifyText(text) {
  const hasOperator = OPERATOR_RE.test(text);
  const hasNonprofit = NONPROFIT_RE.test(text);
  if (hasOperator && !hasNonprofit) return { ownership: 'community', funding: 'profit' };
  if (hasNonprofit && !hasOperator) return { ownership: 'community', funding: 'non-profit' };
  if (PUBLIC_RE.test(text) && !hasOperator && !hasNonprofit) return { ownership: 'community', funding: 'non-profit' };
  return null;
}

async function fetchHomepage(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8' },
  });
  const raw = (await res.text()).slice(0, 400_000);
  return raw
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ');
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try { await fn(item); } catch { /* counted by caller via unchanged field */ }
    }
  }));
}

/** ProPublica: an exact normalized name+city+state match that is unique and is a 501(c)(3) (subsection_code 3). */
async function propublicaMatch(r) {
  const url = `${PROPUBLICA}?${new URLSearchParams({ q: r.name, 'state[id]': r.state })}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_TIMEOUT) });
  if (!res.ok) return null;
  const data = await res.json();
  const hits = (data.organizations ?? []).filter((o) => norm(o.name) === norm(r.name) && norm(o.city) === norm(r.city) && o.state === r.state);
  // ProPublica search results expose the IRS subsection as `subseccd` (3 = 501(c)(3)).
  return hits.length === 1 && Number(hits[0].subseccd) === 3 ? hits[0] : null;
}

const isIncomplete = (r) => !r.website || r.ownership === 'unknown' || r.funding === 'unknown';
const stats = (rows) => {
  const c = (f, v) => rows.filter((r) => r[f] === v).length;
  return { web: rows.length - c('website', null), own: c('ownership', 'unknown'), fund: c('funding', 'unknown'), total: rows.length };
};
const fmt = (s) => `web-missing=${s.total - s.web} ownership-unknown=${s.own} funding-unknown=${s.fund}`;

async function main() {
  const original = JSON.parse(await readFile(SHARD, 'utf8'));
  const data = structuredClone(original);
  const before = stats(data);
  const log = { carecarta: 0, domain: 0, homepage: 0, propublica: 0, patches: 0 };
  const fill = (r, patch, label) => {
    let changed = false;
    if (patch.ownership && r.ownership === 'unknown') { r.ownership = patch.ownership; changed = true; }
    if (patch.funding && r.funding === 'unknown') { r.funding = patch.funding; changed = true; }
    if (changed) { addWeb(r); log[label]++; }
  };

  // 1. CareCarta catalog: website by exact CCN + state, else unique normalized name + city + state.
  const ccRows = parseCsv(await (await fetch(CARECARTA_CSV, { signal: AbortSignal.timeout(60_000) })).text());
  const byCcn = new Map(), byKey = new Map();
  for (const row of ccRows) {
    const url = cleanUrl(row.hospital_website);
    if (!url) continue;
    const addTo = (m, k) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(url); };
    if (row.ccn) addTo(byCcn, `${row.ccn}|${row.state}`);
    addTo(byKey, `${norm(row.hospital_name)}|${norm(row.city)}|${row.state}`);
  }
  const missingWeb = data.filter((r) => !r.website);
  for (const r of missingWeb) {
    const byId = r.cmsId ? byCcn.get(`${r.cmsId}|${r.state}`) : null;
    const byName = byKey.get(`${norm(r.name)}|${norm(r.city)}|${r.state}`);
    const set = byId?.size === 1 ? byId : byName?.size === 1 ? byName : null;
    if (set) { r.website = [...set][0]; addWeb(r); log.carecarta++; }
  }

  // 2. Ownership/funding: domain rules, then homepage explicit-wording check (concurrency 15, 5s timeout).
  const needs = data.filter((r) => r.website && (r.ownership === 'unknown' || r.funding === 'unknown'));
  const pending = [];
  for (const r of needs) {
    const d = classifyDomain(r.website, r.state);
    if (d) fill(r, d, 'domain'); else pending.push(r);
  }
  await pool(pending, CONCURRENCY, async (r) => {
    const cls = classifyText(await fetchHomepage(r.website));
    if (cls) fill(r, cls, 'homepage');
  });

  // 3. ProPublica: remaining unknown ownership/funding with a unique 501(c)(3) name+city+state match.
  const stillUnknown = data.filter((r) => r.ownership === 'unknown' || r.funding === 'unknown');
  await pool(stillUnknown, 5, async (r) => {
    if (await propublicaMatch(r)) fill(r, { ownership: 'community', funding: 'non-profit' }, 'propublica');
  });

  // 4. Manually verified patches (WebSearch, each with evidence URL).
  for (const [id, p] of Object.entries(PATCHES)) {
    const r = data.find((x) => x.id === id);
    if (!r) throw new Error(`PATCHES id not found: ${id}`);
    if (p.website && !r.website) { r.website = cleanUrl(p.website); addWeb(r); }
    if (p.ownership && r.ownership === 'unknown') r.ownership = p.ownership;
    if (p.funding && r.funding === 'unknown') r.funding = p.funding;
    if (p.website || p.ownership || p.funding) { addWeb(r); log.patches++; }
  }

  // Validate, then write (record order is kept exactly as in the input shard).
  const { ok, errors } = validateRecords(data, { requireUniqueIds: false, label: 'west' });
  if (!ok) throw new Error(`validation failed:\n${formatErrors(errors)}`);
  const after = stats(data);
  if (after.total !== before.total) throw new Error('record count changed');
  await writeFile(SHARD, JSON.stringify(data, null, 2) + '\n');

  const remaining = data.filter(isIncomplete);
  console.log(`before: ${fmt(before)}`);
  console.log(`after:  ${fmt(after)}`);
  console.log(`applied: ${JSON.stringify(log)}`);
  console.log(`still incomplete (${remaining.length}): id | name | city | state | type | own | fund | web`);
  for (const r of remaining) console.log(`${r.id} | ${r.name} | ${r.city} | ${r.state} | ${r.type} | ${r.ownership} | ${r.funding} | ${r.website ?? '-'}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(`✗ ${err.message}`); process.exit(1); });
}
