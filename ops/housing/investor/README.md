# Inbound investment research

December 10 incident: MLS imports and the investor timer are held. Follow the
current `~/mls-grid/OPERATIONS.md` recovery instructions before any worker execution.
The saved-study display fix does not authorize resuming imports or clearing the hold.

Private pipeline: existing mailbox scanner → versioned brief/source statements →
`GET /api/svc/buyer-profiles` research mandate → this worker →
`POST /api/svc/investor-research` → owner/MFA `/leads/investor-research`.
No sending, dialing, paid person verification or listing-corpus training.

The worker polls every 15 minutes after the existing five-minute reply scanner.
It reads the authorized local MLS SQLite replica; it never changes matcher criteria.
No budget is needed for an exploratory study. Explicit purchase-price ranges and
recognized ZIP/city requests narrow it. Exclusions, changed instructions and
unrecognized boundary language hold research for review. Original statements stay
visible. This is conservative rule-based extraction, not general natural-language
understanding; unusual instructions require review. Financing and return targets
remain owner-adjustable scenarios until qualified. The qualifying scope is KC
single-family long-term rental investing; other strategies are not silently treated
as this one.

## Evidence and calculations

* Census public ACS summary files: 2020–24 rental stock, vacancy, detached rental
  share and gross rent context; 2015–19 county household baseline. Retain published
  margins of error, missing-value sentinels and geography. Small/imprecise vacancy
  estimates do not contribute a positive selection signal. No protected-class fields.
* FHFA annual ZIP5 developmental all-transactions history. Includes appraisal data;
  nominal, not seasonally adjusted, never a forecast or part of investment returns.
* BLS public QCEW CSV area files, 2026 Q2. All ownership / all industries, June covered
  workplace employment and year-over-year change. County jobs do not establish
  neighborhood tenant demand. Source vintage is pinned and visible; review new ACS
  and QCEW releases before changing their source paths. FHFA latest year is parsed.
* Daily derived area cache; monthly raw aggregate-source cache with URL, retrieval
  timestamp and hash. Partial failures are visible. Public-file downloads are bounded.
* Active, display-permitted SFH listings in 14 KC metro counties. Exclude prices
  below $10,000 (auction/unusual-price review), then client-supplied hard filters.
  Three current price bands, six properties each, at most two per ZIP per band.
  When both states are available, at most four per state in each band preserves
  a Missouri/Kansas comparison.
  Selection prioritizes supported rent coverage, housing/economic signals, then
  modeled cash flow. Without supported rent it samples near the band's median,
  rather than rewarding the cheapest property. No projected appreciation is scored.
* Nearby lease asks: same bedrooms, same ZIP or within five miles; size within 30%
  when known. Exclude explicitly furnished listings. Estimation requires three
  size-matched, explicitly unfurnished monthly long-term leases. Otherwise show
  reference asks and break-even rent, with no cap-rate/cash-flow claim. The owner can
  enter a hypothetical rent in the calculator. No MLS coverage = no claim of no demand.
* MLS facts come exclusively from the controlled local replica. The December 10
  incident removed direct shortlisted-sale/lease requests: those requests bypassed
  rate limiting despite having a bounded listing count. Cost/size/lease fields are
  retained by the replica as records are refreshed. Until then, unavailable fields
  use the existing labeled estimates; the old detail cache is not reused.
  Heartland HMS_TaxTotalAmount maps to listing-reported annual tax when standard
  TaxAnnualAmount is absent. Never call these assessed/current-owner verified taxes. Recent construction
  (current/prior year) or reported tax below 0.5% of ask uses the labeled tax-rate
  fallback and flags post-sale/completion reassessment; preserve reported tax in
  the explanation, not as a supported ongoing expense.
* Operating model: collected rent after vacancy; management against collected rent;
  maintenance and capital reserves against scheduled rent. NOI excludes debt and
  capital reserves; cash flow includes both. Cash required includes down payment,
  closing costs and entered repairs. Unknown HOA uses $0 only as a labeled scenario.
  Insurance is an assumption, not a quote. Inspection, licensing, rental restrictions,
  future reassessment, rent and financing still require verification.
* Stress: low qualifying rent (or 10% below entered rent), vacancy +4 points,
  insurance +25%, maintenance +3 points, interest +1 point. No double-counted reserves.

## Controls and operation

Strict bounded schemas, owner scope, lead suppression, current brief ID and criteria
hash, future/out-of-order rejection, idempotent report IDs. Reads revalidate the
current mandate and fresh public MLS cache; changed/withdrawn listings disappear.
At 30 minutes without a complete snapshot, the owner can still read the dated
private study with an unverified-availability notice. Known removals or changed
records in the retained cache stay excluded. Area evidence is retained with its
source periods. Public listing pages still require a fresh feed. Empty failed
publications preserve the last populated study. Source
periods differ from refresh timestamps. No public or unauthenticated report endpoint.

Install the unit/timer from this directory in `~/.config/systemd/user/` and copy
these Python files to the runtime directory named in the service. Use the existing
estates read token and put the existing grid research-write token under
`INVESTOR_RESEARCH_TOKEN` in protected `investor.env` (0600). This service must not
receive the MLS credential; the unit explicitly unsets it. Dependencies: requests,
openpyxl. `~/mls-grid/state/API-PAUSED.json` blocks execution before network calls.

`prepare-local.ts LEAD_ID /private/profiles.json` reads an existing lead for a dry
run; supply the protected production environment using Node `--env-file`.
`worker.py --profiles-file /private/profiles.json --no-publish` writes a private local
report only. Normal execution discovers current eligible profiles and publishes to
T-Agent. Do not commit local profiles, reports, raw data or credentials. Reports and
receipts live under `~/mls-grid/investor` with private permissions.

Checks: `python3 tests/investor-no-grid.py`, `python3 tests/investor-research.py`, `tsx tests/investor-mandate.ts`, isolated
DB `tests/investor-research-integration.ts`, owner/MFA browser test, production build.
