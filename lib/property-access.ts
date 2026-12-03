import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { propertyAgentsEnabled, PropertyError } from "@/lib/property-store";
import { verifyPropertyOAuthToken, OAUTH_ISSUER } from "@/lib/property-oauth";

export const PROPERTY_RESPONSE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, noarchive, nosnippet", "Vary": "Authorization" };
export async function propertyRateLimit(headers: Headers, principal = "visitor") {
  const ip = headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const key = createHash("sha256").update(principal+":"+ip).digest("hex");
  const minute = await consumeRateLimit(`property:minute:${key}`,30,60);
  const day = await consumeRateLimit(`property:day:${key}`,300,86400);
  if (!minute.allowed || !day.allowed) throw new PropertyError("property_rate_limit",429);
}
export async function authorizePropertyAgent(request: Request) {
  if (!propertyAgentsEnabled()) throw new PropertyError("property_agent_access_not_enabled");
  const expected = process.env.PROPERTY_AGENT_ACCESS_TOKEN;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /,"") || "";
  if(!/^Bearer [A-Za-z0-9._~-]+$/.test(request.headers.get("authorization")||"")||supplied.length>512)throw new PropertyError("property_agent_credential_required",401);
  const staticValid=!!expected && expected.length>=32 && timingSafeEqual(createHash("sha256").update(supplied).digest(),createHash("sha256").update(expected).digest());
  const principal=staticValid?"agent":await verifyPropertyOAuthToken(supplied);
  if(!principal)throw new PropertyError("property_agent_credential_required",401);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new PropertyError("origin_not_allowed",403);
  await propertyRateLimit(request.headers,principal);
  // Global per-credential ceiling, including clients that rotate their IP.
  if (!(await consumeRateLimit("property:agent:daily",1000,86400)).allowed) throw new PropertyError("property_rate_limit",429);
}
export function propertyErrorResponse(err: unknown) {
  const known = err instanceof PropertyError;
  return Response.json({ error: known ? err.code : "property_feed_unavailable" }, { status: known ? err.status : 503,
    headers: { ...PROPERTY_RESPONSE_HEADERS, ...(known && err.status === 401 ? {"WWW-Authenticate":`Bearer resource_metadata="${OAUTH_ISSUER}/.well-known/oauth-protected-resource/api/property-mcp"`}:{}), ...(known && err.status === 429 ? { "Retry-After": "60" } : {}) } });
}
