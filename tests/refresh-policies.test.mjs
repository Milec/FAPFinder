import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyVerdict, classifyFetch, planRefresh } from '../scripts/refresh-policies.mjs';
import { sha256Buffer } from '../scripts/validate-data.mjs';

const OLD = 'a'.repeat(64);
const entry = (o = {}) => ({
  status: 'found', sourceUrl: 'https://sys.org/fap.pdf', localPath: `policies/sha256/${OLD}.pdf`, lastUpdated: '2024-01-01',
  dateSource: 'document_text', sha256: OLD, etag: '"v1"', httpStatus: 200, consecutiveFailures: 0, archive: [], ...o,
});
const none = () => ({ status: 'combined_in_fap', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none', sha256: null, etag: null, httpStatus: null, consecutiveFailures: 0, archive: [] });
const rec = (id, strategy = 'playwright', fap = entry()) => ({
  id, name: id, state: 'WA', website: 'https://sys.org/',
  policies: { checkedAt: '2026-01-01T00:00:00.000Z', billingHubUrl: null, systemLevelPolicy: true, fetchStrategy: strategy, accessNotes: null, fap, charityCare: none(), uninsuredDiscount: none() },
});

describe('refresh-policies', () => {
  test('planRefresh fetches a shared system PDF once for every hospital using it', () => {
    const shards = { west: [rec('a'), rec('b'), rec('c', 'http', entry({ sourceUrl: 'https://other.org/x.pdf' }))] };
    const plan = planRefresh(shards);
    assert.equal(plan.size, 2);
    assert.deepEqual(plan.get('https://sys.org/fap.pdf').refs.map((r) => r.idx), [0, 1]);
    assert.equal(planRefresh(shards, { strategy: 'http' }).size, 1);
    assert.equal(planRefresh(shards, { ids: new Set(['b']) }).get('https://sys.org/fap.pdf').refs.length, 1);
  });

  test('classifyFetch: 304 and same-hash are unchanged; challenges are blocked, not retried', () => {
    const job = { etag: '"v1"', sha256: OLD, kinds: new Set(['fap']) };
    assert.equal(classifyFetch(job, { httpStatus: 304, ok: false }).outcome, 'unchanged');
    const buf = Buffer.from('%PDF-1.4 same');
    assert.equal(classifyFetch({ ...job, sha256: sha256Buffer(buf) }, { ok: true, httpStatus: 200, buf }).outcome, 'unchanged');
    assert.equal(classifyFetch(job, { ok: false, httpStatus: 403, text: '<title>Just a moment...</title> cf-chl' }).outcome, 'blocked');
    assert.equal(classifyFetch(job, { ok: false, httpStatus: 404, error: 'HTTP 404' }).outcome, 'failed');
    // A changed FAP that no longer reads as a FAP is not swapped in.
    assert.equal(classifyFetch(job, { ok: true, httpStatus: 200, buf: Buffer.from('%PDF-1.4 nothing here') }).outcome, 'rejected');
  });

  test('applyVerdict keeps found policies on failure and archives the old version on change', () => {
    const shards = { west: [rec('a'), rec('b')] };
    const job = planRefresh(shards).get('https://sys.org/fap.pdf');
    applyVerdict({ job, verdict: { outcome: 'blocked', httpStatus: 403 }, res: {}, shardRecords: shards, rootDir: '/nonexistent', nowIso: '2026-12-17T00:00:00.000Z' });
    assert.equal(shards.west[0].policies.fap.status, 'found');
    assert.equal(shards.west[0].policies.fap.consecutiveFailures, 1);

    const root = mkdtempSync(join(tmpdir(), 'fap-refresh-'));
    const buf = Buffer.from('%PDF-1.4\n% Financial Assistance Policy effective January 1, 2026\n');
    const sha = sha256Buffer(buf);
    applyVerdict({ job, verdict: { outcome: 'changed', httpStatus: 200, etag: '"v2"', sha256: sha }, res: { buf, url: 'https://sys.org/fap.pdf' }, shardRecords: shards, rootDir: root, nowIso: '2026-12-17T00:00:00.000Z' });
    for (const r of shards.west) {
      const f = r.policies.fap;
      assert.equal(f.sha256, sha);
      assert.equal(f.consecutiveFailures, 0);
      assert.deepEqual(f.archive.map((a) => a.sha256), [OLD]);
      assert.equal(r.policies.checkedAt, '2026-12-17T00:00:00.000Z');
    }
    assert.ok(existsSync(join(root, `policies/sha256/${sha}.pdf`)));
  });
});

describe('crawl-policies re-crawl', () => {
  test('a WAF-blocked homepage keeps an already-found policy instead of resetting it to not_found', async () => {
    const { discoverForHospital } = await import('../scripts/crawl-policies.mjs');
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response('<html><title>Just a moment...</title><div id="cf-chl-widget">Checking your browser</div></html>', { status: 403, headers: { 'content-type': 'text/html' } });
    try {
      const r = rec('cms-500001');
      const { policies, resolutionMethod } = await discoverForHospital(r, { rootDir: '/nonexistent', timeoutMs: 3000 });
      assert.equal(resolutionMethod, 'waf_blocked');
      assert.equal(policies.fap.status, 'found');
      assert.equal(policies.fap.sha256, OLD);
      assert.equal(policies.fetchStrategy, 'playwright');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('charity care / uninsured discount inside the FAP', () => {
  test('checkCombinedInFap recognises real free-care wording and ignores look-alikes', async () => {
    const { checkCombinedInFap } = await import('../scripts/crawl-policies.mjs');
    for (const t of [
      'households at or below 200% FPG are eligible for 100% financial assistance',
      'Tidelands Health provides free healthcare to patients at or below 300% of FPL',
      'they could be eligible for 100% adjustment for medically necessary care',
      'Account Balance Adjusted 100% for household income at 100% of FPG',
      'a patient is presumed eligible for charity when adequate information is provided',
      'the patient liability will be $0.',
    ]) assert.equal(checkCombinedInFap(t).charity, true, t);
    for (const t of [
      'Copies of this policy are available free of charge at registration.',
      'See https://example.org/patients/charity/ for the 501(r) charity requirements.',
    ]) assert.equal(checkCombinedInFap(t).charity, false, t);
    assert.equal(checkCombinedInFap('a sliding scale applies to uninsured patients').discount, true);
  });

  test('backfillCombined upgrades not_found only, never downgrades or touches own documents', async () => {
    const { backfillCombined } = await import('../scripts/backfill-combined.mjs');
    const a = rec('cms-1');
    a.policies.charityCare = { ...none(), status: 'not_found' };
    a.policies.uninsuredDiscount = { ...entry({ sourceUrl: 'https://sys.org/ud.pdf' }) };
    const b = rec('cms-2');
    b.policies.charityCare = { ...none(), status: 'not_found' };
    b.policies.uninsuredDiscount = { ...none(), status: 'not_found' };
    const counts = backfillCombined([a, b], { flagsFor: () => ({ charity: true, discount: false }) });
    assert.deepEqual(counts, { charity: 2, discount: 0 });
    assert.equal(a.policies.charityCare.status, 'combined_in_fap');
    assert.equal(a.policies.uninsuredDiscount.status, 'found');
    assert.equal(b.policies.uninsuredDiscount.status, 'not_found');
  });
});

test('refresh: a changed FAP that now covers free care upgrades charityCare not_found -> combined_in_fap', () => {
  const r = rec('cms-3');
  r.policies.charityCare = { ...none(), status: 'not_found' };
  const shards = { west: [r] };
  const job = planRefresh(shards).get('https://sys.org/fap.pdf');
  const obj = (n, body) => n + ' 0 obj\n' + body + '\nendobj\n';
  const content = 'BT /F1 12 Tf 72 720 Td (Patients at or below 200% FPG receive free care.) Tj ET';
  const buf = Buffer.from('%PDF-1.7\n' + obj(1, '<< /Type /Catalog /Pages 2 0 R >>') + obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>') +
    obj(3, '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>') +
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>') +
    '5 0 obj\n<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
  applyVerdict({ job, verdict: { outcome: 'changed', httpStatus: 200, etag: null, sha256: sha256Buffer(buf) }, res: { buf, url: 'https://sys.org/fap.pdf' }, shardRecords: shards, rootDir: mkdtempSync(join(tmpdir(), 'fap-refresh-')), nowIso: '2026-12-17T00:00:00.000Z' });
  assert.equal(shards.west[0].policies.charityCare.status, 'combined_in_fap');
});

test('keepBetterPolicies: a re-crawl never downgrades the stored FAP', async () => {
  const { keepBetterPolicies } = await import('../scripts/crawl-policies.mjs');
  const prev = rec('cms-4').policies;
  const worse = { ...prev, checkedAt: '2026-12-18T00:00:00.000Z', fap: { ...none(), status: 'not_found' } };
  const kept = keepBetterPolicies(prev, worse);
  assert.equal(kept.fap.status, 'found');
  assert.equal(kept.checkedAt, '2026-12-18T00:00:00.000Z');
  const better = { ...prev, fap: entry({ sha256: 'b'.repeat(64) }) };
  assert.equal(keepBetterPolicies({ ...prev, fap: { ...none(), status: 'html_only' } }, better), better);
});
