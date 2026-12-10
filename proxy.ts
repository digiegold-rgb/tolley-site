import { isTAgentRequest } from "@/lib/leads/request-scope";
import { captureAttribution } from "@/lib/discovery-attribution";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { isAgentRequest } from "@/lib/agent-detection";

import { isRetiredSitePath } from "@/lib/retired-sites";

const PAGE_GUARDS = ["/agents", "/settings", "/admin", "/results"];
const API_GUARDS = ["/api/agents", "/api/admin", "/api/results"];

/**
 * Studio-only collaborators (VATER_STUDIO_ALLOWLIST_EMAILS, minus anyone who
 * is also a site/vater admin) are confined to Jelly Studio. They may reach
 * these prefixes and nothing else on tolley.io.
 */
const STUDIO_ONLY_ALLOWED = [
  "/services/agent",
  "/api/company",
  "/api/v1",
  "/animate",
  // Listing Studio front door (lib/vater/product.ts STUDIO_HOME.realestate).
  "/realestateanimated",
  // Whole /api/vater tree: the studio Shell calls youtube, billing, voices,
  // topic, pipeline-status, social-accounts, chat and autopilot. The
  // owner-only subtrees under it (budget/*, observer/*, rss) keep their own
  // requireVaterAdminApiSession guard, which studio-only accounts fail — so
  // middleware is not the only thing standing between them and Plaid data.
  "/api/vater",
  "/api/analytics/video",
  "/api/auth",
  "/login",
  "/logout",
];

/**
 * Owner-only subtrees, denied even though they sit under an allowed prefix.
 * These already enforce requireVaterAdminApiSession at the route layer; this
 * is a second, independent lock on the financial data specifically.
 */
const STUDIO_ONLY_DENIED = [
  "/api/vater/direct/runner",
  "/api/vater/budget",
  "/api/vater/observer",
  "/api/vater/rss",
  "/vater",
];

/**
 * Admin "view as user" cookie. Duplicated from lib/vater/acting-as.ts on
 * purpose — importing that module here would drag node:crypto and
 * next/headers into the edge bundle. Only the NAME is needed here; the
 * signature is verified server-side in auth.ts. Keep the two in sync.
 */
const VIEW_AS_COOKIE = "jelly_view_as";

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

