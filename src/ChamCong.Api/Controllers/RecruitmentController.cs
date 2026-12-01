using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/recruitment")]
[Route("api/v1/recruitment")]
[Authorize]
public class RecruitmentController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public RecruitmentController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet("open-positions")]
    public async Task<IActionResult> GetOpenPositions([FromQuery] int? companyId, CancellationToken ct)
    {
        _access.EnsureHR();
        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
        }

        var query = _db.JobPositions.AsNoTracking().Where(position => position.IsActive);
        if (companyId.HasValue)
            query = query.Where(position => position.CompanyId == companyId.Value);
        else if (allowedCompanies != null)
            query = query.Where(position => allowedCompanies.Contains(position.CompanyId));

        var positions = await query
            .OrderBy(position => position.CompanyId)
            .ThenBy(position => position.DepartmentId)
            .ThenBy(position => position.Title)
            .ToListAsync(ct);
        var positionIds = positions.Select(position => position.Id).ToList();
        var today = DateTime.Today;
        var employeeCounts = await _db.Employees.AsNoTracking()
            .Where(employee => employee.PositionId.HasValue &&
                positionIds.Contains(employee.PositionId.Value) &&
                employee.StartDate <= today &&
                (!employee.EndDate.HasValue || employee.EndDate.Value >= today) &&
                employee.EmploymentStatus != "RESIGNED" &&
                employee.EmploymentStatus != "SUSPENDED")
            .GroupBy(employee => employee.PositionId!.Value)
            .Select(group => new { PositionId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(group => group.PositionId, group => group.Count, ct);
        var companyNames = await _db.Companies.AsNoTracking()
            .Where(company => positions.Select(position => position.CompanyId).Contains(company.Id))
            .ToDictionaryAsync(company => company.Id, company => company.Name, ct);
        var departmentNames = await _db.Departments.AsNoTracking()
            .Where(department => positions.Select(position => position.DepartmentId).Contains(department.Id))
            .ToDictionaryAsync(department => department.Id, department => department.Name, ct);

        var openPositions = positions.Select(position =>
        {
            var currentCount = employeeCounts.GetValueOrDefault(position.Id);
            return new
            {
                position.Id,
                position.CompanyId,
                CompanyName = companyNames.GetValueOrDefault(position.CompanyId, ""),
                position.DepartmentId,
                DepartmentName = departmentNames.GetValueOrDefault(position.DepartmentId, ""),
                position.Code,
                position.Title,
                position.HeadcountQuota,
                CurrentCount = currentCount,
                ShortageCount = Math.Max(0, position.HeadcountQuota - currentCount)
            };
        }).Where(position => position.ShortageCount > 0);

        return Ok(openPositions);
    }

    [HttpGet("generate-jd/{positionId:int}")]
    public async Task<IActionResult> GenerateJobDescription(int positionId, CancellationToken ct)
    {
        _access.EnsureHR();
        var position = await _db.JobPositions.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == positionId && item.IsActive, ct);
        if (position == null) return NotFound(new { message = "Không tìm thấy vị trí tuyển dụng đang hoạt động." });
        await _access.EnsureCompanyAsync(position.CompanyId, ct);
        var company = await _db.Companies.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == position.CompanyId, ct);
        var department = await _db.Departments.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == position.DepartmentId, ct);
        if (company == null || department == null)
            return BadRequest(new { message = "Vị trí thiếu thông tin hội sở hoặc bộ phận." });

        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile => profile.CompanyId == position.CompanyId &&
                profile.DepartmentId == position.DepartmentId &&
                profile.IsActive &&
                (profile.PositionId == null || profile.PositionId == position.Id))
            .ToListAsync(ct);
        profiles = profiles
            .OrderBy(profile => profile.PositionId == position.Id ? 0 : 1)
            .ToList();
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var items = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => profileIds.Contains(item.ProfileId) && item.IsActive)
            .OrderBy(item => item.PriorityLevel == "CORE" ? 0 : 1)
            .ThenBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(ct);
        var scopeByProfile = profiles.ToDictionary(
            profile => profile.Id,
            profile => profile.PositionId.HasValue ? "POSITION_SPECIFIC" : "DEPARTMENT_COMMON");

        return Ok(new
        {
            position.Id,
            position.Code,
            position.Title,
            position.HeadcountQuota,
            companyId = company.Id,
            companyName = company.Name,
            departmentId = department.Id,
            departmentName = department.Name,
            summary = profiles.Select(profile => profile.Summary).FirstOrDefault(value => !string.IsNullOrWhiteSpace(value)),
            hiringSkills = profiles.SelectMany(profile => (profile.HiringSkills ?? "")
                    .Split(new[] { '\r', '\n', ',', ';' }, StringSplitOptions.RemoveEmptyEntries))
                .Select(skill => skill.Trim())
                .Where(skill => skill.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList(),
            requirements = items.Select(item => new
            {
                item.Id,
                item.RequirementTitle,
                item.ExpectedOutcome,
                item.Frequency,
                item.PriorityLevel,
                Scope = scopeByProfile[item.ProfileId]
            })
        });
    }
}
