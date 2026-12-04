# KC acquisition operations

This release connects the housing and seller consultation forms to an owner-only acquisition queue, existing lead/customer records and owner notification outbox. Public submissions use the existing request-key transaction; acquisition enrollment and acknowledgment enqueue commit in that same transaction. Historical leads and purchased contacts are not enrolled. Existing seller-seed and foreclosure CSV research imports remain separate; a research contact never supplies email consent.

## Runtime

Apply only `20261204010000_housing_acquisition` after a verified production backup, recording its SHA-256 in Prisma migration history. Three additive tables reference LeadAction; deletion cascades to enrollment and delivery state. Owner controls are at `/hq/housing-acquisition`, with existing owner/MFA enforcement and same-origin writes.

`HOUSING_ACQUISITION_ENABLED=1` enables new form enrollment. `HOUSING_EMAIL_ENABLED=1` permits processing; the owner database pause starts true. The cron runs every 15 minutes, one email per invocation. Acknowledgment links confirm optional subscriptions. Confirmed subscribers get at most two follow-ups, on days 3 and 7, capped at two per rolling week per mailbox. This initial sequence does not repeat indefinitely. Buyers use the fresh public property projection with current availability and brokerage attribution; the private buyer_match draft engine is unchanged. No private MLS contact data enters email.

Follow-ups additionally require `HOUSING_REPLY_SYNC_ENABLED=1`, `HOUSING_MAILING_ADDRESS`, and a successful mailbox scan within ten minutes. Reply-To is the SMTP account monitored by the adapter. The verified brokerage office address on December 3 was 8320 N Oak Trafficway Suite 223, Kansas City, MO 64118, from https://www.unitedrealestatekansascity.com/ouroffice.htm.

The mailbox adapter reads Gmail INBOX without marking messages read. It checks sender headers for recent acquisition recipients and standard delivery-status reports. It posts stop events to `/api/housing/delivery-event` with `HOUSING_DELIVERY_EVENT_SECRET`. A completed scan records health; failure leaves the old heartbeat and blocks follow-up. Mail routed outside INBOX and nonstandard bounce formats are not covered. Unknown send outcomes are marked `review`, with no automatic retry because SMTP does not guarantee idempotency. Do not manually resend until provider delivery is reconciled.

The private `%h/.config/tolley-acquisition/mailbox.env` contains only EMAIL_SERVER_HOST, EMAIL_SERVER_USER, EMAIL_SERVER_PASSWORD and HOUSING_DELIVERY_EVENT_SECRET. Mode 0600. Install `kc-acquisition-mailbox.service` and `.timer` to the user's systemd directory after deploying the endpoint. The service uses no paid provider beyond the existing mail account. A changed deployment secret must also update the worker file.

## Organic distribution

`publish.py` previews deterministic, brokerage-identified buyer/seller posts by default. `--publish` uses the owner-selected Zernio Facebook account and saved LinkedIn personal session. `--channel` limits a run. Tuesday buyer and Thursday seller editions have separate campaign URLs. The timer is not persistent and does not backfill missed editions.

Receipts are in `~/.local/state/tolley-kc-acquisition/receipts.sqlite3`. An exclusive process lock prevents overlap. Accepted, in-flight and unknown attempts block repeats of the same edition/channel. Preflight failures and definitive provider rejection are visible, not counted as delivery. Reconcile unknown outcomes before any retry. The older market-video and Census review gates are untouched. The caption snapshot is supplied for legacy publishers; editing it alone does not modify the currently active reviewed-video worker.

## Measurement and recovery

The owner view groups saved inquiries by campaign for the preceding seven days. Conversations and appointments are independently owner-recorded timestamps, not link clicks, model predictions, or revenue. Existing housing qualification evaluation remains available under Housing intelligence; this release does not automatically optimize campaigns from small samples or infer personal finances.

Pause the owner queue or clear HOUSING_EMAIL_ENABLED to stop sends. Stop only the new `kc-acquisition*` timers to halt new organic posts or mailbox reads. Keep receipt history, additive tables and original leads. Database errors must remain failed submissions, never successful receipts.

Validation: acquisition/discovery/seller unit tests; isolated acquisition PostgreSQL integration; Python offer and dispatch tests; TypeScript, targeted ESLint, route inventory, link audit and production build. The integration test is guarded to the dedicated local port 55474 database and injects a no-send transport.