/** Edge-safe copy of isStudioOnlyEmail — lib/admin-auth.ts can't run here. */
function isStudioOnly(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  const inList = (name: string) =>
    (process.env[name] || "")
      .split(",")
      .map(normalizeEmail)
      .filter(Boolean)
      .includes(normalized);

  if (inList("ADMIN_ALLOWLIST_EMAILS") || inList("ADMIN_ALLOWLIST")) return false;
  if (inList("VATER_ADMIN_ALLOWLIST_EMAILS")) return false;
  return inList("VATER_STUDIO_ALLOWLIST_EMAILS");
}
const authSecret =
  process.env.AUTH_SECRET ||
  (process.env.NODE_ENV !== "production"
    ? "dev-only-secret-change-before-production"
    : undefined);

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/Bob") {
    const url = request.nextUrl.clone(); url.pathname = "/bob";
    return NextResponse.redirect(url, 308);
  }

  // Accept the printed /PC address without a case-insensitive redirect loop.
  if (pathname === '/PC') {
    const url = request.nextUrl.clone();
    url.pathname = '/pc';
    return NextResponse.redirect(url, 308);
  }

  // Return before auth and page rendering, including nested routes and RSC requests.
  // The matcher leaves static assets available to other sites that share them.
  if (isRetiredSitePath(pathname)) {
    return new NextResponse(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page removed</title></head><body><main><h1>This page has been removed.</h1><p>This site is no longer available.</p><a href="/">Visit Tolley.io</a></main></body></html>',
      {
        status: 410,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Robots-Tag": "noindex",
          "Cache-Control": "public, max-age=0, s-maxage=3600",
        },
      },
    );
  }

  // Agent detection — log AI agent traffic
  const ua = request.headers.get("user-agent") ?? undefined;
  const accept = request.headers.get("accept") ?? undefined;
  const { isAgent, agentName } = isAgentRequest(ua, accept);
  if (isAgent) {
    console.log(
      `[agent-detect] ${agentName} hit ${pathname} from ${request.headers.get("x-forwarded-for") ?? "unknown"}`
    );
  }

  const isPageProtected = PAGE_GUARDS.some((prefix) => pathname.startsWith(prefix));
  const isApiProtected = API_GUARDS.some((prefix) => pathname.startsWith(prefix));
  const secureCookie = request.nextUrl.protocol === "https:";
  const cookieName = secureCookie
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";

  // The matcher is site-wide so studio-only confinement can be enforced
  // everywhere. Decoding the JWT is the expensive part, so skip it entirely
  // for anonymous traffic (the overwhelming majority) unless the path is one
  // of the guarded prefixes that needs an auth decision anyway.
  const hasSessionCookie = Boolean(request.cookies.get(cookieName));
  const needsToken = hasSessionCookie || isPageProtected || isApiProtected;
  const token = needsToken
    ? await getToken({ req: request, secret: authSecret, cookieName })
    : null;
  const isAuthenticated = Boolean(token?.sub);

  // Studio-only collaborators: everything outside Jelly Studio is off-limits.
  if (isAuthenticated && isStudioOnly(token?.email as string | undefined)) {
    const matches = (prefix: string) =>
      pathname === prefix || pathname.startsWith(`${prefix}/`);
    const allowed =
      STUDIO_ONLY_ALLOWED.some(matches) && !STUDIO_ONLY_DENIED.some(matches);
    if (!allowed) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      return NextResponse.redirect(new URL("/animate", request.url));
    }
  }

  /* "View as user" is READ-ONLY, enforced here (2026-08-15).
   *
   * The admin support session in lib/vater/acting-as.ts swaps who the app
   * thinks you are. Without this block, a support session could spend the
   * customer's credits, rename their project, publish to their channel or
   * touch their Stripe setup — under their identity, with the audit trail
   * pointing at them.
   *
   * PRESENCE of the cookie is enough to block; no signature check happens
   * here. That is the safe direction (over-blocking a write costs a 403, and
   * an unsigned cookie grants nothing anyway because auth.ts refuses to
   * honour it) and it keeps middleware free of node:crypto. */
  if (
    request.method !== "GET" &&
    request.cookies.get(VIEW_AS_COOKIE) &&
    (pathname.startsWith("/api/vater") || pathname.startsWith("/api/stripe") || isTAgentRequest(pathname))
  ) {
    return NextResponse.json(
      {
        error: "read-only while viewing as user",
        code: "VIEW_AS_READ_ONLY",
      },
      { status: 403 },
    );
  }

  if (pathname === "/api/ask" && request.method !== "POST") {
    return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
  }

  if ((isPageProtected || isApiProtected) && !isAuthenticated) {
    if (isApiProtected) {
      return NextResponse.json({ error: "LOGIN_REQUIRED" }, { status: 401 });
    }

    const callbackPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("callbackUrl", callbackPath);
    return NextResponse.redirect(redirectUrl);
  }

  const headers = new Headers(request.headers);
  // Server auth uses the actual route to keep Studio tabs out of T-Agent.
  // Always overwrite client input; this header is not a caller-selected scope.
  headers.set("x-tolley-pathname", pathname);
  headers.set("x-tolley-destination", pathname + request.nextUrl.search);
  if (
    (pathname === "/api/ask" || isApiProtected) &&
    !headers.has("x-request-id")
  ) {
    headers.set("x-request-id", crypto.randomUUID());
  }

  const response = NextResponse.next({ request: { headers } });
  // Preserve only approved landing facts from real document requests. No DB work
  // in proxy, no tracking of private pages, assets, bots or speculative prefetch.
  const publicLanding = /^\/(?:$|business|pc|repair|homes|cleanouts|net|estate|services|start|about|wd|shop|housing)(?:\/|$)/.test(pathname);
  if (publicLanding && request.method === "GET" && request.headers.get("accept")?.includes("text/html") && !request.headers.has("next-router-prefetch") && !request.headers.has("rsc") && !/bot|crawler|spider|preview/i.test(ua || "") && !isAuthenticated) {
    const attribution = captureAttribution(request.url, request.headers.get("referer") || "");
    if (!request.cookies.has("tolley_entry") || attribution.campaignSource || (attribution.referrerHost && attribution.browserSource !== "internal")) {
      response.cookies.set("tolley_entry", JSON.stringify({ at: Date.now(), attribution }), { path: "/", maxAge: 1800, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
    }
  }
  return response;
}

export const config = {
  // Site-wide, minus Next internals and static assets. Broadened from the old
  // per-prefix list so studio-only accounts can be confined on every route;
  // anonymous requests short-circuit before any JWT work (see above).
  matcher: [
    "/((?!monitoring|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|mp4|webm|woff|woff2|ttf|otf|css|js|map)$).*)",
  ],
};
