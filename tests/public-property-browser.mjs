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
    assert.match(await page.locator('#housing-address').inputValue(),/Example Lane/);
    assert.match(await page.locator('#housing-zip').inputValue(),/^\d{5}$/);
    assert.match(await page.locator('textarea').inputValue(),/MLS HMSTEST/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/tolley-property-detail-${width}.png`,fullPage:true});
    await page.close();
  }
  const r=await fetch(base+'/api/housing/property?mlsId=HMSTEST000');assert.equal(r.status,401);
  const missing=await fetch(base+'/housing/property/HMSTESTMISSING');assert.equal(missing.status,404);
  const robots=await (await fetch(base+'/robots.txt')).text();assert.ok(robots.includes('Disallow: /housing/property/'));
  const caps=await (await fetch(base+'/api/housing/property-capabilities')).json();assert.equal(caps.agentAccessEnabled,true);
  const headers={authorization:'Bearer property-test-only-credential-0123456789','content-type':'application/json',accept:'application/json, text/event-stream'};
  const rpc=async(method,params)=>{
    const response=await fetch(base+'/api/property-mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    assert.equal(response.status,200);return response.json();
  };
  assert.ok((await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'property-browser-test',version:'1'}})).result.serverInfo);
  assert.equal((await rpc('tools/list',{})).result.tools.length,2);
  assert.equal(JSON.parse((await rpc('tools/call',{name:'get_property',arguments:{mlsId:'HMSTEST000'}})).result.content[0].text).outcome,'matched');
  const batch=await fetch(base+'/api/property-mcp',{method:'POST',headers,body:'[]'});assert.equal(batch.status,400);
  console.log('PASS: desktop/mobile search, detail, inquiry prefill, attribution, no overflow, private-field exclusion, HTTP auth, missing listing, robots, and HTTP MCP initialize/list/call/batch rejection');
}finally{await browser.close();}
