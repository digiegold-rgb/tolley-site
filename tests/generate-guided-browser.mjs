import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.GENERATE_TEST_URL||'http://127.0.0.1:3056';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let running=true;
 let queue={recipe:'fal-wan-longform',title:'Test',target_seconds:10,beat_seconds:5,source_image_url:'https://example.com/source.png',script:'Smile. Then wave.\nTurn slowly.',aspect:'9:16',end_image_url:'',auto_advance:true,continuity:'last_frame',stitch_job_id:'',stitch_error:'',continuity_error:'',beats:[0,1].map(i=>({id:`b${i}`,status:'approved',prompt:i?'Turn slowly.':'Smile. Then wave.',seconds:5,resolution:'720p',audio:false,seed:0,slow_mo:false,source_image_url:'https://example.com/source.png',end_image_url:'',from_prev_last:i>0,job_id:`j${i}`,last_frame_url:'https://example.com/source.png',error:'',aspect:'9:16'}))};
 await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname;let data={};if(path==='/api/generate/jobs')data={jobs:[],library:{unlocked:true},fal:{configured:true}};if(path==='/api/generate/longform'){if(route.request().method()==='POST'){const body=route.request().postDataJSON();if(body.action==='plan-scenes')queue={...body.queue,script:body.scenePlan.scenes.map(s=>s.prompt).join('\n'),beats:body.scenePlan.scenes.map((s,i)=>({...queue.beats[0],...s,id:'draft-'+i,status:'draft',job_id:'',last_frame_url:'',source_image_url:i?'':queue.source_image_url,from_prev_last:i>0,audio:body.audio}))};}data={queue,job:{id:'test-parent'},children:[],run:running?{status:'queued',mode:'render',reservedUsd:0,budgetUsd:1}:null,workerOnline:true};}if(path==='/api/generate/chat')data=route.request().method()==='POST'?{scenePlan:{scenes:[{prompt:'The person smiles. Then waves.',seconds:3},{prompt:'The person slowly turns.',seconds:7}]}}:{configured:true};await route.fulfill({json:data});});
 await page.goto(`${base}/generate`,{waitUntil:'networkidle',timeout:120000});await page.getByRole('button',{name:'Motion 2 · Longform',exact:true}).click();
 await page.getByText('Background worker connected',{exact:true}).waitFor();
 assert.equal(await page.locator('.gen-longform video').count(),1);
 await page.locator('.gen-main-player video').evaluate(el=>window.__testPlayer=el);
 await page.waitForTimeout(6500);
 assert.ok(await page.locator('.gen-main-player video').evaluate(el=>window.__testPlayer===el),'Polling must preserve the player node');
 running=false;await page.waitForTimeout(6500);
 const height=await page.locator('.gen-main-player video').evaluate(el=>el.getBoundingClientRect().height);assert.ok(height<=640);
 await page.getByLabel('Video idea',{exact:true}).fill('Smile and turn over ten seconds.');await page.getByRole('button',{name:'Draft scene plan — no video charge'}).click();
 await page.getByLabel('Clip 1 seconds',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('input[aria-label="Clip 1 seconds"]')?.value==='3');
 assert.equal(await page.getByLabel('Clip 2 seconds',{exact:true}).inputValue(),'7');
 const prompt=page.locator('.gen-longform-prompt').first();await prompt.fill('She says hello.');await prompt.press('End');await prompt.pressSequentially(' Then waves.');assert.equal(await prompt.inputValue(),'She says hello. Then waves.');
 await page.getByText('Dialogue is requested, but this scene is silent.',{exact:false}).waitFor();
 await page.getByLabel('Clip 1 audio',{exact:true}).selectOption('on');
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('PASS: single compact player, guided mixed timings, stable prompt editing, audio reminder, mobile layout, no browser errors; API fixtures only, no generation.');
}finally{await browser.close()}
