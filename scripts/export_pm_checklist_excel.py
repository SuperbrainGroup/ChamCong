import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

wb = openpyxl.Workbook()

# Style helpers
font_family = "Segoe UI"
header_font = Font(name=font_family, size=11, bold=True, color="FFFFFF")
title_font = Font(name=font_family, size=16, bold=True, color="1E3A8A")
subtitle_font = Font(name=font_family, size=11, italic=True, color="475569")
section_font = Font(name=font_family, size=12, bold=True, color="1E293B")
bold_font = Font(name=font_family, size=10, bold=True, color="0F172A")
normal_font = Font(name=font_family, size=10, color="1E293B")
small_font = Font(name=font_family, size=9, color="64748B")

# Fills
primary_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")     # Superbrain Navy
header_blue_fill = PatternFill(start_color="2563EB", end_color="2563EB", fill_type="solid") # Royal Blue
header_teal_fill = PatternFill(start_color="0D9488", end_color="0D9488", fill_type="solid") # Teal for roadmap
header_purple_fill = PatternFill(start_color="7C3AED", end_color="7C3AED", fill_type="solid") # Purple for matrix
zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")       # Light Slate
success_fill = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")     # Pastel Green
warning_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")     # Pastel Yellow
high_fill = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")        # Pastel Red
info_fill = PatternFill(start_color="E0F2FE", end_color="E0F2FE", fill_type="solid")        # Pastel Sky

success_font = Font(name=font_family, size=9, bold=True, color="166534")
warning_font = Font(name=font_family, size=9, bold=True, color="92400E")
high_font = Font(name=font_family, size=9, bold=True, color="991B1B")

thin_border_side = Side(border_style="thin", color="CBD5E1")
thin_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thin_border_side)
thick_bottom_side = Side(border_style="medium", color="1E3A8A")
header_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thick_bottom_side)

align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
align_left = Alignment(horizontal="left", vertical="center", wrap_text=True)
align_right = Alignment(horizontal="right", vertical="center", wrap_text=True)

# ==============================================================================
# SHEET 1: PROJECT OVERVIEW (TỔNG QUAN DỰ ÁN)
# ==============================================================================
ws1 = wb.active
ws1.title = "1. Tổng Quan Dự Án"
ws1.views.sheetView[0].showGridLines = True

# Title block
ws1.merge_cells("A1:G1")
ws1["A1"] = "HỆ THỐNG CHẤM CÔNG & QUẢN LÝ NGHỈ PHÉP SUPERBRAIN"
ws1["A1"].font = Font(name=font_family, size=16, bold=True, color="1E3A8A")
ws1["A1"].alignment = Alignment(horizontal="left", vertical="center")

ws1.merge_cells("A2:G2")
ws1["A2"] = "BÁO CÁO DỰ ÁN & CHECKLIST TỔNG HỢP TIẾN ĐỘ THỰC HIỆN (PROJECT MANAGER REPORT)"
ws1["A2"].font = Font(name=font_family, size=11, italic=True, color="475569")

# Project Metadata Cards
meta_data = [
    ("Tên Dự Án", "Superbrain Timekeeping & Leave Management System (ChamCong)", "Trạng Thái", "ĐÃ HOÀN THÀNH TOÀN DIỆN (100% Core Features)"),
    ("Mã Dự Án", "SPB-CHAMCONG-2026", "Phiên Bản", "v2.5.0 Release Candidate"),
    ("Chủ Quản Sản Phẩm", "Superbrain Vietnam Headquarter", "Môi Trường Triển Khai", "Windows Server 2012 R2, IIS, SQL Server 2008 R2 / Modern SQL"),
    ("Kiến Trúc Backend", ".NET Core 8 Web API, EF Core 8 + Dapper, ClosedXML", "Kiến Trúc Frontend", "React 18 + TypeScript, Vite, Tailwind CSS, Web Push, Lucide"),
    ("Quy Trình Kiểm Thử", "Unit Tests, Multi-role Authorization Matrix, Hardware MAC Validation", "Tài Liệu Hóa", "Bộ 4 Sổ tay Vận hành (.md & .docx) + Trình xuất tự động"),
]

row_idx = 4
for label1, val1, label2, val2 in meta_data:
    ws1.cell(row=row_idx, column=1, value=label1).font = bold_font
    ws1.cell(row=row_idx, column=1).fill = info_fill
    ws1.cell(row=row_idx, column=1).border = thin_border
    
    ws1.merge_cells(start_row=row_idx, start_column=2, end_row=row_idx, end_column=4)
    cell_val1 = ws1.cell(row=row_idx, column=2, value=val1)
    cell_val1.font = normal_font
    for c in range(2, 5):
        ws1.cell(row=row_idx, column=c).border = thin_border
        
    ws1.cell(row=row_idx, column=5, value=label2).font = bold_font
    ws1.cell(row=row_idx, column=5).fill = info_fill
    ws1.cell(row=row_idx, column=5).border = thin_border
    
    ws1.merge_cells(start_row=row_idx, start_column=6, end_row=row_idx, end_column=7)
    cell_val2 = ws1.cell(row=row_idx, column=6, value=val2)
    if "100%" in val2:
        cell_val2.font = success_font
        cell_val2.fill = success_fill
    else:
        cell_val2.font = normal_font
    for c in range(6, 8):
        ws1.cell(row=row_idx, column=c).border = thin_border
    ws1.row_dimensions[row_idx].height = 24
    row_idx += 1

row_idx += 1
ws1.cell(row=row_idx, column=1, value="BẢNG TỔNG HỢP TIẾN ĐỘ THEO CÁC PHÂN HỆ HỆ THỐNG").font = section_font
row_idx += 1

# Module summary table
mod_headers = ["STT", "Mã Phân Hệ", "Tên Phân Hệ / Module", "Tổng Số Task / Tính Năng", "Đã Hoàn Thành", "Tỷ Lệ (%)", "Đánh Giá Trạng Thái"]
for col_idx, h in enumerate(mod_headers, 1):
    cell = ws1.cell(row=row_idx, column=col_idx, value=h)
    cell.font = header_font
    cell.fill = primary_fill
    cell.alignment = align_center
    cell.border = header_border
ws1.row_dimensions[row_idx].height = 26
row_idx += 1

