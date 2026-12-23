#!/usr/bin/env node
// Stage 3 of the policy-review workflow: check every review against the schema and its evidence,
// then (with --write) aggregate the accepted reviews into data/policy-reviews.json.
//
//   node scripts/review/validate-reviews.mjs                  # validate all reviews/results/*.json
//   node scripts/review/validate-reviews.mjs --batch reviews/batches/batch-007.txt
//   node scripts/review/validate-reviews.mjs --write          # validate, then write data/policy-reviews.json
//
// A review is accepted only if:
//   - it matches reviews/review.schema.json exactly (no extra keys, enums, required fields),
//   - file_name matches the document, percentage is null when the answer is No,
//   - every Yes (and both red-flag criteria, unless marked silent) has ≥1 evidence quote that occurs
//     verbatim (whitespace/quote-style-insensitive) in reviews/markdown/<docId>.md.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { htmlDocId, pdfDocId } from './build-docs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REV = join(ROOT, 'reviews');

export const CRITERIA = [
  'uninsured_discount_in_fap', 'uninsured_100pct_charity_care', 'uninsured_sliding_scale', 'insured_charity_care',
  'insured_high_medical_cost_hurdle', 'catastrophic_tier_above_fpg', 'presumptive_eligibility',
  'explicit_medicaid_noncovered_los', 'insured_opt_out_red_flag', 'medicare_bad_debt_asset_carveout',
  'covers_physician_services', 'excludes_cash_pay_special_pricing', 'includes_international_patients',
  'default_payment_plan_cap',
];
export const RED_FLAGS = ['insured_opt_out_red_flag', 'medicare_bad_debt_asset_carveout'];
const POLICY_TYPES = ['FAP', 'Uninsured Discount', 'Combined', 'Other'];
/** Allowed `percentage` labels for a Yes on insured_opt_out_red_flag (CRITERIA.md v2). */
export const OPT_OUT_TYPES = ['excludes all insured', 'excludes insured from charity care only', 'excludes insured cost-sharing', 'out-of-network / plan rules only'];

/** Current codebook version, read from the "Codebook version: N" line of reviews/CRITERIA.md. */
export function codebookVersion(root = REV) {
  try {
    const m = readFileSync(join(root, 'CRITERIA.md'), 'utf8').match(/Codebook version:\s*(\d+)/);
    return m ? Number(m[1]) : 1;
  } catch {
    return 1;
  }
}

