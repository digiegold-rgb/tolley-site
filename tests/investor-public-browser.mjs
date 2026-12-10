import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {requireIsolatedServer} from './helpers/owner-session.mjs';
import {makeBrief} from '../lib/leads/intelligence-policy.ts';
import {investorMandate} from '../lib/leads/investor-mandate.ts';
const base='http://localhost:3087';requireIsolatedServer(base);
const report=JSON.parse(readFileSync(process.argv[2],'utf8')),db=new PrismaClient(),browser=await chromium.launch();let user;
try{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 user=await db.user.create({data:{email:randomUUID()+'@example.invalid'}});
 const sub=await db.leadSubscriber.create({data:{userId:user.id,status:'active',farmZips:[],farmCities:[],specialties:[]}});
 const lead=await db.lead.create({data:{ownerSubscriberId:sub.id,ownerName:'SECRET_PRIVATE_NAME',ownerEmail:'SECRET_CONTACT@example.invalid',source:'manual'}});
 const brief=makeBrief({name:'SECRET_PRIVATE_NAME',role:'buyer',source:'broker_referral',sourceRef:randomUUID(),inquiryAt:new Date().toISOString(),comments:'I want single-family homes for long-term rental investment in Kansas City. SECRET_CORRESPONDENCE',permissionEvidence:'Synthetic fixture',email:'fixture@example.invalid'},{identity:'conflict',facts:[],unknowns:['SECRET_INTERNAL_QUESTION']});
 const activity=await db.crmActivity.create({data:{subscriberId:sub.id,leadId:lead.id,type:'intelligence_brief',title:'Fixture',metadata:{brief}}});
 report.leadId=lead.id;report.briefId=activity.id;report.mandate=investorMandate(brief);report.criteriaHash=report.mandate.criteriaHash;
 await db.crmActivity.create({data:{id:'investor-research:'+sub.id+':'+lead.id,subscriberId:sub.id,leadId:lead.id,type:'investor_research',title:'Fixture',metadata:report}});
 await db.crmActivity.create({data:{id:'investor-share:billma',subscriberId:sub.id,leadId:lead.id,type:'investor_share',title:'Fixture',metadata:{enabled:true,publishedAt:new Date().toISOString()}}});
 await db.publicPropertyFeed.upsert({where:{id:'heartland'},create:{id:'heartland',checkedAt:new Date(),available:true},update:{checkedAt:new Date(),available:true}});
 for(const c of report.candidates){const payload={mlsId:c.mlsId,status:'Active',address:c.address,city:c.city,state:c.state,zip:c.zip,price:c.price,beds:c.beds,baths:c.baths,sqft:c.sqft,propertyType:'Residential',propertySubType:'Single Family Residence',listingOffice:'Fixture office',listingAgent:'Fixture agent',attributionContact:'fixture@example.invalid',sourceModifiedAt:c.modifiedAt};await db.publicProperty.upsert({where:{mlsId:c.mlsId},create:{mlsId:c.mlsId,addressSearch:c.address,citySearch:c.city,state:c.state,zip:c.zip,status:'Active',price:c.price,sourceModifiedAt:new Date(c.modifiedAt),payload},update:{payload}});}
 const response=await page.goto(base+'/agent/billma',{waitUntil:'networkidle'});assert.equal(response.status(),200);assert.match(response.headers()['x-robots-tag'],/noindex/);const html=await response.text();for(const privateValue of ['SECRET_',lead.id,sub.id,activity.id,report.criteriaHash])assert.ok(!html.includes(privateValue),'No private data: '+privateValue);
 await page.getByRole('heading',{name:'Your Kansas City rental study.'}).waitFor();await page.screenshot({path:'/tmp/bill-public-top-mobile.png'});assert.equal(await page.locator('article').count(),report.candidates.length);
 for(const topic of ['Supply','Rental stock / vacancy','Household growth','Employment','Price history']){await page.getByRole('tab',{name:topic,exact:true}).click();assert.equal(await page.getByRole('tabpanel').locator('th').count(),2);}
 await page.getByRole('tab',{name:'All evidence',exact:true}).click();await page.getByRole('button',{name:'Area ↑',exact:true}).click();
 await page.getByLabel('Scenario purchase price $',{exact:true}).fill('199900');await page.getByLabel('Scenario monthly rent $',{exact:true}).fill('2400');await page.getByText('$55,972',{exact:true}).first().waitFor();
 await page.getByLabel('Down payment % (100 = cash)',{exact:true}).fill('100');
 const first=page.locator('article').first();await first.getByRole('spinbutton').fill('2400');await first.getByRole('button',{name:/View property research/}).click();await page.getByRole('dialog').waitFor();await page.getByRole('dialog').getByText('Cash required =',{exact:false}).waitFor();await page.screenshot({path:'/tmp/bill-public-modal-mobile.png'});await page.getByRole('button',{name:'Back to study',exact:true}).click();assert.equal(page.url(),base+'/agent/billma');
 await page.reload({waitUntil:'networkidle'});assert.equal(await page.getByLabel('Down payment % (100 = cash)',{exact:true}).inputValue(),'100');assert.equal(await page.getByLabel('Scenario purchase price $',{exact:true}).inputValue(),'199900');assert.equal(await page.locator('article').first().getByRole('spinbutton').inputValue(),'2400');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:'/tmp/bill-public-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/tmp/bill-public-desktop.png',fullPage:true});
 await db.publicPropertyFeed.update({where:{id:'heartland'},data:{available:false}});await page.reload({waitUntil:'networkidle'});assert.equal(await page.locator('article').count(),0);assert.equal(await page.getByRole('tabpanel').locator('tbody tr').count(),report.areas.length);await page.getByRole('heading',{name:'Try any purchase scenario'}).waitFor();
 await db.crmActivity.update({where:{id:'investor-share:billma'},data:{metadata:{enabled:false,publishedAt:new Date().toISOString()}}});const revoked=await context.request.get(base+'/agent/billma');assert.equal(revoked.status(),404);
 console.log('PASS anonymous public share: privacy, noindex, area topics/sort, modal, calculator math/persistence, responsive layout, feed outage and revocation.');
}finally{await db.crmActivity.deleteMany({where:{id:'investor-share:billma'}});if(user)await db.user.delete({where:{id:user.id}});await browser.close();await db.$disconnect();}
