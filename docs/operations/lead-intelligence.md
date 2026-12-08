# Seller acquisition implementation status

Branch: `codex/seller-acquisition`, based on current main `50852156`.

This is an initial, undeployed implementation slice of the approved seller acquisition plan. It is not an operational campaign sender. Do not enable `LEAD_INTELLIGENCE_ENABLED`, issue production service keys, install the worker or apply the migration until release validation is complete.

## Implemented

- Additive `20261208030000_lead_intelligence` migration and matching Prisma models: hashed, revocable, expiring scoped service keys; durable inbound research queue; versioned seller campaign configurations.
- Owner/MFA/same-origin key creation and revocation. The key is returned once and must be saved out-of-band. Agents get lead/brief/enrichment scopes only.
- `GET/POST /api/svc/leads`: tenant-scoped lookup and idempotent intake, inbound evidence, exact supplied-anchor lookup, source and inquiry timestamps, internal immediate follow-up task.
- `POST /api/svc/lead-jobs`: single-job claim, five-minute lease, maximum three attempts. Jobs exhausted after interruption require operator recovery; automatic recovery UI is still pending.
- `POST /api/svc/leads/{id}/enrichment`: use the claimed job ID as `Idempotency-Key`. Evidence cannot assert human confirmation; source/timestamp allowlist and explicit unknowns. Briefs are append-only CRM activities. `GET .../{id}/brief` returns the latest scoped brief.
- Website housing enrollment queues research in the same transaction when explicitly enabled. Other entrypoints, the broker mailbox parser, and the existing manual T-Agent intake still require wiring.
- Inbound-only Spark worker uses the shared Skip Sherpa budget and produces a no-match/conflict brief on provider failure. It currently retains candidate names only, not comprehensive enriched profiles. It has not been installed or live-tested.
- Seller campaign create/approve/pause API. Content changes invalidate approval; optimistic versions prevent stale approvals. No dispatch path consumes these approvals yet.
- `/leads/seller-engine` links existing seller offer, client dossiers and acquisition outcomes, and displays research counts, briefs and campaign previews. Today links to it. Seller page emphasizes the personalized selling plan.

## Validation completed

- Seven policy tests pass: inbound anchors, phone normalization, identity conflicts, strict evidence fields, explicit unknowns, campaign caps/cadence.
- Isolated integration on PostgreSQL `127.0.0.1:55476/tolley_seller_acquisition` passes concurrent intake/replay, content conflict, strict anchor lookup, exclusive queue claims, brief replay, forbidden confirmation, website enqueue, scopes and revocation.
- TypeScript build typecheck and targeted ESLint pass.
- The isolated database was created from the schema; testing the additive SQL migration against the previous schema remains required.
- Full production build, browser checks, source freshness integration, sender transport tests and production rollout have not been completed.

## Remaining before the accepted plan is complete

1. Scoped request audit, key-management UI, human identity decisions, deletion/suppression and queue recovery; prevent incomplete phone anchors from breaking valid email-only inbound research.
2. All intake adapters including real estate HQ and broker-forwarded email. Preserve the existing coordinator's client linkage instead of creating duplicate contact views. Tie the same inquiry, CRM lead/client and brief into one timeline.
3. MLS research opportunity bridge and current representation checks. Never substitute a missing replica record for proof that a listing expired or that a home is available.
4. Shared Skip Sherpa provider-header usage reconciliation and replacement of the older private-draft worker. The older installation is still active; this branch has not changed it.
5. Campaign enrollment, eligibility snapshots, idempotent dispatch ledger, 0/3/8 cadence, daily caps, delivery uncertainty handling, source rechecks and stop events. Email and SMS permissions remain separate. No live send is authorized merely by campaign creation.
6. Direct mailbox/SMS reply ingestion with message content, verified event linkage, reply notifications, appointment requests and source-attributed outcomes. Reuse existing acquisition/mailbox/outbox components; do not depend on the Instantly poller for direct SMTP replies.
7. Full seller-plan generation from supported comparables and owner-reviewed proceeds assumptions, and readable integrated briefs with confirmed evidence and source links.
8. Controlled inbox end-to-end tests, browser checks, production backup, migration verification, release and worker setup. Present the finished campaign audience and messages for owner approval as the final activation step.

## Commands

```sh
node --import /home/jelly/.npm-global/lib/node_modules/tsx/dist/loader.mjs --test tests/lead-intelligence.test.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition node --import /home/jelly/.npm-global/lib/node_modules/tsx/dist/loader.mjs tests/lead-intelligence-integration.ts
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.build.json
```

The test database contains synthetic contacts only. Do not point mutation tests at production. The worktree uses the existing property runtime dependencies through a symlink; do not regenerate that shared Prisma client or run install/build commands that mutate shared dependencies. Provision isolated dependencies before the production build.
