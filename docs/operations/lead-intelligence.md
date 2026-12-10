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


## December 9 inbound investor repair (v1.99.2)

Broker parsing removes Gmail bold markers and duplicated angle-bracket phone links before reading fields. Wrapped comments are retained; later conversation messages quoting a referral are not reimported. Source-message retry keys stay stable. Previously imported malformed inquiries require the audited repair below; ordinary changed retry bodies still return 409.

The mailbox recipient list includes the configured owner's recent inbound inquiries even when campaign delivery is disabled. Verified mailbox events require a Message-ID and timestamp, use an exact unique email within that workspace, respect research suppression, and deduplicate under the same lead lock used by enrichment and review. Replies preserve source text, create a response task and increment the pre-call brief version without queuing another vendor lookup. Quoted agent questions are excluded from criteria. Later research or review preserves newer statements. Investor is a buyer subtype, so transaction roles remain compatible with existing buyer/seller tooling. Budget, financing and numerical returns remain unqualified until owner review; call dates resolve relative to the message's Central date, never the scan date.

`GET /api/svc/buyer-profiles` requires the existing `leads:read` scope. `ops/housing/sync-buyer-profiles.py` adds private qualification drafts to `~/mls-grid/buyers/criteria.json` before the local matcher runs. Drafts are inactive, contain no invented price or state filters, and do not replace owner-edited profiles. Confirm budget and geographic boundaries before activating one. Rental demand, vacancy, appreciation, insurance, maintenance and returns are not established by an MLS search.

Skip Sherpa caches an HTTP 404 only when its documented result envelope explicitly reports no match. Generic 404s and other provider failures remain errors; reservations and no-retry safeguards remain intact. Worker briefs now distinguish a stable verification error code from a completed no-match. Historical failures did not store a detailed error, so do not claim their precise cause solely from the old generic message. Social/employer search remains unconnected; never attach an employer from a conflicting identity record.

For a source-backed repair, prepare a mode-600 JSON file containing `{repair:{leadId,input,evidence,provenance},reply?}` using the original source-message key and first-party source times. Run `node --import tsx ops/housing/repair-inbound.ts --input=/private/file.json` to inspect the intended fields, then add `--apply`. The repair requires exact existing name/email, a single completed original inquiry, no conflicting stored phone and no suppression. It preserves the previous input and evidence provenance in an audit activity, keeps brief history, and is idempotent. This operation sends nothing, does not confirm vendor identity and does not spend a lookup. Never commit private fixtures. `ops/housing/accept-inbound.py --input /private/file.json --investor` reads the live service to check repaired anchors, source time, classification, conflict, reply and call questions.

Validation: parser/worker/vendor/matcher tests, investor policy tests, existing service and owner-control integration suites, and `tests/inbound-replies-integration.ts` on the isolated seller database. The latter covers source correction/replay, simultaneous duplicate replies, no campaign enrollment, strict workspace isolation, suppression and no research requeue. All lookup tests use mocks; no outreach occurs.

## December 10 — email-driven investment market research

`ops/housing/investor/README.md` documents the private investor study worker and
source vintages. Eligible saved replies now start exploratory MLS research without
inventing a purchase budget. This is separate from the older buyer matcher's
qualification draft. Review current Census housing evidence, county employment,
FHFA history, available lease references and editable underwriting at
`/leads/investor-research`. No report is sent to the client. Unsupported rent and
condition assumptions remain visible; a short list is not a purchase recommendation.

### Lead record integration

Release 1.100.1 mounts the same current inquiry brief and investment study directly
on `/leads/[id]`, below the contact card. The standalone study remains available as
a full-width view. The embedded research keeps the owner/MFA gate, subscriber scope,
suppression and live listing freshness checks. Leads without a linked property use
the contact name as the heading and do not offer the listing-only research action.
The browser regression opens the actual lead-detail route, checks its study anchor
and calculator, and verifies cross-subscriber denial and stale/withdrawn results.

### Saved study visibility during the December 10 MLS hold

Release 1.100.2 separates a private saved study from current listing availability.
The owner requested that the existing research remain readable. The private read
path preserves dated area evidence and historical property analysis when the
30-minute freshness window expires, and labels the report as a saved snapshot.
Records known to be removed, withdrawn or changed in the retained public cache
remain excluded. Public property pages retain their existing freshness gate.
A stale/unavailable empty worker result cannot overwrite a populated saved study.

Home titles open an in-page private research dialog; secondary public links open
separately and are omitted from stale snapshots. Area topics are real selectable
tabs and column headers sort. Calculator assumptions/rents are kept in this browser
tab's session storage, scoped to lead and criteria hash; no source correspondence
or contact details are stored there. Invalid saved values are ignored.

The API suspension/pause recorded in `~/mls-grid/OPERATIONS.md` takes precedence
over earlier timer activation notes. This release does not restart imports or
workers, clear the pause file, or access MLS Grid. Recovery requires the separate
explicit approval and paced-import procedure in that incident handoff.
