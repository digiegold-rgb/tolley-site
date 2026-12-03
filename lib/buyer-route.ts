import type { RoutePreferences } from "./buyer-workspace";

type RouteOptions = {
  address:string;destination:string;route:RoutePreferences;scheduledEpoch?:number;key:string;operationId:string;
};
export async function meteredRouteEstimate(
  {address,destination,route,scheduledEpoch,key,operationId}:RouteOptions,
  reserve:(service:string,operationId:string,maxCents:number)=>Promise<boolean>,
  fetcher:typeof fetch=fetch,
) {
    // The legacy Matrix endpoint interprets a pipe as another billable origin/destination.
    if ([address,destination].some(point=>point.includes("|"))) return null;
    const args=new URLSearchParams({origins:route.direction==="return"?destination:address,destinations:route.direction==="return"?address:destination,mode:route.mode,key});
    if (route.time) args.set(route.timing==="leave"?"departure_time":"arrival_time",String(scheduledEpoch));
    else if (route.mode==="driving" || route.mode==="transit") args.set("departure_time","now");
    // One element per click. Conservatively reserve five cents, including failed provider attempts.
    if (!await reserve("google-distance-matrix",operationId,5)) return null;
    const res=await fetcher("https://maps.googleapis.com/maps/api/distancematrix/json?"+args,{cache:"no-store",signal:AbortSignal.timeout(8000)});
    if (!res.ok) return null;
    const body=await res.json();
    const leg=body.rows?.[0]?.elements?.[0];
    const seconds=leg?.duration_in_traffic?.value ?? leg?.duration?.value;
    if (body.status!=="OK" || leg?.status!=="OK" || !Number.isFinite(leg.distance?.value) || leg.distance.value<0 || !Number.isFinite(seconds) || seconds<0) return null;
    return {miles:Number((leg.distance.value/1609.344).toFixed(1)),minutes:Math.round(seconds/60),checkedAt:new Date().toISOString()};
}
