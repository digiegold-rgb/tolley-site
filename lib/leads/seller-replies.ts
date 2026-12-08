import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
export async function recordSellerReply(tx:Prisma.TransactionClient,input:{email:string;event:'reply'|'bounce'|'unsubscribe';messageId?:string;receivedAt?:string;text?:string}){
 const email=input.email.trim().toLowerCase();
 const rows=await tx.$queryRaw<{id:string;subscriberId:string;inquiryId:string}[]>`SELECT id,"subscriberId","inquiryId" FROM "SellerEnrollment" WHERE email=${email} FOR UPDATE`;
 for(const row of rows){
 const messageId=input.messageId||'legacy-'+input.event;
 const id='seller-reply:'+createHash('sha256').update(row.id+':'+messageId).digest('hex');
 const inserted=await tx.$executeRaw`INSERT INTO "SellerReply" (id,"enrollmentId",kind,"messageId","receivedAt",body) VALUES (${id},${row.id},${input.event},${messageId},${input.receivedAt?new Date(input.receivedAt):new Date()},${input.text?.slice(0,8000)||null}) ON CONFLICT DO NOTHING`;
 await tx.$executeRaw`UPDATE "SellerEnrollment" SET status=${input.event==='reply'?'replied':'stopped'},"stoppedAt"=COALESCE("stoppedAt",now()) WHERE id=${row.id}`;
 await tx.$executeRaw`UPDATE "SellerDelivery" SET status='suppressed',"lastError"='Contact replied or stopped' WHERE "enrollmentId"=${row.id} AND status='pending'`;
 if(!inserted)continue;
 const link=await tx.crmActivity.findUnique({where:{id:'housing-intel:'+row.inquiryId},select:{leadId:true}});
 await tx.crmActivity.create({data:{id,subscriberId:row.subscriberId,leadId:link?.leadId,type:'seller_'+input.event,title:input.event==='reply'?'Seller replied — your conversation is ready':'Seller follow-up stopped',description:input.text?.slice(0,8000),metadata:{inquiryId:row.inquiryId,messageId,receivedAt:input.receivedAt||null}}});
 if(input.event==='reply')await tx.leadNotification.createMany({skipDuplicates:true,data:{id:id+':notify',kind:'seller_reply',leadId:row.inquiryId,channel:'telegram',payload:{message:'A seller replied. Open https://www.tolley.io/leads/seller-engine to read the conversation and respond.'}}});
 if(input.event==='reply')await tx.crmTask.upsert({where:{id:id+':respond'},create:{id:id+':respond',subscriberId:row.subscriberId,leadId:link?.leadId,type:'follow_up',title:'Reply to interested seller',description:input.text?.slice(0,8000)||'A reply was detected. Open the monitored mailbox to read it.',priority:'high',dueDate:new Date()},update:{}});
 }
}
