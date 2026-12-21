import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as logic from '../assets/directory-logic.js';
import {
  validateRecord,
  validateRecords,
  validatePolicyFiles,
  checkPoliciesDirSize,
  isValidHttpUrl,
  sha256Buffer,
  htmlPolicyUrlProblem,
} from '../scripts/validate-data.mjs';
import { dedupe, mergeShards, buildMeta, computePolicyCoverage, tidyText } from '../scripts/merge-shards.mjs';
import {
  classifyPolicyCandidate,
  isAssistancePage,
  detectJsRendered,
  detectParkedDomain,
  detectWafBlock,
  parseRetryAfterMs,
  savePdfWithArchive,
} from '../scripts/crawl-policies.mjs';
import { classifyPolicyPdfText, passesStrictFapGate } from '../scripts/audit-blobs.mjs';
import { classifyWafDomainSolution } from '../scripts/generate-waf-queue.mjs';
import { ingestSystemPdf } from '../scripts/ingest-system-pdf.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIX = join(ROOT, 'tests', 'fixtures');
const load = (n) => JSON.parse(readFileSync(join(FIX, `${n}.json`), 'utf8'));
const ALL = [...load('east'), ...load('central'), ...load('west')];
const tmp = () => mkdtempSync(join(tmpdir(), 'fapfinder-'));
const run = (script, args) => spawnSync(process.execPath, [join(ROOT, 'scripts', script), ...args], { encoding: 'utf8' });

const good = () => ({ ...load('east')[1] });

