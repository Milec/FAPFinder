// Pure, DOM-free directory logic shared by the browser UI (assets/app.js)
// and the Node test suite (tests/directory.test.mjs).

export const OWNERSHIP_VALUES = ['community', 'federal', 'state'];
export const FUNDING_VALUES = ['non-profit', 'profit'];
export const WEBSITE_VALUES = ['all', 'has', 'missing'];
export const POLICY_VALUES = ['all', 'checked', 'has_fap', 'missing_fap', 'has_discount', 'undated_outdated', 'link_errors', 'reviewed', 'review_red_flag'];

/**
 * Policy-review columns (data/hospital-reviews.json, built by scripts/review/validate-reviews.mjs --write).
 * Criterion meanings: reviews/CRITERIA.md; `help` is the plain-language version shown with the evidence. `redFlag` columns highlight a Yes as a problem.
 */
export const REVIEW_COLUMNS = Object.freeze([
  { key: 'policy_type', label: 'Policy type', short: 'Type',
    help: 'FAP: a financial assistance or charity care policy. Combined: also has a discount for uninsured patients whatever their income. Uninsured Discount: only a self-pay discount policy. Other: anything else, such as a summary, form or web page.' },
  { key: 'effective_or_approval_date', label: 'Policy effective / approval date', short: 'Policy date' },
  { key: 'uninsured_discount_in_fap', label: 'Uninsured discount in FAP', short: 'Uninsured discount',
    help: 'Yes means the policy itself gives uninsured patients a general discount. A discount only for patients who qualify for assistance does not count.' },
  { key: 'uninsured_100pct_charity_care', label: 'Free (100%) charity care for uninsured', short: '100% charity',
    help: 'Yes means uninsured patients below an income limit get free care.' },
  { key: 'uninsured_sliding_scale', label: 'Income-tiered partial discount (sliding scale)', short: 'Sliding scale',
    help: 'Yes means uninsured patients get at least one partial discount that depends on income.' },
  { key: 'insured_charity_care', label: 'Charity care for insured patients', short: 'Insured charity',
    help: 'Yes means insured patients can get help with what they still owe, such as deductibles and copays.' },
  { key: 'insured_high_medical_cost_hurdle', label: 'Insured patients must exceed a medical-cost hurdle', short: 'Insured cost hurdle',
    help: 'Yes means insured patients qualify only if their medical bills pass a set amount or share of income.' },
  { key: 'catastrophic_tier_above_fpg', label: 'Catastrophic / medical-indigence tier above the FPG ceiling', short: 'Catastrophic tier',
    help: 'Yes means patients above the usual income limit can get help when their bills pass a defined threshold.' },
  { key: 'presumptive_eligibility', label: 'Presumptive eligibility', short: 'Presumptive',
    help: 'Yes means the hospital can approve patients without a full application, for example because they are on Medicaid.' },
  { key: 'explicit_medicaid_noncovered_los', label: 'Explicitly covers Medicaid non-covered services / length-of-stay days', short: 'Medicaid non-covered / LOS',
    help: 'Yes means the policy says charity care covers services or extra days that Medicaid does not pay for.' },
  { key: 'insured_opt_out_red_flag', label: 'Red flag: insured patients excluded / opt-out', short: 'Insured opt-out ⚑', redFlag: true,
    help: 'Yes means the policy excludes some or all insured patients, their cost-sharing, or patients who choose not to use their insurance.' },
  { key: 'medicare_bad_debt_asset_carveout', label: 'Red flag: Medicare bad-debt asset-test carve-out (42 CFR 413.89)', short: 'Medicare asset carve-out ⚑', redFlag: true,
    help: 'Yes means the policy sets special asset or bad-debt rules for Medicare patients.' },
  { key: 'covers_physician_services', label: 'Covers physician / professional services', short: 'Physicians',
    help: 'Yes means the policy says it covers physicians or other professionals.' },
  { key: 'excludes_cash_pay_special_pricing', label: 'Cash-pay / prompt-pay pricing kept separate from FAP', short: 'Cash-pay excluded',
    help: 'Yes means cash-pay, prompt-pay or package prices are kept separate from financial assistance.' },
  { key: 'includes_international_patients', label: 'International (non-U.S.) patients eligible', short: 'International',
    help: 'Yes means people who live outside the U.S. can qualify, even if only in some cases.' },
  { key: 'default_payment_plan_cap', label: 'Payment-plan cap or standard terms', short: 'Payment-plan cap',
    help: 'Yes means payment plans have a set limit or standard terms.' },
  { key: 'summary', label: "Reviewer's summary", short: 'Summary' },
]);
const REVIEW_KEYS = new Set(REVIEW_COLUMNS.map((c) => c.key));
export const REVIEW_SORT_PREFIX = 'review.';

