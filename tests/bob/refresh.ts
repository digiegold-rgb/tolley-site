import assert from 'node:assert/strict';
import {prisma} from '../../lib/prisma';
import {refreshResearch} from '../../lib/bob/store';
async function main(){
if(!process.env.DATABASE_URL?.includes('127.0.0.1:55491/bob'))throw Error('Use isolated Bob database');
const original=globalThis.fetch;
const before=await prisma.$queryRaw<{payload:unknown}[]>`SELECT payload FROM "BobResearchSnapshot" WHERE id='permits'`;
try{
 globalThis.fetch=async()=>{throw Error('source offline')};
 await assert.rejects(refreshResearch());
 const after=await prisma.$queryRaw<{payload:unknown}[]>`SELECT payload FROM "BobResearchSnapshot" WHERE id='permits'`;
 assert.deepEqual(after,before);
 globalThis.fetch=async()=>Response.json({unexpected:'source schema changed'});
 await assert.rejects(refreshResearch());
 assert.deepEqual(await prisma.$queryRaw`SELECT payload FROM "BobResearchSnapshot" WHERE id='permits'`,before);
 console.log('PASS: source outage and malformed upstream data preserve last successful snapshot.');
}finally{globalThis.fetch=original;await prisma.$disconnect();}

}
main().catch(e=>{console.error(e);process.exitCode=1});
