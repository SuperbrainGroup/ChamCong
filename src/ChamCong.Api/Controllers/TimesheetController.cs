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
public class TimesheetController : ControllerBase
{
    private readonly ITimesheetPublicationService _publicationService;
    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly ILeaveService _leaveService;
    private readonly AccessService? _access;

    public TimesheetController(ITimesheetPublicationService publicationService, AppDbContext db, AuditService audit, ILeaveService leaveService)
        : this(publicationService, db, audit, leaveService, null)
    {
    }

    [Microsoft.Extensions.DependencyInjection.ActivatorUtilitiesConstructor]
    public TimesheetController(ITimesheetPublicationService publicationService, AppDbContext db, AuditService audit, ILeaveService leaveService, AccessService? access)
    {
        _publicationService = publicationService;
        _db = db;
        _audit = audit;
        _leaveService = leaveService;
        _access = access;
    }

    private async Task<(User? User, Employee? Employee)> ResolveCurrentUserAndEmployeeAsync(int? companyId, CancellationToken ct)
    {
        var uid = User.UserId();
        var user = await _db.Users.AsNoTracking()
            .Include(u => u.Companies)
            .FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null || string.IsNullOrWhiteSpace(user.EmployeeCode))
        {
            return (user, null);
        }

        var assignedCompanyIds = user.Companies
            .OrderBy(c => c.CompanyId)
            .Select(c => c.CompanyId)
            .ToList();

        if (_access != null)
        {
            var emp = await _access.ResolveEmployeeForUserAsync(
                user.Id,
                user.EmployeeCode,
                assignedCompanyIds,
                companyId,
                tracking: false,
                ct: ct);
            return (user, emp);
        }

        var empQuery = _db.Employees.AsNoTracking().Where(e => e.EmployeeCode == user.EmployeeCode);
        if (assignedCompanyIds.Count > 0)
        {
            empQuery = empQuery.Where(e => assignedCompanyIds.Contains(e.CompanyId));
        }

