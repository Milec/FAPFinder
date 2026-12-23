import {
  DEFAULT_FILTERS,
  LABELS,
  buildQueryString,
  buildSearchIndex,
  computeStats,
  debounce,
  filterRecords,
  getPolicyVersions,
  hasPolicyLinkError,
  hostnameOf,
  isPolicyChecked,
  paginate,
  parseQueryParams,
  sortRecords,
  stateOptions,
  systemOptions,
  INDEPENDENT_SYSTEM,
  toCSV,
  CSV_COLUMNS,
  REVIEW_COLUMNS,
  REVIEW_CSV_COLUMNS,
  REVIEW_SORT_PREFIX,
  answerEvidence,
  attachReviews,
  reviewValue,
  reviewFilterValue,
} from './directory-logic.js';

const $ = (sel) => document.querySelector(sel);
const fmt = new Intl.NumberFormat('en-US');

const els = {
  form: $('#controls'),
  q: $('#q'),
  state: $('#state'),
  ownership: $('#ownership'),
  funding: $('#funding'),
  system: $('#system'),
  website: $('#website'),
  policy: $('#policy'),
  exportBtn: $('#export'),
  pageSize: $('#page-size'),
  status: $('#status'),
  rows: $('#rows'),
  pager: $('#pager'),
  pageInfo: $('#page-info'),
  updated: $('#updated'),
  kpiScope: $('#kpi-scope'),
  heads: [...document.querySelectorAll('th[data-sort]')],
  table: $('#table'),
  headRow: $('#table thead tr'),
  reviewToggleWrap: $('#review-toggle-wrap'),
  reviewToggle: $('#show-review'),
  modal: $('#pdf-modal'),
  modalTitle: $('#pdf-modal-title'),
  modalSubtitle: $('#pdf-modal-subtitle'),
  modalVersionWrap: $('#pdf-modal-version-wrap'),
  modalVersion: $('#pdf-modal-version'),
  modalOpen: $('#pdf-modal-open'),
  modalSource: $('#pdf-modal-source'),
  modalClose: $('#pdf-modal-close'),
  modalFrame: $('#pdf-modal-frame'),
  evidence: $('#evidence-dialog'),
  evidenceTitle: $('#evidence-title'),
  evidenceHospital: $('#evidence-hospital'),
  evidenceBody: $('#evidence-body'),
};

const state = {
  records: [],
  index: [],
  filtered: [],
  filters: { ...DEFAULT_FILTERS },
  sort: { key: 'name', dir: 'asc' },
  page: 1,
  pageSize: 50,
  hasReviews: false,
  summaries: {},
};
const REVIEW_PREF_KEY = 'fapfinder.showReview';

let lastModalTrigger = null;
let activeModalState = null;

/* ---------- PDF preview modal ---------- */

function toLocalPdfHref(localPath) {
  if (!localPath) return '';
  if (localPath.startsWith('./') || localPath.startsWith('/')) return localPath;
  return `./${localPath}`;
}

function formatArchiveDate(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const ymd = /^(\d{4}-\d{2}-\d{2})/.exec(iso.trim());
  if (ymd) return ymd[1];
  const d = new Date(iso);
  return Number.isNaN(d.valueOf()) ? '' : d.toISOString().slice(0, 10);
}

function formatVersionOptionLabel(version, index) {
  if (version.isCurrent) {
    return version.lastUpdated ? `Current (${version.lastUpdated})` : 'Current (Undated)';
  }
  const archDate = formatArchiveDate(version.archivedAt);
  if (archDate && version.lastUpdated && version.lastUpdated !== archDate) {
    return `Archived ${archDate} (${version.lastUpdated})`;
  }
  if (archDate) return `Archived ${archDate}`;
  if (version.lastUpdated) return `Archived (${version.lastUpdated})`;
  return `Archived #${index}`;
}

