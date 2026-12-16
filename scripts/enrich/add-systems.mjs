#!/usr/bin/env node
// Add a health-system affiliation to every shard record from CMS PECOS data, joined on CCN (`cmsId`).
//
// Sources (data.cms.gov, public, monthly):
//   - Hospital Enrollments : CCN -> ENROLLMENT ID, enrolling organization (ASSOCIATE ID + legal name)
//   - Hospital All Owners  : ENROLLMENT ID -> organizational owners (ASSOCIATE ID - OWNER + legal name, role)
//
// For each hospital the candidate parents are its enrolling organization plus every organizational owner
// holding a 5%+ direct (role 34) or indirect (role 35) ownership interest — but only owners holding the
// LARGEST reported ownership percentage within their role (so a 5% minority investor never outranks the
// 47.5%/100% owners). Among those, the candidate that controls the most directory CCNs is the top-level parent. It becomes the hospital's system only when it controls 2+
// CCNs; otherwise the hospital is independent (`system: null`).
//
// Writes `system` (display name) and `systemId` (CMS PECOS associate ID of the parent) to
// data/shards/{east,central,west}.json. Run `npm run merge` afterwards.
//
// Usage: timeout 600 node scripts/enrich/add-systems.mjs [--enrollments file.csv] [--owners file.csv] [--dry-run]
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SHARDS = ['east', 'central', 'west'];
const CATALOG_URL = 'https://data.cms.gov/data.json';
const UA = 'FAPFinder-enrich/1.0 (+https://github.com/Milec/FAPFinder)';
export const OWNERSHIP_ROLES = new Set(['34', '35']); // 5%+ direct / indirect ownership interest

/**
 * Brand names for parents whose CMS legal name differs from the name patients know.
 * Keyed by normalized legal name (see normLegalName). Everything else is title-cased from CMS.
 */
export const SYSTEM_ALIASES = {
  'COLUMBIA HCA': 'HCA Healthcare',
  'HCA HEALTHCARE': 'HCA Healthcare',
  'IHC HEALTH SERVICES': 'Intermountain Health',
  'SPECTRUM HEALTH': 'Corewell Health',
  'SISTERS OF MERCY HEALTH SYSTEM': 'Mercy',
  'PEACE HEALTH CORPORATE CARRIER': 'PeaceHealth',
  'MEDLANTIC HELIX PARENT': 'MedStar Health',
  'EGI AM HOLDINGS': 'Ardent Health',
  'NORTHWELL': 'Northwell Health',
  'OCHSNER CLINIC FOUNDATION': 'Ochsner Health',
  'WEST VIRGINIA UNITED HEALTH SYSTEM': 'WVU Medicine',
  'ADVENTIST HEALTH SYSTEM SUNBELT HEALTHCARE CORPORATION': 'AdventHealth',
  'TEXAS HEALTH RESOURCES': 'Texas Health Resources',
  'BAPTIST MEMORIAL HEALTH CARE CORPORATION': 'Baptist Memorial Health Care',
  'KAISER FOUNDATION HOSPITALS': 'Kaiser Permanente',
  'UNIVERSITY OF PITTSBURGH MEDICAL CENTER': 'UPMC',
  // Legal / PECOS names that don't match the brand of the hospitals they own (reviewed against member hospitals)
  'JEFFERSON ORAL AND MAXILLOFACIAL SURGERY': 'Jefferson Health',
  'WELLSTAR COBB GYNECOLOGISTS': 'Wellstar Health System',
  'CAROLINAS MEDICAL CENTER UNIVERSITY': 'Atrium Health',
  'ORLANDO REGIONAL MEDICAL CENTER': 'Orlando Health',
  'COMMUNITY HEALTH CARE CENTER': 'Aspirus Health',
  'TRINITY HEALTH MICHIGAN': 'Trinity Health',
  'COMMONSPIRIT HEALTH': 'CommonSpirit Health',
  'SANFORD': 'Sanford Health',
  'PROVIDENCE HEALTH SYSTEM WASHINGTON': 'Providence',
  'PROVIEDENCE HEALTH SYSTEMS': 'Providence',
  'HMH HOSPITALS CORPORATION': 'Hackensack Meridian Health',
  'RECTOR AND VISITORS OF THE UNIV': 'UVA Health',
  'TRUSTEES OF THE UNIVERSITY OF PENNSYLVANIA': 'Penn Medicine',
  'GRANT RIVERSIDE': 'OhioHealth',
  'FLETCHER ALLEN PARTNERS': 'University of Vermont Health Network',
  'RAPID CITY REGIONAL HOSPITAL': 'Monument Health',
  'CITRUS VALLEY HEALTH PARTNERS': 'Emanate Health',
  'SISTERS OF FRANCIS HEALTH SERVICES': 'Franciscan Health',
  'HOSPITAL SISTERS SERVICES': 'HSHS',
  'NORTH BROWARD HOSPITAL DISTRICT': 'Broward Health',
  'UCHEALTH PARTNERS': 'UCHealth',
  'HONORHEALTH': 'HonorHealth',
  'MCLAREN HEALTH CARE CORPORATION': 'McLaren Health Care',
  'MULTICARE HEALTH SYSTEMS': 'MultiCare Health System',
  'MAINEHEALTH SERVICES': 'MaineHealth',
  'ST LUKES HEALTH NETWORK': "St. Luke's University Health Network",
  'NEW YORK CITY HEALTH AND HOSPITALS CORPORATION': 'NYC Health + Hospitals',
  'ADVOCATE AURORA HEALTH': 'Advocate Health',
  'PENNSYLVANIA STATE UNIV': 'Penn State Health',
  'UM HEALTH': 'University of Michigan Health',
  'RIVERSIDE INTEGRATED SERVICES': 'Riverside Health',
  'CHRISTIANA CARE HEALTH SERVICES': 'ChristianaCare',
  'HENRY FORD HEALTH SYSTEM': 'Henry Ford Health',
  'UNIVERSITY OF CHICAGO HOSPITALS': 'UChicago Medicine',
  'CATHOLIC HEALTHCARE WEST II': 'CommonSpirit Health',
  'PROVIDENCE HEALTH SYSTEM SOUTHERN CALIFORNIA': 'Providence',
  'DLP HEALTHCARE': 'Lifepoint Health',
  'LHP OPERATIONS': 'Ardent Health',
  'METHODIST HOSPITAL OF DALLAS': 'Methodist Health System',
};

