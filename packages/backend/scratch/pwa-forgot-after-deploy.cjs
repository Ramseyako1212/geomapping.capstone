const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const outDir = path.join(__dirname, 'pwa-forgot-smoke');
const origin = 'https://washqueue.online';

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const token = jwt.sign(
    {
      email: 'justme@gmail.com',
      type: 'password_reset',
      timestamp: Date.now(),
      pwdFp: 'ocgxfKYcje0C',
    },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const api = [];
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/forgot-password') || res.url().includes('/api/auth/reset-password')) {
      let body = '';
      try {
        body = (await res.text()).slice(0, 300);
      } catch {}
      api.push({ status: res.status(), url: res.url().replace(/reset-password\/.*/, 'reset-password/<token>'), body });
    }
  });

  await page.goto(`${origin}/#/forgot-password`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: path.join(outDir, '10-forgot.png') });
  const forgotUrl = page.url();

  await page.mouse.click(206, 218);
  await page.waitForTimeout(300);
  await page.keyboard.type('justme@gmail.com', { delay: 15 });
  await page.mouse.click(206, 318);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(outDir, '11-forgot-after-submit.png') });

  await page.goto(`${origin}/#/reset-password?token=${encodeURIComponent(token)}`, {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(9000);
  const resetUrl = page.url();
  await page.screenshot({ path: path.join(outDir, '12-reset-with-token.png') });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(7000);
  await page.mouse.click(310, 175);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, '13-owner-login.png') });

  await browser.close();
  console.log(JSON.stringify({ forgotUrl, resetUrl, api }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
