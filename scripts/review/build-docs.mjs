#!/usr/bin/env node
// Stage 1 of the policy-review workflow: turn every distinct stored policy document into Markdown
// and write the review queue (reviews/queue.json).
//
// A "document" is one unique PDF (by sha256) or one unique HTML-only policy URL. System-level
// policies shared by many hospitals are therefore converted and reviewed once.
//
//   node scripts/review/build-docs.mjs                 # PDFs (offline) + HTML from the reviews/html/ cache
//   node scripts/review/build-docs.mjs --fetch-html    # also download HTML-only policies not cached yet
//   node scripts/review/build-docs.mjs --only <docId,...>
//
// Output (all under reviews/):
//   markdown/<docId>.md   converted text with a provenance header and page markers
//   html/<docId>.html     raw HTML snapshot of an html_only policy (fetched once, then reused)
//   queue.json            [{ docId, file_name, kind, source_url, local_path, roles, hospital_ids, pages, chars, status }]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdfPages } from '../pdf-text.mjs';
import { htmlToMarkdown } from '../regulations/build-kb.mjs';
import { detectWafBlock } from '../crawl-policies.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'reviews');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) FAPFinder-review/1.0 (+https://milec.github.io/FAPFinder/)';
const ROLES = { fap: 'FAP', charityCare: 'Charity Care', uninsuredDiscount: 'Uninsured Discount' };
const MIN_TEXT_CHARS = 400; // below this the document is treated as unreadable (scanned image / empty page)

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const pdfDocId = (sha) => `p-${sha.slice(0, 16)}`;
export const htmlDocId = (url) => `h-${sha256(url).slice(0, 16)}`;

/** Collect the distinct documents behind every hospital's fap / charityCare / uninsuredDiscount entry. */
export function collectDocuments(hospitals) {
  const docs = new Map();
  for (const h of hospitals) {
    const p = h.policies;
    if (!p) continue;
    for (const [key, role] of Object.entries(ROLES)) {
      const e = p[key];
      if (!e) continue;
      let doc = null;
      if (e.status === 'found' && e.localPath && e.sha256) {
        const docId = pdfDocId(e.sha256);
        doc = docs.get(docId) || { docId, kind: 'pdf', source_url: e.sourceUrl || null, local_path: e.localPath, sha256: e.sha256 };
      } else if (e.status === 'html_only' && e.sourceUrl) {
        const docId = htmlDocId(e.sourceUrl);
        doc = docs.get(docId) || { docId, kind: 'html', source_url: e.sourceUrl, local_path: `reviews/html/${docId}.html` };
      }
      if (!doc) continue;
      doc.roles ??= new Set();
      doc.hospital_ids ??= new Set();
      doc.roles.add(role);
      doc.hospital_ids.add(h.id);
      docs.set(doc.docId, doc);
    }
  }
  return [...docs.values()]
    .map((d) => ({ ...d, file_name: `${d.docId}.md`, roles: [...d.roles].sort(), hospital_ids: [...d.hospital_ids].sort() }))
    .sort((a, b) => a.docId.localeCompare(b.docId));
}

/** Light structure for one-line-per-page PDF text: break before section labels, numbered items and bullets. */
export function pdfPageToMarkdown(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/ ?[•●▪] ?/g, '\n- ')
    .replace(/ (?=(?:[IVX]{1,4}|[A-Z]|\d{1,2})\. [A-Z][a-z])/g, '\n\n')
    .replace(/(?<=[a-z0-9.)\]"”;,]) (?=[A-Z][A-Z&/,' -]{3,40}:(?: |$))/g, '\n\n')
    .trim();
}

