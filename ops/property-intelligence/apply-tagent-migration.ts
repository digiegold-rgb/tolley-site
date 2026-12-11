/** Apply this release only. No historical migrations or destructive schema push. */
import {readFileSync} from 'node:fs';import {randomUUID,createHash} from 'node:crypto';import {prisma} from '../../lib/prisma';
async function main(){if(process.env.APPLY_TAGENT_MIGRATION!=='1')throw Error('Release flag required');const name='20261211190000_tagent_property_research',sql=readFileSync(new URL('../../prisma/migrations/'+name+'/migration.sql',import.meta.url),'utf8'),checksum=createHash('sha256').update(sql).digest('hex');await prisma.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('tagent-property-release'))`;
 const rows=await tx.$queryRaw<{checksum:string;finished_at:Date|null}[]>`SELECT checksum,finished_at FROM "_prisma_migrations" WHERE migration_name=${name} AND rolled_back_at IS NULL`;
 if(rows.length){if(rows.length!==1||rows[0].checksum!==checksum||!rows[0].finished_at)throw Error('Migration state requires review');return;}
 for(const s of sql.split(';').map(s=>s.trim()).filter(Boolean))await tx.$executeRawUnsafe(s);
 await tx.$executeRaw`INSERT INTO "_prisma_migrations"(id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES(${randomUUID()},${checksum},${name},now(),now(),1)`;
 },{timeout:60000});console.log('Applied or verified '+name);}
main().catch(e=>{console.error('Migration failed',e instanceof Error?e.name:'unknown');process.exitCode=1;}).finally(()=>prisma.$disconnect());
