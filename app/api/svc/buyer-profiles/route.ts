import {anchorHashes} from '@/lib/leads/intelligence-suppression';
import {investorMandate} from '@/lib/leads/investor-mandate';
import {prisma} from '@/lib/prisma';
import {serviceAuth} from '@/lib/leads/service-auth';
import {response,failure} from '@/lib/leads/service-http';
export async function GET(req:Request){try{
 const key=await serviceAuth(req,'leads:read');
 const rows=await prisma.$queryRaw<{id:string;name:string;phone:string|null;email:string|null;briefId:string;metadata:unknown}[]>`SELECT l.id,l."ownerName" AS name,l."ownerPhone" AS phone,l."ownerEmail" AS email,b.id AS "briefId",b.metadata FROM "Lead" l JOIN LATERAL (SELECT id,metadata FROM "CrmActivity" WHERE "subscriberId"=${key.subscriberId} AND "leadId"=l.id AND type='intelligence_brief' ORDER BY "createdAt" DESC,id DESC LIMIT 1) b ON true WHERE l."ownerSubscriberId"=${key.subscriberId} AND b.metadata->'brief'->>'role' IN ('buyer','both') AND EXISTS (SELECT 1 FROM "LeadIntelligenceJob" j WHERE j."subscriberId"=${key.subscriberId} AND j."leadId"=l.id AND j.status<>'suppressed') LIMIT 101`;
 if(rows.length>100)return response({error:'Buyer profile capacity exceeded'},503);
 const blocked=await prisma.$queryRaw<{anchorHash:string}[]>`SELECT "anchorHash" FROM "LeadResearchSuppression" WHERE "subscriberId"=${key.subscriberId}`;
 const hashes=new Set(blocked.map(r=>r.anchorHash));
 return response({profiles:rows.filter(r=>!anchorHashes(r.phone,r.email).some(h=>hashes.has(h))).map(r=>({leadId:r.id,name:r.name,briefId:r.briefId,brief:(r.metadata as {brief:unknown}).brief,researchMandate:investorMandate((r.metadata as {brief:Parameters<typeof investorMandate>[0]}).brief)}))});
}catch(e){return failure(e);}}
