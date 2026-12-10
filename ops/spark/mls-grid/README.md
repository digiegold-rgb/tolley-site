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
```

The incident response leaves `mls-grid-sync.timer` and `investor-research.timer`
disabled and both services inactive. Both units have a `ConditionPathExists=!`
guard for the hold, in addition to the Python checks. See the local OPERATIONS.md
for evidence and recovery prerequisites. Do not resume or remove the hold merely
because the provider may have automatically reinstated the token. Existing public
freshness controls can hide results while imports are paused.
