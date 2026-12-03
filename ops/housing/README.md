# Housing intelligence operations

The owner/MFA surface at `/hq/housing-intelligence` reads the Heartland public checkpoint, private parcel evidence, Spark worker health, qualification labels and the shared spending ledger. The parcel lookup requires an exact street address followed by an explicit parcel selection. RPR mortgage amounts come only from merged imports linked by listing ID. A recorded amount is historical evidence. Balance, payoff, insurance coverage and premium remain unknown.

## Database and deployment

Run the repository release backup procedure and verify the resulting archive. The additive migration is `prisma/migrations/20261203071000_housing_qualification/migration.sql`. On a database using this repository's recorded migration history, execute the following from the matching checkout with the intended DATABASE_URL loaded in the process environment. This applies just these three new tables, atomically. The release manager should use the repository's established migration recording procedure if using its transaction wrapper instead.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f prisma/migrations/20261203071000_housing_qualification/migration.sql
npx --no-install prisma migrate resolve --applied 20261203071000_housing_qualification
npx --no-install prisma generate
```

The shipped nine county rows are the July 1, 2024 and July 1, 2025 total housing-unit estimates, from the federal Census Bureau Population Estimates Program. Each includes its direct source URL and source workbook SHA-256. Review any subsequent vintage or changed checksum before replacing the checked-in snapshot. Public eligibility is limited to this fixed metric, two specific federal tables and nine named counties. No MLS fields, individual addresses or personally identifying information enter this job.

From the checkout installed at `~/tolley-housing-intelligence` on the housing Spark:

```sh
python3 ops/housing/distribute.py --preview-video /tmp/housing-area-brief.mp4
install -m 0644 ops/housing/housing-intelligence-health.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now housing-intelligence-health.timer
systemctl --user start housing-intelligence-health.service
journalctl --user -u housing-intelligence-health.service -n 30 --no-pager
```

The health reporter uses the existing private publication.env database credential. Its database login needs permission to insert and update HousingSparkHealth. It copies only run timestamps, service results, private replica record count and channel receipt evidence. An older than 30-minute reporter snapshot is labeled stale. Disable either new timer independently using systemctl --user disable --now and its unit name. Existing daily market video and weekly listings jobs have separate schedules. December 2 Smithville and Peculiar runs both stopped on blocked Redfin source access. Resuming social listing publication requires an accessible source with confirmed listing and media rights for the destination. The private MLS mirror and IDX publication approval do not supply that evidence. HQ includes the dated failure reason from each corresponding scheduled-run.log.

## Distribution receipts

The December 3 Census video was rejected for its silent card-only presentation. The local preview checks both Census workbooks against the approved snapshot. The `--publish` entry point exits before any data fetch, render, delivery or receipt write. Keep housing-area-briefs.timer paused pending a narrated replacement and editorial review of the finished export. Historical channel receipts remain in ~/.local/state/tolley-housing-briefs/receipts.sqlite3. Check the underlying provider ID when investigating an earlier delivery.

```sh
sqlite3 -header -column ~/.local/state/tolley-housing-briefs/receipts.sqlite3 'select * from attempts order by rowid desc limit 20'
```

Facebook needs target page listing permission and publishing access. At implementation the existing Graph token returned HTTP 403 / code 4 during a read-only account probe. Google requires the configured Your KC Homes LLC profile, working business.manage OAuth, and both account and location IDs. On December 3 these credential fields were empty. The existing YouTube channel uploaded its separate daily briefing successfully. The website release and a distinct provider receipt establish delivery for this new Census edition.

## Qualification learning and spending

An owner labels the outcome after direct follow-up. Unreviewed inquiries are excluded. Input is restricted to the intake time, review time, Boolean qualification and the five possible timeline groups from first-party housing intake. The result measures the reviewed subset and can reflect review selection bias. Run the evaluator with DATABASE_URL loaded:

```sh
node --import tsx ops/housing/evaluate.ts
```

The most recent quarter by intake date is held out. Old inquiries whose outcomes arrived after the split are excluded from training. Both partitions require at least five positives and five negatives. Minimum sizes are 60 training and 20 held out. A timeline-based estimator with ten prior observations per group must improve Brier score over a constant historical qualification rate by 0.01 to display learned group rates in HQ. Each report carries the version housing-qualification-timeline-v1. The health timer stores the first aggregate evaluation for each Chicago calendar day in HousingSparkHealth under evaluation:<version>:<date>, plus the latest evaluation under gx10. The report excludes raw contact details and MLS fields. Individual outreach and MLS training are outside this model.

New paid calls must successfully reserve their entire possible charge using reserveHousingSpend before dispatch. Reservations share one PostgreSQL transaction lock and a 10,000-cent UTC calendar-month ceiling across services. The ledger retains the full reservation after failure or uncertainty. The approved annual Census adapter currently has zero new provider fees.
