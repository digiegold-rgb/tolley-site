import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
const base=process.env.GENERATE_TEST_URL||'http://127.0.0.1:3036';
assert.equal(new URL(base).hostname,'127.0.0.1');assert.ok(process.env.DATABASE_URL?.includes('tolley_generate_test'));
const db=new PrismaClient();const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const id=`ltx-motion-browser-${Date.now()}`;const ids=[id];
const source='https://example.com/source.png';
const queue={recipe:'fal-wan-longform',provider:'fal',title:'Renderer selection',target_seconds:10,beat_seconds:5,source_image_url:source,script:'Saved scene.\nNew scene.',aspect:'9:16',end_image_url:'',auto_advance:true,continuity:'last_frame',stitch_job_id:'',stitch_error:'',continuity_error:'',beats:[0,1].map(i=>({id:`beat${i}`,status:i?'draft':'approved',prompt:i?'Slow camera pan.':'Saved scene.',seconds:5,negative_prompt:'blur',resolution:'720p',audio:false,seed:0,slow_mo:false,source_image_url:source,end_image_url:'',from_prev_last:i>0,job_id:i?'':'old-saved-clip',last_frame_url:i?'':source,error:'',aspect:'9:16'}))};
try{
 await db.generateJob.create({data:{id,recipe:queue.recipe,status:'queued',backend:'fal',cardJson:queue,createdBy:'shop-admin'}});
 const cookie=createHmac('sha256',process.env.AUTH_SECRET).update(`shop-admin:${process.env.SHOP_ADMIN_PIN}`).digest('base64url');
 await db.generateJob.upsert({where:{id:'generate-ltx25-worker'},create:{id:'generate-ltx25-worker',recipe:'generate-ltx25-worker',status:'done',createdBy:'system',cardJson:{profiles:['720p:5','720p:10','1080p:5','4k-upscaled:5']}},update:{status:'done',cardJson:{profiles:['720p:5','720p:10','1080p:5','4k-upscaled:5']}}});
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.context().addCookies([{name:'shop_admin',value:cookie,url:base}]);
 await page.route('https://example.com/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>'}));
 await page.goto(`${base}/generate?mode=motion2&queue=${id}`,{waitUntil:'domcontentloaded'});
 await page.getByTestId('renderer-spark').waitFor({timeout:90000});
 for(const provider of ['spark','modal','fal','spark']){
  const saved=page.waitForResponse(r=>r.url().endsWith('/api/generate/longform')&&r.request().method()==='POST'&&r.request().postDataJSON().action==='save');
  await page.getByTestId(`renderer-${provider}`).click();assert.equal((await saved).status(),200);
  await page.waitForFunction(p=>document.querySelector(`[data-testid="renderer-${p}"]`)?.getAttribute('aria-checked')==='true',provider);
  const current=await db.generateJob.findUniqueOrThrow({where:{id}});assert.equal(current.cardJson.provider,provider);assert.deepEqual(current.cardJson.beats,queue.beats);
 }
 const modelSaved=page.waitForResponse(r=>r.url().endsWith('/api/generate/longform')&&r.request().method()==='POST'&&r.request().postDataJSON().action==='save');
 await page.getByLabel('Local model').selectOption('ltx-2.5-distilled');assert.equal((await modelSaved).status(),200);
 const modelQueue=await db.generateJob.findUniqueOrThrow({where:{id}});assert.equal(modelQueue.cardJson.video_model,'ltx-2.5-distilled');assert.deepEqual(modelQueue.cardJson.beats,queue.beats);
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('[data-testid="renderer-spark"]')?.getAttribute('aria-checked')==='true');
 assert.match(await page.getByTestId('motion2-estimate').textContent(),/\$0\.00 cloud render fee/);
 await page.getByRole('button',{name:'Add 5 scenes',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.gen-longform-prompt').length===7);
 await page.getByLabel('New LTX scene resolution').selectOption('1080p');
 await page.getByLabel('Clip 2 seed').fill('11');
 await page.waitForFunction(() => document.querySelector('[aria-label="Clip 2 seed"]')?.value === '11');
 await page.getByRole('button',{name:'Apply LTX settings to unrendered scenes',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[aria-label="Clip 2 LTX resolution"]')?.value==='1080p');
 // Save through the same API used by autosave; inspect preserved approval and new settings.
 await page.waitForTimeout(2200);
 const expanded=await db.generateJob.findUniqueOrThrow({where:{id}});
 assert.equal(expanded.cardJson.beats.length,7);
 assert.equal(expanded.cardJson.beats[0].job_id,'old-saved-clip');
 assert.equal(expanded.cardJson.beats[0].seed,0);
 assert.equal(expanded.cardJson.beats[1].ltx_resolution,'1080p');
 assert.equal(expanded.cardJson.beats[1].seed,11);
 const beforeRandom = await page.getByLabel('Clip 2 seed').inputValue();
 await page.getByRole('button', { name: 'Random seed for clip 2' }).click();
 await page.waitForFunction(prev => document.querySelector('[aria-label="Clip 2 seed"]')?.value !== prev, beforeRandom);
 const randomized = await page.getByLabel('Clip 2 seed').inputValue();
 await page.getByRole('button',{name:'Apply LTX settings to unrendered scenes',exact:true}).click();
 await page.waitForTimeout(2200);
 const afterRandom=await db.generateJob.findUniqueOrThrow({where:{id}});
 assert.equal(String(afterRandom.cardJson.beats[1].seed), randomized);
 assert.equal(afterRandom.cardJson.beats[0].job_id,'old-saved-clip');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByTestId('renderer-spark').scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/tolley-spark-renderer-buttons.png'});
 await db.generateJob.update({where:{id},data:{cardJson:modelQueue.cardJson}});
 const post=body=>page.request.post(base+'/api/generate/longform',{headers:{origin:base},data:{...body,queueId:id}});
 // Offline local renderer fails before child creation; it cannot fall back to fal.
 await db.generateJob.deleteMany({where:{id:'generate-ltx25-worker'}});
 let response=await post({action:'generate',beatId:'beat1'});assert.equal(response.status(),503);assert.match((await response.json()).error,/Spark renderer is offline/);
 await db.generateJob.create({data:{id:'generate-ltx25-worker',recipe:'generate-ltx25-worker',status:'done',createdBy:'system',cardJson:{}}});
 response=await post({action:'generate',beatId:'beat1'});assert.equal(response.status(),200);const j=await response.json();ids.push(j.child.id);assert.equal(j.child.backend,'spark');assert.equal(j.child.recipe,'spark-ltx25-i2v');assert.equal(j.child.status,'queued');
 const child=await db.generateJob.findUniqueOrThrow({where:{id:j.child.id}});assert.equal(child.modalCallId,null);assert.equal(child.cardJson.seed,0);
 response=await post({action:'generate',beatId:'beat1'});const duplicate=await response.json();assert.equal(duplicate.child.id,j.child.id,'Double clicking must return the existing local job');
 const polled=await page.request.get(base+`/api/generate/jobs/${j.child.id}`);assert.equal((await polled.json()).job.status,'queued');
 const final=await db.generateJob.findUniqueOrThrow({where:{id}});assert.deepEqual(final.cardJson.beats[0],queue.beats[0]);assert.deepEqual(errors,[]);
 console.log('PASS: all three renderer buttons persist and reload on mobile; saved approvals unchanged; Spark shows $0 cloud fee; offline blocks; online enqueues only local work; duplicate requests reuse job. LTX model selection and duplicate local receipts verified. No real GPU or paid render submitted.');
}finally{await browser.close();await db.generateJob.deleteMany({where:{id:{in:[...ids,'generate-ltx25-worker']}}});await db.$disconnect();}