/** RFC 4180 CSV -> array of objects keyed by header. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const header = (rows.shift() || []).map((h) => h.replace(/^﻿/, '').trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/** Uppercase, strip punctuation and trailing corporate suffixes ("Banner Health`" -> "BANNER HEALTH"). */
export function normLegalName(name) {
  let s = String(name ?? '').toUpperCase().replace(/['`’]/g, '').replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').trim();
  s = s.replace(/^THE /, '');
  for (let prev = ''; prev !== s; ) {
    prev = s;
    s = s.replace(/ (INC|INCORPORATED|LLC|L L C|CORP|CO|LTD|LP|PC|PLLC)$/, '').trim();
  }
  return s;
}

const SMALL_WORDS = new Set(['of', 'and', 'the', 'for', 'at', 'in', 'on', 'de', 'la']);
const KEEP_UPPER = new Set(['HCA', 'UPMC', 'CHS', 'SSM', 'UNC', 'UAB', 'UVA', 'UCSF', 'UCLA', 'OSF', 'HSHS', 'CHI', 'II', 'III', 'IV', 'USA', 'NYU', 'LLC', 'WVU', 'MUSC', 'ECU', 'UMMC', 'UT', 'UC', 'BJC', 'AHMC']);

/** Display name: alias when known, else title-cased normalized legal name. */
export function systemDisplayName(legalName) {
  const norm = normLegalName(legalName);
  if (SYSTEM_ALIASES[norm]) return SYSTEM_ALIASES[norm];
  return norm
    .split(' ')
    .map((w, i) => {
      if (KEEP_UPPER.has(w)) return w;
      const lw = w.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(lw)) return lw;
      return lw.charAt(0).toUpperCase() + lw.slice(1);
    })
    .join(' ');
}

