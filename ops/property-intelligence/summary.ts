import {Prisma} from '@prisma/client';
import {researchDB} from '../../lib/property-intelligence/db';
import {COUNTIES} from '../../lib/property-intelligence/model';
import {emptySummary,type MarketSummary} from '../../lib/property-intelligence/queries';
const iso=(d:Date)=>d.toISOString().slice(0,10);
export function activityMetrics(days:{day:string;first:number;relisted:number}[],from:string|null,through:string|null,now=new Date()):MarketSummary['metrics']{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const current=new Date(today+'T00:00:00Z'),priorDay=new Date(+current-86400000),start30=new Date(+current-30*86400000);
 const complete30=!!from&&!!through&&from<=iso(start30)&&through>=iso(priorDay);
 const yearStart=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()-12,1)),lastMonth=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth(),0));
 const seasonStart=new Date(Date.UTC(current.getUTCFullYear()-3,0,1)),seasonEnd=new Date(Date.UTC(current.getUTCFullYear()-1,11,31));
 const byDate=new Map(days.map(d=>[d.day,d]));const at=byDate.get(today);
 let busiestWeekday:string|null=null,busiestMonth:string|null=null;
 if(from&&through&&from<=iso(yearStart)&&through>=iso(lastMonth)){
 const total=Array(7).fill(0),exposure=Array(7).fill(0);for(let d=new Date(yearStart);d<=lastMonth;d.setUTCDate(d.getUTCDate()+1)){const n=byDate.get(iso(d));total[d.getUTCDay()]+=(n?.first||0)+(n?.relisted||0);exposure[d.getUTCDay()]++;}
 if(total.some(n=>n>0))busiestWeekday=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][total.map((n,i)=>n/exposure[i]).indexOf(Math.max(...total.map((n,i)=>n/exposure[i])))];
 }
 if(from&&through&&from<=iso(seasonStart)&&through>=iso(seasonEnd)){
 const totals=Array(12).fill(0);for(const d of days)if(d.day>=iso(seasonStart)&&d.day<=iso(seasonEnd))totals[new Date(d.day).getUTCMonth()]+=d.first+d.relisted;
 if(totals.some(n=>n>0))busiestMonth=['January','February','March','April','May','June','July','August','September','October','November','December'][totals.indexOf(Math.max(...totals))];
 }
 return {newToday:through&&through>=today?(at?.first||0):null,relistedToday:through&&through>=today?(at?.relisted||0):null,dailyAverage:complete30?days.filter(d=>d.day>=iso(start30)&&d.day<today).reduce((s,d)=>s+d.first+d.relisted,0)/30:null,busiestWeekday,busiestMonth,historyFrom:from,historyThrough:through};
}
export async function summarize(){
 const db=researchDB();
 const [policy]=await db.$queryRaw<{revision:bigint}[]>`SELECT revision FROM intelligence.policy_revision WHERE id=1`;
 for(const county of ['metro',...COUNTIES.map(c=>c[0])]){
 const filter=county==='metro'?Prisma.sql`true`:Prisma.sql`p.county=${county}`;
 const rows=await db.$queryRaw<{disposition:string;n:number;overrides:number;unknown:number;units:number;buildings:number}[]>(Prisma.sql`SELECT disposition,count(*)::int AS n,count(*) FILTER(WHERE (projection->>'override')::boolean)::int AS overrides,count(*) FILTER(WHERE projection->>'financing'='unknown')::int AS unknown,CASE WHEN count(projection->'inventory'->>'units')=count(*) THEN sum((projection->'inventory'->>'units')::bigint)::float END AS units,CASE WHEN count(projection->'inventory'->>'buildingCount')=count(*) THEN sum((projection->'inventory'->>'buildingCount')::bigint)::float END AS buildings FROM intelligence.property p WHERE ${filter} AND p.address IS NOT NULL AND coalesce((p.projection->>'retired')::boolean,false)=false AND p.aggregate_allowed AND cardinality(source_ids)>0 AND NOT EXISTS(SELECT 1 FROM intelligence.source s WHERE s.id=ANY(p.source_ids) AND (NOT s.enabled OR NOT s.aggregate_allowed)) GROUP BY disposition`);
 const result=emptySummary();result.available=rows.length>0;result.inventory=rows.length?rows.reduce((s,r)=>s+r.n,0):null;result.units=rows.length&&rows.every(r=>r.units!==null)?rows.reduce((s,r)=>s+(r.units||0),0):null;result.buildings=rows.length&&rows.every(r=>r.buildings!==null)?rows.reduce((s,r)=>s+(r.buildings||0),0):null;
 result.funnel=Object.fromEntries(rows.map(r=>[r.disposition,r.n]));result.overrides=rows.reduce((s,r)=>s+r.overrides,0);result.unknownFinancing=rows.reduce((s,r)=>s+r.unknown,0);
 const breakdown=await db.$queryRaw<{ownership:string;construction:string;financing:string;n:number}[]>(Prisma.sql`SELECT ownership_type AS ownership,coalesce(projection->'inventory'->>'newConstruction','unknown') AS construction,coalesce(projection->>'financing','unknown') AS financing,count(*)::int AS n FROM intelligence.property p WHERE ${filter} AND p.address IS NOT NULL AND coalesce((p.projection->>'retired')::boolean,false)=false AND p.aggregate_allowed AND cardinality(source_ids)>0 AND NOT EXISTS(SELECT 1 FROM intelligence.source s WHERE s.id=ANY(p.source_ids) AND (NOT s.enabled OR NOT s.aggregate_allowed)) GROUP BY 1,2,3`);
 for(const r of breakdown){for(const [kind,key] of [['ownership',r.ownership],['construction',r.construction],['financing',r.financing]] as const)result.breakdown[kind][key]=(result.breakdown[kind][key]||0)+r.n;}
 const counties=county==='metro'?COUNTIES.map(c=>c[0]):[county];
 const sources=await db.$queryRaw<{counties:string[];history_from:Date;history_through:Date}[]>`SELECT counties,history_from,history_through FROM intelligence.source WHERE kind='listing' AND enabled AND aggregate_allowed AND inventory_complete AND history_from IS NOT NULL AND history_through IS NOT NULL AND last_success>now()-expected_hours*interval '1 hour' AND data_as_of>now()-expected_hours*interval '1 hour'`;
 const covered=counties.map(c=>sources.filter(s=>s.counties.includes(c)).sort((a,b)=>b.history_through.getTime()-a.history_through.getTime())[0]);
 if(covered.every(Boolean)){
 const from=iso(new Date(Math.max(...covered.map(s=>+s.history_from)))),through=iso(new Date(Math.min(...covered.map(s=>+s.history_through))));
 const daily=await db.$queryRaw<{day:string;first:number;relisted:number}[]>`WITH versions AS (
 SELECT DISTINCT ON(o.source_id,o.record_id) o.* FROM intelligence.observation o JOIN intelligence.source s ON s.id=o.source_id WHERE o.kind='listing' AND o.county=ANY(${counties}::text[]) AND s.enabled AND s.aggregate_allowed ORDER BY o.source_id,o.record_id,o.recorded_at DESC
 ), episodes AS(SELECT property_id,payload->>'episodeId' AS episode,min((payload->>'listedOn')::date) AS day FROM versions WHERE NOT deleted AND match='exact_parcel' AND effective_at<=now() GROUP BY 1,2), daily_episodes AS(SELECT property_id,day FROM episodes GROUP BY property_id,day), ranked AS(SELECT *,row_number() OVER(PARTITION BY property_id ORDER BY day) AS seq FROM daily_episodes)
 SELECT day::text AS day,count(DISTINCT property_id) FILTER(WHERE seq=1)::int AS first,count(DISTINCT property_id) FILTER(WHERE seq>1)::int AS relisted FROM ranked GROUP BY day ORDER BY day`;
 result.metrics=activityMetrics(daily,from,through);
 }
 result.message=result.available?'Imported coverage only. Unknown records remain visible; research priority does not predict willingness to sell.':result.message;
 await db.$executeRaw`INSERT INTO intelligence.summary(id,payload,policy_revision) VALUES(${county},${JSON.stringify(result)}::jsonb,${policy.revision}) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,computed_at=now(),policy_revision=excluded.policy_revision`;
 }
 await db.$transaction(async tx=>{await tx.$executeRaw`DELETE FROM intelligence.map_cell`;
 await tx.$executeRaw`INSERT INTO intelligence.map_cell(lat,lng,count,policy_revision) SELECT ST_Y(ST_SnapToGrid(p.location,0.05)),ST_X(ST_SnapToGrid(p.location,0.05)),count(*)::int,${policy.revision} FROM intelligence.property p WHERE p.location IS NOT NULL AND coalesce((p.projection->>'retired')::boolean,false)=false AND p.aggregate_allowed AND cardinality(source_ids)>0 AND NOT EXISTS(SELECT 1 FROM intelligence.source s WHERE s.id=ANY(p.source_ids) AND (NOT s.enabled OR NOT s.aggregate_allowed)) GROUP BY ST_SnapToGrid(p.location,0.05) HAVING count(*)>=5`;
 },{timeout:120000});
 return {summaries:15};
}