function applyModalVersion(policyTypeLabel, version, hasArchive) {
  const pdfHref = toLocalPdfHref(version.localPath);
  if (version.isCurrent) {
    const dateText = version.lastUpdated
      ? version.dateSource === 'file_metadata_only'
        ? `Updated ${version.lastUpdated}* (file metadata only)`
        : `Updated ${version.lastUpdated}`
      : 'Undated';
    els.modalSubtitle.textContent = hasArchive
      ? `${policyTypeLabel} · Current · ${dateText}`
      : `${policyTypeLabel} · ${dateText}`;
    els.modalSubtitle.title =
      version.dateSource === 'file_metadata_only'
        ? 'Date inferred from PDF/file metadata rather than document text'
        : '';
  } else {
    const archDate = formatArchiveDate(version.archivedAt);
    const archLabel = archDate ? `Archived ${archDate}` : 'Archived snapshot';
    const dateText = version.lastUpdated ? `Updated ${version.lastUpdated}` : 'Undated';
    els.modalSubtitle.textContent = `${policyTypeLabel} · ${archLabel} · ${dateText}`;
    els.modalSubtitle.title = version.archivedAt ? `Archived at ${version.archivedAt}` : '';
  }
  els.modalOpen.href = pdfHref;
  els.modalFrame.src = pdfHref;
}

function openPdfModal(
  { hospitalName, policyTypeLabel, lastUpdated, dateSource, localPath, sourceUrl, archive = [] },
  triggerEl = null,
) {
  if (!localPath || !els.modal) return;
  const versions = getPolicyVersions({ localPath, lastUpdated, dateSource, archive });
  if (!versions.length) return;
  const hasArchive = versions.length > 1;
  lastModalTrigger = triggerEl || document.activeElement;
  activeModalState = { policyTypeLabel, versions, hasArchive };

  els.modalTitle.textContent = hospitalName;
  if (sourceUrl) {
    els.modalSource.href = sourceUrl;
    els.modalSource.hidden = false;
  } else {
    els.modalSource.removeAttribute('href');
    els.modalSource.hidden = true;
  }

  if (els.modalVersionWrap && els.modalVersion) {
    if (hasArchive) {
      const opts = versions.map((v, i) => el('option', { value: String(i) }, formatVersionOptionLabel(v, i)));
      els.modalVersion.replaceChildren(...opts);
      els.modalVersion.value = '0';
      els.modalVersionWrap.hidden = false;
    } else {
      els.modalVersion.replaceChildren();
      els.modalVersionWrap.hidden = true;
    }
  }

  applyModalVersion(policyTypeLabel, versions[0], hasArchive);
  els.modal.hidden = false;
  document.body.classList.add('modal-open');
  els.modalClose.focus();
}

function closePdfModal() {
  if (!els.modal || els.modal.hidden) return;
  els.modal.hidden = true;
  document.body.classList.remove('modal-open');
  els.modalFrame.src = 'about:blank';
  activeModalState = null;
  if (els.modalVersionWrap && els.modalVersion) {
    els.modalVersion.replaceChildren();
    els.modalVersionWrap.hidden = true;
  }
  if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
    lastModalTrigger.focus();
  }
  lastModalTrigger = null;
}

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
  els.rows.replaceChildren(el('tr', { class: cls }, el('td', { colspan: String(els.headRow?.children.length || 9) }, text)));
}

function renderPolicyDate(entry) {
  const status = entry?.status || 'not_found';
  if (status === 'not_found' || status === 'combined_in_fap') return null;
  if (!entry.lastUpdated) {
    return el('span', { class: 'pol-date pol-date-undated' }, 'Undated');
  }
  if (entry.dateSource === 'file_metadata_only') {
    return el(
      'span',
      {
        class: 'pol-date pol-date-meta',
        title: 'Date inferred from PDF/file metadata (not explicitly stated in document text)',
      },
      entry.lastUpdated,
      el('sup', { class: 'meta-mark', 'aria-label': 'from file metadata' }, '*'),
    );
  }
  return el('span', { class: 'pol-date' }, entry.lastUpdated);
}

function renderLinkErrorBadge(entry) {
  if (!hasPolicyLinkError(entry)) return null;
  const failures = entry.consecutiveFailures;
  const statusInfo = entry.httpStatus != null ? `HTTP ${entry.httpStatus}` : 'request failed';
  const tip = `Source link error: ${statusInfo} (${failures} consecutive failures)`;
  return el(
    'span',
    { class: 'pol-link-error', title: tip, 'aria-label': tip },
    el('span', { class: 'pol-link-error-icon', 'aria-hidden': 'true' }, '⚠'),
    ' Link error',
  );
}