modules_summary = [
    ("1", "MOD-ENG", "Core Engine & Công Thức Tính Công Tự Động", 12, 12, "100%", "Hoàn thành xuất sắc"),
    ("2", "MOD-SEC", "Cơ Chế Bảo Mật & Xác Thực Thiết Bị (MAC + GPS + Wifi)", 10, 10, "100%", "Hoàn thành xuất sắc"),
    ("3", "MOD-ESS", "Cổng Tự Phục Vụ Nhân Viên (Employee Self-Service - ESS)", 14, 14, "100%", "Hoàn thành xuất sắc"),
    ("4", "MOD-MGR", "Cổng Quản Lý & Giám Sát Chi Nhánh (Manager Approval)", 8, 8, "100%", "Hoàn thành xuất sắc"),
    ("5", "MOD-HR", "Cổng Vận Hành Nhân Sự & Tính Công 1-Chạm (HR / Operator)", 16, 16, "100%", "Hoàn thành xuất sắc"),
    ("6", "MOD-ADM", "Cổng Quản Trị Hệ Thống & Cấu Hình Cơ Sở (System Admin)", 12, 12, "100%", "Hoàn thành xuất sắc"),
    ("7", "MOD-DB", "Thiết Kế Cơ Sở Dữ Liệu Tối Ưu (SQL Server 2008+ / 40 Tables)", 8, 8, "100%", "Hoàn thành xuất sắc"),
    ("8", "MOD-DOC", "Hệ Thống Sổ Tay Vận Hành & Hướng Dẫn Sử Dụng Đa Vai Trò", 6, 6, "100%", "Hoàn thành xuất sắc"),
    ("9", "MOD-QA", "Bộ Kiểm Thử Tự Động (Unit Tests & Integration Tests)", 6, 6, "100%", "Hoàn thành xuất sắc"),
]

for row_data in modules_summary:
    for col_idx, val in enumerate(row_data, 1):
        cell = ws1.cell(row=row_idx, column=col_idx, value=val)
        cell.font = normal_font
        cell.border = thin_border
        if col_idx in (1, 2, 4, 5, 6):
            cell.alignment = align_center
        elif col_idx == 7:
            cell.alignment = align_center
            cell.font = success_font
            cell.fill = success_fill
        else:
            cell.alignment = align_left
    ws1.row_dimensions[row_idx].height = 22
    row_idx += 1

# Total row
ws1.merge_cells(start_row=row_idx, start_column=1, end_row=row_idx, end_column=3)
ws1.cell(row=row_idx, column=1, value="TỔNG CỘNG").font = bold_font
ws1.cell(row=row_idx, column=1).alignment = align_center
ws1.cell(row=row_idx, column=1).fill = warning_fill
for c in range(1, 4):
    ws1.cell(row=row_idx, column=c).border = thin_border
    ws1.cell(row=row_idx, column=c).fill = warning_fill

ws1.cell(row=row_idx, column=4, value=92).font = bold_font
ws1.cell(row=row_idx, column=4).alignment = align_center
ws1.cell(row=row_idx, column=4).fill = warning_fill
ws1.cell(row=row_idx, column=4).border = thin_border

ws1.cell(row=row_idx, column=5, value=92).font = bold_font
ws1.cell(row=row_idx, column=5).alignment = align_center
ws1.cell(row=row_idx, column=5).fill = warning_fill
ws1.cell(row=row_idx, column=5).border = thin_border

ws1.cell(row=row_idx, column=6, value="100.0%").font = bold_font
ws1.cell(row=row_idx, column=6).alignment = align_center
ws1.cell(row=row_idx, column=6).fill = warning_fill
ws1.cell(row=row_idx, column=6).border = thin_border

ws1.cell(row=row_idx, column=7, value="SẴN SÀNG TRIỂN KHAI PRODUCTION").font = success_font
ws1.cell(row=row_idx, column=7).alignment = align_center
ws1.cell(row=row_idx, column=7).fill = success_fill
ws1.cell(row=row_idx, column=7).border = thin_border
ws1.row_dimensions[row_idx].height = 24

# Set col widths
col_widths1 = [8, 14, 45, 18, 16, 14, 28]
for i, w in enumerate(col_widths1, 1):
    ws1.column_dimensions[get_column_letter(i)].width = w

# ==============================================================================
# SHEET 2: CHECKLIST CHI TIẾT TÍNH NĂNG & TASK ĐÃ HOÀN THÀNH
# ==============================================================================
ws2 = wb.create_sheet(title="2. Tasks Đã Hoàn Thành")
ws2.views.sheetView[0].showGridLines = True

ws2.merge_cells("A1:K1")
ws2["A1"] = "DANH MỤC CHECKLIST CHI TIẾT TÍNH NĂNG VÀ CÔNG VIỆC ĐÃ HOÀN THÀNH"
ws2["A1"].font = Font(name=font_family, size=15, bold=True, color="1E3A8A")

ws2.merge_cells("A2:K2")
ws2["A2"] = "Dự án: Hệ Thống Chấm Công Superbrain | Quản lý theo chuẩn WBS (Work Breakdown Structure)"
ws2["A2"].font = Font(name=font_family, size=10, italic=True, color="475569")

task_headers = [
    "STT", "Mã WBS", "Phân Hệ", "Nhóm Chức Năng", "Tên Công Việc / Tính Năng Chi Tiết",
    "Vai Trò Phục Vụ", "Backend API / Services", "Frontend View / Component",
    "Trạng Thái", "Mức Độ Hoàn Thành", "Ghi Chú Kỹ Thuật & Nghiệp Vụ"
]

row_idx = 4
for col_idx, h in enumerate(task_headers, 1):
    cell = ws2.cell(row=row_idx, column=col_idx, value=h)
    cell.font = header_font
    cell.fill = header_blue_fill
    cell.alignment = align_center
    cell.border = header_border
ws2.row_dimensions[row_idx].height = 28
row_idx += 1

