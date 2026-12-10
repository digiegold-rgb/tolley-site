import {prisma} from '@/lib/prisma';
import {body,response,failure} from '@/lib/leads/service-http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {digest,serviceAuth} from '@/lib/leads/service-auth';
import {enrichmentSchema,intakeSchema,makeBrief} from '@/lib/leads/intelligence-policy';
import {briefContext} from '@/lib/leads/inbound-replies';
type Context={params:Promise<{id:string;action:string}>};
export async function GET(req:Request,ctx:Context){try{
 const key=await serviceAuth(req,'brief:read');const {id,action}=await ctx.params;
 if(action!=='brief')throw new PipelineError('Not found',404);
 const row=await prisma.crmActivity.findFirst({where:{subscriberId:key.subscriberId,leadId:id,type:'intelligence_brief'},orderBy:{createdAt:'desc'},select:{id:true,metadata:true,createdAt:true}});
 return response({brief:row},row?200:404);
}catch(e){return failure(e);}}
export async function POST(req:Request,ctx:Context){try{
 const key=await serviceAuth(req,'enrich:write');const {id,action}=await ctx.params;
 if(action!=='enrichment')throw new PipelineError('Not found',404);
 const v=enrichmentSchema.parse(await body(req,40000));
 // A service cannot promote a vendor candidate into a human-confirmed identity.
 if(v.facts.some(f=>f.confidence==='confirmed'))throw new PipelineError('Only owner review can confirm facts',403);
 if(v.facts.some(f=>Date.parse(f.observedAt)>Date.now()+60000))throw new PipelineError('Future evidence',400);
 const idem=req.headers.get('idempotency-key');if(!idem||idem.length>150)throw new PipelineError('Idempotency-Key required',400);
 const result=await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+key.subscriberId+':'+id}))`;
 const lead=await tx.lead.findFirst({where:{id,ownerSubscriberId:key.subscriberId},select:{id:true}});if(!lead)throw new PipelineError('Lead unavailable',404);
 const jobs=await tx.$queryRaw<{id:string;input:unknown;status:string}[]>`SELECT id,input,status FROM "LeadIntelligenceJob" WHERE id=${idem} AND "leadId"=${id} AND "subscriberId"=${key.subscriberId} LIMIT 1 FOR UPDATE`;
 if(!jobs[0])throw new PipelineError('Inbound evidence required',409);
 const rid='brief:'+digest(key.subscriberId+':'+id+':'+idem),hash=digest(JSON.stringify(v));
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${rid}))`;
 const previous=await tx.crmActivity.findUnique({where:{id:rid}});
 if(previous){if((previous.metadata as {hash?:string})?.hash!==hash)throw new PipelineError('Retry key content changed',409);return {id:rid,replayed:true};}
 if(jobs[0].status!=='running')throw new PipelineError('Claim an active research job first',409);
 const input=intakeSchema.parse(jobs[0].input);
 const context=await briefContext(tx,key.subscriberId,id,input);
 const brief=makeBrief(input,v,context);
 if(context.metadata?.review&&context.metadata.brief){brief.identity=context.metadata.brief.identity;brief.facts=context.metadata.brief.facts;}
 await tx.crmActivity.create({data:{id:rid,subscriberId:key.subscriberId,leadId:id,type:'intelligence_brief',title:'Pre-call brief ready',metadata:{hash,brief,candidates:v.facts,serviceKeyId:key.id,...(context.metadata?.review?{review:context.metadata.review}:{}),...(context.metadata?.provenance?{provenance:context.metadata.provenance}:{})}}});
 await tx.$executeRaw`UPDATE "LeadIntelligenceJob" SET status='complete',"leaseUntil"=NULL,"updatedAt"=now() WHERE id=${jobs[0].id}`;
 return {id:rid,replayed:false};
 });return response(result);
}catch(e){return failure(e);}}
