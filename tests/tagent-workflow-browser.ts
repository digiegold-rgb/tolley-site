import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import {encode} from 'next-auth/jwt';
import {chromium} from 'playwright';
import {buildWsToken} from '../lib/vater/workspace-token';
import {enrollmentKey,MFA_COOKIE,signMfaProof} from '../lib/auth/mfa-proof';
const base='http://localhost:3058';
assert.equal(process.env.DATABASE_URL,'postgresql://postgres@127.0.0.1:55476/tagent_nav_20261208');
assert.equal(process.env.AUTH_SECRET,'navigation-test-only');
const db=new PrismaClient();
async function main(){
 const browser=await chromium.launch({headless:true});
 try{
 for(const owner of [true,false]){
  const email=owner?'navigation-owner@example.test':'navigation-customer@example.test';
  const user=await db.user.upsert({where:{email},create:{email},update:{}});
  const sub=await db.leadSubscriber.upsert({where:{userId:user.id},create:{userId:user.id,onboarded:true,farmZips:[],farmCities:[],specialties:[]},update:{}});
  await db.crmTask.deleteMany({where:{subscriberId:sub.id}});await db.crmActivity.deleteMany({where:{subscriberId:sub.id}});
  const mfa=await db.userMfa.upsert({where:{userId:user.id},create:{userId:user.id,totpSecret:'isolated-navigation-fixture',verified:true},update:{}});
  const sid=randomUUID(),now=Math.floor(Date.now()/1000);
  const token=await encode({secret:process.env.AUTH_SECRET!,salt:'authjs.session-token',token:{sub:user.id,email,authSessionId:sid,authAt:now,sv:0,svAt:now}});
  const tab=await db.user.create({data:{name:'Isolated Studio tab'}});
  await db.vaterWorkspace.create({data:{ownerUserId:user.id,userId:tab.id,name:'Regression tab'}});
  await db.unclaimedFundScan.create({data:{userId:tab.id,subscriberId:'isolated-tab',ownerName:'Other workspace fixture',alternateNames:[],sources:[],status:'complete'}});
  const context=await browser.newContext({viewport:{width:owner?1440:390,height:900}});
  await context.addCookies([{name:'jelly_ws',value:buildWsToken(user.id,tab.id),url:base},{name:'authjs.session-token',value:token,url:base},{name:MFA_COOKIE,value:signMfaProof(user.id,sid,enrollmentKey(mfa)),url:base}]);
  const page=await context.newPage();
  page.on("pageerror",e=>console.error("Browser error:",e.message));
  await page.goto(base+'/leads/unclaimed',{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'Recent Scans',exact:true}).waitFor();
  const stats=await context.request.get(base+'/api/unclaimed/stats');assert.equal(stats.status(),200);assert.equal((await stats.json()).totalScans,0,'Studio tab scans must not appear in the T-Agent account');
  const scans=await context.request.get(base+'/api/unclaimed/scan');assert.equal(scans.status(),200);assert.deepEqual((await scans.json()).scans,[]);
  await page.getByRole('link',{name:'New Scan',exact:true}).click();await page.getByRole('heading',{name:'New Unclaimed Funds Scan',exact:true}).waitFor();
  console.log('PASS Unclaimed dashboard, statistics, scan list and New Scan with selected Studio tab:',owner?'owner':'subscriber');
  await page.goto(base+'/leads',{waitUntil:'networkidle'});
  await page.getByLabel('Person or business').fill('Navigation fixture');
  await page.getByLabel('What do you need to do?').fill('Review navigation fixture');
  await page.getByRole('button',{name:'Save person & follow-up',exact:true}).click();
  await page.getByText('Person and follow-up saved to Today.',{exact:true}).waitFor();
  await page.getByRole('link',{name:'All tasks',exact:true}).click();
  await page.getByRole('heading',{name:'All tasks',exact:true}).waitFor();
  await page.getByRole('button',{name:'Complete Review navigation fixture',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  await page.getByRole('button',{name:'Back to Pipeline',exact:true}).click();
  await page.getByRole('button',{name:'Tasks',exact:true}).click();
  await page.getByRole('heading',{name:'All tasks',exact:true}).waitFor();
  await page.goto(base+'/leads');
  await page.getByText('Record what happened',{exact:true}).click();
  await page.locator('select').selectOption('conversation');
  await page.getByLabel('Next step',{exact:true}).fill('Confirm navigation fixture');
  await page.locator('input[type="datetime-local"]').fill(new Date(Date.now()+2*86400000).toISOString().slice(0,16));
  await page.getByRole('button',{name:'Save result',exact:true}).click();
  await page.getByText('Result saved. Your next follow-up is scheduled.',{exact:true}).waitFor();
  assert.equal(await db.crmTask.count({where:{subscriberId:sub.id,title:'Confirm navigation fixture',status:'pending'}}),1);
  await page.goto(base+'/leads/pipeline?view=tasks');
  await page.getByRole('button',{name:'Complete Confirm navigation fixture',exact:true}).waitFor();
  await page.getByText('Completed tasks',{exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Complete Review navigation fixture',exact:true}).isDisabled(),true);
  if(owner){for(const path of ['/leads/guide','/leads/people','/leads/marketing','/leads/admin','/leads/tools/mls','/leads/seller-engine']){const response=await page.goto(base+path);assert.equal(response?.status(),200,path);}
   const noMfa=await browser.newContext();await noMfa.addCookies([{name:'authjs.session-token',value:token,url:base}]);const challenge=await noMfa.newPage();await challenge.goto(base+'/leads/tools/mls?county=Clay');assert.equal(new URL(challenge.url()).pathname,'/login/mfa-challenge');assert.equal(new URL(challenge.url()).searchParams.get('callbackUrl'),'/leads/tools/mls?county=Clay');await noMfa.close();
   await page.goto(base+'/hq?tab=inbound');await page.getByRole('link',{name:'T-Agent Today →',exact:true}).click();await page.getByRole('heading',{name:'Three follow-ups. A clear next step.'}).waitFor();}
  else {const response=await page.goto(base+'/leads/tools');assert.equal(response?.status(),404);}
  await context.close();console.log('PASS real database capture, Pipeline, conversation and next step:',owner?'owner desktop + HQ return':'subscriber mobile + owner denial');
 }
 const anon=await browser.newPage();await anon.goto(base+'/leads/tools/mls?county=Clay');assert.equal(new URL(anon.url()).searchParams.get('callbackUrl'),'/leads/tools/mls?county=Clay');await anon.close();
 }finally{await browser.close();await db.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
