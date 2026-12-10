import {prisma} from '@/lib/prisma';
import {serviceAuth} from '@/lib/leads/service-auth';
import {response,failure} from '@/lib/leads/service-http';
export async function GET(req:Request){try{
 const key=await serviceAuth(req,'leads:read');
 const rows=await prisma.$queryRaw<{id:string;name:string;metadata:unknown}[]>`SELECT l.id,l."ownerName" AS name,b.metadata FROM "Lead" l JOIN LATERAL (SELECT metadata FROM "CrmActivity" WHERE "subscriberId"=${key.subscriberId} AND "leadId"=l.id AND type='intelligence_brief' ORDER BY "createdAt" DESC,id DESC LIMIT 1) b ON true WHERE l."ownerSubscriberId"=${key.subscriberId} AND b.metadata->'brief'->>'role' IN ('buyer','both') AND EXISTS (SELECT 1 FROM "LeadIntelligenceJob" j WHERE j."subscriberId"=${key.subscriberId} AND j."leadId"=l.id AND j.status<>'suppressed') LIMIT 101`;
 if(rows.length>100)return response({error:'Buyer profile capacity exceeded'},503);
 return response({profiles:rows.map(r=>({leadId:r.id,name:r.name,brief:(r.metadata as {brief:unknown}).brief}))});
}catch(e){return failure(e);}}
