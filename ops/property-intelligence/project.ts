import {researchDB} from '../../lib/property-intelligence/db';
import {project,type Observation} from '../../lib/property-intelligence/model';
export async function rebuild(limit=1000){
 const db=researchDB();let processed=0;
 while(processed<limit){
 const done=await db.$transaction(async tx=>{
 const dirty=await tx.$queryRaw<{property_id:string}[]>`SELECT property_id FROM intelligence.dirty ORDER BY queued_at FOR UPDATE SKIP LOCKED LIMIT ${Math.min(1000,limit-processed)}`;
 if(!dirty.length)return 0;const ids=dirty.map(d=>d.property_id);
 const rows=await tx.$queryRaw<{property_id:string;source_id:string;record_id:string;county:string;parcel:string;effective_at:Date;recorded_at:Date;source_url:string;match:'exact_parcel'|'review';deleted:boolean;payload:Observation['payload']}[]>`
 SELECT o.* FROM intelligence.observation o JOIN intelligence.source s ON s.id=o.source_id AND s.enabled
 WHERE o.property_id=ANY(${ids}::text[]) AND NOT EXISTS(SELECT 1 FROM intelligence.observation n WHERE n.source_id=o.source_id AND n.record_id=o.record_id AND n.recorded_at>o.recorded_at) LIMIT 100001`;
 if(rows.length>100000)throw Error('Projection batch exceeds bounded history limit; reduce batch size and review oversized property histories');
 const exclusions=await tx.$queryRaw<{property_id:string;checked_at:Date}[]>`SELECT property_id,checked_at FROM intelligence.listing_exclusion WHERE property_id=ANY(${ids}::text[]) UNION SELECT property_id,checked_at FROM intelligence.reviewed_market_exclusion WHERE property_id=ANY(${ids}::text[])`;
 const sales=await tx.$queryRaw<{property_id:string;closed_on:Date}[]>`SELECT property_id,closed_on FROM intelligence.recent_sale WHERE property_id=ANY(${ids}::text[])`;
 const marketed=new Map<string,{checkedAt?:string;closedOn?:string}>(exclusions.map(e=>[e.property_id,{checkedAt:e.checked_at.toISOString()}]));
 for(const sale of sales)marketed.set(sale.property_id,{...marketed.get(sale.property_id),closedOn:sale.closed_on.toISOString().slice(0,10)});
 const rights=await tx.$queryRaw<{id:string;aggregate_allowed:boolean;details_allowed:boolean}[]>`SELECT id,aggregate_allowed,details_allowed FROM intelligence.source WHERE enabled`;
 const sources=new Map(rights.map(r=>[r.id,r]));const groups=new Map<string,Observation[]>();
 for(const o of rows){const list=groups.get(o.property_id)||[];list.push({sourceId:o.source_id,recordId:o.record_id,county:o.county,parcel:o.parcel,effectiveAt:o.effective_at.toISOString(),recordedAt:o.recorded_at.toISOString(),sourceUrl:o.source_url,match:o.match,deleted:o.deleted,payload:o.payload});groups.set(o.property_id,list);}
 const output=ids.map(id=>{const p=project(groups.get(id)||[],new Date(),marketed.get(id));return {id,county:id.slice(0,5),parcel:id.slice(6),address:p.address,lat:p.inventory?.lat??null,lng:p.inventory?.lng??null,disposition:p.disposition,tax_priority:p.taxPriority,ownership_type:p.owner?.ownerType||'unknown',source_ids:p.sources,projection:p,aggregate_allowed:p.sources.length>0&&p.sources.every(s=>sources.get(s)?.aggregate_allowed),details_allowed:p.sources.length>0&&p.sources.every(s=>sources.get(s)?.details_allowed)};});
 await tx.$executeRaw`INSERT INTO intelligence.property(id,county,parcel,address,location,disposition,tax_priority,ownership_type,source_ids,projection,aggregate_allowed,details_allowed)
 SELECT id,county,parcel,address,CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN ST_SetSRID(ST_MakePoint(lng,lat),4326) ELSE NULL END,disposition,tax_priority,ownership_type,source_ids,projection,aggregate_allowed,details_allowed FROM jsonb_to_recordset(${JSON.stringify(output)}::jsonb) AS p(id text,county text,parcel text,address text,lat float,lng float,disposition text,tax_priority smallint,ownership_type text,source_ids text[],projection jsonb,aggregate_allowed boolean,details_allowed boolean)
 ON CONFLICT(id) DO UPDATE SET address=excluded.address,location=excluded.location,disposition=excluded.disposition,tax_priority=excluded.tax_priority,ownership_type=excluded.ownership_type,source_ids=excluded.source_ids,projection=excluded.projection,aggregate_allowed=excluded.aggregate_allowed,details_allowed=excluded.details_allowed,evaluated_at=now()`;
 await tx.$executeRaw`DELETE FROM intelligence.dirty WHERE property_id=ANY(${ids}::text[])`;
 return dirty.length;
 },{timeout:60000});if(!done)break;processed+=done;
 }return processed;
}
export async function queueDaily(){const db=researchDB();return db.$executeRaw`INSERT INTO intelligence.dirty(property_id)
 SELECT id FROM intelligence.property WHERE evaluated_at<now()-interval '1 day' AND (
 jsonb_array_length(coalesce(projection->'loans','[]'))>0 OR (projection->>'recentPurchase')::boolean OR projection->>'financing'='paid_off' OR jsonb_array_length(coalesce(projection->'taxes','[]'))>0
 OR EXISTS(SELECT 1 FROM intelligence.observation o WHERE o.property_id=id AND o.effective_at>evaluated_at AND o.effective_at<=now())) ON CONFLICT DO NOTHING`;}
