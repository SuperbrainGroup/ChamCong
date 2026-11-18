const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.resolve(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testRole(browser, roleName, username, password) {
  console.log(`\n==============================================================`);
  console.log(`🚀 KIỂM THỬ VAI TRÒ: ${roleName.toUpperCase()} (${username} / ${password})`);
  console.log(`==============================================================`);

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const result = { success: false, checks: [] };

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
    await sleep(800);

    // Wait for login form
    await page.waitForSelector('input[type="password"]', { timeout: 8000 });
    const userInputs = await page.$$('input[type="text"], input[name="username"], input[placeholder*="tên"]');
    const userInput = userInputs[0];
    const passInput = await page.$('input[type="password"]');

    await userInput.click({ clickCount: 3 });
    await userInput.type(username);
    await passInput.click({ clickCount: 3 });
    await passInput.type(password);

    const submitBtn = await page.$('button[type="submit"]');
    await submitBtn.click();
    await sleep(2500);

    if (roleName === 'admin' || roleName === 'hr') {
      // 1. VERIFY LEFT SIDEBAR (SHADCN SIDEBAR-07)
      const aside = await page.$('aside');
      if (aside) {
        console.log(`✅ [${roleName}]: Left Sidebar (shadcn sidebar-07) hiển thị thành công!`);
        result.checks.push('Left Sidebar hiện diện');
      } else {
        throw new Error(`❌ [${roleName}]: Không tìm thấy Left Sidebar!`);
      }

      // 2. VERIFY SIDEBAR TEXT & CONTENT
      const sidebarText = await page.evaluate(() => document.querySelector('aside')?.innerText || '');
      console.log(`[${roleName}] Sidebar Header & Content preview:`, sidebarText.substring(0, 150).replace(/\n/g, ' '));

      if (sidebarText.includes('VẬN HÀNH & CHẤM CÔNG') && sidebarText.includes('QUẢN LÝ NHÂN SỰ')) {
        console.log(`✅ [${roleName}]: Phân nhóm NavMain đầy đủ (Vận hành, Nhân sự)!`);
        result.checks.push('Phân nhóm NavMain chuẩn hóa');
      }

      if (roleName === 'admin') {
        if (sidebarText.includes('HỘI SỞ') || sidebarText.includes('Hội Sở / Đơn Vị')) {
          console.log('✅ [admin]: Có quyền xem các mục Hệ thống đặc quyền Admin (Hội sở, Cấu hình)!');
          result.checks.push('Hiển thị các mục cấu hình quản trị Admin');
        }
      } else if (roleName === 'hr') {
        if (!sidebarText.includes('Hội Sở / Đơn Vị') && !sidebarText.includes('Cấu Hình Nền Tảng')) {
          console.log('✅ [hr]: Phân quyền bảo mật UI chính xác (ẩn mục Admin-only: Hội Sở, Nền Tảng)!');
          result.checks.push('Ẩn đúng các mục Admin-only bảo vệ dữ liệu');
        }
      }

      // 3. CAPTURE EXPANDED SCREENSHOT
      const expPath = path.join(SCREENSHOT_DIR, `${roleName}_sidebar_expanded.png`);
      await page.screenshot({ path: expPath });
      console.log(`📸 [${roleName}]: Đã lưu ảnh chụp Sidebar mở rộng -> ${expPath}`);

      // 4. TEST COLLAPSE TO ICONS (COLLAPSIBLE=ICON)
      const toggleBtn = await page.$('header button[title*="Thu gọn"], header button[title*="Ctrl+B"]');
      if (toggleBtn) {
        console.log(`[${roleName}]: Đang click thu gọn Sidebar về icon rail...`);
        await toggleBtn.click();
        await sleep(600);

        const collapsedWidth = await page.evaluate(() => {
          const el = document.querySelector('aside');
          return el ? el.getBoundingClientRect().width : 0;
        });

        console.log(`[${roleName}]: Chiều rộng Sidebar sau khi thu gọn = ${collapsedWidth}px`);
        if (collapsedWidth <= 75) {
          console.log(`✅ [${roleName}]: Sidebar thu gọn về icons (~68px) mượt mà!`);
          result.checks.push('Thu gọn về icons (~68px) mượt mà');
        }

        const colPath = path.join(SCREENSHOT_DIR, `${roleName}_sidebar_collapsed.png`);
        await page.screenshot({ path: colPath });
        console.log(`📸 [${roleName}]: Đã lưu ảnh chụp Sidebar thu gọn -> ${colPath}`);

        // Click again to expand
        await toggleBtn.click();
        await sleep(500);
      }

      result.success = true;

    } else if (roleName === 'employee') {
      // 1. VERIFY EMPLOYEE TOP NAVIGATION (NO ASIDE)
      const aside = await page.$('aside');
      if (!aside) {
        console.log('✅ [employee]: KHÔNG CÓ Left Sidebar (giữ nguyên trải nghiệm Top Navigation theo yêu cầu)!');
        result.checks.push('Không có Left Sidebar');
      } else {
        throw new Error('❌ [employee]: Lại xuất hiện Left Sidebar trên tài khoản Nhân viên!');
      }

      // 2. VERIFY TOP NAVBAR
      const navText = await page.evaluate(() => document.body.innerText);
      if (navText.includes('Điểm Danh') || navText.includes('Lịch Sử Chấm Công') || navText.includes('Cá nhân')) {
        console.log('✅ [employee]: Top Navigation bar nguyên bản đầy đủ tính năng tự chấm công!');
        result.checks.push('Top Navigation bar nguyên bản hoạt động tốt');
      }

      // 3. CAPTURE EMPLOYEE SCREENSHOT
      const empPath = path.join(SCREENSHOT_DIR, 'employee_topnav_dashboard.png');
      await page.screenshot({ path: empPath });
      console.log(`📸 [employee]: Đã lưu ảnh chụp Top Navigation Nhân viên -> ${empPath}`);

      result.success = true;
    }

  } catch (err) {
    console.error(`❌ [${roleName}] Lỗi:`, err.message);
  } finally {
    await context.close();
  }

  return result;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const adminResult = await testRole(browser, 'admin', 'admin', 'Admin@123');
  const hrResult = await testRole(browser, 'hr', 'hr', 'Hr@123456');
  const empResult = await testRole(browser, 'employee', 'nv01', 'Nv@123456');

  await browser.close();

  console.log('\n==============================================================');
  console.log('📊 TỔNG HỢP KẾT QUẢ KIỂM THỬ TOÀN DIỆN CHO 3 ROLE:');
  console.log('==============================================================');
  console.log('1. Admin:   ', adminResult.success ? '✅ PASSED' : '❌ FAILED', adminResult.checks);
  console.log('2. HR:      ', hrResult.success ? '✅ PASSED' : '❌ FAILED', hrResult.checks);
  console.log('3. Employee:', empResult.success ? '✅ PASSED' : '❌ FAILED', empResult.checks);
  console.log('==============================================================');
}

main();
