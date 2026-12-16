import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';

import { extractPdfPages, normalizeExtracted, parseCMap } from '../scripts/pdf-text.mjs';
import { auditPdfBuffer, passesStrictFapGate } from '../scripts/audit-blobs.mjs';

/**
 * Build a minimal PDF from { num: body } where body is a dict string, or
 * { dict, stream } for stream objects (stream is FlateDecode-compressed when `flate`).
 * No xref table: the reader scans `N 0 obj` headers, like most tolerant readers.
 */
function buildPdf(objects, rootNum = 1) {
  let out = '%PDF-1.7\n';
  const parts = [Buffer.from(out, 'latin1')];
  for (const [num, body] of Object.entries(objects)) {
    if (typeof body === 'string') {
      parts.push(Buffer.from(`${num} 0 obj\n${body}\nendobj\n`, 'latin1'));
    } else {
      const data = body.flate ? deflateSync(Buffer.from(body.stream, 'latin1')) : Buffer.from(body.stream, 'latin1');
      const dict = body.dict.replace(/>>\s*$/, `/Length ${data.length}${body.flate ? ' /Filter /FlateDecode' : ''} >>`);
      parts.push(Buffer.from(`${num} 0 obj\n${dict}\nstream\n`, 'latin1'), data, Buffer.from('\nendstream\nendobj\n', 'latin1'));
    }
  }
  parts.push(Buffer.from(`trailer\n<< /Root ${rootNum} 0 R >>\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

const page = (contents, fonts = '/F1 4 0 R') =>
  `<< /Type /Page /Parent 2 0 R /Resources << /Font << ${fonts} >> >> /Contents ${contents} >>`;
const catalog = { 1: '<< /Type /Catalog /Pages 2 0 R >>' };

describe('pdf-text structured reader', () => {
  test('reads Helvetica text in page order, and joins per-glyph Tj pieces using widths', () => {
    // Widths 500 for every code 32..126 at size 10 => each glyph advances 5 units.
    const widths = `[${Array(95).fill(500).join(' ')}]`;
    const glyphs = 'Federal'.split('').map((ch, i) => `1 0 0 1 ${100 + i * 5} 700 Tm (${ch}) Tj`).join(' ');
    const pdf = buildPdf({
      ...catalog,
      2: '<< /Type /Pages /Kids [5 0 R 3 0 R] /Count 2 >>',
      3: page('6 0 R'),
      4: `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 32 /Widths ${widths} >>`,
      5: page('7 0 R'),
      6: { dict: '<< >>', stream: 'BT /F1 10 Tf 100 700 Td (Second page) Tj ET' },
      7: { dict: '<< >>', stream: `BT /F1 10 Tf ${glyphs} 1 0 0 1 140 700 Tm (Poverty) Tj ET`, flate: true },
    });
    const { pages, pageCount } = extractPdfPages(pdf, { maxPages: 5 });
    assert.equal(pageCount, 2);
    assert.equal(pages[0], 'Federal Poverty'); // Kids order: object 5 is page 1
    assert.equal(pages[1], 'Second page');
  });

  test('decodes each font with its own ToUnicode map; simple fonts use 1-byte codes even with a 2-byte codespace', () => {
    // Two subset fonts map the same byte codes to different letters.
    const cmapA = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 3 beginbfchar <01> <0046> <02> <0050> <03> <004C> endbfchar endcmap end end';
    const cmapB = '1 begincodespacerange <00> <FF> endcodespacerange 3 beginbfchar <01> <0061> <02> <006E> <03> <0020> endbfchar';
    const pdf = buildPdf({
      ...catalog,
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: page('6 0 R', '/FA 4 0 R /FB 5 0 R'),
      4: '<< /Type /Font /Subtype /TrueType /BaseFont /AAAAAA+Sans /ToUnicode 7 0 R >>',
      5: '<< /Type /Font /Subtype /TrueType /BaseFont /AAAAAB+Sans /ToUnicode 8 0 R >>',
      6: { dict: '<< >>', stream: 'BT /FA 12 Tf 72 700 Td <010203> Tj 0 -20 Td /FB 12 Tf [<0102>-50<0302>] TJ ET', flate: true },
      7: { dict: '<< >>', stream: cmapA },
      8: { dict: '<< >>', stream: cmapB },
    });
    assert.equal(extractPdfPages(pdf).pages[0], 'FPL\nan n');
  });

  test('treats a page\'s content streams as one stream (operators may straddle the boundary)', () => {
    const pdf = buildPdf({
      ...catalog,
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: page('[6 0 R 7 0 R]'),
      4: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      6: { dict: '<< >>', stream: 'BT /F1 10 Tf 72 700 Td [(a wide )-200(variety)]' },
      7: { dict: '<< >>', stream: 'TJ ET' },
    });
    assert.match(extractPdfPages(pdf).pages[0], /a wide variety/);
  });

  test('resolves objects stored inside compressed object streams', () => {
    const inner = ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>', page('6 0 R'), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let header = '';
    let body = '';
    [2, 3, 4].forEach((n, i) => {
      header += `${n} ${body.length} `;
      body += `${inner[i]}\n`;
    });
    const pdf = buildPdf({
      ...catalog,
      5: { dict: `<< /Type /ObjStm /N 3 /First ${header.length} >>`, stream: header + body, flate: true },
      6: { dict: '<< >>', stream: 'BT /F1 10 Tf 72 700 Td (Inside an object stream) Tj ET' },
    });
    assert.equal(extractPdfPages(pdf).pages[0], 'Inside an object stream');
  });

  test('parseCMap handles bfrange with array destinations and normalizeExtracted expands ligatures', () => {
    const cm = parseCMap('1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfrange <10> <12> <0041> <20> <21> [<FB01> <00E9>] endbfrange');
    assert.equal(cm.map.get(0x11), 'B');
    assert.equal(normalizeExtracted(cm.map.get(0x20) + 'nancial caf' + cm.map.get(0x21)), 'financial cafe');
  });

  test('strict gate: a FAP that mentions HIPAA in passing still passes; a HIPAA notice does not', () => {
    const fap = 'Financial Assistance Policy under IRC Section 501(r). Patients at or below 200% of the Federal Poverty Guidelines (FPL) ' +
      'receive Charity Care for medically necessary and emergency medical care; charges never exceed Amounts Generally Billed. ' +
      'Information is handled under HIPAA. A sliding scale applies above 200%.';
    const hipaa = 'Notice of Privacy Practices under HIPAA. This notice describes medical records request procedures and how health ' +
      'information about patients at our hospital may be used and disclosed, and how you can get access to this information.';
    const mk = (text) => buildPdf({
      ...catalog,
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: page('6 0 R'),
      4: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      6: { dict: '<< >>', stream: `BT /F1 10 Tf 72 700 Td (${text.replace(/[()]/g, (c) => `\\${c}`)}) Tj ET` },
    });
    const a = auditPdfBuffer(mk(fap));
    assert.ok(a.junkCategories.includes('privacy_admin'));
    assert.equal(passesStrictFapGate(a), true);
    assert.equal(passesStrictFapGate(auditPdfBuffer(mk(hipaa))), false);
  });
});

describe('crawl-waf-headed planning', async () => {
  const { planTargets, parseArgs } = await import('../scripts/crawl-waf-headed.mjs');
  test('targets only waf_manual hospitals without a FAP, grouped by domain, with research PDFs and overrides', () => {
    const rec = (id, website, fetchStrategy, fap, hub = null) => ({ id, website, policies: { fetchStrategy, billingHubUrl: hub, fap: { status: fap } } });
    const records = [
      rec('cms-1', 'https://www.sys.org/a', 'waf_manual', 'not_found', 'https://www.sys.org/billing'),
      rec('cms-2', 'https://sys.org/b', 'waf_manual', 'html_only'),
      rec('cms-3', 'https://sys.org/c', 'waf_manual', 'found'),
      rec('cms-4', 'https://other.org', 'http', 'not_found'),
    ];
    const research = [{ domain: 'sys.org', billingHubUrl: 'https://sys.org/fa', fapPdfUrls: [{ url: 'https://cdn.sys.org/fap.pdf', isPls: false }, { url: 'https://cdn.sys.org/pls.pdf', isPls: true }], hospitalOverrides: [{ id: 'cms-2', fapPdfUrl: 'https://sys.org/b.pdf' }] }];
    const [t, ...rest] = planTargets(records, research);
    assert.equal(rest.length, 0);
    assert.equal(t.domain, 'sys.org');
    assert.deepEqual(t.ids, ['cms-1', 'cms-2']);
    assert.deepEqual(t.pdfs, [{ url: 'https://cdn.sys.org/fap.pdf', ids: ['cms-1'] }, { url: 'https://sys.org/b.pdf', ids: ['cms-2'] }]);
    assert.deepEqual(t.hubs, ['https://www.sys.org/billing', 'https://sys.org/fa']);
  });
  test('refuses fast pacing', () => {
    assert.throws(() => parseArgs(['--delay', '2']), /deliberately slow/);
    assert.equal(parseArgs([]).delay, 45);
  });
});