/** Attach per-hospital review rows ({ hospitals: { [id]: row } }) as `record.review`. Returns how many matched. */
export function attachReviews(records, data) {
  const rows = data?.hospitals || {};
  const keys = Array.isArray(data?.criteria) ? data.criteria : [];
  let n = 0;
  for (const r of records) {
    r.review = expandReviewRow(rows[r.id], keys, data?.summaries);
    if (r.review) n++;
  }
  return n;
}

/** One review cell: { state: 'yes' | 'no' | 'text' | 'none', text, detail }. */
export function reviewValue(record, key) {
  const rv = record?.review;
  if (!rv) return { state: 'none', text: '', detail: '' };
  if (key === 'policy_type' || key === 'effective_or_approval_date' || key === 'summary') {
    const v = rv[key];
    return v ? { state: 'text', text: String(v), detail: '' } : { state: 'none', text: '', detail: '' };
  }
  const a = rv.criteria?.[key];
  if (!a) return { state: 'none', text: '', detail: '' };
  return a.yes_no === 'Yes' ? { state: 'yes', text: 'Yes', detail: a.percentage || '' } : { state: 'no', text: 'No', detail: '' };
}

/** Match the year across ISO dates, month names and numeric U.S. dates. */
export function reviewFilterValue(record, key) {
  const value = reviewValue(record, key);
  if (value.state !== 'text') return value.state;
  if (key === 'effective_or_approval_date') return value.text.match(/\b(?:19|20)\d{2}\b/)?.[0] || 'undated';
  return value.text;
}

function reviewFilters(filters) {
  return REVIEW_COLUMNS.filter(({ key }) => {
    if (key === 'summary') return false;
    const value = filters[REVIEW_SORT_PREFIX + key];
    if (!value || value === 'all') return false;
    if (value === 'none') return true;
    if (key === 'policy_type') return /^[a-zA-Z -]{1,60}$/.test(value);
    if (key === 'effective_or_approval_date') return /^(?:undated|(?:19|20)\d{2})$/.test(value);
    return value === 'yes' || value === 'no';
  });
}

/** Expand a compact row ({ t, d, c: ["Y:pct" | "Y" | "N"], docs }) into { policy_type, effective_or_approval_date, criteria, docs }. */
export function expandReviewRow(row, keys, summaries = {}) {
  if (!row) return null;
  if (!Array.isArray(row.c)) return row; // already expanded
  const criteria = {};
  keys.forEach((k, i) => { criteria[k] = expandAnswer(row.c[i]); });
  const docs = row.docs || [];
  const summary = docs.map((id) => summaries[id]).filter(Boolean).join('\n\n') || null;
  return { policy_type: row.t ?? null, effective_or_approval_date: row.d ?? null, criteria, docs, summary };
}

function expandAnswer(value) {
  const v = String(value ?? 'N');
  return v.startsWith('Y') ? { yes_no: 'Yes', percentage: v.length > 2 ? v.slice(2) : null } : { yes_no: 'No', percentage: null };
}

/**
 * The documents and passages behind one review answer, from data/review-evidence.json.
 * A Yes lists the documents that say Yes, a No lists every reviewed document, and the type comes from the first (primary) document.
 * Returns [{ docId, type, href, kind, answer, quotes: [{ text, page }], note }]; `note` is 'unreadable', 'silent', 'none' or null.
 */
