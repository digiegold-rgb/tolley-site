# Seller inquiry research and campaign delivery

Owner workspace: `/leads/seller-engine`. Seller offer: `/housing/sell`. This release prepares seller email campaigns and automates inbound research. It does not claim that research records are conversations or clients.

## Data and controls

Website housing inquiries enter a durable research queue in their save transaction when `LEAD_INTELLIGENCE_ENABLED=1`. The existing `LEADS_DESK_SUBSCRIBER_ID` must name an active owner workspace. The queue uses the coordinator's `inquiry:<subscriber>:<inquiry>` task key and preserves a previously adopted client link. Owner intake and broker forwards use the same normalized, tenant-scoped service intake. Invalid phone numbers do not block a valid email anchor. Inbound evidence is required; existing cold FSBO/contact-vault rows are not automatically enriched.

Service keys are hashed, scoped, revocable and expire after at most 90 days. Owner/MFA and same-origin checks protect key, review and campaign operations. Authenticated service requests log key, method, path, scope and authorization decision without request bodies or tokens. Agent keys cannot approve campaigns, confirm identity or send messages. The connection UI displays a new key once.

The Spark researcher claims one five-minute job lease per run, at most three attempts before owner recovery. It uses the shared Skip Sherpa ledger at `~/.local/share/skip-sherpa/ledger.sqlite3`: 200 attempted paid requests per conservative rolling 31 days, at most 150 automatic and five automatic per 24 hours. Fifty are reserved for manual work. Provider failures reserve a hit; cached successes and no-matches avoid repeated billing. Provider remaining-credit headers lower the allowance and never automatically replenish it. Four external research attempts from the handoff are reserved. The local allowance is not proof of the vendor account balance. No additional vendor subscription is introduced.

Vendor identity is always unconfirmed. Conflicting names and multiple matching candidates remain explicit unknowns. Only allowlisted evidence enters the brief, with source and observed time; owner review records its reason and selected facts. Research removal deletes briefs, redacts queued input and prevents enrichment of the same normalized anchors while retaining original business records. Interrupted jobs can be retried from the owner workspace without bypassing the shared vendor cache/budget.

## Email campaigns

Campaign content is versioned and hashed. Editing invalidates approval. The owner reviews the actual saved version, audience and eligibility before enrollment. Enrollment requires a linked seller inquiry, confirmed email permission, an allowed city, current approval and no stop event. Existing generic follow-ups are suppressed on enrollment. SMS steps cannot enroll: a separate verified SMS permission/integration is not part of this release.

`SELLER_CAMPAIGNS_ENABLED=1` is an additional release activation gate. Keep it **off** until the owner reviews the first real audience and messages. `/api/cron/housing-acquisition` checks every 15 minutes. Its `seller` result is separate from the existing `acquisition` result. Delivery is weekdays 9 am–5 pm America/Chicago; maximum five first contacts and fifteen total attempts per rolling 24 hours. Follow-ups wait at least three and then five days after the previous successful send (day 0/3/8). A stale mailbox scan (>10 minutes), owner pause, consent withdrawal, changed campaign or handled inquiry prevents sending.

An attempt is committed before the SMTP call. Timeout, provider uncertainty or interrupted sending becomes `review`, never an automatic resend. Daily caps count uncertain attempts. Reconcile the monitored mailbox before any manual recovery. No delivery-retry button is provided in this release.

The read-only mailbox adapter fetches bounded plain-text content from known senders and deduplicates by Message-ID. Replies, bounces and opt-outs stop pending follow-ups. Reply content and an immediate response task appear in T-Agent; the existing notification outbox queues a private owner alert without the message body. Existing HQ outcomes and linked Today conversations/appointments stop automation. Counts show actual sent messages, reply events, owner-recorded conversations and appointments; no speculative revenue is reported.

## Workers

- `grid-research.timer`: every fifteen minutes; publishes twenty local candidates from the existing private daily report, rechecking each against the current read-only replica. A missing/nonviewable record loses its address/price and becomes unknown, never expired. Freshness and existing broker representation are displayed. No owner lookup or outreach is performed.
- `lead-intelligence.timer`: every two minutes; research credential only, no messaging credential.
- `broker-intake.timer`: hourly at :07; read-only IMAP on the existing mailbox, exact Marta sender and recognized referral markers, tolerates `Eamil`, preserves Central inquiry times, never opens tracking links. Seven-day bounded lookback; API idempotency prevents duplicate imports.
- `kc-acquisition-mailbox.timer`: existing five-minute reply/bounce scanner; deploy the revised adapter only after its compatible endpoint is live.
- Replace the older `skip-sherpa-verify.timer` automatic cold-draft verifier with the inbound researcher. Manual Skip Sherpa tools retain the same shared ledger.

Runtime files live under `~/tolley-lead-intelligence`; protected keys under `~/.config/tolley-lead-intelligence`, mode 0700/0600. Logs contain statuses and counts, not lead bodies or keys. `lead-mcp.py` provides local agent lookup, idempotent inbound intake and brief tools; the protected Estates key is read from disk, never embedded in MCP configuration. Review worker/key expiry and stopped-job counts regularly.

## Release validation

Completed locally on the disposable PostgreSQL instance `127.0.0.1:55476/tolley_seller_acquisition`:

- 25 policy/discovery/proceeds tests; 16 synthetic Skip Sherpa tests; two worker, three broker parser, two mailbox tests and one MLS bridge test.
- Service integration: concurrent idempotent intake, strict anchors, exclusive queue claims, scoped access/revocation, website enqueue, evidence replay and forbidden vendor confirmation.
- Owner controls: tenant isolation, phone fallback, human review, interrupted-job recovery and removal/suppression.
- Delivery integration: confirmed permission, tenant isolation, version invalidation, parallel claims, cadence, daily caps without follow-up starvation, stale mailbox, reply deduplication and uncertain-transport hold. All sends use a fake transport.
- Full optimized production build (628 generated pages), TypeScript, targeted ESLint and diff checks.
- Browser: real credentials/MFA, anonymous/origin denial, campaign edit invalidation, mobile layout, manual intake and public-form retry preserving the request ID. Screenshots inspected.
- All three exact additive migrations applied to the prior main schema; Prisma schema diff reports no differences.

Release order: encrypted production backup; apply only the three named migrations using `ops/housing/apply-intelligence-migrations.ts`; configure inquiry flag and retain campaign delivery off; deploy the reviewed branch; issue scoped runtime keys; install workers; verify API scope denial, queue claim, public offer and two timer cycles. Never run unrelated historical migrations. Rollback: disable the new timers/feature flags and restore the prior application; retain additive tables and the shared budget ledger.

## Deliberate limits and remaining work

The MLS Grid candidate bridge supplies context and current presence/status, but current representation still requires owner review before considering outreach. Remine's existing private research/weekday tasks remain separate and are not permission to contact an owner. Existing client dossiers support owner-reviewed values, comparables references and proceeds assumptions; automatic closed-comparable selection cannot establish supported sale values from this replica because it contains list prices, not verified closing prices. Social/employer search providers and automatic SMS are not connected. Service request auditing records access decisions, not full response outcomes. Research suppression does not delete original inquiries, contracts, receipts or backups.

No claim of live delivery or client acquisition should be made without production receipts and recorded outcomes. A release receipt should record the deployed commit, migration checksums, worker health, feature flags and actual funnel baseline.
