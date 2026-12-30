using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ChamCong.Engine;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/[controller]")]
[Route("api/[controller]")]
public class AttendanceController : ControllerBase
{
    private readonly IAttendancePunchService _punchService;
    private readonly IGeofenceService _geofenceService;
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public AttendanceController(
        IAttendancePunchService punchService,
        IGeofenceService geofenceService,
        AppDbContext db,
        AccessService access,
        AuditService audit)
    {
        _punchService = punchService;
        _geofenceService = geofenceService;
        _db = db;
        _access = access;
        _audit = audit;
    }

    /// <summary>Lấy trạng thái chấm công hôm nay của nhân viên: nút bấm (Check-in/Check-out), lượt đã quẹt, chính sách.</summary>
    [HttpGet("state")]
    public async Task<IActionResult> GetAttendanceState(CancellationToken ct)
    {
        var uid = User.UserId();
        var user = await _db.Users.AsNoTracking().Include(u => u.Companies).FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null) return Unauthorized();

        var primaryCompanyId = user.Companies.FirstOrDefault()?.CompanyId;
        var empQuery = _db.Employees.AsNoTracking().Where(e => e.EmployeeCode == user.EmployeeCode);
        if (primaryCompanyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == primaryCompanyId.Value);
        }
        var emp = await empQuery.FirstOrDefaultAsync(ct);

        if (string.IsNullOrWhiteSpace(user.EmployeeCode) || emp == null)
        {
            emp = await _access.EnsureEmployeeProfileAsync(user, primaryCompanyId, ct);
        }

        int? companyId = emp?.CompanyId ?? primaryCompanyId;
        int? groupId = emp?.GroupId;

        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var today = nowLocal.Date;

        // 1. Lấy log quẹt web của nhân viên trong ngày hôm nay (lọc theo hội sở để tránh trùng mã NV giữa các hội sở)
        var punchesQuery = _db.WebAttendanceLogs
            .AsNoTracking()
            .Where(l => l.EmployeeCode == user.EmployeeCode && l.WorkDate == today);
        if (companyId.HasValue)
        {
            punchesQuery = punchesQuery.Where(l => l.CompanyId == companyId.Value || l.CompanyId == null);
        }
        var punches = await punchesQuery
            .OrderBy(l => l.CheckTimeUtc)
            .ToListAsync(ct);

        // 2. Đọc thêm dữ liệu từ DailyPunchSummary, TimeAdjustments (giải trình đã duyệt), và RawPunches
        var dailySummaryQuery = _db.DailyPunchSummaries
            .AsNoTracking()
            .Where(s => s.EmployeeCode == user.EmployeeCode && s.WorkDate == today);
        if (companyId.HasValue)
        {
            dailySummaryQuery = dailySummaryQuery.Where(s => s.CompanyId == companyId.Value);
        }
        var dailySummary = await dailySummaryQuery.FirstOrDefaultAsync(ct);

        var activeAdjQuery = _db.TimeAdjustments
            .AsNoTracking()
            .Where(a => a.EmployeeCode == user.EmployeeCode && a.WorkDate == today && a.IsActive);
        if (companyId.HasValue)
        {
            activeAdjQuery = activeAdjQuery.Where(a => a.CompanyId == companyId.Value);
        }
        var activeAdjustment = await activeAdjQuery.FirstOrDefaultAsync(ct);

        RawPunch? rawPunch = null;
        if (emp != null)
        {
            rawPunch = await _db.RawPunches
                .AsNoTracking()
                .FirstOrDefaultAsync(r => r.EmployeeId == emp.Id && r.WorkDate == today, ct);
        }

        // 3. Phân giải Giờ Vào (InTime) và Giờ Ra (OutTime) đa nguồn
        var usablePunches = punches.Where(l => l.VerificationStatus == "VALID" || l.ReviewState == "ACCEPTED").ToList();

        string? firstPunchTimeStr = null;
        TimeSpan? inTimeSpan = null;
        string inChannel = "PC_WEB";
        string inReasonCode = "SYSTEM";
        var firstValidLog = usablePunches.FirstOrDefault(l => l.ReasonCode != "MISSING_IN");

        if (firstValidLog != null)
        {
            var firstLocal = AttendancePunchService.ToVietnamTime(firstValidLog.CheckTimeUtc);
            firstPunchTimeStr = firstLocal.ToString("HH:mm:ss");
            inTimeSpan = firstLocal.TimeOfDay;
            inChannel = firstValidLog.Channel;
            inReasonCode = firstValidLog.ReasonCode ?? "CHECK_IN_LOG";
        }
        else if (activeAdjustment?.AdjInTime != null)
        {
            firstPunchTimeStr = activeAdjustment.AdjInTime.Value.ToString(@"hh\:mm\:ss");
            inTimeSpan = activeAdjustment.AdjInTime.Value;
            inChannel = "GIẢI TRÌNH";
            inReasonCode = "REGULARIZATION_APPROVED";
        }
        else if (dailySummary?.InTime != null)
        {
            firstPunchTimeStr = dailySummary.InTime.Value.ToString(@"hh\:mm\:ss");
            inTimeSpan = dailySummary.InTime.Value;
            inChannel = dailySummary.Source == "REGULARIZED" ? "GIẢI TRÌNH" : (dailySummary.Source == "FILE" ? "MÁY CHẤM CÔNG" : "HỆ THỐNG");
            inReasonCode = "SUMMARY_IN";
        }
        else if (rawPunch != null && (rawPunch.InMin.HasValue || (!string.IsNullOrEmpty(rawPunch.InTime) && TimeUtil.TryParseHm(rawPunch.InTime, out _))))
        {
            int inM = rawPunch.InMin ?? (TimeUtil.TryParseHm(rawPunch.InTime, out var m) ? m : 0);
            firstPunchTimeStr = TimeUtil.Format(inM);
            inTimeSpan = TimeSpan.FromMinutes(inM);
            inChannel = "MÁY CHẤM CÔNG";
            inReasonCode = "RAW_PUNCH";
        }

        string? lastPunchTimeStr = null;
        TimeSpan? outTimeSpan = null;
        string outChannel = "PC_WEB";
        string outReasonCode = "SYSTEM";

        var outLogCandidate = usablePunches.Count > 1
            ? usablePunches.Last()
            : usablePunches.FirstOrDefault(l => l.ReasonCode == "MISSING_IN");

        // Nếu không có trong usable nhưng có log MISSING_IN trong punches (đang chờ duyệt)
        if (outLogCandidate == null && firstValidLog == null)
        {
            outLogCandidate = punches.FirstOrDefault(l => l.ReasonCode == "MISSING_IN");
        }

        if (outLogCandidate != null && outLogCandidate != firstValidLog)
        {
            var lastLocal = AttendancePunchService.ToVietnamTime(outLogCandidate.CheckTimeUtc);
            lastPunchTimeStr = lastLocal.ToString("HH:mm:ss");
            outTimeSpan = lastLocal.TimeOfDay;
            outChannel = outLogCandidate.Channel;
            outReasonCode = outLogCandidate.ReasonCode ?? "CHECK_OUT_LOG";
        }
        else if (activeAdjustment?.AdjOutTime != null)
        {
            lastPunchTimeStr = activeAdjustment.AdjOutTime.Value.ToString(@"hh\:mm\:ss");
            outTimeSpan = activeAdjustment.AdjOutTime.Value;
            outChannel = "GIẢI TRÌNH";
            outReasonCode = "REGULARIZATION_APPROVED";
        }
        else if (dailySummary?.OutTime != null)
        {
            lastPunchTimeStr = dailySummary.OutTime.Value.ToString(@"hh\:mm\:ss");
            outTimeSpan = dailySummary.OutTime.Value;
            outChannel = dailySummary.Source == "REGULARIZED" ? "GIẢI TRÌNH" : (dailySummary.Source == "FILE" ? "MÁY CHẤM CÔNG" : "HỆ THỐNG");
            outReasonCode = "SUMMARY_OUT";
        }
        else if (rawPunch != null && (rawPunch.OutMin.HasValue || (!string.IsNullOrEmpty(rawPunch.OutTime) && TimeUtil.TryParseHm(rawPunch.OutTime, out _))))
        {
            int outM = rawPunch.OutMin ?? (TimeUtil.TryParseHm(rawPunch.OutTime, out var m) ? m : 0);
            lastPunchTimeStr = TimeUtil.Format(outM);
            outTimeSpan = TimeSpan.FromMinutes(outM);
            outChannel = "MÁY CHẤM CÔNG";
            outReasonCode = "RAW_PUNCH";
        }

        bool hasValidCheckin = !string.IsNullOrEmpty(firstPunchTimeStr);
        bool hasValidCheckout = !string.IsNullOrEmpty(lastPunchTimeStr);

        // Tính số lượt hợp lệ chuẩn xác (Mỗi ngày tối đa 2: 1 Vào, 1 Ra)
        int validCount = 0;
        if (hasValidCheckin && hasValidCheckout)
        {
            validCount = 2;
        }
        else if (hasValidCheckin || hasValidCheckout)
        {
            validCount = 1;
        }
        else if (usablePunches.Count > 0)
        {
            validCount = Math.Min(2, usablePunches.Count);
        }
        int validPunchCount = validCount;
        int todayPunchCount = validPunchCount;

        // 4. Tính toán thời gian làm việc và kiểm tra khóa Check-out 30 phút
        double minutesSinceFirstPunch = 0.0;
        if (firstValidLog != null)
        {
            minutesSinceFirstPunch = (DateTime.UtcNow - firstValidLog.CheckTimeUtc).TotalMinutes;
        }
        else if (inTimeSpan.HasValue)
        {
            minutesSinceFirstPunch = (nowLocal.TimeOfDay - inTimeSpan.Value).TotalMinutes;
        }

        const double minWorkSpanMin = 30.0;
        bool canCheckout = hasValidCheckin && !hasValidCheckout && minutesSinceFirstPunch >= minWorkSpanMin;
        int remainingMinutesToCheckout = (hasValidCheckin && !hasValidCheckout)
            ? (int)Math.Max(0, Math.Ceiling(minWorkSpanMin - minutesSinceFirstPunch))
            : 0;

        var paramList = await _db.ParameterValues.AsNoTracking()
            .Where(p => (p.CompanyId == null || p.CompanyId == companyId) && (p.GroupId == null || p.GroupId == groupId))
            .ToListAsync(ct);

        string ResolveParam(string code, string fallback)
        {
            var grp = paramList.FirstOrDefault(p => p.GroupId == groupId && p.Code == code);
            if (grp != null && !string.IsNullOrWhiteSpace(grp.Value)) return grp.Value.Trim();
            var cmp = paramList.FirstOrDefault(p => p.CompanyId == companyId && p.GroupId == null && p.Code == code);
            if (cmp != null && !string.IsNullOrWhiteSpace(cmp.Value)) return cmp.Value.Trim();
            var sys = paramList.FirstOrDefault(p => p.CompanyId == null && p.GroupId == null && p.Code == code);
            if (sys != null && !string.IsNullOrWhiteSpace(sys.Value)) return sys.Value.Trim();
            return fallback;
        }

        var shiftHoursStr = ResolveParam(ParamCatalog.ShiftStandardHours, "08:00-17:00");
        var lunchStartStr = ResolveParam(ParamCatalog.LunchBreakStart, "12:00");
        var lunchMinutesStr = ResolveParam(ParamCatalog.LunchBreakMinutes, "60");
        int.TryParse(lunchMinutesStr, out int lunchMinutes);
        if (lunchMinutes <= 0) lunchMinutes = 60;

        TimeUtil.TryParseRange(shiftHoursStr, out var shiftStartMin, out var shiftEndMin);
        if (shiftStartMin <= 0 && shiftEndMin <= 0)
        {
            shiftStartMin = 480;  // 08:00
            shiftEndMin = 1020;   // 17:00
        }

        // Nếu nhân viên có đăng ký ca làm việc cụ thể hôm nay (Part-time / Remote), ưu tiên khung giờ ca đã đăng ký
        bool isHourlyParttime = string.Equals(emp?.EmployeeType, "PARTTIME_HOURLY", StringComparison.OrdinalIgnoreCase);
        bool hasRegisteredTodaySchedule = false;
        if (emp != null)
        {
            var todaySchedule = await _db.WorkSchedules
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.CompanyId == emp.CompanyId &&
                                          s.EmployeeCode == emp.EmployeeCode &&
                                          s.WorkDate == today &&
                                          s.Status == "REGISTERED", ct);
            if (todaySchedule != null &&
                TimeUtil.TryParseHm(todaySchedule.StartTime, out var schedStartMin) &&
                TimeUtil.TryParseHm(todaySchedule.EndTime, out var schedEndMin) &&
                schedEndMin > schedStartMin)
            {
                shiftStartMin = schedStartMin;
                shiftEndMin = schedEndMin;
                hasRegisteredTodaySchedule = true;
            }
        }

        var currentMinutes = (int)nowLocal.TimeOfDay.TotalMinutes;
        const int checkoutPrepareMinutes = 30; // 30 phút trước giờ tan ca là bắt đầu khung giờ chuẩn bị ra về
        var checkoutStartMin = Math.Max(shiftStartMin, shiftEndMin - checkoutPrepareMinutes);

        var shiftStartFormatted = TimeUtil.FormatHm(shiftStartMin);
        var shiftEndFormatted = TimeUtil.FormatHm(shiftEndMin);
        var checkoutStartFormatted = TimeUtil.FormatHm(checkoutStartMin);

        bool isCheckinWindow = isHourlyParttime
            ? (hasRegisteredTodaySchedule && currentMinutes >= (shiftStartMin - 60) && currentMinutes < shiftEndMin)
            : currentMinutes <= (shiftStartMin + 60);
        bool isCheckoutWindow = currentMinutes >= checkoutStartMin;
        bool isWorkingWindow = currentMinutes > (shiftStartMin + 60) && currentMinutes < checkoutStartMin;
        bool isPastShiftEnd = currentMinutes >= shiftEndMin;

        // 5. Tự động nhận diện trạng thái ca làm việc và thao tác chấm công tương ứng
        string currentMode;
        string shiftStatusLabel;
        string statusDescription;
        bool needExplanation = false;

        if (hasValidCheckin && hasValidCheckout)
        {
            currentMode = "COMPLETED";
            shiftStatusLabel = "Đã hoàn thành ca làm việc";
            var inHm = firstPunchTimeStr!.Length >= 5 ? firstPunchTimeStr.Substring(0, 5) : firstPunchTimeStr;
            var outHm = lastPunchTimeStr!.Length >= 5 ? lastPunchTimeStr.Substring(0, 5) : lastPunchTimeStr;
            statusDescription = $"Hôm nay bạn đã hoàn thành đủ 1 lượt Vào ({inHm}) và 1 lượt Ra ({outHm}).";
        }
        else if (hasValidCheckin)
        {
            var inHm = firstPunchTimeStr!.Length >= 5 ? firstPunchTimeStr.Substring(0, 5) : firstPunchTimeStr;
            if (!canCheckout)
            {
                currentMode = "CHECKED_IN";
                shiftStatusLabel = "Đang trong ca làm việc";
                statusDescription = $"Vừa Check-in lúc {inHm}. Khóa Check-out tối thiểu 30 phút để chống bấm nhầm (còn {remainingMinutesToCheckout} phút).";
            }
            else
            {
                currentMode = "CHECK_OUT";
                if (isCheckoutWindow || isPastShiftEnd)
                {
                    shiftStatusLabel = "Chuẩn bị tan ca & Sẵn sàng Check-out";
                    statusDescription = $"Đã đến khung giờ chuẩn bị ra về ({checkoutStartFormatted} – {shiftEndFormatted}). Hãy bấm Check-out khi kết thúc công việc.";
                }
                else
                {
                    shiftStatusLabel = "Đang trong ca làm việc";
                    statusDescription = $"Đang làm việc (Check-in lúc {inHm}). Bạn có thể bấm Check-out khi kết thúc công việc (Giờ tan ca: {shiftEndFormatted}).";
                }
            }
        }
        else if (hasValidCheckout)
        {
            // Có lượt Ra nhưng thiếu lượt Vào
            currentMode = "NEED_EXPLANATION";
            shiftStatusLabel = "Đã Check-out (Chưa có giờ vào — Cần giải trình)";
            var outHm = lastPunchTimeStr!.Length >= 5 ? lastPunchTimeStr.Substring(0, 5) : lastPunchTimeStr;
            statusDescription = $"Đã ghi nhận điểm danh ra về lúc {outHm}. Bạn chưa có giờ check-in vào ca sáng, vui lòng nộp đơn giải trình để được duyệt đủ công.";
            needExplanation = true;
        }
        else
        {
            // CHƯA CHECK-IN
            if (isHourlyParttime && !hasRegisteredTodaySchedule)
            {
                currentMode = "CHECK_IN";
                shiftStatusLabel = "Chưa đăng ký lịch làm việc hôm nay";
                statusDescription = "Nhân sự Part-time (Theo giờ) cần đăng ký lịch làm việc trước khi Check-in để tính công theo số giờ.";
            }
            else if (isHourlyParttime && currentMinutes < shiftStartMin - 60)
            {
                currentMode = "CHECK_IN";
                shiftStatusLabel = $"Chờ đến giờ vào ca ({shiftStartFormatted} – {shiftEndFormatted})";
                statusDescription = $"Ca đã đăng ký của bạn là {shiftStartFormatted} – {shiftEndFormatted}. Bạn có thể Check-in sớm tối đa 60 phút trước giờ vào ca.";
            }
            else if (isCheckoutWindow)
            {
                // ĐÃ ĐẾN GIỜ CHUẨN BỊ RA VỀ NHƯNG CHƯA CHECK-IN VÀO CA!
                currentMode = "NEED_EXPLANATION";
                shiftStatusLabel = "Chưa Check-in — Cần giải trình";
                statusDescription = $"Hiện tại ({nowLocal:HH:mm}) đang là giờ chuẩn bị tan ca ({checkoutStartFormatted} – {shiftEndFormatted}) nhưng bạn chưa điểm danh vào ca. Vui lòng gửi Đơn giải trình bổ sung công để được ghi nhận.";
                needExplanation = true;
            }
            else if (isWorkingWindow)
            {
                currentMode = "WORKING_NOT_CHECKED_IN";
                shiftStatusLabel = "Đang trong ca (Chưa Check-in)";
                statusDescription = $"Hiện đang trong ca làm việc ({shiftStartFormatted} – {shiftEndFormatted}) nhưng bạn chưa điểm danh vào ca. Hãy Check-in ngay hoặc làm giải trình nếu quên.";
            }
            else
            {
                currentMode = "CHECK_IN";
                shiftStatusLabel = "Khung giờ vào ca";
                statusDescription = $"Chào bạn! Hãy điểm danh Check-in vào ca làm việc ({shiftStartFormatted} – {shiftEndFormatted}).";
            }
        }

        var devQuery = _db.EmployeeDevices.AsNoTracking()
            .Where(d => d.EmployeeCode == user.EmployeeCode && d.DeviceType == "PC" && d.IsActiveSlot);
        if (companyId.HasValue)
        {
            devQuery = devQuery.Where(d => d.CompanyId == companyId.Value || d.CompanyId == null);
        }
        var pcDevice = await devQuery.FirstOrDefaultAsync(ct);

        var clientIp = _geofenceService.ResolveClientIp(HttpContext);

        // Kiểm tra mạng văn phòng (Public IP / Wi-Fi) cho thiết bị PC
        string? targetBranchCode = null;
        var branchAssign = await _db.EmployeeBranchAssignments
            .AsNoTracking()
            .Where(a => a.EmployeeCode == user.EmployeeCode && (companyId == null || a.CompanyId == null || a.CompanyId == companyId) && (a.ToDate == null || a.ToDate >= DateTime.Today))
            .FirstOrDefaultAsync(ct);
        if (branchAssign != null)
        {
            targetBranchCode = branchAssign.BranchCode;
        }
        else if (emp?.CompanyId != null)
        {
            var comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == emp.CompanyId, ct);
            targetBranchCode = comp?.Code;
        }

        var allBranchNetworks = await _db.BranchNetworks.AsNoTracking().Where(x => x.IsActive && x.BranchCode == targetBranchCode).ToListAsync(ct);
        bool isRemoteUser = string.Equals(emp?.EmployeeType, "REMOTE", StringComparison.OrdinalIgnoreCase);
        bool hasNetworks = allBranchNetworks.Any();
        bool isNetworkValid = true;
        string networkMessage = "Mạng hợp lệ";

        if (!isRemoteUser && hasNetworks)
        {
            isNetworkValid = _geofenceService.CheckIpInBranchNetworks(clientIp, allBranchNetworks);
            networkMessage = isNetworkValid
                ? $"Đang kết nối đúng mạng Wi-Fi/LAN văn phòng ({targetBranchCode})"
                : $"Đang kết nối mạng ngoài văn phòng (IP: {clientIp}). Cần kết nối Wi-Fi văn phòng {targetBranchCode} để chấm công.";
        }
        else if (isRemoteUser)
        {
            isNetworkValid = true;
            networkMessage = "Nhân viên làm việc từ xa (Remote) — Miễn kiểm tra mạng văn phòng";
        }
        else
        {
            isNetworkValid = true;
            networkMessage = $"Hội sở {targetBranchCode} chưa thiết lập dải IP mạng văn phòng";
        }

        // 6. Xây dựng danh sách punches hiển thị đầy đủ và minh bạch
        var displayPunches = punches.Select(p => new
        {
            p.WebLogId,
            checkTimeLocal = AttendancePunchService.ToVietnamTime(p.CheckTimeUtc).ToString("HH:mm:ss"),
            p.VerificationStatus,
            p.ReasonCode,
            p.ReviewState,
            p.Channel,
            p.IpOk,
            p.GpsState
        }).ToList<object>();

        // Nếu có Giờ Vào từ giải trình / summary nhưng trong WebAttendanceLogs chưa có log, bổ sung bản ghi hiển thị
        if (firstValidLog == null && hasValidCheckin && !string.IsNullOrEmpty(firstPunchTimeStr))
        {
            displayPunches.Add(new
            {
                WebLogId = (long)-1,
                checkTimeLocal = firstPunchTimeStr,
                VerificationStatus = "VALID",
                ReasonCode = inReasonCode,
                ReviewState = "ACCEPTED",
                Channel = inChannel,
                IpOk = true,
                GpsState = "OK"
            });
        }

        // Nếu có Giờ Ra từ giải trình / summary nhưng trong WebAttendanceLogs chưa có log, bổ sung bản ghi hiển thị
        if ((outLogCandidate == null || outLogCandidate == firstValidLog) && hasValidCheckout && !string.IsNullOrEmpty(lastPunchTimeStr))
        {
            displayPunches.Add(new
            {
                WebLogId = (long)-2,
                checkTimeLocal = lastPunchTimeStr,
                VerificationStatus = "VALID",
                ReasonCode = outReasonCode,
                ReviewState = "ACCEPTED",
                Channel = outChannel,
                IpOk = true,
                GpsState = "OK"
            });
        }

        // Sắp xếp theo thứ tự thời gian trong ngày
        displayPunches = displayPunches
            .OrderBy(p => ((dynamic)p).checkTimeLocal)
            .ToList();

        return Ok(new
        {
            workDate = today.ToString("yyyy-MM-dd"),
            currentMode,
            hasValidCheckin,
            canCheckout,
            remainingMinutesToCheckout,
            firstPunchTime = firstPunchTimeStr,
            lastPunchTime = lastPunchTimeStr,
            todayPunchCount = validPunchCount,
            totalPunchLogs = Math.Max(punches.Count, displayPunches.Count),
            validPunchCount,
            clientPublicIp = clientIp,
            isNetworkOk = isNetworkValid,
            networkStatusMessage = networkMessage,
            branchCode = targetBranchCode,
            hasBranchNetworks = hasNetworks,
            isRemoteEmployee = isRemoteUser,
            pcMacAddress = pcDevice?.FingerprintHash?.Trim(),
            pcApprovalStatus = pcDevice?.ApprovalStatus,
            allowCheckoutWithExplanation = needExplanation,
            shift = new
            {
                shiftStart = shiftStartFormatted,
                shiftEnd = shiftEndFormatted,
                checkoutStartTime = checkoutStartFormatted,
                checkoutPrepareMinutes,
                lunchStart = lunchStartStr,
                lunchMinutes,
                standardRange = shiftHoursStr,
                isCheckinWindow,
                isWorkingWindow,
                isCheckoutWindow,
                isPastShiftEnd,
                statusLabel = shiftStatusLabel,
                statusDescription
            },
            explanationPrompt = needExplanation ? new
            {
                required = true,
                suggestedDate = today.ToString("yyyy-MM-dd"),
                suggestedInTime = shiftStartFormatted,
                suggestedOutTime = nowLocal.ToString("HH:mm"),
                reason = "Quên điểm danh vào ca khi đến giờ chuẩn bị ra về"
            } : null,
            punches = displayPunches
        });
    }

    /// <summary>Thực hiện một lượt bấm chấm công.</summary>
    [HttpPost("punch")]
    public async Task<IActionResult> Punch([FromBody] PunchRequestDto dto, CancellationToken ct)
    {
        var uid = User.UserId();
        var user = await _db.Users.AsNoTracking().Include(u => u.Companies).FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null) return Unauthorized();

        var primaryCompanyId = user.Companies.FirstOrDefault()?.CompanyId;
        var empQuery = _db.Employees.AsNoTracking().Where(e => e.EmployeeCode == user.EmployeeCode);
        if (primaryCompanyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == primaryCompanyId.Value);
        }
        var emp = await empQuery.FirstOrDefaultAsync(ct);

        if (string.IsNullOrWhiteSpace(user.EmployeeCode) || emp == null)
        {
            emp = await _access.EnsureEmployeeProfileAsync(user, primaryCompanyId, ct);
        }

        int? companyId = emp?.CompanyId ?? primaryCompanyId;

        if (emp != null)
        {
            var checkDate = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).Date;
            if (checkDate < emp.StartDate.Date)
            {
                return BadRequest(new { code = "NOT_STARTED", message = $"Bạn chưa đến ngày bắt đầu làm việc chính thức ({emp.StartDate:dd/MM/yyyy}). Chưa thể chấm công." });
            }
            if (emp.EndDate.HasValue && checkDate > emp.EndDate.Value.Date)
            {
                return BadRequest(new { code = "TERMINATED", message = $"Tài khoản đã ghi nhận nghỉ việc từ ngày {emp.EndDate.Value:dd/MM/yyyy}. Không thể chấm công." });
            }
        }

        var rawDeviceSecret = Request.Headers["X-Device-Secret"].FirstOrDefault();
        var clientMac = Request.Headers["X-Device-Mac"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(dto.MacAddress) && !string.IsNullOrWhiteSpace(clientMac))
        {
            dto.MacAddress = clientMac;
        }

        // Đối với Mobile: Bắt buộc mã bí mật thiết bị
        if (dto.Channel != "PC_WEB" && string.IsNullOrWhiteSpace(rawDeviceSecret))
        {
            return StatusCode(403, new { code = "NO_DEVICE_SECRET", message = "Thiếu mã định danh thiết bị hợp lệ (Mobile)." });
        }

        // Đối với PC: Bắt buộc địa chỉ MAC
        if (dto.Channel == "PC_WEB" && string.IsNullOrWhiteSpace(dto.MacAddress) && string.IsNullOrWhiteSpace(rawDeviceSecret))
        {
            return StatusCode(400, new { code = "NO_MAC_ADDRESS", message = "Thiếu địa chỉ MAC của máy tính để kiểm tra chấm công." });
        }

        var clientIp = _geofenceService.ResolveClientIp(HttpContext);
        dto.UserAgent = Request.Headers.UserAgent.ToString();

        var today = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).Date;
        var countQuery = _db.WebAttendanceLogs.Where(l =>
            l.EmployeeCode == user.EmployeeCode &&
            l.WorkDate == today &&
            (l.VerificationStatus == "VALID" || l.ReviewState == "ACCEPTED"));

        if (companyId.HasValue)
        {
            countQuery = countQuery.Where(l => l.CompanyId == companyId.Value || l.CompanyId == null);
        }

        var usableCount = await countQuery.CountAsync(ct);

        if (usableCount >= 2)
        {
            return BadRequest(new { code = "ALREADY_COMPLETED", message = "Hôm nay bạn đã thực hiện đủ 1 lượt Check-in và 1 lượt Check-out. Hệ thống không cho phép chấm công thêm để tránh dữ liệu trùng lặp." });
        }

        var result = await _punchService.PunchAsync(user.EmployeeCode, rawDeviceSecret, clientIp, dto, companyId, ct);
        return Ok(result);
    }

    /// <summary>Lịch sử chấm công của nhân viên theo ngày (không hiện số phút trễ/phạt trước khi công bố).</summary>
    [HttpGet("history")]
    public async Task<IActionResult> GetHistory([FromQuery] string? from, [FromQuery] string? to, CancellationToken ct)
    {
        var uid = User.UserId();
        var user = await _db.Users.AsNoTracking().Include(u => u.Companies).FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null || string.IsNullOrWhiteSpace(user.EmployeeCode)) return Ok(new List<object>());

        var primaryCompanyId = user.Companies.FirstOrDefault()?.CompanyId;
        var empQuery = _db.Employees.AsNoTracking().Where(e => e.EmployeeCode == user.EmployeeCode);
        if (primaryCompanyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == primaryCompanyId.Value);
        }
        var emp = await empQuery.FirstOrDefaultAsync(ct);
        int? companyId = emp?.CompanyId ?? primaryCompanyId;

        var fromDate = DateTime.TryParse(from, out var f) ? f.Date : DateTime.Today.AddDays(-30);
        var toDate = DateTime.TryParse(to, out var t) ? t.Date : DateTime.Today;

        var punchLogsQuery = _db.WebAttendanceLogs
            .AsNoTracking()
            .Where(l => l.EmployeeCode == user.EmployeeCode && l.WorkDate >= fromDate && l.WorkDate <= toDate);

        if (companyId.HasValue)
        {
            punchLogsQuery = punchLogsQuery.Where(l => l.CompanyId == companyId.Value || l.CompanyId == null);
        }

        var punches = await punchLogsQuery
            .OrderByDescending(l => l.CheckTimeUtc)
            .ToListAsync(ct);

        var summariesQuery = _db.DailyPunchSummaries
            .AsNoTracking()
            .Where(s => s.EmployeeCode == user.EmployeeCode && s.WorkDate >= fromDate && s.WorkDate <= toDate);

        if (companyId.HasValue)
        {
            summariesQuery = summariesQuery.Where(s => s.CompanyId == companyId.Value);
        }

        var summaries = await summariesQuery.ToDictionaryAsync(s => s.WorkDate, ct);

        var grouped = punches.GroupBy(p => p.WorkDate).Select(g =>
        {
            summaries.TryGetValue(g.Key, out var sum);
            return new
            {
                workDate = g.Key.ToString("yyyy-MM-dd"),
                inTime = sum?.InTime?.ToString(@"hh\:mm\:ss"),
                outTime = sum?.OutTime?.ToString(@"hh\:mm\:ss"),
                source = sum?.Source ?? "APP",
                hasPendingReview = sum?.HasPendingReview ?? false,
                punches = g.Select(p => new
                {
                    p.WebLogId,
                    time = AttendancePunchService.ToVietnamTime(p.CheckTimeUtc).ToString("HH:mm:ss"),
                    p.VerificationStatus,
                    p.ReasonCode,
                    p.ReviewState,
                    p.Channel
                })
            };
        }).OrderByDescending(x => x.workDate);

        return Ok(grouped);
    }

    /// <summary>Danh sách ngày cần giải trình trong kỳ (thiếu giờ vào/ra, vắng chưa đơn, bị từ chối lượt bấm).</summary>
    [HttpGet("issues")]
    public async Task<IActionResult> GetIssues([FromQuery] int? periodId, CancellationToken ct)
    {
        var uid = User.UserId();
        var user = await _db.Users.AsNoTracking().Include(u => u.Companies).FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null || string.IsNullOrWhiteSpace(user.EmployeeCode)) return Ok(new List<object>());

        var primaryCompanyId = user.Companies.FirstOrDefault()?.CompanyId;
        var empQuery = _db.Employees.AsNoTracking().Where(e => e.EmployeeCode == user.EmployeeCode);
        if (primaryCompanyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == primaryCompanyId.Value);
        }
        var emp = await empQuery.FirstOrDefaultAsync(ct);
        if (emp == null) return Ok(new List<object>());

        Period? period = null;
        if (periodId.HasValue)
        {
            period = await _db.Periods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId.Value, ct);
        }
        else
        {
            period = await _db.Periods.AsNoTracking()
                .Where(p => p.CompanyId == emp.CompanyId)
                .OrderByDescending(p => p.FromDate)
                .FirstOrDefaultAsync(ct);
        }

        if (period == null) return Ok(new List<object>());

        // Tìm các ngày trong kỳ có bất thường từ DailyPunchSummary
        var summaries = await _db.DailyPunchSummaries
            .AsNoTracking()
            .Where(s => s.CompanyId == emp.CompanyId && s.EmployeeCode == user.EmployeeCode && s.WorkDate >= period.FromDate && s.WorkDate <= period.ToDate)
            .ToListAsync(ct);

        var issues = new List<object>();
        foreach (var s in summaries)
        {
            // Trước ngày nhân viên làm việc hoặc sau ngày nghỉ việc -> Không cần giải trình
            if (s.WorkDate.Date < emp.StartDate.Date || (emp.EndDate.HasValue && s.WorkDate.Date > emp.EndDate.Value.Date))
            {
                continue;
            }

            bool isMissing = s.InTime == null || s.OutTime == null;
            if (isMissing || s.HasPendingReview)
            {
                issues.Add(new
                {
                    workDate = s.WorkDate.ToString("yyyy-MM-dd"),
                    inTime = s.InTime?.ToString(@"hh\:mm\:ss"),
                    outTime = s.OutTime?.ToString(@"hh\:mm\:ss"),
                    issueType = isMissing ? "MISSING_PUNCH" : "PENDING_REVIEW",
                    description = isMissing ? "Thiếu lượt Vào hoặc lượt Ra" : "Có lượt bấm đang chờ HCNS duyệt"
                });
            }
        }

        return Ok(issues);
    }
}

