/** Operator-only publication/revocation. No messaging and no provider requests. */
import {prisma} from '../../../lib/prisma';
import {currentMandate,investorReportSchema} from '../../../lib/leads/investor-research';
const [action,leadId]=process.argv.slice(2);
async function main(){
 if(!['publish','revoke'].includes(action)||!leadId)throw Error('Usage: share.ts publish|revoke LEAD_ID');
 const lead=await prisma.lead.findUniqueOrThrow({where:{id:leadId},select:{ownerSubscriberId:true}});
 if(!lead.ownerSubscriberId)throw Error('Lead has no owner workspace');
 const id='investor-share:billma';const existing=await prisma.crmActivity.findUnique({where:{id}});
 if(existing&&existing.leadId!==leadId)throw Error('Share already belongs to another lead');
 if(action==='publish'){
  const current=await currentMandate(lead.ownerSubscriberId,leadId);
  const row=await prisma.crmActivity.findUniqueOrThrow({where:{id:'investor-research:'+lead.ownerSubscriberId+':'+leadId}});
  const r=investorReportSchema.parse(row.metadata);
  if(!current.mandate.eligible||r.briefId!==current.briefId||r.criteriaHash!==current.mandate.criteriaHash)throw Error('Current eligible study required');
 }
 const metadata={enabled:action==='publish',publishedAt:new Date().toISOString()};
 await prisma.crmActivity.upsert({where:{id},create:{id,subscriberId:lead.ownerSubscriberId,leadId,type:'investor_share',title:'Client investor study share',metadata},update:{metadata}});
 console.log(action==='publish'?'Published /agent/billma':'Revoked /agent/billma');
}
main().finally(()=>prisma.$disconnect());
