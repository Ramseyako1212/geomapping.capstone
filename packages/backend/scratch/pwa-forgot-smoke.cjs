const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');

const outDir = path.join(__dirname, 'pwa-forgot-smoke');
const origin = 'https://washqueue.online';

function post(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = JSON.stringify(body);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () =>
          resolve({ status: res.statusCode, body: d, acao: res.headers['access-control-allow-origin'] }),
        );
      },
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
  });
  const page = await context.newPage();
  const result = {};

  const apis = {};
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/forgot-password')) {
      apis.forgot = { status: res.status(), url: res.url() };
      try {
        apis.forgot.body = (await res.text()).slice(0, 300);
      } catch {}
    }
  });

  await page.goto(`${origin}/#/forgot-password`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(8000);
  result.directForgot = {
    url: page.url(),
    title: await page.title(),
    bodyText: (await page.locator('body').innerText().catch(() => '')).slice(0, 800),
  };
  await page.screenshot({ path: path.join(outDir, '01-forgot-hash.png'), fullPage: true });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  result.login = {
    url: page.url(),
    bodyText: (await page.locator('body').innerText().catch(() => '')).slice(0, 800),
  };
  await page.screenshot({ path: path.join(outDir, '02-login.png'), fullPage: true });

  await page.goto(`${origin}/#/reset-password?token=not-real`, {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(6000);
  result.reset = {
    url: page.url(),
    bodyText: (await page.locator('body').innerText().catch(() => '')).slice(0, 800),
  };
  await page.screenshot({ path: path.join(outDir, '03-reset-hash.png'), fullPage: true });

  result.apiCustomer = await post(`${origin}/api/auth/forgot-password`, {
    email: 'test_cust_20260831133846@example.com',
    app: 'mobile',
    redirect_base: origin,
  });
  result.apiOwner = await post(`${origin}/api/auth/forgot-password`, {
    email: 'justme@gmail.com',
    app: 'mobile',
    redirect_base: origin,
  });
  result.pageForgotApi = apis;

  await browser.close();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
