#!/usr/bin/env node
// Generate docs/waf-manual-queue.md grouping all fetchStrategy === "waf_manual"
// hospitals by normalized parent domain, sorted by hospital count descending.
// Usage: node scripts/generate-waf-queue.mjs [--out docs/waf-manual-queue.md]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registrableDomain } from './crawl-policies.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

export function buildWafQueue(rootDir = ROOT) {
  const byDomain = new Map();
  let totalWaf = 0;
  const byNote = { waf_403: 0, rate_limit_429: 0, other: 0 };

  for (const shard of SHARDS) {
    const p = join(rootDir, 'data', 'shards', `${shard}.json`);
    if (!existsSync(p)) continue;
    const records = JSON.parse(readFileSync(p, 'utf8'));
    for (const r of records) {
      if (r.policies?.fetchStrategy !== 'waf_manual') continue;
      totalWaf++;
      const note = r.policies.accessNotes || 'other';
      if (note in byNote) byNote[note]++;
      else byNote.other++;

      const dom = registrableDomain(r.website) || '(no-website)';
      let entry = byDomain.get(dom);
      if (!entry) {
        entry = {
          domain: dom,
          count: 0,
          nonProfitCount: 0,
          waf403: 0,
          rateLimit429: 0,
          sampleWebsite: r.website || '',
          states: new Set(),
        };
        byDomain.set(dom, entry);
      }
      entry.count++;
      if (r.funding === 'non-profit') entry.nonProfitCount++;
      if (r.policies.accessNotes === 'rate_limit_429') entry.rateLimit429++;
      else entry.waf403++;
      if (r.state) entry.states.add(r.state);
      if (!entry.sampleWebsite && r.website) entry.sampleWebsite = r.website;
    }
  }

  const domains = [...byDomain.values()]
    .map((e) => ({ ...e, states: [...e.states].sort() }))
    .sort((a, b) => b.count - a.count || b.nonProfitCount - a.nonProfitCount || a.domain.localeCompare(b.domain));

  return { totalWaf, byNote, domains };
}

export function renderWafQueueMarkdown({ totalWaf, byNote, domains }, generatedAt = new Date().toISOString()) {
  const lines = [
    '# WAF-Protected Systems Manual Ingestion Queue',
    '',
    `Generated: ${generatedAt}`,
    '',
    `Total hospitals tagged \`fetchStrategy: "waf_manual"\`: **${totalWaf}** across **${domains.length}** parent domains (\`waf_403\`: ${byNote.waf_403}, \`rate_limit_429\`: ${byNote.rate_limit_429}).`,
    '',
    'These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts and should be ingested via manual/authorized browser downloads using:',
    '',
    '```bash',
    'node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap',
    '```',
    '',
    '| Rank | Parent Domain | Hospitals | Non-Profit | Access Note(s) | States | Sample Website |',
    '| ---: | --- | ---: | ---: | --- | --- | --- |',
  ];

  domains.forEach((d, idx) => {
    const notes = [];
    if (d.waf403) notes.push(`waf_403 (${d.waf403})`);
    if (d.rateLimit429) notes.push(`rate_limit_429 (${d.rateLimit429})`);
    const stateList = d.states.length <= 6 ? d.states.join(', ') : `${d.states.slice(0, 5).join(', ')} +${d.states.length - 5}`;
    lines.push(
      `| ${idx + 1} | \`${d.domain}\` (${d.count}) | ${d.count} | ${d.nonProfitCount} | ${notes.join(', ')} | ${stateList} | ${d.sampleWebsite} |`,
    );
  });

  lines.push('');
  return lines.join('\n');
}

function main() {
  const outIdx = process.argv.indexOf('--out');
  const outRel = outIdx !== -1 && process.argv[outIdx + 1] ? process.argv[outIdx + 1] : 'docs/waf-manual-queue.md';
  const outPath = resolve(ROOT, outRel);
  const queue = buildWafQueue(ROOT);
  const md = renderWafQueueMarkdown(queue);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, md);
  console.log(`✓ Wrote ${outPath}: ${queue.totalWaf} WAF hospitals across ${queue.domains.length} domains`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
