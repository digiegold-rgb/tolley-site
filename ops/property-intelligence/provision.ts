/** Provision only a NEW research database; never migrate the application database. */
import {PrismaClient} from '@prisma/client';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
async function main(){
 if(process.env.PROPERTY_RESEARCH_PROVISION!=='create-new-research-database')throw Error('Explicit provisioning flag required');
 const base=new URL(process.env.DATABASE_URL!);base.hostname=base.hostname.replace('-pooler.','.');
 const admin=new PrismaClient({datasourceUrl:base.toString()});
 const [existing]=await admin.$queryRaw<{exists:boolean}[]>`SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname='tolley_property_research') AS exists`;
 if(existing.exists)throw Error('Research database already exists; use its saved configuration');
 await admin.$executeRawUnsafe('CREATE DATABASE tolley_property_research');await admin.$disconnect();
 const url=new URL(base);url.pathname='/tolley_property_research';const db=new PrismaClient({datasourceUrl:url.toString()});
 const root='/home/jelly/.config/property-intelligence';await mkdir(root,{recursive:true,mode:0o700});
 // Save recovery configuration before running additive schema/role setup.
 await writeFile(join(root,'admin.env'),'PROPERTY_RESEARCH_DATABASE_URL='+url.toString()+'\n',{mode:0o600});
 const sql=await readFile(new URL('./schema.sql',import.meta.url),'utf8');await db.$transaction(async tx=>{for(const s of sql.split(';').map(s=>s.trim()).filter(Boolean))await tx.$executeRawUnsafe(s);},{timeout:120000});
 for(const [role,permissions,file] of [['tolley_intelligence_reader','SELECT','reader.env'],['tolley_intelligence_worker','SELECT, INSERT, UPDATE, DELETE','worker.env']] as const){
 const password=randomBytes(32).toString('hex');
 await db.$executeRawUnsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`);
 await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE tolley_property_research TO ${role}`);
 await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA intelligence TO ${role}`);
 await db.$executeRawUnsafe(`GRANT ${permissions} ON ALL TABLES IN SCHEMA intelligence TO ${role}`);
 await db.$executeRawUnsafe(`ALTER DEFAULT PRIVILEGES IN SCHEMA intelligence GRANT ${permissions} ON TABLES TO ${role}`);
 await db.$executeRawUnsafe(`ALTER ROLE ${role} SET statement_timeout='120s'`);
 const credential=new URL(url);credential.username=role;credential.password=password;credential.searchParams.set('connection_limit',role.endsWith('reader')?'3':'5');
 await writeFile(join(root,file),'PROPERTY_RESEARCH_DATABASE_URL='+credential.toString()+'\nPROPERTY_INTELLIGENCE_ENABLED=1\nPROPERTY_RESEARCH_ARCHIVE=/home/jelly/property-intelligence/archive\n',{mode:0o600});
 }
 await db.$disconnect();console.log('Created dedicated research database, schema, reader role and worker role. Credentials saved privately.');
}
main().catch(()=>{console.error('Provisioning did not complete. Inspect database/role state before retrying; no credentials are printed.');process.exitCode=1;});
