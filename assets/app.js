import {
  DEFAULT_FILTERS,
  LABELS,
  buildQueryString,
  buildSearchIndex,
  computeStats,
  debounce,
  filterRecords,
  hostnameOf,
  paginate,
  parseQueryParams,
  sortRecords,
  stateOptions,
  toCSV,
} from './directory-logic.js';

const $ = (sel) => document.querySelector(sel);
const fmt = new Intl.NumberFormat('en-US');

const els = {
  form: $('#controls'),
  q: $('#q'),
  state: $('#state'),
  ownership: $('#ownership'),
  funding: $('#funding'),
  website: $('#website'),
  exportBtn: $('#export'),
  pageSize: $('#page-size'),
  status: $('#status'),
  rows: $('#rows'),
  pager: $('#pager'),
  pageInfo: $('#page-info'),
  updated: $('#updated'),
  heads: [...document.querySelectorAll('th[data-sort]')],
};

const state = {
  records: [],
  index: [],
  filtered: [],
  filters: { ...DEFAULT_FILTERS },
  sort: { key: 'name', dir: 'asc' },
  page: 1,
  pageSize: 50,
};

/* ---------- rendering helpers ---------- */

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

const badge = (kind, value) =>
  el('span', { class: `badge ${kind}-${value}` }, LABELS[kind === 'own' ? 'ownership' : 'funding'][value] ?? value);

function messageRow(text, cls = 'placeholder') {
  els.rows.replaceChildren(el('tr', { class: cls }, el('td', { colspan: '7' }, text)));
}

function renderRow(r) {
  const site = r.website
    ? el('a', { href: r.website, target: '_blank', rel: 'noopener noreferrer', title: r.website },
        hostnameOf(r.website), el('span', { class: 'sr-only' }, ' for ' + r.name + ' (opens in new tab)'))
    : el('span', { class: 'muted' }, 'Not listed');
  return el('tr', {},
    el('th', { scope: 'row', class: 'col-name' },
      el('span', { class: 'name' }, r.name), ' ',
      r.type ? el('span', { class: 'type-badge' }, r.type) : null),
    el('td', { 'data-label': 'CCN', class: 'col-ccn' },
      r.cmsId ? el('code', { class: 'ccn' }, r.cmsId) : el('span', { class: 'muted' }, '—')),
    el('td', { 'data-label': 'City' }, r.city),
    el('td', { 'data-label': 'State' }, el('abbr', { class: 'state', title: r.state }, r.state)),
    el('td', { 'data-label': 'Ownership' }, badge('own', r.ownership)),
    el('td', { 'data-label': 'Funding' }, badge('fund', r.funding)),
    el('td', { 'data-label': 'Website', class: 'col-site' }, site),
  );
}

function renderKPIs(stats) {
  const set = (k, v) => { const n = document.querySelector(`[data-kpi="${k}"]`); if (n) n.textContent = v; };
  const o = stats.byOwnership;
  const f = stats.byFunding;
  set('total', fmt.format(stats.total));
  set('states', fmt.format(stats.statesCovered));
  set('funding', `${fmt.format(f['non-profit'])} / ${fmt.format(f.profit)}`);
  set('ownership', `${fmt.format(o.community)} · ${fmt.format(o.federal)} · ${fmt.format(o.state)}`);
  set('website', `${stats.websiteCoverage.toFixed(1)}%`);
}

function populateStateSelect() {
  const opts = stateOptions(state.records).map(({ code, count }) =>
    el('option', { value: code }, `${code} (${fmt.format(count)})`));
  els.state.replaceChildren(el('option', { value: 'all' }, `All states (${fmt.format(state.records.length)})`), ...opts);
}

/** Add an "Unknown" option only when the dataset actually contains unknowns. */
function addUnknownOptions(stats) {
  for (const [select, count] of [[els.ownership, stats.byOwnership.unknown], [els.funding, stats.byFunding.unknown]]) {
    if (count > 0 && !select.querySelector('option[value="unknown"]')) select.append(el('option', { value: 'unknown' }, 'Unknown'));
  }
}

function syncControls() {
  const f = state.filters;
  els.q.value = f.q;
  for (const k of ['state', 'ownership', 'funding', 'website']) {
    const sel = els[k];
    sel.value = f[k];
    if (sel.value !== f[k]) { sel.value = 'all'; f[k] = 'all'; } // value not present in data
  }
  els.pageSize.value = String(state.pageSize);
}

function syncURL() {
  const qs = buildQueryString(state.filters);
  const url = `${location.pathname}${qs}${location.hash}`;
  if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(null, '', url);
}

function renderHeaders() {
  for (const th of els.heads) {
    const active = th.dataset.sort === state.sort.key;
    if (active) th.setAttribute('aria-sort', state.sort.dir === 'asc' ? 'ascending' : 'descending');
    else th.removeAttribute('aria-sort');
  }
}

