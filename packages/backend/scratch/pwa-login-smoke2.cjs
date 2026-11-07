const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');

const outDir = path.join(__dirname, 'pwa-login-smoke');
const origin = 'https://washqueue.online';

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    userAgent:
      'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const logs = [];
  const loginPosts = [];
  const ngrok = [];

  page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
  page.on('request', (req) => {
    if (/ngrok/i.test(req.url())) ngrok.push(req.url());
  });
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/login') && res.request().method() === 'POST') {
      loginPosts.push({
        status: res.status(),
        url: res.url(),
        body: await res.text().catch(() => ''),
      });
    }
  });

  const result = {};

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(7000);

  // Owner chip, email, password, SIGN IN — coordinates from 412x915 screenshot.
  await page.mouse.click(310, 255);
  await page.waitForTimeout(300);
  await page.mouse.click(206, 348);
  await page.waitForTimeout(200);
  await page.keyboard.type('not-a-real-user@example.com', { delay: 12 });
  await page.mouse.click(206, 448);
  await page.waitForTimeout(200);
  await page.keyboard.type('wrongpass123', { delay: 12 });
  const loginWait = page
    .waitForResponse(
      (res) => res.url().includes('/api/auth/login') && res.request().method() === 'POST',
      { timeout: 12000 }
    )
    .catch(() => null);
  await page.mouse.click(206, 548);
  const loginRes = await loginWait;
  result.emailUi = {
    status: loginRes ? loginRes.status() : null,
    body: loginRes ? await loginRes.text().catch(() => '') : null,
    posts: loginPosts,
  };
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outDir, '04-email-owner-submit.png'), fullPage: true });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  const nav = page.waitForURL(/google-sign-in/, { timeout: 15000 }).catch(() => null);
  await page.mouse.click(206, 618); // SIGN IN WITH GOOGLE
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, '05-google-sheet.png'), fullPage: true });
  await page.mouse.click(120, 760); // CONTINUE AS CUSTOMER
  await nav;
  await page.waitForTimeout(4000);
  result.googleFromLogin = {
    url: page.url(),
    reachedHtml: /google-sign-in/.test(page.url()),
  };
  await page.screenshot({ path: path.join(outDir, '06-after-google-role.png'), fullPage: true });

  await page.goto(`${origin}/google-sign-in.html?role=customer`, {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(7000);
  result.googlePage = {
    url: page.url(),
    status: await page.locator('#status').textContent(),
    error: await page.locator('#errorBox').textContent(),
    hasGsi: await page.evaluate(() => !!(window.google && google.accounts && google.accounts.id)),
    styleCspBlocked: logs.some((l) => /gsi\/style/i.test(l) && /Content Security Policy/i.test(l)),
    originNotAllowed: logs.some((l) => /origin is not allowed/i.test(l)),
    ngrok,
  };
  await page.screenshot({ path: path.join(outDir, '07-google-sign-in-after-fix.png'), fullPage: true });

  const gsiJs = await page.evaluate(async () => {
    const res = await fetch('/google-sign-in.js', { cache: 'no-store' });
    const text = await res.text();
    return {
      hasNgrok: /ngrok/i.test(text),
      hasOriginHelp: /Authorized JavaScript origins/.test(text),
      fedcmOff: /use_fedcm_for_button:\s*false/.test(text),
    };
  });
  result.gsiJs = gsiJs;
  result.consoleHits = logs.filter((l) => /origin|ngrok|CSP|401|gsi/i.test(l)).slice(0, 40);
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