export function answerEvidence(record, key, data) {
  const isType = key === 'policy_type';
  const wanted = record?.review?.criteria?.[key]?.yes_no;
  const col = data?.criteria?.indexOf(key) ?? -1;
  const out = [];
  for (const docId of (record?.review?.docs || []).slice(0, isType ? 1 : undefined)) {
    const doc = data?.documents?.[docId];
    if (!doc) continue;
    const answer = isType ? { yes_no: doc.t, percentage: null } : expandAnswer(doc.a[col]);
    if (!isType && wanted === 'Yes' && answer.yes_no !== 'Yes') continue;
    const found = isType ? doc.type : doc.e[key];
    const quotes = Array.isArray(found) ? found.map(([text, page]) => ({ text, page })) : [];
    const note = quotes.length ? null : doc.unreadable ? 'unreadable' : found === 'silent' ? 'silent' : 'none';
    out.push({ docId, type: doc.t, href: doc.href, kind: doc.kind, answer, quotes, note });
  }
  return out;
}

export function hasReviewRedFlag(record) {
  return REVIEW_COLUMNS.some((c) => c.redFlag && reviewValue(record, c.key).state === 'yes');
}
export const POLICY_FILTER_VALUES = POLICY_VALUES;
export const PAGE_SIZES = [50, 100, 250];
export const SORT_KEYS = ['name', 'cmsId', 'city', 'state', 'ownership', 'funding', 'system', 'website', 'policies'];
/** `system` filter value matching hospitals not grouped with any other hospital. */
export const INDEPENDENT_SYSTEM = 'independent';

export const DEFAULT_FILTERS = Object.freeze({
  q: '',
  state: 'all',
  ownership: 'all',
  funding: 'all',
  system: 'all',
  website: 'all',
  policy: 'all',
});

export const LABELS = {
  ownership: { community: 'Community', federal: 'Federal', state: 'State', unknown: 'Unknown' },
  funding: { 'non-profit': 'Non-Profit', profit: 'For-Profit', unknown: 'Unknown' },
  policyStatus: {
    found: 'Found',
    combined_in_fap: 'Combined in FAP',
    html_only: 'HTML Only',
    pls_only: 'PLS Only',
    not_found: 'Not Found',
    unchecked: 'Unchecked',
  },
  policyType: {
    fap: 'Financial Assistance Policy (FAP)',
    charityCare: 'Charity Care Policy',
    uninsuredDiscount: 'Uninsured Discount Policy',
  },
};

const PRESENT_POLICY_STATUSES = new Set(['found', 'html_only', 'pls_only']);
const FAP_SORT_RANK = { found: '1', html_only: '2', pls_only: '3', not_found: '4' };

/** Return true when a hospital record has completed a policy audit. */
export function isPolicyChecked(record) {
  return Boolean(record?.policies && typeof record.policies === 'object' && record.policies.checkedAt != null && record.policies.checkedAt !== '');
}

/** Return true when a policy entry has reached the link-error threshold (consecutiveFailures >= 2). */
export function hasPolicyLinkError(entry) {
  return Boolean(
    entry &&
      typeof entry === 'object' &&
      typeof entry.consecutiveFailures === 'number' &&
      Number.isFinite(entry.consecutiveFailures) &&
      entry.consecutiveFailures >= 2,
  );
}

/**
 * Build an ordered list of PDF versions for the preview modal:
 * active current PDF first, followed by archived snapshots (newest archivedAt first).
 */
