import {createHash} from 'node:crypto';
import {researchDB} from '@/lib/property-intelligence/db';
import {type Projection} from '@/lib/property-intelligence/model';
import {PipelineError} from '@/lib/foreclosure/policy';
import {criteriaSchema,type Criteria,type PropertyFact} from './property-research-types';
export const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
type Row={id:string;county:string;projection:Projection;city:string|null;postal_code:string|null};
export async function propertyRevision(){
 const db=researchDB();const [r]=await db.$queryRaw<{revision:string;checked_at:Date|null;pending:number}[]>`SELECT (SELECT revision::text FROM intelligence.policy_revision WHERE id=1)||':'||coalesce((SELECT string_agg(id||':'||checked_at::text,',' ORDER BY id) FROM intelligence.local_sync WHERE id IN('mls-research','county-enrichment','property-geography')),'none') AS revision,(SELECT checked_at FROM intelligence.local_sync WHERE id='mls-research') AS checked_at,(SELECT count(*)::int FROM intelligence.dirty) pending`;
 return {revision:r?.revision||'none',checkedAt:r?.checked_at?.toISOString()||null,fresh:!!r?.checked_at&&Date.now()-+r.checked_at<86400000&&+r.checked_at<=Date.now()+60000&&r.pending===0,pending:r?.pending??0};
}
function fact(row:Row):PropertyFact{
 const p=row.projection;const value={id:row.id,county:row.county,address:p.address||row.id,disposition:p.disposition,ownerType:p.owner?.ownerType||'unknown',ownerName:p.owner?.owner||null,units:p.inventory?.units??null,permitCount:p.permits.length,taxPriority:p.taxPriority,financing:p.financing,inventoryAsOf:p.inventoryAsOf,evaluatedAt:p.evaluatedAt,sourceIds:p.sources,city:row.city,zip:row.postal_code,yearBuilt:null,assessedValue:null,assessmentYear:null,askingPrice:null,estimatedDebt:p.estimatedDebt,equity:p.equity,reasons:[p.disposition.replaceAll('_',' '),...(p.permits.length?['Issued permit evidence; completion and seller intent unverified']:[]),...(p.taxPriority?['Documented unpaid tax years; mortgage arrears not established']:[])],missing:['Asking price / willingness to sell','Current mortgage information',...(p.taxes.length?[]:['Verified unpaid-tax balances']),...(!row.postal_code?['Verified postal ZIP']:[])]};
 return {...value,fingerprint:hash({...value,evaluatedAt:undefined,evidence:{...p,evaluatedAt:undefined,listing:{...p.listing,checkedAt:undefined}}})};
}
// Read-time policy checks prevent stale materialized rows from surviving source disablement.
const rights=`p.source_ids<>ARRAY[]::text[] AND NOT EXISTS(SELECT 1 FROM unnest(p.source_ids) sid LEFT JOIN intelligence.source s ON s.id=sid WHERE s.id IS NULL OR NOT s.enabled)`;
export async function propertyFacts(ids:string[]){if(!ids.length)return [];if(ids.length>100)throw new PipelineError('Too many properties',400);const db=researchDB();const rows=await db.$queryRawUnsafe<Row[]>(`SELECT p.id,p.county,p.projection,g.city,g.postal_code FROM intelligence.property p LEFT JOIN intelligence.property_geography g ON g.property_id=p.id AND EXISTS(SELECT 1 FROM intelligence.source gs WHERE gs.id='metro-public-records-internal' AND gs.enabled) WHERE p.id=ANY($1::text[]) AND ${rights} AND p.address IS NOT NULL AND NOT coalesce((projection->>'retired')::boolean,false)`,ids);return rows.map(fact);}
export async function searchResearch(raw:Criteria,cursor='',limit=50){
 const c=criteriaSchema.parse(raw);limit=Math.max(1,Math.min(50,limit));const b=c.bounds;const offset=cursor?cursor.match(/^([0-3]):(\d{5}:.{1,300})$/):null;if(cursor&&!offset)throw new PipelineError('Invalid cursor',400);const afterPriority=offset?Number(offset[1]):4;const afterId=offset?.[2]||'';
 const rows=await researchDB().$queryRawUnsafe<Row[]>(`SELECT p.id,p.county,p.projection,g.city,g.postal_code FROM intelligence.property p LEFT JOIN intelligence.property_geography g ON g.property_id=p.id AND EXISTS(SELECT 1 FROM intelligence.source gs WHERE gs.id='metro-public-records-internal' AND gs.enabled)
 WHERE ${rights} AND p.address IS NOT NULL AND NOT coalesce((p.projection->>'retired')::boolean,false)
 AND ($1::text IS NULL OR p.county=$1) AND ($2='' OR p.address ILIKE $2 ESCAPE '\\') AND ($3::text IS NULL OR p.ownership_type=$3)
 AND ($4::text IS NULL OR lower(g.city)=lower($4)) AND ($5::text IS NULL OR g.postal_code=$5)
 AND (CASE $6 WHEN 'off_market' THEN p.disposition='research' WHEN 'mls' THEN p.disposition='marketed' WHEN 'both' THEN p.disposition IN('research','marketed') ELSE true END)
 AND ($6='inventory' OR (p.projection->'inventory'->>'units')::int BETWEEN $7 AND $8)
 AND (NOT $9 OR jsonb_array_length(p.projection->'permits')>0)
 AND ($10::float IS NULL OR p.location && ST_MakeEnvelope($10,$11,$12,$13,4326))
 AND (p.tax_priority<$14 OR (p.tax_priority=$14 AND p.id>$15)) ORDER BY p.tax_priority DESC,p.id LIMIT $16`,c.county??null,c.q?'%'+c.q.replace(/[\\%_]/g,'\\$&')+'%':'',c.owner??null,c.city??null,c.zip??null,c.mode,c.minUnits,c.maxUnits,c.permitsOnly,b?.west??null,b?.south??null,b?.east??null,b?.north??null,afterPriority,afterId,limit+1);
 return {items:rows.slice(0,limit).map(fact),nextCursor:rows.length>limit?rows[limit-1].projection.taxPriority+':'+rows[limit-1].id:null,notice:'No current MLS match does not verify off-market availability. City/ZIP filters include only source-verified geography. Price and financing are not inferred.'};
}
export async function propertyEvidence(id:string){
 const [p]=await propertyFacts([id]);if(!p)throw new PipelineError('Property unavailable under current source policy',404);
 const db=researchDB();const [events,listings,enrichment]=await Promise.all([
 db.$queryRaw`SELECT o.source_id,o.record_id,o.source_url,o.recorded_at,o.effective_at,o.payload,o.match,o.deleted FROM intelligence.observation o JOIN intelligence.source s ON s.id=o.source_id AND s.enabled WHERE o.property_id=${id} ORDER BY o.recorded_at DESC LIMIT 100`,
 db.$queryRaw`SELECT id,status,closed_on,last_seen,present FROM intelligence.replica_listing WHERE property_id=${id} ORDER BY last_seen DESC LIMIT 30`,
 db.$queryRaw<{source_id:string;source_date:Date|null;observed_at:Date;retrieved_at:Date;missing_since:Date|null;payload:Record<string,unknown>}[]>`SELECT e.source_id,e.source_date,e.observed_at,greatest(e.retrieved_at,f.retrieved_at) retrieved_at,e.missing_since,e.payload FROM intelligence.county_enrichment e JOIN intelligence.county_feed f ON f.source_id=e.source_id WHERE e.property_id=${id} AND EXISTS(SELECT 1 FROM intelligence.source s WHERE s.id='metro-public-records-internal' AND s.enabled) ORDER BY e.observed_at DESC LIMIT 20`
 ]);
 const assessor=enrichment.find(e=>e.source_id==='jackson-assessor-stable'&&!e.missing_since);
 if(assessor){const v=assessor.payload;p.yearBuilt=typeof v.yearBuilt==='number'?v.yearBuilt:null;p.assessedValue=typeof v.assessedValue==='number'?v.assessedValue:null;p.assessmentYear=typeof v.assessmentYear==='number'?v.assessmentYear:null;}
 return {property:p,events,listings,enrichment,availability:await propertyRevision(),notice:'Owner-only research. Assessed values are not market values; owner snapshots are not deeds. No contact or seller intent is inferred.'};
}