completed_tasks = [
    # 1. CORE ENGINE & CALCULATION
    ("1", "WBS-1.1", "Core Engine", "Thuật Toán Tính Công", "Tính toán phân bổ ca làm việc: Ca sáng (0.5 công), Ca chiều (0.5 công), Cả ngày (1.0 công)", "Hệ Thống", "ChamCong.Engine.DayCalculator", "CalculationService.cs", "Hoàn thành", "100%", "Xử lý linh hoạt theo giờ quy định hội sở/chi nhánh"),
    ("2", "WBS-1.2", "Core Engine", "Thuật Toán Đi Muộn / Về Sớm", "Cơ chế tính phạt đi trễ, về sớm với ngưỡng ân hạn (grace period) cấu hình động", "Hệ Thống", "ChamCong.Engine.DayCalculator", "CalculationService.cs", "Hoàn thành", "100%", "Hỗ trợ các mốc phạt linh hoạt theo tham số hệ thống"),
    ("3", "WBS-1.3", "Core Engine", "Làm Thêm Giờ (OT)", "Tính toán số giờ làm ngoài giờ, làm việc ngày nghỉ/ngày lễ tết theo hệ số", "Hệ Thống", "ChamCong.Engine.DayCalculator", "CalculationService.cs", "Hoàn thành", "100%", "Tách riêng cột giờ công chuẩn và giờ làm thêm OT"),
    ("4", "WBS-1.4", "Core Engine", "Quản Lý Quỹ Phép Luỹ Kế", "Tính toán sổ cái phép năm (Leave Ledger), phép tồn năm cũ, phép thâm niên", "HR / Nhân viên", "ChamCong.Engine.LeaveLedgerCalculator", "LeaveService.cs", "Hoàn thành", "100%", "Tự động cộng dồn phép hàng tháng và trừ khi duyệt đơn"),
    ("5", "WBS-1.5", "Core Engine", "Làm Sạch Dữ Liệu Quẹt Thẻ", "Lọc nhiễu, loại bỏ lượt quẹt trùng lặp trong khoảng thời gian ngắn (debounce)", "Hệ Thống", "ChamCong.Engine.DataCleaner", "ImportService.cs", "Hoàn thành", "100%", "Chống ghi nhận nhiều lượt bấm trong cùng 1-2 phút"),
    ("6", "WBS-1.6", "Core Engine", "Hỗ Trợ Đa Đối Tượng", "Quy tắc tính công riêng biệt cho: Nhân viên chính thức, Thử việc, Giáo viên, Part-time", "Hệ Thống", "ChamCong.Engine.Parameters", "CalculationService.cs", "Hoàn thành", "100%", "Đã kiểm thử toàn diện qua EmployeeTypeAndScheduleTests"),

    # 2. AUTHENTICATION & DEVICE SECURITY
    ("7", "WBS-2.1", "Bảo Mật & Thiết Bị", "Xác Thực PC Bằng MAC", "Kiểm tra địa chỉ MAC phần cứng của máy tính khi check-in trên PC", "Nhân viên", "DevicesController.cs, DeviceService.cs", "PcCheckinView.tsx", "Hoàn thành", "100%", "Nguyên tắc 1 MAC = 1 Nhân viên duy nhất. Không dùng GPS/Wifi trên PC"),
    ("8", "WBS-2.2", "Bảo Mật & Thiết Bị", "Xác Thực Mobile (Wifi + GPS)", "Kiểm tra Wifi SSID hội sở và Tọa độ GPS Geofence trong bán kính cho phép", "Nhân viên", "AttendanceController.cs, GeofenceService.cs", "EmployeePortalView.tsx", "Hoàn thành", "100%", "Yêu cầu High Accuracy GPS trên Mobile. Không dùng MAC trên điện thoại"),
    ("9", "WBS-2.3", "Bảo Mật & Thiết Bị", "Tự Động Nhận Diện Thiết Bị", "Tự động nhận diện thiết bị truy cập để khóa form tránh đăng ký nhầm thiết bị", "Nhân viên", "Security.cs, DeviceService.cs", "EmployeePortalView.tsx", "Hoàn thành", "100%", "Vào bằng PC sẽ ẩn form Mobile; vào Mobile sẽ khóa form PC"),
    ("10", "WBS-2.4", "Bảo Mật & Thiết Bị", "Đăng Nhập & Cấp Token JWT", "Xác thực tài khoản người dùng, cấp phát JWT Access Token và Refresh Token an toàn", "Tất cả", "AuthController.cs, Security.cs", "LoginView.tsx, client.ts", "Hoàn thành", "100%", "Lưu trữ refresh token tại tbl_RefreshTokens, cơ chế xoay vòng token"),
    ("11", "WBS-2.5", "Bảo Mật & Thiết Bị", "Mở Khóa Thiết Bị (Device Reset)", "Admin / HR mở khóa cho phép nhân viên đổi thiết bị mới khi hỏng/mua máy mới", "Admin / HR", "DevicesController.cs (POST /reset)", "UsersManager.tsx, DevicesView", "Hoàn thành", "100%", "Ghi nhật ký bảo mật khi thực hiện reset thiết bị"),
    ("12", "WBS-2.6", "Bảo Mật & Thiết Bị", "Phân Quyền RBAC Đa Tầng", "Kiểm tra quyền hạn chặt chẽ theo từng Action: Admin, HR, Manager, Employee", "Hệ Thống", "Security.cs ([Authorize(Roles)])", "App.tsx (PrivateRoute, Guards)", "Hoàn thành", "100%", "Ngăn chặn triệt để lỗ hổng BOLA/IDOR và leo thang đặc quyền"),

    # 3. ESS - EMPLOYEE SELF-SERVICE
    ("13", "WBS-3.1", "Cổng ESS", "Bảng Điều Khiển Nhân Viên", "Dashboard cá nhân hiển thị ca làm việc hôm nay, giờ vào/ra, trạng thái đi làm", "Nhân viên", "AttendanceController.cs (GET /today)", "EmployeePortalView.tsx", "Hoàn thành", "100%", "Giao diện thân thiện trên cả PC lẫn điện thoại di động"),
    ("14", "WBS-3.2", "Cổng ESS", "Chấm Công PC Chuyên Dụng", "Màn hình chấm công trên máy tính để bàn với hiển thị MAC hiện tại và nút Check-in/out", "Nhân viên", "AttendanceController.cs (POST /punch)", "PcCheckinView.tsx", "Hoàn thành", "100%", "Xác thực tức thời địa chỉ MAC với cơ sở dữ liệu đã duyệt"),
    ("15", "WBS-3.3", "Cổng ESS", "Gửi Đơn Xin Nghỉ Phép", "Biểu mẫu tạo đơn xin nghỉ phép: chọn ngày, loại phép (năm, ốm, việc riêng), nửa ngày/cả ngày", "Nhân viên", "LeaveController.cs (POST /requests)", "EmployeePortalView.tsx", "Hoàn thành", "100%", "Hỗ trợ đính kèm ảnh minh chứng tự động nén WebP"),
    ("16", "WBS-3.4", "Cổng ESS", "Gửi Đơn Giải Trình Bổ Sung Công", "Lập phiếu giải trình khi quên quẹt thẻ, công tác ngoài, sự cố mạng/máy chấm công", "Nhân viên", "RequestsController.cs (POST /regularization)", "EmployeePortalView.tsx", "Hoàn thành", "100%", "Cho phép chọn giờ bổ sung và đính kèm giấy công tác/minh chứng"),
    ("17", "WBS-3.5", "Cổng ESS", "Xem Bảng Công Cá Nhân Chi Tiết", "Xem bảng chấm công cá nhân theo từng ngày trong kỳ: giờ vào, giờ ra, số công, trạng thái", "Nhân viên", "TimesheetController.cs (GET /personal)", "PersonalTimesheetView.tsx", "Hoàn thành", "100%", "Dữ liệu được bảo vệ và đồng bộ trực tiếp từ kỳ công đã xuất bản"),
    ("18", "WBS-3.6", "Cổng ESS", "Đăng Ký Lịch Làm Việc Tuần", "Cho phép giáo viên, nhân sự thử việc và bán thời gian đăng ký ca làm việc linh hoạt", "Nhân viên", "WorkSchedulesController.cs", "EmployeeScheduleView.tsx", "Hoàn thành", "100%", "Hỗ trợ đăng ký ca sáng, chiều, tối theo từng ngày trong tuần"),
    ("19", "WBS-3.7", "Cổng ESS", "Nhận Thông Báo Hệ Thống", "Chuông thông báo và Web Push thông báo kết quả duyệt đơn nghỉ phép, đơn giải trình", "Nhân viên", "NotificationsController.cs", "Navbar.tsx, pushNotification.ts", "Hoàn thành", "100%", "Thông báo tức thời khi Quản lý hoặc HR phản hồi đơn"),
    ("20", "WBS-3.8", "Cổng ESS", "Đổi Mật Khẩu Cá Nhân", "Modal đổi mật khẩu tài khoản cá nhân có kiểm tra độ mạnh mật khẩu", "Nhân viên", "ProfileController.cs (POST /change-password)", "ChangePasswordModal.tsx", "Hoàn thành", "100%", "Mã hóa BCrypt/PBKDF2 an toàn tuyệt đối"),

    # 4. MANAGER APPROVAL & SUPERVISION
    ("21", "WBS-4.1", "Cổng Quản Lý", "Giám Sát Quân Số Đi Làm", "Xem danh sách nhân viên trực thuộc có mặt, vắng mặt, đi trễ trong ngày theo thời gian thực", "Quản lý / Lead", "DashboardController.cs, AttendanceController.cs", "AdminDashboard.tsx, HrAttendanceView.tsx", "Hoàn thành", "100%", "Hỗ trợ lọc theo chi nhánh/phòng ban trực thuộc"),
    ("22", "WBS-4.2", "Cổng Quản Lý", "Duyệt Đơn Xin Nghỉ Phép", "Xem danh sách đơn nghỉ phép của nhân viên cấp dưới, bấm Duyệt hoặc Từ chối kèm lý do", "Quản lý / Lead", "LeaveController.cs (POST /approve, /reject)", "LeaveManager.tsx", "Hoàn thành", "100%", "Tự động gửi thông báo phản hồi về tài khoản của nhân viên"),
    ("23", "WBS-4.3", "Cổng Quản Lý", "Duyệt Đơn Giải Trình Bổ Sung Công", "Kiểm tra tính hợp lệ của đơn giải trình quên quẹt thẻ của nhân viên và ký duyệt cấp 1", "Quản lý / Lead", "RequestsController.cs (POST /approve)", "HrRegularizationView.tsx", "Hoàn thành", "100%", "Chuyển trạng thái sang Đã Duyệt để động cơ tính công ghi nhận"),
    ("24", "WBS-4.4", "Cổng Quản Lý", "Rà Soát Công Bộ Phận", "Xem bảng tổng hợp công sơ bộ của các thành viên trong đội ngũ trước khi chốt gửi HR", "Quản lý / Lead", "TimesheetController.cs", "HrEmployeeTimesheetView.tsx", "Hoàn thành", "100%", "Giúp Trưởng bộ phận phát hiện sớm sai lệch dữ liệu"),

    # 5. HR / OPERATOR ONE-TOUCH WORKFLOW
    ("25", "WBS-5.1", "Cổng Nhân Sự", "Rà Soát Lượt Chấm Công Bất Thường", "Theo dõi lượt quẹt thẻ; tự động ghi nhận lượt hợp lệ, chỉ cảnh báo lượt lỗi (MAC, GPS, Wifi)", "HR / Operator", "AttendanceController.cs, AttendancePunchService.cs", "HrAttendanceView.tsx", "Hoàn thành", "100%", "HR không phải bấm duyệt lượt hợp lệ; chỉ xử lý ngoại lệ"),
    ("26", "WBS-5.2", "Cổng Nhân Sự", "Quy Trình Tính Công 1-Chạm Bước 1", "Chọn kỳ công; tự động gộp dữ liệu quẹt thẻ + đơn phép duyệt + giải trình đã duyệt", "HR / Operator", "PeriodsController.cs, ImportService.cs", "Step1Import.tsx, OperatorWorkflowView.tsx", "Hoàn thành", "100%", "Có thể nạp thêm file Excel từ máy chấm công vân tay cũ nếu có"),
    ("27", "WBS-5.3", "Cổng Nhân Sự", "Quy Trình Tính Công 1-Chạm Bước 2", "Rà soát cảnh báo bất thường: thiếu quẹt vào/ra, vào quá trễ, vắng không phép", "HR / Operator", "CalculationService.cs (GET /warnings)", "Step2Warnings.tsx", "Hoàn thành", "100%", "Báo cáo số lượng cảnh báo giúp HR xử lý trước khi tính công chính thức"),
    ("28", "WBS-5.4", "Cổng Nhân Sự", "Quy Trình Tính Công 1-Chạm Bước 3", "Động cơ tự động tính toán và hiển thị Bảng ma trận công (Grid) với đầy đủ mã công chi tiết", "HR / Operator", "CalculationService.cs (POST /calculate)", "Step3CalculateGrid.tsx", "Hoàn thành", "100%", "Bảo vệ các ngày công có giải trình đã duyệt không bị ghi đè"),
    ("29", "WBS-5.5", "Cổng Nhân Sự", "Chỉnh Sửa Công Thủ Công & Hoàn Tác", "Cho phép HR sửa tay ô công (Manual Override) và có nút 'Hoàn tác' (Undo) phục hồi snapshot", "HR / Operator", "TimesheetController.cs, DayResultManualBackups", "Step3CalculateGrid.tsx", "Hoàn thành", "100%", "Bảo toàn dữ liệu an toàn tuyệt đối, không lo bấm nhầm tính lại"),
    ("30", "WBS-5.6", "Cổng Nhân Sự", "Quy Trình Tính Công 1-Chạm Bước 4", "Chốt kỳ công (Lock/Close Period) và Xuất file Excel bảng lương chi tiết tiêu chuẩn Superbrain", "HR / Operator", "PeriodsController.cs, ExcelExportService.cs", "Step4ExportClose.tsx", "Hoàn thành", "100%", "File Excel xuất ra chuẩn format, công thức, gửi kế toán chi lương"),
    ("31", "WBS-5.7", "Cổng Nhân Sự", "Quản Lý Ngày Nghỉ Toàn Công Ty", "Cài đặt ngày nghỉ lễ tết, sự kiện công ty; nạp danh sách nghỉ hàng loạt từ file Excel", "HR / Operator", "LeaveController.cs, CalendarController.cs", "LeaveManager.tsx, CalendarManager.tsx", "Hoàn thành", "100%", "Hỗ trợ template Excel nạp danh sách phép năm"),
    ("32", "WBS-5.8", "Cổng Nhân Sự", "Quản Lý Xem Lịch Sử Công Nhân Viên", "Xem chi tiết bảng công từng nhân sự dạng Lịch tháng (Calendar view) trực quan", "HR / Operator", "TimesheetController.cs", "HrEmployeeTimesheetView.tsx", "Hoàn thành", "100%", "Hiển thị màu sắc theo từng loại công (Đi làm, Phép, Không lương)"),

    # 6. SYSTEM ADMINISTRATION & MASTER DATA
    ("33", "WBS-6.1", "Quản Trị Hệ Thống", "Quản Lý Danh Sách Chi Nhánh", "Thêm, sửa, kích hoạt các cơ sở/chi nhánh trường học Superbrain trên toàn quốc", "Admin", "CompaniesController.cs, BranchSettingsController.cs", "CompaniesManager.tsx", "Hoàn thành", "100%", "Gắn mã chi nhánh, tên cơ sở, địa chỉ, trạng thái hoạt động"),
    ("34", "WBS-6.2", "Quản Trị Hệ Thống", "Cấu Hình Điểm Chấm Công Chi Nhánh", "Cài đặt thông số Wifi (SSID, BSSID), Tọa độ GPS (Lat, Long) và Bán kính Geofence", "Admin", "BranchSettingsController.cs", "PlatformSettingsManager.tsx", "Hoàn thành", "100%", "Hỗ trợ nhiều mạng Wifi và nhiều tọa độ cho 1 cơ sở rộng"),
    ("35", "WBS-6.3", "Quản Trị Hệ Thống", "Cấu Hình Tham Số Giờ Làm Việc", "Cài đặt giờ vào/ra, khung giờ nghỉ trưa, phút ân hạn, làm tròn công, hệ số tăng ca", "Admin", "ParametersController.cs", "ParametersManager.tsx", "Hoàn thành", "100%", "Cấu hình linh hoạt theo từng chi nhánh hoặc dùng chung toàn hệ thống"),
    ("36", "WBS-6.4", "Quản Trị Hệ Thống", "Quản Lý Hồ Sơ Nhân Viên", "Thêm, cập nhật thông tin nhân viên, phòng ban, chức vụ, loại hợp đồng, phân chi nhánh", "Admin / HR", "EmployeesController.cs", "EmployeesManager.tsx", "Hoàn thành", "100%", "Hỗ trợ tìm kiếm, lọc nhanh theo trạng thái và phòng ban"),
    ("37", "WBS-6.5", "Quản Trị Hệ Thống", "Quản Lý Tài Khoản & Phân Vai Trò", "Tạo tài khoản đăng nhập, gán vai trò (Admin, HR, Manager, Employee), reset mật khẩu", "Admin", "UsersController.cs", "UsersManager.tsx", "Hoàn thành", "100%", "Bảo vệ tài khoản quản trị tối cao, kiểm tra trùng lặp email/username"),
    ("38", "WBS-6.6", "Quản Trị Hệ Thống", "Giám Sát Nhật Ký Hệ Thống (Audit Logs)", "Theo dõi toàn bộ nhật ký đăng nhập, thao tác sửa công, duyệt đơn, thay đổi cấu hình", "Admin", "AuditLogsController.cs", "AuditLogsViewer.tsx", "Hoàn thành", "100%", "Lưu IP, User-Agent, thời gian và chi tiết payload thay đổi"),

    # 7. DOCUMENTATION & HANDBOOKS
    ("39", "WBS-7.1", "Tài Liệu Hóa", "Sổ Tay Tổng Hợp Phần Mềm", "Biên soạn cẩm nang sử dụng phần mềm chuẩn 7 chương chi tiết cho mọi đối tượng", "Tất cả", "so_tay_phan_mem.md & .docx", "scripts/docx-generator", "Hoàn thành", "100%", "Ngôn ngữ thực tế, hình ảnh minh họa, không dùng thuật ngữ khó hiểu"),
    ("40", "WBS-7.2", "Tài Liệu Hóa", "Sổ Tay Dành Riêng Cho Nhân Viên", "Tài liệu hướng dẫn ngắn gọn cho Nhân viên & Giáo viên: Chấm công, Xin phép, Giải trình", "Nhân viên", "so_tay_nhan_vien.md & .docx", "scripts/docx-generator", "Hoàn thành", "100%", "Trình tự việc cần làm hàng ngày, định kỳ và đột xuất"),
    ("41", "WBS-7.3", "Tài Liệu Hóa", "Sổ Tay Dành Riêng Cho Nhân Sự (HR)", "Cẩm nang nghiệp vụ chuyên sâu: Xử lý ngoại lệ, Nạp Excel, Tính công 1-chạm, Hoàn tác", "HR / Operator", "so_tay_hr.md & .docx", "scripts/docx-generator", "Hoàn thành", "100%", "Bộ quy tắc sống còn và mẹo thao tác tránh sai sót số liệu"),
    ("42", "WBS-7.4", "Tài Liệu Hóa", "Sổ Tay Dành Cho Quản Trị Viên (Admin)", "Tài liệu kỹ thuật: Cài đặt chi nhánh, Wifi, GPS, Phân quyền, Khắc phục sự cố mạng", "Admin", "so_tay_admin.md & .docx", "scripts/docx-generator", "Hoàn thành", "100%", "Hướng dẫn chi tiết từng màn hình quản trị và bảo mật"),
    ("43", "WBS-7.5", "Tài Liệu Hóa", "Trình Xuất Tự Động Word (.docx)", "Bộ script Node.js tự động chuyển đổi toàn bộ tài liệu Markdown sang Word có định dạng đẹp", "Dự Án", "scripts/docx-generator/convert_all.js", "docx npm package", "Hoàn thành", "100%", "Tạo tự động 4 file Word chuẩn văn bản doanh nghiệp"),

    # 8. QA & AUTOMATED TESTS
    ("44", "WBS-8.1", "Kiểm Thử (QA)", "Kiểm Thử Động Cơ Tính Công", "Bộ unit test kiểm tra toàn diện DayCalculator, đi trễ, về sớm, làm tròn công, tính ca", "Kỹ Thuật", "tests/ChamCong.Tests/EngineTests.cs", "xUnit & FluentAssertions", "Hoàn thành", "100%", "Bảo đảm 100% test case tính công chạy chính xác"),
    ("45", "WBS-8.2", "Kiểm Thử (QA)", "Kiểm Thử Quy Trình Phase 2 & ESS", "Bộ unit test kiểm tra đăng ký thiết bị, phê duyệt giải trình, xuất bản bảng chấm công", "Kỹ Thuật", "tests/ChamCong.Tests/Phase2Tests.cs", "xUnit", "Hoàn thành", "100%", "Mô phỏng đầy đủ chu trình từ nhân viên gửi đến HR chốt"),
    ("46", "WBS-8.3", "Kiểm Thử (QA)", "Kiểm Thử Xác Thực Thiết Bị & GPS", "Kiểm tra cơ chế chặn truy cập trái phép: sai MAC, ngoài bán kính GPS, sai Wifi", "Kỹ Thuật", "tests/ChamCong.Tests/DeviceAndGpsTests.cs", "xUnit", "Hoàn thành", "100%", "Đảm bảo tính bất khả xâm phạm của dữ liệu chấm công"),
    ("47", "WBS-8.4", "Kiểm Thử (QA)", "Kiểm Thử Đa Loại Nhân Sự & Lịch Ca", "Kiểm tra tính toán công cho giáo viên dạy theo lớp, nhân sự thử việc, part-time", "Kỹ Thuật", "tests/ChamCong.Tests/EmployeeTypeAndScheduleTests.cs", "xUnit", "Hoàn thành", "100%", "Bảo đảm tính đúng đắn cho mọi mô hình nhân sự Superbrain")
]

