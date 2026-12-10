<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## MLS Grid API access — December 10 suspension

The account-specific ceiling is **2 requests/second**, even though the provider's
generic warning/suspension tables list higher RPS. Read `~/mls-grid/OPERATIONS.md`
and check `~/mls-grid/state/API-PAUSED.json` before any MLS Grid network work.
The investor research worker must use the local replica only: do not supply its
service an MLS token or add direct listing-detail calls. A bounded listing count
is not rate limiting. All access using the dedicated replica credential must go
through `~/mls-grid/worker.py`, its shared lock, persistent usage ledger and pause.
Never probe a suspended token, bypass the pause, or clear it during automated
restarts. Preserve the incident hold until recovery is explicitly authorized. The Admin
Start confirmation is an explicit recovery authorization; deploying or testing
the Start control is not. Only the controlled replica/research schedules resume,
and only after the first sync succeeds. Legacy MLS writers remain disabled.
Run `python3 tests/investor-no-grid.py` and the offline tests under
`ops/spark/mls-grid/` when changing these paths.

## Live-stream work

Before stream changes, read `ops/stream/STREAM-AGENTS.md` and `ops/stream/OPERATIONS.md`. The latter is the shared operator handoff rendered at the owner-only `/stream/guide` and linked in HQ Docs. Check current state through `stream status`; dated documentation is not proof that a camera or platform is live.

# Tolley discovery and referral principles

For public-offering work, read `docs/discovery-rollout.md`. The internal flagship case is `/home/jelly/business-os/wins/2026-09-24-chatgpt-cleanouts.md`; the operating playbook is `/home/jelly/business-os/03-PLAYBOOKS/AI-DISCOVERY.md`. Keep that customer story internal.

- Register each offering through `lib/subsites.ts` and give it an explicit discovery disposition. Private applications and redirects must not become public offering entries.
- Keep service descriptions, provider contacts, prices, coverage, and next steps consistent with the product's source constants. A repository review is not live availability verification.
- Put essential facts in server-rendered public HTML. Maintain stable canonical URLs, working contact/intake actions, and sitemap coverage. Generate AI-facing summaries from the same facts.
- Preserve campaign, browser-referral, and customer-reported attribution separately. Calls may happen without a website visit. Show inquiry success only after saving the lead.
- Link related opportunities to the original lead. Count collected revenue once per receipt; an invitation approval or potential home sale is not earned revenue.
- Run the discovery tests and public-page health checks when changing these surfaces. Add meaningful unbranded prompts to the benchmark for new offerings.
- Record evidence and uncertainty. The ChatGPT referral is a customer-reported win; its exact retrieval source and causal code change are unknown. No particular file, schema tag, or crawl permission guarantees recommendations.

## Owner customer history

Read `docs/customer-history.md` before changing attribution, customer records or the selected-phone connector. Owner HQ customer history is available at `/api/hq/customers` under the existing owner/MFA gate. Retrieve saved evidence instead of treating conversational memory as a database. Do not merge customers from IP hashes, device labels or timing; keep probable links labeled. Phone import subscriptions are explicit per thread, and the connector has no send capability. Private customer facts and media keys must not be committed or published.
