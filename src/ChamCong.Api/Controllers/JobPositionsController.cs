using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/job-positions")]
[Route("api/v1/job-positions")]
[Authorize]
public class JobPositionsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public JobPositionsController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class SaveJobPositionDto
    {
        public int CompanyId { get; set; }
        public int DepartmentId { get; set; }
        public int? ParentPositionId { get; set; }
        public string Code { get; set; } = "";
        public string Title { get; set; } = "";
        public int HeadcountQuota { get; set; } = 1;
        public bool IsActive { get; set; } = true;
    }

    public record MergeJobPositionsDto(int TargetPositionId, List<int> SourcePositionIds);

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] bool? activeOnly,
        CancellationToken ct)
    {
        var query =
            from position in _db.JobPositions.AsNoTracking()
            join company in _db.Companies.AsNoTracking() on position.CompanyId equals company.Id
            join department in _db.Departments.AsNoTracking() on position.DepartmentId equals department.Id
            join parent in _db.JobPositions.AsNoTracking() on position.ParentPositionId equals parent.Id into parentGrp
            from parentPosition in parentGrp.DefaultIfEmpty()
            select new
            {
                Position = position,
                CompanyName = company.Name,
                DepartmentName = department.Name,
                ParentPositionTitle = parentPosition != null ? parentPosition.Title : null
            };

        if (_access.User.IsStaffOrAbove())
        {
            if (companyId.HasValue)
            {
                await _access.EnsureCompanyAsync(companyId.Value, ct);
                query = query.Where(x => x.Position.CompanyId == companyId.Value);
            }
            else
            {
                var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
                if (allowedCompanies != null)
                    query = query.Where(x => allowedCompanies.Contains(x.Position.CompanyId));
            }
        }
        else
        {
            var emp = await _access.GetCurrentEmployeeAsync(companyId, false, ct);
            if (emp == null) return Ok(Array.Empty<object>());
            query = query.Where(x => x.Position.CompanyId == emp.CompanyId);
        }

        if (departmentId.HasValue)
            query = query.Where(x => x.Position.DepartmentId == departmentId.Value);
        if (activeOnly == true)
            query = query.Where(x => x.Position.IsActive);

        var rows = await query
            .OrderBy(x => x.CompanyName)
            .ThenBy(x => x.DepartmentName)
            .ThenBy(x => x.Position.Title)
            .ToListAsync(ct);
        var positionIds = rows.Select(x => x.Position.Id).ToList();
        var today = DateTime.Today;
        var headcounts = await _db.Employees.AsNoTracking()
            .Where(e => e.PositionId.HasValue &&
                        positionIds.Contains(e.PositionId.Value) &&
                        (!e.EndDate.HasValue || e.EndDate.Value >= today) &&
                        (e.EmploymentStatus == null || e.EmploymentStatus != "RESIGNED"))
            .GroupBy(e => e.PositionId!.Value)
            .Select(g => new { PositionId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.PositionId, x => x.Count, ct);
        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile => profile.PositionId.HasValue && positionIds.Contains(profile.PositionId.Value))
            .ToListAsync(ct);
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var requirementCounts = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => profileIds.Contains(item.ProfileId) && item.IsActive)
            .Join(_db.PositionRequirementProfiles.AsNoTracking(),
                item => item.ProfileId,
                profile => profile.Id,
                (item, profile) => new { profile.PositionId, item.Id })
            .Where(item => item.PositionId.HasValue)
            .GroupBy(item => item.PositionId!.Value)
            .Select(group => new { PositionId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.PositionId, x => x.Count, ct);

        return Ok(rows.Select(row => new
        {
            row.Position.Id,
            row.Position.CompanyId,
            row.CompanyName,
            row.Position.DepartmentId,
            row.DepartmentName,
            row.Position.ParentPositionId,
            row.ParentPositionTitle,
            row.Position.Code,
            row.Position.Title,
            row.Position.HeadcountQuota,
            CurrentCount = headcounts.TryGetValue(row.Position.Id, out var count) ? count : 0,
            RequirementCount = requirementCounts.TryGetValue(row.Position.Id, out var requirementCount) ? requirementCount : 0,
            HasRequirementProfile = profiles.Any(profile => profile.PositionId == row.Position.Id),
            row.Position.IsActive,
            row.Position.CreatedAt
        }));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveJobPositionDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(dto.CompanyId, ct);

        var code = Text.Required(dto.Code, "Mã vị trí", 50).Trim().ToUpperInvariant();
        var title = Text.Required(dto.Title, "Tên vị trí", 150).Trim();
        if (dto.HeadcountQuota < 0)
            return BadRequest(new { message = "Chỉ tiêu nhân sự không được nhỏ hơn 0." });

        if (!await _db.Departments.AnyAsync(d => d.Id == dto.DepartmentId && d.CompanyId == dto.CompanyId, ct))
            return BadRequest(new { message = "Bộ phận không thuộc hội sở đã chọn." });
        var parentPositionError = await ValidateParentPositionAsync(dto.CompanyId, dto.DepartmentId, dto.ParentPositionId, null, ct);
        if (parentPositionError != null)
            return BadRequest(new { message = parentPositionError });
        if (await _db.JobPositions.AnyAsync(p => p.CompanyId == dto.CompanyId && p.Code == code, ct))
            return Conflict(new { message = $"Mã vị trí '{code}' đã tồn tại trong hội sở." });
        if (await _db.JobPositions.AnyAsync(p =>
                p.CompanyId == dto.CompanyId &&
                p.DepartmentId == dto.DepartmentId &&
                p.Title.ToUpper() == title.ToUpper(), ct))
            return Conflict(new { message = "Tên vị trí này đã tồn tại trong bộ phận." });

        var position = new JobPosition
        {
            CompanyId = dto.CompanyId,
            DepartmentId = dto.DepartmentId,
            ParentPositionId = dto.ParentPositionId,
            Code = code,
            Title = title,
            HeadcountQuota = dto.HeadcountQuota,
            IsActive = dto.IsActive,
            CreatedAt = DateTime.UtcNow
        };
        _db.JobPositions.Add(position);
        await _db.SaveChangesAsync(ct);
        _audit.Log("JobPosition", position.Id, "Create", new { position.Code, position.Title }, companyId: position.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { id = position.Id, message = "Đã tạo vị trí." });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveJobPositionDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        var position = await _db.JobPositions.FirstOrDefaultAsync(p => p.Id == id && p.CompanyId == dto.CompanyId, ct);
        if (position == null) return NotFound();
        if (dto.DepartmentId != position.DepartmentId)
            return BadRequest(new { message = "Không thể chuyển vị trí sang bộ phận khác khi chỉnh sửa." });
        var parentPositionError = await ValidateParentPositionAsync(dto.CompanyId, dto.DepartmentId, dto.ParentPositionId, id, ct);
        if (parentPositionError != null)
            return BadRequest(new { message = parentPositionError });

        var code = Text.Required(dto.Code, "Mã vị trí", 50).Trim().ToUpperInvariant();
        var title = Text.Required(dto.Title, "Tên vị trí", 150).Trim();
        if (dto.HeadcountQuota < 0)
            return BadRequest(new { message = "Chỉ tiêu nhân sự không được nhỏ hơn 0." });

        if (await _db.JobPositions.AnyAsync(p => p.CompanyId == dto.CompanyId && p.Id != id && p.Code == code, ct))
            return Conflict(new { message = $"Mã vị trí '{code}' đã tồn tại trong hội sở." });
        if (await _db.JobPositions.AnyAsync(p =>
                p.CompanyId == dto.CompanyId &&
                p.DepartmentId == position.DepartmentId &&
                p.Id != id &&
                p.Title.ToUpper() == title.ToUpper(), ct))
            return Conflict(new { message = "Tên vị trí này đã tồn tại trong bộ phận." });

        var previousTitle = position.Title;
        position.Code = code;
        position.Title = title;
        position.ParentPositionId = dto.ParentPositionId;
        position.HeadcountQuota = dto.HeadcountQuota;
        position.IsActive = dto.IsActive;

        if (!string.Equals(previousTitle, title, StringComparison.Ordinal))
        {
            var employees = await _db.Employees.Where(e => e.PositionId == id).ToListAsync(ct);
            foreach (var employee in employees)
                employee.PositionTitle = title;
            var candidates = await _db.Candidates.Where(candidate => candidate.PositionId == id).ToListAsync(ct);
            foreach (var candidate in candidates)
                candidate.PositionTitle = title;
        }

        _audit.Log("JobPosition", position.Id, "Update", new { position.Code, position.Title }, companyId: position.CompanyId);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã cập nhật vị trí." });
    }

    [HttpPost("merge")]
    public async Task<IActionResult> Merge([FromBody] MergeJobPositionsDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var sourceIds = dto.SourcePositionIds?.Distinct().ToList() ?? new List<int>();
        if (sourceIds.Count == 0 || sourceIds.Contains(dto.TargetPositionId))
            return BadRequest(new { message = "Hãy chọn ít nhất một vị trí nguồn khác vị trí đích." });

        var target = await _db.JobPositions.FirstOrDefaultAsync(p => p.Id == dto.TargetPositionId, ct);
        if (target == null) return NotFound();
        await _access.EnsureCompanyAsync(target.CompanyId, ct);

        var sources = await _db.JobPositions
            .Where(p => sourceIds.Contains(p.Id))
            .ToListAsync(ct);
        if (sources.Count != sourceIds.Count)
            return NotFound(new { message = "Không tìm thấy đầy đủ các vị trí cần gộp." });
        if (sources.Any(p => p.CompanyId != target.CompanyId || p.DepartmentId != target.DepartmentId))
            return BadRequest(new { message = "Chỉ có thể gộp vị trí trong cùng hội sở và bộ phận." });

        var profileConflict = await ReassignRequirementProfilesAsync(sourceIds, target, ct);
        if (profileConflict != null)
            return Conflict(new { message = profileConflict });

        var employees = await _db.Employees
            .Where(e => e.PositionId.HasValue && sourceIds.Contains(e.PositionId.Value))
            .ToListAsync(ct);
        foreach (var employee in employees)
        {
            employee.PositionId = target.Id;
            employee.PositionTitle = target.Title;
        }
        var candidates = await _db.Candidates
            .Where(candidate => candidate.PositionId.HasValue && sourceIds.Contains(candidate.PositionId.Value))
            .ToListAsync(ct);
        foreach (var candidate in candidates)
        {
            candidate.PositionId = target.Id;
            candidate.PositionTitle = target.Title;
        }
        var childPositions = await _db.JobPositions
            .Where(position => sourceIds.Contains(position.ParentPositionId ?? 0) && position.Id != target.Id)
            .ToListAsync(ct);
        foreach (var child in childPositions)
            child.ParentPositionId = target.Id;
        if (target.ParentPositionId.HasValue && sourceIds.Contains(target.ParentPositionId.Value))
        {
            var nextParentId = sources
                .Where(source => source.Id == target.ParentPositionId.Value)
                .Select(source => source.ParentPositionId)
                .FirstOrDefault();
            target.ParentPositionId = nextParentId.HasValue && !sourceIds.Contains(nextParentId.Value)
                ? nextParentId
                : null;
        }

        _db.JobPositions.RemoveRange(sources);
        _audit.Log("JobPosition", target.Id, "Merge", new { SourcePositionIds = sourceIds }, companyId: target.CompanyId);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = $"Đã gộp {sources.Count} vị trí vào '{target.Title}'." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, [FromQuery] int? reassignToPositionId, CancellationToken ct)
    {
        _access.EnsureHR();
        var position = await _db.JobPositions.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (position == null) return NotFound();
        await _access.EnsureCompanyAsync(position.CompanyId, ct);

        var employees = await _db.Employees.Where(e => e.PositionId == id).ToListAsync(ct);
        var candidates = await _db.Candidates.Where(candidate => candidate.PositionId == id).ToListAsync(ct);
        var childPositions = await _db.JobPositions.Where(child => child.ParentPositionId == id).ToListAsync(ct);
        var hasRequirementProfile = await _db.PositionRequirementProfiles.AnyAsync(profile => profile.PositionId == id, ct);
        if ((employees.Count > 0 || candidates.Count > 0 || childPositions.Count > 0 || hasRequirementProfile) && !reassignToPositionId.HasValue)
            return Conflict(new { message = "Vị trí đang được nhân viên hoặc khung yêu cầu sử dụng. Hãy gộp hoặc chọn vị trí thay thế trước khi xóa." });

        if (reassignToPositionId.HasValue)
        {
            var target = await _db.JobPositions.FirstOrDefaultAsync(p =>
                p.Id == reassignToPositionId.Value &&
                p.CompanyId == position.CompanyId &&
                p.DepartmentId == position.DepartmentId, ct);
            if (target == null || target.Id == position.Id)
                return BadRequest(new { message = "Vị trí thay thế phải thuộc cùng hội sở và bộ phận." });

            var profileConflict = await ReassignRequirementProfilesAsync(new List<int> { id }, target, ct);
            if (profileConflict != null)
                return Conflict(new { message = profileConflict });

            foreach (var employee in employees)
            {
                employee.PositionId = target.Id;
                employee.PositionTitle = target.Title;
            }
            foreach (var candidate in candidates)
            {
                candidate.PositionId = target.Id;
                candidate.PositionTitle = target.Title;
            }
        }

        foreach (var child in childPositions)
            child.ParentPositionId = position.ParentPositionId;

        _db.JobPositions.Remove(position);
        _audit.Log("JobPosition", position.Id, "Delete", position.Code, companyId: position.CompanyId);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã xóa vị trí." });
    }

    private async Task<string?> ValidateParentPositionAsync(
        int companyId,
        int departmentId,
        int? parentPositionId,
        int? currentPositionId,
        CancellationToken ct)
    {
        if (!parentPositionId.HasValue) return null;

        var parent = await _db.JobPositions.AsNoTracking()
            .FirstOrDefaultAsync(position => position.Id == parentPositionId.Value, ct);
        if (parent == null || parent.CompanyId != companyId || parent.DepartmentId != departmentId)
            return "Chức danh cấp trên phải thuộc cùng hội sở và bộ phận.";
        if (parent.Id == currentPositionId)
            return "Một chức danh không thể báo cáo cho chính nó.";

        var visited = new HashSet<int>();
        var ancestorId = parent.ParentPositionId;
        while (ancestorId.HasValue)
        {
            if (ancestorId == currentPositionId)
                return "Không thể tạo vòng lặp trong sơ đồ chức danh.";
            if (!visited.Add(ancestorId.Value))
                return "Sơ đồ chức danh hiện có vòng lặp; hãy xử lý dữ liệu trước khi lưu.";
            ancestorId = await _db.JobPositions.AsNoTracking()
                .Where(position => position.Id == ancestorId.Value)
                .Select(position => position.ParentPositionId)
                .FirstOrDefaultAsync(ct);
        }

        return null;
    }

    private async Task<string?> ReassignRequirementProfilesAsync(
        List<int> sourcePositionIds,
        JobPosition target,
        CancellationToken ct)
    {
        var sourceProfiles = await _db.PositionRequirementProfiles
            .Where(profile => profile.PositionId.HasValue && sourcePositionIds.Contains(profile.PositionId.Value))
            .ToListAsync(ct);
        if (sourceProfiles.Count == 0) return null;

        var targetProfile = await _db.PositionRequirementProfiles
            .FirstOrDefaultAsync(profile => profile.PositionId == target.Id, ct);
        var allProfiles = sourceProfiles.ToList();
        if (targetProfile != null)
            allProfiles.Add(targetProfile);
        var profileIds = allProfiles.Select(profile => profile.Id).ToList();
        var items = await _db.PositionRequirementItems
            .Where(item => profileIds.Contains(item.ProfileId))
            .ToListAsync(ct);

        var duplicateTitles = items
            .GroupBy(item => item.RequirementTitle.Trim(), StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault(group => group.Count() > 1);
        if (duplicateTitles != null)
            return $"Không thể gộp khung yêu cầu vì có yêu cầu trùng tên '{duplicateTitles.Key}'. Hãy xử lý các yêu cầu này trước.";

        var summaries = allProfiles.Select(profile => profile.Summary?.Trim())
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var hiringSkills = allProfiles.Select(profile => profile.HiringSkills?.Trim())
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (summaries.Count > 1 || hiringSkills.Count > 1)
            return "Không thể gộp vì các khung có mô tả vai trò hoặc kỹ năng tuyển dụng khác nhau. Hãy hợp nhất nội dung trước.";

        var destination = targetProfile ?? sourceProfiles[0];
        destination.PositionId = target.Id;
        destination.Summary = summaries.FirstOrDefault();
        destination.HiringSkills = hiringSkills.FirstOrDefault();
        destination.UpdatedAt = DateTime.UtcNow;

        var profilesToRemove = sourceProfiles.Where(profile => profile.Id != destination.Id).ToList();
        foreach (var item in items.Where(item => profilesToRemove.Any(profile => profile.Id == item.ProfileId)))
        {
            item.ProfileId = destination.Id;
            item.Profile = destination;
        }
        if (profilesToRemove.Count > 0)
            _db.PositionRequirementProfiles.RemoveRange(profilesToRemove);

        return null;
    }
}
