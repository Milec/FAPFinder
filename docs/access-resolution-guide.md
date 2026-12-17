# Sanctioned Resolution Guide for HTTP 403 & 429 Hospital Domains

FAPFinder strictly respects website access controls, robots/rate-limit headers, and anti-bot boundaries. The project **does not** bypass WAFs (Cloudflare, Akamai, Imperva/Incapsula, PerimeterX), solve or circumvent CAPTCHAs/Turnstile gates, spoof TLS fingerprints, rotate proxies to evade rate limits, or scrape cached mirrors to get around a bot gate.

Instead, every remaining `fetchStrategy: "waf_manual"` domain in [`docs/waf-manual-queue.md`](waf-manual-queue.md) is flagged with one of four **sanctioned, non-bypassing resolution paths** so contributors and maintainers can expand coverage cleanly and compliantly.

---

## Solution Flags

| Flag | Applies To | Sanctioned Workflow |
| --- | --- | --- |
| **`polite_retry_429`** | Domains returning HTTP `429 Too Many Requests` (`accessNotes: "rate_limit_429"`) | Re-run using RFC 9110 `Retry-After` compliance and strict per-host pacing (`maxPerHost = 1`, `--host-delay 1500`):<br>`node scripts/crawl-policies.mjs --shard <east\|central\|west> --only-429 --concurrency 4 --host-delay 1500` |
| **`manual_system_ingest`** | Multi-hospital WAF-protected systems (`waf_403`, `>= 2` hospitals on the parent domain) | **Highest leverage.** A human downloads the public FAP PDF in a standard desktop browser and propagates it across all matching hospitals in one command via `scripts/ingest-system-pdf.mjs`. One verified PDF covers 2–26 hospitals at once. |
| **`state_registry`** | Standalone WAF-protected hospitals (`waf_403`, 1 hospital) in states with official public government FAP filing portals (`CA`, `WA`, `OR`, `NY`, `NJ`, `MD`, `CO`) | Download the hospital's officially filed FAP from the state government registry (completely independent of the hospital's website WAF) and ingest it via `scripts/ingest-system-pdf.mjs`. *(Multi-hospital systems operating in these states are also annotated with `+state_registry`.)* |
| **`manual_single_ingest`** | Standalone WAF-protected hospitals (`waf_403`, 1 hospital) outside mandatory state FAP filing portals | Human-in-the-loop browser download ingested via `scripts/ingest-system-pdf.mjs`, or direct outreach to the hospital's Patient Financial Services / web team requesting a public FAP PDF URL or research crawler allowlisting. |

---

## 1. Polite `Retry-After` Pacing (`polite_retry_429`)

`scripts/crawl-policies.mjs` implements RFC 9110 `Retry-After` handling (`parseRetryAfterMs`):
- Parses both integer delta-seconds (`Retry-After: 5`) and HTTP-date timestamps, capped politely at 10 seconds with at most one retry per request.
- `--only-429` automatically sets `maxPerHost = 1` and enforces a minimum inter-request delay per host (`--host-delay 1500` ms by default).
- If a host still returns `429` or `403` after compliant pacing, the crawler stops immediately and retains `fetchStrategy: "waf_manual"` so it never triggers false `linkErrors` alerts.