[ApiController]
[Authorize(Policy = "RequireHR")]
[Route("api/v1/hr/punches")]
[Route("api/hr/punches")]
public class HrAttendanceController : ControllerBase
{
    private readonly IAttendancePunchService _punchService;
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public HrAttendanceController(
        IAttendancePunchService punchService,
        AppDbContext db,
        AccessService access,
        AuditService audit)
    {
        _punchService = punchService;
        _db = db;
        _access = access;
        _audit = audit;
    }

    public record ReviewPunchesDto(List<long> Ids, string Action, string? Note); // Action = ACCEPT | REJECT
    public record DeletePunchesDto(List<long> Ids);

    /// <summary>HCNS xem danh sách lượt bấm có vị trí, IP, thiết bị, lọc theo trạng thái duyệt cờ.</summary>
    [HttpGet]
    public async Task<IActionResult> GetPunches(
        [FromQuery] string? date,
        [FromQuery] string? fromDate,
        [FromQuery] string? toDate,
        [FromQuery] string? branch,
        [FromQuery] string? status,
        [FromQuery] string? reviewState,
        [FromQuery] string? employeeCode,
        [FromQuery] bool? onlyValid,
        [FromQuery] bool? onlyInvalid,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS." });

        var q = _db.WebAttendanceLogs.AsNoTracking();

        if (DateTime.TryParse(date, out var d))
        {
            q = q.Where(l => l.WorkDate == d.Date);
        }
        else
        {
            if (DateTime.TryParse(fromDate, out var f))
            {
                q = q.Where(l => l.WorkDate >= f.Date);
            }
            if (DateTime.TryParse(toDate, out var t))
            {
                q = q.Where(l => l.WorkDate <= t.Date);
            }
        }

        if (!string.IsNullOrWhiteSpace(employeeCode))
        {
            q = q.Where(l => l.EmployeeCode == employeeCode.Trim());
        }

        if (onlyValid == true)
        {
            q = q.Where(l => (l.VerificationStatus == "VALID" && l.ReviewState != "REJECTED") || l.ReviewState == "ACCEPTED");
        }
        else if (onlyInvalid == true || string.IsNullOrWhiteSpace(status) || status == "ALL")
        {
            // Đối với danh sách cần duyệt / cờ: CHỈ lấy các lượt KHÔNG hợp lệ hoặc đang chờ duyệt
            q = q.Where(l => l.VerificationStatus != "VALID" || l.ReviewState == "PENDING");
        }

        if (!string.IsNullOrWhiteSpace(branch))
        {
            await _access.EnsureBranchAsync(branch, ct);
            q = q.Where(l => l.DetectedBranchCode == branch);
        }
        else
        {
            var allowedCodes = await _access.AllowedBranchCodesAsync(ct);
            if (allowedCodes != null)
            {
                q = q.Where(l => l.DetectedBranchCode != null && allowedCodes.Contains(l.DetectedBranchCode));
            }
        }

        if (!string.IsNullOrWhiteSpace(status) && status != "ALL")
        {
            q = q.Where(l => l.VerificationStatus == status);
        }

        if (!string.IsNullOrWhiteSpace(reviewState))
        {
            q = q.Where(l => l.ReviewState == reviewState);
        }

        int takeCount = limit.HasValue && limit.Value > 0 ? Math.Min(limit.Value, 2000) : 500;
        var logs = await q.OrderByDescending(l => l.CheckTimeUtc).Take(takeCount).ToListAsync(ct);

        var empCodes = logs.Select(l => l.EmployeeCode).Distinct().ToList();
        var compIds = logs.Select(l => l.CompanyId).Where(c => c.HasValue).Select(c => c!.Value).Distinct().ToList();
        var empQuery = _db.Employees.AsNoTracking().Where(e => empCodes.Contains(e.EmployeeCode));
        if (compIds.Any())
        {
            empQuery = empQuery.Where(e => compIds.Contains(e.CompanyId));
        }
        var empList = await empQuery.ToListAsync(ct);
        var empMap = empList
            .GroupBy(e => $"{e.CompanyId}_{e.EmployeeCode}", StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().FullName, StringComparer.OrdinalIgnoreCase);

        var deptIds = empList.Where(e => e.DepartmentId.HasValue).Select(e => e.DepartmentId!.Value).Distinct().ToList();
        var deptList = await _db.Departments.AsNoTracking()
            .Where(d => deptIds.Contains(d.Id))
            .Select(d => new { d.Id, d.Name })
            .ToListAsync(ct);
        var deptMap = deptList
            .GroupBy(d => d.Id)
            .ToDictionary(g => g.Key, g => g.First().Name);

        var empDeptMap = empList
            .GroupBy(e => $"{e.CompanyId}_{e.EmployeeCode}", StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var emp = g.First();
                    return emp.DepartmentId.HasValue && deptMap.TryGetValue(emp.DepartmentId.Value, out var dn) ? dn : "";
                },
                StringComparer.OrdinalIgnoreCase
            );

