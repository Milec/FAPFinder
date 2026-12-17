# Headed-browser WAF retry (2026-12-16/17)

Slow, non-headless Chromium with a persistent profile per worker
(`scripts/crawl-waf-headed.mjs`, 45 s between requests, 120 s per host,
at most 3 pages per domain, challenge pages skipped — never solved).
Run 0 was serial (`run-0-log.json`); lists 1–4 ran in parallel in
collect-only mode (`batch-N/log.json`) and were ingested serially with
`scripts/ingest-collected.mjs`. Staging PDFs were removed after ingest; the
content-addressed copies live in `policies/sha256/`.

| | domains |
|---|---|
| policy collected and ingested | 45 |
| bot challenge (skipped) | 50 |
| no gate-passing policy found | 72 |
| **total** | **167** |

Result: 73 hospitals moved from `waf_manual` to `playwright`; WAF queue
289 → 216 hospitals (see `docs/waf-manual-queue.md`).
