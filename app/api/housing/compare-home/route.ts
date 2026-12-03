import { buyerHomeId } from "@/lib/buyer-workspace";
import { propertyRateLimit, propertyErrorResponse, PROPERTY_RESPONSE_HEADERS } from "@/lib/property-access";
import { getPublicProperty } from "@/lib/property-store";

export const dynamic="force-dynamic";
export async function GET(request: Request) {
  try {
    const id=buyerHomeId.safeParse(new URL(request.url).searchParams.get("mlsId"));
    if (!id.success) return Response.json({error:"Invalid MLS number."},{status:400,headers:PROPERTY_RESPONSE_HEADERS});
    await propertyRateLimit(request.headers);
    const result=await getPublicProperty({mlsId:id.data});
    return Response.json({home:result.properties[0] ?? null},{headers:PROPERTY_RESPONSE_HEADERS});
  } catch (error) { return propertyErrorResponse(error); }
}