> **Note on browser-accessible sites:** In Wave 2, retrying previously 403/429-flagged domains in a standard browser session (`cezar-browser`) without bypassing any CAPTCHA or challenge resolved **208 hospitals across 155 domains** (including Banner Health's 30 hospitals and 80% of previously 429-flagged HCA/regional sites). Those hospitals are now tagged `fetchStrategy: "playwright"` and removed from the manual queue.

---

## 2. Human-in-the-Loop System PDF Ingestion (`manual_system_ingest` / `manual_single_ingest`)

After downloading an official English Financial Assistance Policy PDF in your own browser:

```bash
node scripts/ingest-system-pdf.mjs \
  --domain adventhealth.com \
  --file ./downloads/adventhealth-fap.pdf \
  --source-url "https://www.adventhealth.com/..." \
  --type fap
```

What `scripts/ingest-system-pdf.mjs` enforces automatically:
1. Verifies the file is `> 1 KB` and starts with `%PDF-` magic bytes.
2. Runs the strict content-based PDF validation gate (`passesStrictFapGate(auditPdfBuffer)` — positive 501(r)/FPL/AGB/charity signals, zero junk matches).
3. Stores the PDF content-addressed at `policies/sha256/<sha256>.pdf` (preserving any previous version in `archive[]`).
4. Extracts `lastUpdated` and `dateSource`, detects `combined_in_fap` for Charity Care / Uninsured Discounts, and propagates across all matching hospitals in `data/shards/{east,central,west}.json` (optionally scoped with `--state XX`).
5. Validates every updated record against `SCHEMA.md`.

After ingesting, regenerate the merged dataset and WAF queue:

```bash
node scripts/generate-waf-queue.mjs
npm run merge && npm run validate && npm test
```

---

## 3. Official State Regulatory FAP Repositories (`state_registry`)

Several states legally require acute care hospitals to file their current Financial Assistance / Charity Care policies with a public state agency portal. These public filings are authoritative and independent of hospital website WAFs:

| State | Agency / Program | Public Portal |
| --- | --- | --- |
| **CA** | California HCAI — Hospital Fair Billing Program | https://hcai.ca.gov/affordability/hospital-fair-billing-program/ |
| **CO** | Colorado HCPF — Hospital Discounted Care | https://hcpf.colorado.gov/colorado-hospital-discounted-care |
| **MD** | Maryland HSCRC — Hospital Financial Assistance Policies | https://hscrc.maryland.gov/ |
| **NJ** | New Jersey Dept. of Health — Hospital Charity Care | https://www.nj.gov/health/charitycare/ |
| **NY** | New York State Dept. of Health — Hospital Financial Assistance Law (HFAL) | https://profiles.health.ny.gov/ |
| **OR** | Oregon Health Authority — Hospital Financial Assistance | https://www.oregon.gov/oha/HPA/HP/Pages/hospital-financial-assistance.aspx |
| **WA** | Washington State Dept. of Health — Hospital Charity Care Policies | https://doh.wa.gov/data-and-statistical-reports/healthcare-in-washington/hospital-and-patient-data/hospital-policies |

---

## 4. Web-Search Research Batches

Agents (or people) with a web-search tool look up each blocked hospital's official FAP and record publicly downloadable URLs — often on a state portal or a parent-system CDN that is not behind the hospital's WAF. Input/output files live in `docs/research/` (`input-batch-N.json` → `output-batch-N.json`; brief: [`docs/research/waf-websearch-batches-9-12.md`](research/waf-websearch-batches-9-12.md)).

```bash
node scripts/ingest-research-batch.mjs docs/research/output-batch-N.json [--dry-run]
```

Every PDF still goes through the content gate, and each one is applied only to the hospital ids the research named (`--ids` scoping, so shared domains are never over-written). The script is idempotent.

## 5. Slow Headed-Browser Retry

`scripts/crawl-waf-headed.mjs` opens a **visible** Chromium with a persistent profile, one tab, strictly sequential, ≥ 45 s between requests and ≥ 120 s per host, at most 3 pages per domain, with the browser's own user agent and no stealth flags. Challenge pages are **never solved**: the domain is skipped, or with `--wait-for-human N` the run pauses so a person at the screen can deal with it.

```bash
# needs a display (X11/Wayland/WSLg) and: npm install --no-save playwright
node scripts/crawl-waf-headed.mjs --resume --max-minutes 100
# parallel workers: give each its own --domains-file, --profile and --collect-dir, then ingest serially
node scripts/crawl-waf-headed.mjs --domains-file D.txt --collect-dir C --log-out C/log.json --profile P
node scripts/ingest-collected.mjs C/log.json C
```

Hospitals resolved this way are tagged `fetchStrategy: "playwright"`. Run logs are kept in `docs/research/headed/` (see its README for the December 2026 results).

## 6. Keeping Resolved Policies Current

A located policy does not need to be found again. `scripts/refresh-policies.mjs` re-requests each stored PDF at its `sourceUrl` (one conditional request per unique URL). URLs that answer 403 or a challenge can then be retried in the headed browser:

```bash
node scripts/refresh-policies.mjs --report tmp/refresh.json
node scripts/refresh-policies.mjs --browser --only tmp/refresh.json
```

A blocked or failed refresh only increments `consecutiveFailures`; it never removes a stored policy, and a re-crawl never downgrades one.