describe('directory-logic', () => {
  const records = dedupe(ALL).records.sort(logic.compareCanonical);

  test('hostnameOf strips protocol, www and path', () => {
    assert.equal(logic.hostnameOf('https://www.UCSFhealth.org/path?x=1'), 'ucsfhealth.org');
    assert.equal(logic.hostnameOf('http://example-clinic.org'), 'example-clinic.org');
    assert.equal(logic.hostnameOf(null), '');
  });

  test('filter: search matches name, city, state, zip, domain (AND tokens)', () => {
    const idx = logic.buildSearchIndex(records);
    const ids = (f) => logic.filterRecords(records, f, idx).map((r) => r.id);
    assert.deepEqual(ids({ q: 'ucsf' }), ['cms-050454']);
    assert.deepEqual(ids({ q: 'dothan' }), ['cms-010001']);
    assert.deepEqual(ids({ q: '78229' }), ['cms-450001']);
    assert.deepEqual(ids({ q: 'nyulangone.org' }), ['cms-330101']);
    assert.deepEqual(ids({ q: 'san  FRANCISCO medical' }), ['cms-050454']);
    assert.deepEqual(ids({ q: 'ucsf zzz' }), []);
    // same result without a prebuilt index
    assert.deepEqual(logic.filterRecords(records, { q: 'ucsf' }).map((r) => r.id), ['cms-050454']);
  });

  test('filter: state, ownership, funding, website', () => {
    const f = (x) => logic.filterRecords(records, x);
    assert.equal(f({ state: 'tx' }).length, 2);
    assert.equal(f({ ownership: 'federal' }).length, 1);
    assert.equal(f({ ownership: 'unknown' }).length, 1);
    assert.equal(f({ funding: 'profit' }).length, 1);
    assert.ok(f({ website: 'has' }).every((r) => r.website));
    assert.ok(f({ website: 'missing' }).every((r) => !r.website));
    assert.equal(f({ website: 'has' }).length + f({ website: 'missing' }).length, records.length);
    assert.equal(f({ state: 'NY', ownership: 'community' }).length, 1);
    assert.equal(f({}).length, records.length);
  });

  test('sortRecords: by name asc/desc, empty websites last', () => {
    const asc = logic.sortRecords(records, 'name', 'asc').map((r) => r.name);
    assert.deepEqual(asc, [...asc].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    const desc = logic.sortRecords(records, 'name', 'desc').map((r) => r.name);
    assert.deepEqual(desc, [...asc].reverse());
    for (const dir of ['asc', 'desc']) {
      const web = logic.sortRecords(records, 'website', dir);
      const firstEmpty = web.findIndex((r) => !r.website);
      assert.ok(web.slice(firstEmpty).every((r) => !r.website), `empties last (${dir})`);
    }
    assert.notEqual(logic.sortRecords(records, 'name'), records, 'does not mutate input');
  });

  test('paginate clamps page and page size', () => {
    const data = Array.from({ length: 120 }, (_, i) => i);
    const p = logic.paginate(data, 3, 50);
    assert.deepEqual([p.page, p.totalPages, p.items.length, p.start, p.end], [3, 3, 20, 101, 120]);
    assert.equal(logic.paginate(data, 99, 50).page, 3);
    assert.equal(logic.paginate(data, -2, 50).page, 1);
    assert.equal(logic.paginate(data, 1, 7).pageSize, 50);
    assert.equal(logic.paginate(data, 1, 250).items.length, 120);
    const empty = logic.paginate([], 1, 100);
    assert.deepEqual([empty.totalPages, empty.start, empty.end], [1, 0, 0]);
  });

  test('computeStats and stateOptions', () => {
    const s = logic.computeStats(records);
    assert.equal(s.total, 7);
    assert.equal(s.statesCovered, 5);
    assert.deepEqual(s.byOwnership, { community: 3, federal: 1, state: 2, unknown: 1 });
    assert.deepEqual(s.byFunding, { 'non-profit': 5, profit: 1, unknown: 1 });
    assert.equal(s.withWebsite, 5);
    assert.equal(s.websiteCoverage, 71.4);
    assert.deepEqual(logic.stateOptions(records).map((o) => `${o.code}:${o.count}`), ['AL:1', 'AZ:1', 'CA:1', 'NY:2', 'TX:2']);
    assert.equal(logic.computeStats([]).websiteCoverage, 0);
  });

  test('toCSV escapes quotes/commas and guards formulas', () => {
    const csv = logic.toCSV(records.filter((r) => r.state === 'AZ'));
    const [header, row] = csv.trim().split('\r\n');
    assert.equal(header, logic.CSV_COLUMNS.join(','));
    assert.ok(row.includes('"Desert Community Clinic, ""North"""'));
    assert.equal(logic.csvEscape('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(logic.csvEscape(null), '');
  });

  test('query params round-trip and sanitize', () => {
    const f = { ...logic.DEFAULT_FILTERS, q: 'va medical', state: 'NY', ownership: 'federal', funding: 'non-profit', website: 'missing', policy: 'has_fap' };
    const qs = logic.buildQueryString(f);
    assert.deepEqual(logic.parseQueryParams(qs), f);
    assert.equal(logic.buildQueryString(logic.DEFAULT_FILTERS), '');
    assert.deepEqual(logic.parseQueryParams('?state=zzz1&ownership=evil&website=bogus&policy=invalid&funding=profit'), { ...logic.DEFAULT_FILTERS, funding: 'profit' });
    assert.equal(logic.parseQueryParams('?state=ca').state, 'CA');
    for (const mode of logic.POLICY_VALUES) {
      const round = logic.parseQueryParams(logic.buildQueryString({ policy: mode }));
      assert.equal(round.policy, mode, `policy=${mode} round-trip`);
    }
  });

  test('health system: filter, sort, search, options, and query params use the stored system field', () => {
    const recs = [
      { id: 'a', name: 'Alpha', city: 'X', state: 'AZ', system: 'Banner Health', systemId: '1111111111' },
      { id: 'b', name: 'Bravo', city: 'Y', state: 'AZ', system: 'Banner Health', systemId: '1111111111' },
      { id: 'c', name: 'Charlie', city: 'Z', state: 'CA', system: null, systemId: null },
      { id: 'd', name: 'Delta', city: 'Z', state: 'CA', system: 'CommonSpirit Health', systemId: '2222222222' },
      { id: 'e', name: 'Echo', city: 'Z', state: 'CA', system: 'CommonSpirit Health', systemId: '2222222222' },
      { id: 'f', name: 'Foxtrot', city: 'Q', state: 'TX' }, // field absent (e.g. HIFLD-only) -> independent
    ];
    assert.deepEqual(logic.systemOptions(recs), [{ key: 'Banner Health', count: 2 }, { key: 'CommonSpirit Health', count: 2 }]);

    assert.deepEqual(logic.filterRecords(recs, { system: 'CommonSpirit Health' }).map((r) => r.id), ['d', 'e']);
    assert.deepEqual(logic.filterRecords(recs, { system: logic.INDEPENDENT_SYSTEM }).map((r) => r.id), ['c', 'f']);
    assert.equal(logic.filterRecords(recs, { system: 'all' }).length, recs.length);
    assert.deepEqual(logic.filterRecords(recs, { q: 'commonspirit' }, logic.buildSearchIndex(recs)).map((r) => r.id), ['d', 'e']);

    assert.ok(logic.SORT_KEYS.includes('system'));
    const asc = logic.sortRecords(recs, 'system', 'asc').map((r) => r.system ?? null);
    assert.deepEqual(asc.slice(0, 4), ['Banner Health', 'Banner Health', 'CommonSpirit Health', 'CommonSpirit Health']);
    const desc = logic.sortRecords(recs, 'system', 'desc').map((r) => r.system ?? null);
    assert.deepEqual(desc.slice(0, 4), ['CommonSpirit Health', 'CommonSpirit Health', 'Banner Health', 'Banner Health']);
    assert.deepEqual(desc.slice(4), [null, null], 'independents sort last in both directions');

    assert.equal(logic.buildQueryString({ system: 'Banner Health' }), '?system=Banner+Health');
    assert.equal(logic.parseQueryParams('?system=Banner+Health').system, 'Banner Health');
    assert.equal(logic.parseQueryParams("?system=St.+Luke's+University+Health+Network").system, "St. Luke's University Health Network");
    assert.equal(logic.parseQueryParams('?system=NYC+Health+%2B+Hospitals').system, 'NYC Health + Hospitals');
    assert.equal(logic.parseQueryParams('?system=independent').system, 'independent');
    assert.equal(logic.parseQueryParams('?system=<script>').system, 'all');
    assert.ok(logic.CSV_COLUMNS.includes('system'));
  });

  test('add-systems: CMS enrollments + owners joined on CCN pick the top-level parent', async () => {
    const sys = await import('../scripts/enrich/add-systems.mjs');
    const csv = (rows) => rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n') + '\n';
    const enrollments = sys.parseCsv(csv([
      ['ENROLLMENT ID', 'CCN', 'ASSOCIATE ID', 'ORGANIZATION NAME'],
      ['E1', '010001', '9000000001', 'ALPHA HOSPITAL INC'],
      ['E2', '010002', '9000000002', 'BRAVO HOSPITAL INC'],
      ['E3', '010003', '9000000003', 'KAISER FOUNDATION HOSPITALS'],
      ['E4', '010004', '9000000003', 'KAISER FOUNDATION HOSPITALS'],
      ['E5', '010005', '9000000005', 'SOLO COMMUNITY HOSPITAL'],
      ['E6', '01S005', '9000000005', 'SOLO COMMUNITY HOSPITAL'], // psych unit of the same hospital
      ['E7', '010007', '9000000007', 'LONE HOSPITAL'],
      ['E8', '010008', '9000000008', 'JOINT VENTURE HOSPITAL'],
      ['E9', '010009', '9000000009', 'BIG MINORITY OWNER HOSPITAL A'],
      ['E10', '010010', '9000000010', 'BIG MINORITY OWNER HOSPITAL B'],
      ['E11', '010011', '9000000011', 'BIG MINORITY OWNER HOSPITAL C'],
    ]));
    const owners = sys.parseCsv(csv([
      ['ENROLLMENT ID', 'TYPE - OWNER', 'ROLE CODE - OWNER', 'ASSOCIATE ID - OWNER', 'ORGANIZATION NAME - OWNER', 'PERCENTAGE OWNERSHIP'],
      ['E1', 'O', '34', '8000000001', 'REGIONAL HOLDCO LLC'],
      ['E1', 'O', '35', '8000000009', 'IHC HEALTH SERVICES, INC.'],
      ['E2', 'O', '35', '8000000009', 'IHC HEALTH SERVICES INC'],
      ['E2', 'O', '43', '8000000077', 'SOME MANAGEMENT CO'], // managerial control is not ownership
      ['E2', 'I', '35', '7000000000', ''], // individuals are ignored
      ['E7', 'O', '34', '8000000077', 'SOME MANAGEMENT CO'],
      // JV: a 5% owner that owns many other hospitals must not outrank the 47.5% owners
      ['E8', 'O', '34', '8000000055', 'BIG MINORITY HEALTH', '5.00'],
      ['E8', 'O', '34', '8000000009', 'IHC HEALTH SERVICES INC', '47.50'],
      ['E8', 'O', '34', '8000000066', 'OTHER PARTNER', '47.50'],
      ['E9', 'O', '34', '8000000055', 'BIG MINORITY HEALTH', '100.00'],
      ['E10', 'O', '34', '8000000055', 'BIG MINORITY HEALTH', '100.00'],
      ['E11', 'O', '34', '8000000055', 'BIG MINORITY HEALTH', '100.00'],
      // a 51% indirect parent is compared with indirect owners, not with the 100% direct subsidiary
      ['E11', 'O', '35', '8000000099', 'TOP PARENT', '51.00'],
    ]));
    const eligibleCcns = new Set(['010001', '010002', '010003', '010004', '010005', '010007', '010008', '010009', '010010', '010011']);
    const idx = sys.buildSystemIndex(enrollments, owners, { eligibleCcns });
    assert.deepEqual(idx.get('010001'), { systemId: '8000000009', system: 'Intermountain Health' });
    assert.deepEqual(idx.get('010002'), { systemId: '8000000009', system: 'Intermountain Health' });
    assert.deepEqual(idx.get('010003'), { systemId: '9000000003', system: 'Kaiser Permanente' });
    assert.deepEqual(idx.get('010005'), { systemId: null, system: null }, 'own sub-unit CCN does not make a system');
    assert.deepEqual(idx.get('010007'), { systemId: null, system: null }, 'parent with a single directory hospital is not a system');
    assert.deepEqual(idx.get('010008'), { systemId: '8000000009', system: 'Intermountain Health' }, '5% minority owner never wins');
    assert.equal(idx.get('010009').system, 'Big Minority Health');
    assert.equal(idx.get('010011').system, 'Big Minority Health', 'TOP PARENT controls only 1 hospital, so it is not a system');

    const recs = [{ cmsId: '010001' }, { cmsId: '010005' }, { cmsId: null }];
    assert.deepEqual(sys.applySystems(recs, idx), { matched: 2, withSystem: 1, independent: 1, noCcnMatch: 1 });
    assert.deepEqual(recs.map((r) => [r.system, r.systemId]), [['Intermountain Health', '8000000009'], [null, null], [null, null]]);

    assert.equal(sys.normLegalName("St. Luke's Health Network, Inc."), 'ST LUKES HEALTH NETWORK');
    assert.equal(sys.systemDisplayName('BANNER HEALTH`'), 'Banner Health');
    assert.equal(sys.systemDisplayName('UNIVERSITY OF NORTH CAROLINA HEALTH CARE SYSTEM'), 'University of North Carolina Health Care System');
  });

  test('validateRecord: system / systemId', () => {
    const base = { id: 'cms-010001', name: 'A', city: 'B', state: 'AL', ownership: 'community', funding: 'non-profit', website: null, type: 'Acute Care', zip: null, cmsId: '010001', hifldId: null, source: 'cms' };
    assert.deepEqual(validateRecord(base), []);
    assert.deepEqual(validateRecord({ ...base, system: 'Banner Health', systemId: '1234567890' }), []);
    assert.deepEqual(validateRecord({ ...base, system: null, systemId: null }), []);
    assert.ok(validateRecord({ ...base, system: '', systemId: '1234567890' }).length);
    assert.ok(validateRecord({ ...base, system: 'X', systemId: 'abc' }).length);
    assert.ok(validateRecord({ ...base, system: 'X', systemId: null }).length);
  });

  test('policy filters, date outdated checks, sorting, and coverage stats', () => {
    const refDate = new Date('2026-12-16T00:00:00.000Z');
    const base = records.slice(0, 6);
    const dataset = [
      // 0: unchecked (no policies property)
      { ...base[0] },
      // 1: unchecked (checkedAt: null)
      { ...base[1], policies: samplePolicies(base[1].id, { checkedAt: null }) },
      // 2: checked, recent FAP found + combined charity + standalone discount found (recent)
      {
        ...base[2],
        policies: samplePolicies(base[2].id, {
          fap: { status: 'found', sourceUrl: 'https://a.org/fap.pdf', localPath: `policies/${base[2].id}/fap.pdf`, lastUpdated: '2026-01-15', dateSource: 'document_text' },
          charityCare: { status: 'combined_in_fap', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          uninsuredDiscount: { status: 'found', sourceUrl: 'https://a.org/disc.pdf', localPath: `policies/${base[2].id}/discount.pdf`, lastUpdated: '2025-06', dateSource: 'filename' },
        }),
      },
      // 3: checked, html_only FAP undated + combined discount
      {
        ...base[3],
        policies: samplePolicies(base[3].id, {
          fap: { status: 'html_only', sourceUrl: 'https://b.org/fap', localPath: null, lastUpdated: null, dateSource: 'none' },
          charityCare: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          uninsuredDiscount: { status: 'combined_in_fap', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
        }),
      },
      // 4: checked, pls_only FAP outdated (2023) + html_only standalone discount
      {
        ...base[4],
        policies: samplePolicies(base[4].id, {
          fap: { status: 'pls_only', sourceUrl: 'https://c.org/pls.pdf', localPath: `policies/${base[4].id}/fap.pdf`, lastUpdated: '2023', dateSource: 'file_metadata_only' },
          charityCare: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          uninsuredDiscount: { status: 'html_only', sourceUrl: 'https://c.org/discount', localPath: null, lastUpdated: '2025-11-01', dateSource: 'document_text' },
        }),
      },
      // 5: checked, missing all
      {
        ...base[5],
        policies: samplePolicies(base[5].id, {
          fap: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          charityCare: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          uninsuredDiscount: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
        }),
      },
    ];

    const ids = (policy) => logic.filterRecords(dataset, { policy }, null, refDate).map((r) => r.id);
    assert.equal(ids('all').length, 6);
    assert.deepEqual(ids('checked'), [base[2].id, base[3].id, base[4].id, base[5].id]);
    assert.deepEqual(ids('has_fap'), [base[2].id, base[3].id, base[4].id]);
    assert.deepEqual(ids('missing_fap'), [base[5].id]);
    assert.deepEqual(ids('has_discount'), [base[2].id, base[4].id]);
    assert.deepEqual(ids('undated_outdated'), [base[3].id, base[4].id]);

    assert.equal(logic.isPolicyDateOutdated('2023-05-01', refDate), true);
    assert.equal(logic.isPolicyDateOutdated('2024-11', refDate), true);
    assert.equal(logic.isPolicyDateOutdated('2023', refDate), true);
    assert.equal(logic.isPolicyDateOutdated('2025-01-01', refDate), false);
    assert.equal(logic.isPolicyDateOutdated('2025-06', refDate), false);
    assert.equal(logic.isPolicyDateOutdated('2026', refDate), false);
    assert.equal(logic.isPolicyDateOutdated(null, refDate), false);

    // Sort by policies puts unchecked last regardless of direction
    for (const dir of ['asc', 'desc']) {
      const sorted = logic.sortRecords(dataset, 'policies', dir);
      assert.equal(logic.isPolicyChecked(sorted[4]), false, `unchecked last (${dir})`);
      assert.equal(logic.isPolicyChecked(sorted[5]), false, `unchecked last (${dir})`);
    }
    assert.equal(logic.sortRecords(dataset, 'policies', 'asc')[0].id, base[2].id);

    // Policy coverage stats
    assert.deepEqual(logic.computeStats(dataset).policyCoverage, {
      checked: 4,
      withFap: 3,
      withCharityCare: 1,
      withUninsuredDiscount: 3,
      missingAll: 1,
      linkErrors: 0,
      byFetchStrategy: { http: 4, playwright: 0, waf_manual: 0 },
    });
  });

  test('link_errors filter, policy=link_errors query round-trip, linkErrors stat, and archive versions', () => {
    assert.ok(logic.POLICY_FILTER_VALUES.includes('link_errors'));
    assert.deepEqual(logic.POLICY_FILTER_VALUES, logic.POLICY_VALUES);
    assert.equal(logic.buildQueryString({ policy: 'link_errors' }), '?policy=link_errors');
    assert.deepEqual(logic.parseQueryParams('?policy=link_errors'), { ...logic.DEFAULT_FILTERS, policy: 'link_errors' });

    const base = records.slice(0, 6);
    const dataset = [
      // 0: no policies field
      { ...base[0] },
      // 1: unchecked
      { ...base[1], policies: samplePolicies(base[1].id, { checkedAt: null }) },
      // 2: checked, entries missing consecutiveFailures / archive fields
      {
        ...base[2],
        policies: {
          checkedAt: '2026-12-16T00:00:00.000Z',
          billingHubUrl: null,
          systemLevelPolicy: false,
          fap: { status: 'found', sourceUrl: 'https://a.org/fap.pdf', localPath: `policies/${base[2].id}/fap.pdf`, lastUpdated: '2026-01-01', dateSource: 'document_text' },
          charityCare: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
          uninsuredDiscount: { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' },
        },
      },
      // 3: checked, consecutiveFailures = 1 (below threshold)
      {
        ...base[3],
        policies: samplePolicies(base[3].id, {
          fap: makePolicyEntry({ status: 'found', sourceUrl: 'https://b.org/fap.pdf', localPath: `policies/${base[3].id}/fap.pdf`, httpStatus: 500, consecutiveFailures: 1 }),
        }),
      },
      // 4: checked, fap consecutiveFailures = 2 (1 link error)
      {
        ...base[4],
        policies: samplePolicies(base[4].id, {
          fap: makePolicyEntry({ status: 'found', sourceUrl: 'https://c.org/fap.pdf', localPath: `policies/${base[4].id}/fap.pdf`, httpStatus: 404, consecutiveFailures: 2 }),
        }),
      },
      // 5: checked, charityCare consecutiveFailures = 3 & uninsuredDiscount consecutiveFailures = 2 (2 link errors)
      {
        ...base[5],
        policies: samplePolicies(base[5].id, {
          fap: makePolicyEntry({ status: 'found', sourceUrl: 'https://d.org/fap.pdf', localPath: `policies/${base[5].id}/fap.pdf`, httpStatus: 200, consecutiveFailures: 0 }),
          charityCare: makePolicyEntry({ status: 'html_only', sourceUrl: 'https://d.org/charity', httpStatus: 503, consecutiveFailures: 3 }),
          uninsuredDiscount: makePolicyEntry({ status: 'not_found', sourceUrl: 'https://d.org/discount', httpStatus: null, consecutiveFailures: 2 }),
        }),
      },
    ];

    assert.deepEqual(
      logic.filterRecords(dataset, { policy: 'link_errors' }).map((r) => r.id),
      [base[4].id, base[5].id],
    );
    assert.equal(logic.computePolicyCoverage(dataset).linkErrors, 3);
    assert.equal(logic.computeStats(dataset).policyCoverage.linkErrors, 3);

    // Archive versions helper
    assert.deepEqual(logic.getPolicyVersions(null), []);
    assert.deepEqual(logic.getPolicyVersions({ localPath: null, archive: [] }), []);
    const single = logic.getPolicyVersions({ localPath: 'policies/cms-1/fap.pdf', lastUpdated: '2026-01-01', dateSource: 'document_text' });
    assert.equal(single.length, 1);
    assert.equal(single[0].isCurrent, true);
    assert.equal(single[0].localPath, 'policies/cms-1/fap.pdf');

    const withArch = logic.getPolicyVersions({
      localPath: 'policies/cms-1/fap.pdf',
      lastUpdated: '2026-06-01',
      dateSource: 'document_text',
      archive: [
        { localPath: 'policies/cms-1/archive/2024-01-01_fap.pdf', lastUpdated: '2024-01-01', archivedAt: '2025-01-02T00:00:00.000Z' },
        { localPath: '', lastUpdated: '2023-01-01', archivedAt: '2024-01-02T00:00:00.000Z' },
        { localPath: 'policies/cms-1/archive/2025-07-01_fap.pdf', lastUpdated: '2025-07-01', archivedAt: '2026-06-02T00:00:00.000Z' },
      ],
    });
    assert.equal(withArch.length, 3);
    assert.deepEqual(
      withArch.map((v) => [v.isCurrent, v.localPath]),
      [
        [true, 'policies/cms-1/fap.pdf'],
        [false, 'policies/cms-1/archive/2025-07-01_fap.pdf'],
        [false, 'policies/cms-1/archive/2024-01-01_fap.pdf'],
      ],
    );
  });

  test('isNonS10Ccn excludes LTCH, Rehab, Childrens, and Psych CCN ranges', () => {
    for (const ccn of ['012000', '452299', '103025', '103099', '053300', '053399', '334000', '334499']) {
      assert.equal(logic.isNonS10Ccn(ccn), true, `expected excluded: ${ccn}`);
    }
    for (const ccn of ['011999', '012300', '103024', '103100', '053299', '053400', '333999', '334500', '010001', '011300', '01014F', null, '']) {
      assert.equal(logic.isNonS10Ccn(ccn), false, `expected kept: ${ccn}`);
    }
  });

  test('search and sort support 6-digit CCN (cmsId)', () => {
    const idx = logic.buildSearchIndex(records);
    assert.deepEqual(logic.filterRecords(records, { q: '050454' }, idx).map((r) => r.id), ['cms-050454']);
    const nonNullAsc = logic.sortRecords(records, 'cmsId', 'asc').filter((r) => r.cmsId).map((r) => r.cmsId);
    const nonNullDesc = logic.sortRecords(records, 'cmsId', 'desc').filter((r) => r.cmsId).map((r) => r.cmsId);
    assert.deepEqual(nonNullAsc, [...nonNullAsc].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })));
    assert.deepEqual(nonNullDesc, [...nonNullAsc].reverse());
  });
});

describe('validate-data', () => {
  test('accepts schema-valid records', () => {
    for (const r of ALL) assert.deepEqual(validateRecord(r), [], r.id);
  });

  test('rejects bad fields', () => {
    const cases = {
      state: 'Texas',
      ownership: 'private',
      funding: 'nonprofit',
      website: 'NOT AVAILABLE',
      zip: '1234',
      name: '  ',
      source: 'scraped',
      cmsId: 12345,
    };
    for (const [k, v] of Object.entries(cases)) {
      const errs = validateRecord({ ...good(), [k]: v });
      assert.ok(errs.some((e) => e.includes(`"${k}"`)), `${k}=${JSON.stringify(v)} → ${errs}`);
    }
    const missing = good();
    delete missing.website;
    assert.ok(validateRecord(missing).some((e) => e.includes('missing field "website"')));
  });

  test('URL validation', () => {
    assert.ok(isValidHttpUrl('https://a.org'));
    assert.ok(isValidHttpUrl('http://a.org/x'));
    for (const bad of ['ftp://a.org', 'javascript:alert(1)', 'www.a.org', 'N/A', 'https://localhost']) assert.ok(!isValidHttpUrl(bad), bad);
  });

  test('validateRecords: duplicates, empty, non-array', () => {
    assert.ok(!validateRecords([good(), good()]).ok);
    assert.ok(validateRecords([good(), good()], { requireUniqueIds: false }).ok);
    assert.ok(!validateRecords([]).ok);
    assert.ok(!validateRecords({}).ok);
  });

  test('CLI exits 0 on valid file and non-zero on invalid', () => {
    const dir = tmp();
    try {
      writeFileSync(join(dir, 'ok.json'), JSON.stringify(load('east')));
      writeFileSync(join(dir, 'bad.json'), JSON.stringify([{ ...good(), state: 'xx' }]));
      const ok = run('validate-data.mjs', [join(dir, 'ok.json')]);
      assert.equal(ok.status, 0, ok.stderr);
      assert.match(ok.stdout, /3 records valid/);
      const bad = run('validate-data.mjs', [join(dir, 'bad.json')]);
      assert.equal(bad.status, 1);
      assert.match(bad.stderr, /"state"/);
      assert.notEqual(run('validate-data.mjs', [join(dir, 'missing.json')]).status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('merge-shards', () => {
  test('tidyText collapses whitespace and lowercases connectives in names', () => {
    const name = (v) => tidyText(v, { minorWords: true });
    assert.equal(name('  Pacifica Hospital Of The  Valley '), 'Pacifica Hospital of the Valley');
    assert.equal(name("St Luke's The Woodlands Hospital"), "St Luke's The Woodlands Hospital");
    assert.equal(name('The Hospital At Westlake'), 'The Hospital at Westlake');
    assert.equal(name('Of Course Hospital IN'), 'Of Course Hospital IN');
    assert.equal(tidyText('Fort  Of Worth'), 'Fort Of Worth');
  });

  test('dedupe by id and by name|city|state preferring CMS', () => {
    const { records, idCollisions, keyCollisions } = dedupe(ALL);
    assert.equal(idCollisions, 1);
    assert.equal(keyCollisions, 1);
    assert.equal(records.length, 7);
    const nyu = records.find((r) => r.id === 'cms-330101');
    assert.equal(nyu.hifldId, '4321');
    assert.equal(nyu.website, 'https://nyulangone.org', 'fills null website from loser');
    assert.equal(nyu.source, 'cms+hifld');
    const methodist = records.filter((r) => r.name === 'Methodist Hospital');
    assert.equal(methodist.length, 1);
    assert.equal(methodist[0].id, 'cms-450001');
    assert.equal(methodist[0].hifldId, '5555');
    assert.equal(methodist[0].source, 'cms+hifld');
  });

  test('keeps distinct CMS facilities sharing a name|city|state', () => {
    const a = good();
    const b = { ...good(), id: 'cms-010002', cmsId: '010002' };
    assert.equal(dedupe([a, b]).records.length, 2);
  });

  test('mergeShards writes sorted minified hospitals.json and pretty meta.json', () => {
    const out = tmp();
    try {
      const res = mergeShards({ inputDir: FIX, outDir: out, log: () => {} });
      const raw = readFileSync(join(out, 'hospitals.json'), 'utf8');
      assert.ok(!raw.includes('\n'), 'minified');
      const data = JSON.parse(raw);
      assert.equal(data.length, 7);
      assert.deepEqual(data.map((r) => r.state), ['AL', 'AZ', 'CA', 'NY', 'NY', 'TX', 'TX']);
      assert.deepEqual(data.filter((r) => r.state === 'TX').map((r) => r.city), ['Austin', 'San Antonio']);
      assert.ok(validateRecords(data).ok);
      const metaRaw = readFileSync(join(out, 'meta.json'), 'utf8');
      assert.ok(metaRaw.includes('\n  "total"'), 'pretty');
      const meta = JSON.parse(metaRaw);
      assert.deepEqual(Object.keys(meta), ['generatedAt', 'total', 'statesCovered', 'withWebsite', 'byOwnership', 'byFunding', 'policyCoverage', 'sources']);
      assert.equal(meta.total, 7);
      assert.equal(meta.statesCovered, 5);
      assert.equal(meta.withWebsite, 5);
      assert.deepEqual(meta.policyCoverage, {
        checked: 0,
        withFap: 0,
        withCharityCare: 0,
        withUninsuredDiscount: 0,
        missingAll: 0,
        linkErrors: 0,
        byFetchStrategy: { http: 0, playwright: 0, waf_manual: 0 },
      });
      assert.ok(!Number.isNaN(Date.parse(meta.generatedAt)));
      assert.deepEqual(meta, { ...buildMeta(data, meta.generatedAt) });
      assert.equal(res.inputCount, 9);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  test('CLI exits non-zero on invalid schema and writes nothing', () => {
    const inp = tmp();
    const out = join(inp, 'out');
    try {
      mkdirSync(join(inp, 'shards'));
      writeFileSync(join(inp, 'shards', 'east.json'), JSON.stringify([{ ...good(), funding: 'nonprofit' }]));
      const r = run('merge-shards.mjs', ['--input-dir', join(inp, 'shards'), '--out-dir', out]);
      assert.equal(r.status, 1);
      assert.match(r.stderr, /east\.json "funding"/);
      assert.throws(() => readFileSync(join(out, 'hospitals.json')));
    } finally {
      rmSync(inp, { recursive: true, force: true });
    }
  });

  test('CLI merges fixtures and prints summary', () => {
    const out = tmp();
    try {
      const stdout = execFileSync(process.execPath, [join(ROOT, 'scripts', 'merge-shards.mjs'), `--input-dir=${FIX}`, '--out-dir', out], { encoding: 'utf8' });
      assert.match(stdout, /9 input records → 7 hospitals/);
      assert.match(stdout, /website coverage: 5\/7/);
      assert.equal(run('validate-data.mjs', [join(out, 'hospitals.json')]).status, 0);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

const SAMPLE_SHA = 'a'.repeat(64);
const ARCHIVE_SHA = 'b'.repeat(64);

function makePolicyEntry(overrides = {}) {
  return {
    status: 'not_found',
    sourceUrl: null,
    localPath: null,
    lastUpdated: null,
    dateSource: 'none',
    sha256: null,
    etag: null,
    httpStatus: null,
    consecutiveFailures: 0,
    archive: [],
    ...overrides,
  };
}

function samplePolicies(id, overrides = {}) {
  return {
    checkedAt: '2026-12-16T00:00:00.000Z',
    billingHubUrl: 'https://example.org/billing',
    systemLevelPolicy: false,
    fetchStrategy: 'http',
    accessNotes: null,
    fap: makePolicyEntry({
      status: 'found',
      sourceUrl: 'https://example.org/fap.pdf',
      localPath: `policies/${id}/fap.pdf`,
      lastUpdated: '2025-07-01',
      dateSource: 'document_text',
      sha256: SAMPLE_SHA,
      etag: '"abc123"',
      httpStatus: 200,
    }),
    charityCare: makePolicyEntry({ status: 'combined_in_fap' }),
    uninsuredDiscount: makePolicyEntry({ status: 'not_found' }),
    ...overrides,
  };
}

describe('policies schema, PDF files, and coverage', () => {
  test('accepts valid policies object (including archive) and rejects invalid enums/fields', () => {
    const base = good();
    const okRec = {
      ...base,
      policies: samplePolicies(base.id, {
        fap: makePolicyEntry({
          status: 'found',
          sourceUrl: 'https://example.org/fap.pdf',
          localPath: `policies/${base.id}/fap.pdf`,
          lastUpdated: '2026-01-01',
          dateSource: 'document_text',
          sha256: SAMPLE_SHA,
          etag: '"v2"',
          httpStatus: 200,
          consecutiveFailures: 0,
          archive: [
            {
              localPath: `policies/${base.id}/archive/2025-07-01_fap.pdf`,
              sha256: ARCHIVE_SHA,
              lastUpdated: '2025-07-01',
              archivedAt: '2026-01-02T00:00:00.000Z',
            },
          ],
        }),
      }),
    };
    assert.deepEqual(validateRecord(okRec), []);

    const badStatus = {
      ...base,
      policies: samplePolicies(base.id, { fap: makePolicyEntry({ status: 'combined_in_fap' }) }),
    };
    assert.ok(validateRecord(badStatus).some((e) => e.includes('policies.fap.status')));

    const badDateSource = {
      ...base,
      policies: samplePolicies(base.id, {
        fap: makePolicyEntry({
          status: 'found',
          sourceUrl: 'https://example.org/f.pdf',
          localPath: `policies/${base.id}/fap.pdf`,
          sha256: SAMPLE_SHA,
          lastUpdated: null,
          dateSource: 'document_text',
        }),
      }),
    };
    assert.ok(validateRecord(badDateSource).some((e) => e.includes('policies.fap.dateSource')));

    const badLocalPath = {
      ...base,
      policies: samplePolicies(base.id, {
        fap: makePolicyEntry({
          status: 'html_only',
          sourceUrl: 'https://example.org/fap',
          localPath: `policies/${base.id}/fap.pdf`,
          sha256: SAMPLE_SHA,
          lastUpdated: '2025',
          dateSource: 'document_text',
        }),
      }),
    };
    assert.ok(validateRecord(badLocalPath).some((e) => e.includes('policies.fap.localPath')));

    const badCombined = {
      ...base,
      policies: samplePolicies(base.id, {
        charityCare: makePolicyEntry({ status: 'combined_in_fap', sourceUrl: 'https://example.org/c' }),
      }),
    };
    assert.ok(validateRecord(badCombined).some((e) => e.includes('policies.charityCare.sourceUrl')));

    const badFailures = {
      ...base,
      policies: samplePolicies(base.id, {
        uninsuredDiscount: makePolicyEntry({ consecutiveFailures: -1 }),
      }),
    };
    assert.ok(validateRecord(badFailures).some((e) => e.includes('policies.uninsuredDiscount.consecutiveFailures')));

    const badArchive = {
      ...base,
      policies: samplePolicies(base.id, {
        fap: makePolicyEntry({
          status: 'found',
          sourceUrl: 'https://example.org/fap.pdf',
          localPath: `policies/${base.id}/fap.pdf`,
          sha256: SAMPLE_SHA,
          archive: [{ localPath: `policies/${base.id}/wrong.pdf`, sha256: 'not-hex', lastUpdated: '2025', archivedAt: 'bad' }],
        }),
      }),
    };
    const archErrs = validateRecord(badArchive);
    assert.ok(archErrs.some((e) => e.includes('archive[0].localPath')));
    assert.ok(archErrs.some((e) => e.includes('archive[0].sha256')));
    assert.ok(archErrs.some((e) => e.includes('archive[0].archivedAt')));

    // fetchStrategy and accessNotes enum validation
    for (const fetchStrategy of ['http', 'playwright', 'waf_manual']) {
      for (const accessNotes of ['waf_403', 'rate_limit_429', 'js_rendered', 'parked_domain', null]) {
        assert.deepEqual(validateRecord({ ...base, policies: samplePolicies(base.id, { fetchStrategy, accessNotes }) }), []);
      }
    }
    const badStrategy = { ...base, policies: samplePolicies(base.id, { fetchStrategy: 'curl' }) };
    assert.ok(validateRecord(badStrategy).some((e) => e.includes('policies.fetchStrategy')));
    const badNotes = { ...base, policies: samplePolicies(base.id, { accessNotes: 'captcha' }) };
    assert.ok(validateRecord(badNotes).some((e) => e.includes('policies.accessNotes')));
  });

  test('validatePolicyFiles checks existence, > 1 KB size, %PDF- magic bytes, and sha256 for active and archived PDFs', () => {
    const dir = tmp();
    try {
      const id = good().id;
      const pdfDir = join(dir, 'policies', id);
      const archDir = join(pdfDir, 'archive');
      mkdirSync(archDir, { recursive: true });
      const validPdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1200, 0x20)]);
      const archPdf = Buffer.concat([Buffer.from('%PDF-1.5\n'), Buffer.alloc(1200, 0x21)]);
      const validSha = sha256Buffer(validPdf);
      const archSha = sha256Buffer(archPdf);
      writeFileSync(join(pdfDir, 'fap.pdf'), validPdf);
      writeFileSync(join(archDir, '2025-07-01_fap.pdf'), archPdf);
      const rec = {
        ...good(),
        policies: samplePolicies(id, {
          fap: makePolicyEntry({
            status: 'found',
            sourceUrl: 'https://example.org/fap.pdf',
            localPath: `policies/${id}/fap.pdf`,
            lastUpdated: '2026-01-01',
            dateSource: 'document_text',
            sha256: validSha,
            httpStatus: 200,
            archive: [
              {
                localPath: `policies/${id}/archive/2025-07-01_fap.pdf`,
                sha256: archSha,
                lastUpdated: '2025-07-01',
                archivedAt: '2026-01-02T00:00:00.000Z',
              },
            ],
          }),
        }),
      };
      assert.deepEqual(validatePolicyFiles([rec], { rootDir: dir }), { ok: true, errors: [], checkedFiles: 2 });

      // SHA-256 mismatch on active PDF
      const badShaRec = structuredClone(rec);
      badShaRec.policies.fap.sha256 = '0'.repeat(64);
      const shaRes = validatePolicyFiles([badShaRec], { rootDir: dir });
      assert.equal(shaRes.ok, false);
      assert.match(shaRes.errors[0].message, /sha256 mismatch/);

      // SHA-256 mismatch on archived PDF
      const badArchShaRec = structuredClone(rec);
      badArchShaRec.policies.fap.archive[0].sha256 = 'f'.repeat(64);
      const archShaRes = validatePolicyFiles([badArchShaRec], { rootDir: dir });
      assert.equal(archShaRes.ok, false);
      assert.match(archShaRes.errors[0].message, /archive\[0\]\.localPath.*sha256 mismatch/);

      // Too small (<= 1 KB)
      writeFileSync(join(pdfDir, 'fap.pdf'), Buffer.from('%PDF-1.4\nsmall'));
      const smallRes = validatePolicyFiles([rec], { rootDir: dir });
      assert.equal(smallRes.ok, false);
      assert.match(smallRes.errors[0].message, /too small/);

      // HTML disguised as PDF
      writeFileSync(join(pdfDir, 'fap.pdf'), Buffer.from('<!DOCTYPE html><html><body>403 Forbidden' + ' '.repeat(1200) + '</body></html>'));
      const htmlRes = validatePolicyFiles([rec], { rootDir: dir });
      assert.equal(htmlRes.ok, false);
      assert.match(htmlRes.errors[0].message, /%PDF-/);

      // Missing file
      rmSync(join(pdfDir, 'fap.pdf'));
      const missingRes = validatePolicyFiles([rec], { rootDir: dir });
      assert.equal(missingRes.ok, false);
      assert.match(missingRes.errors[0].message, /does not exist/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('checkPoliciesDirSize warns when exceeding threshold', () => {
    const dir = tmp();
    try {
      const polDir = join(dir, 'policies', 'cms-010001');
      mkdirSync(polDir, { recursive: true });
      writeFileSync(join(polDir, 'fap.pdf'), Buffer.alloc(2048, 0x41));
      const okSize = checkPoliciesDirSize(join(dir, 'policies'), { warnBytes: 10000 });
      assert.equal(okSize.totalBytes, 2048);
      assert.equal(okSize.warning, null);
      const warnSize = checkPoliciesDirSize(join(dir, 'policies'), { warnBytes: 1024 });
      assert.ok(warnSize.warning && warnSize.warning.includes('exceeds'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('mergeShards preserves policies (including archive/monitoring) and computes policyCoverage + linkErrors', () => {
    const inp = tmp();
    const out = join(inp, 'out');
    try {
      mkdirSync(join(inp, 'shards'));
      const r1 = {
        ...load('east')[1],
        policies: samplePolicies(load('east')[1].id, {
          uninsuredDiscount: makePolicyEntry({ status: 'not_found', httpStatus: 404, consecutiveFailures: 2 }),
        }),
      };
      const r2 = {
        ...load('east')[0],
        policies: samplePolicies(load('east')[0].id, {
          fetchStrategy: 'playwright',
          accessNotes: 'js_rendered',
          fap: makePolicyEntry({ status: 'not_found', httpStatus: 503, consecutiveFailures: 3 }),
          charityCare: makePolicyEntry({ status: 'not_found' }),
          uninsuredDiscount: makePolicyEntry({ status: 'not_found' }),
        }),
      };
      const rWaf = {
        ...load('west')[1],
        policies: samplePolicies(load('west')[1].id, {
          fetchStrategy: 'waf_manual',
          accessNotes: 'waf_403',
          fap: makePolicyEntry({ status: 'not_found', httpStatus: 403, consecutiveFailures: 4 }),
          charityCare: makePolicyEntry({ status: 'not_found' }),
          uninsuredDiscount: makePolicyEntry({ status: 'not_found' }),
        }),
      };
      const r3 = { ...load('west')[0] }; // unchecked
      writeFileSync(join(inp, 'shards', 'east.json'), JSON.stringify([r1, r2]));
      writeFileSync(join(inp, 'shards', 'west.json'), JSON.stringify([r3, rWaf]));
      const res = mergeShards({ inputDir: join(inp, 'shards'), outDir: out, log: () => {} });
      const merged = JSON.parse(readFileSync(join(out, 'hospitals.json'), 'utf8'));
      const mergedR1 = merged.find((x) => x.id === r1.id);
      const mergedWaf = merged.find((x) => x.id === rWaf.id);
      assert.deepEqual(mergedR1.policies, r1.policies);
      assert.equal(mergedWaf.policies.fetchStrategy, 'waf_manual');
      assert.equal(mergedWaf.policies.accessNotes, 'waf_403');
      // WAF records are excluded from linkErrors and link_errors filter
      assert.equal(logic.matchesPolicyFilter(mergedWaf, 'link_errors'), false);
      assert.deepEqual(res.meta.policyCoverage, {
        checked: 3,
        withFap: 1,
        withCharityCare: 1,
        withUninsuredDiscount: 0,
        missingAll: 2,
        linkErrors: 2,
        byFetchStrategy: { http: 1, playwright: 1, waf_manual: 1 },
      });
      assert.deepEqual(computePolicyCoverage(merged), res.meta.policyCoverage);
    } finally {
      rmSync(inp, { recursive: true, force: true });
    }
  });

  test('repo data/hospitals.json policy files, policies/ directory, and federal/IHS exclusion are valid', () => {
    const data = JSON.parse(readFileSync(join(ROOT, 'data', 'hospitals.json'), 'utf8'));
    assert.equal(
      data.filter((r) => logic.isFederalMilitaryOrIhs(r)).length,
      0,
      'data/hospitals.json must exclude Federal / Military / VA / IHS facilities',
    );
    const fileRes = validatePolicyFiles(data, { rootDir: ROOT });
    assert.equal(fileRes.ok, true, fileRes.errors.map((e) => e.message).join('\n'));
    const sizeInfo = checkPoliciesDirSize(join(ROOT, 'policies'));
    assert.equal(sizeInfo.exists, true, 'policies/ directory must exist');
    if (sizeInfo.warning) console.warn(`⚠ ${sizeInfo.warning}`);
  });

  test('isFederalMilitaryOrIhs identifies Federal/VA/Military/IHS while keeping community memorials', () => {
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'federal', type: 'Acute Care', cmsId: '010001', name: 'Test', website: null }), true);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'community', type: 'Military / VA', cmsId: '010001', name: 'Test', website: null }), true);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'community', type: 'Acute Care', cmsId: '01001F', name: 'VA Center', website: null }), true);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'community', type: 'Acute Care', cmsId: '030074', name: 'Sells Hospital', website: 'http://www.ihs.gov/Tucson/' }), true);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'community', type: 'Acute Care', cmsId: '010001', name: 'Naval Hospital', website: 'https://camp.navy.mil/' }), true);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'state', type: 'Critical Access', cmsId: '121300', name: 'Kauai Veterans Memorial Hospital', website: 'https://www.kvmh.hhsc.org/' }), false);
    assert.equal(logic.isFederalMilitaryOrIhs({ ownership: 'community', type: 'Critical Access', cmsId: '161318', name: 'Veterans Memorial Hospital', website: 'https://www.vmhospital.com/' }), false);
  });

  test('content-addressed policies/sha256/<sha256>.pdf validation, deduplication, and archiving', () => {
    const dir = tmp();
    try {
      const pdfV1 = Buffer.concat([Buffer.from('%PDF-1.7\nv1'), Buffer.alloc(1200, 0x31)]);
      const pdfV2 = Buffer.concat([Buffer.from('%PDF-1.7\nv2'), Buffer.alloc(1200, 0x32)]);
      const sha1 = sha256Buffer(pdfV1);
      const sha2 = sha256Buffer(pdfV2);

      // Two hospitals saving identical PDF share one content-addressed blob
      const s1 = savePdfWithArchive({ rootDir: dir, hospitalId: 'cms-010001', slug: 'fap', pdfBuf: pdfV1, prevEntry: null, nowIso: '2026-12-16T00:00:00.000Z' });
      const s2 = savePdfWithArchive({ rootDir: dir, hospitalId: 'cms-010002', slug: 'fap', pdfBuf: pdfV1, prevEntry: null, nowIso: '2026-12-16T00:00:00.000Z' });
      assert.equal(s1.localPath, `policies/sha256/${sha1}.pdf`);
      assert.equal(s2.localPath, s1.localPath);
      assert.equal(s1.sha256, sha1);

      // Updating hospital 1 to v2 archives v1 content-addressed path and writes v2
      const prevEntry = { localPath: s1.localPath, sha256: s1.sha256, lastUpdated: '2025-01-01', archive: [] };
      const s1Updated = savePdfWithArchive({ rootDir: dir, hospitalId: 'cms-010001', slug: 'fap', pdfBuf: pdfV2, prevEntry, nowIso: '2026-12-16T01:00:00.000Z' });
      assert.equal(s1Updated.localPath, `policies/sha256/${sha2}.pdf`);
      assert.equal(s1Updated.archive.length, 1);
      assert.equal(s1Updated.archive[0].localPath, `policies/sha256/${sha1}.pdf`);
      assert.equal(s1Updated.archive[0].sha256, sha1);

      const rec = {
        ...good(),
        policies: samplePolicies(good().id, {
          fap: makePolicyEntry({
            status: 'found',
            sourceUrl: 'https://example.org/fap.pdf',
            localPath: s1Updated.localPath,
            lastUpdated: '2026-01-01',
            dateSource: 'document_text',
            sha256: sha2,
            httpStatus: 200,
            archive: s1Updated.archive,
          }),
        }),
      };
      assert.deepEqual(validateRecord(rec), []);
      assert.deepEqual(validatePolicyFiles([rec], { rootDir: dir }), { ok: true, errors: [], checkedFiles: 2 });

      // Reject mismatched sha256 filename vs entry.sha256
      const badPathRec = structuredClone(rec);
      badPathRec.policies.fap.localPath = `policies/sha256/${sha1}.pdf`;
      assert.ok(validateRecord(badPathRec).some((e) => e.includes('does not match sha256')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('branded FAP PDFs are candidates only on financial-assistance pages (Allina "Partners Care")', () => {
    const hub = 'https://www.allinahealth.org/patient-services/billing-insurance/financial-assistance';
    assert.equal(isAssistancePage(hub, ''), true);
    assert.equal(isAssistancePage('https://www.example.org/about', '<title>Financial Assistance | Example</title>'), true);
    assert.equal(isAssistancePage('https://www.example.org/', '<title>Example Health</title>'), false);
    const A = 'https://assets.allinahealth.org/asset/x/';
    const branded = { url: A + 'Billing_Allina-Partners-Care_Policy.pdf', text: 'Read the Allina Health Partners Care Program system-wide policy' };
    assert.equal(classifyPolicyCandidate(branded), null, 'without page context the link has no FAP words');
    assert.equal(classifyPolicyCandidate({ ...branded, onAssistancePage: true })?.kind, 'fap');
    for (const [file, text] of [
      ['Allina-Partners-Care-Form.pdf', ''],
      ['Billing_Statement-of-Support_Flier.pdf', 'Statement of Support'],
      ['Privacy-Policy.pdf', 'Privacy policy'],
      ['Billing-and-Collections-Policy.pdf', 'Billing and collections policy'],
      ['Prescription-Assistance-Program.pdf', 'Prescription assistance program'],
    ]) assert.equal(classifyPolicyCandidate({ url: A + file, text, onAssistancePage: true }), null, file);
    assert.equal(classifyPolicyCandidate({ url: 'https://www.example.org/partners-care-program', text: 'Partners Care program', onAssistancePage: true }), null, 'HTML pages still need FAP words');
  });

  test('htmlPolicyUrlProblem / validateRecord reject html_only policies that are not policy pages', () => {
    const rx = 'https://www.allinahealth.org/patient-services/billing-insurance/financial-assistance/prescription-assistance';
    assert.equal(htmlPolicyUrlProblem(rx), 'prescription');
    assert.equal(htmlPolicyUrlProblem('https://x.org/price-transparency/'), 'price transparen');
    assert.equal(htmlPolicyUrlProblem('https://x.org/financial-assistance-application/'), 'application');
    assert.equal(htmlPolicyUrlProblem('https://x.org/patient-forms'), 'forms');
    assert.equal(htmlPolicyUrlProblem('https://x.org/wp-content/FA-Summary.doc'), 'office document');
    assert.equal(htmlPolicyUrlProblem('https://x.org/price-estimates-and-financial-assistance'), null, 'combined hub is allowed');
    assert.equal(htmlPolicyUrlProblem('https://x.org/billing-insurance-and-medical-records/pay-your-bill/financial-assistance'), null, 'only the last segment counts');
    assert.equal(htmlPolicyUrlProblem('https://x.org/financial-assistance'), null);
    const entry = (sourceUrl) => ({ status: 'html_only', sourceUrl, localPath: null, lastUpdated: null, dateSource: 'none', sha256: null, etag: null, httpStatus: 200, consecutiveFailures: 0, archive: [] });
    const none = { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none', sha256: null, etag: null, httpStatus: null, consecutiveFailures: 0, archive: [] };
    const rec = (url) => ({ id: 'cms-240057', name: 'A', city: 'B', state: 'MN', ownership: 'community', funding: 'non-profit', website: null, type: 'Acute Care', zip: null, cmsId: '240057', hifldId: null, source: 'cms',
      policies: { checkedAt: '2026-12-16T00:00:00.000Z', billingHubUrl: null, systemLevelPolicy: false, fetchStrategy: 'http', accessNotes: null, fap: entry(url), charityCare: none, uninsuredDiscount: none } });
    assert.ok(validateRecord(rec(rx)).some((e) => e.includes('not a policy page')));
    assert.ok(!validateRecord(rec('https://x.org/financial-assistance')).some((e) => e.includes('not a policy page')));
  });

  test('crawl-policies EXCLUDED_DOC_RE and NON_ENGLISH_RE reject camelCase, provider lists, and AGB sheets', () => {
    const rejected = [
      { url: 'https://example.org/docs/BurmeseFinancialAssistanceApplication.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/SpanishFinancialAssistancePolicy.pdf', text: 'Financial Assistance Policy' },
      { url: 'https://example.org/docs/Providers-Not-Covered.pdf', text: 'Financial Assistance Providers' },
      { url: 'https://example.org/docs/_Provider-List_2026.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/provider-exclusion-list.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/CoveredProviders.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/agb-english.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/amt-gen-billed-2026.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/FinancialAssistanceApplication.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/prescription-assistance-program.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/pharmacy-assistance.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/medication-assistance-policy.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/good-faith-estimate-notice.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/no-surprises-act.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/notice-of-privacy-practices.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/hipaa-notice.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/patient-rights-and-responsibilities.pdf', text: 'Financial Assistance' },
      { url: 'https://example.org/docs/medical-records-request.pdf', text: 'Financial Assistance' },
    ];
    for (const item of rejected) {
      assert.equal(classifyPolicyCandidate(item), null, `expected rejected: ${item.url}`);
    }

    const accepted = [
      { url: 'https://example.org/docs/FinancialAssistancePolicy.pdf', text: 'Financial Assistance Policy', kind: 'fap' },
      { url: 'https://example.org/docs/fap-2026.pdf', text: 'Financial Assistance Policy', kind: 'fap' },
      { url: 'https://example.org/docs/charity-care-policy.pdf', text: 'Charity Care Policy', kind: 'charityCare' },
      { url: 'https://example.org/docs/uninsured-discount-policy.pdf', text: 'Uninsured Discount Policy', kind: 'uninsuredDiscount' },
    ];
    for (const item of accepted) {
      const res = classifyPolicyCandidate(item);
      assert.ok(res && res.kind === item.kind, `expected ${item.kind} for ${item.url}, got ${JSON.stringify(res)}`);
    }
  });

  test('audit-blobs classifyPolicyPdfText distinguishes valid FAP, junk categories, and needs_ocr_check', () => {
    const pad = ' Patients and families may review this document for hospital billing information and administrative details provided by the hospital.';
    assert.equal(classifyPolicyPdfText('short scan').classification, 'needs_ocr_check');

    const validFap =
      'Financial Assistance Policy under IRC Section 501(r). Patients with household income at or below 200% of the Federal Poverty Guidelines (FPL) receive 100% Charity Care for emergency medical care and medically necessary services. Eligible patients are never charged more than Amounts Generally Billed (AGB).' +
      pad;
    assert.equal(classifyPolicyPdfText(validFap).classification, 'valid');

    const rxJunk =
      'Prescription Assistance Program Guide. Our pharmacy assistance and medication assistance team helps eligible outpatients obtain free or reduced-cost prescriptions and drug refills through pharmaceutical manufacturer programs.' +
      pad;
    const rxRes = classifyPolicyPdfText(rxJunk);
    assert.equal(rxRes.classification, 'reject_junk');
    assert.ok(rxRes.junkCategories.includes('prescription_pharmacy'));

    const nsaJunk =
      'Your Rights and Protections Against Surprise Medical Bills. Under the No Surprises Act, you have the right to receive a Good Faith Estimate explaining how much your medical care will cost and balance billing protection for out-of-network care.' +
      pad;
    const nsaRes = classifyPolicyPdfText(nsaJunk);
    assert.equal(nsaRes.classification, 'reject_junk');
    assert.ok(nsaRes.junkCategories.includes('price_transparency_nsa'));

    const hipaaJunk =
      'Notice of Privacy Practices under HIPAA. This notice describes how medical information about you may be used and disclosed and how you can get access to this information, including medical records request procedures and patient rights and responsibilities.' +
      pad;
    const hipaaRes = classifyPolicyPdfText(hipaaJunk);
    assert.equal(hipaaRes.classification, 'reject_junk');
    assert.ok(hipaaRes.junkCategories.includes('privacy_admin'));

    const provListJunk =
      'Regional Hospital Financial Assistance Policy Covered Providers. The following list of providers and participating physician practices are covered or not covered when rendering services at our medical center: Dr. Jane Smith, Dr. John Doe, Anesthesia Associates.' +
      pad;
    const provRes = classifyPolicyPdfText(provListJunk);
    assert.equal(provRes.classification, 'reject_junk');
    assert.ok(provRes.junkCategories.includes('provider_list_or_agb_sheet'));

    const blankAppJunk =
      'Financial Assistance Application Form. Please complete all fields: Applicant Signature, Date of Birth, Social Security Number, Employer Name, Monthly Income, Household Members, Marital Status, and attach recent pay stubs and your federal tax return.' +
      pad;
    const appRes = classifyPolicyPdfText(blankAppJunk);
    assert.equal(appRes.classification, 'reject_junk');
    assert.ok(appRes.junkCategories.includes('blank_application'));
    assert.equal(passesStrictFapGate(classifyPolicyPdfText(validFap)), true);
    assert.equal(passesStrictFapGate(rxRes), false);
    assert.equal(passesStrictFapGate(nsaRes), false);
    assert.equal(passesStrictFapGate(hipaaRes), false);
    assert.equal(passesStrictFapGate(provRes), false);
    assert.equal(passesStrictFapGate(appRes), false);
    assert.equal(passesStrictFapGate(classifyPolicyPdfText('short scan')), false);
  });

  test('crawl-policies detects WAF blocks, parked domains, and JS-rendered shells', () => {
    assert.equal(detectWafBlock({ httpStatus: 403, text: '' }), 'waf_403');
    assert.equal(detectWafBlock({ httpStatus: 429, text: '' }), 'rate_limit_429');
    assert.equal(detectWafBlock({ httpStatus: 200, text: '<html><title>Attention Required! | Cloudflare</title></html>' }), 'waf_403');
    assert.equal(detectWafBlock({ httpStatus: 200, text: '<html><body>Access Denied Reference #18.a1b2c3.edgesuite.net</body></html>' }), 'waf_403');
    assert.equal(detectWafBlock({ httpStatus: 200, text: '<html><body><script src="/_Incapsula_Resource"></script></body></html>' }), 'waf_403');
    assert.equal(detectWafBlock({ httpStatus: 200, text: '<html><body><h1>Welcome to Regional Hospital</h1></body></html>' }), null);

    assert.equal(detectParkedDomain({ url: 'https://hospital.org', origDomain: 'hospital.org', errCode: 'ENOTFOUND' }), true);
    assert.equal(detectParkedDomain({ url: 'https://www.hugedomains.com/domain_profile.cfm?d=hospital.org', origDomain: 'hospital.org', text: '' }), true);
    assert.equal(detectParkedDomain({ url: 'https://hospital.org', origDomain: 'hospital.org', text: '<html><body>This domain is for sale. Courtesy of GoDaddy.</body></html>' }), true);
    assert.equal(detectParkedDomain({ url: 'https://hospital.org', origDomain: 'hospital.org', text: '<html><body>Welcome to Community Hospital billing page.</body></html>' }), false);

    assert.equal(detectJsRendered({ url: 'https://www.novanthealth.org', text: '<html></html>', links: Array(30).fill({ url: 'https://a.org', text: 'x' }) }), true);
    assert.equal(detectJsRendered({ url: 'https://www.carilionclinic.org', text: '<html></html>', links: [] }), true);
    assert.equal(detectJsRendered({ url: 'https://example-hospital.org', text: '<html><body><div id="root"></div></body></html>', links: [{ url: 'https://example-hospital.org/a', text: 'Home' }] }), true);
    assert.equal(
      detectJsRendered({
        url: 'https://example-hospital.org',
        text: '<html><body>' + 'Hospital content '.repeat(200) + '</body></html>',
        links: Array.from({ length: 12 }, (_, i) => ({ url: `https://example-hospital.org/p${i}`, text: 'Billing' })),
      }),
      false,
    );
  });

  test('ingest-system-pdf validates %PDF- + content gate, hashes to policies/sha256, and propagates across matching shards', () => {
    const dir = tmp();
    try {
      mkdirSync(join(dir, 'data', 'shards'), { recursive: true });
      const h1 = { ...good(), id: 'cms-010001', website: 'https://www.bannerhealth.com/locations/phoenix', policies: samplePolicies('cms-010001', { fetchStrategy: 'waf_manual', accessNotes: 'waf_403', fap: makePolicyEntry(), charityCare: makePolicyEntry(), uninsuredDiscount: makePolicyEntry() }) };
      const h2 = { ...good(), id: 'cms-010002', name: 'Other Hospital', website: 'https://www.otherhospital.org', policies: samplePolicies('cms-010002', { fap: makePolicyEntry(), charityCare: makePolicyEntry(), uninsuredDiscount: makePolicyEntry() }) };
      const h3 = { ...good(), id: 'cms-030001', state: 'AZ', website: 'https://locations.bannerhealth.com/tucson', policies: samplePolicies('cms-030001', { fetchStrategy: 'waf_manual', accessNotes: 'waf_403', fap: makePolicyEntry(), charityCare: makePolicyEntry(), uninsuredDiscount: makePolicyEntry() }) };
      writeFileSync(join(dir, 'data', 'shards', 'east.json'), JSON.stringify([h1, h2]));
      writeFileSync(join(dir, 'data', 'shards', 'central.json'), JSON.stringify([]));
      writeFileSync(join(dir, 'data', 'shards', 'west.json'), JSON.stringify([h3]));

      // Build a minimal valid PDF with readable BT...ET stream containing 501(r)/FPL/AGB/charity/date text
      const streamBody =
        'BT /F1 12 Tf 72 720 Td (Financial Assistance Policy under IRC Section 501(r). Effective Date: January 15, 2026. ' +
        'Patients at or below 200% of the Federal Poverty Guidelines (FPL) receive 100% Charity Care and Uninsured Discount ' +
        'not exceeding Amounts Generally Billed (AGB) for medically necessary and emergency medical care.) Tj ET';
      const validPdfBuf = Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n` + ' '.repeat(1100) + '\n%%EOF\n',
      );
      const validPdfPath = join(dir, 'banner-fap.pdf');
      writeFileSync(validPdfPath, validPdfBuf);

      const res = ingestSystemPdf({
        rootDir: dir,
        domain: 'bannerhealth.com',
        filePath: validPdfPath,
        sourceUrl: 'https://www.bannerhealth.com/docs/fap-2026.pdf',
        type: 'fap',
      });
      assert.equal(res.matchedCount, 2);
      assert.equal(res.updatedCount, 2);
      assert.equal(res.lastUpdated, '2026-01-15');
      assert.equal(res.dateSource, 'document_text');
      assert.match(res.localPath, /^policies\/sha256\/[0-9a-f]{64}\.pdf$/);

      const eastAfter = JSON.parse(readFileSync(join(dir, 'data', 'shards', 'east.json'), 'utf8'));
      const westAfter = JSON.parse(readFileSync(join(dir, 'data', 'shards', 'west.json'), 'utf8'));
      const updated1 = eastAfter.find((x) => x.id === 'cms-010001');
      const untouched2 = eastAfter.find((x) => x.id === 'cms-010002');
      const updated3 = westAfter.find((x) => x.id === 'cms-030001');
      assert.equal(updated1.policies.systemLevelPolicy, true);
      assert.equal(updated1.policies.fap.status, 'found');
      assert.equal(updated1.policies.fap.localPath, res.localPath);
      assert.equal(updated1.policies.charityCare.status, 'combined_in_fap');
      assert.equal(updated1.policies.uninsuredDiscount.status, 'combined_in_fap');
      assert.equal(updated3.policies.fap.localPath, res.localPath);
      assert.equal(untouched2.policies.fap.status, 'not_found');
      assert.equal(validatePolicyFiles([...eastAfter, ...westAfter], { rootDir: dir }).ok, true);

      // ids filter: only the listed hospital on the domain is touched
      writeFileSync(join(dir, 'data', 'shards', 'east.json'), JSON.stringify([h1, h2]));
      writeFileSync(join(dir, 'data', 'shards', 'west.json'), JSON.stringify([h3]));
      const scoped = ingestSystemPdf({
        rootDir: dir,
        domain: 'bannerhealth.com',
        ids: ['cms-030001'],
        filePath: validPdfPath,
        sourceUrl: 'https://www.bannerhealth.com/docs/fap-2026.pdf',
      });
      assert.equal(scoped.matchedCount, 1);
      const eastScoped = JSON.parse(readFileSync(join(dir, 'data', 'shards', 'east.json'), 'utf8'));
      const westScoped = JSON.parse(readFileSync(join(dir, 'data', 'shards', 'west.json'), 'utf8'));
      assert.equal(eastScoped.find((x) => x.id === 'cms-010001').policies.fap.status, 'not_found');
      assert.equal(westScoped.find((x) => x.id === 'cms-030001').policies.fap.status, 'found');

      // Reject junk PDF (e.g. HIPAA notice)
      const junkStream =
        'BT /F1 12 Tf 72 720 Td (Notice of Privacy Practices under HIPAA. This notice describes medical records request ' +
        'procedures and patient rights and responsibilities at our hospital facility for administrative compliance.) Tj ET';
      const junkPdfPath = join(dir, 'hipaa.pdf');
      writeFileSync(junkPdfPath, Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${junkStream.length} >>\nstream\n${junkStream}\nendstream\nendobj\n` + ' '.repeat(1100) + '\n%%EOF\n'));
      assert.throws(() =>
        ingestSystemPdf({
          rootDir: dir,
          domain: 'bannerhealth.com',
          filePath: junkPdfPath,
          sourceUrl: 'https://www.bannerhealth.com/docs/hipaa.pdf',
        }),
        /content validation gate/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('parseRetryAfterMs and classifyWafDomainSolution follow RFC 9110 and sanctioned queue rules', () => {
    assert.equal(parseRetryAfterMs('5', { maxMs: 10000 }), 5000);
    assert.equal(parseRetryAfterMs('120', { maxMs: 10000 }), 10000);
    assert.equal(parseRetryAfterMs('0', { maxMs: 10000 }), 500);
    const future = new Date(1_700_000_006_000).toUTCString();
    assert.equal(parseRetryAfterMs(future, { maxMs: 10000, nowMs: 1_700_000_000_000 }), 6000);
    assert.equal(parseRetryAfterMs(null, { defaultMs: 2500 }), 2500);

    assert.equal(classifyWafDomainSolution({ count: 1, rateLimit429: 1, states: ['KS'] }).solution, 'polite_retry_429');
    const sys = classifyWafDomainSolution({ count: 14, rateLimit429: 0, states: ['NY'] });
    assert.equal(sys.solution, 'manual_system_ingest');
    assert.deepEqual(sys.secondarySolutions, ['state_registry']);
    assert.equal(classifyWafDomainSolution({ count: 1, rateLimit429: 0, states: ['CA'] }).solution, 'state_registry');
    assert.equal(classifyWafDomainSolution({ count: 1, rateLimit429: 0, states: ['TX'] }).solution, 'manual_single_ingest');
  });
});

test('review filters combine across columns and round trip through URLs', () => {
  const rows = ['August 2026', '2026-04-01', '09/2017', null].map((date, i) => ({
    review: { policy_type: 'Uninsured Discount', effective_or_approval_date: date,
      criteria: { insured_charity_care: { yes_no: i ? 'No' : 'Yes' } } },
  }));
  rows.push({});
  const filters = { 'review.policy_type': 'Uninsured Discount', 'review.effective_or_approval_date': '2026',
    'review.insured_charity_care': 'no' };
  const parsed = logic.parseQueryParams(logic.buildQueryString(filters));
  assert.deepEqual(parsed, { ...logic.DEFAULT_FILTERS, ...filters });
  assert.deepEqual(logic.filterRecords(rows, parsed), [rows[1]]);
  assert.deepEqual(logic.filterRecords(rows, { 'review.insured_charity_care': 'none' }), [rows[4]]);
  assert.deepEqual(logic.parseQueryParams('?review.bad=yes&review.insured_charity_care=maybe'), logic.DEFAULT_FILTERS);
});
