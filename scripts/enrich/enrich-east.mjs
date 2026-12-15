#!/usr/bin/env node
// Enrich INCOMPLETE records (missing website, or ownership/funding === "unknown") in data/shards/east.json.
// Zero external deps; Node 24. Usage: timeout 240 node scripts/enrich/enrich-east.mjs
//
// Pipeline (each step only fills empty/"unknown" values; existing verified values are never overwritten
// unless a WEB_PATCHES entry sets force: true):
//   0. WEB_PATCHES     reviewed values from direct web research (each carries its evidence URL)
//   1. CareCarta       CMS catalog CSV: ccn === cmsId && state, else unique normalized name+city+state -> website
//   2. Homepage        federal/state host rules + homepage text (501(c)(3)/not-for-profit vs. known for-profit operators)
//   3. ProPublica      IRS 501(c)(3) unambiguous name+city+state match -> community / non-profit
//   4. Wikidata        official website (P856) for entities whose label + description match name + city + state
// Source tags: +web when a web source filled a field, +wikidata when Wikidata did.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SHARD = resolve('data/shards/east.json');
const CC_URL = 'https://raw.githubusercontent.com/carecarta/carecarta-mrf-catalog/main/data/facilities.csv';
const HOME_TIMEOUT_MS = 5000;
const UA = 'Mozilla/5.0 (compatible; FAPFinder-enrich/1.0; +https://github.com)';

// --- Reviewed web-research patches. Keyed by record id. Fields: website, ownership, funding, src (evidence URL), force.
const WEB_PATCHES = {};

// --- Helpers -----------------------------------------------------------------
const isIncomplete = (r) => !r.website || r.ownership === 'unknown' || r.funding === 'unknown';
const unknownish = (v) => v === undefined || v === null || v === '' || v === 'unknown';

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\r') { /* ignore */ }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const normName = (s) => String(s ?? '').toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ')
  .replace(/^THE /, '').replace(/ (INC|LLC|CORP|CO|PC|LTD)$/, '').trim();
const normCity = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

export function cleanUrl(u) {
  if (typeof u !== 'string') return null;
  let s = u.trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const x = new URL(s);
    if ((x.protocol === 'http:' || x.protocol === 'https:') && x.hostname.includes('.')) return x.href;
  } catch { /* invalid */ }
  return null;
}

function tagSource(src, tags) {
  const m = /^(cms\+hifld|cms|hifld)(\+wikidata)?(\+web)?$/.exec(src);
  const base = m ? m[1] : String(src).split('+')[0];
  const wd = (m && !!m[2]) || tags.has('wikidata');
  const web = (m && !!m[3]) || tags.has('web');
  return base + (wd ? '+wikidata' : '') + (web ? '+web' : '');
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); }
  }));
}

async function getJson(url, ms = 10000) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) return null;
  return res.json();
}

const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia',
  WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico', VI: 'U.S. Virgin Islands', GU: 'Guam',
};

// Host classification (schema: federal/non-profit, state/non-profit).
const FED_HOST = /(^|\.)(va\.gov|ihs\.gov|health\.mil|tricare\.mil|mil)$/;
const STATE_HOST = /\.(state\.[a-z]{2}\.us|[a-z]{2}\.gov)$/;

// Known for-profit operators, only when the homepage claims the affiliation (not a passing partner mention).
const OPS = 'HCA(?: Healthcare)?|Tenet(?: Healthcare)?|Universal Health Services|UHS|Acadia(?: Healthcare)?|Encompass Health|Select Medical|Select Specialty Hospitals?|Kindred(?: Hospitals?| Healthcare)?|ScionHealth|Vibra(?: Healthcare| Hospitals?)?|PAM Health|Ernest Health|LifePoint(?: Health)?|Prime Healthcare|Oceans Healthcare|Cornerstone (?:Healthcare|Hospitals?)|Springstone|Summit BHC|Summit Behavioral Healthcare';
const PROFIT_RE = new RegExp(
  `(?:(?:©|copyright)[^.]{0,80}|\\b(?:part of|member of|subsidiary of|affiliate of|owned by|operated by|managed by|facility of)\\s+(?:the\\s+)?|\\b(?:an?|the)\\s+)(?:${OPS})\\b`,
  'i',
);
const NONPROFIT_RE = /501\s*\(\s*c\s*\)\s*\(?\s*3\s*\)?|\b(?:a|an|as a|is a|is an|proudly a)\s+(?:not[\s-]for[\s-]profit|non[\s-]?profit)\b|\bnon[\s-]?profit (?:health|hospital|medical|organization|corporation|system)\b|\bnot[\s-]for[\s-]profit (?:health|hospital|medical|organization|corporation|system)\b|\btribal (?:health|hospital|facility)\b|\b(?:hospital|healthcare|health care) district\b/i;

