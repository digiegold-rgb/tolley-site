# T-Agent property integration

Owner workspace: `/leads/tools/property-intelligence`. The existing `/bob`, public investor share DTO and MLS report schema v1 are unchanged. The additional property study has schemaVersion 2 and a separate `property_research` activity containing only a criteria reference.

Data stays in `tolley_property_research`. App DB `neondb` holds subscriber-scoped links, criteria, match IDs/fingerprints and internal update events. `Lead.parcelId` remains the unrelated legacy foreign key. Source evidence is fetched with read-time policy checks; match snapshots deliberately contain no private source facts. Unknown balances, asking prices, rents and sale intent are not manufactured. Search results prioritize documented unpaid-tax years, then stable property IDs. Budget and rental/flip strategy are saved context, not verified price/yield filters. Full inventory includes unknown scope; off-market mode requires the existing research screen. No MLS match is not proof of availability.

`PropertyResearchControl.owner.enabled` gates the APIs, lead panels and Today updates. Session access additionally requires owner email, completed MFA, no impersonation and an active subscription. Worker keys require both an active owner subscription and `property:match`; they can only refresh/reconcile, never promote, contact or edit criteria. `property:read` is separate. All browser mutations require the same origin.

Saved studies are bounded to the first 50 priority matches, not an exhaustive export; interactive search pages across the full eligible inventory. Matching queries run against completed revisions only and skip unchanged completed studies. Reads recheck source rights and current criteria. Failures retain the last good IDs, mark studies stale and do not overwrite v1 investor reports. A changed/paused search clears prior matches. Writes compare criteria hash and update time under a lock. Matching creates only internal events, no notification/outreach enrollment. Duplicate owner promotions serialize on a stable subscriber/property ID.

Verified city/ZIP come only from Jackson/Clay situs fields in the previously captured county SQLite files. Missing or conflicting geography is withheld. County refresh exports and atomically replaces this geography alongside enrichment. County snapshots retain original dates; 15-minute matching is not a claim of new county records every 15 minutes.

Co-pilot recognizes property questions, validates a JSON read plan, returns up to 10 candidates or 3 details and constructs source-cited answers from typed facts. It never gives the model SQL or mutation tools. Planning is allowed only on the controlled `https://llm.tolley.io/v1/chat/completions` gateway, its dedicated model-scoped PROPERTY_RESEARCH_LLM_KEY (gateway metadata enforces disable_fallbacks=true) and verified local `Qwen/Qwen3.6-27B` model. Raw county evidence is not sent to the model, and there is no cloud fallback. Plain source strings cannot instruct the answer generator.

## Release

1. Test against isolated app/research DBs 55491/55492; run browser tests and offline MLS tests.
2. Apply only `apply-tagent-migration.ts` with `APPLY_TAGENT_MIGRATION=1`. Feature remains off. Apply appended research schema and grant reader SELECT / worker DML on property_geography; create priority paging index.
3. Run geography.py on the latest completed county snapshot, then `cli.ts geography FILE` with the worker role. Never fetch extra MLS/provider records.
4. Deploy and verify anonymous denial. Enable owner flag. Provision a short-lived LeadServiceKey with `property:match` only into protected `~/.config/property-intelligence/tagent.env`; do not print its token.
5. Run tagent-match.py --dry-run, then a real cycle. Enable tagent-property-match.timer only after checks pass. Inspect tagent-match-status.json and systemd journal for successful cycles. No starter criteria are invented; the owner chooses investor criteria.
6. Rollback: stop/disable only tagent-property-match.timer, set owner enabled=false, retain additive data and return application to prior release. Revoke worker key if needed. Leave local MLS and county collectors untouched.

Validation: `node tests/property-intelligence/tagent.mjs`, `node --import tsx --test tests/property-intelligence/tagent-planner.test.ts`, `python3 tests/investor-no-grid.py`, offline tests under ops/spark/mls-grid, `npm run build`.

## Native T-Agent workspace (1.109)

The native UI has its own additive `PropertyResearchControl` row, `tagent-native`.
It requires the existing owner feature, active subscriber, owner MFA and no
impersonation. When off, the research landing page renders the original T-Agent
search panel. New native APIs fail closed with 503. Existing HQ handlers retain
their policies; shared implementation lives under `lib/workspace-http` and shared
views under `components/workspaces`. T-Agent does not HTTP-proxy or embed HQ.

Native sections: explore, saved, portfolio, market, sources and reviews on
`/leads/tools/property-intelligence?view=...`. Inquiries, outcomes, client dossiers
and housing system status also have native routes. Notes and documentary match
reviews retain existing owner keys; portfolios use a subscriber foreign key.
Portfolio writes compare revisions atomically, returning 409 on conflicts.
Imports merge only new IDs/normalized addresses after an explicit preview;
existing financial inputs are preserved. A blank amount remains unknown.

Market checkpoints record every completed local research snapshot and its gap.
No old continuous coverage is fabricated. New listing counts require a recorded
listing date captured on the first-observation day, Active/Coming Soon status,
and a gap of at most one hour. Returns require a status transition back to market.
Reappeared/undated/late arrivals are unclassified. Removed records are not sales.
Complete days need observed beginning/end checkpoints and no gap over one hour;
averages require 30 complete days, weekday comparisons 12 complete months and
seasonality three complete calendar years. Cohort breakdowns use current matched
property evidence, include unknowns and explicitly label this timing limitation.

Release: run the isolated native browser and model tests, existing T-Agent browser
suite, research tests and offline MLS safety checks, then build. Apply only
`apply-native-migration.ts` with `APPLY_TAGENT_NATIVE_MIGRATION=1`; it verifies
migration checksums and records the additive migration. Add market_checkpoint and
listing_transition.listed_on to the research database; reader gets SELECT on the
new table, worker gets SELECT/INSERT/UPDATE/DELETE. Deploy the updated local
replica-research.ts under the existing worker lock. No provider requests required.
Deploy with native flag off, verify the owner-only preview, then enable it and
repeat read-only production smoke checks. Rollback: set tagent-native enabled=false
and roll back the app deployment; retain all portfolio/notes/checkpoint data.
