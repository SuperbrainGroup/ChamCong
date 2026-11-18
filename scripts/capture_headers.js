const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.resolve(__dirname, 'screenshots');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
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

  // 1. Dashboard
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'synced_header_dashboard.png') });
  console.log('✅ Captured synced_header_dashboard.png');

  // Helper navigate
  async function clickNav(text) {
    const btns = await page.$$('aside button');
    for (const b of btns) {
      const t = await page.evaluate(el => el.textContent, b);
      if (t.includes(text)) {
        await b.click();
        await new Promise(r => setTimeout(r, 800));
        return true;
      }
    }
    return false;
  }

  // 2. Nghỉ phép
  if (await clickNav('Quản Lý Nghỉ Phép')) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'synced_header_leave.png') });
    console.log('✅ Captured synced_header_leave.png');
  }

  // 3. Nhân sự
  if (await clickNav('Danh Mục Nhân Sự')) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'synced_header_employees.png') });
    console.log('✅ Captured synced_header_employees.png');
  }

  // 4. Lịch làm việc
  if (await clickNav('Lịch Làm Việc')) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'synced_header_calendar.png') });
    console.log('✅ Captured synced_header_calendar.png');
  }

  // 5. Tham số
  if (await clickNav('Cấu Hình Tham Số')) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'synced_header_parameters.png') });
    console.log('✅ Captured synced_header_parameters.png');
  }

  await browser.close();
  console.log('ALL SCREENSHOTS CAPTURED SUCCESSFULLY!');
})();

