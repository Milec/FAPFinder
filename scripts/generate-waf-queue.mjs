#!/usr/bin/env node
// Generate docs/waf-manual-queue.md grouping all fetchStrategy === "waf_manual"
// hospitals by normalized parent domain, sorted by hospital count descending,
// and flagging every domain with its sanctioned resolution solution.
// Usage: node scripts/generate-waf-queue.mjs [--out docs/waf-manual-queue.md]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registrableDomain } from './crawl-policies.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

/** States with official public government portals publishing hospital FAP / Charity Care filings. */
export const STATE_FAP_REGISTRIES = new Set(['CA', 'CO', 'MD', 'NJ', 'NY', 'OR', 'WA']);

/**
 * Classify a WAF-flagged domain into its sanctioned, non-bypassing resolution flag:
 * - polite_retry_429: host returned HTTP 429; retry with RFC 9110 Retry-After + single-host pacing
 * - manual_system_ingest: multi-hospital WAF-403 system (>= 2 hospitals); 1 browser download + ingest-system-pdf.mjs
 * - state_registry: single-hospital WAF-403 in a state with an official public FAP filing portal
 * - manual_single_ingest: standalone single-hospital WAF-403; browser download or direct outreach/allowlisting
 */
export function classifyWafDomainSolution(entry) {
  const states = Array.isArray(entry.states) ? entry.states : [...(entry.states || [])];
  const registryStates = states.filter((st) => STATE_FAP_REGISTRIES.has(st));

  if (entry.rateLimit429 > 0) {
    const extras = registryStates.length ? ['state_registry'] : [];
    return { solution: 'polite_retry_429', secondarySolutions: extras, registryStates };
  }
  if (entry.count >= 2) {
    const extras = registryStates.length ? ['state_registry'] : [];
    return { solution: 'manual_system_ingest', secondarySolutions: extras, registryStates };
  }
  if (registryStates.length > 0) {
    return { solution: 'state_registry', secondarySolutions: ['manual_single_ingest'], registryStates };
  }
  return { solution: 'manual_single_ingest', secondarySolutions: [], registryStates: [] };
}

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

  const bySolution = {
    polite_retry_429: { domains: 0, hospitals: 0 },
    manual_system_ingest: { domains: 0, hospitals: 0 },
    state_registry: { domains: 0, hospitals: 0 },
    manual_single_ingest: { domains: 0, hospitals: 0 },
  };

  const domains = [...byDomain.values()]
    .map((e) => {
      const states = [...e.states].sort();
      const cls = classifyWafDomainSolution({ ...e, states });
      bySolution[cls.solution].domains++;
      bySolution[cls.solution].hospitals += e.count;
      return {
        ...e,
        states,
        solution: cls.solution,
        secondarySolutions: cls.secondarySolutions,
        registryStates: cls.registryStates,
      };
    })
    .sort((a, b) => b.count - a.count || b.nonProfitCount - a.nonProfitCount || a.domain.localeCompare(b.domain));

  return { totalWaf, byNote, bySolution, domains };
}

export function renderWafQueueMarkdown({ totalWaf, byNote, bySolution, domains }, generatedAt = new Date().toISOString()) {
  const lines = [
    '# WAF-Protected Systems Manual Ingestion Queue',
    '',
    `Generated: ${generatedAt}`,
    '',
    `Total hospitals tagged \`fetchStrategy: "waf_manual"\`: **${totalWaf}** across **${domains.length}** parent domains (\`waf_403\`: ${byNote.waf_403}, \`rate_limit_429\`: ${byNote.rate_limit_429}).`,
    '',
    'These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.',
    '',
    '## Breakdown by Sanctioned Resolution Flag',
    '',
    '| Solution Flag | Domains | Hospitals | Primary Action |',
    '| --- | ---: | ---: | --- |',
    `| \`manual_system_ingest\` | ${bySolution.manual_system_ingest.domains} | ${bySolution.manual_system_ingest.hospitals} | Browser download + \`scripts/ingest-system-pdf.mjs\` (propagates across multi-hospital system) |`,
    `| \`state_registry\` | ${bySolution.state_registry.domains} | ${bySolution.state_registry.hospitals} | Fetch official filed FAP from state government registry (\`CA/CO/MD/NJ/NY/OR/WA\`) |`,
    `| \`polite_retry_429\` | ${bySolution.polite_retry_429.domains} | ${bySolution.polite_retry_429.hospitals} | Compliant \`Retry-After\` + \`--only-429 --host-delay 1500\` pacing |`,
    `| \`manual_single_ingest\` | ${bySolution.manual_single_ingest.domains} | ${bySolution.manual_single_ingest.hospitals} | Manual browser download + \`scripts/ingest-system-pdf.mjs\` or direct outreach |`,
    '',
    '```bash',
    'node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap',
    '```',
    '',
    '## Domain Queue (Flagged by Solution)',
    '',
    '| Rank | Parent Domain | Hospitals | Non-Profit | Solution Flag | Access Note(s) | States | Sample Website |',
    '| ---: | --- | ---: | ---: | --- | --- | --- | --- |',
  ];

  domains.forEach((d, idx) => {
    const notes = [];
    if (d.waf403) notes.push(`waf_403 (${d.waf403})`);
    if (d.rateLimit429) notes.push(`rate_limit_429 (${d.rateLimit429})`);
    const stateList = d.states.length <= 6 ? d.states.join(', ') : `${d.states.slice(0, 5).join(', ')} +${d.states.length - 5}`;
    const solLabel =
      d.secondarySolutions.length > 0
        ? `\`${d.solution}\` (+${d.secondarySolutions.map((s) => `\`${s}\``).join(', ')})`
        : `\`${d.solution}\``;
    lines.push(
      `| ${idx + 1} | \`${d.domain}\` (${d.count}) | ${d.count} | ${d.nonProfitCount} | ${solLabel} | ${notes.join(', ')} | ${stateList} | ${d.sampleWebsite} |`,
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
  console.log('  bySolution:', JSON.stringify(queue.bySolution));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
