const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');

const outDir = path.join(__dirname, 'pwa-forgot-smoke');
const origin = 'https://washqueue.online';

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const api = [];
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/forgot-password')) {
      let body = '';
      try {
        body = (await res.text()).slice(0, 400);
      } catch {}
      api.push({ status: res.status(), body });
    }
  });

  await page.goto(`${origin}/#/forgot-password`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(8000);

  // Flutter web: click the email field (from 412x915 screenshot) then type.
  await page.mouse.click(206, 218);
  await page.waitForTimeout(400);
  await page.keyboard.type('test_cust_20260831133846@example.com', { delay: 20 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '04-forgot-typed.png') });

  await page.mouse.click(206, 318);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(outDir, '05-forgot-submitted.png') });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(7000);
  await page.mouse.click(310, 175); // OWNER role chip (right of CUSTOMER)
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, '06-login-owner.png') });
  await page.mouse.click(330, 430); // Forgot password? on owner login
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(outDir, '07-owner-forgot.png') });

  await browser.close();
  console.log(JSON.stringify({ api, shots: 'pwa-forgot-smoke' }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
