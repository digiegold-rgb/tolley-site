# Property portal and assistant lookup

## Surfaces

- `/housing/search`: server-rendered residential search, bounded to 20 results, refine criteria for more.
- `/housing/property/[mlsId]`: current permitted facts, adjacent brokerage attribution, source-modified and feed-check timestamps, property-prefilled inquiry form.
- `/housing/agents` and `/api/housing/property-capabilities`: discoverable integration documentation and actual activation status. Listed in the existing agent directory and llms guide.
- `/api/property-mcp`: stateless Streamable HTTP with `search_properties`, `get_property`, and `compare_property`. The comparison returns editable cost assumptions and Maps links, never private saved client workspaces or invented ETAs.
- `/api/housing/properties` and `/api/housing/property`: equivalent credentialed GET interfaces. These two lookup/search endpoints remain credentialed. The buyer UI has a separate rate-limited, one-MLS-ID `/api/housing/compare-home` projection of the same permitted public facts, without bulk enumeration.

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

The follow-up release adds OAuth authorization-code authentication with S256 PKCE. Metadata is at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/api/property-mcp`. Dynamic registration is provider-neutral: public HTTPS callbacks and local loopback callbacks are accepted, with exact registered redirect matching. Grok/Estates, Meta, Google, Qwen and other clients use the same OAuth interface when their host supports remote MCP and dynamic registration. These provider names do not establish an installed connector or a native product capability. Callback addresses are never fetched by the server. The consent page labels client names as self-supplied and displays the exact callback address. The consent screen uses the existing Tolley login and MFA, rejects impersonation, and binds to the primary account instead of a selected Studio workspace. Verified customer email accounts can authorize tools; the original `PROPERTY_OAUTH_ALLOWED_EMAILS` list remains an owner compatibility path. `PROPERTY_OAUTH_VERIFIED_CUSTOMERS=0` restores invite-only admission. `PROPERTY_OAUTH_BLOCKED_EMAILS` and owner account blocks deny either path. Owner access changes revoke all property grants without signing users out of other products. Email verification is read from the auth adapter, never client input. Account admission remains separate from explicit OAuth consent.

Apply and record `20261203040000_property_oauth` separately. `PROPERTY_OAUTH_ENABLED=1`, the two existing property activation flags, and the explicit email allowlist enable OAuth. A single isolated table holds expiring consent/client records and hashes of access credentials. Codes last two minutes and are consumed atomically; access tokens last one hour; refresh tokens rotate and last seven days. Refresh-token reuse revokes the family. Revocation, removing an email from the allowlist, password/session resets, and disabling the flag all block further authorized calls. Listing data is not stored in OAuth records. The separately generated static token remains for the managed local Spark adapter.

The connector URL is `https://www.tolley.io/api/property-mcp`. In a web assistant, add a custom connector, choose OAuth and automatic registration, leave client credentials empty, sign in to the approved Tolley account, then enable the tools. An authenticated assistant-account session is required to actually install that connection. Testing the protocol does not establish that the user's assistant account has installed it.

December 3 browser consent repair: `no-referrer` on the consent HTML caused native form submissions to send `Origin: null`, failing the existing CSRF gate. Consent pages now use `same-origin` and allow the validated callback origin in `form-action`, which browsers also apply to the POST's redirect. Global security headers defer those two policies only on the authorization routes. Token/error responses retain `no-referrer`; null and foreign origins remain rejected. The HTTP regression test now uses Chromium to click both Connect and Cancel and follows a real loopback callback, checks that no cross-origin referrer is sent, then exchanges the approved code and verifies MCP access/revocation. A manually supplied Origin header alone does not validate browser consent.

For this Spark's Codex/ChatGPT Work host, `ops/spark/property-mcp-bridge.mjs` offers the property tools over stdio and calls the same live endpoint. Start it with `node --env-file=/home/jelly/.config/tolley-mls/agent.env <deployed-checkout>/ops/spark/property-mcp-bridge.mjs`; register that command with `codex mcp add tolley-properties -- ...`. This avoids embedding a credential in shared configuration or putting one in a URL. Existing running conversations may need a new session to discover newly configured tools.

Official source logos were obtained from the public Heartland and MLS Grid sites: `https://www.heartlandmls.com/SiteImages/HeartlandMLS_Logo_Horizontal_Color.png` and `https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af71fc5e55cf70a4ea4207e_MLSGrid_final_rgb.png`. Required general source/date and DMCA wording was checked against MLS GRID IDX rules published by a participating MLS at `https://brokerrelations.canopyrealtors.com/mls-compliance-training/rules-regulations/`; the official resource index is `https://www.mlsgrid.com/resources`. The site identifies Marta at the professional email verified in broker correspondence. A received infringement notice must be forwarded to MLS GRID promptly, within the rule's 24-hour limit. No notice or other email was sent during setup.

The owner confirmed approved AI use; this implementation does not independently audit an assistant provider's contract or retention settings. Keep those settings consistent with the approved use. No training, embeddings, persistent assistant property corpus, unrestricted public credentials or directory submission is introduced.

## Validation

### December 3 client invitation update (v1.86)

Share `https://www.tolley.io/housing/agents`, optionally with `?app=chatgpt`, `claude`, `gemini`, `grok`, or `perplexity`. These links contain no credentials or preapproved grants. The page offers app-specific official setup links, copyable server details and invitation text, and email/text drafts that the owner sends. It does not install a plugin automatically; provider plan and workspace permissions still apply. Provider setup documentation was checked December 3; this is not evidence of a completed connection inside every provider account.

