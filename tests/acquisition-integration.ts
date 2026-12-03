import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prisma} from '../lib/prisma';
import {enroll,manage} from '../lib/acquisition/store';
import {deliverAcquisition} from '../lib/acquisition/delivery';
async function main(){
 if(process.env.DATABASE_URL!=='postgresql://postgres@127.0.0.1:55474/tolley_acquisition')throw new Error('Dedicated acquisition test database required');
 await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS "HousingDelivery", "HousingAcquisition", "HousingAcquisitionControl", "LeadAction" CASCADE');
 await prisma.$executeRawUnsafe(`CREATE TABLE "LeadAction" (id TEXT PRIMARY KEY,email TEXT,status TEXT DEFAULT 'new',structured JSONB)`);
 for(const sql of (await readFile('prisma/migrations/20261204010000_housing_acquisition/migration.sql','utf8')).split(';').filter(v=>v.trim()))await prisma.$executeRawUnsafe(sql);
 process.env.HOUSING_ACQUISITION_ENABLED='1';process.env.HOUSING_EMAIL_ENABLED='1';process.env.EMAIL_SERVER_HOST='test.invalid';process.env.EMAIL_SERVER_USER='test';
 let sent=0;const send=async()=>{sent++};
 async function add(id:string,email:string,updates:boolean){
 await prisma.$executeRaw`INSERT INTO "LeadAction" (id,email,structured) VALUES (${id},${email},'{"intent":"selling"}'::jsonb)`;
 await prisma.$transaction(async tx=>{await enroll(tx,{id,email},{emailUpdates:updates});await enroll(tx,{id,email},{emailUpdates:updates});});
 const rows=await prisma.$queryRaw<{token:string}[]>`SELECT token FROM "HousingAcquisition" WHERE id=${id}`;return rows[0].token;
 }
 const token=await add('one','one@example.invalid',true);
 assert.equal((await deliverAcquisition(send)).status,'paused');
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET paused=false`;
 await Promise.all([deliverAcquisition(send),deliverAcquisition(send)]);assert.equal(sent,1);
 assert.equal(await manage(token,'confirm'),true);await manage(token,'confirm');
 let counts=await prisma.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "HousingDelivery"`;assert.equal(counts[0].count,3);
 await prisma.$executeRaw`UPDATE "HousingDelivery" SET "availableAt"=now() WHERE status='pending'`;
 await deliverAcquisition(send);assert.equal(sent,1); // blocked without reply sync
 await manage(token,'stop');await manage(token,'confirm');
 counts=await prisma.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "HousingDelivery" WHERE status='pending'`;assert.equal(counts[0].count,0);
 assert.equal(await manage('bad','stop'),false);
 const second=await add('two','two@example.invalid',false);await manage(second,'confirm');
 counts=await prisma.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "HousingDelivery" WHERE "acquisitionId"='two'`;assert.equal(counts[0].count,1);
 await deliverAcquisition(async()=>{throw new Error('uncertain SMTP')});await deliverAcquisition(send);assert.equal(sent,1);
 const states=await prisma.$queryRaw<{status:string}[]>`SELECT status FROM "HousingDelivery" WHERE "acquisitionId"='two'`;assert.equal(states[0].status,'review');
 const third=await add('three','three@example.invalid',true);await deliverAcquisition(send);await manage(third,'confirm');
 await prisma.$executeRaw`UPDATE "HousingAcquisitionControl" SET "replyCheckedAt"=now()`;
 process.env.HOUSING_REPLY_SYNC_ENABLED='1';process.env.HOUSING_MAILING_ADDRESS='Test address';
 await prisma.$executeRaw`UPDATE "HousingDelivery" SET "availableAt"=now() WHERE "acquisitionId"='three' AND status='pending'`;
 await deliverAcquisition(send);assert.equal(sent,3);
 await prisma.$executeRaw`UPDATE "LeadAction" SET status='contacted' WHERE id='three'`;
 await deliverAcquisition(send);assert.equal(sent,3);
 console.log('Acquisition integration passed: migration, dedupe, parallel claims, confirmation, stop, no-consent, reply-sync gate, uncertain SMTP, contacted suppression.');
}
main().finally(()=>prisma.$disconnect());
