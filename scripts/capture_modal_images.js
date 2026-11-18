const puppeteer = require('puppeteer-core');
const path = require('path');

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

  async function clickNav(text) {
    const btns = await page.$$('aside button');
    for (const b of btns) {
      const t = await page.evaluate(el => el.textContent, b);
      if (t.includes(text)) {
        await b.click();
        await new Promise(r => setTimeout(r, 1200));
        return true;
      }
    }
    return false;
  }

  // 1. Duyệt Giải Trình -> Mở modal xem đơn giải trình đã duyệt
  console.log('Navigating to Duyệt Giải Trình...');
  await clickNav('Duyệt Giải Trình');
  await new Promise(r => setTimeout(r, 1500));

  // Click card Đã duyệt
  const divs = await page.$$('div');
  for (const d of divs) {
    const t = await page.evaluate(el => el.textContent, d);
    if (t.includes('Đã duyệt') && t.includes('yêu cầu')) {
      await d.click();
      await new Promise(r => setTimeout(r, 800));
      break;
    }
  }

  // Click nút Paperclip hoặc nút Eye trong table
  const tableEyeBtn = await page.$('table tbody tr button');
  if (tableEyeBtn) {
    await tableEyeBtn.click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_approved_regularization_with_image.png') });
    console.log('✅ Captured test_approved_regularization_with_image.png');
    const closeBtn = await page.$('button.btn-close, button[title="Đóng"]');
    if (closeBtn) await closeBtn.click();
    await new Promise(r => setTimeout(r, 500));
  }

  // 2. Quản lý nghỉ phép -> Mở modal xem đơn nghỉ phép đã duyệt
  console.log('Navigating to Quản Lý Nghỉ Phép...');
  await clickNav('Quản Lý Nghỉ Phép');
  await new Promise(r => setTimeout(r, 1500));

  // Chuyển filter sang "Tất cả" hoặc "Đã duyệt"
  const btns = await page.$$('button');
  for (const b of btns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.trim() === 'Tất cả') {
      await b.click();
      await new Promise(r => setTimeout(r, 1200));
      break;
    }
  }

  // Click nút xem ảnh ở bảng
  const paperclipBtn = await page.$('table tbody tr button');
  if (paperclipBtn) {
    await paperclipBtn.click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_approved_leave_with_image.png') });
    console.log('✅ Captured test_approved_leave_with_image.png');
  }

  await browser.close();
  console.log('DONE!');
})();

