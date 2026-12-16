#!/usr/bin/env node
// Validate a hospitals JSON array against SCHEMA.md.
// Usage: node scripts/validate-data.mjs [path=data/hospitals.json]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNonS10Ccn } from '../assets/directory-logic.js';

export const REQUIRED_FIELDS = ['id', 'name', 'city', 'state', 'ownership', 'funding', 'website', 'type', 'zip', 'cmsId', 'hifldId', 'source'];
export const OWNERSHIP = ['community', 'federal', 'state', 'unknown'];
export const FUNDING = ['non-profit', 'profit', 'unknown'];
export const SOURCE_RE = /^(cms\+hifld|cms|hifld)(\+wikidata)?(\+web)?$/;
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
  if (isNonS10Ccn(r.cmsId)) errs.push(`"cmsId" ${JSON.stringify(r.cmsId)} is a non-S-10 facility (LTCH, Rehab, Children's or Psychiatric CCN range) and is out of scope`);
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

export function formatErrors(errors, limit = 50) {
  const lines = errors.slice(0, limit).map((e) => `  [${e.index}]${e.id ? ` ${e.id}` : ''}: ${e.message}`);
  if (errors.length > limit) lines.push(`  ... and ${errors.length - limit} more`);
  return lines.join('\n');
}

function main() {
  const path = resolve(process.argv[2] || 'data/hospitals.json');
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
  console.log(`✓ ${path}: ${data.length} records valid`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
