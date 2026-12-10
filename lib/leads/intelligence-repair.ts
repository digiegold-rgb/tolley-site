import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {intakeSchema,intakePhone,enrichmentSchema,makeBrief} from './intelligence-policy';
import {digest} from './service-auth';
import {PipelineError} from '@/lib/foreclosure/policy';
import {assertNotSuppressed} from './intelligence-suppression';
import {briefContext} from './inbound-replies';
export const repairSchema=z.object({leadId:z.string(),input:intakeSchema,evidence:enrichmentSchema,provenance:z.object({source:z.string().min(10),checkedAt:z.iso.datetime(),note:z.string().min(10)}).strict()}).strict();
export async function repairInbound(tx:Prisma.TransactionClient,subscriberId:string,repair:z.infer<typeof repairSchema>){
 const {leadId,input,evidence,provenance}=repair;
 if(evidence.facts.some(f=>f.confidence==='confirmed'))throw new PipelineError('Repair cannot confirm vendor identity',400);
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+subscriberId+':'+leadId}))`;
 const lead=await tx.lead.findFirst({where:{id:leadId,ownerSubscriberId:subscriberId}});
 if(!lead||lead.ownerEmail?.toLowerCase()!==input.email?.toLowerCase()||lead.ownerName?.toLowerCase()!==input.name.toLowerCase())throw new PipelineError('Exact existing lead anchors required',409);
 const phone=intakePhone(input.phone);
 if(lead.ownerPhone&&lead.ownerPhone!==phone)throw new PipelineError('Existing phone conflicts; owner review required',409);
 await assertNotSuppressed(tx,subscriberId,phone,input.email);
 const jobs=await tx.$queryRaw<{id:string;input:unknown;status:string}[]>`SELECT id,input,status FROM "LeadIntelligenceJob" WHERE "leadId"=${leadId} AND "subscriberId"=${subscriberId} AND input->>'sourceRef'=${input.sourceRef} FOR UPDATE`;
 if(jobs.length!==1||jobs[0].status!=='complete')throw new PipelineError('One completed original inquiry required',409);
 const old=intakeSchema.parse(jobs[0].input);
 if(old.source!==input.source)throw new PipelineError('Original source must be preserved',409);
 const id='inquiry-correction:'+digest(subscriberId+':'+JSON.stringify(repair));
 if(await tx.crmActivity.findUnique({where:{id}}))return {leadId,replayed:true};
 await tx.lead.update({where:{id:leadId},data:{ownerPhone:phone}});
 await tx.$executeRaw`UPDATE "LeadIntelligenceJob" SET input=${JSON.stringify(input)}::jsonb,"inputHash"=${digest(JSON.stringify(input))},"updatedAt"=now() WHERE id=${jobs[0].id}`;
 await tx.crmActivity.create({data:{id,subscriberId,leadId,type:'intelligence_correction',title:'Original inquiry corrected from source evidence',metadata:{previousInput:old,correctedInput:input,provenance}}});
 const context=await briefContext(tx,subscriberId,leadId,input);
 const brief=makeBrief(input,evidence,context);
 if(context.metadata?.review&&context.metadata.brief){brief.identity=context.metadata.brief.identity;brief.facts=context.metadata.brief.facts;}
 await tx.crmActivity.create({data:{id:id+':brief',subscriberId,leadId,type:'intelligence_brief',title:'Corrected pre-call brief — '+input.name,metadata:{brief,candidates:evidence.facts,provenance,sourceActivityId:id,...(context.metadata?.review?{review:context.metadata.review}:{})}}});
 return {leadId,replayed:false};
}