        var candidates = await empQuery.OrderBy(e => e.Id).ToListAsync(ct);
        Employee? resolved = null;
        if (companyId.HasValue && (assignedCompanyIds.Count == 0 || assignedCompanyIds.Contains(companyId.Value)))
        {
            resolved = candidates.FirstOrDefault(e => e.CompanyId == companyId.Value && e.EmploymentStatus != "RESIGNED")
                    ?? candidates.FirstOrDefault(e => e.CompanyId == companyId.Value);
        }
        if (resolved == null && assignedCompanyIds.Count > 0)
        {
            foreach (var cid in assignedCompanyIds)
            {
                resolved = candidates.FirstOrDefault(e => e.CompanyId == cid && e.EmploymentStatus != "RESIGNED")
                        ?? candidates.FirstOrDefault(e => e.CompanyId == cid);
                if (resolved != null) break;
            }
        }
        resolved ??= candidates.FirstOrDefault(e => e.EmploymentStatus != "RESIGNED") ?? candidates.FirstOrDefault();
        return (user, resolved);
    }

    public record DisputeDto(int PublicationId, string? WorkDate, string Content);

    /// <summary>Lấy danh sách các kỳ công của nhân viên để lựa chọn trên giao diện.</summary>
    [HttpGet("periods")]
    public async Task<IActionResult> GetMyPeriods(CancellationToken ct = default, [FromQuery] int? companyId = null)
    {
        var (user, emp) = await ResolveCurrentUserAndEmployeeAsync(companyId, ct);
        if (user == null || string.IsNullOrWhiteSpace(user.EmployeeCode))
        {
            return BadRequest(new { code = "NO_EMPLOYEE", message = "Tài khoản chưa liên kết nhân viên." });
        }

        if (emp == null)
        {
            return BadRequest(new { code = "NO_EMPLOYEE", message = "Không tìm thấy thông tin nhân viên." });
        }

        var periods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == emp.CompanyId)
            .OrderByDescending(p => p.Year)
            .ThenByDescending(p => p.Month)
            .Select(p => new
            {
                id = p.Id,
                month = p.Month,
                year = p.Year,
                name = $"Tháng {p.Month:00}/{p.Year}" + (p.Status == PeriodStatus.Closed ? " (Đã chốt)" : p.Status == PeriodStatus.Calculated ? " (Đã tính)" : " (Bản nháp)"),
                status = p.Status.ToString(),
                isClosed = p.Status == PeriodStatus.Closed
            })
            .ToListAsync(ct);

        return Ok(periods);
    }

    /// <summary>Nhân viên xem bảng chấm công cá nhân chi tiết theo kỳ (ngày phép, ngày trễ, phép năm còn lại).</summary>
    [HttpGet("mine")]
    public async Task<IActionResult> GetMyTimesheet([FromQuery] int periodId, CancellationToken ct = default, [FromQuery] int? companyId = null)
    {
        var (user, emp) = await ResolveCurrentUserAndEmployeeAsync(companyId, ct);
        if (user == null || string.IsNullOrWhiteSpace(user.EmployeeCode))
        {
            return BadRequest(new { code = "NO_EMPLOYEE", message = "Tài khoản chưa liên kết nhân viên." });
        }

        if (emp == null)
        {
            return BadRequest(new { code = "NO_EMPLOYEE", message = "Không tìm thấy hồ sơ nhân viên tương ứng." });
        }

        // 1. Tải danh sách các kỳ công ĐÃ ĐƯỢC CHỐT (Cổng ESS cá nhân chỉ hiển thị các kỳ công đã chốt chính thức)
        var allPeriods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == emp.CompanyId && p.Status == PeriodStatus.Closed)
            .OrderByDescending(p => p.Year)
            .ThenByDescending(p => p.Month)
            .ToListAsync(ct);

        if (!allPeriods.Any())
        {
            return Ok(new
            {
                isPublished = false,
                isClosed = false,
                message = "Hiện chưa có kỳ công nào được chốt chính thức. Bảng chấm công cá nhân sẽ tự động hiển thị sau khi HCNS hoàn tất chốt kỳ công.",
                availablePeriods = new List<object>(),
                days = new List<object>()
            });
        }

        var availablePeriods = allPeriods.Select(p => new
        {
            id = p.Id,
            month = p.Month,
            year = p.Year,
            name = $"Tháng {p.Month:00}/{p.Year} (Đã chốt)",
            status = p.Status.ToString(),
            isClosed = true
        }).ToList();

        // 2. Xác định kỳ công mục tiêu
        Period? targetPeriod = null;
        if (periodId > 0)
        {
            targetPeriod = allPeriods.FirstOrDefault(p => p.Id == periodId);
            if (targetPeriod == null)
            {
                // Kiểm tra xem periodId có phải là publicationId không
                var pubPeriodId = await _db.TimesheetPublications
                    .Where(p => p.PublicationId == periodId)
                    .Select(p => p.PeriodId)
                    .FirstOrDefaultAsync(ct);
                if (pubPeriodId > 0)
                {
                    targetPeriod = allPeriods.FirstOrDefault(p => p.Id == pubPeriodId);
                }
            }
        }

        // Nếu chưa chọn hoặc không tìm thấy, ưu tiên kỳ Đã chốt mới nhất, sau đó đến Đã tính, sau cùng là kỳ đầu tiên
        targetPeriod ??= allPeriods.FirstOrDefault(p => p.Status == PeriodStatus.Closed)
                       ?? allPeriods.FirstOrDefault(p => p.Status == PeriodStatus.Calculated)
                       ?? allPeriods.First();

        // 3. Kiểm tra bản công bố chính thức (nếu có)
        var pub = await _db.TimesheetPublications
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.PeriodId == targetPeriod.Id && p.IsCurrent && p.RetractedAtUtc == null, ct);

        // 4-7. Đồng bộ sổ cái phép năm và hợp nhất kết quả chấm công, đơn phép được duyệt
        int targetYear = targetPeriod.Year;
        await _leaveService.SyncCompanyLeaveLedgerForYearAsync(emp.CompanyId, (short)targetYear, ct);
        var balance = await _leaveService.GetEmployeeLeaveBalanceAsync(emp.Id, targetYear, targetPeriod.Month, ct);
        var computed = await HrTimesheetController.BuildTimesheetDaysAndSummaryAsync(_db, emp, targetPeriod, disputes: null, ct);

        bool isClosedOrPublished = targetPeriod.Status == PeriodStatus.Closed || pub != null;

        string? departmentName = null;
        if (emp.DepartmentId.HasValue)
        {
            var dept = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == emp.DepartmentId.Value, ct);
            departmentName = dept?.Name;
        }

        return Ok(new
        {
            isPublished = isClosedOrPublished,
            isClosed = targetPeriod.Status == PeriodStatus.Closed,
            publicationId = pub?.PublicationId,
            versionNo = pub?.VersionNo ?? 1,
            publishedAt = pub?.PublishedAtUtc ?? targetPeriod.ClosedAt,
            period = new
            {
                id = targetPeriod.Id,
                month = targetPeriod.Month,
                year = targetPeriod.Year,
                fromDate = targetPeriod.FromDate.ToString("dd/MM/yyyy"),
                toDate = targetPeriod.ToDate.ToString("dd/MM/yyyy"),
                standardDays = targetPeriod.StandardDays,
                status = targetPeriod.Status.ToString(),
                closedAt = targetPeriod.ClosedAt?.ToString("dd/MM/yyyy HH:mm"),
                closedBy = targetPeriod.ClosedBy
            },
            availablePeriods,
            employee = new
            {
                emp.Id,
                emp.EmployeeCode,
                emp.FullName,
                employeeType = emp.EmployeeType ?? "STANDARD",
                departmentName,
                startDate = emp.StartDate.ToString("dd/MM/yyyy")
            },
            leaveBalance = HrTimesheetController.BuildLeaveBalancePayload(balance, targetPeriod, computed),
            summary = new
            {
                workDays = computed.WorkDays,
                holidayDays = computed.HolidayDays,
                annualLeaveDays = computed.AnnualLeaveDays,
                paidLeaveDays = computed.PaidLeaveDays,
                unpaidLeaveDays = computed.UnpaidLeaveDays,
                totalLeaveDays = computed.TotalLeaveDays,
                paidDays = computed.TotalPaidDays,
                totalWorkedMinutes = computed.TotalWorkedMinutes,
                totalWorkedHours = computed.TotalWorkedHours,
                lateArrivalCount = computed.LateArrivalCount,
                earlyDepartureCount = computed.EarlyDepartureCount,
                lateEarlyDaysCount = computed.LateEarlyDaysCount,
                totalLateEarlyOccurrences = computed.TotalLateEarlyOccurrences,
                totalLateMinutes = computed.TotalLateMinutes,
                totalEarlyMinutes = computed.TotalEarlyMinutes
            },
            days = computed.Days
        });
    }

    /// <summary>Nhân viên gửi khiếu nại bảng công (trong vòng DISPUTE_WINDOW_DAYS ngày).</summary>
    [HttpPost("disputes")]
    public async Task<IActionResult> SubmitDispute([FromBody] DisputeDto dto, CancellationToken ct)
    {
        var (user, emp) = await ResolveCurrentUserAndEmployeeAsync(null, ct);
        if (user == null) return Unauthorized();
        if (string.IsNullOrWhiteSpace(user.EmployeeCode) || emp == null)
            return BadRequest(new { message = "Tài khoản chưa liên kết hồ sơ nhân viên hợp lệ." });

        var pubPeriodCompanyId = await _db.TimesheetPublications
            .AsNoTracking()
            .Where(p => p.PublicationId == dto.PublicationId)
            .Join(_db.Periods.AsNoTracking(), pub => pub.PeriodId, per => per.Id, (pub, per) => (int?)per.CompanyId)
            .FirstOrDefaultAsync(ct);
        if (pubPeriodCompanyId.HasValue && pubPeriodCompanyId.Value != emp.CompanyId)
        {
            return Forbid();
        }

        DateTime? workDate = DateTime.TryParse(dto.WorkDate, out var wd) ? wd.Date : null;
        var dispute = await _publicationService.SubmitDisputeAsync(dto.PublicationId, emp.EmployeeCode, workDate, dto.Content, ct);

        _audit.Log("Dispute", dispute.DisputeId, "SubmitDispute", dto.Content, companyId: emp.CompanyId);
        return Ok(new { dispute.DisputeId, message = "Đã gửi khiếu nại thành công. HCNS sẽ phản hồi sớm." });
    }
}