/**
 * Build CCN -> { systemId, system } from parsed Hospital Enrollments + Hospital All Owners rows.
 * Returns a Map keyed by CCN; CCNs with no multi-hospital parent map to { systemId: null, system: null }.
 * `eligibleCcns` (Set) limits which CCNs count toward a parent's size, so a hospital's own
 * separately-certified psych/rehab units don't make a standalone hospital look like a system.
 */
export function buildSystemIndex(enrollments, owners, { eligibleCcns = null } = {}) {
  const nameVotes = new Map(); // associateId -> Map(legalName -> votes)
  const vote = (id, name) => {
    if (!id || !name) return;
    if (!nameVotes.has(id)) nameVotes.set(id, new Map());
    const m = nameVotes.get(id);
    m.set(name, (m.get(name) || 0) + 1);
  };

  const ccnEnrollments = new Map(); // ccn -> [{ enrollmentId, associateId }]
  for (const e of enrollments) {
    const ccn = e.CCN;
    if (!ccn) continue;
    if (!ccnEnrollments.has(ccn)) ccnEnrollments.set(ccn, []);
    ccnEnrollments.get(ccn).push({ enrollmentId: e['ENROLLMENT ID'], associateId: e['ASSOCIATE ID'] });
    vote(e['ASSOCIATE ID'], e['ORGANIZATION NAME']);
  }

  const enrollmentOwners = new Map(); // enrollmentId -> [{ associateId, role, pct }]
  for (const o of owners) {
    if (o['TYPE - OWNER'] !== 'O') continue;
    const role = o['ROLE CODE - OWNER'];
    if (!OWNERSHIP_ROLES.has(role)) continue;
    const id = o['ASSOCIATE ID - OWNER'];
    if (!id) continue;
    if (!enrollmentOwners.has(o['ENROLLMENT ID'])) enrollmentOwners.set(o['ENROLLMENT ID'], []);
    const pct = Number.parseFloat(o['PERCENTAGE OWNERSHIP']);
    enrollmentOwners.get(o['ENROLLMENT ID']).push({ associateId: id, role, pct: Number.isFinite(pct) ? pct : null });
    vote(id, o['ORGANIZATION NAME - OWNER']);
  }

  // Candidate parents per CCN, and how many CCNs each candidate controls nationally.
  const ccnCandidates = new Map();
  const controlled = new Map(); // associateId -> Set(ccn)
  for (const [ccn, ens] of ccnEnrollments) {
    const cands = new Map(); // associateId -> rank (2 indirect owner, 1 direct owner, 0 enrolling org)
    const hospitalOwners = ens.flatMap(({ enrollmentId }) => enrollmentOwners.get(enrollmentId) || []);
    // Largest reported stake per role: direct (34) owners are compared with direct owners and indirect (35)
    // with indirect, since a 100% intermediate subsidiary must not knock out a 51% ultimate parent.
    const maxPct = {};
    for (const o of hospitalOwners) if (o.pct !== null) maxPct[o.role] = Math.max(maxPct[o.role] ?? 0, o.pct);
    // Minority owners (below the largest stake in their role) are not candidates; unknown percentages are kept.
    const isControlling = (o) => o.pct === null || maxPct[o.role] === undefined || o.pct >= maxPct[o.role] - 0.01;
    for (const { enrollmentId, associateId } of ens) {
      if (associateId && !cands.has(associateId)) cands.set(associateId, 0);
      for (const o of (enrollmentOwners.get(enrollmentId) || []).filter(isControlling)) {
        const rank = o.role === '35' ? 2 : 1;
        cands.set(o.associateId, Math.max(cands.get(o.associateId) ?? 0, rank));
      }
    }
    ccnCandidates.set(ccn, cands);
    for (const id of cands.keys()) {
      if (!controlled.has(id)) controlled.set(id, new Set());
      if (!eligibleCcns || eligibleCcns.has(ccn)) controlled.get(id).add(ccn);
    }
  }

  const legalName = (id) => {
    const m = nameVotes.get(id);
    if (!m) return '';
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  };

  const chosen = new Map(); // ccn -> parent id
  for (const [ccn, cands] of ccnCandidates) {
    let best = null;
    for (const [id, rank] of cands) {
      const n = controlled.get(id).size;
      if (!best || n > best.n || (n === best.n && (rank > best.rank || (rank === best.rank && id < best.id)))) best = { id, n, rank };
    }
    if (best && best.n >= 2) chosen.set(ccn, best.id);
  }

  // A parent only becomes a system when 2+ eligible hospitals actually resolve to it (keyed by display
  // name, so aliased duplicate legal entities such as two Providence corporations count together).
  const assigned = new Map();
  for (const [ccn, id] of chosen) {
    if (eligibleCcns && !eligibleCcns.has(ccn)) continue;
    const name = systemDisplayName(legalName(id));
    assigned.set(name, (assigned.get(name) || 0) + 1);
  }
  const out = new Map();
  for (const ccn of ccnCandidates.keys()) {
    const id = chosen.get(ccn);
    const name = id ? systemDisplayName(legalName(id)) : null;
    out.set(ccn, name && assigned.get(name) >= 2 ? { systemId: id, system: name } : { systemId: null, system: null });
  }
  return out;
}