export function getPolicyVersions(entry) {
  if (!entry || typeof entry !== 'object' || !entry.localPath) return [];
  const current = {
    isCurrent: true,
    localPath: entry.localPath,
    lastUpdated: entry.lastUpdated ?? null,
    dateSource: entry.dateSource || 'none',
    archivedAt: null,
  };
  const rawArchive = Array.isArray(entry.archive) ? entry.archive : [];
  const archived = rawArchive
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item && typeof item === 'object' && typeof item.localPath === 'string' && item.localPath.trim() !== '')
    .sort((a, b) => {
      const ta = a.item.archivedAt ? Date.parse(a.item.archivedAt) : NaN;
      const tb = b.item.archivedAt ? Date.parse(b.item.archivedAt) : NaN;
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return tb - ta;
      if (!Number.isNaN(tb) && Number.isNaN(ta)) return 1;
      if (!Number.isNaN(ta) && Number.isNaN(tb)) return -1;
      return b.idx - a.idx;
    })
    .map(({ item }) => ({
      isCurrent: false,
      localPath: item.localPath,
      lastUpdated: item.lastUpdated ?? null,
      dateSource: 'none',
      archivedAt: item.archivedAt ?? null,
    }));
  return [current, ...archived];
}

/**
 * Return true if a policy lastUpdated string ("YYYY-MM-DD", "YYYY-MM", or "YYYY")
 * is older than `maxAgeYears` (default 2) relative to `referenceDate`.
 */
export function isPolicyDateOutdated(lastUpdated, referenceDate = new Date(), maxAgeYears = 2) {
  if (!lastUpdated || typeof lastUpdated !== 'string') return false;
  const s = lastUpdated.trim();
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (Number.isNaN(ref.valueOf())) return false;
  const cutoffMs = Date.UTC(ref.getUTCFullYear() - maxAgeYears, ref.getUTCMonth(), ref.getUTCDate());

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (ymd) {
    const ms = Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return ms < cutoffMs;
  }
  const ym = /^(\d{4})-(\d{2})$/.exec(s);
  if (ym) {
    // Use last day of the month to avoid falsely flagging recent partial dates.
    const ms = Date.UTC(Number(ym[1]), Number(ym[2]), 0);
    return ms < cutoffMs;
  }
  const y = /^(\d{4})$/.exec(s);
  if (y) {
    const ms = Date.UTC(Number(y[1]), 11, 31);
    return ms < cutoffMs;
  }
  return false;
}

/** Return true if a checked hospital matches the requested policy filter mode. */
export function matchesPolicyFilter(record, policyFilter, referenceDate = new Date()) {
  if (!policyFilter || policyFilter === 'all') return true;
  if (!isPolicyChecked(record)) return false;
  const pol = record.policies;
  const fapStatus = pol.fap?.status;
  const discountStatus = pol.uninsuredDiscount?.status;
  switch (policyFilter) {
    case 'checked':
      return true;
    case 'has_fap':
      return PRESENT_POLICY_STATUSES.has(fapStatus);
    case 'missing_fap':
      return fapStatus === 'not_found';
    case 'has_discount':
      return discountStatus === 'found' || discountStatus === 'html_only';
    case 'undated_outdated': {
      const entries = [pol.fap, pol.charityCare, pol.uninsuredDiscount];
      return entries.some((entry) => {
        if (!entry || !PRESENT_POLICY_STATUSES.has(entry.status)) return false;
        return !entry.lastUpdated || isPolicyDateOutdated(entry.lastUpdated, referenceDate);
      });
    }
    case 'reviewed':
      return Boolean(record.review);
    case 'review_red_flag':
      return hasReviewRedFlag(record);
    case 'link_errors': {
      if (pol.fetchStrategy === 'waf_manual') return false;
      const entries = [pol.fap, pol.charityCare, pol.uninsuredDiscount];
      return entries.some(hasPolicyLinkError);
    }
    default:
      return true;
  }
}