        // Lấy thông tin tóm tắt ngày vào / ra
        var workDates = logs.Select(l => l.WorkDate).Distinct().ToList();
        var summaries = await _db.DailyPunchSummaries.AsNoTracking()
            .Where(s => empCodes.Contains(s.EmployeeCode) && workDates.Contains(s.WorkDate) && (!compIds.Any() || compIds.Contains(s.CompanyId)))
            .ToListAsync(ct);
        var summaryMap = summaries
            .GroupBy(s => $"{s.CompanyId}_{s.EmployeeCode}_{s.WorkDate:yyyy-MM-dd}", StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var branchCodes = logs.Select(l => l.DetectedBranchCode).Where(c => !string.IsNullOrEmpty(c)).Distinct().ToList();
        var locList = await _db.BranchLocations.AsNoTracking()
            .Where(b => branchCodes.Contains(b.BranchCode) && b.IsActive)
            .ToListAsync(ct);
        var locMap = locList.GroupBy(l => l.BranchCode).ToDictionary(g => g.Key, g => g.First());

        var devIds = logs
            .Where(l => l.DeviceBindingId.HasValue)
            .Select(l => l.DeviceBindingId!.Value)
            .Distinct()
            .ToList();
        var devMap = devIds.Count > 0
            ? await _db.EmployeeDevices.AsNoTracking()
                .Where(d => devIds.Contains(d.DeviceBindingId))
                .ToDictionaryAsync(d => d.DeviceBindingId, ct)
            : new Dictionary<int, EmployeeDevice>();

        var result = logs.Select(l =>
        {
            string empKey = l.CompanyId.HasValue ? $"{l.CompanyId}_{l.EmployeeCode}" : l.EmployeeCode;
            if (!empMap.TryGetValue(empKey, out var empName))
            {
                empName = empList.FirstOrDefault(e => string.Equals(e.EmployeeCode, l.EmployeeCode, StringComparison.OrdinalIgnoreCase))?.FullName;
            }
            if (!empDeptMap.TryGetValue(empKey, out var deptName))
            {
                var fallbackEmp = empList.FirstOrDefault(e => string.Equals(e.EmployeeCode, l.EmployeeCode, StringComparison.OrdinalIgnoreCase));
                deptName = fallbackEmp?.DepartmentId.HasValue == true && deptMap.TryGetValue(fallbackEmp.DepartmentId.Value, out var dn) ? dn : "";
            }
            BranchLocation? loc = null;
            if (l.DetectedBranchCode != null) locMap.TryGetValue(l.DetectedBranchCode, out loc);
            EmployeeDevice? dev = null;
            if (l.DeviceBindingId.HasValue) devMap.TryGetValue(l.DeviceBindingId.Value, out dev);

            string devInfoFormatted = dev != null
                ? $"{dev.DeviceName} ({(dev.DeviceType == "PC" ? (!string.IsNullOrWhiteSpace(dev.FingerprintHash) ? $"MAC: {dev.FingerprintHash.Trim()}" : "Chưa gán MAC") : $"{dev.OperatingSystem} / {dev.BrowserInfo}")})"
                : (l.Channel == "PC_WEB" ? "Máy tính (PC)" : "Điện thoại (Mobile)");

            string sumKey = l.CompanyId.HasValue ? $"{l.CompanyId}_{l.EmployeeCode}_{l.WorkDate:yyyy-MM-dd}" : $"1_{l.EmployeeCode}_{l.WorkDate:yyyy-MM-dd}";
            if (!summaryMap.TryGetValue(sumKey, out var daySummary))
            {
                daySummary = summaries.FirstOrDefault(s => string.Equals(s.EmployeeCode, l.EmployeeCode, StringComparison.OrdinalIgnoreCase) && s.WorkDate == l.WorkDate);
            }

            return new
            {
                l.WebLogId,
                l.EmployeeCode,
                employeeName = empName ?? l.EmployeeCode,
                departmentName = deptName ?? "",
                timeLocal = AttendancePunchService.ToVietnamTime(l.CheckTimeUtc).ToString("HH:mm:ss"),
                workDate = l.WorkDate.ToString("yyyy-MM-dd"),
                dailyInTime = daySummary?.InTime?.ToString(@"hh\:mm\:ss"),
                dailyOutTime = daySummary?.OutTime?.ToString(@"hh\:mm\:ss"),
                dailySource = daySummary?.Source ?? "APP",
                dailyPunchCount = daySummary?.UsedPunchCount ?? 1,
                l.Channel,
                l.VerificationStatus,
                l.ReasonCode,
                l.ReviewState,
                l.Latitude,
                l.Longitude,
                l.GpsAccuracyMeters,
                l.DistanceMeters,
                l.ClientPublicIP,
                l.IpOk,
                l.GpsState,
                l.DetectedBranchCode,
                branchName = loc?.LocationName ?? l.DetectedBranchCode,
                branchLatitude = loc?.Latitude,
                branchLongitude = loc?.Longitude,
                branchRadiusMeters = loc?.RadiusMeters,
                deviceInfo = devInfoFormatted,
                deviceName = dev?.DeviceName,
                deviceType = dev?.DeviceType ?? (l.Channel == "PC_WEB" ? "PC" : "MOBILE"),
                deviceMac = dev?.FingerprintHash?.Trim(),
                operatingSystem = dev?.OperatingSystem,
                browserInfo = dev?.BrowserInfo,
                l.ReviewNote
            };
        });

        return Ok(result);
    }

