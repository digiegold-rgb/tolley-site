import { Prisma, type LeadPipeline } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { commandSchema, type Command } from "./commands";
import { parseNotice } from "./parser";
import { effectiveScrub } from "./registry";
import { addressKey, contactability, hash, normalizePhone, PipelineError, scoreOpportunity, terminalStages, touchHash } from "./policy";
export type Tx = Prisma.TransactionClient;
export const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export async function transaction<T>(fn: (tx: Tx) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(fn, { isolationLevel: "Serializable", timeout: 20000 }); }
    catch (e) {
      if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && ["P2034","P2002"].includes(e.code)) continue;
      throw e;
    }
  }
}
export async function event(tx: Tx, p: LeadPipeline, actor: string, kind: string, evidence: unknown, stage = p.stage) {
  await tx.leadPipelineEvent.create({ data: { pipelineId: p.id, actor, kind, fromStage: p.stage, toStage: stage, evidence: json(evidence) } });
  if (stage !== p.stage) await tx.leadPipeline.update({ where: { id: p.id }, data: { stage } });
}
export async function assertTouchAllowed(tx: Tx, p: LeadPipeline, t: {channel:string; recipient:string}, now = new Date()) {
  if (terminalStages.includes(p.stage)) throw new PipelineError("This opportunity is closed or suppressed");
  if (!p.verifiedAt || !p.verifiedBy || !p.leadId) throw new PipelineError("Verify a living contact and promote to CRM first");
  if (await tx.foreclosureNotice.findFirst({ where: { pipelineId: p.id, status: "not_in_latest_report" }, select: { id: true } })) throw new PipelineError("Listing is absent from the latest sale report; review current source evidence before outreach");
  if (t.channel === "email" || t.channel === "newsletter") {
    const permission=await tx.pipelineEmailPermission.findUnique({where:{pipelineId_email:{pipelineId:p.id,email:t.recipient.toLowerCase()}}});
    const blocked=await tx.pipelineEmailPermission.findFirst({where:{email:t.recipient.toLowerCase(),OR:[{unsubscribed:true},{pipeline:{stage:"do_not_contact"}}]}});
    if(!permission?.consent || permission.unsubscribed || blocked) throw new PipelineError("Documented email consent is required and unsubscribes block delivery");
  }
  if (t.channel === "sms" || t.channel === "call") {
    const phone = normalizePhone(t.recipient);
    const scrub = await tx.phoneContactability.findUnique({ where: { pipelineId_e164: { pipelineId: p.id, e164: phone } } });
    const optout = await tx.smsOptOut.findUnique({ where: { phone } });
    const legacy = await tx.smsConversation.findFirst({ where: { phoneNumber: phone, status: "opted_out" }, select: { id:true } });
    // Any suppression on a linked record blocks this recipient across opportunities.
    const blocked = await tx.phoneContactability.findFirst({ where: { e164: phone, pipeline: { stage: "do_not_contact" } }, select:{id:true} });
    const adverse=await tx.phoneContactability.findFirst({where:{e164:phone,OR:[{federalDnc:true},{stateDnc:true},{litigator:true}]},select:{id:true}});
    if(adverse)throw new PipelineError("A registry flag on this number must be reconciled across its records");
    const reason = contactability(await effectiveScrub(tx, phone, scrub, p.mailingAddress, now), t.channel, Boolean(optout?.optedOut || legacy || blocked), now);
    if (reason) throw new PipelineError(reason);
  }
}
export async function createDraft(tx: Tx, p: LeadPipeline, actor: string, t: {channel:string; recipient:string; subject:string|null; body:string}) {
  if (terminalStages.includes(p.stage)) throw new PipelineError("Cannot draft for a closed or suppressed opportunity");
  if (!p.leadId) throw new PipelineError("Promote the verified contact to CRM first");
  if (t.channel === "sms" && t.body.length > 1580) throw new PipelineError("SMS must be at most 1580 characters",400);
  const recipient = ["sms","call"].includes(t.channel) ? normalizePhone(t.recipient) : ["email","newsletter"].includes(t.channel)?t.recipient.trim().toLowerCase():t.recipient.trim();
  const touch = await tx.pipelineTouch.create({ data: { channel:t.channel,subject:t.subject,body:t.body,recipient,pipelineId:p.id,generatedBy:actor } });
  await event(tx,p,actor,"touch_drafted",{touchId:touch.id});
  return touch;
}

