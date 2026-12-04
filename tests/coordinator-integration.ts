import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prisma} from '../lib/prisma';
import {runCoordinator} from '../lib/acquisition/coordinator';
import {enroll} from '../lib/acquisition/store';
async function main(){
 if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55474/acquisition_browser')throw new Error('Dedicated full-schema acquisition test database required');
 const columns=await prisma.$queryRaw<{column_name:string}[]>`SELECT column_name FROM information_schema.columns WHERE table_name='HousingAcquisitionControl' AND column_name='coordinatorPaused'`;
 if(!columns.length)for(const sql of (await readFile('prisma/migrations/20261204020000_housing_coordinator/migration.sql','utf8')).split(';').filter(v=>v.trim()))await prisma.$executeRawUnsafe(sql);
 const prefix='coordinator-test-',email='coordinator-owner@example.invalid';
 process.env.ADMIN_ALLOWLIST_EMAILS=email;
 const user=await prisma.user.upsert({where:{email},create:{email},update:{}});
 const sub=await prisma.leadSubscriber.upsert({where:{userId:user.id},create:{userId:user.id,farmZips:[],farmCities:[],specialties:[]},update:{}});
 await prisma.crmActivity.deleteMany({where:{subscriberId:sub.id}});await prisma.crmTask.deleteMany({where:{subscriberId:sub.id}});await prisma.client.deleteMany({where:{subscriberId:sub.id}});
 await prisma.leadAction.deleteMany({where:{id:{startsWith:prefix}}});
 await prisma.$executeRaw`DELETE FROM "HousingCoordinatorRun"`;
 await prisma.$executeRaw`INSERT INTO "HousingAcquisitionControl" (id,"coordinatorPaused","coordinatorSubscriberId","replyCheckedAt") VALUES ('owner',true,${sub.id},now()) ON CONFLICT (id) DO UPDATE SET "coordinatorPaused"=true,"coordinatorSubscriberId"=${sub.id},"replyCheckedAt"=now()`;
 const now=new Date();
 assert.equal((await runCoordinator({sources:[]},now)).status,'paused');
 async function add(id:string,email:string){
  await prisma.leadAction.create({data:{id:prefix+id,receiptToken:prefix+id,subsite:'housing',action:'ask_about_my_home',name:'Fictional Test',email,structured:{intent:'buying'}}});
  await prisma.$transaction(tx=>enroll(tx,{id:prefix+id,email},{city:'Kansas City',state:'MO',budgetMax:300000,minBeds:2}));
 }
 await add('one','one@example.invalid');await add('stopped','stopped@example.invalid');await add('same-mailbox','STOPPED@example.invalid');await add('contacted','contacted@example.invalid');
 await prisma.$executeRaw`UPDATE "HousingAcquisition" SET "stoppedAt"=now() WHERE id=${prefix+'stopped'}`;
 await prisma.leadAction.update({where:{id:prefix+'contacted'},data:{status:'contacted'}});
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "coordinatorPaused"=false`;
 await prisma.$executeRaw`INSERT INTO "PublicPropertyFeed" (id,"checkedAt",available,"recordCount") VALUES ('heartland',now(),true,0) ON CONFLICT(id) DO UPDATE SET "checkedAt"=now(),available=true`;
 let matched=0;const match=async()=>{matched++;return {properties:[],checkedAt:now.toISOString(),notice:'test',moreMatches:false,nextStep:null};};
 const parallel=await Promise.all([runCoordinator({sources:[]},now,{match}),runCoordinator({sources:[]},now,{match})]);
 assert.equal(parallel.filter(v=>v.status==='completed').length,1);assert.equal(parallel.filter(v=>v.status==='already_claimed').length,1);
 assert.equal(await prisma.crmTask.count({where:{subscriberId:sub.id}}),1);assert.equal(await prisma.client.count({where:{subscriberId:sub.id}}),1);assert.equal(matched,1);
 await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET status='failed'`;
 assert.equal((await runCoordinator({sources:[]},now,{match})).status,'completed');
 assert.equal(await prisma.crmTask.count({where:{subscriberId:sub.id}}),1);
 await add('second','second@example.invalid');
 await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET status='failed'`;
 process.env.ADMIN_ALLOWLIST_EMAILS='different@example.invalid';
 const denied=await runCoordinator({sources:[]},now,{match});
 assert.equal(denied.status,'completed');assert.ok(denied.report?.issues.some(i=>i.id==='workspace'));
 assert.equal(await prisma.crmTask.count({where:{subscriberId:sub.id}}),1);
 process.env.ADMIN_ALLOWLIST_EMAILS=email;
 await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET status='failed'`;
 const failedSource=await runCoordinator({sources:[]},now,{match:async()=>{throw Error('test source failure');}});
 assert.equal(failedSource.status,'completed');assert.ok(failedSource.report?.opportunities.some(o=>o.error));
 assert.equal(await prisma.crmTask.count({where:{subscriberId:sub.id}}),2);
 console.log('Coordinator integration passed: migration, pause, parallel claims, task/client dedupe, same-mailbox stop, contacted exclusion, retry, owner isolation, and listing failure.');
}
main().finally(()=>prisma.$disconnect());
