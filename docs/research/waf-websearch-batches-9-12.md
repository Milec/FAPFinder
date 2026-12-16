# Web-search research: WAF-blocked hospitals (batches 9–12)

366 hospitals across 204 website domains still have no stored Financial Assistance Policy (FAP), because their sites return HTTP 403/429 or a bot challenge to automated fetches. Earlier web-search batches (1–8) found URLs for many of them, but those URLs sit behind the same WAF, so the PDFs could not be downloaded or did not pass the PDF content check.

Each batch `docs/research/input-batch-N.json` (N = 9…12) lists domains. Each domain entry includes its hospitals (with CCN, city, state, system and current policy status) and `priorResearch` (what an earlier batch found, or `null`).

## Goal

For every hospital in your batch, use web search to find a **publicly downloadable** copy of:

1. the hospital's (or its system's) Financial Assistance Policy (FAP) — the priority;
2. its Charity Care policy, if that is a separate document; and
3. its Uninsured / Self-pay Discount policy, if that is a separate document.

It must be the official policy that applies to that hospital (correct system, state and facility). A plain-language summary (PLS), application form or billing FAQ is **not** a FAP. Record a PLS only in `notes`.

## Where to look (only sanctioned sources)

- **State government filings** that are independent of the hospital's WAF:
  - CA HCAI Hospital Fair Billing
  - CO HCPF Hospital Discounted Care
  - MD HSCRC
  - NJ DOH Charity Care
  - NY DOH
  - OR OHA
  - WA DOH hospital policies
  - any other state that publishes filed policies
- **The system's own alternate hosts**, which the hospital links to itself:
  - a parent or rebranded domain
  - document/CDN hosts (for example `*.blob.core.windows.net`, `*.azureedge.net`, `*.cloudfront.net`, `hcadam.com`, SharePoint, or a CMS asset host)
  - price-transparency or billing vendor portals that host the policy
- **Government operators**, for VA, IHS, DoD, state or county hospitals: the agency's own site.

## Not allowed

These follow the project policy in `docs/access-resolution-guide.md`:

- No bypassing a WAF or bot challenge: no CAPTCHA solving, no browser-fingerprint or TLS spoofing, and no proxy rotation.
- No Wayback Machine or other cached mirrors, and no copies hosted by third-party aggregators.
- If the only copy is behind the WAF, record the URL with `downloadCheck.ok: false` and move on.

## Verify each PDF URL

For each candidate PDF URL, make **one** plain request with no special headers:

```sh
curl -sSL --max-time 30 -o /tmp/x.pdf -w '%{http_code} %{content_type}\n' "<url>"; head -c 5 /tmp/x.pdf
```

Record the HTTP status and whether the file starts with `%PDF-`. Do not retry a 403 response with different headers. Delete the temporary files afterwards. **Do not commit PDFs.**

## Output

Write `docs/research/output-batch-N.json`: a JSON array with exactly one object per input domain, in the same order as the input. Use the batch 5–8 shape plus a few extra fields:

```json
{
  "domain": "adventhealth.com",
  "rebrandedDomain": null,
  "billingHubUrl": "https://…",
  "fapPdfUrls": [
    { "url": "https://…pdf", "state": "FL", "isPls": false, "title": "…", "downloadCheck": { "httpStatus": 200, "isPdf": true, "ok": true } }
  ],
  "charityCarePdfUrl": null,
  "charityCareDownloadCheck": null,
  "uninsuredDiscountPdfUrl": null,
  "uninsuredDiscountDownloadCheck": null,
  "htmlOnlyFapUrl": null,
  "charityCareHtmlUrl": null,
  "uninsuredDiscountHtmlUrl": null,
  "lastUpdated": null,
  "coversCharityCare": true,
  "coversUninsuredDiscount": true,
  "sourceType": "hospital_site | parent_rebrand | system_cdn | state_registry | government_agency | none",
  "hospitalIds": ["cms-100001"],
  "hospitalOverrides": [
    { "id": "cms-100002", "fapPdfUrl": "https://…", "reason": "state-specific policy" }
  ],
  "result": "pdf_downloadable | pdf_blocked | html_only | not_found",
  "notes": "what you searched, and why you chose this document"
}
```

Field rules:

- **`hospitalIds`** must list every hospital id for that domain from the input.
- **`hospitalOverrides`** is for cases where a hospital on a shared domain needs a different document from the rest, such as a state-specific policy. Leave it as `[]` when there are none.
- **`result`** summarises the FAP outcome:
  - `pdf_downloadable` — at least one FAP URL has `downloadCheck.ok: true`;
  - `pdf_blocked` — URL found, but every download was refused;
  - `html_only` — the policy exists only as an HTML page;
  - `not_found` — nothing official could be located.
- **No invented URLs.** Every URL must be one you actually saw in search results or on a page.

The file must parse with `node -e "JSON.parse(require('fs').readFileSync('docs/research/output-batch-N.json','utf8'))"`. Commit only that file.
