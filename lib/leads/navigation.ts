export function toolDestination(value: string | null) {
  if (!value || /[\\\r\n]/.test(value)) return "/leads/tools";
  try {
    const url = new URL(value, "https://tolley.invalid");
    if (url.origin !== "https://tolley.invalid" || !(url.pathname === "/leads/tools" || url.pathname.startsWith("/leads/tools/"))) return "/leads/tools";
    return url.pathname + url.search;
  } catch { return "/leads/tools"; }
}
export function pricingSelection(tier: unknown, interval: unknown) {
  return { tier: typeof tier === "string" && ["starter", "pro", "team"].includes(tier) ? tier : null,
    interval: interval === "annual" ? "annual" as const : "monthly" as const };
}
export function pricingDestination(tier: string, interval: string) {
  const selection = pricingSelection(tier, interval);
  return "/leads/pricing?" + new URLSearchParams({...(selection.tier ? {tier: selection.tier} : {}), interval: selection.interval});
}
