import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {body,failure,response} from '@/lib/leads/service-http';
import {recordSellerReply} from '@/lib/leads/seller-replies';
import {recordInboundReply} from '@/lib/leads/inbound-replies';
function authorized(req:Request){const secret=process.env.HOUSING_DELIVERY_EVENT_SECRET;const value=req.headers.get('authorization')||'';return !!secret && Buffer.byteLength(value)===Buffer.byteLength(`Bearer ${secret}`) && timingSafeEqual(Buffer.from(value),Buffer.from(`Bearer ${secret}`));}
const schema=z.object({email:z.email().max(254),event:z.enum(['reply','bounce','unsubscribe']),messageId:z.string().min(1).max(500).optional(),receivedAt:z.iso.datetime().optional(),text:z.string().max(8000).optional()}).strict();
// Private adapter endpoint; a mailbox/provider adapter must verify upstream events.
export async function POST(req:Request){
 if(!authorized(req))return response({error:'Unauthorized'},401);
 try {
 const input=await body(req,16000);
 if(input?.event==='scan_complete' && Object.keys(input).length===1){await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=now() WHERE id='owner'`;return response({saved:true});}
 const v=schema.parse(input); const email=v.email.toLowerCase();
 await prisma.$transaction(async tx=>{
 await recordInboundReply(tx,v);
 if(process.env.SELLER_CAMPAIGNS_ENABLED==='1')await recordSellerReply(tx,v);
 await tx.$executeRaw`UPDATE "HousingAcquisition" h SET "stoppedAt"=now(),outcome=${v.event==='reply'?'replied':v.event==='bounce'?'bounced':'stop'},"outcomeAt"=now() FROM "LeadAction" a WHERE a.id=h.id AND lower(a.email)=${email}`;
 await tx.$executeRaw`UPDATE "HousingDelivery" d SET status='suppressed' FROM "LeadAction" a WHERE a.id=d."acquisitionId" AND lower(a.email)=${email} AND d.status='pending'`;
 });return response({saved:true});
 }catch(e){return failure(e);}
}

export async function GET(req:Request){
 if(!authorized(req))return response({error:'Unauthorized'},401);
 const original=await prisma.$queryRaw<{email:string;since:Date}[]>`SELECT a.email,min(d."sentAt") AS since FROM "HousingDelivery" d JOIN "HousingAcquisition" h ON h.id=d."acquisitionId" JOIN "LeadAction" a ON a.id=h.id WHERE h."stoppedAt" IS NULL AND d."sentAt">now()-interval '14 days' GROUP BY a.email LIMIT 101`;
 const sellers=process.env.SELLER_CAMPAIGNS_ENABLED==='1'?await prisma.$queryRaw<{email:string;since:Date}[]>`SELECT e.email,min(d."sentAt") AS since FROM "SellerDelivery" d JOIN "SellerEnrollment" e ON e.id=d."enrollmentId" WHERE d."sentAt">now()-interval '30 days' GROUP BY e.email LIMIT 101`:[];
 const owner=process.env.LEADS_DESK_SUBSCRIBER_ID;
 const inbound=process.env.LEAD_INTELLIGENCE_ENABLED==='1'&&owner?await prisma.$queryRaw<{email:string;since:Date}[]>`SELECT l."ownerEmail" AS email,greatest(min((j.input->>'inquiryAt')::timestamptz),now()-interval '30 days') AS since FROM "LeadIntelligenceJob" j JOIN "Lead" l ON l.id=j."leadId" AND l."ownerSubscriberId"=j."subscriberId" WHERE j."subscriberId"=${owner} AND j.status<>'suppressed' AND j."createdAt">now()-interval '90 days' AND l."ownerEmail" IS NOT NULL GROUP BY l."ownerEmail" HAVING count(DISTINCT l.id)=1 LIMIT 101`:[];
 const merged=new Map<string,{email:string;since:Date}>();for(const r of [...original,...sellers,...inbound]){const k=r.email.toLowerCase();const old=merged.get(k);if(!old||r.since<old.since)merged.set(k,{email:k,since:r.since});}const recipients=[...merged.values()];
 if(recipients.length>100)return response({error:'Mailbox adapter capacity exceeded'},503);
 return response({recipients});
}
