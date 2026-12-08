import {prisma} from '@/lib/prisma';
import {digest} from './service-auth';
import {PipelineError} from '@/lib/foreclosure/policy';
import {intakeSchema,intakePhone} from './intelligence-policy';
import {assertNotSuppressed} from './intelligence-suppression';
import {z} from 'zod';
export async function saveInbound(subscriberId:string,v:z.infer<typeof intakeSchema>,idem:string,serviceKeyId:string|null=null){
 const phone=intakePhone(v.phone),email=v.email?.toLowerCase();
 const id='intel:'+digest(subscriberId+':'+idem);const hash=digest(JSON.stringify(v));
 return await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${id}))`;
 const prior=await tx.$queryRaw<{leadId:string;inputHash:string}[]>`SELECT "leadId","inputHash" FROM "LeadIntelligenceJob" WHERE id=${id} AND "subscriberId"=${subscriberId}`;
 if(prior[0]){if(prior[0].inputHash!==hash)throw new PipelineError('Retry key content changed',409);return {leadId:prior[0].leadId,jobId:id,replayed:true};}
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${digest(subscriberId+':'+(phone||'')+':'+(email||''))}))`;
 await assertNotSuppressed(tx,subscriberId,phone,email);
 const existing=await tx.lead.findFirst({where:{ownerSubscriberId:subscriberId,ownerName:{equals:v.name,mode:'insensitive'},...(phone?{ownerPhone:phone}:{}),...(email?{ownerEmail:email}:{}),createdAt:{gte:new Date(Date.now()-90*86400000)}}});
 const lead=existing||await tx.lead.create({data:{ownerSubscriberId:subscriberId,ownerName:v.name,ownerPhone:phone,ownerEmail:email,source:v.source}});
 await tx.$executeRaw`INSERT INTO "LeadIntelligenceJob" (id,"subscriberId","leadId","inputHash",input) VALUES (${id},${subscriberId},${lead.id},${hash},${JSON.stringify({...v,phone:phone||undefined,email})}::jsonb)`;
 await tx.crmActivity.create({data:{id,subscriberId:subscriberId,leadId:lead.id,type:'intelligence_inquiry',title:'Real estate inquiry received',metadata:{source:v.source,sourceRef:v.sourceRef,inquiryAt:v.inquiryAt,serviceKeyId:serviceKeyId}}});
 await tx.crmTask.upsert({where:{id:id+':respond'},create:{id:id+':respond',subscriberId:subscriberId,leadId:lead.id,type:'follow_up',title:'Respond to '+v.name,description:v.comments,priority:'high',dueDate:new Date()},update:{}});
 return {leadId:lead.id,jobId:id,replayed:false};
 });
}
