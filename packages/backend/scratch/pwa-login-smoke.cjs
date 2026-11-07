const { chromium } = require('C:/Users/Ramsey/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');

const outDir = path.join(__dirname, 'pwa-login-smoke');
const origin = 'https://washqueue.online';

function interesting(url) {
  return /ngrok|google-sign-in|google-auth|google-web-config|google-login|\/api\/auth\/login|gsi\/client|accounts\.google|origin_not_allowed|oauth2/i.test(
    url
  );
}

function collectNames(node, acc = []) {
  if (!node) return acc;
  if (node.name) acc.push(`${node.role || 'unknown'}:${node.name}`);
  for (const child of node.children || []) collectNames(child, acc);
  return acc;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    userAgent:
      'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const logs = [];
  const net = [];

  page.on('console', (msg) => {
    const line = `[console:${msg.type()}] ${msg.text()}`;
    logs.push(line);
    console.log(line);
  });
  page.on('pageerror', (err) => {
    const line = `[pageerror] ${err.message}`;
    logs.push(line);
    console.log(line);
  });
  page.on('request', (req) => {
    if (interesting(req.url())) {
      const line = `[req] ${req.method()} ${req.url()}`;
      net.push(line);
      console.log(line);
    }
  });
  page.on('response', (res) => {
    if (interesting(res.url())) {
      const line = `[res] ${res.status()} ${res.url()}`;
      net.push(line);
      console.log(line);
    }
  });

  const result = {
    loginPage: {},
    emailApiFromPage: {},
    emailUi: {},
    googleFromLogin: {},
    googlePage: {},
    wwwRedirect: {},
    ngrokHits: [],
  };

  console.log('\n=== LOGIN PAGE ===');
  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(8000);
  result.loginPage.url = page.url();
  result.loginPage.title = await page.title();
  result.loginPage.hasFlutter = await page.evaluate(() => {
    return !!(
      document.querySelector('flt-glass-pane') ||
      document.querySelector('flutter-view') ||
      document.querySelector('canvas')
    );
  });
  try {
    const a11y = await page.accessibility.snapshot({ interestingOnly: true });
    result.loginPage.a11yNames = collectNames(a11y).slice(0, 80);
  } catch (e) {
    result.loginPage.a11yError = String(e);
  }
  await page.screenshot({ path: path.join(outDir, '01-login.png'), fullPage: true });

  console.log('\n=== EMAIL API FROM PAGE ORIGIN ===');
  result.emailApiFromPage = await page.evaluate(async () => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'not-a-real-user@example.com',
          password: 'wrongpass123',
          role: 'customer',
        }),
      });
      const text = await res.text();
      return { status: res.status, contentType: res.headers.get('content-type'), body: text };
    } catch (e) {
      return { error: String(e) };
    }
  });

  console.log('\n=== EMAIL UI SUBMIT ===');
  const semanticInputs = await page.locator('input, textarea, [contenteditable="true"]').count();
  result.emailUi.domInputs = semanticInputs;
  const ownerChip = page.getByText('OWNER', { exact: true });
  result.emailUi.hasOwnerText = await ownerChip.count();
  result.emailUi.hasCustomerText = await page.getByText('CUSTOMER', { exact: true }).count();
  result.emailUi.hasSignInText = await page.getByText('SIGN IN', { exact: true }).count();
  result.emailUi.hasGoogleText = await page.getByText('SIGN IN WITH GOOGLE', { exact: false }).count();

  const loginWait = page.waitForResponse(
    (res) => res.url().includes('/api/auth/login') && res.request().method() === 'POST',
    { timeout: 15000 }
  ).catch(() => null);

  if ((await ownerChip.count()) > 0) {
    await ownerChip.first().click({ force: true }).catch(() => {});
  }
  if (semanticInputs > 0) {
    const inputs = page.locator('input');
    await inputs.nth(0).fill('not-a-real-user@example.com');
    if ((await inputs.count()) > 1) {
      await inputs.nth(1).fill('wrongpass123');
    }
    const signIn = page.getByText('SIGN IN', { exact: true });
    if ((await signIn.count()) > 0) {
      await signIn.first().click({ force: true });
    }
  } else {
    await page.mouse.click(206, 430);
    await page.keyboard.type('not-a-real-user@example.com', { delay: 15 });
    await page.mouse.click(206, 530);
    await page.keyboard.type('wrongpass123', { delay: 15 });
    await page.mouse.click(206, 680);
  }

  const loginRes = await loginWait;
  if (loginRes) {
    result.emailUi.network = {
      status: loginRes.status(),
      url: loginRes.url(),
      body: await loginRes.text().catch(() => ''),
    };
  } else {
    result.emailUi.network = { status: null, note: 'no POST /api/auth/login observed from UI taps' };
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, '02-email-submit.png'), fullPage: true });

  console.log('\n=== GOOGLE FROM LOGIN BUTTON ===');
  await page.goto(`${origin}/#/login`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  const navPromise = page.waitForURL(/google-sign-in/, { timeout: 12000 }).catch(() => null);
  if ((await page.getByText(/SIGN IN WITH GOOGLE/i).count()) > 0) {
    await page.getByText(/SIGN IN WITH GOOGLE/i).first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(800);
    if ((await page.getByText('CUSTOMER', { exact: true }).count()) > 0) {
      await page.getByText('CUSTOMER', { exact: true }).first().click({ force: true }).catch(() => {});
    }
  } else {
    await page.mouse.click(206, 780);
    await page.waitForTimeout(800);
    await page.mouse.click(206, 620);
  }
  const googleNav = await navPromise;
  result.googleFromLogin.urlAfterClick = page.url();
  result.googleFromLogin.reachedGoogleHtml = /google-sign-in/.test(page.url());
  result.googleFromLogin.waitUrl = googleNav ? page.url() : null;
  await page.screenshot({ path: path.join(outDir, '02b-google-from-login.png'), fullPage: true });

  console.log('\n=== GOOGLE SIGN-IN PAGE ===');
  await page.goto(`${origin}/google-sign-in.html?role=customer`, {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(8000);
  result.googlePage.url = page.url();
  result.googlePage.htmlStatus = await page.locator('#status').textContent().catch(() => null);
  result.googlePage.htmlError = await page.locator('#errorBox').textContent().catch(() => null);
  result.googlePage.btnHtml = await page.locator('#googleBtn').innerHTML().catch(() => null);
  result.googlePage.hasGsi = await page.evaluate(() => !!(window.google && google.accounts && google.accounts.id));
  result.googlePage.iframes = await page.locator('iframe').evaluateAll((nodes) =>
    nodes.map((n) => n.src || n.getAttribute('src') || '')
  );
  result.googlePage.config = await page.evaluate(async () => {
    const res = await fetch('/api/auth/google-web-config', { cache: 'no-store' });
    return res.json();
  });
  result.googlePage.origin = await page.evaluate(() => window.location.origin);
  await page.screenshot({ path: path.join(outDir, '03-google-sign-in.png'), fullPage: true });

  const gsiIframe = page.frameLocator('iframe[src*="accounts.google.com"]').first();
  result.googlePage.iframeText = await gsiIframe
    .locator('body')
    .innerText()
    .catch((e) => `unreadable: ${e.message}`);

  console.log('\n=== WWW REDIRECT ===');
  const wwwPage = await context.newPage();
  try {
    await wwwPage.goto('https://www.washqueue.online/google-sign-in.html?role=customer', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await wwwPage.waitForTimeout(2000);
    result.wwwRedirect.url = wwwPage.url();
  } catch (e) {
    result.wwwRedirect.error = String(e);
    result.wwwRedirect.url = wwwPage.url();
  }
  await wwwPage.close();

  result.ngrokHits = [...logs, ...net].filter((line) => /ngrok/i.test(line));
  result.console = logs;
  result.net = net;

  console.log('\n=== RESULT JSON ===');
  console.log(JSON.stringify(result, null, 2));

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
