import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { assertTouchAllowed, event, transaction } from "./store";
import { PipelineError, touchHash } from "./policy";

type Sender = (to:string, body:string, claimToken:string) => Promise<string>;
// Dependency injection permits an end-to-end acceptance run without importing
// Twilio or making a network request. Runtime routes use only the real adapter.
export async function deliverApprovedSms(touchId:string, actor:string, sender:Sender) {
  const claimToken=randomUUID();
  const t=await transaction(async tx=>{
    const touch=await tx.pipelineTouch.findUnique({where:{id:touchId},include:{pipeline:true}});
    if(!touch) throw new PipelineError("Touch not found",404);
    if(touch.status === "sent") return touch;
    if(touch.status!=="approved" || touch.channel!=="sms" || !touch.approvedBy || touch.contentHash!==touchHash(touch)) throw new PipelineError("An unchanged approved SMS is required");
    await assertTouchAllowed(tx,touch.pipeline,touch);
    await tx.pipelineTouch.update({where:{id:touch.id},data:{status:"sending",claimToken,claimedAt:new Date()}});
    await event(tx,touch.pipeline,actor,"delivery_claimed",{touchId});
    return touch;
  });
  if(t.status === "sent") return {ok:true,alreadySent:true,providerRef:t.providerRef};
  let providerRef:string;
  try { providerRef=await sender(t.recipient,t.body,claimToken); }
  catch {
    // A timeout can mean the carrier accepted the message. Never auto-retry.
    await prisma.pipelineTouch.update({where:{id:t.id},data:{status:"delivery_unknown",failure:"Delivery failed or is uncertain; reconcile with the provider before another message."}});
    throw new PipelineError("Delivery is uncertain; reconcile with the provider. Automatic retry is blocked.",502);
  }
  await transaction(async tx=>{
    await tx.pipelineTouch.update({where:{id:t.id},data:{status:"sent",sentAt:new Date(),providerRef}});
    const p=await tx.leadPipeline.findUniqueOrThrow({where:{id:t.pipelineId}});
    await event(tx,p,actor,"touch_sent",{touchId,providerRef});
  });
  return {ok:true,providerRef};
}
