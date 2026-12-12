import assert from 'node:assert/strict';
import {writeFile, mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {prisma} from '../lib/prisma';
import {readDirectory} from '../lib/leads/agent-directory';
async function main(){
const url=new URL(process.env.DATABASE_URL!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'55449');assert.equal(url.pathname,'/tolley_directory_test');
const dir=await mkdtemp(join(tmpdir(),'directory-test-'));const file=join(dir,'fixture.json');
const row={MemberKey:'one',MemberMlsId:'MLS1',MemberFullName:'Ada Example',MemberEmail:'shared@example.test',MemberDirectPhone:'816-555-0100',MemberStateLicense:'001234',MemberStatus:'Active',OfficeKey:'office',ModificationTimestamp:'2026-12-12T00:00:00Z'};
const input={checkedAt:'2026-12-12T01:00:00Z',members:[row,{...row,MemberKey:'two',MemberFullName:'Bob Example',MemberStateLicense:null}],offices:[{OfficeKey:'office',OfficeName:'Example Brokerage'}]};
async function publish(ok=true){await writeFile(file,JSON.stringify(input));const r=spawnSync(process.execPath,['--import','tsx','ops/spark/publish-agent-directory.ts',file],{env:process.env,encoding:'utf8'});assert.equal(r.status,ok?0:1,r.stderr);}
try{
 await publish();await publish();assert.equal((await readDirectory({})).total,2);assert.equal((await readDirectory({q:'001234'})).total,1);assert.equal((await readDirectory({q:'8165550100'})).total,2);assert.equal((await readDirectory({brokerage:'Example Brokerage'})).total,2);
 input.checkedAt='2026-12-12T02:00:00Z';input.members[0].MemberEmail='changed@example.test';input.members.pop();await publish();assert.equal((await readDirectory({q:'shared@example.test'})).total,0);assert.equal((await readDirectory({q:'changed@example.test'})).total,1);
 input.checkedAt='2026-12-11T00:00:00Z';await publish(false);assert.equal((await readDirectory({})).total,1);
 assert.equal((await readDirectory({q:"%' OR true --"})).total,0);
 console.log('Directory integration passed: idempotency, shared emails, updates, removals, brokerage, phone/license search, stale snapshot rejection, SQL escaping');
}finally{await prisma.$disconnect();await rm(dir,{recursive:true,force:true});}

}
main().catch(e=>{console.error(e);process.exitCode=1});