[ApiController]
[Authorize]
[Route("api/v1/hr/timesheet")]
[Route("api/hr/timesheet")]
public class HrTimesheetController : ControllerBase
{
    private readonly ITimesheetPublicationService _publicationService;
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly ILeaveService _leaveService;

    public HrTimesheetController(
        ITimesheetPublicationService publicationService,
        AppDbContext db,
        AccessService access,
        AuditService audit,
        ILeaveService leaveService)
    {
        _publicationService = publicationService;
        _db = db;
        _access = access;
        _audit = audit;
        _leaveService = leaveService;
    }

    public record PublishDto(int PeriodId, string BranchCode, string? Note);
    public record RetractDto(int PublicationId, string? Note);
    public record ResolveDisputeDto(string Action, string Response); // Action = ACCEPT | REJECT

    /// <summary>HCNS công bố bảng công có phiên bản, tạo snapshot bất biến.</summary>
    [HttpPost("publish")]
    public async Task<IActionResult> Publish([FromBody] PublishDto dto, CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS." });
        await _access.EnsureBranchAsync(dto.BranchCode, ct);

        var pub = await _publicationService.PublishTimesheetAsync(dto.PeriodId, dto.BranchCode, dto.Note, User.UserId(), ct);
        _audit.Log("TimesheetPublication", pub.PublicationId, "PublishTimesheet", $"Công bố kỳ {dto.PeriodId} hội sở {dto.BranchCode} v{pub.VersionNo}");

        return Ok(new
        {
            pub.PublicationId,
            pub.VersionNo,
            pub.PublishedAtUtc,
            message = $"Đã công bố bảng chấm công thành công (Phiên bản {pub.VersionNo})."
        });
    }

    /// <summary>HCNS thu hồi công bố khi phát hiện sai sót.</summary>
    [HttpPost("retract")]
    public async Task<IActionResult> Retract([FromBody] RetractDto dto, CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS." });

        var pub = await _db.TimesheetPublications.AsNoTracking().FirstOrDefaultAsync(p => p.PublicationId == dto.PublicationId, ct);
        if (pub == null) return NotFound(new { message = "Không tìm thấy bản công bố." });
        await _access.EnsureBranchAsync(pub.BranchCode, ct);

        await _publicationService.RetractTimesheetAsync(dto.PublicationId, dto.Note, User.UserId(), ct);
        _audit.Log("TimesheetPublication", dto.PublicationId, "RetractTimesheet", dto.Note);

        return Ok(new { message = "Đã thu hồi bản công bố bảng công thành công." });
    }

    /// <summary>HCNS xem danh sách khiếu nại bảng công.</summary>
    [HttpGet("disputes")]
    public async Task<IActionResult> GetDisputes([FromQuery] int? publicationId, [FromQuery] string? status, CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS." });

        var allowedBranches = await _access.AllowedBranchCodesAsync(ct);
        var q = _db.TimesheetDisputes.AsNoTracking();

        if (allowedBranches != null)
        {
            q = from d in q
                join p in _db.TimesheetPublications.AsNoTracking() on d.PublicationId equals p.PublicationId
                where allowedBranches.Contains(p.BranchCode)
                select d;
        }

        if (publicationId.HasValue) q = q.Where(d => d.PublicationId == publicationId.Value);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(d => d.Status == status);

        var list = await q.OrderByDescending(d => d.CreatedAtUtc).Take(100).ToListAsync(ct);
        return Ok(list);
    }

    /// <summary>HCNS giải quyết khiếu nại (Chấp nhận / Từ chối kèm phản hồi).</summary>
    [HttpPost("disputes/{id}/resolve")]
    public async Task<IActionResult> ResolveDispute(int id, [FromBody] ResolveDisputeDto dto, CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS." });

        var targetDispute = await (from d in _db.TimesheetDisputes.AsNoTracking()
                                   join p in _db.TimesheetPublications.AsNoTracking() on d.PublicationId equals p.PublicationId
                                   where d.DisputeId == id
                                   select new { d, p.BranchCode }).FirstOrDefaultAsync(ct);
        if (targetDispute == null) return NotFound(new { message = "Không tìm thấy khiếu nại." });
        await _access.EnsureBranchAsync(targetDispute.BranchCode, ct);

        bool accept = dto.Action?.Equals("ACCEPT", StringComparison.OrdinalIgnoreCase) == true;
        var dispute = await _publicationService.ResolveDisputeAsync(id, accept, dto.Response, User.UserId(), ct);

        _audit.Log("Dispute", dispute.DisputeId, accept ? "AcceptDispute" : "RejectDispute", dto.Response);
        return Ok(new { message = "Đã xử lý khiếu nại thành công." });
    }

