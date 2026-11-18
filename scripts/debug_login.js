const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--window-size=1440,900']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

  await page.goto('http://localhost:5173');
  await new Promise(r => setTimeout(r, 1000));

  console.log('LoginPage URL:', page.url());
  const user = await page.$('input[type="text"], input[placeholder*="tên"], input[name="username"]');
  const pass = await page.$('input[type="password"]');
  await user.type('admin');
  await pass.type('Admin@123');

  const btn = await page.$('button[type="submit"]');
  await btn.click();
  await new Promise(r => setTimeout(r, 3000));

  console.log('After submit URL:', page.url());
  const bodyText = await page.evaluate(() => document.body.innerText);
  console.log('Body Text snippet:', bodyText.substring(0, 400));
  await page.screenshot({ path: 'scripts/screenshots/debug_admin.png' });
  await browser.close();
})();