export async function executeCommand(input: unknown, actor: string) {
  const command = commandSchema.parse(input);
  const requestHash = hash(command);
  const key = `owner:${actor}:${command.key}`;
  return transaction(async tx => {
    const prior = await tx.pipelineAction.findUnique({ where:{key} });
    if (prior) {
      if (prior.requestHash !== requestHash) throw new PipelineError("Idempotency key was already used for different content");
      return prior.response;
    }
    const result = await applyCommand(tx,command,actor);
    const response = json(result);
    await tx.pipelineAction.create({data:{key, actor, requestHash, response}});
    return response;
  });
}
async function applyCommand(tx: Tx, c: Command, actor: string): Promise<unknown> {
  if (c.action === "intake") {
    const u = new URL(c.sourceUrl);
    if (u.protocol !== "https:") throw new PipelineError("Source references must use HTTPS",400);
    if ((c.state === "MO") !== ["Jackson","Clay","Platte"].includes(c.county)) throw new PipelineError("County and state do not match",400);
    const parsed = parseNotice(c.rawText);
    const f = parsed.fields;
    // Re-publications stay linked; conflicting sale dates stay separate for review.
    const noticeKey = hash([c.state,c.county, f.instrument_no && f.sale_date ? [f.instrument_no,f.sale_date] : c.sourceUrl]);
    const existing = await tx.foreclosureNotice.findUnique({where:{noticeKey}});
    if (existing) {
      await tx.foreclosureNoticeRevision.upsert({where:{noticeId_rawHash:{noticeId:existing.id,rawHash:parsed.rawHash}},create:{noticeId:existing.id,rawHash:parsed.rawHash,rawText:c.rawText,sourceUrl:c.sourceUrl},update:{}});
      if (existing.rawHash !== parsed.rawHash) {
        // Preserve the original text and verified fields; a changed publication is reviewed.
        await tx.foreclosureNotice.update({where:{id:existing.id},data:{status:"needs_review"}});
      }
      return {pipelineId:existing.pipelineId,noticeId:existing.id,deduped:true};
    }
    const dedupeKey = `notice:${noticeKey}`;
    const saleDate = typeof f.sale_date === "string" ? new Date(f.sale_date) : null;
    const scored = scoreOpportunity(saleDate,null);
    const p = await tx.leadPipeline.create({data:{dedupeKey,sourceType:"foreclosure_notice",sourceRefId:noticeKey,saleDate,propertyAddress:typeof f.property_address === "string" ? f.property_address : null,priorityScore:scored.score,scoreFactors:json(scored.factors)}});
    const notice = await tx.foreclosureNotice.create({data:{noticeKey,pipelineId:p.id,source:c.source,sourceUrl:c.sourceUrl,state:c.state,county:c.county,rawText:c.rawText,rawHash:parsed.rawHash,fields:json(parsed.fields),evidence:json(parsed.evidence),saleDate,revisions:{create:{rawText:c.rawText,rawHash:parsed.rawHash,sourceUrl:c.sourceUrl}}}});
    await tx.leadPipeline.update({where:{id:p.id},data:{sourceRefId:notice.id}});
    await tx.pipelineSource.create({data:{pipelineId:p.id,kind:"foreclosure_notice",refId:notice.id}});
    await event(tx,p,actor,"notice_imported",{noticeId:notice.id,missing:parsed.missing},"parsed");
    return {pipelineId:p.id,noticeId:notice.id,deduped:false};
  }
  if (c.action === "import_growth") {
    const growth=await tx.growthLead.findUnique({where:{id:c.growthLeadId},include:{foreclosurePipeline:true}});
    if(!growth || growth.offer!=="listing") throw new PipelineError("Seller lead not found",404);
    if(growth.foreclosurePipeline)return {pipelineId:growth.foreclosurePipeline.id};
    const linked=await tx.leadPipeline.create({data:{dedupeKey:`growth:${growth.id}`,growthLeadId:growth.id,sourceType:"legacy_seller",sourceRefId:growth.id,propertyAddress:growth.address,ownerName:growth.ownerName,stage:growth.stage==="do_not_contact"?"do_not_contact":"signal_found"}});
    await tx.pipelineSource.create({data:{pipelineId:linked.id,kind:"growth_lead",refId:growth.id}});
    const drafts=await tx.growthTouch.findMany({where:{leadId:growth.id,status:{in:["draft","approved"]},direction:"out"}});
    for(const t of drafts) {
      const recipient=t.channel==="sms"?growth.phone:t.channel==="email"?growth.email:growth.address;
      if(!recipient || !t.body || !["sms","email","mail","call"].includes(t.channel))continue;
      await tx.pipelineTouch.create({data:{pipelineId:linked.id,channel:t.channel,recipient:t.channel==="sms"?normalizePhone(recipient):recipient,subject:t.subject,body:t.body,generatedBy:"legacy_import",status:"draft"}});
      await tx.growthTouch.update({where:{id:t.id},data:{status:"discarded"}});
    }
    if(growth.phone) {const e164=normalizePhone(growth.phone);await tx.phoneContactability.create({data:{pipelineId:linked.id,e164}});}
    await event(tx,linked,actor,"legacy_seller_imported",{growthLeadId:growth.id});
    return {pipelineId:linked.id};
  }
  if (c.action === "signal") {
    const signal = c.sourceType === "probate" ? await tx.probateSignal.findUnique({where:{id:c.sourceId}}) : await tx.distressSignal.findUnique({where:{id:c.sourceId}});
    if (!signal) throw new PipelineError("Signal not found",404);
    const p = await tx.leadPipeline.upsert({where:{dedupeKey:`${c.sourceType}:${c.sourceId}`},create:{dedupeKey:`${c.sourceType}:${c.sourceId}`,sourceType:c.sourceType === "probate" ? "probate_signal" : "distress_signal",sourceRefId:c.sourceId,business:c.business,leadId:signal.leadId},update:{}});
    await tx.pipelineSource.upsert({where:{kind_refId:{kind:c.sourceType,refId:c.sourceId}},create:{pipelineId:p.id,kind:c.sourceType,refId:c.sourceId},update:{}});
    await event(tx,p,actor,"signal_linked",{sourceId:c.sourceId});
    return {pipelineId:p.id};
  }
  let p = await tx.leadPipeline.findUnique({where:{id:c.pipelineId}});
  if (!p) throw new PipelineError("Opportunity not found",404);
  if (terminalStages.includes(p.stage) && !["do_not_contact","receipt"].includes(c.action)) throw new PipelineError("Opportunity is closed or suppressed");
  const sub = await tx.leadSubscriber.findUnique({where:{userId:actor},select:{id:true}});
  const subscriberId = sub?.id || `owner:${actor}`;
  switch (c.action) {
    case "accept_extraction": {
      const proposal=await tx.leadPipelineEvent.findFirst({where:{id:c.eventId,pipelineId:p.id,kind:"notice_extraction_proposed"}});
      if(!proposal) throw new PipelineError("Extraction proposal not found",404);
      const evidence=proposal.evidence as {noticeId:string;fields:Record<string,string|string[]|null>;evidence:unknown;rawHash:string};
      const notice=await tx.foreclosureNotice.findFirst({where:{id:evidence.noticeId,pipelineId:p.id}});
      if(!notice) throw new PipelineError("Notice not found",404);
      const latest=await tx.foreclosureNoticeRevision.findFirst({where:{noticeId:notice.id},orderBy:{createdAt:"desc"}});
      if(evidence.rawHash!==hash(latest?.rawText||notice.rawText))throw new PipelineError("Notice changed after extraction; request a fresh proposal");
      const fields={...(notice.fields as object),...evidence.fields};
      const saleDate=typeof fields.sale_date === "string"?new Date(fields.sale_date):null;
      await tx.foreclosureNotice.update({where:{id:notice.id},data:{fields:json(fields),evidence:json(evidence.evidence),saleDate,status:"reviewed"}});
      await tx.leadPipeline.update({where:{id:p.id},data:{saleDate,priorityScore:scoreOpportunity(saleDate,null).score}});
      await event(tx,p,actor,"extraction_confirmed",{proposalId:proposal.id,noticeId:notice.id}); break;
    }
    case "enrich": {
      // Include jurisdiction in the supplied parcel key (e.g. MO:Jackson:123).
      if (!/^(MO|KS):[^:]+:.+/.test(c.parcelKey)) throw new PipelineError("Parcel key must include state and county",400);
      const duplicate = await tx.leadPipeline.findFirst({where:{parcelKey:c.parcelKey,id:{not:p.id}}});
      if (duplicate) {
        if(p.leadId || await tx.phoneContactability.count({where:{pipelineId:p.id}}) || addressKey(duplicate.propertyAddress||"")!==addressKey(c.propertyAddress)) throw new PipelineError(`Parcel belongs to ${duplicate.id}; existing CRM/contact records require manual reconciliation`);
        await tx.foreclosureNotice.updateMany({where:{pipelineId:p.id},data:{pipelineId:duplicate.id}});
        await tx.pipelineSource.updateMany({where:{pipelineId:p.id},data:{pipelineId:duplicate.id}});
        await tx.leadPipeline.update({where:{id:p.id},data:{mergedIntoId:duplicate.id}});
        await event(tx,p,actor,"merged_into",{pipelineId:duplicate.id,parcelKey:c.parcelKey},"merged");
        await event(tx,duplicate,actor,"source_merged",{pipelineId:p.id,sourceRefId:p.sourceRefId});
        return {pipelineId:duplicate.id,merged:true};
      }
      const absentee = c.mailingAddress ? addressKey(c.mailingAddress) !== addressKey(c.propertyAddress) : null;
      const score = scoreOpportunity(p.saleDate,absentee);
      await tx.leadPipeline.update({where:{id:p.id},data:{ownerName:c.ownerName,propertyAddress:c.propertyAddress,mailingAddress:c.mailingAddress,parcelKey:c.parcelKey,verifiedAt:new Date(),verifiedBy:actor,business:c.business,enrichment:json({sourceUrl:c.sourceUrl,fetchedAt:new Date(),absentee}),priorityScore:score.score,scoreFactors:json(score.factors)}});
      await event(tx,p,actor,"enrichment_verified",{sourceUrl:c.sourceUrl,parcelKey:c.parcelKey},p.leadId ? p.stage : "enriched");
      break;
    }
    case "email_permission": {
      const email=c.email.toLowerCase();
      await tx.pipelineEmailPermission.upsert({where:{pipelineId_email:{pipelineId:p.id,email}},create:{pipelineId:p.id,email,consent:c.consent,unsubscribed:c.unsubscribed,proof:c.proof},update:{consent:c.consent,unsubscribed:c.unsubscribed,proof:c.proof,recordedAt:new Date()}});
      await tx.pipelineTouch.updateMany({where:{pipelineId:p.id,recipient:email,status:"approved"},data:{status:"draft",approvedBy:null,approvedAt:null,contentHash:null}});
      await event(tx,p,actor,"email_permission_recorded",{email,consent:c.consent,unsubscribed:c.unsubscribed,proof:c.proof}); break;
    }
    case "phone": {
      const e164=normalizePhone(c.phone);
      await tx.phoneContactability.upsert({where:{pipelineId_e164:{pipelineId:p.id,e164}},create:{pipelineId:p.id,e164},update:{}});
      await event(tx,p,actor,"phone_added",{e164}); break;
    }
    case "scrub": {
      const e164=normalizePhone(c.phone), now=new Date();
      if (new Date(c.scrubbedAt)>now || new Date(c.registryAsOf)>new Date(c.scrubbedAt)) throw new PipelineError("Scrub dates cannot be future dated or precede registry data",400);
      await tx.phoneContactability.update({where:{pipelineId_e164:{pipelineId:p.id,e164}},data:{federalDnc:c.federalDnc,stateDnc:c.stateDnc,litigator:c.litigator,scrubbedAt:new Date(c.scrubbedAt),registryAsOf:new Date(c.registryAsOf),scrubSource:c.scrubSource,scrubProof:c.scrubProof}});
      await tx.pipelineTouch.updateMany({where:{pipelineId:p.id,recipient:e164,status:"approved"},data:{status:"draft",approvedBy:null,approvedAt:null,contentHash:null}});
      await event(tx,p,actor,"scrub_recorded",c); break;
    }
    case "consent": {
      if (new Date(c.at)>new Date()) throw new PipelineError("Consent cannot be future dated",400);
      const e164=normalizePhone(c.phone);
      await tx.phoneContactability.update({where:{pipelineId_e164:{pipelineId:p.id,e164}},data:{consentSms:c.sms,consentCall:c.call,consentProof:c.proof,consentAt:new Date(c.at)}});
      await tx.pipelineTouch.updateMany({where:{pipelineId:p.id,recipient:e164,status:"approved"},data:{status:"draft",approvedBy:null,approvedAt:null,contentHash:null}});
      await event(tx,p,actor,"consent_recorded",c); break;
    }
    case "promote": {
      if (!p.verifiedAt || !p.ownerName) throw new PipelineError("Verify property and living contact first");
      if (!p.leadId) {
        const lead=await tx.lead.create({data:{ownerName:p.ownerName,source:`pipeline:${p.sourceType}`,ownerSubscriberId:sub?.id,notes:`Source: ${p.sourceRefId}\nSale: ${p.saleDate?.toISOString().slice(0,10)||"not_stated"}\n${p.propertyAddress}`,score:p.priorityScore}});
        await tx.leadPipeline.update({where:{id:p.id},data:{leadId:lead.id}});
        p={...p,leadId:lead.id};
      }
      const tag=await tx.tag.upsert({where:{subscriberId_name:{subscriberId,name:p.sourceType === "probate_signal" ? "probate-review" : "pre-foreclosure"}},create:{subscriberId,name:p.sourceType === "probate_signal" ? "probate-review" : "pre-foreclosure"},update:{}});
      await tx.contactTag.upsert({where:{tagId_leadId:{tagId:tag.id,leadId:p.leadId!}},create:{tagId:tag.id,leadId:p.leadId},update:{}});
      if (sub) await tx.customerLeadState.upsert({where:{subscriberId_leadId:{subscriberId,leadId:p.leadId!}},create:{subscriberId,leadId:p.leadId!},update:{}});
      await tx.crmTask.upsert({where:{id:`pipeline:${p.id}:verify`},create:{id:`pipeline:${p.id}:verify`,subscriberId,leadId:p.leadId,title:"Review source, property, living contact and outreach permission",description:`Notice/signal: ${p.sourceRefId}`,dueDate:new Date()},update:{}});
      await tx.crmActivity.upsert({where:{id:`pipeline:${p.id}:promoted`},create:{id:`pipeline:${p.id}:promoted`,subscriberId,leadId:p.leadId,type:"pipeline_promoted",title:"Verified opportunity added to CRM",description:`Source ${p.sourceRefId}; sale ${p.saleDate?.toISOString().slice(0,10)||"not_stated"}`,metadata:json({pipelineId:p.id})},update:{}});
      await event(tx,p,actor,"crm_promoted",{leadId:p.leadId},"in_crm"); break;
    }
    case "draft": return createDraft(tx,p,actor,c);
    case "edit_touch": {
      const t=await tx.pipelineTouch.findFirst({where:{id:c.touchId,pipelineId:p.id}});
      if (!t || !["draft","approved"].includes(t.status)) throw new PipelineError("Only unsent drafts or approvals can be edited");
      if(t.channel === "sms" && c.body.length>1580) throw new PipelineError("SMS must be at most 1580 characters",400);
      const recipient=["sms","call"].includes(t.channel)?normalizePhone(c.recipient):c.recipient;
      await tx.pipelineTouch.update({where:{id:t.id},data:{recipient,subject:c.subject,body:c.body,status:"draft",approvedBy:null,approvedAt:null,contentHash:null}});
      await event(tx,p,actor,"touch_edited",{touchId:t.id}); break;
    }
    case "approve_touch": case "discard_touch": case "record_delivery": {
      const t=await tx.pipelineTouch.findFirst({where:{id:c.touchId,pipelineId:p.id}});
      if(!t) throw new PipelineError("Touch not found",404);
      if(c.action === "discard_touch") {
        if(!["draft","approved"].includes(t.status)) throw new PipelineError("Touch cannot be discarded now");
        await tx.pipelineTouch.update({where:{id:t.id},data:{status:"discarded"}});
      } else {
        await assertTouchAllowed(tx,p,t);
        if(c.action === "approve_touch") {
          if(t.status!=="draft") throw new PipelineError("Only a draft can be approved");
          await tx.pipelineTouch.update({where:{id:t.id},data:{status:"approved",approvedBy:actor,approvedAt:new Date(),contentHash:touchHash(t)}});
        } else {
          if(t.channel === "sms") throw new PipelineError("SMS delivery must use the protected sender");
          if(t.status!=="approved" || t.contentHash!==touchHash(t)) throw new PipelineError("Exact message approval required");
          await tx.pipelineTouch.update({where:{id:t.id},data:{status:"sent",sentAt:new Date(),providerRef:"evidence" in c?c.evidence:null}});
        }
      }
      await event(tx,p,actor,c.action,{touchId:t.id,...(c.action === "record_delivery"?{evidence:c.evidence}:{})}); break;
    }
    case "appointment": {
      if(!p.leadId) throw new PipelineError("Promote to CRM first");
      const appointment=await tx.pipelineAppointment.create({data:{pipelineId:p.id,at:new Date(c.at),kind:c.kind,outcome:c.outcome}});
      await event(tx,p,actor,"appointment_set",{appointmentId:appointment.id},"appointment_set"); break;
    }
    case "contract": {
      if(!p.leadId) throw new PipelineError("Promote to CRM first");
      if(c.signedAt && new Date(c.signedAt)>new Date()) throw new PipelineError("Signature cannot be future dated",400);
      const contract=await tx.pipelineContract.create({data:{pipelineId:p.id,kind:c.kind,version:c.version,documentRef:c.documentRef,signedAt:c.signedAt?new Date(c.signedAt):null}});
      if(c.signedAt && !p.dealId) {
        const deal=await tx.deal.create({data:{subscriberId,leadId:p.leadId,title:p.propertyAddress||"Property opportunity",propertyAddress:p.propertyAddress,stage:"under_contract",type:p.business,contractDate:new Date(c.signedAt),sellerName:p.ownerName}});
        await tx.leadPipeline.update({where:{id:p.id},data:{dealId:deal.id}});
        for(const label of ["Confirm inspection deadline","Confirm appraisal deadline","Confirm closing date","Verify closing documents"]) await tx.transactionChecklistItem.create({data:{pipelineId:p.id,label}});
      }
      await event(tx,p,actor,"contract_recorded",{contractId:contract.id},c.signedAt?"in_transaction":"contract_sent"); break;
    }
    case "checklist": {
      const task=await tx.transactionChecklistItem.create({data:{pipelineId:p.id,label:c.label,dueAt:c.dueAt?new Date(c.dueAt):null}});
      await event(tx,p,actor,"deadline_proposed",{taskId:task.id}); break;
    }
    case "edit_task": {
      const task=await tx.transactionChecklistItem.findFirst({where:{id:c.taskId,pipelineId:p.id}});
      if(!task || task.status==="completed") throw new PipelineError("Only unfinished tasks can be edited");
      await tx.transactionChecklistItem.update({where:{id:task.id},data:{label:c.label,dueAt:c.dueAt?new Date(c.dueAt):null,status:"proposed",confirmedBy:null}});
      if(task.crmTaskId)await tx.crmTask.update({where:{id:task.crmTaskId},data:{status:"cancelled"}});
      await event(tx,p,actor,"deadline_edited",{taskId:task.id});break;
    }
    case "confirm_task": case "complete_task": {
      const task=await tx.transactionChecklistItem.findFirst({where:{id:c.taskId,pipelineId:p.id}});
      if(!task) throw new PipelineError("Task not found",404);
      if(c.action === "complete_task" && task.status!=="confirmed") throw new PipelineError("Confirm the proposed task first");
      const crmTaskId=task.crmTaskId||`pipeline-task:${task.id}`;
      const done=c.action === "complete_task";
      await tx.crmTask.upsert({where:{id:crmTaskId},create:{id:crmTaskId,subscriberId,leadId:p.leadId,dealId:p.dealId,title:task.label,dueDate:task.dueAt,status:done?"completed":"pending"},update:{title:task.label,dueDate:task.dueAt,status:done?"completed":"pending",completedAt:done?new Date():null}});
      await tx.transactionChecklistItem.update({where:{id:task.id},data:{crmTaskId,status:done?"completed":"confirmed",confirmedBy:actor,completedAt:done?new Date():null}});
      await event(tx,p,actor,c.action,{taskId:task.id}); break;
    }
    case "receipt": {
      if(!p.dealId) throw new PipelineError("An executed contract and linked deal are required");
      if(new Date(c.collectedAt)>new Date()) throw new PipelineError("Collected revenue cannot be future dated",400);
      const prior=await tx.pipelineReceipt.findUnique({where:{receiptRef:c.receiptRef}});
      if(prior && (prior.pipelineId!==p.id || prior.amountCents!==c.amountCents)) throw new PipelineError("Receipt already belongs to another record or amount");
      if(!prior) await tx.pipelineReceipt.create({data:{pipelineId:p.id,receiptRef:c.receiptRef,amountCents:c.amountCents,collectedAt:new Date(c.collectedAt),recordedBy:actor}});
      const total=await tx.pipelineReceipt.aggregate({where:{pipelineId:p.id},_sum:{amountCents:true}});
      await tx.deal.update({where:{id:p.dealId},data:{actualRevenue:(total._sum.amountCents||0)/100}});
      await event(tx,p,actor,"revenue_recorded",{receiptRef:c.receiptRef,amountCents:c.amountCents}); break;
    }
    case "close": {
      if(c.outcome === "closed_won") {
        if(!p.dealId) throw new PipelineError("A linked deal is required");
        const count=await tx.pipelineReceipt.count({where:{pipelineId:p.id}});
        if(!count && !c.reason) throw new PipelineError("Record collected revenue or an explicit no-revenue reason");
        await tx.leadPipeline.update({where:{id:p.id},data:{noRevenueReason:count?null:c.reason}});
      } else if(!c.reason) throw new PipelineError("Lost reason is required");
      else await tx.leadPipeline.update({where:{id:p.id},data:{lostReason:c.reason}});
      if(p.dealId) await tx.deal.update({where:{id:p.dealId},data:{stage:c.outcome,closedDate:new Date()}});
      if(p.leadId) await tx.lead.update({where:{id:p.leadId},data:{closedAt:new Date()}});
      await event(tx,p,actor,c.outcome,{reason:c.reason||null},c.outcome); break;
    }
    case "do_not_contact": case "dismiss": case "replied": {
      const stage={do_not_contact:"do_not_contact",dismiss:"dismissed",replied:"replied"}[c.action];
      if(c.action === "do_not_contact") {
        await tx.pipelineTouch.updateMany({where:{pipelineId:p.id,status:{in:["draft","approved"]}},data:{status:"discarded"}});
        const phones=await tx.phoneContactability.findMany({where:{pipelineId:p.id}});
        for(const {e164} of phones) await tx.smsEnrollment.updateMany({where:{phoneNumber:e164,status:"active"},data:{status:"paused"}});
      }
      await event(tx,p,actor,c.action,{reason:c.reason},stage); break;
    }
    case "trace_request": {
      if(!p.verifiedAt) throw new PipelineError("Verify the owner first");
      const trace=await tx.skipTraceRequest.create({data:{pipelineId:p.id,vendor:c.vendor,count:c.count,maxCostCents:c.maxCostCents}});
      await event(tx,p,actor,"skip_trace_requested",{traceId:trace.id}); return trace;
    }
    case "trace_approve": case "trace_import": {
      const trace=await tx.skipTraceRequest.findFirst({where:{id:c.traceId,pipelineId:p.id}});
      if(!trace) throw new PipelineError("Trace request not found",404);
      if(c.action === "trace_approve") {
        if(trace.status!=="requested") throw new PipelineError("Only a requested trace can be approved");
        await tx.skipTraceRequest.update({where:{id:trace.id},data:{status:"approved",approvedBy:actor,approvedAt:new Date()}});
      } else {
        if(trace.status!=="approved" || c.actualCostCents>trace.maxCostCents) throw new PipelineError("Trace needs approval within the recorded budget");
        for(const phone of c.phones) { const e164=normalizePhone(phone); await tx.phoneContactability.upsert({where:{pipelineId_e164:{pipelineId:p.id,e164}},create:{pipelineId:p.id,e164},update:{}}); }
        await tx.skipTraceRequest.update({where:{id:trace.id},data:{status:"done",actualCostCents:c.actualCostCents,vendorRef:c.vendorRef}});
      }
      await event(tx,p,actor,c.action,{traceId:trace.id}); break;
    }
  }
  return {pipelineId:p.id,ok:true};
}