## Facebook Zernio connection — December 3

Jared selected account `6b12016dc136378e7d109715`. Live account discovery verified active Facebook page **Your KC Homes**, page `230414410149647`, with no reconnection required. This replaces the legacy direct-Graph page destination. `~/.config/tolley-acquisition/social.env` (0600) supplies ZERNIO_API_KEY, KC_ZERNIO_FACEBOOK_ACCOUNT_ID and KC_FACEBOOK_PAGE_ID to the organic publisher service. No account or paid subscription is created by this change.

Before each new edition, the adapter checks account ID, platform, exact page identity, account name and connection state. Provider idempotency uses a stable UUID per edition/account. Only a published Facebook target with a matching account and Facebook URL is counted as delivered. A private `zernio-<edition>-facebook.json` stores the vendor post ID for reconciliation if publication is pending or uncertain; the existing attempt ledger blocks blind retries and route changes after accepted/unknown delivery.

The initial seller post was confirmed published: https://www.facebook.com/230414410149647_122357482754196298 (Zernio post `6b1202142528a8b446b7da09`). The LinkedIn edition was already accepted and was not reposted.

## Hourly coordinator — December 3

`kc-acquisition-coordinator.timer` runs on Spark at :20 each hour, with up to 30 seconds jitter. It calls the fixed authenticated `/api/cron/housing-coordinator` endpoint. The private coordinator.env contains only CRON_SECRET. Install only after applying additive migration `20261204020000_housing_coordinator`, deploying, and setting the verified owner's existing LeadSubscriber ID in HousingAcquisitionControl. The coordinator starts paused. HQ exposes an independent coordinator pause; email and social schedules remain separate.

Each hour has one persisted run key. A failed or interrupted run can resume after its lease; the same inquiry uses T-Agent's existing deterministic task ID, so manual adoption, retries and parallel runs cannot create duplicate tasks/clients. Only acquisition-enrolled requests still marked new, with no stop/outcome, are adopted. A stopped matching email also prevents automatic adoption. The configured workspace must belong to an active subscriber whose email is in the existing admin allowlist; no arbitrary first subscriber is used.

Up to 25 requests are examined per run, prioritizing those not already in T-Agent. The eligible count is capped at 101, with a backlog warning. Up to ten buyer searches use volunteered preferences against the fresh public listing projection; missing preferences and source failures remain explicit. No private MLS contact field is used. Owner CRM tasks are internal, not permission to market. Completed T-Agent tasks are never recreated. The coordinator reads the existing foreclosure research summary; it does not approve or send foreclosure outreach.

Spark's existing loopback model may rank up to five of that run's verified issue IDs. It receives counts and fixed operational issue text, not customer identities or messages. Both worker and server reject invented evidence IDs. AI suggestions cannot create actions, recipients, permissions or model-written claims. Model failure leaves a visible missing-review state while deterministic coordination continues. This is bounded advisory planning, not arbitrary autonomous browsing or impersonation.

HQ shows the last 12 runs, current blockers, listing research, outcome counts and the complete owner/connection checklist. Thirty days of operational runs are retained in PostgreSQL; local latest evidence is `~/.local/state/tolley-kc-acquisition/coordinator-latest.json`. Counts are distinct concepts: research records, inquiries, owner-recorded conversations and appointments. Low sample sizes are flagged; no automatic campaign optimization is claimed.

Publication observations read receipt history; they explicitly do not claim a fresh login check. Expired social sessions are detected by the existing publisher preflight on its scheduled run. The separate private daily buyer engine still requires Jared-approved criteria; web inquiry matching does not silently overwrite that file. LinkedIn promotions, Facebook comments/DMs, lead ads, external property histories, enrichment vendors, automated phone/SMS and calendar booking are not connected. The live checklist states exactly what evidence, permissions or owner action each requires. New ad/subscription spend remains zero.

Validation: `tests/coordinator.test.ts`, guarded `tests/coordinator-integration.ts` against local acquisition_browser on port 55474, `tests/coordinator-browser.mjs` with real disposable credentials and MFA, and `test_coordinator.py`. The integration suite verifies pause, parallel claims, deduplication, stopped/contacted exclusion, owner isolation and listing-source failure. The browser suite verifies authentication, cross-origin writes, owner controls and mobile layout. Roll back by pausing this coordinator and stopping only its timer; retain additive tables and task history.
