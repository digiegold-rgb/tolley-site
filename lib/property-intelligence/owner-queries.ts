import {z} from 'zod';
import {researchDB} from './db';
export const ownerSearch=z.object({action:z.enum(['search','summary','detail','map','reviews']).default('search'),q:z.string().max(100).default(''),county:z.string().regex(/^\d{5}$/).optional(),owner:z.enum(['individual','llc','trust','government','other','unknown']).optional(),disposition:z.enum(['research','marketed','recent_purchase','paid_off','needs_review','outside_scope']).optional(),cursor:z.string().max(310).default(''),id:z.string().max(310).optional(),west:z.coerce.number().min(-97).max(-92).default(-96),east:z.coerce.number().min(-97).max(-92).default(-93),south:z.coerce.number().min(37).max(41).default(38),north:z.coerce.number().min(37).max(41).default(40)});
export async function ownerResearch(input:z.infer<typeof ownerSearch>){
 const db=researchDB();
 if(input.action==='summary'){
  const [counties,sources,sync,history,jobs,queue,feeds,evidence]=await Promise.all([
   db.$queryRaw`SELECT county,disposition,count(*)::int count FROM intelligence.property WHERE NOT coalesce((projection->>'retired')::boolean,false) GROUP BY county,disposition ORDER BY county,disposition`,
   db.$queryRaw`SELECT id,label,counties,last_success,data_as_of,expected_hours,aggregate_allowed,details_allowed,license_note FROM intelligence.source WHERE enabled ORDER BY id`,
   db.$queryRaw`SELECT * FROM intelligence.local_sync ORDER BY id`,
   db.$queryRaw`SELECT (observed_at AT TIME ZONE 'America/Chicago')::date::text AS "day",kind,to_status,count(*)::int count,max(gap_hours) gap_hours FROM intelligence.listing_transition GROUP BY 1,2,3 ORDER BY 1 DESC LIMIT 400`,
   db.$queryRaw`SELECT source_id,state,accepted::int,rejected::int,started_at,completed_at,error FROM intelligence.import_run ORDER BY started_at DESC LIMIT 15`,
   db.$queryRaw`SELECT count(*)::int count FROM intelligence.dirty`,
   db.$queryRaw`SELECT * FROM intelligence.county_feed ORDER BY source_id`,
   db.$queryRaw`SELECT kind,count(*)::int count FROM intelligence.observation WHERE NOT deleted GROUP BY kind`
  ]);return {counties,sources,sync,history,jobs,queue,feeds,evidence};
 }
 if(input.action==='reviews')return {items:await db.$queryRaw`SELECT id,county,address,status,candidates,fingerprint,last_seen FROM intelligence.replica_listing WHERE present AND property_id IS NULL AND id>${input.cursor} ORDER BY id LIMIT 51`};
 if(input.action==='detail'){
  if(!input.id)throw Error('Property ID required');
  const [properties,events,listings,enrichments]=await Promise.all([
   db.$queryRaw`SELECT id,county,parcel,projection,evaluated_at FROM intelligence.property WHERE id=${input.id}`,
   db.$queryRaw`SELECT source_id,source_url,record_id,recorded_at,effective_at,payload,deleted,match FROM intelligence.observation WHERE property_id=${input.id} ORDER BY recorded_at DESC LIMIT 100`,
   db.$queryRaw`SELECT id,status,closed_on,listed_on,last_seen,present,fingerprint FROM intelligence.replica_listing WHERE property_id=${input.id} ORDER BY last_seen DESC LIMIT 50`,
   db.$queryRaw`SELECT e.source_id,e.source_date,e.observed_at,greatest(e.retrieved_at,f.retrieved_at) retrieved_at,e.missing_since,e.payload FROM intelligence.county_enrichment e LEFT JOIN intelligence.county_feed f ON f.source_id=e.source_id WHERE property_id=${input.id} ORDER BY e.retrieved_at DESC LIMIT 30`
  ]);return {properties,events,listings,enrichments};
 }
 if(input.action==='map'){
  if(input.west>=input.east||input.south>=input.north)throw Error('Invalid bounds');
  return {cells:await db.$queryRaw`SELECT round(ST_Y(location)::numeric,2)::float lat,round(ST_X(location)::numeric,2)::float lng,count(*)::int count,count(*) FILTER(WHERE disposition='research')::int research
   FROM intelligence.property WHERE location && ST_MakeEnvelope(${input.west},${input.south},${input.east},${input.north},4326)
   AND NOT coalesce((projection->>'retired')::boolean,false) AND (${input.county??null}::text IS NULL OR county=${input.county??null})
   AND (${input.disposition??null}::text IS NULL OR disposition=${input.disposition??null}) AND (${input.owner??null}::text IS NULL OR ownership_type=${input.owner??null})
   GROUP BY 1,2 ORDER BY count(*) DESC LIMIT 2000`};
 }
 const items=await db.$queryRaw`SELECT id,county,address,disposition,tax_priority,ownership_type,projection->>'financing' financing,projection->>'inventoryAsOf' inventory_as_of,ST_Y(location) lat,ST_X(location) lng
  FROM intelligence.property WHERE id>${input.cursor} AND NOT coalesce((projection->>'retired')::boolean,false)
  AND (${input.county??null}::text IS NULL OR county=${input.county??null}) AND (${input.owner??null}::text IS NULL OR ownership_type=${input.owner??null})
  AND (${input.disposition??null}::text IS NULL OR disposition=${input.disposition??null}) AND (${input.q}='' OR address ILIKE ${'%'+input.q.replace(/[\\%_]/g,'\\$&')+'%'}) ORDER BY id LIMIT 51`;
 return {items};
}