for row_data in completed_tasks:
    is_even = (row_idx % 2 == 0)
    for col_idx, val in enumerate(row_data, 1):
        cell = ws2.cell(row=row_idx, column=col_idx, value=val)
        cell.font = normal_font
        cell.border = thin_border
        if is_even:
            cell.fill = zebra_fill
            
        if col_idx in (1, 2, 6):
            cell.alignment = align_center
        elif col_idx in (9, 10):
            cell.alignment = align_center
            cell.font = success_font
            cell.fill = success_fill
        else:
            cell.alignment = align_left
    ws2.row_dimensions[row_idx].height = 22
    row_idx += 1

col_widths2 = [8, 12, 18, 26, 45, 16, 32, 28, 14, 16, 40]
for i, w in enumerate(col_widths2, 1):
    ws2.column_dimensions[get_column_letter(i)].width = w

# ==============================================================================
# SHEET 3: NGHIÊN CỨU & ĐỀ XUẤT TÍNH NĂNG PHÁT TRIỂN TIẾP THEO (ROADMAP / BACKLOG)
# ==============================================================================
ws3 = wb.create_sheet(title="3. Đề Xuất Phát Triển Thêm")
ws3.views.sheetView[0].showGridLines = True

ws3.merge_cells("A1:K1")
ws3["A1"] = "NGHIÊN CỨU & ĐỀ XUẤT TÍNH NĂNG MỞ RỘNG (PRODUCT ROADMAP & FUTURE BACKLOG)"
ws3["A1"].font = Font(name=font_family, size=15, bold=True, color="1E3A8A")