    /// <summary>HCNS duyệt cờ hàng loạt (Chấp nhận / Từ chối).</summary>
    [HttpPost("review")]
    public async Task<IActionResult> ReviewPunches([FromBody] ReviewPunchesDto dto, CancellationToken ct)
    {
        _access.EnsureAttendanceOpsAccess();

        var allowedCodes = await _access.AllowedBranchCodesAsync(ct);
        if (allowedCodes != null)
        {
            var targetLogs = await _db.WebAttendanceLogs.AsNoTracking()
                .Where(l => dto.Ids.Contains(l.WebLogId))
                .ToListAsync(ct);
            if (targetLogs.Any(l => string.IsNullOrWhiteSpace(l.DetectedBranchCode) || !allowedCodes.Contains(l.DetectedBranchCode)))
            {
                return StatusCode(403, new { message = "Bạn không có quyền duyệt cờ chấm công của cơ sở khác." });
            }
        }

        bool accept = dto.Action?.Equals("ACCEPT", StringComparison.OrdinalIgnoreCase) == true;
        await _punchService.BatchReviewPunchesAsync(dto.Ids, accept, dto.Note, User.UserId(), ct);

        _audit.Log("Attendance", dto.Ids.FirstOrDefault(), accept ? "AcceptPunchFlag" : "RejectPunchFlag", dto.Note);
        return Ok(new { message = $"Đã { (accept ? "chấp nhận" : "từ chối") } {dto.Ids.Count} lượt bấm thành công." });
    }

