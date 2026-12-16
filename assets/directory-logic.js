// Pure, DOM-free directory logic shared by the browser UI (assets/app.js)
// and the Node test suite (tests/directory.test.mjs).

export const OWNERSHIP_VALUES = ['community', 'federal', 'state'];
export const FUNDING_VALUES = ['non-profit', 'profit'];
export const WEBSITE_VALUES = ['all', 'has', 'missing'];
export const PAGE_SIZES = [50, 100, 250];
export const SORT_KEYS = ['name', 'cmsId', 'city', 'state', 'ownership', 'funding', 'website'];

export const DEFAULT_FILTERS = Object.freeze({
  q: '',
  state: 'all',
  ownership: 'all',
  funding: 'all',
  website: 'all',
});

export const LABELS = {
  ownership: { community: 'Community', federal: 'Federal', state: 'State', unknown: 'Unknown' },
  funding: { 'non-profit': 'Non-Profit', profit: 'For-Profit', unknown: 'Unknown' },
};

/** Strip protocol, "www." and trailing path for a clean display hostname. */
export function hostnameOf(url) {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return String(url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0].toLowerCase();
  }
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
 * record's name/CCN/city/state/zip/domain/type haystack (AND semantics).
 * `index` is optional (from buildSearchIndex) for speed on large datasets.
 */
export function filterRecords(records, filters = {}, index = null) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const tokens = normalizeText(f.q).split(' ').filter(Boolean);
  const state = f.state && f.state !== 'all' ? String(f.state).toUpperCase() : null;
  const out = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (state && r.state !== state) continue;
    if (f.ownership !== 'all' && r.ownership !== f.ownership) continue;
    if (f.funding !== 'all' && r.funding !== f.funding) continue;
    if (f.website === 'has' && !r.website) continue;
    if (f.website === 'missing' && r.website) continue;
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
  if (key === 'website') return r.website ? hostnameOf(r.website) : '';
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
  };
}

/** [{ code, count }] sorted by state code, for the State dropdown. */
export function stateOptions(records) {
  const counts = computeStats(records).byState;
  return Object.keys(counts)
    .sort()
    .map((code) => ({ code, count: counts[code] }));
}

export const CSV_COLUMNS = ['id', 'name', 'city', 'state', 'zip', 'ownership', 'funding', 'type', 'website', 'cmsId', 'hifldId', 'source'];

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
  const web = p.get('website');
  if (web && WEBSITE_VALUES.includes(web)) f.website = web;
  return f;
}

/** Serialize filters to a query string ("" when everything is default). */
export function buildQueryString(filters = {}) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const p = new URLSearchParams();
  if (f.q && f.q.trim()) p.set('q', f.q.trim());
  for (const k of ['state', 'ownership', 'funding', 'website']) {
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
