import {Prisma} from '@prisma/client';
import {digest} from './service-auth';
import {intakeSchema,makeBrief} from './intelligence-policy';
import {replyText,type InquiryStatement} from './inquiry-profile';
import {anchorHashes} from './intelligence-suppression';
import {PipelineError} from '@/lib/foreclosure/policy';

export async function briefContext(tx:Prisma.TransactionClient,subscriberId:string,leadId:string,input:ReturnType<typeof intakeSchema.parse>){
 const previous=await tx.crmActivity.findFirst({where:{subscriberId,leadId,type:'intelligence_brief'},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 const replies=await tx.crmActivity.findMany({where:{subscriberId,leadId,type:'inbound_reply'},orderBy:{createdAt:'desc'},take:30});
 const metadata=previous?.metadata as {brief?:ReturnType<typeof makeBrief>;candidates?:Prisma.InputJsonValue;review?:Prisma.InputJsonValue;provenance?:Prisma.InputJsonValue}|null;
 const statements:InquiryStatement[]=[{text:input.comments,receivedAt:input.inquiryAt,messageId:input.sourceRef,source:'inquiry' as const,sourceRef:input.sourceRef},...replies.map(r=>r.metadata as unknown as InquiryStatement)].sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
 return {previous,metadata,version:(metadata?.brief?.version||0)+1,statements};
}

export async function recordInboundReply(tx:Prisma.TransactionClient,input:{email:string;event:'reply'|'bounce'|'unsubscribe';messageId?:string;receivedAt?:string;text?:string}){
 const subscriberId=process.env.LEADS_DESK_SUBSCRIBER_ID;
 if(process.env.LEAD_INTELLIGENCE_ENABLED!=='1'||!subscriberId||input.event!=='reply')return;
 if(!input.messageId||!input.receivedAt)throw new PipelineError('Inbound replies require message ID and received time',400);
 if(Date.parse(input.receivedAt)>Date.now()+60000)throw new PipelineError('Future reply timestamp',400);
 const email=input.email.trim().toLowerCase();
 // Bound this mailbox to its owner. Never attach one email to multiple leads.
 const leads=await tx.lead.findMany({where:{ownerSubscriberId:subscriberId,ownerEmail:email},take:2});
 if(leads.length!==1)return;
 const lead=leads[0];
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${'lead-control:'+subscriberId+':'+lead.id}))`;
 const hashes=anchorHashes(lead.ownerPhone,lead.ownerEmail);
 const blocked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "LeadResearchSuppression" WHERE "subscriberId"=${subscriberId} AND "anchorHash"=ANY(${hashes}) LIMIT 1`;
 if(blocked.length)return;
 const jobs=await tx.$queryRaw<{input:unknown}[]>`SELECT input FROM "LeadIntelligenceJob" WHERE "subscriberId"=${subscriberId} AND "leadId"=${lead.id} AND status<>'suppressed' ORDER BY "createdAt" DESC LIMIT 1`;
 const parsed=intakeSchema.safeParse(jobs[0]?.input);
 if(!parsed.success||Date.parse(input.receivedAt)<Date.parse(parsed.data.inquiryAt))return;
 const id='inbound-reply:'+digest(subscriberId+':'+lead.id+':'+input.messageId);
 if(await tx.crmActivity.findUnique({where:{id}}))return;
 const statement:InquiryStatement={text:replyText(input.text||''),messageId:input.messageId,receivedAt:input.receivedAt,source:'inbound_email',sourceRef:input.messageId};
 await tx.crmActivity.create({data:{id,subscriberId,leadId:lead.id,type:'inbound_reply',title:'Reply from '+parsed.data.name,description:statement.text,metadata:statement}});
 const context=await briefContext(tx,subscriberId,lead.id,parsed.data);
 const old=context.metadata?.brief;
 const brief=makeBrief(parsed.data,{identity:'unconfirmed',facts:[],unknowns:old?.unknowns||['Identity has not been verified.']},context);
 // A new first-party statement cannot confirm or erase a vendor identity conflict.
 if(old){brief.identity=old.identity;brief.facts=old.facts;}
 await tx.crmActivity.create({data:{id:id+':brief',subscriberId,leadId:lead.id,type:'intelligence_brief',title:'Updated pre-call brief — '+parsed.data.name,metadata:{brief,candidates:context.metadata?.candidates||[],...(context.metadata?.review?{review:context.metadata.review}:{}),...(context.metadata?.provenance?{provenance:context.metadata.provenance}:{}),sourceActivityId:id}}});
 await tx.crmTask.upsert({where:{id:id+':respond'},create:{id:id+':respond',subscriberId,leadId:lead.id,type:'follow_up',title:'Respond to '+parsed.data.name,description:statement.text||'Read the reply in the monitored mailbox.',priority:'high',dueDate:new Date()},update:{}});
}
