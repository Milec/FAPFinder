import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectDocuments, pdfDocId, htmlDocId, pdfPageToMarkdown, pdfToMarkdown, documentTextLength, looksReadable } from '../scripts/review/build-docs.mjs';
import { CRITERIA, checkReviewShape, checkEvidence, normForMatch, validateDoc, rollupByHospital, compactRow, quoteLocator, siteEvidence } from '../scripts/review/validate-reviews.mjs';
import { planBatches } from '../scripts/review/make-batches.mjs';
import { answerEvidence, parseQueryParams, DEFAULT_FILTERS, attachReviews, reviewValue, hasReviewRedFlag, matchesPolicyFilter, sortRecords, toCSV, CSV_COLUMNS, REVIEW_CSV_COLUMNS, REVIEW_COLUMNS } from '../assets/directory-logic.js';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function review(overrides = {}, yes = {}) {
  const criteria = Object.fromEntries(CRITERIA.map((k) => [k, { yes_no: 'No', percentage: null }]));
  for (const [k, pct] of Object.entries(yes)) criteria[k] = { yes_no: 'Yes', percentage: pct };
  return { file_name: 'p-aaaaaaaaaaaaaaaa.md', policy_type: 'FAP', effective_or_approval_date: '2025-01-01', criteria, summary: 'A test summary of the policy document.', ...overrides };
}

test('collectDocuments dedupes shared PDFs and HTML pages and records roles/hospitals', () => {
  const hospitals = [
    { id: 'h1', policies: { fap: { status: 'found', localPath: 'policies/sha256/a.pdf', sha256: SHA_A, sourceUrl: 'https://x/a.pdf' }, charityCare: { status: 'combined_in_fap' }, uninsuredDiscount: { status: 'html_only', sourceUrl: 'https://x/d' } } },
    { id: 'h2', policies: { fap: { status: 'found', localPath: 'policies/sha256/a.pdf', sha256: SHA_A }, charityCare: { status: 'found', localPath: 'policies/sha256/b.pdf', sha256: SHA_B }, uninsuredDiscount: { status: 'not_found' } } },
    { id: 'h3' },
  ];
  const docs = collectDocuments(hospitals);
  assert.equal(docs.length, 3);
  const a = docs.find((d) => d.docId === pdfDocId(SHA_A));
  assert.deepEqual(a.hospital_ids, ['h1', 'h2']);
  assert.deepEqual(a.roles, ['FAP']);
  assert.equal(a.file_name, `${pdfDocId(SHA_A)}.md`);
  const h = docs.find((d) => d.docId === htmlDocId('https://x/d'));
  assert.equal(h.kind, 'html');
  assert.deepEqual(h.roles, ['Uninsured Discount']);
});

test('pdfPageToMarkdown breaks before section labels without splitting multi-word labels', () => {
  const md = pdfPageToMarkdown('Intro text. REPLACES POLICY DATED: 1/1/2020 APPROVED: 2/2/2023 • first • second');
  assert.match(md, /^REPLACES POLICY DATED: 1\/1\/2020$/m);
  assert.match(md, /^APPROVED: 2\/2\/2023$/m);
  assert.match(md, /^- first$/m);
});

test('checkReviewShape enforces the exact schema', () => {
  assert.deepEqual(checkReviewShape(review(), { fileName: 'p-aaaaaaaaaaaaaaaa.md' }), []);
  const bad = review({ policy_type: 'Policy', extra: 1 });
  bad.criteria.insured_charity_care = { yes_no: 'No', percentage: '200% FPG' };
  delete bad.criteria.default_payment_plan_cap;
  const errs = checkReviewShape(bad, { fileName: 'p-aaaaaaaaaaaaaaaa.md' }).join('\n');
  assert.match(errs, /unexpected key "extra"/);
  assert.match(errs, /policy_type must be/);
  assert.match(errs, /insured_charity_care: percentage must be null when the answer is No/);
  assert.match(errs, /missing criterion "default_payment_plan_cap"/);
});

