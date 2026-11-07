const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage();
  const api = [];
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/forgot-password')) {
      api.push({ status: res.status(), body: (await res.text()).slice(0, 250) });
    }
  });
  await page.goto('https://washqueue.online/#/forgot-password', {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(7000);
  await page.evaluate(() => {
    const el = document.querySelector('flt-semantics-placeholder');
    if (el) el.click();
  });
  await page.waitForTimeout(1500);
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')),
  );
  console.log('labels', labels);
  const textboxes = page.getByRole('textbox');
  console.log('textbox_count', await textboxes.count());
  if ((await textboxes.count()) > 0) {
    await textboxes.first().click({ force: true });
    await textboxes.first().fill('justme@gmail.com');
  }
  const send = page.getByRole('button', { name: /send reset link/i });
  console.log('send_count', await send.count());
  if ((await send.count()) > 0) {
    await send.click({ force: true });
  } else {
    const all = page.locator('[role=button], button');
    const n = await all.count();
    for (let i = 0; i < n; i++) {
      console.log('btn', i, await all.nth(i).getAttribute('aria-label'));
    }
  }
  await page.waitForTimeout(5000);
  console.log('api', api);
  await page.screenshot({
    path: path.join(__dirname, 'pwa-forgot-smoke/14-after-a11y-submit.png'),
    fullPage: true,
  });
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
