/** T-Agent uses the real login even when a Jelly Studio tab is selected. */
export function isTAgentRequest(pathname: string) {
  return ["/leads", "/api/leads", "/api/unclaimed"].some(prefix => pathname === prefix || pathname.startsWith(prefix + "/"));
}