function renderTable() {
  const p = paginate(state.filtered, state.page, state.pageSize);
  state.page = p.page;
  if (!state.records.length) {
    messageRow('No hospitals have been published yet. Check back soon.');
  } else if (!p.total) {
    messageRow('No hospitals match your search. Try a different term or reset the filters.');
  } else {
    const frag = document.createDocumentFragment();
    for (const r of p.items) frag.append(renderRow(r));
    els.rows.replaceChildren(frag);
  }
  const all = state.records.length;
  const suffix = p.total < all ? ` (filtered from ${fmt.format(all)})` : '';
  els.status.textContent = p.total
    ? `Showing ${fmt.format(p.start)}–${fmt.format(p.end)} of ${fmt.format(p.total)} hospitals${suffix}`
    : `0 of ${fmt.format(all)} hospitals match`;
  els.pager.hidden = p.totalPages <= 1;
  $('#skip-rows').hidden = els.pager.hidden;
  els.pageInfo.textContent = `Page ${fmt.format(p.page)} of ${fmt.format(p.totalPages)}`;
  const [first, prev, next, last] = els.pager.querySelectorAll('button');
  first.disabled = prev.disabled = p.page <= 1;
  next.disabled = last.disabled = p.page >= p.totalPages;
  els.exportBtn.disabled = !p.total;
  renderHeaders();
}

/** Recompute filtered+sorted rows, then render. */
function update({ resetPage = true } = {}) {
  const filtered = filterRecords(state.records, state.filters, state.index);
  state.filtered = sortRecords(filtered, state.sort.key, state.sort.dir);
  if (resetPage) state.page = 1;
  syncURL();
  renderTable();
}

/* ---------- events ---------- */

const onSearch = debounce(() => { state.filters.q = els.q.value; update(); }, 150);
els.q.addEventListener('input', onSearch);
els.form.addEventListener('submit', (e) => e.preventDefault());

for (const k of ['state', 'ownership', 'funding', 'website']) {
  els[k].addEventListener('change', () => { state.filters[k] = els[k].value; update(); });
}

els.form.addEventListener('reset', (e) => {
  e.preventDefault();
  state.filters = { ...DEFAULT_FILTERS };
  state.sort = { key: 'name', dir: 'asc' };
  syncControls();
  update();
  els.q.focus();
});

els.pageSize.addEventListener('change', () => {
  state.pageSize = Number(els.pageSize.value);
  update();
});

els.pager.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-page]');
  if (!btn) return;
  const total = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
  const target = { first: 1, prev: state.page - 1, next: state.page + 1, last: total }[btn.dataset.page];
  state.page = target;
  renderTable();
  els.status.focus({ preventScroll: true });
  els.status.scrollIntoView({ block: 'start' });
});

for (const th of els.heads) {
  th.querySelector('button').addEventListener('click', () => {
    const key = th.dataset.sort;
    state.sort = { key, dir: state.sort.key === key && state.sort.dir === 'asc' ? 'desc' : 'asc' };
    update();
  });
}

els.exportBtn.addEventListener('click', () => {
  const blob = new Blob(['﻿', toCSV(state.filtered)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `fapfinder-hospitals-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

window.addEventListener('popstate', () => {
  state.filters = parseQueryParams(location.search);
  syncControls();
  update();
});

/* ---------- boot ---------- */

async function fetchJSON(url, optional = false) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw Object.assign(new Error(`${url} returned HTTP ${res.status}`), { status: res.status });
    return await res.json();
  } catch (err) {
    if (optional) return null;
    throw err;
  }
}

async function init() {
  state.filters = parseQueryParams(location.search);
  els.q.value = state.filters.q;
  try {
    const [records, meta] = await Promise.all([fetchJSON('./data/hospitals.json'), fetchJSON('./data/meta.json', true)]);
    if (!Array.isArray(records)) throw new Error('hospitals.json is not a list');
    state.records = records;
    state.index = buildSearchIndex(records);
    const stats = computeStats(records);
    renderKPIs(stats);
    populateStateSelect();
    addUnknownOptions(stats);
    syncControls();
    if (meta?.generatedAt) {
      const d = new Date(meta.generatedAt);
      if (!Number.isNaN(d.valueOf())) {
        els.updated.textContent = `Data updated ${d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`;
      }
    }
    document.body.classList.add('is-ready');
    update({ resetPage: false });
  } catch (err) {
    console.error(err);
    if (err.status === 404) {
      els.status.textContent = "No hospital data has been published yet.";
      messageRow("The directory is being compiled. Check back soon.");
      return;
    }
    els.status.textContent = 'The hospital directory could not be loaded.';
    messageRow(`Unable to load data (${err.message}). Please refresh the page or try again later.`, 'placeholder error');
  }
}

init();
