import { authorizePropertyAgent, PROPERTY_RESPONSE_HEADERS, propertyErrorResponse } from "@/lib/property-access";
import { searchPublicProperties } from "@/lib/property-store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    await authorizePropertyAgent(request);
    const q = Object.fromEntries(new URL(request.url).searchParams);
    return Response.json(await searchPublicProperties(q), { headers: PROPERTY_RESPONSE_HEADERS });
  } catch (err) { return propertyErrorResponse(err); }
}
