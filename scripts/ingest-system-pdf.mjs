#!/usr/bin/env node
// Reusable CLI helper to ingest a manually downloaded system-level policy PDF,
// validate %PDF- + content gate, store content-addressed under policies/sha256/<sha256>.pdf,
// extract lastUpdated, and propagate across all matching hospitals in data/shards/*.json.
//
// Usage:
//   node scripts/ingest-system-pdf.mjs --domain bannerhealth.com --file ./downloads/banner-fap.pdf --source-url "https://..." --type fap [--state AZ] [--billing-hub-url "https://..."] [--dry-run]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPdfBuffer, passesStrictFapGate } from './audit-blobs.mjs';
import {
  atomicWriteShard,
  combinedFlagsForPdf,
  emptyEntry,
  extractPdfTextSample,
  extractPolicyDate,
  registrableDomain,
  savePdfWithArchive,
} from './crawl-policies.mjs';
import { isValidHttpUrl, sha256Buffer, validateRecord } from './validate-data.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = ['east', 'central', 'west'];

const TYPE_MAP = {
  fap: { key: 'fap', slug: 'fap' },
  charity: { key: 'charityCare', slug: 'charity' },
  charitycare: { key: 'charityCare', slug: 'charity' },
  discount: { key: 'uninsuredDiscount', slug: 'discount' },
  uninsureddiscount: { key: 'uninsuredDiscount', slug: 'discount' },
};

export function normalizeDomainArg(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return cleaned;
}

export function matchesDomain(website, targetDomain) {
  if (!website || !targetDomain) return false;
  try {
    const host = new URL(website).hostname.toLowerCase().replace(/^www\./, '');
    if (host === targetDomain || host.endsWith(`.${targetDomain}`)) return true;
    return registrableDomain(website) === targetDomain;
  } catch {
    return false;
  }
}

export function ingestSystemPdf({
  rootDir = ROOT,
  domain,
  filePath,
  sourceUrl,
  type = 'fap',
  state = null,
  ids = null,
  billingHubUrl = null,
  dryRun = false,
  nowIso = new Date().toISOString(),
}) {
  const normDomain = normalizeDomainArg(domain);
  if (!normDomain || !normDomain.includes('.')) {
    throw new Error(`Invalid --domain: ${JSON.stringify(domain)}`);
  }
  const typeInfo = TYPE_MAP[String(type || 'fap').toLowerCase().replace(/[_-]/g, '')];
  if (!typeInfo) {
    throw new Error(`Invalid --type ${JSON.stringify(type)} (expected fap | charityCare | uninsuredDiscount)`);
  }
  if (!isValidHttpUrl(sourceUrl)) {
    throw new Error(`Invalid --source-url: ${JSON.stringify(sourceUrl)}`);
  }
  if (billingHubUrl !== null && !isValidHttpUrl(billingHubUrl)) {
    throw new Error(`Invalid --billing-hub-url: ${JSON.stringify(billingHubUrl)}`);
  }
  const absFile = resolve(filePath);
  if (!existsSync(absFile)) {
    throw new Error(`PDF file not found: ${absFile}`);
  }
  const pdfBuf = readFileSync(absFile);
  if (pdfBuf.length <= 1024) {
    throw new Error(`PDF file is too small (${pdfBuf.length} bytes; must be > 1024 bytes)`);
  }
  if (pdfBuf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('File does not start with %PDF- magic bytes');
  }

  const audit = auditPdfBuffer(pdfBuf);
  if (!passesStrictFapGate(audit)) {
    throw new Error(
      `PDF failed content validation gate (classification=${audit.classification}, positiveSignals=[${audit.positiveSignals.join(',')}], junkCategories=[${audit.junkCategories.join(',')}])`,
    );
  }

  const pdfText = extractPdfTextSample(pdfBuf);
  const { lastUpdated, dateSource } = extractPolicyDate({ text: pdfText, url: sourceUrl, pdfBuf });
  const sha256 = sha256Buffer(pdfBuf);
  const localPath = `policies/sha256/${sha256}.pdf`;
  const combinedFlags = typeInfo.key === 'fap' ? combinedFlagsForPdf(pdfBuf) : { charity: false, discount: false };
  const stateFilter = state ? String(state).trim().toUpperCase() : null;
  const idFilter = ids && ids.length ? new Set(ids) : null;

  let matchedCount = 0;
  let updatedCount = 0;
  const perShard = {};

  for (const shard of SHARDS) {
    const shardPath = join(rootDir, 'data', 'shards', `${shard}.json`);
    if (!existsSync(shardPath)) continue;
    const records = JSON.parse(readFileSync(shardPath, 'utf8'));
    let shardUpdated = 0;

    for (const rec of records) {
      if (!matchesDomain(rec.website, normDomain)) continue;
      if (stateFilter && rec.state !== stateFilter) continue;
      if (idFilter && !idFilter.has(rec.id)) continue;
      matchedCount++;

      const prev = rec.policies || {
        checkedAt: nowIso,
        billingHubUrl: null,
        systemLevelPolicy: true,
        fetchStrategy: 'http',
        accessNotes: null,
        fap: emptyEntry(),
        charityCare: emptyEntry(),
        uninsuredDiscount: emptyEntry(),
      };
      const prevEntry = prev[typeInfo.key] || emptyEntry();

      let saved;
      if (dryRun) {
        saved = { localPath, sha256, archive: Array.isArray(prevEntry.archive) ? [...prevEntry.archive] : [] };
      } else {
        saved = savePdfWithArchive({
          rootDir,
          hospitalId: rec.id,
          slug: typeInfo.slug,
          pdfBuf,
          prevEntry,
          nowIso,
        });
      }

      const nextEntry = emptyEntry({
        status: 'found',
        sourceUrl,
        localPath: saved.localPath,
        lastUpdated,
        dateSource,
        sha256: saved.sha256,
        etag: null,
        httpStatus: 200,
        consecutiveFailures: 0,
        archive: saved.archive,
      });

      const nextPolicies = {
        checkedAt: nowIso,
        billingHubUrl: billingHubUrl || prev.billingHubUrl || null,
        systemLevelPolicy: true,
        fetchStrategy: prev.fetchStrategy || 'http',
        accessNotes: prev.accessNotes ?? null,
        fap: prev.fap || emptyEntry(),
        charityCare: prev.charityCare || emptyEntry(),
        uninsuredDiscount: prev.uninsuredDiscount || emptyEntry(),
        [typeInfo.key]: nextEntry,
      };

      if (typeInfo.key === 'fap') {
        if (combinedFlags.charity && nextPolicies.charityCare.status === 'not_found') {
          nextPolicies.charityCare = emptyEntry({
            status: 'combined_in_fap',
            archive: Array.isArray(nextPolicies.charityCare.archive) ? nextPolicies.charityCare.archive : [],
          });
        }
        if (combinedFlags.discount && nextPolicies.uninsuredDiscount.status === 'not_found') {
          nextPolicies.uninsuredDiscount = emptyEntry({
            status: 'combined_in_fap',
            archive: Array.isArray(nextPolicies.uninsuredDiscount.archive) ? nextPolicies.uninsuredDiscount.archive : [],
          });
        }
      }

      const errs = validateRecord({ ...rec, policies: nextPolicies });
      if (errs.length) {
        throw new Error(`Schema validation error on ${rec.id}: ${errs.join('; ')}`);
      }
      rec.policies = nextPolicies;
      shardUpdated++;
      updatedCount++;
    }

    perShard[shard] = shardUpdated;
    if (shardUpdated > 0 && !dryRun) {
      atomicWriteShard(shardPath, records);
    }
  }

  return {
    domain: normDomain,
    type: typeInfo.key,
    sha256,
    localPath,
    lastUpdated,
    dateSource,
    audit: {
      classification: audit.classification,
      positiveSignals: audit.positiveSignals,
      junkCategories: audit.junkCategories,
    },
    matchedCount,
    updatedCount,
    perShard,
    dryRun,
  };
}