    /// <summary>HCNS/Admin xóa dữ liệu lượt chấm công (làm sạch dữ liệu).</summary>
    [HttpDelete]
    [HttpDelete("batch")]
    public async Task<IActionResult> DeletePunches([FromBody] DeletePunchesDto dto, CancellationToken ct)
    {
        _access.EnsureAttendanceOpsAccess();
        if (dto.Ids == null || !dto.Ids.Any()) return BadRequest(new { message = "Danh sách lượt bấm cần xóa không được rỗng." });

        var allowedCodes = await _access.AllowedBranchCodesAsync(ct);
        if (allowedCodes != null)
        {
            var targetLogs = await _db.WebAttendanceLogs.AsNoTracking()
                .Where(l => dto.Ids.Contains(l.WebLogId))
                .ToListAsync(ct);
            if (targetLogs.Any(l => string.IsNullOrWhiteSpace(l.DetectedBranchCode) || !allowedCodes.Contains(l.DetectedBranchCode)))
            {
                return StatusCode(403, new { message = "Bạn không có quyền xóa chấm công của cơ sở khác." });
            }
        }

        var deletedCount = await _punchService.BatchDeletePunchesAsync(dto.Ids, User.UserId(), ct);
        _audit.Log("Attendance", dto.Ids.FirstOrDefault(), "DeletePunchLogs", new { DeletedCount = deletedCount, Ids = dto.Ids });

        return Ok(new { message = $"Đã xóa thành công {deletedCount} lượt chấm công.", deletedCount });
    }