    /// <summary>
    /// HCNS / Quản lý xem bảng chấm công chi tiết của từng nhân viên theo kỳ công.
    /// Bao gồm danh sách nhân viên để chọn/chuyển nhanh, thông tin thâm niên, quỹ phép năm,
    /// thẻ tổng hợp chuyên cần, và bảng lịch công chi tiết từng ngày.
    /// </summary>
    [HttpGet("employee")]
    public async Task<IActionResult> GetEmployeeTimesheet(
        [FromQuery] int? employeeId,
        [FromQuery] string? employeeCode,
        [FromQuery] int? periodId,
        [FromQuery] int? companyId,
        CancellationToken ct)
    {
        if (!User.IsHR()) return StatusCode(403, new { message = "Bạn không có quyền HCNS/Quản lý để xem bảng công nhân viên." });

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
        }

        // 1. Lọc danh sách nhân viên hội sở
        var empQuery = _db.Employees.AsNoTracking();
        if (companyId.HasValue)
        {
            empQuery = empQuery.Where(e => e.CompanyId == companyId.Value);
        }
        else if (allowedCompanies != null)
        {
            empQuery = empQuery.Where(e => allowedCompanies.Contains(e.CompanyId));
        }

        var rawEmps = await empQuery
            .OrderBy(e => e.SortOrder)
            .ThenBy(e => e.EmployeeCode)
            .Select(e => new
            {
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.EmployeeType,
                e.DepartmentId,
                e.CompanyId,
                e.StartDate,
                e.EndDate
            })
            .ToListAsync(ct);

        if (rawEmps.Count == 0)
        {
            return Ok(new
            {
                message = "Hội sở chưa có nhân viên nào.",
                employeesList = new List<object>(),
                availablePeriods = new List<object>(),
                days = new List<object>()
            });
        }

        // Tải tên phòng ban
        var deptIds = rawEmps.Where(e => e.DepartmentId.HasValue).Select(e => e.DepartmentId!.Value).Distinct().ToList();
        var departments = await _db.Departments.AsNoTracking()
            .Where(d => deptIds.Contains(d.Id))
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var employeesList = rawEmps.Select(e => new
        {
            id = e.Id,
            employeeCode = e.EmployeeCode,
            fullName = e.FullName,
            departmentId = e.DepartmentId,
            departmentName = e.DepartmentId.HasValue && departments.TryGetValue(e.DepartmentId.Value, out var dn) ? dn : "",
            companyId = e.CompanyId,
            startDate = e.StartDate.ToString("dd/MM/yyyy")
        }).ToList();

        // 2. Xác định nhân viên mục tiêu
        var targetEmp = (employeeId.HasValue ? rawEmps.FirstOrDefault(e => e.Id == employeeId.Value) : null)
                     ?? (!string.IsNullOrWhiteSpace(employeeCode) ? rawEmps.FirstOrDefault(e => e.EmployeeCode == employeeCode) : null)
                     ?? rawEmps.FirstOrDefault();

        if (targetEmp == null)
        {
            return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên chỉ định." });
        }

        // 3. Tải danh sách kỳ công của hội sở nhân viên
        var allPeriods = await _db.Periods.AsNoTracking()
            .Where(p => p.CompanyId == targetEmp.CompanyId)
            .OrderByDescending(p => p.Year)
            .ThenByDescending(p => p.Month)
            .ToListAsync(ct);

        if (allPeriods.Count == 0)
        {
            return Ok(new
            {
                message = "Hội sở chưa có kỳ công nào được khởi tạo.",
                employee = new
                {
                    targetEmp.Id,
                    targetEmp.EmployeeCode,
                    targetEmp.FullName,
                    departmentName = targetEmp.DepartmentId.HasValue && departments.TryGetValue(targetEmp.DepartmentId.Value, out var dname) ? dname : "",
                    startDate = targetEmp.StartDate.ToString("dd/MM/yyyy")
                },
                employeesList,
                availablePeriods = new List<object>(),
                days = new List<object>()
            });
        }

        var availablePeriods = allPeriods.Select(p => new
        {
            id = p.Id,
            month = p.Month,
            year = p.Year,
            name = $"Tháng {p.Month:00}/{p.Year}" + (p.Status == PeriodStatus.Closed ? " (Đã chốt)" : p.Status == PeriodStatus.Calculated ? " (Đã tính)" : " (Bản nháp)"),
            status = p.Status.ToString(),
            isClosed = p.Status == PeriodStatus.Closed
        }).ToList();

        // 4. Xác định kỳ công mục tiêu
        Period? targetPeriod = null;
        if (periodId.HasValue && periodId.Value > 0)
        {
            targetPeriod = allPeriods.FirstOrDefault(p => p.Id == periodId.Value);
        }
        targetPeriod ??= allPeriods.FirstOrDefault(p => p.Status == PeriodStatus.Closed)
                       ?? allPeriods.FirstOrDefault(p => p.Status == PeriodStatus.Calculated)
                       ?? allPeriods.First();

