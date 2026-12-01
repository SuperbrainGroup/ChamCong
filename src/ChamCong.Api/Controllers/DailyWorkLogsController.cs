using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/daily-work")]
[Route("api/hrm/daily-work")]
[Authorize]
public class DailyWorkLogsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public DailyWorkLogsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    public class SaveDailyWorkDto
    {
        public DateTime? WorkDate { get; set; }
        public string KeyTasks { get; set; } = "";
        public int ProgressPercent { get; set; }
        public string? Status { get; set; } // IN_PROGRESS, COMPLETED, BLOCKED
        public string? Notes { get; set; }
    }

    /// <summary>
    /// Lấy đầu việc trong ngày của nhân sự hiện tại (ESS).
    /// </summary>
    [HttpGet("today")]
    public async Task<IActionResult> GetToday(CancellationToken ct)
    {
        var empCode = _access.User.GetEmployeeCode();
        if (string.IsNullOrWhiteSpace(empCode))
        {
            var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == _access.User.UserId(), ct);
            empCode = user?.EmployeeCode;
        }

        if (string.IsNullOrWhiteSpace(empCode)) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.EmployeeCode == empCode, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên." });

        var today = DateTime.Today;
        var log = await _db.DailyWorkLogs.AsNoTracking().FirstOrDefaultAsync(l => l.EmployeeId == emp.Id && l.WorkDate == today, ct);

        return Ok(new
        {
            employeeId = emp.Id,
            workDate = today,
            log = log ?? new DailyWorkLog { EmployeeId = emp.Id, WorkDate = today, ProgressPercent = 0, Status = "IN_PROGRESS" }
        });
    }

    /// <summary>
    /// Lưu / Cập nhật đầu việc trọng tâm (sáng khi check-in) hoặc tiến độ hoàn thành (chiều khi check-out).
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Save([FromBody] SaveDailyWorkDto dto, CancellationToken ct)
    {
        var empCode = _access.User.GetEmployeeCode();
        if (string.IsNullOrWhiteSpace(empCode))
        {
            var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == _access.User.UserId(), ct);
            empCode = user?.EmployeeCode;
        }

        if (string.IsNullOrWhiteSpace(empCode)) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.EmployeeCode == empCode, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên." });

        var date = (dto.WorkDate ?? DateTime.Today).Date;
        var log = await _db.DailyWorkLogs.FirstOrDefaultAsync(l => l.EmployeeId == emp.Id && l.WorkDate == date, ct);

        bool isNew = log == null;
        if (log == null)
        {
            log = new DailyWorkLog
            {
                EmployeeId = emp.Id,
                WorkDate = date,
                CreatedAt = DateTime.UtcNow
            };
            _db.DailyWorkLogs.Add(log);
        }

        if (!string.IsNullOrWhiteSpace(dto.KeyTasks))
        {
            log.KeyTasks = Text.Clean(dto.KeyTasks, 1000) ?? "";
        }

        if (dto.ProgressPercent >= 0)
        {
            log.ProgressPercent = Math.Clamp(dto.ProgressPercent, 0, 100);
        }

        if (!string.IsNullOrWhiteSpace(dto.Status))
        {
            log.Status = dto.Status.Trim().ToUpperInvariant();
        }
        else if (log.ProgressPercent >= 100)
        {
            log.Status = "COMPLETED";
        }

        if (dto.Notes != null)
        {
            log.Notes = Text.Clean(dto.Notes, 1000);
        }

        log.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã lưu đầu việc trong ngày thành công.", log });
    }

    /// <summary>
    /// Báo cáo tiến độ công việc hàng ngày của cơ sở dành cho Quản lý / Giám đốc.
    /// </summary>
    [HttpGet("branch-summary")]
    public async Task<IActionResult> GetBranchSummary([FromQuery] int? companyId, [FromQuery] string? date, CancellationToken ct = default)
    {
        _access.EnsureStaffOrAbove();

        var workDate = DateTime.Today;
        if (!string.IsNullOrWhiteSpace(date) && DateTime.TryParseExact(date, "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var parsedDate))
        {
            workDate = parsedDate;
        }

        var empQ = _db.Employees.AsNoTracking().Where(e => (e.EndDate == null || e.EndDate >= workDate) && e.EmploymentStatus != "RESIGNED");
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            empQ = empQ.Where(e => e.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) empQ = empQ.Where(e => allowed.Contains(e.CompanyId));
        }

        var employees = await empQ.ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empCodes = employees.Select(e => e.EmployeeCode).ToList();

        var logs = await _db.DailyWorkLogs.AsNoTracking()
            .Where(l => empIds.Contains(l.EmployeeId) && l.WorkDate == workDate)
            .ToDictionaryAsync(l => l.EmployeeId, ct);

        // Lấy thông tin điểm danh trong ngày
        var punches = await _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => empCodes.Contains(p.EmployeeCode) && p.WorkDate == workDate)
            .ToDictionaryAsync(p => p.EmployeeCode, StringComparer.OrdinalIgnoreCase, ct);

        var list = employees.Select(e =>
        {
            logs.TryGetValue(e.Id, out var log);
            punches.TryGetValue(e.EmployeeCode, out var punch);

            return new
            {
                e.Id,
                e.CompanyId,
                e.EmployeeCode,
                e.FullName,
                PositionTitle = e.PositionTitle,
                HasPunchedIn = punch != null && punch.InTime.HasValue,
                FirstInTime = punch?.InTime?.ToString(@"hh\:mm"),
                LastOutTime = punch?.OutTime?.ToString(@"hh\:mm"),
                HasSubmittedTasks = log != null && !string.IsNullOrWhiteSpace(log.KeyTasks),
                KeyTasks = log?.KeyTasks,
                ProgressPercent = log?.ProgressPercent ?? 0,
                Status = log?.Status ?? "NOT_SUBMITTED",
                Notes = log?.Notes,
                UpdatedAt = log?.UpdatedAt
            };
        }).OrderByDescending(x => x.HasPunchedIn).ThenBy(x => x.FullName).ToList();

        return Ok(new
        {
            workDate = workDate.ToString("yyyy-MM-dd"),
            totalEmployees = employees.Count,
            punchedCount = list.Count(x => x.HasPunchedIn),
            submittedTasksCount = list.Count(x => x.HasSubmittedTasks),
            avgProgress = list.Where(x => x.HasSubmittedTasks).Select(x => x.ProgressPercent).DefaultIfEmpty(0).Average(),
            items = list
        });
    }
}