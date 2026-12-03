import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.PROPERTY_TEST_URL || 'http://127.0.0.1:3059');
if (base.protocol !== 'http:' || !['127.0.0.1','localhost'].includes(base.hostname)) {
  throw new Error('Use only the isolated local housing app');
}

const route = '/housing/agents';
const guide = 'https://www.tolley.io/housing/agents';
const connector = 'https://www.tolley.io/api/property-mcp';
const providers = [
  ['chatgpt', 'ChatGPT', 'https://chatgpt.com/plugins', 'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt'],
  ['claude', 'Claude', 'https://claude.ai/customize/connectors', 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp'],
  ['gemini', 'Gemini', 'https://gemini.google.com/apps', 'https://support.google.com/gemini/answer/17209137?hl=en'],
  ['grok', 'Grok', 'https://grok.com/connectors', 'https://docs.grok.com/grok/connectors'],
  ['perplexity', 'Perplexity', 'https://www.perplexity.ai/computer/plugins', 'https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors'],
];

const browser = await chromium.launch();
try {
  async function localContext(options = {}) {
    const context = await browser.newContext(options);
    await context.route('**/*', interception => {
      const request = interception.request();
      return new URL(request.url()).origin === base.origin && request.method() === 'GET'
        ? interception.continue()
        : interception.abort();
    });
    return context;
  }

  function appNav(page) {
    return page.getByRole('navigation', { name: 'AI app setup' });
  }

  async function assertNoOverflow(page) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await appNav(page).getByRole('link').evaluateAll(links =>
      links.every(link => link.scrollWidth <= link.clientWidth)), true, 'App labels fit inside their cards');
  }

  async function assertGuide(page, provider) {
    const [id, name, setup, instructions] = provider;
    await page.getByRole('heading', { name: `2. Set up ${name}`, exact: true }).waitFor();
    assert.equal(await appNav(page).locator('a[aria-current="page"]').count(), 1);
    assert.equal(await appNav(page).getByRole('link', { name, exact: true }).getAttribute('aria-current'), 'page');
    assert.equal(new URL(page.url()).searchParams.get('app'), id);
    const setupLink = page.getByRole('link', { name: `Open ${name} setup in a new tab`, exact: true });
    assert.equal(await setupLink.getAttribute('href'), setup);
    assert.equal(await setupLink.getAttribute('target'), '_blank');
    assert.equal(await page.getByRole('link', { name: `Official ${name} instructions`, exact: true }).getAttribute('href'), instructions);
    assert.equal(await page.locator('#setup ol li').count(), 3);
    await assertNoOverflow(page);
  }

  const desktop = await localContext({
    viewport: { width: 1280, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    colorScheme: 'light',
  });
  const page = await desktop.newPage();
  assert.equal((await page.goto(new URL(route, base).href)).status(), 200);
  await page.getByRole('heading', { name: 'Connect your assistant', exact: true }).waitFor();
  await page.getByRole('heading', { name: '2. Add the connection', exact: true }).waitFor();
  await page.waitForFunction(() => {
    const themePicker = document.querySelector('.housing-theme-label select');
    return themePicker && !themePicker.disabled;
  });
  assert.equal(await appNav(page).locator('a[aria-current]').count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Call Jared', exact: true }).getAttribute('href'), 'tel:+19132833826');

  async function copy(label, confirmation, expected) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByText(confirmation, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected);
  }

  await copy('Copy setup link', 'Setup link copied. Send it by text or email.', guide);
  const firstOption = appNav(page).getByRole('link', { name: 'ChatGPT', exact: true });
  await firstOption.focus();
  await page.keyboard.press('Tab');
  const secondOption = appNav(page).getByRole('link', { name: 'Claude', exact: true });
  assert.equal(await secondOption.evaluate(element => element === document.activeElement), true);
  assert.notEqual(await secondOption.evaluate(element => getComputedStyle(element).outlineStyle), 'none');
  await page.keyboard.press('Enter');
  await assertGuide(page, providers[1]);

  for (const provider of providers) {
    await appNav(page).getByRole('link', { name: provider[1], exact: true }).click();
    await assertGuide(page, provider);
  }

  const selectedGuide = guide + '?app=perplexity';
  const invite = `Explore Kansas City homes with the AI app you already use. Choose your app and follow the short setup here: ${selectedGuide}\n\nUse your own email to sign in, then approve the read-only connection. Ask about homes, estimated monthly costs, and the places you travel to. You can call Jared at 913-283-3826 for help.`;
  await copy('Copy connector URL', 'Connector URL copied.', connector);
  await copy('Copy setup link', 'Setup link copied. Send it by text or email.', selectedGuide);
  await copy('Copy invitation', 'Invitation copied. Paste it into your message.', invite);
  const starter = await page.locator('#housing-starter-prompt').textContent();
  assert.match(starter, /search matching homes.*show the listing sources and dates/);
  await copy('Copy first message', 'First message copied. Paste it into your connected chat.', starter);
  for (const [label, protocol] of [['Draft email', 'mailto:'], ['Draft text', 'sms:']]) {
    const href = new URL(await page.getByRole('link', { name: label, exact: true }).getAttribute('href'));
    assert.equal(href.protocol, protocol);
    assert.equal(href.searchParams.get('body'), invite);
  }

  const theme = page.getByLabel('Housing color theme');
  await theme.selectOption('dark');
  await page.locator('#housing-frame[data-housing-theme="dark"]').waitFor();
  assert.equal(await page.locator('#housing-frame').evaluate(element => getComputedStyle(element).colorScheme), 'dark');
  await desktop.close();

  for (const width of [320, 390]) {
    const mobile = await localContext({
      viewport: { width, height: 850 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'dark',
    });
    await mobile.addInitScript(() => {
      Object.defineProperty(Clipboard.prototype, 'writeText', {
        value: async () => { throw new DOMException('Clipboard blocked for test', 'NotAllowedError'); },
      });
    });
    const phone = await mobile.newPage();
    assert.equal((await phone.goto(new URL(route + '?app=perplexity', base).href)).status(), 200);
    await assertGuide(phone, providers[4]);
    const mobileTheme = phone.getByLabel('Housing color theme');
    await mobileTheme.selectOption('light');
    await phone.locator('#housing-frame[data-housing-theme="light"]').waitFor();
    assert.equal(await phone.locator('#housing-frame').evaluate(element => getComputedStyle(element).colorScheme), 'light');
    await phone.getByRole('button', { name: 'Copy setup link', exact: true }).click();
    await phone.getByText('Select and copy the text below.', { exact: true }).waitFor();
    assert.equal(await phone.getByLabel('Invitation to copy').inputValue(), selectedGuide);
    await appNav(phone).getByRole('link', { name: 'Gemini', exact: true }).click();
    await assertGuide(phone, providers[2]);
    await phone.locator('#housing-frame[data-housing-theme="light"]').waitFor();
    await mobile.close();
  }

  const noScript = await localContext({ javaScriptEnabled: false });
  const htmlPage = await noScript.newPage();
  await htmlPage.goto(new URL(route + '?app=unsupported', base).href);
  await htmlPage.getByRole('heading', { name: '2. Add the connection', exact: true }).waitFor();
  await appNav(htmlPage).getByRole('link', { name: 'Grok', exact: true }).click();
  await assertGuide(htmlPage, providers[3]);
  assert.equal(await htmlPage.getByLabel('Connector URL').inputValue(), connector);
  assert.match(await htmlPage.getByRole('heading', { name: '3. Sign in, approve, and start chatting' }).textContent(), /Sign in/);
  await noScript.close();
  console.log('PASS: five app guides; keyboard selection; clipboard share, invite, connector and prompt; draft destinations; mobile themes and fallback; server-rendered no-JS links.');
} finally {
  await browser.close();
}