test('checkEvidence accepts verbatim quotes (whitespace/quote-insensitive) and rejects invented ones', () => {
  const md = '# x\n\n<!-- extracted -->\n## Page 1\n\nPatients at or below 200% of the FPL receive a 100% discount. Insured patients ’ deductibles are eligible.';
  const r = review({}, { uninsured_100pct_charity_care: '200% FPG' });
  const good = { criteria: { uninsured_100pct_charity_care: { quotes: ['at or below  200% of the FPL receive\na 100% discount'] }, insured_opt_out_red_flag: { quotes: ["Insured patients ' deductibles are eligible"] }, medicare_bad_debt_asset_carveout: { quotes: [], silent: true } } };
  assert.deepEqual(checkEvidence(r, good, md), []);
  const invented = { criteria: { uninsured_100pct_charity_care: { quotes: ['at or below 250% of the FPL receive free care'] }, insured_opt_out_red_flag: { quotes: [] }, medicare_bad_debt_asset_carveout: { silent: true } } };
  const errs = checkEvidence(r, invented, md).join('\n');
  assert.match(errs, /quote not found/);
  assert.match(errs, /insured_opt_out_red_flag: red-flag No needs/);
});

test('unreadable documents must be Other with no Yes answers', () => {
  assert.deepEqual(checkEvidence(review({ policy_type: 'Other' }), { unreadable: true }, ''), []);
  assert.equal(checkEvidence(review({}, { presumptive_eligibility: null }), { unreadable: true }, '').length, 2);
});

test('validateDoc reads results/evidence/markdown from a reviews folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'fapx-rev-'));
  for (const d of ['results', 'evidence', 'markdown']) mkdirSync(join(root, d));
  writeFileSync(join(root, 'markdown', 'p-aaaaaaaaaaaaaaaa.md'), '# h\n-->\nFree care for incomes at or below 200% of FPL.');
  writeFileSync(join(root, 'results', 'p-aaaaaaaaaaaaaaaa.json'), JSON.stringify(review({}, { uninsured_100pct_charity_care: '200% FPG' })));
  writeFileSync(join(root, 'evidence', 'p-aaaaaaaaaaaaaaaa.json'), JSON.stringify({ criteria: { uninsured_100pct_charity_care: { quotes: ['at or below 200% of FPL'] }, insured_opt_out_red_flag: { silent: true }, medicare_bad_debt_asset_carveout: { silent: true } } }));
  assert.equal(validateDoc('p-aaaaaaaaaaaaaaaa', { root }).status, 'valid');
  assert.equal(validateDoc('p-bbbbbbbbbbbbbbbb', { root }).status, 'missing');
});

test('normForMatch unifies quotes, dashes and markdown markers', () => {
  assert.equal(normForMatch('**Line 20**—“uninsured”\n- item'), normForMatch('Line 20-"uninsured" item'));
});

test('planBatches puts the most-shared documents first and respects size limits', () => {
  const docs = [
    { docId: 'p-1', hospital_ids: ['a'], chars: 10000 },
    { docId: 'p-2', hospital_ids: ['a', 'b', 'c'], chars: 10000 },
    { docId: 'p-3', hospital_ids: ['a', 'b'], chars: 500000 },
  ];
  const b = planBatches(docs, { maxDocs: 2, maxChars: 400000 });
  assert.deepEqual(b.map((x) => x.map((d) => d.docId)), [['p-2'], ['p-3'], ['p-1']]);
});

test('rollupByHospital: Yes if any document says Yes; FAP supplies type/date; percentage from first Yes', () => {
  const fap = review({}, { uninsured_100pct_charity_care: '200% FPG' });
  const disc = review({ policy_type: 'Uninsured Discount', effective_or_approval_date: '2020-01-01' }, { uninsured_discount_in_fap: '40%', uninsured_100pct_charity_care: '150% FPG' });
  const hospitals = [{ id: 'h1', policies: { fap: { status: 'found', sha256: SHA_A }, uninsuredDiscount: { status: 'found', sha256: SHA_B } } }, { id: 'h2', policies: { fap: { status: 'not_found' } } }];
  const reviews = new Map([[pdfDocId(SHA_A), fap], [pdfDocId(SHA_B), disc]]);
  const rows = rollupByHospital(hospitals, reviews, (e) => (e?.status === 'found' ? pdfDocId(e.sha256) : null));
  assert.deepEqual(Object.keys(rows), ['h1']);
  assert.equal(rows.h1.policy_type, 'FAP');
  assert.equal(rows.h1.effective_or_approval_date, '2025-01-01');
  assert.deepEqual(rows.h1.criteria.uninsured_100pct_charity_care, { yes_no: 'Yes', percentage: '200% FPG' });
  assert.deepEqual(rows.h1.criteria.uninsured_discount_in_fap, { yes_no: 'Yes', percentage: '40%' });
  const c = compactRow(rows.h1);
  assert.equal(c.c[CRITERIA.indexOf('uninsured_discount_in_fap')], 'Y:40%');
  assert.equal(c.c[CRITERIA.indexOf('default_payment_plan_cap')], 'N');
});

