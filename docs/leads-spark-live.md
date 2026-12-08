# Spark Live

The owner-only monitor lives at `/leads/tools/spark`, linked from the T-Agent sidebar, business tools, MLS research and HQ Housing. Its read-only API is `/api/leads/spark-live`. Both use the existing owner/MFA gate and reject support impersonation. The API uses the real T-Agent account even when a Studio tab is selected; private responses are never cached.

## Observations

- `DgxHealth` row 1 supplies the existing Spark/GX10 heartbeat, normally posted every 30 seconds. Missing or older-than-two-minute telemetry is stale. GPU and memory readings include other workloads on this machine.
- The configured research worker's `/health` endpoint supplies current reachability and active request count. A 3.5-second timeout becomes unavailable, not zero active requests. Reading this endpoint starts no research.
- `DossierJob` supplies recorded phases, progress and step details. Requests belonging to the current owner and explicit shared automated origins are included; another user's private request is excluded. Running work with no progress update in ten minutes is flagged. Partial and failed jobs need attention.
- `LeadIntelligenceJob` is restricted to the owner's subscriber. Expired leases and exhausted retries need attention. This worker does not currently publish individual provider steps; the monitor says so.
- MLS sweep and Grid research receipts come from the current subscriber's `CrmActivity` rows. Observation dates are shown beside the last recorded state.

The page polls every ten seconds and has a view-only pause. It includes up to 30 active property jobs, 30 recent finished property jobs and 30 recent inquiries. Counts are for the displayed records, not historical totals. The activity list is a view of saved step timestamps, not a separately archived event stream. A completed source step can return no facts or only links; opening the dossier remains necessary to assess evidence. No identities or leads become verified through this monitor.

No new worker, database migration, research trigger, paid lookup, restart, outreach or subscription action is introduced. The UI offers navigation and observation controls only. Raw worker errors, unrelated telemetry fields and credentials are excluded from the response.

## Verification

Run `node --import tsx --test tests/spark-live.test.ts`, scoped ESLint, the owner-tool/auth routing checks and `npm run build`. `tests/spark-live-browser.ts` requires the disposable `spark_live_20261208` database on port 55476 and local app on `localhost:3059`; it refuses a different database or auth secret. The app's fixture owner is `navigation-owner@example.test`. Browser checks exercise real auth and PostgreSQL records, selected Studio tabs, tenant isolation, MFA denial, filters, recorded progress changes, pause/resume, stale telemetry, empty data, API failures, expired access and mobile overflow. Screenshots are written to `/tmp/spark-live-desktop.png` and `/tmp/spark-live-mobile.png`.
