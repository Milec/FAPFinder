# Policy review codebook

**Codebook version: 2**

Write this number as `codebook_version` in every evidence file. Reviews made under an older version are marked stale and requeued. v2 (after the 86-document pilot) clarified: dates, Combined vs AGB-only, opt-out types, catastrophic tiers, landing pages, physicians, residency vs international, and unreadable tables.

This is the single source of truth for every field in a review. A reviewer applies these definitions literally. It does not use what it believes hospitals usually do.

Regulatory grounding is in `regulations/`, especially `regulations/s10_rubric.md`. Each criterion below cites the rule that makes it matter for Worksheet S-10.

## Global rules

1. **Only the document counts.** Judge what the Markdown file says. Do not use outside knowledge of the hospital or its system, and do not use other documents.
2. **Yes needs affirmative text.** A criterion is `Yes` only when the document says so. If the document is silent or too vague, the answer is `No`. Record the reason in `summary` when that matters.
3. **Evidence.** Every `Yes` needs at least one verbatim quote in the evidence file. `insured_opt_out_red_flag` and `medicare_bad_debt_asset_carveout` need a quote for `No` too, unless the document says nothing at all on the topic. In that case, set `"silent": true`.
   - A quote is 8–400 characters copied exactly from the Markdown body.
   - Whitespace may differ. Do not paraphrase, fix typos, or join text from different places.
4. **`percentage`.** This is the key number behind the answer, written compactly as the document states it, for example `"200% FPG"`, `"201–400% FPG: 75%–25% discount"`, `"AGB 31.2%"`, or `"5% of monthly income"`.
   - Use `"%"` for discounts and `"% FPG"` for Federal Poverty Guideline thresholds. Keep dollar amounts as written (for example `"$25/month"`).
   - Use `null` when the answer is `No`, or when the document has no number for that criterion.
   - Never compute or infer a number the document does not state.
5. **FPG and FPL are the same thing.** Write `FPG` in `percentage` whichever term the document uses.
6. **Several facilities or tiers.** If a policy differs by facility or state, report the most generous term that applies to the hospitals filed under this document, and say so in `summary`.
7. **Tables missing from the extracted text.** If the document clearly describes a tier or discount but the table holding its numbers is blank or garbled in the Markdown (for example an image), answer `Yes` with `percentage: null`. Write "table not readable" in `summary`.

## Header fields

- **`file_name`**: the Markdown file name, `<docId>.md`, exactly as listed in the queue.
- **`policy_type`**: use the first rule that fits.
  - **`Combined`**: one document has charity care (free or discounted care tied to income/FPG) **and** a discount for uninsured or self-pay patients that applies **without regard to FAP income eligibility**.
    - This includes automatic AGB pricing for all uninsured patients, a self-pay discount for patients above the FAP limits, an "additional assistance" uninsured section, and a discount the document labels "not need-based" or "outside 501(r)".
    - A FAP whose only uninsured benefit is the AGB cap **for FAP-eligible patients** is **not** Combined.
  - **`FAP`**: a financial assistance or charity care policy (eligibility, application, discounts) without a general uninsured discount.
  - **`Uninsured Discount`**: a standalone self-pay or uninsured discount policy.
  - **`Other`**: anything else. This includes a plain-language summary, an application form, a billing and collections policy, a price list, a page that only links to the policy, or a document unrelated to financial assistance. Explain which one in `summary`.
    - A web page or summary that **states eligibility terms** (thresholds, discounts, who qualifies) is still `Other`, but **score its criteria** from what it states.
    - A page that only links elsewhere gets every criterion `No`.
- **`effective_or_approval_date`**: the date of the **current version** of the policy, meaning the **most recent** of its effective, revised, approved or adopted dates.
  - An "original effective date", "origination" or "first adopted" date is used only when the document has no later date.
  - A "last reviewed" date counts only when nothing else is given.
  - Use `YYYY-MM-DD` when day, month and year are all given. Otherwise copy the date as written (for example `"July 2024"`).
  - A form or revision code such as `rev0924` or `(11-26)` may be used, written as `"rev0924"`, only if the document has no other date.
  - A date attached to only one provision (for example "effective 1/1/2025, the threshold is …") is not the policy date.
  - Use `null` if the document has no date of its own. A copyright year or a printed/downloaded date does not count.

