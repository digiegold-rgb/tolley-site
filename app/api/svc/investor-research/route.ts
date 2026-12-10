import {prisma} from '@/lib/prisma';
import {serviceAuth} from '@/lib/leads/service-auth';
import {body,response,failure} from '@/lib/leads/service-http';
import {investorReportSchema,currentMandate,readInvestorReport} from '@/lib/leads/investor-research';
import {assertNotSuppressed} from '@/lib/leads/intelligence-suppression';
import {PipelineError} from '@/lib/foreclosure/policy';
export async function GET(req:Request){try{
 const key=await serviceAuth(req,'brief:read');const leadId=new URL(req.url).searchParams.get('leadId');
 if(!leadId)throw new PipelineError('leadId required',400);
 const result=await readInvestorReport(key.subscriberId,leadId);
 return response({leadId,name:result.lead.ownerName,mandate:result.mandate,report:result.report,notice:result.notice});
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
 const key=await serviceAuth(req,'research:write');const input=investorReportSchema.parse(await body(req,250000));
 if([input.generatedAt,input.replicaAt].some(t=>Date.parse(t)>Date.now()+60000))throw new PipelineError('Future timestamp',400);
 const current=await currentMandate(key.subscriberId,input.leadId);
 if(!current.mandate.eligible||input.briefId!==current.briefId||input.criteriaHash!==current.mandate.criteriaHash)throw new PipelineError('Research mandate changed or needs review',409);
 input.mandate=current.mandate;
 const id='investor-research:'+key.subscriberId+':'+input.leadId;
 const saved=await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+key.subscriberId+':'+input.leadId}))`;
 await assertNotSuppressed(tx,key.subscriberId,current.lead.ownerPhone,current.lead.ownerEmail);
 const brief=await tx.crmActivity.findFirst({where:{subscriberId:key.subscriberId,leadId:input.leadId,type:'intelligence_brief'},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 if(brief?.id!==input.briefId)throw new PipelineError('New correspondence arrived',409);
 const old=await tx.crmActivity.findUnique({where:{id},select:{metadata:true}});
 const at=(old?.metadata as {generatedAt?:string}|null)?.generatedAt;
 if(at&&Date.parse(at)>Date.parse(input.generatedAt))throw new PipelineError('Newer report already saved',409);
 const previous=investorReportSchema.safeParse(old?.metadata);
 if(['stale','unavailable'].includes(input.status)&&previous.success&&(previous.data.candidates.length||previous.data.areas.length)){
  await tx.crmActivity.update({where:{id},data:{metadata:{...previous.data,status:'stale'}}});
  return false;
 }
 await tx.crmActivity.upsert({where:{id},create:{id,subscriberId:key.subscriberId,leadId:input.leadId,type:'investor_research',title:'Rental investment research',metadata:input},update:{metadata:input}});
 return true;
 });return response({saved,preservedPrevious:!saved,candidates:saved?input.candidates.length:undefined});
}catch(e){return failure(e);}}
