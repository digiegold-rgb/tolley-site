import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { body,failure,response } from "@/lib/foreclosure/http";
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('pause'),paused:z.boolean()}).strict(),
 z.object({action:z.literal('coordinator-pause'),paused:z.boolean()}).strict(),
 z.object({action:z.literal('outcome'),id:z.string().min(1).max(128),outcome:z.enum(['conversation','appointment','closed','replied','bounced','stop'])}).strict(),
]);
export async function POST(req:Request) {
 try {
 const session=await ownerToolSession();
 if(!session?.user?.id)return response({error:"Owner MFA required"},401);
 if(req.headers.get("origin")!==new URL(req.url).origin)return response({error:"Invalid origin"},403);
 const reviewer=session.user.id; const v=input.parse(await body(req,2048));
 if(v.action==='pause')await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET paused=${v.paused} WHERE id='owner'`;
 else if(v.action==='coordinator-pause')await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "coordinatorPaused"=${v.paused} WHERE id='owner'`;
 else await prisma.$transaction(async tx=>{
   const updated=await tx.$executeRaw`UPDATE "HousingAcquisition" SET outcome=${v.outcome},"outcomeAt"=now(),"reviewerId"=${reviewer},"stoppedAt"=now() WHERE id=${v.id}`;
   if(v.outcome==='conversation') await tx.$executeRaw`UPDATE "HousingAcquisition" SET "conversationAt"=COALESCE("conversationAt",now()) WHERE id=${v.id}`;
   if(v.outcome==='appointment') await tx.$executeRaw`UPDATE "HousingAcquisition" SET "appointmentAt"=COALESCE("appointmentAt",now()) WHERE id=${v.id}`;
   if(!updated)throw new Error('Unknown inquiry');
   await tx.$executeRaw`UPDATE "HousingDelivery" SET status='suppressed' WHERE "acquisitionId"=${v.id} AND status='pending'`;
 });
 return response({saved:true});
 }catch(e){return failure(e);}
}
