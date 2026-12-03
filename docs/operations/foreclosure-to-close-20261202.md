# Foreclosure-to-close implementation and activation

Current automation scope: [December 2 automation release](foreclosure-automation-20261202.md). The initial-release status below is retained as historical evidence.

## December 2 evening recovery and release

The interrupted session was recovered from the local session log. Jared's saved follow-up authorizes the production migration and deployment with `FORECLOSURE_LIVE_SMS` **unset**. It does not authorize owner outreach, paid data, or fake production leads.

- Recreated the current-main schema in a new disposable database, `tolley_foreclosure_test_recovery_20261202`, applied the exact additive migration, and obtained an empty Prisma schema diff. All 12 unit/regression tests and 45 integration checks passed again. The real owner/MFA desktop/mobile browser acceptance also passed against the existing production build. All provider sends were mocked.
- Test database guards now allow named disposable copies on the same loopback host and port. Other applications' test database restrictions are unchanged.
- Completed the previously interrupted share with the dedicated Sheets service account. The actual exporter wrote and read back the ten headers in the `Foreclosure pipeline` tab of spreadsheet `1IthZrXQgOqWP9-RQ4V_AQRKxsC0OI2ElTzezQOuZJ0Y`. Acceptance used an empty isolated database; nonempty live export acceptance remains pending. No fixture leads were written to the live Sheet. Header formatting was verified through native API metadata; a Google-rendered visual check was unavailable.
- Set `FORECLOSURE_SHEET_ID`, `FORECLOSURE_GOOGLE_SERVICE_ACCOUNT_JSON`, and a new sensitive `GROK_BOT_PLUGIN_TOKEN` in Vercel production. The Grok token was generated in memory and stored only in Vercel. No value was printed or sent. `FORECLOSURE_LIVE_SMS` remains absent.
- Captured an 831,741,487-byte PostgreSQL custom backup and validated its archive listing before applying the migration. Private backup and migration evidence are under `/home/jelly/.config/tolley-foreclosure/release-20261202/` on Spark.
- Applied only `20261202090000_foreclosure_pipeline` in a single production transaction, with lock/statement timeouts, and recorded its SHA-256 checksum `b52e15d149c3a6c142ef0e1a56908765ccaf1ffe114c4d232ffc677adacd655e` in migration history. All 15 target tables were verified. No application leads or contacts were inserted.
- Confirmed the production Git deployment was based on `a8907851`: its SMS webhook saves AI replies as drafts. Its sole `sendSms` call is the fixed opt-in confirmation.
- Direct ESLint of the pre-existing integration fixture reports nine `no-explicit-any` violations; these existed before recovery. The modified browser isolation helper passes ESLint, and `git diff --check` passes. This does not supersede the earlier targeted application lint results.

Deployment verification will be recorded below after release. The county collector, 10–20 real-notice parsing benchmark, PropStream file importer, registry-file importer, and approved outbound call bridge remain unfinished. The existing manual evidence forms do not constitute those integrations.

## Original implementation record

This branch adds the owner workspace at `/hq/foreclosure`, linked from HQ Business. It is a **reviewable implementation, not an activated acquisition campaign**. Live SMS defaults off. No source subscription, vendor account, real notice import, customer contact, production database write, or deployment was performed during development.

## Implemented behavior

- Full-notice text intake with source URL, state/county validation, conservative field extraction, exact evidence, unknown values, preserved original text and publication revisions. Repeated source/sale imports are idempotent. Human verification remains required.
- One opportunity links notices/scanner signals, the existing `Lead` CRM, optional legacy seller `GrowthLead`, `Deal`, appointments, contracts, tasks, approvals, receipts and an append-only application event trail. Existing lead tables are retained.
- A verified parcel and matching normalized full address can reconcile a second unpromoted source into the original opportunity. A source that already has CRM or contact records requires manual reconciliation; it is never silently merged.
- Legacy seller import moves unsent drafts into the new queue as drafts and retires their old queue entries. Importing an old approval does not preserve its approval.
- Per-phone evidence stores federal/state/litigator results, provider proof, scrub time, registry date, and documented channel consent. Unknown, flagged, future-dated, stale, opted-out, or unconsented numbers fail closed. The brief's 31-day freshness policy is implemented as an application rule; this is not a determination of applicable law.
- Exact-message approvals bind channel, recipient, subject and body. Editing clears approval. Approval and delivery each check current suppression and eligibility. Concurrent delivery claims produce at most one provider call. A provider timeout becomes `delivery_unknown`; automatic retries are forbidden.
- SMS sequence enrollment/processing, generic `sendSms`, legacy listing queue approvals/exports, direct listing email transport and the W/D click-to-call bridge cannot bypass the pipeline controls for identified protected contacts. Fixed compliance keyword replies remain separate.
- An executed contract reference creates a linked Deal and proposed checklist. Owner-confirmed tasks appear in the existing CRM. Daily maintenance records owner deadline reminders, marks past sale notices and refreshes urgency scores; it sends no client reminders.
- Collected receipts are unique by reference. Re-recording a receipt cannot double-count it. Won closes require an executed deal plus collected revenue or an explicit no-revenue reason; lost closes require a reason.
- CSV and optional Google Sheets mirror use stable opportunity IDs, sale ordering and no phone numbers. CSV escapes spreadsheet formulas. Sheets writes literal cell values atomically into the dedicated `Foreclosure pipeline` tab. Sheet decisions are never imported into the database.
- Grok plug-ins A–F accept validated, authenticated, idempotent proposals. They cannot approve, send or spend. Publisher recipient selection uses stored permissions and excludes unsubscribes; reported funnel counts come from the database rather than the model.