test('site: compact rows expand, filter, sort and export as review columns', () => {
  const c = CRITERIA.map(() => 'N');
  c[CRITERIA.indexOf('uninsured_100pct_charity_care')] = 'Y:200% FPG';
  c[CRITERIA.indexOf('insured_opt_out_red_flag')] = 'Y';
  const data = { criteria: CRITERIA, hospitals: { h1: { t: 'FAP', d: '2025-01-01', c, docs: ['p-x'] } } };
  const recs = [
    { id: 'h1', name: 'A', state: 'TX', city: 'X', policies: { checkedAt: '2026-01-01', fap: { status: 'found' } } },
    { id: 'h2', name: 'B', state: 'TX', city: 'Y', policies: { checkedAt: '2026-01-01', fap: { status: 'not_found' } } },
  ];
  assert.equal(attachReviews(recs, data), 1);
  assert.deepEqual(reviewValue(recs[0], 'uninsured_100pct_charity_care'), { state: 'yes', text: 'Yes', detail: '200% FPG' });
  assert.equal(reviewValue(recs[0], 'policy_type').text, 'FAP');
  assert.equal(reviewValue(recs[1], 'insured_charity_care').state, 'none');
  assert.equal(hasReviewRedFlag(recs[0]), true);
  assert.equal(matchesPolicyFilter(recs[0], 'review_red_flag'), true);
  assert.equal(matchesPolicyFilter(recs[1], 'reviewed'), false);
  assert.deepEqual(sortRecords(recs, 'review.uninsured_100pct_charity_care', 'asc').map((r) => r.id), ['h1', 'h2']);
  assert.equal(REVIEW_CSV_COLUMNS.length, REVIEW_COLUMNS.length);
  const csv = toCSV(recs, [...CSV_COLUMNS, ...REVIEW_CSV_COLUMNS]).split('\r\n');
  assert.match(csv[0], /review\.uninsured_100pct_charity_care/);
  assert.match(csv[1], /Yes \(200% FPG\)/);
});

test('codebook v2: opt-out Yes needs a type; older-version reviews are stale but still publishable', () => {
  const md = '# x\n-->\nThe patient has any third-party insurance coverage and is excluded from this policy.';
  const r = review({}, { insured_opt_out_red_flag: null });
  const ev = { codebook_version: 2, criteria: { insured_opt_out_red_flag: { quotes: ['has any third-party insurance coverage'] }, medicare_bad_debt_asset_carveout: { silent: true } } };
  assert.match(checkEvidence(r, ev, md).join('\n'), /needs percentage = one of/);
  r.criteria.insured_opt_out_red_flag.percentage = 'excludes all insured';
  assert.deepEqual(checkEvidence(r, ev, md), []);
  r.criteria.insured_opt_out_red_flag.percentage = 'excludes insured from charity care only';
  assert.deepEqual(checkEvidence(r, ev, md), []);
  assert.deepEqual(checkEvidence(review({}, { insured_opt_out_red_flag: null }), { ...ev, codebook_version: 1 }, md), []);

  const root = mkdtempSync(join(tmpdir(), 'fapx-rev-'));
  for (const d of ['results', 'evidence', 'markdown']) mkdirSync(join(root, d));
  writeFileSync(join(root, 'CRITERIA.md'), '**Codebook version: 2**\n');
  writeFileSync(join(root, 'markdown', 'p-aaaaaaaaaaaaaaaa.md'), md);
  writeFileSync(join(root, 'results', 'p-aaaaaaaaaaaaaaaa.json'), JSON.stringify(review()));
  writeFileSync(join(root, 'evidence', 'p-aaaaaaaaaaaaaaaa.json'), JSON.stringify({ codebook_version: 1, criteria: { insured_opt_out_red_flag: { silent: true }, medicare_bad_debt_asset_carveout: { silent: true } } }));
  assert.equal(validateDoc('p-aaaaaaaaaaaaaaaa', { root }).status, 'stale');
  writeFileSync(join(root, 'evidence', 'p-aaaaaaaaaaaaaaaa.json'), JSON.stringify({ codebook_version: 2, criteria: { insured_opt_out_red_flag: { silent: true }, medicare_bad_debt_asset_carveout: { silent: true } } }));
  assert.equal(validateDoc('p-aaaaaaaaaaaaaaaa', { root }).status, 'valid');
});

const EMPTY_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
const FALLBACK_DOC = { docId: 'p-1', file_name: 'p-1.md', kind: 'pdf', source_url: 'https://x.org/a.pdf', local_path: 'a.pdf', sha256: '1', roles: ['FAP'], hospital_ids: ['h'] };
const PROSE = 'The hospital is committed to care for all of the patients in the community and offers a discount to those with income below the limit. ';

