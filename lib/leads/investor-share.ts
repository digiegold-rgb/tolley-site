import 'server-only';
import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/prisma';
import {currentMandate,investorReportSchema} from './investor-research';
import {publicInvestorStudy} from './investor-public';
import {publicPropertiesEnabled} from '@/lib/property-store';

export const shareSchema=z.object({enabled:z.boolean(),publishedAt:z.iso.datetime()}).strict();
export async function readPublicInvestorShare(){
 const share=await prisma.crmActivity.findUnique({where:{id:'investor-share:billma'}});
 const settings=shareSchema.safeParse(share?.metadata);
 if(!share||share.type!=='investor_share'||!share.leadId||!settings.success||!settings.data.enabled)return null;
 const sub=await prisma.leadSubscriber.findUnique({where:{id:share.subscriberId},select:{status:true}});
 if(sub?.status!=='active')return null;
 let current:Awaited<ReturnType<typeof currentMandate>>;
 try{current=await currentMandate(share.subscriberId,share.leadId);}catch{return null;}
 return prisma.$transaction(async tx=>{
  const saved=await tx.crmActivity.findUnique({where:{id:'investor-research:'+share.subscriberId+':'+share.leadId}});
  const parsed=investorReportSchema.safeParse(saved?.metadata);
  if(!parsed.success||!current.mandate.eligible||parsed.data.briefId!==current.briefId||parsed.data.criteriaHash!==current.mandate.criteriaHash)return null;
  const feed=await tx.publicPropertyFeed.findUnique({where:{id:'heartland'}});
  const rows=await tx.publicProperty.findMany({where:{mlsId:{in:parsed.data.candidates.map(c=>c.mlsId)}},select:{payload:true}});
  return publicInvestorStudy(parsed.data,feed,rows,publicPropertiesEnabled());
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:10000});
}
