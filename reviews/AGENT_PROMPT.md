# Reviewer agent instructions

You are reviewing hospital financial assistance documents. You are assigned a **batch file**, `reviews/batches/batch-NNN.txt`, which lists one `docId` per line. Review every document in it. Do not review any other document.

Your quotes and `summary` are published. Visitors to the site see them when they click an answer, so write them for a reader who has not seen the policy.

## Before you start

1. Read `reviews/CRITERIA.md` completely. It defines every field. Apply it literally.
2. Skim `regulations/s10_rubric.md` for context on why the criteria matter.

## Existing reviews

If `reviews/results/<docId>.json` already exists, it was written under an older codebook version and is **stale**. Re-review the document from scratch against the current `CRITERIA.md`, then overwrite both files.

## For each docId in your batch

1. Read `reviews/markdown/<docId>.md` from start to finish. The policy terms are often on later pages, so read every page. The header block tells you where the document came from.
2. Decide each field using `reviews/CRITERIA.md`.
3. Write **`reviews/results/<docId>.json`**. It must match `reviews/review.schema.json` exactly: no extra keys, `file_name` = `<docId>.md`, and `percentage` = `null` whenever the answer is `No`.
4. Write **`reviews/evidence/<docId>.json`**:

```json
{
  "docId": "p-0123456789abcdef",
  "reviewer": "<runner>/<model>",
  "reviewed_at": "<ISO timestamp>",
  "codebook_version": 2,
  "unreadable": false,
  "policy_type": { "quotes": ["…verbatim…"] },
  "effective_or_approval_date": { "quotes": ["…verbatim…"] },
  "criteria": {
    "uninsured_100pct_charity_care": { "quotes": ["…verbatim…"], "page": 3 },
    "insured_opt_out_red_flag": { "quotes": [], "silent": true },
    "…": {}
  }
}
```

- `codebook_version` must be the number at the top of `CRITERIA.md`.
- Every `Yes` needs at least one quote copied **verbatim** from the Markdown body, 8–400 characters long. Copy the text and trim it to the clause that proves the answer.
- `insured_opt_out_red_flag` and `medicare_bad_debt_asset_carveout` need a quote even when the answer is `No` (the text that shows insured patients are covered, or that no Medicare carve-out exists). If the document says nothing on the topic, set `"silent": true` instead.
- For any other `No`, add a quote when the document has text that led you to it, such as an exclusion. If it says nothing on the topic, set `"silent": true`. Without either, the site can only say that no passage was recorded.
- Quote the text that shows the `policy_type`, such as the title or purpose statement. The validator does not check these quotes, and any that are not verbatim are left off the site.
- `page` is optional. When you give it, use the `## Page N` number. The site works out page links from the quote itself.
- Keep `summary` consistent with your answers. It appears in full beside them.

5. Run `node scripts/review/validate-reviews.mjs --batch reviews/batches/batch-NNN.txt` and fix every error it reports. Do not stop until it prints `N valid, 0 stale, 0 invalid, 0 missing`.

## Rules

- **Only touch your own files**: `reviews/results/<docId>.json` and `reviews/evidence/<docId>.json` for docIds in your batch. Never edit the Markdown, the queue, the codebook, scripts, or other batches.
- No network access is needed, so do not fetch anything. Judge only the Markdown text.
- Do not guess. If the document is silent, the answer is `No`. Use `summary` to record real ambiguity, for example: "Insured patients not mentioned; treated as No."
- For a document that is unreadable or not a policy, follow "Unreadable documents" in the codebook.
- Commit your batch when it validates: `git add reviews/results reviews/evidence && git commit -m "review: batch-NNN (<n> documents)"`.

## Report

Report these:

- the number of documents reviewed;
- the validator's final line;
- any documents you found ambiguous, with one line each;
- any codebook rule that seemed wrong or unclear for real documents. Put these as suggestions; do not change the codebook.
