using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/career-histories")]
[Route("api/hrm/career-histories")]
[Authorize]
public class CareerHistoriesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public CareerHistoriesController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class SaveCareerHistoryDto
    {
        public int EmployeeId { get; set; }
        public string EventType { get; set; } = "PROMOTION"; // ONBOARDING, TRANSFER, PROMOTION, SALARY_CHANGE, REWARD, DISCIPLINE, RESIGNATION
        public DateTime EffectiveDate { get; set; }
        public int? ToCompanyId { get; set; }
        public int? ToDepartmentId { get; set; }
        public string? ToPositionTitle { get; set; }
        public decimal? OldSalary { get; set; }
        public decimal? NewSalary { get; set; }
        public string? DecisionNumber { get; set; }
        public string? Description { get; set; }
        public string? AttachmentUrl { get; set; }
    }

    [HttpGet("employee/{employeeId}")]
    public async Task<IActionResult> GetByEmployee(int employeeId, CancellationToken ct)
    {
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        if (_access.User.IsEmployee() && !_access.User.IsStaffOrAbove())
        {
            var myEmpCode = _access.User.GetEmployeeCode();
            if (string.IsNullOrEmpty(myEmpCode) || !emp.EmployeeCode.Equals(myEmpCode, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.Forbidden("Bạn chỉ có quyền xem quá trình công tác của chính mình.");
            }
        }
        else
        {
            await _access.EnsureCompanyAsync(emp.CompanyId, ct);
        }

        var items = await _db.CareerHistories.AsNoTracking()
            .Where(c => c.EmployeeId == employeeId)
            .OrderByDescending(c => c.EffectiveDate)
            .ThenByDescending(c => c.CreatedAt)
            .ToListAsync(ct);

        var compIds = items.SelectMany(x => new[] { x.FromCompanyId, x.ToCompanyId }).Where(x => x.HasValue).Select(x => x!.Value).Distinct().ToList();
        var comps = await _db.Companies.AsNoTracking().Where(c => compIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        bool isSelfEmployee = _access.User.IsEmployee() && !_access.User.IsStaffOrAbove();
        bool canViewDetailedSalary = _access.IsDirectorOrAdmin || isSelfEmployee;

        var result = items.Select(x => new
        {
            x.Id,
            x.EmployeeId,
            x.EventType,
            x.EffectiveDate,
            x.FromCompanyId,
            FromCompanyName = x.FromCompanyId.HasValue && comps.TryGetValue(x.FromCompanyId.Value, out var fcn) ? fcn : null,
            x.ToCompanyId,
            ToCompanyName = x.ToCompanyId.HasValue && comps.TryGetValue(x.ToCompanyId.Value, out var tcn) ? tcn : null,
            x.FromPositionTitle,
            x.ToPositionTitle,
            OldSalary = canViewDetailedSalary ? x.OldSalary : (decimal?)null,
            NewSalary = canViewDetailedSalary ? x.NewSalary : (decimal?)null,
            x.DecisionNumber,
            x.Description,
            x.AttachmentUrl,
            x.CreatedAt
        });

        return Ok(result);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveCareerHistoryDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        if (!_access.IsDirectorOrAdmin && (dto.OldSalary.HasValue || dto.NewSalary.HasValue))
        {
            throw AppException.Forbidden("Tài khoản HR không có quyền nhập hoặc chỉnh sửa lương chi tiết của nhân viên.");
        }
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var eventType = dto.EventType.Trim().ToUpperInvariant();
        var item = new CareerHistory
        {
            EmployeeId = dto.EmployeeId,
            EventType = eventType,
            EffectiveDate = dto.EffectiveDate.Date,
            FromCompanyId = emp.CompanyId,
            ToCompanyId = dto.ToCompanyId ?? emp.CompanyId,
            FromPositionTitle = emp.PositionTitle,
            ToPositionTitle = Text.Clean(dto.ToPositionTitle, 150) ?? emp.PositionTitle,
            OldSalary = dto.OldSalary,
            NewSalary = dto.NewSalary,
            DecisionNumber = Text.Clean(dto.DecisionNumber, 50),
            Description = Text.Required(dto.Description, "Nội dung quyết định", 1000),
            AttachmentUrl = dto.AttachmentUrl,
            CreatedByUserId = _access.User.UserId(),
            CreatedAt = DateTime.UtcNow
        };

        // Nếu là Điều chuyển chi nhánh (TRANSFER)
        if (eventType == "TRANSFER" && dto.ToCompanyId.HasValue && dto.ToCompanyId.Value != emp.CompanyId)
        {
            var targetComp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == dto.ToCompanyId.Value, ct);
            if (targetComp == null) return BadRequest(new { message = "Cơ sở chuyển đến không tồn tại." });

            emp.CompanyId = dto.ToCompanyId.Value;
            if (dto.ToDepartmentId.HasValue) emp.DepartmentId = dto.ToDepartmentId.Value;
            if (dto.ToPositionTitle is not null) emp.PositionTitle = Text.Clean(dto.ToPositionTitle, 150);

            // Ghi nhận phân công cơ sở mới
            var hasAssign = await _db.EmployeeBranchAssignments.AnyAsync(a => a.EmployeeCode == emp.EmployeeCode && a.BranchCode == targetComp.Code, ct);
            if (!hasAssign)
            {
                _db.EmployeeBranchAssignments.Add(new EmployeeBranchAssignment
                {
                    CompanyId = dto.ToCompanyId.Value,
                    EmployeeCode = emp.EmployeeCode,
                    BranchCode = targetComp.Code,
                    IsPrimary = true,
                    FromDate = dto.EffectiveDate.Date
                });
            }
        }
        // Nếu là Bổ nhiệm / Thăng chức (PROMOTION)
        else if (eventType == "PROMOTION" && dto.ToPositionTitle is not null)
        {
            emp.PositionTitle = Text.Clean(dto.ToPositionTitle, 150);
            if (dto.ToDepartmentId.HasValue) emp.DepartmentId = dto.ToDepartmentId.Value;
        }

        _db.CareerHistories.Add(item);
        await _db.SaveChangesAsync(ct);

        _audit.Log("CareerHistory", item.Id, "CreateCareerEvent", new { emp.EmployeeCode, eventType, item.DecisionNumber }, companyId: emp.CompanyId);

        return Ok(new { message = "Lưu sự kiện công tác thành công.", history = item });
    }
}