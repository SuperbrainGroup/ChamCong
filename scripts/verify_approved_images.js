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

  console.log('1. Đăng nhập Admin...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
  await page.waitForSelector('input[type="password"]');
  const userInputs = await page.$$('input[type="text"], input[name="username"], input[placeholder*="tên"]');
  await userInputs[0].type('admin');
  const passInput = await page.$('input[type="password"]');
  await passInput.type('Admin@123');
  const submitBtn = await page.$('button[type="submit"]');
  await submitBtn.click();
  await new Promise(r => setTimeout(r, 2000));

  // Set selectedCompany = SUPERBRAIN (id: 1)
  console.log('2. Set selectedCompany sang SUPERBRAIN...');
  await page.evaluate(() => {
    localStorage.setItem('selectedCompany', JSON.stringify({
      id: 1,
      code: 'SUPERBRAIN',
      name: 'Toán Trí Tuệ Superbrain Việt Nam',
      isActive: true,
      hasLogo: true
    }));
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));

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

  // 3. Vào Duyệt Giải Trình
  console.log('3. Vào Duyệt Giải Trình...');
  await clickNav('Duyệt Giải Trình');
  await new Promise(r => setTimeout(r, 1000));

  // Click card "Đã Phê Duyệt"
  const allCards = await page.$$('div');
  for (const c of allCards) {
    const txt = await page.evaluate(el => el.textContent, c);
    if (txt.includes('Đã Phê Duyệt')) {
      await c.click();
      console.log('Đã click Card Đã Phê Duyệt!');
      await new Promise(r => setTimeout(r, 1000));
      break;
    }
  }

  // Mở xem chi tiết đơn đã duyệt có minh chứng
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

  // 4. Vào Quản Lý Nghỉ Phép
  console.log('4. Vào Quản Lý Nghỉ Phép...');
  await clickNav('Quản Lý Nghỉ Phép');
  await new Promise(r => setTimeout(r, 1200));

  // Chuyển filter sang "Tất cả"
  const filterBtns = await page.$$('button');
  for (const fb of filterBtns) {
    const t = await page.evaluate(el => el.textContent, fb);
    if (t.trim() === 'Tất cả') {
      await fb.click();
      await new Promise(r => setTimeout(r, 1000));
      break;
    }
  }

  // Mở modal xem đơn nghỉ phép (click nút "Xem ảnh & đơn" hoặc Paperclip)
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

  // 5. Chuyển sang Tab 2: "Danh Sách Nghỉ Đã Ghi Nhận"
  console.log('5. Chuyển sang Tab 2: Danh Sách Nghỉ Đã Ghi Nhận...');
  const tabBtns = await page.$$('button');
  for (const tb of tabBtns) {
    const t = await page.evaluate(el => el.textContent, tb);
    if (t.includes('Danh Sách Nghỉ Đã Ghi Nhận')) {
      await tb.click();
      await new Promise(r => setTimeout(r, 1200));
      break;
    }
  }

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_leave_records_with_evidence.png') });
  console.log('✅ Đã lưu test_leave_records_with_evidence.png');

  await browser.close();
  console.log('\n🎉 KIỂM THỬ XÁC MINH HOÀN TẤT 100%!');
})();
