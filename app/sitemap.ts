import { SHOP_VIDEO_WHERE } from "@/lib/shop-video-visibility";
import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { withPrismaTimeout } from "@/lib/prisma-url";
import { publicSubsites, SUBSITES } from "@/lib/subsites";
import { allBlogPosts } from "@/lib/growth/stories";

const BASE = "https://www.tolley.io";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

/**
 * App-Router sitemap. Powered by `lib/subsites.ts` so adding a subsite is one
 * file, not a sitemap edit. Auth-gated subsites are still listed (lower priority)
 * because their public manifest endpoints are agent-discoverable.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const blogPosts = await allBlogPosts();
  // Static pages have no authoritative per-page edit timestamp; omit rather than invent it.

  const priorityMap: Record<string, number> = {
    "/": 1.0,
    "/shop": 0.9,
    "/estate": 0.9,
    "/real-estate-agent": 0.9,
    "/rental": 0.8,
    "/wd": 0.7,
    "/agent": 0.9,
    "/animate": 0.9,
    "/food": 0.7,
    "/sales": 0.8,
    "/scan": 0.7,
    "/blog": 0.7,
    "/pools": 0.6,
    "/water": 0.6,
    "/vater": 0.5,
    "/net": 0.7,
  };

  const homeRoute: MetadataRoute.Sitemap[number] = {
    url: `${BASE}/`,
    changeFrequency: "weekly",
    priority: 1.0,
  };

  // Registry entries that must NOT be submitted to crawlers: /water is
  // noindex (contradictory signal), /crypto 301s into robots-blocked
  // /trading, and the rest render login walls — submitting them tells Google
  // the site is mostly auth-gated dashboards.
  const sitemapExclude = new Set([
    "/clean", "/circle", "/vater", "/advertising", "/real-estate-agent",
    "/water",
    "/crypto",
    "/agents",
    "/client",
    "/food",
    "/leads",
    "/scan",
    "/video",
    "/billing", "/results", "/signup", "/pricing", "/rentals",
  ]);

  const subsiteRoutes: MetadataRoute.Sitemap = SUBSITES.filter(
    (s) => !s.skipSitemap && !sitemapExclude.has(s.url) && s.discovery?.disposition !== "private" && s.discovery?.disposition !== "retired",
  ).map((s) => ({
    url: `${BASE}${s.url}`,
    changeFrequency:
      s.category === "marketing" || s.category === "product"
        ? ("weekly" as const)
        : ("monthly" as const),
    priority: priorityMap[s.url] ?? (s.status === "public" ? 0.5 : 0.3),
  }));

  // Curated extras not represented as standalone subsites
  const extras: MetadataRoute.Sitemap = [
    { url: `${BASE}/housing/sell`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/housing/agents`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/housing/property-terms`, changeFrequency: "monthly", priority: 0.2 },
    { url: `${BASE}/animate/demo`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/animate/beta`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/animate/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/animate/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/wd/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/wd/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/trailer/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/trailer/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/rental/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/estate/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/estate/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/estate/agreement`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/sales/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/shop/picks`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/game/classic`, changeFrequency: "monthly", priority: 0.3 },

    { url: `${BASE}/live/reselling`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/live/sell`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/services`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/leads/pricing`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/shop/disclosure`, changeFrequency: "yearly", priority: 0.3 },
    {
      url: `${BASE}/shop/guides/best-kitchen-gadgets-under-50`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    // Real content pages that were missing while login walls got submitted.
    { url: `${BASE}/shop/haul`, changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE}/shop/reviews`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${BASE}/shop/sold`, changeFrequency: "weekly", priority: 0.4 },
    { url: `${BASE}/services/agent`, changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE}/estate/our-work`, changeFrequency: "weekly", priority: 0.8 },
    // Public cleanout legal pages. /cleanouts/payment is an unlisted noindex lookup and stays out.
    { url: `${BASE}/cleanouts/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/cleanouts/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/sms-terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/tools/missed-call-calculator`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/tools/lead-follow-up-audit`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/tools/digital-presence-audit`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/tools/phone-presence-audit`, changeFrequency: "monthly", priority: 0.6 },
  ];

  // Blog posts — 10 static articles that were invisible to crawlers.
  const blogRoutes: MetadataRoute.Sitemap = blogPosts.map((p) => ({
    url: `${BASE}/blog/${p.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  // Estate sale pages (public teasers; addresses stay gated by publish time).
  const estateSales = await withPrismaTimeout(
    prisma.estateSale
      .findMany({
        where: { status: { in: ["upcoming", "live", "done"] } },
        select: { slug: true, updatedAt: true },
      })
      .catch(() => []),
    [],
  );

  const estateRoutes: MetadataRoute.Sitemap = estateSales.map((s) => ({
    url: `${BASE}/estate/sales/${s.slug}`,
    lastModified: s.updatedAt,
    changeFrequency: "daily" as const,
    priority: 0.8,
  }));

  // Shop product pages — listed items only (sold pages stay live for old FB
  // deep-links but don't need crawl budget).
  const products = await withPrismaTimeout(
    prisma.product
      .findMany({
        where: {
          status: "listed",
          listings: { some: { platform: "shop", status: "active" } },
          imageUrls: { isEmpty: false },
        },
        select: { id: true, updatedAt: true },
      })
      .catch(() => []),
    [],
  );

  const productRoutes: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${BASE}/shop/${p.id}`,
    lastModified: p.updatedAt,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const neighborhoods = await withPrismaTimeout(
    prisma.neighborhoodPage
      .findMany({
        where: { published: true },
        select: { slug: true, generatedAt: true, updatedAt: true },
      })
      .catch(() => []),
    [],
  );

  const neighborhoodRoutes: MetadataRoute.Sitemap = neighborhoods.map((n) => ({
    url: `${BASE}/real-estate-agent/${n.slug}`,
    lastModified: n.generatedAt ?? n.updatedAt,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  if (neighborhoods.length > 0) extras.push({ url: `${BASE}/real-estate-agent`, changeFrequency: "weekly", priority: 0.9 });
  const videoCount = await withPrismaTimeout(prisma.product.count({
    where: SHOP_VIDEO_WHERE,
  }).catch(() => 0), 0);
  if (videoCount > 0) extras.push({ url: `${BASE}/shop/videos`, changeFrequency: "weekly", priority: 0.6 });

  // Use publicSubsites for log so we don't surprise builds
  void publicSubsites;

  const guides = await withPrismaTimeout(prisma.companyCapability.findMany({
    where: { status: "published" }, select: { id: true, updatedAt: true }, take: 500,
  }).catch(() => []), []);

  return [
    homeRoute,
    ...subsiteRoutes,
    ...extras,
    ...blogRoutes,
    ...estateRoutes,
    ...productRoutes,
    ...neighborhoodRoutes,
    ...guides.map(g => ({ url: `${BASE}/services/agent/${encodeURIComponent(g.id)}`, lastModified: g.updatedAt, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
