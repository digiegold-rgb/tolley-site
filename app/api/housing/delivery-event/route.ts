import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {body,failure,response} from '@/lib/foreclosure/http';
function authorized(req:Request){const secret=process.env.HOUSING_DELIVERY_EVENT_SECRET;const value=req.headers.get('authorization')||'';return !!secret && Buffer.byteLength(value)===Buffer.byteLength(`Bearer ${secret}`) && timingSafeEqual(Buffer.from(value),Buffer.from(`Bearer ${secret}`));}
const schema=z.object({email:z.email().max(254),event:z.enum(['reply','bounce','unsubscribe'])}).strict();
// Private adapter endpoint; a mailbox/provider adapter must verify upstream events.
export async function POST(req:Request){
 if(!authorized(req))return response({error:'Unauthorized'},401);
 try {
 const input=await body(req,2048);
 if(input?.event==='scan_complete' && Object.keys(input).length===1){await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=now() WHERE id='owner'`;return response({saved:true});}
 const v=schema.parse(input); const email=v.email.toLowerCase();
 await prisma.$transaction(async tx=>{
 await tx.$executeRaw`UPDATE "HousingAcquisition" h SET "stoppedAt"=now(),outcome=${v.event==='reply'?'replied':v.event==='bounce'?'bounced':'stop'},"outcomeAt"=now() FROM "LeadAction" a WHERE a.id=h.id AND a.email=${email}`;
 await tx.$executeRaw`UPDATE "HousingDelivery" d SET status='suppressed' FROM "LeadAction" a WHERE a.id=d."acquisitionId" AND a.email=${email} AND d.status='pending'`;
 });return response({saved:true});
 }catch(e){return failure(e);}
}

export async function GET(req:Request){
 if(!authorized(req))return response({error:'Unauthorized'},401);
 const recipients=await prisma.$queryRaw<{email:string;since:Date}[]>`SELECT a.email,min(d."sentAt") AS since FROM "HousingDelivery" d JOIN "HousingAcquisition" h ON h.id=d."acquisitionId" JOIN "LeadAction" a ON a.id=h.id WHERE h."stoppedAt" IS NULL AND d."sentAt">now()-interval '14 days' GROUP BY a.email LIMIT 101`;
 if(recipients.length>100)return response({error:'Mailbox adapter capacity exceeded'},503);
 return response({recipients});
}
