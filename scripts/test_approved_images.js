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

  console.log('1. Đang đăng nhập Admin...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
  await page.waitForSelector('input[type="password"]');
  const userInputs = await page.$$('input[type="text"], input[name="username"], input[placeholder*="tên"]');
  await userInputs[0].type('admin');
  const passInput = await page.$('input[type="password"]');
  await passInput.type('Admin@123');
  const submitBtn = await page.$('button[type="submit"]');
  await submitBtn.click();
  await new Promise(r => setTimeout(r, 2000));

  // Helper click sidebar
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

  // -------------------------------------------------------------
  // TEST 1: XEM LẠI ẢNH ĐƠN GIẢI TRÌNH ĐÃ DUYỆT
  // -------------------------------------------------------------
  console.log('2. Kiểm tra Đơn giải trình đã duyệt...');
  await clickNav('Duyệt Giải Trình');
  await new Promise(r => setTimeout(r, 1500));

  // Nhấp vào KPI Card "Đã duyệt"
  const kpiCards = await page.$$('div');
  for (const card of kpiCards) {
    const text = await page.evaluate(el => el.textContent, card);
    if (text.includes('Đã duyệt') && text.includes('yêu cầu')) {
      await card.click();
      await new Promise(r => setTimeout(r, 800));
      break;
    }
  }

  // Tìm nút xem chi tiết đơn đã duyệt (Eye button)
  const eyeButtons = await page.$$('button[title*="Xem chi tiết"], button[title*="Xem"]');
  if (eyeButtons.length > 0) {
    console.log('   Clicking view detail on approved regularization...');
    await eyeButtons[0].click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_approved_regularization_with_image.png') });
    console.log('   ✅ Đã chụp test_approved_regularization_with_image.png');
    // Đóng modal
    const closeBtn = await page.$('button.btn-close, button[title="Đóng"]');
    if (closeBtn) await closeBtn.click();
    await new Promise(r => setTimeout(r, 500));
  }

  // -------------------------------------------------------------
  // TEST 2: DUYỆT ĐƠN NGHỈ PHÉP & XEM LẠI ẢNH ĐƠN ĐÃ DUYỆT
  // -------------------------------------------------------------
  console.log('3. Kiểm tra Đơn nghỉ phép...');
  await clickNav('Quản Lý Nghỉ Phép');
  await new Promise(r => setTimeout(r, 1500));

  // Kiểm tra đơn đang chờ duyệt và duyệt đơn nếu có
  const approveBtns = await page.$$('button[title*="Phê duyệt đơn này"]');
  if (approveBtns.length > 0) {
    console.log('   Duyệt đơn nghỉ phép chờ duyệt...');
    await approveBtns[0].click();
    await new Promise(r => setTimeout(r, 800));
    // Xác nhận duyệt trong modal
    const confirmApproveBtn = await page.$('button:has-text("Xác nhận phê duyệt")');
    const allModBtns = await page.$$('.modal-footer button, button');
    for (const mb of allModBtns) {
      const t = await page.evaluate(el => el.textContent, mb);
      if (t.includes('Xác nhận phê duyệt')) {
        await mb.click();
        await new Promise(r => setTimeout(r, 1500));
        break;
      }
    }
  }

  // Chuyển sang lọc "Đã duyệt"
  const filterBtns = await page.$$('button');
  for (const fb of filterBtns) {
    const t = await page.evaluate(el => el.textContent, fb);
    if (t.trim() === 'Đã duyệt') {
      await fb.click();
      await new Promise(r => setTimeout(r, 1200));
      break;
    }
  }

  // Xem nút "Xem ảnh & đơn"
  const viewLeaveBtns = await page.$$('button[title*="Xem lại hình ảnh minh chứng"]');
  if (viewLeaveBtns.length > 0) {
    console.log('   Clicking "Xem ảnh & đơn" on approved leave...');
    await viewLeaveBtns[0].click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_approved_leave_with_image.png') });
    console.log('   ✅ Đã chụp test_approved_leave_with_image.png');
    // Đóng modal
    const closeBtns = await page.$$('button[title="Đóng"], button:has-text("Đóng")');
    if (closeBtns.length > 0) await closeBtns[0].click();
    await new Promise(r => setTimeout(r, 500));
  }

  // -------------------------------------------------------------
  // TEST 3: TAB DANH SÁCH NGHỈ ĐÃ GHI NHẬN CÓ CỘT MINH CHỨNG
  // -------------------------------------------------------------
  console.log('4. Kiểm tra Tab Danh Sách Nghỉ Đã Ghi Nhận...');
  const tabBtns = await page.$$('button');
  for (const tb of tabBtns) {
    const t = await page.evaluate(el => el.textContent, tb);
    if (t.includes('Danh Sách Nghỉ Đã Ghi Nhận')) {
      await tb.click();
      await new Promise(r => setTimeout(r, 1500));
      break;
    }
  }

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'test_approved_leave_in_records.png') });
  console.log('   ✅ Đã chụp test_approved_leave_in_records.png');

  await browser.close();
  console.log('\n🎉 HOÀN TẤT KIỂM THỬ XEM LẠI ẢNH MINH CHỨNG ĐƠN ĐÃ DUYỆT!');
})();

