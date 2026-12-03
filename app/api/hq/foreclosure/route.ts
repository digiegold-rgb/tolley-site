import { prisma } from "@/lib/prisma";
import { owner, body, failure, response } from "@/lib/foreclosure/http";
import { executeCommand } from "@/lib/foreclosure/store";
import { registryFlags } from "@/lib/foreclosure/registry";
export const runtime="nodejs";
export async function GET(request:Request) {
 try {
   await owner();
   const id=new URL(request.url).searchParams.get("id");
   if(id) {
     const opportunity=await prisma.leadPipeline.findUnique({where:{id},include:{sources:true,notices:{include:{revisions:{orderBy:{createdAt:"desc"}}}},phones:true,emails:true,touches:{orderBy:{createdAt:"desc"}},tasks:true,contracts:true,appointments:true,receipts:true,traces:true,events:{orderBy:{createdAt:"desc"},take:200},deal:true}});
     if(!opportunity)return response({opportunity:null});
     const phones=await Promise.all(opportunity.phones.map(async p=>({...p,registry:await registryFlags(prisma,p.e164)})));
     return response({opportunity:{...opportunity,phones}});
   }
   const opportunities=await prisma.leadPipeline.findMany({where:{mergedIntoId:null},orderBy:[{saleDate:{sort:"asc",nulls:"last"}},{createdAt:"desc"}],take:200,include:{_count:{select:{touches:true,tasks:true}}}});
   const funnel=await prisma.leadPipeline.groupBy({by:["stage"],where:{mergedIntoId:null},_count:{_all:true}});
   const revenue=await prisma.pipelineReceipt.aggregate({_sum:{amountCents:true}});
   const due=await prisma.transactionChecklistItem.findMany({where:{status:"confirmed",dueAt:{lte:new Date(Date.now()+7*86400000)}},include:{pipeline:{select:{propertyAddress:true}}},orderBy:{dueAt:"asc"},take:50});
   const sellerLeads=await prisma.growthLead.findMany({where:{offer:"listing",foreclosurePipeline:null},select:{id:true,name:true,address:true,stage:true},orderBy:{createdAt:"desc"},take:100});
   const [probate,distress]=await Promise.all([
     prisma.probateSignal.findMany({where:{status:{not:"dismissed"}},select:{id:true,decedentName:true,matchedAddress:true},orderBy:{createdAt:"desc"},take:50}),
     prisma.distressSignal.findMany({where:{status:{not:"dismissed"}},select:{id:true,title:true,addressGuess:true},orderBy:{createdAt:"desc"},take:50}),
   ]);
   const signals=[...probate.map(p=>({key:`probate:${p.id}`,label:`Probate: ${p.matchedAddress||p.decedentName} (unverified)`})),...distress.map(d=>({key:`distress:${d.id}`,label:`Distress: ${d.addressGuess||d.title} (unverified)`}))];
   return response({opportunities,funnel,sellerLeads,signals,revenueCents:revenue._sum.amountCents||0,due,liveSms:process.env.FORECLOSURE_LIVE_SMS==="1",liveCalls:process.env.FORECLOSURE_LIVE_CALLS==="1" && Boolean(process.env.FORECLOSURE_VOICE_FROM),providers:{skipTrace:"manual import",dnc:"evidence import",esign:"external contract reference",sheets:Boolean(process.env.FORECLOSURE_SHEET_ID)}});
 }catch(e){return failure(e);}
}
export async function POST(request:Request) {try{const actor=await owner(request);return response(await executeCommand(await body(request),actor));}catch(e){return failure(e);}}
