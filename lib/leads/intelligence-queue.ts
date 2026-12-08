import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
export async function enqueueHousingInquiry(tx:Prisma.TransactionClient,inquiryId:string){
 if(process.env.LEAD_INTELLIGENCE_ENABLED!=='1')return;
 const subscriberId=process.env.LEADS_DESK_SUBSCRIBER_ID;if(!subscriberId)throw new Error('Lead intelligence owner unconfigured');
 const sub=await tx.leadSubscriber.findFirst({where:{id:subscriberId,status:'active'}});if(!sub)throw new Error('Lead intelligence owner unavailable');
 const inquiry=await tx.leadAction.findUnique({where:{id:inquiryId}});
 if(!inquiry||!['homes','housing'].includes(inquiry.subsite))return;
 const id='housing-intel:'+inquiry.id,leadId='housing-lead:'+inquiry.id;
 const structured=inquiry.structured as {intent?:string;address?:string}|null;
 const role=/sell/.test(structured?.intent||'')||inquiry.subsite==='homes'?'seller':'buyer';
 const input={name:inquiry.name||'Website inquirer',...(inquiry.phone?{phone:inquiry.phone}:{}),...(inquiry.email?{email:inquiry.email}:{}),role,
 source:'site_form',sourceRef:inquiry.id,inquiryAt:inquiry.createdAt.toISOString(),comments:JSON.stringify(inquiry.structured||{}).slice(0,4000),
 permissionEvidence:'Submitted a real estate inquiry requesting assistance; original LeadAction '+inquiry.id};
 await tx.lead.upsert({where:{id:leadId},create:{id:leadId,ownerSubscriberId:subscriberId,ownerName:inquiry.name,ownerPhone:inquiry.phone,ownerEmail:inquiry.email,source:'site_form'},update:{}});
 await tx.$executeRaw`INSERT INTO "LeadIntelligenceJob" (id,"subscriberId","leadId","inputHash",input) VALUES (${id},${subscriberId},${leadId},${createHash('sha256').update(JSON.stringify(input)).digest('hex')},${JSON.stringify(input)}::jsonb) ON CONFLICT DO NOTHING`;
 await tx.crmActivity.upsert({where:{id},create:{id,subscriberId,leadId,type:'intelligence_inquiry',title:'Selling-plan inquiry received',metadata:{inquiryId:inquiry.id,source:'site_form'}},update:{}});
}
