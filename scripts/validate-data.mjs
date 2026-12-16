#!/usr/bin/env node
// Validate a hospitals JSON array against SCHEMA.md.
// Usage: node scripts/validate-data.mjs [path=data/hospitals.json] [--root <dir>]
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REQUIRED_FIELDS = ['id', 'name', 'city', 'state', 'ownership', 'funding', 'website', 'type', 'zip', 'cmsId', 'hifldId', 'source'];
export const OWNERSHIP = ['community', 'federal', 'state', 'unknown'];
export const FUNDING = ['non-profit', 'profit', 'unknown'];
export const SOURCE_RE = /^(cms\+hifld|cms|hifld)(\+wikidata)?(\+web)?$/;
export const FAP_STATUS = ['found', 'html_only', 'pls_only', 'not_found'];
export const SECONDARY_POLICY_STATUS = ['found', 'combined_in_fap', 'html_only', 'not_found'];
export const DATE_SOURCE = ['document_text', 'filename', 'file_metadata_only', 'none'];
export const LAST_UPDATED_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
export const POLICY_SPECS = [
  { key: 'fap', statuses: FAP_STATUS, filename: 'fap.pdf' },
  { key: 'charityCare', statuses: SECONDARY_POLICY_STATUS, filename: 'charity.pdf' },
  { key: 'uninsuredDiscount', statuses: SECONDARY_POLICY_STATUS, filename: 'discount.pdf' },
];
export const MIN_PDF_BYTES = 1025; // strictly > 1 KB (1024 bytes)
export const POLICIES_WARN_BYTES = 750 * 1024 * 1024; // 750 MB warning threshold for GitHub Pages
const PLACEHOLDER_RE = /^(not available|n\/?a|none|null|unknown|-+)$/i;

