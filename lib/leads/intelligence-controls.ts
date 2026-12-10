import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/prisma';
import {PipelineError} from '@/lib/foreclosure/policy';
import {anchorHashes,assertNotSuppressed} from './intelligence-suppression';
import {factSchema,briefText} from './intelligence-policy';
export const controlSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('review'),activityId:z.string().max(200),decision:z.enum(['confirmed','no_match']),factIndexes:z.array(z.number().int().min(0).max(39)).max(8),evidence:z.string().trim().min(10).max(500)}).strict(),
 z.object({action:z.literal('retry'),jobId:z.string().max(200)}).strict(),
 z.object({action:z.literal('suppress'),leadId:z.string().max(200)}).strict(),
]);
export async function controlIntelligence(subscriberId:string,ownerId:string,v:z.infer<typeof controlSchema>){
 return prisma.$transaction(async tx=>{
 if(v.action==='review'){
 const a=await tx.crmActivity.findFirst({where:{id:v.activityId,subscriberId,type:'intelligence_brief'}});
 if(!a||!a.leadId)throw new PipelineError('Brief unavailable',404);
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+subscriberId+':'+a.leadId}))`;
 const currentLead=await tx.lead.findFirstOrThrow({where:{id:a.leadId,ownerSubscriberId:subscriberId}});
 await assertNotSuppressed(tx,subscriberId,currentLead.ownerPhone,currentLead.ownerEmail);
 const m=a.metadata as {brief:Prisma.InputJsonObject;candidates:z.infer<typeof factSchema>[]};
 const facts=v.decision==='confirmed'?[...new Set(v.factIndexes)].map(i=>({...factSchema.parse(m.candidates[i]),confidence:'confirmed',value:briefText(factSchema.parse(m.candidates[i]).value,24)})):[];
 const latest=await tx.crmActivity.findFirst({where:{subscriberId,leadId:a.leadId,type:'intelligence_brief'},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 const current=(latest?.metadata as {brief?:Prisma.InputJsonObject})?.brief||m.brief;
 const brief={...current,version:Number(current.version||1)+1,identity:v.decision,facts};
 await tx.crmActivity.create({data:{subscriberId,leadId:a.leadId,clientId:a.clientId,type:'intelligence_brief',title:'Owner-reviewed pre-call brief',metadata:{brief,candidates:m.candidates,review:{ownerId,evidence:v.evidence,sourceActivityId:a.id,at:new Date().toISOString()}}}});
 return {saved:true};
 }
 if(v.action==='retry'){
 const jobs=await tx.$queryRaw<{leadId:string;status:string;leaseUntil:Date|null}[]>`SELECT "leadId",status,"leaseUntil" FROM "LeadIntelligenceJob" WHERE id=${v.jobId} AND "subscriberId"=${subscriberId} FOR UPDATE`;
 const j=jobs[0];if(!j||j.status==='complete'||j.status==='suppressed'||(j.leaseUntil&&j.leaseUntil>new Date()))throw new PipelineError('Job is complete, suppressed or still running',409);
 const lead=await tx.lead.findFirstOrThrow({where:{id:j.leadId,ownerSubscriberId:subscriberId}});
 await assertNotSuppressed(tx,subscriberId,lead.ownerPhone,lead.ownerEmail);
 await tx.$executeRaw`UPDATE "LeadIntelligenceJob" SET status='pending',attempts=0,"leaseUntil"=NULL,"updatedAt"=now() WHERE id=${v.jobId}`;
 await tx.crmActivity.create({data:{subscriberId,leadId:j.leadId,type:'intelligence_recovery',title:'Owner retried interrupted research',metadata:{ownerId,jobId:v.jobId}}});
 return {saved:true};
 }
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+subscriberId+':'+v.leadId}))`;
 const lead=await tx.lead.findFirst({where:{id:v.leadId,ownerSubscriberId:subscriberId}});if(!lead)throw new PipelineError('Lead unavailable',404);
 for(const hash of anchorHashes(lead.ownerPhone,lead.ownerEmail))await tx.$executeRaw`INSERT INTO "LeadResearchSuppression" (id,"subscriberId","anchorHash") VALUES (${randomUUID()},${subscriberId},${hash}) ON CONFLICT DO NOTHING`;
 await tx.$executeRaw`UPDATE "LeadIntelligenceJob" SET status='suppressed',input='{}'::jsonb,"leaseUntil"=NULL,"updatedAt"=now() WHERE "leadId"=${lead.id} AND "subscriberId"=${subscriberId}`;
 await tx.crmActivity.deleteMany({where:{subscriberId,leadId:lead.id,type:'intelligence_brief'}});
 await tx.crmActivity.create({data:{subscriberId,leadId:lead.id,type:'intelligence_suppressed',title:'Research removed and future enrichment blocked',metadata:{ownerId}}});
 return {saved:true};
 });
}
