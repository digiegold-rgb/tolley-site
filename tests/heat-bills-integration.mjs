import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {PDFDocument,StandardFonts} from 'pdf-lib';
const base=process.env.HEAT_TEST_URL || 'http://127.0.0.1:3029';
assert.match(base,/^http:\/\/127\.0\.0\.1:/);
assert.match(process.env.DATABASE_URL || '',/^postgresql:\/\/postgres@127\.0\.0\.1:55462\/heat_bills$/);
const db=new PrismaClient();
const cookie='heat_access='+createHmac('sha256','heat-bills-local-only').update('heat:9876').digest('base64url');
const headers={cookie,origin:base};
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const month=today.slice(0,7);
const monthStart=new Date(`${month}-01T12:00:00Z`);
const end=new Date(monthStart.getTime()-86400000).toISOString().slice(0,10);
const start=end.slice(0,7)+'-01';
const previousDays=Number(end.slice(8));
const billAmount=previousDays*8+35;
const pdf=await PDFDocument.create();const page=pdf.addPage([612,792]);const font=await pdf.embedFont(StandardFonts.Helvetica);
['Spire Gas - SAMPLE TEST BILL',`Service period: ${start} to ${end}`,`Current gas service charges including tax: $${billAmount.toFixed(2)}`,'Gas used: 140 CCF','Previous balance: $17.00',`Total amount due: $${(billAmount+17).toFixed(2)}`].forEach((s,i)=>page.drawText(s,{x:50,y:720-i*32,size:16,font}));
const bytes=await pdf.save();
const form=()=>{const f=new FormData();for(const [k,v] of Object.entries({start,end,amount:String(billAmount),usage:'140',unit:'CCF'}))f.set(k,v);f.set('file',new Blob([bytes],{type:'application/pdf'}),'spire-test.pdf');return f;};
async function req(path,init={}){return fetch(base+path,{...init,headers:{...headers,...init.headers}});}
try {
  assert.equal((await fetch(base+'/api/heat/bills')).status,401);
  assert.equal((await fetch(base+'/api/heat/bills/extract',{method:'POST',body:form()})).status,401);
  assert.equal((await req('/api/heat/bills',{method:'POST',headers:{origin:'https://evil.example'},body:form()})).status,403);
  await req('/api/heat/bills',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  await db.$executeRawUnsafe('TRUNCATE TABLE "HeatGasBill", "HeatBillForecast", "HeatDecision", "RateLimitBucket"');
  const bad=form();bad.set('amount','');assert.equal((await req('/api/heat/bills',{method:'POST',body:bad})).status,400);
  for(let t=Date.parse(start);t<Date.parse(today);t+=86400000){
    const date=new Date(t).toISOString().slice(0,10),id=randomUUID(),ts=new Date(t+86300000);
    await db.heatDecision.create({data:{id,ts,kind:'daily_model',mode:'shadow',season:'heat',payload:{id,ts:ts.toISOString(),kind:'daily_model',mode:'shadow',season:'heat',daily:{date,coverage_h:24,gas_usd_low:4,gas_usd_high:6}}}});
  }
  const decisionId=randomUUID();
  await db.heatDecision.create({data:{id:decisionId,ts:new Date(),kind:'decision',mode:'shadow',season:'heat',payload:{id:decisionId,ts:new Date().toISOString(),kind:'decision',mode:'shadow',season:'heat',period:'day',why:'Test observation only. No equipment writes.',inputs:{sensors:{living_f:70.2,loft_f:72.1},learned:{warmup_sample_n:3}},plan:{target_f:71,warmup_start:new Date().toISOString(),predicted_wake_f:71.2},alerts:['TEST_ALERT_VISIBLE']}}});
  let r=await req('/api/heat/bills',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(r.status,200,await r.clone().text());let data=await r.json();assert.equal(data.forecast.month,month);
  const frozen=data.forecast;
  const previous={...frozen,month:start.slice(0,7),guess:previousDays*5+35,createdAt:start+'T06:00:00Z'};
  await db.$executeRaw`INSERT INTO "HeatBillForecast" ("month","payload") VALUES (${previous.month},${JSON.stringify(previous)}::jsonb) ON CONFLICT ("month") DO UPDATE SET "payload"=EXCLUDED."payload"`;
  // Exercise the actual configured reader with a synthetic PDF; a provider outage is reported separately.
  r=await req('/api/heat/bills/extract',{method:'POST',body:form()});
  const extracted=await r.json();
  if(r.ok){assert.equal(extracted.amount,billAmount);assert.equal(extracted.start,start);assert.equal(extracted.end,end);assert.equal(extracted.usage,140);}
  else assert.equal(r.status,422);
  const browser=await chromium.launch({headless:true});let commands=0;const errors=[];
  try {
    const context=await browser.newContext({viewport:{width:390,height:844}});await context.addCookies([{name:'heat_access',value:cookie.split('=')[1],url:base,httpOnly:true}]);
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/heat/commands'))commands++;});
    await p.goto(base+'/heat',{waitUntil:'networkidle',timeout:120000});
    await p.getByRole('heading',{name:'My monthly guess',exact:true}).waitFor();await p.getByText('Alerts: TEST_ALERT_VISIBLE',{exact:true}).waitFor();
    await p.getByRole('button',{name:'Upload a bill',exact:true}).click();
    await p.locator('input[type=file]').setInputFiles({name:'spire-test.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
    await p.getByRole('button',{name:'Confirm & save bill',exact:true}).waitFor();
    await p.waitForFunction(()=>!document.querySelector('input[type=date]').disabled,null,{timeout:60000});
    await p.getByLabel('Service starts',{exact:true}).fill(start);await p.getByLabel('Service ends',{exact:true}).fill(end);await p.getByLabel('Current charges ($)',{exact:true}).fill(String(billAmount));
    await p.getByRole('button',{name:'Confirm & save bill',exact:true}).click();
    await p.getByText('Bill saved. Your comparison and estimate are updated.',{exact:true}).waitFor();
    await p.reload({waitUntil:'networkidle'});await p.locator('summary').filter({hasText:'Guess vs actual'}).click();await p.getByRole('link',{name:'Download bill',exact:true}).first().waitFor();
    for(const width of [390,768,1440]){
      await p.setViewportSize({width,height:1000});await p.waitForTimeout(600);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'overflow '+width);
      await p.screenshot({path:`/tmp/heat-bubbles-${width}.png`,fullPage:true});
    }
    await p.getByRole('button',{name:'Edit',exact:true}).first().click();await p.getByLabel('Current charges ($)',{exact:true}).fill(String(billAmount+20));await p.getByRole('button',{name:'Confirm & save bill',exact:true}).click();await p.getByText('Bill saved. Your comparison and estimate are updated.',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);assert.equal(commands,0);
  }finally{await browser.close();}
  data=await(await req('/api/heat/bills')).json();assert.deepEqual(data.forecast,frozen);assert.equal(data.bills[0].amount,billAmount+20);assert.ok(data.bills[0].comparison);assert.equal(data.calibration.bills,1);assert.ok(data.calibration.factor>1);assert.ok(data.outlook.guess>frozen.guess);
  const id=data.bills[0].id;
  // Simulate a new month's missing guess, then deliver a daily event through the real ingest route.
  await db.$executeRaw`DELETE FROM "HeatBillForecast" WHERE "month"=${month}`;
  const ingestEvent={id:randomUUID(),ts:new Date().toISOString(),kind:'daily_model',mode:'shadow',season:'heat',daily:{date:today,coverage_h:1,gas_usd_low:1,gas_usd_high:2}};
  const ingested=await fetch(base+'/api/heat/ingest',{method:'POST',headers:{authorization:'Bearer heat-bills-ingest-local','content-type':'application/json'},body:JSON.stringify({events:[ingestEvent]})});
  assert.equal(ingested.status,200,await ingested.clone().text());
  assert.equal((await(await req('/api/heat/bills')).json()).forecast.month,month);

  assert.equal((await fetch(base+'/api/heat/bills/'+id)).status,401);
  r=await req('/api/heat/bills/'+id);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await r.arrayBuffer()),bytes);
  assert.equal((await req('/api/heat/bills',{method:'POST',body:form()})).status,400,'duplicate/overlap rejected');
  const oversized=form();oversized.set('file',new Blob([new Uint8Array(3_600_000)],{type:'application/pdf'}),'large.pdf');assert.equal((await req('/api/heat/bills',{method:'POST',body:oversized})).status,400);
  console.log(JSON.stringify({passed:true,autoRead:r.ok && extracted.provider==='Spire' ? 'passed' : extracted.error,viewports:[390,768,1440],checks:['PIN gate','CSRF','blank amount','PDF upload','bill edit','persistent file','immutable forecast','comparison','calibration','duplicates','size limit','no equipment commands']}));
}finally{await db.$disconnect();}
