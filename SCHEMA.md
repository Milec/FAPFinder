# FAPFinder Canonical Hospital Schema

This document is the shared data contract for all scrapers, merge/validation scripts, and the GitHub Pages frontend.

**Scope:** FAPFinder tracks Medicare-certified S-10 hospitals from CMS Hospital General Information (`cmsId !== null`, `id` prefixed `cms-`), excluding non-S-10 facilities identified by the last four digits of their 6-digit CCN (`2000–2299` LTCH, `3025–3099` Rehab, `3300–3399` Children's, `4000–4499` Freestanding Psychiatric). `scripts/validate-data.mjs` rejects any record whose `cmsId` falls in one of these ranges. External sources (HIFLD, Wikidata, CareCarta) are used strictly for website enrichment.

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
  "source": "cms+hifld"
}
```

### Field Rules

- `id` (`string`, required, globally unique): `"cms-<facility_id>"` if present in CMS, else `"hifld-<FID>"` (using globally unique HIFLD `FID`).
- `name` (`string`, required, non-empty): Smart Title Case, single-spaced, with connectives (`of`, `and`, `at`, `for`, `in`, `on`, and `the` after one of those) lowercased after the first word (applied by `merge-shards.mjs`); (preserve acronyms: `VA`, `UCSF`, `UCLA`, `UNC`, `NYU`, `UPMC`, `MUSC`, `UAB`, `OSU`, `UT`, `MD`, `HCA`, `US`, `USAF`, `LLC`, `II`, `III`, `St.`, `Mt.`, `Mc*`).
- `city` (`string`, required, non-empty): Smart Title Case.
- `state` (`string`, required): 2-letter uppercase USPS state/territory code (`^[A-Z]{2}$`).
- `ownership` (`string`, required): strictly `"community"` | `"federal"` | `"state"` (fallback `"unknown"` ONLY if genuinely unverifiable after CMS + HIFLD + name/web checks).
- `funding` (`string`, required): strictly `"profit"` | `"non-profit"` (fallback `"unknown"` ONLY if genuinely unverifiable).
- `website` (`string | null`, required): valid normalized `https://...` or `http://...` URL string, or `null` if none exists. Never store placeholder strings (`NOT AVAILABLE`, `N/A`, `NONE`).
- `type` (`string`, required, non-empty): concise normalized facility type. Current values: `"Acute Care"`, `"Critical Access"`, `"Military / VA"`, `"Specialty"`.
- `zip` (`string | null`, required): 5-digit string (`^\d{5}$`) or `null`.
- `cmsId` (`string | null`, required): string CMS `facility_id` or `null`.
- `hifldId` (`string | null`, required): string HIFLD `FID` (unique feature ID) or `null`.
- `source` (`string`, required): `"cms+hifld"` | `"cms"` | `"hifld"` (optionally append `"+wikidata"` or `"+web"` if website/fields were enriched).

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

## Merged Metadata File (`data/meta.json`)

```json
{
  "generatedAt": "<ISO timestamp>",
  "total": 0,
  "statesCovered": 0,
  "withWebsite": 0,
  "byOwnership": { "community": 0, "federal": 0, "state": 0, "unknown": 0 },
  "byFunding": { "non-profit": 0, "profit": 0, "unknown": 0 },
  "sources": ["CMS Hospital General Information", "HIFLD Open Hospitals", "Wikidata", "CareCarta"]
}
```
