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

  // Click trigger của TeamSwitcher
  const triggerBtn = await page.$('aside > div:first-child button');
  if (triggerBtn) {
    console.log('Clicking triggerBtn...');
    await triggerBtn.click();
    await new Promise(r => setTimeout(r, 600));

    // Tìm trong toàn trang các button có text "Toán Trí Tuệ Superbrain Việt Nam"
    const allBtns = await page.$$('button');
    for (const b of allBtns) {
      const txt = await page.evaluate(el => el.textContent, b);
      if (txt.includes('Toán Trí Tuệ Superbrain Việt Nam')) {
        console.log('Found SUPERBRAIN button, clicking it!');
        await b.click();
        await new Promise(r => setTimeout(r, 1500));
        break;
      }
    }
  }

  // Vào Duyệt Giải Trình
  const navBtns = await page.$$('aside button');
  for (const b of navBtns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.includes('Duyệt Giải Trình')) {
      await b.click();
      await new Promise(r => setTimeout(r, 1500));
      break;
    }
  }

  // Chụp ảnh để xem đã đổi sang SUPERBRAIN chưa
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_superbrain_regularization.png') });
  console.log('✅ Captured test_superbrain_regularization.png');

  // Click Card "Đã Phê Duyệt"
  const allCards = await page.$$('div');
  for (const c of allCards) {
    const txt = await page.evaluate(el => el.textContent, c);
    if (txt.includes('Đã Phê Duyệt')) {
      await c.click();
      console.log('Đã click Card Đã Phê Duyệt!');
      await new Promise(r => setTimeout(r, 1200));
      break;
    }
  }

  // Chụp ảnh danh sách đã duyệt
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_regularization_approved_list.png') });
  console.log('✅ Captured test_regularization_approved_list.png');

  // Mở modal xem chi tiết đơn đã duyệt có minh chứng
  const rows = await page.$$('table tbody tr');
  console.log('Số hàng trong bảng giải trình đã duyệt:', rows.length);
  for (const row of rows) {
    const rowTxt = await page.evaluate(el => el.textContent, row);
    if (rowTxt.includes('NV01')) {
      const btn = await row.$('button[title*="Xem"]');
      if (btn) {
        console.log('Clicking view detail on approved regularization...');
        await btn.click();
        await new Promise(r => setTimeout(r, 1800));
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_regularization_approved_detail.png') });
        console.log('✅ Đã lưu test_regularization_approved_detail.png');
        const closeBtn = await page.$('button.btn-close, button[title="Đóng"]');
        if (closeBtn) await closeBtn.click();
        await new Promise(r => setTimeout(r, 500));
      }
      break;
    }
  }

  // Vào Quản Lý Nghỉ Phép
  for (const b of navBtns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.includes('Quản Lý Nghỉ Phép')) {
      await b.click();
      await new Promise(r => setTimeout(r, 1500));
      break;
    }
  }

  // Chuyển filter sang "Tất cả"
  const filterBtns = await page.$$('button');
  for (const fb of filterBtns) {
    const t = await page.evaluate(el => el.textContent, fb);
    if (t.trim() === 'Tất cả') {
      await fb.click();
      await new Promise(r => setTimeout(r, 1200));
      break;
    }
  }

  // Mở modal xem đơn nghỉ phép
  const leaveRows = await page.$$('table tbody tr');
  console.log('Số hàng trong bảng đơn nghỉ phép:', leaveRows.length);
  for (const lr of leaveRows) {
    const txt = await page.evaluate(el => el.textContent, lr);
    if (txt.includes('NV01')) {
      const eyeBtn = await lr.$('button[title*="Xem"]');
      if (eyeBtn) {
        console.log('Clicking eyeBtn on NV01 leave request...');
        await eyeBtn.click();
        await new Promise(r => setTimeout(r, 1800));
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_leave_approved_detail.png') });
        console.log('✅ Đã lưu test_leave_approved_detail.png');
        const closeBtns = await page.$$('button[title="Đóng"], button.btn-close');
        if (closeBtns.length > 0) await closeBtns[0].click();
        await new Promise(r => setTimeout(r, 500));
      }
      break;
    }
  }

  await browser.close();
  console.log('HOÀN TẤT!');
})();

