using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ChamCong.Engine;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/schedules")]
[Authorize]
public class WorkSchedulesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly INotificationService _notifications;

    public WorkSchedulesController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        INotificationService? notifications = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _notifications = notifications ?? new NotificationService(_db);
    }

    public record WorkShiftOptionDto(
        string Code,
        string Label,
        string StartTime,
        string EndTime);

    public record CompanyShiftConfigDto(
        string ShiftStart,
        string ShiftEnd,
        string LunchStart,
        int LunchMinutes,
        List<WorkShiftOptionDto> AvailableShifts);

    public record WorkScheduleDto(
        int ScheduleId,
        int CompanyId,
        int? EmployeeId,
        string EmployeeCode,
        string EmployeeName,
        string EmployeeType,
        DateTime WorkDate,
        string ShiftCode,
        string? StartTime,
        string? EndTime,
        string? Note,
        string Status,
        DateTime RegisteredAtUtc,
        string? RegisteredBy,
        string? DepartmentName = null,
        string? PositionTitle = null);

    public class RegisterScheduleRequest
    {
        public List<DateTime> Dates { get; set; } = new();
        public string ShiftCode { get; set; } = "FULL"; // FULL | MORNING | AFTERNOON | EVENING | CUSTOM
        public string? StartTime { get; set; }
        public string? EndTime { get; set; }
        public string? Note { get; set; }
    }

    public class HrBatchScheduleRequest
    {
        public string EmployeeCode { get; set; } = "";
        public List<DateTime> Dates { get; set; } = new();
        public string ShiftCode { get; set; } = "FULL";
        public string? StartTime { get; set; }
        public string? EndTime { get; set; }
        public string? Note { get; set; }
    }

    /// <summary>Phân giải cấu hình khung giờ ca làm việc chuẩn và danh sách ca khả dụng của hội sở.</summary>
    public static async Task<CompanyShiftConfigDto> ResolveCompanyShiftConfigAsync(
        AppDbContext db,
        int companyId,
        int? groupId = null,
        CancellationToken ct = default)
    {
        var paramList = await db.ParameterValues.AsNoTracking()
            .Where(p => (p.CompanyId == null || p.CompanyId == companyId) &&
                        (p.GroupId == null || (groupId.HasValue && p.GroupId == groupId.Value)))
            .OrderByDescending(p => p.EffectiveFrom)
            .ThenByDescending(p => p.Id)
            .ToListAsync(ct);

        string ResolveParam(string code, string fallback)
        {
            if (groupId.HasValue)
            {
                var grp = paramList.FirstOrDefault(p => p.GroupId == groupId.Value && p.Code == code);
                if (grp != null && !string.IsNullOrWhiteSpace(grp.Value)) return grp.Value.Trim();
            }
            var cmp = paramList.FirstOrDefault(p => p.CompanyId == companyId && p.GroupId == null && p.Code == code);
            if (cmp != null && !string.IsNullOrWhiteSpace(cmp.Value)) return cmp.Value.Trim();
            var sys = paramList.FirstOrDefault(p => p.CompanyId == null && p.GroupId == null && p.Code == code);
            if (sys != null && !string.IsNullOrWhiteSpace(sys.Value)) return sys.Value.Trim();
            return fallback;
        }

        var shiftHoursStr = ResolveParam(ParamCatalog.ShiftStandardHours, "08:00-17:00");
        var lunchStartStr = ResolveParam(ParamCatalog.LunchBreakStart, "12:00");
        var lunchMinutesStr = ResolveParam(ParamCatalog.LunchBreakMinutes, "60");
        if (!int.TryParse(lunchMinutesStr, out int lunchMinutes) || lunchMinutes < 0)
        {
            lunchMinutes = 60;
        }

        TimeUtil.TryParseRange(shiftHoursStr, out var shiftStartMin, out var shiftEndMin);
        if (shiftStartMin <= 0 || shiftEndMin <= shiftStartMin)
        {
            shiftStartMin = 480; // 08:00
            shiftEndMin = 1020;  // 17:00
        }

        TimeUtil.TryParseHm(lunchStartStr, out var lunchStartMin);
        if (lunchStartMin <= 0) lunchStartMin = 720;

        var shiftStartText = TimeUtil.FormatHm(shiftStartMin);
        var shiftEndText = TimeUtil.FormatHm(shiftEndMin);
        var lunchStartText = TimeUtil.FormatHm(lunchStartMin);

        var available = new List<WorkShiftOptionDto>
        {
            new("FULL", shiftStartMin >= 720 ? "Toàn ca hội sở" : "Cả ngày", shiftStartText, shiftEndText)
        };

        bool hasMorning = shiftStartMin < 720; // Hội sở mở cửa trước 12:00 mới có ca sáng
        if (hasMorning)
        {
            int morningEndMin = (lunchStartMin > shiftStartMin && lunchStartMin < shiftEndMin)
                ? lunchStartMin
                : Math.Min(720, ((shiftStartMin + shiftEndMin) / 2 / 30) * 30);

            if (morningEndMin > shiftStartMin)
            {
                available.Add(new WorkShiftOptionDto("MORNING", "Ca sáng", shiftStartText, TimeUtil.FormatHm(morningEndMin)));
            }

            int lunchEndMin = lunchStartMin + lunchMinutes;
            int afternoonStartMin = (lunchStartMin > shiftStartMin && lunchEndMin < shiftEndMin && lunchEndMin >= morningEndMin)
                ? lunchEndMin
                : morningEndMin;

            if (afternoonStartMin < shiftEndMin)
            {
                available.Add(new WorkShiftOptionDto("AFTERNOON", "Ca chiều", TimeUtil.FormatHm(afternoonStartMin), shiftEndText));
            }
        }
        else if (shiftEndMin - shiftStartMin >= 240)
        {
            int splitMin = (shiftStartMin < 1020 && shiftEndMin > 1080)
                ? 1020 // 17:00 khi hội sở làm chiều tối (VD: 13:00 - 20:00)
                : ((shiftStartMin + shiftEndMin) / 2 / 30) * 30;

            if (splitMin > shiftStartMin && splitMin < shiftEndMin)
            {
                var splitText = TimeUtil.FormatHm(splitMin);
                available.Add(new WorkShiftOptionDto("AFTERNOON", "Ca chiều", shiftStartText, splitText));
                available.Add(new WorkShiftOptionDto("EVENING", "Ca tối", splitText, shiftEndText));
            }
        }

        return new CompanyShiftConfigDto(shiftStartText, shiftEndText, lunchStartText, lunchMinutes, available);
    }

    public static (string ShiftCode, string StartTime, string EndTime, string? Error) ResolveAndValidateShiftSelection(
        CompanyShiftConfigDto config,
        string? shiftCode,
        string? startTime,
        string? endTime)
    {
        TimeUtil.TryParseHm(config.ShiftStart, out var companyStartMin);
        TimeUtil.TryParseHm(config.ShiftEnd, out var companyEndMin);

        var requestedCode = string.IsNullOrWhiteSpace(shiftCode)
            ? "FULL"
            : shiftCode.Trim().ToUpperInvariant();

        bool hasCustomStart = !string.IsNullOrWhiteSpace(startTime);
        bool hasCustomEnd = !string.IsNullOrWhiteSpace(endTime);

        if (hasCustomStart || hasCustomEnd)
        {
            if (!hasCustomStart || !hasCustomEnd ||
                !TimeUtil.TryParseHm(startTime, out var sMin) ||
                !TimeUtil.TryParseHm(endTime, out var eMin))
            {
                return ("", "", "", "Vui lòng nhập đầy đủ giờ vào làm và giờ tan ca hợp lệ (HH:mm).");
            }

            if (sMin >= eMin)
            {
                return ("", "", "", "Giờ vào làm phải nhỏ hơn giờ tan ca.");
            }

            if (eMin - sMin < 30)
            {
                return ("", "", "", "Thời lượng ca làm việc tối thiểu là 30 phút.");
            }

            var normStart = TimeUtil.FormatHm(sMin);
            var normEnd = TimeUtil.FormatHm(eMin);

            if (sMin < companyStartMin || eMin > companyEndMin)
            {
                return ("", "", "", $"Khung giờ ca đăng ký ({normStart} - {normEnd}) nằm ngoài giờ làm việc của hội sở ({config.ShiftStart} - {config.ShiftEnd}).");
            }

            var exactPreset = config.AvailableShifts.FirstOrDefault(s =>
                string.Equals(s.Code, requestedCode, StringComparison.OrdinalIgnoreCase) &&
                s.StartTime == normStart &&
                s.EndTime == normEnd);

            var finalCode = exactPreset != null ? exactPreset.Code : "CUSTOM";
            return (finalCode, normStart, normEnd, null);
        }

        var preset = config.AvailableShifts.FirstOrDefault(s =>
            string.Equals(s.Code, requestedCode, StringComparison.OrdinalIgnoreCase));

        if (preset == null)
        {
            return ("", "", "", $"Hội sở làm việc khung giờ {config.ShiftStart} - {config.ShiftEnd}, không hỗ trợ đăng ký ca '{requestedCode}'.");
        }

        return (preset.Code, preset.StartTime, preset.EndTime, null);
    }

    /// <summary>Lấy danh sách lịch làm việc đã đăng ký của cá nhân nhân viên đang đăng nhập.</summary>
    [HttpGet("my")]
    public async Task<IActionResult> GetMySchedules([FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct)
    {
        var emp = await _access.GetCurrentEmployeeAsync(ct);
        if (emp == null)
        {
            return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên tương ứng." });
        }

        var fromDate = (from ?? DateTime.Today.AddDays(-15)).Date;
        var toDate = (to ?? DateTime.Today.AddDays(45)).Date;

        var schedules = await _db.WorkSchedules
            .AsNoTracking()
            .Where(s => s.CompanyId == emp.CompanyId && s.EmployeeCode == emp.EmployeeCode && s.WorkDate >= fromDate && s.WorkDate <= toDate)
            .OrderBy(s => s.WorkDate)
            .ToListAsync(ct);

        var companyShift = await ResolveCompanyShiftConfigAsync(_db, emp.CompanyId, emp.GroupId, ct);

        var list = schedules.Select(s => new WorkScheduleDto(
            s.ScheduleId,
            s.CompanyId,
            s.EmployeeId ?? emp.Id,
            s.EmployeeCode,
            emp.FullName,
            emp.EmployeeType,
            s.WorkDate,
            s.ShiftCode,
            s.StartTime,
            s.EndTime,
            s.Note,
            s.Status,
            s.RegisteredAtUtc,
            s.RegisteredBy
        )).ToList();

        var calendarDays = await _db.CalendarDays
            .AsNoTracking()
            .Where(c => c.CompanyId == emp.CompanyId && c.Date >= fromDate && c.Date <= toDate)
            .OrderBy(c => c.Date)
            .Select(c => new
            {
                c.Id,
                c.Date,
                c.DayType,
                c.HalfSession,
                c.CompanyOffCode,
                c.Note
            })
            .ToListAsync(ct);

        return Ok(new
        {
            employee = new
            {
                emp.Id,
                emp.CompanyId,
                emp.EmployeeCode,
                emp.FullName,
                emp.EmployeeType
            },
            companyShift,
            schedules = list,
            companyCalendar = calendarDays
        });
    }

    /// <summary>Nhân sự đăng ký lịch làm việc (bắt buộc đăng ký trước ngày làm việc, không được đăng ký lùi ngày).</summary>
    [HttpPost("register")]
    public async Task<IActionResult> RegisterSchedules([FromBody] RegisterScheduleRequest request, CancellationToken ct)
    {
        if (request.Dates == null || request.Dates.Count == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn ít nhất một ngày làm việc để đăng ký." });
        }

        var username = _access.Username;
        var emp = await _access.GetCurrentEmployeeAsync(null, tracking: true, ct);
        if (emp == null)
        {
            return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên tương ứng." });
        }

        // Quy tắc: Chỉ mở cho nhân sự Part-time hoặc Remote
        var empType = (emp.EmployeeType ?? "STANDARD").Trim().ToUpperInvariant();
        if (empType != "PARTTIME" && empType != "PARTTIME_HOURLY" && empType != "REMOTE")
        {
            return BadRequest(new
            {
                message = "Chức năng đăng ký lịch làm việc chỉ áp dụng cho nhân sự Part-time hoặc Remote. Nhân viên Chuẩn (Full-time) làm việc theo ca quy định của công ty."
            });
        }

        // Quy tắc bắt buộc: Phải đăng ký trước, không được nghỉ trước rồi đăng ký lùi ngày
        var today = DateTime.Today;
        foreach (var d in request.Dates)
        {
            if (d.Date < today)
            {
                return BadRequest(new
                {
                    message = $"Ngày {d:dd/MM/yyyy} đã qua. Quy tắc: Nhân sự phải đăng ký lịch làm việc trước ngày làm việc, không được nghỉ trước rồi đăng ký lùi ngày."
                });
            }
        }

        var companyShift = await ResolveCompanyShiftConfigAsync(_db, emp.CompanyId, emp.GroupId, ct);
        var (resolvedShiftCode, resolvedStartTime, resolvedEndTime, shiftErr) = ResolveAndValidateShiftSelection(
            companyShift, request.ShiftCode, request.StartTime, request.EndTime);
        if (shiftErr != null)
        {
            return BadRequest(new { message = shiftErr });
        }

        int registeredCount = 0;
        foreach (var rawDate in request.Dates)
        {
            var date = rawDate.Date;
            var existing = await _db.WorkSchedules
                .FirstOrDefaultAsync(s => s.CompanyId == emp.CompanyId && s.EmployeeCode == emp.EmployeeCode && s.WorkDate == date, ct);

            if (existing != null)
            {
                existing.ShiftCode = resolvedShiftCode;
                existing.StartTime = resolvedStartTime;
                existing.EndTime = resolvedEndTime;
                existing.Note = Text.Clean(request.Note, 250);
                existing.Status = "REGISTERED";
                existing.RegisteredAtUtc = DateTime.UtcNow;
                existing.RegisteredBy = username;
            }
            else
            {
                _db.WorkSchedules.Add(new WorkSchedule
                {
                    CompanyId = emp.CompanyId,
                    EmployeeId = emp.Id,
                    EmployeeCode = emp.EmployeeCode,
                    WorkDate = date,
                    ShiftCode = resolvedShiftCode,
                    StartTime = resolvedStartTime,
                    EndTime = resolvedEndTime,
                    Note = Text.Clean(request.Note, 250),
                    Status = "REGISTERED",
                    RegisteredAtUtc = DateTime.UtcNow,
                    RegisteredBy = username
                });
            }
            registeredCount++;
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("WorkSchedule", emp.Id, "Register",
            $"Nhân viên {emp.EmployeeCode} đăng ký {registeredCount} ngày làm việc",
            companyId: emp.CompanyId);

        await _notifications.NotifyManagersAsync(
            emp.CompanyId,
            null,
            "📅 Nhân sự vừa đăng ký lịch làm việc",
            $"{emp.FullName} ({emp.EmployeeCode}) đã đăng ký {registeredCount} ngày làm việc ({resolvedStartTime} - {resolvedEndTime}).",
            "SCHEDULE",
            emp.Id,
            excludeUserId: _access.User.UserId(),
            saveChanges: true,
            ct: ct);

        return Ok(new { message = $"Đã đăng ký thành công {registeredCount} ngày làm việc." });
    }

    /// <summary>Hủy đăng ký lịch làm việc.</summary>
    [HttpDelete("{id}")]
    public async Task<IActionResult> CancelSchedule(int id, CancellationToken ct)
    {
        var schedule = await _db.WorkSchedules.FirstOrDefaultAsync(s => s.ScheduleId == id, ct);
        if (schedule == null) return NotFound(new { message = "Không tìm thấy lịch làm việc." });

        bool isHrOrAdmin = _access.IsAdmin || _access.User.IsHR();

        // Nếu là nhân viên thường: chỉ được hủy lịch của chính mình đúng hội sở và từ hôm nay trở đi
        if (!isHrOrAdmin)
        {
            var emp = await _access.GetCurrentEmployeeAsync(ct);
            if (emp == null ||
                emp.CompanyId != schedule.CompanyId ||
                !string.Equals(emp.EmployeeCode, schedule.EmployeeCode, StringComparison.OrdinalIgnoreCase))
            {
                return Forbid();
            }
            if (schedule.WorkDate.Date < DateTime.Today)
            {
                return BadRequest(new { message = "Không thể hủy lịch làm việc của ngày đã qua." });
            }
        }
        else
        {
            await _access.EnsureCompanyAsync(schedule.CompanyId, ct);
        }

        _db.WorkSchedules.Remove(schedule);
        await _db.SaveChangesAsync(ct);

        _audit.Log("WorkSchedule", schedule.ScheduleId, "Delete",
            $"Hủy lịch làm việc ngày {schedule.WorkDate:dd/MM/yyyy} của {schedule.EmployeeCode}",
            companyId: schedule.CompanyId);

        return Ok(new { message = $"Đã hủy lịch làm việc ngày {schedule.WorkDate:dd/MM/yyyy}." });
    }

    /// <summary>HR/Admin/Director xem danh sách nhân sự Part-time và Remote thuộc hội sở để lọc lịch.</summary>
    [HttpGet("company/{companyId}/eligible-employees")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Director},{Roles.HR},Operator,ADMIN,DIRECTOR,HR,OPERATOR")]
    public async Task<IActionResult> GetEligibleEmployees(int companyId, CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == companyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var list = await _db.Employees.AsNoTracking()
            .Where(e => e.CompanyId == companyId &&
                        e.EmploymentStatus != "RESIGNED" &&
                        (e.EndDate == null || e.EndDate >= DateTime.Today) &&
                        (e.EmployeeType == "PARTTIME" || e.EmployeeType == "PARTTIME_HOURLY" || e.EmployeeType == "REMOTE"))
            .OrderBy(e => e.FullName)
            .Select(e => new
            {
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.EmployeeType,
                e.DepartmentId,
                e.PositionTitle
            })
            .ToListAsync(ct);

        return Ok(list.Select(e => new
        {
            e.Id,
            e.EmployeeCode,
            e.FullName,
            e.EmployeeType,
            e.DepartmentId,
            departmentName = e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value) : null,
            e.PositionTitle
        }));
    }

    /// <summary>HR/Admin/Director xem danh sách lịch làm việc của nhân viên Part-time / Remote theo hội sở.</summary>
    [HttpGet("company/{companyId}")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.Director},{Roles.HR},Operator,ADMIN,DIRECTOR,HR,OPERATOR")]
    public async Task<IActionResult> GetCompanySchedules(
        int companyId,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] string? employeeCode,
        [FromQuery] string? employeeType,
        CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);

        var fromDate = (from ?? DateTime.Today.AddDays(-15)).Date;
        var toDate = (to ?? DateTime.Today.AddDays(45)).Date;

        var q = _db.WorkSchedules
            .AsNoTracking()
            .Where(s => s.CompanyId == companyId && s.WorkDate >= fromDate && s.WorkDate <= toDate);

        if (!string.IsNullOrWhiteSpace(employeeCode))
        {
            var code = employeeCode.Trim();
            q = q.Where(s => s.EmployeeCode == code);
        }

        var schedules = await q.OrderBy(s => s.WorkDate).ThenBy(s => s.EmployeeCode).ToListAsync(ct);

        var empCodes = schedules.Select(s => s.EmployeeCode).Distinct().ToList();
        var empMap = await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId && empCodes.Contains(e.EmployeeCode))
            .ToDictionaryAsync(e => e.EmployeeCode, e => e, StringComparer.OrdinalIgnoreCase, ct);

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == companyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var normalizedType = (employeeType ?? "").Trim().ToUpperInvariant();

        var list = schedules.Select(s =>
        {
            empMap.TryGetValue(s.EmployeeCode, out var emp);
            var empType = emp?.EmployeeType ?? "STANDARD";
            return new WorkScheduleDto(
                s.ScheduleId,
                s.CompanyId,
                s.EmployeeId ?? emp?.Id,
                s.EmployeeCode,
                emp?.FullName ?? s.EmployeeCode,
                empType,
                s.WorkDate,
                s.ShiftCode,
                s.StartTime,
                s.EndTime,
                s.Note,
                s.Status,
                s.RegisteredAtUtc,
                s.RegisteredBy,
                emp?.DepartmentId != null ? deptMap.GetValueOrDefault(emp.DepartmentId.Value) : null,
                emp?.PositionTitle
            );
        })
        .Where(item => string.IsNullOrEmpty(normalizedType) || normalizedType == "ALL" ||
            (normalizedType == "PARTTIME_ALL"
                ? item.EmployeeType is "PARTTIME" or "PARTTIME_HOURLY"
                : string.Equals(item.EmployeeType, normalizedType, StringComparison.OrdinalIgnoreCase)))
        .ToList();

        return Ok(list);
    }

    /// <summary>HR đăng ký/điều chỉnh lịch làm việc theo lô cho nhân viên.</summary>
    [HttpPost("company/{companyId}/batch")]
    [Authorize(Roles = $"{Roles.Admin},{Roles.HR},Operator,ADMIN,HR,OPERATOR")]
    public async Task<IActionResult> HrBatchRegister(
        int companyId,
        [FromBody] HrBatchScheduleRequest request,
        CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);
        if (string.IsNullOrWhiteSpace(request.EmployeeCode))
        {
            return BadRequest(new { message = "Vui lòng chọn nhân viên." });
        }
        if (request.Dates == null || request.Dates.Count == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn ít nhất một ngày làm việc." });
        }

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.CompanyId == companyId && e.EmployeeCode == request.EmployeeCode.Trim(), ct);
        if (emp == null)
        {
            return NotFound(new { message = "Không tìm thấy nhân viên." });
        }

        var companyShift = await ResolveCompanyShiftConfigAsync(_db, companyId, emp.GroupId, ct);
        var (resolvedShiftCode, resolvedStartTime, resolvedEndTime, shiftErr) = ResolveAndValidateShiftSelection(
            companyShift, request.ShiftCode, request.StartTime, request.EndTime);
        if (shiftErr != null)
        {
            return BadRequest(new { message = shiftErr });
        }

        int registeredCount = 0;
        foreach (var rawDate in request.Dates)
        {
            var date = rawDate.Date;
            var existing = await _db.WorkSchedules
                .FirstOrDefaultAsync(s => s.CompanyId == companyId && s.EmployeeCode == emp.EmployeeCode && s.WorkDate == date, ct);

            if (existing != null)
            {
                existing.ShiftCode = resolvedShiftCode;
                existing.StartTime = resolvedStartTime;
                existing.EndTime = resolvedEndTime;
                existing.Note = Text.Clean(request.Note, 250);
                existing.Status = "REGISTERED";
                existing.RegisteredAtUtc = DateTime.UtcNow;
                existing.RegisteredBy = $"HR ({_access.Username})";
            }
            else
            {
                _db.WorkSchedules.Add(new WorkSchedule
                {
                    CompanyId = companyId,
                    EmployeeId = emp.Id,
                    EmployeeCode = emp.EmployeeCode,
                    WorkDate = date,
                    ShiftCode = resolvedShiftCode,
                    StartTime = resolvedStartTime,
                    EndTime = resolvedEndTime,
                    Note = Text.Clean(request.Note, 250),
                    Status = "REGISTERED",
                    RegisteredAtUtc = DateTime.UtcNow,
                    RegisteredBy = $"HR ({_access.Username})"
                });
            }
            registeredCount++;
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("WorkSchedule", emp.Id, "HrBatchRegister",
            $"HR đăng ký {registeredCount} ngày làm việc cho nhân viên {emp.EmployeeCode}",
            companyId: companyId);

        await _notifications.NotifyEmployeeAsync(
            companyId,
            emp.EmployeeCode,
            null,
            "📅 Lịch làm việc của bạn đã được cập nhật",
            $"HCNS đã cập nhật {registeredCount} ngày làm việc ({resolvedStartTime} - {resolvedEndTime}) cho bạn.",
            "SCHEDULE",
            emp.Id,
            saveChanges: true,
            ct: ct);

        return Ok(new { message = $"Đã cập nhật {registeredCount} ngày làm việc cho nhân viên {emp.FullName} ({emp.EmployeeCode})." });
    }
}