/** Compute policyCoverage summary counts matching SCHEMA.md rules. */
export function computePolicyCoverage(records) {
  const cov = {
    checked: 0,
    withFap: 0,
    withCharityCare: 0,
    withUninsuredDiscount: 0,
    missingAll: 0,
    linkErrors: 0,
    byFetchStrategy: { http: 0, playwright: 0, waf_manual: 0 },
  };
  for (const r of records) {
    if (!isPolicyChecked(r)) continue;
    cov.checked++;
    const strat = r.policies.fetchStrategy || 'http';
    if (strat in cov.byFetchStrategy) cov.byFetchStrategy[strat]++;
    const fap = r.policies.fap?.status;
    const charity = r.policies.charityCare?.status;
    const discount = r.policies.uninsuredDiscount?.status;
    if (fap === 'found' || fap === 'html_only' || fap === 'pls_only') cov.withFap++;
    if (charity === 'found' || charity === 'combined_in_fap' || charity === 'html_only') cov.withCharityCare++;
    if (discount === 'found' || discount === 'combined_in_fap' || discount === 'html_only') cov.withUninsuredDiscount++;
    if (fap === 'not_found' && charity === 'not_found' && discount === 'not_found') cov.missingAll++;
    if (strat !== 'waf_manual') {
      for (const entry of [r.policies.fap, r.policies.charityCare, r.policies.uninsuredDiscount]) {
        if (hasPolicyLinkError(entry)) cov.linkErrors++;
      }
    }
  }
  return cov;
}

/** Strip protocol, "www." and trailing path for a clean display hostname. */
export function hostnameOf(url) {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return String(url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0].toLowerCase();
  }
}

