using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/insurances")]
[Route("api/hrm/insurances")]
[Authorize]
public class SocialInsurancesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public SocialInsurancesController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class SaveInsuranceDto
    {
        public string? SocialInsuranceNo { get; set; }
        public string? HealthInsuranceNo { get; set; }
        public string? HospitalCode { get; set; }
        public string? HospitalName { get; set; }
        public string BookStatus { get; set; } = "COMPANY_HOLDING"; // COMPANY_HOLDING, EMPLOYEE_HOLDING, MERGING, FINALIZED
        public decimal CurrentInsuredSalary { get; set; }
        public bool IsParticipating { get; set; } = true;
    }

    public class SaveInsuranceHistoryDto
    {
        public int EmployeeId { get; set; }
        public string ChangeType { get; set; } = "INCREASE"; // INCREASE, DECREASE, SALARY_ADJUST, SICK_LEAVE, MATERNITY
        public string EffectiveMonth { get; set; } = ""; // YYYY-MM
        public decimal SalaryAmount { get; set; }
        public string? Reason { get; set; }
        public string Status { get; set; } = "APPROVED"; // SUGGESTED, SUBMITTED, APPROVED
    }

    public class UpdateHistoryStatusDto
    {
        public string Status { get; set; } = "APPROVED"; // SUGGESTED, SUBMITTED, APPROVED
    }

    /// <summary>
    /// Danh sách sổ BHXH & thẻ BHYT của nhân sự theo cơ sở.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId, [FromQuery] bool? isParticipating, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();

        var q = from e in _db.Employees.AsNoTracking()
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                join s in _db.SocialInsurances.AsNoTracking() on e.Id equals s.EmployeeId into insGrp
                from ins in insGrp.DefaultIfEmpty()
                where (e.EndDate == null || e.EndDate >= DateTime.Today) && e.EmploymentStatus != "RESIGNED"
                select new { Employee = e, Company = comp, Insurance = ins };

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(x => x.Employee.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(x => allowed.Contains(x.Employee.CompanyId));
        }

        if (isParticipating.HasValue)
        {
            q = q.Where(x => (x.Insurance != null && x.Insurance.IsParticipating) == isParticipating.Value);
        }

        var list = await q.OrderBy(x => x.Employee.EmployeeCode)
            .Select(x => new
            {
                EmployeeId = x.Employee.Id,
                x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.Employee.EmploymentStatus,
                SocialInsuranceNo = x.Insurance != null ? x.Insurance.SocialInsuranceNo : null,
                HealthInsuranceNo = x.Insurance != null ? x.Insurance.HealthInsuranceNo : null,
                HospitalCode = x.Insurance != null ? x.Insurance.HospitalCode : null,
                HospitalName = x.Insurance != null ? x.Insurance.HospitalName : null,
                BookStatus = x.Insurance != null ? x.Insurance.BookStatus : "COMPANY_HOLDING",
                CurrentInsuredSalary = x.Insurance != null ? x.Insurance.CurrentInsuredSalary : 0,
                IsParticipating = x.Insurance != null ? x.Insurance.IsParticipating : false,
                UpdatedAt = x.Insurance != null ? x.Insurance.UpdatedAt : null
            })
            .ToListAsync(ct);

        return Ok(list);
    }

    [HttpGet("{employeeId}")]
    public async Task<IActionResult> GetByEmployee(int employeeId, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var ins = await _db.SocialInsurances.AsNoTracking().FirstOrDefaultAsync(s => s.EmployeeId == employeeId, ct);
        var histories = await _db.InsuranceHistories.AsNoTracking()
            .Where(h => h.EmployeeId == employeeId)
            .OrderByDescending(h => h.EffectiveMonth)
            .ThenByDescending(h => h.CreatedAt)
            .ToListAsync(ct);

        return Ok(new { employee = emp, insurance = ins, histories });
    }

    [HttpPut("{employeeId}")]
    public async Task<IActionResult> Save(int employeeId, [FromBody] SaveInsuranceDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var ins = await _db.SocialInsurances.FirstOrDefaultAsync(s => s.EmployeeId == employeeId, ct);
        bool isNew = ins == null;
        if (ins == null)
        {
            ins = new SocialInsurance { EmployeeId = employeeId };
            _db.SocialInsurances.Add(ins);
        }

        ins.SocialInsuranceNo = Text.Clean(dto.SocialInsuranceNo, 20);
        ins.HealthInsuranceNo = Text.Clean(dto.HealthInsuranceNo, 25);
        ins.HospitalCode = Text.Clean(dto.HospitalCode, 50);
        ins.HospitalName = Text.Clean(dto.HospitalName, 200);
        ins.BookStatus = string.IsNullOrWhiteSpace(dto.BookStatus) ? "COMPANY_HOLDING" : dto.BookStatus.Trim().ToUpperInvariant();
        ins.CurrentInsuredSalary = dto.CurrentInsuredSalary;
        ins.IsParticipating = dto.IsParticipating;
        ins.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        _audit.Log("SocialInsurance", employeeId, isNew ? "Create" : "Update", new { emp.EmployeeCode, ins.SocialInsuranceNo, ins.IsParticipating }, companyId: emp.CompanyId);

        return Ok(new { message = "Cập nhật thông tin BHXH/BHYT thành công.", insurance = ins });
    }

    /// <summary>
    /// Danh sách biến động BHXH (Tăng, Giảm, Điều chỉnh lương...) theo tháng và trạng thái.
    /// </summary>
    [HttpGet("histories")]
    public async Task<IActionResult> GetHistories([FromQuery] int? companyId, [FromQuery] string? month, [FromQuery] string? status, [FromQuery] string? changeType, CancellationToken ct = default)
    {
        _access.EnsureStaffOrAbove();

        var q = from h in _db.InsuranceHistories.AsNoTracking()
                join e in _db.Employees.AsNoTracking() on h.EmployeeId equals e.Id
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                select new { History = h, Employee = e, Company = comp };

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(x => x.Employee.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(x => allowed.Contains(x.Employee.CompanyId));
        }

        if (!string.IsNullOrWhiteSpace(month)) q = q.Where(x => x.History.EffectiveMonth == month.Trim());
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(x => x.History.Status == status.Trim().ToUpperInvariant());
        if (!string.IsNullOrWhiteSpace(changeType)) q = q.Where(x => x.History.ChangeType == changeType.Trim().ToUpperInvariant());

        var list = await q.OrderByDescending(x => x.History.EffectiveMonth)
            .ThenByDescending(x => x.History.CreatedAt)
            .Select(x => new
            {
                x.History.Id,
                x.History.EmployeeId,
                EmployeeCode = x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.History.ChangeType,
                x.History.EffectiveMonth,
                x.History.SalaryAmount,
                x.History.Reason,
                x.History.Status,
                x.History.CreatedAt
            })
            .ToListAsync(ct);

        return Ok(list);
    }

    [HttpPost("histories")]
    public async Task<IActionResult> AddHistory([FromBody] SaveInsuranceHistoryDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var month = Text.Required(dto.EffectiveMonth, "Tháng biến động (YYYY-MM)", 7).Trim();
        var item = new InsuranceHistory
        {
            EmployeeId = dto.EmployeeId,
            ChangeType = dto.ChangeType.Trim().ToUpperInvariant(),
            EffectiveMonth = month,
            SalaryAmount = dto.SalaryAmount,
            Reason = Text.Clean(dto.Reason, 300),
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "APPROVED" : dto.Status.Trim().ToUpperInvariant(),
            CreatedAt = DateTime.UtcNow
        };

        _db.InsuranceHistories.Add(item);
        await _db.SaveChangesAsync(ct);
        _audit.Log("InsuranceHistory", item.Id, "AddHistory", new { emp.EmployeeCode, item.ChangeType, month }, companyId: emp.CompanyId);

        return Ok(new { message = "Ghi nhận biến động BHXH thành công.", history = item });
    }

    [HttpPut("histories/{id}/status")]
    public async Task<IActionResult> UpdateHistoryStatus(int id, [FromBody] UpdateHistoryStatusDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var item = await _db.InsuranceHistories.FirstOrDefaultAsync(h => h.Id == id, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy biến động bảo hiểm." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == item.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        item.Status = dto.Status.Trim().ToUpperInvariant();
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Cập nhật trạng thái biến động BHXH thành công.", history = item });
    }

    /// <summary>
    /// Quét tự động dữ liệu chấm công (DayResults) trong tháng: Phát hiện nhân viên nghỉ không lương (KL >= 14 ngày)
    /// để tự động tạo bản ghi gợi ý Báo giảm BHXH (DECREASE_UNPAID_LEAVE_14D) theo luật BHXH Việt Nam.
    /// </summary>
    [HttpPost("scan-monthly")]
    public async Task<IActionResult> ScanMonthlyAttendance([FromQuery] int? companyId, [FromQuery] string? month, CancellationToken ct = default)
    {
        _access.EnsureHR();

        if (string.IsNullOrWhiteSpace(month))
        {
            month = DateTime.Today.ToString("yyyy-MM");
        }
        else
        {
            month = month.Trim();
        }

        if (!DateTime.TryParseExact(month + "-01", "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var monthStart))
        {
            return BadRequest(new { message = "Định dạng tháng không hợp lệ (yêu cầu YYYY-MM)." });
        }

        var monthEnd = monthStart.AddMonths(1).AddDays(-1);

        var empQuery = _db.Employees.AsNoTracking().Where(e => (e.EndDate == null || e.EndDate >= DateTime.Today) && e.EmploymentStatus != "RESIGNED");
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            empQuery = empQuery.Where(e => e.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) empQuery = empQuery.Where(e => allowed.Contains(e.CompanyId));
        }

        var employees = await empQuery.ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();

        // Đếm số ngày KL trong tháng từ DayResults
        var klCounts = await _db.DayResults.AsNoTracking()
            .Where(r => empIds.Contains(r.EmployeeId) && r.Date >= monthStart && r.Date <= monthEnd && (r.Code == "KL" || r.AutoCode == "KL"))
            .GroupBy(r => r.EmployeeId)
            .Select(g => new { EmployeeId = g.Key, KlCount = g.Count() })
            .Where(x => x.KlCount >= 14)
            .ToListAsync(ct);

        var insurances = await _db.SocialInsurances.AsNoTracking()
            .Where(s => empIds.Contains(s.EmployeeId) && s.IsParticipating)
            .ToDictionaryAsync(s => s.EmployeeId, ct);

        var existingHistories = (await _db.InsuranceHistories.AsNoTracking()
            .Where(h => empIds.Contains(h.EmployeeId) && h.EffectiveMonth == month && h.ChangeType == "DECREASE")
            .Select(h => h.EmployeeId)
            .ToListAsync(ct)).ToHashSet();

        var createdSuggestions = new List<object>();

        foreach (var item in klCounts)
        {
            if (!insurances.TryGetValue(item.EmployeeId, out var ins)) continue; // Không tham gia BHXH thì bỏ qua
            if (existingHistories.Contains(item.EmployeeId)) continue; // Đã gợi ý rồi thì bỏ qua

            var emp = employees.FirstOrDefault(e => e.Id == item.EmployeeId);
            if (emp == null) continue;

            var newHist = new InsuranceHistory
            {
                EmployeeId = item.EmployeeId,
                ChangeType = "DECREASE",
                EffectiveMonth = month,
                SalaryAmount = ins.CurrentInsuredSalary,
                Reason = $"Nghỉ không lương {item.KlCount} ngày trong tháng {month} (KL >= 14 ngày - theo Khoản 3 Điều 85 Luật BHXH)",
                Status = "SUGGESTED",
                CreatedAt = DateTime.UtcNow
            };

            _db.InsuranceHistories.Add(newHist);
            createdSuggestions.Add(new
            {
                EmployeeId = emp.Id,
                emp.EmployeeCode,
                emp.FullName,
                KlDaysCount = item.KlCount,
                CurrentInsuredSalary = ins.CurrentInsuredSalary,
                Reason = newHist.Reason
            });
        }

        if (createdSuggestions.Count > 0)
        {
            await _db.SaveChangesAsync(ct);
        }

        int totalEmpCount = employees.Count;
        int flaggedTotal = klCounts.Count;
        int suggestionsCount = createdSuggestions.Count;

        return Ok(new
        {
            month,
            totalEmployeesChecked = totalEmpCount,
            flaggedCount = flaggedTotal,
            newSuggestionsCreated = suggestionsCount,
            suggestions = createdSuggestions
        });
    }
}