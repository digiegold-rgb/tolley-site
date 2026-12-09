import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {webkit} from 'playwright';
const base=process.env.CHECK_BASE || 'http://127.0.0.1:3036';
const queue=process.env.CHECK_QUEUE_ID, cinema=process.env.CHECK_CINEMA_ID;
assert.ok(queue && cinema && process.env.GENERATE_LIBRARY_PIN);
const shop=createHmac('sha256',process.env.AUTH_SECRET).update(`shop-admin:${process.env.SHOP_ADMIN_PIN}`).digest('base64url');
const headers={cookie:`shop_admin=${shop}`};
async function scenes(){return Promise.all([fetch(`${base}/api/generate/longform?id=${queue}`,{headers}).then(r=>r.json()).then(j=>j.queue.beats),fetch(`${base}/api/generate/cinema?id=${cinema}`,{headers}).then(r=>r.json()).then(j=>j.queue.beats)]);}
const before=await scenes();
const browser=await webkit.launch();
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.addCookies([{name:'shop_admin',value:shop,url:base}]);
 const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`${base}/generate?queue=${queue}&cinema=${cinema}`,{waitUntil:'domcontentloaded'});
 const saved=page.getByRole('region',{name:'Saved project clips'});
 await saved.waitFor();
 await saved.getByTestId('generate-library-unlock').waitFor();
 await page.waitForTimeout(800);
 assert.equal(await page.evaluate(()=>scrollY),0,'Initial page must not jump to chat or settings');
 assert.ok(await saved.evaluate(el=>el.getBoundingClientRect().top < innerHeight),'Saved clips must be visible on opening mobile');
 assert.ok(await page.evaluate(()=>document.querySelector('.gen-saved-project').compareDocumentPosition(document.querySelector('#generate-editor')) & Node.DOCUMENT_POSITION_FOLLOWING));
 assert.equal(await saved.locator('video').count(),0,'Locked media must not mount a broken player');
 await page.screenshot({path:'/tmp/tolley-preview-locked-top.png'});
 async function unlock(){await saved.getByTestId('generate-library-pin').fill(process.env.GENERATE_LIBRARY_PIN);await saved.getByTestId('generate-library-unlock-submit').click();await saved.locator('video').waitFor();}
 await unlock();
 const buttons=saved.locator('.gen-saved-choices button');
 assert.equal(await buttons.count(),before[0].filter(b=>b.job_id&&['ready','approved'].includes(b.status)).length);
 for(let i=0;i<await buttons.count();i++){
  await buttons.nth(i).click();
  await page.waitForFunction(()=>{const v=document.querySelector('.gen-saved-project video');return v?.readyState>=1&&v.duration>0;});
  await saved.locator('video').evaluate(async v=>{v.muted=true;await v.play();v.currentTime=2;});
  await page.waitForFunction(()=>{const v=document.querySelector('.gen-saved-project video');return v&&!v.seeking&&v.currentTime>=2;});
  await saved.locator('video').evaluate(v=>v.pause());
 }
 await page.getByRole('navigation',{name:'Saved video projects'}).getByRole('button',{name:/Cinema/}).click();
 await page.waitForFunction(()=>{const v=document.querySelector('.gen-saved-project video');return v?.readyState>=1&&v.duration>14;});
 await page.getByRole('button',{name:'Hide library',exact:true}).first().click();
 await saved.getByTestId('generate-library-unlock').waitFor();
 assert.equal(await page.locator('video').count(),0,'Hiding the library must remove all video players');
 await unlock();
 await page.waitForFunction(()=>document.querySelector('.gen-saved-project video')?.readyState>=1);
 await page.screenshot({path:'/tmp/tolley-preview-unlocked-top.png',fullPage:false});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 assert.deepEqual(await scenes(),before,'Viewing and unlocking must preserve every scene and approval');
 console.log('PASS: mobile opens on saved clips; locked → unlocked → locked → unlocked playback works; four clips and Cinema load; scenes and approvals preserved.');
}finally{await browser.close();}
