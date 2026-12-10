# Controlled Spark MLS replica

This directory tracks the existing standalone `~/mls-grid/worker.py` and its
offline tests following the December 10, 2026 API suspension. Private state and
credentials remain outside the repository. Install the worker at that existing
path; running it from a checkout would select a different state directory and is
not a supported deployment.

The investor detail loop bypassed this worker's pacing and produced cache-write
bursts of 7–9 per second during the provider's reported 09:00–10:00 EST window.
The replica's own usage ledger shows four requests during that hour. Cache file
times are supporting evidence, not the provider's request log.

## Admin emergency stop

T-Agent's `/leads/admin` page shows the admin/MFA-only emergency stop. The stop
route accepts only `action: stop`, checks same-origin requests, and records a
durable control revision and audit event. There is deliberately no unlock action.
`MlsGridControl` is seeded paused. Missing/unreachable control blocks MLS access.

`control.py` runs continuously in `mls-grid-control.service`, checking the website
every five seconds. A remote stop or control failure creates the local hold before
stopping services and disabling timers. It controls `mls-grid-sync`,
`investor-research`, `listings-video` and `listings-drain`; unrelated housing jobs
remain outside the stop. The separate `mls:control` credential in private
`~/.config/tolley-mls/control.env` can read/acknowledge the hold, but cannot unlock it.
Its one-year expiration also fails closed; rotate it before expiration.

Every replica request checks current website authorization in addition to the local
hold. The older housing client uses the same gate; install
`legacy_housing_listings.py` as `~/housing-hub/listings_mlsgrid.py`. The website's
legacy MLS client checks the durable flag before every page and aborts an active
fetch when the stop is observed. The controller never automatically restarts jobs
or removes a local hold, even if a remote flag is manually changed later.

Status distinguishes saved website stop from Spark confirmation. Confirmation
requires the current revision, the local hold, stopped services, disabled timers,
and a heartbeat less than 20 seconds old. An offline controller or old receipt
cannot be presented as a confirmed stop. This controls managed Tolley callers;
it does not revoke the provider token or recall requests already received by MLS
Grid. Normal acknowledgement takes a few seconds; slow job shutdown remains pending.

Migration/setup: `scripts/setup-mls-grid-control.ts` reviews by default and uses
`--apply` for the two additive tables and scoped credential; supply existing private
publication/grid service env files, never the MLS provider token. Record the
migration with Prisma after applying. Install the controller service and the
guarded Python clients while the incident hold remains in place. No feed recovery
or provider API test is part of installing the kill switch.

The owner's suspension notice gives the account ceiling as 2 RPS. The higher
generic warning/suspension thresholds do not override it. This worker uses:

- At least 1.2 seconds between starts, serialized across processes using the same
  state directory and SQLite ledger. Retries are counted before transmission.
- Rolling ceilings of 3,000 requests / 1.5 GB per hour and 20,000 requests / 10 GB
  per 24 hours, below the supplied warning thresholds.
- A 32 MiB response reservation before each request, bounded streamed responses,
  and conservative retained reservations on interrupted/failed responses.
- Persistent `state/API-PAUSED.json` on HTTP 401, 403 or 429, or an oversized
  response. The incident also creates this hold manually. Every request/retry
  checks it. No automatic cooldown probes or automatic removal.
- Same-origin pagination with redirects disabled. Investor research reads the
  replica and receives no MLS credential.

Additional tax/HOA/lease fields are retained as normal incremental updates arrive;
this change does not trigger a full rebootstrap or an immediate enrichment scan.
Missing fields continue to produce labeled assumptions.

Validation (offline, with fake responses and temporary databases):

```
python3 -m unittest discover -s ops/spark/mls-grid -p 'test_*.py' -v
python3 tests/investor-no-grid.py
python3 tests/investor-research.py
DATABASE_URL=postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition node --import tsx tests/mls-grid-control.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition node tests/mls-grid-control-browser.mjs
```

The incident response leaves `mls-grid-sync.timer` and `investor-research.timer`
disabled and both services inactive. Both units have a `ConditionPathExists=!`
guard for the hold, in addition to the Python checks. See the local OPERATIONS.md
for evidence and recovery prerequisites. Do not resume or remove the hold merely
because the provider may have automatically reinstated the token. Existing public
freshness controls can hide results while imports are paused.
