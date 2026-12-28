using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
[Route("api/[controller]")]
[Authorize(Policy = "RequireHR")]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public DashboardController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    /// <summary>
    /// Thống kê tổng quan dữ liệu chấm công theo tháng dành cho quản lý (Admin / HR):
    /// Báo cáo nhân viên đi đúng giờ (check-in trước/đúng giờ vào ca), đi trễ, tỷ lệ chuyên cần,
    /// danh sách chi tiết các lần trễ, biểu đồ xu hướng ngày trong tháng, và tình trạng điểm danh hôm nay.
    /// </summary>
    [HttpGet("monthly-overview")]
    public async Task<IActionResult> GetMonthlyOverview(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        [FromQuery] int? departmentId = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập trang tổng quan quản lý." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        int targetMonth = period.TargetMonth;
        int targetYear = period.TargetYear;
        var rangeFrom = period.FromDate;
        var rangeTo = period.ToDate;
        var today = nowLocal.Date;

        // Phân quyền hội sở
        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
        }

        // Lấy giờ bắt đầu ca chuẩn từ tham số
        var paramVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "SHIFT_STANDARD_HOURS" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);

        var shiftHours = string.IsNullOrWhiteSpace(paramVal) ? "08:00-17:00" : paramVal.Trim();
        var shiftParts = shiftHours.Split('-');
        var startStr = shiftParts.Length > 0 ? shiftParts[0].Trim() : "08:00";
        if (!TimeSpan.TryParse(startStr, out var standardStartTime))
        {
            standardStartTime = new TimeSpan(8, 0, 0);
            startStr = "08:00";
        }

        // Lấy giờ nghỉ trưa (mặc định 12:00 - 13:00)
        var lunchStartVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "LUNCH_BREAK_START" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        if (!TimeSpan.TryParse(lunchStartVal, out var lunchStartTime))
        {
            lunchStartTime = new TimeSpan(12, 0, 0);
        }

        var lunchMinVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "LUNCH_BREAK_MINUTES" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        int lunchMins = int.TryParse(lunchMinVal, out var lm) ? lm : 60;
        var lunchEndTime = lunchStartTime.Add(TimeSpan.FromMinutes(lunchMins));

        // Lấy thời gian du di (Grace Period) và số lần tối đa được du di trong tháng (Grace Max Times/Month)
        var graceMinVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "GRACE_PERIOD_MINUTES" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        int graceMinutes = int.TryParse(graceMinVal, out var gm) ? gm : 10;
        if (graceMinutes < 0) graceMinutes = 10;

        var graceMaxVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "GRACE_MAX_TIMES_MONTH" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        int graceMaxTimesMonth = int.TryParse(graceMaxVal, out var gmt) ? gmt : 2;
        if (graceMaxTimesMonth < 0) graceMaxTimesMonth = 2;

        var latePenaltyVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "LATE_PENALTY_MODE" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        string latePenaltyMode = string.IsNullOrWhiteSpace(latePenaltyVal) ? "FROM_SHIFT_START" : latePenaltyVal.Trim();

        // Mốc thời gian tính theo phút tròn (đảm bảo check-in trong khoảng 08:00:00 - 08:00:59 không bao giờ bị tính trễ)
        int standardStartMinutes = standardStartTime.Hours * 60 + standardStartTime.Minutes;
        int lunchStartMinutes = lunchStartTime.Hours * 60 + lunchStartTime.Minutes;
        int lunchEndMinutes = lunchEndTime.Hours * 60 + lunchEndTime.Minutes;

        // 1. Danh sách nhân viên
        var empQuery = _db.Employees.AsNoTracking();
        if (companyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == companyId.Value);
        }
        else if (allowedCompanies != null)
        {
            empQuery = empQuery.Where(e => allowedCompanies.Contains(e.CompanyId));
        }

        // Nhân viên đang làm việc trong kỳ lọc
        if (departmentId.HasValue)
        {
            empQuery = empQuery.Where(e => e.DepartmentId == departmentId.Value);
        }
        empQuery = empQuery.Where(e => e.StartDate <= rangeTo && (e.EndDate == null || e.EndDate >= rangeFrom));
        var employees = await empQuery.OrderBy(e => e.SortOrder).ThenBy(e => e.FullName).ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).ToList();

        var departments = await _db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        // 2. Lấy DailyPunchSummaries trong kỳ
        var punchQuery = _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate >= rangeFrom && p.WorkDate <= rangeTo);
        if (companyId.HasValue)
        {
            punchQuery = punchQuery.Where(p => p.CompanyId == companyId.Value);
        }
        var punchSummaries = await punchQuery.ToListAsync(ct);

        // 3. Lấy DayResults trong kỳ (đối với kỳ công đã import / tính)
        var dayResults = await _db.DayResults.AsNoTracking()
            .Where(r => empIds.Contains(r.EmployeeId) && r.Date >= rangeFrom && r.Date <= rangeTo)
            .ToListAsync(ct);

        // 4. Lấy WebAttendanceLogs trong kỳ
        var webLogs = await _db.WebAttendanceLogs.AsNoTracking()
            .Where(l => empCodes.Contains(l.EmployeeCode) && l.WorkDate >= rangeFrom && l.WorkDate <= rangeTo)
            .OrderBy(l => l.CheckTimeUtc)
            .ToListAsync(ct);

        // 5. Lấy đơn nghỉ phép trong kỳ
        var leaveRequests = await _db.LeaveRequests.AsNoTracking()
            .Where(r => empIds.Contains(r.EmployeeId) && r.Date >= rangeFrom && r.Date <= rangeTo)
            .ToListAsync(ct);

        var employeeRequests = await _db.EmployeeRequests.AsNoTracking()
            .Where(r => empCodes.Contains(r.EmployeeCode) && r.FromDate <= rangeTo && r.ToDate >= rangeFrom)
            .ToListAsync(ct);

        // Map hợp nhất chấm công theo (EmployeeCode, WorkDate)
        // Key: $"{empCode}_{date:yyyy-MM-dd}"
        var dailyPunchesMap = new Dictionary<string, (TimeSpan InTime, string Source)>();

        // Điền từ WebAttendanceLogs trước (lấy giờ vào sớm nhất)
        foreach (var log in webLogs)
        {
            var key = $"{log.EmployeeCode}_{log.WorkDate:yyyy-MM-dd}";
            var localTime = AttendancePunchService.ToVietnamTime(log.CheckTimeUtc).TimeOfDay;
            if (!dailyPunchesMap.TryGetValue(key, out var existing) || localTime < existing.InTime)
            {
                dailyPunchesMap[key] = (localTime, "WEB");
            }
        }

        // Điền đè từ DayResults (nếu có)
        foreach (var dr in dayResults)
        {
            var emp = employees.FirstOrDefault(e => e.Id == dr.EmployeeId);
            if (emp == null) continue;
            var key = $"{emp.EmployeeCode}_{dr.Date:yyyy-MM-dd}";

            if (!string.IsNullOrWhiteSpace(dr.InTime) && TimeSpan.TryParse(dr.InTime, out var ts))
            {
                dailyPunchesMap[key] = (ts, "CALCULATED");
            }
        }

        // Điền đè từ DailyPunchSummaries (nguồn tổng hợp chính xác nhất)
        foreach (var ps in punchSummaries)
        {
            if (ps.InTime.HasValue)
            {
                var key = $"{ps.EmployeeCode}_{ps.WorkDate:yyyy-MM-dd}";
                dailyPunchesMap[key] = (ps.InTime.Value, ps.Source);
            }
        }

        // Map đơn nghỉ phép đã duyệt
        // Key: $"{empCode}_{date:yyyy-MM-dd}"
        var leaveDates = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var lr in leaveRequests)
        {
            var emp = employees.FirstOrDefault(e => e.Id == lr.EmployeeId);
            if (emp != null)
            {
                leaveDates.Add($"{emp.EmployeeCode}_{lr.Date:yyyy-MM-dd}");
            }
        }
        foreach (var er in employeeRequests.Where(r => r.RequestType == "LEAVE" && r.Status == "APPROVED"))
        {
            for (var d = er.FromDate.Date; d <= er.ToDate.Date; d = d.AddDays(1))
            {
                leaveDates.Add($"{er.EmployeeCode}_{d:yyyy-MM-dd}");
            }
        }

        // Map đơn giải trình (để biết lần trễ nào đã có giải trình)
        var regularizationMap = employeeRequests
            .Where(r => r.RequestType == "REGULARIZATION")
            .ToLookup(r => $"{r.EmployeeCode}_{r.FromDate:yyyy-MM-dd}");

        // --- TÍNH TOÁN THỐNG KÊ CHI TIẾT ---
        int totalOnTimePunches = 0;
        int totalLatePunches = 0;
        int totalLateMinutes = 0;
        var lateDetailsList = new List<object>();

        // Thống kê theo từng nhân viên
        var employeeStatsList = new List<object>();

        // Map lưu trạng thái từng ngày của từng nhân viên: Key: $"{empCode}_{date:yyyy-MM-dd}", Value: "ON_TIME" / "LATE"
        var dailyEvalMap = new Dictionary<string, string>();
        // Map lưu số lượt du di đã dùng của nhân viên trước ngày hôm nay
        var empGraceUsedBeforeTodayMap = new Dictionary<string, int>();

        foreach (var emp in employees)
        {
            int empOnTime = 0;
            int empLate = 0;
            int empLateMinutes = 0;
            int empLeaveDays = 0;
            int empGraceUsedCount = 0; // Số lần đã dùng ân hạn / du di trong tháng dương lịch đang xét
            int currentEvalMonthKey = -1;

            // Duyệt từng ngày trong kỳ lọc
            for (var d = rangeFrom; d <= rangeTo; d = d.AddDays(1))
            {
                int monthKey = d.Year * 100 + d.Month;
                if (monthKey != currentEvalMonthKey)
                {
                    currentEvalMonthKey = monthKey;
                    empGraceUsedCount = 0;
                }
                // Ghi nhận số lần du di đã dùng trước ngày hôm nay
                if (d == today)
                {
                    empGraceUsedBeforeTodayMap[emp.EmployeeCode] = empGraceUsedCount;
                }

                // Kiểm tra trong thời gian làm việc của nhân viên
                if (d < emp.StartDate.Date) continue;
                if (emp.EndDate.HasValue && d > emp.EndDate.Value.Date) continue;

                var key = $"{emp.EmployeeCode}_{d:yyyy-MM-dd}";

                if (dailyPunchesMap.TryGetValue(key, out var punch))
                {
                    var inTime = punch.InTime;
                    int inMinutes = inTime.Hours * 60 + inTime.Minutes;

                    // QUY TẮC CỦA NGƯỜI DÙNG:
                    // 1. Đúng giờ ca sáng: inMinutes <= standardStartMinutes (ví dụ check-in 08:00:xx -> inMinutes = 480 <= 480 là ĐÚNG GIỜ!)
                    // 2. Đúng giờ ca chiều (đến sớm trong giờ nghỉ trưa trước ca chiều): inMinutes >= lunchStartMinutes && inMinutes <= lunchEndMinutes
                    //    -> Ví dụ check-in 12:30 là đi sớm ca chiều (13h) nên không tính đi trễ!
                    bool isStandardOnTime = inMinutes <= standardStartMinutes || (inMinutes >= lunchStartMinutes && inMinutes <= lunchEndMinutes);

                    if (isStandardOnTime)
                    {
                        empOnTime++;
                        totalOnTimePunches++;
                        dailyEvalMap[key] = "ON_TIME";
                    }
                    else
                    {
                        // Tính số phút đi trễ thô (rawLate) so với giờ vào ca tương ứng
                        int effectiveStartMin = inMinutes > lunchEndMinutes ? lunchEndMinutes : standardStartMinutes;
                        int rawLate = Math.Max(0, inMinutes - effectiveStartMin);

                        // CHÍNH SÁCH DU DI TRONG THÁNG (GRACE PERIOD & MAX TIMES):
                        // Vào trễ không quá số phút du di (ví dụ <= 10 phút) VÀ chưa vượt quá số lần du di tối đa trong tháng (ví dụ <= 2 lần)
                        bool isGracePardoned = false;
                        if (rawLate > 0 && rawLate <= graceMinutes && graceMaxTimesMonth > 0 && empGraceUsedCount < graceMaxTimesMonth)
                        {
                            empGraceUsedCount++;
                            isGracePardoned = true;
                        }

                        if (isGracePardoned)
                        {
                            // ĐƯỢC DU DI (ÂN HẠN): Tính là đúng giờ, không phạt phút trễ
                            empOnTime++;
                            totalOnTimePunches++;
                            dailyEvalMap[key] = "ON_TIME";
                        }
                        else
                        {
                            // ĐI TRỄ THẬT SỰ (quá số phút du di hoặc đã hết số lần du di trong tháng):
                            empLate++;
                            totalLatePunches++;
                            dailyEvalMap[key] = "LATE";

                            int mins = latePenaltyMode == "AFTER_GRACE" ? Math.Max(0, rawLate - graceMinutes) : rawLate;
                            empLateMinutes += mins;
                            totalLateMinutes += mins;

                            var hasReg = regularizationMap[key].FirstOrDefault();

                            lateDetailsList.Add(new
                            {
                                employeeCode = emp.EmployeeCode,
                                fullName = emp.FullName,
                                department = emp.DepartmentId.HasValue && departments.TryGetValue(emp.DepartmentId.Value, out var dname) ? dname : "Chưa phân bộ phận",
                                workDate = d.ToString("yyyy-MM-dd"),
                                workDateFormatted = d.ToString("dd/MM/yyyy"),
                                dayOfWeek = GetDayOfWeekName(d.DayOfWeek),
                                inTime = $"{inTime.Hours:D2}:{inTime.Minutes:D2}",
                                standardTime = inMinutes > lunchEndMinutes ? $"{lunchEndTime.Hours:D2}:{lunchEndTime.Minutes:D2}" : startStr,
                                lateMinutes = mins,
                                hasExplanation = hasReg != null,
                                explanationStatus = hasReg?.Status,
                                explanationReason = hasReg?.Reason
                            });
                        }
                    }
                }
                else if (leaveDates.Contains(key))
                {
                    empLeaveDays++;
                }
            }

            int presentDays = empOnTime + empLate;
            double punctualityRate = presentDays > 0 ? Math.Round((double)empOnTime * 100.0 / presentDays, 1) : 100.0;

            string statusTag = "Chưa phát sinh";
            if (presentDays > 0)
            {
                if (empLate == 0) statusTag = "Xuất sắc (100% đúng giờ)";
                else if (empLate <= 1) statusTag = "Tốt";
                else if (empLate <= 3) statusTag = "Cần lưu ý";
                else statusTag = "Thường xuyên đi trễ";
            }

            employeeStatsList.Add(new
            {
                employeeId = emp.Id,
                employeeCode = emp.EmployeeCode,
                fullName = emp.FullName,
                department = emp.DepartmentId.HasValue && departments.TryGetValue(emp.DepartmentId.Value, out var dname2) ? dname2 : "Chưa phân bộ phận",
                onTimeCount = empOnTime,
                lateCount = empLate,
                totalLateMinutes = empLateMinutes,
                leaveDays = empLeaveDays,
                presentDays = presentDays,
                punctualityRate = punctualityRate,
                statusTag = statusTag
            });
        }

        // Thống kê theo ngày trong kỳ (Daily Trend Chart)
        var dailyTrend = new List<object>();
        var lastDateToTrend = (rangeFrom <= today && today <= rangeTo) ? today : rangeTo;
        if (lastDateToTrend > rangeTo) lastDateToTrend = rangeTo;

        for (var d = rangeFrom; d <= lastDateToTrend; d = d.AddDays(1))
        {
            int dOnTime = 0;
            int dLate = 0;
            int dLeave = 0;

            foreach (var emp in employees)
            {
                if (d < emp.StartDate.Date) continue;
                if (emp.EndDate.HasValue && d > emp.EndDate.Value.Date) continue;

                var key = $"{emp.EmployeeCode}_{d:yyyy-MM-dd}";
                if (dailyEvalMap.TryGetValue(key, out var evalStatus))
                {
                    if (evalStatus == "ON_TIME") dOnTime++;
                    else dLate++;
                }
                else if (leaveDates.Contains(key))
                {
                    dLeave++;
                }
            }

            dailyTrend.Add(new
            {
                date = d.ToString("dd/MM"),
                fullDate = d.ToString("yyyy-MM-dd"),
                dayOfWeek = GetDayOfWeekName(d.DayOfWeek),
                isWeekend = d.DayOfWeek == DayOfWeek.Sunday || d.DayOfWeek == DayOfWeek.Saturday,
                onTimeCount = dOnTime,
                lateCount = dLate,
                leaveCount = dLeave,
                totalActive = dOnTime + dLate
            });
        }

        // Thống kê hôm nay (Today Status)
        int todayCheckedIn = 0;
        int todayOnTime = 0;
        int todayLate = 0;
        var todayEmployeesList = new List<object>();

        if (rangeFrom <= today && today <= rangeTo)
        {
            foreach (var emp in employees)
            {
                if (today < emp.StartDate.Date) continue;
                if (emp.EndDate.HasValue && today > emp.EndDate.Value.Date) continue;

                var key = $"{emp.EmployeeCode}_{today:yyyy-MM-dd}";
                bool hasPunch = dailyPunchesMap.TryGetValue(key, out var punch);
                bool isLeave = leaveDates.Contains(key);

                string todayStatus;
                string? todayInTime = null;
                int minsLate = 0;

                if (hasPunch)
                {
                    todayCheckedIn++;
                    todayInTime = $"{punch.InTime.Hours:D2}:{punch.InTime.Minutes:D2}";
                    int todayInMin = punch.InTime.Hours * 60 + punch.InTime.Minutes;

                    bool isTodayOnTime = todayInMin <= standardStartMinutes || (todayInMin >= lunchStartMinutes && todayInMin <= lunchEndMinutes);
                    if (isTodayOnTime)
                    {
                        todayOnTime++;
                        todayStatus = "Đúng giờ";
                    }
                    else
                    {
                        int effectiveStartMin = todayInMin > lunchEndMinutes ? lunchEndMinutes : standardStartMinutes;
                        int rawLate = Math.Max(0, todayInMin - effectiveStartMin);

                        empGraceUsedBeforeTodayMap.TryGetValue(emp.EmployeeCode, out int usedBefore);
                        bool isTodayPardoned = rawLate <= graceMinutes && graceMaxTimesMonth > 0 && usedBefore < graceMaxTimesMonth;

                        if (isTodayPardoned)
                        {
                            todayOnTime++;
                            todayStatus = $"Được du di ({usedBefore + 1}/{graceMaxTimesMonth})";
                            minsLate = 0;
                        }
                        else
                        {
                            todayLate++;
                            minsLate = latePenaltyMode == "AFTER_GRACE" ? Math.Max(0, rawLate - graceMinutes) : rawLate;
                            todayStatus = "Đi trễ";
                        }
                    }
                }
                else if (isLeave)
                {
                    todayStatus = "Nghỉ phép";
                }
                else
                {
                    todayStatus = "Chưa chấm công";
                }

                todayEmployeesList.Add(new
                {
                    employeeCode = emp.EmployeeCode,
                    fullName = emp.FullName,
                    department = emp.DepartmentId.HasValue && departments.TryGetValue(emp.DepartmentId.Value, out var dname3) ? dname3 : "-",
                    inTime = todayInTime,
                    status = todayStatus,
                    lateMinutes = minsLate
                });
            }
        }

        // Đếm việc cần xử lý (Pending queues — lọc chuẩn theo phạm vi hội sở)
        bool IsCompanyInScope(int? cid)
        {
            if (companyId.HasValue) return cid == companyId.Value;
            if (allowedCompanies != null) return cid.HasValue && allowedCompanies.Contains(cid.Value);
            return true;
        }
        var pendingReqRows = await _db.EmployeeRequests.AsNoTracking()
            .Where(r => r.Status == "PENDING_HR")
            .Select(r => new { r.CompanyId, r.RequestType })
            .ToListAsync(ct);
        int pendingLeaves = pendingReqRows.Count(r => r.RequestType == "LEAVE" && IsCompanyInScope(r.CompanyId));
        int pendingRegularizations = pendingReqRows.Count(r => r.RequestType == "REGULARIZATION" && IsCompanyInScope(r.CompanyId));

        var pendingDevRows = await _db.EmployeeDevices.AsNoTracking()
            .Where(d => d.ApprovalStatus == "PENDING" && d.IsActiveSlot)
            .Select(d => d.CompanyId)
            .ToListAsync(ct);
        int pendingDevices = pendingDevRows.Count(cid => IsCompanyInScope(cid));

        int totalPunches = totalOnTimePunches + totalLatePunches;
        double overallOnTimeRate = totalPunches > 0 ? Math.Round((double)totalOnTimePunches * 100.0 / totalPunches, 1) : 100.0;
        double avgLateMins = totalLatePunches > 0 ? Math.Round((double)totalLateMinutes / totalLatePunches, 1) : 0;

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            fromDate = rangeFrom.ToString("yyyy-MM-dd"),
            toDate = rangeTo.ToString("yyyy-MM-dd"),
            isCustomRange = period.IsCustomRange,
            periodLabel = period.PeriodLabel,
            companyId,
            standardStartTime = startStr,
            gracePeriodMinutes = graceMinutes,
            graceMaxTimesMonth = graceMaxTimesMonth,
            kpis = new
            {
                totalEmployees = employees.Count,
                totalPunches,
                onTimePunches = totalOnTimePunches,
                latePunches = totalLatePunches,
                onTimeRate = overallOnTimeRate,
                totalLateMinutes,
                averageLateMinutes = avgLateMins,
                totalLeaveCount = leaveDates.Count,
                todayCheckedIn,
                todayOnTime,
                todayLate,
                todayNotCheckedIn = Math.Max(0, employees.Count - todayCheckedIn),
                pendingActionCount = pendingLeaves + pendingRegularizations + pendingDevices,
                pendingLeaves,
                pendingRegularizations,
                pendingDevices,
                gracePeriodMinutes = graceMinutes,
                graceMaxTimesMonth = graceMaxTimesMonth
            },
            employeeStats = employeeStatsList,
            lateDetails = lateDetailsList,
            dailyTrend,
            todayStatus = todayEmployeesList
        });
    }

    /// <summary>
    /// API tổng hợp All-in-One Dashboard: Nhân sự theo bộ phận & hình thức, Báo cáo công việc ngày,
    /// Dự án & Công việc (theo trạng thái, Blocker/Quá hạn), và Hàng đợi phê duyệt / Cảnh báo theo phân quyền công ty.
    /// Không trả thông tin lương chi tiết.
    /// </summary>
    [HttpGet("all-in-one")]
    public async Task<IActionResult> GetAllInOne(
        [FromQuery] int? companyId,
        [FromQuery] string? workDate,
        [FromQuery] int? departmentId,
        [FromQuery] int? month = null,
        [FromQuery] int? year = null,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập trang tổng quan quản lý." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        bool hasPeriodParams = month.HasValue || year.HasValue || !string.IsNullOrWhiteSpace(fromDate) || !string.IsNullOrWhiteSpace(toDate);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);

        var targetDate = nowLocal.Date;
        if (!string.IsNullOrWhiteSpace(workDate) &&
            DateTime.TryParseExact(workDate.Trim(), "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var parsedDate))
        {
            targetDate = parsedDate.Date;
        }
        else if (!string.IsNullOrWhiteSpace(toDate))
        {
            targetDate = period.ToDate <= nowLocal.Date ? period.ToDate : nowLocal.Date;
        }

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
        }

        bool IsCompanyAllowed(int? itemCompanyId)
        {
            if (companyId.HasValue) return itemCompanyId == companyId.Value;
            if (allowedCompanies != null) return itemCompanyId.HasValue && allowedCompanies.Contains(itemCompanyId.Value);
            return true;
        }

        // 1. Phòng ban & Nhân sự đang làm việc
        var deptQuery = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQuery = deptQuery.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQuery = deptQuery.Where(d => allowedCompanies.Contains(d.CompanyId));
        var departments = await deptQuery.OrderBy(d => d.SortOrder).ThenBy(d => d.Name)
            .Select(d => new { d.Id, d.Name })
            .ToListAsync(ct);
        var deptNameMap = departments.ToDictionary(d => d.Id, d => d.Name);

        var empQuery = _db.Employees.AsNoTracking()
            .Where(e => e.StartDate <= targetDate && (e.EndDate == null || e.EndDate >= targetDate) && e.EmploymentStatus != "RESIGNED");
        if (companyId.HasValue) empQuery = empQuery.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQuery = empQuery.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) empQuery = empQuery.Where(e => e.DepartmentId == departmentId.Value);

        var employees = await empQuery.OrderBy(e => e.SortOrder).ThenBy(e => e.FullName).ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).ToList();
        var empById = employees.ToDictionary(e => e.Id);

        // 2. Chấm công ngày & Báo cáo công việc hằng ngày (DailyWorkLogs)
        var logsByEmpId = await _db.DailyWorkLogs.AsNoTracking()
            .Where(l => empIds.Contains(l.EmployeeId) && l.WorkDate == targetDate)
            .ToDictionaryAsync(l => l.EmployeeId, ct);

        var punchQuery = _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate == targetDate);
        if (companyId.HasValue) punchQuery = punchQuery.Where(p => p.CompanyId == companyId.Value);
        var punchList = await punchQuery.ToListAsync(ct);
        var punchesByKey = new Dictionary<string, DailyPunchSummary>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in punchList)
        {
            punchesByKey[$"{p.CompanyId}_{p.EmployeeCode}"] = p;
        }

        var dailyWorkItems = employees.Select(e =>
        {
            logsByEmpId.TryGetValue(e.Id, out var log);
            punchesByKey.TryGetValue($"{e.CompanyId}_{e.EmployeeCode}", out var punch);
            string deptName = e.DepartmentId.HasValue && deptNameMap.TryGetValue(e.DepartmentId.Value, out var dn) ? dn : "Chưa phân bộ phận";
            bool hasPunchedIn = punch != null && punch.InTime.HasValue;
            bool hasSubmitted = log != null && !string.IsNullOrWhiteSpace(log.KeyTasks);
            return new
            {
                employeeId = e.Id,
                employeeCode = e.EmployeeCode,
                fullName = e.FullName,
                departmentId = e.DepartmentId,
                departmentName = deptName,
                positionTitle = e.PositionTitle,
                employeeType = string.IsNullOrWhiteSpace(e.EmployeeType) ? "STANDARD" : e.EmployeeType,
                employmentStatus = string.IsNullOrWhiteSpace(e.EmploymentStatus) ? "OFFICIAL" : e.EmploymentStatus,
                hasPunchedIn,
                firstInTime = punch?.InTime?.ToString(@"hh\:mm"),
                lastOutTime = punch?.OutTime?.ToString(@"hh\:mm"),
                hasSubmittedTasks = hasSubmitted,
                keyTasks = log?.KeyTasks,
                progressPercent = log?.ProgressPercent ?? 0,
                status = log?.Status ?? "NOT_SUBMITTED",
                notes = log?.Notes,
                updatedAt = log?.UpdatedAt
            };
        }).ToList();

        // 3. Dự án & Công việc (Projects & Tasks)
        var projectQuery = _db.Projects.AsNoTracking();
        if (companyId.HasValue) projectQuery = projectQuery.Where(p => p.CompanyId == companyId.Value);
        else if (allowedCompanies != null) projectQuery = projectQuery.Where(p => allowedCompanies.Contains(p.CompanyId));
        if (departmentId.HasValue) projectQuery = projectQuery.Where(p => p.DepartmentId == departmentId.Value);
        var projects = await projectQuery.OrderByDescending(p => p.CreatedAt).ToListAsync(ct);

        var taskQuery = _db.Tasks.AsNoTracking().Where(t => !t.IsTemplate);
        if (companyId.HasValue) taskQuery = taskQuery.Where(t => t.CompanyId == companyId.Value);
        else if (allowedCompanies != null) taskQuery = taskQuery.Where(t => allowedCompanies.Contains(t.CompanyId));
        if (departmentId.HasValue) taskQuery = taskQuery.Where(t => t.DepartmentId == departmentId.Value);
        var tasks = await taskQuery.ToListAsync(ct);

        var tasksByProject = tasks.Where(t => t.ProjectId.HasValue)
            .GroupBy(t => t.ProjectId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());

        var projectHighlights = projects
            .Where(p => p.Status != "CANCELLED")
            .OrderBy(p => p.Status == "ACTIVE" ? 0 : p.Status == "PLANNING" ? 1 : p.Status == "ON_HOLD" ? 2 : 3)
            .ThenBy(p => p.DueDate)
            .Take(8)
            .Select(p =>
            {
                tasksByProject.TryGetValue(p.Id, out var pTasks);
                pTasks ??= new List<TaskItem>();
                int totalT = pTasks.Count;
                int doneT = pTasks.Count(t => t.Status == "DONE");
                int blockedT = pTasks.Count(t => t.Status == "BLOCKED");
                empById.TryGetValue(p.OwnerEmployeeId, out var owner);
                return new
                {
                    p.Id,
                    p.Code,
                    p.Name,
                    p.Status,
                    p.Priority,
                    p.ProgressPercent,
                    p.DueDate,
                    p.CompletionScore,
                    p.CompletionRating,
                    ownerName = owner?.FullName ?? "-",
                    totalTasks = totalT,
                    completedTasks = doneT,
                    blockedTasks = blockedT
                };
            }).ToList();

        var projectNameMap = projects.ToDictionary(p => p.Id, p => p.Name);
        var blockedOrOverdueTasks = tasks
            .Where(t => t.Status == "BLOCKED" || (t.Status != "DONE" && t.DueDate.Date < targetDate))
            .OrderByDescending(t => t.Status == "BLOCKED")
            .ThenBy(t => t.DueDate)
            .Take(12)
            .Select(t =>
            {
                empById.TryGetValue(t.AssigneeId, out var assignee);
                return new
                {
                    t.Id,
                    t.Title,
                    t.Status,
                    t.Priority,
                    t.DueDate,
                    t.BlockerReason,
                    t.ProgressPercent,
                    isOverdue = t.Status != "DONE" && t.DueDate.Date < targetDate,
                    assigneeName = assignee?.FullName ?? "-",
                    assigneeCode = assignee?.EmployeeCode ?? "",
                    projectName = t.ProjectId.HasValue && projectNameMap.TryGetValue(t.ProjectId.Value, out var pn) ? pn : null
                };
            }).ToList();

        var employeeTaskCounts = tasks
            .GroupBy(t => t.AssigneeId)
            .Select(g => new
            {
                employeeId = g.Key,
                totalTasks = g.Count(),
                doneTasks = g.Count(t => t.Status == "DONE"),
                inProgressTasks = g.Count(t => t.Status == "IN_PROGRESS"),
                blockedTasks = g.Count(t => t.Status == "BLOCKED")
            }).ToList();

        // 4. Cơ cấu bộ phận & hình thức nhân sự
        var departmentBreakdown = dailyWorkItems
            .GroupBy(x => x.departmentName)
            .Select(g =>
            {
                int total = g.Count();
                int punched = g.Count(x => x.hasPunchedIn);
                int submitted = g.Count(x => x.hasSubmittedTasks);
                return new
                {
                    departmentName = g.Key,
                    employeeCount = total,
                    punchedCount = punched,
                    submittedWorkCount = submitted,
                    avgWorkProgress = submitted > 0 ? Math.Round(g.Where(x => x.hasSubmittedTasks).Average(x => x.progressPercent), 1) : 0
                };
            })
            .OrderByDescending(x => x.employeeCount)
            .ToList();

        // 5. Hàng đợi xử lý & Cảnh báo (lọc theo phạm vi công ty)
        var pendingReqs = await _db.EmployeeRequests.AsNoTracking()
            .Where(r => r.Status == "PENDING_HR")
            .Select(r => new { r.CompanyId, r.RequestType })
            .ToListAsync(ct);
        int pendingLeaves = pendingReqs.Count(r => r.RequestType == "LEAVE" && IsCompanyAllowed(r.CompanyId));
        int pendingRegularizations = pendingReqs.Count(r => r.RequestType == "REGULARIZATION" && IsCompanyAllowed(r.CompanyId));

        var pendingDevs = await _db.EmployeeDevices.AsNoTracking()
            .Where(d => d.ApprovalStatus == "PENDING" && d.IsActiveSlot)
            .Select(d => d.CompanyId)
            .ToListAsync(ct);
        int pendingDevices = pendingDevs.Count(cid => IsCompanyAllowed(cid));

        var contractTargetDate = targetDate.AddDays(30);
        var expiringContractsQ = from c in _db.LaborContracts.AsNoTracking()
                                 join e in _db.Employees.AsNoTracking() on c.EmployeeId equals e.Id
                                 where c.Status == "ACTIVE" && c.ExpiryDate != null && c.ExpiryDate >= targetDate && c.ExpiryDate <= contractTargetDate
                                 select e.CompanyId;
        var expiringContractsList = await expiringContractsQ.ToListAsync(ct);
        int expiringContracts = expiringContractsList.Count(cid => IsCompanyAllowed(cid));

        var offboardingsQ = from o in _db.OffboardingRequests.AsNoTracking()
                            join e in _db.Employees.AsNoTracking() on o.EmployeeId equals e.Id
                            where o.Status == "IN_PROGRESS" || o.Status == "READY_FOR_DIRECTOR"
                            select new { e.CompanyId, o.Status };
        var offboardingList = await offboardingsQ.ToListAsync(ct);
        int pendingOffboardings = offboardingList.Count(x => IsCompanyAllowed(x.CompanyId));
        int readyForDirectorOffboardings = offboardingList.Count(x => x.Status == "READY_FOR_DIRECTOR" && IsCompanyAllowed(x.CompanyId));

        // 6. Tín hiệu nhanh các phân hệ mở rộng (Module Pulse: Biểu mẫu, Tài sản, Đào tạo, Tuyển dụng, Hạng mục duyệt)
        var monthStart = hasPeriodParams ? period.FromDate : new DateTime(targetDate.Year, targetDate.Month, 1);
        var monthEndExcl = hasPeriodParams ? period.ToDate.AddDays(1) : monthStart.AddMonths(1);

        var formsQ = _db.FormSubmissions.AsNoTracking()
            .Where(s => s.CreatedAt >= monthStart && s.CreatedAt < monthEndExcl);
        if (companyId.HasValue) formsQ = formsQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) formsQ = formsQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        if (departmentId.HasValue) formsQ = formsQ.Where(s => s.DepartmentId == departmentId.Value);
        var monthFormRows = await formsQ.Select(s => new { s.Status, s.TotalAmount }).ToListAsync(ct);

        var pendingFormsAllQ = _db.FormSubmissions.AsNoTracking().Where(s => s.Status == "PRINTED_PENDING");
        if (companyId.HasValue) pendingFormsAllQ = pendingFormsAllQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) pendingFormsAllQ = pendingFormsAllQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        int pendingFormSubmissions = await pendingFormsAllQ.CountAsync(ct);

        var assetsQ = _db.Assets.AsNoTracking();
        if (companyId.HasValue) assetsQ = assetsQ.Where(a => a.CompanyId == companyId.Value);
        else if (allowedCompanies != null) assetsQ = assetsQ.Where(a => allowedCompanies.Contains(a.CompanyId));
        var assetRows = await assetsQ.Select(a => new { a.Status, a.CurrentEmployeeId }).ToListAsync(ct);

        var leavingCutoff = targetDate.AddDays(30);
        var atRiskAssets = await (
            from a in assetsQ
            join e in _db.Employees.AsNoTracking() on a.CurrentEmployeeId equals e.Id
            where a.Status == "ASSIGNED" && (e.EmploymentStatus == "RESIGNED" || (e.EndDate.HasValue && e.EndDate.Value <= leavingCutoff))
            select a.Id
        ).CountAsync(ct);

        var candQ = _db.Candidates.AsNoTracking();
        if (companyId.HasValue) candQ = candQ.Where(c => c.CompanyId == companyId.Value);
        else if (allowedCompanies != null) candQ = candQ.Where(c => allowedCompanies.Contains(c.CompanyId));
        var candRows = await candQ.Select(c => new { c.PipelineStage, c.CreatedAt, c.UpdatedAt }).ToListAsync(ct);
        int activeCandidates = candRows.Count(c => c.PipelineStage != "HIRED" && c.PipelineStage != "REJECTED" && c.PipelineStage != "TALENT_POOL");
        int interviewingCandidates = candRows.Count(c => c.PipelineStage == "INTERVIEW_1" || c.PipelineStage == "INTERVIEW_2");
        int hiredThisMonth = candRows.Count(c => c.PipelineStage == "HIRED" && (c.UpdatedAt ?? c.CreatedAt) >= monthStart && (c.UpdatedAt ?? c.CreatedAt) < monthEndExcl);

        var quizEmpIdsSet = (await _db.TrainingQuizResults.AsNoTracking()
            .Where(q => empIds.Contains(q.EmployeeId))
            .Select(q => new { q.EmployeeId, q.ScorePercent })
            .ToListAsync(ct));
        double quizCompletionRate = employees.Count > 0
            ? Math.Round(quizEmpIdsSet.Select(q => q.EmployeeId).Distinct().Count() * 100.0 / employees.Count, 1)
            : 0;
        double avgQuizScore = quizEmpIdsSet.Count > 0
            ? Math.Round((double)quizEmpIdsSet.Average(q => q.ScorePercent), 1)
            : 0;

        var activeDocsQ = _db.TrainingDocuments.AsNoTracking();
        if (companyId.HasValue) activeDocsQ = activeDocsQ.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) activeDocsQ = activeDocsQ.Where(d => allowedCompanies.Contains(d.CompanyId));
        int activeDocsCount = await activeDocsQ.CountAsync(ct);

        var projIds = projects.Select(p => p.Id).ToList();
        int pendingDeliverables = projIds.Count > 0
            ? await _db.ProjectDeliverables.AsNoTracking()
                .CountAsync(d => projIds.Contains(d.ProjectId) && d.NeedDirectorApproval && (d.Status == "SUBMITTED" || d.Status == "PENDING_APPROVAL"), ct)
            : 0;

        // Dịch vụ đăng ký bên ngoài & khoản phát sinh cố định (theo đúng quyền xem của user)
        var currentEmpForSvc = await _access.GetCurrentEmployeeAsync(companyId, false, ct);
        var recSvcQ = _db.RecurringServices.AsNoTracking()
            .Include(s => s.Managers)
            .Where(s => s.Status == "ACTIVE");
        if (companyId.HasValue) recSvcQ = recSvcQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) recSvcQ = recSvcQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        recSvcQ = RecurringServiceHelper.ApplyVisibilityScope(recSvcQ, _access.IsDirectorOrAdmin, _access.User.UserId(), currentEmpForSvc?.Id);
        var activeRecServices = await recSvcQ.ToListAsync(ct);

        int recMonth = period.TargetMonth;
        int recYear = period.TargetYear;
        int overdueServicesCount = activeRecServices.Count(s => s.NextDueDate.Date < nowLocal.Date);
        int dueSoonServicesCount = activeRecServices.Count(s =>
        {
            var d = (s.NextDueDate.Date - nowLocal.Date).Days;
            return d >= 0 && d <= Math.Max(s.ReminderDaysBefore, 7);
        });
        decimal monthRecurringExpenseTotal = activeRecServices
            .Where(s => s.EntryType == "EXPENSE" &&
                        (RecurringServiceHelper.ProjectDueDatesInMonth(s, recYear, recMonth).Count > 0 || s.NextDueDate.Date < nowLocal.Date))
            .Sum(s => s.Amount);

        return Ok(new
        {
            workDate = targetDate.ToString("yyyy-MM-dd"),
            departments,
            workforce = new
            {
                totalEmployees = employees.Count,
                byType = new
                {
                    standard = employees.Count(e => string.IsNullOrWhiteSpace(e.EmployeeType) || e.EmployeeType == "STANDARD"),
                    remote = employees.Count(e => e.EmployeeType == "REMOTE"),
                    parttime = employees.Count(e => e.EmployeeType == "PARTTIME"),
                    parttimeHourly = employees.Count(e => e.EmployeeType == "PARTTIME_HOURLY")
                },
                byStatus = new
                {
                    official = employees.Count(e => e.EmploymentStatus == "OFFICIAL"),
                    probation = employees.Count(e => e.EmploymentStatus == "PROBATION"),
                    maternity = employees.Count(e => e.EmploymentStatus == "MATERNITY"),
                    suspended = employees.Count(e => e.EmploymentStatus == "SUSPENDED")
                },
                departmentBreakdown
            },
            dailyWork = new
            {
                totalEmployees = dailyWorkItems.Count,
                punchedCount = dailyWorkItems.Count(x => x.hasPunchedIn),
                submittedCount = dailyWorkItems.Count(x => x.hasSubmittedTasks),
                completedCount = dailyWorkItems.Count(x => x.status == "COMPLETED"),
                blockedCount = dailyWorkItems.Count(x => x.status == "BLOCKED"),
                avgProgress = dailyWorkItems.Any(x => x.hasSubmittedTasks)
                    ? Math.Round(dailyWorkItems.Where(x => x.hasSubmittedTasks).Average(x => x.progressPercent), 1)
                    : 0,
                items = dailyWorkItems
            },
            projectsAndTasks = new
            {
                totalProjects = projects.Count(p => p.Status != "CANCELLED"),
                activeProjects = projects.Count(p => p.Status == "ACTIVE"),
                planningProjects = projects.Count(p => p.Status == "PLANNING"),
                completedProjects = projects.Count(p => p.Status == "COMPLETED"),
                totalTasks = tasks.Count,
                overdueTasks = tasks.Count(t => t.Status != "DONE" && t.DueDate.Date < targetDate),
                taskStatusBreakdown = new
                {
                    backlog = tasks.Count(t => t.Status == "BACKLOG"),
                    todo = tasks.Count(t => t.Status == "TODO"),
                    inProgress = tasks.Count(t => t.Status == "IN_PROGRESS"),
                    blocked = tasks.Count(t => t.Status == "BLOCKED"),
                    done = tasks.Count(t => t.Status == "DONE")
                },
                projects = projectHighlights,
                blockedOrOverdueTasks,
                employeeTaskCounts
            },
            modulePulse = new
            {
                training = new
                {
                    activeDocsCount,
                    quizCompletedEmployees = quizEmpIdsSet.Select(q => q.EmployeeId).Distinct().Count(),
                    quizCompletionRate,
                    avgQuizScore
                },
                forms = new
                {
                    monthTotalCount = monthFormRows.Count,
                    pendingSignedCount = pendingFormSubmissions,
                    approvedCount = monthFormRows.Count(f => f.Status == "SIGNED_APPROVED"),
                    totalRequestedAmount = monthFormRows.Where(f => f.Status != "CANCELLED" && f.Status != "REJECTED").Sum(f => f.TotalAmount ?? 0m),
                    approvedAmount = monthFormRows.Where(f => f.Status == "SIGNED_APPROVED").Sum(f => f.TotalAmount ?? 0m)
                },
                assets = new
                {
                    totalCount = assetRows.Count,
                    assignedCount = assetRows.Count(a => a.Status == "ASSIGNED"),
                    availableCount = assetRows.Count(a => a.Status == "AVAILABLE"),
                    maintenanceCount = assetRows.Count(a => a.Status == "MAINTENANCE"),
                    atRiskCount = atRiskAssets
                },
                recruitment = new
                {
                    totalCandidates = candRows.Count,
                    activeCandidates,
                    interviewingCandidates,
                    hiredThisMonth
                },
                recurringServices = new
                {
                    activeCount = activeRecServices.Count,
                    overdueCount = overdueServicesCount,
                    dueSoonCount = dueSoonServicesCount,
                    monthExpenseTotal = monthRecurringExpenseTotal
                }
            },
            pendingQueues = new
            {
                pendingLeaves,
                pendingRegularizations,
                pendingDevices,
                expiringContracts,
                pendingOffboardings,
                readyForDirectorOffboardings,
                pendingFormSubmissions,
                atRiskAssets,
                pendingDeliverables,
                overdueServices = overdueServicesCount,
                dueSoonServices = dueSoonServicesCount,
                totalPending = pendingLeaves + pendingRegularizations + pendingDevices + expiringContracts + pendingOffboardings + pendingFormSubmissions + atRiskAssets + overdueServicesCount + pendingDeliverables
            }
        });
    }

    // =========================================================================
    // EXECUTIVE MONTHLY CALENDAR (SINH NHẬT · DỊCH VỤ TỚI HẠN · HĐ SẮP HẾT HẠN · DỰ ÁN · PART-TIME)
    // =========================================================================
    [HttpGet("executive-calendar")]
    public async Task<IActionResult> GetExecutiveCalendar(
        [FromQuery] int? companyId,
        [FromQuery] int? month = null,
        [FromQuery] int? year = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập lịch điều hành." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var today = nowLocal.Date;
        int targetMonth = month is >= 1 and <= 12 ? month.Value : today.Month;
        int targetYear = year is >= 2020 and <= 2100 ? year.Value : today.Year;
        var monthStart = new DateTime(targetYear, targetMonth, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var upcomingEnd = today.AddDays(14);

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        var empQ = _db.Employees.AsNoTracking()
            .Where(e => e.EmploymentStatus != "RESIGNED" && (e.EndDate == null || e.EndDate >= today));
        if (companyId.HasValue) empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQ = empQ.Where(e => allowedCompanies.Contains(e.CompanyId));

        var employees = await empQ
            .Select(e => new { e.Id, e.CompanyId, e.EmployeeCode, e.FullName, e.DepartmentId, e.PositionTitle, e.EmployeeType })
            .ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empMap = employees.ToDictionary(e => e.Id);

        var deptQ = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQ = deptQ.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQ = deptQ.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQ.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        // 1. Sinh nhật nhân viên trong tháng
        var profiles = empIds.Count > 0
            ? await _db.EmployeeProfiles.AsNoTracking()
                .Where(p => empIds.Contains(p.EmployeeId) && p.DateOfBirth != null)
                .Select(p => new { p.EmployeeId, p.DateOfBirth })
                .ToListAsync(ct)
            : new();

        var birthdays = new List<object>();
        var upcomingItems = new List<(DateTime Date, int Priority, object Payload)>();

        foreach (var p in profiles)
        {
            var dob = p.DateOfBirth!.Value;
            if (dob.Month != targetMonth) continue;
            var emp = empMap[p.EmployeeId];
            int safeDay = Math.Min(dob.Day, DateTime.DaysInMonth(targetYear, targetMonth));
            var bDate = new DateTime(targetYear, targetMonth, safeDay);
            int age = targetYear - dob.Year;
            var deptName = emp.DepartmentId.HasValue ? deptMap.GetValueOrDefault(emp.DepartmentId.Value) : null;

            var item = new
            {
                type = "BIRTHDAY",
                date = bDate.ToString("yyyy-MM-dd"),
                day = safeDay,
                employeeId = emp.Id,
                employeeCode = emp.EmployeeCode,
                title = $"Sinh nhật {emp.FullName}",
                subtitle = $"{deptName ?? "Chưa phân phòng"} · Tròn {age} tuổi",
                turningAge = age,
                daysUntil = (bDate - today).Days
            };
            birthdays.Add(item);
            if (bDate >= today && bDate <= upcomingEnd)
                upcomingItems.Add((bDate, 3, item));
        }

        // 2. Dịch vụ & Khoản cố định đến hạn trong tháng (hoặc đang quá hạn)
        var currentEmp = await _access.GetCurrentEmployeeAsync(companyId, false, ct);
        var svcQ = _db.RecurringServices.AsNoTracking()
            .Include(s => s.Managers)
            .Where(s => s.Status == "ACTIVE");
        if (companyId.HasValue) svcQ = svcQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) svcQ = svcQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        svcQ = RecurringServiceHelper.ApplyVisibilityScope(svcQ, _access.IsDirectorOrAdmin, _access.User.UserId(), currentEmp?.Id);
        var activeServices = await svcQ.ToListAsync(ct);

        var servicesDue = new List<object>();
        decimal totalMonthServicesAmount = 0m;
        int overdueServicesCount = 0;

        foreach (var svc in activeServices)
        {
            var ownerName = svc.OwnerEmployeeId.HasValue && empMap.TryGetValue(svc.OwnerEmployeeId.Value, out var o) ? o.FullName : null;
            var projectedDates = RecurringServiceHelper.ProjectDueDatesInMonth(svc, targetYear, targetMonth);

            // Nếu khoản đang quá hạn từ tháng trước và đang xem tháng hiện tại -> vẫn hiện vào upcoming
            if (svc.NextDueDate.Date < monthStart && targetYear == today.Year && targetMonth == today.Month)
            {
                overdueServicesCount++;
                var overdueItem = new
                {
                    type = "SERVICE_DUE",
                    date = svc.NextDueDate.ToString("yyyy-MM-dd"),
                    day = svc.NextDueDate.Day,
                    serviceId = svc.Id,
                    serviceCode = svc.ServiceCode,
                    title = svc.Name,
                    subtitle = $"{svc.ProviderName ?? "Dịch vụ cố định"} · Quá hạn {(today - svc.NextDueDate.Date).Days} ngày",
                    amount = svc.Amount,
                    entryType = svc.EntryType,
                    category = svc.Category,
                    ownerName,
                    recommendedFormCode = svc.RecommendedFormCode,
                    isOverdue = true,
                    daysUntil = (svc.NextDueDate.Date - today).Days
                };
                upcomingItems.Add((svc.NextDueDate.Date, 1, overdueItem));
            }

            foreach (var due in projectedDates)
            {
                if (svc.EntryType == "EXPENSE") totalMonthServicesAmount += svc.Amount;
                bool isOverdue = due < today;
                if (isOverdue) overdueServicesCount++;

                var item = new
                {
                    type = "SERVICE_DUE",
                    date = due.ToString("yyyy-MM-dd"),
                    day = due.Day,
                    serviceId = svc.Id,
                    serviceCode = svc.ServiceCode,
                    title = svc.Name,
                    subtitle = $"{svc.ProviderName ?? "Dịch vụ cố định"}{(ownerName != null ? $" · PT: {ownerName}" : "")}",
                    amount = svc.Amount,
                    entryType = svc.EntryType,
                    category = svc.Category,
                    ownerName,
                    recommendedFormCode = svc.RecommendedFormCode,
                    isOverdue,
                    daysUntil = (due - today).Days
                };
                servicesDue.Add(item);
                if (due <= upcomingEnd)
                    upcomingItems.Add((due, isOverdue ? 1 : 2, item));
            }
        }

        // 3. Hợp đồng lao động hết hạn trong tháng (hoặc quá hạn / sắp hết hạn <= 14 ngày)
        var contractsQ = _db.LaborContracts.AsNoTracking()
            .Where(c => empIds.Contains(c.EmployeeId) && c.Status == "ACTIVE" && c.ExpiryDate != null);
        var monthContracts = await contractsQ
            .Where(c => (c.ExpiryDate!.Value >= monthStart && c.ExpiryDate.Value <= monthEnd) ||
                        (c.ExpiryDate.Value >= today.AddDays(-15) && c.ExpiryDate.Value <= upcomingEnd))
            .OrderBy(c => c.ExpiryDate)
            .ToListAsync(ct);

        var contractsExpiring = new List<object>();
        foreach (var c in monthContracts)
        {
            var exp = c.ExpiryDate!.Value.Date;
            empMap.TryGetValue(c.EmployeeId, out var emp);
            bool isOverdue = exp < today;
            var item = new
            {
                type = "CONTRACT_EXPIRY",
                date = exp.ToString("yyyy-MM-dd"),
                day = exp.Day,
                contractId = c.Id,
                contractNumber = c.ContractNumber,
                contractType = c.ContractType,
                employeeId = c.EmployeeId,
                employeeCode = emp?.EmployeeCode ?? "",
                title = $"Hết hạn HĐ: {emp?.FullName ?? $"NV #{c.EmployeeId}"}",
                subtitle = $"{c.ContractNumber} ({c.ContractType})",
                isOverdue,
                daysUntil = (exp - today).Days
            };
            if (exp >= monthStart && exp <= monthEnd)
                contractsExpiring.Add(item);
            if (exp <= upcomingEnd)
                upcomingItems.Add((exp, isOverdue ? 1 : 2, item));
        }

        // 4. Hạn Dự án & Hạng mục bàn giao trong tháng
        var projQ = _db.Projects.AsNoTracking()
            .Where(p => p.Status != "COMPLETED" && p.Status != "CANCELLED" && p.DueDate >= monthStart && p.DueDate <= monthEnd);
        if (companyId.HasValue) projQ = projQ.Where(p => p.CompanyId == companyId.Value);
        else if (allowedCompanies != null) projQ = projQ.Where(p => allowedCompanies.Contains(p.CompanyId));
        var monthProjects = await projQ.OrderBy(p => p.DueDate).ToListAsync(ct);

        var projectDeadlines = monthProjects.Select(p =>
        {
            var due = p.DueDate.Date;
            var ownerName = empMap.TryGetValue(p.OwnerEmployeeId, out var o) ? o.FullName : null;
            var item = new
            {
                type = "PROJECT_DUE",
                date = due.ToString("yyyy-MM-dd"),
                day = due.Day,
                projectId = p.Id,
                projectCode = p.Code,
                title = $"Hạn DA: {p.Name}",
                subtitle = $"Mã {p.Code} · Tiến độ {p.ProgressPercent}%{(ownerName != null ? $" · {ownerName}" : "")}",
                progressPercent = p.ProgressPercent,
                isOverdue = due < today,
                daysUntil = (due - today).Days
            };
            if (due <= upcomingEnd)
                upcomingItems.Add((due, due < today ? 1 : 3, item));
            return (object)item;
        }).ToList();

        // 5. Tổng hợp số nhân sự Part-time / Remote đi làm từng ngày trong tháng
        var schedQ = _db.WorkSchedules.AsNoTracking()
            .Where(s => s.WorkDate >= monthStart && s.WorkDate <= monthEnd);
        if (companyId.HasValue) schedQ = schedQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) schedQ = schedQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        var monthSchedules = await schedQ
            .Select(s => new { s.WorkDate, s.EmployeeCode, s.ShiftCode })
            .ToListAsync(ct);

        var empTypeByCode = employees
            .GroupBy(e => e.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().EmployeeType ?? "STANDARD", StringComparer.OrdinalIgnoreCase);

        var scheduleSummaryByDay = monthSchedules
            .GroupBy(s => s.WorkDate.Date)
            .OrderBy(g => g.Key)
            .Select(g => new
            {
                type = "SCHEDULE_SUMMARY",
                date = g.Key.ToString("yyyy-MM-dd"),
                day = g.Key.Day,
                totalCount = g.Select(x => x.EmployeeCode).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
                partTimeCount = g.Where(x => empTypeByCode.GetValueOrDefault(x.EmployeeCode) is "PARTTIME" or "PARTTIME_HOURLY")
                    .Select(x => x.EmployeeCode).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
                remoteCount = g.Where(x => empTypeByCode.GetValueOrDefault(x.EmployeeCode) == "REMOTE")
                    .Select(x => x.EmployeeCode).Distinct(StringComparer.OrdinalIgnoreCase).Count()
            })
            .ToList();

        var orderedUpcoming = upcomingItems
            .OrderBy(x => x.Priority)
            .ThenBy(x => x.Date)
            .Select(x => x.Payload)
            .Take(25)
            .ToList();

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            today = today.ToString("yyyy-MM-dd"),
            summary = new
            {
                birthdaysCount = birthdays.Count,
                servicesDueCount = servicesDue.Count,
                overdueServicesCount,
                totalMonthServicesAmount,
                contractsExpiringCount = contractsExpiring.Count,
                projectDeadlinesCount = projectDeadlines.Count,
                scheduleDaysCount = scheduleSummaryByDay.Count
            },
            birthdays,
            servicesDue,
            contractsExpiring,
            projectDeadlines,
            scheduleSummaryByDay,
            upcoming14Days = orderedUpcoming
        });
    }

    // =========================================================================
    // EXECUTIVE ANALYTICS TAB 2: NHÂN SỰ, HỢP ĐỒNG, BHXH & TUYỂN DỤNG
    // =========================================================================
    [HttpGet("analytics/hr")]
    public async Task<IActionResult> GetHrAnalytics(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] int? departmentId,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập phân tích nhân sự." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        int targetMonth = period.TargetMonth;
        int targetYear = period.TargetYear;
        var monthStart = new DateTime(targetYear, targetMonth, 1);
        var referenceDate = (period.FromDate <= nowLocal.Date && nowLocal.Date <= period.ToDate)
            ? nowLocal.Date
            : (period.ToDate < nowLocal.Date ? period.ToDate : nowLocal.Date);

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        var deptQuery = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQuery = deptQuery.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQuery = deptQuery.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQuery.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var allEmpQ = _db.Employees.AsNoTracking();
        if (companyId.HasValue) allEmpQ = allEmpQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) allEmpQ = allEmpQ.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) allEmpQ = allEmpQ.Where(e => e.DepartmentId == departmentId.Value);

        var allEmployees = await allEmpQ.Select(e => new
        {
            e.Id,
            e.CompanyId,
            e.DepartmentId,
            e.EmployeeCode,
            e.FullName,
            e.PositionTitle,
            e.StartDate,
            e.EndDate,
            e.EmploymentStatus,
            e.EmployeeType
        }).ToListAsync(ct);

        var activeEmployees = allEmployees
            .Where(e => e.StartDate.Date <= referenceDate && (!e.EndDate.HasValue || e.EndDate.Value.Date >= referenceDate) && e.EmploymentStatus != "RESIGNED")
            .ToList();
        var activeEmpIds = activeEmployees.Select(e => e.Id).ToList();
        var empById = allEmployees.ToDictionary(e => e.Id);

        // 1. Biến động nhân sự 6 tháng gần nhất (Tuyển mới vs Nghỉ việc)
        var headcountTrend6Months = new List<object>();
        for (int i = 5; i >= 0; i--)
        {
            var mStart = monthStart.AddMonths(-i);
            var mEnd = new DateTime(mStart.Year, mStart.Month, DateTime.DaysInMonth(mStart.Year, mStart.Month));
            int activeCount = allEmployees.Count(e => e.StartDate.Date <= mEnd && (!e.EndDate.HasValue || e.EndDate.Value.Date >= mStart) && (e.EmploymentStatus != "RESIGNED" || (e.EndDate.HasValue && e.EndDate.Value.Date >= mStart)));
            int newHires = allEmployees.Count(e => e.StartDate.Date >= mStart && e.StartDate.Date <= mEnd);
            int resignations = allEmployees.Count(e => e.EndDate.HasValue && e.EndDate.Value.Date >= mStart && e.EndDate.Value.Date <= mEnd);
            headcountTrend6Months.Add(new
            {
                monthLabel = $"T{mStart.Month:D2}/{mStart.Year % 100:D2}",
                month = mStart.Month,
                year = mStart.Year,
                activeCount,
                newHires,
                resignations
            });
        }

        // 2. Phân bổ Thâm niên nhân sự
        int lt6m = 0, m6To1y = 0, y1To3y = 0, y3To5y = 0, gte5y = 0;
        double totalTenureMonths = 0;
        foreach (var e in activeEmployees)
        {
            double months = Math.Max(0, (referenceDate - e.StartDate.Date).TotalDays / 30.4375);
            totalTenureMonths += months;
            if (months < 6) lt6m++;
            else if (months < 12) m6To1y++;
            else if (months < 36) y1To3y++;
            else if (months < 60) y3To5y++;
            else gte5y++;
        }
        double avgTenureMonths = activeEmployees.Count > 0 ? Math.Round(totalTenureMonths / activeEmployees.Count, 1) : 0;

        var tenureDistribution = new[]
        {
            new { key = "LT_6M", label = "< 6 tháng", count = lt6m, color = "#38BDF8" },
            new { key = "6M_1Y", label = "6T – 1 năm", count = m6To1y, color = "#0056B3" },
            new { key = "1Y_3Y", label = "1 – 3 năm", count = y1To3y, color = "#0D9488" },
            new { key = "3Y_5Y", label = "3 – 5 năm", count = y3To5y, color = "#16A34A" },
            new { key = "GTE_5Y", label = "≥ 5 năm", count = gte5y, color = "#7C3AED" }
        };

        // 3. Phễu Tuyển dụng (Recruitment Funnel) & Lịch phỏng vấn 7 ngày tới
        var candQ = _db.Candidates.AsNoTracking();
        if (companyId.HasValue) candQ = candQ.Where(c => c.CompanyId == companyId.Value);
        else if (allowedCompanies != null) candQ = candQ.Where(c => allowedCompanies.Contains(c.CompanyId));
        var candidates = await candQ.Select(c => new
        {
            c.Id,
            c.FullName,
            c.PositionTitle,
            c.Source,
            c.PipelineStage,
            c.CreatedAt
        }).ToListAsync(ct);

        var stageCounts = candidates.GroupBy(c => c.PipelineStage ?? "NEW")
            .ToDictionary(g => g.Key.ToUpperInvariant(), g => g.Count());
        int totalCands = candidates.Count;
        int hiredCands = stageCounts.GetValueOrDefault("HIRED", 0);
        var funnelStages = new[]
        {
            new { stage = "NEW", label = "Mới ứng tuyển", count = stageCounts.GetValueOrDefault("NEW", 0), color = "#64748B" },
            new { stage = "SCREENING", label = "Sàng lọc CV", count = stageCounts.GetValueOrDefault("SCREENING", 0), color = "#0284C7" },
            new { stage = "INTERVIEW_1", label = "Phỏng vấn V1", count = stageCounts.GetValueOrDefault("INTERVIEW_1", 0), color = "#0056B3" },
            new { stage = "INTERVIEW_2", label = "Phỏng vấn V2", count = stageCounts.GetValueOrDefault("INTERVIEW_2", 0), color = "#7C3AED" },
            new { stage = "OFFER", label = "Gửi Offer", count = stageCounts.GetValueOrDefault("OFFER", 0), color = "#F59E0B" },
            new { stage = "HIRED", label = "Đã nhận việc", count = hiredCands, color = "#16A34A" }
        };

        var bySource = candidates
            .GroupBy(c => string.IsNullOrWhiteSpace(c.Source) ? "Chưa ghi nguồn" : c.Source.Trim())
            .Select(g => new { source = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count)
            .Take(8)
            .ToList();

        var candIds = candidates.Select(c => c.Id).ToList();
        var candMap = candidates.ToDictionary(c => c.Id);
        var next7Days = nowLocal.Date.AddDays(8);
        var upcomingInterviewsRaw = candIds.Count > 0
            ? await _db.CandidateInterviews.AsNoTracking()
                .Where(iv => candIds.Contains(iv.CandidateId) && iv.ScheduledAt >= nowLocal.Date && iv.ScheduledAt < next7Days && iv.Result == "PENDING")
                .OrderBy(iv => iv.ScheduledAt)
                .Take(20)
                .Select(iv => new { iv.Id, iv.CandidateId, iv.RoundNumber, iv.ScheduledAt, iv.Result })
                .ToListAsync(ct)
            : new();

        var upcomingInterviews = upcomingInterviewsRaw.Select(iv =>
        {
            candMap.TryGetValue(iv.CandidateId, out var c);
            return new
            {
                iv.Id,
                iv.CandidateId,
                candidateName = c?.FullName ?? "-",
                positionTitle = c?.PositionTitle ?? "-",
                iv.RoundNumber,
                scheduledAt = iv.ScheduledAt.ToString("dd/MM/yyyy HH:mm"),
                iv.Result
            };
        }).ToList();

        // 4. Hợp đồng lao động & BHXH (TUYỆT ĐỐI KHÔNG SELECT LƯƠNG CHI TIẾT)
        var contractsRaw = activeEmpIds.Count > 0
            ? await _db.LaborContracts.AsNoTracking()
                .Where(c => activeEmpIds.Contains(c.EmployeeId) && c.Status == "ACTIVE")
                .Select(c => new { c.Id, c.EmployeeId, c.ContractNumber, c.ContractType, c.EffectiveDate, c.ExpiryDate })
                .ToListAsync(ct)
            : new();

        var contractTypes = contractsRaw
            .GroupBy(c => string.IsNullOrWhiteSpace(c.ContractType) ? "OTHER" : c.ContractType.ToUpperInvariant())
            .Select(g => new { contractType = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count)
            .ToList();

        var expiryWindow = referenceDate.AddDays(60);
        var expiringContracts = contractsRaw
            .Where(c => c.ExpiryDate.HasValue && c.ExpiryDate.Value.Date >= referenceDate && c.ExpiryDate.Value.Date <= expiryWindow)
            .OrderBy(c => c.ExpiryDate)
            .Take(30)
            .Select(c =>
            {
                empById.TryGetValue(c.EmployeeId, out var emp);
                int daysLeft = (int)(c.ExpiryDate!.Value.Date - referenceDate).TotalDays;
                return new
                {
                    c.Id,
                    c.EmployeeId,
                    employeeCode = emp?.EmployeeCode ?? "",
                    fullName = emp?.FullName ?? "-",
                    departmentName = emp?.DepartmentId.HasValue == true ? deptMap.GetValueOrDefault(emp.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận",
                    c.ContractNumber,
                    c.ContractType,
                    expiryDate = c.ExpiryDate.Value.ToString("dd/MM/yyyy"),
                    daysLeft
                };
            }).ToList();

        var insurancesRaw = activeEmpIds.Count > 0
            ? await _db.SocialInsurances.AsNoTracking()
                .Where(s => activeEmpIds.Contains(s.EmployeeId))
                .Select(s => new { s.EmployeeId, s.IsParticipating, s.BookStatus })
                .ToListAsync(ct)
            : new();

        int insParticipating = insurancesRaw.Count(s => s.IsParticipating);
        int insNotParticipating = Math.Max(0, activeEmployees.Count - insParticipating);
        var byBookStatus = insurancesRaw
            .GroupBy(s => string.IsNullOrWhiteSpace(s.BookStatus) ? "COMPANY_HOLDING" : s.BookStatus.ToUpperInvariant())
            .Select(g => new { bookStatus = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count)
            .ToList();

        // 5. Offboarding & Bàn giao
        var allEmpIds = allEmployees.Select(e => e.Id).ToList();
        var offboardingsRaw = allEmpIds.Count > 0
            ? await _db.OffboardingRequests.AsNoTracking()
                .Where(o => allEmpIds.Contains(o.EmployeeId) && o.Status != "CANCELLED")
                .OrderByDescending(o => o.CreatedAt)
                .Select(o => new { o.Id, o.EmployeeId, o.ResignType, o.ExpectedLastWorkingDate, o.Status, o.CreatedAt })
                .ToListAsync(ct)
            : new();

        var activeOffIds = offboardingsRaw.Where(o => o.Status == "IN_PROGRESS" || o.Status == "READY_FOR_DIRECTOR").Select(o => o.Id).ToList();
        var checklistsByOffId = activeOffIds.Count > 0
            ? (await _db.OffboardingChecklists.AsNoTracking()
                .Where(cl => activeOffIds.Contains(cl.OffboardingId))
                .Select(cl => new { cl.OffboardingId, cl.IsConfirmed })
                .ToListAsync(ct))
                .GroupBy(cl => cl.OffboardingId)
                .ToDictionary(g => g.Key, g => (Total: g.Count(), Confirmed: g.Count(x => x.IsConfirmed)))
            : new Dictionary<int, (int Total, int Confirmed)>();

        var activeOffboardingCases = offboardingsRaw
            .Where(o => o.Status == "IN_PROGRESS" || o.Status == "READY_FOR_DIRECTOR")
            .Take(20)
            .Select(o =>
            {
                empById.TryGetValue(o.EmployeeId, out var emp);
                checklistsByOffId.TryGetValue(o.Id, out var cl);
                int pct = cl.Total > 0 ? (int)Math.Round(cl.Confirmed * 100.0 / cl.Total) : 0;
                return new
                {
                    o.Id,
                    o.EmployeeId,
                    employeeCode = emp?.EmployeeCode ?? "",
                    fullName = emp?.FullName ?? "-",
                    departmentName = emp?.DepartmentId.HasValue == true ? deptMap.GetValueOrDefault(emp.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận",
                    o.ResignType,
                    expectedLastWorkingDate = o.ExpectedLastWorkingDate.ToString("dd/MM/yyyy"),
                    o.Status,
                    totalChecklists = cl.Total,
                    confirmedChecklists = cl.Confirmed,
                    progressPercent = pct
                };
            }).ToList();

        var byResignType = offboardingsRaw
            .GroupBy(o => string.IsNullOrWhiteSpace(o.ResignType) ? "VOLUNTARY" : o.ResignType.ToUpperInvariant())
            .Select(g => new { resignType = g.Key, count = g.Count() })
            .ToList();

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            fromDate = period.FromDate.ToString("yyyy-MM-dd"),
            toDate = period.ToDate.ToString("yyyy-MM-dd"),
            periodLabel = period.PeriodLabel,
            totalActiveEmployees = activeEmployees.Count,
            averageTenureMonths = avgTenureMonths,
            headcountTrend6Months,
            tenureDistribution,
            recruitment = new
            {
                totalCandidates = totalCands,
                hiredCount = hiredCands,
                rejectedCount = stageCounts.GetValueOrDefault("REJECTED", 0),
                talentPoolCount = stageCounts.GetValueOrDefault("TALENT_POOL", 0),
                conversionRate = totalCands > 0 ? Math.Round(hiredCands * 100.0 / totalCands, 1) : 0,
                stages = funnelStages,
                bySource,
                upcomingInterviews
            },
            contractsAndInsurance = new
            {
                totalActiveContracts = contractsRaw.Count,
                byContractType = contractTypes,
                insuranceParticipating = insParticipating,
                insuranceNotParticipating = insNotParticipating,
                byBookStatus,
                expiringContracts
            },
            offboarding = new
            {
                totalCount = offboardingsRaw.Count,
                activeCount = activeOffboardingCases.Count,
                byResignType,
                activeCases = activeOffboardingCases
            }
        });
    }

    // =========================================================================
    // EXECUTIVE ANALYTICS TAB 3: CHẤM CÔNG 6 THÁNG, QUỸ PHÉP & HIỆU SUẤT CÔNG VIỆC
    // =========================================================================
    [HttpGet("analytics/operations")]
    public async Task<IActionResult> GetOperationsAnalytics(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] int? departmentId,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập phân tích vận hành." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        int targetMonth = period.TargetMonth;
        int targetYear = period.TargetYear;
        var anchorMonthStart = new DateTime(targetYear, targetMonth, 1);
        var anchorMonthEnd = new DateTime(targetYear, targetMonth, DateTime.DaysInMonth(targetYear, targetMonth));
        var rangeStart = period.FromDate;
        var rangeEnd = period.ToDate;
        var sixMonthsAgo = anchorMonthStart.AddMonths(-5) < rangeStart ? anchorMonthStart.AddMonths(-5) : rangeStart;
        var queryMaxEnd = anchorMonthEnd > rangeEnd ? anchorMonthEnd : rangeEnd;
        var trendAnchorDate = (rangeStart <= nowLocal.Date && nowLocal.Date <= rangeEnd)
            ? nowLocal.Date
            : (rangeEnd < nowLocal.Date ? rangeEnd : nowLocal.Date);

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        var deptQuery = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQuery = deptQuery.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQuery = deptQuery.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQuery.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        // Giờ ca chuẩn + giờ trưa
        var paramVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "SHIFT_STANDARD_HOURS" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        var startStr = (string.IsNullOrWhiteSpace(paramVal) ? "08:00-17:00" : paramVal.Trim()).Split('-')[0].Trim();
        if (!TimeSpan.TryParse(startStr, out var standardStartTime)) standardStartTime = new TimeSpan(8, 0, 0);
        int standardStartMinutes = standardStartTime.Hours * 60 + standardStartTime.Minutes;
        int lunchStartMinutes = 12 * 60;
        int lunchEndMinutes = 13 * 60;

        var empQ = _db.Employees.AsNoTracking()
            .Where(e => e.StartDate <= queryMaxEnd && (e.EndDate == null || e.EndDate >= sixMonthsAgo));
        if (companyId.HasValue) empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQ = empQ.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) empQ = empQ.Where(e => e.DepartmentId == departmentId.Value);

        var employees = await empQ.Select(e => new
        {
            e.Id,
            e.CompanyId,
            e.DepartmentId,
            e.EmployeeCode,
            e.FullName,
            e.StartDate,
            e.EndDate,
            e.EmploymentStatus
        }).ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).Distinct().ToList();
        var empById = employees.ToDictionary(e => e.Id);

        // 1. Xu hướng chuyên cần 6 tháng gần nhất
        var punch6MQ = _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate >= sixMonthsAgo && p.WorkDate <= queryMaxEnd && p.InTime != null);
        if (companyId.HasValue) punch6MQ = punch6MQ.Where(p => p.CompanyId == companyId.Value);
        var punch6M = await punch6MQ.Select(p => new { p.WorkDate, p.InTime }).ToListAsync(ct);

        var attendanceTrend6Months = new List<object>();
        for (int i = 5; i >= 0; i--)
        {
            var mStart = anchorMonthStart.AddMonths(-i);
            var mEnd = new DateTime(mStart.Year, mStart.Month, DateTime.DaysInMonth(mStart.Year, mStart.Month));
            var monthPunches = punch6M.Where(p => p.WorkDate >= mStart && p.WorkDate <= mEnd).ToList();
            int onTime = 0, late = 0, lateMins = 0;
            foreach (var p in monthPunches)
            {
                int inMin = p.InTime!.Value.Hours * 60 + p.InTime.Value.Minutes;
                bool isOnTime = inMin <= standardStartMinutes || (inMin >= lunchStartMinutes && inMin <= lunchEndMinutes);
                if (isOnTime) onTime++;
                else
                {
                    late++;
                    int effStart = inMin > lunchEndMinutes ? lunchEndMinutes : standardStartMinutes;
                    lateMins += Math.Max(0, inMin - effStart);
                }
            }
            int total = onTime + late;
            double rate = total > 0 ? Math.Round(onTime * 100.0 / total, 1) : 100.0;
            attendanceTrend6Months.Add(new
            {
                monthLabel = $"T{mStart.Month:D2}/{mStart.Year % 100:D2}",
                totalPunches = total,
                onTimePunches = onTime,
                latePunches = late,
                onTimeRate = rate,
                totalLateMinutes = lateMins
            });
        }

        // 2. Phân bổ kênh chấm công trong kỳ (PC Web vs Mobile PWA)
        var logsMonthQ = _db.WebAttendanceLogs.AsNoTracking()
            .Where(l => empCodes.Contains(l.EmployeeCode) && l.WorkDate >= rangeStart && l.WorkDate <= rangeEnd);
        if (companyId.HasValue) logsMonthQ = logsMonthQ.Where(l => l.CompanyId == companyId.Value);
        var logChannels = await logsMonthQ.Select(l => l.Channel).ToListAsync(ct);
        int pcWebCount = logChannels.Count(c => string.Equals(c, "PC_WEB", StringComparison.OrdinalIgnoreCase));
        int mobilePwaCount = logChannels.Count(c => string.Equals(c, "MOBILE_PWA", StringComparison.OrdinalIgnoreCase));
        int otherChannelCount = Math.Max(0, logChannels.Count - pcWebCount - mobilePwaCount);

        // 3. Sử dụng Quỹ phép năm theo Bộ phận
        var activeEmployees = employees
            .Where(e => e.StartDate.Date <= trendAnchorDate && (!e.EndDate.HasValue || e.EndDate.Value.Date >= trendAnchorDate) && e.EmploymentStatus != "RESIGNED")
            .ToList();
        var activeEmpIds = activeEmployees.Select(e => e.Id).ToList();
        var activeEmpCodes = activeEmployees.Select(e => e.EmployeeCode).ToList();

        short leaveYear = (short)targetYear;
        var funds = activeEmpIds.Count > 0
            ? await _db.LeaveFunds.AsNoTracking()
                .Where(f => activeEmpIds.Contains(f.EmployeeId) && f.Year == leaveYear)
                .ToListAsync(ct)
            : new List<LeaveFund>();
        var fundByEmp = funds.ToDictionary(f => f.EmployeeId);

        var ledgers = activeEmpIds.Count > 0
            ? await _db.LeaveLedger.AsNoTracking()
                .Where(l => activeEmpIds.Contains(l.EmployeeId) && l.Year == leaveYear)
                .Select(l => new { l.EmployeeId, l.Amount })
                .ToListAsync(ct)
            : new();
        var ledgerByEmp = ledgers.GroupBy(l => l.EmployeeId).ToDictionary(
            g => g.Key,
            g => (Accrued: g.Where(x => x.Amount > 0).Sum(x => x.Amount), Used: g.Where(x => x.Amount < 0).Sum(x => Math.Abs(x.Amount))));

        var approvedLeavesYear = activeEmpCodes.Count > 0
            ? await _db.EmployeeRequests.AsNoTracking()
                .Where(r => activeEmpCodes.Contains(r.EmployeeCode) && r.RequestType == "LEAVE" && r.Status == "APPROVED" && r.FromDate.Year == targetYear)
                .Select(r => new { r.EmployeeCode, r.DaysRequested })
                .ToListAsync(ct)
            : new();
        var approvedLeaveByCode = approvedLeavesYear.GroupBy(r => r.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.DaysRequested), StringComparer.OrdinalIgnoreCase);

        var leaveUsageByDepartment = activeEmployees
            .GroupBy(e => e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận")
            .Select(g =>
            {
                decimal totalEntitlement = 0m;
                decimal totalUsed = 0m;
                foreach (var emp in g)
                {
                    fundByEmp.TryGetValue(emp.Id, out var fund);
                    ledgerByEmp.TryGetValue(emp.Id, out var led);
                    decimal ent = (fund?.AnnualOpening ?? 0m) + (fund?.CarryOpening ?? 0m) + led.Accrued;
                    if (ent <= 0m && fund == null) ent = 12m; // Ước tính chuẩn nếu chưa khởi tạo quỹ
                    decimal used = led.Used > 0m ? led.Used : approvedLeaveByCode.GetValueOrDefault(emp.EmployeeCode, 0m);
                    totalEntitlement += ent;
                    totalUsed += used;
                }
                decimal remaining = Math.Max(0m, totalEntitlement - totalUsed);
                double usageRate = totalEntitlement > 0m ? Math.Round((double)(totalUsed * 100m / totalEntitlement), 1) : 0;
                return new
                {
                    departmentName = g.Key,
                    employeeCount = g.Count(),
                    totalEntitlement = Math.Round(totalEntitlement, 1),
                    usedDays = Math.Round(totalUsed, 1),
                    remainingDays = Math.Round(remaining, 1),
                    usageRate
                };
            })
            .OrderByDescending(x => x.usageRate)
            .ToList();

        // 4. Xu hướng nộp Báo cáo công việc (theo khoảng ngày đang chọn hoặc 14 ngày gần nhất)
        var workFrom14 = (period.IsCustomRange && (trendAnchorDate - rangeStart).TotalDays is >= 1 and <= 30)
            ? rangeStart
            : trendAnchorDate.AddDays(-13);
        var logs14 = activeEmpIds.Count > 0
            ? await _db.DailyWorkLogs.AsNoTracking()
                .Where(l => activeEmpIds.Contains(l.EmployeeId) && l.WorkDate >= workFrom14 && l.WorkDate <= trendAnchorDate)
                .Select(l => new { l.EmployeeId, l.WorkDate, l.KeyTasks, l.ProgressPercent })
                .ToListAsync(ct)
            : new();

        var dailyWorkTrend14Days = new List<object>();
        for (var d = workFrom14; d <= trendAnchorDate; d = d.AddDays(1))
        {
            var dayLogs = logs14.Where(l => l.WorkDate.Date == d && !string.IsNullOrWhiteSpace(l.KeyTasks)).ToList();
            int submitted = dayLogs.Select(l => l.EmployeeId).Distinct().Count();
            int activeOnDay = activeEmployees.Count(e => e.StartDate.Date <= d && (!e.EndDate.HasValue || e.EndDate.Value.Date >= d));
            double rate = activeOnDay > 0 ? Math.Round(submitted * 100.0 / activeOnDay, 1) : 0;
            double avgProg = dayLogs.Count > 0 ? Math.Round(dayLogs.Average(l => l.ProgressPercent), 1) : 0;
            dailyWorkTrend14Days.Add(new
            {
                date = d.ToString("dd/MM"),
                fullDate = d.ToString("yyyy-MM-dd"),
                dayOfWeek = GetDayOfWeekName(d.DayOfWeek),
                isWeekend = d.DayOfWeek == DayOfWeek.Saturday || d.DayOfWeek == DayOfWeek.Sunday,
                submittedCount = submitted,
                totalActive = activeOnDay,
                submissionRate = rate,
                avgProgress = avgProg
            });
        }

        // 5. Trạng thái Dự án & Hạng mục bàn giao chờ Giám đốc duyệt
        var projQ = _db.Projects.AsNoTracking();
        if (companyId.HasValue) projQ = projQ.Where(p => p.CompanyId == companyId.Value);
        else if (allowedCompanies != null) projQ = projQ.Where(p => allowedCompanies.Contains(p.CompanyId));
        if (departmentId.HasValue) projQ = projQ.Where(p => p.DepartmentId == departmentId.Value);
        var projList = await projQ.Select(p => new { p.Id, p.Code, p.Name, p.Status, p.ProgressPercent }).ToListAsync(ct);
        var projIds = projList.Select(p => p.Id).ToList();
        var projMap = projList.ToDictionary(p => p.Id);

        var pendingDeliverablesRaw = projIds.Count > 0
            ? await _db.ProjectDeliverables.AsNoTracking()
                .Where(d => projIds.Contains(d.ProjectId) && d.NeedDirectorApproval && (d.Status == "PENDING_APPROVAL" || d.Status == "SUBMITTED"))
                .OrderBy(d => d.DueDate)
                .Take(20)
                .Select(d => new { d.Id, d.ProjectId, d.DepartmentId, d.LeadEmployeeId, d.Title, d.DueDate, d.Status, d.ProgressPercent })
                .ToListAsync(ct)
            : new();

        var pendingDeliverables = pendingDeliverablesRaw.Select(d =>
        {
            projMap.TryGetValue(d.ProjectId, out var p);
            empById.TryGetValue(d.LeadEmployeeId, out var lead);
            return new
            {
                d.Id,
                d.Title,
                projectCode = p?.Code ?? "",
                projectName = p?.Name ?? "-",
                departmentName = deptMap.GetValueOrDefault(d.DepartmentId, "Chưa phân bộ phận"),
                leadName = lead?.FullName ?? "-",
                dueDate = d.DueDate.ToString("dd/MM/yyyy"),
                d.Status,
                d.ProgressPercent
            };
        }).ToList();

        var nonCancelledProjs = projList.Where(p => p.Status != "CANCELLED").ToList();

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            fromDate = rangeStart.ToString("yyyy-MM-dd"),
            toDate = rangeEnd.ToString("yyyy-MM-dd"),
            periodLabel = period.PeriodLabel,
            attendanceTrend6Months,
            punchChannels = new
            {
                pcWeb = pcWebCount,
                mobilePwa = mobilePwaCount,
                other = otherChannelCount,
                total = logChannels.Count
            },
            leaveUsageByDepartment,
            dailyWorkTrend14Days,
            projectsSummary = new
            {
                planning = projList.Count(p => p.Status == "PLANNING"),
                active = projList.Count(p => p.Status == "ACTIVE"),
                onHold = projList.Count(p => p.Status == "ON_HOLD"),
                completed = projList.Count(p => p.Status == "COMPLETED"),
                cancelled = projList.Count(p => p.Status == "CANCELLED"),
                avgProgress = nonCancelledProjs.Count > 0 ? Math.Round((double)nonCancelledProjs.Average(p => p.ProgressPercent), 1) : 0,
                pendingDeliverables
            }
        });
    }

    // =========================================================================
    // EXECUTIVE ANALYTICS TAB 4: ĐÀO TẠO & QUIZ, TÀI SẢN, BIỂU MẪU TRÌNH KÝ
    // =========================================================================
    [HttpGet("analytics/resources")]
    public async Task<IActionResult> GetResourcesAnalytics(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] int? departmentId,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập phân tích tài nguyên & biểu mẫu." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        int targetMonth = period.TargetMonth;
        int targetYear = period.TargetYear;
        var anchorMonthStart = new DateTime(targetYear, targetMonth, 1);
        var anchorMonthEndExcl = anchorMonthStart.AddMonths(1);
        var rangeStart = period.FromDate;
        var rangeEndExcl = period.ToDate.AddDays(1);
        var sixMonthsAgo = anchorMonthStart.AddMonths(-5) < rangeStart ? anchorMonthStart.AddMonths(-5) : rangeStart;
        var queryMaxEndExcl = anchorMonthEndExcl > rangeEndExcl ? anchorMonthEndExcl : rangeEndExcl;
        var today = nowLocal.Date;

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        var deptQuery = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQuery = deptQuery.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQuery = deptQuery.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQuery.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var empQ = _db.Employees.AsNoTracking()
            .Where(e => e.EmploymentStatus != "RESIGNED" && (e.EndDate == null || e.EndDate >= today));
        if (companyId.HasValue) empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQ = empQ.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) empQ = empQ.Where(e => e.DepartmentId == departmentId.Value);
        var employees = await empQ.Select(e => new
        {
            e.Id,
            e.CompanyId,
            e.DepartmentId,
            e.PositionId,
            e.EmployeeCode,
            e.FullName
        }).ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empById = employees.ToDictionary(e => e.Id);

        // 1. ĐÀO TẠO & QUIZ
        var docsQ = _db.TrainingDocuments.AsNoTracking().Include(d => d.Targets).AsQueryable();
        if (companyId.HasValue) docsQ = docsQ.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) docsQ = docsQ.Where(d => allowedCompanies.Contains(d.CompanyId));
        var docs = await docsQ.Select(d => new
        {
            d.Id,
            d.CompanyId,
            d.IsMandatory,
            Targets = d.Targets.Select(t => new { t.DepartmentId, t.PositionId }).ToList()
        }).ToListAsync(ct);

        var quesQ = _db.TrainingQuestions.AsNoTracking().Where(q => q.IsActive);
        if (companyId.HasValue) quesQ = quesQ.Where(q => q.CompanyId == companyId.Value);
        else if (allowedCompanies != null) quesQ = quesQ.Where(q => allowedCompanies.Contains(q.CompanyId));
        int totalActiveQuestions = await quesQ.CountAsync(ct);

        var views = empIds.Count > 0
            ? await _db.TrainingDocumentViews.AsNoTracking()
                .Where(v => empIds.Contains(v.EmployeeId))
                .Select(v => new { v.EmployeeId, v.DocumentId })
                .ToListAsync(ct)
            : new();
        var viewLookup = views.GroupBy(v => v.EmployeeId).ToDictionary(g => g.Key, g => g.Select(x => x.DocumentId).ToHashSet());

        var quizResults = empIds.Count > 0
            ? await _db.TrainingQuizResults.AsNoTracking()
                .Where(r => empIds.Contains(r.EmployeeId))
                .Select(r => new { r.EmployeeId, r.ScorePercent, r.AttemptCount, r.SubmittedAt })
                .ToListAsync(ct)
            : new();
        var quizByEmp = quizResults.GroupBy(r => r.EmployeeId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.SubmittedAt).First());

        int scoreExcellent = 0, scoreAverage = 0, scoreNeedsReview = 0, scoreNotTaken = 0;
        int sumAssignedDocs = 0, sumViewedDocs = 0;
        var empTrainingRows = new List<(int EmployeeId, string EmployeeCode, string FullName, string DeptName, int AssignedDocs, int ViewedDocs, int MandatoryMissing, bool HasQuiz, decimal? Score)>();

        foreach (var emp in employees)
        {
            var matchedDocs = docs.Where(d => d.CompanyId == emp.CompanyId &&
                TrainingHelper.MatchesAnyTarget(d.Targets.Select(t => (t.DepartmentId, t.PositionId)), emp.DepartmentId, emp.PositionId)).ToList();
            var viewedSet = viewLookup.GetValueOrDefault(emp.Id) ?? new HashSet<int>();
            int viewedCount = matchedDocs.Count(d => viewedSet.Contains(d.Id));
            int mandatoryMissing = matchedDocs.Count(d => d.IsMandatory && !viewedSet.Contains(d.Id));

            sumAssignedDocs += matchedDocs.Count;
            sumViewedDocs += viewedCount;

            bool hasQuiz = quizByEmp.TryGetValue(emp.Id, out var q);
            if (!hasQuiz) scoreNotTaken++;
            else if (q!.ScorePercent >= 80m) scoreExcellent++;
            else if (q.ScorePercent >= 50m) scoreAverage++;
            else scoreNeedsReview++;

            string dName = emp.DepartmentId.HasValue ? deptMap.GetValueOrDefault(emp.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận";
            empTrainingRows.Add((emp.Id, emp.EmployeeCode, emp.FullName, dName, matchedDocs.Count, viewedCount, mandatoryMissing, hasQuiz, q?.ScorePercent));
        }

        var trainingByDepartment = empTrainingRows
            .GroupBy(r => r.DeptName)
            .Select(g =>
            {
                int empCnt = g.Count();
                int assDocs = g.Sum(x => x.AssignedDocs);
                int vwDocs = g.Sum(x => x.ViewedDocs);
                int quizDone = g.Count(x => x.HasQuiz);
                var scores = g.Where(x => x.Score.HasValue).Select(x => (double)x.Score!.Value).ToList();
                return new
                {
                    departmentName = g.Key,
                    employeeCount = empCnt,
                    docReadRate = assDocs > 0 ? Math.Round(vwDocs * 100.0 / assDocs, 1) : 100.0,
                    quizTakenRate = empCnt > 0 ? Math.Round(quizDone * 100.0 / empCnt, 1) : 0,
                    avgScore = scores.Count > 0 ? Math.Round(scores.Average(), 1) : 0
                };
            })
            .OrderByDescending(x => x.employeeCount)
            .ToList();

        var incompleteTrainingEmployees = empTrainingRows
            .Where(r => r.MandatoryMissing > 0 || !r.HasQuiz || (r.Score.HasValue && r.Score.Value < 50m))
            .OrderByDescending(r => r.MandatoryMissing)
            .ThenBy(r => r.HasQuiz)
            .Take(30)
            .Select(r => new
            {
                employeeId = r.EmployeeId,
                employeeCode = r.EmployeeCode,
                fullName = r.FullName,
                departmentName = r.DeptName,
                assignedDocs = r.AssignedDocs,
                viewedDocs = r.ViewedDocs,
                mandatoryMissing = r.MandatoryMissing,
                hasTakenQuiz = r.HasQuiz,
                scorePercent = r.Score
            }).ToList();

        // 2. KHO BIỂU MẪU & THỐNG KÊ TRÌNH KÝ
        var tplQ = _db.FormTemplates.AsNoTracking();
        if (companyId.HasValue) tplQ = tplQ.Where(t => t.CompanyId == companyId.Value);
        else if (allowedCompanies != null) tplQ = tplQ.Where(t => allowedCompanies.Contains(t.CompanyId));
        var tplMap = await tplQ.ToDictionaryAsync(t => t.Id, t => new { t.FormCode, t.Title, t.Category }, ct);

        var sub6MQ = _db.FormSubmissions.AsNoTracking()
            .Where(s => s.CreatedAt >= sixMonthsAgo && s.CreatedAt < queryMaxEndExcl);
        if (companyId.HasValue) sub6MQ = sub6MQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) sub6MQ = sub6MQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        if (departmentId.HasValue) sub6MQ = sub6MQ.Where(s => s.DepartmentId == departmentId.Value);
        var subs6M = await sub6MQ.Select(s => new
        {
            s.Id,
            s.TemplateId,
            s.SubmissionCode,
            s.EmployeeId,
            s.DepartmentId,
            s.Title,
            s.TotalAmount,
            s.Status,
            s.CreatedAt
        }).ToListAsync(ct);

        var formsTrend6Months = new List<object>();
        for (int i = 5; i >= 0; i--)
        {
            var mStart = anchorMonthStart.AddMonths(-i);
            var mEndExcl = mStart.AddMonths(1);
            var mRows = subs6M.Where(s => s.CreatedAt >= mStart && s.CreatedAt < mEndExcl).ToList();
            formsTrend6Months.Add(new
            {
                monthLabel = $"T{mStart.Month:D2}/{mStart.Year % 100:D2}",
                totalCount = mRows.Count,
                approvedCount = mRows.Count(s => s.Status == "SIGNED_APPROVED"),
                pendingCount = mRows.Count(s => s.Status == "PRINTED_PENDING"),
                totalAmount = mRows.Where(s => s.Status != "CANCELLED" && s.Status != "REJECTED").Sum(s => s.TotalAmount ?? 0m),
                approvedAmount = mRows.Where(s => s.Status == "SIGNED_APPROVED").Sum(s => s.TotalAmount ?? 0m)
            });
        }

        var monthSubs = subs6M.Where(s => s.CreatedAt >= rangeStart && s.CreatedAt < rangeEndExcl).ToList();
        var formsByCategory = monthSubs
            .GroupBy(s => tplMap.TryGetValue(s.TemplateId, out var t) ? t.Category : "OTHER")
            .Select(g => new
            {
                category = g.Key,
                totalCount = g.Count(),
                approvedCount = g.Count(x => x.Status == "SIGNED_APPROVED"),
                totalAmount = g.Where(x => x.Status != "CANCELLED" && x.Status != "REJECTED").Sum(x => x.TotalAmount ?? 0m)
            })
            .OrderByDescending(x => x.totalCount)
            .ToList();

        var formsByDepartment = monthSubs
            .GroupBy(s => s.DepartmentId.HasValue ? deptMap.GetValueOrDefault(s.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận")
            .Select(g => new
            {
                departmentName = g.Key,
                totalCount = g.Count(),
                approvedCount = g.Count(x => x.Status == "SIGNED_APPROVED"),
                pendingCount = g.Count(x => x.Status == "PRINTED_PENDING"),
                totalAmount = g.Where(x => x.Status != "CANCELLED" && x.Status != "REJECTED").Sum(x => x.TotalAmount ?? 0m)
            })
            .OrderByDescending(x => x.totalCount)
            .ToList();

        var pendingFormSubQ = _db.FormSubmissions.AsNoTracking().Where(s => s.Status == "PRINTED_PENDING");
        if (companyId.HasValue) pendingFormSubQ = pendingFormSubQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) pendingFormSubQ = pendingFormSubQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        if (departmentId.HasValue) pendingFormSubQ = pendingFormSubQ.Where(s => s.DepartmentId == departmentId.Value);
        var pendingSubsRaw = await pendingFormSubQ.OrderByDescending(s => s.CreatedAt).Take(30)
            .Select(s => new { s.Id, s.SubmissionCode, s.TemplateId, s.EmployeeId, s.DepartmentId, s.Title, s.TotalAmount, s.CreatedAt })
            .ToListAsync(ct);

        var subEmpIds = pendingSubsRaw.Select(s => s.EmployeeId).Distinct().Where(id => !empById.ContainsKey(id)).ToList();
        var extraEmps = subEmpIds.Count > 0
            ? await _db.Employees.AsNoTracking().Where(e => subEmpIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => new { e.FullName, e.EmployeeCode }, ct)
            : new();

        var pendingSubmissions = pendingSubsRaw.Select(s =>
        {
            tplMap.TryGetValue(s.TemplateId, out var t);
            string empName = empById.TryGetValue(s.EmployeeId, out var e1) ? e1.FullName : (extraEmps.TryGetValue(s.EmployeeId, out var e2) ? e2.FullName : "-");
            return new
            {
                s.Id,
                s.SubmissionCode,
                formCode = t?.FormCode ?? "",
                templateTitle = t?.Title ?? "-",
                s.Title,
                employeeName = empName,
                departmentName = s.DepartmentId.HasValue ? deptMap.GetValueOrDefault(s.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận",
                totalAmount = s.TotalAmount,
                createdAt = s.CreatedAt.ToString("dd/MM/yyyy HH:mm")
            };
        }).ToList();

        // 3. QUẢN LÝ TÀI SẢN (KHÔNG HIỂN THỊ GIÁ MUA)
        var assetsQ = _db.Assets.AsNoTracking();
        if (companyId.HasValue) assetsQ = assetsQ.Where(a => a.CompanyId == companyId.Value);
        else if (allowedCompanies != null) assetsQ = assetsQ.Where(a => allowedCompanies.Contains(a.CompanyId));
        if (departmentId.HasValue) assetsQ = assetsQ.Where(a => a.CurrentDepartmentId == departmentId.Value);
        var assets = await assetsQ.Select(a => new
        {
            a.Id,
            a.CompanyId,
            a.AssetCode,
            a.AssetName,
            a.Category,
            a.Status,
            a.CurrentEmployeeId,
            a.CurrentDepartmentId
        }).ToListAsync(ct);

        var companyNameMap = await _db.Companies.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var assetsByCategory = assets
            .GroupBy(a => string.IsNullOrWhiteSpace(a.Category) ? "OTHER" : a.Category.ToUpperInvariant())
            .Select(g => new
            {
                category = g.Key,
                total = g.Count(),
                assigned = g.Count(x => x.Status == "ASSIGNED"),
                available = g.Count(x => x.Status == "AVAILABLE"),
                maintenance = g.Count(x => x.Status == "MAINTENANCE"),
                inactive = g.Count(x => x.Status == "INACTIVE")
            })
            .OrderByDescending(x => x.total)
            .ToList();

        var assetsByCompany = assets
            .Where(a => a.Status == "ASSIGNED")
            .GroupBy(a => a.CompanyId)
            .Select(g => new
            {
                companyId = g.Key,
                companyName = companyNameMap.GetValueOrDefault(g.Key, $"Hội sở #{g.Key}"),
                count = g.Count()
            })
            .OrderByDescending(x => x.count)
            .ToList();

        var assetsByDepartment = assets
            .Where(a => a.Status == "ASSIGNED")
            .GroupBy(a => a.CurrentDepartmentId.HasValue ? deptMap.GetValueOrDefault(a.CurrentDepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận")
            .Select(g => new { departmentName = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count)
            .ToList();

        var leavingCutoff = today.AddDays(30);
        var atRiskAssets = await (
            from a in assetsQ
            join e in _db.Employees.AsNoTracking() on a.CurrentEmployeeId equals e.Id
            where a.Status == "ASSIGNED" && (e.EmploymentStatus == "RESIGNED" || (e.EndDate.HasValue && e.EndDate.Value <= leavingCutoff))
            orderby e.EndDate
            select new
            {
                assetId = a.Id,
                a.AssetCode,
                a.AssetName,
                a.Category,
                employeeId = e.Id,
                e.EmployeeCode,
                employeeName = e.FullName,
                e.EmploymentStatus,
                endDate = e.EndDate.HasValue ? e.EndDate.Value.ToString("dd/MM/yyyy") : "Đã nghỉ"
            }
        ).Take(30).ToListAsync(ct);

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            fromDate = rangeStart.ToString("yyyy-MM-dd"),
            toDate = period.ToDate.ToString("yyyy-MM-dd"),
            periodLabel = period.PeriodLabel,
            training = new
            {
                totalDocs = docs.Count,
                mandatoryDocs = docs.Count(d => d.IsMandatory),
                totalActiveQuestions,
                overallDocReadRate = sumAssignedDocs > 0 ? Math.Round(sumViewedDocs * 100.0 / sumAssignedDocs, 1) : 100.0,
                overallQuizCompletionRate = employees.Count > 0 ? Math.Round((employees.Count - scoreNotTaken) * 100.0 / employees.Count, 1) : 0,
                avgQuizScore = quizByEmp.Count > 0 ? Math.Round((double)quizByEmp.Values.Average(q => q.ScorePercent), 1) : 0,
                quizScoreBands = new
                {
                    excellent = scoreExcellent,
                    average = scoreAverage,
                    needsReview = scoreNeedsReview,
                    notTaken = scoreNotTaken
                },
                byDepartment = trainingByDepartment,
                incompleteEmployees = incompleteTrainingEmployees
            },
            forms = new
            {
                monthTotalCount = monthSubs.Count,
                signedApprovedCount = monthSubs.Count(s => s.Status == "SIGNED_APPROVED"),
                printedPendingCount = monthSubs.Count(s => s.Status == "PRINTED_PENDING"),
                rejectedCount = monthSubs.Count(s => s.Status == "REJECTED"),
                cancelledCount = monthSubs.Count(s => s.Status == "CANCELLED"),
                totalRequestedAmount = monthSubs.Where(s => s.Status != "CANCELLED" && s.Status != "REJECTED").Sum(s => s.TotalAmount ?? 0m),
                approvedAmount = monthSubs.Where(s => s.Status == "SIGNED_APPROVED").Sum(s => s.TotalAmount ?? 0m),
                pendingAmount = monthSubs.Where(s => s.Status == "PRINTED_PENDING").Sum(s => s.TotalAmount ?? 0m),
                trend6Months = formsTrend6Months,
                byCategory = formsByCategory,
                byDepartment = formsByDepartment,
                pendingSubmissions
            },
            assets = new
            {
                totalCount = assets.Count,
                assignedCount = assets.Count(a => a.Status == "ASSIGNED"),
                availableCount = assets.Count(a => a.Status == "AVAILABLE"),
                maintenanceCount = assets.Count(a => a.Status == "MAINTENANCE"),
                inactiveCount = assets.Count(a => a.Status == "INACTIVE"),
                atRiskCount = atRiskAssets.Count,
                byCategory = assetsByCategory,
                byCompany = assetsByCompany,
                byDepartment = assetsByDepartment,
                atRiskAssets
            }
        });
    }

    // =========================================================================
    // EXECUTIVE ANALYTICS: HIỆU SUẤT & KPI CÔNG VIỆC NHÂN VIÊN (AI ĐANG LÀM GÌ)
    // =========================================================================
    [HttpGet("analytics/employee-kpi")]
    public async Task<IActionResult> GetEmployeeKpiAnalytics(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] int? departmentId,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền truy cập báo cáo KPI nhân viên." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        var rangeStart = period.FromDate;
        var rangeEnd = period.ToDate;
        var rangeEndExcl = rangeEnd.AddDays(1);
        var today = nowLocal.Date;
        var referenceDate = (rangeStart <= today && today <= rangeEnd) ? today : rangeEnd;

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        // 1. Phòng ban & Nhân sự hoạt động trong kỳ
        var deptQ = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQ = deptQ.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQ = deptQ.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQ.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var empQ = _db.Employees.AsNoTracking()
            .Where(e => e.StartDate <= rangeEnd && (e.EndDate == null || e.EndDate >= rangeStart) && e.EmploymentStatus != "RESIGNED");
        if (companyId.HasValue) empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQ = empQ.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) empQ = empQ.Where(e => e.DepartmentId == departmentId.Value);

        var employees = await empQ.OrderBy(e => e.SortOrder).ThenBy(e => e.FullName)
            .Select(e => new
            {
                e.Id,
                e.CompanyId,
                e.DepartmentId,
                e.PositionId,
                e.EmployeeCode,
                e.FullName,
                e.PositionTitle
            })
            .ToListAsync(ct);

        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).Distinct().ToList();
        var empDeptIds = employees.Where(e => e.DepartmentId.HasValue).Select(e => e.DepartmentId!.Value).Distinct().ToList();

        // 2. Lấy Yêu cầu công việc theo vị trí (PositionRequirementProfiles & Items)
        var profilesQ = _db.PositionRequirementProfiles.AsNoTracking().Where(p => p.IsActive);
        if (companyId.HasValue) profilesQ = profilesQ.Where(p => p.CompanyId == companyId.Value);
        else if (allowedCompanies != null) profilesQ = profilesQ.Where(p => allowedCompanies.Contains(p.CompanyId));
        if (empDeptIds.Count > 0) profilesQ = profilesQ.Where(p => empDeptIds.Contains(p.DepartmentId));
        var profiles = await profilesQ.Select(p => new { p.Id, p.CompanyId, p.DepartmentId, p.PositionId }).ToListAsync(ct);
        var profileIds = profiles.Select(p => p.Id).ToList();

        var reqItems = profileIds.Count > 0
            ? await _db.PositionRequirementItems.AsNoTracking()
                .Where(i => i.IsActive && profileIds.Contains(i.ProfileId))
                .Select(i => new { i.Id, i.ProfileId, i.RequirementTitle, i.PriorityLevel })
                .ToListAsync(ct)
            : new();
        var reqByProfile = reqItems.GroupBy(i => i.ProfileId).ToDictionary(g => g.Key, g => g.ToList());

        // 3. Lấy Công việc (Tasks) liên quan trong kỳ lọc + các việc đang thực hiện/vướng mắc chưa hoàn tất
        var tasksRaw = empIds.Count > 0
            ? await _db.Tasks.AsNoTracking()
                .Where(t => !t.IsTemplate && empIds.Contains(t.AssigneeId) &&
                    ((t.DueDate >= rangeStart && t.DueDate < rangeEndExcl) ||
                     (t.CreatedAt >= rangeStart && t.CreatedAt < rangeEndExcl) ||
                     (t.CompletedAt != null && t.CompletedAt >= rangeStart && t.CompletedAt < rangeEndExcl) ||
                     ((t.Status == "IN_PROGRESS" || t.Status == "BLOCKED") && t.CreatedAt < rangeEndExcl)))
                .Select(t => new
                {
                    t.Id,
                    t.AssigneeId,
                    t.TaskType,
                    t.ProjectId,
                    t.DeliverableId,
                    t.RequirementItemId,
                    t.Title,
                    t.Status,
                    t.Priority,
                    t.ProgressPercent,
                    t.DueDate,
                    t.CompletedAt,
                    t.CreatedAt,
                    t.BlockerReason
                })
                .ToListAsync(ct)
            : new();

        var projIds = tasksRaw.Where(t => t.ProjectId.HasValue).Select(t => t.ProjectId!.Value).Distinct().ToList();
        var projNameMap = projIds.Count > 0
            ? await _db.Projects.AsNoTracking().Where(p => projIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Name, ct)
            : new Dictionary<int, string>();

        var delivIds = tasksRaw.Where(t => t.DeliverableId.HasValue).Select(t => t.DeliverableId!.Value).Distinct().ToList();
        var delivReqMap = delivIds.Count > 0
            ? await _db.ProjectDeliverables.AsNoTracking()
                .Where(d => delivIds.Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.RequirementItemId, ct)
            : new Dictionary<int, int?>();

        // 4. Lấy Chấm công & Báo cáo việc ngày trong kỳ để chấm điểm chuyên cần / báo cáo
        var paramVal = await _db.ParameterValues.AsNoTracking()
            .Where(p => p.Code == "SHIFT_STANDARD_HOURS" && (companyId == null || p.CompanyId == null || p.CompanyId == companyId.Value))
            .OrderByDescending(p => p.CompanyId.HasValue)
            .Select(p => p.Value)
            .FirstOrDefaultAsync(ct);
        var startStr = (string.IsNullOrWhiteSpace(paramVal) ? "08:00-17:00" : paramVal.Trim()).Split('-')[0].Trim();
        if (!TimeSpan.TryParse(startStr, out var standardStartTime)) standardStartTime = new TimeSpan(8, 0, 0);
        int stdStartMin = standardStartTime.Hours * 60 + standardStartTime.Minutes;

        var punchQ = _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate >= rangeStart && p.WorkDate <= rangeEnd && p.InTime != null);
        if (companyId.HasValue) punchQ = punchQ.Where(p => p.CompanyId == companyId.Value);
        var punches = empCodes.Count > 0
            ? await punchQ.Select(p => new { p.EmployeeCode, p.InTime }).ToListAsync(ct)
            : new();
        var punchesByCode = punches.GroupBy(p => p.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        var workLogs = empIds.Count > 0
            ? await _db.DailyWorkLogs.AsNoTracking()
                .Where(l => empIds.Contains(l.EmployeeId) && l.WorkDate >= rangeStart && l.WorkDate <= rangeEnd)
                .Select(l => new { l.EmployeeId, l.WorkDate, l.KeyTasks, l.ProgressPercent, l.Status })
                .ToListAsync(ct)
            : new();
        var logsByEmp = workLogs.GroupBy(l => l.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());

        // 5. Tổng hợp KPI từng nhân viên
        var tasksByEmp = tasksRaw.GroupBy(t => t.AssigneeId).ToDictionary(g => g.Key, g => g.ToList());

        int sumTasks = 0, sumDone = 0, sumDoneOnTime = 0, sumDoneLate = 0, sumInProgress = 0, sumTodo = 0, sumBlocked = 0, sumOverdue = 0;
        int sumReq = 0, sumProj = 0, sumRec = 0, sumAdhoc = 0;
        int tierExcellent = 0, tierGood = 0, tierAverage = 0, tierNeedsImp = 0, tierNoTasks = 0;
        double sumKpiWithTasks = 0;
        int employeesWithTasks = 0;

        var employeeRows = new List<dynamic>();

        foreach (var emp in employees)
        {
            var eTasks = tasksByEmp.GetValueOrDefault(emp.Id) ?? new();
            string deptName = emp.DepartmentId.HasValue ? deptMap.GetValueOrDefault(emp.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận";

            // Yêu cầu công việc hiệu lực của vị trí
            var effReqs = profiles
                .Where(p => p.CompanyId == emp.CompanyId && p.DepartmentId == emp.DepartmentId && (p.PositionId == null || p.PositionId == emp.PositionId))
                .SelectMany(p => reqByProfile.GetValueOrDefault(p.Id) ?? new())
                .GroupBy(i => i.Id)
                .Select(g => g.First())
                .ToList();

            var coveredReqIds = new HashSet<int>();
            int total = eTasks.Count;
            int done = 0, doneOnTime = 0, doneLate = 0, inProgress = 0, todo = 0, blocked = 0, overdue = 0;
            int reqCount = 0, projCount = 0, recCount = 0, adhocCount = 0;

            foreach (var t in eTasks)
            {
                bool isDone = string.Equals(t.Status, "DONE", StringComparison.OrdinalIgnoreCase);
                bool isInProg = string.Equals(t.Status, "IN_PROGRESS", StringComparison.OrdinalIgnoreCase);
                bool isBlocked = string.Equals(t.Status, "BLOCKED", StringComparison.OrdinalIgnoreCase);
                bool isOverdue = !isDone && t.DueDate.Date < referenceDate;

                if (isDone)
                {
                    done++;
                    var completedDate = (t.CompletedAt ?? t.DueDate).Date;
                    if (completedDate <= t.DueDate.Date) doneOnTime++;
                    else doneLate++;
                }
                else if (isInProg) inProgress++;
                else if (isBlocked) blocked++;
                else todo++;

                if (isOverdue) overdue++;

                // Phân loại nguồn công việc: Yêu cầu vị trí | Dự án | Định kỳ | Phát sinh
                int? linkedReqId = t.RequirementItemId;
                if (!linkedReqId.HasValue && t.DeliverableId.HasValue && delivReqMap.TryGetValue(t.DeliverableId.Value, out var dReqId))
                {
                    linkedReqId = dReqId;
                }

                if (linkedReqId.HasValue)
                {
                    reqCount++;
                    coveredReqIds.Add(linkedReqId.Value);
                }
                else if (t.ProjectId.HasValue || t.DeliverableId.HasValue || string.Equals(t.TaskType, "PROJECT", StringComparison.OrdinalIgnoreCase))
                {
                    projCount++;
                }
                else if (string.Equals(t.TaskType, "RECURRING", StringComparison.OrdinalIgnoreCase))
                {
                    recCount++;
                }
                else
                {
                    adhocCount++;
                }
            }

            // Chuyên cần & Báo cáo ngày
            var empPunches = punchesByCode.GetValueOrDefault(emp.EmployeeCode) ?? new();
            int pOnTime = empPunches.Count(p =>
            {
                int m = p.InTime!.Value.Hours * 60 + p.InTime.Value.Minutes;
                return m <= stdStartMin || (m >= 12 * 60 && m <= 13 * 60);
            });
            double punctualityRate = empPunches.Count > 0 ? Math.Round(pOnTime * 100.0 / empPunches.Count, 1) : 100.0;

            var empLogs = logsByEmp.GetValueOrDefault(emp.Id) ?? new();
            int dailyLogDays = empLogs.Where(l => !string.IsNullOrWhiteSpace(l.KeyTasks)).Select(l => l.WorkDate.Date).Distinct().Count();
            var latestLog = empLogs.Where(l => !string.IsNullOrWhiteSpace(l.KeyTasks)).OrderByDescending(l => l.WorkDate).FirstOrDefault();

            // Tính tỷ lệ & Điểm KPI tổng hợp (0 - 100)
            double completionRate = total > 0 ? Math.Round(done * 100.0 / total, 1) : 0;
            int slaDenom = done + overdue;
            double onTimeRate = slaDenom > 0 ? Math.Round(doneOnTime * 100.0 / slaDenom, 1) : (total > 0 ? 100.0 : 0);
            int plannedCount = reqCount + projCount + recCount;
            double requirementRate = total > 0 ? Math.Round(reqCount * 100.0 / total, 1) : 0;
            double plannedAlignmentRate = total > 0 ? Math.Round(plannedCount * 100.0 / total, 1) : 0;

            double kpiScore = 0;
            string kpiTier;
            if (total == 0)
            {
                kpiTier = "NO_TASKS";
                tierNoTasks++;
            }
            else
            {
                // Công thức KPI minh bạch: 45% Hoàn thành + 25% Đúng hạn (SLA) + 15% Đúng kế hoạch/Yêu cầu + 15% Chuyên cần
                kpiScore = Math.Round(
                    completionRate * 0.45 +
                    onTimeRate * 0.25 +
                    plannedAlignmentRate * 0.15 +
                    punctualityRate * 0.15, 1);
                if (kpiScore > 100) kpiScore = 100;
                if (kpiScore < 0) kpiScore = 0;

                employeesWithTasks++;
                sumKpiWithTasks += kpiScore;

                if (kpiScore >= 85) { kpiTier = "EXCELLENT"; tierExcellent++; }
                else if (kpiScore >= 70) { kpiTier = "GOOD"; tierGood++; }
                else if (kpiScore >= 50) { kpiTier = "AVERAGE"; tierAverage++; }
                else { kpiTier = "NEEDS_IMPROVEMENT"; tierNeedsImp++; }
            }

            // Danh sách việc đang làm (ai đang làm gì?) & việc quá hạn
            var currentTasks = eTasks
                .Where(t => !string.Equals(t.Status, "DONE", StringComparison.OrdinalIgnoreCase))
                .OrderBy(t => t.Status == "BLOCKED" ? 0 : t.Status == "IN_PROGRESS" ? 1 : 2)
                .ThenBy(t => t.DueDate)
                .Take(3)
                .Select(t => new
                {
                    t.Id,
                    t.Title,
                    t.Status,
                    t.ProgressPercent,
                    dueDate = t.DueDate.ToString("dd/MM"),
                    isOverdue = t.DueDate.Date < referenceDate,
                    projectName = t.ProjectId.HasValue ? projNameMap.GetValueOrDefault(t.ProjectId.Value, "") : "",
                    origin = t.RequirementItemId.HasValue || (t.DeliverableId.HasValue && delivReqMap.GetValueOrDefault(t.DeliverableId.Value).HasValue)
                        ? "REQUIREMENT"
                        : (t.ProjectId.HasValue || t.DeliverableId.HasValue || t.TaskType == "PROJECT") ? "PROJECT"
                        : t.TaskType == "RECURRING" ? "RECURRING" : "ADHOC"
                })
                .ToList();

            var overdueTitles = eTasks
                .Where(t => !string.Equals(t.Status, "DONE", StringComparison.OrdinalIgnoreCase) && t.DueDate.Date < referenceDate)
                .OrderBy(t => t.DueDate)
                .Take(3)
                .Select(t => $"{t.Title} (hạn {t.DueDate:dd/MM})")
                .ToList();

            sumTasks += total;
            sumDone += done;
            sumDoneOnTime += doneOnTime;
            sumDoneLate += doneLate;
            sumInProgress += inProgress;
            sumTodo += todo;
            sumBlocked += blocked;
            sumOverdue += overdue;
            sumReq += reqCount;
            sumProj += projCount;
            sumRec += recCount;
            sumAdhoc += adhocCount;

            employeeRows.Add(new
            {
                employeeId = emp.Id,
                employeeCode = emp.EmployeeCode,
                fullName = emp.FullName,
                departmentName = deptName,
                positionTitle = emp.PositionTitle ?? "",
                totalTasks = total,
                doneTasks = done,
                doneOnTimeTasks = doneOnTime,
                doneLateTasks = doneLate,
                inProgressTasks = inProgress,
                todoTasks = todo,
                blockedTasks = blocked,
                overdueTasks = overdue,
                requirementTasks = reqCount,
                projectTasks = projCount,
                recurringTasks = recCount,
                adhocTasks = adhocCount,
                totalRequirements = effReqs.Count,
                coveredRequirements = effReqs.Count(r => coveredReqIds.Contains(r.Id)),
                missingCoreRequirements = effReqs
                    .Where(r => string.Equals(r.PriorityLevel, "CORE", StringComparison.OrdinalIgnoreCase) && !coveredReqIds.Contains(r.Id))
                    .Select(r => new { id = r.Id, requirementTitle = r.RequirementTitle })
                    .ToList(),
                completionRate,
                onTimeRate,
                requirementRate,
                punctualityRate,
                dailyLogDays,
                latestDailyTask = latestLog?.KeyTasks,
                kpiScore,
                kpiTier,
                currentTasks,
                overdueTitles
            });
        }

        // 6. Tổng hợp theo Bộ phận
        var departmentKpiSummary = employeeRows
            .GroupBy(r => (string)r.departmentName)
            .Select(g =>
            {
                int dTotal = g.Sum(x => (int)x.totalTasks);
                int dDone = g.Sum(x => (int)x.doneTasks);
                int dInProg = g.Sum(x => (int)x.inProgressTasks);
                int dOverdue = g.Sum(x => (int)x.overdueTasks);
                int dReq = g.Sum(x => (int)x.requirementTasks);
                int dAdhoc = g.Sum(x => (int)x.adhocTasks);
                var scored = g.Where(x => (int)x.totalTasks > 0).Select(x => (double)x.kpiScore).ToList();
                return new
                {
                    departmentName = g.Key,
                    employeeCount = g.Count(),
                    totalTasks = dTotal,
                    doneTasks = dDone,
                    inProgressTasks = dInProg,
                    overdueTasks = dOverdue,
                    requirementTasks = dReq,
                    adhocTasks = dAdhoc,
                    completionRate = dTotal > 0 ? Math.Round(dDone * 100.0 / dTotal, 1) : 0,
                    avgKpiScore = scored.Count > 0 ? Math.Round(scored.Average(), 1) : 0
                };
            })
            .OrderByDescending(x => x.totalTasks)
            .ThenByDescending(x => x.avgKpiScore)
            .ToList();

        int overallSlaDenom = sumDone + sumOverdue;
        double overallCompletionRate = sumTasks > 0 ? Math.Round(sumDone * 100.0 / sumTasks, 1) : 0;
        double overallOnTimeRate = overallSlaDenom > 0 ? Math.Round(sumDoneOnTime * 100.0 / overallSlaDenom, 1) : (sumTasks > 0 ? 100.0 : 0);
        double overallRequirementRate = sumTasks > 0 ? Math.Round(sumReq * 100.0 / sumTasks, 1) : 0;
        double avgKpiScore = employeesWithTasks > 0 ? Math.Round(sumKpiWithTasks / employeesWithTasks, 1) : 0;

        // 7. Hạng mục dự án chờ Giám đốc nghiệm thu (gộp từ Giám sát đáp ứng công việc)
        var pendingDelivQ = from d in _db.ProjectDeliverables.AsNoTracking()
                            join p in _db.Projects.AsNoTracking() on d.ProjectId equals p.Id
                            where d.NeedDirectorApproval && (d.Status == "SUBMITTED" || d.Status == "PENDING_APPROVAL")
                            select new { Deliverable = d, p.CompanyId, p.Code, p.Name };
        if (companyId.HasValue) pendingDelivQ = pendingDelivQ.Where(x => x.CompanyId == companyId.Value);
        else if (allowedCompanies != null) pendingDelivQ = pendingDelivQ.Where(x => allowedCompanies.Contains(x.CompanyId));
        if (departmentId.HasValue) pendingDelivQ = pendingDelivQ.Where(x => x.Deliverable.DepartmentId == departmentId.Value);

        var pendingDelivRaw = await pendingDelivQ.OrderBy(x => x.Deliverable.DueDate).Take(30).ToListAsync(ct);
        var empNameMap = employees.ToDictionary(e => e.Id, e => e.FullName);
        var pendingDeliverables = pendingDelivRaw.Select(x => new
        {
            id = x.Deliverable.Id,
            projectId = x.Deliverable.ProjectId,
            projectCode = x.Code,
            projectName = x.Name,
            departmentName = deptMap.GetValueOrDefault(x.Deliverable.DepartmentId, "Chưa phân bộ phận"),
            leadName = empNameMap.GetValueOrDefault(x.Deliverable.LeadEmployeeId, "-"),
            title = x.Deliverable.Title,
            dueDate = x.Deliverable.DueDate.ToString("dd/MM/yyyy"),
            status = x.Deliverable.Status,
            evidenceFileUrl = x.Deliverable.EvidenceFileUrl,
            directorNote = x.Deliverable.DirectorNote
        }).ToList();

        return Ok(new
        {
            month = period.TargetMonth,
            year = period.TargetYear,
            fromDate = rangeStart.ToString("yyyy-MM-dd"),
            toDate = rangeEnd.ToString("yyyy-MM-dd"),
            periodLabel = period.PeriodLabel,
            summary = new
            {
                totalEmployees = employees.Count,
                employeesWithTasks,
                totalTasks = sumTasks,
                doneTasks = sumDone,
                doneOnTimeTasks = sumDoneOnTime,
                doneLateTasks = sumDoneLate,
                inProgressTasks = sumInProgress,
                todoTasks = sumTodo,
                blockedTasks = sumBlocked,
                overdueTasks = sumOverdue,
                requirementTasks = sumReq,
                projectTasks = sumProj,
                recurringTasks = sumRec,
                adhocTasks = sumAdhoc,
                overallCompletionRate,
                overallOnTimeRate,
                overallRequirementRate,
                avgKpiScore
            },
            kpiTierDistribution = new
            {
                excellent = tierExcellent,
                good = tierGood,
                average = tierAverage,
                needsImprovement = tierNeedsImp,
                noTasks = tierNoTasks
            },
            departmentKpiSummary,
            pendingDeliverables,
            employees = employeeRows.OrderByDescending(x => (int)x.totalTasks > 0).ThenByDescending(x => (double)x.kpiScore).ThenByDescending(x => (int)x.totalTasks).ToList()
        });
    }

    // =========================================================================
    // XUẤT BÁO CÁO TỔNG HỢP ĐIỀU HÀNH EXCEL (6 SHEETS — KHÔNG LỘ LƯƠNG / GIÁ MUA)
    // =========================================================================
    [HttpGet("export-executive-excel")]
    public async Task<IActionResult> ExportExecutiveExcel(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] int? departmentId,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        CancellationToken ct = default)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền xuất báo cáo tổng quan." });

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var period = ResolvePeriod(month, year, fromDate, toDate, nowLocal);
        int targetMonth = period.TargetMonth;
        int targetYear = period.TargetYear;
        var monthStart = period.FromDate;
        var monthEnd = period.ToDate;
        var monthEndExcl = monthEnd.AddDays(1);
        var today = nowLocal.Date;

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);

        var deptQ = _db.Departments.AsNoTracking();
        if (companyId.HasValue) deptQ = deptQ.Where(d => d.CompanyId == companyId.Value);
        else if (allowedCompanies != null) deptQ = deptQ.Where(d => allowedCompanies.Contains(d.CompanyId));
        var deptMap = await deptQ.ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var empQ = _db.Employees.AsNoTracking()
            .Where(e => e.StartDate <= monthEnd && (e.EndDate == null || e.EndDate >= monthStart));
        if (companyId.HasValue) empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        else if (allowedCompanies != null) empQ = empQ.Where(e => allowedCompanies.Contains(e.CompanyId));
        if (departmentId.HasValue) empQ = empQ.Where(e => e.DepartmentId == departmentId.Value);
        var employees = await empQ.OrderBy(e => e.SortOrder).ThenBy(e => e.FullName).ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).ToList();
        var empById = employees.ToDictionary(e => e.Id);

        var punchQ = _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate >= monthStart && p.WorkDate <= monthEnd && p.InTime != null);
        if (companyId.HasValue) punchQ = punchQ.Where(p => p.CompanyId == companyId.Value);
        var punches = await punchQ.ToListAsync(ct);

        var contracts = empIds.Count > 0
            ? await _db.LaborContracts.AsNoTracking()
                .Where(c => empIds.Contains(c.EmployeeId) && c.Status == "ACTIVE")
                .Select(c => new { c.EmployeeId, c.ContractNumber, c.ContractType, c.ExpiryDate })
                .ToListAsync(ct)
            : new();
        var contractByEmp = contracts.GroupBy(c => c.EmployeeId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.ExpiryDate).First());

        var insurances = empIds.Count > 0
            ? await _db.SocialInsurances.AsNoTracking()
                .Where(s => empIds.Contains(s.EmployeeId))
                .Select(s => new { s.EmployeeId, s.IsParticipating, s.BookStatus })
                .ToDictionaryAsync(s => s.EmployeeId, ct)
            : new();

        var candQ = _db.Candidates.AsNoTracking();
        if (companyId.HasValue) candQ = candQ.Where(c => c.CompanyId == companyId.Value);
        else if (allowedCompanies != null) candQ = candQ.Where(c => allowedCompanies.Contains(c.CompanyId));
        var candidates = await candQ.OrderByDescending(c => c.CreatedAt).Take(200)
            .Select(c => new { c.FullName, c.PositionTitle, c.Source, c.PipelineStage, c.CreatedAt })
            .ToListAsync(ct);

        var quizzes = empIds.Count > 0
            ? await _db.TrainingQuizResults.AsNoTracking()
                .Where(q => empIds.Contains(q.EmployeeId))
                .Select(q => new { q.EmployeeId, q.TotalQuestions, q.CorrectCount, q.ScorePercent, q.AttemptCount, q.SubmittedAt })
                .ToListAsync(ct)
            : new();
        var quizByEmp = quizzes.GroupBy(q => q.EmployeeId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.SubmittedAt).First());

        var formQ = _db.FormSubmissions.AsNoTracking()
            .Where(s => s.CreatedAt >= monthStart && s.CreatedAt < monthEndExcl);
        if (companyId.HasValue) formQ = formQ.Where(s => s.CompanyId == companyId.Value);
        else if (allowedCompanies != null) formQ = formQ.Where(s => allowedCompanies.Contains(s.CompanyId));
        if (departmentId.HasValue) formQ = formQ.Where(s => s.DepartmentId == departmentId.Value);
        var monthForms = await formQ.OrderByDescending(s => s.CreatedAt).ToListAsync(ct);

        var assetsQ = _db.Assets.AsNoTracking();
        if (companyId.HasValue) assetsQ = assetsQ.Where(a => a.CompanyId == companyId.Value);
        else if (allowedCompanies != null) assetsQ = assetsQ.Where(a => allowedCompanies.Contains(a.CompanyId));
        var assets = await assetsQ.Select(a => new { a.AssetCode, a.AssetName, a.Category, a.Status, a.CurrentEmployeeId, a.CurrentDepartmentId }).ToListAsync(ct);

        using var wb = new XLWorkbook();

        static void StyleHeader(IXLWorksheet ws, string[] headers)
        {
            for (int i = 0; i < headers.Length; i++)
            {
                var cell = ws.Cell(1, i + 1);
                cell.Value = headers[i];
                cell.Style.Font.Bold = true;
                cell.Style.Font.FontColor = XLColor.White;
                cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0056B3");
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            ws.Row(1).Height = 26;
        }

        // Sheet 1: TongQuan_KPI
        var wsKpi = wb.Worksheets.Add("TongQuan_KPI");
        StyleHeader(wsKpi, new[] { "Chỉ số Tổng quan", "Giá trị", "Ghi chú" });
        var kpiRows = new (string Name, object Value, string Note)[]
        {
            ("Kỳ báo cáo", period.PeriodLabel, $"Xuất lúc {nowLocal:dd/MM/yyyy HH:mm}"),
            ("Tổng nhân sự hoạt động", employees.Count(e => e.EmploymentStatus != "RESIGNED"), "Không gồm nhân sự đã nghỉ"),
            ("Tổng lượt chấm công trong kỳ", punches.Count, "Từ DailyPunchSummaries"),
            ("Ứng viên trong hệ thống", candidates.Count, $"Đã nhận việc: {candidates.Count(c => c.PipelineStage == "HIRED")}"),
            ("Nhân sự đã làm bài Quiz đào tạo", quizByEmp.Count, quizByEmp.Count > 0 ? $"Điểm TB: {Math.Round((double)quizByEmp.Values.Average(q => q.ScorePercent), 1)}%" : "Chưa có dữ liệu"),
            ("Phiếu trình ký trong kỳ", monthForms.Count, $"Đã ký duyệt: {monthForms.Count(f => f.Status == "SIGNED_APPROVED")} · Chờ ký tươi: {monthForms.Count(f => f.Status == "PRINTED_PENDING")}"),
            ("Tổng tiền đề nghị trình ký (VNĐ)", monthForms.Where(f => f.Status != "CANCELLED" && f.Status != "REJECTED").Sum(f => f.TotalAmount ?? 0m), "Tổng trên các phiếu tài chính/mua sắm"),
            ("Tổng tài sản quản lý", assets.Count, $"Đang cấp phát: {assets.Count(a => a.Status == "ASSIGNED")} · Tồn kho: {assets.Count(a => a.Status == "AVAILABLE")}")
        };
        for (int i = 0; i < kpiRows.Length; i++)
        {
            wsKpi.Cell(i + 2, 1).SetValue(kpiRows[i].Name);
            wsKpi.Cell(i + 2, 2).SetValue(kpiRows[i].Value.ToString() ?? "");
            wsKpi.Cell(i + 2, 3).SetValue(kpiRows[i].Note);
        }
        wsKpi.Columns(1, 3).AdjustToContents(12, 48);

        // Sheet 2: ChuyenCan_Thang
        var wsAtt = wb.Worksheets.Add("ChuyenCan_Thang");
        StyleHeader(wsAtt, new[] { "STT", "Mã NV", "Họ Và Tên", "Bộ Phận", "Số Ngày Có Công", "Hình Thức" });
        var punchCountByCode = punches.GroupBy(p => p.EmployeeCode, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.Count(), StringComparer.OrdinalIgnoreCase);
        for (int i = 0; i < employees.Count; i++)
        {
            var e = employees[i];
            int r = i + 2;
            wsAtt.Cell(r, 1).SetValue(i + 1);
            wsAtt.Cell(r, 2).SetValue(e.EmployeeCode);
            wsAtt.Cell(r, 3).SetValue(e.FullName);
            wsAtt.Cell(r, 4).SetValue(e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value, "-") : "-");
            wsAtt.Cell(r, 5).SetValue(punchCountByCode.GetValueOrDefault(e.EmployeeCode, 0));
            wsAtt.Cell(r, 6).SetValue(e.EmployeeType);
        }
        wsAtt.Columns(1, 6).AdjustToContents(10, 36);

        // Sheet 3: NhanSu_ThamNien_HD (KHÔNG có cột lương!)
        var wsHr = wb.Worksheets.Add("NhanSu_ThamNien_HD");
        StyleHeader(wsHr, new[] { "STT", "Mã NV", "Họ Và Tên", "Bộ Phận", "Ngày Vào Làm", "Thâm Niên (Tháng)", "Trạng Thái", "Loại Hợp Đồng", "Ngày Hết Hạn HĐ", "BHXH" });
        for (int i = 0; i < employees.Count; i++)
        {
            var e = employees[i];
            int r = i + 2;
            contractByEmp.TryGetValue(e.Id, out var c);
            insurances.TryGetValue(e.Id, out var ins);
            double tenureMonths = Math.Round(Math.Max(0, (today - e.StartDate.Date).TotalDays / 30.4375), 1);
            wsHr.Cell(r, 1).SetValue(i + 1);
            wsHr.Cell(r, 2).SetValue(e.EmployeeCode);
            wsHr.Cell(r, 3).SetValue(e.FullName);
            wsHr.Cell(r, 4).SetValue(e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value, "-") : "-");
            wsHr.Cell(r, 5).SetValue(e.StartDate.ToString("dd/MM/yyyy"));
            wsHr.Cell(r, 6).SetValue(tenureMonths);
            wsHr.Cell(r, 7).SetValue(e.EmploymentStatus);
            wsHr.Cell(r, 8).SetValue(c?.ContractType ?? "Chưa có HĐ");
            wsHr.Cell(r, 9).SetValue(c?.ExpiryDate.HasValue == true ? c.ExpiryDate.Value.ToString("dd/MM/yyyy") : "Không xác định");
            wsHr.Cell(r, 10).SetValue(ins?.IsParticipating == true ? "Đang tham gia" : "Chưa tham gia");
        }
        wsHr.Columns(1, 10).AdjustToContents(10, 36);

        // Sheet 4: TuyenDung_Offboarding
        var wsRec = wb.Worksheets.Add("TuyenDung_Offboarding");
        StyleHeader(wsRec, new[] { "STT", "Ứng Viên", "Vị Trí Ứng Tuyển", "Nguồn CV", "Vòng Hiện Tại", "Ngày Tạo" });
        for (int i = 0; i < candidates.Count; i++)
        {
            var c = candidates[i];
            int r = i + 2;
            wsRec.Cell(r, 1).SetValue(i + 1);
            wsRec.Cell(r, 2).SetValue(c.FullName);
            wsRec.Cell(r, 3).SetValue(c.PositionTitle ?? "-");
            wsRec.Cell(r, 4).SetValue(c.Source ?? "-");
            wsRec.Cell(r, 5).SetValue(c.PipelineStage);
            wsRec.Cell(r, 6).SetValue(c.CreatedAt.ToString("dd/MM/yyyy"));
        }
        wsRec.Columns(1, 6).AdjustToContents(10, 36);

        // Sheet 5: DaoTao_Quiz
        var wsTr = wb.Worksheets.Add("DaoTao_Quiz");
        StyleHeader(wsTr, new[] { "STT", "Mã NV", "Họ Và Tên", "Bộ Phận", "Trạng Thái Quiz", "Điểm (%)", "Số Lần Thi" });
        for (int i = 0; i < employees.Count; i++)
        {
            var e = employees[i];
            int r = i + 2;
            quizByEmp.TryGetValue(e.Id, out var q);
            wsTr.Cell(r, 1).SetValue(i + 1);
            wsTr.Cell(r, 2).SetValue(e.EmployeeCode);
            wsTr.Cell(r, 3).SetValue(e.FullName);
            wsTr.Cell(r, 4).SetValue(e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value, "-") : "-");
            wsTr.Cell(r, 5).SetValue(q != null ? "Đã hoàn thành" : "Chưa thi");
            wsTr.Cell(r, 6).SetValue(q != null ? (double)q.ScorePercent : 0);
            wsTr.Cell(r, 7).SetValue(q?.AttemptCount ?? 0);
        }
        wsTr.Columns(1, 7).AdjustToContents(10, 36);

        // Sheet 6: BieuMau_TaiSan
        var wsRes = wb.Worksheets.Add("BieuMau_TaiSan");
        StyleHeader(wsRes, new[] { "STT", "Mã Phiếu", "Trích Yếu", "Người Lập", "Trạng Thái", "Tổng Tiền (VNĐ)", "Ngày Lập" });
        for (int i = 0; i < monthForms.Count; i++)
        {
            var f = monthForms[i];
            int r = i + 2;
            empById.TryGetValue(f.EmployeeId, out var owner);
            wsRes.Cell(r, 1).SetValue(i + 1);
            wsRes.Cell(r, 2).SetValue(f.SubmissionCode);
            wsRes.Cell(r, 3).SetValue(f.Title);
            wsRes.Cell(r, 4).SetValue(owner?.FullName ?? "-");
            wsRes.Cell(r, 5).SetValue(f.Status);
            wsRes.Cell(r, 6).SetValue(f.TotalAmount ?? 0m);
            wsRes.Cell(r, 6).Style.NumberFormat.Format = "#,##0";
            wsRes.Cell(r, 7).SetValue(f.CreatedAt.ToString("dd/MM/yyyy HH:mm"));
        }
        wsRes.Columns(1, 7).AdjustToContents(10, 42);

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        string excelFileName = period.IsCustomRange
            ? $"Bao_Cao_Tong_Quan_{period.FromDate:yyyyMMdd}_{period.ToDate:yyyyMMdd}.xlsx"
            : $"Bao_Cao_Tong_Quan_T{targetMonth:D2}_{targetYear}.xlsx";
        return File(
            ms.ToArray(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            excelFileName);
    }

    private static (DateTime FromDate, DateTime ToDate, int TargetMonth, int TargetYear, bool IsCustomRange, string PeriodLabel) ResolvePeriod(
        int? month,
        int? year,
        string? fromDateStr,
        string? toDateStr,
        DateTime nowLocal)
    {
        bool hasFrom = !string.IsNullOrWhiteSpace(fromDateStr) &&
                       DateTime.TryParseExact(fromDateStr.Trim(), "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out _);
        bool hasTo = !string.IsNullOrWhiteSpace(toDateStr) &&
                     DateTime.TryParseExact(toDateStr.Trim(), "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out _);

        if (hasFrom || hasTo)
        {
            DateTime parsedFrom = hasFrom
                ? DateTime.ParseExact(fromDateStr!.Trim(), "yyyy-MM-dd", null).Date
                : new DateTime(DateTime.ParseExact(toDateStr!.Trim(), "yyyy-MM-dd", null).Year, DateTime.ParseExact(toDateStr.Trim(), "yyyy-MM-dd", null).Month, 1);
            DateTime parsedTo = hasTo
                ? DateTime.ParseExact(toDateStr!.Trim(), "yyyy-MM-dd", null).Date
                : (parsedFrom <= nowLocal.Date ? nowLocal.Date : parsedFrom);

            if (parsedFrom > parsedTo)
            {
                (parsedFrom, parsedTo) = (parsedTo, parsedFrom);
            }
            if ((parsedTo - parsedFrom).TotalDays > 366)
            {
                parsedFrom = parsedTo.AddDays(-366);
            }

            string label = parsedFrom == parsedTo
                ? $"Ngày {parsedFrom:dd/MM/yyyy}"
                : $"{parsedFrom:dd/MM/yyyy} – {parsedTo:dd/MM/yyyy}";
            return (parsedFrom, parsedTo, parsedTo.Month, parsedTo.Year, true, label);
        }

        int m = (month is >= 1 and <= 12) ? month.Value : nowLocal.Month;
        int y = (year is >= 2000 and <= 2100) ? year.Value : nowLocal.Year;
        var mStart = new DateTime(y, m, 1);
        var mEnd = new DateTime(y, m, DateTime.DaysInMonth(y, m));
        return (mStart, mEnd, m, y, false, $"Tháng {m:D2}/{y}");
    }

    private static string GetDayOfWeekName(DayOfWeek d) => d switch
    {
        DayOfWeek.Monday => "Thứ 2",
        DayOfWeek.Tuesday => "Thứ 3",
        DayOfWeek.Wednesday => "Thứ 4",
        DayOfWeek.Thursday => "Thứ 5",
        DayOfWeek.Friday => "Thứ 6",
        DayOfWeek.Saturday => "Thứ 7",
        DayOfWeek.Sunday => "Chủ nhật",
        _ => ""
    };
}
