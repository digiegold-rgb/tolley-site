# Prose notice reader — December 3, 2026

This updates the reader used by owner intake and the deterministic preparation worker. The production pipeline and automation were released through #292 and #295. See `foreclosure-automation-20261202.md` for the collector, file imports, approved calls and Sheet mirror. This change adds no migration, provider, recipient, scheduler or delivery permission.

## Reading behavior

The reader recognizes Missouri sale undertakings with numeric or named dates, weekday prefixes, newspaper line breaks and discretionary hyphenation. It separates the original deed's recording reference from later modification instruments, retains the grantor clause as printed, reads trustee signatures, and identifies the auction location separately from the property's address. A statutory 9 a.m.–5 p.m. window does not become an exact sale time. A separately stated exact time is supported. The alternative auction-before-date prose ordering is covered by a fictional regression case.

Every extracted fact carries an exact substring from the original input. Whitespace and discretionary hyphenation can be normalized for matching without rewriting the evidence. Duplicate contradictory facts become null with a conflict marker. Unstated values stay null. Publication dates are only extracted when explicitly identified as first publication/start; a newspaper issue/footer date is not assumed to be the first publication. Original loan amounts are never inferred from bids or payoffs.

All results still require human review. The reader has no network, database or sender dependencies. A malicious-instruction fixture cannot change the review requirement, approve a message, suppress STOP or make a request. Existing authenticated A–F contracts and delivery guards remain in force.

## Real-notice benchmark

Source: the [Kansas City Daily Record, December 29, 2017, public-notice PDF](https://thedailyrecord.com/wp-content/blogs.dir/1/files/2017/12/122917KC-pn.pdf), printed pages 7–8. PDF SHA-256: `849c2602bd6488de30cfed56844290048173822212bea1b9374aff7017754b42`.

The corpus contains the first 20 complete trustee-sale notices in newspaper column order, representing four trustee firms. Column reading order was reconstructed from PDF word positions; soft hyphenation was joined and unrelated page furniture removed. Dates, places, deed references, grantor clauses and other facts were transcribed from the notices. Legal-description spans were selected from the source separately from parser output. The benchmark script reads those annotations; it never generates its own expected answers from the implementation.

| Measure | Previous reader | Updated reader |
| --- | ---: | ---: |
| Correct fields, including known absences | 111 / 260 | 260 / 260 |
| Correct stated facts | 6 / 155 | 155 / 155 |
| Correctly absent fields | 105 / 105 | 105 / 105 |
| Sale dates | 0 / 20 | 20 / 20 |
| Exact sale times | 0 / 20 | 20 / 20 |
| Original deed references | 6 / 20 | 20 / 20 |
| Extracted facts failing exact-evidence validation | — | 0 |

Each of 13 fields was checked on all 20 notices. Two notices stated a property street address, six stated a trustee phone, six explicitly stated first publication and one stated a case number. None stated an original loan amount or plaintiff; those 40 correct nulls do not establish extraction recall for those fields.

This is a historical, layout-normalized development corpus, **not a blind holdout, an OCR benchmark, or evidence of comprehensive current-notice coverage**. The retained source and annotations are private local release artifacts, not committed homeowner records. No historical notice was imported into production or used for outreach. Current notices supplied by Estates should be a separate acceptance corpus.

Private artifacts: `~/.config/tolley-foreclosure/release-prose-20261203/`. Reproduce the benchmark:

```bash
NOTICE_CORPUS=/home/jelly/.config/tolley-foreclosure/release-prose-20261203/prose-corpus.json node --import tsx tests/foreclosure-prose-benchmark.ts
node --import tsx --test tests/foreclosure-prose.test.ts tests/foreclosure.test.ts tests/foreclosure-automation.test.ts tests/property-evidence.test.ts
```

## Validation and remaining inputs

All 25 unit/regression tests passed. The 45-check pipeline regression passed from the newly created, empty loopback database `tolley_foreclosure_test_prose_20261203`; the 30-check automation regression passed from a separate newly created, empty `tolley_foreclosure_test_automation_prose_20261203`, both on port 55472. This covers exact approvals, STOP, missing/stale registry evidence, concurrent and uncertain SMS outcomes, protected legacy recipients, registry upload completeness, call-bridge rechecks and scheduler replay. Providers are mocked; real outreach is zero. The final revision reran both integration suites sequentially on the new empty `tolley_foreclosure_test_automation_prose_final` database: 75 checks passed. The initial dependency install deliberately skipped lifecycle scripts, so Prisma generation was run before the successful tests.

The final production build passed with 620 generated pages, including TypeScript, route coverage and link checks. Targeted ESLint, the existing SMS terms regression and `git diff --check` passed. Existing Edge Runtime and unrelated `generate-ffmpeg` warnings remain. No special font-fetch adapter or TLS override was needed for this build.

The automatic free source remains SouthLaw's **sale report**, with source dates and limitations visible. It does not supply full statutory notice text, owners, legal descriptions or deed references. This parser change does not turn that report into a full notice collector. MPA's [terms](https://www.mopublicnotices.com/Terms-of-Use.aspx) prohibit automated collection and commercial database incorporation. A permitted current full-notice source or owner-supplied notice files remains necessary for that part of the request. Johnson County KS land records are not used.

The PropStream and DNC importers are deployed, but actual owner exports still need real-file acceptance. Native e-signature and assessor integrations remain separate work. Existing consent and litigator evidence requirements were preserved. Live SMS and calls remain unset; no real owner is contacted by validation. Generic inbound AI replies in `app/api/sms/webhook/route.ts` create W/D drafts; its only `sendSms` invocation is the fixed opt-in confirmation. Automatic sequences remain blocked for identified protected pipeline prospects.
