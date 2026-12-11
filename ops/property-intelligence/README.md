# Metro property intelligence

Bob's original public view remains `/bob` with no new research interface.
The new unlisted preview is `/bob2`; its market section is controlled by
`PROPERTY_INTELLIGENCE_ENABLED=1`; detailed APIs use the existing free NextAuth
session. Source permissions must explicitly allow registered-user details before
any property can be returned. An account does not confer MLS licensing rights.

## Runtime and storage

- `PROPERTY_RESEARCH_DATABASE_URL`: **dedicated** PostgreSQL/PostGIS database.
  Never point the research migration at the application database.
- Website: read-only role. Worker: select/insert/update/delete in `intelligence`.
  Administrative migrations use a separate private configuration.
- `PROPERTY_RESEARCH_ARCHIVE`: private original/canonical import archive, outside
  the repository. Files are 0600, directories 0700; back up with the database.
- `property-intelligence.service` + timer: one worker, flock-protected, checks
  approved sources every 15 minutes. This is a checking schedule, not a promise
  that county source data changes every 15 minutes.
- Source records, raw histories and job checkpoints survive website rollback.
  Set the feature flag to `0` to hide the new section. Existing permits and the
  device-local portfolio remain independent.

On this Spark, private configurations are in
`/home/jelly/.config/property-intelligence/{admin,reader,worker}.env`. Do not print
these files or commit their contents. Production is database
`tolley_property_research`, separate from `neondb`. No paid data feed is enabled.

```bash
node --env-file=/path/to/admin.env --import tsx ops/property-intelligence/cli.ts migrate
node --env-file=/path/to/worker.env --import tsx ops/property-intelligence/cli.ts catalog
node --env-file=/path/to/worker.env --import tsx ops/property-intelligence/cli.ts source /private/source.json
node --env-file=/path/to/worker.env --import tsx ops/property-intelligence/cli.ts import SOURCE /private/records.jsonl
node --env-file=/path/to/worker.env --import tsx ops/property-intelligence/cli.ts refresh
node --env-file=/path/to/reader.env --import tsx ops/property-intelligence/cli.ts status
```

`catalog` creates 98 **disabled placeholders**: seven evidence families in all
14 configured counties. They are not connected feeds or purchased coverage.
Additional financing verification, release and valuation sources use the same
registry. `source` validates a source configuration before changing policy;
policy revisions immediately invalidate cached summaries and map aggregates.

## Connecting an approved source

1. Record coverage, terms, retention rights, public aggregate rights, registered-
   user detail rights, cost and limits in a reviewed source configuration.
   `enabled`, `aggregateAllowed`, and `detailsAllowed` default false. Enabling
   requires `approvedAt` and `licenseNote`; complete inventory requires a
   `reconciliationNote`. Enabling is an operator action, not an importer inference.
2. Obtain a sample using the provider's authorized delivery. Validate county,
   parcel identifiers, unit treatment, dates, tax statuses, loan/release linkage,
   corrections and tombstones. Review representative records in every county.
3. For CSV or NDJSON files, use `normalize-file.py --input FILE --mapping MAPPING
   --format csv|ndjson --output NEW_FILE`. It streams records and supports dotted
   target fields, source `path` or literal `value`, and explicit number, integer,
   boolean, JSON or string conversion. Raw delivery files must be retained too.
4. Import normalized JSONL files, split below 2 GiB. Canonical observations are
   validated by `observationSchema` in `lib/property-intelligence/model.ts`.
   Each record supplies recordId, county FIPS, parcel, effectiveAt, recordedAt,
   sourceUrl, match, deleted, and a typed payload. `recordedAt` is the source's
   actual observation/version time, not the time an old file was uploaded.
5. `refresh` projects changed properties and publishes summaries. Inspect the
   status report and `intelligence.rejection` before claiming coverage. Replaying
   the same archived file resumes its checkpoint or returns a completed receipt.
6. Reconcile source counts and property units to the county's stated population.
   Set `inventoryComplete` only with written reconciliation. For a listing feed,
   that means complete applicable current listing coverage, not merely a sample.
   Mark historical coverage only for contiguous, verified history.