test('pdfToMarkdown falls back to pdftotext when the built-in reader finds no text', () => {
  const r = pdfToMarkdown(FALLBACK_DOC, EMPTY_PDF, { fallback: () => [PROSE.repeat(4), 'Second page of the policy'] });
  assert.equal(r.pages, 2);
  assert.match(r.md, /## Page 1\n\nThe hospital is committed/);
  assert.match(r.md, /## Page 2\n\nSecond page/);
  assert.equal(r.fallbackMissing, false);
});

test('pdfToMarkdown rejects garbled fallback text and reports a missing pdftotext', () => {
  const garbled = pdfToMarkdown(FALLBACK_DOC, EMPTY_PDF, { fallback: () => ['9GFG=T=HG> bZ_L[U qrst '.repeat(100)] });
  assert.doesNotMatch(garbled.md, /9GFG/);
  assert.equal(documentTextLength(garbled.md), 0);
  assert.equal(pdfToMarkdown(FALLBACK_DOC, EMPTY_PDF, { fallback: () => null }).fallbackMissing, true);
});

test('documentTextLength ignores page markers and empty-page notes; looksReadable needs prose', () => {
  const pages = Array.from({ length: 34 }, (_, i) => `## Page ${i + 1}\n\n*[no extractable text on this page]*`).join('\n\n');
  assert.equal(documentTextLength(`# x\n<!-- note -->\n${pages}\n`), 0);
  assert.equal(looksReadable(PROSE.repeat(4)), true);
  assert.equal(looksReadable('one two'), false);
});

const MD = 'header -->\n## Page 1\n\nUninsured patients get free care\n\n## Page 2\n\nat or below 200% FPG. **Copays** are covered.';

test('quoteLocator finds the page a quote starts on', () => {
  const at = quoteLocator(MD);
  assert.equal(at('uninsured patients get'), 1);
  assert.equal(at('Copays are covered.'), 2);
  assert.equal(at('not in the policy'), undefined);
  assert.equal(quoteLocator('header -->\nWeb page text')('page text'), null);
});

test('site: answers trace back to the documents and passages behind them', () => {
  const fap = review({}, { uninsured_100pct_charity_care: '200% FPG' });
  const disc = review({ policy_type: 'Uninsured Discount' }, { uninsured_discount_in_fap: '40%' });
  const documents = {
    'p-1': siteEvidence(fap, { policy_type: { quotes: ['get free care', 'invented quote'] }, criteria: { uninsured_100pct_charity_care: { quotes: ['Uninsured patients get free care'] }, insured_opt_out_red_flag: { silent: true } } }, MD, { kind: 'pdf', local_path: 'policies/a.pdf' }),
    'p-2': siteEvidence(disc, { criteria: { uninsured_discount_in_fap: { quotes: ['Copays are covered'] } } }, MD, { kind: 'html', source_url: 'https://x/d' }),
  };
  const data = { criteria: CRITERIA, documents };
  const c = CRITERIA.map((k) => (k === 'uninsured_100pct_charity_care' ? 'Y:200% FPG' : k === 'uninsured_discount_in_fap' ? 'Y:40%' : 'N'));
  const rec = { id: 'h1', name: 'A' };
  attachReviews([rec], { criteria: CRITERIA, summaries: { 'p-1': 'First.', 'p-2': 'Second.' }, hospitals: { h1: { t: 'FAP', d: null, c, docs: ['p-1', 'p-2'] } } });

  assert.deepEqual(answerEvidence(rec, 'uninsured_100pct_charity_care', data).map((d) => [d.docId, d.quotes]), [['p-1', [{ text: 'Uninsured patients get free care', page: 1 }]]]);
  assert.deepEqual(answerEvidence(rec, 'uninsured_discount_in_fap', data).map((d) => [d.docId, d.href, d.answer.percentage]), [['p-2', 'https://x/d', '40%']]);
  assert.deepEqual(answerEvidence(rec, 'insured_opt_out_red_flag', data).map((d) => d.note), ['silent', 'none']);
  // Quotes that are not in the policy text are never shown.
  assert.deepEqual(answerEvidence(rec, 'policy_type', data).map((d) => d.quotes), [[{ text: 'get free care', page: 1 }]]);

  assert.equal(REVIEW_COLUMNS.at(-1).key, 'summary');
  assert.equal(reviewValue(rec, 'summary').text, 'First.\n\nSecond.');
  assert.deepEqual(parseQueryParams('?review.summary=none'), DEFAULT_FILTERS);
});