    /// <summary>HCNS/Admin xóa 1 lượt chấm công theo ID.</summary>
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeletePunch(long id, CancellationToken ct)
    {
        return await DeletePunches(new DeletePunchesDto(new List<long> { id }), ct);
    }

    /// <summary>HCNS/Admin xóa toàn bộ dữ liệu quẹt chấm công của một tháng/khoảng ngày cho hội sở.</summary>
    [HttpDelete("by-range")]
    public async Task<IActionResult> DeletePunchesByRange(
        [FromQuery] string fromDate,
        [FromQuery] string toDate,
        [FromQuery] string? branch,
        [FromQuery] int? companyId,
        CancellationToken ct)
    {
        _access.EnsureAttendanceOpsAccess();

        if (!DateTime.TryParse(fromDate, out var fromD) || !DateTime.TryParse(toDate, out var toD))
        {
            return BadRequest(new { message = "Khoảng ngày không hợp lệ." });
        }

        if (!string.IsNullOrWhiteSpace(branch))
        {
            await _access.EnsureBranchAsync(branch, ct);
        }
        else if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
        }

        var logQuery = _db.WebAttendanceLogs.Where(l => l.WorkDate >= fromD.Date && l.WorkDate <= toD.Date);
        if (!string.IsNullOrWhiteSpace(branch))
        {
            logQuery = logQuery.Where(l => l.DetectedBranchCode == branch);
        }
        if (companyId.HasValue)
        {
            logQuery = logQuery.Where(l => l.CompanyId == companyId.Value || l.CompanyId == null);
        }

