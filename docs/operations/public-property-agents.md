# Property portal and assistant lookup

## Surfaces

- `/housing/search`: server-rendered residential search, bounded to 20 results, refine criteria for more.
- `/housing/property/[mlsId]`: current permitted facts, adjacent brokerage attribution, source-modified and feed-check timestamps, property-prefilled inquiry form.
- `/housing/agents` and `/api/housing/property-capabilities`: discoverable integration documentation and actual activation status. Listed in the existing agent directory and llms guide.
- `/api/property-mcp`: stateless Streamable HTTP with `search_properties` and `get_property` only.
- `/api/housing/properties` and `/api/housing/property`: equivalent credentialed GET interfaces. No unauthenticated JSON export.

The initial public subset is Residential, Missouri/Kansas, Active/Active Under Contract/Pending, with `MlgCanView=true`, an IDX `MlgCanUse` label, both Internet display flags true, a complete address, price, listing-office name, listing-agent name and attribution contact. Coming Soon and all off-market statuses are excluded. No photos are offered in this release; signed media URLs are never published. All facts pass a positive field allowlist before publication and strict schema validation again before reading. There are no links to private Listing, Lead, customer or research tables. Original price, days on market and price history remain explicitly unavailable.

## Activation

Application flags default off. Shipping code or a successful API token does not enable data publication. On December 2 the owner confirmed that AI Search/Response Use was selected and approved and identified Marta Grace as the designated DMCA contact. The confirmation is retained privately on Spark; do not ask the owner to repeat it. The signed account document was not independently retrieved: the accessible Playwright session reaches the MLS Grid login screen.

1. Confirm the approved website/brokerage and Heartland-specific display requirements, including source-logo assets, copyright complaint/designated-agent requirements and required listing attribution. The connected mailbox contains the December 2 IDX approval, but no verified selected AI use permissions were established during implementation. Preserve private licensing evidence outside git.
2. Confirm selected AI Search/Response Use and each external provider's contractual and technical retention/training controls. An API key and robots rules alone do not establish those controls. Do not issue a credential to a general-purpose assistant until its specific integration is approved. No persistent AI index, embedding, training corpus or background AI publication is introduced here.
3. Apply only `prisma/migrations/20261203020000_public_property_feed/migration.sql` to the intended DB, and record it with `prisma migrate resolve --applied 20261203020000_public_property_feed` if manually applied. This creates two isolated cache tables. Do not replay unrelated migrations.
4. Create mode-600 `/home/jelly/.config/tolley-mls/publication.env` with only the target `DATABASE_URL` and `PROPERTY_PUBLISH_ENABLED=1`. The public exporter does not need the MLS Grid token. Before enabling, ensure the private replica retains ListAgentFullName and AttributionContact along with ListOfficeName, and has completed a refresh. The local worker was upgraded to schema version 3 for these public attribution fields during implementation; records missing any of these attribution fields are excluded.
5. Run `python3 ops/spark/export-public-properties.py` from the deployed checkout. It locks the replica, requires a completed fresh cycle and sends a full snapshot through the TypeScript allowlist. Publication deletes/replaces only the dedicated public cache in one database transaction. No partial snapshot becomes visible. Older snapshots and duplicate IDs are rejected. If the exporter observes a failed/incomplete source it invalidates availability; if no export runs, the read path independently rejects snapshots over 30 minutes old.
6. After the public display checklist is complete, set `PROPERTY_PUBLIC_ENABLED=1` on the website and redeploy. After AI-use/provider verification, additionally set `PROPERTY_AI_ENABLED=1` and a separately generated 32+ character `PROPERTY_AGENT_ACCESS_TOKEN`. Never reuse the MLS Grid token. Keep these credentials in approved secret storage. Setting the flags in a synthetic local test is not production approval.
7. Install the publisher as an `ExecStartPost` on the existing MLS sync service only after successful end-to-end publication verification. Use the absolute deployed checkout path. Do not replace existing stages inadvertently. Run an immediate sync, then verify that public checkedAt advances and a withdrawn permission disappears.

Search/detail HTML and API results are no-store. Licensed pages have noindex/noarchive and are blocked from crawling in robots; no licensed property corpus is placed in sitemaps or llms.txt. The integration guide and capability document are discoverable. Requests are bounded and rate-limited by hashed IP; agents additionally have a shared daily credential limit. There are no cursors or bulk exports. Keys may be rotated/revoked via environment and deployment.

## Assistant sign-in and activation

