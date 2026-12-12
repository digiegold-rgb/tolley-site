# Verification connected to the daily Heartland directory

## Source and scope

`MlsDirectoryMember` and `MlsDirectorySync` in the existing application database now supply verification evidence directly. No CSV, additional credential, MLS network consumer, worker restart or new refresh schedule is required. The existing owner directory and its controlled publisher remain the source of truth. Private contacts never enter public listing APIs, AI discovery documents or anonymous roster queries.

Read-only production inspection on December 12 found a fresh complete checkpoint, 13,181 members, 13,180 emails and 10,875 license fields. A ten-record in-memory matching check returned nine directory matches and one manual exception. This checked the database connection and directory matching only; it did not send email, verify a state license, or approve an account. Do not treat these dated counts as ongoing inventory guarantees.

This release brings the previously local verification/workspace code onto current main in an isolated checkout. It does not replace legacy paid entitlements, cancel subscriptions, or unlock owner-only MLS tools. Account verification records and private workspace/MCP capabilities are independent of that unfinished legacy access migration. Existing public-property OAuth remains separate from the private-workspace API-key connector.

## Verification flow

- Signup accepts optional Heartland legal name, known agent email, state and license number. Existing users use `/leads/account`, linked from the T-Agent sidebar.
- The selected license must match exactly one private directory member. Name, email, active status and license match are required. Repeated email addresses and obvious role/shared-mailbox names require manual review. Missing licenses, ambiguous records and incomplete records also require review.
- The directory publishes MemberStateLicense without a separate state field. Do not infer state from the number or brokerage. The applicant's state is checked independently by the state adapter. Missouri uses the existing bounded-time MOPro lookup; Kansas remains manual.
- A single-use, expiring, hashed token is sent only to the matched directory address. It is bound to the signed-in user, application revision, directory member and identity fingerprint. GET and email scanners cannot approve; confirmation requires a same-origin authenticated POST. Owner rejection or revocation cannot be bypassed by resubmitting.
- Final approval requires the current directory identity plus email possession and a matching active state license. Publisher and verifier coordinate through the existing directory advisory lock; the final transaction rechecks the source and prevents concurrent double use. License and directory-member claims prevent approval of another account for the same identity.
- Automatic eligibility is checked against the current member and source checkpoint. A member removal, changed identity/email/brokerage, failed refresh, more than 36 hours without a successful checkpoint, or owner MLS Stop blocks access. State-check evidence expires after 30 days. An unchanged daily refresh does not invalidate a valid approval.
- A configured directory failure never falls back to an older CSV. CSV snapshots are retained for environments with no directory publication; changing a CSV does not invalidate directory-backed proofs.

The owner review page is `/hq/tagent-reviews`, linked from `/leads/admin/agents` and the existing HQ license panel. It shows connected-source counts/freshness/permission, pending exceptions and the approval method. Only the owner can inspect the source status or approve/revoke applications. The public workspace cannot search or export directory contacts.

## Database changes

Apply exactly these additive migrations, in order:

1. `20261212120000_tagent_private_workspace`
2. `20261212140000_tagent_roster_verification`
3. `20261212150000_tagent_directory_verification`

The first two existed only in the earlier local draft. The third adds the source/fingerprint binding and directory-member claim. No existing contact tables are altered or populated from the test fixtures. Apply each migration once and record it in Prisma history; inspect before retrying after a partial operational failure. Keep the new tables if rolling back application code to preserve private saved work and audit records.

`EMAIL_SERVER_*` and `EMAIL_FROM` use the existing transactional mail setup. `TAGENT_PUBLIC_ORIGIN` defaults to `https://www.tolley.io` and must be HTTPS. Email delivery and state failures leave pending applications available in HQ; tokens are never returned by public APIs or stored unhashed.

## Validation

Use only `postgresql://postgres@127.0.0.1:55449/tagent_connect_test`. The base current-main schema was pushed to a new disposable database, then all three actual migration files applied in order.

- `tests/tagent-directory-verification.mjs`: direct published-directory matching, mailbox proof, changing/removed members, normal refresh continuity, owner Stop, stale/error states, duplicates, claims and denial of CSV fallback.
- `tests/tagent-auto-verification.mjs`: CSV/manual fallback, single-use hashed challenges, simultaneous confirmation, expiry, state mismatch/outage, SMTP failure, owner rejection and resubmission denial.
- `tests/tagent-private-workspace.mjs`: account isolation, folder ownership, private file/MCP access, credential revocation and request bounds.
- `tests/tagent-directory-browser.mjs`: built app at localhost:3091, real signup/sign-in, loopback SMTP at 25491, GET-link non-consumption, signed-in confirmation, Kansas manual review, owner MFA, unauthorized access denial and desktop/mobile layout. State/provider network calls are not made by this test.
- `scripts/tagent-directory-audit.ts`: read-only production aggregate health and a small in-memory directory match sample. Never prints contact rows, calls MLS Grid, sends email or grants approval.

December 12 release validation: the isolated database suites, offline MLS safeguards, route coverage, link checks, theme checks and lint passed. Browser signup/sign-in, loopback email, confirmation, Kansas manual review, owner MFA and desktop/mobile isolation passed against the development server. The optimized local build and production-server acceptance are tracked separately; a development test is not proof of deployment.

The three migrations were applied to production at 07:27–07:30 UTC on December 12 and recorded in Prisma history. Each SQL file ran in a bounded transaction. The pooled connection retained the first migration metadata advisory lock; subsequent metadata recording used the direct endpoint, and the original pooled lock was released and confirmed absent. Use a direct connection for future Prisma migration operations. No customer records were changed and no real account was approved during validation.

The post-migration read-only audit confirmed the original fresh 13,181-member directory, the new verification/challenge tables, and unchanged aggregate matching results. No CSV import, provider request, production email or worker restart was performed.
