// Isolated app DB on 55491; dev app on 3094 with ADMIN_ALLOWLIST_EMAILS=owner-research-test@example.invalid.
import {chromium} from 'playwright';
import {PrismaClient} from '@prisma/client';
import {encode} from 'next-auth/jwt';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
const base='http://127.0.0.1:3094',db=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55491/bob'}),browser=await chromium.launch();
const research=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55492/intelligence'});
try{
 await research.$executeRaw`INSERT INTO intelligence.replica_listing(id,county,address,status,property_id,candidates,fingerprint,first_seen,last_seen) SELECT 'pagination-fixture-'||lpad(i::text,3,'0'),'29095','Review pagination fixture '||i,'Active',NULL,'{}'::text[],repeat('e',64),now(),now() FROM generate_series(1,60) i ON CONFLICT(id) DO NOTHING`;
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(90000);
 assert.equal((await context.request.get(base+'/api/hq/property-intelligence')).status(),401);
 for(const [email,allowed] of [['research-other@example.invalid',false],['owner-research-test@example.invalid',true]]){
  const user=await db.user.upsert({where:{email},create:{email,name:'Research test',emailVerified:new Date()},update:{}});
  const token=await encode({token:{sub:user.id,email,name:user.name,sv:0,svAt:Math.floor(Date.now()/1000),authSessionId:'research-test'},secret:'bob-test-only',salt:'authjs.session-token'});
  await context.addCookies([{name:'authjs.session-token',value:token,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Lax'}]);
  if(allowed){
   assert.equal((await context.request.get(base+'/api/hq/property-intelligence')).status(),401);
   const mfa=await db.userMfa.upsert({where:{userId:user.id},create:{userId:user.id,totpSecret:'isolated-test-only',verified:true},update:{verified:true}});
   const enrollment=createHash('sha256').update(mfa.id+':'+mfa.totpSecret).digest('hex');const payload=Buffer.from(JSON.stringify({userId:user.id,sessionId:'research-test',enrollment,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');const value=payload+'.'+createHmac('sha256','bob-test-only').update('mfa:'+payload).digest('base64url');
   await context.addCookies([{name:'tolley_mfa',value,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Lax'}]);
  }
  const response=await context.request.get(base+'/api/hq/property-intelligence');assert.equal(response.status(),allowed?200:401);
 }
 console.log('Auth gates passed');await page.goto(base+'/hq/property-intelligence',{waitUntil:'domcontentloaded',timeout:60000});console.log('HQ loaded');await page.screenshot({path:'/tmp/bob-owner-debug.png'});await page.getByRole('heading',{name:'See the whole market.'}).waitFor();console.log('HQ heading found');
 await page.getByLabel('Search address').fill('2 Test St');await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.getByRole('button',{name:/2 Test St/}).first().click();await page.getByLabel('Research notes').fill('Verified isolated browser save');console.log('Detail selected');await page.getByRole('button',{name:'Save research',exact:true}).click();await page.getByText('Saved to your research list.').waitFor();
 assert.equal((await context.request.post(base+'/api/hq/property-intelligence',{headers:{origin:'https://example.invalid'},data:{propertyId:'29095:2',note:'bad',list:'bad'}})).status(),403);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:'/tmp/bob-owner-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:'/tmp/bob-owner-desktop.png'});
 await page.getByRole('button',{name:'Load unresolved matches'}).click();const review=page.locator('section').filter({has:page.getByRole('heading',{name:'Match review',exact:true})});await page.getByRole('button',{name:'Next 50 unresolved matches →'}).waitFor();assert.equal(await review.locator('details').count(),50);const first=await review.locator('summary').first().innerText();await page.getByRole('button',{name:'Next 50 unresolved matches →'}).click();await page.waitForFunction(first=>Array.from(document.querySelectorAll('section')).find(s=>s.querySelector('h2')?.textContent==='Match review')?.querySelector('summary')?.textContent!==first,first);assert.notEqual(await review.locator('summary').first().innerText(),first);console.log('PASS review cursor advances beyond the first page');
 await page.goto(base+'/bob',{waitUntil:'networkidle'});assert.equal(await page.locator('#bob-intelligence').count(),0);
 await page.goto(base+'/bob2',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Compare your shortlist.'}).waitFor();await page.getByRole('button',{name:'Explore off-market research'}).click();await page.locator('.bob-intel-property h3').first().waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('PASS owner/nonowner/anonymous boundaries, same-origin writes, saved notes, mobile/desktop layout, Bob unchanged, Bob2 comparison.');
}finally{await research.$executeRaw`DELETE FROM intelligence.replica_listing WHERE id LIKE 'pagination-fixture-%'`;await research.$disconnect();await browser.close();await db.$disconnect();}