ws3.merge_cells("A2:K2")
ws3["A2"] = "Phân tích từ góc nhìn Giám đốc Dự án (PM / PO) nhằm tối ưu trải nghiệm, tự động hóa toàn diện và mở rộng quy mô nhượng quyền"
ws3["A2"].font = Font(name=font_family, size=10, italic=True, color="475569")

roadmap_headers = [
    "STT", "Mã Tính Năng", "Phân Nhóm Đề Xuất", "Tên Tính Năng Đề Xuất",
    "Mô Tả Chi Tiết & Giải Pháp Nghiệp Vụ", "Giá Trị Mang Lại (Business Value)",
    "Mức Độ Ưu Tiên", "Giai Đoạn Dự Kiến", "Độ Phức Tạp (Ước Tính)",
    "Đối Tượng Hưởng Lợi", "Rủi Ro & Khuyến Nghị Kỹ Thuật"
]

row_idx = 4
for col_idx, h in enumerate(roadmap_headers, 1):
    cell = ws3.cell(row=row_idx, column=col_idx, value=h)
    cell.font = header_font
    cell.fill = header_teal_fill
    cell.alignment = align_center
    cell.border = header_border
ws3.row_dimensions[row_idx].height = 28
row_idx += 1

future_features = [
    (
        "1", "FTR-NEXT-01", "Zalo Mini App Ecosystem",
        "Tích hợp Zalo Mini App Chấm Công Superbrain",
        "Xây dựng phiên bản Chấm công chạy trực tiếp trên nền tảng Zalo Mini App (ZMA). Nhân viên và Giáo viên mở Zalo bấm điểm danh 1 chạm, nhận thông báo đẩy qua Zalo Official Account (ZNS) và tra cứu công ngay trên Zalo.",
        "Tiện lợi tối đa vì 100% nhân viên đều cài Zalo; không cần tải app riêng; tỷ lệ quên chấm công giảm 70%; thông báo duyệt phép tức thì không tốn chi phí SMS.",
        "ƯU TIÊN CAO (P1)", "Phase 3 (Q1/2027)", "Trung bình (3 - 4 tuần)", "Nhân viên & Giáo viên",
        "Cần đăng ký tài khoản Zalo Doanh Nghiệp (OA) và xin cấp quyền API Định vị Vị trí (Location Permission) từ đội ngũ Zalo."
    ),
    (
        "2", "FTR-NEXT-02", "AI & Sinh Trắc Học",
        "Chấm Công Nhận Diện Khuôn Mặt AI (Face Liveness Detection)",
        "Tích hợp mô hình nhận diện khuôn mặt AI chống giả mạo (chống chụp ảnh lại từ màn hình hoặc dùng ảnh in). Nhân viên quét mặt qua camera điện thoại hoặc đặt 1 máy tính bảng (Tablet Kiosk) tại cửa chi nhánh.",
        "Triệt tiêu hoàn toàn gian lận chấm công hộ; trải nghiệm check-in không chạm (touchless) hiện đại, chỉ mất 0.5 giây/lượt; đồng bộ ngay với bảng công trung tâm.",
        "ƯU TIÊN CAO (P1)", "Phase 3 (Q2/2027)", "Phức tạp (4 - 6 tuần)", "Toàn bộ nhân sự",
        "Nên sử dụng giải pháp Hybrid: Chạy model nhận diện nhẹ (FaceMesh/InsightFace) ngay tại Client hoặc Docker API trên VPS để tối ưu chi phí và bảo mật ảnh cá nhân."
    ),
    (
        "3", "FTR-NEXT-03", "Tự Động Hóa Tính Lương",
        "Mô-đun Tính Lương Tự Động (Payroll Automation Engine)",
        "Kết nối trực tiếp dữ liệu bảng công cuối kỳ đã chốt sang bảng tính lương: Tự động tính lương cơ bản theo ngày công thực tế, lương phụ cấp, khấu trừ đi muộn, đóng BHXH, Thuế TNCN lũy tiến và phiếu lương điện tử (Payslip).",
        "Tiết kiệm 90% thời gian cho phòng Kế toán & HR; loại bỏ hoàn toàn sai sót khi copy-paste dữ liệu giữa file công và file lương; nhân viên xem phiếu lương bảo mật qua app.",
        "ƯU TIÊN TRUNG BÌNH (P2)", "Phase 3 (Q2/2027)", "Phức tạp (5 - 6 tuần)", "HR, Kế toán, Nhân viên",
        "Cần chuẩn hóa công thức tính lương của từng loại hợp đồng (Giáo viên tính theo tiết dạy vs Nhân viên văn phòng tính theo ngày công chuẩn)."
    ),
    (
        "4", "FTR-NEXT-04", "Quản Lý Ca Làm Việc Nâng Cao",
        "Chợ Ca Làm Việc & Đổi Ca Linh Hoạt (Shift Swap & Market)",
        "Cho phép giáo viên chủ động tạo yêu cầu 'Đổi ca dạy' hoặc 'Chuyển lớp' cho đồng nghiệp. Đồng nghiệp bấm 'Đồng ý' -> Hệ thống tự động chuyển thông báo đến Quản lý cơ sở để duyệt 1 chạm mà không cần nhắn tin tay.",
        "Giải quyết triệt để bài toán bù giờ, dạy thay đột xuất tại các trung tâm giáo dục; dữ liệu công tự động chuyển về đúng người dạy thay mà không làm rối bảng chấm công.",
        "ƯU TIÊN TRUNG BÌNH (P2)", "Phase 3 (Q3/2027)", "Trung bình (3 tuần)", "Giáo viên & Quản lý cơ sở",
        "Cần kiểm tra ràng buộc không cho phép một giáo viên dạy 2 ca trùng giờ nhau."
    ),
    (
        "5", "FTR-NEXT-05", "Thông Báo Đa Kênh Thông Minh",
        "Hệ Thống Thông Báo Đa Kênh (Telegram Bot & Zalo ZNS)",
        "Thiết lập Bot tự động nhắc nhở nhân viên trước giờ vào làm 10 phút nếu chưa check-in; tự động thông báo cho Quản lý cơ sở khi có nhân viên đi trễ quá 15 phút hoặc có đơn xin nghỉ phép khẩn cấp.",
        "Tăng tính chủ động và kỷ luật lao động; Quản lý nắm bắt ngay biến động quân số đầu ngày để kịp thời điều phối giáo viên đứng lớp dự phòng.",
        "ƯU TIÊN TRUNG BÌNH (P2)", "Phase 3 (Q3/2027)", "Đơn giản (2 tuần)", "Quản lý & Nhân viên",
        "Chi phí vận hành Bot Telegram là miễn phí; Zalo ZNS tính phí theo lượt tin tương đối thấp."
    ),
    (
        "6", "FTR-NEXT-06", "Báo Cáo & Phân Tích Thông Minh",
        "Dashboard People Analytics & Cảnh Báo Sức Khỏe Nhân Sự",
        "Biểu đồ phân tích chuyên sâu cho Ban Lãnh Đạo (CEO/HR Director): Heatmap tỷ lệ đi trễ theo từng cơ sở, tỷ lệ vắng mặt, tỷ lệ sử dụng phép năm, cảnh báo nguy cơ nghỉ việc dựa trên số ngày nghỉ đột xuất tăng cao.",
        "Cung cấp góc nhìn quản trị chiến lược dựa trên dữ liệu thực tế (Data-driven HR); so sánh hiệu suất kỷ luật giữa các chi nhánh để có chính sách khen thưởng kịp thời.",
        "ƯU TIÊN THẤP (P3)", "Phase 4 (Q4/2027)", "Trung bình (3 - 4 tuần)", "Ban Giám Đốc & HR Manager",
        "Xây dựng các View tổng hợp và Index tối ưu trong SQL Server để truy vấn báo cáo đa chiều tốc độ dưới 1 giây."
    ),
    (
        "7", "FTR-NEXT-07", "Tính Sẵn Sàng & Ngoại Tuyến",
        "Chế Độ Chấm Công Ngoại Tuyến (Offline Check-in & Sync Engine)",
        "Cơ chế cho phép nhân viên bấm chấm công trên máy tính/thiết bị ngay cả khi chi nhánh bị mất kết nối Internet tạm thời. Lượt chấm công được mã hóa bằng khóa bí mật (AES-256) lưu an toàn tại LocalStorage/IndexedDB và tự động đồng bộ khi có mạng.",
        "Loại bỏ 100% tình huống 'Mất mạng không chấm công được phải viết đơn giải trình'; bảo đảm tính liên tục và giảm tải áp lực khiếu nại cho bộ phận HR.",
        "ƯU TIÊN THẤP (P3)", "Phase 4 (Q4/2027)", "Phức tạp (4 tuần)", "Nhân viên & HR",
        "Cần cơ chế chống giả mạo đồng hồ hệ thống (Anti-Time Tampering) bằng cách so sánh timestamp mã hóa."
    ),
    (
        "8", "FTR-NEXT-08", "Mở Rộng Quản Trị Nhân Sự (HRM)",
        "Cổng Tuyển Dụng & Onboarding Nhân Sự Mới Tự Động",
        "Quy trình tự động hóa từ khi ứng viên trúng tuyển: Nộp hồ sơ số hóa (CCCD, Bằng cấp), ký cam kết bảo mật online -> Hệ thống tự động sinh Mã nhân viên, cấp tài khoản Chấm công và tạo Quỹ phép năm tương ứng.",
        "Giảm 80% công việc giấy tờ thủ công cho HR; tạo ấn tượng chuyên nghiệp, hiện đại ngay từ ngày đầu đi làm của nhân sự mới.",
        "ƯU TIÊN THẤP (P3)", "Phase 4 (Q4/2027)", "Trung bình (3 tuần)", "Bộ phận Tuyển dụng & HR",
        "Tích hợp chữ ký số cơ bản hoặc xác nhận OTP qua email/số điện thoại."
    )
]

