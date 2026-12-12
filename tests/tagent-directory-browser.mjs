import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {createOwnerSession,requireIsolatedServer} from './helpers/owner-session.mjs';
const base='http://localhost:3091';requireIsolatedServer(base);
if(process.env.TAGENT_TEST_LOOPBACK_SMTP!=='1')throw new Error('Loopback SMTP fixture required');
const letters=[],sockets=new Set();
const smtp=createServer(socket=>{
 sockets.add(socket);socket.on('close',()=>sockets.delete(socket));
 let buffer='',data=false,mail='';socket.setEncoding('utf8');socket.write('220 localhost test\r\n');
 socket.on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\r\n'))!==-1){const line=buffer.slice(0,end);buffer=buffer.slice(end+2);if(data){if(line==='.'){letters.push(mail);data=false;socket.write('250 stored locally\r\n');}else mail+=line+'\r\n';}else if(/^EHLO/i.test(line))socket.write('250-localhost\r\n250 AUTH PLAIN\r\n');else if(/^AUTH /i.test(line))socket.write('235 accepted\r\n');else if(line==='DATA'){mail='';data=true;socket.write('354 continue\r\n');}else if(line==='QUIT')socket.end('221 goodbye\r\n');else socket.write('250 accepted\r\n');}});
});
await new Promise((ok,bad)=>smtp.once('error',bad).listen(25491,'127.0.0.1',ok));
const db=new PrismaClient(),browser=await chromium.launch();const suffix=randomUUID();const email=`agent-${suffix}@example.invalid`,memberId=`hmls:browser-${suffix}`,license='SP00012345';let owner,user;
try{
 // Each run uses the explicitly guarded disposable database. Reset fixture limits.
 await db.rateLimitBucket.deleteMany();
 await db.mlsGridControl.create({data:{id:'mls-grid',paused:false}});
 await db.mlsDirectorySync.create({data:{id:'heartland',checkedAt:new Date(),publishedAt:new Date()}});
 await db.mlsDirectoryMember.create({data:{id:memberId,payload:{id:memberId,name:'Browser Example',email,license,officeId:'test-office',brokerage:'Example Brokerage',mlsId:'TEST',status:'Active'},search:'browser example',status:'Active',brokerage:'Example Brokerage'}});
 console.log('fixture ready');
 const context=await browser.newContext();await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const page=await context.newPage();page.setDefaultTimeout(60000);
 assert.equal((await context.request.get(base+'/api/hq/tagent-roster',{timeout:180000})).status(),401);
 await page.goto(base+'/signup?callbackUrl=%2Fleads%2Faccount',{waitUntil:'domcontentloaded'});
 await page.getByRole('checkbox',{name:'I’m a Heartland MLS agent'}).check();
 await page.getByPlaceholder('Legal name',{exact:true}).fill('Browser Example');await page.getByPlaceholder('Agent email',{exact:true}).fill(email);await page.locator('fieldset select').selectOption('KS');await page.getByPlaceholder('License number',{exact:true}).fill(license);
 await page.getByPlaceholder('you@agency.com').fill(email);await page.getByPlaceholder('at least 8 characters').fill('Synthetic-password-3091');await page.getByPlaceholder('repeat password').fill('Synthetic-password-3091');
 const registered=page.waitForResponse(r=>r.url()===base+'/api/auth/register'&&r.request().method()==='POST');
 await page.getByRole('button',{name:/Create account/i}).click();assert.equal((await registered).status(),200,'Synthetic signup succeeds');await page.getByRole('heading',{name:'Your private T-Agent workspace'}).waitFor();
 console.log('signed in');
 user=await db.user.findUnique({where:{email}});assert.ok(user);assert.equal(letters.length,1);
 const raw=letters[0].replace(/=\r?\n/g,'').replace(/=3D/g,'=');const token=raw.match(/#verify=([a-f0-9]{64})/)?.[1];assert.ok(token,'Email contains the fragment-bound proof');
 console.log('mail captured');
 await page.goto(base+'/leads/account#verify='+token,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Confirm email and check license'}).waitFor();assert.equal((await db.tagentVerification.findUnique({where:{userId:user.id}})).emailConfirmed,false,'GET link does not confirm');
 await page.getByRole('button',{name:'Confirm email and check license'}).click();await page.getByText('Your application is in HQ for review. Automatic verification could not be completed.',{exact:true}).waitFor();
 console.log('email confirmed');
 const verified=await db.tagentVerification.findUnique({where:{userId:user.id}});assert.equal(verified.emailConfirmed,true);assert.equal(verified.status,'pending','Kansas remains manual');
 assert.equal((await context.request.get(base+'/api/hq/tagent-reviews',{timeout:180000})).status(),403);assert.equal((await context.request.get(base+'/api/admin/agent-directory',{timeout:180000})).status(),401);
 for(const width of [1440,390]){await page.setViewportSize({width,height:900});await page.goto(base+'/leads/account',{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'Your private T-Agent workspace'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
 console.log('private account checked');
 owner=await createOwnerSession(db,base);const ownerContext=await browser.newContext();await ownerContext.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ownerContext.addCookies(owner.cookie.split('; ').map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:base};}));const ownerPage=await ownerContext.newPage();ownerPage.setDefaultTimeout(60000);
 for(const width of [1440,390]){await ownerPage.setViewportSize({width,height:900});await ownerPage.goto(base+'/hq/tagent-reviews',{waitUntil:'domcontentloaded'});await ownerPage.getByRole('heading',{name:'Connected Heartland directory'}).waitFor();await ownerPage.getByText('Browser Example — pending',{exact:true}).waitFor();assert.equal(await ownerPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
 const contrast=await ownerPage.locator('textarea[name=notes]').evaluate(el=>{const s=getComputedStyle(el);const luminance=color=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);const rgb=[...ctx.getImageData(0,0,1,1).data].slice(0,3).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;});return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;};const a=luminance(s.color),b=luminance(s.backgroundColor);return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);});assert.ok(contrast>=4.5,'Review notes must remain readable in HQ');
 await ownerPage.screenshot({path:'/tmp/tagent-connected-review-mobile.png',fullPage:true});
 console.log('PASS: production app signup, private directory match, real loopback SMTP, unconsumed GET link, signed-in confirmation, Kansas manual fallback, non-owner denial, owner MFA, connected HQ and desktop/mobile layout');
}catch(error){console.error(error);for(const c of browser.contexts())for(const p of c.pages()){console.log('Failed page:',new URL(p.url()).pathname);console.log((await p.locator('body').innerText()).slice(0,5000));await p.screenshot({path:'/tmp/tagent-browser-failure.png',fullPage:true}).catch(()=>{});}throw error;}finally{
 await browser.close();
 user??=await db.user.findUnique({where:{email}});
 if(user){await db.tagentAudit.deleteMany({where:{userId:user.id}});await db.user.delete({where:{id:user.id}});}if(owner)await owner.cleanup();
 await db.mlsDirectoryMember.deleteMany({where:{id:memberId}});await db.mlsDirectorySync.deleteMany({where:{id:'heartland'}});await db.mlsGridControl.deleteMany({where:{id:'mls-grid'}});
 await db.$disconnect();for(const socket of sockets)socket.destroy();await new Promise(ok=>smtp.close(ok));
}
