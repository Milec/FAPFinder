# FAPFinder Canonical Hospital Schema

This document is the shared data contract for all scrapers, merge/validation scripts, and the GitHub Pages frontend.

**Scope:** FAPFinder tracks Medicare-certified S-10 hospitals from CMS Hospital General Information (`cmsId !== null`, `id` prefixed `cms-`), excluding non-S-10 facilities identified by the last four digits of their 6-digit CCN (`2000–2299` LTCH, `3025–3099` Rehab, `3300–3399` Children's, `4000–4499` Freestanding Psychiatric) as well as Federal, Military / VA, and Indian Health Service (IHS) facilities (which do not publish commercial 501(r) financial assistance policies). External sources (HIFLD, Wikidata, CareCarta) are used strictly for website enrichment.

## Shard & Merged Record Files

- Shard files: `data/shards/east.json`, `data/shards/central.json`, `data/shards/west.json`
- Merged file: `data/hospitals.json`
- Format: JSON array of hospital objects sorted deterministically by `state`, `city`, `name` (ascending, case-insensitive).

### Record Schema

```json
{
  "id": "cms-010001",
  "name": "Southeast Health Medical Center",
  "city": "Dothan",
  "state": "AL",
  "ownership": "community",
  "funding": "non-profit",
  "website": "https://www.southeasthealth.org",
  "type": "Acute Care",
  "zip": "36301",
  "cmsId": "010001",
  "hifldId": "1234",
  "source": "cms+hifld",
  "system": "Southeast Health",
  "systemId": "1234567890",
  "policies": {
    "checkedAt": "<ISO timestamp | null>",
    "billingHubUrl": "<https://... | null>",
    "systemLevelPolicy": false,
    "fetchStrategy": "http | playwright | waf_manual",
    "accessNotes": "waf_403 | rate_limit_429 | js_rendered | parked_domain | null",
    "fap": {
      "status": "found | html_only | pls_only | not_found",
      "sourceUrl": "<https://... | null>",
      "localPath": "policies/sha256/<sha256>.pdf | policies/<id>/fap.pdf | null",
      "lastUpdated": "YYYY-MM-DD | YYYY-MM | YYYY | null",
      "dateSource": "document_text | filename | file_metadata_only | none",
      "sha256": "<64-char hex string | null>",
      "etag": "<HTTP ETag header | null>",
      "httpStatus": "<HTTP status code number | null>",
      "consecutiveFailures": 0,
      "archive": [
        {
          "localPath": "policies/sha256/<sha256>.pdf | policies/<id>/archive/<YYYY-MM-DD>_fap.pdf",
          "sha256": "<64-char hex string>",
          "lastUpdated": "YYYY-MM-DD | YYYY-MM | YYYY | null",
          "archivedAt": "<ISO timestamp>"
        }
      ]
    },
    "charityCare": {
      "status": "found | combined_in_fap | html_only | not_found",
      "sourceUrl": "<https://... | null>",
      "localPath": "policies/sha256/<sha256>.pdf | policies/<id>/charity.pdf | null",
      "lastUpdated": "YYYY-MM-DD | YYYY-MM | YYYY | null",
      "dateSource": "document_text | filename | file_metadata_only | none",
      "sha256": "<64-char hex string | null>",
      "etag": "<HTTP ETag header | null>",
      "httpStatus": "<HTTP status code number | null>",
      "consecutiveFailures": 0,
      "archive": []
    },
    "uninsuredDiscount": {
      "status": "found | combined_in_fap | html_only | not_found",
      "sourceUrl": "<https://... | null>",
      "localPath": "policies/sha256/<sha256>.pdf | policies/<id>/discount.pdf | null",
      "lastUpdated": "YYYY-MM-DD | YYYY-MM | YYYY | null",
      "dateSource": "document_text | filename | file_metadata_only | none",
      "sha256": "<64-char hex string | null>",
      "etag": "<HTTP ETag header | null>",
      "httpStatus": "<HTTP status code number | null>",
      "consecutiveFailures": 0,
      "archive": []
    }
  }
}
```

### Field Rules

- `id` (`string`, required, globally unique): `"cms-<facility_id>"` if present in CMS, else `"hifld-<FID>"` (using globally unique HIFLD `FID`).
- `name` (`string`, required, non-empty): Smart Title Case (preserve acronyms: `VA`, `UCSF`, `UCLA`, `UNC`, `NYU`, `UPMC`, `MUSC`, `UAB`, `OSU`, `UT`, `MD`, `HCA`, `US`, `USAF`, `LLC`, `II`, `III`, `St.`, `Mt.`, `Mc*`).
- `city` (`string`, required, non-empty): Smart Title Case.
- `state` (`string`, required): 2-letter uppercase USPS state/territory code (`^[A-Z]{2}$`).
- `ownership` (`string`, required): strictly `"community"` | `"federal"` | `"state"` (fallback `"unknown"` ONLY if genuinely unverifiable after CMS + HIFLD + name/web checks).
- `funding` (`string`, required): strictly `"profit"` | `"non-profit"` (fallback `"unknown"` ONLY if genuinely unverifiable).
- `website` (`string | null`, required): valid normalized `https://...` or `http://...` URL string, or `null` if none exists. Never store placeholder strings (`NOT AVAILABLE`, `N/A`, `NONE`).
- `type` (`string`, required, non-empty): concise normalized facility type (e.g., `"Acute Care"`, `"Critical Access"`, `"Children's"`, `"Psychiatric"`, `"Rehabilitation"`, `"Long Term Care"`, `"Military / VA"`, `"Specialty"`).
- `zip` (`string | null`, required): 5-digit string (`^\d{5}$`) or `null`.
- `cmsId` (`string | null`, required): string CMS `facility_id` or `null`.
- `hifldId` (`string | null`, required): string HIFLD `FID` (unique feature ID) or `null`.
- `source` (`string`, required): `"cms+hifld"` | `"cms"` | `"hifld"` (optionally append `"+wikidata"` or `"+web"` if website/fields were enriched).
- `system` (`string | null`, optional): health-system (top-level parent organization) display name, or `null` when the hospital is independent or its CCN has no CMS enrollment. Populated by `scripts/enrich/add-systems.mjs` from CMS PECOS data joined on `cmsId` (see below).
- `systemId` (`string | null`, optional): 10-digit CMS PECOS associate ID of that parent organization; `null` exactly when `system` is `null`.
- `policies` (`object`, optional): Policy audit metadata populated once a hospital has been checked. When present, must include:
  - `checkedAt` (`string | null`, required): UTC ISO-8601 timestamp when the hospital was last audited, or `null` if not yet checked.
  - `billingHubUrl` (`string | null`, required): Normalized `http(s)://...` URL of the hospital's billing/financial-assistance landing page, or `null`.
  - `systemLevelPolicy` (`boolean`, required): `true` if policies are hosted on a parent health system billing hub, otherwise `false`.
  - `fetchStrategy` (`string`, required, default `"http"`): `"http"` | `"playwright"` | `"waf_manual"` indicating how this hospital's website should be fetched/monitored. `"playwright"` marks sites that need a real browser (JavaScript-rendered, or reached only through the browser). `"waf_manual"` marks hospitals whose site blocks automated requests and that still have no stored FAP; a found FAP is never `"waf_manual"`.
  - `accessNotes` (`string | null`, required, default `null`): `"waf_403"` | `"rate_limit_429"` | `"js_rendered"` | `"parked_domain"` | `null` capturing access or rendering classification notes.
  - `fap` (`object`, required): Financial Assistance Policy entry:
    - `status`: `"found"` | `"html_only"` | `"pls_only"` | `"not_found"`
    - `sourceUrl`: valid `http(s)://...` URL or `null`
    - `localPath`: `"policies/sha256/<sha256>.pdf"` (content-addressed, preferred for deduplicating shared system-level PDFs) or legacy `"policies/<id>/fap.pdf"` (must exist on disk, be > 1 KB, start with `%PDF-`, and match `sha256`) or `null`
    - `lastUpdated`: `"YYYY-MM-DD"` | `"YYYY-MM"` | `"YYYY"` | `null`
    - `dateSource`: `"document_text"` | `"filename"` | `"file_metadata_only"` | `"none"`
    - `sha256`: 64-character lowercase hex SHA-256 digest of the local PDF (`^[0-9a-f]{64}$`) when `localPath` is non-null, otherwise `null`
    - `etag`: HTTP `ETag` response header string or `null`
    - `httpStatus`: HTTP status code integer (`100`–`599`) or `null`
    - `consecutiveFailures`: non-negative integer (`>= 0`); `0` after a successful fetch, incremented on consecutive 4xx/5xx/timeout errors
    - `archive`: array of archived snapshot objects (empty `[]` when none exist)
  - `charityCare` (`object`, required): Standalone Charity Care Policy entry with the same fields as `fap`, except:
    - `status`: `"found"` | `"combined_in_fap"` | `"html_only"` | `"not_found"`
    - `localPath`: `"policies/sha256/<sha256>.pdf"`, legacy `"policies/<id>/charity.pdf"`, or `null`
  - `uninsuredDiscount` (`object`, required): Standalone Uninsured / Self-Pay Discount Policy entry with the same fields as `fap`, except:
    - `status`: `"found"` | `"combined_in_fap"` | `"html_only"` | `"not_found"`
    - `localPath`: `"policies/sha256/<sha256>.pdf"`, legacy `"policies/<id>/discount.pdf"`, or `null`
  - Status meanings: `found` = a PDF that passed the content gate is stored; `html_only` = the policy is published only as a web page (`sourceUrl`); `pls_only` (FAP only) = only a plain-language summary was found; `combined_in_fap` = no separate document, but the stored FAP itself covers free care / uninsured discounts (detected from the full FAP text); `not_found` = nothing located yet.
  - Updates never downgrade: a re-crawl or refresh that finds less than what is stored keeps the stored entry (only `checkedAt`, `httpStatus` and `consecutiveFailures` change).

### Content-Addressed Storage & Archive Naming Convention

Downloaded PDFs are stored content-addressed by their 64-character lowercase SHA-256 hex digest at `policies/sha256/<sha256>.pdf` so that identical system-level policy PDFs shared across multiple hospitals are stored once on disk (keeping `policies/` well under GitHub Pages limits). Legacy per-hospital paths (`policies/<id>/<fap|charity|discount>.pdf` and `policies/<id>/archive/<YYYY-MM-DD>_<fap|charity|discount>.pdf`) remain valid in the schema.

When a previously downloaded active PDF changes its `sha256` hash on a subsequent crawl:
1. Preserve the previous PDF (already immutable at `policies/sha256/<oldSha256>.pdf`, or moved from `policies/<id>/<fap|charity|discount>.pdf` to `policies/<id>/archive/<YYYY-MM-DD>_<fap|charity|discount>.pdf`).
2. Append an archive entry to that policy's `archive[]` array:
   - `localPath`: `"policies/sha256/<oldSha256>.pdf"` or `"policies/<id>/archive/<YYYY-MM-DD>_<fap|charity|discount>.pdf"` (must exist on disk, be > 1 KB, start with `%PDF-`, and match `sha256`)
   - `sha256`: 64-character lowercase hex SHA-256 digest of the archived PDF
   - `lastUpdated`: `"YYYY-MM-DD"` | `"YYYY-MM"` | `"YYYY"` | `null` (the previous entry's `lastUpdated`)
   - `archivedAt`: UTC ISO-8601 timestamp when the file was archived
3. Write the new PDF to `policies/sha256/<newSha256>.pdf` and update `localPath`, `sha256`, `lastUpdated`, `dateSource`, `etag`, `httpStatus`, and `consecutiveFailures: 0`.

## Deterministic Ownership & Funding Mapping

### CMS `hospital_ownership`
- `Voluntary non-profit - Private`, `Voluntary non-profit - Church`, `Voluntary non-profit - Other` -> `ownership: "community"`, `funding: "non-profit"`
- `Proprietary`, `Physician` -> `ownership: "community"`, `funding: "profit"`
- `Government - Local`, `Government - Hospital District or Authority`, `Tribal` -> `ownership: "community"`, `funding: "non-profit"`
- `Government - State` -> `ownership: "state"`, `funding: "non-profit"`
- `Government - Federal`, `Department of Defense`, `Veterans Health Administration` -> `ownership: "federal"`, `funding: "non-profit"`

### HIFLD `OWNER` (and `TYPE`)
- `NON-PROFIT`, `GOVERNMENT - LOCAL`, `GOVERNMENT - DISTRICT/AUTHORITY` -> `ownership: "community"`, `funding: "non-profit"`
- `PROPRIETARY` -> `ownership: "community"`, `funding: "profit"`
- `GOVERNMENT - STATE` -> `ownership: "state"`, `funding: "non-profit"`
- `GOVERNMENT - FEDERAL` (or `TYPE === "MILITARY"`) -> `ownership: "federal"`, `funding: "non-profit"`
- `NOT AVAILABLE`: use matched CMS record first; else infer obvious `VA/Veterans/Army/Navy/Naval/Air Force/Military/Indian Health` -> `ownership: "federal"`, `funding: "non-profit"`; `State Hospital` -> `ownership: "state"`, `funding: "non-profit"`; else `"unknown"`.

## Health System Affiliation (`system` / `systemId`)

Source: CMS **Hospital Enrollments** (CCN → enrollment, enrolling organization) and **Hospital All Owners** (enrollment → organizational owners) from data.cms.gov, joined on `cmsId`.

1. Candidate parents for a hospital = its enrolling organization plus every organizational owner with a 5%+ direct (role 34) or indirect (role 35) ownership interest **that holds the largest reported ownership percentage within its role** (direct owners are compared with direct owners, indirect with indirect). A 5% minority investor in a joint venture is therefore never the system.
2. The candidate that controls the most directory hospitals (CCNs in `data/shards/*.json`) is the top-level parent; ties prefer indirect owners, then direct owners, then the enrolling organization.
3. The parent's name is its most frequent CMS legal name, title-cased, or a reviewed brand alias from `SYSTEM_ALIASES` when the legal name differs from the brand (e.g. `IHC HEALTH SERVICES` → `Intermountain Health`). Aliased legal entities sharing a brand count as one system.
4. A parent becomes a `system` only when 2+ directory hospitals resolve to it; otherwise `system` and `systemId` are `null` (independent).

Refresh with `timeout 600 node scripts/enrich/add-systems.mjs && npm run merge` (downloads the latest monthly CMS files; pass `--enrollments <csv> --owners <csv>` to use local copies, `--dry-run` to preview).

## Merged Metadata File (`data/meta.json`)

```json
{
  "generatedAt": "<ISO timestamp>",
  "total": 0,
  "statesCovered": 0,
  "withWebsite": 0,
  "byOwnership": { "community": 0, "federal": 0, "state": 0, "unknown": 0 },
  "byFunding": { "non-profit": 0, "profit": 0, "unknown": 0 },
  "policyCoverage": {
    "checked": 0,
    "withFap": 0,
    "withCharityCare": 0,
    "withUninsuredDiscount": 0,
    "missingAll": 0,
    "linkErrors": 0,
    "byFetchStrategy": { "http": 0, "playwright": 0, "waf_manual": 0 }
  },
  "sources": ["CMS Hospital General Information", "HIFLD Open Hospitals", "Wikidata"]
}
```

### `policyCoverage` Rules

- `checked`: count of hospitals where `policies` is present and `policies.checkedAt !== null`.
- `withFap`: count of checked hospitals where `policies.fap.status` is `"found"`, `"html_only"`, or `"pls_only"`.
- `withCharityCare`: count of checked hospitals where `policies.charityCare.status` is `"found"`, `"combined_in_fap"`, or `"html_only"`.
- `withUninsuredDiscount`: count of checked hospitals where `policies.uninsuredDiscount.status` is `"found"`, `"combined_in_fap"`, or `"html_only"`.
- `missingAll`: count of checked hospitals where `fap.status`, `charityCare.status`, and `uninsuredDiscount.status` are all `"not_found"`.
- `linkErrors`: count of policy entries (`fap`, `charityCare`, `uninsuredDiscount`) across checked hospitals with `consecutiveFailures >= 2`, excluding records where `policies.fetchStrategy === "waf_manual"`.
- `byFetchStrategy`: breakdown of checked hospitals by `policies.fetchStrategy` (`"http"`, `"playwright"`, `"waf_manual"`).

## Policy Review Files (`data/policy-reviews.json`, `data/hospital-reviews.json`, `data/review-evidence.json`)

Generated by `node scripts/review/validate-reviews.mjs --write` from the agent reviews in `reviews/results/`. The criteria are defined in [`reviews/CRITERIA.md`](reviews/CRITERIA.md), and the workflow in [`reviews/README.md`](reviews/README.md).

- `data/policy-reviews.json`: `{ generated_at, criteria: [14 keys], documents: [...] }`.
  - Each document carries `docId`, `kind` (`pdf` | `html`), `source_url`, `local_path`, `hospital_ids`, `reviewer` and `reviewed_at`.
  - It also carries the review itself: `file_name`, `policy_type`, `effective_or_approval_date`, `criteria` (`{ yes_no, percentage }` per key) and `summary`. These match [`reviews/review.schema.json`](reviews/review.schema.json).
- `data/hospital-reviews.json`: `{ generated_at, format: "compact-v1", criteria, summaries, hospitals: { [hospitalId]: { t, d, c, docs } } }`.
  - `t` is the policy type and `d` the effective/approval date, both taken from the FAP review.
  - `c` lists one entry per criterion in `criteria` order: `"Y:<percentage>"`, `"Y"` or `"N"`. A criterion is Yes if any of the hospital's reviewed documents (FAP, charity care, uninsured discount) says Yes.
  - `docs` lists the reviewed docIds.
  - `summaries` (top level) maps each docId to its review summary.
  - Hospitals with no reviewed document are absent.
- `data/review-evidence.json`: `{ generated_at, criteria, documents: { [docId]: { t, href, kind, a, type, e, unreadable? } } }`. The site loads it when a visitor first opens an answer.
  - `a` lists the document's own answers in the same form as `c` above.
  - `type` and each `e[criterion]` list `[quote, page]` pairs. `page` is the PDF page where the quote starts, or `null` for web pages. `e[criterion]` is `"silent"` when the reviewer found nothing on the topic, and is absent when no passage was recorded.
