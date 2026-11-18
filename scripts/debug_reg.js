const puppeteer = require('puppeteer-core');
const path = require('path');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new'
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
  await page.waitForSelector('input[type="password"]');
  const userInputs = await page.$$('input[type="text"], input[name="username"], input[placeholder*="tên"]');
  await userInputs[0].type('admin');
  const passInput = await page.$('input[type="password"]');
  await passInput.type('Admin@123');
  const submitBtn = await page.$('button[type="submit"]');
  await submitBtn.click();
  await new Promise(r => setTimeout(r, 2000));

  // Vào Duyệt Giải Trình
  const btns = await page.$$('aside button');
  for (const b of btns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.includes('Duyệt Giải Trình')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));

  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'debug_regularization_page.png') });
  console.log('✅ Captured debug_regularization_page.png');

  await browser.close();
})();

