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
| `scripts/merge-shards.mjs` | Validates, de-duplicates, sorts and merges the shards, then writes the dataset and metadata |
| `scripts/validate-data.mjs` | Validates a dataset file against the schema |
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

## Local preview

```sh
npx --yes http-server -c-1 .      # or: python3 -m http.server
```

Open `http://localhost:8080/`. The page fetches `./data/*.json`, so it has to be served over HTTP. Opening it with `file://` won't work.

The filters are saved in the URL as `?q=&state=&ownership=&funding=&website=`, so a filtered view can be shared as a link.

## Deploy

`.github/workflows/pages.yml` deploys on every push to `main`, or when run manually. It runs the tests, then validates `data/hospitals.json` if that file exists. It then stages `index.html`, `.nojekyll`, `assets/` and the top-level `data/*.json` into `_site/` and publishes that folder with `actions/deploy-pages`. The shards are build inputs, so they are not published.

To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**.

## Data sources

- CMS Hospital General Information
- HIFLD Open Hospitals
- Wikidata (used to fill in missing websites)

The mapping from ownership to funding is described in `SCHEMA.md` and on the site's Methodology section.