The generic `json-pages` downloader is intentionally unconfigured. Approved
source `config` requires url, allowedHosts, recordsPath, optional nextPath,
mapping, minIntervalMs (at least 1200), dailyRequests, monthlyCostLimit, and
requestCost. Optional `headersEnv` names an environment variable containing a
JSON header object; credentials never belong in config URLs or source files.
The downloader limits pages to 8 MiB, reserves request/cost usage before sending,
archives original JSON, resumes pagination after the last imported page, and
pauses on 401/403/429. Mapping is explicit; it does not guess provider field names.
A provider-specific adapter must be tested with its real sample before activation.

**No MLS network access is implemented here.** `mls-replica.py` opens the existing
replica read-only. First generate a parcel crosswalk using `cli.ts crosswalk
/private/new-crosswalk.csv`; then supply the replica path, a new disk-backed
crosswalk-db path, output path, source-url, and the replica's actual successful
`--as-of` timestamp. Only unique county/address matches become exact parcel links;
ambiguous/unmatched listings are marked review. Original MLS permissions and the
central worker's holds remain authoritative. The current replica does not promise
complete historical deeds or mortgage data. Missing/removed listings must never
be inferred sold or off-market; approved source tombstones/withdrawals are needed.

## Screening and calculations

Every property remains in the research store. Default candidate scope is existing
residential 1–4 unit properties. Marketed, coming-soon, pending and held listings
are excluded first. Purchases within 24 months and verified paid-off properties
are hidden unless unresolved, undisputed tax delinquency or corroborated probate
supplies an override. A listing exclusion cannot be overridden. Unknown financing
remains eligible and labeled. New construction is retained in inventory, but is
excluded from the existing-home candidate scope.

Priority uses distinct unpaid tax years (one/two/three-plus), not seller-intent
probabilities. Disputes and payment plans remain visible without automatically
raising this priority. Paid corrections and closed probate remove their overrides.
LLC/trust classification alone does not prove a rental. An obituary alone does not
prove probate or ownership. Parcel splits/merges retire the predecessor from the
candidate queue and retain successor references.

Recorded initial financing is compared with purchase price as an **estimate** of
initial contribution, not verified closing cash. Balances assume fixed-rate
scheduled payments, no extra payments and no unrecorded changes; adjustable or
missing terms remain unknown. Refinances replace referenced loans, releases remove
referenced loans, and an absent mortgage is never evidence of payoff. Total debt
requires current complete-lien-search evidence (90 days); value ranges expire
after 180 days. Equity, owner proceeds and Bob's profit are distinct outputs.

Daily counts use Chicago dates and de-duplicate property/day episodes across
sources. Relistings are separated when earlier episodes exist in retained history;
“new” means first observed within the verified history, not first ever. Daily
average uses the prior 30 complete days, weekdays 12 complete months, and monthly
seasonality three complete calendar years. Incomplete history yields unknown.
Public map cells are at least five parcels and disclose inventory concentration,
not individual distress. Source freshness differs from dashboard refresh time.

## Operations and verification

Inspect source last_success **and** data_as_of, rejected records, failed/incomplete
runs, dirty-queue size, source request/cost ledger, disk space and service logs.
Do not clear provider holds automatically. If a source fails, keep its last valid
observations and visibly dated results; listing verification becomes unknown
when coverage expires. Retractions hide current records while preserving internal
versions subject to the source's retention agreement.

Import batches are 200 records. Projection batches are 1,000 properties, capped at
100,000 observations; an oversized batch fails visibly instead of consuming
unbounded memory. Only changed properties and time-dependent projections are
recomputed. Public market/map summaries are precomputed outside web requests.
Search uses indexed cursor pagination (maximum 50 records); history is limited
to 200 observations per detail request.

```bash
node --import tsx --test tests/property-intelligence/model.test.ts
PROPERTY_RESEARCH_DATABASE_URL=postgresql://postgres@127.0.0.1:55492/intelligence node --import tsx tests/property-intelligence/integration.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55491/bob node tests/property-intelligence/browser.mjs
PROPERTY_RESEARCH_DATABASE_URL='postgresql://postgres@127.0.0.1:55492/intelligence_bench?connection_limit=10' node --import tsx tests/property-intelligence/benchmark.ts
```