export async function researchOverview(input:{action:string;county?:string;owner?:string;disposition?:string;west:number;east:number;south:number;north:number}){
 if(input.action==='summary')return {counties:await researchDB().$queryRawUnsafe<{county:string;disposition:string;count:number}[]>(`SELECT p.county,p.disposition,count(*)::int count FROM intelligence.property p WHERE ${rights} AND p.address IS NOT NULL AND NOT coalesce((p.projection->>'retired')::boolean,false) GROUP BY p.county,p.disposition`)};
 if(input.west>=input.east||input.south>=input.north)throw new PipelineError('Invalid map bounds',400);
 return {cells:await researchDB().$queryRawUnsafe(`SELECT round(ST_Y(p.location)::numeric,2)::float lat,round(ST_X(p.location)::numeric,2)::float lng,count(*)::int count,count(*) FILTER(WHERE p.disposition='research')::int research FROM intelligence.property p WHERE ${rights} AND p.address IS NOT NULL AND NOT coalesce((p.projection->>'retired')::boolean,false) AND p.location && ST_MakeEnvelope($1,$2,$3,$4,4326) AND ($5::text IS NULL OR p.county=$5) AND ($6::text IS NULL OR p.ownership_type=$6) AND ($7::text IS NULL OR p.disposition=$7) GROUP BY 1,2 ORDER BY count(*) DESC LIMIT 2000`,input.west,input.south,input.east,input.north,input.county??null,input.owner??null,input.disposition??null)};
}
