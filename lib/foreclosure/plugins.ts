import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { classifySmsKeyword } from "@/lib/sms-optout";
import { hash, PipelineError } from "./policy";
import { validDate, validateExtraction, type NoticeFields } from "./parser";
import { contractDates } from "./contract-parser";
import { assertTouchAllowed, createDraft, event, json, transaction } from "./store";

const text=z.string().min(1).max(12000);
const id=z.string().min(1).max(200);
const nullable=z.string().max(2000).nullable();
const field=z.union([nullable,z.array(z.string().max(500)).max(20),z.number().nonnegative()]);
const extraction=z.object({contract:z.literal("notice-extraction.v1"),idempotency_key:id,fields:z.object({sale_date:field.optional(),sale_time:field.optional(),sale_place:field.optional(),instrument_no:field.optional(),grantor_names:field.optional(),legal_description:field.optional(),property_address:field.optional(),trustee_name:field.optional(),trustee_phone:field.optional(),original_loan_amount:field.optional(),case_no:field.optional(),plaintiff:field.optional()}).strict(),evidence:z.array(z.object({field:id,quote:text}).strict()).max(50),confidence:z.number().min(0).max(1)}).strict();
const drafts=z.array(z.object({channel:z.enum(["mail","sms","call","email"]),subject:nullable,body:text,rationale:nullable.optional()}).strict()).min(1).max(10);
const schemas={
 A:z.object({pipeline_id:id,notice_id:id,response:extraction}).strict(),
 B:z.object({pipeline_id:id,response:z.object({contract:z.literal("skiptrace-proposal.v1"),idempotency_key:id,recommended:z.array(z.object({pipeline_id:id,reason:text}).strict()).max(5),estimated_cost_usd:z.number().nonnegative(),requires_approval:z.boolean()}).strict()}).strict(),
 C:z.object({pipeline_id:id,response:z.object({contract:z.literal("followup-draft.v1"),idempotency_key:id,drafts,needs_human_review:z.boolean()}).strict()}).strict(),
 D:z.object({pipeline_id:id,inbound_id:id,response:z.object({contract:z.literal("reply-triage.v1"),idempotency_key:id,classification:z.enum(["interested","not_now","stop","wrong_person","question","unknown"]),stop_detected:z.boolean(),suggested_reply_draft:nullable,suggested_next_stage:nullable}).strict()}).strict(),
 E:z.object({pipeline_id:id,document_ref:id,document_text:z.string().max(150000),response:z.object({contract:z.literal("tc-extract.v1"),idempotency_key:id,dates:z.object({contract_date:nullable,inspection_deadline:nullable,appraisal_deadline:nullable,closing_date:nullable}).strict(),parties:z.object({buyer:nullable,seller:nullable,lender:nullable,title_company:nullable}).strict(),checklist_draft:z.array(z.object({label:text,due:nullable}).strict()).max(30),client_email_drafts:z.array(z.object({to_role:z.enum(["buyer","seller"]),subject:text,body:text}).strict()).max(10),needs_human_review:z.boolean()}).strict()}).strict(),
 F:z.object({pipeline_id:id,response:z.object({contract:z.literal("publisher.v1"),idempotency_key:id,drafts:z.array(z.object({kind:z.enum(["newsletter","social_post","weekly_report"]),title:text,body:text,image_prompt:nullable.optional()}).strict()).max(10),report:z.object({funnel:z.record(z.string(),z.number().nonnegative()),notes:z.string().max(12000)}).strict(),needs_human_review:z.boolean()}).strict()}).strict(),
};
export type Point=keyof typeof schemas;
export function isPoint(s:string):s is Point { return Object.hasOwn(schemas,s); }
export async function pluginContext(pipelineId:string) {
 const p=await prisma.leadPipeline.findUnique({where:{id:pipelineId},include:{phones:true,emails:true,notices:{select:{id:true,rawText:true,source:true,sourceUrl:true,state:true,county:true,revisions:{orderBy:{createdAt:"desc"},take:1,select:{rawText:true,rawHash:true}}}},contracts:true}});
 if(!p) throw new PipelineError("Opportunity not found",404);
 const allowed=new Set<string>(["mail"]);
 for(const phone of p.phones) {
   for(const channel of ["sms","call"]) {
     try { await assertTouchAllowed(prisma,p,{channel,recipient:phone.e164}); allowed.add(channel); } catch { /* not eligible */ }
   }
 }
 for(const email of p.emails) { try { await assertTouchAllowed(prisma,p,{channel:"email",recipient:email.email}); allowed.add("email"); } catch {} }
 return {pipeline_id:p.id,stage:p.stage,business:p.business,owner_name:p.ownerName,sale_date:p.saleDate,property_address:p.propertyAddress,allowed_channels:[...allowed],notices:p.notices.map(n=>({...n,rawText:n.revisions[0]?.rawText||n.rawText})),contracts:p.contracts,needs_human_review:true};
}
export async function executePlugin(point:Point,input:unknown, internalActor?:string) {
 const c=schemas[point].parse(input);
 const key=`${point}:${c.response.idempotency_key}`, requestHash=hash(c);
 return transaction(async tx=>{
   const prior=await tx.agentActionLog.findUnique({where:{key}});
   if(prior) { if(prior.requestHash!==requestHash) throw new PipelineError("Idempotency key conflict"); return prior.result; }
   const p=await tx.leadPipeline.findUnique({where:{id:c.pipeline_id}});
   if(!p) throw new PipelineError("Opportunity not found",404);
   const actor=internalActor || `grok_bot:${point}`;
   const result:Record<string,unknown>={needs_human_review:true};
   if("notice_id" in c) {
     const n=await tx.foreclosureNotice.findFirst({where:{id:c.notice_id,pipelineId:p.id},include:{revisions:{orderBy:{createdAt:"desc"},take:1}}});
     if(!n) throw new PipelineError("Notice does not belong to this opportunity",404);
     const fields=Object.fromEntries(Object.entries(c.response.fields).map(([k,v])=>[k,typeof v === "number"?String(v):v])) as NoticeFields;
     const sourceText=n.revisions[0]?.rawText||n.rawText;
     const clean=validateExtraction(sourceText,fields,c.response.evidence);
     if(typeof clean.sale_date === "string" && !validDate(clean.sale_date)) clean.sale_date=null;
     // Proposed extraction cannot overwrite verified notice data or identity.
     result.proposed_fields=clean;
     result.rejected_fields=Object.keys(fields).filter(k=>fields[k]!==null && fields[k]!=="not_stated" && clean[k]===null);
     await event(tx,p,actor,"notice_extraction_proposed",{noticeId:n.id,fields:clean,evidence:c.response.evidence,rawHash:hash(sourceText)});
   } else if(c.response.contract === "skiptrace-proposal.v1") {
     if(c.response.recommended.some(x=>x.pipeline_id!==p.id)) throw new PipelineError("Proposal references another opportunity",400);
     result.proposal=c.response;
     result.requires_approval=true;
     await event(tx,p,actor,"skip_trace_proposed",c.response);
   } else if(c.response.contract === "followup-draft.v1") {
     const made=[];
     for(const d of c.response.drafts) {
       let recipient=p.mailingAddress;
       if(["sms","call"].includes(d.channel)) {
         const phones=await tx.phoneContactability.findMany({where:{pipelineId:p.id}});
         recipient=null;
         for(const ph of phones) { try { await assertTouchAllowed(tx,p,{channel:d.channel,recipient:ph.e164}); recipient=ph.e164; break; } catch {} }
       }
       if(d.channel === "email") {
         const emails=await tx.pipelineEmailPermission.findMany({where:{pipelineId:p.id,consent:true,unsubscribed:false}});
         recipient=null;
         for(const e of emails) { try {await assertTouchAllowed(tx,p,{channel:"email",recipient:e.email}); recipient=e.email; break;} catch {} }
       }
       if(!recipient) throw new PipelineError("No verified recipient is eligible for this channel");
       made.push(await createDraft(tx,p,actor,{...d,recipient}));
     }
     result.drafts=made;
   } else if("inbound_id" in c) {
     const msg=await tx.smsMessage.findUnique({where:{id:c.inbound_id},include:{conversation:true}});
     if(!msg || msg.direction!=="inbound" || !await tx.phoneContactability.findFirst({where:{pipelineId:p.id,e164:msg.conversation.phoneNumber}})) throw new PipelineError("Inbound message is not linked to this opportunity",400);
     const stop=classifySmsKeyword(msg.body) === "stop" || c.response.classification === "stop" || c.response.stop_detected;
     if(stop) {
       const phone=msg.conversation.phoneNumber;
       await tx.smsOptOut.upsert({where:{phone},create:{phone,optedOut:true,source:"pipeline_triage",keyword:"STOP"},update:{optedOut:true,optedOutAt:new Date(),source:"pipeline_triage"}});
       await tx.smsEnrollment.updateMany({where:{phoneNumber:phone,status:"active"},data:{status:"paused"}});
       await tx.pipelineTouch.updateMany({where:{recipient:phone,status:{in:["draft","approved"]}},data:{status:"discarded"}});
       await event(tx,p,actor,"stop_received",{inboundId:msg.id},"do_not_contact");
     } else {
       if(c.response.suggested_reply_draft) result.draft=await createDraft(tx,p,actor,{channel:"sms",recipient:msg.conversation.phoneNumber,subject:null,body:c.response.suggested_reply_draft});
       await event(tx,p,actor,"reply_triaged",{inboundId:msg.id,classification:c.response.classification,suggestedStage:c.response.suggested_next_stage});
     }
     result.stop_detected=stop;
   } else if("document_ref" in c) {
     if(!await tx.pipelineContract.findFirst({where:{pipelineId:p.id,documentRef:c.document_ref}})) throw new PipelineError("Contract reference is not linked to this opportunity",400);
     const proposed=[];
     const items=[...Object.entries(c.response.dates).map(([label,due])=>({label,due})),...c.response.checklist_draft];
     for(const item of items) {
       // Only literal dates in supplied text become proposed deadlines. Human
       // confirmation remains necessary because text is an untrusted input.
       const due=item.due && validDate(item.due) && (c.document_text.includes(item.due) || contractDates(c.document_text)[item.label] === item.due)?new Date(item.due):null;
       proposed.push(await tx.transactionChecklistItem.create({data:{pipelineId:p.id,label:item.label,dueAt:due,status:"proposed"}}));
     }
     result.tasks=proposed;
     result.client_email_proposals=c.response.client_email_drafts;
     await event(tx,p,actor,"contract_extraction_proposed",{documentRef:c.document_ref,tasks:proposed.map(t=>t.id),clientEmails:c.response.client_email_drafts});
   } else if(c.response.contract === "publisher.v1") {
     const created=[];
     for(const d of c.response.drafts) {
       if(d.kind === "weekly_report") continue;
       if(d.kind === "newsletter") {
         const emails=await tx.pipelineEmailPermission.findMany({where:{pipelineId:p.id,consent:true,unsubscribed:false}});
         for(const e of emails) {
           try {await assertTouchAllowed(tx,p,{channel:"newsletter",recipient:e.email});} catch {continue;}
           created.push(await createDraft(tx,p,actor,{channel:"newsletter",recipient:e.email,subject:d.title,body:d.body}));
         }
       } else created.push(await createDraft(tx,p,actor,{channel:"social_post",recipient:"owner-selected social account",subject:d.title,body:d.body}));
     }
     result.drafts=created;
     // Reports use database counts, not agent-supplied funnel numbers.
     result.funnel=await tx.leadPipeline.groupBy({by:["stage"],where:{mergedIntoId:null},_count:{_all:true}});
     result.notes=c.response.report.notes;
     await event(tx,p,actor,"publisher_proposed",{draftIds:created.map(t=>t.id)});
   }
   await tx.agentActionLog.create({data:{key,point,pipelineId:p.id,requestHash,responseHash:hash(result),payload:json(c),result:json(result)}});
   return json(result);
 });
}
