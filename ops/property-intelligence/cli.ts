import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {researchDB} from '../../lib/property-intelligence/db';
import {registerSource,importFile} from './import';
import {rebuild,queueDaily} from './project';
import {summarize} from './summary';
import {downloadSource} from './download';
import {exportCrosswalk} from './crosswalk';
import {seedCatalog} from './seed-catalog';
async function main(){const [command,...args]=process.argv.slice(2);const db=researchDB();
 switch(command){
 case 'migrate':{const sql=await readFile(fileURLToPath(new URL('./schema.sql',import.meta.url)),'utf8');await db.$transaction(async tx=>{for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await tx.$executeRawUnsafe(statement);},{timeout:60000});return {migrated:true};}
 case 'catalog':return seedCatalog();
 case 'source':return {source:await registerSource(JSON.parse(await readFile(args[0],'utf8')))};
 case 'import':return importFile(args[0],args[1]);
 case 'crosswalk':return exportCrosswalk(args[0]);
 case 'download':return downloadSource(args[0]);
 case 'refresh':{await queueDaily();let total=0,n;do{n=await rebuild(1000);total+=n;}while(n);await summarize();return {projected:total};}
 case 'work':{const sources=await db.$queryRaw<{id:string}[]>`SELECT id FROM intelligence.source WHERE enabled AND config->>'transport'='json-pages' AND coalesce(config->>'paused','false')!='true'`;const outcomes=[];for(const source of sources){try{outcomes.push(await downloadSource(source.id));}catch{outcomes.push({source:source.id,status:'failed; inspect source access and budget'});}}await queueDaily();let n;do{n=await rebuild(1000);}while(n);await summarize();return {outcomes};}
 case 'status':return {sources:await db.$queryRaw`SELECT id,kind,counties,enabled,aggregate_allowed,details_allowed,last_success,expected_hours,inventory_complete,history_from,history_through FROM intelligence.source ORDER BY id`,jobs:await db.$queryRaw`SELECT source_id,state,checkpoint,accepted,rejected,started_at,completed_at FROM intelligence.import_run ORDER BY started_at DESC LIMIT 20`,queue:await db.$queryRaw`SELECT count(*) FROM intelligence.dirty`};
 default:throw Error('Commands: migrate | source FILE | import SOURCE FILE | download SOURCE | refresh | work | status');
 }}
main().then(result=>console.log(JSON.stringify(result,(_k,v)=>typeof v==='bigint'?v.toString():v))).catch(e=>{console.error(e instanceof Error?e.message:'Research worker failed');process.exitCode=1;}).finally(()=>researchDB().$disconnect());
