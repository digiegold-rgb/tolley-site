# T-Agent / Shop separation — December 12, 2026

Release 1.112.2 incorporates current main caeae921. The first preview passed on fb9bb63f; the only merge conflict was the release-notes version. The original October checkout is preserved separately, including its unrelated invoice work.

Store management lives at `/shop/manage/inventory`. Eight former Shop dashboard routes and eight T-Agent commerce bookmarks redirect to fresh canonical Shop routes, preserving repeated query parameters and avoiding loops from cached permanent redirects. The current analytics implementation is preserved. Owner, MFA and impersonation guards remain on each page and layout; login callbacks preserve the requested management path and filters.

Commerce components and command entries are removed from T-Agent. The five workspace destinations, research directory (including Spark Live and Property intelligence), Snap & Know, and Unclaimed Funds remain. Pipeline and People expose specialized workflows; desktop/mobile navigation no longer includes the duplicate All features accordion. The current light/dark theme is preserved. The owner explicitly requested keeping Unclaimed Funds available while investigating its operation; no scan, claim, worker or outreach behavior changes.

Shop APIs, records and integrations are preserved; cache invalidation destinations now use Shop. Management routes are private, excluded from crawling and shop visitor analytics. No database migration is required.

## Validation

Clean `npm ci --ignore-scripts --no-audit --no-fund` succeeded from the current lockfile, resolving the stale checkout dependency problem without package or lockfile changes. T-Agent tools, navigation, guide, daily-use and theme suites pass. The tools suite covers both sets of commerce redirects, repeated query parameters, callback validation, owner/MFA/impersonation denials, directory/command separation and preserved Unclaimed Funds. Browser checks pass at 1440px and 390px with no horizontal overflow or runtime errors. All 13 discovery tests pass. Route inventory, theme coverage and link audit pass.

Full build and deployment evidence are recorded in the release PR. Rollback reverts the code/redirect changes without deleting business records or disconnecting selling platforms.