Integration/browser/benchmark commands require the isolated test databases.
Never run mutation suites against production. The benchmark seeds five million
synthetic properties and five million history records; it measures warm queries
at ten concurrent requests. This is a local baseline, not a production SLA or a
claim that live county data is complete.

## Release validation baseline

December 10 isolated validation: 13 rule/math tests, CSV and read-only replica
adapter tests, resumable import/permission integration, authenticated mobile and
desktop browser checks, and the existing Bob portfolio/permit regression suite
passed. Five million synthetic properties plus five million observations yielded
30 warm query samples at ten concurrent requests: maximum 124.4 ms, p95 88.9 ms
on this Spark. This is not a hosting capacity commitment.

## Live public-file worker (December 11)

`sync-public.py`, under the existing worker flock, checks the official KCMO parcel
baseline weekly, issued residential renovation records daily and the existing
local MLS receipt every cycle. The city maintains parcels quarterly; checking is
not an upstream-change promise. No MLS token or provider HTTP call is added.
`public-sync.json` tracks the successful baseline and replica receipt. Credentials
stay in the original worker environment file. Raw pages, metadata, canonical files,
checksums, quarantine counts and reconciliation receipts live under private
`~/property-intelligence/deliveries/`.

The city collector uses bounded pages, 1.3-second request spacing, unique paging
IDs and before/after counts. Conflicting parcel shapes and missing county/parcel/
address are retained in originals but not guessed into current inventory. Land
use comes from the city's coded-value definitions. Assessor owners are snapshots
with unknown purchase dates; LLC/trust names are classifications, not verified
rental status. Unknown unit counts stay out of default candidates. Parcel
snapshots older than a year require review. No balance or unpaid-tax value is
invented; the UI displays Unknown when there is no tax evidence.

`replica-exclusions.py` reads SQLite read-only and matches unique county/address
keys. `listing_exclusion` stores only matched property IDs and the successful
replica timestamp, never listing payloads or marketing contacts. This is internal
suppression, following the existing Bob exclusion behavior; it does not republish
MLS records. Removed matches become unknown, not verified off-market. The website
still requires source rights for every displayed public-record detail.

CLI file imports use bounded 2,000-record batches; checkpoint resumption remains
atomic. `verify-import SOURCE FILE` fails on any rejected row. The initial 200-row
import was resumed with 2,000-row batches after its persisted checkpoint; all
395,675 baseline observations were accepted. The original `/bob` read path and
portfolio storage remain unchanged.

## Metro baseline acquisition (December 11 expansion)

`metro-capture.py CAPTURE_DIRECTORY KCMO_CANONICAL_JSONL` captures the reviewed
sources in `county-capture-sources.json`, then runs `metro-normalize.py`. Capture
is resumable, limited to 2,000 rows/page and 1 request per 1.5 seconds per running
collector. Do not run duplicate collectors against the same server. Access/rate
holds fail closed. Before/after source counts and unique stable IDs must reconcile;
original JSON, metadata, timestamps, hashes and quarantine reasons are retained.
The Jackson assessor view generates unstable ESRI_OID values between requests, so
its actual `property_id` is the configured paging identity. The failed ESRI_OID
capture is retained as evidence and never imported.

The resulting private `metro.sqlite3` contains indexed original record attributes,
county/parcel identities, ownership snapshots, and reconciled addressed parcels.
Unaddressed and vacant records remain in raw tables. KCMO's Clay suffix is reconciled
to the official 14-digit ID; existing KCMO IDs and observations are preserved.
Leavenworth's PARCELNUM is a map-label number, not the property identifier: use PID.
Protected records and unassigned/zero-number addresses do not enter new projections.
MARC source dates remain source dates, including records older than one year.
Assessed values and mortgage-company names do not create debt or delinquency facts.

`metro-load.py CAPTURE_DIRECTORY` validates the canonical checksum, takes the
shared worker lock, imports the internal-only manifest and verifies zero rejected
observations before projecting. It writes `~/property-intelligence/metro-baseline.json`
only after completion. New records are in the same dedicated research database;
**this combined source does not authorize public aggregate or property-detail
redistribution**. Public `/bob` and `/bob2` source permissions remain unchanged.
No provider subscription or contact is necessary for this internal acquisition.

