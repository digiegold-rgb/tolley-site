/** Keep the assistant's exact state and PKCE query while limiting email continuation to housing. */
export function housingContinuation(value:unknown):string|null {
  if (typeof value!=="string" || value.length>7000 || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n#]/.test(value)) return null;
  const path=value.split("?")[0];
  return ["/housing/connect","/api/property-oauth/authorize","/housing/agents","/housing/compare"].includes(path) ? value : null;
}
