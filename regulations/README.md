# Regulations knowledge base (Worksheet S-10 / FAP audit)

This is an offline copy of the rules used to audit a hospital's Financial Assistance Policy against the Medicare Cost Report Worksheet S-10 instructions. Original downloads are in `raw/`. The Markdown files are clean conversions of them: navigation is stripped, and section numbers and dates are kept verbatim. `manifest.json` records the source URL, download time, effective date or transmittal, and SHA-256 of every raw file.

| File | Source |
|---|---|
| `cms_prm_15-2_ch40_sec4012.md` | PRM 15-2 Ch. 40, latest transmittal. Covers §4012, 4012.1 (Part I), 4012.2 (Part II), and Exhibits 3B and 3C. |
| `cms_s10_audit_faqs.md` | CMS S-10 Audit FAQs, CMS S-10 UCC Q&As, Noridian JE S-10 audits page, WPS S-10 charity care audits page |
| `42_cfr_413_89_medicare_bad_debt.md` | 42 CFR § 413.89 (eCFR API) |
| `irc_501r4_fap_rules.md` | 26 CFR § 1.501(r)-4 (eCFR API) |
| `s10_rubric.md` | One-page scoring rubric. It is hand-written, using only the files above. |

## Rebuilding

```sh
node scripts/regulations/build-kb.mjs             # re-download everything, then convert
node scripts/regulations/build-kb.mjs --offline   # re-convert from raw/ only
```

- The script probes cms.gov for the highest `r<N>p240i.pdf` Chapter 40 transmittal. Use `--prm-transmittal N` to pin a specific one.
- The WPS page is a JavaScript app, so it is rendered in headless Chromium. That needs `playwright` installed (`npm install --no-save playwright`). Set `FAP_CHROME` to use a system Chrome.
- `s10_rubric.md` is not regenerated. Re-check it by hand whenever a new transmittal changes §4012.
