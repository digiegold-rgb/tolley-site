/** Apply only this release's additive SQL and record matching checksums. */
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {prisma} from '../../lib/prisma';
const names=['20261208030000_lead_intelligence','20261208040000_seller_delivery','20261208050000_intelligence_controls'];
async function main(){
 if(process.env.APPLY_SELLER_MIGRATIONS!=='1')throw Error('Explicit release migration flag required');
 for(const name of names){
 const sql=readFileSync(new URL('../../prisma/migrations/'+name+'/migration.sql',import.meta.url),'utf8');
 const checksum=createHash('sha256').update(sql).digest('hex');
 await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('seller-acquisition-release'))`;
 const prior=await tx.$queryRaw<{checksum:string;finished_at:Date|null}[]>`SELECT checksum,finished_at FROM "_prisma_migrations" WHERE migration_name=${name} AND rolled_back_at IS NULL`;
 if(prior.length){if(prior.length!==1||prior[0].checksum!==checksum||!prior[0].finished_at)throw Error('Migration state requires review: '+name);return;}
 for(const statement of sql.split(';').map(v=>v.trim()).filter(Boolean))await tx.$executeRawUnsafe(statement);
 await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},now(),now(),1)`;
 },{timeout:30000});console.log('Applied or verified '+name);
 }
}
main().catch(e=>{console.error('Release migration failed:',e instanceof Error?e.name:'Unknown');process.exitCode=1;}).finally(()=>prisma.$disconnect());
