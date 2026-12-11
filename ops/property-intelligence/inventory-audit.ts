/** Read-only reconciliation counts. Never prints owners, addresses, or credentials. */
import {researchDB} from '../../lib/property-intelligence/db';
const db=researchDB();
async function main(){
 return {
  counties:await db.$queryRaw`SELECT county,count(*) AS properties,count(*) FILTER(WHERE aggregate_allowed) AS public_aggregate_properties,count(*) FILTER(WHERE details_allowed) AS detail_properties FROM intelligence.property WHERE address IS NOT NULL GROUP BY county ORDER BY county`,
  imports:await db.$queryRaw`SELECT source_id,state,accepted,rejected,checkpoint,completed_at FROM intelligence.import_run WHERE source_id='metro-public-records-internal' ORDER BY started_at DESC LIMIT 5`,
  pending:await db.$queryRaw`SELECT count(*) AS properties FROM intelligence.dirty`,
 };
}
main().then(result=>console.log(JSON.stringify(result,(_key,v)=>typeof v==='bigint'?v.toString():v))).catch(e=>{console.error(e instanceof Error?e.message:'Audit failed');process.exitCode=1;}).finally(()=>db.$disconnect());
