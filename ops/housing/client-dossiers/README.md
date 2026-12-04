# Requested client property dossiers

Owner workspace: `/hq/client-dossiers`. Linked from HQ Housing and individual acquisition inquiries. This is an analysis for a client who requested it and supplied or authorized the inputs. It does not discover a social account's home, infer someone's finances, or score a stranger's likelihood of selling. No financial output feeds prospect ranking. The hourly coordinator sees only aggregate active/review/stale counts for its configured owner workspace.

## Research and design decisions (December 4, 2026)

The supplied `~/mls-grid/research/client-profile-framework.md` informed the evidence, versioning and appointment workflow. The original reference code and papers are preserved. The application implementation is `lib/client-dossiers/estimate.ts`, version `client-scenarios-1`.

Primary sources independently opened:

- Freddie Mac: https://www.freddiemac.com/pmms — national application-based rate averages, methodology and historical download. A market average cannot establish an individual's actual borrowing rate. The app uses a clearly labeled historical monthly scenario, with an illustrative 0.5 percentage-point spread beyond the observed min/max; this is not a calibrated confidence interval.
- Freddie archive: https://www.freddiemac.com/pmms/docs/PMMS_history.csv — fetched directly, validated and aggregated into `pmms-monthly.json`. The snapshot includes source URL, retrieval time, SHA-256, month, observation count and last reading date. A missing month or monthly snapshot extending beyond the analysis date does not produce a rate. Historical rate snapshots are stored in each analysis result.
- CFPB: https://www.consumerfinance.gov/ask-cfpb/what-is-a-payoff-amount-and-is-it-the-same-as-my-current-balance-en-205/ — principal balance differs from lender payoff, which may include accrued interest and fees. Break-even is labeled an illustrative principal-based scenario, never a payoff quote.

No legal claims, demographic conversion rates, population-based individual scores, price back-cast or automatic valuation from the supplied research are activated. Values and references come from Jared's reviewed source or client-authorized information. Unknown purchase price remains unknown. Selling cost has no default; an explicit assumption and source are required to calculate break-even. Loan assumptions must be re-entered from replacement-loan evidence after a refinance; the system does not guess a new principal from the old purchase.

## Behavior

Required request evidence and a positive permission confirmation precede analysis. Values must be ordered, finite and positive; dates must be valid and no later than the analysis date; analysis dates cannot be future. Zero principal and zero liens are preserved when explicitly entered; empty values never become zero. Current principal stays as of its evidence date. Original-loan/scenario calculations require no subsequent loan changes reported; unresolved changes suppress balance/equity/break-even. Unknown liens suppress equity and break-even. Value evidence older than 30 days is flagged; draft approval requires refreshed analysis/value dates after 30 complete days.

The amortization implementation uses numerically stable exponential functions and supports zero interest and paid-off loans. Scheduled-payment counts are an explicitly stated calendar-month approximation, not a lender schedule. Ranges are rounded for display; exact unrounded arithmetic remains in private version evidence. Input confidence is not empirical model accuracy.

Each save appends a version with input hash, estimator version, inputs, result, assumptions, missing facts and draft. A per-dossier lock and expected-version check prevent lost edits. Request IDs deduplicate network retries. Editing clears approval. Approval is for the current draft's manual use; there is no send endpoint. Outcomes are append-only events. Withdrawal closes further analysis/approval; a new request needs a new dossier. Sales recorded here are relationship outcomes, not collected revenue. Existing campaign attribution and acquisition counts are not overwritten.

Owner login, MFA, non-impersonation, same-origin writes and per-user ownership are required. All tables have owner/version deletion cascades. No fixture/client data is seeded in production. Lists are limited to the newest 75 dossiers; history to the newest 100 versions/events. Full records remain in the database backup. Do not claim these limits are counts of all clients or transactions.

## Release and recovery

Apply only `20261204030000_client_dossiers` after a verified encrypted production backup, recording its checksum in Prisma migration history. Do not apply unrelated historic migrations. Deploy the application and verify anonymous API/page denial. Test the authenticated workflow only against the disposable acquisition_browser database at localhost:55474; never create fictional production clients. Retain additive tables and analysis history if rolling back application code.

Validation: `tests/client-dossier.test.ts`, `tests/client-dossier-integration.ts`, `tests/client-dossier-browser.mjs`, TypeScript, Prisma schema validation, targeted ESLint, route inventory/link checks and optimized build. The integration suite checks ownership, replay, concurrent edits, immutable history, approval reset and withdrawal. The browser suite uses real disposable credentials and MFA.

## Remaining source work

This release does not automatically retrieve closed comps, AVMs, client payoff statements, recorder history, property permits or external contact data. Reviewed value facts and client-authorized loan inputs must be supplied. Refresh the historical PMMS artifact with the script below, review its diff and deploy; no unsupervised repository publishing is installed. New unsupported months fail visibly rather than reuse a different month's rate.

`python3 ops/housing/client-dossiers/refresh-pmms.py` downloads and validates the official archive, then replaces only the versioned public rate artifact. Existing dossier versions retain the exact source snapshot used for their analysis.
