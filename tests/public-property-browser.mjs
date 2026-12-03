import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059';
if(!base.startsWith('http://127.0.0.1:'))throw new Error('Local synthetic-data browser only');
const browser=await chromium.launch({headless:true});
try{
  for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:900}});
    const response=await page.goto(base+'/housing/search',{waitUntil:'networkidle'});
    assert.equal(response.status(),200);
    assert.equal(await page.locator('main.property-portal').evaluate(e=>getComputedStyle(e).getPropertyValue('--tolley-text').trim()),'#0f172a');
    await page.getByLabel('City, ZIP, address or MLS number').fill('Independence');
    await page.getByRole('button',{name:'Search homes'}).click();
    await page.getByRole('heading',{name:'20+ matching homes'}).waitFor();
    assert.equal(await page.locator('article').count(),20);
    assert.ok(!(await page.locator('body').innerText()).includes('SECRET'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/tolley-property-search-${width}.png`,fullPage:false});
    await page.locator('article h2 a').first().click();
    await page.getByRole('heading',{name:'Know where the facts came from.'}).waitFor();
    assert.ok((await page.locator('body').innerText()).includes('Original price, MLS days on market and price history.'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/tolley-property-detail-${width}.png`,fullPage:true});
    await page.close();
  }
  const r=await fetch(base+'/api/housing/property?mlsId=HMSTEST000');assert.equal(r.status,401);
  const missing=await fetch(base+'/housing/property/HMSTESTMISSING');assert.equal(missing.status,404);
  const robots=await (await fetch(base+'/robots.txt')).text();assert.ok(robots.includes('Disallow: /housing/property/'));
  const caps=await (await fetch(base+'/api/housing/property-capabilities')).json();assert.equal(caps.agentAccessEnabled,true);
  console.log('PASS: desktop/mobile form search, detail links, attribution, unavailable fields, no overflow, private-field exclusion, unauthorized HTTP, missing listing and robots');
}finally{await browser.close();}