export function isValidHttpUrl(value) {
  if (typeof value !== 'string' || PLACEHOLDER_RE.test(value.trim())) return false;
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const nullableString = (v) => v === null || nonEmpty(v);
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Validate a record's optional `policies` object. Returns error strings. */
export function validatePolicies(p, recordId = null) {
  const errs = [];
  if (!isPlainObject(p)) return ['"policies" must be an object'];

  if (!('checkedAt' in p)) errs.push('missing field "policies.checkedAt"');
  else if (p.checkedAt !== null) {
    if (typeof p.checkedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(p.checkedAt) || Number.isNaN(Date.parse(p.checkedAt))) {
      errs.push(`"policies.checkedAt" must be an ISO timestamp string or null (got ${JSON.stringify(p.checkedAt)})`);
    }
  }

  if (!('billingHubUrl' in p)) errs.push('missing field "policies.billingHubUrl"');
  else if (p.billingHubUrl !== null && !isValidHttpUrl(p.billingHubUrl)) {
    errs.push(`"policies.billingHubUrl" must be an http(s) URL or null (got ${JSON.stringify(p.billingHubUrl)})`);
  }

  if (!('systemLevelPolicy' in p)) errs.push('missing field "policies.systemLevelPolicy"');
  else if (typeof p.systemLevelPolicy !== 'boolean') {
    errs.push(`"policies.systemLevelPolicy" must be a boolean (got ${JSON.stringify(p.systemLevelPolicy)})`);
  }

  for (const { key, statuses, filename } of POLICY_SPECS) {
    const prefix = `policies.${key}`;
    if (!(key in p)) {
      errs.push(`missing field "${prefix}"`);
      continue;
    }
    const entry = p[key];
    if (!isPlainObject(entry)) {
      errs.push(`"${prefix}" must be an object`);
      continue;
    }
    for (const f of ['status', 'sourceUrl', 'localPath', 'lastUpdated', 'dateSource']) {
      if (!(f in entry)) errs.push(`missing field "${prefix}.${f}"`);
    }
    if ('status' in entry && !statuses.includes(entry.status)) {
      errs.push(`"${prefix}.status" must be one of ${statuses.join('|')} (got ${JSON.stringify(entry.status)})`);
    }
    if ('sourceUrl' in entry && entry.sourceUrl !== null && !isValidHttpUrl(entry.sourceUrl)) {
      errs.push(`"${prefix}.sourceUrl" must be an http(s) URL or null (got ${JSON.stringify(entry.sourceUrl)})`);
    }
    if ('localPath' in entry && entry.localPath !== null) {
      if (typeof entry.localPath !== 'string') {
        errs.push(`"${prefix}.localPath" must be a string or null`);
      } else {
        const expected = recordId ? `policies/${recordId}/${filename}` : null;
        const pattern = new RegExp(`^policies/[^/]+/${filename.replace('.', '\\.')}$`);
        if (!pattern.test(entry.localPath) || (expected && entry.localPath !== expected)) {
          errs.push(`"${prefix}.localPath" must be ${expected || `policies/<id>/${filename}`} or null (got ${JSON.stringify(entry.localPath)})`);
        }
      }
    }
    if ('status' in entry && 'localPath' in entry) {
      if (['not_found', 'html_only', 'combined_in_fap'].includes(entry.status) && entry.localPath !== null) {
        errs.push(`"${prefix}.localPath" must be null when status is "${entry.status}"`);
      }
      if (entry.status === 'combined_in_fap' && entry.sourceUrl !== null) {
        errs.push(`"${prefix}.sourceUrl" must be null when status is "combined_in_fap"`);
      }
    }
    if ('lastUpdated' in entry && entry.lastUpdated !== null) {
      if (typeof entry.lastUpdated !== 'string' || !LAST_UPDATED_RE.test(entry.lastUpdated)) {
        errs.push(`"${prefix}.lastUpdated" must be YYYY-MM-DD, YYYY-MM, YYYY, or null (got ${JSON.stringify(entry.lastUpdated)})`);
      }
    }
    if ('dateSource' in entry && !DATE_SOURCE.includes(entry.dateSource)) {
      errs.push(`"${prefix}.dateSource" must be one of ${DATE_SOURCE.join('|')} (got ${JSON.stringify(entry.dateSource)})`);
    }
    if ('lastUpdated' in entry && 'dateSource' in entry && DATE_SOURCE.includes(entry.dateSource)) {
      if (entry.lastUpdated === null && entry.dateSource !== 'none') {
        errs.push(`"${prefix}.dateSource" must be "none" when lastUpdated is null`);
      } else if (entry.lastUpdated !== null && entry.dateSource === 'none') {
        errs.push(`"${prefix}.dateSource" cannot be "none" when lastUpdated is non-null`);
      }
    }
  }

  return errs;
}

/** Validate one record. Returns a list of human-readable error strings. */
export function validateRecord(r) {
  const errs = [];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return ['record is not an object'];
  for (const f of REQUIRED_FIELDS) if (!(f in r)) errs.push(`missing field "${f}"`);
  for (const f of ['id', 'name', 'city', 'type', 'source']) {
    if (f in r && !nonEmpty(r[f])) errs.push(`"${f}" must be a non-empty string`);
  }
  if ('id' in r && nonEmpty(r.id) && !/^(cms|hifld)-\S+$/.test(r.id)) errs.push(`"id" must look like cms-<id> or hifld-<id> (got ${JSON.stringify(r.id)})`);
  if ('state' in r && !(typeof r.state === 'string' && /^[A-Z]{2}$/.test(r.state))) errs.push(`"state" must be a 2-letter uppercase code (got ${JSON.stringify(r.state)})`);
  if ('ownership' in r && !OWNERSHIP.includes(r.ownership)) errs.push(`"ownership" must be one of ${OWNERSHIP.join('|')} (got ${JSON.stringify(r.ownership)})`);
  if ('funding' in r && !FUNDING.includes(r.funding)) errs.push(`"funding" must be one of ${FUNDING.join('|')} (got ${JSON.stringify(r.funding)})`);
  if ('website' in r && r.website !== null && !isValidHttpUrl(r.website)) errs.push(`"website" must be an http(s) URL or null (got ${JSON.stringify(r.website)})`);
  if ('zip' in r && r.zip !== null && !(typeof r.zip === 'string' && /^\d{5}$/.test(r.zip))) errs.push(`"zip" must be a 5-digit string or null (got ${JSON.stringify(r.zip)})`);
  if ('cmsId' in r && !nullableString(r.cmsId)) errs.push(`"cmsId" must be a non-empty string or null`);
  if ('hifldId' in r && !nullableString(r.hifldId)) errs.push(`"hifldId" must be a non-empty string or null`);
  if ('source' in r && nonEmpty(r.source) && !SOURCE_RE.test(r.source)) errs.push(`"source" must be cms+hifld|cms|hifld (+wikidata/+web) (got ${JSON.stringify(r.source)})`);
  if (nonEmpty(r.id) && r.id.startsWith('cms-') && r.cmsId === null) errs.push(`"cms-" id requires a non-null cmsId`);
  if ('policies' in r && r.policies !== undefined) {
    errs.push(...validatePolicies(r.policies, nonEmpty(r.id) ? r.id : null));
  }
  return errs;
}

/**
 * Validate an array of records. Returns { ok, errors: [{ index, id, message }] }.
 * Pass { requireUniqueIds: false } when validating pre-dedupe shard input.
 */
export function validateRecords(data, { requireUniqueIds = true, label = '' } = {}) {
  const errors = [];
  const where = label ? `${label} ` : '';
  if (!Array.isArray(data)) return { ok: false, errors: [{ index: -1, id: null, message: `${where}top-level JSON must be an array` }] };
  if (data.length === 0) return { ok: false, errors: [{ index: -1, id: null, message: `${where}array is empty` }] };
  const seen = new Map();
  data.forEach((r, index) => {
    const id = r && typeof r === 'object' ? r.id ?? null : null;
    for (const message of validateRecord(r)) errors.push({ index, id, message: `${where}${message}` });
    if (requireUniqueIds && nonEmpty(id)) {
      if (seen.has(id)) errors.push({ index, id, message: `${where}duplicate id (first seen at index ${seen.get(id)})` });
      else seen.set(id, index);
    }
  });
  return { ok: errors.length === 0, errors };
}

/** Check a single PDF file on disk: exists, > 1 KB, starts with %PDF- magic bytes. */
export function validatePdfFile(fullPath) {
  if (!existsSync(fullPath)) return 'file does not exist on disk';
  let stat;
  try {
    stat = statSync(fullPath);
  } catch (err) {
    return `cannot stat file (${err.message})`;
  }
  if (!stat.isFile()) return 'path is not a regular file';
  if (stat.size <= 1024) return `file is too small (${stat.size} bytes; must be > 1024 bytes)`;
  const buf = Buffer.alloc(5);
  let fd;
  try {
    fd = openSync(fullPath, 'r');
    const bytesRead = readSync(fd, buf, 0, 5, 0);
    if (bytesRead < 5 || buf.toString('ascii') !== '%PDF-') {
      return `file does not start with %PDF- magic bytes (got ${JSON.stringify(buf.toString('utf8', 0, bytesRead))})`;
    }
  } catch (err) {
    return `cannot read file (${err.message})`;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  return null;
}

/** Validate all non-null localPath PDF references across records against disk. */
export function validatePolicyFiles(records, { rootDir = process.cwd() } = {}) {
  const errors = [];
  let checkedFiles = 0;
  if (!Array.isArray(records)) return { ok: true, errors, checkedFiles };
  records.forEach((r, index) => {
    if (!r || !isPlainObject(r.policies)) return;
    const id = r.id ?? null;
    for (const { key } of POLICY_SPECS) {
      const entry = r.policies[key];
      if (!isPlainObject(entry) || !entry.localPath) continue;
      checkedFiles++;
      const fullPath = resolve(rootDir, entry.localPath);
      const err = validatePdfFile(fullPath);
      if (err) {
        errors.push({ index, id, message: `policies.${key}.localPath (${entry.localPath}): ${err}` });
      }
    }
  });
  return { ok: errors.length === 0, errors, checkedFiles };
}

/** Recursively compute total size of policies/ directory and warn if > 750 MB. */
export function checkPoliciesDirSize(policiesDir, { warnBytes = POLICIES_WARN_BYTES } = {}) {
  if (!existsSync(policiesDir)) {
    return { exists: false, totalBytes: 0, totalMB: 0, fileCount: 0, warning: null };
  }
  let totalBytes = 0;
  let fileCount = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile()) {
        totalBytes += statSync(p).size;
        fileCount++;
      }
    }
  };
  walk(policiesDir);
  const totalMB = Math.round((totalBytes / (1024 * 1024)) * 100) / 100;
  const warnMB = Math.round((warnBytes / (1024 * 1024)) * 100) / 100;
  const warning =
    totalBytes > warnBytes
      ? `policies/ size (${totalMB} MB across ${fileCount} files) exceeds ${warnMB} MB GitHub Pages safety threshold`
      : null;
  return { exists: true, totalBytes, totalMB, fileCount, warning };
}

