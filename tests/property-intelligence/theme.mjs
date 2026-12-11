import {readdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {encode} from 'next-auth/jwt';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const db=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55491/bob'}),research=new PrismaClient({datasourceUrl:'postgresql://postgres@127.0.0.1:55492/intelligence'}),base='http://127.0.0.1:3094';
const browser=await chromium.launch();const contexts=[];
async function login(email,mfa=true){const user=await db.user.upsert({where:{email},create:{email,name:'Integration fixture',emailVerified:new Date()},update:{}});const sub=await db.leadSubscriber.upsert({where:{userId:user.id},create:{userId:user.id,status:'active',onboarded:true,farmZips:[],farmCities:[],specialties:[]},update:{status:'active'}});const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});contexts.push(c);await c.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const token=await encode({token:{sub:user.id,email,name:user.name,sv:0,svAt:Math.floor(Date.now()/1000),authSessionId:'property-integration'},secret:'bob-test-only',salt:'authjs.session-token'});await c.addCookies([{name:'authjs.session-token',value:token,domain:'127.0.0.1',path:'/'}]);if(mfa){const m=await db.userMfa.upsert({where:{userId:user.id},create:{userId:user.id,totpSecret:'isolated-test-only',verified:true},update:{verified:true}});const enrollment=createHash('sha256').update(m.id+':'+m.totpSecret).digest('hex'),p=Buffer.from(JSON.stringify({userId:user.id,sessionId:'property-integration',enrollment,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');await c.addCookies([{name:'tolley_mfa',value:p+'.'+createHmac('sha256','bob-test-only').update('mfa:'+p).digest('base64url'),domain:'127.0.0.1',path:'/'}]);}return {c,user,sub};}

function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
const routes=walk('app/leads').concat(walk('app/agent')).filter(f=>f.endsWith('/page.tsx')).map(f=>f.replace(/^app/,'').replace(/\/\([^/]+\)/g,'').replace(/\/page.tsx$/,'')).filter(f=>!f.includes('['));
const results=[];
try {
 const {c,user,sub}=await login('owner-research-test@example.invalid');const p=await c.newPage();
 await db.listing.upsert({where:{id:'theme-listing'},create:{id:'theme-listing',mlsId:'theme-only',status:'Off Market',address:'100 Test Avenue',photoUrls:[]},update:{}});
 await db.lead.upsert({where:{id:'theme-lead'},create:{id:'theme-lead',ownerSubscriberId:sub.id,listingId:'theme-listing',ownerName:'Theme fixture'},update:{}});
 await db.dossierJob.upsert({where:{id:'theme-dossier'},create:{id:'theme-dossier',listingId:'theme-listing',status:'completed',stepsCompleted:[],stepsFailed:[],requestedBy:user.id},update:{}});
 await db.snapRequest.upsert({where:{id:'theme-snap'},create:{id:'theme-snap',userId:user.id,photoUrl:'/icon.svg',manualAddress:'100 Test Avenue',status:'failed',errorMessage:'Test empty result'},update:{}});
 await db.unclaimedFundScan.upsert({where:{id:'theme-scan'},create:{id:'theme-scan',subscriberId:sub.id,userId:user.id,ownerName:'Theme fixture',alternateNames:[],sources:[],status:'completed'},update:{}});
 await db.unclaimedFund.upsert({where:{id:'theme-fund'},create:{id:'theme-fund',scanId:'theme-scan',source:'test',ownerName:'Theme fixture'},update:{}});
 await db.unclaimedFundClaim.upsert({where:{id:'theme-claim'},create:{id:'theme-claim',fundId:'theme-fund',subscriberId:sub.id,jurisdiction:'MO',sourceType:'test',complianceWarnings:[]},update:{}});
 await db.crmActivity.upsert({where:{id:'theme-mls'},create:{id:'theme-mls',subscriberId:sub.id,type:'mls_capture',title:'Theme fixture',metadata:{version:1,runId:'00000000-0000-4000-8000-000000000001',capture:{provider:'remine',recordId:'theme',mlsNumber:'123',observedAt:new Date().toISOString(),sourceUrl:'https://hmls.remine.com/',address:'100 Test Avenue',city:'Kansas City',state:'MO',zip:'64108',status:'Off Market',detailText:'Synthetic theme verification record. '.repeat(5),detailVerified:true},score:0,reasons:[]}},update:{}});
 routes.push('/leads/theme-lead','/leads/dossier/theme-dossier','/leads/mls/theme-mls','/leads/snap/theme-snap','/leads/unclaimed/scan/theme-scan','/leads/unclaimed/claim/theme-claim','/leads/dossier/property/test-address');

 const sessionCookies=await c.cookies();
 await Promise.all((process.env.THEME_WIDTHS?.split(',').map(Number)||[390,1440]).flatMap(width=>['light','dark'].map(async theme=>{
 const auditContext=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
 await auditContext.addCookies(sessionCookies);
 await auditContext.addCookies([{name:'tagent-theme',value:theme,domain:'127.0.0.1',path:'/'}]);
 await auditContext.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const p=await auditContext.newPage();let pageErrors=[];p.on('pageerror',e=>pageErrors.push(e.message));
 try {
 for(const route of (process.env.THEME_PATHS?.split(',')||routes)){
 try {
 pageErrors=[];
 const response=await p.goto(base+route,{waitUntil:'domcontentloaded',timeout:120000});
 // Polling tools may never become network-idle; allow hydration without waiting on their polling loop.
 await p.waitForLoadState('networkidle',{timeout:3000}).catch(()=>{});await p.waitForTimeout(300);
 if(process.env.THEME_TABLET_CSS==='1')await p.addStyleTag({content:readFileSync('components/leads/theme/theme.css','utf8').split('/* Keep all top-bar controls inside the narrower workspace at tablet widths. */')[1]});
 const data=await p.evaluate(()=>({theme:document.querySelector('.tagent-theme')?.getAttribute('data-tagent-theme'),overflow:document.documentElement.scrollWidth>innerWidth+1,switches:document.querySelectorAll('[aria-label="T-Agent appearance"]').length,overflows:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2&&getComputedStyle(e).position!=='fixed'&&!e.closest('[class*="overflow"]');}).slice(0,6).map(e=>e.tagName+'.'+e.className)}));
 results.push({route,width,errors:pageErrors,expectedTheme:theme,status:response.status(),final:new URL(p.url()).pathname,...data});console.log(JSON.stringify(results.at(-1)));
 }catch(e){results.push({route,theme,error:e.message});console.log('ERROR '+route+': '+e.message);}
 }
 }finally{await auditContext.close();}
 })));
 const failures=results.filter(r=>r.error||r.errors?.length||r.overflow||(r.status!==200&&!(r.route==='/agent/billma'&&r.status===404))||(r.status===200&&(r.theme!==r.expectedTheme||r.switches<1)));
 assert.deepEqual(failures,[], 'Route theme/layout failures');
 await p.setViewportSize({width:320,height:844});
 await p.goto(base+'/leads/tools/property-intelligence');await p.getByRole('button',{name:'Light mode',exact:true}).click();await p.reload();assert.equal(await p.locator('.tagent-theme').getAttribute('data-tagent-theme'),'light');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'320px overflow');
 await p.getByRole('button',{name:/Search or run a command/}).click();
 await p.getByRole('dialog',{name:'Command palette'}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Command palette mobile overflow');
 await p.keyboard.press('Escape');
 await p.screenshot({path:'/tmp/tagent-theme-mobile-light.png',fullPage:true});
 await p.setViewportSize({width:1440,height:1000});await p.waitForTimeout(500);await p.screenshot({path:'/tmp/tagent-theme-desktop-light.png',fullPage:true});
 await p.getByRole('button',{name:'Dark mode',exact:true}).click();await p.screenshot({path:'/tmp/tagent-theme-desktop-dark.png',fullPage:true});
 const second=await c.newPage();await second.goto(base+'/agent');
 assert.equal(await second.locator('.tagent-theme').getAttribute('data-tagent-theme'),'dark');
 await p.getByRole('button',{name:'Light mode',exact:true}).click();
 await second.waitForFunction(()=>document.querySelector('.tagent-theme')?.getAttribute('data-tagent-theme')==='light');
 await second.goto(base+'/agent/calculator');assert.equal(await second.locator('.tagent-theme').getAttribute('data-tagent-theme'),'light');
 await second.keyboard.press('Tab');
 await second.getByRole('button',{name:'Dark mode',exact:true}).focus();
 assert.equal(await second.getByRole('button',{name:'Dark mode',exact:true}).evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
 await second.keyboard.press('Enter');assert.equal(await second.locator('.tagent-theme').getAttribute('data-tagent-theme'),'dark');
 const publicContext=await browser.newContext({viewport:{width:390,height:844}});contexts.push(publicContext);
 await publicContext.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const pub=await publicContext.newPage();
 for(const mode of ['light','dark']){
 await publicContext.addCookies([{name:'tagent-theme',value:mode,domain:'127.0.0.1',path:'/'}]);
 for(const path of ['/agent','/agent/calculator','/leads/pricing']){
 const response=await pub.goto(base+path,{waitUntil:'networkidle'});assert.equal(response.status(),200,path);
 assert.equal(await pub.locator('.tagent-theme').getAttribute('data-tagent-theme'),mode,path);
 assert.equal(await pub.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,path+' public overflow');
 }
 }
 await pub.goto(base+'/bob');assert.equal(await pub.locator('.tagent-theme').count(),0,'Bob remains outside T-Agent theme');
 const skew=await login('owner-research-test@example.invalid');
 await skew.c.addInitScript(()=>{const clock=Date.now;Date.now=()=>clock()+61_000;});
 const skewPage=await skew.c.newPage();const hydrationErrors=[];skewPage.on('pageerror',e=>hydrationErrors.push(e.message));
 await skewPage.goto(base+'/leads/narrpr',{waitUntil:'domcontentloaded'});await skewPage.waitForTimeout(1500);
 assert.deepEqual(hydrationErrors,[],'Top-bar timestamp must hydrate even across a minute boundary');
 console.log('PASS route coverage, both themes and widths, 320px research, cookie reload, cross-tab sync and keyboard switching.');

}finally{writeFileSync(process.env.THEME_REPORT||'/tmp/tagent-theme-audit.json',JSON.stringify(results,null,2));await browser.close();await db.$disconnect();await research.$disconnect();}