function renderPolicyItem(record, key, shortLabel) {
  const entry = record.policies?.[key] || { status: 'not_found', sourceUrl: null, localPath: null, lastUpdated: null, dateSource: 'none' };
  const status = entry.status || 'not_found';
  const statusLabel = LABELS.policyStatus[status] || status;

  const actions = [];
  if (entry.localPath) {
    const previewBtn = el('button', { type: 'button', class: 'pol-preview-btn' }, 'Preview');
    previewBtn.addEventListener('click', () => {
      openPdfModal(
        {
          hospitalName: record.name,
          policyTypeLabel: LABELS.policyType[key] || shortLabel,
          lastUpdated: entry.lastUpdated,
          dateSource: entry.dateSource,
          localPath: entry.localPath,
          sourceUrl: entry.sourceUrl,
          archive: Array.isArray(entry.archive) ? entry.archive : [],
        },
        previewBtn,
      );
    });
    actions.push(previewBtn);
  }
  if (entry.sourceUrl) {
    actions.push(
      el(
        'a',
        {
          class: 'pol-link',
          href: entry.sourceUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: entry.sourceUrl,
        },
        'Source ↗',
        el('span', { class: 'sr-only' }, ` for ${shortLabel} (opens in new tab)`),
      ),
    );
  }
  const linkErrBadge = renderLinkErrorBadge(entry);
  if (linkErrBadge) actions.push(linkErrBadge);

  return el(
    'li',
    { class: 'policy-item' },
    el('span', { class: 'pol-type' }, shortLabel),
    el('span', { class: `badge pol-${status}` }, statusLabel),
    renderPolicyDate(entry),
    actions.length ? el('span', { class: 'pol-actions' }, ...actions) : null,
  );
}

function renderPoliciesCell(r) {
  if (!isPolicyChecked(r)) {
    return el('span', { class: 'badge pol-unchecked', title: 'FAP, Charity Care, and Uninsured Discount policies have not been audited yet' }, 'Unchecked');
  }
  const items = [
    renderPolicyItem(r, 'fap', 'FAP'),
    renderPolicyItem(r, 'charityCare', 'Charity'),
    renderPolicyItem(r, 'uninsuredDiscount', 'Discount'),
  ];
  const metaNodes = [];
  if (r.policies.systemLevelPolicy) {
    metaNodes.push(el('span', { class: 'pol-system-tag', title: 'Policies hosted on parent health system billing hub' }, 'System policy'));
  }
  if (r.policies.billingHubUrl) {
    metaNodes.push(
      el(
        'a',
        {
          class: 'pol-hub-link',
          href: r.policies.billingHubUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: r.policies.billingHubUrl,
        },
        'Billing hub ↗',
      ),
    );
  }
  return el(
    'div',
    { class: 'policy-cell' },
    el('ul', { class: 'policy-list' }, ...items),
    metaNodes.length ? el('div', { class: 'pol-meta-row' }, ...metaNodes) : null,
  );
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
    el('td', { 'data-label': 'System', class: 'col-system' },
      r.system
        ? el('button', { type: 'button', class: 'system-link', 'data-system': r.system, title: `Show all ${r.system} hospitals` }, r.system)
        : el('span', { class: 'muted' }, 'Independent')),
    el('td', { 'data-label': 'Website', class: 'col-site' }, site),
    el('td', { 'data-label': 'Policies', class: 'col-policies' }, renderPoliciesCell(r)),
    ...(state.hasReviews ? REVIEW_COLUMNS.map((c) => renderReviewCell(r, c)) : []),
  );
}

/* ---------- policy review columns ---------- */

