import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {encode} from 'next-auth/jwt';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const db=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55491/bob'}),research=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55492/intelligence'}),base='http://127.0.0.1:3094';
const browser=await chromium.launch();const contexts=[];
async function login(email,mfa=true){const user=await db.user.upsert({where:{email},create:{email,name:'Integration fixture',emailVerified:new Date()},update:{}});const sub=await db.leadSubscriber.upsert({where:{userId:user.id},create:{userId:user.id,status:'active',onboarded:true,farmZips:[],farmCities:[],specialties:[]},update:{status:'active'}});const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});contexts.push(c);await c.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const token=await encode({token:{sub:user.id,email,name:user.name,sv:0,svAt:Math.floor(Date.now()/1000),authSessionId:'property-integration'},secret:'bob-test-only',salt:'authjs.session-token'});await c.addCookies([{name:'authjs.session-token',value:token,domain:'127.0.0.1',path:'/'}]);if(mfa){const m=await db.userMfa.upsert({where:{userId:user.id},create:{userId:user.id,totpSecret:'isolated-test-only',verified:true},update:{verified:true}});const enrollment=createHash('sha256').update(m.id+':'+m.totpSecret).digest('hex'),p=Buffer.from(JSON.stringify({userId:user.id,sessionId:'property-integration',enrollment,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');await c.addCookies([{name:'tolley_mfa',value:p+'.'+createHmac('sha256','bob-test-only').update('mfa:'+p).digest('base64url'),domain:'127.0.0.1',path:'/'}]);}return {c,user,sub};}
try{
 const anon=await browser.newContext();contexts.push(anon);
 const owner=await login('owner-research-test@example.invalid'),other=await login('native-nonowner@example.invalid'),nomfa=await login('owner-research-test@example.invalid',false);
 await db.$executeRaw`UPDATE "PropertyResearchControl" SET enabled=true WHERE id IN('owner','tagent-native')`;
 await db.$executeRaw`DELETE FROM "InvestorPortfolio" WHERE "subscriberId"=${owner.sub.id}`;
 const paths=['/api/leads/portfolio','/api/leads/inquiries','/api/leads/property-intelligence/records?action=summary'];
 for(const path of paths){assert.equal((await anon.request.get(base+path)).status(),401);assert.equal((await other.c.request.get(base+path)).status(),401);assert.equal((await nomfa.c.request.get(base+path)).status(),401);}
 const sample={id:'native-test',address:'100 Test Avenue',strategy:'rental',purchase:120000,closing:5000,renovationBudget:15000,renovationActual:10000,holding:1000,borrowed:80000,principalRepaid:1000,debt:79000,value:180000,salePrice:null,sellingCosts:null,rent:1500,operating:300,monthlyDebt:500,realizedProfit:null,location:{lat:39.05,lng:-94.55,method:'manual'}};
 const payload={revision:0,portfolio:{version:1,properties:[sample]}};
 const write=(v,origin=base)=>owner.c.request.put(base+'/api/leads/portfolio',{headers:{origin},data:v});
 assert.equal((await write(payload,'https://bad.invalid')).status(),403);
 assert.equal((await write(payload)).status(),200);assert.equal((await write(payload)).status(),409);
 const saved=await owner.c.request.get(base+'/api/leads/portfolio').then(r=>r.json());assert.equal(saved.revision,1);assert.equal(saved.portfolio.properties[0].purchase,120000);
 const second=await login('owner-research-test@example.invalid');assert.equal((await second.c.request.get(base+'/api/leads/portfolio').then(r=>r.json())).revision,1);
 assert.equal((await write({revision:1,portfolio:{version:1,properties:[{...sample,purchase:-1}]}})).status(),400);
 await db.$executeRaw`UPDATE "PropertyResearchControl" SET enabled=false WHERE id='tagent-native'`;assert.equal((await owner.c.request.get(base+'/api/leads/portfolio')).status(),503);await db.$executeRaw`UPDATE "PropertyResearchControl" SET enabled=true WHERE id='tagent-native'`;
 const p=await owner.c.newPage(),escapes=[],errors=[];p.on('request',r=>{if(/\/(api\/)?hq(?:[/?]|$)/.test(new URL(r.url()).pathname))escapes.push(r.url());});p.on('pageerror',e=>errors.push(e.message));
 for(const view of ['explore','saved','portfolio','market','sources','reviews']){
 const r=await p.goto(base+'/leads/tools/property-intelligence?view='+view,{waitUntil:'networkidle',timeout:120000});assert.equal(r.status(),200,view);assert.ok(p.url().includes('/leads/'));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,view+' mobile overflow');
 if(view==='portfolio'){await p.getByRole('button',{name:'100 Test Avenue',exact:false}).waitFor();assert.ok((await p.locator('body').innerText()).includes('Saved'));}
 if(view==='reviews'){await p.getByRole('button',{name:'Load unresolved matches'}).click();await p.waitForTimeout(500);}
 if(view==='sources')await p.screenshot({path:'/tmp/tagent-native-sources.png',fullPage:true});
 }
 for(const path of ['/leads/inquiries','/leads/client-dossiers','/leads/seller-engine/outcomes','/leads/tools/property-intelligence/systems']){
 const r=await p.goto(base+path,{waitUntil:'networkidle',timeout:120000});assert.equal(r.status(),200,path);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,path+' overflow');
 }
 await p.setViewportSize({width:1440,height:1000});await p.goto(base+'/leads/tools/property-intelligence?view=portfolio',{waitUntil:'networkidle'});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await p.getByRole('button',{name:'100 Test Avenue',exact:false}).waitFor();
 await p.getByLabel('Import Bob or T-Agent JSON backup').setInputFiles({name:'portfolio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,properties:[{...sample,id:'duplicate'},{...sample,id:'new-import',address:'200 Test Avenue'}]}))});
 await p.getByText('1 properties to add · 1 duplicates skipped.',{exact:false}).waitFor();await p.getByRole('button',{name:'Add imported properties',exact:true}).click();await p.getByRole('button',{name:'Save portfolio',exact:true}).click();await p.getByText('Saved to your T-Agent account',{exact:false}).waitFor();
 assert.equal((await second.c.request.get(base+'/api/leads/portfolio').then(r=>r.json())).portfolio.properties.length,2);
 const record='/api/leads/property-intelligence/records';
 assert.equal((await owner.c.request.post(base+record,{headers:{origin:base},data:{propertyId:'29095:2',list:'Native fixture',note:'Documentary test note'}})).status(),200);
 const notes=await owner.c.request.get(base+record+'?action=saved').then(r=>r.json());assert.ok(notes.items.some(n=>n.propertyId==='29095:2'&&n.note==='Documentary test note'));
 assert.equal((await owner.c.request.post(base+record,{headers:{origin:base},data:{action:'review',listingId:'missing-listing',fingerprint:'f'.repeat(64),propertyId:null,decision:'reject',evidence:'Identifiers changed fixture'}})).status(),409);
 assert.deepEqual(escapes,[]);assert.deepEqual(errors,[]);
 const market=await owner.c.request.get(base+'/api/leads/property-intelligence?action=market');assert.equal(market.status(),200,await market.text());
 console.log('PASS native pages, no HQ navigation/API calls, auth/MFA/owner gates, source screens, portfolio persistence, conflict protection, invalid inputs, mobile and desktop layouts');
}finally{await browser.close();await db.$disconnect();await research.$disconnect();}
