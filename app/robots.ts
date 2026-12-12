import { publicOfferings } from "@/lib/discovery";
import type { MetadataRoute } from "next";
import { ADMIN_ROUTES } from "@/lib/agent-manifest";

const BASE = "https://www.tolley.io";

export const dynamic = "force-dynamic";

/**
 * Dynamic robots.txt. Replaces public/robots.txt.
 *
 * Public surface: open to all bots, including AI training crawlers, on every
 * public page. Private app routes and APIs remain excluded, with exact
 * exceptions for the public OpenAPI document and agent index.
 *
 * Each AI bot of interest is named explicitly so policy is explicit and
 * auditable, even though `User-agent: *` covers them.
 */
export default function robots(): MetadataRoute.Robots {
  // ADMIN_ROUTES (owner consoles) + every auth-gated app surface. Before this
  // list, ~120 dashboard/login-wall pages were crawlable and diluted the crawl
  // budget of the ~85 real marketing pages. Public marketing roots (/vater,
  // /shop, /drive, /leads/pricing…) stay allowed — only app internals block.
  const internalDisallow = [
    "/api/",
    // Licensed records are queried through controlled tools, not bulk indexed.
    "/housing/search",
    "/housing/map",
    "/housing/property/",
    "/hq",
    "/chat",
    "/action",
    "/tv",
    "/heat$",
    "/stream",
    "/stock",
    "/research",
    "/signature",
    "/food/",
    "/shop/dashboard",
    "/shop/manage",
    "/leads/tools",
    "/shop/admin",
    "/drive/dashboard",
    "/drive/driver",
    "/drive/admin",
    "/pools/admin",
    "/rentals/admin",
    "/wd/admin",
    "/vater/youtube",
    "/vater/budget",
    "/vater/chat",
    "/video/edit",
    "/video/studio",
    "/junkinjays/analytics",
    "/start/analytics",
    "/leads/dashboard",
    "/leads/clients",
    "/leads/admin",
    "/leads/demo",
    "/leads/digest",
    "/leads/crm",
    "/leads/pipeline",
    "/leads/dossier",
    "/leads/settings",
    "/v/",
    "/demo/",
    "/biz/",
    "/settings",
    "/billing",
  ];
  const adminDisallow = [...ADMIN_ROUTES, ...internalDisallow];
  // End anchors prevent these exceptions from opening API subpaths.
  const publicAllow = ["/", "/api/openapi.json$", "/api/agent-index$", "/api/housing/property-capabilities$", "/api/v1/capabilities$", "/api/v1/knowledge$", "/api/v1/knowledge?*", "/api/v1/mcp$", ...publicOfferings().map(s => `/api/agent/${s.name}$`)];

  const aiBots = [
    "GPTBot",
    "ChatGPT-User",
    "OAI-SearchBot",
    "ClaudeBot",
    "Claude-SearchBot",
    "Claude-User",
    "anthropic-ai",
    "Claude-Web",
    "PerplexityBot",
    "Perplexity-User",
    "Google-Extended",
    "Applebot-Extended",
    "CCBot",
    "Bytespider",
    "DuckAssistBot",
    "Meta-ExternalAgent",
    "cohere-ai",
  ];

  return {
    rules: [
      { userAgent: "*", allow: publicAllow, disallow: adminDisallow },
      ...aiBots.map((ua) => ({ userAgent: ua, allow: publicAllow, disallow: adminDisallow })),
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