function renderReviewCell(r, col) {
  const v = reviewValue(r, col.key);
  let content;
  if (v.state === 'none') content = el('span', { class: 'muted', title: r.review ? '' : 'Not reviewed yet' }, '—');
  else if (col.key === 'summary') content = renderSummary(r, v.text);
  else if (v.state === 'text' && !col.help) content = el('span', { class: 'rv-text' }, v.text);
  else {
    const cls = v.state === 'yes' ? (col.redFlag ? 'rv-flag' : 'rv-yes') : v.state === 'no' ? 'rv-no' : 'rv-type';
    content = el('span', {},
      el('button', { type: 'button', class: `rv rv-btn ${cls}`, 'data-evidence': col.key, 'data-id': r.id, 'aria-haspopup': 'dialog', title: 'Show the evidence' },
        v.text, el('span', { class: 'sr-only' }, ` – show evidence for ${col.label}, ${r.name}`)),
      v.detail ? el('span', { class: 'rv-detail' }, v.detail) : null);
  }
  return el('td', { 'data-label': col.short, class: `col-review${col.redFlag ? ' col-review-flag' : ''}${col.key === 'summary' ? ' col-summary' : ''}` }, content);
}

function renderSummary(r, text) {
  const body = el('div', { class: 'rv-summary' }, text);
  if (text.length <= 180) return body;
  body.classList.add('is-clamped');
  const more = el('button', { type: 'button', class: 'rv-more', 'aria-expanded': 'false' }, 'Show more', el('span', { class: 'sr-only' }, ` of the summary for ${r.name}`));
  more.addEventListener('click', () => {
    const open = !body.classList.toggle('is-clamped');
    more.setAttribute('aria-expanded', String(open));
    more.firstChild.textContent = open ? 'Show less' : 'Show more';
  });
  return el('div', {}, body, more);
}

/* ---------- evidence dialog ---------- */

const EVIDENCE_NOTES = {
  unreadable: 'The text of this document could not be read, so every answer was set to No by default. Check the document itself.',
  silent: 'The reviewer found nothing in this document on this topic, so the answer is No.',
  none: 'The reviewer did not record a passage for this answer. A No usually means nothing in the document met the definition above.',
  noType: 'The reviewer did not record a passage for the type. The summary below describes the document.',
};
const EVIDENCE_DOC_LABELS = {
  FAP: 'Financial assistance policy',
  Combined: 'Combined policy',
  'Uninsured Discount': 'Uninsured discount policy',
  Other: 'Other document',
};
let evidenceData = null; // promise for data/review-evidence.json, fetched on first use
let evidenceRequest = 0;

function loadEvidence() {
  evidenceData ||= fetchJSON('./data/review-evidence.json').catch((err) => { evidenceData = null; throw err; });
  return evidenceData;
}

function renderEvidenceDocument(doc, summary, isType) {
  const isPdf = doc.kind === 'pdf';
  const href = !doc.href ? null : isPdf ? toLocalPdfHref(doc.href) : /^https?:/i.test(doc.href) ? doc.href : null;
  const link = (url, text) => el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text, el('span', { class: 'sr-only' }, ' (opens in new tab)'));
  const note = doc.note === 'none' && isType ? 'noType' : doc.note;
  return el('section', { class: 'evidence-doc' },
    el('div', { class: 'evidence-doc-head' },
      el('h3', {}, EVIDENCE_DOC_LABELS[doc.type] || 'Policy document'),
      href ? link(href, isPdf ? 'Open PDF ↗' : 'Open web page ↗') : null),
    ...doc.quotes.map(({ text, page }) => el('figure', { class: 'evidence-quote' },
      el('blockquote', {}, text),
      page && href ? el('figcaption', {}, link(`${href}#page=${page}`, `Page ${page} ↗`)) : null)),
    note ? el('p', { class: 'evidence-note' }, EVIDENCE_NOTES[note]) : null,
    summary ? el('div', { class: 'evidence-summary' }, el('h4', {}, "Reviewer's summary"), el('p', {}, summary)) : null);
}

