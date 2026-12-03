import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL(process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059');
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(base.hostname)) {
  throw new Error('Use only the isolated local housing app');
}
const registry = JSON.parse(readFileSync(new URL('../lib/housing-areas.json', import.meta.url), 'utf8'));
const preferenceCookie = 'tolley_housing_area';
const fakeLatitude = '39.000123';
const fakeLongitude = '-94.999123';
const ignoredAddress = '999 Synthetic Test Lane';

function geo(city = 'Kansas%20City', state = 'MO', country = 'US') {
  return {
    'x-vercel-ip-city': city,
    'x-vercel-ip-country-region': state,
    'x-vercel-ip-country': country,
    'x-vercel-ip-latitude': fakeLatitude,
    'x-vercel-ip-longitude': fakeLongitude,
  };
}

const browser = await chromium.launch();
try {
  async function contextFor({ geoHeaders, ...options } = {}) {
    const context = await browser.newContext({ extraHTTPHeaders: geoHeaders, ...options });
    await context.route('**/*', interception => {
      const request = interception.request();
      return new URL(request.url()).origin === base.origin && request.method() === 'GET'
        ? interception.continue()
        : interception.abort();
    });
    await context.addInitScript(() => {
      window.housingLocationRequests = 0;
      for (const name of ['getCurrentPosition', 'watchPosition']) {
        Object.defineProperty(navigator.geolocation, name, {
          value() {
            window.housingLocationRequests++;
            throw new Error('Unexpected request for precise visitor location');
          },
        });
      }
    });
    return context;
  }

  const picker = page => page.getByRole('region', { name: 'Choose your housing area', exact: true });
  const currentArea = page => picker(page).getByText(/^Your area:/);
  const popular = page => picker(page).getByRole('navigation', { name: 'Popular Kansas City areas', exact: true });
  const visit = async (page, path) => {
    const response = await page.goto(new URL(path, base).href);
    assert.equal(response.status(), 200, path);
    return response;
  };

  async function assertArea(page, id) {
    const area = registry.areas.find(entry => entry.id === id);
    assert.ok(area, id);
    const label = `${area.name}, ${area.state}`;
    await picker(page).getByText(`Your area: ${label}`, { exact: true }).waitFor();
    const map = page.locator('figure, section').filter({has:page.locator('iframe[title="'+label+' street map"]')}).last();
    const frame = map.getByTitle(label+' street map',{exact:true});
    await frame.waitFor({state:'attached'});
    const embedded=new URL(await frame.getAttribute('src'),base);
    assert.equal(embedded.origin,base.origin);
    assert.equal(embedded.pathname,'/housing/map');
    assert.deepEqual([...embedded.searchParams],[['area',id]]);
    assert.equal(await frame.getAttribute('loading'),'lazy');
    const href = new URL(await map.getByRole('link', { name: 'Open in Google Maps', exact: true }).getAttribute('href'));
    assert.equal(href.origin, 'https://www.google.com');
    assert.equal(href.searchParams.get('api'), '1');
    assert.equal(href.searchParams.get('map_action'), 'map');
    assert.equal(href.searchParams.get('center'), `${area.latitude},${area.longitude}`);
    for (const token of [fakeLatitude, fakeLongitude, ignoredAddress]) {
      assert.ok(!(await map.innerText()).includes(token));
      assert.ok(!decodeURIComponent(href.href).includes(token));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    return label;
  }

  async function assertBuyerHero(page) {
    const rate=page.getByRole('region',{name:'National 30-year fixed mortgage rate'});
    await rate.waitFor();
    const value=await rate.locator('.housing-rate-number').innerText();
    if (value==='Unavailable') {
      assert.equal(await rate.locator('time').count(),0);
      assert.doesNotMatch(await rate.innerText(),/percentage points|previous reading/i);
    } else {
      assert.match(value,/^\d+(?:\.\d{2})%$/);
      assert.ok(await rate.locator('time').getAttribute('datetime'));
    }
    assert.equal(await rate.getByRole('link',{name:'Freddie Mac via FRED'}).getAttribute('href'),'https://fred.stlouisfed.org/series/MORTGAGE30US');
    const accent=page.locator('.housing-season');
    await accent.waitFor();
    assert.equal(await accent.getAttribute('aria-hidden'),'true');
    assert.equal(await accent.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  }

  async function assertInitialHtml(context, path, expected) {
    const response = await context.request.get(new URL(path, base).href, { maxRedirects: 0 });
    assert.equal(response.status(), 200, path);
    const html = (await response.text()).replace(/<!--.*?-->/gs, '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    assert.ok(html.includes(`Your area: ${expected}`), `Initial HTML should show ${expected} on ${path}`);
  }

  for (const [geoHeaders, expected] of [
    [geo('Kansas%20City', 'MO'), 'Kansas City, MO'],
    [geo('Kansas%20City', 'KS'), 'Kansas City, KS'],
    [geo('Kansas%20City', 'MO', 'CA'), 'Independence, MO'],
    [geo('Kansas%20City', 'IL'), 'Independence, MO'],
    [geo('Dallas', 'TX'), 'Independence, MO'],
    [geo('%E0%A4%A', 'MO'), 'Independence, MO'],
  ]) {
    const context = await contextFor({ geoHeaders });
    await assertInitialHtml(context, '/housing', expected);
    await context.close();
  }

  const desktop = await contextFor({ geoHeaders: geo(), viewport: { width: 1280, height: 900 } });
  const page = await desktop.newPage();
  await desktop.addCookies([{ name: preferenceCookie, value: 'olathe', url: base.origin + '/' }]);
  await assertInitialHtml(desktop, '/housing', 'Olathe, KS');
  await assertInitialHtml(desktop, '/housing?area=liberty', 'Liberty, MO');
  await assertInitialHtml(desktop, '/housing?area=not-a-city', 'Olathe, KS');
  await visit(page, '/housing?' + new URLSearchParams({ area: 'liberty', address: ignoredAddress }));
  await assertArea(page, 'liberty');
  const find = new URL(await page.getByRole('link', { name: 'Find homes in Liberty', exact: true }).getAttribute('href'), base);
  assert.equal(find.pathname, '/housing/search');
  assert.equal(find.searchParams.get('query'), 'Liberty');
  assert.equal(find.searchParams.get('state'), 'MO');
  assert.equal(await page.getByRole('link', { name: 'Sell my home', exact: true }).getAttribute('href'), '/housing/sell?area=liberty');
  assert.equal((await desktop.cookies()).find(cookie => cookie.name === preferenceCookie)?.value, 'olathe', 'A share link should not remember itself');
  await assertBuyerHero(page);
  const desktopTheme = page.getByLabel('Housing color theme');
  await desktopTheme.selectOption('light');
  await popular(page).getByRole('link', { name: 'Independence', exact: true }).click();
  await assertArea(page, 'independence');
  await assertBuyerHero(page);
  assert.equal((await desktop.cookies()).find(cookie => cookie.name === preferenceCookie)?.value, 'independence');

  await picker(page).getByText('More cities & location preferences', { exact: true }).click();
  await picker(page).getByRole('combobox', { name: 'Choose any metro city', exact: true }).selectOption('raytown');
  await assertArea(page, 'raytown');
  assert.equal((await desktop.cookies()).find(cookie => cookie.name === preferenceCookie)?.value, 'raytown');

  await visit(page, '/housing/sell?' + new URLSearchParams({ address: ignoredAddress }));
  await assertArea(page, 'raytown');
  assert.equal(await page.getByLabel('Property street address and city', { exact: true }).inputValue(), '');
  assert.match(await picker(page).innerText(), /Remembered on this device/);
  await picker(page).getByText('More cities & location preferences', { exact: true }).click();
  await picker(page).getByRole('button', { name: 'Forget saved area', exact: true }).click();
  await assertArea(page, 'kansas-city-mo');
  assert.equal(await page.getByLabel('Property street address and city', { exact: true }).inputValue(), '');
  assert.equal((await desktop.cookies()).some(cookie => cookie.name === preferenceCookie), false);
  assert.match(await picker(page).innerText(), /Suggested from approximate network location/);
  assert.equal(await page.evaluate(() => window.housingLocationRequests), 0);
  await desktop.close();

  for (const [width, scheme, area] of [[320, 'light', 'kansas-city-ks'], [390, 'dark', 'overland-park']]) {
    const context = await contextFor({ viewport: { width, height: 860 }, hasTouch: true, isMobile: true, colorScheme: scheme, reducedMotion: 'reduce' });
    const mobile = await context.newPage();
    await visit(mobile, '/housing/sell?area=' + area);
    await assertArea(mobile, area);
    await mobile.getByLabel('Housing color theme').selectOption(scheme);
    await mobile.locator(`#housing-frame[data-housing-theme="${scheme}"]`).waitFor();
    assert.equal(await mobile.locator('#housing-frame').evaluate(element => getComputedStyle(element).colorScheme), scheme);
    assert.equal(await mobile.evaluate(() => window.housingLocationRequests), 0);
    await visit(mobile,'/housing?area='+area);
    await assertBuyerHero(mobile);
    const rail=popular(mobile);
    assert.equal(await rail.evaluate(el=>new Set([...el.querySelectorAll('a')].map(a=>a.offsetTop)).size),1);
    assert.ok(await rail.evaluate(el=>el.scrollWidth>el.clientWidth));
    if (area==='overland-park') {
      await mobile.waitForFunction(()=>{
        const nav=document.querySelector('.housing-area-buttons');
        const selected=nav?.querySelector('[aria-current="page"]');
        if (!nav || !selected) return false;
        const rect=selected.getBoundingClientRect(),frame=nav.getBoundingClientRect();
        return rect.left>=frame.left-1 && rect.right<=frame.right+1;
      });
      assert.equal(await mobile.evaluate(()=>window.scrollY),0);
      await rail.getByRole('link').first().focus();
      await mobile.keyboard.press('Tab');
      assert.ok(await rail.evaluate(el=>el.contains(document.activeElement)));
    }
    assert.equal(await mobile.locator('.housing-season span').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.equal(await mobile.locator('.housing-seasonal-hero .housing-primary').evaluate(el=>getComputedStyle(el).animationName),'none');
    await context.close();
  }

  const noScript = await contextFor({ javaScriptEnabled: false, geoHeaders: geo('Kansas%20City', 'KS') });
  const staticPage = await noScript.newPage();
  await visit(staticPage, '/housing');
  await picker(staticPage).getByText('Your area: Kansas City, KS', { exact: true }).waitFor();
  await picker(staticPage).getByText('More cities & location preferences', { exact: true }).click();
  await picker(staticPage).getByRole('combobox', { name: 'Choose any metro city', exact: true }).selectOption('raytown');
  assert.match(await currentArea(staticPage).innerText(), /Kansas City, KS/);
  await picker(staticPage).getByRole('button', { name: 'Show area', exact: true }).click();
  await picker(staticPage).getByText('Your area: Raytown, MO', { exact: true }).waitFor();
  assert.equal(new URL(staticPage.url()).searchParams.get('area'), 'raytown');
  assert.equal((await noScript.cookies()).some(cookie => cookie.name === preferenceCookie), false);
  await noScript.close();

  console.log('PASS: synthetic city headers, query/cookie precedence, fallbacks, picker persistence and forget, seller context, city-scoped street map embeds, national benchmark, calendar accents, reduced motion, mobile chip scrolling and themes, no precise-location requests and no-JS GET selection');
} finally {
  await browser.close();
}