function classifyHost(host) {
  if (FED_HOST.test(host)) return { own: 'federal', fund: 'non-profit', why: 'federal host' };
  if (STATE_HOST.test(host)) return { own: 'state', fund: 'non-profit', why: 'state .gov host' };
  return null;
}

async function fetchHome(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(HOME_TIMEOUT_MS) });
  if (!res.ok) return null;
  const html = (await res.text()).slice(0, 400000);
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

// --- Steps -------------------------------------------------------------------
function applyFill(r, fields, tags, stepTag) {
  let changed = false;
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null) continue;
    if (k === 'force') continue;
    if (k === 'ownership' || k === 'funding') {
      if (unknownish(r[k]) || fields.force) { if (r[k] !== v) { r[k] = v; changed = true; } }
    } else if (k === 'website') {
      if (!r.website || fields.force) { if (r.website !== v) { r.website = v; changed = true; } }
    }
  }
  if (changed) { tags.add(stepTag); }
  return changed;
}

async function careCarta(records, tags, stats) {
  const res = await fetch(CC_URL, { signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error(`CareCarta HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const head = rows[0];
  const ix = Object.fromEntries(head.map((h, i) => [h, i]));
  const byCcn = new Map();
  const byName = new Map();
  const add = (map, key, url) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(url);
  };
  for (const row of rows.slice(1)) {
    const g = (k) => (row[ix[k]] ?? '').trim();
    const url = cleanUrl(g('hospital_website'));
    if (!url) continue;
    const st = g('state').toUpperCase();
    add(byCcn, `${g('ccn')}|${st}`, url);
    add(byName, `${normName(g('hospital_name'))}|${normCity(g('city'))}|${st}`, url);
  }
  const pick = (set) => (set && set.size === 1 ? [...set][0] : null);
  for (const r of records) {
    if (r.website) continue;
    const ccn = r.cmsId ?? '';
    let url = pick(byCcn.get(`${ccn}|${r.state}`));
    if (!url && /^\d{1,5}$/.test(ccn)) url = pick(byCcn.get(`${ccn.padStart(6, '0')}|${r.state}`));
    if (!url) url = pick(byName.get(`${normName(r.name)}|${normCity(r.city)}|${r.state}`));
    if (url && applyFill(r, { website: url }, tags.get(r.id), 'web')) stats.carecarta++;
  }
}

async function homepageStep(records, tags, stats) {
  const targets = records.filter((r) => r.website && (r.ownership === 'unknown' || r.funding === 'unknown'));
  await pool(targets, 15, async (r) => {
    const host = new URL(r.website).hostname.toLowerCase();
    let verdict = classifyHost(host);
    if (!verdict) {
      let text = null;
      try { text = await fetchHome(r.website); } catch { text = null; }
      if (text) {
        if (PROFIT_RE.test(text)) verdict = { own: 'community', fund: 'profit', why: 'for-profit operator on homepage' };
        else if (NONPROFIT_RE.test(text)) verdict = { own: 'community', fund: 'non-profit', why: 'nonprofit status on homepage' };
      }
    }
    if (!verdict) return;
    // Never turn a government-owned record into a profit one.
    if (verdict.fund === 'profit' && r.ownership !== 'unknown' && r.ownership !== 'community') return;
    const fields = {};
    if (r.ownership === 'unknown') fields.ownership = verdict.own;
    const ownAfter = fields.ownership ?? r.ownership;
    if (r.funding === 'unknown' && !(verdict.fund === 'profit' && ownAfter !== 'community')) fields.funding = verdict.fund;
    if (applyFill(r, fields, tags.get(r.id), 'web')) stats.homepage++;
  });
}

async function proPublicaStep(records, tags, stats) {
  const targets = records.filter((r) => r.ownership === 'unknown');
  await pool(targets, 5, async (r) => {
    const u = new URL('https://projects.propublica.org/nonprofits/api/v2/search.json');
    u.searchParams.set('q', r.name);
    u.searchParams.set('state[id]', r.state);
    let data = null;
    try { data = await getJson(u.href); } catch { data = null; }
    const orgs = (data?.organizations ?? []).filter((o) => (o.subseccd ?? o.subsection_code) === 3 || String(o.subseccd ?? o.subsection_code) === '3');
    const hits = orgs.filter((o) => normName(o.name) === normName(r.name) && normCity(o.city) === normCity(r.city) && o.state === r.state);
    if (hits.length !== 1) return;
    if (applyFill(r, { ownership: 'community', funding: 'non-profit' }, tags.get(r.id), 'web')) stats.propublica++;
  });
}

async function wikidataStep(records, tags, stats) {
  // Sequential with a pause: the Wikimedia API rate-limits bursts.
  const targets = records.filter((r) => !r.website);
  for (const r of targets) {
    await new Promise((res) => setTimeout(res, 1500));
    try {
      const s = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(r.name)}&language=en&format=json&limit=6&type=item`);
      const ids = (s?.search ?? []).map((x) => x.id);
      if (!ids.length) return;
      const e = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=claims|descriptions|labels&languages=en&format=json`);
      for (const id of ids) {
        const ent = e?.entities?.[id];
        const desc = ent?.descriptions?.en?.value ?? '';
        const label = ent?.labels?.en?.value ?? '';
        if (!/hospital|medical center|health system/i.test(desc)) continue;
        if (!desc.toLowerCase().includes(r.city.toLowerCase())) continue;
        if (!desc.includes(STATE_NAMES[r.state] ?? '\u0000')) continue;
        if (normName(label) !== normName(r.name)) continue;
        const url = cleanUrl(ent?.claims?.P856?.[0]?.mainsnak?.datavalue?.value);
        if (url && applyFill(r, { website: url }, tags.get(r.id), 'wikidata')) { stats.wikidata++; break; }
      }
    } catch { /* network/parse failure: leave unchanged */ }
  }
}

// --- Main --------------------------------------------------------------------
const counts = (rs) => ({
  records: rs.length,
  missingWebsite: rs.filter((r) => !r.website).length,
  unknownOwnership: rs.filter((r) => r.ownership === 'unknown').length,
  unknownFunding: rs.filter((r) => r.funding === 'unknown').length,
  incomplete: rs.filter(isIncomplete).length,
});

function sortRecords(rs) {
  const key = (r) => `${r.state}\u0000${r.city.toLowerCase()}\u0000${r.name.toLowerCase()}`;
  return rs.slice().sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

async function main() {
  const shard = JSON.parse(readFileSync(SHARD, 'utf8'));
  const before = counts(shard);
  const tags = new Map(shard.map((r) => [r.id, new Set()]));
  const stats = { patches: 0, carecarta: 0, homepage: 0, propublica: 0, wikidata: 0 };

  // 0. Reviewed patches (fill-only unless force: true).
  for (const r of shard) {
    const p = WEB_PATCHES[r.id];
    if (p && applyFill(r, p, tags.get(r.id), 'web')) stats.patches++;
  }

  const incomplete = () => shard.filter(isIncomplete);
  const errors = [];
  for (const [name, fn] of [
    ['carecarta', () => careCarta(incomplete(), tags, stats)],
    ['homepage', () => homepageStep(shard, tags, stats)],
    ['propublica', () => proPublicaStep(shard, tags, stats)],
    ['wikidata', () => wikidataStep(shard, tags, stats)],
  ]) {
    try { await fn(); } catch (err) { errors.push(`${name}: ${err.message}`); }
  }

  for (const r of shard) {
    const t = tags.get(r.id);
    if (t.size) r.source = tagSource(r.source, t);
  }
  const out = sortRecords(shard);
  writeFileSync(SHARD, `${JSON.stringify(out, null, 2)}\n`);

  const after = counts(out);
  console.log(`steps: patches=${stats.patches} carecarta=${stats.carecarta} homepage=${stats.homepage} propublica=${stats.propublica} wikidata=${stats.wikidata}`);
  if (errors.length) console.log(`step errors: ${errors.join('; ')}`);
  console.log(`before: missingWebsite=${before.missingWebsite} unknownOwnership=${before.unknownOwnership} unknownFunding=${before.unknownFunding} incomplete=${before.incomplete}`);
  console.log(`after:  missingWebsite=${after.missingWebsite} unknownOwnership=${after.unknownOwnership} unknownFunding=${after.unknownFunding} incomplete=${after.incomplete}`);
  const left = out.filter(isIncomplete);
  for (const r of left) {
    console.log([r.id, r.name, r.city, r.state, r.type, r.ownership, r.funding, r.website ?? '-'].join(' | '));
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
