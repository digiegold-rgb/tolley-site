import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {createOwnerSession,requireIsolatedServer} from './helpers/owner-session.mjs';
const base='http://localhost:3089';requireIsolatedServer(base);
const db=new PrismaClient(),browser=await chromium.launch();let owner;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await db.user.deleteMany({where:{email:'security-admin@example.invalid'}});
 owner=await createOwnerSession(db,base);
 const user=await db.user.findUniqueOrThrow({where:{email:'security-admin@example.invalid'}});
 await db.leadSubscriber.create({data:{userId:user.id,status:'active',farmZips:[],farmCities:[],specialties:[]}});
 for(const id of ['owner','tagent-native'])await db.$executeRaw`INSERT INTO "PropertyResearchControl" (id,enabled) VALUES (${id},true) ON CONFLICT(id) DO UPDATE SET enabled=true`;
 const context=await browser.newContext({viewport:{width:390,height:900}});context.setDefaultTimeout(120000);
 await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await context.addCookies(owner.cookie.split('; ').map(p=>{const i=p.indexOf('=');return {name:p.slice(0,i),value:p.slice(i+1),url:base};}));
 const requests=[];
 await context.route('**/api/admin/agent-directory?*',async r=>{
  const u=new URL(r.request().url()),q=u.searchParams.get('q')||'';requests.push(q);
  if(q==='old')await sleep(700);
  if(q==='fail'){await r.fulfill({status:503,json:{error:'fixture'}}).catch(()=>{});return;}
  const names=q==='none'?[]:q?[q==='new'?'Latest Agent':q]:['Alice Alpha','Bob Beta'];
  await r.fulfill({json:{members:names.map((name,i)=>({id:String(i),name,email:'fixture@example.test',phone:'',officePhone:'',license:'',officeId:'',brokerage:'Fixture Office',mlsId:String(i),status:'Active',modified:''})),total:names.length,offices:['Fixture Office'],page:1,sync:null}}).catch(()=>{});
 });
 const page=await context.newPage();page.on('pageerror',e=>console.log('Page error:',e.message));await page.goto(base+'/leads/admin/agents',{waitUntil:'domcontentloaded',timeout:180000});
 const input=page.getByRole('textbox',{name:'Search agents'});
 await page.getByText('Alice Alpha',{exact:true}).waitFor();requests.length=0;
 await input.pressSequentially('Alice',{delay:20});await page.getByText('Alice',{exact:true}).waitFor();assert.deepEqual(requests,['Alice']);
 await input.fill('old');await sleep(250);await input.fill('new');await page.getByText('Latest Agent',{exact:true}).waitFor();await sleep(800);assert.equal(await page.getByText('old',{exact:true}).count(),0);
 await input.fill('none');await page.getByText('No matching agents.',{exact:true}).waitFor();
 await input.fill('fail');await page.getByText('Search unavailable. Check your sign-in and try again.',{exact:true}).waitFor();
 await input.fill('');await page.getByText('Bob Beta',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('Agent live search passed');
 const queries=[];
 await context.route(/\/api\/leads\/property-intelligence(?:\/records)?(?:\?|$)/,async r=>{
  const u=new URL(r.request().url()),a=u.searchParams.get('action'),records=u.pathname.endsWith('/records');
  let data={};
  if(a==='workspace')data={job:null,links:[],watches:[],events:[],leads:[],availability:{fresh:true,checkedAt:null}};
  else if(a==='summary')data={counties:[{county:'29095',disposition:'research',count:800000}],sources:[],sync:[],feeds:[],evidence:[],queue:[],history:[],jobs:[]};
  else if(a==='map')data={cells:[]};
  else if(a==='saved')data={items:[]};
  else if(a==='search'||records){const c=records?{q:u.searchParams.get('q')||''}:JSON.parse(u.searchParams.get('criteria'));queries.push(c);
   if(c.q==='old')await sleep(700);
   data={items:[{id:'29095:fixture',county:'29095',address:c.q?c.q+' Test Avenue':'All Inventory Avenue',disposition:'research',ownerType:'individual',ownership_type:'individual',city:'Fixture',permitCount:0,taxPriority:0,financing:'unknown',missing:[]}],nextCursor:null,notice:'Fixture'};
  }
  await r.fulfill({json:data}).catch(()=>{});
 });
 await page.goto(base+'/leads/tools/property-intelligence',{waitUntil:'domcontentloaded',timeout:180000});
 await page.getByRole('button',{name:/All Inventory Avenue/}).waitFor();assert.equal(queries.at(-1).mode,'inventory');
 const address=page.getByRole('textbox',{name:'Property address',exact:true});queries.length=0;
 await address.pressSequentially('123 Main',{delay:20});await page.getByRole('button',{name:/123 Main Test Avenue/}).waitFor();assert.equal(queries.length,1);
 await address.fill('old');await sleep(250);await address.fill('new');await page.getByRole('button',{name:/new Test Avenue/}).waitFor();await sleep(800);assert.equal(await page.getByRole('button',{name:/old Test Avenue/}).count(),0);
 await address.fill('');await page.getByRole('button',{name:/All Inventory Avenue/}).waitFor();
 console.log('Property Explore live search passed');
 await page.goto(base+'/leads/tools/property-intelligence?view=saved',{waitUntil:'domcontentloaded',timeout:180000});
 await page.getByText('All Inventory Avenue',{exact:true}).waitFor();
 await page.getByRole('textbox',{name:'Search address',exact:true}).fill('456 Oak');await page.getByText('456 Oak Test Avenue',{exact:true}).waitFor();
 console.log('PASS live search: 180ms coalescing, no-submit agent/property filtering, latest response wins, clearing, no results, errors, mobile, full-inventory default, saved-record search');
}finally{await browser.close();if(owner)await owner.cleanup();await db.$disconnect();}