        var logs = await logQuery.ToListAsync(ct);
        int logCount = logs.Count;
        if (logCount > 0)
        {
            _db.WebAttendanceLogs.RemoveRange(logs);
        }

        // Xóa DailyPunchSummaries tương ứng
        var sumQuery = _db.DailyPunchSummaries.Where(s => s.WorkDate >= fromD.Date && s.WorkDate <= toD.Date);
        if (companyId.HasValue)
        {
            sumQuery = sumQuery.Where(s => s.CompanyId == companyId.Value);
        }
        var summaries = await sumQuery.ToListAsync(ct);
        int sumCount = summaries.Count;
        if (sumCount > 0)
        {
            _db.DailyPunchSummaries.RemoveRange(summaries);
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("Attendance", 0, "DeletePunchesByRange",
            $"Xóa {logCount} lượt quẹt và {sumCount} tổng hợp ngày từ {fromD:dd/MM/yyyy} đến {toD:dd/MM/yyyy}",
            companyId: companyId);

        return Ok(new
        {
            message = $"Đã xóa thành công {logCount} lượt quẹt chấm công và {sumCount} bản ghi tổng hợp ngày từ {fromD:dd/MM/yyyy} đến {toD:dd/MM/yyyy}.",
            deletedLogs = logCount,
            deletedSummaries = sumCount
        });
    }
}