export function formatErrors(errors, limit = 50) {
  const lines = errors.slice(0, limit).map((e) => `  [${e.index}]${e.id ? ` ${e.id}` : ''}: ${e.message}`);
  if (errors.length > limit) lines.push(`  ... and ${errors.length - limit} more`);
  return lines.join('\n');
}

function parseArgs(argv) {
  let path = 'data/hospitals.json';
  let rootDir = process.cwd();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') rootDir = resolve(argv[++i]);
    else if (a.startsWith('--root=')) rootDir = resolve(a.slice('--root='.length));
    else path = a;
  }
  return { path: resolve(path), rootDir };
}

function main() {
  const { path, rootDir } = parseArgs(process.argv.slice(2));
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`✗ Cannot read/parse ${path}: ${err.message}`);
    process.exit(2);
  }
  const { ok, errors } = validateRecords(data);
  if (!ok) {
    console.error(`✗ ${path}: ${errors.length} error(s)\n${formatErrors(errors)}`);
    process.exit(1);
  }
  const filesRes = validatePolicyFiles(data, { rootDir });
  if (!filesRes.ok) {
    console.error(`✗ ${path}: ${filesRes.errors.length} policy file error(s)\n${formatErrors(filesRes.errors)}`);
    process.exit(1);
  }
  const sizeInfo = checkPoliciesDirSize(join(rootDir, 'policies'));
  if (sizeInfo.warning) console.warn(`⚠ ${sizeInfo.warning}`);
  console.log(`✓ ${path}: ${data.length} records valid (${filesRes.checkedFiles} policy PDF(s) verified, policies/ ${sizeInfo.totalMB} MB)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
