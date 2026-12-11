import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,rename,stat} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {createHash,randomUUID} from 'node:crypto';
import {resolve,join} from 'node:path';
import {z} from 'zod';
import {researchDB} from '../../lib/property-intelligence/db';
import {observationSchema,COUNTIES,type Observation} from '../../lib/property-intelligence/model';
export const sourceSchema=z.object({id:z.string().regex(/^[a-z0-9_-]{1,80}$/),label:z.string().min(1).max(200),kind:z.enum(['inventory','ownership','listing','loan','release','financing','tax','permit','probate','valuation','parcel_change','bundle']),counties:z.array(z.string().refine(v=>COUNTIES.some(c=>c[0]===v))).min(1),enabled:z.boolean().default(false),aggregateAllowed:z.boolean().default(false),detailsAllowed:z.boolean().default(false),licenseNote:z.string().max(3000).default(''),approvedAt:z.iso.datetime().nullable().default(null),expectedHours:z.number().int().min(1).max(8760).default(24),historyFrom:z.iso.date().nullable().default(null),historyThrough:z.iso.date().nullable().default(null),inventoryComplete:z.boolean().default(false),reconciliationNote:z.string().max(3000).nullable().default(null),config:z.record(z.string(),z.unknown()).default({})}).strict().superRefine((v,c)=>{if((v.enabled||v.aggregateAllowed||v.detailsAllowed)&&(!v.approvedAt||!v.licenseNote))c.addIssue({code:'custom',message:'Enabled sources require documented access and use approval'});if(v.inventoryComplete&&!v.reconciliationNote)c.addIssue({code:'custom',message:'Complete coverage requires reconciliation evidence'});});
export async function registerSource(input:unknown){
 const s=sourceSchema.parse(input),db=researchDB();
 await db.$transaction(async tx=>{
 await tx.$executeRaw`INSERT INTO intelligence.source(id,label,kind,counties,enabled,aggregate_allowed,details_allowed,approved_at,license_note,expected_hours,history_from,history_through,inventory_complete,reconciliation_note,config)
 VALUES(${s.id},${s.label},${s.kind},${s.counties},${s.enabled},${s.aggregateAllowed},${s.detailsAllowed},${s.approvedAt}::timestamptz,${s.licenseNote},${s.expectedHours},${s.historyFrom}::date,${s.historyThrough}::date,${s.inventoryComplete},${s.reconciliationNote},${JSON.stringify(s.config)}::jsonb)
 ON CONFLICT(id) DO UPDATE SET label=excluded.label,kind=excluded.kind,counties=excluded.counties,enabled=excluded.enabled,aggregate_allowed=excluded.aggregate_allowed,details_allowed=excluded.details_allowed,approved_at=excluded.approved_at,license_note=excluded.license_note,expected_hours=excluded.expected_hours,history_from=excluded.history_from,history_through=excluded.history_through,inventory_complete=excluded.inventory_complete,reconciliation_note=excluded.reconciliation_note,config=excluded.config`;
 await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT DISTINCT property_id FROM intelligence.observation WHERE source_id=${s.id} ON CONFLICT(property_id) DO UPDATE SET queued_at=now()`;
 // Revoke published snapshots immediately. Query-time checks also enforce current source rights.
 await tx.$executeRaw`UPDATE intelligence.policy_revision SET revision=revision+1 WHERE id=1`;
 await tx.$executeRaw`DELETE FROM intelligence.summary`;
 await tx.$executeRaw`DELETE FROM intelligence.map_cell`;
 });return s.id;
}
async function* lines(file:string){let buffer='',line=0;for await(const chunk of createReadStream(file,{encoding:'utf8',highWaterMark:65536})){buffer+=chunk;let i;while((i=buffer.indexOf('\n'))>=0){const value=buffer.slice(0,i).replace(/\r$/,'');buffer=buffer.slice(i+1);if(value.length>1_000_000)throw Error('Record exceeds 1 MB');yield {line:++line,value};}if(buffer.length>1_000_000)throw Error('Record exceeds 1 MB');}if(buffer)yield {line:++line,value:buffer};}
export async function importFile(sourceId:string,file:string,stopAfterBatches=Infinity,markFresh=true,batchSize=200){
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>2000)throw Error('Import batch size must be 1–2000');
 const db=researchDB();const [source]=await db.$queryRaw<{enabled:boolean;counties:string[];kind:string}[]>`SELECT enabled,counties,kind FROM intelligence.source WHERE id=${sourceId}`;
 if(!source?.enabled)throw Error('Source is not enabled');
 const root=resolve(process.env.PROPERTY_RESEARCH_ARCHIVE||'/home/jelly/property-intelligence/archive');await mkdir(root,{recursive:true,mode:0o700});
 if((await stat(file)).size>2*1024**3)throw Error('Split input into archives below 2 GiB');
 const hash=createHash('sha256'),temporary=join(root,randomUUID()+'.partial');
 await pipeline(createReadStream(file),new Transform({transform(chunk,_enc,cb){hash.update(chunk);cb(null,chunk);}}),createWriteStream(temporary,{mode:0o600}));
 const digest=hash.digest('hex'),archived=join(root,digest+'.jsonl');await rename(temporary,archived);
 const id=sourceId+':'+digest;
 await db.$executeRaw`INSERT INTO intelligence.import_run(id,source_id,file_hash,archive_path) VALUES(${id},${sourceId},${digest},${archived}) ON CONFLICT(source_id,file_hash) DO NOTHING`;
 const [run]=await db.$queryRaw<{checkpoint:bigint;state:string}[]>`SELECT checkpoint,state FROM intelligence.import_run WHERE id=${id}`;
 if(run.state==='complete')return {id,state:'complete',duplicate:true};
 // One importer per source. Lock belongs to this bounded transaction, never to a pooled session.
 let batch:{line:number;value:string}[]=[],batches=0;
 async function flush(){
 const parsed:{line:number;observation:Observation}[]=[],rejected:{line:number;reason:string}[]=[];
 for(const row of batch){try{if(!row.value.trim())continue;const o=observationSchema.parse(JSON.parse(row.value));if(!source.counties.includes(o.county)||source.kind!=='bundle'&&o.payload.kind!==source.kind)throw Error('Record outside source coverage');if(Date.parse(o.recordedAt)>Date.now()+86400000)throw Error('Future recorded timestamp');parsed.push({line:row.line,observation:o});}catch(e){rejected.push({line:row.line,reason:e instanceof Error?e.message.slice(0,500):'Invalid record'});}}
 await db.$transaction(async tx=>{
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sourceId}))`;
 const [current]=await tx.$queryRaw<{checkpoint:bigint}[]>`SELECT checkpoint FROM intelligence.import_run WHERE id=${id} FOR UPDATE`;
 const fresh=parsed.filter(r=>r.line>Number(current.checkpoint)),bad=rejected.filter(r=>r.line>Number(current.checkpoint));
 const incoming=fresh.map(({line,observation:o})=>({line,source_id:sourceId,record_id:o.recordId,recorded_at:o.recordedAt,property_id:o.county+':'+o.parcel,county:o.county,parcel:o.parcel,effective_at:o.effectiveAt,kind:o.payload.kind,source_url:o.sourceUrl,match:o.match,deleted:o.deleted,payload:o.payload,run_id:id}));
 // Reject conflicting same-version records within a batch before the database upsert.
 const unique=new Map<string,typeof incoming[number]>();const records:typeof incoming=[];
 for(const row of incoming){const key=row.record_id+':'+row.recorded_at,prior=unique.get(key);if(prior){const {line:_a,...a}=prior,{line:_b,...b}=row;if(JSON.stringify(a)!==JSON.stringify(b)){bad.push({line:row.line,reason:'Conflicting immutable version in input'});continue;}}else{unique.set(key,row);records.push(row);}}
 const input=JSON.stringify(records);
 const conflicts=await tx.$queryRaw<{line:number}[]>`SELECT i.line FROM jsonb_to_recordset(${input}::jsonb) AS i(line int,record_id text,recorded_at timestamptz,property_id text,effective_at timestamptz,source_url text,match text,deleted boolean,payload jsonb) JOIN intelligence.observation o ON o.source_id=${sourceId} AND o.record_id=i.record_id AND o.recorded_at=i.recorded_at WHERE o.property_id<>i.property_id OR o.effective_at<>i.effective_at OR o.source_url<>i.source_url OR o.match<>i.match OR o.deleted<>i.deleted OR o.payload<>i.payload`;
 for(const c of conflicts)bad.push({line:c.line,reason:'Conflicting immutable version; supply newer recordedAt'});
 const conflictLines=new Set(conflicts.map(c=>c.line));const accepted=records.filter(r=>!conflictLines.has(r.line));
 if(accepted.length){
 await tx.$executeRaw`INSERT INTO intelligence.observation(source_id,record_id,recorded_at,property_id,county,parcel,effective_at,kind,source_url,match,deleted,payload,run_id)
 SELECT source_id,record_id,recorded_at,property_id,county,parcel,effective_at,kind,source_url,match,deleted,payload,run_id FROM jsonb_to_recordset(${JSON.stringify(accepted)}::jsonb) AS i(source_id text,record_id text,recorded_at timestamptz,property_id text,county text,parcel text,effective_at timestamptz,kind text,source_url text,match text,deleted boolean,payload jsonb,run_id text) ON CONFLICT DO NOTHING`;
 await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT DISTINCT property_id FROM intelligence.observation WHERE source_id=${sourceId} AND record_id=ANY(${accepted.map(r=>r.record_id)}::text[]) ON CONFLICT(property_id) DO UPDATE SET queued_at=now()`;
 }
 for(const b of bad)await tx.$executeRaw`INSERT INTO intelligence.rejection(run_id,line,reason) VALUES(${id},${b.line},${b.reason}) ON CONFLICT DO NOTHING`;
 await tx.$executeRaw`UPDATE intelligence.import_run SET checkpoint=GREATEST(checkpoint,${batch.at(-1)!.line}),accepted=accepted+${fresh.length-(bad.length-rejected.filter(r=>r.line>Number(current.checkpoint)).length)},rejected=rejected+${bad.length},state='running',error=NULL WHERE id=${id}`;
 },{timeout:60000});batch=[];batches++;
 }
 try{for await(const row of lines(archived)){if(row.line<=Number(run.checkpoint))continue;batch.push(row);if(batch.length===batchSize){await flush();if(batches>=stopAfterBatches)return {id,state:'interrupted'};}}if(batch.length)await flush();
 await db.$transaction(async tx=>{await tx.$executeRaw`UPDATE intelligence.import_run SET state='complete',completed_at=now() WHERE id=${id}`;if(markFresh)await tx.$executeRaw`UPDATE intelligence.source SET last_success=now(),data_as_of=(SELECT max(coalesce((payload->>'checkedAt')::timestamptz,(payload->>'checkedOn')::timestamptz,recorded_at)) FROM intelligence.observation WHERE source_id=${sourceId}) WHERE id=${sourceId} AND NOT EXISTS(SELECT 1 FROM intelligence.rejection WHERE run_id=${id})`;});
 return {id,state:'complete'};
 }catch(e){await db.$executeRaw`UPDATE intelligence.import_run SET state='failed',error=${e instanceof Error?e.message.slice(0,500):'Import failed'} WHERE id=${id}`;throw e;}
}
