import { authorizePropertyAgent, PROPERTY_RESPONSE_HEADERS, propertyErrorResponse } from "@/lib/property-access";
import { getPublicProperty } from "@/lib/property-store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    await authorizePropertyAgent(request);
    return Response.json(await getPublicProperty(Object.fromEntries(new URL(request.url).searchParams)), { headers: PROPERTY_RESPONSE_HEADERS });
  } catch (err) { return propertyErrorResponse(err); }
}
