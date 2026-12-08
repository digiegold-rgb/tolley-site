import {prisma} from '@/lib/prisma';
import {serviceAuth} from '@/lib/leads/service-auth';
import {body,response,failure} from '@/lib/leads/service-http';
import {gridResearchSchema} from '@/lib/leads/grid-research';
import {PipelineError} from '@/lib/foreclosure/policy';
export async function POST(req:Request){try{
 const key=await serviceAuth(req,'research:write');const input=gridResearchSchema.parse(await body(req,40000));
 if([input.observedAt,input.reportAt,input.replicaAt].some(v=>Date.parse(v)>Date.now()+60000))throw new PipelineError('Future research timestamp',400);
 const id='grid-research:'+key.subscriberId;
 await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${id}))`;
 const old=await tx.crmActivity.findUnique({where:{id},select:{metadata:true}});
 const previous=(old?.metadata as {observedAt?:string}|null)?.observedAt;
 if(previous&&Date.parse(previous)>Date.parse(input.observedAt))throw new PipelineError('Newer observation already saved',409);
 await tx.crmActivity.upsert({where:{id},create:{id,subscriberId:key.subscriberId,type:'grid_research',title:'MLS Grid seller research context',metadata:input},update:{metadata:input}});
 });return response({saved:true,candidates:input.candidates.length});
 }catch(e){return failure(e);}}