/** Normalise text for quote matching: unify quotes/dashes/ligatures, drop markdown emphasis, collapse whitespace, lowercase. */
export function normForMatch(s) {
  return String(s)
    .normalize('NFKC')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/[*_`]/g, '')
    .replace(/^#+ /gm, '')
    .replace(/^- /gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Structural check of one review object. Returns a list of error strings. */
export function checkReviewShape(r, { fileName } = {}) {
  const errs = [];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return ['review is not an object'];
  const top = ['file_name', 'policy_type', 'effective_or_approval_date', 'criteria', 'summary'];
  for (const k of Object.keys(r)) if (!top.includes(k)) errs.push(`unexpected key "${k}"`);
  for (const k of top) if (!(k in r)) errs.push(`missing "${k}"`);
  if (fileName && r.file_name !== fileName) errs.push(`file_name must be "${fileName}"`);
  if (!POLICY_TYPES.includes(r.policy_type)) errs.push(`policy_type must be one of ${POLICY_TYPES.join(' | ')}`);
  const d = r.effective_or_approval_date;
  if (!(d === null || (typeof d === 'string' && d.trim().length >= 4))) errs.push('effective_or_approval_date must be a string or null');
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isNaN(Date.parse(d))) errs.push(`invalid date "${d}"`);
  if (typeof r.summary !== 'string' || r.summary.trim().length < 20 || r.summary.length > 900) errs.push('summary must be 20–900 characters');
  const c = r.criteria;
  if (!c || typeof c !== 'object') return [...errs, 'criteria missing'];
  for (const k of Object.keys(c)) if (!CRITERIA.includes(k)) errs.push(`unexpected criterion "${k}"`);
  for (const k of CRITERIA) {
    const a = c[k];
    if (!a || typeof a !== 'object') { errs.push(`missing criterion "${k}"`); continue; }
    for (const kk of Object.keys(a)) if (!['yes_no', 'percentage'].includes(kk)) errs.push(`${k}: unexpected key "${kk}"`);
    if (!['Yes', 'No'].includes(a.yes_no)) errs.push(`${k}: yes_no must be "Yes" or "No"`);
    if (!(a.percentage === null || (typeof a.percentage === 'string' && a.percentage.trim()))) errs.push(`${k}: percentage must be a non-empty string or null`);
    if (a.yes_no === 'No' && a.percentage !== null) errs.push(`${k}: percentage must be null when the answer is No`);
  }
  return errs;
}

/** Evidence check: quotes for Yes answers / red flags must occur in the document text. */
export function checkEvidence(review, evidence, markdown) {
  const errs = [];
  if (!evidence || typeof evidence !== 'object') return ['evidence file missing or not an object'];
  const body = normForMatch(markdown.split('-->').slice(1).join('-->') || markdown);
  const unreadable = evidence.unreadable === true;
  if (unreadable) {
    if (review.policy_type !== 'Other') errs.push('unreadable document must be policy_type "Other"');
    if (CRITERIA.some((k) => review.criteria?.[k]?.yes_no === 'Yes')) errs.push('unreadable document cannot have Yes answers');
    return errs;
  }
  const ev = evidence.criteria || {};
  for (const k of CRITERIA) {
    const ans = review.criteria?.[k]?.yes_no;
    const e = ev[k] || {};
    const quotes = Array.isArray(e.quotes) ? e.quotes : [];
    const needs = ans === 'Yes' || (RED_FLAGS.includes(k) && e.silent !== true);
    if (needs && quotes.length === 0) errs.push(`${k}: ${ans === 'Yes' ? 'Yes' : 'red-flag No'} needs ≥1 evidence quote${ans === 'No' ? ' (or "silent": true)' : ''}`);
    for (const q of quotes) {
      const nq = normForMatch(q);
      if (nq.length < 8 || q.length > 400) errs.push(`${k}: quote must be 8–400 characters`);
      else if (!body.includes(nq)) errs.push(`${k}: quote not found in document: "${q.slice(0, 80)}${q.length > 80 ? '…' : ''}"`);
    }
    if (ans === 'Yes' && e.silent === true) errs.push(`${k}: cannot be both Yes and silent`);
  }
  const opt = review.criteria?.insured_opt_out_red_flag;
  if (opt?.yes_no === 'Yes' && Number(evidence.codebook_version || 1) >= 2 && !OPT_OUT_TYPES.includes(opt.percentage)) {
    errs.push(`insured_opt_out_red_flag: a Yes needs percentage = one of ${OPT_OUT_TYPES.map((t) => `"${t}"`).join(', ')}`);
  }
  return errs;
}

export function validateDoc(docId, { root = REV, version = codebookVersion(root) } = {}) {
  const resPath = join(root, 'results', `${docId}.json`);
  const evPath = join(root, 'evidence', `${docId}.json`);
  const mdPath = join(root, 'markdown', `${docId}.md`);
  if (!existsSync(resPath)) return { docId, status: 'missing', errors: ['no review'] };
  let review;
  let evidence;
  try { review = JSON.parse(readFileSync(resPath, 'utf8')); } catch (e) { return { docId, status: 'invalid', errors: [`results JSON: ${e.message}`] }; }
  try { evidence = JSON.parse(readFileSync(evPath, 'utf8')); } catch (e) { evidence = null; }
  const errors = checkReviewShape(review, { fileName: `${docId}.md` });
  if (!existsSync(mdPath)) errors.push('markdown missing');
  else errors.push(...checkEvidence(review, evidence, readFileSync(mdPath, 'utf8')));
  // A review that is otherwise valid but was written under an older codebook is "stale":
  // it is still published, and make-batches requeues it for a re-check.
  const stale = !errors.length && Number(evidence?.codebook_version || 1) < version;
  return { docId, status: errors.length ? 'invalid' : stale ? 'stale' : 'valid', errors, review, evidence };
}

const ROLE_ORDER = [['fap', 'p'], ['charityCare', 'c'], ['uninsuredDiscount', 'd']];

/**
 * Roll document reviews up to one row per hospital (the site's columns).
 * A criterion is Yes if any of the hospital's documents (FAP, charity care, uninsured discount) says Yes;
 * its percentage comes from the first Yes document in FAP → charity care → discount order.
 * policy_type / effective_or_approval_date come from the FAP review (else the first reviewed document).
 */
export function rollupByHospital(hospitals, reviewsByDocId, docIdFor) {
  const rows = {};
  for (const h of hospitals) {
    const docs = [];
    for (const [key] of ROLE_ORDER) {
      const docId = docIdFor(h.policies?.[key]);
      const r = docId && reviewsByDocId.get(docId);
      if (r && !docs.some((d) => d.docId === docId)) docs.push({ role: key, docId, r });
    }
    if (!docs.length) continue;
    const primary = docs.find((d) => d.role === 'fap') || docs[0];
    const criteria = {};
    for (const k of CRITERIA) {
      const yes = docs.find((d) => d.r.criteria[k].yes_no === 'Yes');
      criteria[k] = yes ? { yes_no: 'Yes', percentage: yes.r.criteria[k].percentage } : { yes_no: 'No', percentage: null };
    }
    rows[h.id] = {
      policy_type: primary.r.policy_type,
      effective_or_approval_date: primary.r.effective_or_approval_date,
      criteria,
      docs: docs.map((d) => ({ role: d.role, docId: d.docId })),
    };
  }
  return rows;
}

const compactAnswers = (criteria) =>
  CRITERIA.map((k) => (criteria[k].yes_no === 'Yes' ? (criteria[k].percentage ? `Y:${criteria[k].percentage}` : 'Y') : 'N'));

/** Compact per-hospital row for the site: { t, d, c: ["Y:<percentage>" | "Y" | "N" …in CRITERIA order], docs }. */
export function compactRow(row) {
  return {
    t: row.policy_type,
    d: row.effective_or_approval_date,
    c: compactAnswers(row.criteria),
    docs: row.docs.map((d) => d.docId),
  };
}

/** Return a function giving the page a quote starts on: a number, null when the text has no pages, undefined when the quote is absent. */
export function quoteLocator(markdown) {
  const body = markdown.split('-->').slice(1).join('-->') || markdown;
  let text = '';
  const starts = [];
  for (const part of body.split(/^(?=## Page \d+\s*$)/m)) {
    const page = part.match(/^## Page (\d+)/);
    const norm = normForMatch(part);
    if (!norm) continue;
    if (text) text += ' ';
    starts.push({ at: text.length, page: page ? Number(page[1]) : null });
    text += norm;
  }
  return (quote) => {
    const at = text.indexOf(normForMatch(quote));
    return at < 0 ? undefined : starts.findLast((s) => s.at <= at).page;
  };
}

/** Evidence for one document in the site's format: { t, href, kind, a, type, e, unreadable? }. Quotes not found in the text are dropped. */
export function siteEvidence(review, evidence, markdown, doc = {}) {
  const locate = quoteLocator(markdown);
  const pairs = (quotes) => (Array.isArray(quotes) ? quotes : []).map((q) => [q, locate(q)]).filter(([, page]) => page !== undefined);
  const e = {};
  for (const k of CRITERIA) {
    const src = evidence?.criteria?.[k];
    const found = pairs(src?.quotes);
    if (found.length) e[k] = found;
    else if (src?.silent === true) e[k] = 'silent';
  }
  return {
    t: review.policy_type,
    href: (doc.kind === 'pdf' ? doc.local_path : doc.source_url) || doc.source_url || null,
    kind: doc.kind ?? null,
    a: compactAnswers(review.criteria),
    type: pairs(evidence?.policy_type?.quotes),
    e,
    ...(evidence?.unreadable === true ? { unreadable: true } : {}),
  };
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const batchFile = args.includes('--batch') ? args[args.indexOf('--batch') + 1] : null;
  const queue = JSON.parse(readFileSync(join(REV, 'queue.json'), 'utf8')).documents;
  const byId = new Map(queue.map((d) => [d.docId, d]));
  const reviewable = queue.filter((d) => d.status === 'ready' || d.status === 'no_text');
  const ids = batchFile
    ? readFileSync(resolve(batchFile), 'utf8').split(/\s+/).filter(Boolean)
    : [...new Set([...reviewable.map((d) => d.docId), ...(existsSync(join(REV, 'results')) ? readdirSync(join(REV, 'results')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [])])].sort();

  const results = ids.map((id) => validateDoc(id));
  const count = (s) => results.filter((r) => r.status === s).length;
  for (const r of results.filter((x) => x.status === 'invalid')) {
    console.log(`✗ ${r.docId}`);
    for (const e of r.errors.slice(0, 12)) console.log(`    ${e}`);
  }
  console.log(`reviews: ${count('valid')} valid, ${count('stale')} stale, ${count('invalid')} invalid, ${count('missing')} missing (of ${ids.length})`);

  if (write) {
    const valid = results.filter((r) => r.status === 'valid' || r.status === 'stale');
    const out = {
      generated_at: new Date().toISOString(),
      criteria: CRITERIA,
      documents: valid.map((r) => {
        const d = byId.get(r.docId) || {};
        return {
          docId: r.docId,
          kind: d.kind ?? null,
          source_url: d.source_url ?? null,
          local_path: d.local_path ?? null,
          hospital_ids: d.hospital_ids ?? [],
          reviewer: r.evidence?.reviewer ?? null,
          reviewed_at: r.evidence?.reviewed_at ?? null,
          ...r.review,
        };
      }),
    };
    writeFileSync(join(ROOT, 'data', 'policy-reviews.json'), JSON.stringify(out, null, 1) + '\n');
    const hospitals = JSON.parse(readFileSync(join(ROOT, 'data', 'hospitals.json'), 'utf8'));
    const reviews = new Map(valid.map((r) => [r.docId, r.review]));
    const docIdFor = (e) => (!e ? null : e.status === 'found' && e.sha256 ? pdfDocId(e.sha256) : e.status === 'html_only' && e.sourceUrl ? htmlDocId(e.sourceUrl) : null);
    const rows = rollupByHospital(Array.isArray(hospitals) ? hospitals : hospitals.hospitals, reviews, docIdFor);
    const used = new Set(Object.values(rows).flatMap((row) => row.docs.map((d) => d.docId)));
    const shown = valid.filter((r) => used.has(r.docId));
    const summaries = Object.fromEntries(shown.map((r) => [r.docId, r.review.summary]));
    const documents = Object.fromEntries(shown.map((r) =>
      [r.docId, siteEvidence(r.review, r.evidence, readFileSync(join(REV, 'markdown', `${r.docId}.md`), 'utf8'), byId.get(r.docId))]));
    writeFileSync(join(ROOT, 'data', 'review-evidence.json'), JSON.stringify({ generated_at: out.generated_at, criteria: CRITERIA, documents }) + '\n');
    writeFileSync(join(ROOT, 'data', 'hospital-reviews.json'), JSON.stringify({ generated_at: out.generated_at, format: 'compact-v1', criteria: CRITERIA, summaries, hospitals: Object.fromEntries(Object.entries(rows).map(([id, r]) => [id, compactRow(r)])) }) + '\n');
    console.log(`wrote data/policy-reviews.json (${valid.length} documents), data/hospital-reviews.json (${Object.keys(rows).length} hospitals) and data/review-evidence.json (${shown.length} documents)`);
  }
  if (count('invalid') && !write) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
