import {createHash} from 'node:crypto';
import {prisma} from '@/lib/prisma';
import {campaignSchema} from './intelligence-policy';
import {PipelineError} from '@/lib/foreclosure/policy';
import {sendPlainEmail,type PlainEmail} from './email-transport';
import {HM_AGENT_NAME,HM_BROKERAGE,HM_COMPANY} from '@/lib/homes';
export function sellerWindow(now:Date){
 const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',hour:'numeric',hourCycle:'h23'}).formatToParts(now);
 const weekday=p.find(v=>v.type==='weekday')?.value,hour=Number(p.find(v=>v.type==='hour')?.value);
 return !['Sat','Sun'].includes(weekday||'')&&hour>=9&&hour<17;
}
export function renderSellerTemplate(template:string,name:string,campaignId:string){
 const url=new URL('/housing/sell','https://www.tolley.io');url.searchParams.set('utm_source','seller_email');url.searchParams.set('utm_campaign',campaignId);
 return template.replaceAll('{{name}}',name.trim().split(/\s+/)[0]||'there').replaceAll('{{planUrl}}',url.toString());
}
type Campaign={id:string;subscriberId:string;version:number;status:string;approvedHash:string|null;configHash:string;config:unknown};
export async function enrollSeller(subscriberId:string,campaignId:string,inquiryId:string,expectedVersion:number){
 return prisma.$transaction(async tx=>{
 const campaigns=await tx.$queryRaw<Campaign[]>`SELECT * FROM "SellerCampaign" WHERE id=${campaignId} AND "subscriberId"=${subscriberId} FOR UPDATE`;
 const c=campaigns[0];if(!c||c.status!=='approved'||c.approvedHash!==c.configHash||c.version!==expectedVersion)throw new PipelineError('Review and approve the current campaign first',409);
 const config=campaignSchema.parse(c.config);if(config.steps.some(s=>s.channel!=='email'))throw new PipelineError('SMS requires a separately verified channel integration',409);
 const rows=await tx.$queryRaw<{email:string;structured:{intent?:string};preferences:{city?:string};consentedAt:Date|null;confirmedAt:Date|null;stoppedAt:Date|null;status:string}[]>`
 SELECT a.email,a.structured,a.status,h.preferences,h."consentedAt",h."confirmedAt",h."stoppedAt" FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id
 WHERE h.id=${inquiryId} AND a.subsite IN ('homes','housing') FOR UPDATE OF h`;
 const r=rows[0];
 // Only the owner's explicitly linked inquiry can be enrolled, never another subscriber's contact.
 const linked=await tx.crmActivity.findFirst({where:{subscriberId,id:'housing-intel:'+inquiryId},select:{id:true}});
 if(!linked||!r||!r.email||!r.consentedAt||!r.confirmedAt||r.stoppedAt||!['new','acknowledged'].includes(r.status)||!['seller','selling'].includes(r.structured?.intent||''))throw new PipelineError('A linked seller inquiry with confirmed email permission is required',409);
 if(!r.preferences.city||!config.cities.includes(r.preferences.city as 'Independence'|'Kansas City'))throw new PipelineError('Confirm the inquiry city before enrolling',409);
 const email=r.email.trim().toLowerCase();
 const stopped=await tx.$queryRaw<{id:string}[]>`SELECT h.id FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE lower(a.email)=${email} AND h."stoppedAt" IS NOT NULL LIMIT 1`;
 if(stopped.length)throw new PipelineError('This contact is suppressed',409);
 const id='seller:'+createHash('sha256').update(subscriberId+':'+email).digest('hex');
 const old=await tx.$queryRaw<{id:string;campaignId:string}[]>`SELECT id,"campaignId" FROM "SellerEnrollment" WHERE id=${id}`;
 if(old[0]){if(old[0].campaignId!==campaignId)throw new PipelineError('Contact already belongs to another campaign',409);return {id,replayed:true};}
 await tx.$executeRaw`INSERT INTO "SellerEnrollment" (id,"campaignId","subscriberId","inquiryId","campaignVersion","approvedHash",email) VALUES (${id},${campaignId},${subscriberId},${inquiryId},${c.version},${c.configHash},${email})`;
 for(let step=0;step<3;step++)await tx.$executeRaw`INSERT INTO "SellerDelivery" (id,"enrollmentId",step,"availableAt") VALUES (${id+':'+step},${id},${step},${new Date(Date.now()+config.steps[step].day*86400000)})`;
 // One follow-up system per inquiry; retain acknowledgment and past delivery history.
 await tx.$executeRaw`UPDATE "HousingDelivery" SET status='suppressed',"lastError"='Transferred to approved seller campaign' WHERE "acquisitionId"=${inquiryId} AND kind='followup' AND status='pending'`;
 return {id,replayed:false};
 });
}
type Due={id:string;enrollmentId:string;step:number;campaignId:string;subscriberId:string;campaignVersion:number;approvedHash:string;email:string;inquiryId:string;token:string;name:string|null;config:unknown};
export async function deliverSeller(send:(input:PlainEmail)=>Promise<void>=sendPlainEmail,now=new Date()){
 if(process.env.SELLER_CAMPAIGNS_ENABLED!=='1')return {status:'disabled',sent:0};
 if(!sellerWindow(now))return {status:'outside_window',sent:0};
 if(process.env.HOUSING_REPLY_SYNC_ENABLED!=='1'||!process.env.EMAIL_SERVER_USER||!process.env.HOUSING_MAILING_ADDRESS)return {status:'configuration_required',sent:0};
 await prisma.$executeRaw`UPDATE "SellerDelivery" SET status='review',"lastError"='Interrupted send; reconcile delivery before retry' WHERE status='sending' AND "attemptedAt"<now()-interval '10 minutes'`;
 const reserved=await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('seller-delivery-global'))`;
 const health=await tx.$queryRaw<{paused:boolean;replyCheckedAt:Date|null}[]>`SELECT paused,"replyCheckedAt" FROM "HousingAcquisitionControl" WHERE id='owner'`;
 if(health[0]?.paused!==false||!health[0].replyCheckedAt||(now.getTime()-health[0].replyCheckedAt.getTime()>600000||health[0].replyCheckedAt.getTime()>now.getTime()+60000))return null;
 const rows=await tx.$queryRaw<Due[]>`SELECT d.id,d."enrollmentId",d.step,e."campaignId",e."subscriberId",e."campaignVersion",e."approvedHash",e.email,e."inquiryId",h.token,a.name,c.config
 FROM "SellerDelivery" d JOIN "SellerEnrollment" e ON e.id=d."enrollmentId" JOIN "SellerCampaign" c ON c.id=e."campaignId" JOIN "HousingAcquisition" h ON h.id=e."inquiryId" JOIN "LeadAction" a ON a.id=h.id
 WHERE d.status='pending' AND d."availableAt"<=${now} AND e.status='active' AND e."stoppedAt" IS NULL AND h."stoppedAt" IS NULL AND h."confirmedAt" IS NOT NULL AND h."consentedAt" IS NOT NULL
 AND c.status='approved' AND c.version=e."campaignVersion" AND c."approvedHash"=e."approvedHash" AND c."configHash"=e."approvedHash" AND a.status IN ('new','acknowledged')
 AND (d.step=0 OR EXISTS (SELECT 1 FROM "SellerDelivery" prev WHERE prev."enrollmentId"=e.id AND prev.step=d.step-1 AND prev.status='sent' AND prev."sentAt"<=${new Date(now.getTime()-3*86400000)} AND (d.step=1 OR prev."sentAt"<=${new Date(now.getTime()-5*86400000)})))
 AND (SELECT count(*) FROM "SellerDelivery" used JOIN "SellerEnrollment" ue ON ue.id=used."enrollmentId" WHERE ue."subscriberId"=e."subscriberId" AND used."attemptedAt">${new Date(now.getTime()-86400000)}) < (c.config->>'messagesPerDay')::int
 AND (d.step>0 OR (SELECT count(*) FROM "SellerDelivery" used JOIN "SellerEnrollment" ue ON ue.id=used."enrollmentId" WHERE ue."subscriberId"=e."subscriberId" AND used.step=0 AND used."attemptedAt">${new Date(now.getTime()-86400000)}) < (c.config->>'newProspectsPerDay')::int)
 ORDER BY d."availableAt" LIMIT 1 FOR UPDATE OF d`;
 const r=rows[0];if(!r)return null;const config=campaignSchema.parse(r.config);
 if(config.steps[r.step].channel!=='email')return null;
 if(r.step>0){
 const prev=await tx.$queryRaw<{sentAt:Date|null;status:string}[]>`SELECT "sentAt",status FROM "SellerDelivery" WHERE "enrollmentId"=${r.enrollmentId} AND step=${r.step-1}`;
 if(!prev[0]?.sentAt||prev[0].status!=='sent'||now.getTime()-prev[0].sentAt.getTime()<(config.steps[r.step].day-config.steps[r.step-1].day)*86400000)return null;
 }
 const counts=await tx.$queryRaw<{total:number;firsts:number}[]>`SELECT count(*)::int AS total,count(*) FILTER (WHERE d.step=0)::int AS firsts FROM "SellerDelivery" d JOIN "SellerEnrollment" e ON e.id=d."enrollmentId" WHERE e."subscriberId"=${r.subscriberId} AND d."attemptedAt">${new Date(now.getTime()-86400000)}`;
 if(counts[0].total>=config.messagesPerDay||(r.step===0&&counts[0].firsts>=config.newProspectsPerDay))return null;
 await tx.$executeRaw`UPDATE "SellerDelivery" SET status='sending',"attemptedAt"=${now} WHERE id=${r.id}`;
 return r;
 });
 if(!reserved)return {status:'waiting',sent:0};
 const r=reserved;const config=campaignSchema.parse(r.config);const step=config.steps[r.step];
 try{
 // The durable reservation is already committed. A failed final transaction can never cause an automatic resend.
 return await prisma.$transaction(async tx=>{
 const eligibility=await tx.$queryRaw<{id:string}[]>`SELECT e.id FROM "SellerEnrollment" e JOIN "SellerCampaign" c ON c.id=e."campaignId" JOIN "HousingAcquisition" h ON h.id=e."inquiryId" JOIN "LeadAction" a ON a.id=h.id
 WHERE e.id=${r.enrollmentId} AND e.status='active' AND e."stoppedAt" IS NULL AND h."stoppedAt" IS NULL AND h."confirmedAt" IS NOT NULL AND h."consentedAt" IS NOT NULL AND a.status IN ('new','acknowledged') AND lower(a.email)=e.email
 AND c.status='approved' AND c.version=e."campaignVersion" AND c."configHash"=e."approvedHash" AND c."approvedHash"=e."approvedHash" FOR UPDATE OF e,c,h`;
 const suppression=await tx.$queryRaw<{id:string}[]>`SELECT h.id FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE lower(a.email)=${r.email} AND h."stoppedAt" IS NOT NULL LIMIT 1`;
 const health=await tx.$queryRaw<{paused:boolean;replyCheckedAt:Date|null}[]>`SELECT paused,"replyCheckedAt" FROM "HousingAcquisitionControl" WHERE id='owner'`;
 if(!eligibility.length||suppression.length||health[0]?.paused!==false||!health[0].replyCheckedAt||(now.getTime()-health[0].replyCheckedAt.getTime()>600000||health[0].replyCheckedAt.getTime()>now.getTime()+60000)){await tx.$executeRaw`UPDATE "SellerDelivery" SET status='suppressed' WHERE id=${r.id}`;return {status:'suppressed',sent:0};}
 await send({to:r.email,replyTo:process.env.EMAIL_SERVER_USER,subject:renderSellerTemplate(step.subject||'Your selling plan',r.name||'',r.campaignId),text:renderSellerTemplate(step.body,r.name||'',r.campaignId)+`\n\n${HM_AGENT_NAME} · ${HM_COMPANY}\n${HM_BROKERAGE}\n${process.env.HOUSING_MAILING_ADDRESS}\nStop these emails: https://www.tolley.io/housing/email?token=${r.token}&action=stop`});
 await tx.$executeRaw`UPDATE "SellerDelivery" SET status='sent',"sentAt"=${now} WHERE id=${r.id}`;
 return {status:'sent',sent:1};
 },{timeout:30000});
 }catch{
 await prisma.$executeRaw`UPDATE "SellerDelivery" SET status='review',"lastError"='Provider outcome uncertain; do not retry automatically' WHERE id=${r.id}`;
 return {status:'review',sent:0};
 }
}
