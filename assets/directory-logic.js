// Pure, DOM-free directory logic shared by the browser UI (assets/app.js)
// and the Node test suite (tests/directory.test.mjs).

export const OWNERSHIP_VALUES = ['community', 'federal', 'state'];
export const FUNDING_VALUES = ['non-profit', 'profit'];
export const WEBSITE_VALUES = ['all', 'has', 'missing'];
export const POLICY_VALUES = ['all', 'checked', 'has_fap', 'missing_fap', 'has_discount', 'undated_outdated', 'link_errors'];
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

/**
 * Registrable domain of a URL ("www.foo.bannerhealth.com" -> "bannerhealth.com",
 * "x.nhs.co.uk" -> "nhs.co.uk"). Returns "" for missing/invalid URLs.
 */
export function registrableDomain(url) {
  const host = url ? hostnameOf(url) : '';
  if (!host || !host.includes('.')) return '';
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const sld = parts[parts.length - 2];
  const tld = parts[parts.length - 1];
  if (['co', 'org', 'gov', 'edu', 'ac', 'com', 'net'].includes(sld) && tld.length === 2) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

// Shared hosting / social domains that never identify a health system.
const NON_SYSTEM_DOMAINS = new Set([
  'facebook.com', 'google.com', 'wixsite.com', 'squarespace.com', 'weebly.com', 'wordpress.com',
  'godaddysites.com', 'business.site', 'blogspot.com', 'webs.com', 'site123.me', 'github.io',
]);

/**
 * Derive each hospital's health system and store it on `record.system`
 * (a registrable domain such as "commonspirit.org", or null when independent).
 *
 * The key is the hospital website's registrable domain. When the hospital's
 * policies live on a parent system billing hub (`systemLevelPolicy`) whose domain
 * is itself some hospital's website domain, that parent domain wins, so e.g. HCA
 * facilities with local sites group under their division hub. Billing vendors
 * (price-transparency / payment portals) are never hospital websites, so they are
 * ignored. Only keys shared by 2+ hospitals become a system. Mutates and returns
 * `records`.
 */
export function assignSystems(records) {
  const websiteDomains = new Set();
  for (const r of records) {
    const d = registrableDomain(r.website);
    if (d && !NON_SYSTEM_DOMAINS.has(d)) websiteDomains.add(d);
  }
  const keys = records.map((r) => {
    const own = registrableDomain(r.website);
    const p = r.policies;
    if (p?.systemLevelPolicy && p.billingHubUrl) {
      const hub = registrableDomain(p.billingHubUrl);
      if (hub && hub !== own && websiteDomains.has(hub)) return hub;
    }
    return own && websiteDomains.has(own) ? own : null;
  });
  const counts = new Map();
  for (const k of keys) if (k) counts.set(k, (counts.get(k) || 0) + 1);
  records.forEach((r, i) => {
    r.system = keys[i] && counts.get(keys[i]) > 1 ? keys[i] : null;
  });
  return records;
}

/** [{ key, count }] for the System dropdown, largest systems first. */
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
    normalizeText([r.name, r.cmsId, r.city, r.state, r.zip, hostnameOf(r.website), r.type].filter(Boolean).join(' ')),
  );
}

function matchesQuery(haystack, tokens) {
  for (const t of tokens) if (!haystack.includes(t)) return false;
  return true;
}

/**
 * Filter records. Every whitespace-separated query token must appear in the
 * record's name/city/state/zip/domain/type haystack (AND semantics).
 * `index` is optional (from buildSearchIndex) for speed on large datasets.
 */
export function filterRecords(records, filters = {}, index = null, referenceDate = new Date()) {
  const f = { ...DEFAULT_FILTERS, ...filters };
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
  const k = SORT_KEYS.includes(key) ? key : 'name';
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

export function toCSV(records, columns = CSV_COLUMNS) {
  const lines = [columns.join(',')];
  for (const r of records) lines.push(columns.map((c) => csvEscape(r[c])).join(','));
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
  const sys = (p.get('system') || '').toLowerCase();
  if (sys === INDEPENDENT_SYSTEM || (sys.length <= 100 && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(sys))) f.system = sys;
  const web = p.get('website');
  if (web && WEBSITE_VALUES.includes(web)) f.website = web;
  const policy = p.get('policy');
  if (policy && POLICY_VALUES.includes(policy)) f.policy = policy;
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