The regular worker caches a full-database address crosswalk per inventory revision.
A completed metro import forces local MLS suppression to be re-evaluated even if
its last successful receipt is unchanged. It never requests MLS data itself.
`inventory-audit.ts` reports counts and import/queue status without disclosing
individual owners or addresses. Baseline acquisition currently runs on command;
the existing local MLS/permit checking timer continues every 15 minutes. No
regional refresh schedule is claimed until correction/retirement feeds are verified.

The MARC boundary layer contains nine of the fourteen configured counties. This
is not a complete-metro certificate. Bates requires an authorized source token;
Caldwell's county viewer denies guest access; Lafayette's guest directory does not
expose a working bulk query; Clinton works in an ordinary browser but its Vanguard
terms explicitly require written consent for bulk/commercial extraction; Linn's county announces its
parcel map is down and its endpoint fails TLS validation. These five gaps remain
explicit, not filled with synthetic properties. Do not bypass these controls.

Verification:

```bash
python3 tests/property-intelligence/arcgis-capture.py
python3 tests/property-intelligence/metro-normalize.py
node --env-file=/private/reader.env --import tsx ops/property-intelligence/inventory-audit.ts
```

## Owner research release (December 11)

`/hq/property-intelligence` uses the owner + MFA gate, never ordinary Bob sign-in.
Its private API has bounded search, county/ownership filters, map bounds, evidence,
match review, source health and saved research notes. Public Bob queries do not
read `replica_listing`, `listing_transition` or `county_enrichment`. These internal
tables must never be serialized through public APIs. `/bob2` adds three-property
comparisons using only its existing permission-filtered DTOs; `/bob` is unchanged.

Apply `schema.sql` to the research DB using the admin role, then grant SELECT to
its reader and DML to its worker on new tables. Apply only the additive app
migration `20261211170000_property_research_workspace` to the application DB and
record it as applied. Saved lists/notes and documentary matching decisions belong
to the signed-in owner's app user, with stable parcel IDs. The worker's optional
`PROPERTY_REVIEW_DATABASE_URL` credential has SELECT **only** on
`PropertyMatchReview`; never give it general application access.

`replica-research.py` reads the existing SQLite replica, validates visibility and
matches county/address/unit keys against the reconciled crosswalk. Distinct city
matches survive ambiguous regional duplicates. No fuzzy matches or purchase
prices are invented. `research FILE` records a baseline, then observed transitions;
removed records are not sales. Closing dates screen recent purchases without
creating deeds, owners, prices or balances. Equal-receipt inventory/review changes
are processed, with identifier fingerprints invalidating stale manual decisions.
The closed-sale cutoff is 24 calendar months; tax/probate overrides do not bypass
marketed exclusions. Private evidence is kept out of public projection fields.

`county-refresh.py` captures county data weekly and MARC monthly, reuses prior
MARC pages between full captures and checks MARC metadata weekly. Count-reconciled
raw files and receipts are retained; failed refreshes preserve the last-good
marker. Normalized hashes import changed records only. Missing records are a
review list, never retirement/payoff/sale evidence. `county_enrichment` stores
building age, land use, owner snapshots, assessed/appraised values and source
assessment years independently of public observations. `county_feed` distinguishes
last retrieval from the last changed observation and any known source date.
The combined legacy inventory provenance stays intact; individual source access
and display limitations are documented in `source-evaluation.json`. All four new
county feeds are private; enabling a source is not a redistribution grant.

Run the county service manually before enabling its timer. It shares the existing
worker flock, has a four-hour ceiling and 3 GiB memory limit. The timer requests
Sunday 02:00 and month-start 03:00 America/Chicago with persistent catch-up.
A successful capture/import advances `county-refresh.json` and `metro-baseline.json`;
the next local MLS cycle rechecks newly imported properties. Errors are recorded
in private `local_sync` health and the system journal. No external notifications.

Validation: isolated PostgreSQL integration and research tests, Python capture /
normalization / delta / matching tests, model rules, offline MLS safety tests,
`owner-browser.mjs`, TypeScript build and production route checks. The browser
fixture uses only app DB port 55491 and research DB port 55492; its owner allowlist
must be the synthetic `owner-research-test@example.invalid`.