/** [{ key, count }] for the Health System dropdown (from the CMS-derived `system` field), largest first. */
export function systemOptions(records) {
  const counts = new Map();
  for (const r of records) if (r.system) counts.set(r.system, (counts.get(r.system) || 0) + 1);
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** Lowercase, strip diacritics and collapse non-alphanumerics to single spaces. */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Return true if a 6-character CMS Certification Number (CCN) falls in an
 * excluded non-S-10 facility range based on its last four digits:
 * 2000-2299 (LTCH), 3025-3099 (Rehab), 3300-3399 (Children's), 4000-4499 (Psychiatric).
 */
export function isNonS10Ccn(cmsId) {
  const s = String(cmsId ?? '').trim();
  if (s.length !== 6 || !/^\d{4}$/.test(s.slice(2))) return false;
  const n = Number(s.slice(2));
  return (
    (n >= 2000 && n <= 2299) ||
    (n >= 3025 && n <= 3099) ||
    (n >= 3300 && n <= 3399) ||
    (n >= 4000 && n <= 4499)
  );
}

/**
 * Return true if a hospital record represents a Federal, Military / VA, or
 * Indian Health Service (IHS) facility (excluded because they do not publish
 * commercial 501(r) financial assistance policies).
 */
export function isFederalMilitaryOrIhs(record) {
  if (!record || typeof record !== 'object') return false;
  if (record.ownership === 'federal') return true;
  if (record.type === 'Military / VA') return true;
  const ccn = String(record.cmsId ?? '').trim();
  if (/^[0-9A-Z]{5}F$/i.test(ccn)) return true;
  const host = hostnameOf(record.website);
  if (host && (/(^|\.)(va\.gov|ihs\.gov|health\.mil|tricare\.mil|army\.mil|navy\.mil|af\.mil)$/.test(host) || host.endsWith('.mil'))) {
    return true;
  }
  const name = String(record.name ?? '');
  if (/\b(indian\s+health\s+service|p\.?\s*h\.?\s*s\.?\s+indian\s+hospital|veterans?\s+affairs|va\s+medical\s+center)\b/i.test(name)) {
    return true;
  }
  return false;
}

/** Precompute a lowercase search haystack per record (call once after load). */
export function buildSearchIndex(records) {
  return records.map((r) =>
    normalizeText([r.name, r.cmsId, r.city, r.state, r.zip, hostnameOf(r.website), r.type, r.system].filter(Boolean).join(' ')),
  );
}

function matchesQuery(haystack, tokens) {
  for (const t of tokens) if (!haystack.includes(t)) return false;
  return true;
}

/**
 * Filter records. Every whitespace-separated query token must appear in the
 * record's name/city/state/zip/domain/type/system haystack (AND semantics).
 * `index` is optional (from buildSearchIndex) for speed on large datasets.
 */
export function filterRecords(records, filters = {}, index = null, referenceDate = new Date()) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const activeReviews = reviewFilters(f);
  const tokens = normalizeText(f.q).split(' ').filter(Boolean);
  const state = f.state && f.state !== 'all' ? String(f.state).toUpperCase() : null;
  const out = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (state && r.state !== state) continue;
    if (f.ownership !== 'all' && r.ownership !== f.ownership) continue;
    if (f.funding !== 'all' && r.funding !== f.funding) continue;
    if (f.system === INDEPENDENT_SYSTEM ? r.system : f.system !== 'all' && r.system !== f.system) continue;
    if (f.website === 'has' && !r.website) continue;
    if (f.website === 'missing' && r.website) continue;
    if (f.policy !== 'all' && !matchesPolicyFilter(r, f.policy, referenceDate)) continue;
    if (activeReviews.some(({ key }) => reviewFilterValue(r, key) !== f[REVIEW_SORT_PREFIX + key])) continue;
    if (tokens.length) {
      const hay = index ? index[i] : buildSearchIndex([r])[0];
      if (!matchesQuery(hay, tokens)) continue;
    }
    out.push(r);
  }
  return out;
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

function sortValue(r, key) {
  if (key.startsWith(REVIEW_SORT_PREFIX)) {
    const v = reviewValue(r, key.slice(REVIEW_SORT_PREFIX.length));
    return v.state === 'yes' ? `0 ${v.detail}` : v.state === 'no' ? '1' : v.text; // Yes first (asc), unreviewed last
  }
  if (key === 'system') return r.system || '';
  if (key === 'website') return r.website ? hostnameOf(r.website) : '';
  if (key === 'policies') {
    if (!isPolicyChecked(r)) return '';
    return FAP_SORT_RANK[r.policies.fap?.status] || '5';
  }
  return r[key] == null ? '' : String(r[key]);
}

/**
 * Stable sort by key/direction. Ties broken by state, city, name.
 * Empty values (e.g. missing website) always sort last regardless of direction.
 */
export function sortRecords(records, key = 'name', dir = 'asc') {
  const k = SORT_KEYS.includes(key) || (typeof key === 'string' && key.startsWith(REVIEW_SORT_PREFIX) && REVIEW_KEYS.has(key.slice(REVIEW_SORT_PREFIX.length))) ? key : 'name';
  const mult = dir === 'desc' ? -1 : 1;
  const tiebreak = ['state', 'city', 'name'];
  return records
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const av = sortValue(a.r, k);
      const bv = sortValue(b.r, k);
      if (av === '' && bv !== '') return 1;
      if (bv === '' && av !== '') return -1;
      let c = collator.compare(av, bv) * mult;
      if (c) return c;
      for (const t of tiebreak) {
        c = collator.compare(sortValue(a.r, t), sortValue(b.r, t));
        if (c) return c;
      }
      return a.i - b.i;
    })
    .map((x) => x.r);
}

/** Canonical dataset order from SCHEMA.md: state, city, name (case-insensitive). */
export function compareCanonical(a, b) {
  return (
    collator.compare(a.state, b.state) ||
    collator.compare(a.city, b.city) ||
    collator.compare(a.name, b.name) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** Slice one page. Page numbers are 1-based and clamped into range. */
export function paginate(records, page = 1, pageSize = 50) {
  const size = PAGE_SIZES.includes(Number(pageSize)) ? Number(pageSize) : PAGE_SIZES[0];
  const total = records.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), totalPages);
  const start = (current - 1) * size;
  const items = records.slice(start, start + size);
  return {
    items,
    page: current,
    pageSize: size,
    total,
    totalPages,
    start: total ? start + 1 : 0,
    end: start + items.length,
  };
}

