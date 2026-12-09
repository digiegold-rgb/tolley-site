import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { webkit } from 'playwright';
import { buildGenerateLibraryToken } from '../lib/generate-library-auth-core.ts';

const base = process.env.GENERATE_TEST_URL || 'http://127.0.0.1:3031';
assert.equal(new URL(base).hostname, '127.0.0.1');
assert.ok(process.env.DATABASE_URL?.includes('tolley_generate_test'));
const db = new PrismaClient(), browser = await webkit.launch({ headless: true });
const ids = [], heartbeat = 'generate-ltx25-worker';
const card = { prompt: 'A wooden boat on water.', aspect: '16:9', seconds: 5, audio: true };
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const cookie = createHmac('sha256', process.env.AUTH_SECRET).update(`shop-admin:${process.env.SHOP_ADMIN_PIN}`).digest('base64url');
  await page.context().addCookies([{ name: 'shop_admin', value: cookie, url: base },
    { name: 'generate_library', value: buildGenerateLibraryToken('shop-admin'), url: base }]);
  const post = data => page.request.post(base + '/api/generate/ltx25', { data });
  assert.equal((await fetch(base + '/api/generate/ltx25')).status, 401);
  await db.generateJob.deleteMany({ where: { id: heartbeat } });
  assert.equal((await post({ kind: 't2v', card, start: true, requestId: randomUUID() })).status(), 503);
  await db.generateJob.create({ data: { id: heartbeat, recipe: heartbeat, status: 'done', createdBy: 'system', cardJson: {profiles:['720p:5','720p:10','1080p:5','4k-upscaled:5']} } });
  assert.equal((await post({ kind: 't2v', card: { ...card, seconds: 7 }, start: true, requestId: randomUUID() })).status(), 400);
  const requestId = randomUUID();
  const responses = await Promise.all([post({ kind: 't2v', card, start: true, requestId }), post({ kind: 't2v', card, start: true, requestId })]);
  const results = await Promise.all(responses.map(response => response.json()));
  for (const result of results) if (result.job?.id) ids.push(result.job.id);
  for (const response of responses) assert.equal(response.status(), 200);
  const job = results[0].job; ids.push(job.id);
  assert.equal(results[1].job.id, job.id, 'duplicate requests share one receipt');
  assert.equal(job.recipe, 'spark-ltx25-t2v');
  assert.equal((await post({ kind: 't2v', card: { ...card, prompt: 'Different' }, start: true, requestId })).status(), 409);
  await page.goto(base + '/generate?mode=t2v', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Video model').waitFor({ timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector('option[value="ltx"]')?.disabled);
  await page.getByLabel('Video model').selectOption('ltx');
  await page.getByLabel('Generate audio', { exact: true }).check();
  await page.locator('.gen-box-inference').fill('A wooden boat drifts.');
  await page.getByRole('button',{name:'1080p · native',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'10 seconds',exact:true}).isEnabled(),false);
  assert.equal(await page.getByRole('button',{name:'4K · native',exact:true}).isEnabled(),false);
  await page.getByRole('button',{name:'5 seconds',exact:true}).click();
  const submitted = page.waitForResponse(response => response.url().endsWith('/api/generate/ltx25') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  const response = await submitted; assert.equal(response.status(), 200);
  const created = (await response.json()).job; ids.push(created.id);
  assert.equal((await db.generateJob.findUniqueOrThrow({where:{id:created.id}})).cardJson.resolution,"1080p");
  const bytes = await readFile('/home/jelly/ltx25-validation/landscape-5s.mp4');
  await page.route(`**/api/generate/jobs/${created.id}/image?*`, route => route.fulfill({ contentType: 'video/mp4', body: bytes }));
  await db.generateJob.update({ where: { id: created.id }, data: { status: 'done', outputUrls: [`spark:generate-jobs/${created.id}/0.mp4`] } });
  await page.locator('.gen-result video').waitFor({ timeout: 30000 });
  await page.locator('.gen-result video').evaluate(async video => { video.muted = true; await video.play(); });
  await page.waitForFunction(() => document.querySelector('.gen-result video')?.readyState >= 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: '/tmp/ltx25-mobile.png' });
  // No real render worker is connected to this test database.
  await page.context().clearCookies();
  assert.equal((await page.request.get(base + `/api/generate/jobs/${created.id}/image?i=0`)).status(), 404);
  assert.deepEqual(errors, []);
  console.log('PASS: auth, readiness, strict settings, duplicate receipt, model selection, mobile video playback and private-media gate. No GPU submission.');
} finally {
  await browser.close();
  await db.generateJob.deleteMany({ where: { id: { in: [...ids, heartbeat] } } });
  await db.$disconnect();
}