/** Apply the index to records in place. Returns counts. */
export function applySystems(records, index) {
  const stats = { matched: 0, withSystem: 0, independent: 0, noCcnMatch: 0 };
  for (const r of records) {
    const hit = r.cmsId ? index.get(r.cmsId) : undefined;
    if (!hit) {
      stats.noCcnMatch++;
      r.system = null;
      r.systemId = null;
      continue;
    }
    stats.matched++;
    r.system = hit.system;
    r.systemId = hit.systemId;
    if (hit.system) stats.withSystem++;
    else stats.independent++;
  }
  return stats;
}

async function latestCsvUrl(catalog, titleRe) {
  const ds = catalog.dataset.filter((d) => titleRe.test(d.title)).sort((a, b) => b.title.localeCompare(a.title))[0];
  const dist = ds?.distribution?.find((x) => /csv/i.test(x.format || x.mediaType || ''));
  if (!dist) throw new Error(`No CSV distribution found for ${titleRe}`);
  return { title: ds.title, url: dist.downloadURL || dist.accessURL };
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i !== -1 ? args[i + 1] : null;
  };
  const dryRun = args.includes('--dry-run');
  let enrollText;
  let ownersText;
  if (opt('--enrollments') && opt('--owners')) {
    enrollText = readFileSync(opt('--enrollments'), 'utf8');
    ownersText = readFileSync(opt('--owners'), 'utf8');
  } else {
    const catalog = JSON.parse(await fetchText(CATALOG_URL));
    const en = await latestCsvUrl(catalog, /^Hospital Enrollments\b/i);
    const ow = await latestCsvUrl(catalog, /^Hospital All Owners\b/i);
    console.log(`Using "${en.title}" and "${ow.title}"`);
    [enrollText, ownersText] = await Promise.all([fetchText(en.url), fetchText(ow.url)]);
  }
  const shardData = SHARDS.map((shard) => {
    const p = join(ROOT, 'data', 'shards', `${shard}.json`);
    return { shard, p, records: JSON.parse(readFileSync(p, 'utf8')) };
  });
  const eligibleCcns = new Set(shardData.flatMap((s) => s.records.map((r) => r.cmsId).filter(Boolean)));
  const index = buildSystemIndex(parseCsv(enrollText), parseCsv(ownersText), { eligibleCcns });

  const totals = { matched: 0, withSystem: 0, independent: 0, noCcnMatch: 0 };
  const bySystem = new Map();
  for (const { shard, p, records } of shardData) {
    const s = applySystems(records, index);
    for (const k of Object.keys(totals)) totals[k] += s[k];
    for (const r of records) if (r.system) bySystem.set(r.system, (bySystem.get(r.system) || 0) + 1);
    console.log(`${shard}: ${JSON.stringify(s)}`);
    if (!dryRun) {
      writeFileSync(`${p}.tmp`, JSON.stringify(records, null, 2) + '\n');
      renameSync(`${p}.tmp`, p);
    }
  }
  console.log(`Total: ${JSON.stringify(totals)}; ${bySystem.size} systems`);
  console.log([...bySystem].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `  ${k} (${v})`).join('\n'));
  if (dryRun) console.log('(dry run — shards not written)');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
