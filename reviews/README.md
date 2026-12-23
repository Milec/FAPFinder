# Policy review workflow

Reviewer agents read every stored FAP, charity care and uninsured discount document and answer 14 criteria about it. The results appear on the site as per-hospital columns, and visitors can open the policy passages behind each answer.

```
data/hospitals.json ──► 1. build-docs ──► reviews/markdown/<docId>.md + reviews/queue.json
                         2. make-batches ──► reviews/batches/batch-NNN.txt
                         3. agents (AGENT_PROMPT.md + CRITERIA.md) ──► reviews/results/<docId>.json
                                                                       reviews/evidence/<docId>.json
                         4. validate-reviews --write ──► data/policy-reviews.json   (one row per document)
                                                         data/hospital-reviews.json (one row per hospital + summaries → site columns)
                                                         data/review-evidence.json  (quotes per document → evidence window)
```

## Unit of work: the document, not the hospital

Many hospitals share one system-wide policy, so the queue holds **unique documents**:

- PDFs are keyed by sha256 (`p-<16 hex>`).
- HTML-only policies are keyed by URL (`h-<16 hex>`).
- 2,644 hospitals with a stored FAP resolve to ~1,170 PDFs. HTML-only policies add ~400 documents.

Each document is reviewed once, and the result is rolled up to every hospital that uses it.

## Stages

| # | Command | What it does |
|---|---|---|
| 1 | `node scripts/review/build-docs.mjs [--fetch-html]` | Converts every stored PDF to Markdown, offline in about 20 s, with `## Page N` markers and a provenance header. When the built-in reader finds almost no text, it retries with `pdftotext` (install `poppler-utils`; without it those documents keep their existing Markdown or stay `no_text`). `--fetch-html` downloads HTML-only policies once into `reviews/html/` using a plain GET, ≥3 s per host, and no WAF bypass. Writes `queue.json` with each document's status: `ready`, `no_text` (scanned image), `blocked`, `fetch_failed` or `not_fetched`. |
| 2 | `node scripts/review/make-batches.mjs [--max-docs 25 --max-chars 600000]` | Splits the documents that lack a valid review into disjoint batches. The most-shared documents come first. |
| 3 | one agent task per batch | The agent follows [`AGENT_PROMPT.md`](AGENT_PROMPT.md) and [`CRITERIA.md`](CRITERIA.md). It writes only its own `results/` and `evidence/` files, then runs the validator on its batch. |
| 4 | `node scripts/review/validate-reviews.mjs [--batch f] [--write]` | Rejects any review that breaks [`review.schema.json`](review.schema.json) or whose evidence quotes are not found verbatim in the Markdown. `--write` aggregates the valid reviews into the three `data/` files above. Never edit those by hand. |

## Guarantees

- **Exact output shape.** Every `results/<docId>.json` matches the requested format exactly: no extra keys, enums enforced, and `percentage` null whenever the answer is No.
- **No invented answers.** Every `Yes`, and both red-flag criteria even when No, must cite a quote that exists in the document text. Whitespace, quote style and dashes may differ. A paraphrased or invented quote fails validation.
  - Policy type quotes are not validated. `--write` drops any that are not in the text, so they never reach the site.
- **Re-runnable.**
  - Re-running stage 1 after a policy refresh changes only the documents whose sha256 or URL changed. Those then lack a review and land in the next batches.
  - Old reviews for documents no hospital uses any more are still validated, but they reach no hospital.
- **Versioned codebook.** `CRITERIA.md` carries a version number, and each evidence file records the version it followed.
  - A review made under an older version is **stale**. It stays published, but `make-batches` requeues it, so a codebook change re-checks old reviews without discarding them.
- **Calibrated codebook.** v2 came out of the pilot wave: 86 documents in 4 Sonnet batches, all valid, about $8.60. The opt-out flag now records its type: `excludes all insured`, `excludes insured from charity care only` (added mid-run, when insured patients are barred from free care but keep a discount path), `excludes insured cost-sharing` or `out-of-network / plan rules only`. The codebook was first tested on a pilot document (`p-174bfaef7b79efbc`, CommonSpirit G-003, used by 78 hospitals). That run found four ambiguous rules, which were fixed before rollout.

## Site columns

`data/hospital-reviews.json` holds one compact row per hospital: `{ t: policy_type, d: date, c: ["Y:<percentage>" | "Y" | "N", … in criteria order], docs }`.

A hospital with several documents is rolled up as follows:

- A criterion is **Yes** if any of its documents says Yes.
- The percentage comes from the first Yes, checked in the order FAP, then charity care, then discount.
- The type and date come from the FAP.

On the site:

- The directory shows the 17 columns behind a **Show policy review columns** switch.
- The columns sort, and the Policy Status filter gains **Policy reviewed** and **Review red flag**.
- Clicking a Yes, No or Type opens the evidence window (see below). The policy date is not clickable.
- The last column is the reviewer's summary. A hospital with several documents shows each document's summary. It has no filter.
- CSV export adds the `review.*` columns, including the summary.

### Evidence window

The window shows what the answer means, the quoted passages, a link to the document and the reviewer's summary. Its data, `data/review-evidence.json`, loads on the first click.

- **Which documents appear:** a Yes lists only the documents that say Yes. A No lists every reviewed document. The type uses the first document, normally the FAP.
- **Page links:** `--write` finds the page by searching the Markdown for the quote. The optional `page` in an evidence file is not used.
- **No passage to show:** the window says which case applies:
  - the document was unreadable;
  - the reviewer marked the topic `silent`;
  - no passage was recorded, which is the case for most No answers.

### Changing a review or a column

- **Correct a review:** edit its `results/` and `evidence/` files together, including the summary if it mentions the answer. Update `reviewer` and `reviewed_at`, then run `validate-reviews.mjs --write` and commit the regenerated `data/` files.
- **Add or reword a criterion:** update `CRITERIA.md`, and `REVIEW_COLUMNS` in `assets/directory-logic.js`. Its `help` text is the plain-language meaning shown in the window. A new criterion also goes in `review.schema.json` and in `CRITERIA` in `validate-reviews.mjs`.

## Review rollout handoff

Batches 001–057 are complete under codebook v2. The validator accepted 1,381 of 1,485 queued documents, with zero stale or invalid reviews and 104 missing. This includes 74 documents recorded as unreadable. The regenerated site data has review rows for 3,032 hospitals.

1. Resume with the existing batch files 058–062. Batches 058–061 contain 25 documents each and batch 062 contains five. The earlier attempts at 058–061 had no commits beyond the parent branch at handoff. Batch 059 reported a provider quota failure. Keep the fixed batch files for this rollout.
2. The 50 policies in [the opt-out recheck list](opt-out-recheck.txt), and every other review coded “excludes all insured”, were re-read against the source in the December 2026 audit. One question stays open: Southern New Hampshire (`h-041539bd6364b106`) and University Health Kansas City (`p-438c4acc4918fa5e`) keep “excludes all insured” alongside insured access, because their text conflicts or helps only Medicaid patients.
3. Run the validator on each batch, then run the full validator and confirm zero missing, stale or invalid reviews. Run `node scripts/review/validate-reviews.mjs --write` to regenerate the three site datasets, followed by `npm test` and `npm run validate`. Then open a few new answers on a [local preview](../README.md#local-preview) to check their evidence and summaries.
