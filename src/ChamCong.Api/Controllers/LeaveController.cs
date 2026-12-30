using ClosedXML.Excel;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/companies/{companyId}/leave")]
[Authorize(Policy = "RequireHR")]
public class LeaveController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly ILeaveService _leaveService;
    private readonly IEmployeeRequestService _requestService;
    private readonly INotificationService _notifications;

    public LeaveController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        ILeaveService leaveService,
        IEmployeeRequestService requestService,
        INotificationService? notifications = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _leaveService = leaveService;
        _requestService = requestService;
        _notifications = notifications ?? new NotificationService(_db);
    }

    // ===============================================
    // 1. LEAVE REQUESTS (Ngoại lệ nghỉ phép đã duyệt)
    // ===============================================
    public record LeaveAttachmentDto(int AttachmentId, string OriginalFileName, int FileSizeBytes, string MimeType);

    public record LeaveRequestDto(
        int Id,
        int CompanyId,
        int EmployeeId,
        string EmployeeCode,
        string FullName,
        DateTime Date,
        string Code,
        string? Reason,
        string Source,
        string CreatedBy,
        DateTime CreatedAt,
        int? RequestId = null,
        int AttachmentCount = 0,
        List<int>? AttachmentIds = null,
        List<LeaveAttachmentDto>? Attachments = null);

    public record SaveLeaveRequestDto(
        int EmployeeId,
        DateTime Date,
        string Code,
        string? Reason);

    [HttpGet("requests")]
    public async Task<IActionResult> GetRequests(int companyId, [FromQuery] DateTime from, [FromQuery] DateTime to, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        await _access.EnsureCompanyAsync(companyId, ct);

        var list = await _db.LeaveRequests
            .AsNoTracking()
            .Where(l => l.CompanyId == companyId && l.Date >= from.Date && l.Date <= to.Date)
            .OrderBy(l => l.Date)
            .ToListAsync(ct);

        var empIds = list.Select(l => l.EmployeeId).Distinct().ToList();
        var empMap = await _db.Employees.AsNoTracking().Where(e => empIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);

        // Nạp các đơn nghỉ phép đã duyệt từ EmployeeRequests để liên kết minh chứng ảnh
        var toDateExclusive = to.Date.AddDays(1);
        var approvedRequests = await _db.EmployeeRequests
            .Include(r => r.Attachments)
            .AsNoTracking()
            .Where(r => (r.CompanyId == companyId || r.CompanyId == null) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "APPROVED" &&
                        r.FromDate < toDateExclusive &&
                        r.ToDate >= from.Date)
            .ToListAsync(ct);

        var dtos = list.Select(l =>
        {
            empMap.TryGetValue(l.EmployeeId, out var emp);
            var empCode = emp?.EmployeeCode ?? "";

            var matchedReq = approvedRequests.FirstOrDefault(r =>
                string.Equals(r.EmployeeCode?.Trim(), empCode.Trim(), StringComparison.OrdinalIgnoreCase) &&
                r.FromDate.Date <= l.Date.Date && l.Date.Date <= r.ToDate.Date);

            return new LeaveRequestDto(
                l.Id,
                l.CompanyId,
                l.EmployeeId,
                empCode,
                emp?.FullName ?? "",
                l.Date,
                l.Code,
                l.Reason,
                l.Source,
                l.CreatedBy,
                l.CreatedAt,
                matchedReq?.RequestId,
                matchedReq?.Attachments.Count ?? 0,
                matchedReq?.Attachments.Select(a => a.AttachmentId).ToList(),
                matchedReq?.Attachments.Select(a => new LeaveAttachmentDto(a.AttachmentId, a.OriginalFileName, a.FileSizeBytes, a.MimeType)).ToList()
            );
        }).ToList();

        return Ok(dtos);
    }

    [HttpPost("requests")]
    [Consumes("multipart/form-data", "application/json")]
    public async Task<IActionResult> CreateRequest(int companyId, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        int employeeId;
        DateTime date;
        string code;
        string? reason;
        List<IFormFile> files = new();

        if (Request.HasFormContentType)
        {
            var form = await Request.ReadFormAsync(ct);
            if (!int.TryParse(form["employeeId"], out employeeId))
            {
                return BadRequest(new { message = "Vui lòng chọn nhân viên." });
            }
            if (!DateTime.TryParse(form["date"], out date))
            {
                return BadRequest(new { message = "Ngày nghỉ không hợp lệ." });
            }
            code = form["code"].ToString();
            reason = form["reason"].ToString();
            files = form.Files.ToList();
        }
        else
        {
            var dto = await Request.ReadFromJsonAsync<SaveLeaveRequestDto>(cancellationToken: ct);
            if (dto == null) return BadRequest(new { message = "Dữ liệu không hợp lệ." });
            employeeId = dto.EmployeeId;
            date = dto.Date;
            code = dto.Code;
            reason = dto.Reason;
        }

        var emp = await _access.GetEmployeeAsync(employeeId, ct);
        date = date.Date;
        code = Text.Required(code, "Mã nghỉ phép", 10).ToUpperInvariant();
        if (code == "1/2P") code = "P/2";
        if (code == "1P") code = "P";

        if (!await _db.AttendanceCodes.AnyAsync(c => c.CompanyId == companyId && c.Code == code, ct))
        {
            return BadRequest(new { message = $"Mã nghỉ phép '{code}' không có trong Bảng quy chuẩn của hội sở." });
        }

        decimal days = (code == "P/2" || code.EndsWith("/2")) ? 0.5m : 1.0m;
        if (code.StartsWith("P", StringComparison.OrdinalIgnoreCase))
        {
            await _leaveService.ValidateLeaveRequestAllowedAsync(emp.Id, code, days, date, companyId, ct);
        }

        var existing = await _db.LeaveRequests.FirstOrDefaultAsync(l => l.EmployeeId == employeeId && l.Date == date, ct);
        if (existing != null)
        {
            existing.Code = code;
            existing.Reason = Text.Clean(reason, 500);
            existing.Source = "MANUAL";
        }
        else
        {
            _db.LeaveRequests.Add(new LeaveRequest
            {
                CompanyId = companyId,
                EmployeeId = employeeId,
                Date = date,
                Code = code,
                Reason = Text.Clean(reason, 500),
                Source = "MANUAL",
                CreatedBy = _access.Username,
                CreatedAt = DateTime.Now
            });
        }

        // Tạo hoặc cập nhật EmployeeRequest tương ứng để lưu minh chứng và hiển thị đồng bộ
        var empReq = await _db.EmployeeRequests
            .Include(r => r.Attachments)
            .FirstOrDefaultAsync(r =>
                r.CompanyId == companyId &&
                r.EmployeeCode == emp.EmployeeCode &&
                r.RequestType == "LEAVE" &&
                r.FromDate.Date <= date.Date && date.Date <= r.ToDate.Date, ct);

        if (empReq == null)
        {
            empReq = new EmployeeRequest
            {
                CompanyId = companyId,
                RequestType = "LEAVE",
                EmployeeCode = emp.EmployeeCode,
                LeaveCode = code,
                FromDate = date,
                ToDate = date,
                DayPart = (code == "P/2" || code.EndsWith("/2")) ? "MORNING" : "FULL",
                DaysRequested = days,
                Reason = Text.Clean(reason, 500) ?? "HR tạo trực tiếp",
                Status = "APPROVED",
                HRNote = "Tạo trực tiếp bởi HCNS",
                HRDecidedAtUtc = DateTime.UtcNow,
                HRUserId = User.UserId(),
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            };
            _db.EmployeeRequests.Add(empReq);
            await _db.SaveChangesAsync(ct);
        }
        else
        {
            empReq.LeaveCode = code;
            empReq.Reason = Text.Clean(reason, 500) ?? empReq.Reason;
            empReq.Status = "APPROVED";
            empReq.UpdatedAtUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync(ct);
        }

        if (files.Count > 0)
        {
            await _requestService.SaveAttachmentsAsync(empReq.RequestId, files, ct);
        }

        _audit.Log("LeaveRequest", employeeId, "SaveRequest", new { emp = emp.EmployeeCode, date, code, attachments = files.Count }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Lưu đơn nghỉ phép thành công." });
    }

    [HttpDelete("requests/{id}")]
    public async Task<IActionResult> DeleteRequest(int companyId, int id, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var req = await _db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id && l.CompanyId == companyId, ct);
        if (req == null) return NotFound();

        if (req.Code.StartsWith("P", StringComparison.OrdinalIgnoreCase))
        {
            var ledger = await _db.LeaveLedger
                .Where(l => l.EmployeeId == req.EmployeeId && l.Date == req.Date && l.Year == (short)req.Date.Year && l.Amount < 0 && l.Fund == "ANNUAL")
                .FirstOrDefaultAsync(ct);
            if (ledger != null)
            {
                _db.LeaveLedger.Remove(ledger);
            }
        }

        _db.LeaveRequests.Remove(req);
        _audit.Log("LeaveRequest", req.Id, "DeleteRequest", $"Xóa đơn nghỉ ngày {req.Date:dd/MM/yyyy}", companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã xóa đơn nghỉ phép." });
    }

    [HttpPost("requests/import-excel")]
    public async Task<IActionResult> ImportRequestsExcel(int companyId, IFormFile file, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        using var stream = file.OpenReadStream();
        using var workbook = new XLWorkbook(stream);
        var ws = workbook.Worksheets.First();

        var empList = await _db.Employees.AsNoTracking().Where(e => e.CompanyId == companyId).ToListAsync(ct);
        var emps = empList
            .GroupBy(e => e.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        var codes = (await _db.AttendanceCodes.AsNoTracking().Where(c => c.CompanyId == companyId).Select(c => c.Code).ToListAsync(ct)).ToHashSet();

        int importedCount = 0;
        var errors = new List<string>();

        int lastRow = ws.LastRowUsed()?.RowNumber() ?? 1;
        for (int r = 2; r <= lastRow; r++)
        {
            var empCode = ws.Cell(r, 1).GetString().Trim();
            var dateVal = ws.Cell(r, 2).Value;
            var code = ws.Cell(r, 3).GetString().Trim().ToUpperInvariant();
            if (code == "1/2P") code = "P/2";
            if (code == "1P") code = "P";
            var reason = ws.Cell(r, 4).GetString().Trim();

            if (string.IsNullOrEmpty(empCode) || string.IsNullOrEmpty(code)) continue;

            if (!emps.TryGetValue(empCode, out var emp))
            {
                errors.Add($"Dòng {r}: Không tìm thấy nhân viên mã '{empCode}'.");
                continue;
            }

            if (!codes.Contains(code))
            {
                errors.Add($"Dòng {r}: Mã '{code}' không có trong Bảng quy chuẩn.");
                continue;
            }

            DateTime dt;
            if (dateVal.IsDateTime) dt = dateVal.GetDateTime().Date;
            else if (DateTime.TryParse(ws.Cell(r, 2).GetString().Trim(), out var parsed)) dt = parsed.Date;
            else
            {
                errors.Add($"Dòng {r}: Ngày nghỉ không hợp lệ.");
                continue;
            }

            // Kiểm tra số dư phép nếu là nghỉ phép năm
            if (code.StartsWith("P", StringComparison.OrdinalIgnoreCase))
            {
                decimal days = code == "P/2" ? 0.5m : 1.0m;
                try
                {
                    await _leaveService.ValidateLeaveRequestAllowedAsync(emp.Id, code, days, dt, companyId, ct);
                }
                catch (Exception ex)
                {
                    errors.Add($"Dòng {r}: {ex.Message}");
                    continue;
                }
            }

            var existing = await _db.LeaveRequests.FirstOrDefaultAsync(l => l.EmployeeId == emp.Id && l.Date == dt, ct);
            if (existing != null)
            {
                existing.Code = code;
                existing.Reason = reason;
                existing.Source = "EXCEL";
            }
            else
            {
                _db.LeaveRequests.Add(new LeaveRequest
                {
                    CompanyId = companyId,
                    EmployeeId = emp.Id,
                    Date = dt,
                    Code = code,
                    Reason = reason,
                    Source = "EXCEL",
                    CreatedBy = _access.Username,
                    CreatedAt = DateTime.Now
                });
            }
            importedCount++;
        }

        _audit.Log("LeaveRequest", null, "ImportExcel", $"Import thành công {importedCount} đơn nghỉ, {errors.Count} lỗi", companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { importedCount, errors });
    }

    // ===============================================
    // 2. LEAVE FUNDS & LEDGER (Quỹ phép & Sổ cái phép)
    // ===============================================
    public record LeaveFundDto(
        int EmployeeId,
        string EmployeeCode,
        string FullName,
        short Year,
        decimal AnnualOpening,
        decimal CarryOpening,
        decimal CompOpening,
        decimal Accrued,           // Tích lũy trong năm / đến thời điểm tháng đó (+1 ngày mỗi kỳ làm việc >= 50% ngày công chuẩn)
        decimal TotalEarned,       // Tổng phép năm được hưởng đến thời điểm đó (Đầu kỳ + Phép chuyển + Tích lũy)
        decimal TotalAnnualEarned, // Alias đồng bộ frontend
        decimal AnnualUsed,        // Đã sử dụng phép năm lũy kế đến thời điểm đó
        decimal CarryUsed,
        decimal CompUsed,
        decimal TotalUsed,         // Tổng số ngày đã sử dụng lũy kế đến thời điểm đó
        decimal TotalRemaining,    // Số phép năm tồn còn lại tại thời điểm đó
        decimal AvailableBalance,  // Alias đồng bộ frontend
        bool IsExhausted,
        int? Month = null,         // Tháng đang lọc (null nếu cả năm)
        decimal MonthUsed = 0m,    // Số ngày phép đã sử dụng trong riêng tháng đó
        decimal MonthAnnualUsed = 0m, // Số ngày phép năm đã sử dụng trong riêng tháng đó
        decimal PendingDays = 0m   // Số ngày đang chờ HR duyệt
    );

    public record SaveLeaveFundDto(
        int EmployeeId,
        short Year,
        decimal AnnualOpening,
        decimal CarryOpening,
        decimal CompOpening);

    public record AddCompensatoryLeaveDto(
        List<int> EmployeeIds,
        DateTime EventDate,
        decimal Days,
        string Reason);

    [HttpGet("funds")]
    public async Task<IActionResult> GetFunds(int companyId, [FromQuery] short year, [FromQuery] int? month = null, CancellationToken ct = default)
    {
        _access.EnsureStaffOrAbove();
        await _access.EnsureCompanyAsync(companyId, ct);

        // Quy tắc: Chỉ lọc tới các kỳ công ĐÃ ĐƯỢC CHỐT (Status == Closed) để tránh nhầm lẫn dữ liệu dở dang
        var closedPeriods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == companyId && p.Year == year && p.Status == PeriodStatus.Closed)
            .OrderByDescending(p => p.Month)
            .ToListAsync(ct);

        if (month.HasValue)
        {
            var isMonthClosed = closedPeriods.Any(p => p.Month == month.Value);
            if (!isMonthClosed)
            {
                // Nếu tháng yêu cầu chưa chốt kỳ, tự động trỏ về kỳ đã chốt gần nhất của năm đó
                month = closedPeriods.FirstOrDefault()?.Month;
            }
        }

        // Đồng bộ lại khấu trừ phép từ toàn bộ đơn phép được duyệt & dữ liệu chấm công duyệt trong năm trước khi tổng hợp
        await _leaveService.SyncCompanyLeaveLedgerForYearAsync(companyId, year, ct);

        var list = await _leaveService.GetCompanyLeaveFundsAsync(companyId, year, month, ct);
        var dtos = list.Select(f => new LeaveFundDto(
            f.EmployeeId,
            f.EmployeeCode,
            f.FullName,
            (short)f.Year,
            f.AnnualOpening,
            f.CarryOpening,
            f.CompOpening,
            f.Accrued,
            f.TotalAnnualEarned,
            f.TotalAnnualEarned,
            f.AnnualUsed,
            f.CarryUsed,
            f.CompUsed,
            f.TotalUsed,
            f.AvailableBalance,
            f.AvailableBalance,
            f.IsExhausted,
            f.Month,
            f.MonthUsed,
            f.MonthAnnualUsed,
            f.PendingDays
        )).ToList();

        return Ok(dtos);
    }

    [HttpPost("funds")]
    public async Task<IActionResult> SaveFund(int companyId, [FromBody] SaveLeaveFundDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var emp = await _access.GetEmployeeAsync(dto.EmployeeId, ct);

        if (dto.AnnualOpening < 0 || dto.CarryOpening < 0 || dto.CompOpening < 0)
        {
            return BadRequest(new { message = "Số dư đầu kỳ của quỹ phép không được âm." });
        }

        var fund = await _db.LeaveFunds.FirstOrDefaultAsync(f => f.EmployeeId == dto.EmployeeId && f.Year == dto.Year, ct);
        if (fund != null)
        {
            fund.AnnualOpening = dto.AnnualOpening;
            fund.CarryOpening = dto.CarryOpening;
            fund.CompOpening = dto.CompOpening;
        }
        else
        {
            _db.LeaveFunds.Add(new LeaveFund
            {
                EmployeeId = dto.EmployeeId,
                Year = dto.Year,
                AnnualOpening = dto.AnnualOpening,
                CarryOpening = dto.CarryOpening,
                CompOpening = dto.CompOpening
            });
        }

        _audit.Log("LeaveFund", dto.EmployeeId, "SaveFund", new { emp = emp.EmployeeCode, year = dto.Year, dto.AnnualOpening, dto.CarryOpening, dto.CompOpening }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Lưu quỹ phép đầu kỳ thành công." });
    }

    /// <summary>HR cộng thêm phép bù (từ sự kiện làm ngoài giờ) trực tiếp vào quỹ phép năm mà không cần sửa cài đặt đầu kỳ.</summary>
    [HttpPost("compensatory-grants")]
    public async Task<IActionResult> AddCompensatoryLeave(int companyId, [FromBody] AddCompensatoryLeaveDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        var targetEmpIds = (dto.EmployeeIds ?? new List<int>()).Where(id => id > 0).Distinct().ToList();
        if (targetEmpIds.Count == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn ít nhất 1 nhân viên để cộng phép bù." });
        }

        if (dto.Days <= 0m || dto.Days > 30m)
        {
            return BadRequest(new { message = "Số ngày phép bù cộng thêm phải lớn hơn 0 và không vượt quá 30 ngày mỗi lần." });
        }

        var cleanReason = Text.Required(dto.Reason, "Lý do / Sự kiện làm ngoài giờ", 200).Trim();
        var eventDate = dto.EventDate == default ? DateTime.Today : dto.EventDate.Date;
        var year = (short)eventDate.Year;
        var roundedDays = Math.Round(dto.Days, 2);

        var employees = await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId && targetEmpIds.Contains(e.Id))
            .ToListAsync(ct);

        if (employees.Count == 0)
        {
            return NotFound(new { message = "Không tìm thấy nhân viên hợp lệ thuộc hội sở này." });
        }

        var existingFundEmpIds = (await _db.LeaveFunds
            .AsNoTracking()
            .Where(f => f.Year == year && targetEmpIds.Contains(f.EmployeeId))
            .Select(f => f.EmployeeId)
            .ToListAsync(ct))
            .ToHashSet();

        var createdEntries = new List<LeaveLedgerEntry>();
        foreach (var emp in employees)
        {
            if (!existingFundEmpIds.Contains(emp.Id))
            {
                var carryFromPrev = await _leaveService.ResolvePriorYearCarryOverAsync(emp.Id, year, ct);
                _db.LeaveFunds.Add(new LeaveFund
                {
                    EmployeeId = emp.Id,
                    Year = year,
                    AnnualOpening = 0m,
                    CarryOpening = carryFromPrev,
                    CompOpening = 0m
                });
            }

            var entry = new LeaveLedgerEntry
            {
                EmployeeId = emp.Id,
                PeriodId = null,
                Year = year,
                Fund = "ANNUAL",
                Date = eventDate,
                Code = "COMP_ADD",
                Amount = roundedDays,
                Note = $"Cộng phép bù vào phép năm ({eventDate:dd/MM/yyyy}): {cleanReason}",
                CreatedAt = DateTime.Now
            };
            _db.LeaveLedger.Add(entry);
            createdEntries.Add(entry);

            await _notifications.NotifyEmployeeAsync(
                companyId,
                emp.EmployeeCode,
                null,
                "Bạn được cộng thêm phép bù vào phép năm",
                $"HCNS vừa cộng +{roundedDays:0.##} ngày phép bù (sự kiện ngày {eventDate:dd/MM/yyyy}: {cleanReason}) vào quỹ phép năm {year} của bạn.",
                "LEAVE",
                null,
                saveChanges: false,
                ct: ct);
        }

        _audit.Log(
            "LeaveLedger",
            employees.Count == 1 ? employees[0].Id : null,
            "AddCompensatoryLeave",
            new
            {
                employeeCodes = employees.Select(e => e.EmployeeCode).ToList(),
                year,
                eventDate = eventDate.ToString("yyyy-MM-dd"),
                days = roundedDays,
                reason = cleanReason
            },
            companyId: companyId);

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = employees.Count == 1
                ? $"Đã cộng +{roundedDays:0.##} ngày phép bù vào phép năm {year} cho {employees[0].FullName}."
                : $"Đã cộng +{roundedDays:0.##} ngày phép bù vào phép năm {year} cho {employees.Count} nhân viên.",
            count = employees.Count,
            year,
            days = roundedDays,
            entryIds = createdEntries.Select(e => e.Id).ToList()
        });
    }

    /// <summary>HR xóa giao dịch cộng phép bù thủ công nếu nhập nhầm.</summary>
    [HttpDelete("ledger/{entryId:long}")]
    public async Task<IActionResult> DeleteCompensatoryLedgerEntry(int companyId, long entryId, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        var entry = await _db.LeaveLedger.FirstOrDefaultAsync(l => l.Id == entryId, ct);
        if (entry == null)
        {
            return NotFound(new { message = "Không tìm thấy giao dịch sổ cái phép." });
        }

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == entry.EmployeeId && e.CompanyId == companyId, ct);
        if (emp == null)
        {
            return NotFound(new { message = "Giao dịch không thuộc hội sở hiện tại." });
        }

        if (entry.PeriodId != null || !string.Equals(entry.Code, "COMP_ADD", StringComparison.OrdinalIgnoreCase) || entry.Amount <= 0)
        {
            return BadRequest(new { message = "Chỉ có thể xóa các giao dịch cộng phép bù thủ công." });
        }

        _db.LeaveLedger.Remove(entry);
        _audit.Log("LeaveLedger", (int)Math.Min(entry.Id, int.MaxValue), "DeleteCompensatoryLeave", new
        {
            emp = emp.EmployeeCode,
            entry.Year,
            entry.Date,
            entry.Amount,
            entry.Note
        }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã xóa giao dịch cộng phép bù thành công." });
    }

    [HttpGet("ledger/{employeeId}")]
    public async Task<IActionResult> GetLedger(int companyId, int employeeId, [FromQuery] short year, CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);
        var emp = await _access.GetEmployeeAsync(employeeId, ct);

        if (User.IsEmployee())
        {
            var myEmpCode = User.GetEmployeeCode();
            if (string.IsNullOrEmpty(myEmpCode) || !myEmpCode.Equals(emp.EmployeeCode, StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(403, new { message = "Bạn không có quyền xem sổ cái phép của nhân viên khác." });
            }
        }
        else
        {
            _access.EnsureStaffOrAbove();
        }

        var list = await _leaveService.GetEmployeeLedgerAsync(employeeId, year, ct);
        return Ok(list);
    }

    public record ExecuteAnnualResetDto(short Year, string? Note = null);

    /// <summary>Kiểm tra trạng thái & danh sách xem trước Reset phép năm sau hết tháng 3.</summary>
    [HttpGet("annual-reset-status")]
    public async Task<IActionResult> GetAnnualResetStatus(int companyId, [FromQuery] short year, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        await _access.EnsureCompanyAsync(companyId, ct);

        var status = await _leaveService.GetAnnualLeaveResetStatusAsync(companyId, year, null, ct);
        return Ok(status);
    }

    /// <summary>HR / Admin bấm Reset phép năm (chỉ 1 lần/năm, áp dụng sau hết tháng 3: > 3.0 về 3.0, <= 3.0 giữ nguyên).</summary>
    [HttpPost("annual-reset")]
    public async Task<IActionResult> ExecuteAnnualReset(int companyId, [FromBody] ExecuteAnnualResetDto dto, CancellationToken ct)
    {
        if (!User.IsAttendanceOperator())
        {
            return StatusCode(403, new { message = "Chỉ Quản trị viên (Admin) hoặc Nhân sự (HR) mới có quyền thực hiện Reset phép năm." });
        }

        await _access.EnsureCompanyAsync(companyId, ct);

        var result = await _leaveService.ExecuteAnnualLeaveResetAsync(companyId, dto.Year, _access.Username, dto.Note, null, ct);

        _audit.Log(
            "LeaveAnnualReset",
            result.ResetRecord.Id,
            "AnnualLeaveReset",
            new
            {
                year = dto.Year,
                capDays = result.ResetRecord.CapDays,
                affected = result.ResetRecord.AffectedEmployeesCount,
                unchanged = result.ResetRecord.UnchangedEmployeesCount,
                totalDeducted = result.ResetRecord.TotalDeductedDays,
                note = dto.Note
            },
            companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(result);
    }
}
