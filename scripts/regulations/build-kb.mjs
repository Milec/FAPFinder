#!/usr/bin/env node
// Build the offline regulatory knowledge base in regulations/ (Worksheet S-10 / FAP audit rules).
//
// Downloads each source into regulations/raw/, converts it to clean Markdown in regulations/,
// and writes regulations/manifest.json (source_url, downloaded_at, effective_date_or_transmittal,
// sha256 of the raw artifact). regulations/s10_rubric.md is hand-written from these files.
//
// Usage:
//   node scripts/regulations/build-kb.mjs             # download everything, then convert
//   node scripts/regulations/build-kb.mjs --offline   # re-convert from regulations/raw/ only
//   --prm-transmittal N   pin the PRM 15-2 Chapter 40 transmittal (default: highest r<N>p240i.pdf found)
//
// The WPS page is a JavaScript app; it is rendered with Playwright (npm install --no-save playwright;
// FAP_CHROME=/path/to/chrome to use an installed browser). Everything else is a plain GET.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdfPages } from '../pdf-text.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'regulations');
const RAW = join(OUT, 'raw');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) FAPFinder-regulations/1.0 (+https://milec.github.io/FAPFinder/)';
const ECFR_DATE_API = 'https://www.ecfr.gov/api/versioner/v1';

/* ---------------------------------------------------------------- text helpers */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', sect: '§', hellip: '…', bull: '•', reg: '®', copy: '©', trade: '™', middot: '·' };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function tidyMarkdown(md) {
  return md
    .split('\n')
    .map((l) => l.replace(/(\S)[ \t]+/g, '$1 ').replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
}

/* ---------------------------------------------------------------- HTML -> Markdown */

const DROP_BLOCKS = /<(script|style|noscript|svg|nav|form|button|select|iframe|template|header|footer)\b[\s\S]*?<\/\1>/gi;

/** Small dependency-free HTML -> Markdown for article content (headings, paragraphs, lists, links, tables). */
export function htmlToMarkdown(html, { baseUrl = null } = {}) {
  const src = html.replace(/<!--[\s\S]*?-->/g, '').replace(DROP_BLOCKS, '');
  let out = '';
  const lists = [];
  let href = null;
  let linkText = '';
  let row = null;
  let rows = null;
  let cell = null;
  const emit = (s) => {
    if (cell !== null) cell += s;
    else if (href !== null) linkText += s;
    else out += s;
  };
  for (const tok of src.match(/<[^>]+>|[^<]+/g) || []) {
    if (tok[0] !== '<') {
      emit(decodeEntities(tok).replace(/\s+/g, ' '));
      continue;
    }
    const m = tok.match(/^<\s*(\/?)\s*([a-z0-9]+)([^>]*)>/i);
    if (!m) continue;
    const [, close, rawName, attrs] = m;
    const name = rawName.toLowerCase();
    if (/^h[1-6]$/.test(name)) emit(close ? '\n\n' : `\n\n${'#'.repeat(Number(name[1]))} `);
    else if (['p', 'div', 'section', 'article', 'main', 'blockquote', 'dl'].includes(name)) emit('\n\n');
    else if (name === 'br') emit('\n');
    else if (name === 'ul' || name === 'ol') {
      if (close) lists.pop();
      else lists.push({ ordered: name === 'ol', n: 0 });
      emit('\n');
    } else if (name === 'li' && !close) {
      const l = lists[lists.length - 1];
      const indent = '  '.repeat(Math.max(0, lists.length - 1));
      emit(`\n${indent}${l?.ordered ? `${++l.n}.` : '-'} `);
    } else if ((name === 'strong' || name === 'b') && cell === null) emit('**');
    else if ((name === 'em' || name === 'i') && cell === null) emit('*');
    else if (name === 'dt') emit(close ? '**\n' : '\n**');
    else if (name === 'a') {
      if (!close) {
        const h = attrs.match(/href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i);
        let u = h ? decodeEntities(h[1] ?? h[2]) : null;
        if (u && baseUrl && !/^(https?:|mailto:)/i.test(u) && !u.startsWith('#')) {
          try { u = new URL(u, baseUrl).href; } catch { u = null; }
        }
        href = u && /^(https?:|mailto:)/i.test(u) ? u : null;
        linkText = '';
      } else if (href !== null) {
        const t = linkText.trim();
        const h = href;
        href = null;
        emit(t ? (t === h ? `<${h}>` : `[${t}](${h})`) : '');
      }
    } else if (name === 'table') {
      if (!close) rows = [];
      else if (rows) {
        const width = Math.max(...rows.map((r) => r.length), 1);
        const line = (r) => `| ${Array.from({ length: width }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`;
        const body = rows.map(line);
        if (body.length) body.splice(1, 0, `| ${Array(width).fill('---').join(' | ')} |`);
        rows = null;
        out += `\n\n${body.join('\n')}\n\n`;
      }
    } else if (name === 'tr' && rows) {
      if (!close) row = [];
      else if (row) { rows.push(row); row = null; }
    } else if ((name === 'td' || name === 'th') && row) {
      if (!close) cell = '';
      else if (cell !== null) { row.push(cell.replace(/\s+/g, ' ').trim()); cell = null; }
    }
  }
  return tidyMarkdown(
    out
      .split('\n')
      .map((l) => (/^\s+(?:-|\d+\.) /.test(l) ? l.trimEnd() : l.trim()))
      .map((l) => ((l.match(/\*\*/g) || []).length % 2 ? l.replace(/\*\*(?=\s*$)/, '') : l))
      .join('\n')
      .replace(/\*\*\s*\*\*/g, '')
      .replace(/^(#{1,6}) *\n+/gm, '$1 ')
      .replace(/^#{1,6}\s*$/gm, ''),
  );
}

/* ---------------------------------------------------------------- eCFR XML -> Markdown */

/** eCFR versioner "full" XML for one section -> Markdown (paragraph labels and italics kept verbatim). */
export function ecfrXmlToMarkdown(xml) {
  let out = '';
  let rows = null;
  let row = null;
  let cell = null;
  const emit = (s) => (cell !== null ? (cell += s) : (out += s));
  for (const tok of xml.replace(/<\?xml[^>]*\?>/, '').match(/<[^>]+>|[^<]+/g) || []) {
    if (tok[0] !== '<') {
      emit(decodeEntities(tok).replace(/\s+/g, ' '));
      continue;
    }
    const m = tok.match(/^<\s*(\/?)\s*([A-Za-z0-9]+)([^>]*?)(\/?)>/);
    if (!m) continue;
    const [, close, rawName, attrs, selfClose] = m;
    const name = rawName.toUpperCase();
    if (name === 'HEAD') emit(close ? '\n\n' : '\n\n# ');
    else if (['P', 'FP', 'PSPACE', 'NOTE', 'EXTRACT'].includes(name)) emit('\n\n');
    else if (name === 'HED') emit(close ? '**\n\n' : '\n\n**');
    else if (name === 'EXAMPLE') emit('\n\n');
    else if (name === 'I' || (name === 'E' && /T="0?3"/.test(attrs))) emit('*');
    else if (name === 'E' && /T="0?2"/.test(attrs)) emit('**');
    else if (name === 'SU') emit(close ? '' : '^');
    else if (name === 'BR' || selfClose) emit(name === 'BR' ? '\n' : '');
    else if (name === 'CITA') emit(close ? '*\n' : '\n\n*Source: ');
    else if (name === 'TABLE') {
      if (!close) rows = [];
      else if (rows) {
        const width = Math.max(...rows.map((r) => r.length), 1);
        const line = (r) => `| ${Array.from({ length: width }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`;
        const body = rows.map(line);
        if (body.length) body.splice(1, 0, `| ${Array(width).fill('---').join(' | ')} |`);
        rows = null;
        out += `\n\n${body.join('\n')}\n\n`;
      }
    } else if (name === 'TR' && rows) {
      if (!close) row = [];
      else if (row) { rows.push(row); row = null; }
    } else if ((name === 'TD' || name === 'TH') && row) {
      if (!close) cell = '';
      else if (cell !== null) { row.push(cell.replace(/\s+/g, ' ').trim()); cell = null; }
    }
  }
  return tidyMarkdown(out.replace(/\(\*([0-9a-zA-Z]{1,6})\*\)/g, '($1)').replace(/\*\s+\*/g, ' ').replace(/\*\*\s*\*\*/g, '').replace(/\*Source: \s*/g, '*Source: ').replace(/\s+\*\n/g, '*\n'));
}

/* ---------------------------------------------------------------- PRM 15-2 Chapter 40 -> Markdown */

const SEC = String.raw`\d{4}(?:\.\d+)?(?: \(Cont\.\))?`;
const HEADER_A = new RegExp(String.raw`^(?:${SEC} )?FORM CMS-2552-10 (\d\d-\d\d)(?: ${SEC}(?=\s))?\s*`);
const HEADER_B = new RegExp(String.raw`^(\d\d-\d\d) FORM CMS-2552-10 ${SEC}\s*`);
const FOOTER = /\s*(?:Rev\. (\d+) (40-[\d.]+)|(40-[\d.]+) Rev\. (\d+))\s*$/;

/** One PRM page -> { rev date, manual page, revision, body text } with running header/footer removed. */
export function splitPrmPage(text) {
  let t = text.replace(/\s+/g, ' ').trim();
  let revDate = null;
  const a = t.match(HEADER_A) || t.match(HEADER_B);
  if (a) {
    revDate = a[1];
    t = t.slice(a[0].length);
  }
  let manualPage = null;
  let revision = null;
  const f = t.match(FOOTER);
  if (f) {
    manualPage = f[2] || f[3];
    revision = f[1] || f[4];
    t = t.slice(0, f.index);
  }
  return { revDate, manualPage, revision, body: t.trim() };
}

/** Restore structure in PRM prose: section headings, Line/Column items, definitions, bullets, notes. */
export function formatPrmBody(body) {
  return body
    .replace(/(^|\s)(4012\.) (WORKSHEET S-10 - HOSPITAL UNCOMPENSATED AND INDIGENT CARE DATA\.)/g, '\n\n## $2 $3\n\n')
    .replace(/(^|\s)(4012\.[12]) (Part I{1,2} - [^.]+\.)--\s*/g, '\n\n## $2 $3\n\n')
    .replace(/(^|\s)(Part I{1,2} - [A-Z][^.]*\.)--\s*/g, "\n\n### $2\n\n")
    .replace(/(^|\s)Definitions\.--\s*/g, "\n\n### Definitions\n\n")
    .replace(/(^|\s)(Exhibit 3[BC]) -- ([^.]*?Instructions and Form)\s*/g, '\n\n## $2 -- $3\n\n')
    .replace(/(^|\s)(EXHIBIT 3[BC]) (TITLE )/g, '\n\n### $2 (form layout)\n\n$3')
    .replace(/(^|\s)(Lines? \d+(?:\.\d+)?(?:(?:,| and| through) \d+(?:\.\d+)?)*)--/g, '\n\n**$2**--')
    .replace(/(^|\s)(Columns? \d+(?:(?:,| and|,? and) \d+)*(?: \([^)]*\))?)(:|--)/g, '\n\n**$2**$3')
    .replace(/(^|[.:)] |\n\n)([A-Z][A-Za-z ,/&()-]{2,70}?)--(?=[A-Z ])/g, (m, pre, term) =>
      /^(Line|Lines|Column|Columns|Part)\b/.test(term) ? m : `${pre.trim() ? pre : ''}\n\n**${term}**--`,
    )
    .replace(/(^|\s)([A-C])\. (For cost reporting periods|Effective for cost reporting periods)/g, '\n\n**$2.** $3')
    .replace(/\s*•\s*/g, '\n- ')
    .replace(/(^|\s)(NOTE:)/g, '\n\n**$2**')
    .replace(/(\n- (?![Ee]nter )[^\n]*?\.) (?=Effective for cost reporting|For cost reporting periods beginning|Exhibit 3[BC] presents|Submit Exhibit)/g, "$1\n\n")
    .replace(/^ +/gm, "");
}

export function prmSectionToMarkdown(pages, { startPage, endPage }) {
  const parts = [];
  for (let p = startPage; p <= endPage; p++) {
    const { revDate, manualPage, revision, body } = splitPrmPage(pages[p - 1]);
    const tag = [manualPage && `p. ${manualPage}`, revision && `Rev. ${revision}`, revDate && `(${revDate})`].filter(Boolean).join(' · ');
    parts.push(`\n\n*[Manual ${tag || `PDF page ${p}`} — PDF page ${p}]*\n\n${/reserved for future use/i.test(body) ? '*This page is reserved for future use.*' : formatPrmBody(body)}`);
  }
  return tidyMarkdown(parts.join('\n'));
}

/** Locate §4012 (through Exhibit 3C) in Chapter 40: first page that opens 4012., up to the page before 4012.50 / §4013. */
export function findSection4012(pages) {
  const start = pages.findIndex((t) => /4012\. WORKSHEET S-10 - HOSPITAL UNCOMPENSATED/.test(t));
  if (start < 0) throw new Error('Section 4012 not found');
  let end = pages.findIndex((t, i) => i > start && /(^|\s)(4012\.50 WORKSHEET S-12|4013\. WORKSHEET)/.test(t.replace(/\s+/g, ' ')));
  if (end < 0) throw new Error('End of Section 4012 not found');
  return { startPage: start + 1, endPage: end };
}

/* ---------------------------------------------------------------- CMS Q&A PDFs -> Markdown */

export function faqPdfToMarkdown(pages) {
  const t = pages
    .map((p) => p.replace(/\s+/g, ' ').trim().replace(/^\d{1,2} (?=[A-Z])/, '').replace(/ \d{1,2}$/, ''))
    .join(' ');
  return tidyMarkdown(
    t
      .replace(/(^|\s)(Q\d+\.)\s*/g, '\n\n### $2 ')
      .replace(/(^|\s)(A\d+\.)\s*/g, '\n\n**$2** ')
      .replace(/([.?)"] )\d{1,2} (?=\d{1,2}\. [A-Z])/g, '$1') // stray page number before a numbered question
      .replace(/(^|[.?)"] )(\d{1,2})\. (?=[A-Z])/g, '$1\n\n### $2. ')
      .replace(/^(### \d{1,2}\. [^\n?]{5,300}\?) +/gm, '$1\n\n') // numbered question heading, answer as body
      .replace(/\s*•\s*/g, '\n- '),
  );
}

/* ---------------------------------------------------------------- downloading */

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function download(url, file, { headers = {} } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  writeFileSync(join(RAW, file), buf);
  return { buf, finalUrl: r.url, lastModified: r.headers.get('last-modified'), contentType: r.headers.get('content-type') };
}

async function exists(url) {
  const r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(30000) }).catch(() => null);
  return Boolean(r?.ok);
}

/** Highest transmittal N with https://www.cms.gov/files/document/r<N>p240i.pdf, probing upward from a known one. */
async function latestPrmTransmittal(from = 22) {
  let n = from;
  if (!(await exists(prmUrl(n)))) throw new Error(`PRM Chapter 40 transmittal ${n} not found`);
  let misses = 0;
  for (let k = n + 1; misses < 3; k++) {
    if (await exists(prmUrl(k))) { n = k; misses = 0; } else misses++;
  }
  return n;
}
const prmUrl = (n) => `https://www.cms.gov/files/document/r${n}p240i.pdf`;

async function renderWithBrowser(url) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true, ...(process.env.FAP_CHROME ? { executablePath: process.env.FAP_CHROME } : {}), args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ userAgent: UA });
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
    if (!resp?.ok()) throw new Error(`${url}: HTTP ${resp?.status()}`);
    await page.waitForTimeout(2000);
    return await page.evaluate(() => (document.querySelector('main') || document.body).outerHTML);
  } finally {
    await browser.close();
  }
}

/* ---------------------------------------------------------------- sources */

const SOURCES = {
  prm: { file: null, url: null },
  faqs: { file: 'cms-S-10-FAQs.pdf', url: 'https://www.cms.gov/Medicare/Compliance-and-Audits/Part-A-Cost-Report-Audit-and-Reimbursement/Downloads/S-10-FAQs.pdf' },
  ucc: { file: 'cms-worksheet-s-10-ucc-qandas.pdf', url: 'https://www.cms.gov/medicare/medicare-fee-for-service-payment/acuteinpatientpps/downloads/worksheet-s-10-ucc-qandas.pdf' },
  noridian: { file: 'noridian-jea-worksheet-s-10-audits.html', url: 'https://med.noridianmedicare.com/web/jea/audit-reimbursement/worksheet-s-10-audits' },
  wps: { file: 'wps-worksheet-s-10-charity-care-audits.html', url: 'https://www.wpsgha.com/guides-resources/view/worksheet-s-10-charity-care-audits' },
  cfr42: { file: 'ecfr-42-cfr-413.89.xml', title: 42, part: '413', section: '413.89', url: 'https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-B/part-413/subpart-F/section-413.89' },
  cfr26: { file: 'ecfr-26-cfr-1.501r-4.xml', title: 26, part: '1', section: '1.501(r)-4', url: 'https://www.ecfr.gov/current/title-26/chapter-I/subchapter-A/part-1/section-1.501(r)-4' },
};

async function ecfrMeta(src) {
  const titles = await (await fetch(`${ECFR_DATE_API}/titles.json`, { headers: { 'User-Agent': UA } })).json();
  const asOf = titles.titles.find((t) => t.number === src.title).up_to_date_as_of;
  const v = await (await fetch(`${ECFR_DATE_API}/versions/title-${src.title}.json?section=${encodeURIComponent(src.section)}`, { headers: { 'User-Agent': UA } })).json();
  const amended = (v.content_versions || []).map((x) => x.amendment_date).sort().pop();
  return { asOf, amended };
}

/* ---------------------------------------------------------------- main */

function header(title, lines) {
  return `# ${title}\n\n${lines.map((l) => `> ${l}`).join('\n')}\n\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const offline = args.includes('--offline');
  const pin = args.includes('--prm-transmittal') ? Number(args[args.indexOf('--prm-transmittal') + 1]) : null;
  mkdirSync(RAW, { recursive: true });
  const manifestPath = join(OUT, 'manifest.json');
  const prev = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { files: [] };
  const prevByFile = new Map(prev.files.map((f) => [f.raw_file, f]));
  const files = [];
  const now = new Date().toISOString();
  const log = (key, entry) => files.push({ key, ...entry });

  const fetchOrReuse = async (key, file, url, fetcher, extra) => {
    const path = join(RAW, file);
    if (offline) {
      if (!existsSync(path)) throw new Error(`--offline: missing ${path}`);
      const p = prevByFile.get(`raw/${file}`);
      const buf = readFileSync(path);
      log(key, { ...(p || {}), raw_file: `raw/${file}`, source_url: p?.source_url ?? url, sha256: sha256(buf), bytes: buf.length });
      return { buf, reused: true, meta: p };
    }
    const res = await fetcher();
    const buf = res.buf ?? readFileSync(path);
    log(key, { raw_file: `raw/${file}`, source_url: url, downloaded_at: new Date().toISOString(), sha256: sha256(buf), bytes: buf.length, http_last_modified: res.lastModified ?? null, ...extra(buf, res) });
    return { buf, res };
  };

  // 1. PRM 15-2 Chapter 40 (latest transmittal) -> Section 4012 + Exhibits 3B/3C
  let n = pin;
  if (!n && offline) n = Number((prev.files.find((f) => f.key === 'prm')?.raw_file || '').match(/r(\d+)p240i/)?.[1]);
  if (!n) n = await latestPrmTransmittal(22);
  const prmFile = `r${n}p240i.pdf`;
  const prm = await fetchOrReuse('prm', prmFile, prmUrl(n), () => download(prmUrl(n), prmFile), (buf) => {
    const first = extractPdfPages(buf, { maxPages: 2 }).pages.join(' ').replace(/\s+/g, ' ');
    const date = first.match(/Transmittal \d+ Date: ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
    const eff = first.match(/EFFECTIVE DATE: ([^.]+)\./)?.[1];
    return { effective_date_or_transmittal: `PRM 15-2 Chapter 40, Transmittal ${n}${date ? `, dated ${date}` : ''}${eff ? `; new/revised material effective: ${eff}` : ''}` };
  });
  const prmPages = extractPdfPages(prm.buf, { maxPages: 2000 }).pages;
  const range = findSection4012(prmPages);
  const prmFirst = prmPages.slice(0, 2).join(' ').replace(/\s+/g, ' ');
  const tDate = prmFirst.match(/Transmittal \d+ Date: ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
  const tEff = prmFirst.match(/EFFECTIVE DATE: ([^.]+)\./)?.[1];
  const s10Changes = [...prmFirst.matchAll(/•\s*(Worksheet S-10:[^•]+?)(?=\s*•|\s*$|\s+[A-Z][a-z]+ [A-Z])/g)].map((m) => m[1].trim());
  writeFileSync(
    join(OUT, 'cms_prm_15-2_ch40_sec4012.md'),
    header('CMS Pub. 15-2, Chapter 40 (Form CMS-2552-10), §4012 — Worksheet S-10, Hospital Uncompensated and Indigent Care Data', [
      `**Source:** Provider Reimbursement Manual, Part 2, Chapter 40, Transmittal ${n}${tDate ? ` (${tDate})` : ''} — ${prmUrl(n)}`,
      `**Transmittal effective date:** ${tEff || 'see transmittal'}${s10Changes.length ? `. S-10 changes in this transmittal: ${s10Changes.join('; ')}` : ''}`,
      `**Extract:** §4012 (Worksheet S-10), §4012.1 (Part I), §4012.2 (Part II), Exhibit 3B (Charity Care Listing) and Exhibit 3C (Listing of Total Bad Debts); PDF pages ${range.startPage}–${range.endPage} of ${prmPages.length}. Other worksheets are omitted.`,
      '**Format:** running page headers/footers removed; each page begins with an *[Manual p. … · Rev. … · (MM-YY)]* marker giving its revision and revision date. Text is verbatim from the PDF; headings and line breaks were restored for readability.',
    ]) + prmSectionToMarkdown(prmPages, range),
  );

  // 2. S-10 audit FAQs, UCC Q&As, Noridian, WPS -> one file
  const faqs = await fetchOrReuse('faqs', SOURCES.faqs.file, SOURCES.faqs.url, () => download(SOURCES.faqs.url, SOURCES.faqs.file), () => ({
    effective_date_or_transmittal: 'Undated CMS FAQ; text describes the FY 2017 cost report S-10 audits (2018–2019)',
  }));
  const ucc = await fetchOrReuse('ucc', SOURCES.ucc.file, SOURCES.ucc.url, () => download(SOURCES.ucc.url, SOURCES.ucc.file), (buf) => {
    const d = buf.toString('latin1').match(/\/CreationDate ?\(D:(\d{4})(\d\d)(\d\d)/);
    return { effective_date_or_transmittal: `Q&As following the FY 2018 IPPS Final Rule${d ? `; PDF created ${d[1]}-${d[2]}-${d[3]}` : ''}` };
  });
  const nor = await fetchOrReuse('noridian', SOURCES.noridian.file, SOURCES.noridian.url, () => download(SOURCES.noridian.url, SOURCES.noridian.file), (buf) => {
    const d = buf.toString('utf8').match(/Last Updated\s+([A-Z][a-z]{2} \d{1,2}\s*, \d{4})/)?.[1]?.replace(/\s+,/, ',');
    return { effective_date_or_transmittal: d ? `Page last updated ${d}` : 'undated web page' };
  });
  const wps = await fetchOrReuse('wps', SOURCES.wps.file, SOURCES.wps.url, async () => {
    const html = await renderWithBrowser(SOURCES.wps.url);
    const buf = Buffer.from(html, 'utf8');
    writeFileSync(join(RAW, SOURCES.wps.file), buf);
    return { buf, lastModified: null };
  }, (buf) => {
    const t = buf.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const pub = t.match(/Published on ([A-Z][a-z]{2} \d{1,2}, \d{4})/)?.[1];
    const upd = t.match(/Last Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})/)?.[1];
    return { effective_date_or_transmittal: [pub && `Published ${pub}`, upd && `last updated ${upd}`].filter(Boolean).join(', ') || 'undated web page', note: 'Rendered with headless Chromium (JavaScript app); raw file is the rendered <main> element' };
  });
  const entryFor = (k) => files.find((f) => f.key === k);
  const pdfPages = (buf) => extractPdfPages(buf, { maxPages: 200 }).pages;
  const norHtml = nor.buf.toString('utf8');
  const norArticle = pickArticle(norHtml, /Initial Documentation Request/);
  const wpsMd = htmlToMarkdown(wps.buf.toString('utf8'), { baseUrl: SOURCES.wps.url })
    .replace(/^[\s\S]*?(?=^# Worksheet S-10 Charity Care Audits)/m, '')
    .replace(/^This resource applies to the .* your selected region is ?\.?\n/m, '')
    .replace(/^#+ Worksheet S-10 Charity Care Audits\n+/, '')
    .replace(/\n(?:#+ )?(?:Was this (?:page|article) helpful|Feedback)[\s\S]*$/i, '\n');
  const section = (title, k, md) =>
    `# ${title}\n\n> **Source:** ${entryFor(k).source_url}\n> **Date:** ${entryFor(k).effective_date_or_transmittal}\n\n${demoteHeadings(md)}\n`;
  writeFileSync(
    join(OUT, 'cms_s10_audit_faqs.md'),
    tidyMarkdown(
      [
        section('CMS — Worksheet S-10 Audits: Frequently Asked Questions', 'faqs', faqPdfToMarkdown(pdfPages(faqs.buf))),
        section('CMS — Worksheet S-10 Hospital Uncompensated and Indigent Care Data: Questions and Answers (following the FY 2018 IPPS Final Rule)', 'ucc', faqPdfToMarkdown(pdfPages(ucc.buf))),
        section('Noridian Healthcare Solutions (JE Part A MAC) — Worksheet S-10 Audits', 'noridian', htmlToMarkdown(norArticle, { baseUrl: SOURCES.noridian.url })),
        section('WPS Government Health Administrators (J5/J8 Part A MAC) — Worksheet S-10 Charity Care Audits', 'wps', wpsMd),
      ].join('\n---\n\n'),
    ),
  );

  // 3-4. eCFR sections
  for (const [key, outFile, label] of [
    ['cfr42', '42_cfr_413_89_medicare_bad_debt.md', '42 CFR § 413.89'],
    ['cfr26', 'irc_501r4_fap_rules.md', '26 CFR § 1.501(r)-4'],
  ]) {
    const src = SOURCES[key];
    let meta = null;
    const got = await fetchOrReuse(key, src.file, src.url, async () => {
      meta = await ecfrMeta(src);
      const api = `${ECFR_DATE_API}/full/${meta.asOf}/title-${src.title}.xml?part=${encodeURIComponent(src.part)}&section=${encodeURIComponent(src.section)}`;
      const res = await download(api, src.file, { headers: { 'Accept-Encoding': 'gzip' } });
      return { ...res, api };
    }, (buf, res) => ({
      effective_date_or_transmittal: `eCFR current as of ${meta.asOf}; section last amended ${meta.amended}`,
      api_url: res.api,
    }));
    const e = entryFor(key);
    const body = ecfrXmlToMarkdown(got.buf.toString('utf8'));
    writeFileSync(
      join(OUT, outFile),
      header(`${label}`, [
        `**Source:** Electronic Code of Federal Regulations — ${src.url}`,
        `**Retrieved via:** ${e.api_url}`,
        `**Currency:** ${e.effective_date_or_transmittal}`,
      ]) + body.replace(/^# /, '## '),
    );
  }

  const manifest = {
    generated_at: now,
    generator: 'scripts/regulations/build-kb.mjs',
    files: files.map(({ key, ...f }) => ({ key, ...f })),
    derived: [
      { file: 'cms_prm_15-2_ch40_sec4012.md', from: ['prm'] },
      { file: 'cms_s10_audit_faqs.md', from: ['faqs', 'ucc', 'noridian', 'wps'] },
      { file: '42_cfr_413_89_medicare_bad_debt.md', from: ['cfr42'] },
      { file: 'irc_501r4_fap_rules.md', from: ['cfr26'] },
      { file: 's10_rubric.md', from: ['prm', 'faqs', 'ucc', 'noridian', 'wps', 'cfr42', 'cfr26'], note: 'hand-written synthesis' },
    ],
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Wrote regulations/ (${files.length} raw sources, PRM transmittal ${n}, §4012 = PDF pages ${range.startPage}-${range.endPage})`);
}

/** Lower every Markdown heading one level (so a source's own h1 sits under the source's section header). */
function demoteHeadings(md) {
  return md.replace(/^(#{1,5}) /gm, '#$1 ');
}

/** Outer HTML of the first <div class="journal-content-article…"> whose text matches `re` (Liferay CMS). */
export function pickArticle(html, re) {
  let from = 0;
  for (;;) {
    const i = html.indexOf('journal-content-article', from);
    if (i < 0) return html;
    const start = html.lastIndexOf('<div', i);
    let depth = 0;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = start;
    let m;
    let end = html.length;
    while ((m = tagRe.exec(html))) {
      depth += m[0][1] === '/' ? -1 : 1;
      if (depth === 0) { end = m.index + m[0].length; break; }
    }
    const seg = html.slice(start, end);
    if (re.test(seg.replace(/<[^>]+>/g, ' '))) return seg;
    from = i + 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`✗ ${err.stack || err.message}`);
    process.exit(1);
  });
}
