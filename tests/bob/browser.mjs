import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:3094';
const browser=await chromium.launch();
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await context.newPage();page.setDefaultNavigationTimeout(180000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const response=await page.goto(base+'/Bob');assert.equal(response.status(),200);assert.equal(new URL(page.url()).pathname,'/bob');assert.match(response.headers()['x-robots-tag'],/noindex/);
 assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'),/bob\/share.png/);
 await page.getByRole('heading',{name:'Get to know the area.',exact:true}).waitFor();await page.getByRole('heading',{name:'A reason to look closer.',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/Homes to research/}).count(),0);assert.equal(await page.locator('#bob-sections button span').count(),0);
 await page.getByRole('button',{name:'My properties',exact:true}).click();
 await page.getByLabel('Start with a property address').fill('123 Test St, Kansas City, MO');await page.getByRole('button',{name:'+ Add property'}).click();
 for(const [label,value] of Object.entries({'Purchase price':'100000','Purchase closing costs':'3000','Total renovation budget':'25000','Renovation spent so far':'10000','Holding costs: paid + expected':'6000','Total loan proceeds received':'80000','Loan principal repaid so far':'2000','Current debt / payoff balance':'78000','Estimated current property value':'150000','Monthly rent collected':'1800','Monthly operating costs + reserves':'650','Monthly loan payments':'500'}))await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByText('$650',{exact:true}).first().waitFor();await page.getByText('$41,000',{exact:true}).first().waitFor();
 await page.getByLabel('Investment strategy').selectOption('flip');await page.getByLabel('Expected sale price',{exact:true}).fill('180000');await page.getByLabel('Expected selling costs',{exact:true}).fill('12000');await page.getByText('$34,000',{exact:true}).first().waitFor();
 await page.getByLabel('Actual profit from completed deal (optional)').fill('-5000');
 await page.getByRole('button',{name:'Place pin manually'}).click();await page.locator('.bob-map-canvas').click({position:{x:40,y:330}});await page.getByText('Map pin saved on this device.').waitFor();await page.getByRole('button',{name:'My actual profit',exact:true}).click();await page.locator('.bob-money-pin.loss').waitFor();
 const location=await page.evaluate(()=>JSON.parse(localStorage.getItem('tolley.bob.portfolio.v1')).properties[0].location);assert.equal(location.method,'manual');
 await page.getByRole('button',{name:'Rental concentration',exact:true}).click();assert.ok(await page.locator('.bob-map-canvas path').count()>=14);
 await page.getByRole('button',{name:'Reset map view'}).click();
 const mail=await page.getByRole('link',{name:'Review this address with Jared'}).getAttribute('href');assert.ok(!mail.includes('100000'));
 await page.reload();await page.getByRole('button',{name:'My properties',exact:true}).click();await page.getByRole('button',{name:/123 Test St/}).click();assert.equal(await page.getByLabel('Purchase price',{exact:true}).inputValue(),'100000');
 const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'Export backup',exact:true}).click();const d=await downloadEvent;assert.equal(d.suggestedFilename(),'bob-portfolio-backup.json');
 await page.locator('input[type=file]').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{oops')});await page.getByText('That backup could not be read.',{exact:false}).waitFor();assert.equal(await page.locator('.bob-property').count(),1);
 const backup=await page.evaluate(()=>localStorage.getItem('tolley.bob.portfolio.v1'));
 await page.locator('input[type=file]').setInputFiles({name:'good.json',mimeType:'application/json',buffer:Buffer.from(backup)});await page.getByRole('button',{name:'Replace portfolio',exact:true}).click();assert.equal(await page.locator('.bob-property').count(),1);
 await page.getByRole('button',{name:'Get to know the area'}).click();await page.getByLabel('County or ZIP area').selectOption('county:20091');await page.getByRole('heading',{name:'Johnson, KS'}).waitFor();
 await page.getByRole('heading',{name:'A reason to look closer.',exact:true}).scrollIntoViewIfNeeded();await page.locator('.bob-research-card').first().waitFor();await page.getByLabel('Ownership preference').selectOption('verified');await page.getByRole('heading',{name:'No verified LLC rentals yet.'}).waitFor();await page.getByLabel('Ownership preference').selectOption('all');await page.getByLabel('City',{exact:true}).selectOption('Olathe, KS');await page.getByRole('heading',{name:'Automated permit coverage is not connected here yet.'}).waitFor();
 await page.setViewportSize({width:390,height:844});for(const name of [/My properties/,/Get to know the area/]){await page.getByRole('button',{name}).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 await page.screenshot({path:'/tmp/bob-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:/My properties/}).click();await page.screenshot({path:'/tmp/bob-desktop.png',fullPage:true});
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/tmp/bob-map-desktop.png'});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/bob-map-mobile.png'});
 const api=await context.request.get(base+'/api/bob/research');assert.equal(api.status(),200);const data=await api.json();assert.ok(data.snapshot.permits.length>0);assert.ok(!JSON.stringify(data).includes('123 Test St'));assert.equal((await context.request.post(base+'/api/bob/research',{data:{address:'private'}})).status(),405);assert.equal((await context.request.get(base+'/api/cron/bob-research')).status(),401);assert.equal((await context.request.post(base+'/api/bob/locate',{data:{address:'123 Main St'}})).status(),403);assert.equal((await context.request.post(base+'/api/bob/locate',{headers:{Origin:base},data:{address:'123 Main St',debt:50000}})).status(),400);
 const isolated=await browser.newContext();const other=await isolated.newPage();await other.goto(base+'/bob');await other.getByRole('button',{name:'My properties',exact:true}).click();assert.equal(await other.locator('.bob-property').count(),0);await isolated.close();
 const denied=await browser.newContext();await denied.addInitScript(()=>{Storage.prototype.setItem=function(){throw new Error('blocked')};});const dp=await denied.newPage();await dp.goto(base+'/bob');await dp.getByRole('button',{name:'My properties',exact:true}).click();await dp.getByText('Saving unavailable',{exact:false}).waitFor();await denied.close();
 assert.deepEqual(errors,[]);console.log('PASS: math, saving/reload, exports/import validation, device isolation, blocked storage, area/coverage filters, privacy, endpoint auth, redirect/noindex, mobile and desktop.');
}finally{await browser.close();}