async function openEvidence(record, col) {
  const v = reviewValue(record, col.key);
  const request = ++evidenceRequest;
  els.evidenceTitle.textContent = col.label;
  els.evidenceHospital.textContent = record.name;
  const cls = v.state === 'yes' ? (col.redFlag ? 'rv-flag' : 'rv-yes') : v.state === 'no' ? 'rv-no' : 'rv-type';
  const intro = [
    el('p', { class: 'evidence-answer' }, el('span', { class: `rv ${cls}` }, v.text), v.detail ? ` ${v.detail}` : null),
    el('p', { class: 'evidence-help' }, col.help),
  ];
  els.evidenceBody.replaceChildren(...intro, el('p', { role: 'status' }, 'Loading evidence…'));
  if (!els.evidence.open) els.evidence.showModal();
  els.evidenceBody.scrollTop = 0;
  let content;
  try {
    const data = await loadEvidence();
    const docs = answerEvidence(record, col.key, data);
    content = docs.length
      ? docs.map((d) => renderEvidenceDocument(d, state.summaries[d.docId], col.key === 'policy_type'))
      : [el('p', { class: 'evidence-note' }, 'No evidence is available for this answer.')];
  } catch (err) {
    console.error(err);
    content = [el('p', { class: 'evidence-note', role: 'alert' }, 'The evidence could not be loaded. Close this window and try again.')];
  }
  if (request === evidenceRequest) els.evidenceBody.replaceChildren(...intro, ...content);
}

function bindSortHeader(th) {
  th.querySelector('button').addEventListener('click', () => {
    const key = th.dataset.sort;
    state.sort = { key, dir: state.sort.key === key && state.sort.dir === 'asc' ? 'desc' : 'asc' };
    update();
  });
}

const tableWrap = $('#table-wrap');
const slider = $('#column-scroll');

function syncScroll() {
  const max = Math.max(0, tableWrap.scrollWidth - tableWrap.clientWidth);
  $('#scroll-tools').hidden = max <= 0;
  slider.max = max;
  slider.value = tableWrap.scrollLeft;
  slider.setAttribute('aria-valuetext', Math.round(100 * slider.value / (max || 1)) + '%');
  $('#jump-review').hidden = !els.reviewToggle.checked || !state.filtered.length;
}

slider.addEventListener('input', () => { tableWrap.scrollLeft = Number(slider.value); });
tableWrap.addEventListener('scroll', syncScroll);
const observer = new ResizeObserver(syncScroll);
observer.observe(tableWrap);
observer.observe(els.table);
$('#jump-review').addEventListener('click', () => {
  const first = els.headRow.querySelector('.col-review');
  tableWrap.scrollLeft += first.getBoundingClientRect().left - els.headRow.firstElementChild.getBoundingClientRect().right;
  first.querySelector('button').focus({ preventScroll: true });
});

function addReviewFilter(col) {
  const name = REVIEW_SORT_PREFIX + col.key;
  const year = col.key === 'effective_or_approval_date';
  const select = el('select', { id: name, name }, el('option', { value: 'all' }, 'Any'));
  let values = ['yes', 'no'];
  if (year || col.key === 'policy_type') {
    values = [...new Set(state.records.map(r => reviewFilterValue(r, col.key)))].filter(v => v !== 'none').sort();
    if (year) values.reverse();
  }
  const labels = { yes: 'Yes', no: 'No', none: 'No data', undated: 'Year unclear' };
  for (const value of [...values, 'none']) select.append(el('option', { value }, labels[value] || value));
  $('#review-fields').append(el('div', { class: 'field' },
    el('label', { for: name }, year ? 'Policy effective / approval year' : col.label), select));
  select.addEventListener('change', () => {
    if (select.value === 'all') delete state.filters[name];
    else state.filters[name] = select.value;
    syncReviewFilters();
    update();
  });
}

function syncReviewFilters() {
  let count = 0;
  for (const { key } of REVIEW_COLUMNS) {
    const name = REVIEW_SORT_PREFIX + key;
    const select = document.getElementById(name);
    if (select) select.value = state.filters[name] || 'all';
    if (!select || !select.value) {
      delete state.filters[name];
      if (select) select.value = 'all';
    } else if (select.value !== 'all') count++;
  }
  $('#filter-count').textContent = count ? ' (' + count + ' active)' : '';
  if (count) {
    $('#review-filters').open = true;
    els.reviewToggle.checked = true;
    els.table.classList.add('show-review');
  }
}

