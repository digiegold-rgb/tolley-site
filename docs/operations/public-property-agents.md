# Property portal and assistant lookup

## Surfaces

- `/housing/search`: server-rendered residential search, bounded to 20 results, refine criteria for more.
- `/housing/property/[mlsId]`: current permitted facts, adjacent brokerage attribution, source-modified and feed-check timestamps, property-prefilled inquiry form.
- `/housing/agents` and `/api/housing/property-capabilities`: discoverable integration documentation and actual activation status. Listed in the existing agent directory and llms guide.
- `/api/property-mcp`: stateless Streamable HTTP with `search_properties` and `get_property` only.
- `/api/housing/properties` and `/api/housing/property`: equivalent credentialed GET interfaces. No unauthenticated JSON export.

The initial public subset is Residential, Missouri/Kansas, Active/Active Under Contract/Pending, with `MlgCanView=true`, an IDX `MlgCanUse` label, both Internet display flags true, a complete address, price, listing-office name, listing-agent name and attribution contact. Coming Soon and all off-market statuses are excluded. No photos are offered in this release; signed media URLs are never published. All facts pass a positive field allowlist before publication and strict schema validation again before reading. There are no links to private Listing, Lead, customer or research tables. Original price, days on market and price history remain explicitly unavailable.

## Activation

Application flags default off. Shipping code or a successful API token does not enable data publication.

1. Confirm the approved website/brokerage and Heartland-specific display requirements, including source-logo assets, copyright complaint/designated-agent requirements and required listing attribution. The connected mailbox contains the December 2 IDX approval, but no verified selected AI use permissions were established during implementation. Preserve private licensing evidence outside git.
2. Confirm selected AI Search/Response Use and each external provider's contractual and technical retention/training controls. An API key and robots rules alone do not establish those controls. Do not issue a credential to a general-purpose assistant until its specific integration is approved. No persistent AI index, embedding, training corpus or background AI publication is introduced here.
3. Apply only `prisma/migrations/20261203020000_public_property_feed/migration.sql` to the intended DB, and record it with `prisma migrate resolve --applied 20261203020000_public_property_feed` if manually applied. This creates two isolated cache tables. Do not replay unrelated migrations.
4. Create mode-600 `/home/jelly/.config/tolley-mls/publication.env` with only the target `DATABASE_URL` and `PROPERTY_PUBLISH_ENABLED=1`. The public exporter does not need the MLS Grid token. Before enabling, ensure the private replica retains ListAgentFullName and AttributionContact along with ListOfficeName, and has completed a refresh. The local worker was upgraded to schema version 3 for these public attribution fields during implementation; records missing any of these attribution fields are excluded.
5. Run `python3 ops/spark/export-public-properties.py` from the deployed checkout. It locks the replica, requires a completed fresh cycle and sends a full snapshot through the TypeScript allowlist. Publication deletes/replaces only the dedicated public cache in one database transaction. No partial snapshot becomes visible. Older snapshots and duplicate IDs are rejected. If the exporter observes a failed/incomplete source it invalidates availability; if no export runs, the read path independently rejects snapshots over 30 minutes old.
6. After the public display checklist is complete, set `PROPERTY_PUBLIC_ENABLED=1` on the website and redeploy. After AI-use/provider verification, additionally set `PROPERTY_AI_ENABLED=1` and a separately generated 32+ character `PROPERTY_AGENT_ACCESS_TOKEN`. Never reuse the MLS Grid token. Keep these credentials in approved secret storage. Setting the flags in a synthetic local test is not production approval.
7. Install the publisher as an `ExecStartPost` on the existing MLS sync service only after successful end-to-end publication verification. Use the absolute deployed checkout path. Do not replace existing stages inadvertently. Run an immediate sync, then verify that public checkedAt advances and a withdrawn permission disappears.

Search/detail HTML and API results are no-store. Licensed pages have noindex/noarchive and are blocked from crawling in robots; no licensed property corpus is placed in sitemaps or llms.txt. The integration guide and capability document are discoverable. Requests are bounded and rate-limited by hashed IP; agents additionally have a shared daily credential limit. There are no cursors or bulk exports. Keys may be rotated/revoked via environment and deployment. Multi-provider credentials and OAuth are not implemented in this first release; issue the initial credential only to a specifically approved integration.

## Validation

Use a dedicated local PostgreSQL container on 127.0.0.1:55473. Tests reject other database targets and use synthetic Example Lane records only.

```
npx tsx --test tests/public-property.test.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55473/postgres node --conditions=react-server --import tsx tests/public-property-integration.ts
node tests/public-property-browser.mjs
npx tsx --test tests/discovery.test.ts
npx tsc --noEmit -p tsconfig.build.json
npm run build
```

Integration tests cover real PostgreSQL atomic replacement, withdrawn display permission, missing/ambiguous matches, stale snapshots, failed publication preservation, HTTP authorization and a real MCP handshake/list/call. Browser checks use desktop and mobile, verify layout and server-rendered attribution, and check private-field exclusion. The browser server must use only the dedicated DB with synthetic fixtures and test credentials. Never point these tests at production.

Initial implementation verification: six public-boundary unit tests and twelve existing discovery tests passed. The dedicated database integration passed, including a deliberately failing database constraint after the replacement began, proving that the prior public snapshot survives rollback. Desktop (1280px) and mobile (390px) form search/detail navigation passed. A visual inspection caught the global Tolley dark-palette adapter overriding the new pages; a scoped light brokerage palette fixed that without changing other pages. Route coverage, link audit and TypeScript checks passed.

The full production build passed. The built app then passed desktop/mobile search and detail navigation, property inquiry prefill, unauthorized API rejection, missing-property 404, and actual HTTP MCP initialize/list/call plus batch rejection. All of these used synthetic records in the isolated local database. Vercel's branch deployment was canceled by the repository's Ignored Build Step; a successful GitHub deployment status alone is not evidence of a preview or live release. No production migration, public snapshot publication or activation flags were applied.

Rollback: disable the application flags and redeploy; remove only the publisher stage from the MLS service. Leave private replication and unrelated jobs intact. The public cache can be invalidated via `publish-public-properties.ts --invalidate`; no private records are changed.
