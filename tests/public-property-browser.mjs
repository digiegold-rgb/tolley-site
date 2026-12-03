import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059';
if(!base.startsWith('http://127.0.0.1:'))throw new Error('Local synthetic-data browser only');
const browser=await chromium.launch({headless:true});
try{
  for(const width of [1280,390]){
    const systemIsDark = width < 500;
    const page=await browser.newPage({
      viewport:{width,height:900},
      colorScheme:systemIsDark?'dark':'light',
      permissions:['clipboard-read','clipboard-write'],
    });
    const theme=page.getByLabel('Housing color theme');
    const assertTheme=async(value, scheme)=>{
      const color=scheme==='dark'?'rgb(9, 22, 36)':'rgb(239, 245, 245)';
      await page.waitForFunction(({value,color})=>{
        const frame=document.getElementById('housing-frame');
        return frame && document.querySelector('.housing-theme-label select')?.value===value && getComputedStyle(frame).backgroundColor===color;
      },{value,color});
    };
    const assertHousingChrome=async()=>{
      const nav=page.getByRole('navigation',{name:'Housing',exact:true});
      for(const name of ['Find homes','Compare','Market updates','Connect assistant'])assert.equal(await nav.getByRole('link',{name,exact:true}).count(),1);
      assert.equal(await page.getByRole('link',{name:'Call Jared',exact:true}).getAttribute('href'),'tel:+19132833826');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    };
    const response=await page.goto(base+'/housing/search',{waitUntil:'networkidle'});
    assert.equal(response.status(),200);
    await assertHousingChrome();
    await assertTheme('system',systemIsDark?'dark':'light');
    const override=systemIsDark?'light':'dark';
    await theme.selectOption(override);
    await assertTheme(override,override);
    await page.getByLabel('City, ZIP, address or MLS number').fill('Independence');
    await page.getByRole('button',{name:'Search homes'}).click();
    await page.getByRole('heading',{name:'20+ matching homes'}).waitFor();
    assert.equal(await page.locator('article').count(),20);
    assert.ok(!(await page.locator('body').innerText()).includes('SECRET'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/tolley-property-search-${width}.png`,fullPage:false});
    await assertTheme(override,override);
    await page.locator('article h3 a').first().click();
    await page.getByRole('heading',{name:'Know where the facts came from.'}).waitFor();
    assert.ok((await page.locator('body').innerText()).includes('Original price, MLS days on market and price history.'));
    assert.match(await page.getByLabel(/^Address/).inputValue(),/Example Lane/);
    assert.match(await page.getByLabel('Property ZIP',{exact:true}).inputValue(),/^\d{5}$/);
    assert.match(await page.locator('textarea').inputValue(),/MLS HMSTEST/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/tolley-property-detail-${width}.png`,fullPage:true});
    await assertHousingChrome();
    await assertTheme(override,override);
    await page.reload({waitUntil:'domcontentloaded'});
    await assertTheme(override,override);
    await page.getByRole('navigation',{name:'Housing',exact:true}).getByRole('link',{name:'Connect assistant'}).click();
    await page.getByRole('heading',{name:'Connect your assistant',exact:true}).waitFor();
    await assertHousingChrome();
    await assertTheme(override,override);
    await page.getByRole('button',{name:'Copy connector URL'}).click();
    await page.getByText('Connector URL copied.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://www.tolley.io/api/property-mcp');
    await page.screenshot({path:`/tmp/tolley-housing-assistant-${width}.png`,fullPage:true});
    await theme.selectOption('system');
    await assertTheme('system',systemIsDark?'dark':'light');
    await page.emulateMedia({colorScheme:systemIsDark?'light':'dark'});
    await assertTheme('system',systemIsDark?'light':'dark');
    await page.getByRole('link',{name:'Your KC Homes',exact:true}).click();
    await page.getByRole('heading',{name:'Make your next move in Independence',exact:true}).waitFor();
    await assertHousingChrome();
    await page.screenshot({path:`/tmp/tolley-housing-home-${width}.png`,fullPage:false});
    await page.getByRole('navigation',{name:'Housing',exact:true}).getByRole('link',{name:'Market updates'}).click();
    await page.waitForURL(url=>url.hash==='#market');
    assert.equal(new URL(page.url()).hash,'#market');
    assert.equal(await page.locator('#market').count(),1);
    await page.getByRole('heading',{name:'Independence, MO market snapshot'}).waitFor();
    await page.getByText('Annual housing stock by county',{exact:true}).click();
    await page.getByRole('link',{name:'Kansas estimates (XLSX)'}).waitFor();
    await page.getByRole('link',{name:'Missouri estimates (XLSX)'}).waitFor();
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
  assert.equal((await rpc('tools/list',{})).result.tools.length,3);
  assert.equal(JSON.parse((await rpc('tools/call',{name:'get_property',arguments:{mlsId:'HMSTEST000'}})).result.content[0].text).outcome,'matched');
  const batch=await fetch(base+'/api/property-mcp',{method:'POST',headers,body:'[]'});assert.equal(batch.status,400);
  console.log('PASS: desktop/mobile housing navigation, themes, clipboard, search, detail, inquiry prefill, attribution, no overflow, private-field exclusion, HTTP auth, missing listing, robots, and HTTP MCP initialize/list/call/batch rejection');
}finally{await browser.close();}
