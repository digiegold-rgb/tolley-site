import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {enrollSeller,deliverSeller,sellerWindow,renderSellerTemplate} from '../lib/leads/seller-delivery';
import {recordSellerReply} from '../lib/leads/seller-replies';
async function main(){
 if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55476/tolley_seller_acquisition')throw Error('Dedicated seller test database required');
 const user=await prisma.user.create({data:{email:randomUUID()+'@example.invalid'}});
 const sub=await prisma.leadSubscriber.create({data:{userId:user.id,farmZips:[],farmCities:[],specialties:[]}});
 const cid=randomUUID(),config={name:'Test',offer:'personalized_selling_plan',cities:['Independence'],newProspectsPerDay:5,messagesPerDay:15,steps:[0,3,8].map(day=>({day,channel:'email',subject:'Test plan',body:'Hello {{name}}, your selling plan: {{planUrl}}'}))};
 const hash=createHash('sha256').update(JSON.stringify(config)).digest('hex');
 await prisma.$executeRaw`INSERT INTO "SellerCampaign" (id,"subscriberId",config,"configHash",status,"approvedHash") VALUES (${cid},${sub.id},${JSON.stringify(config)}::jsonb,${hash},'approved',${hash})`;
 await prisma.$executeRaw`INSERT INTO "HousingAcquisitionControl" (id,paused,"replyCheckedAt") VALUES ('owner',false,now()) ON CONFLICT(id) DO UPDATE SET paused=false,"replyCheckedAt"=now()`;
 async function add(consented=true){
 const email=randomUUID()+'@example.invalid',id=randomUUID();
 await prisma.leadAction.create({data:{id,receiptToken:randomUUID(),subsite:'homes',action:'request_realtor_consult',email,name:'Test Seller',structured:{intent:'seller'}}});
 await prisma.$executeRaw`INSERT INTO "HousingAcquisition" (id,preferences,token,"consentedAt","confirmedAt") VALUES (${id},'{"city":"Independence"}'::jsonb,${randomUUID()},${consented?new Date():null},${consented?new Date():null})`;
 await prisma.crmActivity.create({data:{id:'housing-intel:'+id,subscriberId:sub.id,type:'intelligence_inquiry',title:'Test'}});
 return {id,email};
 }
 const invalid=await add(false);await assert.rejects(enrollSeller(sub.id,cid,invalid.id,1),/confirmed email/);
 const inquiry=await add();const enrollment=await enrollSeller(sub.id,cid,inquiry.id,1);
 assert.equal((await enrollSeller(sub.id,cid,inquiry.id,1)).replayed,true);
 await assert.rejects(enrollSeller('other',cid,inquiry.id,1),/approve/);
 process.env.SELLER_CAMPAIGNS_ENABLED='1';process.env.HOUSING_REPLY_SYNC_ENABLED='1';process.env.EMAIL_SERVER_USER='test@example.invalid';process.env.HOUSING_MAILING_ADDRESS='Test office';
 assert.equal(sellerWindow(new Date('2026-12-12T16:00:00Z')),false);assert.equal(sellerWindow(new Date('2026-12-08T16:00:00Z')),true);
 assert.match(renderSellerTemplate('{{planUrl}}','Test',cid),/utm_campaign=/);
 // All times are explicit and fixture-only; never send real messages.
 const now=new Date('2026-12-08T16:00:00Z');
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=${now} WHERE id='owner'`;
 let sent=0;const send=async()=>{sent++;};
 const parallel=await Promise.all([deliverSeller(send,now),deliverSeller(send,now)]);
 assert.equal(parallel.reduce((a,r)=>a+r.sent,0),1);assert.equal(sent,1);
 await deliverSeller(send,now);assert.equal(sent,1);
 const payload={email:inquiry.email,event:'reply' as const,messageId:'fixture-'+randomUUID(),receivedAt:new Date().toISOString(),text:'Yes, I would like a selling plan.'};
 await prisma.$transaction(async tx=>{await recordSellerReply(tx,payload);await recordSellerReply(tx,payload);});
 const states=await prisma.$queryRaw<{status:string}[]>`SELECT status FROM "SellerEnrollment" WHERE id=${enrollment.id}`;assert.equal(states[0].status,'replied');
 const replies=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM "SellerReply" WHERE "enrollmentId"=${enrollment.id}`;assert.equal(replies[0].n,1);
 assert.equal(await prisma.crmTask.count({where:{subscriberId:sub.id,title:'Reply to interested seller'}}),1);
 assert.equal(await prisma.leadNotification.count({where:{kind:'seller_reply',leadId:inquiry.id}}),1);
 const next=await add();await enrollSeller(sub.id,cid,next.id,1);
 await deliverSeller(async()=>{throw Error('uncertain transport');},now);
 await deliverSeller(send,now);assert.equal(sent,1);
 const uncertain=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM "SellerDelivery" d JOIN "SellerEnrollment" e ON e.id=d."enrollmentId" WHERE e."inquiryId"=${next.id} AND d.status='review'`;assert.equal(uncertain[0].n,1);
 const last=await add();await enrollSeller(sub.id,cid,last.id,1);
 await prisma.$executeRaw`UPDATE "SellerCampaign" SET version=2,status='draft',"approvedHash"=NULL WHERE id=${cid}`;
 await deliverSeller(send,now);assert.equal(sent,1);
 // A new-contact cap must not starve an eligible follow-up behind that contact.
 const limitedId=randomUUID(),limitedConfig={...config,newProspectsPerDay:1,messagesPerDay:3};
 const limitedHash=createHash('sha256').update(JSON.stringify(limitedConfig)).digest('hex');
 await prisma.$executeRaw`INSERT INTO "SellerCampaign" (id,"subscriberId",config,"configHash",status,"approvedHash") VALUES (${limitedId},${sub.id},${JSON.stringify(limitedConfig)}::jsonb,${limitedHash},'approved',${limitedHash})`;
 const older=await add(),blocked=await add();
 const olderEnrollment=await enrollSeller(sub.id,limitedId,older.id,1),blockedEnrollment=await enrollSeller(sub.id,limitedId,blocked.id,1);
 await prisma.$executeRaw`UPDATE "SellerDelivery" SET status='sent',"sentAt"=${new Date(now.getTime()-4*86400000)},"attemptedAt"=${new Date(now.getTime()-4*86400000)} WHERE "enrollmentId"=${olderEnrollment.id} AND step=0`;
 await prisma.$executeRaw`UPDATE "SellerDelivery" SET "availableAt"=${new Date(now.getTime()-86400000)} WHERE "enrollmentId"=${olderEnrollment.id} AND step=1`;
 await prisma.$executeRaw`UPDATE "SellerDelivery" SET "availableAt"=${new Date(now.getTime()-7*86400000)} WHERE "enrollmentId"=${blockedEnrollment.id} AND step=0`;
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=${new Date(now.getTime()-11*60000)} WHERE id='owner'`;
 await deliverSeller(send,now);assert.equal(sent,1);
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=${now} WHERE id='owner'`;
 await deliverSeller(send,now);assert.equal(sent,2);
 await deliverSeller(send,now);assert.equal(sent,2);
 const limitedDelivery=await prisma.sellerDelivery.findUniqueOrThrow({where:{id:blockedEnrollment.id+':0'}});assert.equal(limitedDelivery.status,'pending');
 await prisma.sellerCampaign.update({where:{id:limitedId},data:{status:'paused'}});
 console.log('PASS seller delivery: consent, isolation, enrollment replay, send window, parallel claim, cadence, reply stop/dedupe, uncertain transport, changed-approval gate, daily caps without follow-up starvation, stale mailbox gate.');
}
main().finally(()=>prisma.$disconnect());