        // 5. Kiểm tra bản công bố chính thức (nếu có)
        var pub = await _db.TimesheetPublications
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.PeriodId == targetPeriod.Id && p.IsCurrent && p.RetractedAtUtc == null, ct);

        // 6. Tính thâm niên và Quỹ phép năm (đồng bộ sổ cái từ đơn phép + chấm công duyệt)
        int targetYear = targetPeriod.Year;
        int tenureYears = 0;
        if (targetEmp.StartDate != default)
        {
            var endOfPeriod = targetPeriod.ToDate;
            tenureYears = endOfPeriod.Year - targetEmp.StartDate.Year;
            if (targetEmp.StartDate > endOfPeriod.AddYears(-tenureYears)) tenureYears--;
            if (tenureYears < 0) tenureYears = 0;
        }
        await _leaveService.SyncCompanyLeaveLedgerForYearAsync(targetEmp.CompanyId, (short)targetYear, ct);
        var balance = await _leaveService.GetEmployeeLeaveBalanceAsync(targetEmp.Id, targetYear, targetPeriod.Month, ct);
        decimal leaveAvailable = balance.AvailableBalance;

        // 7-8. Tải Disputes và hợp nhất kết quả chấm công, đơn phép được duyệt và tính lại đi trễ/về sớm theo buổi
        var empEntity = await _db.Employees.AsNoTracking().FirstAsync(e => e.Id == targetEmp.Id, ct);

        var disputes = await _db.TimesheetDisputes
            .AsNoTracking()
            .Where(d => d.EmployeeCode == targetEmp.EmployeeCode && (pub == null || d.PublicationId == pub.PublicationId))
            .ToListAsync(ct);

        var computed = await BuildTimesheetDaysAndSummaryAsync(_db, empEntity, targetPeriod, disputes, ct);
        bool isClosedOrPublished = targetPeriod.Status == PeriodStatus.Closed || pub != null;

        return Ok(new
        {
            isPublished = isClosedOrPublished,
            isClosed = targetPeriod.Status == PeriodStatus.Closed,
            publicationId = pub?.PublicationId,
            versionNo = pub?.VersionNo ?? 1,
            publishedAt = pub?.PublishedAtUtc ?? targetPeriod.ClosedAt,
            period = new
            {
                id = targetPeriod.Id,
                month = targetPeriod.Month,
                year = targetPeriod.Year,
                fromDate = targetPeriod.FromDate.ToString("dd/MM/yyyy"),
                toDate = targetPeriod.ToDate.ToString("dd/MM/yyyy"),
                standardDays = targetPeriod.StandardDays,
                status = targetPeriod.Status.ToString(),
                closedAt = targetPeriod.ClosedAt?.ToString("dd/MM/yyyy HH:mm"),
                closedBy = targetPeriod.ClosedBy
            },
            availablePeriods,
            employee = new
            {
                targetEmp.Id,
                targetEmp.EmployeeCode,
                targetEmp.FullName,
                employeeType = targetEmp.EmployeeType ?? "STANDARD",
                departmentName = targetEmp.DepartmentId.HasValue && departments.TryGetValue(targetEmp.DepartmentId.Value, out var dname2) ? dname2 : "",
                startDate = targetEmp.StartDate.ToString("dd/MM/yyyy"),
                tenureYears,
                tenureDisplay = $"{tenureYears} năm"
            },
            employeesList,
            leaveBalance = BuildLeaveBalancePayload(balance, targetPeriod, computed),
            summary = new
            {
                workDays = computed.WorkDays,
                holidayDays = computed.HolidayDays,
                annualLeaveDays = computed.AnnualLeaveDays,
                paidLeaveDays = computed.PaidLeaveDays,
                unpaidLeaveDays = computed.UnpaidLeaveDays,
                totalLeaveDays = computed.TotalLeaveDays,
                paidDays = computed.TotalPaidDays,
                totalWorkedMinutes = computed.TotalWorkedMinutes,
                totalWorkedHours = computed.TotalWorkedHours,
                lateArrivalCount = computed.LateArrivalCount,
                earlyDepartureCount = computed.EarlyDepartureCount,
                lateEarlyDaysCount = computed.LateEarlyDaysCount,
                totalLateEarlyOccurrences = computed.TotalLateEarlyOccurrences,
                totalLateMinutes = computed.TotalLateMinutes,
                totalEarlyMinutes = computed.TotalEarlyMinutes
            },
            days = computed.Days,
            disputes = disputes.Select(d => new
            {
                d.DisputeId,
                d.WorkDate,
                d.Content,
                d.Status,
                hrResponse = d.HRResponse,
                createdAt = d.CreatedAtUtc.ToString("dd/MM/yyyy HH:mm")
            }).ToList()
        });
    }

    internal static object BuildLeaveBalancePayload(
        LeaveBalanceDetailDto balance,
        Period targetPeriod,
        TimesheetComputedData computed)
    {
        bool isClosed = targetPeriod.Status == PeriodStatus.Closed;
        decimal effectiveMonthUsed = isClosed
            ? Math.Max(balance.MonthUsed, computed.AnnualLeaveDays)
            : computed.AnnualLeaveDays;
        decimal effectiveMonthAnnualUsed = isClosed
            ? Math.Max(balance.MonthAnnualUsed, computed.AnnualLeaveDays)
            : computed.AnnualLeaveDays;
        decimal effectiveUsed = isClosed
            ? Math.Max(balance.TotalUsed, effectiveMonthUsed)
            : (balance.TotalUsed - balance.MonthUsed + effectiveMonthUsed);
        decimal effectiveAvailable = Math.Max(0m, balance.TotalAnnualEarned - effectiveMonthUsed - balance.PendingDays);

        return new
        {
            year = targetPeriod.Year,
            month = targetPeriod.Month,
            annualOpening = balance.AnnualOpening,
            carryOpening = balance.CarryOpening,
            compOpening = balance.CompOpening,
            opening = balance.AnnualOpening,
            accrued = balance.Accrued,
            totalOpening = balance.TotalAnnualEarned,
            totalEarned = balance.TotalAnnualEarned,
            monthUsed = effectiveMonthUsed,
            monthAnnualUsed = effectiveMonthAnnualUsed,
            used = effectiveUsed,
            held = balance.PendingDays,
            available = effectiveAvailable,
            isExhausted = effectiveAvailable <= 0m
        };
    }

    internal sealed record TimesheetComputedData(
        decimal WorkDays,
        decimal HolidayDays,
        decimal AnnualLeaveDays,
        decimal PaidLeaveDays,
        decimal UnpaidLeaveDays,
        decimal TotalLeaveDays,
        decimal TotalPaidDays,
        int TotalWorkedMinutes,
        decimal TotalWorkedHours,
        int LateArrivalCount,
        int EarlyDepartureCount,
        int LateEarlyDaysCount,
        int TotalLateEarlyOccurrences,
        int TotalLateMinutes,
        int TotalEarlyMinutes,
        List<object> Days);

    internal static async Task<TimesheetComputedData> BuildTimesheetDaysAndSummaryAsync(
        AppDbContext db,
        Employee emp,
        Period targetPeriod,
        List<TimesheetDispute>? disputes,
        CancellationToken ct)
    {
        var rawDayResults = await db.DayResults
            .AsNoTracking()
            .Where(r => r.PeriodId == targetPeriod.Id && r.EmployeeId == emp.Id)
            .OrderBy(r => r.Date)
            .ToListAsync(ct);

        var codesList = await db.AttendanceCodes
            .AsNoTracking()
            .Where(c => c.CompanyId == emp.CompanyId)
            .ToListAsync(ct);

        var codes = codesList
            .GroupBy(c => c.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var codeDefs = codesList
            .GroupBy(c => c.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g =>
            {
                var c = g.First();
                return new CodeDef
                {
                    Code = c.Code,
                    Name = c.Name,
                    WorkValue = c.WorkValue,
                    HolidayValue = c.HolidayValue,
                    AnnualLeaveValue = c.AnnualLeaveValue,
                    PaidLeaveValue = c.PaidLeaveValue,
                    FundType = (FundType)c.FundType,
                    FundDeduct = c.FundDeduct,
                    IsHalfLeave = c.IsHalfLeave,
                    Color = c.Color,
                    SortOrder = c.SortOrder,
                    IsSystem = c.IsSystem
                };
            }, StringComparer.OrdinalIgnoreCase);

        var approvedLeaves = await LeaveService.BuildApprovedLeaveMapAsync(
            db, emp.CompanyId, new List<Employee> { emp }, targetPeriod.FromDate.Date, targetPeriod.ToDate.Date, ct);

        var toDateExclusive = targetPeriod.ToDate.Date.AddDays(1);
        var approvedEmpReqs = await db.EmployeeRequests
            .Include(r => r.Attachments)
            .AsNoTracking()
            .Where(r => (r.CompanyId == emp.CompanyId || r.CompanyId == null) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "APPROVED" &&
                        r.EmployeeCode == emp.EmployeeCode &&
                        r.FromDate < toDateExclusive &&
                        r.ToDate >= targetPeriod.FromDate.Date)
            .ToListAsync(ct);

        var calEntities = await db.CalendarDays
            .AsNoTracking()
            .Where(c => c.CompanyId == emp.CompanyId && c.Date >= targetPeriod.FromDate.Date && c.Date <= targetPeriod.ToDate.Date)
            .ToListAsync(ct);
        var calEntityMap = calEntities.GroupBy(c => c.Date.Date).ToDictionary(g => g.Key, g => g.First());
        var calTypeMap = calEntityMap.ToDictionary(kv => kv.Key, kv => (DayType)kv.Value.DayType);

        var dayResults = LeaveService.MergePeriodDayResultsWithApprovedLeaves(
            targetPeriod.Id, targetPeriod.FromDate, targetPeriod.ToDate, new List<Employee> { emp },
            rawDayResults, approvedLeaves, calTypeMap, codeDefs)
            .OrderBy(r => r.Date)
            .ToList();

        var engParamsMap = await LeaveService.ResolveEmployeeEngineParamsMapAsync(
            db, emp.CompanyId, new[] { emp }, targetPeriod.ToDate, ct);
        var engParams = engParamsMap[emp.Id];

        decimal workDays = 0m;
        decimal holidayDays = 0m;
        decimal annualLeaveDays = 0m;
        decimal paidLeaveDays = 0m;
        decimal unpaidLeaveDays = 0m;
        int lateArrivalCount = 0;
        int earlyDepartureCount = 0;
        int totalLateMinutes = 0;
        int totalEarlyMinutes = 0;
        int lateEarlyDaysCount = 0;
        int totalWorkedMinutes = 0;

        var dayItems = new List<object>();

        foreach (var r in dayResults)
        {
            var rawCode = string.IsNullOrEmpty(r.Code) ? (r.AutoCode ?? "-") : r.Code;
            codes.TryGetValue(rawCode, out var ac);
            codeDefs.TryGetValue(rawCode, out var codeDef);
            if (!r.OutOfEmployment && r.WorkedMinutes.HasValue && r.WorkedMinutes.Value > 0)
            {
                totalWorkedMinutes += r.WorkedMinutes.Value;
            }

            var (effLate, effEarly) = LeaveService.ComputeSessionAdjustedLateEarly(
                r,
                rawCode,
                codeDef,
                emp,
                engParams,
                LeaveService.ToEngineCalendarDay(r.Date, calEntityMap),
                codeDefs,
                preserveZeroGraceOnLate: true);

            string dayOfWeekVi = r.Date.DayOfWeek switch
            {
                DayOfWeek.Monday => "Thứ Hai",
                DayOfWeek.Tuesday => "Thứ Ba",
                DayOfWeek.Wednesday => "Thứ Tư",
                DayOfWeek.Thursday => "Thứ Năm",
                DayOfWeek.Friday => "Thứ Sáu",
                DayOfWeek.Saturday => "Thứ Bảy",
                DayOfWeek.Sunday => "Chủ Nhật",
                _ => ""
            };

            bool isLate = effLate > 0;
            bool isEarly = effEarly > 0;
            if (isLate || isEarly) lateEarlyDaysCount++;
            if (isLate)
            {
                lateArrivalCount++;
                totalLateMinutes += effLate;
            }
            if (isEarly)
            {
                earlyDepartureCount++;
                totalEarlyMinutes += effEarly;
            }

            bool isAnnualLeave = string.Equals(rawCode, "P", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(rawCode, "P/2", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(rawCode, "P/2K", StringComparison.OrdinalIgnoreCase) ||
                                 (ac != null && ac.AnnualLeaveValue > 0);
            bool isPaidLeave = (ac != null && ac.PaidLeaveValue > 0) ||
                               string.Equals(rawCode, "B", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(rawCode, "CD", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(rawCode, "Ro", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(rawCode, "K", StringComparison.OrdinalIgnoreCase);
            bool isUnpaidLeave = string.Equals(rawCode, "KP", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(rawCode, "V", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(rawCode, "N", StringComparison.OrdinalIgnoreCase) ||
                                 (ac != null && ac.FundType == 0 && ac.WorkValue == 0 && ac.HolidayValue == 0 && ac.PaidLeaveValue == 0 &&
                                  !string.Equals(rawCode, "OFF", StringComparison.OrdinalIgnoreCase) &&
                                  !string.Equals(rawCode, "L", StringComparison.OrdinalIgnoreCase) &&
                                  rawCode != "?");
            bool isHoliday = string.Equals(rawCode, "L", StringComparison.OrdinalIgnoreCase) || (ac != null && ac.HolidayValue > 0);
            bool isWeekendOff = string.Equals(rawCode, "OFF", StringComparison.OrdinalIgnoreCase) ||
                                (!r.OutOfEmployment && r.Date.DayOfWeek == DayOfWeek.Sunday && rawCode == "-");

            decimal effPaidValue = ac != null ? (ac.WorkValue + ac.HolidayValue + ac.AnnualLeaveValue + ac.PaidLeaveValue) : r.PaidValue;

            if (!r.OutOfEmployment)
            {
                if (ac != null)
                {
                    workDays += ac.WorkValue;
                    holidayDays += ac.HolidayValue;
                    annualLeaveDays += ac.AnnualLeaveValue;
                    paidLeaveDays += ac.PaidLeaveValue;
                    if (ac.FundType == 0 && ac.WorkValue == 0 && ac.HolidayValue == 0 && ac.PaidLeaveValue == 0 &&
                        !string.Equals(rawCode, "OFF", StringComparison.OrdinalIgnoreCase) && rawCode != "?")
                    {
                        unpaidLeaveDays += 1m;
                    }
                }
                else
                {
                    if (rawCode == "1") { workDays += 1m; effPaidValue = 1m; }
                    else if (rawCode == "0.5" || rawCode == "1/2") { workDays += 0.5m; effPaidValue = 0.5m; }
                    else if (string.Equals(rawCode, "P", StringComparison.OrdinalIgnoreCase)) { annualLeaveDays += 1m; effPaidValue = 1m; }
                    else if (string.Equals(rawCode, "P/2", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "1/2P", StringComparison.OrdinalIgnoreCase)) { annualLeaveDays += 0.5m; workDays += 0.5m; effPaidValue = 1m; }
                    else if (string.Equals(rawCode, "P/2K", StringComparison.OrdinalIgnoreCase)) { annualLeaveDays += 0.5m; effPaidValue = 0.5m; }
                    else if (string.Equals(rawCode, "KP", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "V", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "N", StringComparison.OrdinalIgnoreCase)) unpaidLeaveDays += 1m;
                    else if (string.Equals(rawCode, "L", StringComparison.OrdinalIgnoreCase)) { holidayDays += 1m; effPaidValue = 1m; }
                    else if (string.Equals(rawCode, "CD", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "B", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "Ro", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "K", StringComparison.OrdinalIgnoreCase)) { paidLeaveDays += 1m; effPaidValue = 1m; }
                    else if (r.PaidValue > 0) workDays += r.PaidValue;
                }
            }

            string leaveCategory = isAnnualLeave ? "ANNUAL_LEAVE"
                                 : isPaidLeave ? "PAID_LEAVE"
                                 : isUnpaidLeave ? "UNPAID_LEAVE"
                                 : isHoliday ? "HOLIDAY"
                                 : isWeekendOff ? "WEEKEND_OFF"
                                 : "WORK";

            string categoryLabel = r.OutOfEmployment ? "Ngoài kỳ làm việc"
                                 : isAnnualLeave ? (string.Equals(rawCode, "P/2", StringComparison.OrdinalIgnoreCase) || string.Equals(rawCode, "P/2K", StringComparison.OrdinalIgnoreCase) ? "Nửa ngày phép" : "Phép năm")
                                 : isPaidLeave ? (ac?.Name ?? "Nghỉ hưởng lương")
                                 : isUnpaidLeave ? "Không phép"
                                 : isHoliday ? "Nghỉ lễ"
                                 : isWeekendOff ? "Nghỉ tuần"
                                 : rawCode == "?" ? "Thiếu quẹt (?)"
                                 : isLate ? $"Đi trễ ({effLate}p)"
                                 : isEarly ? $"Về sớm ({effEarly}p)"
                                 : (rawCode.EndsWith("h", StringComparison.OrdinalIgnoreCase) && r.PaidValue > 0m ? $"Làm theo giờ ({rawCode})" : (ac?.Name ?? "Đi làm đủ"));

            var matchedLeaveReq = approvedEmpReqs.FirstOrDefault(x => x.FromDate.Date <= r.Date.Date && r.Date.Date <= x.ToDate.Date);
            int leaveAttachmentCount = matchedLeaveReq?.Attachments.Count ?? 0;
            int? leaveRequestId = matchedLeaveReq?.RequestId;

            if (disputes == null)
            {
                dayItems.Add(new
                {
                    date = r.Date.ToString("yyyy-MM-dd"),
                    dateDisplay = r.Date.ToString("dd/MM/yyyy"),
                    day = r.Date.Day,
                    dayOfWeek = dayOfWeekVi,
                    code = rawCode,
                    codeName = ac?.Name ?? rawCode,
                    color = ac?.Color ?? (isLate ? "#DC2626" : isAnnualLeave ? "#D97706" : isUnpaidLeave ? "#991B1B" : "#16A34A"),
                    inTime = r.InTime ?? (r.InMin.HasValue ? $"{r.InMin / 60:D2}:{r.InMin % 60:D2}" : null),
                    outTime = r.OutTime ?? (r.OutMin.HasValue ? $"{r.OutMin / 60:D2}:{r.OutMin % 60:D2}" : null),
                    workedMinutes = r.WorkedMinutes ?? 0,
                    lateMinutes = effLate,
                    earlyMinutes = effEarly,
                    isLate,
                    isEarly,
                    isLeave = isAnnualLeave || isPaidLeave || isUnpaidLeave,
                    leaveCategory,
                    categoryLabel,
                    paidValue = effPaidValue,
                    isManual = r.IsManual,
                    manualReason = r.ManualReason,
                    isOutOfEmployment = r.OutOfEmployment,
                    requestId = leaveRequestId,
                    attachmentCount = leaveAttachmentCount
                });
            }
            else
            {
                var dayDispute = disputes.FirstOrDefault(d => d.WorkDate.HasValue && d.WorkDate.Value.Date == r.Date.Date);
                dayItems.Add(new
                {
                    date = r.Date.ToString("yyyy-MM-dd"),
                    dateDisplay = r.Date.ToString("dd/MM/yyyy"),
                    day = r.Date.Day,
                    dayOfWeek = dayOfWeekVi,
                    code = rawCode,
                    codeName = ac?.Name ?? rawCode,
                    color = ac?.Color ?? (isLate ? "#DC2626" : isAnnualLeave ? "#D97706" : isUnpaidLeave ? "#991B1B" : "#16A34A"),
                    inTime = r.InTime ?? (r.InMin.HasValue ? $"{r.InMin / 60:D2}:{r.InMin % 60:D2}" : null),
                    outTime = r.OutTime ?? (r.OutMin.HasValue ? $"{r.OutMin / 60:D2}:{r.OutMin % 60:D2}" : null),
                    workedMinutes = r.WorkedMinutes ?? 0,
                    lateMinutes = effLate,
                    earlyMinutes = effEarly,
                    isLate,
                    isEarly,
                    isLeave = isAnnualLeave || isPaidLeave || isUnpaidLeave,
                    leaveCategory,
                    categoryLabel,
                    paidValue = effPaidValue,
                    isManual = r.IsManual,
                    manualReason = r.ManualReason,
                    isOutOfEmployment = r.OutOfEmployment,
                    requestId = leaveRequestId,
                    attachmentCount = leaveAttachmentCount,
                    hasDispute = dayDispute != null,
                    disputeStatus = dayDispute?.Status,
                    disputeContent = dayDispute?.Content,
                    disputeResponse = dayDispute?.HRResponse
                });
            }
        }

        decimal totalPaidDays = workDays + holidayDays + annualLeaveDays + paidLeaveDays;
        decimal totalLeaveDays = annualLeaveDays + paidLeaveDays;
        int totalLateEarlyOccurrences = lateArrivalCount + earlyDepartureCount;
        decimal totalWorkedHours = Math.Round(totalWorkedMinutes / 60m, 2, MidpointRounding.AwayFromZero);

        return new TimesheetComputedData(
            workDays,
            holidayDays,
            annualLeaveDays,
            paidLeaveDays,
            unpaidLeaveDays,
            totalLeaveDays,
            totalPaidDays,
            totalWorkedMinutes,
            totalWorkedHours,
            lateArrivalCount,
            earlyDepartureCount,
            lateEarlyDaysCount,
            totalLateEarlyOccurrences,
            totalLateMinutes,
            totalEarlyMinutes,
            dayItems);
    }
}
