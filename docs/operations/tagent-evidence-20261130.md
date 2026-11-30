# Owner property evidence rollout — November 30

The owner `/leads/tools/mls` desk now contains on-demand address research, county settings, source health, and daily capture links. Dossier and private MLS detail views share seller/investor briefings, explicit assumptions, review-only drafts, and dated evidence verification. No outbound action or subscription was added.

## Production audit

Read-only database inspection found 554 partial, 157 failed, 7 complete, 5 done and 2 queued dossier jobs. The sample included all 12 complete/done records and the 10 most recently updated partial/failed records: 3 had owner records, none had owner phones or tax records, 1 had deed history and 3 had social candidates. These are counts of stored fields, not verified coverage or current seller intent. Successful plugin statuses frequently represented undated links; the owner source-health view now exposes that difference.

Production environment metadata showed search and research-worker configuration, but no SKIP_TRACE_API_KEY or PROPSTREAM_API_KEY. Existing manual provider exports can be imported with their stable Lead Id or a unique full-address match against new manifests containing unit, city, state and ZIP. Street-only fallback matching has been removed; unmatched imports require review. No paid provider was purchased or tested using a fabricated endpoint.

## Evidence and privacy

Evidence verification uses owner/MFA authentication and same-origin POSTs. Records live in subscriber-scoped CrmActivity entries (`property_evidence`), reference an accessible MLS capture or dossier, and preserve the original imported values. Sources and observation dates are required. Conflicting candidate values stay visible. Identity review does not establish channel permission. Settings use `research_settings` in the same workspace; no schema migration is required.

The address endpoint requires owner access and full address/city/state/ZIP before matching. All new UI is owner-only. Legacy shared dossiers remain legacy data; this release does not silently classify their contacts as verified or rewrite their ownership. Historical data is preserved.

Default counties: Jackson, Clay, Platte and Cass MO; Johnson, Wyandotte, Leavenworth and Miami KS. Known county data takes precedence over conservative city fallback. Kansas City MO without a county is excluded when the user narrows the four Missouri counties, rather than guessing its county. Map sweeps remain bounded: four search areas, up to 35 detail reads and 20 captures. This is not exhaustive county coverage.

## MLS recovery and remaining external requirement

The running Spark checkout `/home/jelly/tolley-leads-live-mls` has pre-existing uncommitted operator fixes. They were retained. A bounded CDP connection now falls back to a dedicated persistent profile under the private MLS state directory; it does not close existing user tabs or restart the shared browser. An existing busy-worker branch that fell through into failure reporting was repaired locally. Repository and live worker both detect updated terms and pause collection.

Connection and ordinary Remine authentication succeeded. Remine then displayed **Updated Terms of Service** with **I Agree & Continue**, preventing any property search response. The owner was asked to review/accept the updated contract. It was not accepted automatically. The production receipt now reports this specific blocker as `reauth_required`, rather than claiming fresh inventory.

After owner acceptance, run the existing service (or its CLI with `MLS_ALERT_NOTIFY=0` and `--publish`) and verify a fresh ready/empty receipt. Do not manufacture captures to fill the daily list. The two-week usefulness measurement begins after fresh collection is restored: track research time, corrected identities, conversations, appointments, and actual signed business separately.

## Validation

- `node --import tsx --test tests/property-evidence.test.ts`
- `node tests/tagent-daily-use.mjs`
- Dedicated `tolley_weekday_test` database: `tests/leads-mls.ts` and `tests/leads-weekday-drop.ts`.
- With local development server on 3047: `node tests/tagent-evidence-browser.mjs` creates/removes its own temporary fixture route. Never publish the fixture.
- Build TypeScript, scoped ESLint, and changelog check.

The older `tests/tagent-tools.mjs` expects `/dashboard/mls` to redirect to `/leads/tools/mls`; the existing route redirects to `/leads/tools/inventory`. That unrelated assertion was not changed in this release.