/** Add the review column headers, filter options and the show/hide switch once review data is loaded. */
function setupReviewColumns(count) {
  state.hasReviews = true;
  $('#review-filters').hidden = false;
  for (const c of REVIEW_COLUMNS) {
    if (c.key !== 'summary') addReviewFilter(c);
    const th = el('th', { scope: 'col', class: `col-review${c.redFlag ? ' col-review-flag' : ''}${c.key === 'summary' ? ' col-summary' : ''}`, 'data-sort': `${REVIEW_SORT_PREFIX}${c.key}`, title: c.label },
      el('button', { type: 'button' }, c.short));
    els.headRow.append(th);
    els.heads.push(th);
    bindSortHeader(th);
  }
  els.policy.append(
    el('option', { value: 'reviewed' }, `Policy reviewed (${fmt.format(count)})`),
    el('option', { value: 'review_red_flag' }, 'Review red flag'),
  );
  if (els.reviewToggleWrap) {
    els.reviewToggleWrap.hidden = false;
    let on = state.sort.key.startsWith(REVIEW_SORT_PREFIX);
    try { on ||= localStorage.getItem(REVIEW_PREF_KEY) === '1'; } catch { /* private mode */ }
    els.reviewToggle.checked = on;
    els.table.classList.toggle('show-review', on);
    els.reviewToggle.addEventListener('change', () => {
      const show = els.reviewToggle.checked;
      els.table.classList.toggle('show-review', show);
      syncScroll();
      try { localStorage.setItem(REVIEW_PREF_KEY, show ? '1' : '0'); } catch { /* private mode */ }
    });
  }
}

function formatCoverageKPI(count, checked) {
  const n = Number(count) || 0;
  if (!checked) return fmt.format(n);
  const pct = Math.round((n / checked) * 100);
  return `${fmt.format(n)} (${pct}%)`;
}

/** Render the summary KPIs for the hospitals currently in view (the filtered set). */
function renderKPIs(stats) {
  const set = (k, v) => { const n = document.querySelector(`[data-kpi="${k}"]`); if (n) n.textContent = v; };
  const o = stats.byOwnership;
  const f = stats.byFunding;
  set('total', fmt.format(stats.total));
  set('states', fmt.format(stats.statesCovered));
  set('funding', `${fmt.format(f['non-profit'])} / ${fmt.format(f.profit)}`);
  set('ownership', `${fmt.format(o.community)} · ${fmt.format(o.federal)} · ${fmt.format(o.state)}`);
  set('website', `${stats.websiteCoverage.toFixed(1)}%`);

  const cov = stats.policyCoverage;
  const checked = cov.checked;
  const linkErrors = cov.linkErrors;
  set('policy-checked', fmt.format(checked));
  set('policy-fap', formatCoverageKPI(cov.withFap, checked));
  set('policy-charity', formatCoverageKPI(cov.withCharityCare, checked));
  set('policy-discount', formatCoverageKPI(cov.withUninsuredDiscount, checked));
  set('policy-missing', formatCoverageKPI(cov.missingAll, checked));
  const linkErrEl = document.querySelector('[data-kpi="policy-link-errors"]');
  if (linkErrEl) {
    linkErrEl.textContent = fmt.format(linkErrors);
    linkErrEl.classList.toggle('kpi-has-errors', linkErrors > 0);
  }

  if (els.kpiScope) {
    const all = state.records.length;
    const narrowed = stats.total < all;
    els.kpiScope.textContent = narrowed
      ? `Statistics below reflect the ${fmt.format(stats.total)} of ${fmt.format(all)} hospitals matching your current filters.`
      : '';
    els.kpiScope.hidden = !narrowed;
  }
}

function populateStateSelect() {
  const opts = stateOptions(state.records).map(({ code, count }) =>
    el('option', { value: code }, `${code} (${fmt.format(count)})`));
  els.state.replaceChildren(el('option', { value: 'all' }, `All states (${fmt.format(state.records.length)})`), ...opts);
}

