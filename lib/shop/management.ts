export const SHOP_TOOLS = [
  { slug: "inventory", legacy: "", label: "Inventory and sales", group: "Commerce", description: "Manage products, listings, repricing, and recorded sales." },
  { slug: "trends", legacy: "trends", label: "Trends and comparables", group: "Commerce", description: "Research product demand, compare prices, and evaluate margins." },
  { slug: "arbitrage", legacy: "arbitrage", label: "Arbitrage", group: "Commerce", description: "Review sourcing opportunities and create product drafts." },
  { slug: "affiliates", legacy: "affiliates", label: "Affiliate links", group: "Commerce", description: "Manage affiliate links and review their recorded performance." },
  { slug: "amazon-subtags", legacy: "amazon-subtags", label: "Amazon tracking", group: "Commerce", description: "Manage tracking IDs and attributed Amazon links." },
  { slug: "analytics", legacy: "analytics", label: "Business analytics", group: "Business operations", description: "Review sales, imported revenue, visitors, click quality, and service health." },
  { slug: "revenue", legacy: "tools/revenue", label: "Revenue imports", group: "Business operations", description: "Import sales workbooks and review existing import results." },
  { slug: "connections", legacy: "tools", label: "Connections and bulk tools", group: "Business operations", description: "Manage selling-platform connections, blocked items, and bulk listing actions." },
] as const;

export function shopToolDestination(slug: string, query: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  return `/shop/manage/${slug}${params.size ? `?${params}` : ""}`;
}

/** Keep login callbacks within the private Shop management workspace. */
export function shopManagementDestination(value: string | null) {
  if (!value || /[\\\r\n]/.test(value)) return "/shop/manage/inventory";
  try {
    const url = new URL(value, "https://tolley.invalid");
    if (url.origin !== "https://tolley.invalid" || !(url.pathname === "/shop/manage" || url.pathname.startsWith("/shop/manage/"))) return "/shop/manage/inventory";
    return url.pathname + url.search;
  } catch { return "/shop/manage/inventory"; }
}