## Boundaries still requiring work or owner decisions

The entire developer brief is **not** complete merely because the local flow passes.

1. **Automated notice sourcing:** no daily county collector is enabled or claimed complete. Current intake accepts full notice text and source references. Pick and validate the Jackson source, its permitted fetch method or licensed feed, then implement/test its source-specific adapter. Clay/Platte and Johnson/Wyandotte collectors follow. No production notice has been imported, and the parser has not passed the brief's 10–20 real-notice benchmark. Source research on December 2 found Missouri Lawyers Media search accessible but advertising subscription access to full records; Johnson County's official page links to its JIMS system. The MPA site was not accessible through the research tool. These observations are not source permissions.
2. **Assessor/recorder enrichment:** the verification form records reviewed evidence. The existing evidence-first property-research desk remains at `/leads/tools/mls`. A new functioning Jackson assessor/recorder scraper has not been implemented. The existing MLS worker's updated-terms block described in `tagent-evidence-20261130.md` has not been cleared.
3. **Skip trace and DNC:** manual evidence/result imports work. No vendor has been selected, purchased, or connected. Approved requests record a count (maximum five), maximum cost, actual cost and receipt; no background job executes them. The legacy dossier plugin now remains manual-only even if vendor keys appear, so configuring a key cannot start unapproved spending. A selected vendor's real API, account access and sandbox need integration and acceptance testing.
4. **Contracts:** external signed-document references and proposed TC extraction work. Native e-signature sending/signing, brokerage form selection and document ingestion/OCR still require the chosen platform. The app does not manufacture an executed signature.
5. **Email, mail and social delivery:** these channels remain owner-reviewed drafts with manual delivery evidence. No automatic newsletter, social publishing, mail fulfillment or email sender was added. Recipient permissions are checked again when recording delivery. Configure an approved delivery service, unsubscribe/footer rules and account scopes before integrating live dispatch.
6. **Google Sheets:** the mirror implementation exists but has not been tested against a live configured Google account. The dedicated tab is fully managed by the exporter; do not put manually maintained data there.
7. **Retention/access policy:** owner/MFA access is enforced. A separate retention schedule for source text, vendor proofs and contract extraction payloads is still an owner decision; no historical evidence is automatically deleted.
8. **Production:** apply the additive migration, deploy reviewed code, configure needed environment names, and verify owner access before any live acceptance. `FORECLOSURE_LIVE_SMS` must remain unset until explicitly authorized. No outreach permission is implied by deployment or sequence enrollment.

## Interfaces

Owner endpoints require the existing owner session/MFA. Mutations also require the same Origin as the request URL.

- `GET /api/hq/foreclosure`: first 200 opportunities, stage counts, collected revenue and upcoming owner tasks.
- `GET /api/hq/foreclosure?id=...`: private detail including source revisions, contact evidence, tasks, receipts and history.
- `POST /api/hq/foreclosure`: a strict command from `lib/foreclosure/commands.ts`, with a new `key` per action. Retry the same key with identical content; conflicting reuse returns 409.
- `POST /api/hq/foreclosure/send`: `{ "touchId": "..." }`. Requires owner access, the live flag and an unchanged approved SMS. Sender retries never create a second send after a delivery claim.
- `GET /api/hq/foreclosure/export`: CSV mirror. `POST` explicitly synchronizes the configured Sheet.
- `GET /api/cron/foreclosure-maintenance`: existing `CRON_SECRET` bearer gate; daily at 13:15 UTC. Owner reminders are saved in history and confirmed tasks remain visible in the workspace.

Grok uses `Authorization: Bearer <GROK_BOT_PLUGIN_TOKEN>`; it never receives the owner session or SYNC_SECRET.

- `GET /api/pipeline/plugins/{A|B|C|D|E|F}?pipelineId=...`: current source/contract context and server-computed eligible channels.
- `POST /api/pipeline/plugins/{point}`: envelope `{ "pipeline_id": "...", "response": { ...contract response... } }`. Each response includes `idempotency_key`.
- A also requires `notice_id`. The brief's `POST /api/pipeline/notices/{id}/extraction` accepts the extraction response directly. Unsupported fields become null, with rejected fields reported. A person confirms the proposed extraction; a new publication invalidates older extraction proposals.
- D additionally requires `inbound_id` referencing an actual saved inbound SMS attached to a phone on the opportunity. Literal STOP wins over an agent's classification.
- E additionally requires `document_ref` linked to a stored contract and `document_text`. Extracted deadlines stay proposed; an unsupported date becomes null. Client-email proposals remain in the audit record for human review.
- F ignores model-provided funnel numbers, computes database counts, and never accepts a caller-supplied recipient list.

