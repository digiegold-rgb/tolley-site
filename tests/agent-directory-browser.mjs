import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {createOwnerSession,requireIsolatedServer} from './helpers/owner-session.mjs';
const base='http://localhost:3089';requireIsolatedServer(base);
const db=new PrismaClient();const browser=await chromium.launch();let owner;
try {
 await db.user.deleteMany({where:{email:'security-admin@example.invalid'}});
 const context=await browser.newContext();await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const page=await context.newPage();page.setDefaultTimeout(180000);page.setDefaultNavigationTimeout(180000);
 assert.equal((await context.request.get(base+'/api/admin/agent-directory')).status(),401);
 owner=await createOwnerSession(db,base);
 await context.addCookies(owner.cookie.split('; ').map(p=>{const i=p.indexOf('=');return {name:p.slice(0,i),value:p.slice(i+1),url:base};}));
 const response=await context.request.get(base+'/api/admin/agent-directory?q=changed');assert.equal(response.status(),200);assert.equal((await response.json()).total,1);
 for(const width of [1440,390]) {
 await page.setViewportSize({width,height:900});await page.goto(base+'/leads/admin/agents',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Agent Directory',exact:true}).waitFor();
 await page.getByRole('textbox',{name:'Search agents'}).fill('001234');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText('Ada Example',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 console.log('Directory browser passed: anonymous denied, real owner MFA, search, desktop/mobile');
}finally{await browser.close();if(owner)await owner.cleanup();await db.$disconnect();}
