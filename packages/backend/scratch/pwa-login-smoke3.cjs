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
  const posts = [];
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/login') && res.request().method() === 'POST') {
      posts.push({
        status: res.status(),
        body: await res.text().catch(() => ''),
        url: res.url(),
      });
    }
  });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(7000);
  await page.mouse.click(310, 255); // OWNER
  await page.waitForTimeout(250);
  await page.mouse.click(206, 348); // EMAIL
  await page.waitForTimeout(200);
  await page.keyboard.type('not-a-real-user@example.com', { delay: 10 });
  await page.mouse.click(206, 448); // PASSWORD
  await page.waitForTimeout(200);
  await page.keyboard.type('wrongpass123', { delay: 10 });
  await page.waitForTimeout(400);
  await page.mouse.click(206, 595); // SIGN IN
  await page.waitForTimeout(4000);
  if (posts.length === 0) {
    await page.mouse.click(206, 575);
    await page.waitForTimeout(2500);
  }
  if (posts.length === 0) {
    await page.mouse.click(206, 615);
    await page.waitForTimeout(2500);
  }
  await page.screenshot({ path: path.join(outDir, '08-email-signin.png'), fullPage: true });

  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  const nav = page.waitForURL(/google-sign-in/, { timeout: 20000 }).catch(() => null);
  await page.mouse.click(206, 665); // SIGN IN WITH GOOGLE
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(outDir, '09-google-sheet.png'), fullPage: true });
  await page.mouse.click(80, 745); // CUSTOMER on sheet
  await page.waitForTimeout(1500);
  if (!/google-sign-in/.test(page.url())) {
    await page.mouse.click(80, 720);
    await page.waitForTimeout(4000);
  }
  await nav;
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(outDir, '10-google-after-role.png'), fullPage: true });

  console.log(
    JSON.stringify(
      {
        emailPosts: posts,
        googleUrl: page.url(),
      },
      null,
      2
    )
  );
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
