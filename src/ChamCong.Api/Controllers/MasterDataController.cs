using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Engine;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/companies/{companyId}")]
[Authorize]
public class MasterDataController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public MasterDataController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    // ==========================================
    // 1. DEPARTMENTS (Bộ phận)
    // ==========================================
    public record DepartmentDto(int Id, int CompanyId, string Name, int SortOrder, bool IsManagementDepartment = false);
    public record SaveDepartmentDto(string Name, int SortOrder, bool? IsManagementDepartment = null);

    [HttpGet("departments")]
    [HttpGet("/api/departments")]
    [HttpGet("/api/v1/departments")]
    public async Task<IActionResult> GetDepartments([FromRoute] int? companyId, [FromQuery(Name = "companyId")] int? queryCompanyId, CancellationToken ct)
    {
        var compId = companyId ?? queryCompanyId;
        var q = _db.Departments.AsNoTracking();

        if (_access.User.IsStaffOrAbove())
        {
            var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
            if (compId.HasValue && compId.Value > 0)
            {
                await _access.EnsureCompanyAsync(compId.Value, ct);
                q = q.Where(d => d.CompanyId == compId.Value);
            }
            else if (allowedCompanies != null)
            {
                q = q.Where(d => allowedCompanies.Contains(d.CompanyId));
            }
        }
        else
        {
            // Cho phép nhân viên (Trưởng bộ phận / Phòng Quản Lý / Chủ dự án) đọc danh mục phòng ban thuộc đúng Hội sở mình
            var emp = await _access.GetCurrentEmployeeAsync(compId, false, ct);
            if (emp == null) return Ok(Array.Empty<DepartmentDto>());
            q = q.Where(d => d.CompanyId == emp.CompanyId);
        }

        var list = await q
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Name)
            .Select(d => new DepartmentDto(d.Id, d.CompanyId, d.Name, d.SortOrder, d.IsManagementDepartment))
            .ToListAsync(ct);
        return Ok(list);
    }

    [HttpPost("departments")]
    public async Task<IActionResult> CreateDepartment(int companyId, [FromBody] SaveDepartmentDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var name = Text.Required(dto.Name, "Tên bộ phận", 100);

        if (dto.IsManagementDepartment == true && !_access.IsDirectorOrAdmin)
            return StatusCode(403, new { message = "Chỉ Quản trị viên (Admin) hoặc Ban Giám Đốc (Director) mới được đánh dấu Phòng Ban Quản Lý." });

        if (await _db.Departments.AnyAsync(d => d.CompanyId == companyId && d.Name == name, ct))
        {
            return BadRequest(new { message = $"Bộ phận '{name}' đã tồn tại trong hội sở." });
        }

        var dept = new Department
        {
            CompanyId = companyId,
            Name = name,
            SortOrder = dto.SortOrder,
            IsManagementDepartment = _access.IsDirectorOrAdmin && dto.IsManagementDepartment == true
        };
        _db.Departments.Add(dept);
        await _db.SaveChangesAsync(ct);

        _audit.Log("Department", dept.Id, "Create", new { name, sortOrder = dto.SortOrder, dept.IsManagementDepartment }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new DepartmentDto(dept.Id, dept.CompanyId, dept.Name, dept.SortOrder, dept.IsManagementDepartment));
    }

    [HttpPut("departments/{id}")]
    public async Task<IActionResult> UpdateDepartment(int companyId, int id, [FromBody] SaveDepartmentDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var dept = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id && d.CompanyId == companyId, ct);
        if (dept == null) return NotFound();

        if (dto.IsManagementDepartment.HasValue &&
            dto.IsManagementDepartment.Value != dept.IsManagementDepartment &&
            !_access.IsDirectorOrAdmin)
        {
            return StatusCode(403, new { message = "Chỉ Quản trị viên (Admin) hoặc Ban Giám Đốc (Director) mới được thay đổi trạng thái Phòng Ban Quản Lý." });
        }

        var name = Text.Required(dto.Name, "Tên bộ phận", 100);
        if (await _db.Departments.AnyAsync(d => d.CompanyId == companyId && d.Name == name && d.Id != id, ct))
        {
            return BadRequest(new { message = $"Bộ phận '{name}' đã tồn tại trong hội sở." });
        }

        dept.Name = name;
        dept.SortOrder = dto.SortOrder;
        if (_access.IsDirectorOrAdmin && dto.IsManagementDepartment.HasValue)
            dept.IsManagementDepartment = dto.IsManagementDepartment.Value;

        _audit.Log("Department", dept.Id, "Update", new { name, sortOrder = dto.SortOrder, dept.IsManagementDepartment }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new DepartmentDto(dept.Id, dept.CompanyId, dept.Name, dept.SortOrder, dept.IsManagementDepartment));
    }

    [HttpDelete("departments/{id}")]
    public async Task<IActionResult> DeleteDepartment(int companyId, int id, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var dept = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id && d.CompanyId == companyId, ct);
        if (dept == null) return NotFound();

        if (await _db.Employees.AnyAsync(e => e.DepartmentId == id, ct))
        {
            return BadRequest(new { message = "Không thể xóa bộ phận đang có nhân viên trực thuộc." });
        }
        if (await _db.JobPositions.AnyAsync(p => p.DepartmentId == id, ct))
        {
            return BadRequest(new { message = "Không thể xóa bộ phận đang có vị trí trong danh mục. Hãy xóa hoặc gộp các vị trí trước." });
        }
        if (await _db.PositionRequirementProfiles.AnyAsync(profile => profile.DepartmentId == id, ct))
        {
            return BadRequest(new { message = "Không thể xóa bộ phận đang có khung yêu cầu công việc." });
        }

        _db.Departments.Remove(dept);
        _audit.Log("Department", dept.Id, "Delete", $"Xóa bộ phận '{dept.Name}'", companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã xóa bộ phận." });
    }

    // ==========================================
    // 2. EMPLOYEE GROUPS (Khối nhân viên)
    // ==========================================
    public record EmployeeGroupDto(int Id, int CompanyId, string Code, string Name, bool IsDefault);
    public record SaveEmployeeGroupDto(string Code, string Name);

    [HttpGet("groups")]
    public async Task<IActionResult> GetGroups(int companyId, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        await _access.EnsureCompanyAsync(companyId, ct);
        var list = await _db.EmployeeGroups
            .AsNoTracking()
            .Where(g => g.CompanyId == companyId)
            .OrderBy(g => g.Id)
            .Select(g => new EmployeeGroupDto(g.Id, g.CompanyId, g.Code, g.Name, g.IsDefault))
            .ToListAsync(ct);
        return Ok(list);
    }

    [HttpPost("groups")]
    public async Task<IActionResult> CreateGroup(int companyId, [FromBody] SaveEmployeeGroupDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        var code = Text.Required(dto.Code, "Mã khối", 20).ToUpperInvariant();
        var name = Text.Required(dto.Name, "Tên khối", 100);

        if (await _db.EmployeeGroups.AnyAsync(g => g.CompanyId == companyId && g.Code == code, ct))
        {
            return BadRequest(new { message = $"Mã khối '{code}' đã tồn tại trong hội sở." });
        }

        var grp = new EmployeeGroup
        {
            CompanyId = companyId,
            Code = code,
            Name = name,
            IsDefault = false
        };
        _db.EmployeeGroups.Add(grp);
        await _db.SaveChangesAsync(ct);

        _audit.Log("EmployeeGroup", grp.Id, "Create", new { code, name }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new EmployeeGroupDto(grp.Id, grp.CompanyId, grp.Code, grp.Name, grp.IsDefault));
    }

    // ==========================================
    // 3. ATTENDANCE CODES (Bảng quy chuẩn mã ký hiệu)
    // ==========================================
    public record AttendanceCodeDto(
        int Id,
        int CompanyId,
        string Code,
        string Name,
        decimal WorkValue,
        decimal HolidayValue,
        decimal AnnualLeaveValue,
        decimal PaidLeaveValue,
        byte FundType,
        decimal FundDeduct,
        bool IsHalfLeave,
        string? Color,
        int SortOrder,
        bool IsSystem,
        string? Condition);

    public record SaveAttendanceCodeDto(
        string? Code,
        string Name,
        decimal WorkValue,
        decimal HolidayValue,
        decimal AnnualLeaveValue,
        decimal PaidLeaveValue,
        byte FundType,
        decimal FundDeduct,
        bool IsHalfLeave,
        string? Color,
        int SortOrder,
        string? Condition);

    [HttpGet("codes")]
    public async Task<IActionResult> GetCodes(int companyId, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        await _access.EnsureCompanyAsync(companyId, ct);
        var list = await _db.AttendanceCodes
            .AsNoTracking()
            .Where(c => c.CompanyId == companyId)
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.Id)
            .Select(c => new AttendanceCodeDto(
                c.Id, c.CompanyId, c.Code, c.Name, c.WorkValue, c.HolidayValue,
                c.AnnualLeaveValue, c.PaidLeaveValue, c.FundType, c.FundDeduct,
                c.IsHalfLeave, c.Color, c.SortOrder, c.IsSystem, c.Condition))
            .ToListAsync(ct);
        return Ok(list);
    }

    [HttpPost("codes")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> CreateCode(int companyId, [FromBody] SaveAttendanceCodeDto dto, CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);
        var codeText = Text.Required(dto.Code, "Mã ký hiệu", 20);
        var name = Text.Required(dto.Name, "Tên mã ký hiệu", 150);

        if (dto.WorkValue < 0 || dto.HolidayValue < 0 || dto.AnnualLeaveValue < 0 || dto.PaidLeaveValue < 0 || dto.FundDeduct < 0)
        {
            return BadRequest(new { message = "Các giá trị công và ngày trừ quỹ không được nhỏ hơn 0." });
        }

        var normalizedUpper = codeText.ToUpperInvariant();
        if (await _db.AttendanceCodes.AnyAsync(c => c.CompanyId == companyId && c.Code.ToUpper() == normalizedUpper, ct))
        {
            return BadRequest(new { message = $"Mã ký hiệu '{codeText}' đã tồn tại trong hội sở." });
        }

        var entity = new AttendanceCode
        {
            CompanyId = companyId,
            Code = codeText,
            Name = name,
            WorkValue = dto.WorkValue,
            HolidayValue = dto.HolidayValue,
            AnnualLeaveValue = dto.AnnualLeaveValue,
            PaidLeaveValue = dto.PaidLeaveValue,
            FundType = dto.FundType,
            FundDeduct = dto.FundDeduct,
            IsHalfLeave = dto.IsHalfLeave,
            Color = Text.Clean(dto.Color?.TrimStart('#'), 10),
            SortOrder = dto.SortOrder,
            IsSystem = false,
            Condition = Text.Clean(dto.Condition, 500)
        };

        _db.AttendanceCodes.Add(entity);
        await _db.SaveChangesAsync(ct);

        _audit.Log("AttendanceCode", entity.Id, "Create", new { code = entity.Code, name, entity.Color }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new AttendanceCodeDto(
            entity.Id, entity.CompanyId, entity.Code, entity.Name, entity.WorkValue, entity.HolidayValue,
            entity.AnnualLeaveValue, entity.PaidLeaveValue, entity.FundType, entity.FundDeduct,
            entity.IsHalfLeave, entity.Color, entity.SortOrder, entity.IsSystem, entity.Condition));
    }

    [HttpPut("codes/{id}")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> UpdateCode(int companyId, int id, [FromBody] SaveAttendanceCodeDto dto, CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);
        var code = await _db.AttendanceCodes.FirstOrDefaultAsync(c => c.Id == id && c.CompanyId == companyId, ct);
        if (code == null) return NotFound();

        var oldCode = code.Code;
        var newCode = dto.Code is null ? oldCode : Text.Required(dto.Code, "Mã ký hiệu", 20);
        var name = Text.Required(dto.Name, "Tên mã ký hiệu", 150);

        if (dto.WorkValue < 0 || dto.HolidayValue < 0 || dto.AnnualLeaveValue < 0 || dto.PaidLeaveValue < 0 || dto.FundDeduct < 0)
        {
            return BadRequest(new { message = "Các giá trị công và ngày trừ quỹ không được nhỏ hơn 0." });
        }

        if (!string.Equals(oldCode, newCode, StringComparison.OrdinalIgnoreCase))
        {
            var newUpper = newCode.ToUpperInvariant();
            if (await _db.AttendanceCodes.AnyAsync(c => c.CompanyId == companyId && c.Id != id && c.Code.ToUpper() == newUpper, ct))
            {
                return BadRequest(new { message = $"Mã ký hiệu '{newCode}' đã tồn tại trong hội sở." });
            }
        }

        if (!string.Equals(oldCode, newCode, StringComparison.Ordinal))
        {
            code.Code = newCode;

            var calDays = await _db.CalendarDays
                .Where(c => c.CompanyId == companyId && c.CompanyOffCode == oldCode)
                .ToListAsync(ct);
            foreach (var c in calDays) c.CompanyOffCode = newCode;

            var leaveReqs = await _db.LeaveRequests
                .Where(l => l.CompanyId == companyId && l.Code == oldCode)
                .ToListAsync(ct);
            foreach (var l in leaveReqs) l.Code = newCode;

            var empReqs = await _db.EmployeeRequests
                .Where(r => r.CompanyId == companyId && r.LeaveCode == oldCode)
                .ToListAsync(ct);
            foreach (var r in empReqs) r.LeaveCode = newCode;

            var periodIds = await _db.Periods
                .Where(p => p.CompanyId == companyId)
                .Select(p => p.Id)
                .ToListAsync(ct);
            if (periodIds.Count > 0)
            {
                var dayResults = await _db.DayResults
                    .Where(r => periodIds.Contains(r.PeriodId) && (r.Code == oldCode || r.AutoCode == oldCode))
                    .ToListAsync(ct);
                foreach (var r in dayResults)
                {
                    if (r.Code == oldCode) r.Code = newCode;
                    if (r.AutoCode == oldCode) r.AutoCode = newCode;
                }

                var backups = await _db.DayResultManualBackups
                    .Where(b => periodIds.Contains(b.PeriodId) && b.Code == oldCode)
                    .ToListAsync(ct);
                foreach (var b in backups) b.Code = newCode;
            }

            if (!string.Equals(oldCode, "ACCRUAL", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(oldCode, "OPENING", StringComparison.OrdinalIgnoreCase))
            {
                var companyEmpIds = await _db.Employees
                    .Where(e => e.CompanyId == companyId)
                    .Select(e => e.Id)
                    .ToListAsync(ct);
                if (companyEmpIds.Count > 0)
                {
                    var ledgerEntries = await _db.LeaveLedger
                        .Where(l => companyEmpIds.Contains(l.EmployeeId) && l.Code == oldCode)
                        .ToListAsync(ct);
                    foreach (var l in ledgerEntries) l.Code = newCode;
                }
            }
        }

        code.Name = name;
        code.WorkValue = dto.WorkValue;
        code.HolidayValue = dto.HolidayValue;
        code.AnnualLeaveValue = dto.AnnualLeaveValue;
        code.PaidLeaveValue = dto.PaidLeaveValue;
        code.FundType = dto.FundType;
        code.FundDeduct = dto.FundDeduct;
        code.IsHalfLeave = dto.IsHalfLeave;
        code.Color = Text.Clean(dto.Color?.TrimStart('#'), 10);
        code.SortOrder = dto.SortOrder;
        code.Condition = Text.Clean(dto.Condition, 500);

        _audit.Log("AttendanceCode", code.Id, "Update", new { oldCode, code = code.Code, name, color = code.Color }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Cập nhật mã ký hiệu thành công.", code = new AttendanceCodeDto(
            code.Id, code.CompanyId, code.Code, code.Name, code.WorkValue, code.HolidayValue,
            code.AnnualLeaveValue, code.PaidLeaveValue, code.FundType, code.FundDeduct,
            code.IsHalfLeave, code.Color, code.SortOrder, code.IsSystem, code.Condition) });
    }

    [HttpDelete("codes/{id}")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> DeleteCode(int companyId, int id, CancellationToken ct)
    {
        await _access.EnsureCompanyAsync(companyId, ct);
        var code = await _db.AttendanceCodes.FirstOrDefaultAsync(c => c.Id == id && c.CompanyId == companyId, ct);
        if (code == null) return NotFound();

        var codeValue = code.Code;
        var periodIds = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == companyId)
            .Select(p => p.Id)
            .ToListAsync(ct);

        bool inUse = (periodIds.Count > 0 && await _db.DayResults.AnyAsync(r => periodIds.Contains(r.PeriodId) && (r.Code == codeValue || r.AutoCode == codeValue), ct))
                  || await _db.LeaveRequests.AnyAsync(l => l.CompanyId == companyId && l.Code == codeValue, ct)
                  || await _db.EmployeeRequests.AnyAsync(r => r.CompanyId == companyId && r.LeaveCode == codeValue, ct)
                  || await _db.CalendarDays.AnyAsync(c => c.CompanyId == companyId && c.CompanyOffCode == codeValue, ct);

        if (inUse)
        {
            return BadRequest(new { message = $"Mã ký hiệu '{codeValue}' đang được sử dụng trong dữ liệu chấm công, lịch hoặc đơn nghỉ phép của hội sở nên không thể xóa. Bạn có thể sửa mã hoặc tên ký hiệu thay thế." });
        }

        _db.AttendanceCodes.Remove(code);
        _audit.Log("AttendanceCode", id, "Delete", new { code = codeValue, name = code.Name }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = $"Đã xóa mã ký hiệu '{codeValue}' thành công." });
    }
}
