using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/director/work-alignment")]
[Route("api/v1/director/work-alignment")]
[Authorize]
public class DirectorWorkAlignmentController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public DirectorWorkAlignmentController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    [HttpGet]
    public async Task<IActionResult> Get(
        [FromQuery] int companyId,
        [FromQuery] int? departmentId,
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        await _access.EnsureCompanyAsync(companyId, ct);
        var from = (fromDate ?? DateTime.Today.AddDays(-29)).Date;
        var to = (toDate ?? DateTime.Today).Date;
        if (from > to) return BadRequest(new { message = "Ngày bắt đầu không được sau ngày kết thúc." });

        var employeeQuery = _db.Employees.AsNoTracking()
            .Where(employee => employee.CompanyId == companyId &&
                employee.StartDate.Date <= to &&
                (!employee.EndDate.HasValue || employee.EndDate.Value.Date >= from) &&
                employee.EmploymentStatus != "RESIGNED");
        if (departmentId.HasValue)
            employeeQuery = employeeQuery.Where(employee => employee.DepartmentId == departmentId.Value);
        var employees = await employeeQuery.OrderBy(employee => employee.DepartmentId)
            .ThenBy(employee => employee.FullName)
            .ToListAsync(ct);

        var departmentIds = employees.Where(employee => employee.DepartmentId.HasValue)
            .Select(employee => employee.DepartmentId!.Value).Distinct().ToList();
        var positionsByEmployee = employees.Where(employee => employee.PositionId.HasValue)
            .Select(employee => employee.PositionId!.Value).Distinct().ToList();
        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile => profile.CompanyId == companyId &&
                profile.IsActive &&
                departmentIds.Contains(profile.DepartmentId) &&
                (profile.PositionId == null || positionsByEmployee.Contains(profile.PositionId.Value)))
            .ToListAsync(ct);
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var items = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => item.IsActive && profileIds.Contains(item.ProfileId))
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(ct);
        var profilesById = profiles.ToDictionary(profile => profile.Id);
        var requirementsByProfile = items.GroupBy(item => item.ProfileId)
            .ToDictionary(group => group.Key, group => group.ToList());

        var employeeIds = employees.Select(employee => employee.Id).ToList();
        var tasks = await _db.Tasks.AsNoTracking()
            .Where(task => employeeIds.Contains(task.AssigneeId) &&
                task.CreatedAt >= from && task.CreatedAt < to.AddDays(1) &&
                !task.IsTemplate)
            .ToListAsync(ct);
        var deliverables = await _db.ProjectDeliverables.AsNoTracking()
            .Where(item => item.ProjectId != 0 &&
                item.DueDate >= from && item.DueDate < to.AddDays(1) &&
                employeeIds.Contains(item.LeadEmployeeId))
            .ToListAsync(ct);
        var deliverableIds = tasks.Where(task => task.DeliverableId.HasValue)
            .Select(task => task.DeliverableId!.Value)
            .Concat(deliverables.Select(item => item.Id))
            .Distinct()
            .ToList();
        var linkedDeliverables = await _db.ProjectDeliverables.AsNoTracking()
            .Where(item => deliverableIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, ct);
        var departmentNames = await _db.Departments.AsNoTracking()
            .Where(department => departmentIds.Contains(department.Id))
            .ToDictionaryAsync(department => department.Id, department => department.Name, ct);

        var rows = employees.Select(employee =>
        {
            var effectiveProfiles = profiles.Where(profile =>
                profile.DepartmentId == employee.DepartmentId &&
                (profile.PositionId == null || profile.PositionId == employee.PositionId));
            var effectiveRequirements = effectiveProfiles
                .Where(profile => requirementsByProfile.ContainsKey(profile.Id))
                .SelectMany(profile => requirementsByProfile[profile.Id])
                .GroupBy(item => item.Id)
                .Select(group => group.First())
                .ToList();
            var employeeTasks = tasks.Where(task => task.AssigneeId == employee.Id).ToList();
            var employeeDeliverables = deliverables.Where(item => item.LeadEmployeeId == employee.Id).ToList();
            var coveredIds = new HashSet<int>();
            foreach (var task in employeeTasks)
            {
                if (task.RequirementItemId.HasValue)
                    coveredIds.Add(task.RequirementItemId.Value);
                else if (task.DeliverableId.HasValue &&
                    linkedDeliverables.TryGetValue(task.DeliverableId.Value, out var linked) &&
                    linked.RequirementItemId.HasValue)
                    coveredIds.Add(linked.RequirementItemId.Value);
            }
            foreach (var deliverable in employeeDeliverables)
                if (deliverable.RequirementItemId.HasValue)
                    coveredIds.Add(deliverable.RequirementItemId.Value);

            var coreWorkCount = employeeTasks.Count(task => task.RequirementItemId.HasValue ||
                task.DeliverableId.HasValue &&
                linkedDeliverables.TryGetValue(task.DeliverableId.Value, out var linked) &&
                linked.RequirementItemId.HasValue);
            var adhocWorkCount = employeeTasks.Count(task => !task.RequirementItemId.HasValue && !task.DeliverableId.HasValue);
            var totalWorkCount = coreWorkCount + adhocWorkCount;
            return new
            {
                employee.Id,
                employee.EmployeeCode,
                employee.FullName,
                employee.DepartmentId,
                DepartmentName = employee.DepartmentId.HasValue
                    ? departmentNames.GetValueOrDefault(employee.DepartmentId.Value, "")
                    : "",
                employee.PositionId,
                employee.PositionTitle,
                TotalEffectiveRequirements = effectiveRequirements.Count,
                CoveredRequirementsCount = effectiveRequirements.Count(item => coveredIds.Contains(item.Id)),
                MissingCoreRequirements = effectiveRequirements
                    .Where(item => item.PriorityLevel == "CORE" && !coveredIds.Contains(item.Id))
                    .Select(item => new { item.Id, item.RequirementTitle }),
                CoreWorkCount = coreWorkCount,
                AdhocWorkCount = adhocWorkCount,
                AlignmentRate = totalWorkCount == 0 ? 0m : Math.Round(coreWorkCount * 100m / totalWorkCount, 2)
            };
        }).ToList();

        var pendingQuery = from deliverable in _db.ProjectDeliverables.AsNoTracking()
                           join project in _db.Projects.AsNoTracking() on deliverable.ProjectId equals project.Id
                           where project.CompanyId == companyId && deliverable.Status == "SUBMITTED"
                           select new { Deliverable = deliverable, ProjectName = project.Name, ProjectCode = project.Code };
        if (departmentId.HasValue)
            pendingQuery = pendingQuery.Where(item => item.Deliverable.DepartmentId == departmentId.Value);
        var pending = await pendingQuery.OrderBy(item => item.Deliverable.DueDate)
            .Select(item => new
            {
                item.Deliverable.Id,
                item.Deliverable.ProjectId,
                item.ProjectName,
                item.ProjectCode,
                item.Deliverable.DepartmentId,
                item.Deliverable.Title,
                item.Deliverable.LeadEmployeeId,
                item.Deliverable.DueDate,
                item.Deliverable.EvidenceFileUrl,
                item.Deliverable.DirectorNote
            })
            .ToListAsync(ct);

        return Ok(new { companyId, departmentId, fromDate = from, toDate = to, employees = rows, pendingDeliverables = pending });
    }
}