export function docHeader(doc, extra = {}) {
  const lines = [
    `# ${doc.file_name}`,
    '',
    `> **Document:** ${doc.docId} (${doc.kind.toUpperCase()})`,
    `> **Source URL:** ${doc.source_url || 'unknown'}`,
    doc.kind === 'pdf' ? `> **Stored file:** ${doc.local_path} (sha256 ${doc.sha256})` : `> **Snapshot:** ${doc.local_path}${extra.fetchedAt ? ` (fetched ${extra.fetchedAt})` : ''}`,
    `> **Filed by hospitals as:** ${doc.roles.join(', ')} · **Hospitals using it:** ${doc.hospital_ids.length}`,
    extra.pages != null ? `> **Pages:** ${extra.pages}` : null,
    '',
    '<!-- Text below is machine-extracted from the source. Quote it verbatim as evidence. -->',
    '',
  ];
  return lines.filter((l) => l !== null).join('\n');
}

const NO_PAGE_TEXT = '*[no extractable text on this page]*';

/** Characters of real document text in converted Markdown: the header, page markers and empty-page notes do not count. */
export function documentTextLength(md) {
  return (md.split('-->').slice(1).join('-->') || md)
    .replace(/^## Page \d+$/gm, '')
    .replaceAll(NO_PAGE_TEXT, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

/** Is this English prose? Fonts without a usable Unicode map extract as long but meaningless text. */
export function looksReadable(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const common = words.filter((w) => /^(?:the|of|and|to|or|for|a|in|is|be|are|that|by|with)$/i.test(w)).length;
  return words.length >= 50 && common / words.length > 0.1;
}

/** Page texts from poppler's pdftotext. Returns null when the tool is not installed, [] when it cannot read the file. */
export function pdftotextPages(buf) {
  try {
    const out = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], { input: buf, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000, stdio: ['pipe', 'pipe', 'ignore'] });
    return out.replace(/\f$/, '').split('\f');
  } catch (e) {
    return e.code === 'ENOENT' ? null : [];
  }
}

/**
 * Convert a PDF with the built-in reader; when that finds almost no text, retry with pdftotext.
 * `fallbackMissing` is true when the retry was needed but pdftotext is not installed.
 */
export function pdfToMarkdown(doc, buf, { fallback = pdftotextPages } = {}) {
  const { pages, pageCount } = extractPdfPages(buf, { maxPages: 400 });
  let texts = pages;
  let count = pageCount;
  let fallbackMissing = false;
  if (pages.join(' ').replace(/\s+/g, ' ').trim().length < MIN_TEXT_CHARS) {
    const alt = fallback(buf);
    if (alt === null) fallbackMissing = true;
    else if (looksReadable(alt.join(' '))) {
      texts = alt;
      count = alt.length;
    }
  }
  const body = texts.map((t, i) => `## Page ${i + 1}\n\n${pdfPageToMarkdown(t) || NO_PAGE_TEXT}`).join('\n\n');
  return { md: `${docHeader(doc, { pages: count })}${body}\n`, pages: count, fallbackMissing };
}

/** Main readable region of a policy web page: <main>, else <article>, else <body>. */
export function mainHtml(html) {
  for (const tag of ['main', 'article', 'body']) {
    const m = html.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*)</${tag}>`, 'i'));
    if (m && m[1].replace(/<[^>]+>/g, '').trim().length > 200) return m[1];
  }
  return html;
}

export function htmlDocToMarkdown(doc, html, fetchedAt) {
  const md = htmlToMarkdown(mainHtml(html), { baseUrl: doc.source_url })
    .replace(/^(#{1,5}) /gm, '#$1 '); // keep the document's own headings below the header's h1
  return { md: `${docHeader(doc, { fetchedAt })}${md}`, pages: null };
}

/** Drop scripts, styles, inline SVG and comments from a snapshot: the text and links are what the review needs. */
export function slimHtml(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/\s(?:style|class|data-[\w-]+|on\w+)="[^"]*"/gi, '')
    .replace(/\n\s*\n+/g, '\n');
}

async function fetchHtml(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  const text = await r.text();
  return { status: r.status, text, contentType: r.headers.get('content-type') || '' };
}

async function main() {
  const args = process.argv.slice(2);
  const fetchHtmlFlag = args.includes('--fetch-html');
  const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
  for (const d of ['markdown', 'html']) mkdirSync(join(OUT, d), { recursive: true });

  const hospitals = JSON.parse(readFileSync(join(ROOT, 'data', 'hospitals.json'), 'utf8'));
  const docs = collectDocuments(Array.isArray(hospitals) ? hospitals : hospitals.hospitals);
  const queuePath = join(OUT, 'queue.json');
  const prev = existsSync(queuePath) ? new Map(JSON.parse(readFileSync(queuePath, 'utf8')).documents.map((d) => [d.docId, d])) : new Map();
  const counts = {};
  let lastHost = new Map();

  for (const doc of docs) {
    if (only && !only.has(doc.docId)) {
      Object.assign(doc, { pages: prev.get(doc.docId)?.pages ?? null, chars: prev.get(doc.docId)?.chars ?? 0, status: prev.get(doc.docId)?.status ?? 'pending' });
      continue;
    }
    let result = null;
    let status = 'ready';
    try {
      if (doc.kind === 'pdf') {
        result = pdfToMarkdown(doc, readFileSync(join(ROOT, doc.local_path)));
        const mdPath = join(OUT, 'markdown', doc.file_name);
        if (result.fallbackMissing && existsSync(mdPath)) {
          const old = readFileSync(mdPath, 'utf8');
          if (documentTextLength(old) >= MIN_TEXT_CHARS) { // converted earlier with pdftotext: do not lose that text
            console.warn(`! ${doc.docId}: needs pdftotext (poppler-utils), which is not installed; keeping the existing Markdown`);
            result = { md: old, pages: prev.get(doc.docId)?.pages ?? result.pages };
          }
        }
      } else {
        const snap = join(ROOT, doc.local_path);
        const metaPath = snap.replace(/\.html$/, '.json');
        if (!existsSync(snap) && fetchHtmlFlag) {
          const host = new URL(doc.source_url).host;
          const wait = (lastHost.get(host) || 0) + 3000 - Date.now(); // ≥3 s between requests to one host
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          lastHost.set(host, Date.now());
          const r = await fetchHtml(doc.source_url).catch((e) => ({ status: null, text: '', error: e.message }));
          const waf = detectWafBlock({ httpStatus: r.status, text: r.text });
          if (r.status === 200 && !waf && /html/i.test(r.contentType)) {
            writeFileSync(snap, slimHtml(r.text));
            writeFileSync(metaPath, JSON.stringify({ url: doc.source_url, fetched_at: new Date().toISOString(), http_status: r.status }, null, 2) + '\n');
          } else {
            status = waf ? 'blocked' : 'fetch_failed';
          }
        }
        if (existsSync(snap)) {
          const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
          result = htmlDocToMarkdown(doc, readFileSync(snap, 'utf8'), meta.fetched_at);
        } else if (status === 'ready') status = ['blocked', 'fetch_failed'].includes(prev.get(doc.docId)?.status) ? prev.get(doc.docId).status : 'not_fetched';
      }
    } catch (e) {
      status = 'convert_failed';
      doc.error = e.message;
    }
    if (result) {
      const bodyChars = result.md.split('-->').slice(1).join('-->').replace(/\s+/g, ' ').trim().length;
      if (documentTextLength(result.md) < MIN_TEXT_CHARS) status = 'no_text';
      writeFileSync(join(OUT, 'markdown', doc.file_name), result.md);
      Object.assign(doc, { pages: result.pages, chars: bodyChars });
    } else Object.assign(doc, { pages: null, chars: 0 });
    doc.status = status;
    counts[status] = (counts[status] || 0) + 1;
  }

  writeFileSync(
    queuePath,
    JSON.stringify({ generated_at: new Date().toISOString(), documents: docs.map(({ sha256: _s, ...d }) => d) }, null, 1) + '\n',
  );
  console.log(`queue: ${docs.length} documents (${docs.filter((d) => d.kind === 'pdf').length} PDF, ${docs.filter((d) => d.kind === 'html').length} HTML)`, counts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`✗ ${err.stack || err.message}`);
    process.exit(1);
  });
}