## Criteria

| Key | `Yes` when the document… | `percentage` | Notes / S-10 link |
|---|---|---|---|
| `uninsured_discount_in_fap` | grants uninsured or self-pay patients a discount (flat %, AGB-based, or "discount from gross charges") **as part of the FAP or charity care policy itself**. A standalone discount policy counts only if it says it is part of, or adopted under, the FAP. | the discount, e.g. `"65%"`, `"AGB 31.2%"` | Uninsured discounts are S-10 Line 20 Col 1 only if granted under the FAP (PRM §4012 Definitions; UCC Q&A A1/A15). AGB alone ("FAP-eligible patients are not charged more than AGB") is **not** an uninsured discount, but **automatic** AGB or discounted pricing for **all** uninsured patients is (`"AGB"`). If the document says the uninsured discount is **not** part of the FAP or financial assistance (for example "outside 501(r)"), answer **No**, still type the document Combined, and note it in `summary`. |
| `uninsured_100pct_charity_care` | gives **free care (100% write-off)** to uninsured patients below an income threshold. | the threshold, e.g. `"200% FPG"` | Line 20 Col 1. If free care is open to all FAP-eligible patients and uninsured patients are eligible, answer Yes. |
| `uninsured_sliding_scale` | gives uninsured patients at least one **income-tiered partial** discount between free care and full charges. This includes a tier that reduces the balance to AGB or to a fixed share of charges, and stepped or continuous sliding scales. | band and discount, e.g. `"201–400% FPG: 75%–25%"`, `"201–400% FPG: reduced to AGB"` | One flat discount that applies to every income level is not a sliding scale. That case is `uninsured_discount_in_fap`. |
| `insured_charity_care` | lets **insured** patients receive charity care or financial assistance on their balance (deductibles, coinsurance, copays, non-covered charges). Wording like "underinsured" or "regardless of insurance status" counts. | income limit for insured patients, if stated | Line 20 Col 2, Lines 25 and 25.01 (PRM §4012.1 L20 C). |
| `insured_high_medical_cost_hurdle` | lets insured or underinsured patients qualify **only if** their out-of-pocket medical bills exceed a threshold, either a share of income or a dollar floor. | the hurdle, e.g. `"20% of household income"`, `"$1,500 out-of-pocket"` | A limiting condition on insured access. If insured patients **also** have a path with no hurdle (for example the regular FPG tiers), answer **No**. |
| `catastrophic_tier_above_fpg` | gives assistance to patients with income **above** the highest regular FPG tier, or with **no income ceiling**, when their medical bills exceed a **defined trigger**: a share of income, a dollar amount, or bills above income. Labels include medical indigence, catastrophic or medically indigent. | ceiling and trigger, e.g. `">400% FPG, bills >25% of income"`, `"any income, balance >10% of income"` | Applies to anyone, insured or not. **No** for: discretionary "case-by-case hardship" with no defined trigger (note it in `summary`); payment caps that apply **inside** the regular FPG tiers (that is `default_payment_plan_cap` or the sliding scale). |
| `presumptive_eligibility` | lets the hospital find patients eligible **without a full application**. Grounds include enrollment in Medicaid, SNAP, WIC or similar programs, homelessness, death with no estate, or third-party / predictive scoring. | the assistance given, e.g. `"100%"`, if stated | 26 CFR 1.501(r)-4(b)(1)(iii)(E), whose source is `regulations/irc_501r4_fap_rules.md`. |
| `explicit_medicaid_noncovered_los` | **explicitly** covers Medicaid (or other indigent-program) **non-covered services** and/or **days beyond a length-of-stay limit** as charity care. | `null` unless a number is given | Required for S-10 Line 20 Col 1 / Line 25 (UCC Q&A A7). General "Medicaid patients qualify" language is **No**. "Non-covered medically necessary services" for insured patients counts only when Medicaid or an indigent program is named. |
| `insured_opt_out_red_flag` | **excludes insured patients** from assistance, whether by limiting eligibility to the uninsured or self-pay, or by excluding deductibles, coinsurance, copays or other insured balances. Also Yes if it denies assistance to patients who **have insurance but opt out of using it**, for example by choosing to be self-pay, declining to bill their insurer, or choosing an out-of-network provider. Merely **describing** a program as helping uninsured patients ("provides assistance to uninsured patients", "serves the uninsured") is **not** an exclusion: Yes needs explicit limiting language ("only", "must be uninsured", "patients with insurance are not eligible", an eligibility list requiring uninsured status). If the document never addresses insured patients, answer No with `"silent": true`. Requirements to apply for Medicaid or other public programs, or to cooperate and exhaust other payment sources, are **not** an opt-out. Those are standard and are No. A **standalone** uninsured-discount policy is uninsured-only by design. Answer **No** unless it states an exclusion of insured patients beyond its own scope, such as "does not apply to insured patients who choose not to bill their insurer". | **Required when Yes.** Name the type of exclusion, taking the most severe that applies: `"excludes all insured"` (insured patients have **no** path to any assistance in the document), `"excludes insured from charity care only"` (insured patients are barred from free/charity care but remain eligible for a discount program, a partial tier or a high-medical-cost path in the same document), `"excludes insured cost-sharing"` (deductibles, coinsurance or copays, for all patients or for one payer such as Medicaid), or `"out-of-network / plan rules only"`. | **Red flag:** insured amounts cannot be reported on Line 20 Col 2 / 25 / 25.01 (`s10_rubric.md` red flags). Mutually exclusive with full insured access, but **both** can be Yes: covering insured patients but excluding those who declined coverage is Yes for both. |
| `medicare_bad_debt_asset_carveout` | does any of the following: (a) has a **Medicare-specific** indigence path with an **asset test**; (b) uses the 42 CFR 413.89 asset standard, meaning assets "convertible to cash and unnecessary for … daily living", for anyone; (c) states that Medicare deductibles and coinsurance are claimed as Medicare bad debt, or are excluded from charity care. | asset limit, if stated | 42 CFR 413.89(e)(2)(ii)(A) requires assets plus income for Medicare indigence. A generic asset test such as "may consider assets", without the 413.89 wording and without any Medicare link, is **No**. Record it in `summary`. |
| `covers_physician_services` | states that services of physicians or other professionals (employed, affiliated, or listed providers) **are covered** by the FAP. | `null` | The 501(r) provider list (b)(1)(iii)(F). A list that only names providers **not** covered is No. A mere reference to a provider list, without saying that some physicians or professional services are covered, is No. S-10 excludes professional fees from Lines 20, 22 and 26. |
| `excludes_cash_pay_special_pricing` | states that cash-pay, prompt-pay, package or "self-pay special" pricing is **separate from** the FAP, is not charity care, or cannot be combined with FAP discounts. | the cash/prompt-pay discount, if stated | Courtesy and prompt-pay discounts outside the FAP are excluded from S-10 (PRM Definitions; UCC Q&A A1). |
| `includes_international_patients` | makes **non-U.S. residents or international patients** eligible, even conditionally (for example emergencies only, or with administrator approval). Put the conditions in `summary`. Silence is No. An outright exclusion is No; note it in `summary`. State or service-area residency rules ("Illinois residents only") are **not** about international patients. If non-U.S. residents are not mentioned, the answer is No; note the residency rule in `summary`. | `null` | Residency limits narrow Line 20. |
| `default_payment_plan_cap` | sets a **cap or standard term** for payment plans, such as a maximum monthly payment as a % of income, a minimum term, or interest-free plans with a stated limit. | the cap, e.g. `"5% of monthly income"`, `"$25/month minimum, 24 months"` | A bare "payment plans are available" is No. |

## `summary`

Write 2–5 plain sentences covering:

- what the document is;
- the eligibility ladder (free / discounted thresholds, insured access);
- any red flag;
- anything that made a criterion hard to call.

Do not repeat the criteria list. Keep it under 900 characters.

## Unreadable documents

If the Markdown has almost no text, or it is not a policy at all, still write a review.

- Use `policy_type: "Other"`, every criterion `No`/`null`, and a `summary` that starts `UNREADABLE:` or `NOT A POLICY:`. An image-only PDF is `UNREADABLE:`; the workflow has no OCR.
- Add `"unreadable": true` to the evidence file.
