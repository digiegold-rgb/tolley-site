import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { searchPublicProperties } from '@/lib/property-store';
import { planInquiry, isFreshObservation, type Observation } from './coordinator-policy';

type Inquiry = {id:string;preferences:unknown;structured:unknown;createdAt:Date};
type Issue = {id:string;detail:string;next:string};
export type CoordinatorReport = {
 at:string; mode:string; sources:Observation['sources']; issues:Issue[];
 counts:{eligible:number;examined:number;tasksCreated:number;existingTasks:number;dueTasks:number;inquiries:number;conversations:number;appointments:number};
 opportunities:Array<{id:string;intent:string;missing:string[];action:string;matches?:{count:number;more:boolean;checkedAt:string;urls:string[]};error?:string}>;
 campaigns:Array<{campaign:string;inquiries:number;conversations:number;appointments:number}>;
 foreclosure:{active:number;needsVerification:number;drafts:number}|null;
 aiReview?:{model:string;reviewedAt:string;priorities:string[]};
 dossiers?:{active:number;needsReview:number;stale:number};
};
type Run = {key:string;status:string;startedAt:Date;finishedAt:Date|null;report:CoordinatorReport|null};
export async function coordinatorStatus() {
 const [control,runs]=await Promise.all([
  prisma.$queryRaw<{coordinatorPaused:boolean;coordinatorSubscriberId:string|null}[]>`SELECT "coordinatorPaused","coordinatorSubscriberId" FROM "HousingAcquisitionControl" WHERE id='owner'`,
  prisma.$queryRaw<Run[]>`SELECT * FROM "HousingCoordinatorRun" ORDER BY "startedAt" DESC LIMIT 12`,
 ]);
 return {paused:control[0]?.coordinatorPaused!==false,runs,observedAt:Date.now()};
}
async function ownerSubscriber() {
 const rows=await prisma.$queryRaw<{id:string;email:string}[]>`SELECT s.id,u.email FROM "HousingAcquisitionControl" c JOIN "LeadSubscriber" s ON s.id=c."coordinatorSubscriberId" JOIN "User" u ON u.id=s."userId" WHERE c.id='owner' AND s.status='active'`;
 const allow=(process.env.ADMIN_ALLOWLIST_EMAILS||process.env.ADMIN_ALLOWLIST||'').split(',').map(v=>v.trim().toLowerCase());
 return rows.length===1 && allow.includes(rows[0].email.toLowerCase())?rows[0].id:null;
}
// Same task key as manual T-Agent adoption. Never overwrite a completed task.
async function materialize(id:string,subscriberId:string,now:Date) {
 const taskId=`inquiry:${subscriberId}:${id}`;
 try {return await prisma.$transaction(async tx=>{
  const controls=await tx.$queryRaw<{coordinatorPaused:boolean}[]>`SELECT "coordinatorPaused" FROM "HousingAcquisitionControl" WHERE id='owner' FOR SHARE`;
  if(controls[0]?.coordinatorPaused!==false)return 'paused';
  const rows=await tx.$queryRaw<{name:string|null;phone:string|null;email:string|null}[]>`SELECT a.name,a.phone,a.email FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h.id=${id} AND h."stoppedAt" IS NULL AND h.outcome='inquiry' AND a.status='new' AND NOT EXISTS (SELECT 1 FROM "HousingAcquisition" h2 JOIN "LeadAction" a2 ON a2.id=h2.id WHERE h2."stoppedAt" IS NOT NULL AND a.email IS NOT NULL AND lower(a2.email)=lower(a.email)) FOR UPDATE OF h`;
  if(!rows.length)return 'no_longer_eligible';
  if(await tx.crmTask.findUnique({where:{id:taskId},select:{id:true}}))return 'already_in_t_agent';
  const r=rows[0], [firstName,...last]=(r.name||'Website inquiry').split(/\s+/);
  const person=await tx.client.create({data:{subscriberId,firstName,lastName:last.join(' '),phone:r.phone,email:r.email,buyerSeller:'contact',preferredCities:[],preferredZips:[],preferredPropertyTypes:[],interests:[],dealbreakers:[]}});
  await tx.crmTask.create({data:{id:taskId,subscriberId,clientId:person.id,title:`Respond to housing inquiry: ${r.name||'new request'}`.slice(0,200),description:`Inquiry ${id}. Review the original request and preferred contact method at https://www.tolley.io/hq/housing-acquisition. Ask about the person's stated housing needs and agree on a next step. This task does not authorize unsolicited marketing.`,dueDate:now,priority:'high'}});
  await tx.crmActivity.create({data:{subscriberId,clientId:person.id,type:'daily_added',title:'Housing inquiry added by hourly coordinator',metadata:{taskId,inquiryId:id,source:'housing-coordinator'}}});
  return 'created_t_agent_task';
 });}catch(e){
  if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002' && await prisma.crmTask.findUnique({where:{id:taskId},select:{id:true}}))return 'already_in_t_agent';
  throw e;
 }
}
export async function runCoordinator(observation:Observation={sources:[]},now=new Date(), dependencies:{match?:typeof searchPublicProperties}={}) {
 const control=await prisma.$queryRaw<{coordinatorPaused:boolean;paused:boolean;replyCheckedAt:Date|null}[]>`SELECT "coordinatorPaused",paused,"replyCheckedAt" FROM "HousingAcquisitionControl" WHERE id='owner'`;
 if(control[0]?.coordinatorPaused!==false)return {status:'paused'};
 const key=now.toISOString().slice(0,13);
 // Interrupted runs can resume after ten minutes; internal task keys make recovery idempotent.
 const claimed=await prisma.$executeRaw`INSERT INTO "HousingCoordinatorRun" (key,"startedAt") VALUES (${key},${now}) ON CONFLICT (key) DO UPDATE SET status='running',"startedAt"=${now},"finishedAt"=NULL WHERE "HousingCoordinatorRun".status='failed' OR ("HousingCoordinatorRun".status='running' AND "HousingCoordinatorRun"."startedAt"<${new Date(now.getTime()-10*60000)})`;
 if(!claimed)return {status:'already_claimed',key};
 try {
  const report:CoordinatorReport={at:now.toISOString(),mode:'Evidence-based rules; internal tasks and listing research. Public publishing and opted-in email retain their existing schedules.',sources:observation.sources,issues:[],counts:{eligible:0,examined:0,tasksCreated:0,existingTasks:0,dueTasks:0,inquiries:0,conversations:0,appointments:0},opportunities:[],campaigns:[],foreclosure:null};
  const subscriberId=await ownerSubscriber();
  if(!subscriberId)report.issues.push({id:'workspace',detail:'No verified active owner T-Agent workspace is configured.',next:'Configure the owner subscriber ID; no other subscriber is selected automatically.'});
  if(subscriberId)try {
   const dossiers=await prisma.$queryRaw<{active:number;needsReview:number;stale:number}[]>`SELECT count(*)::int AS active,count(*) FILTER (WHERE d."approvedVersion" IS DISTINCT FROM d."currentVersion")::int AS "needsReview",count(*) FILTER (WHERE (v.input->>'valueDate')::date < current_date-30 OR (v.input->>'asOf')::date < current_date-30)::int AS stale FROM "HousingClientDossier" d JOIN "LeadSubscriber" s ON s."userId"=d."ownerId" JOIN "HousingDossierVersion" v ON v."dossierId"=d.id AND v.version=d."currentVersion" WHERE s.id=${subscriberId} AND d.status='active'`;
   report.dossiers=dossiers[0];
   if(report.dossiers?.needsReview||report.dossiers?.stale)report.issues.push({id:'client_dossiers',detail:'Requested client analyses need owner review or refreshed evidence.',next:'Open Client property dossiers in HQ, resolve missing inputs and review the appointment draft. No message has been sent.'});
  }catch{report.issues.push({id:'client_dossiers',detail:'Client analysis summary unavailable.',next:'Review the Client property dossiers workspace directly.'});}
  const candidates=await prisma.$queryRaw<Inquiry[]>`SELECT h.id,h.preferences,a.structured,h."createdAt" FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h."stoppedAt" IS NULL AND h.outcome='inquiry' AND a.status='new' AND NOT EXISTS (SELECT 1 FROM "HousingAcquisition" h2 JOIN "LeadAction" a2 ON a2.id=h2.id WHERE h2."stoppedAt" IS NOT NULL AND a.email IS NOT NULL AND lower(a2.email)=lower(a.email)) ORDER BY EXISTS (SELECT 1 FROM "CrmTask" t WHERE t.id='inquiry:' || ${subscriberId||''} || ':' || h.id) ASC,h."createdAt" ASC LIMIT 101`;
  report.counts.eligible=candidates.length;
  if(candidates.length>25)report.issues.push({id:'backlog',detail:'More than 25 eligible inquiries; this run examines 25. Eligible count is capped at 101.',next:'Review older inquiries in HQ; completed or contacted requests leave the automatic queue.'});
  const [feed,delivery,campaigns]=await Promise.all([
   prisma.$queryRaw<{checkedAt:Date;available:boolean;recordCount:number}[]>`SELECT "checkedAt",available,"recordCount" FROM "PublicPropertyFeed" WHERE id='heartland'`,
   prisma.$queryRaw<{status:string;count:number}[]>`SELECT status,count(*)::int AS count FROM "HousingDelivery" WHERE status IN ('pending','review','sending') GROUP BY status`,
   prisma.$queryRaw<CoordinatorReport['campaigns']>`SELECT COALESCE(a.attribution->>'campaignName','unknown') AS campaign,count(*)::int AS inquiries,count(*) FILTER (WHERE h."conversationAt" IS NOT NULL)::int AS conversations,count(*) FILTER (WHERE h."appointmentAt" IS NOT NULL)::int AS appointments FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h."createdAt">${new Date(now.getTime()-30*86400000)} GROUP BY 1`,
  ]);
  const feedFresh=!!feed[0]?.available && now.getTime()-Number(feed[0].checkedAt)<=30*60000 && Number(feed[0].checkedAt)<=now.getTime()+60000;
  if(!feedFresh)report.issues.push({id:'listings',detail:'Public listing feed is unavailable or older than 30 minutes.',next:'Restore MLS publication before treating matches as current.'});
  if(control[0].paused || process.env.HOUSING_EMAIL_ENABLED!=='1')report.issues.push({id:'email_pause',detail:'Email automation is paused or disabled.',next:'Review the email control before enabling it.'});
  if(!control[0].replyCheckedAt || now.getTime()-Number(control[0].replyCheckedAt)>10*60000)report.issues.push({id:'mailbox',detail:'Mailbox scan is stale; follow-ups will wait.',next:'Restore the mailbox connector and verify a completed scan.'});
  if(delivery.some(d=>d.status==='review'))report.issues.push({id:'delivery_review',detail:'Email delivery needs reconciliation.',next:'Check provider delivery before resending any uncertain attempt.'});
  for(const id of ['facebook','linkedin','buyer_match','social_timer','mailbox_timer']) {
   const s=observation.sources.find(v=>v.id===id);
   if(!s || !isFreshObservation(s,now) || s.status!=='ready')report.issues.push({id,detail:s?.detail||'No fresh Spark observation.',next:id==='buyer_match'?'Add Jared-approved real buyer criteria for the separate private daily matching engine.':'Review the source connection or worker health; an old receipt does not prove current delivery.'});
  }
  let matchBudget=10;
  // Prioritize requests not yet adopted so older open tasks cannot starve new requests.
  const prior=subscriberId?await prisma.crmTask.findMany({where:{subscriberId,id:{in:candidates.map(r=>`inquiry:${subscriberId}:${r.id}`)}},select:{id:true}}):[];
  const adopted=new Set(prior.map(t=>t.id));
  candidates.sort((a,b)=>Number(adopted.has(`inquiry:${subscriberId}:${a.id}`))-Number(adopted.has(`inquiry:${subscriberId}:${b.id}`)));
  for(const r of candidates.slice(0,25)) {
   const plan=planInquiry(r.preferences,r.structured);
   const action=subscriberId?await materialize(r.id,subscriberId,now):'owner_workspace_missing';
   const item:CoordinatorReport['opportunities'][number]={id:r.id,intent:plan.intent,missing:plan.missing,action};
   if(action==='created_t_agent_task')report.counts.tasksCreated++;
   if(action==='already_in_t_agent')report.counts.existingTasks++;
   if(plan.query && feedFresh && matchBudget-->0)try {
    const matches=await (dependencies.match||searchPublicProperties)(plan.query);
    item.matches={count:matches.properties.length,more:matches.moreMatches,checkedAt:matches.checkedAt,urls:matches.properties.slice(0,3).map(p=>p.url)};
   }catch{item.error='Listing lookup unavailable; no match claimed.';}
   else if(plan.query)item.error=feedFresh?'Listing research deferred by the ten-search run limit.':'Waiting for a fresh listing feed.';
   report.opportunities.push(item);
  }
  report.counts.examined=report.opportunities.length;
  if(subscriberId)report.counts.dueTasks=await prisma.crmTask.count({where:{subscriberId,status:'pending',dueDate:{lte:now}}});
  report.campaigns=campaigns;
  for(const c of campaigns) {report.counts.inquiries+=c.inquiries;report.counts.conversations+=c.conversations;report.counts.appointments+=c.appointments;}
  if(!report.counts.inquiries)report.issues.push({id:'no_inquiries',detail:'No inquiries recorded by this new funnel in the last 30 days.',next:'Use the published offer links in real conversations and invitations. Record phone-only results separately; listing computations are not clients.'});
  if(report.counts.inquiries<20)report.issues.push({id:'learning',detail:'Too few recorded inquiries to compare campaign conversion reliably.',next:'Record real outcomes. No purchase-probability or wealth score is inferred.'});
  try {
   const data=await prisma.$queryRaw<{active:number;needsVerification:number;drafts:number}[]>`SELECT count(*)::int AS active,count(*) FILTER (WHERE "verifiedAt" IS NULL)::int AS "needsVerification",(SELECT count(*)::int FROM "PipelineTouch" t JOIN "LeadPipeline" p ON p.id=t."pipelineId" WHERE t.status='draft' AND p."mergedIntoId" IS NULL AND p.stage NOT IN ('closed_won','closed_lost','dismissed','do_not_contact','merged')) AS drafts FROM "LeadPipeline" WHERE "mergedIntoId" IS NULL AND stage NOT IN ('closed_won','closed_lost','dismissed','do_not_contact','merged')`;
   report.foreclosure=data[0]||null;
  }catch{report.issues.push({id:'property_research',detail:'Property research summary unavailable.',next:'Review the foreclosure workspace directly.'});}
  await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET status='completed',"finishedAt"=now(),report=${JSON.stringify(report)}::jsonb WHERE key=${key}`;
  // Reports contain inquiry IDs, not contact details; retain a bounded operational history.
  await prisma.$executeRaw`DELETE FROM "HousingCoordinatorRun" WHERE "startedAt"<now()-interval '30 days'`;
  return {status:'completed',key,report};
 }catch(error) {
  console.error('Housing coordinator failed',error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error instanceof Error ? error.name : 'UnknownError');
  await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET status='failed',"finishedAt"=now() WHERE key=${key}`;
  return {status:'failed',key};
 }
}
