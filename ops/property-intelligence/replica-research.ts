import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import {readReviewDecisions} from './review-decisions';
import {createHash} from 'node:crypto';
import {researchDB} from '../../lib/property-intelligence/db';
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!Number.isNaN(Date.parse(s)));
const schema=z.object({checkedAt:z.iso.datetime(),inventoryRevision:z.string().max(200),replicaRows:z.number().int().positive(),listings:z.array(z.object({id:z.string().min(1).max(200),county:z.string().regex(/^\d{5}$/),address:z.string().max(500),status:z.string().max(50),closedOn:day.nullable(),listedOn:day.nullable(),propertyId:z.string().max(310).nullable(),candidates:z.array(z.string().max(310)).max(20),fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(100000)}).strict();
export async function syncResearch(file:string){
 const input=schema.parse(JSON.parse(await readFile(file,'utf8'))),db=researchDB();
 if(Date.parse(input.checkedAt)>Date.now()+60000||Date.now()-Date.parse(input.checkedAt)>86400000)throw Error('Fresh completed local replica required');
 if(new Set(input.listings.map(r=>r.id)).size!==input.listings.length)throw Error('Duplicate listing identifiers');
 const decisions=await readReviewDecisions();
 const reviewRevision=createHash('sha256').update(JSON.stringify(decisions)).digest('hex');
 const decisionById=new Map(decisions.map(d=>[d.listingId,d]));
 for(const row of input.listings){const d=decisionById.get(row.id);if(d&&d.fingerprint===row.fingerprint)row.propertyId=d.decision==='match'&&d.propertyId&&row.candidates.includes(d.propertyId)?d.propertyId:null;}
 return db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(817634)`;
  const [previous]=await tx.$queryRaw<{checked_at:Date;receipt:{inventoryRevision?:string;reviewRevision?:string}}[]>`SELECT * FROM intelligence.local_sync WHERE id='mls-research' FOR UPDATE`;
  if(previous&&(+previous.checked_at>Date.parse(input.checkedAt)||(+previous.checked_at===Date.parse(input.checkedAt)&&previous.receipt.inventoryRevision===input.inventoryRevision&&previous.receipt.reviewRevision===reviewRevision)))return {unchanged:true};
  await tx.$executeRawUnsafe('CREATE TEMP TABLE research_incoming (LIKE intelligence.replica_listing INCLUDING DEFAULTS) ON COMMIT DROP');
  for(let i=0;i<input.listings.length;i+=1000){const chunk=input.listings.slice(i,i+1000);await tx.$executeRaw`INSERT INTO research_incoming(id,county,address,status,closed_on,listed_on,property_id,candidates,fingerprint,first_seen,last_seen)
   SELECT id,county,address,status,"closedOn","listedOn","propertyId",candidates,fingerprint,${input.checkedAt}::timestamptz,${input.checkedAt}::timestamptz
   FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS r(id text,county text,address text,status text,"closedOn" date,"listedOn" date,"propertyId" text,candidates text[],fingerprint text)`;}
  await tx.$executeRaw`INSERT INTO intelligence.market_checkpoint(checked_at,gap_hours) VALUES(${input.checkedAt}::timestamptz,${previous?(Date.parse(input.checkedAt)-+previous.checked_at)/3600000:null}::float) ON CONFLICT DO NOTHING`;
  // First snapshot is a baseline. New observations after gaps are explicitly labeled.
  await tx.$executeRaw`INSERT INTO intelligence.listing_transition(listing_id,observed_at,from_status,to_status,kind,gap_hours,listed_on)
   SELECT n.id,${input.checkedAt}::timestamptz,o.status,n.status,
    CASE WHEN ${!previous} THEN 'baseline' WHEN o.id IS NULL THEN 'first_observed' WHEN NOT o.present THEN 'reappeared' ELSE 'status_changed' END,
    ${previous?(Date.parse(input.checkedAt)-+previous.checked_at)/3600000:null}::float,n.listed_on
   FROM research_incoming n LEFT JOIN intelligence.replica_listing o USING(id)
   WHERE o.id IS NULL OR NOT o.present OR o.status<>n.status ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`INSERT INTO intelligence.listing_transition(listing_id,observed_at,from_status,to_status,kind,gap_hours)
   SELECT o.id,${input.checkedAt}::timestamptz,o.status,'Not in replica','removed',${previous?(Date.parse(input.checkedAt)-+previous.checked_at)/3600000:null}::float
   FROM intelligence.replica_listing o WHERE present AND NOT EXISTS(SELECT 1 FROM research_incoming n WHERE n.id=o.id) ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`UPDATE intelligence.replica_listing SET present=false WHERE present AND NOT EXISTS(SELECT 1 FROM research_incoming n WHERE n.id=intelligence.replica_listing.id)`;
  await tx.$executeRawUnsafe(`INSERT INTO intelligence.replica_listing SELECT * FROM research_incoming ON CONFLICT(id) DO UPDATE SET county=excluded.county,address=excluded.address,status=excluded.status,closed_on=excluded.closed_on,listed_on=excluded.listed_on,property_id=excluded.property_id,candidates=excluded.candidates,fingerprint=excluded.fingerprint,last_seen=excluded.last_seen,present=true`);
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT property_id FROM intelligence.recent_sale ON CONFLICT DO NOTHING`;
  await tx.$executeRawUnsafe('DELETE FROM intelligence.recent_sale');
  await tx.$executeRaw`INSERT INTO intelligence.recent_sale(property_id,closed_on,checked_at)
   SELECT property_id,max(closed_on),${input.checkedAt}::timestamptz FROM intelligence.replica_listing
   WHERE present AND status='Closed' AND property_id IS NOT NULL AND closed_on<=(${input.checkedAt}::timestamptz AT TIME ZONE 'America/Chicago')::date GROUP BY property_id`;
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT property_id FROM intelligence.recent_sale ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT property_id FROM intelligence.reviewed_market_exclusion ON CONFLICT DO NOTHING`;
  await tx.$executeRawUnsafe('DELETE FROM intelligence.reviewed_market_exclusion');
  await tx.$executeRaw`INSERT INTO intelligence.reviewed_market_exclusion SELECT DISTINCT property_id,${input.checkedAt}::timestamptz FROM research_incoming WHERE property_id IS NOT NULL AND status IN('Active','Coming Soon','Pending','Active Under Contract','Hold') ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT property_id FROM intelligence.reviewed_market_exclusion ON CONFLICT DO NOTHING`;
  const [counts]=await tx.$queryRaw<{eligible:number;matched:number;review:number}[]>`SELECT count(*)::int eligible,count(property_id)::int matched,count(*) FILTER(WHERE property_id IS NULL)::int review FROM research_incoming`;
  await tx.$executeRaw`INSERT INTO intelligence.local_sync(id,checked_at,receipt) VALUES('mls-research',${input.checkedAt}::timestamptz,${JSON.stringify({...counts,inventoryRevision:input.inventoryRevision,reviewRevision})}::jsonb) ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,receipt=excluded.receipt`;
  return counts;
 },{timeout:120000});
}
