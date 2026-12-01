using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/position-requirements")]
[Route("api/v1/position-requirements")]
[Authorize]
public class PositionRequirementsController : ControllerBase
{
    private static readonly HashSet<string> Frequencies = new(StringComparer.Ordinal)
    {
        "DAILY", "WEEKLY", "MONTHLY", "PROJECT_BASED"
    };

    private static readonly HashSet<string> PriorityLevels = new(StringComparer.Ordinal)
    {
        "CORE", "SUPPORT"
    };

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public PositionRequirementsController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class SaveRequirementItemDto
    {
        public int? Id { get; set; }
        public int SortOrder { get; set; }
        public string RequirementTitle { get; set; } = "";
        public string? ExpectedOutcome { get; set; }
        public string Frequency { get; set; } = "DAILY";
        public string PriorityLevel { get; set; } = "CORE";
        public bool RequireDeliverableFile { get; set; }
        public bool NeedDirectorApproval { get; set; }
        public string? DefaultChecklistJson { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public class SavePositionRequirementProfileDto
    {
        public int CompanyId { get; set; }
        public int DepartmentId { get; set; }
        public int? PositionId { get; set; }
        public string? Summary { get; set; }
        public string? HiringSkills { get; set; }
        public bool IsActive { get; set; } = true;
        public List<SaveRequirementItemDto> Items { get; set; } = new();
    }

    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary([FromQuery] int companyId, [FromQuery] int departmentId, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        if (!await _db.Departments.AsNoTracking()
                .AnyAsync(department => department.Id == departmentId && department.CompanyId == companyId, ct))
            return BadRequest(new { message = "Bộ phận không thuộc hội sở đã chọn." });

        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile => profile.CompanyId == companyId && profile.DepartmentId == departmentId)
            .ToListAsync(ct);
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var counts = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => profileIds.Contains(item.ProfileId) && item.IsActive)
            .GroupBy(item => item.ProfileId)
            .Select(group => new { ProfileId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(group => group.ProfileId, group => group.Count, ct);

        return Ok(profiles.Select(profile => new
        {
            profile.PositionId,
            ItemCount = counts.TryGetValue(profile.Id, out var count) ? count : 0,
            profile.IsActive
        }));
    }

    [HttpGet]
    public async Task<IActionResult> GetProfile(
        [FromQuery] int companyId,
        [FromQuery] int departmentId,
        [FromQuery] int? positionId,
        CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);
        if (!await IsValidScope(companyId, departmentId, positionId, ct))
            return BadRequest(new { message = "Hội sở, bộ phận hoặc vị trí không hợp lệ." });

        var profile = await _db.PositionRequirementProfiles.AsNoTracking()
            .FirstOrDefaultAsync(p =>
                p.CompanyId == companyId &&
                p.DepartmentId == departmentId &&
                p.PositionId == positionId, ct);

        if (profile == null)
        {
            return Ok(new
            {
                id = (int?)null,
                companyId,
                departmentId,
                positionId,
                summary = (string?)null,
                hiringSkills = (string?)null,
                isActive = true,
                items = Array.Empty<object>()
            });
        }

        var items = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => item.ProfileId == profile.Id)
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(ct);

        return Ok(new
        {
            profile.Id,
            profile.CompanyId,
            profile.DepartmentId,
            profile.PositionId,
            profile.Summary,
            profile.HiringSkills,
            profile.IsActive,
            Items = items
        });
    }

    [HttpPost]
    public Task<IActionResult> CreateOrUpdate([FromBody] SavePositionRequirementProfileDto dto, CancellationToken ct)
        => SaveProfile(null, dto, ct);

    [HttpPut("{id:int}")]
    public Task<IActionResult> Update(int id, [FromBody] SavePositionRequirementProfileDto dto, CancellationToken ct)
        => SaveProfile(id, dto, ct);

