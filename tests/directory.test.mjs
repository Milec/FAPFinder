import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as logic from '../assets/directory-logic.js';
import { validateRecord, validateRecords, isValidHttpUrl } from '../scripts/validate-data.mjs';
import { dedupe, mergeShards, buildMeta, tidyText } from '../scripts/merge-shards.mjs';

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
    const f = { q: 'va medical', state: 'NY', ownership: 'federal', funding: 'non-profit', website: 'missing' };
    const qs = logic.buildQueryString(f);
    assert.deepEqual(logic.parseQueryParams(qs), f);
    assert.equal(logic.buildQueryString(logic.DEFAULT_FILTERS), '');
    assert.deepEqual(logic.parseQueryParams('?state=zzz1&ownership=evil&website=bogus&funding=profit'), { ...logic.DEFAULT_FILTERS, funding: 'profit' });
    assert.equal(logic.parseQueryParams('?state=ca').state, 'CA');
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

  test('rejects out-of-scope non-S-10 CCNs', () => {
    for (const cmsId of ['452000', '053300', '334000']) {
      assert.ok(validateRecord({ ...good(), cmsId }).some((e) => e.includes('non-S-10')), cmsId);
    }
    assert.ok(!validateRecord({ ...good(), cmsId: '050454' }).some((e) => e.includes('non-S-10')));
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
    assert.equal(name('Brigham And Women\'s Hospital'), "Brigham and Women's Hospital");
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
      assert.deepEqual(Object.keys(meta), ['generatedAt', 'total', 'statesCovered', 'withWebsite', 'byOwnership', 'byFunding', 'sources']);
      assert.equal(meta.total, 7);
      assert.equal(meta.statesCovered, 5);
      assert.equal(meta.withWebsite, 5);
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
