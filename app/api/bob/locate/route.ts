import {z} from 'zod';
import {buyerRequestBody,buyerSameOrigin} from '@/lib/buyer-request';
import {rateLimitByIp,consumeRateLimit} from '@/lib/rate-limit';
const input=z.object({address:z.string().trim().min(5).max(240)}).strict();
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}});
export async function POST(request:Request){
 if(!buyerSameOrigin(request))return reply({error:'Invalid origin'},403);
 const parsed=input.safeParse(await buyerRequestBody(request,1024));if(!parsed.success)return reply({error:'Enter a complete address.'},400);
 try{
  const limited=await rateLimitByIp(request,'bob-locate',20,3600);if(limited)return limited;
  if(!(await consumeRateLimit('bob-locate-global',200,3600)).allowed)return reply({error:'Map lookup is busy. Try later.'},429);
  const query=new URLSearchParams({address:parsed.data.address,benchmark:'Public_AR_Current',format:'json'});
  const response=await fetch('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?'+query,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error();const data=await response.json();
  const matches=z.array(z.object({matchedAddress:z.string().max(300),coordinates:z.object({x:z.number().min(-97).max(-92),y:z.number().min(37).max(41)})})).safeParse(data.result?.addressMatches);
  if(!matches.success||matches.data.length!==1)return reply({error:'No unique KC-area match. Include city, state and ZIP, or place the pin manually.'},422);
  const m=matches.data[0];return reply({address:m.matchedAddress,location:{lat:m.coordinates.y,lng:m.coordinates.x,method:'census'}});
 }catch{return reply({error:'Address lookup is unavailable. You can place the pin manually.'},503);}
}
