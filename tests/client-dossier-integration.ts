import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {prisma} from '../lib/prisma';
import {applyDossier,dossierHistory,listDossiers,DossierError} from '../lib/client-dossiers/store';
import {example} from './client-dossier-fixture';
async function main(){
 if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55474/acquisition_browser')throw Error('Dedicated dossier test database required');
 const tables=await prisma.$queryRaw<{name:string|null}[]>`SELECT to_regclass('public."HousingClientDossier"')::text AS name`;
 if(!tables[0].name)for(const sql of (await readFile('prisma/migrations/20261204030000_client_dossiers/migration.sql','utf8')).split(';').filter(x=>x.trim()))await prisma.$executeRawUnsafe(sql);
 const owner=await prisma.user.create({data:{email:`dossier-${randomUUID()}@example.invalid`}}),other=await prisma.user.create({data:{email:`dossier-${randomUUID()}@example.invalid`}});
 try{
  const request={action:'save',requestId:randomUUID(),id:null,expectedVersion:0,input:example};
  const [one,two]=await Promise.all([applyDossier(owner.id,request),applyDossier(owner.id,request)]);assert.equal(one.id,two.id);assert.ok(one.replayed||two.replayed);
  const history=await dossierHistory(owner.id,one.id);assert.equal(history.versions.length,1);
  assert.equal((await listDossiers(other.id)).length,0);
  await assert.rejects(()=>dossierHistory(other.id,one.id),e=>e instanceof DossierError&&e.status===404);
  await assert.rejects(()=>applyDossier(other.id,{...request,id:one.id,expectedVersion:1}),e=>e instanceof DossierError&&e.status===404);
  await assert.rejects(()=>applyDossier(owner.id,{...request,input:{...example,ownerAsk:410000}}),e=>e instanceof DossierError&&e.status===409);
  const approval={action:'event',requestId:randomUUID(),id:one.id,expectedVersion:1,kind:'approved',note:'Reviewed fictional invitation'};
  await applyDossier(owner.id,approval);await applyDossier(owner.id,approval);
  assert.equal((await listDossiers(owner.id))[0].approvedVersion,1);assert.equal((await dossierHistory(owner.id,one.id)).events.length,1);
  const revision={...request,requestId:randomUUID(),id:one.id,expectedVersion:1,input:{...example,draft:'Revised fictional invitation for review.'}};
  await applyDossier(owner.id,revision);
  assert.equal((await listDossiers(owner.id))[0].approvedVersion,null);
  await assert.rejects(()=>applyDossier(owner.id,{...approval,requestId:randomUUID()}),e=>e instanceof DossierError&&e.status===409);
  const saved=await dossierHistory(owner.id,one.id);assert.equal(saved.versions.length,2);assert.deepEqual(saved.versions[1],history.versions[0]);
  const races=await Promise.allSettled([1,2].map(n=>applyDossier(owner.id,{...revision,requestId:randomUUID(),expectedVersion:2,input:{...example,notes:`Concurrent ${n}`}})));
  assert.equal(races.filter(r=>r.status==='fulfilled').length,1);
  await applyDossier(owner.id,{...approval,requestId:randomUUID(),expectedVersion:3,kind:'withdrawn'});
  await assert.rejects(()=>applyDossier(owner.id,{...revision,requestId:randomUUID(),expectedVersion:3}),e=>e instanceof DossierError&&e.status===409);
  assert.equal((await listDossiers(owner.id))[0].status,'withdrawn');
  const old=await applyDossier(owner.id,{...request,requestId:randomUUID(),input:{...example,valueDate:'2025-01-01'}});
  await assert.rejects(()=>applyDossier(owner.id,{...approval,requestId:randomUUID(),id:old.id}),e=>e instanceof DossierError&&e.status===409);
  console.log('Dossier integration passed: additive migration, retry/concurrency safety, owner isolation, immutable history, approval reset, stale edits, withdrawal.');
 }finally{await prisma.user.deleteMany({where:{id:{in:[owner.id,other.id]}}});}
}
main().finally(()=>prisma.$disconnect());
