import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PrismaClient } from '@prisma/client';

const base = new URL(process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059');
const testDB = new URL(process.env.DATABASE_URL || 'postgresql://invalid');
if (base.origin !== 'http://127.0.0.1:3059' || !testDB.href.startsWith('postgresql://postgres@127.0.0.1:55473/')) {
  throw new Error('Use the isolated localhost property fixture and dedicated test database');
}

const pinFixture = [
  { id: 'HMSTEST000', address: '100 Example Lane', coordinates: { latitude: 39.089, longitude: -94.361 } },
  { id: 'HMSTEST001', address: '101 Example Lane', coordinates: { latitude: 39.081, longitude: -94.347 } },
];
const tileImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const mapTitle = 'Independence, MO street map';
const db = new PrismaClient();
const original = [];
const browser = await chromium.launch();

try {
  for (const fixture of pinFixture) {
    const [row] = await db.$queryRaw`SELECT payload FROM "PublicProperty" WHERE "mlsId"=${fixture.id}`;
    assert.equal(row?.payload?.address, fixture.address, 'Run the synthetic public-property integration seed first');
    original.push({ id: fixture.id, payload: row.payload });
    const json = JSON.stringify({ ...row.payload, coordinates: fixture.coordinates });
    await db.$executeRaw`UPDATE "PublicProperty" SET payload=${json}::jsonb WHERE "mlsId"=${fixture.id}`;
  }

  const envelope = await fetch(base.origin + '/housing/map?area=independence');
  assert.equal(envelope.status, 200);
  assert.equal(envelope.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(envelope.headers.get('content-security-policy') || '', /frame-ancestors 'self'/);
  assert.match(envelope.headers.get('x-robots-tag') || '', /noindex.*noarchive.*nosnippet/);
  assert.match((await fetch(base.origin + '/robots.txt').then(response => response.text())), /Disallow: \/housing\/map/);
  const embed = await envelope.text();
  assert.match(embed, /100 Example Lane/);
  assert.doesNotMatch(embed.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''), /class="company-contact-footer"/);

  for (const path of ['/housing?area=independence', '/housing/sell?area=independence']) {
    const response = await fetch(base.origin + path);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    const body = await response.text();
    assert.doesNotMatch(body, /100 Example Lane|HMSTEST000|39\.089|275000/);
  }

  async function launch(allowTiles, options) {
    const context = await browser.newContext(options);
    const mapAnalytics = [];
    const tiles = [];
    await context.route('**/*', intercepted => {
      const request = intercepted.request();
      const url = new URL(request.url());
      if (url.origin === 'https://tile.openstreetmap.org') {
        tiles.push(url.pathname);
        return allowTiles
          ? intercepted.fulfill({ contentType: 'image/png', body: tileImage })
          : intercepted.abort();
      }
      if (url.pathname === '/api/analytics' && request.frame().url().includes('/housing/map?')) {
        mapAnalytics.push(request.url());
      }
      return url.origin === base.origin && request.method() === 'GET' ? intercepted.continue() : intercepted.abort();
    });
    return { context, mapAnalytics, tiles };
  }

  for (const [path, width, scheme] of [
    ['/housing?area=independence', 1280, 'light'],
    ['/housing/sell?area=independence', 390, 'dark'],
  ]) {
    const { context, mapAnalytics, tiles } = await launch(true, {
      viewport: { width, height: 850 },
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.goto(base.origin + path);
    const parent = page.getByRole('figure', { name: mapTitle });
    await parent.getByRole('link', { name: 'Open in Google Maps', exact: true }).waitFor();
    const iframe = parent.locator('iframe');
    const frame = iframe.contentFrame();
    await iframe.scrollIntoViewIfNeeded();
    const marker = frame.getByRole('button', { name: /^100 Example Lane, \$275,000, Active$/ });
    await marker.waitFor();
    await frame.locator('.leaflet-tile-loaded').first().waitFor();
    assert.ok(tiles.length > 0);
    assert.equal(await frame.locator('.leaflet-marker-icon').count(), 2, 'Only rows with permitted coordinates are mapped');
    assert.match(await frame.locator('.leaflet-control-attribution').innerText(), /© OpenStreetMap contributors/);
    assert.match(await frame.getByText(/Heartland MLS as distributed by MLS GRID.*Feed checked/).innerText(), /Feed checked/);
    assert.equal(await frame.getByRole('img', { name: 'Heartland MLS', exact: true }).count(), 1);
    assert.equal(await frame.getByRole('img', { name: 'MLS GRID', exact: true }).count(), 1);
    await marker.focus();
    await page.keyboard.press('Enter');
    const selected = frame.getByRole('link', { name: 'View listing', exact: true });
    await selected.waitFor();
    assert.equal(await selected.getAttribute('href'), '/housing/property/HMSTEST000');
    assert.equal(await selected.getAttribute('target'), '_top');
    assert.match(await frame.locator('.housing-street-selected').innerText(), /Example Listing Brokerage/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await frame.locator('.housing-street-document').evaluate(node => node.scrollWidth > node.clientWidth), false);
    assert.equal(await frame.locator('.housing-street-document').evaluate(node => getComputedStyle(node).colorScheme), 'light dark');
    await page.getByLabel('Housing color theme').selectOption(scheme);
    await frame.locator(`.housing-street-document[data-housing-theme="${scheme}"]`).waitFor();
    assert.equal(await frame.locator('.housing-street-document').evaluate(node => getComputedStyle(node).colorScheme), scheme);
    assert.deepEqual(mapAnalytics, []);
    await context.close();
  }

  const failed = await launch(false);
  const failedPage = await failed.context.newPage();
  await failedPage.goto(base.origin + '/housing/sell?area=independence');
  const frameElement = failedPage.locator('iframe').filter({ visible: true });
  await frameElement.scrollIntoViewIfNeeded();
  const badMap = frameElement.contentFrame();
  await badMap.getByText(/Street tiles are temporarily unavailable/).waitFor();
  await badMap.getByText('Listing addresses and prices on this map', { exact: true }).click();
  await badMap.getByRole('link', { name: '100 Example Lane · $275,000', exact: true }).waitFor();
  await failedPage.getByRole('figure', { name: mapTitle }).getByRole('link', { name: 'Open in Google Maps', exact: true }).waitFor();
  await failed.context.close();

  const noJs = await launch(false, { javaScriptEnabled: false });
  const staticPage = await noJs.context.newPage();
  await staticPage.goto(base.origin + '/housing/sell?area=independence');
  await staticPage.getByRole('figure', { name: mapTitle }).getByRole('link', { name: 'Browse listing results', exact: true }).waitFor();
  assert.deepEqual(noJs.tiles, []);
  await noJs.context.close();

  console.log('PASS: guarded map-only listing data, price pins and keyboard selection, mobile themes, sources, tile failure and no-JS links; no map analytics');
} finally {
  await browser.close();
  for (const row of original) {
    await db.$executeRaw`UPDATE "PublicProperty" SET payload=${JSON.stringify(row.payload)}::jsonb WHERE "mlsId"=${row.id}`;
  }
  await db.$disconnect();
}
