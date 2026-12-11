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

T-Agent's `/leads/admin` page shows admin/MFA-only **Start MLS Grid** and
**Stop MLS Grid** controls. Stop is immediate and needs no confirmation. Start
requires the owner to confirm that the provider restored access, a current
confirmed stop, a connected protocol-2 controller, and the expected control
revision. Both commands check request origin and record an audit event. The
controller's service credential cannot create start authorization.

`MlsGridControl` is seeded paused. The additive `20261210180000_mls_grid_start`
migration adds a nullable `startAuthorizedRevision`; it never changes the pause.
Start records a new authorized revision. Spark can consume it once, within five
minutes. A plain database flag change is insufficient to clear the local hold.
The archived pre-start hold and `state/start-attempt.json` preserve the attempt.
Old commands, a crash, a new local failure or a controller restart cannot replay
a previously consumed start.

Start launches only `mls-grid-sync.service`, through its existing rate/byte budgets.
After a complete successful fresh sync and successful service exit, it enables
`mls-grid-sync.timer` and `investor-research.timer`. First-sync failure, partial
coverage, authorization failure or a 15-minute startup timeout re-locks the feed.
The service checks the current command again before launching and enabling timers;
a newer Stop wins. The UI shows Starting until Spark confirms Running.

Legacy website/housing detail calls and the `listings-video`/`listings-drain`
timers remain disabled after Start. They do not share the replica's rate ledger.
Do not re-enable them without migrating them to the controlled feed. Start does
not clear request usage or reset cursors, and investor research has no MLS token.

`control.py` runs continuously in `mls-grid-control.service`, checking the website
every five seconds. A Stop or control failure writes the local hold before
stopping the four managed services and disabling their timers. The separate
`mls:control` credential in `~/.config/tolley-mls/control.env` can read commands and
acknowledge measured state; it cannot authorize a start. Its one-year expiration
fails closed. Every replica request checks current authorization and the local hold.

A confirmed status requires the current command revision and a heartbeat less
than 20 seconds old. Stopped requires the local hold, stopped services and disabled
timers. Running requires a completed first sync and the two controlled timers
active/enabled, with the legacy timers still disabled. Missing/stale receipts do
not show success. The switch does not revoke provider token permissions or recall
requests already received by MLS Grid.

Installation never resumes the real feed. Apply the nullable-column migration,
deploy the site and install protocol-2 control.py while the incident pause remains
active. Confirm the production heartbeat reports canStart=true while paused=true;
do not exercise Start in production without the owner's recovery confirmation.
All start success/failure tests use temporary state, mocked systemd and fake API
responses. No suspended-token probe is part of deployment.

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

Website connection interruptions use a separate `state/CONTROL-WAIT.json`, not
the durable API hold. Transport failures and retryable website HTTP responses
block provider requests immediately and stop the managed schedules. The controller
continues checking the website every five seconds. After a 30-second cooldown and
fresh confirmation of the same authorized Start revision, it runs one controlled
sync; only success restores replica/research timers. This also works across a
controller restart. Stop during the interruption always wins. A provider hold is
never removed by reconnection, even if it occurs during an outage.

Website authentication failures, invalid control responses, unknown failures,
failed syncs, and provider 401/403/429 or oversized responses remain durable holds.
The website's retryable 429 is distinct from a provider 429: only the former can
reconnect. The Admin status uses “Paused · reconnecting automatically” for an
unconfirmed connection or a reported temporary pause. Install the website update
before this controller so its new `waiting` heartbeat phase is accepted.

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
