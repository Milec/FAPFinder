import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, htmlToMarkdown, ecfrXmlToMarkdown, splitPrmPage, formatPrmBody, faqPdfToMarkdown, pickArticle } from '../scripts/regulations/build-kb.mjs';

test('decodeEntities handles named and numeric entities', () => {
  assert.equal(decodeEntities('A &amp; B &sect; 4012 &#8212; &#x2019;'), 'A & B § 4012 — ’');
});

test('htmlToMarkdown keeps headings, nested lists and links; drops nav/script', () => {
  const md = htmlToMarkdown(
    '<nav><a href="/x">Menu</a></nav><script>bad()</script><h2>Overview</h2><p>See <a href="/doc.pdf">the PDF</a>.</p>' +
      '<ul><li>Parent<ul><li>Child</li></ul></li></ul>',
    { baseUrl: 'https://example.gov/page' },
  );
  assert.match(md, /^## Overview$/m);
  assert.match(md, /\[the PDF\]\(https:\/\/example\.gov\/doc\.pdf\)/);
  assert.match(md, /^- Parent/m);
  assert.match(md, /^ {2}- Child$/m);
  assert.doesNotMatch(md, /Menu|bad\(\)/);
});

test('ecfrXmlToMarkdown renders section heading, paragraphs and plain paragraph labels', () => {
  const md = ecfrXmlToMarkdown(
    '<DIV8 N="413.89" TYPE="SECTION"><HEAD>§ 413.89 Bad debts.</HEAD><P>(a) <I>Principle.</I> Text.</P><P>(<I>2</I>) Must take into account assets.</P><CITA>[85 FR 1]</CITA></DIV8>',
  );
  assert.match(md, /^# § 413\.89 Bad debts\.$/m);
  assert.match(md, /^\(a\) \*Principle\.\* Text\.$/m);
  assert.match(md, /^\(2\) Must take into account assets\.$/m);
});

test('splitPrmPage strips running header/footer and reads revision', () => {
  const page = '12-22 FORM CMS-2552-10 4012.1 (Cont.)\nLine 20--Enter charity care.\nRev. 18 40-80.1';
  const r = splitPrmPage(page);
  assert.equal(r.revDate, '12-22');
  assert.equal(r.revision, '18');
  assert.equal(r.manualPage, '40-80.1');
  assert.doesNotMatch(r.body, /FORM CMS-2552-10|Rev\. 18/);
});

test('formatPrmBody bolds line items and definitions and splits trailing paragraph off a list', () => {
  const md = formatPrmBody(
    'Definitions.-- Courtesy Allowances--Not charity care. Line 20--Do not include: • charges for physician services; and • charges reported in a previous period. Effective for cost reporting periods beginning on or after October 1, 2018, a cost report is rejected.',
  );
  assert.match(md, /^### Definitions$/m);
  assert.match(md, /^\*\*Courtesy Allowances\*\*--Not charity care\.$/m);
  assert.match(md, /^\*\*Line 20\*\*--Do not include:$/m);
  assert.match(md, /^- charges reported in a previous period\.$/m);
  assert.match(md, /^Effective for cost reporting periods/m);
});

test('faqPdfToMarkdown separates numbered questions from answers and Q/A pairs', () => {
  const md = faqPdfToMarkdown(['Audits (FAQs) 1. Why audit? Because. 2 2. Who audits? MACs.', 'Q1. Courtesy discounts? A1. Excluded.']);
  assert.match(md, /^### 1\. Why audit\?$/m);
  assert.match(md, /^### 2\. Who audits\?$/m);
  assert.match(md, /^### Q1\. Courtesy discounts\?/m);
  assert.match(md, /^\*\*A1\.\*\* Excluded\.$/m);
});

test('pickArticle returns the matching Liferay article only', () => {
  const html = '<div class="journal-content-article">Survey Ad</div><div class="journal-content-article"><div>Initial Documentation Request</div></div>';
  assert.equal(pickArticle(html, /Initial Documentation/), '<div class="journal-content-article"><div>Initial Documentation Request</div></div>');
});