function parseArgs(argv) {
  const opts = { domain: null, file: null, sourceUrl: null, type: 'fap', state: null, ids: null, billingHubUrl: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.split('=', 2);
    const val = () => inline ?? argv[++i];
    if (flag === '--domain') opts.domain = val();
    else if (flag === '--file') opts.file = val();
    else if (flag === '--source-url') opts.sourceUrl = val();
    else if (flag === '--type') opts.type = val();
    else if (flag === '--state') opts.state = val();
    else if (flag === '--ids') opts.ids = val().split(',').map((x) => x.trim()).filter(Boolean);
    else if (flag === '--billing-hub-url') opts.billingHubUrl = val();
    else if (flag === '--dry-run') opts.dryRun = true;
    else if (flag === '-h' || flag === '--help') opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exit(2);
  }
  if (opts.help || !opts.domain || !opts.file || !opts.sourceUrl) {
    console.log(
      'Usage: node scripts/ingest-system-pdf.mjs --domain <domain> --file <path.pdf> --source-url <https://...> [--type fap|charityCare|uninsuredDiscount] [--state XX] [--ids cms-1,cms-2] [--billing-hub-url <https://...>] [--dry-run]',
    );
    process.exit(opts.help ? 0 : 2);
  }

  try {
    const res = ingestSystemPdf({
      rootDir: ROOT,
      domain: opts.domain,
      filePath: opts.file,
      sourceUrl: opts.sourceUrl,
      type: opts.type,
      state: opts.state,
      ids: opts.ids,
      billingHubUrl: opts.billingHubUrl,
      dryRun: opts.dryRun,
    });
    console.log(`✓ ${res.dryRun ? '[DRY RUN] ' : ''}Ingested ${res.localPath} (lastUpdated=${res.lastUpdated ?? 'null'}, dateSource=${res.dateSource})`);
    console.log(`  domain=${res.domain}, type=${res.type}, matched=${res.matchedCount}, updated=${res.updatedCount} (${Object.entries(res.perShard).map(([k, v]) => `${k}=${v}`).join(', ')})`);
    console.log(`  content gate: ${res.audit.classification} (signals: ${res.audit.positiveSignals.join(', ')})`);
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
