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

  // Switch sang SUPERBRAIN nếu cần
  console.log('Chuyển Hội sở sang SUPERBRAIN trên TeamSwitcher...');
  const teamSwitcherBtn = await page.$('aside [title*="Chuyển đổi hội sở"], aside button');
  // Click team switcher
  const asideBtns = await page.$$('aside button');
  if (asideBtns.length > 0) {
    await asideBtns[0].click(); // TeamSwitcher button is first
    await new Promise(r => setTimeout(r, 500));
    // Click option SUPERBRAIN
    const menuOptions = await page.$$('button, div[role="menuitem"]');
    for (const opt of menuOptions) {
      const t = await page.evaluate(el => el.textContent, opt);
      if (t.includes('Toán Trí Tuệ Superbrain Việt Nam') || t.includes('SUPERBRAIN')) {
        await opt.click();
        console.log('Đã chọn SUPERBRAIN!');
        await new Promise(r => setTimeout(r, 1200));
        break;
      }
    }
  }

  // Vào Duyệt Giải Trình
  console.log('Vào Duyệt Giải Trình...');
  const btns = await page.$$('aside button');
  for (const b of btns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.includes('Duyệt Giải Trình')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 1500));

  // Click card "Đã Phê Duyệt"
  console.log('Tìm và click Card "Đã Phê Duyệt"...');
  const allCards = await page.$$('div');
  for (const c of allCards) {
    const txt = await page.evaluate(el => el.textContent, c);
    if (txt.includes('Đã Phê Duyệt')) {
      await c.click();
      console.log('Đã click Card Đã Phê Duyệt!');
      break;
    }
  }

  await page.waitForSelector('table tbody tr', { timeout: 8000 });
  await new Promise(r => setTimeout(r, 1200));

  // Tìm nút xem chi tiết ở hàng có NV01
  const rows = await page.$$('table tbody tr');
  console.log('Số hàng trong bảng giải trình đã duyệt:', rows.length);
  for (const row of rows) {
    const rowTxt = await page.evaluate(el => el.textContent, row);
    if (rowTxt.includes('NV01')) {
      console.log('Tìm thấy NV01, click xem chi tiết...');
      const btn = await row.$('button[title*="Xem"]');
      if (btn) {
        await btn.click();
        await new Promise(r => setTimeout(r, 1800));
        await page.screenshot({ path: path.join(__dirname, 'screenshots', 'test_regularization_approved_detail.png') });
        console.log('✅ Đã lưu test_regularization_approved_detail.png');
      }
      break;
    }
  }

  // Vào Quản Lý Nghỉ Phép
  console.log('Vào Quản Lý Nghỉ Phép...');
  for (const b of btns) {
    const t = await page.evaluate(el => el.textContent, b);
    if (t.includes('Quản Lý Nghỉ Phép')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 1500));

  // Chuyển filter sang "Tất cả"
  const allFilterBtns = await page.$$('button');
  for (const b of allFilterBtns) {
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
    await page.screenshot({ path: path.join(__dirname, 'screenshots', 'test_approved_leave_with_image.png') });
    console.log('✅ Đã lưu test_approved_leave_with_image.png');
  }

  await browser.close();
  console.log('HOÀN TẤT TOÀN BỘ!');
})();
