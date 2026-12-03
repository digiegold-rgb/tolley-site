import { meteredRouteEstimate } from "@/lib/buyer-route";
import { z } from "zod";
import { buyerHomeId, routePreferences } from "@/lib/buyer-workspace";
import { buyerRequestBody, buyerSameOrigin } from "@/lib/buyer-request";
import { verifiedBuyer } from "@/lib/buyer-workspace-store";
import { getPublicProperty } from "@/lib/property-store";
import { reserveHousingSpend } from "@/lib/housing-intelligence/budget";
import { consumeRateLimit } from "@/lib/rate-limit";

const input=z.object({
  requestId:z.uuid(),mlsId:buyerHomeId,destination:z.string().trim().min(1).max(160).regex(/^[^|\r\n]+$/),
  route:routePreferences, scheduledEpoch:z.number().int().positive().optional(),
}).strict();
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
const unavailable=()=>reply({error:"Route estimate unavailable. Open directions in Google Maps."},503);
export async function POST(request:Request) {
  if (!buyerSameOrigin(request)) return reply({error:"Invalid origin."},403);
  const userId=await verifiedBuyer();
  if (!userId) return reply({error:"Sign in with a verified account."},401);
  const key=process.env.GOOGLE_MAPS_API_KEY;
  if (!key || process.env.HOUSING_ROUTE_ESTIMATES_ENABLED!=="1") return unavailable();
  const parsed=input.safeParse(await buyerRequestBody(request,2048));
  if (!parsed.success) return reply({error:"Invalid route."},400);
  const {requestId,mlsId,destination,route,scheduledEpoch}=parsed.data;
  const now=Date.now()/1000;
  if (route.time && (!scheduledEpoch || scheduledEpoch<now || scheduledEpoch>now+2*86400)) return reply({error:"Choose a future time within two days."},400);
  if (route.time && (route.mode==="walking" || route.mode==="bicycling" || (route.timing==="arrive" && route.mode!=="transit"))) return reply({error:"Use Google Maps to explore this timing preference."},422);
  try {
    if (!(await consumeRateLimit("housing-route:"+userId,12,3600)).allowed) return reply({error:"Hourly route limit reached. Use Google Maps directions."},429);
    const listing=(await getPublicProperty({mlsId})).properties[0];
    if (!listing) return unavailable();
    const address=[listing.address,listing.city,listing.state,listing.zip].join(", ");
    const estimate=await meteredRouteEstimate({address,destination,route,scheduledEpoch,key,operationId:userId+":"+requestId},reserveHousingSpend);
    return estimate ? reply(estimate) : unavailable();
  } catch {return unavailable();}
}