function populateSystemSelect() {
  const opts = systemOptions(state.records).map(({ key, count }) =>
    el('option', { value: key }, `${key} (${fmt.format(count)})`));
  const independent = state.records.filter((r) => !r.system).length;
  els.system.replaceChildren(
    el('option', { value: 'all' }, 'All systems'),
    el('option', { value: INDEPENDENT_SYSTEM }, `Independent (${fmt.format(independent)})`),
    ...opts,
  );
}

/** Add an "Unknown" option only when the dataset actually contains unknowns. */
function addUnknownOptions(stats) {
  for (const [select, count] of [[els.ownership, stats.byOwnership.unknown], [els.funding, stats.byFunding.unknown]]) {
    if (count > 0 && !select.querySelector('option[value="unknown"]')) select.append(el('option', { value: 'unknown' }, 'Unknown'));
  }
}

function syncControls() {
  syncReviewFilters();
  const f = state.filters;
  els.q.value = f.q;
  for (const k of ['state', 'ownership', 'funding', 'system', 'website', 'policy']) {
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
  tableWrap.scrollTop = 0;
  syncScroll();
  renderHeaders();
}

/** Recompute filtered+sorted rows, then render. */
function update({ resetPage = true } = {}) {
  const filtered = filterRecords(state.records, state.filters, state.index);
  state.filtered = sortRecords(filtered, state.sort.key, state.sort.dir);
  if (resetPage) state.page = 1;
  syncURL();
  renderKPIs(computeStats(state.filtered));
  renderTable();
}

/* ---------- events ---------- */

const onSearch = debounce(() => { state.filters.q = els.q.value; update(); }, 150);
els.q.addEventListener('input', onSearch);
els.form.addEventListener('submit', (e) => e.preventDefault());

for (const k of ['state', 'ownership', 'funding', 'system', 'website', 'policy']) {
  els[k].addEventListener('change', () => { state.filters[k] = els[k].value; update(); });
}

// Clicking a hospital's system narrows the directory to that system.
els.rows.addEventListener('click', (e) => {
  const btn = e.target.closest('button.system-link');
  if (!btn) return;
  state.filters.system = btn.dataset.system;
  syncControls();
  update();
  els.system.focus();
});

els.rows.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-evidence]');
  if (!btn) return;
  const record = state.filtered.find((r) => r.id === btn.dataset.id);
  const col = REVIEW_COLUMNS.find((c) => c.key === btn.dataset.evidence);
  if (record && col) openEvidence(record, col);
});
$('#evidence-close').addEventListener('click', () => els.evidence.close());
els.evidence.addEventListener('click', (e) => { if (e.target === els.evidence) els.evidence.close(); });
els.evidence.addEventListener('close', () => { evidenceRequest++; });

if (els.modal) {
  els.modalClose.addEventListener('click', closePdfModal);
  if (els.modalVersion) {
    els.modalVersion.addEventListener('change', () => {
      if (!activeModalState) return;
      const idx = Number(els.modalVersion.value);
      const selected = activeModalState.versions[idx];
      if (selected) applyModalVersion(activeModalState.policyTypeLabel, selected, activeModalState.hasArchive);
    });
  }
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closePdfModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.modal.hidden) closePdfModal();
  });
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

for (const th of els.heads) bindSortHeader(th);

els.exportBtn.addEventListener('click', () => {
  const blob = new Blob(['﻿', toCSV(state.filtered, state.hasReviews ? [...CSV_COLUMNS, ...REVIEW_CSV_COLUMNS] : CSV_COLUMNS)], { type: 'text/csv;charset=utf-8' });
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
    const [records, meta, reviews] = await Promise.all([
      fetchJSON('./data/hospitals.json'),
      fetchJSON('./data/meta.json', true),
      fetchJSON('./data/hospital-reviews.json', true),
    ]);
    if (!Array.isArray(records)) throw new Error('hospitals.json is not a list');
    state.records = records;
    const reviewed = reviews ? attachReviews(records, reviews) : 0;
    if (reviewed) {
      state.summaries = reviews.summaries || {};
      setupReviewColumns(reviewed);
    }
    state.index = buildSearchIndex(records);
    const stats = computeStats(records);
    populateStateSelect();
    populateSystemSelect();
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
