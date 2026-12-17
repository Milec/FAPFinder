# FAPFinder

**U.S. Hospital Financial Assistance Policy Audit**: a national hospital directory published on GitHub Pages.

https://milec.github.io/FAPFinder/

Phase 1 lists every Medicare-certified U.S. S-10 hospital (excluding long-term care, rehab, children's and freestanding psychiatric facilities, identified by CCN range) with its CMS Certification Number (CCN), city, state, ownership (community / federal / state), funding (non-profit / for-profit) and website. Phase 2 will audit each hospital's financial assistance policy.

The data contract is in [`SCHEMA.md`](SCHEMA.md).

## Layout

| Path | Purpose |
| --- | --- |
| `index.html`, `assets/` | Static site: no build step and no dependencies |
| `assets/directory-logic.js` | Pure filter, sort, paginate, stats, CSV and query-param functions (ES module, imported by both the browser and the tests) |
| `data/shards/{east,central,west}.json` | Regional scraper output (input) |
| `data/hospitals.json`, `data/meta.json` | Merged dataset the site loads (generated) |
| `scripts/scrapers/scrape-{east,central,west}.mjs` | Build each regional shard from CMS, HIFLD and CareCarta (network access required) |
| `scripts/enrich/enrich-{east,west}.mjs` | Fill missing websites and ownership/funding in a shard from web sources |
| `scripts/merge-shards.mjs` | Validates, tidies names, de-duplicates, sorts and merges the shards, then writes the dataset and metadata |
| `scripts/validate-data.mjs` | Validates a dataset file against the schema (including the S-10 CCN scope) |
| `scripts/pdf-text.mjs` | Dependency-free PDF text reader used by the policy content gate (page order, per-font ToUnicode/encodings, object streams, width-based word spacing) |
| `scripts/ingest-research-batch.mjs` | Ingests PDFs located by web-search research batches (`docs/research/output-batch-N.json`), scoped by hospital id; idempotent |
| `scripts/crawl-waf-headed.mjs` | Slow, visible-browser (persistent profile) retry of WAF-blocked hospitals; never solves challenges, optionally pauses for a person (`--wait-for-human`). Needs a display + Playwright |
| `scripts/ingest-collected.mjs` | Serially ingests PDFs saved by parallel `crawl-waf-headed.mjs --collect-dir` runs |
| `scripts/refresh-policies.mjs` | Re-checks already-located policies at their stored URL (no discovery): one conditional GET per unique URL, new versions gate-checked and the old one archived; `--browser --only <report>` retries just the WAF-blocked URLs in the headed browser |
| `scripts/backfill-combined.mjs` | Re-reads every stored FAP and marks charity care / uninsured discount `combined_in_fap` where the full document covers them (upgrades `not_found` only) |
| `regulations/` | Offline S-10 / FAP regulatory knowledge base (PRM 15-2 §4012, CMS/MAC S-10 audit FAQs, 42 CFR 413.89, 26 CFR 1.501(r)-4), scoring rubric and `manifest.json`; see [regulations/README.md](regulations/README.md) |
| `scripts/regulations/build-kb.mjs` | Downloads the regulation sources into `regulations/raw/` and converts them to Markdown (`--offline` re-converts only) |
| `docs/github-pages-workflow.yml` | GitHub Pages deploy workflow (see [Deploy](#deploy)) |
| `tests/` | `node:test` suite and tiny fixture shards |

## Usage (Node 24, no npm install)

```sh
npm run merge                     # data/shards/*.json → data/hospitals.json + data/meta.json
npm run validate                  # validate data/hospitals.json (or: npm run validate -- path.json)
npm test                          # run the test suite

# merge any directory, e.g. the fixtures:
node scripts/merge-shards.mjs --input-dir tests/fixtures --out-dir /tmp/out
```

If a record breaks the schema, both scripts exit with a non-zero code and list each error. The merge removes duplicates in two passes:

1. Records with the same `id` are combined into one.
2. Records with the same normalized `name|city|state` are combined into one. Two CMS facilities with different `cmsId`s stay separate.

When records are combined, the CMS-backed record wins. Blank fields (website, zip, IDs) are filled in from the other record, and `source` is updated to match.

Before de-duplicating, the merge collapses repeated whitespace in names and cities and lowercases connective words inside names (`Hospital Of The Valley` → `Hospital of the Valley`), so casing is consistent across shards.

## Refreshing policies

Once a policy is located, updates don't need discovery again: each record stores the PDF's `sourceUrl`, `sha256` and `etag`.

```sh
node scripts/refresh-policies.mjs --report tmp/refresh.json                 # plain HTTP, conditional GETs
node scripts/refresh-policies.mjs --browser --only tmp/refresh.json   # WAF-blocked URLs, headed browser (display needed)
npm run merge && npm run validate
```

Hospitals that share a system PDF share one request (about 1,160 unique URLs for 2,680 stored policies). An unchanged file comes back as `304` or the same hash. A changed FAP has to pass the content gate before it replaces the stored copy, and the previous version moves to `archive`. A failed or blocked request only increments `consecutiveFailures` and never discards a policy. Likewise, re-crawling a record with `crawl-policies.mjs --ids` keeps a found policy when the homepage is now WAF-blocked.

## Local preview

```sh
npx --yes http-server -c-1 .      # serves on :8080 (or: python3 -m http.server, which serves on :8000)
```

Open `http://localhost:8080/`. The page fetches `./data/*.json`, so it has to be served over HTTP. Opening it with `file://` won't work.

The filters are saved in the URL as `?q=&state=&ownership=&funding=&website=`, so a filtered view can be shared as a link.

## Deploy

The workflow is kept at `docs/github-pages-workflow.yml`. To enable it, copy it to `.github/workflows/pages.yml` and commit; pushing workflow files needs a token with the `workflow` scope. Once installed, it deploys on every push to `main`, or when run manually. It runs the tests, then validates `data/hospitals.json` if that file exists. It then stages `index.html`, `.nojekyll`, `assets/` and the top-level `data/*.json` into `_site/` and publishes that folder with `actions/deploy-pages`. The shards are build inputs, so they are not published.

Then, in the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.

## Data sources

- CMS Hospital General Information
- HIFLD Open Hospitals
- Wikidata and CareCarta (used to fill in missing websites)

The mapping from ownership to funding is described in `SCHEMA.md` and on the site's Methodology section.
