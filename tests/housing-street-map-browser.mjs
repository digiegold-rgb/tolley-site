import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PrismaClient } from '@prisma/client';

const base = new URL(process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059');
const testDB = new URL(process.env.DATABASE_URL || 'postgresql://invalid');
if (base.origin !== 'http://127.0.0.1:3059' || !testDB.href.startsWith('postgresql://postgres@127.0.0.1:55473/')) {
  throw new Error('Use the isolated localhost property fixture and dedicated test database');
}

const samplePoints = [
  [39.085, -94.368], [39.085, -94.368], // Two units sharing the same point.
  ...Array.from({ length: 15 }, (_, i) => [39.102 + Math.floor(i / 5) * .0022, -94.330 + (i % 5) * .0022]),
  [39.150, -94.366], [39.041, -94.402],
];
const pinFixture = samplePoints.map(([latitude, longitude], index) => ({
  id: `HMSTEST${String(index).padStart(3, '0')}`, address: `${100 + index} Example Lane`, coordinates: { latitude, longitude },
}));
const tileImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const mapTitle = 'Independence, MO street map';
const db = new PrismaClient();
const original = [];
let originalCheckedAt;
const browser = await chromium.launch();

try {
  for (const fixture of pinFixture) {
    const [row] = await db.$queryRaw`SELECT payload FROM "PublicProperty" WHERE "mlsId"=${fixture.id}`;
    assert.equal(row?.payload?.address, fixture.address, 'Run the synthetic public-property integration seed first');
    original.push({ id: fixture.id, payload: row.payload });
    const json = JSON.stringify({ ...row.payload, coordinates: fixture.coordinates });
    await db.$executeRaw`UPDATE "PublicProperty" SET payload=${json}::jsonb WHERE "mlsId"=${fixture.id}`;
  }

  const [feed] = await db.$queryRaw`SELECT "checkedAt", "available" FROM "PublicPropertyFeed" WHERE id='heartland'`;
  assert.equal(feed?.available, true, 'Run the synthetic public-property integration seed first');
  originalCheckedAt = feed.checkedAt;
  await db.$executeRaw`UPDATE "PublicPropertyFeed" SET "checkedAt"=NOW() WHERE id='heartland'`;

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
        if (allowTiles === "live") return intercepted.continue();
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

  if (process.env.HOUSING_MAP_LIVE_TILE_PREVIEW === '1') {
    // A single initial viewport only. Never use real tiles for automated pan or zoom.
    const { context } = await launch('live', { viewport: { width: 390, height: 850 }, colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto(base.origin + '/housing/map?area=independence');
    await page.locator('.leaflet-tile-loaded').first().waitFor();
    await page.locator('.housing-street-cluster').first().waitFor();
    await page.locator('.housing-street-stage').screenshot({ path: '/tmp/housing-cluster-mobile-preview.png' });
    await context.close();
  }

  for (const [path, width, scheme] of [
    ['/housing?area=independence', 1280, 'light'],
    ['/housing/sell?area=independence', 390, 'dark'],
  ]) {
    const { context, mapAnalytics, tiles } = await launch(true, {
      viewport: { width, height: 850 },
      colorScheme: scheme,
      reducedMotion: width < 500 ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    await page.goto(base.origin + path);
    const parent = page.getByRole('figure', { name: mapTitle });
    await parent.getByRole('link', { name: 'Open in Google Maps', exact: true }).waitFor();
    const iframe = parent.locator('iframe');
    const frame = iframe.contentFrame();
    await iframe.scrollIntoViewIfNeeded();
    const markers = frame.locator('.leaflet-marker-icon');
    const groups = frame.getByRole('button', { name: /^Show \d+ homes$/ });
    await groups.first().waitFor();
    await frame.locator('.leaflet-tile-loaded').first().waitFor();
    assert.ok(tiles.length > 0);
    assert.equal(await frame.locator('.housing-street-viewport').evaluate(node => node.classList.contains('leaflet-fade-anim')), width >= 500);
    const before = await markers.count();
    assert.ok(before < pinFixture.length, 'Dense neighborhoods render fewer markers than homes');
    assert.equal(await markers.evaluateAll(nodes => nodes.reduce((total, node) => {
      const count = node.textContent?.match(/^(\d+) homes$/);
      return total + (count ? Number(count[1]) : 1);
    }, 0)), pinFixture.length, 'Every eligible point is represented by a priced pin or in a group');
    assert.equal(await markers.evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect());
      return boxes.some((a, i) => boxes.some((b, j) => j > i &&
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    }), false, 'Initial map labels do not overlap');
    assert.match(await frame.locator('.leaflet-control-attribution').innerText(), /© OpenStreetMap contributors/);
    assert.match(await frame.getByText(/Heartland MLS as distributed by MLS GRID.*Feed checked/).innerText(), /Feed checked/);
    assert.equal(await frame.getByRole('img', { name: 'Heartland MLS', exact: true }).count(), 1);
    assert.equal(await frame.getByRole('img', { name: 'MLS GRID', exact: true }).count(), 1);

    const labels = await groups.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('aria-label')?.match(/\d+/)?.[0])));
    const largest = Math.max(...labels);
    assert.ok(largest > 2);
    await frame.getByRole('button', { name: `Show ${largest} homes`, exact: true }).first().focus();
    await page.keyboard.press('Enter');
    const group = frame.getByRole('region', { name: 'Selected map group' });
    await group.getByText(`${largest} homes in this map group`, { exact: true }).waitFor();
    assert.equal(await group.getByText(/Listed by Example Listing Brokerage/).count(), largest);
    await markers.nth(before).waitFor();
    assert.ok(await frame.locator('.housing-street-pin:not(.housing-street-cluster)').count() > 1, 'Zoom reveals individual compact price pins');
    assert.match(await frame.locator('.housing-street-pin:not(.housing-street-cluster)').first().innerText(), /\$275k/);

    await frame.getByText('Listing addresses and prices on this map', { exact: true }).click();
    await frame.getByRole('button', { name: 'Show on map 100 Example Lane', exact: true }).click();
    const selected = frame.getByRole('link', { name: 'View listing', exact: true });
    await selected.waitFor();
    assert.equal(await selected.getAttribute('href'), '/housing/property/HMSTEST000');
    assert.equal(await selected.getAttribute('target'), '_top');
    assert.match(await frame.locator('.housing-street-selected').innerText(), /\$275,000/);
    assert.match(await frame.locator('.housing-street-selected').innerText(), /Example Listing Brokerage/);
    const duplicateGroup = frame.getByRole('button', { name: 'Show 2 homes', exact: true });
    await duplicateGroup.focus();
    await page.keyboard.press('Space');
    await group.getByRole('button', { name: '101 Example Lane · $275,000', exact: true }).click();
    await selected.waitFor();
    assert.equal(await selected.getAttribute('href'), '/housing/property/HMSTEST001');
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

  console.log('PASS: dense 19-home maps, exact-location groups, keyboard zoom, compact prices, full list access, tile failure, no-JS links and map privacy');
} finally {
  await browser.close();
  for (const row of original) {
    await db.$executeRaw`UPDATE "PublicProperty" SET payload=${JSON.stringify(row.payload)}::jsonb WHERE "mlsId"=${row.id}`;
  }
  if (originalCheckedAt) await db.$executeRaw`UPDATE "PublicPropertyFeed" SET "checkedAt"=${originalCheckedAt} WHERE id='heartland'`;
  await db.$disconnect();
}
