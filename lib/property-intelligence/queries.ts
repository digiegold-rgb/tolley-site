import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {researchDB,enabled} from './db';
import {COUNTIES,type Projection} from './model';
export type Coverage={county:string;label:string;sources:{kind:string;label:string;fresh:boolean;complete:boolean;lastSuccess:string|null;dataAsOf:string|null}[]};
export type MarketSummary={available:boolean;computedAt:string|null;coverage:Coverage[];inventory:number|null;buildings:number|null;units:number|null;funnel:Record<string,number>;overrides:number;unknownFinancing:number;metrics:{newToday:number|null;relistedToday:number|null;dailyAverage:number|null;busiestWeekday:string|null;busiestMonth:string|null;historyFrom:string|null;historyThrough:string|null};breakdown:{construction:Record<string,number>;ownership:Record<string,number>;financing:Record<string,number>};message:string};
export function emptySummary():MarketSummary{return {available:false,computedAt:null,coverage:COUNTIES.map(([county,label])=>({county,label,sources:[]})),inventory:null,buildings:null,units:null,funnel:{},overrides:0,unknownFinancing:0,metrics:{newToday:null,relistedToday:null,dailyAverage:null,busiestWeekday:null,busiestMonth:null,historyFrom:null,historyThrough:null},breakdown:{construction:{},ownership:{},financing:{}},message:'Property inventory and historical feeds are awaiting verified source coverage. Existing renovation research remains available below.'};}
export async function coverage():Promise<Coverage[]>{
 const rows=await researchDB().$queryRaw<{kind:string;label:string;counties:string[];fresh:boolean;complete:boolean;last:Date|null;data_as_of:Date|null}[]>`SELECT kind,label,counties,(last_success IS NOT NULL AND last_success>now()-expected_hours*interval '1 hour' AND data_as_of>now()-expected_hours*interval '1 hour') AS fresh,inventory_complete AS complete,last_success AS last,data_as_of FROM intelligence.source WHERE enabled AND aggregate_allowed`;
 return COUNTIES.map(([county,label])=>({county,label,sources:rows.filter(s=>s.counties.includes(county)).map(s=>({kind:s.kind,label:s.label,fresh:s.fresh,complete:s.complete,lastSuccess:s.last?.toISOString()||null,dataAsOf:s.data_as_of?.toISOString()||null}))}));
}
export async function readSummary(county?:string):Promise<MarketSummary>{
 if(!enabled())return emptySummary();
 try{const db=researchDB();const [row]=await db.$queryRaw<{payload:MarketSummary;computed_at:Date}[]>`SELECT payload,computed_at FROM intelligence.summary WHERE id=${county||'metro'} AND policy_revision=(SELECT revision FROM intelligence.policy_revision WHERE id=1)`;
 const current=await coverage();const result=row?{...row.payload,computedAt:row.computed_at.toISOString(),coverage:current}: {...emptySummary(),coverage:current};
 if(row&&Date.now()-row.computed_at.getTime()>86400000)result.message='Snapshot overdue. Counts reflect the last successful calculation.';
 return result;
 }catch{return {...emptySummary(),message:'Property research is temporarily unavailable. Existing permit research and your saved portfolio are unaffected.'};}
}
export const searchSchema=z.object({county:z.string().refine(v=>COUNTIES.some(c=>c[0]===v)).optional(),owner:z.enum(['all','individual','llc','trust','other','unknown']).default('all'),disposition:z.enum(['research','all']).default('research'),q:z.string().max(100).default(''),cursor:z.string().max(1000).optional(),limit:z.coerce.number().int().min(1).max(50).default(25)});
const cursorSchema=z.object({priority:z.number().int().min(0).max(3),id:z.string().max(400)}).strict();
const detailRights=Prisma.sql`p.details_allowed AND cardinality(p.source_ids)>0 AND NOT EXISTS(SELECT 1 FROM intelligence.source s WHERE s.id=ANY(p.source_ids) AND (NOT s.enabled OR NOT s.details_allowed))`;
export async function searchProperties(input:unknown){
 const q=searchSchema.parse(input);let cursor:z.infer<typeof cursorSchema>|null=null;
 if(q.cursor){try{cursor=cursorSchema.parse(JSON.parse(Buffer.from(q.cursor,'base64url').toString()));}catch{throw Error('Invalid cursor');}}
 const filters=[detailRights,Prisma.sql`p.address IS NOT NULL`];
 if(q.county)filters.push(Prisma.sql`p.county=${q.county}`);
 if(q.owner!=='all')filters.push(Prisma.sql`p.ownership_type=${q.owner}`);
 if(q.disposition==='research')filters.push(Prisma.sql`p.disposition='research'`);
 if(q.q)filters.push(Prisma.sql`p.address ILIKE ${'%'+q.q.replace(/[\\%_]/g,'\\$&')+'%'}`);
 if(cursor)filters.push(Prisma.sql`(p.tax_priority<${cursor.priority} OR (p.tax_priority=${cursor.priority} AND p.id>${cursor.id}))`);
 const rows=await researchDB().$queryRaw<{id:string;county:string;tax_priority:number;projection:Projection;listing_verified:boolean}[]>(Prisma.sql`SELECT p.id,p.county,p.tax_priority,p.projection,
 EXISTS(SELECT 1 FROM intelligence.source s WHERE s.enabled AND s.details_allowed AND s.kind='listing' AND p.county=ANY(s.counties) AND s.inventory_complete AND s.last_success>now()-s.expected_hours*interval '1 hour' AND s.data_as_of>now()-s.expected_hours*interval '1 hour') AS listing_verified
 FROM intelligence.property p WHERE ${Prisma.join(filters,' AND ')} ORDER BY p.tax_priority DESC,p.id LIMIT ${q.limit+1}`);
 const more=rows.length>q.limit,items=rows.slice(0,q.limit),last=items.at(-1);
 return {items:items.map(r=>({id:r.id,county:r.county,...r.projection,listingVerification:r.listing_verified?'Current listing inventory checked':'Listing status unverified'})),nextCursor:more&&last?Buffer.from(JSON.stringify({priority:last.tax_priority,id:last.id})).toString('base64url'):null};
}
export async function propertyDetail(id:string){
 if(id.length>400)return null;
 const [row]=await researchDB().$queryRaw<{id:string;projection:Projection}[]>(Prisma.sql`SELECT p.id,p.projection FROM intelligence.property p WHERE p.id=${id} AND ${detailRights}`);
 if(!row)return null;
 const events=await researchDB().$queryRaw<{source:string;sourceUrl:string;effectiveAt:Date;recordedAt:Date;match:string;deleted:boolean;payload:unknown}[]>`SELECT s.label AS source,o.source_url AS "sourceUrl",o.effective_at AS "effectiveAt",o.recorded_at AS "recordedAt",o.match,o.deleted,o.payload FROM intelligence.observation o JOIN intelligence.source s ON s.id=o.source_id WHERE o.property_id=${id} AND s.enabled AND s.details_allowed AND NOT o.deleted AND o.match='exact_parcel' AND NOT EXISTS(SELECT 1 FROM intelligence.observation n WHERE n.source_id=o.source_id AND n.record_id=o.record_id AND n.recorded_at>o.recorded_at) ORDER BY o.effective_at DESC,o.recorded_at DESC LIMIT 200`;
 return {...row,events,timelineLimit:200};
}
export const boundsSchema=z.object({west:z.coerce.number().min(-97).max(-92),south:z.coerce.number().min(37).max(41),east:z.coerce.number().min(-97).max(-92),north:z.coerce.number().min(37).max(41)}).refine(v=>v.west<v.east&&v.south<v.north);
export async function mapCells(input:unknown){
 const b=boundsSchema.parse(input);
 return researchDB().$queryRaw<{lat:number;lng:number;count:number}[]>`SELECT lat,lng,count FROM intelligence.map_cell WHERE policy_revision=(SELECT revision FROM intelligence.policy_revision WHERE id=1) AND lng BETWEEN ${b.west} AND ${b.east} AND lat BETWEEN ${b.south} AND ${b.north} AND count>=5 ORDER BY count DESC LIMIT 2000`;
}
