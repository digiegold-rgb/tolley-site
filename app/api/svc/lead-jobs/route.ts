import {prisma} from '@/lib/prisma';
import {serviceAuth} from '@/lib/leads/service-auth';
import {response,failure} from '@/lib/leads/service-http';
export async function POST(req:Request){try{
 const key=await serviceAuth(req,'enrich:write');
 const jobs=await prisma.$queryRaw<{id:string;leadId:string;input:unknown}[]>`
 UPDATE "LeadIntelligenceJob" SET status='running',attempts=attempts+1,"leaseUntil"=now()+interval '5 minutes',"updatedAt"=now()
 WHERE id IN (SELECT id FROM "LeadIntelligenceJob" WHERE "subscriberId"=${key.subscriberId} AND attempts<3
 AND (status='pending' OR (status='running' AND "leaseUntil"<now())) ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING id,"leadId",input`;
 return response({job:jobs[0]||null});
}catch(e){return failure(e);}}