for row_data in future_features:
    is_even = (row_idx % 2 == 0)
    for col_idx, val in enumerate(row_data, 1):
        cell = ws3.cell(row=row_idx, column=col_idx, value=val)
        cell.font = normal_font
        cell.border = thin_border
        if is_even:
            cell.fill = zebra_fill
            
        if col_idx in (1, 2, 8, 9, 10):
            cell.alignment = align_center
        elif col_idx == 7:
            cell.alignment = align_center
            if "P1" in val:
                cell.font = high_font
                cell.fill = high_fill
            elif "P2" in val:
                cell.font = warning_font
                cell.fill = warning_fill
            else:
                cell.font = small_font
        else:
            cell.alignment = align_left
    ws3.row_dimensions[row_idx].height = 55
    row_idx += 1

col_widths3 = [8, 16, 25, 32, 48, 45, 18, 18, 20, 20, 42]
for i, w in enumerate(col_widths3, 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

# ==============================================================================
# SHEET 4: MA TRẬN PHÂN QUYỀN VAI TRÒ (RACI & PERMISSION MATRIX)
# ==============================================================================
ws4 = wb.create_sheet(title="4. Ma Trận Phân Quyền (RBAC)")
ws4.views.sheetView[0].showGridLines = True

ws4.merge_cells("A1:G1")
ws4["A1"] = "MA TRẬN PHÂN QUYỀN HỆ THỐNG THEO VAI TRÒ (ROLE-BASED ACCESS CONTROL - RBAC)"
ws4["A1"].font = Font(name=font_family, size=15, bold=True, color="1E3A8A")

ws4.merge_cells("A2:G2")
ws4["A2"] = "Phân định quyền hạn chuẩn xác giữa 4 nhóm người dùng: Quản trị viên (Admin), Nhân sự (HR), Quản lý cơ sở (Manager), Nhân viên (Employee)"
ws4["A2"].font = Font(name=font_family, size=10, italic=True, color="475569")

rbac_headers = [
    "STT", "Nhóm Chức Năng", "Tính Năng Cụ Thể",
    "Nhân Viên (Employee)", "Quản Lý Bộ Phận (Manager)", "Nhân Sự (HR / Operator)", "Quản Trị Viên (System Admin)"
]

row_idx = 4
for col_idx, h in enumerate(rbac_headers, 1):
    cell = ws4.cell(row=row_idx, column=col_idx, value=h)
    cell.font = header_font
    cell.fill = header_purple_fill
    cell.alignment = align_center
    cell.border = header_border
ws4.row_dimensions[row_idx].height = 28
row_idx += 1

rbac_matrix = [
    ("1", "Chấm Công & Thiết Bị", "Chấm công hàng ngày trên PC / Mobile", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)"),
    ("2", "Chấm Công & Thiết Bị", "Đăng ký thiết bị cá nhân lần đầu", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)"),
    ("3", "Chấm Công & Thiết Bị", "Mở khóa thiết bị (Device Reset) khi đổi máy", "Không có quyền", "Không có quyền", "Duyệt mở khóa chi nhánh", "Toàn quyền toàn hệ thống"),
    ("4", "Chấm Công & Thiết Bị", "Rà soát & Xử lý lượt quẹt thẻ bất thường", "Không có quyền", "Xem quân số bộ phận", "Toàn quyền xử lý ngoại lệ", "Xem toàn hệ thống"),
    ("5", "Nghỉ Phép & Giải Trình", "Tạo đơn xin nghỉ phép & Giải trình bổ sung công", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)"),
    ("6", "Nghỉ Phép & Giải Trình", "Phê duyệt đơn xin nghỉ phép", "Không có quyền", "Duyệt nhân sự trực thuộc", "Duyệt & Quản lý quỹ phép", "Toàn quyền toàn hệ thống"),
    ("7", "Nghỉ Phép & Giải Trình", "Phê duyệt đơn giải trình công", "Không có quyền", "Duyệt nhân sự trực thuộc", "Duyệt & Bảo vệ ô công", "Toàn quyền toàn hệ thống"),
    ("8", "Nghỉ Phép & Giải Trình", "Nạp danh sách nghỉ hàng loạt từ Excel", "Không có quyền", "Không có quyền", "Toàn quyền thực hiện", "Toàn quyền toàn hệ thống"),
    ("9", "Bảng Chấm Công (Timesheet)", "Xem bảng công cá nhân chi tiết", "Chỉ xem công của mình", "Xem công của mình", "Xem công của mình", "Xem công của mình"),
    ("10", "Bảng Chấm Công (Timesheet)", "Xem bảng tổng hợp công toàn bộ phận", "Không có quyền", "Xem nhân sự trực thuộc", "Xem toàn bộ chi nhánh", "Xem toàn hệ thống"),
    ("11", "Tính Công 1-Chạm", "Chạy quy trình tính công 1-chạm (4 bước)", "Không có quyền", "Không có quyền", "Toàn quyền thực hiện kỳ công", "Toàn quyền quản trị"),
    ("12", "Tính Công 1-Chạm", "Sửa công thủ công & Sử dụng nút Hoàn tác (Undo)", "Không có quyền", "Không có quyền", "Toàn quyền thực hiện", "Toàn quyền quản trị"),
    ("13", "Tính Công 1-Chạm", "Chốt kỳ công & Xuất file Excel bảng lương", "Không có quyền", "Không có quyền", "Toàn quyền thực hiện", "Toàn quyền quản trị"),
    ("14", "Lịch Ca & Thời Gian Biểu", "Đăng ký ca làm việc linh hoạt", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)", "Toàn quyền (Cá nhân)"),
    ("15", "Lịch Ca & Thời Gian Biểu", "Phân ca & Xếp lịch làm việc nhân viên", "Không có quyền", "Quản lý ca trực thuộc", "Quản lý ca toàn chi nhánh", "Toàn quyền toàn hệ thống"),
    ("16", "Cấu Hình & Quản Trị", "Quản lý cơ cấu Chi nhánh / Cơ sở", "Không có quyền", "Không có quyền", "Không có quyền", "Toàn quyền cấu hình"),
    ("17", "Cấu Hình & Quản Trị", "Cấu hình Wifi, Tọa độ GPS, Bán kính", "Không có quyền", "Không có quyền", "Xem thông số", "Toàn quyền cấu hình"),
    ("18", "Cấu Hình & Quản Trị", "Cài đặt tham số giờ làm việc, ân hạn, phạt", "Không có quyền", "Không có quyền", "Đề xuất thay đổi", "Toàn quyền cấu hình"),
    ("19", "Cấu Hình & Quản Trị", "Quản lý tài khoản & Phân quyền vai trò", "Không có quyền", "Không có quyền", "Đổi pass hỗ trợ nhân viên", "Toàn quyền phân quyền"),
    ("20", "Cấu Hình & Quản Trị", "Xem nhật ký bảo mật hệ thống (Audit Logs)", "Không có quyền", "Không có quyền", "Không có quyền", "Toàn quyền kiểm toán")
]

for row_data in rbac_matrix:
    is_even = (row_idx % 2 == 0)
    for col_idx, val in enumerate(row_data, 1):
        cell = ws4.cell(row=row_idx, column=col_idx, value=val)
        cell.font = normal_font
        cell.border = thin_border
        if is_even:
            cell.fill = zebra_fill
            
        if col_idx in (1, 4, 5, 6, 7):
            cell.alignment = align_center
            if "Toàn quyền" in val or "Duyệt" in val:
                cell.font = bold_font
            elif "Không có quyền" in val:
                cell.font = small_font
        else:
            cell.alignment = align_left
    ws4.row_dimensions[row_idx].height = 22
    row_idx += 1

col_widths4 = [8, 26, 42, 25, 28, 30, 30]
for i, w in enumerate(col_widths4, 1):
    ws4.column_dimensions[get_column_letter(i)].width = w

# Save output
output_path = r"c:\Users\ADMIN\Documents\Superbrain\Project\ChamCong\Superbrain_Checklist_Du_An_Va_Nghien_Cuu_Tinh_Nang.xlsx"
wb.save(output_path)
print(f"Workbook successfully saved to: {output_path}")