Anonymous OAuth requests now continue through `/housing/sign-in`. The customer requests a passwordless email link and returns to the original request, preserving state and PKCE. Verified-customer admission is automatic when enabled; the earlier explicit email allowlist is a compatibility path, not a requirement for every customer. The customer must still approve the OAuth consent screen. Blocked accounts, MFA requirements and impersonation restrictions remain enforced.

The first inbox verification atomically invalidates passwords and sessions created before mailbox ownership was proved, including a concurrent verification attempt. Already-verified accounts retain their passwords. Customers who need a password after first verification can use the existing password-reset flow. Housing email requests use email/IP rate limits; continuation paths are restricted to the housing flow.

Additional validation: `tests/housing-connect-browser.mjs` checks all five choices, copy/share actions, keyboard navigation, 320/390px layouts, themes, denied clipboard access and server-rendered instructions. `tests/housing-sign-in.test.ts` checks exact continuation preservation and rejected destinations. `tests/housing-email-onboarding.mjs` uses only the disposable database and loopback SMTP on port 25359; set `HOUSING_TEST_LOOPBACK_SMTP=1` and use the local app at `http://localhost:3059`. It covers actual Auth.js email redemption, new/existing accounts, switched identity, expired links, blocked users, concurrent verification, and invalidated earlier passwords/cookies. No customer email is sent by these tests. The existing OAuth browser regression covers consent, code exchange, MCP calls and revocation separately.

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

### Street-map coordinate publisher rollout

Deploy and verify the website revision that accepts both the original listing payload and the optional `coordinates` field first. The previous strict reader rejects the additional field. Record the exact deployed Git SHA from the production deployment and the current runtime SHA for rollback. The Spark projector uses a detached checkout at `/home/jelly/tolley-property-runtime`. Run the following on Spark as the service user after setting `DEPLOYED_SHA` to the full reviewed production commit.

```bash
(
  set -eu
  runtime=/home/jelly/tolley-property-runtime
  : "${DEPLOYED_SHA:?Set the full Git SHA of the verified production deployment}"
  [[ "$DEPLOYED_SHA" =~ ^[0-9a-f]{40}$ ]]
  git -C "$runtime" fetch origin main
  previous_sha="$(git -C "$runtime" rev-parse HEAD)"
  printf '%s\n' "$previous_sha"
  git -C "$runtime" merge-base --is-ancestor "$DEPLOYED_SHA" FETCH_HEAD
  flock --exclusive --timeout 90 /home/jelly/mls-grid/state/worker.lock bash -eu -c '
    cd "$1"
    test -z "$(git status --porcelain)"
    if git symbolic-ref -q HEAD >/dev/null; then exit 1; fi
    test "$(git rev-parse HEAD)" = "$3"
    git switch --detach "$2"
    test "$(git rev-parse HEAD)" = "$2"
  ' _ "$runtime" "$DEPLOYED_SHA" "$previous_sha"
  systemctl --user is-active mls-grid-sync.timer
  systemctl --user start mls-grid-sync.service
)
```

The old runtime can be a pre-squash implementation commit rather than an ancestor of main. Verify the target against fetched main and recheck the recorded current SHA under the checkout lock, as above. The normal service runs the replica worker, analyst, then the projector. Waiting for the next scheduled cycle also works. With an already complete, fresh replica, running `python3 ops/spark/export-public-properties.py` directly from the updated runtime reprojects that same checkpoint without another replication cycle. The worker and exporter independently acquire the same nonblocking file lock. Release the checkout lock before starting a cycle. The exporter requires a complete fresh checkpoint and can invalidate an unhealthy feed. The service ignores the exporter exit code, so verify database publication separately. Run this aggregate-only check in the pinned runtime.

```bash
cd /home/jelly/tolley-property-runtime
node --env-file=/home/jelly/.config/tolley-mls/publication.env --input-type=module <<'JS'
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
try {
  console.table(await db.publicPropertyFeed.findMany({
    select: { checkedAt: true, publishedAt: true, available: true, recordCount: true }
  }));
  console.table(await db.$queryRaw`
    SELECT count(*)::integer AS total,
      count(*) FILTER (WHERE jsonb_typeof(payload->'coordinates') = 'object')::integer AS mapped
    FROM "PublicProperty"
  `);
} finally {
  await db.$disconnect();
}
JS
```

Confirm an available feed, a fresh checkpoint, a publication time after rollout, and a positive mapped count. Some eligible homes have no usable point and remain searchable. Open one city map on the deployed website and verify a selectable home with listing attribution. For rollback, keep the dual-format site live while restoring the recorded previous detached publisher SHA under the same checkout lock, then run the service and verify that every row has dropped the field (`SELECT count(*) FROM "PublicProperty" WHERE payload ? 'coordinates'` must return zero) before restoring an older strict reader.

December 3, 2026 rollout: production v1.88 (`6a57f542b3569fbcf8fff7e252b5c0dd54df5c2a`, deployment `dpl_3E11bVSKMQiyeLHeGBxy8AFPvyPg`) was Ready before the runtime moved from `d005cb6f46aadee62359798aceec4a4ee0da34ce`. The direct exporter republished the complete 17:19:49 UTC checkpoint at 17:21:53 UTC: 10,788 eligible listings, 9,865 usable coordinate objects. No migration was needed, and the existing MLS sync timer remained active. These counts are dated rollout evidence, not a promise of today's inventory. Both video publishing timers remained disabled.
