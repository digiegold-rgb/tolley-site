import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { webkit } from 'playwright';

const base = process.env.CHECK_BASE || 'http://127.0.0.1:3036';
const queueId = process.env.CHECK_QUEUE_ID;
const cinemaId = process.env.CHECK_CINEMA_ID;
assert.ok(queueId, 'CHECK_QUEUE_ID must identify the saved project to review');
const { AUTH_SECRET: secret, SHOP_ADMIN_PIN: pin, GENERATE_LIBRARY_PIN: libraryPin } = process.env;
assert.ok(secret && pin && libraryPin, 'Owner credentials required');
const shop = createHmac('sha256', secret).update(`shop-admin:${pin}`).digest('base64url');
const iat = Math.floor(Date.now() / 1000);
const library = `${iat}.${createHmac('sha256', secret.trim()).update(`generate-library:shop-admin:${libraryPin.trim()}:${iat}`).digest('base64url')}`;
const headers = { cookie: `shop_admin=${shop}; generate_library=${library}` };
const readQueue = async () => {
  const r = await fetch(`${base}/api/generate/longform?id=${queueId}`, { headers });
  assert.equal(r.status, 200);
  return (await r.json()).queue;
};
const before = await readQueue();
const ready = before.beats.filter(b => b.job_id && ['ready', 'approved'].includes(b.status));
assert.ok(ready.length, 'A completed clip is required');
const media = `${base}/api/generate/jobs/${ready[0].job_id}/image?i=0`;
assert.equal((await fetch(media)).status, 404);
assert.equal((await fetch(media, { headers: { cookie: `shop_admin=${shop}` } })).status, 404);
const browser = await webkit.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'shop_admin', value: shop, url: base }, { name: 'generate_library', value: library, url: base }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/generate?queue=${queueId}${cinemaId ? `&cinema=${cinemaId}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('.gen-longform').waitFor({ timeout: 60000 });
  await page.locator('.gen-clip-thumbnail').first().waitFor({ timeout: 60000 });
  assert.equal(await page.locator('.gen-clip-thumbnail').count(), ready.length);
  for (let i = 0; i < ready.length; i++) {
    await page.locator('.gen-clip-thumbnail').nth(i).click();
    const player = page.locator('.gen-main-player video');
    await player.waitFor();
    await page.waitForFunction(id => {
      const video = document.querySelector('.gen-main-player video');
      return video?.currentSrc.includes(id) && video.readyState >= 1 && video.duration > 0;
    }, ready[i].job_id, { timeout: 45000 });
    await player.evaluate(async video => { video.muted = true; await video.play(); video.currentTime = 2; });
    await page.waitForFunction(() => {
      const video = document.querySelector('.gen-main-player video');
      return video && !video.seeking && video.currentTime >= 2;
    }, null, { timeout: 30000 });
    await player.evaluate(video => video.pause());
  }
  assert.equal(await page.locator('video[src$="i=1"]').count(), 0, 'PNG continuity frames must not be video players');
  assert.equal(await page.locator('.gen-clip-thumbnail img').evaluateAll(images => images.some(i => i.complete && !i.naturalWidth)), false);
  if (process.env.CHECK_PROVIDER_EDIT === '1') {
    assert.equal(new URL(base).hostname, '127.0.0.1', 'Provider editing is only allowed in the isolated test server');
    const saved = page.waitForResponse(r => r.url().endsWith('/api/generate/longform') && r.request().method() === 'POST');
    await page.getByLabel('Video renderer', { exact: true }).selectOption('modal');
    assert.equal((await saved).status(), 200);
    const after = await readQueue();
    assert.equal(after.provider, 'modal');
  }
  const after = await readQueue();
  assert.deepEqual(after.beats, before.beats, 'Watching and switching providers must preserve all takes and approvals');
  assert.equal(after.stitch_job_id, before.stitch_job_id);
  if (cinemaId) {
    const cinemaBefore = await fetch(`${base}/api/generate/cinema?id=${cinemaId}`, { headers }).then(r => r.json());
    const clip = cinemaBefore.queue.beats.find(b => b.job_id && ['ready', 'approved'].includes(b.status));
    assert.ok(clip, 'Cinema must have a saved clip');
    await page.getByRole('button', { name: 'Cinema', exact: true }).click();
    const video = page.locator(`[data-testid="cinema-lane"] video[src*="${clip.job_id}"]`);
    await video.waitFor();
    await page.waitForFunction(id => {
      const v = document.querySelector(`[data-testid="cinema-lane"] video[src*="${id}"]`);
      return v && v.readyState >= 1 && v.duration > 0;
    }, clip.job_id, { timeout: 45000 });
    await video.evaluate(async v => { v.muted = true; await v.play(); v.currentTime = 2; });
    await page.waitForFunction(id => {
      const v = document.querySelector(`[data-testid="cinema-lane"] video[src*="${id}"]`);
      return v && !v.seeking && v.currentTime >= 2;
    }, clip.job_id, { timeout: 30000 });
    await video.evaluate(v => v.pause());
    const cinemaAfter = await fetch(`${base}/api/generate/cinema?id=${cinemaId}`, { headers }).then(r => r.json());
    assert.deepEqual(cinemaAfter.queue.beats, cinemaBefore.queue.beats);
    console.log('PASS: restored Cinema clip decoded, played and sought with approvals unchanged');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: '/tmp/tolley-generate-modal-verified.png', fullPage: true });
  console.log(`PASS: ${ready.length} saved clips decoded, played and sought in WebKit; thumbnails, project deep link, private gates, mobile layout and retained approvals`);
} finally { await browser.close(); }
