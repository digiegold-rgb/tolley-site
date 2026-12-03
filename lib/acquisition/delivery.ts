import { prisma } from "@/lib/prisma";
import { sendPlainEmail } from "@/lib/leads/email-transport";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_PHONE } from "@/lib/homes";
import { searchPublicProperties } from "@/lib/property-store";
import { canFollowUp, preferencesSchema, validAcquisitionEmail } from "./policy";
type Row = {id:string; acquisitionId:string; kind:string; email:string; token:string; preferences:unknown; structured:Record<string,unknown>; consentedAt:Date|null; confirmedAt:Date|null; stoppedAt:Date|null; leadStatus:string};
export async function deliverAcquisition(send = sendPlainEmail) {
  if (process.env.HOUSING_ACQUISITION_ENABLED !== "1" || process.env.HOUSING_EMAIL_ENABLED !== "1") return {status:"disabled",sent:0};
  if (!process.env.EMAIL_SERVER_HOST || !process.env.EMAIL_SERVER_USER) return {status:"email_unconfigured",sent:0};
  const control = await prisma.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "HousingAcquisitionControl" WHERE id='owner'`;
  if (control[0]?.paused !== false) return {status:"paused",sent:0};
  // SMTP has no reliable idempotency contract: uncertain attempts require review, never blind retry.
  await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='review',"lastError"='Interrupted attempt; verify provider delivery before any resend' WHERE status='sending' AND "attemptedAt" < now()-interval '10 minutes'`;
  let sent=0;
  for(let n=0;n<1;n++) {
    const rows = await prisma.$queryRaw<Row[]>`SELECT d.id,d."acquisitionId",d.kind,a.email,a.structured,a.status AS "leadStatus",h.token,h.preferences,h."consentedAt",h."confirmedAt",h."stoppedAt"
      FROM "HousingDelivery" d JOIN "HousingAcquisition" h ON h.id=d."acquisitionId" JOIN "LeadAction" a ON a.id=h.id
      WHERE d.status='pending' AND d."availableAt"<=now() ORDER BY d."availableAt" LIMIT 1`;
    const r=rows[0]; if(!r) break;
    const claim=await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='sending',"attemptedAt"=now() WHERE id=${r.id} AND status='pending'`;
    if(!claim) continue;
    try {
      if(!validAcquisitionEmail(r.email)) throw new Error("Invalid recipient");
      if(r.kind==='followup') {
        const health=await prisma.$queryRaw<{replyCheckedAt:Date|null}[]>`SELECT "replyCheckedAt" FROM "HousingAcquisitionControl" WHERE id='owner'`;
        if(!health[0]?.replyCheckedAt || Date.now()-Number(health[0].replyCheckedAt)>10*60000) {
          await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='pending',"availableAt"=now()+interval '15 minutes',"lastError"='Waiting for current mailbox scan' WHERE id=${r.id}`; continue;
        }
      }
      const prefs=preferencesSchema.parse(r.preferences);
      const base=`https://www.tolley.io/housing/email?token=${r.token}`;
      let text=`Your request has been saved for Jared. To talk about buying or selling in the KC metro, call ${HM_CONTACT_PHONE}.`;
      if(r.kind==='ack' && r.consentedAt) text+=`\n\nConfirm your optional property updates and seller guidance: ${base}&action=confirm`;
      if(r.kind==='followup') {
        if(process.env.HOUSING_REPLY_SYNC_ENABLED!=='1' || !process.env.HOUSING_MAILING_ADDRESS) {
          await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='pending',"availableAt"=now()+interval '1 day',"lastError"='Follow-up blocked: reply/bounce sync or mailing address not configured' WHERE id=${r.id}`; continue;
        }
        text=`Still considering your next move? Reply with your questions or call ${HM_CONTACT_PHONE}.\n\nFor a selling conversation, share your property address, condition and timeline: https://www.tolley.io/housing/sell`;
        if(r.structured?.intent==='buying' || r.structured?.intent==='investing') {
          if(!prefs.city && !r.structured?.zip) text=`Reply with your preferred KC city or ZIP, budget and bedroom needs so Jared can help narrow your search. Call ${HM_CONTACT_PHONE}.`;
          else {
            const result=await searchPublicProperties({city:prefs.city || undefined,zip:typeof r.structured.zip==='string' && /^\d{5}$/.test(r.structured.zip)?r.structured.zip:undefined,state:prefs.state,maxPrice:prefs.budgetMax,minBeds:prefs.minBeds,status:'Active'});
            if(!result.properties.length) {
              await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='skipped',"lastError"='No current matches' WHERE id=${r.id}`; continue;
            }
            text=`Current listings matching your shared criteria (checked ${result.checkedAt}). Other requirements need Jared's review.\n\n`+result.properties.slice(0,3).map(p=>`${p.address}, ${p.city}, ${p.state} — $${p.price.toLocaleString('en-US')}\n${p.attribution}\n${p.url}`).join('\n\n')+`\n\n${result.notice}\nCall ${HM_CONTACT_PHONE} to discuss a showing.`;
          }
        }
      }
      // Serialize deliveries to the same mailbox, and recheck stop state just before sending.
      await prisma.$transaction(async tx=>{
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${r.email}))`;
        const current=await tx.$queryRaw<Row[]>`SELECT h."consentedAt",h."confirmedAt",h."stoppedAt",a.status AS "leadStatus" FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h.id=${r.acquisitionId} FOR UPDATE OF h`;
        const c=current[0];
        const counts=await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "HousingDelivery" d JOIN "LeadAction" a ON a.id=d."acquisitionId" WHERE a.email=${r.email} AND d.kind='followup' AND d."sentAt">now()-interval '7 days'`;
        const stopped=await tx.$queryRaw<{id:string}[]>`SELECT h.id FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE a.email=${r.email} AND h."stoppedAt" IS NOT NULL LIMIT 1`;
        const paused=await tx.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "HousingAcquisitionControl" WHERE id='owner'`;
        if(!c || stopped.length || paused[0]?.paused!==false || !['new','acknowledged'].includes(c.leadStatus) || (r.kind==='followup' && !canFollowUp({consent:!!c.consentedAt,confirmed:!!c.confirmedAt,stopped:!!c.stoppedAt,leadStatus:c.leadStatus,sentLastWeek:counts[0].count}))) {
          await tx.$executeRaw`UPDATE "HousingDelivery" SET status='suppressed' WHERE id=${r.id}`; return;
        }
        try {
          await send({to:r.email,replyTo:process.env.EMAIL_SERVER_USER,subject:r.kind==='ack'?'Your KC real estate request':'Your KC real estate follow-up',text:text+`\n\n${HM_AGENT_NAME} · ${HM_COMPANY}\n${HM_BROKERAGE}\n${process.env.HOUSING_MAILING_ADDRESS || ''}\nStop these emails: ${base}&action=stop`});
          await tx.$executeRaw`UPDATE "HousingDelivery" SET status='sent',"sentAt"=now(),"lastError"=NULL WHERE id=${r.id}`; sent++;
        } catch {
          await tx.$executeRaw`UPDATE "HousingDelivery" SET status='review',"lastError"='Delivery uncertain or rejected; check provider before resending' WHERE id=${r.id}`;
        }
      },{timeout:30000});
    } catch {
      await prisma.$executeRaw`UPDATE "HousingDelivery" SET status='review',"lastError"='Preparation or delivery failed; no automatic retry' WHERE id=${r.id}`;
    }
  }
  return {status:'processed',sent};
}
