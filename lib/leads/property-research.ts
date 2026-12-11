import {randomUUID} from 'node:crypto';
import {prisma} from '@/lib/prisma';
import {researchDB} from '@/lib/property-intelligence/db';
import {PipelineError} from '@/lib/foreclosure/policy';
import {assertNotSuppressed,anchorHashes} from './intelligence-suppression';
import {hash,propertyFacts,propertyRevision,searchResearch} from './property-research-data';
import {commandSchema,criteriaSchema,type Criteria} from './property-research-types';
type Watch={id:string;subscriberId:string;leadId:string|null;label:string;criteria:Criteria;criteriaHash:string;enabled:boolean;lastRevision:string|null;checkedAt:Date|null;status:string;updatedAt:Date};
export async function ownedPropertyLead(subscriberId:string,id:string){
 const l=await prisma.lead.findFirst({where:{id,ownerSubscriberId:subscriberId}});
 if(!l)throw new PipelineError('An owned opportunity is required',404);
 await assertNotSuppressed(prisma,subscriberId,l.ownerPhone,l.ownerEmail);return l;
}
export async function propertyWorkspace(subscriberId:string,leadId?:string){
 if(leadId)await ownedPropertyLead(subscriberId,leadId);
 const [links,watches,events,leads,jobs]=await Promise.all([
 prisma.$queryRaw<{id:string;leadId:string;propertyId:string;kind:string;method:string}[]>`SELECT * FROM "LeadPropertyLink" WHERE "subscriberId"=${subscriberId} AND (${leadId??null}::text IS NULL OR "leadId"=${leadId??null}) ORDER BY "createdAt" DESC LIMIT 100`,
 prisma.$queryRaw<Watch[]>`SELECT * FROM "PropertyResearchCriteria" WHERE "subscriberId"=${subscriberId} AND (${leadId??null}::text IS NULL OR "leadId"=${leadId??null}) ORDER BY "updatedAt" DESC LIMIT 100`,
 prisma.$queryRaw<{id:string;kind:string;createdAt:Date}[]>`SELECT id,kind,"createdAt" FROM "PropertyResearchEvent" WHERE "subscriberId"=${subscriberId} ORDER BY "createdAt" DESC LIMIT 20`,
 prisma.lead.findMany({where:{ownerSubscriberId:subscriberId},select:{id:true,ownerName:true,listing:{select:{address:true}}},orderBy:{updatedAt:'desc'},take:100}),prisma.$queryRaw<{checkedAt:Date|null;state:string}[]>`SELECT "checkedAt",state FROM "PropertyResearchJob" WHERE "subscriberId"=${subscriberId}`]);
 const facts=await propertyFacts(links.map(l=>l.propertyId));
 const related=await prisma.lead.findMany({where:{ownerSubscriberId:subscriberId,id:{in:[...new Set([...links.map(l=>l.leadId),...watches.map(w=>w.leadId).filter((id):id is string=>!!id)])]}},select:{id:true,ownerPhone:true,ownerEmail:true}});
 const hashes=related.flatMap(l=>anchorHashes(l.ownerPhone,l.ownerEmail));
 const suppressed=await prisma.$queryRaw<{anchorHash:string}[]>`SELECT "anchorHash" FROM "LeadResearchSuppression" WHERE "subscriberId"=${subscriberId} AND "anchorHash"=ANY(${hashes}::text[])`;
 const blocked=new Set(suppressed.map(s=>s.anchorHash));const visibleIds=new Set(related.filter(l=>!anchorHashes(l.ownerPhone,l.ownerEmail).some(h=>blocked.has(h))).map(l=>l.id));
 const allowed=links.flatMap(l=>{const property=facts.find(p=>p.id===l.propertyId);return property&&visibleIds.has(l.leadId)?[{...l,property}]:[];});
 return {links:allowed,watches:watches.filter(w=>!w.leadId||visibleIds.has(w.leadId)),events,leads,job:jobs[0]||null,availability:await propertyRevision()};
}
export async function readPropertyStudy(subscriberId:string,id:string){
 const [w]=await prisma.$queryRaw<Watch[]>`SELECT * FROM "PropertyResearchCriteria" WHERE id=${id} AND "subscriberId"=${subscriberId}`;
 if(!w||!w.enabled)throw new PipelineError('Saved search unavailable',404);
 if(w.leadId)await ownedPropertyLead(subscriberId,w.leadId);
 const rows=await prisma.$queryRaw<{propertyId:string}[]>`SELECT "propertyId" FROM "PropertyResearchMatch" WHERE "criteriaId"=${id} ORDER BY "propertyId" LIMIT 50`;
 const fresh=await propertyFacts(rows.map(r=>r.propertyId));const revision=await propertyRevision();
 // Re-run the current criteria so stale shortlist entries cannot bypass MLS or policy changes.
 const valid=await searchResearch(w.criteria,'',50);const ids=new Set(valid.items.map(p=>p.id));
 return {schemaVersion:2,watch:w,items:fresh.filter(p=>ids.has(p.id)),stale:!revision.fresh||w.lastRevision!==revision.revision||w.status!=='complete',availability:revision,limit:50,notice:'Up to 50 current matches. Budget fit, current debt, rents, profitability and seller intent remain unknown unless independently documented. Full inventory remains searchable.'};
}
export async function propertyCommand(subscriberId:string,input:unknown){
 const c=commandSchema.parse(input);
 if(c.action==='refresh')return refreshPropertyStudies(subscriberId,c.cursor,c.dryRun);
 if(c.action==='links')return refreshLinkedProperties(subscriberId,c.cursor,c.dryRun);
 if(c.action==='reconcile')return reconcilePropertyLeads(subscriberId,c.cursor,c.dryRun);
 if(c.action==='unlink'){await prisma.$executeRaw`DELETE FROM "LeadPropertyLink" WHERE id=${c.id} AND "subscriberId"=${subscriberId}`;return {saved:true};}
 if(c.action==='criteria'){
  if(c.leadId)await ownedPropertyLead(subscriberId,c.leadId);
  const id=c.id||randomUUID(),fingerprint=hash(c.criteria);
  await prisma.$transaction(async tx=>{
   const existing=await tx.$queryRaw<{subscriberId:string}[]>`SELECT "subscriberId" FROM "PropertyResearchCriteria" WHERE id=${id} FOR UPDATE`;
   if(c.id&&existing[0]?.subscriberId!==subscriberId)throw new PipelineError('Search unavailable',404);
   await tx.$executeRaw`INSERT INTO "PropertyResearchCriteria"(id,"subscriberId","leadId",label,criteria,"criteriaHash",enabled) VALUES(${id},${subscriberId},${c.leadId},${c.label},${JSON.stringify(c.criteria)}::jsonb,${fingerprint},${c.enabled}) ON CONFLICT(id) DO UPDATE SET "leadId"=excluded."leadId",label=excluded.label,criteria=excluded.criteria,"criteriaHash"=excluded."criteriaHash",enabled=excluded.enabled,"updatedAt"=now(),status='waiting',"lastRevision"=NULL`;
   await tx.$executeRaw`DELETE FROM "PropertyResearchMatch" WHERE "criteriaId"=${id}`;
  });return {saved:true,id};
 }
 const [p]=await propertyFacts([c.propertyId]);if(!p)throw new PipelineError('Property unavailable',404);
 if(c.action==='link'){
  await ownedPropertyLead(subscriberId,c.leadId);
  await prisma.$executeRaw`INSERT INTO "LeadPropertyLink"(id,"subscriberId","leadId","propertyId",kind,method,fingerprint) VALUES(${randomUUID()},${subscriberId},${c.leadId},${p.id},${c.kind},'owner_confirmed',${p.fingerprint}) ON CONFLICT("subscriberId","leadId","propertyId",kind) DO NOTHING`;
  return {saved:true,leadId:c.leadId};
 }
 // Deterministic ID makes repeated clicks and retries one explicit opportunity, without owner-name merging.
 const leadId='property-'+hash([subscriberId,p.id]).slice(0,40);
 const existing=await prisma.lead.findUnique({where:{id:leadId}});if(existing)await ownedPropertyLead(subscriberId,leadId);
 await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${leadId},0))`;
  const current=await tx.lead.findUnique({where:{id:leadId}});if(current){if(current.ownerSubscriberId!==subscriberId)throw new PipelineError('Opportunity unavailable',404);await assertNotSuppressed(tx,subscriberId,current.ownerPhone,current.ownerEmail);}
  await tx.lead.upsert({where:{id:leadId},create:{id:leadId,ownerSubscriberId:subscriberId,source:'property_research',notes:`Property research: ${p.address} (${p.id}). Seller intent, contact information and financing unverified.`},update:{}});
  await tx.$executeRaw`INSERT INTO "LeadPropertyLink"(id,"subscriberId","leadId","propertyId",kind,method,fingerprint) VALUES(${randomUUID()},${subscriberId},${leadId},${p.id},'subject','owner_promoted',${p.fingerprint}) ON CONFLICT("subscriberId","leadId","propertyId",kind) DO NOTHING`;
 });return {saved:true,leadId};
}
export async function refreshPropertyStudies(subscriberId:string,cursor='',dryRun=false){
 const revision=await propertyRevision();if(!revision.fresh)throw new PipelineError('Replica or projections are stale; last good studies retained',409);
 const rows=await prisma.$queryRaw<Watch[]>`SELECT * FROM "PropertyResearchCriteria" WHERE "subscriberId"=${subscriberId} AND enabled AND id>${cursor} ORDER BY id LIMIT 6`;
 const results=[];
 for(const w of rows.slice(0,5)){
  if(w.lastRevision===revision.revision&&w.status==='complete'){results.push({id:w.id,state:'unchanged'});continue;}
  try{
   if(w.leadId)await ownedPropertyLead(subscriberId,w.leadId);
   const found=await searchResearch(criteriaSchema.parse(w.criteria),'',50);
   if(dryRun){results.push({id:w.id,state:'dry_run',matches:found.items.length});continue;}
   const after=await propertyRevision();if(after.revision!==revision.revision||!after.fresh)throw new PipelineError('Research changed during matching; retry next cycle',409);
   await prisma.$transaction(async tx=>{
    const [current]=await tx.$queryRaw<Watch[]>`SELECT * FROM "PropertyResearchCriteria" WHERE id=${w.id} AND "subscriberId"=${subscriberId} FOR UPDATE`;
    if(!current?.enabled||current.criteriaHash!==w.criteriaHash||+new Date(current.updatedAt)!==+new Date(w.updatedAt))return;
    if(current.lastRevision===revision.revision&&current.status==='complete')return;
    const old=await tx.$queryRaw<{propertyId:string;fingerprint:string}[]>`SELECT "propertyId",fingerprint FROM "PropertyResearchMatch" WHERE "criteriaId"=${w.id}`;
    const changed=found.items.filter(p=>old.find(o=>o.propertyId===p.id)?.fingerprint!==p.fingerprint).length+old.filter(o=>!found.items.some(p=>p.id===o.propertyId)).length;
    await tx.$executeRaw`DELETE FROM "PropertyResearchMatch" WHERE "criteriaId"=${w.id}`;
    for(const p of found.items)await tx.$executeRaw`INSERT INTO "PropertyResearchMatch"("criteriaId","propertyId",fingerprint,snapshot) VALUES(${w.id},${p.id},${p.fingerprint},'{}'::jsonb)`;
    await tx.$executeRaw`UPDATE "PropertyResearchCriteria" SET "lastRevision"=${revision.revision},"checkedAt"=now(),status='complete',error=NULL WHERE id=${w.id}`;
    if(changed)await tx.$executeRaw`INSERT INTO "PropertyResearchEvent"(id,"subscriberId","criteriaId",kind,payload) VALUES(${randomUUID()},${subscriberId},${w.id},'Saved property search changed',${JSON.stringify({changed,count:found.items.length})}::jsonb)`;
    if(w.leadId)await tx.crmActivity.upsert({where:{id:'property-study:'+w.id},create:{id:'property-study:'+w.id,subscriberId,leadId:w.leadId,type:'property_research',title:'Property shortlist refreshed',metadata:{schemaVersion:2,criteriaId:w.id}},update:{metadata:{schemaVersion:2,criteriaId:w.id},createdAt:new Date()}});
   },{timeout:30000});results.push({id:w.id,state:'complete',matches:found.items.length});
  }catch{if(!dryRun)await prisma.$executeRaw`UPDATE "PropertyResearchCriteria" SET status='stale',error='Refresh unavailable; previous matches retained' WHERE id=${w.id} AND "criteriaHash"=${w.criteriaHash}`;results.push({id:w.id,state:'stale'});}
 }
 if(!dryRun)await prisma.$executeRaw`INSERT INTO "PropertyResearchJob"("subscriberId","checkedAt",state,detail) VALUES(${subscriberId},now(),${results.some(r=>r.state==='stale')?'stale':'checked'},${JSON.stringify({results})}::jsonb) ON CONFLICT("subscriberId") DO UPDATE SET "checkedAt"=now(),state=excluded.state,detail=excluded.detail`;
 return {results,nextCursor:rows.length>5?rows[4].id:null};
}
export async function reconcilePropertyLeads(subscriberId:string,cursor='',dryRun=false){
 const leads=await prisma.lead.findMany({where:{ownerSubscriberId:subscriberId,id:{gt:cursor},listingId:{not:null}},include:{listing:{select:{mlsId:true,rawData:true}}},orderBy:{id:'asc'},take:51});const results=[];
 for(const l of leads.slice(0,50)){
  try{await ownedPropertyLead(subscriberId,l.id);const raw=l.listing?.rawData as Record<string,unknown>|null;const identifiers=[l.listing?.mlsId,raw?.ListingKey,raw?.ListingId].filter((v):v is string=>typeof v==='string'&&v.length>0&&v.length<=200);const rows=await researchDB().$queryRaw<{property_id:string}[]>`SELECT DISTINCT property_id FROM intelligence.replica_listing WHERE id=ANY(${identifiers}::text[]) AND present AND property_id IS NOT NULL`;
   if(rows.length!==1){results.push({leadId:l.id,state:'needs_review'});continue;}
   const [p]=await propertyFacts([rows[0].property_id]);if(!p)continue;
   if(!dryRun)await prisma.$executeRaw`INSERT INTO "LeadPropertyLink"(id,"subscriberId","leadId","propertyId",kind,method,fingerprint) VALUES(${randomUUID()},${subscriberId},${l.id},${p.id},'subject','unique_replica_listing',${p.fingerprint}) ON CONFLICT("subscriberId","leadId","propertyId",kind) DO NOTHING`;
   results.push({leadId:l.id,state:dryRun?'dry_run':'linked'});
  }catch{results.push({leadId:l.id,state:'unavailable'});}
 }return {results,nextCursor:leads.length>50?leads[49].id:null};
}

export async function refreshLinkedProperties(subscriberId:string,cursor='',dryRun=false){
 const revision=await propertyRevision();if(!revision.fresh)throw new PipelineError('Screening stale; linked facts retained',409);
 const rows=await prisma.$queryRaw<{id:string;leadId:string;propertyId:string;fingerprint:string}[]>`SELECT id,"leadId","propertyId",fingerprint FROM "LeadPropertyLink" WHERE "subscriberId"=${subscriberId} AND id>${cursor} ORDER BY id LIMIT 51`;
 const facts=await propertyFacts(rows.slice(0,50).map(r=>r.propertyId));const results=[];
 for(const row of rows.slice(0,50)){
  const p=facts.find(f=>f.id===row.propertyId);if(!p){results.push({id:row.id,state:'unavailable'});continue;}
  try{await ownedPropertyLead(subscriberId,row.leadId);}catch{results.push({id:row.id,state:'unavailable'});continue;}
  if(p.fingerprint===row.fingerprint){results.push({id:row.id,state:'unchanged'});continue;}
  if(!dryRun)await prisma.$transaction(async tx=>{const n=await tx.$executeRaw`UPDATE "LeadPropertyLink" SET fingerprint=${p.fingerprint} WHERE id=${row.id} AND "subscriberId"=${subscriberId} AND fingerprint=${row.fingerprint}`;
   if(n)await tx.$executeRaw`INSERT INTO "PropertyResearchEvent"(id,"subscriberId","propertyId",kind,payload) VALUES(${randomUUID()},${subscriberId},${p.id},'Linked property evidence changed','{}'::jsonb)`;
  });results.push({id:row.id,state:dryRun?'dry_run':'updated'});
 }
 return {results,nextCursor:rows.length>50?rows[49].id:null};
}
