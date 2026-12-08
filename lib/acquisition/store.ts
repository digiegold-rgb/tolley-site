import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONSENT_TEXT, preferencesSchema } from "./policy";
import {recordSellerReply} from '@/lib/leads/seller-replies';
import {enqueueHousingInquiry} from '@/lib/leads/intelligence-queue';
export async function enroll(tx: Prisma.TransactionClient, lead: {id:string; email:string|null}, input: unknown) {
  const preferences = preferencesSchema.parse(input ?? {});
  const consent = preferences.emailUpdates && !!lead.email;
  const inserted = await tx.$executeRaw`INSERT INTO "HousingAcquisition" (id,preferences,"consentText","consentedAt",token)
    VALUES (${lead.id},${JSON.stringify(preferences)}::jsonb,${consent ? CONSENT_TEXT : null},${consent ? new Date() : null},${randomBytes(32).toString("hex")}) ON CONFLICT (id) DO NOTHING`;
  if (inserted && lead.email) await tx.$executeRaw`INSERT INTO "HousingDelivery" (id,"acquisitionId",kind) VALUES (${lead.id+":ack"},${lead.id},'ack') ON CONFLICT DO NOTHING`;
  if(inserted)await enqueueHousingInquiry(tx,lead.id);
}
export async function manage(token: string, action: "stop" | "confirm") {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const found=await prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "HousingAcquisition" WHERE token=${token} FOR UPDATE`;
    if (!rows[0]) return false;
    const id = rows[0].id;
    if (action === "stop") {
      await tx.$executeRaw`UPDATE "HousingAcquisition" SET "stoppedAt"=now() WHERE id=${id}`;
      await tx.$executeRaw`UPDATE "HousingDelivery" SET status='suppressed' WHERE "acquisitionId"=${id} AND status='pending'`;
    } else {
      const count = await tx.$executeRaw`UPDATE "HousingAcquisition" SET "confirmedAt"=now() WHERE id=${id} AND "consentedAt" IS NOT NULL AND "confirmedAt" IS NULL AND "stoppedAt" IS NULL`;
      if (count) for (const day of [3,7]) await tx.$executeRaw`INSERT INTO "HousingDelivery" (id,"acquisitionId",kind,"availableAt") VALUES (${id+":followup:"+day},${id},'followup',${new Date(Date.now()+day*86400000)}) ON CONFLICT DO NOTHING`;
    }
    return true;
  });
  // Commit the stop first. Do not take enrollment locks while holding an inquiry
  // lock: the sender locks its enrollment before rechecking the inquiry.
  if(found&&action==='stop'&&process.env.SELLER_CAMPAIGNS_ENABLED==='1'){
    const rows=await prisma.$queryRaw<{email:string}[]>`SELECT a.email FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h.token=${token}`;
    if(rows[0]?.email)await prisma.$transaction(tx=>recordSellerReply(tx,{email:rows[0].email,event:'unsubscribe'}));
  }
  return found;
}