    [HttpGet("effective-duties")]
    public async Task<IActionResult> GetEffectiveDuties([FromQuery] int employeeId, CancellationToken ct)
    {
        var employee = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        if (_access.User.IsEmployee() && !_access.User.IsStaffOrAbove())
        {
            var employeeCode = _access.User.GetEmployeeCode();
            if (string.IsNullOrWhiteSpace(employeeCode) ||
                !employee.EmployeeCode.Equals(employeeCode, StringComparison.OrdinalIgnoreCase))
                throw AppException.Forbidden("Bạn chỉ có quyền xem yêu cầu công việc của chính mình.");
        }
        else
        {
            _access.EnsureHR();
            await _access.EnsureCompanyAsync(employee.CompanyId, ct);
        }

        if (!employee.DepartmentId.HasValue)
            return Ok(new { employeeId, duties = Array.Empty<object>() });

        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile =>
                profile.CompanyId == employee.CompanyId &&
                profile.DepartmentId == employee.DepartmentId.Value &&
                profile.IsActive &&
                (profile.PositionId == null || profile.PositionId == employee.PositionId))
            .ToListAsync(ct);
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var sourceByProfileId = profiles.ToDictionary(
            profile => profile.Id,
            profile => profile.PositionId.HasValue ? "POSITION_SPECIFIC" : "DEPARTMENT_COMMON");
        var duties = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => profileIds.Contains(item.ProfileId) && item.IsActive)
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(ct);

        return Ok(new
        {
            employeeId,
            employee.CompanyId,
            employee.DepartmentId,
            employee.PositionId,
            Duties = duties
                .OrderBy(item => sourceByProfileId[item.ProfileId] == "DEPARTMENT_COMMON" ? 0 : 1)
                .ThenBy(item => item.SortOrder)
                .ThenBy(item => item.Id)
                .Select(item => new
            {
                item.Id,
                item.ProfileId,
                item.SortOrder,
                item.RequirementTitle,
                item.ExpectedOutcome,
                item.Frequency,
                item.PriorityLevel,
                item.RequireDeliverableFile,
                item.NeedDirectorApproval,
                item.DefaultChecklistJson,
                Source = sourceByProfileId[item.ProfileId]
            })
        });
    }

    private async Task<IActionResult> SaveProfile(int? id, SavePositionRequirementProfileDto dto, CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        if (!await IsValidScope(dto.CompanyId, dto.DepartmentId, dto.PositionId, ct))
            return BadRequest(new { message = "Hội sở, bộ phận hoặc vị trí không hợp lệ." });

        var submittedItems = dto.Items ?? new List<SaveRequirementItemDto>();
        var duplicateTitles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in submittedItems)
        {
            var title = Text.Required(item.RequirementTitle, "Tên yêu cầu công việc", 250);
            if (!duplicateTitles.Add(title))
                return BadRequest(new { message = $"Yêu cầu '{title}' bị lặp trong cùng một khung." });

            var frequency = item.Frequency?.Trim().ToUpperInvariant() ?? "";
            if (!Frequencies.Contains(frequency))
                return BadRequest(new { message = "Tần suất phải là DAILY, WEEKLY, MONTHLY hoặc PROJECT_BASED." });
            var priority = item.PriorityLevel?.Trim().ToUpperInvariant() ?? "";
            if (!PriorityLevels.Contains(priority))
                return BadRequest(new { message = "Mức độ phải là CORE hoặc SUPPORT." });
            if (!IsValidChecklistJson(item.DefaultChecklistJson))
                return BadRequest(new { message = $"Checklist mẫu của yêu cầu '{title}' phải là mảng JSON các chuỗi." });
        }

        PositionRequirementProfile? profile;
        if (id.HasValue)
        {
            profile = await _db.PositionRequirementProfiles
                .FirstOrDefaultAsync(p => p.Id == id.Value, ct);
            if (profile == null) return NotFound();
            if (profile.CompanyId != dto.CompanyId ||
                profile.DepartmentId != dto.DepartmentId ||
                profile.PositionId != dto.PositionId)
                return BadRequest(new { message = "Không thể chuyển khung yêu cầu sang hội sở, bộ phận hoặc vị trí khác." });
        }
        else
        {
            profile = await _db.PositionRequirementProfiles.FirstOrDefaultAsync(p =>
                p.CompanyId == dto.CompanyId &&
                p.DepartmentId == dto.DepartmentId &&
                p.PositionId == dto.PositionId, ct);
        }

        if (profile == null)
        {
            profile = new PositionRequirementProfile
            {
                CompanyId = dto.CompanyId,
                DepartmentId = dto.DepartmentId,
                PositionId = dto.PositionId,
                CreatedByUserId = _access.User.UserId()
            };
            _db.PositionRequirementProfiles.Add(profile);
        }

        profile.Summary = Text.Clean(dto.Summary, 500);
        profile.HiringSkills = Text.Clean(dto.HiringSkills, 1000);
        profile.IsActive = dto.IsActive;
        profile.UpdatedAt = DateTime.UtcNow;

        var existingItems = profile.Id == 0
            ? new List<PositionRequirementItem>()
            : await _db.PositionRequirementItems.Where(item => item.ProfileId == profile.Id).ToListAsync(ct);
        var submittedIds = submittedItems.Where(item => item.Id.HasValue).Select(item => item.Id!.Value).ToHashSet();
        if (submittedIds.Any(itemId => existingItems.All(item => item.Id != itemId)))
            return BadRequest(new { message = "Danh sách yêu cầu chứa mục không thuộc khung đang chỉnh sửa." });

        var removedItems = existingItems.Where(item => !submittedIds.Contains(item.Id)).ToList();
        if (removedItems.Count > 0)
        {
            var removedIds = removedItems.Select(item => item.Id).ToList();
            var referencedIds = await _db.Tasks.AsNoTracking()
                .Where(task => task.RequirementItemId.HasValue && removedIds.Contains(task.RequirementItemId.Value))
                .Select(task => task.RequirementItemId!.Value)
                .Union(_db.ProjectDeliverables.AsNoTracking()
                    .Where(deliverable => deliverable.RequirementItemId.HasValue && removedIds.Contains(deliverable.RequirementItemId.Value))
                    .Select(deliverable => deliverable.RequirementItemId!.Value))
                .Union(_db.CandidateInterviewScores.AsNoTracking()
                    .Where(score => score.RequirementItemId.HasValue && removedIds.Contains(score.RequirementItemId.Value))
                    .Select(score => score.RequirementItemId!.Value))
                .ToListAsync(ct);
            var referenced = new HashSet<int>(referencedIds);
            foreach (var item in removedItems)
            {
                if (referenced.Contains(item.Id))
                    item.IsActive = false;
                else
                    _db.PositionRequirementItems.Remove(item);
            }
        }

        foreach (var dtoItem in submittedItems)
        {
            var item = dtoItem.Id.HasValue
                ? existingItems.First(existing => existing.Id == dtoItem.Id.Value)
                : new PositionRequirementItem { ProfileId = profile.Id, Profile = profile };
            item.SortOrder = dtoItem.SortOrder;
            item.RequirementTitle = Text.Required(dtoItem.RequirementTitle, "Tên yêu cầu công việc", 250);
            item.ExpectedOutcome = Text.Clean(dtoItem.ExpectedOutcome, 500);
            item.Frequency = dtoItem.Frequency.Trim().ToUpperInvariant();
            item.PriorityLevel = dtoItem.PriorityLevel.Trim().ToUpperInvariant();
            item.RequireDeliverableFile = dtoItem.RequireDeliverableFile;
            item.NeedDirectorApproval = dtoItem.NeedDirectorApproval;
            item.DefaultChecklistJson = Text.Clean(dtoItem.DefaultChecklistJson, 4000);
            item.IsActive = dtoItem.IsActive;
            if (!dtoItem.Id.HasValue)
                _db.PositionRequirementItems.Add(item);
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("PositionRequirementProfile", profile.Id, "Save", new
        {
            profile.DepartmentId,
            profile.PositionId,
            RequirementCount = submittedItems.Count
        }, companyId: profile.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { id = profile.Id, message = "Đã lưu khung yêu cầu công việc." });
    }

    private async Task<bool> IsValidScope(int companyId, int departmentId, int? positionId, CancellationToken ct)
    {
        if (!await _db.Departments.AsNoTracking()
                .AnyAsync(department => department.Id == departmentId && department.CompanyId == companyId, ct))
            return false;
        if (!positionId.HasValue) return true;

        return await _db.JobPositions.AsNoTracking()
            .AnyAsync(position =>
                position.Id == positionId.Value &&
                position.CompanyId == companyId &&
                position.DepartmentId == departmentId, ct);
    }

    private static bool IsValidChecklistJson(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        try
        {
            using var document = JsonDocument.Parse(value);
            return document.RootElement.ValueKind == JsonValueKind.Array &&
                   document.RootElement.EnumerateArray().All(item =>
                       item.ValueKind == JsonValueKind.String &&
                       !string.IsNullOrWhiteSpace(item.GetString()));
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