The follow-up release adds OAuth authorization-code authentication with S256 PKCE. Metadata is at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/api/property-mcp`. Dynamic registration is provider-neutral: public HTTPS callbacks and local loopback callbacks are accepted, with exact registered redirect matching. Grok/Estates, Meta, Google, Qwen and other clients use the same OAuth interface when their host supports remote MCP and dynamic registration. These provider names do not establish an installed connector or a native product capability. Callback addresses are never fetched by the server. The consent page labels client names as self-supplied and displays the exact callback address. The consent screen uses the existing Tolley login and MFA, rejects impersonation, and binds to the primary account instead of a selected Studio workspace. Only emails explicitly configured in `PROPERTY_OAUTH_ALLOWED_EMAILS` can authorize tools. Initial access is for the owner's explicitly configured existing logins; this is not public directory registration or automatic access for all assistant users.

Apply and record `20261203040000_property_oauth` separately. `PROPERTY_OAUTH_ENABLED=1`, the two existing property activation flags, and the explicit email allowlist enable OAuth. A single isolated table holds expiring consent/client records and hashes of access credentials. Codes last two minutes and are consumed atomically; access tokens last one hour; refresh tokens rotate and last seven days. Refresh-token reuse revokes the family. Revocation, removing an email from the allowlist, password/session resets, and disabling the flag all block further authorized calls. Listing data is not stored in OAuth records. The separately generated static token remains for the managed local Spark adapter.

The connector URL is `https://www.tolley.io/api/property-mcp`. In a web assistant, add a custom connector, choose OAuth and automatic registration, leave client credentials empty, sign in to the approved Tolley account, then enable the tools. An authenticated assistant-account session is required to actually install that connection. Testing the protocol does not establish that the user's assistant account has installed it.

December 3 browser consent repair: `no-referrer` on the consent HTML caused native form submissions to send `Origin: null`, failing the existing CSRF gate. Consent pages now use `same-origin` and allow the validated callback origin in `form-action`, which browsers also apply to the POST's redirect. Global security headers defer those two policies only on the authorization routes. Token/error responses retain `no-referrer`; null and foreign origins remain rejected. The HTTP regression test now uses Chromium to click both Connect and Cancel and follows a real loopback callback, checks that no cross-origin referrer is sent, then exchanges the approved code and verifies MCP access/revocation. A manually supplied Origin header alone does not validate browser consent.

For this Spark's Codex/ChatGPT Work host, `ops/spark/property-mcp-bridge.mjs` offers only the two property tools over stdio and calls the same live endpoint. Start it with `node --env-file=/home/jelly/.config/tolley-mls/agent.env <deployed-checkout>/ops/spark/property-mcp-bridge.mjs`; register that command with `codex mcp add tolley-properties -- ...`. This avoids embedding a credential in shared configuration or putting one in a URL. Existing running conversations may need a new session to discover newly configured tools.

Official source logos were obtained from the public Heartland and MLS Grid sites: `https://www.heartlandmls.com/SiteImages/HeartlandMLS_Logo_Horizontal_Color.png` and `https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af71fc5e55cf70a4ea4207e_MLSGrid_final_rgb.png`. Required general source/date and DMCA wording was checked against MLS GRID IDX rules published by a participating MLS at `https://brokerrelations.canopyrealtors.com/mls-compliance-training/rules-regulations/`; the official resource index is `https://www.mlsgrid.com/resources`. The site identifies Marta at the professional email verified in broker correspondence. A received infringement notice must be forwarded to MLS GRID promptly, within the rule's 24-hour limit. No notice or other email was sent during setup.

The owner confirmed approved AI use; this implementation does not independently audit an assistant provider's contract or retention settings. Keep those settings consistent with the approved use. No training, embeddings, persistent assistant property corpus, unrestricted public credentials or directory submission is introduced.

## Validation

Use a dedicated local PostgreSQL container on 127.0.0.1:55473. Tests reject other database targets and use synthetic Example Lane records only.

```
npx tsx --test tests/public-property.test.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55473/postgres node --conditions=react-server --import tsx tests/public-property-integration.ts
node tests/public-property-browser.mjs
DATABASE_URL=postgresql://postgres@127.0.0.1:55473/postgres node --conditions=react-server --import tsx tests/property-oauth.ts
DATABASE_URL=postgresql://postgres@127.0.0.1:55473/postgres node tests/property-oauth-http.mjs
npx tsx --test tests/discovery.test.ts
npx tsc --noEmit -p tsconfig.build.json
npm run build
```

Integration tests cover real PostgreSQL atomic replacement, withdrawn display permission, missing/ambiguous matches, stale snapshots, failed publication preservation, HTTP authorization and a real MCP handshake/list/call. Browser checks use desktop and mobile, verify layout and server-rendered attribution, and check private-field exclusion. The browser server must use only the dedicated DB with synthetic fixtures and test credentials. Never point these tests at production.

Initial implementation verification: six public-boundary unit tests and twelve existing discovery tests passed. The dedicated database integration passed, including a deliberately failing database constraint after the replacement began, proving that the prior public snapshot survives rollback. Desktop (1280px) and mobile (390px) form search/detail navigation passed. A visual inspection caught the global Tolley dark-palette adapter overriding the new pages; a scoped light brokerage palette fixed that without changing other pages. Route coverage, link audit and TypeScript checks passed.

The full production build passed. The built app then passed desktop/mobile search and detail navigation, property inquiry prefill, unauthorized API rejection, missing-property 404, and actual HTTP MCP initialize/list/call plus batch rejection. All of these used synthetic records in the isolated local database. Vercel's branch deployment was canceled by the repository's Ignored Build Step; a successful GitHub deployment status alone is not evidence of a preview or live release. No production migration, public snapshot publication or activation flags were applied.

Rollback: disable the application flags and redeploy; remove only the publisher stage from the MLS service. Leave private replication and unrelated jobs intact. The public cache can be invalidated via `publish-public-properties.ts --invalidate`; no private records are changed.
