import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {createOwnerSession,requireIsolatedServer} from './helpers/owner-session.mjs';
const base='http://localhost:3083';requireIsolatedServer(base);
const db=new PrismaClient();const browser=await chromium.launch({headless:true});let owner;
try{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 for(const method of ['post','patch'])assert.equal((await context.request[method](base+'/api/cron/housing-coordinator',{data:{sources:[]}})).status(),401);
 assert.equal((await context.request.post(base+'/api/hq/housing-acquisition',{data:{action:'coordinator-pause',paused:true}})).status(),401);
 owner=await createOwnerSession(db,base);
 await context.addCookies(owner.cookie.split('; ').map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:base};}));
 await page.goto(base+'/hq/housing-acquisition',{waitUntil:'networkidle'});
 await page.getByRole('heading',{name:'Hourly agent coordinator',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your in-person and connection checklist'}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'Pause hourly coordinator',exact:true}).click();
 await page.getByRole('button',{name:'Enable hourly coordinator',exact:true}).waitFor();
 const paused=await db.$queryRaw`SELECT "coordinatorPaused" FROM "HousingAcquisitionControl" WHERE id='owner'`;assert.equal(paused[0].coordinatorPaused,true);
 const originDenied=await context.request.post(base+'/api/hq/housing-acquisition',{headers:{origin:'https://other.invalid'},data:{action:'coordinator-pause',paused:false}});assert.equal(originDenied.status(),403);
 await page.screenshot({path:'/tmp/kc-coordinator-mobile.png',fullPage:true});
 console.log('Browser passed: owner credentials/MFA, private access, cron auth, mobile layout, coordinator pause and cross-origin rejection.');
}finally{await browser.close();if(owner)await owner.cleanup();await db.$disconnect();}
