export const OWNER_TOOLS = [
  { slug: "property-intelligence", legacy: null, label: "Property intelligence", group: "Seller research", description: "Explore county inventory, save investor searches and link verified properties to opportunities." },
  { slug: "spark", legacy: null, label: "Spark Live", group: "Seller research", description: "Watch Spark health, lead queues, recorded source checks, and research that needs your review." },
  { slug: "mls", legacy: null, label: "Live MLS research", group: "Seller research", description: "Review private property captures, source evidence, and the signed-in browser's latest sweep." },
  { slug: "probate", legacy: "serpapi/probate", label: "Probate", group: "Seller research", description: "Review obituary and property evidence, then save an opportunity and its next step." },
  { slug: "distress", legacy: "serpapi/distress", label: "Distress signals", group: "Seller research", description: "Review public distress signals and bring approved opportunities into Today." },
  { slug: "neighborhoods", legacy: "serpapi/neighborhoods", label: "Neighborhood pages", group: "Marketing visibility", description: "Manage neighborhood landing pages, generated FAQs, and publication status." },
  { slug: "maps", legacy: "serpapi/maps", label: "Maps rankings", group: "Marketing visibility", description: "Track local business visibility in Google Maps results." },
  { slug: "ai-overview", legacy: "serpapi/ai-overview", label: "AI search visibility", group: "Marketing visibility", description: "Review recorded citations in AI search summaries." },
  { slug: "reviews", legacy: "reviews", label: "Review requests", group: "Marketing visibility", description: "Manage review requests and inspect their delivery status." },
] as const;

export function legacyToolDestination(slug: string, query: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  return `/leads/tools/${slug}${params.size ? `?${params}` : ""}`;
}
