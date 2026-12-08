import {prisma} from '@/lib/prisma';
import {body,response,failure} from '@/lib/leads/service-http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {digest,serviceAuth} from '@/lib/leads/service-auth';
import {intakeSchema,phoneAnchor} from '@/lib/leads/intelligence-policy';
export async function GET(req:Request){try{
 const key=await serviceAuth(req,'leads:read');const q=new URL(req.url).searchParams;
 const phone=phoneAnchor(q.get('phone')||undefined),email=q.get('email')?.trim().toLowerCase();
 if(!phone&&!email)throw new PipelineError('Phone or email required',400);
 // Both supplied anchors must match; do not join unrelated people by either anchor.
 const lead=await prisma.lead.findFirst({where:{ownerSubscriberId:key.subscriberId,...(phone?{ownerPhone:phone}:{}),...(email?{ownerEmail:email}:{})},select:{id:true,ownerName:true,ownerPhone:true,ownerEmail:true,status:true}});
 return response({lead},lead?200:404);
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
 const key=await serviceAuth(req,'leads:write');const v=intakeSchema.parse(await body(req,12000));
 const idem=req.headers.get('idempotency-key');if(!idem||idem.length>150)throw new PipelineError('Idempotency-Key required',400);
 if(Date.parse(v.inquiryAt)>Date.now()+60000)throw new PipelineError('Future inquiry timestamp',400);
 const phone=phoneAnchor(v.phone),email=v.email?.toLowerCase();
 const id='intel:'+digest(key.subscriberId+':'+idem);const hash=digest(JSON.stringify(v));
 return response(await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${id}))`;
 const prior=await tx.$queryRaw<{leadId:string;inputHash:string}[]>`SELECT "leadId","inputHash" FROM "LeadIntelligenceJob" WHERE id=${id} AND "subscriberId"=${key.subscriberId}`;
 if(prior[0]){if(prior[0].inputHash!==hash)throw new PipelineError('Retry key content changed',409);return {leadId:prior[0].leadId,jobId:id,replayed:true};}
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${digest(key.subscriberId+':'+(phone||'')+':'+(email||''))}))`;
 const existing=await tx.lead.findFirst({where:{ownerSubscriberId:key.subscriberId,ownerName:{equals:v.name,mode:'insensitive'},...(phone?{ownerPhone:phone}:{}),...(email?{ownerEmail:email}:{}),createdAt:{gte:new Date(Date.now()-90*86400000)}}});
 const lead=existing||await tx.lead.create({data:{ownerSubscriberId:key.subscriberId,ownerName:v.name,ownerPhone:phone,ownerEmail:email,source:v.source}});
 await tx.$executeRaw`INSERT INTO "LeadIntelligenceJob" (id,"subscriberId","leadId","inputHash",input) VALUES (${id},${key.subscriberId},${lead.id},${hash},${JSON.stringify({...v,phone,email})}::jsonb)`;
 await tx.crmActivity.create({data:{id,subscriberId:key.subscriberId,leadId:lead.id,type:'intelligence_inquiry',title:'Real estate inquiry received',metadata:{source:v.source,sourceRef:v.sourceRef,inquiryAt:v.inquiryAt,serviceKeyId:key.id}}});
 await tx.crmTask.upsert({where:{id:id+':respond'},create:{id:id+':respond',subscriberId:key.subscriberId,leadId:lead.id,type:'follow_up',title:'Respond to '+v.name,description:v.comments,priority:'high',dueDate:new Date()},update:{}});
 return {leadId:lead.id,jobId:id,replayed:false};
 }));
}catch(e){return failure(e);}}
