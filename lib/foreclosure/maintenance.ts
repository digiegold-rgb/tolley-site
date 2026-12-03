import { scoreOpportunity } from "./policy";
import { transaction,json } from "./store";
export async function maintainPipeline(now=new Date()) {
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const today=new Date(`${day}T00:00:00Z`);
 return transaction(async tx=>{
   const passed=await tx.foreclosureNotice.updateMany({where:{saleDate:{lt:today},status:{notIn:["cancelled","postponed","sale_passed","not_in_latest_report"]}},data:{status:"sale_passed"}});
   const due=await tx.transactionChecklistItem.findMany({where:{status:"confirmed",dueAt:{lte:new Date(now.getTime()+7*86400000)},pipeline:{stage:{notIn:["closed_won","closed_lost","dismissed","do_not_contact","merged"]}}},include:{pipeline:true}});
   for(const t of due) await tx.leadPipelineEvent.upsert({where:{id:`deadline:${t.id}:${day}`},create:{id:`deadline:${t.id}:${day}`,pipelineId:t.pipelineId,kind:"owner_deadline_reminder",fromStage:t.pipeline.stage,toStage:t.pipeline.stage,actor:"system:foreclosure-maintenance",evidence:json({taskId:t.id,label:t.label,dueAt:t.dueAt})},update:{}});
   const active=await tx.leadPipeline.findMany({where:{saleDate:{not:null},stage:{notIn:["closed_won","closed_lost","dismissed","do_not_contact","merged"]}}});
   for(const p of active){const enrichment=p.enrichment as {absentee?:boolean}|null;const score=scoreOpportunity(p.saleDate,enrichment?.absentee??null,now);await tx.leadPipeline.update({where:{id:p.id},data:{priorityScore:score.score,scoreFactors:json(score.factors)}});}
   return {salePassed:passed.count,ownerReminders:due.length,rescored:active.length};
 });
}