Examples and the strict schemas are in `lib/foreclosure/plugins.ts`. `needs_human_review=false` and `requires_approval=false` cannot disable server gates. Invalid/missing bearer tokens and invalid schemas create no proposal records.

## Migration and rollback

`prisma/migrations/20261202090000_foreclosure_pipeline/migration.sql` adds only new tables, indexes and foreign keys. It does not rewrite existing Leads, GrowthLeads, Deals or historical receipts. The migration was tested by creating a disposable database from current `origin/main` (`a8907851`), executing this exact SQL, and checking that the result matches the branch schema with no difference.

Apply only this reviewed migration using the repository's established production migration procedure; do not run unrelated historical migrations or `db push` against production. Apply the migration **before** deploying the new shared send guard, which intentionally fails closed if the policy store is unavailable. Record the migration checksum/history according to the production operator procedure.

Rollback the application and keep the additive tables and evidence. Disable the maintenance cron if rolling back. Do not delete notice/contact/audit history as a rollback shortcut. Do not re-enable the legacy listing sender without an equivalent reviewed permission gate.

Environment names (no secret values belong in Git):

- `GROK_BOT_PLUGIN_TOKEN`: dedicated proposal/read credential.
- `FORECLOSURE_LIVE_SMS`: absent by default; only literal `1` permits owner-triggered delivery attempts.
- `FORECLOSURE_SHEET_ID`, `FORECLOSURE_GOOGLE_SERVICE_ACCOUNT_JSON`: optional dedicated Sheet and service account. Share only the intended sheet with that account.
- Existing owner/MFA auth, `DATABASE_URL`, `CRON_SECRET`, Twilio configuration. Keys alone never approve a message or skip trace.

Google API implementation references: [service-account authentication](https://developers.google.com/identity/protocols/oauth2/service-account), [Sheets batch update](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate). Uses the Google authentication library and literal cell writes.

## Validation

Only disposable localhost databases are allowed by integration/browser tests. All contacts are fictional 555 numbers or `.invalid` emails. No live provider is called by the acceptance tests.

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:55472/tolley_foreclosure_test node --import tsx --test tests/foreclosure.test.ts tests/property-evidence.test.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55472/tolley_foreclosure_test node --import tsx tests/foreclosure-integration.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55472/tolley_foreclosure_test node tests/foreclosure-browser.mjs
```

The browser test uses the real credentials and MFA setup/verification endpoints against a local app on port 3072, with `ADMIN_ALLOWLIST_EMAILS=security-admin@example.invalid` and `GROK_BOT_PLUGIN_TOKEN=fixture-plugin-token` in that **test server only**. It does not sign production cookies or create production users. Test generated images are written to `/tmp/foreclosure-desktop.png` and `/tmp/foreclosure-mobile.png`.

Also run `npm run build`, targeted ESLint, `git diff --check`, route inventory/link checks, and the exact migration comparison. Expected concurrent-delivery testing can produce one Prisma serialization-conflict log before the bounded retry succeeds; the assertion requires exactly one mocked send.

### Recorded verification for this draft

- 12 unit/regression tests passed (6 new pipeline cases and 6 existing property-evidence cases).
- 45 integration checks passed against the disposable PostgreSQL database, including all six proposal contracts, cross-source merging, conflicting phone evidence, current opt-outs, concurrent delivery, uncertain delivery, immutable approvals, unique receipts, deadline deduplication, historical signal links and unrelated international-number compatibility. Exactly one mocked SMS provider call; zero real outreach.
- The final production build passed, generating 604 static pages. Existing unrelated `generate-ffmpeg`/`createRequire` and Edge Runtime warnings remain. The build first stalled on existing Google Font downloads; the successful final run used a temporary, ignored local Next font-fetch adapter invoking bounded curl requests for the **same real Google assets and user agent**. That dependency file was restored afterward; no font substitutes or product-code workaround were committed.
- The production-mode browser rerun passed after the final UI and guard edits: real owner credentials/MFA, anonymous denial, same-origin enforcement, invalid plug-in authorization/schema denial, notice intake, CRM promotion, direct approval denial, live-SMS disabled, phone-free CSV, desktop/mobile layout and no browser exceptions. Browser external-network requests were blocked to prevent analytics/provider calls from test visits.
- Targeted ESLint and `git diff origin/main --check` passed. The existing SMS terms/consent regression passed. The additive migration applied to a clean database initialized from current main and produced no schema difference.
- The shared `/home/jelly/tolley-site` checkout's pre-existing invoice-script modification was preserved. Development and validation used `/home/jelly/tolley-foreclosure` and loopback-only test databases.