/** Aggregate statistics used by the KPI strip and meta.json. */
export function computeStats(records) {
  const byOwnership = { community: 0, federal: 0, state: 0, unknown: 0 };
  const byFunding = { 'non-profit': 0, profit: 0, unknown: 0 };
  const byState = {};
  let withWebsite = 0;
  for (const r of records) {
    byOwnership[r.ownership in byOwnership ? r.ownership : 'unknown']++;
    byFunding[r.funding in byFunding ? r.funding : 'unknown']++;
    byState[r.state] = (byState[r.state] || 0) + 1;
    if (r.website) withWebsite++;
  }
  const total = records.length;
  return {
    total,
    statesCovered: Object.keys(byState).length,
    withWebsite,
    websiteCoverage: total ? Math.round((withWebsite / total) * 1000) / 10 : 0,
    byOwnership,
    byFunding,
    byState,
    policyCoverage: computePolicyCoverage(records),
  };
}

/** [{ code, count }] sorted by state code, for the State dropdown. */
export function stateOptions(records) {
  const counts = computeStats(records).byState;
  return Object.keys(counts)
    .sort()
    .map((code) => ({ code, count: counts[code] }));
}

export const CSV_COLUMNS = ['id', 'name', 'city', 'state', 'zip', 'ownership', 'funding', 'type', 'system', 'website', 'cmsId', 'hifldId', 'source'];

/** RFC 4180 field escaping, with formula-injection guard for spreadsheet apps. */
export function csvEscape(value) {
  if (value == null) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV columns for the policy review (`review.<key>`); a criterion cell reads "Yes", "Yes (200% FPG)", "No", or empty when unreviewed. */
export const REVIEW_CSV_COLUMNS = REVIEW_COLUMNS.map((c) => `${REVIEW_SORT_PREFIX}${c.key}`);

function csvValue(r, c) {
  if (!c.startsWith(REVIEW_SORT_PREFIX)) return r[c];
  const v = reviewValue(r, c.slice(REVIEW_SORT_PREFIX.length));
  return v.state === 'none' ? '' : v.detail ? `${v.text} (${v.detail})` : v.text;
}

export function toCSV(records, columns = CSV_COLUMNS) {
  const lines = [columns.join(',')];
  for (const r of records) lines.push(columns.map((c) => csvEscape(csvValue(r, c))).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Parse URL search params into a sanitized filter object. */
export function parseQueryParams(search) {
  const p = new URLSearchParams(search || '');
  const f = { ...DEFAULT_FILTERS };
  const q = p.get('q');
  if (q) f.q = q.slice(0, 200);
  const state = (p.get('state') || '').toUpperCase();
  if (/^[A-Z]{2}$/.test(state)) f.state = state;
  const own = p.get('ownership');
  if (own && [...OWNERSHIP_VALUES, 'unknown'].includes(own)) f.ownership = own;
  const fund = p.get('funding');
  if (fund && [...FUNDING_VALUES, 'unknown'].includes(fund)) f.funding = fund;
  const sys = (p.get('system') || '').trim();
  if (sys && sys.length <= 120 && /^[\p{L}\p{N} .,'&+\-/()]+$/u.test(sys)) f.system = sys;
  const web = p.get('website');
  if (web && WEBSITE_VALUES.includes(web)) f.website = web;
  const policy = p.get('policy');
  if (policy && POLICY_VALUES.includes(policy)) f.policy = policy;
  const params = Object.fromEntries(p);
  for (const { key } of reviewFilters(params)) {
    const name = REVIEW_SORT_PREFIX + key;
    f[name] = params[name];
  }
  return f;
}

/** Serialize filters to a query string ("" when everything is default). */
export function buildQueryString(filters = {}) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const p = new URLSearchParams();
  if (f.q && f.q.trim()) p.set('q', f.q.trim());
  for (const k of ['state', 'ownership', 'funding', 'system', 'website', 'policy']) {
    if (f[k] && f[k] !== 'all') p.set(k, f[k]);
  }
  for (const { key } of reviewFilters(f)) {
    const name = REVIEW_SORT_PREFIX + key;
    p.set(name, f[name]);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export function debounce(fn, ms = 150) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
