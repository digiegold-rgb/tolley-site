import assert from 'node:assert/strict';
import {researchDB} from '../../lib/property-intelligence/db';
import {searchProperties,mapCells} from '../../lib/property-intelligence/queries';
import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
async function main(){
 const url=new URL(process.env.PROPERTY_RESEARCH_DATABASE_URL!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'55492');assert.equal(url.pathname,'/intelligence_bench');
 const db=researchDB();const sql=await readFile(new URL('../../ops/property-intelligence/schema.sql',import.meta.url),'utf8');for(const s of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.$executeRawUnsafe(s);
 await db.$executeRaw`INSERT INTO intelligence.source(id,label,kind,counties,enabled,aggregate_allowed,details_allowed,approved_at,license_note) VALUES('benchmark','Synthetic benchmark','bundle',ARRAY['29095'],true,true,true,now(),'Synthetic isolated benchmark') ON CONFLICT DO NOTHING`;
 const [count]=await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM intelligence.property`;
 if(count.n<5000000){
 console.log('Seeding 5,000,000 synthetic properties in 100,000-row batches');
 for(let start=count.n+1;start<=5000000;start+=100000){const end=Math.min(start+99999,5000000);await db.$executeRaw`INSERT INTO intelligence.property(id,county,parcel,address,location,disposition,tax_priority,ownership_type,source_ids,projection,aggregate_allowed,details_allowed)
 SELECT '29095:bench-'||lpad(i::text,9,'0'),'29095',i::text,i||' Benchmark Street',ST_SetSRID(ST_MakePoint(-95+(i%1000)*0.002,38+(i%997)*0.002),4326),'research',i%4,'unknown',ARRAY['benchmark'],jsonb_build_object('address',i||' Benchmark Street','disposition','research','financing','unknown','taxPriority',i%4,'estimatedDebt',null,'inventory',jsonb_build_object('units',1,'residential',true,'newConstruction',false),'sources',jsonb_build_array('benchmark')),true,true FROM generate_series(${start}::int,${end}::int) i ON CONFLICT DO NOTHING`;if(end%1000000===0)console.log('Properties:',end);}
 }
 await db.$executeRaw`INSERT INTO intelligence.import_run(id,source_id,file_hash,archive_path,state) VALUES('benchmark','benchmark','synthetic','synthetic','complete') ON CONFLICT DO NOTHING`;
 const [events]=await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM intelligence.observation`;
 for(let start=events.n+1;start<=5000000;start+=100000){const end=Math.min(start+99999,5000000);await db.$executeRaw`INSERT INTO intelligence.observation(source_id,record_id,recorded_at,property_id,county,parcel,effective_at,kind,source_url,match,deleted,payload,run_id) SELECT 'benchmark','event-'||i,now(),'29095:bench-'||lpad(i::text,9,'0'),'29095',i::text,now(),'inventory','https://example.org/synthetic','exact_parcel',false,jsonb_build_object('kind','inventory','address',i||' Benchmark Street','units',1,'residential',true),'benchmark' FROM generate_series(${start}::int,${end}::int) i ON CONFLICT DO NOTHING`;if(end%1000000===0)console.log('Events:',end);}
 await db.$executeRawUnsafe('ANALYZE intelligence.property');await db.$executeRawUnsafe('ANALYZE intelligence.observation');
 await db.$executeRaw`INSERT INTO intelligence.map_cell(lat,lng,count,policy_revision) SELECT ST_Y(ST_SnapToGrid(location,0.05)),ST_X(ST_SnapToGrid(location,0.05)),count(*)::int,(SELECT revision FROM intelligence.policy_revision WHERE id=1) FROM intelligence.property GROUP BY ST_SnapToGrid(location,0.05) ON CONFLICT(lat,lng) DO UPDATE SET count=excluded.count,policy_revision=excluded.policy_revision`;
 const queries=[()=>searchProperties({county:'29095'}),()=>searchProperties({}),()=>searchProperties({q:'12345 Benchmark'}),()=>mapCells({west:-95,south:38,east:-93,north:40})];
 for(const q of queries)await q();
 const results=[];for(let round=0;round<3;round++)results.push(...await Promise.all(Array.from({length:10},async(_,i)=>{const start=performance.now();await queries[i%queries.length]();return performance.now()-start;})));
 const max=Math.max(...results),p95=[...results].sort((a,b)=>a-b)[Math.floor(results.length*.95)];
 console.log(JSON.stringify({properties:5000000,events:5000000,concurrency:10,samples:results.length,maxMs:max,p95Ms:p95,rssMiB:process.memoryUsage().rss/1024**2}));assert.ok(max<2000,'Warm query response exceeded two seconds');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>researchDB().$disconnect());
