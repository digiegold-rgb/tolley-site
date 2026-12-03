import { prisma } from "@/lib/prisma";
import { PipelineError, touchHash } from "./policy";
import { normalizePhone } from "@/lib/sms-optout";
import { assertTouchAllowed } from "./store";

// Match normalized digits in legacy tables too. No fallback to sending if the
// policy database is unavailable. These queries do not modify legacy records.
export async function isProtectedPhone(value: string, leadId?: string) {
  const phone=normalizePhone(value);
  if(!phone)throw new PipelineError("Invalid phone number",400);
  const digits=/^\+1\d{10}$/.test(phone)?phone.slice(2):phone.slice(1);
  if(await prisma.phoneContactability.findFirst({where:{e164:phone},select:{id:true}})) return true;
  const rows=await prisma.$queryRaw<{id:string}[]>`
    SELECT "id" FROM "Lead" WHERE
      (right(regexp_replace(coalesce("ownerPhone", ''), '[^0-9]', '', 'g'),${digits.length}::int) = ${digits} OR "id" = ${leadId||""})
      AND ("source" ~* '(probate|distress|foreclosure|tax.sale|pipeline)' OR EXISTS
        (SELECT 1 FROM "LeadPipeline" p WHERE p."leadId" = "Lead"."id") OR EXISTS (SELECT 1 FROM "ProbateSignal" s WHERE s."leadId" = "Lead"."id") OR EXISTS (SELECT 1 FROM "DistressSignal" s WHERE s."leadId" = "Lead"."id"))
    UNION ALL SELECT "id" FROM "GrowthLead" WHERE "offer" = 'listing'
      AND right(regexp_replace(coalesce("phone", ''), '[^0-9]', '', 'g'),${digits.length}::int) = ${digits}
    LIMIT 1`;
  return rows.length>0;
}
export async function isProtectedEmail(value: string) {
  const email=value.trim().toLowerCase();
  if(await prisma.pipelineEmailPermission.findFirst({where:{email},select:{id:true}})) return true;
  const rows=await prisma.$queryRaw<{id:string}[]>`
    SELECT "id" FROM "Lead" WHERE lower("ownerEmail") = ${email}
      AND ("source" ~* '(probate|distress|foreclosure|tax.sale|pipeline)' OR EXISTS
        (SELECT 1 FROM "LeadPipeline" p WHERE p."leadId" = "Lead"."id") OR EXISTS (SELECT 1 FROM "ProbateSignal" s WHERE s."leadId" = "Lead"."id") OR EXISTS (SELECT 1 FROM "DistressSignal" s WHERE s."leadId" = "Lead"."id"))
    UNION ALL SELECT "id" FROM "GrowthLead" WHERE "offer" = 'listing' AND lower("email") = ${email}
    LIMIT 1`;
  return rows.length>0;
}
export async function assertSmsBoundary(to: string, body: string, claimToken?: string) {
  const phone=normalizePhone(to);
  if(!phone)throw new PipelineError("Invalid phone number",400);
  if(!await isProtectedPhone(phone) && !claimToken) return;
  if(!claimToken) throw new PipelineError("Owner outreach requires an exact approved pipeline message",403);
  const t=await prisma.pipelineTouch.findUnique({where:{claimToken},include:{pipeline:true}});
  if(!t || t.status!=="sending" || t.channel!=="sms" || t.recipient!==phone || t.body!==body || !t.approvedBy || t.contentHash!==touchHash(t)) throw new PipelineError("Invalid or changed message approval",403);
  if(!t.claimedAt || Date.now()-t.claimedAt.getTime()>60000) throw new PipelineError("Delivery claim expired",403);
  await assertTouchAllowed(prisma,t.pipeline,t);
}
