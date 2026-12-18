using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/projects")]
[Route("api/hrm/projects")]
[Route("api/v1/projects")]
[Route("api/projects")]
[Authorize]
public class ProjectsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment? _environment;
    private readonly INotificationService _notifications;

    public ProjectsController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        IWebHostEnvironment? environment = null,
        INotificationService? notifications = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _environment = environment;
        _notifications = notifications ?? new NotificationService(_db);
    }

    private static readonly HashSet<string> SupportedCompletionRatings = new(StringComparer.OrdinalIgnoreCase)
    {
        "EXCEEDED", "ACHIEVED", "PARTIAL", "NOT_ACHIEVED"
    };

    public class SaveProjectDto
    {
        public int CompanyId { get; set; }
        public int? DepartmentId { get; set; }
        public List<int> DepartmentIds { get; set; } = new();
        public string Code { get; set; } = "";
        public string Name { get; set; } = "";
        public string? Description { get; set; }
        public string? Objectives { get; set; }
        public string? ExpectedBenefits { get; set; }
        public string? ActualOutcomes { get; set; }
        public int OwnerEmployeeId { get; set; }
        public DateTime StartDate { get; set; }
        public DateTime DueDate { get; set; }
        public string Status { get; set; } = "PLANNING"; // PLANNING, ACTIVE, ON_HOLD, COMPLETED, CANCELLED
        public string Priority { get; set; } = "MEDIUM"; // LOW, MEDIUM, HIGH, CRITICAL
    }

    public class UpdateProjectOutcomesDto
    {
        public string? ActualOutcomes { get; set; }
    }

    public class CompleteProjectReviewDto
    {
        public string ActualOutcomes { get; set; } = "";
        public int CompletionScore { get; set; }
        public string CompletionRating { get; set; } = "ACHIEVED"; // EXCEEDED | ACHIEVED | PARTIAL | NOT_ACHIEVED
        public string? EvaluationNotes { get; set; }
        public bool MarkCompleted { get; set; } = true;
    }

    public class SaveProjectDeliverableDto
    {
        public int DepartmentId { get; set; }
        public int? RequirementItemId { get; set; }
        public string Title { get; set; } = "";
        public int LeadEmployeeId { get; set; }
        public DateTime DueDate { get; set; }
        public bool? RequireEvidence { get; set; }
        public bool? NeedDirectorApproval { get; set; }
    }

    public record ReviewProjectDeliverableDto(string Decision, string? DirectorNote);

    public class CloseProjectDto
    {
        public IFormFile? FinalFile { get; set; }
        public string? ActualOutcomes { get; set; }
        public int? CompletionScore { get; set; }
        public string? CompletionRating { get; set; }
        public string? EvaluationNotes { get; set; }
    }

    [HttpGet("available-departments")]
    public async Task<IActionResult> GetAvailableDepartments(CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        int companyId;
        if (scope.Level == WorkScopeLevel.Global)
        {
            var currentEmp = await _access.GetCurrentEmployeeAsync(ct);
            companyId = currentEmp?.CompanyId
                ?? await _db.Companies.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.Id).Select(c => c.Id).FirstOrDefaultAsync(ct);
        }
        else if (scope.CurrentEmployee != null)
        {
            companyId = scope.CurrentEmployee.CompanyId;
        }
        else
        {
            throw AppException.Forbidden("Chỉ nhân viên mới có thể xem danh sách bộ phận cho dự án.");
        }

        var departments = await _db.Departments.AsNoTracking()
            .Where(department => department.CompanyId == companyId)
            .OrderBy(department => department.SortOrder)
            .ThenBy(department => department.Name)
            .Select(department => new
            {
                department.Id,
                department.CompanyId,
                department.Name,
                department.SortOrder,
                department.IsManagementDepartment
            })
            .ToListAsync(ct);
        return Ok(departments);
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId, [FromQuery] int? departmentId, [FromQuery] string? status, [FromQuery] int? ownerId, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;

        if (scope.Level == WorkScopeLevel.Self && currentEmp == null)
            return Ok(Array.Empty<object>());

        var q = from p in _db.Projects.AsNoTracking()
                join c in _db.Companies.AsNoTracking() on p.CompanyId equals c.Id
                join e in _db.Employees.AsNoTracking() on p.OwnerEmployeeId equals e.Id
                join d in _db.Departments.AsNoTracking() on p.DepartmentId equals d.Id into deptGrp
                from dept in deptGrp.DefaultIfEmpty()
                select new
                {
                    Project = p,
                    CompanyName = c.Name,
                    CompanyCode = c.Code,
                    OwnerName = e.FullName,
                    OwnerCode = e.EmployeeCode,
                    DepartmentName = dept != null ? dept.Name : null
                };

        if (companyId.HasValue)
        {
            if (scope.Level == WorkScopeLevel.Global)
            {
                await _access.EnsureCompanyAsync(companyId.Value, ct);
            }
            else if (scope.LockedCompanyId != companyId.Value)
            {
                throw AppException.NotFound();
            }
            q = q.Where(x => x.Project.CompanyId == companyId.Value);
        }
        else
        {
            if (scope.Level == WorkScopeLevel.Global)
            {
                var allowed = await _access.AllowedCompanyIdsAsync(ct);
                if (allowed != null) q = q.Where(x => allowed.Contains(x.Project.CompanyId));
            }
            else if (scope.LockedCompanyId.HasValue)
            {
                q = q.Where(x => x.Project.CompanyId == scope.LockedCompanyId.Value);
            }
        }

        if (scope.Level == WorkScopeLevel.PositionManager && currentEmp != null)
        {
            var managedDeptIds = scope.ManagedDepartmentIds;
            q = q.Where(x =>
                x.Project.OwnerEmployeeId == currentEmp.Id ||
                (x.Project.DepartmentId.HasValue && managedDeptIds.Contains(x.Project.DepartmentId.Value)) ||
                _db.ProjectDepartments.Any(link =>
                    link.ProjectId == x.Project.Id && managedDeptIds.Contains(link.DepartmentId)) ||
                _db.Tasks.Any(task => task.ProjectId == x.Project.Id &&
                    (task.AssigneeId == currentEmp.Id || task.BackupAssigneeId == currentEmp.Id)));
        }
        else if (scope.Level == WorkScopeLevel.Self && currentEmp != null)
        {
            q = q.Where(x => x.Project.OwnerEmployeeId == currentEmp.Id ||
                _db.Tasks.Any(task => task.ProjectId == x.Project.Id &&
                    (task.AssigneeId == currentEmp.Id || task.BackupAssigneeId == currentEmp.Id)));
        }

        if (departmentId.HasValue)
            q = q.Where(x => x.Project.DepartmentId == departmentId.Value ||
                _db.ProjectDepartments.Any(link =>
                    link.ProjectId == x.Project.Id && link.DepartmentId == departmentId.Value));
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(x => x.Project.Status == status.Trim());
        if (ownerId.HasValue) q = q.Where(x => x.Project.OwnerEmployeeId == ownerId.Value);

        var rawList = await q.OrderByDescending(x => x.Project.CreatedAt).ToListAsync(ct);
        var projectIds = rawList.Select(x => x.Project.Id).ToList();

        // Đếm số lượng task & hiệu suất theo dự án theo đúng phạm vi quyền
        var tasksQuery = from t in _db.Tasks.AsNoTracking()
                         join a in _db.Employees.AsNoTracking() on t.AssigneeId equals a.Id
                         where t.ProjectId.HasValue && projectIds.Contains(t.ProjectId.Value) && !t.IsTemplate
                         select new
                         {
                             ProjectId = t.ProjectId!.Value,
                             t.CompanyId,
                             t.AssigneeId,
                             t.BackupAssigneeId,
                             AssigneeDeptId = a.DepartmentId,
                             AssigneePosId = a.PositionId,
                             t.Status,
                             t.DueDate,
                             t.CompletedAt
                         };

        var rawTaskRows = await tasksQuery.ToListAsync(ct);
        var ownedProjectIds = currentEmp != null
            ? rawList.Where(x => x.Project.OwnerEmployeeId == currentEmp.Id).Select(x => x.Project.Id).ToHashSet()
            : new HashSet<int>();

        var rawProjectTasks = rawTaskRows.Where(t =>
        {
            if (scope.IsFullCompanyOrGlobal) return true;
            if (currentEmp == null) return false;
            if (ownedProjectIds.Contains(t.ProjectId)) return true;
            if (t.AssigneeId == currentEmp.Id || t.BackupAssigneeId == currentEmp.Id) return true;
            if (scope.Level == WorkScopeLevel.PositionManager)
                return scope.ManagesEmployeePosition(t.AssigneeDeptId, t.AssigneePosId);
            return false;
        }).ToList();

        var today = DateTime.Today;
        var taskStats = rawProjectTasks
            .GroupBy(t => t.ProjectId)
            .ToDictionary(g => g.Key, g => new
            {
                TotalTasks = g.Count(),
                CompletedTasks = g.Count(t => t.Status == "DONE"),
                BlockedTasks = g.Count(t => t.Status == "BLOCKED"),
                OnTimeTasksCount = g.Count(t => t.Status == "DONE" && (t.CompletedAt == null || t.CompletedAt.Value.Date <= t.DueDate.Date)),
                OverdueTasksCount = g.Count(t => t.Status != "DONE" && t.DueDate.Date < today)
            });

        var evalUserIds = rawList
            .Where(x => x.Project.EvaluatedByUserId.HasValue)
            .Select(x => x.Project.EvaluatedByUserId!.Value)
            .Distinct()
            .ToList();
        var evaluatorNames = evalUserIds.Count > 0
            ? await _db.Users.AsNoTracking()
                .Where(u => evalUserIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, ct)
            : new Dictionary<int, string>();

        var linkedDepartmentIds = await _db.ProjectDepartments.AsNoTracking()
            .Where(link => projectIds.Contains(link.ProjectId))
            .Select(link => new { link.ProjectId, link.DepartmentId })
            .ToListAsync(ct);
        var allDepartmentIds = linkedDepartmentIds.Select(link => link.DepartmentId)
            .Concat(rawList.Where(item => item.Project.DepartmentId.HasValue)
                .Select(item => item.Project.DepartmentId!.Value))
            .Distinct()
            .ToList();
        var departmentNames = await _db.Departments.AsNoTracking()
            .Where(department => allDepartmentIds.Contains(department.Id))
            .ToDictionaryAsync(department => department.Id, department => department.Name, ct);

        var result = rawList.Select(x =>
        {
            taskStats.TryGetValue(x.Project.Id, out var stat);
            var participatingDepartmentIds = linkedDepartmentIds
                .Where(link => link.ProjectId == x.Project.Id)
                .Select(link => link.DepartmentId)
                .Concat(x.Project.DepartmentId.HasValue ? new[] { x.Project.DepartmentId.Value } : Array.Empty<int>())
                .Distinct()
                .ToList();
            var participatingDepartmentNames = participatingDepartmentIds
                .Where(departmentNames.ContainsKey)
                .Select(departmentId => departmentNames[departmentId])
                .ToList();
            int totalT = stat?.TotalTasks ?? 0;
            int doneT = stat?.CompletedTasks ?? 0;
            decimal doneRate = totalT > 0 ? Math.Round(doneT * 100m / totalT, 1) : x.Project.ProgressPercent;
            var finishedRefDate = (x.Project.CompletedAtUtc ?? x.Project.DirectorApprovedAt)?.Date;
            string scheduleStatus = x.Project.Status == "COMPLETED"
                ? (finishedRefDate == null || finishedRefDate.Value <= x.Project.DueDate.Date ? "ON_TIME" : "DELAYED")
                : (x.Project.DueDate.Date < today ? "DELAYED" : "ON_TRACK");
            string? evaluatedByName = x.Project.EvaluatedByUserId.HasValue && evaluatorNames.TryGetValue(x.Project.EvaluatedByUserId.Value, out var evName)
                ? evName
                : null;
            return new
            {
                x.Project.Id,
                x.Project.CompanyId,
                x.CompanyName,
                x.CompanyCode,
                x.Project.DepartmentId,
                DepartmentIds = participatingDepartmentIds,
                DepartmentNames = participatingDepartmentNames,
                DepartmentName = string.Join(", ", participatingDepartmentNames),
                x.Project.Code,
                x.Project.Name,
                x.Project.Description,
                x.Project.Objectives,
                x.Project.ExpectedBenefits,
                x.Project.ActualOutcomes,
                x.Project.CompletionScore,
                x.Project.CompletionRating,
                x.Project.EvaluationNotes,
                x.Project.EvaluatedByUserId,
                EvaluatedByName = evaluatedByName,
                x.Project.EvaluatedAtUtc,
                x.Project.CompletedAtUtc,
                x.Project.OwnerEmployeeId,
                x.OwnerName,
                x.OwnerCode,
                x.Project.StartDate,
                x.Project.DueDate,
                x.Project.ProgressPercent,
                x.Project.Status,
                x.Project.Priority,
                x.Project.UseDeliverables,
                x.Project.FinalDeliverableUrl,
                x.Project.DirectorApprovedAt,
                x.Project.CreatedAt,
                TotalTasks = totalT,
                CompletedTasks = doneT,
                BlockedTasks = stat?.BlockedTasks ?? 0,
                OnTimeTasksCount = stat?.OnTimeTasksCount ?? 0,
                OverdueTasksCount = stat?.OverdueTasksCount ?? 0,
                DoneRatePercent = doneRate,
                ScheduleStatus = scheduleStatus,
                IsOverdue = x.Project.Status != "COMPLETED" && x.Project.DueDate.Date < today
            };
        });

        return Ok(result);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;
        var p = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p == null) return NotFound(new { message = "Không tìm thấy dự án." });

        if (!await CanReadProjectAsync(p, scope, ct))
            return NotFound(new { message = "Không tìm thấy dự án." });

        var owner = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == p.OwnerEmployeeId, ct);
        var dept = p.DepartmentId.HasValue ? await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == p.DepartmentId.Value, ct) : null;
        var comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == p.CompanyId, ct);
        var projectDepartmentIds = await _db.ProjectDepartments.AsNoTracking()
            .Where(link => link.ProjectId == p.Id)
            .Select(link => link.DepartmentId)
            .ToListAsync(ct);
        if (p.DepartmentId.HasValue && !projectDepartmentIds.Contains(p.DepartmentId.Value))
            projectDepartmentIds.Add(p.DepartmentId.Value);
        var projectDepartments = await _db.Departments.AsNoTracking()
            .Where(department => projectDepartmentIds.Contains(department.Id))
            .Select(department => new { department.Id, department.Name })
            .ToListAsync(ct);

        var allTasksWithAssignee = await (from t in _db.Tasks.AsNoTracking()
                                          join a in _db.Employees.AsNoTracking() on t.AssigneeId equals a.Id
                                          where t.ProjectId == id
                                          orderby t.DueDate
                                          select new { Task = t, a.DepartmentId, a.PositionId })
            .ToListAsync(ct);

        bool ownsProject = currentEmp != null && p.OwnerEmployeeId == currentEmp.Id;
        var tasks = allTasksWithAssignee
            .Where(x =>
            {
                if (scope.IsFullCompanyOrGlobal || ownsProject) return true;
                if (currentEmp == null) return false;
                if (x.Task.AssigneeId == currentEmp.Id || x.Task.BackupAssigneeId == currentEmp.Id) return true;
                if (scope.Level == WorkScopeLevel.PositionManager)
                    return scope.ManagesEmployeePosition(x.DepartmentId, x.PositionId);
                return false;
            })
            .Select(x => x.Task)
            .ToList();

        var visibleDeliverableIdsFromTasks = tasks
            .Where(t => t.DeliverableId.HasValue)
            .Select(t => t.DeliverableId!.Value)
            .ToHashSet();

        var allDeliverables = await _db.ProjectDeliverables.AsNoTracking()
            .Where(item => item.ProjectId == id)
            .OrderBy(item => item.DueDate)
            .ToListAsync(ct);

        var deliverables = allDeliverables
            .Where(item =>
            {
                if (scope.IsFullCompanyOrGlobal || ownsProject) return true;
                if (currentEmp == null) return false;
                if (item.LeadEmployeeId == currentEmp.Id || visibleDeliverableIdsFromTasks.Contains(item.Id)) return true;
                if (scope.Level == WorkScopeLevel.PositionManager)
                    return scope.ManagedDepartmentIds.Contains(item.DepartmentId);
                return false;
            })
            .ToList();
        var leadIds = deliverables.Select(item => item.LeadEmployeeId).Distinct().ToList();
        var leads = await _db.Employees.AsNoTracking()
            .Where(employee => leadIds.Contains(employee.Id))
            .ToDictionaryAsync(employee => employee.Id, ct);
        var departmentIds = deliverables.Select(item => item.DepartmentId).Distinct().ToList();
        var deliverableDepartments = await _db.Departments.AsNoTracking()
            .Where(department => departmentIds.Contains(department.Id))
            .ToDictionaryAsync(department => department.Id, ct);
        var evaluatedByName = p.EvaluatedByUserId.HasValue
            ? await _db.Users.AsNoTracking()
                .Where(u => u.Id == p.EvaluatedByUserId.Value)
                .Select(u => u.FullName)
                .FirstOrDefaultAsync(ct)
            : null;
        var activeTasks = tasks.Where(t => !t.IsTemplate).ToList();
        var completedTasksCount = activeTasks.Count(t => t.Status == "DONE");
        var onTimeTasksCount = activeTasks.Count(t => t.Status == "DONE" && (t.CompletedAt == null || t.CompletedAt.Value.Date <= t.DueDate.Date));
        var overdueTasksCount = activeTasks.Count(t => t.Status != "DONE" && t.DueDate.Date < DateTime.Today);
        var doneRatePercent = activeTasks.Count > 0 ? Math.Round(completedTasksCount * 100m / activeTasks.Count, 1) : p.ProgressPercent;
        var refFinishDate = (p.CompletedAtUtc ?? p.DirectorApprovedAt)?.Date;
        var scheduleStatus = p.Status == "COMPLETED"
            ? (refFinishDate == null || refFinishDate.Value <= p.DueDate.Date ? "ON_TIME" : "DELAYED")
            : (p.DueDate.Date < DateTime.Today ? "DELAYED" : "ON_TRACK");

        return Ok(new
        {
            project = p,
            owner = owner != null ? new { owner.Id, owner.EmployeeCode, owner.FullName } : null,
            department = dept != null ? new { dept.Id, dept.Name } : null,
            departments = projectDepartments,
            company = comp != null ? new { comp.Id, comp.Code, comp.Name } : null,
            evaluatedByName,
            tasks,
            projectDeliverables = deliverables.Select(item => new
            {
                item.Id,
                item.ProjectId,
                item.DepartmentId,
                DepartmentName = deliverableDepartments.TryGetValue(item.DepartmentId, out var itemDepartment) ? itemDepartment.Name : "",
                item.RequirementItemId,
                item.Title,
                item.LeadEmployeeId,
                LeadName = leads.TryGetValue(item.LeadEmployeeId, out var lead) ? lead.FullName : "",
                item.DueDate,
                item.RequireEvidence,
                item.EvidenceFileUrl,
                item.NeedDirectorApproval,
                item.Status,
                item.ProgressPercent,
                item.ApprovedByUserId,
                item.ApprovedAt,
                item.DirectorNote,
                Tasks = tasks.Where(task => task.DeliverableId == item.Id)
                    .OrderBy(task => task.DueDate)
                    .ToList()
            }),
            totalTasks = activeTasks.Count,
            completedTasks = completedTasksCount,
            blockedTasks = activeTasks.Count(t => t.Status == "BLOCKED"),
            onTimeTasksCount,
            overdueTasksCount,
            doneRatePercent,
            scheduleStatus
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveProjectDto dto, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (workScope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        }
        else if (workScope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (workScope.LockedCompanyId != dto.CompanyId)
                throw AppException.Forbidden("Phòng Ban Quản Lý chỉ có thể tạo dự án trong hội sở của mình.");
        }
        else
        {
            var currentEmployee = workScope.CurrentEmployee
                ?? throw AppException.Forbidden("Không tìm thấy hồ sơ nhân viên đang hoạt động để tạo dự án.");
            if (currentEmployee.CompanyId != dto.CompanyId || !currentEmployee.DepartmentId.HasValue)
                throw AppException.Forbidden("Bạn chỉ có thể tạo dự án trong bộ phận của mình.");
            dto.OwnerEmployeeId = currentEmployee.Id;
            dto.DepartmentId = currentEmployee.DepartmentId;
            if (dto.DepartmentIds == null || dto.DepartmentIds.Count == 0)
                dto.DepartmentIds = new List<int> { currentEmployee.DepartmentId.Value };
        }

        var code = Text.Required(dto.Code, "Mã dự án", 50).Trim().ToUpperInvariant();
        if (await _db.Projects.AnyAsync(p => p.Code == code, ct))
        {
            return BadRequest(new { message = $"Mã dự án '{code}' đã tồn tại trên hệ thống." });
        }

        var name = Text.Required(dto.Name, "Tên dự án", 200).Trim();
        var scope = await ValidateProjectScope(dto, ct);
        if (scope.Error != null) return BadRequest(new { message = scope.Error });
        var owner = scope.Owner!;

        var project = new Project
        {
            CompanyId = dto.CompanyId,
            DepartmentId = owner.DepartmentId,
            Code = code,
            Name = name,
            Description = Text.Clean(dto.Description, 1000),
            Objectives = Text.Clean(dto.Objectives, 2000),
            ExpectedBenefits = Text.Clean(dto.ExpectedBenefits, 2000),
            ActualOutcomes = Text.Clean(dto.ActualOutcomes, 2000),
            OwnerEmployeeId = dto.OwnerEmployeeId,
            StartDate = dto.StartDate.Date,
            DueDate = dto.DueDate.Date,
            ProgressPercent = 0,
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "PLANNING" : dto.Status.Trim().ToUpperInvariant(),
            Priority = string.IsNullOrWhiteSpace(dto.Priority) ? "MEDIUM" : dto.Priority.Trim().ToUpperInvariant(),
            UseDeliverables = true,
            CreatedAt = DateTime.UtcNow
        };

        _db.Projects.Add(project);
        await _db.SaveChangesAsync(ct);
        foreach (var departmentId in scope.DepartmentIds)
            _db.ProjectDepartments.Add(new ProjectDepartment { ProjectId = project.Id, DepartmentId = departmentId });
        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", project.Id, "CreateProject", new { project.Code, project.Name }, companyId: project.CompanyId);

        var creatorUserId = _access.User.UserId();
        await _notifications.NotifyEmployeeByIdAsync(
            project.OwnerEmployeeId,
            $"📁 Bạn được giao chủ trì dự án: {project.Name}",
            $"Mã dự án {project.Code} · Hạn hoàn thành {project.DueDate:dd/MM/yyyy}.",
            "PROJECT",
            project.Id,
            excludeUserId: creatorUserId,
            saveChanges: false,
            ct: ct);
        await _notifications.NotifyManagersAsync(
            project.CompanyId,
            null,
            $"📁 Khởi tạo dự án mới: {project.Name}",
            $"Mã {project.Code} · Chủ trì: {owner.FullName} · Hạn: {project.DueDate:dd/MM/yyyy}.",
            "PROJECT",
            project.Id,
            excludeUserId: creatorUserId,
            saveChanges: false,
            ct: ct);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Tạo dự án thành công.", project });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveProjectDto dto, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var p = await _db.Projects.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p == null) return NotFound(new { message = "Không tìm thấy dự án." });
        if (workScope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(p.CompanyId, ct);
            await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        }
        else if (workScope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (p.CompanyId != workScope.LockedCompanyId || dto.CompanyId != workScope.LockedCompanyId)
                throw AppException.Forbidden("Phòng Ban Quản Lý chỉ có thể cập nhật dự án trong hội sở của mình.");
        }
        else
        {
            var currentEmployee = workScope.CurrentEmployee
                ?? throw AppException.Forbidden("Chỉ chủ dự án mới được cập nhật dự án này.");
            if (p.OwnerEmployeeId != currentEmployee.Id)
                throw AppException.Forbidden("Chỉ chủ dự án mới được cập nhật dự án này.");
            if (dto.CompanyId != p.CompanyId || dto.OwnerEmployeeId != currentEmployee.Id)
                throw AppException.Forbidden("Không thể thay đổi hội sở hoặc chủ dự án.");
            dto.DepartmentId = p.DepartmentId;
            if (dto.DepartmentIds == null || dto.DepartmentIds.Count == 0)
            {
                dto.DepartmentIds = await _db.ProjectDepartments.AsNoTracking()
                    .Where(link => link.ProjectId == id)
                    .Select(link => link.DepartmentId)
                    .ToListAsync(ct);
            }
            if (p.DepartmentId.HasValue && !dto.DepartmentIds.Contains(p.DepartmentId.Value))
                dto.DepartmentIds.Add(p.DepartmentId.Value);
        }

        if (p.Status == "COMPLETED" || p.Status == "CANCELLED")
            return Conflict(new { message = "Dự án đã kết thúc và chỉ có thể xem." });

        var code = Text.Required(dto.Code, "Mã dự án", 50).Trim().ToUpperInvariant();
        if (await _db.Projects.AnyAsync(x => x.Code == code && x.Id != id, ct))
        {
            return BadRequest(new { message = $"Mã dự án '{code}' đã tồn tại." });
        }

        var scope = await ValidateProjectScope(dto, ct);
        if (scope.Error != null) return BadRequest(new { message = scope.Error });
        var owner = scope.Owner!;
        var existingDepartmentIds = await _db.ProjectDepartments
            .Where(link => link.ProjectId == id)
            .Select(link => link.DepartmentId)
            .ToListAsync(ct);
        if (p.DepartmentId.HasValue)
            existingDepartmentIds.Add(p.DepartmentId.Value);
        var removedDepartmentIds = existingDepartmentIds.Except(scope.DepartmentIds).Distinct().ToList();
        if (removedDepartmentIds.Count > 0 &&
            (await _db.Tasks.AnyAsync(task =>
                 task.ProjectId == id && task.DepartmentId.HasValue &&
                 removedDepartmentIds.Contains(task.DepartmentId.Value), ct) ||
             await _db.ProjectDeliverables.AnyAsync(deliverable =>
                 deliverable.ProjectId == id && removedDepartmentIds.Contains(deliverable.DepartmentId), ct)))
            return Conflict(new { message = "Không thể bỏ bộ phận đang có công việc hoặc hạng mục bàn giao của dự án." });

        p.Code = code;
        p.Name = Text.Required(dto.Name, "Tên dự án", 200).Trim();
        p.Description = Text.Clean(dto.Description, 1000);
        p.Objectives = Text.Clean(dto.Objectives, 2000);
        p.ExpectedBenefits = Text.Clean(dto.ExpectedBenefits, 2000);
        if (dto.ActualOutcomes != null)
        {
            p.ActualOutcomes = Text.Clean(dto.ActualOutcomes, 2000);
        }
        p.CompanyId = dto.CompanyId;
        p.DepartmentId = owner.DepartmentId;
        p.OwnerEmployeeId = dto.OwnerEmployeeId;
        p.StartDate = dto.StartDate.Date;
        p.DueDate = dto.DueDate.Date;
        p.Status = dto.Status.Trim().ToUpperInvariant();
        p.Priority = dto.Priority.Trim().ToUpperInvariant();

        await SyncProjectDepartmentsAsync(id, scope.DepartmentIds, ct);
        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", id, "UpdateProject", new { p.Code, p.Status }, companyId: p.CompanyId);

        return Ok(new { message = "Cập nhật dự án thành công.", project = p });
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (!workScope.IsFullCompanyOrGlobal)
            throw AppException.Forbidden("Chỉ Giám đốc, Admin hoặc nhân sự Phòng Ban Quản Lý mới được xóa dự án.");
        var p = await _db.Projects.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p == null) return NotFound(new { message = "Không tìm thấy dự án." });
        if (workScope.Level == WorkScopeLevel.Global)
            await _access.EnsureCompanyAsync(p.CompanyId, ct);
        else if (p.CompanyId != workScope.LockedCompanyId)
            throw AppException.Forbidden("Không có quyền xóa dự án của hội sở khác.");

        var hasTasks = await _db.Tasks.AnyAsync(t => t.ProjectId == id, ct);
        if (hasTasks)
        {
            p.Status = "CANCELLED";
            await _db.SaveChangesAsync(ct);
            return Ok(new { message = "Dự án đã có đầu việc, chuyển trạng thái thành ĐÃ HỦY (CANCELLED)." });
        }

        _db.Projects.Remove(p);
        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", id, "DeleteProject", new { p.Code }, companyId: p.CompanyId);

        return Ok(new { message = "Xóa dự án thành công." });
    }

    [HttpGet("{projectId:int}/deliverables")]
    public async Task<IActionResult> GetDeliverables(int projectId, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;
        var project = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(item => item.Id == projectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        if (!await CanReadProjectAsync(project, scope, ct))
            return NotFound(new { message = "Không tìm thấy dự án." });

        bool ownsProject = currentEmp != null && project.OwnerEmployeeId == currentEmp.Id;
        var items = await _db.ProjectDeliverables.AsNoTracking()
            .Where(item => item.ProjectId == projectId)
            .OrderBy(item => item.DueDate)
            .ToListAsync(ct);

        if (!scope.IsFullCompanyOrGlobal && !ownsProject)
        {
            if (currentEmp == null) return Ok(Array.Empty<ProjectDeliverable>());
            var assignedDeliverableIds = (await _db.Tasks.AsNoTracking()
                .Where(t => t.ProjectId == projectId && t.DeliverableId.HasValue &&
                    (t.AssigneeId == currentEmp.Id || t.BackupAssigneeId == currentEmp.Id))
                .Select(t => t.DeliverableId!.Value)
                .Distinct()
                .ToListAsync(ct)).ToHashSet();

            items = items.Where(item =>
                item.LeadEmployeeId == currentEmp.Id ||
                assignedDeliverableIds.Contains(item.Id) ||
                (scope.Level == WorkScopeLevel.PositionManager && scope.ManagedDepartmentIds.Contains(item.DepartmentId)))
                .ToList();
        }
        return Ok(items);
    }

    [HttpPost("{projectId:int}/deliverables")]
    public async Task<IActionResult> CreateDeliverable(int projectId, [FromBody] SaveProjectDeliverableDto dto, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == projectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        EnsureFullCompanyProjectMutation(workScope, project.CompanyId);
        if (project.Status == "COMPLETED")
            return Conflict(new { message = "Không thể thêm hạng mục cho dự án đã hoàn tất." });

        var validation = await ValidateDeliverableScope(project, dto, ct);
        if (validation != null) return BadRequest(new { message = validation });

        var requirement = dto.RequirementItemId.HasValue
            ? await _db.PositionRequirementItems.AsNoTracking()
                .FirstAsync(item => item.Id == dto.RequirementItemId.Value, ct)
            : null;
        var deliverable = new ProjectDeliverable
        {
            ProjectId = projectId,
            DepartmentId = dto.DepartmentId,
            RequirementItemId = dto.RequirementItemId,
            Title = Text.Required(dto.Title, "Tên hạng mục bàn giao", 250),
            LeadEmployeeId = dto.LeadEmployeeId,
            DueDate = dto.DueDate.Date,
            RequireEvidence = dto.RequireEvidence ?? requirement?.RequireDeliverableFile ?? true,
            NeedDirectorApproval = dto.NeedDirectorApproval ?? requirement?.NeedDirectorApproval ?? true,
            Status = "IN_PROGRESS",
            ProgressPercent = 0
        };
        project.UseDeliverables = true;
        _db.ProjectDeliverables.Add(deliverable);
        await _db.SaveChangesAsync(ct);
        await RecalculateDeliverableProgress(deliverable.Id, ct);
        _audit.Log("ProjectDeliverable", deliverable.Id, "Create", new { deliverable.Title, deliverable.DepartmentId }, companyId: project.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã tạo hạng mục bàn giao.", deliverable });
    }

    [HttpPut("{projectId:int}/deliverables/{id:int}")]
    public async Task<IActionResult> UpdateDeliverable(
        int projectId,
        int id,
        [FromBody] SaveProjectDeliverableDto dto,
        CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == projectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        EnsureFullCompanyProjectMutation(workScope, project.CompanyId);
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == id && item.ProjectId == projectId, ct);
        if (deliverable == null) return NotFound(new { message = "Không tìm thấy hạng mục bàn giao." });
        if (project.Status == "COMPLETED" || deliverable.Status == "APPROVED")
            return Conflict(new { message = "Không thể sửa hạng mục đã được nghiệm thu." });

        var validation = await ValidateDeliverableScope(project, dto, ct);
        if (validation != null) return BadRequest(new { message = validation });

        var requirement = dto.RequirementItemId.HasValue
            ? await _db.PositionRequirementItems.AsNoTracking()
                .FirstAsync(item => item.Id == dto.RequirementItemId.Value, ct)
            : null;
        deliverable.DepartmentId = dto.DepartmentId;
        deliverable.RequirementItemId = dto.RequirementItemId;
        deliverable.Title = Text.Required(dto.Title, "Tên hạng mục bàn giao", 250);
        deliverable.LeadEmployeeId = dto.LeadEmployeeId;
        deliverable.DueDate = dto.DueDate.Date;
        deliverable.RequireEvidence = dto.RequireEvidence ?? requirement?.RequireDeliverableFile ?? true;
        deliverable.NeedDirectorApproval = dto.NeedDirectorApproval ?? requirement?.NeedDirectorApproval ?? true;
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã cập nhật hạng mục bàn giao.", deliverable });
    }

    [HttpDelete("{projectId:int}/deliverables/{id:int}")]
    public async Task<IActionResult> DeleteDeliverable(int projectId, int id, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == projectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        EnsureFullCompanyProjectMutation(workScope, project.CompanyId);
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == id && item.ProjectId == projectId, ct);
        if (deliverable == null) return NotFound(new { message = "Không tìm thấy hạng mục bàn giao." });
        if (project.Status == "COMPLETED" || deliverable.Status == "APPROVED")
            return Conflict(new { message = "Không thể xóa hạng mục đã được nghiệm thu." });
        if (await _db.Tasks.AnyAsync(task => task.DeliverableId == id, ct))
            return Conflict(new { message = "Không thể xóa hạng mục đã có công việc liên kết." });
        _db.ProjectDeliverables.Remove(deliverable);
        await _db.SaveChangesAsync(ct);
        await RecalculateProjectProgress(projectId, ct);
        return Ok(new { message = "Đã xóa hạng mục bàn giao." });
    }

    [HttpPost("/api/project-deliverables/{id:int}/submit")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> SubmitDeliverable(int id, IFormFile? file, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (deliverable == null) return NotFound(new { message = "Không tìm thấy hạng mục bàn giao." });
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == deliverable.ProjectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        if (workScope.Level == WorkScopeLevel.Global)
            await _access.EnsureCompanyAsync(project.CompanyId, ct);
        else if (workScope.LockedCompanyId != project.CompanyId)
            throw AppException.Forbidden("Không có quyền nộp hạng mục của hội sở khác.");
        if (!await CanSubmitDeliverable(workScope, deliverable, ct))
            throw AppException.Forbidden("Chỉ đầu mối phụ trách hạng mục hoặc nhân sự quản lý mới được nộp sản phẩm.");
        if (deliverable.Status == "APPROVED")
            return Conflict(new { message = "Hạng mục đã được nghiệm thu và không thể nộp lại." });
        if (deliverable.RequireEvidence && (file == null || file.Length == 0))
            return BadRequest(new { message = "Hạng mục này yêu cầu đính kèm file sản phẩm cuối." });
        if (file != null && file.Length > 50 * 1024 * 1024)
            return BadRequest(new { message = "File sản phẩm không được vượt quá 50MB." });

        if (file != null)
        {
            var validation = ValidateDeliverableFile(file);
            if (validation != null) return BadRequest(new { message = validation });
            deliverable.EvidenceFileUrl = await StoreDeliverableFile(file, id, ct);
        }

        deliverable.Status = "SUBMITTED";
        deliverable.DirectorNote = null;
        await _db.SaveChangesAsync(ct);
        _audit.Log("ProjectDeliverable", id, "Submit", new { deliverable.EvidenceFileUrl }, companyId: project.CompanyId);
        await _db.SaveChangesAsync(ct);
        await RecalculateDeliverableProgress(id, ct);
        return Ok(new { message = "Đã gửi hạng mục chờ nghiệm thu.", deliverable });
    }

    [HttpPost("/api/project-deliverables/{id:int}/review")]
    public async Task<IActionResult> ReviewDeliverable(int id, [FromBody] ReviewProjectDeliverableDto dto, CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (deliverable == null) return NotFound(new { message = "Không tìm thấy hạng mục bàn giao." });
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == deliverable.ProjectId, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        await _access.EnsureCompanyAsync(project.CompanyId, ct);
        if (deliverable.Status != "SUBMITTED")
            return Conflict(new { message = "Chỉ có thể nghiệm thu hạng mục đã được gửi." });

        var decision = dto.Decision?.Trim().ToUpperInvariant();
        if (decision is not ("APPROVED" or "REJECTED"))
            return BadRequest(new { message = "Quyết định phải là APPROVED hoặc REJECTED." });
        if (decision == "REJECTED" && string.IsNullOrWhiteSpace(dto.DirectorNote))
            return BadRequest(new { message = "Vui lòng nhập lý do trả lại để chỉnh sửa." });

        deliverable.Status = decision;
        deliverable.DirectorNote = Text.Clean(dto.DirectorNote, 500);
        deliverable.ApprovedByUserId = decision == "APPROVED" ? _access.User.UserId() : null;
        deliverable.ApprovedAt = decision == "APPROVED" ? DateTime.UtcNow : null;
        await _db.SaveChangesAsync(ct);
        await RecalculateDeliverableProgress(id, ct);
        _audit.Log("ProjectDeliverable", id, "Review", new { Decision = decision, deliverable.DirectorNote }, companyId: project.CompanyId);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = decision == "APPROVED" ? "Đã nghiệm thu hạng mục." : "Đã trả hạng mục để chỉnh sửa.", deliverable });
    }

    [HttpPost("{id:int}/close")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> CloseProject(int id, [FromForm] CloseProjectDto dto, CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        await _access.EnsureCompanyAsync(project.CompanyId, ct);
        if (project.Status == "COMPLETED")
            return Conflict(new { message = "Dự án đã được đóng trước đó." });

        var deliverables = await _db.ProjectDeliverables.Where(item => item.ProjectId == id).ToListAsync(ct);
        if (deliverables.Count == 0 || deliverables.Any(item => item.Status != "APPROVED"))
            return Conflict(new { message = "Chỉ có thể đóng dự án sau khi tất cả hạng mục bàn giao đã được nghiệm thu." });
        if (dto.FinalFile == null || dto.FinalFile.Length == 0)
            return BadRequest(new { message = "Vui lòng đính kèm file tổng kết cuối cùng của dự án." });
        if (dto.FinalFile.Length > 50 * 1024 * 1024)
            return BadRequest(new { message = "File tổng kết không được vượt quá 50MB." });
        var fileValidation = ValidateDeliverableFile(dto.FinalFile);
        if (fileValidation != null) return BadRequest(new { message = fileValidation });

        project.FinalDeliverableUrl = await StoreDeliverableFile(dto.FinalFile, id, ct, "project_final");
        project.DirectorApprovedAt = DateTime.UtcNow;
        project.CompletedAtUtc ??= DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(dto.ActualOutcomes))
            project.ActualOutcomes = Text.Clean(dto.ActualOutcomes, 2000);
        if (dto.CompletionScore.HasValue && dto.CompletionScore.Value >= 0 && dto.CompletionScore.Value <= 100)
            project.CompletionScore = dto.CompletionScore.Value;
        if (!string.IsNullOrWhiteSpace(dto.CompletionRating) && SupportedCompletionRatings.Contains(dto.CompletionRating.Trim()))
        {
            project.CompletionRating = dto.CompletionRating.Trim().ToUpperInvariant();
            project.EvaluatedByUserId = _access.User.UserId();
            project.EvaluatedAtUtc = DateTime.UtcNow;
        }
        if (!string.IsNullOrWhiteSpace(dto.EvaluationNotes))
            project.EvaluationNotes = Text.Clean(dto.EvaluationNotes, 2000);
        project.Status = "COMPLETED";
        project.ProgressPercent = 100;
        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", id, "CloseProject", new { project.FinalDeliverableUrl, project.CompletionScore, project.CompletionRating }, companyId: project.CompanyId);
        await _db.SaveChangesAsync(ct);

        var closerId = _access.User.UserId();
        await _notifications.NotifyEmployeeByIdAsync(
            project.OwnerEmployeeId,
            $"🏆 Dự án {project.Name} đã nghiệm thu và đóng",
            project.CompletionScore.HasValue
                ? $"Mức độ hoàn thành: {project.CompletionScore}% ({project.CompletionRating ?? "COMPLETED"})."
                : "Ban Giám Đốc đã nghiệm thu tổng kết dự án.",
            "PROJECT",
            project.Id,
            excludeUserId: closerId,
            saveChanges: false,
            ct: ct);
        await _notifications.NotifyManagersAsync(
            project.CompanyId,
            null,
            $"🏆 Đã đóng dự án: {project.Name}",
            $"Mã {project.Code} đã hoàn tất nghiệm thu.",
            "PROJECT",
            project.Id,
            excludeUserId: closerId,
            saveChanges: false,
            ct: ct);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã nghiệm thu tổng kết và đóng dự án.", project });
    }

    [HttpPut("{id:int}/outcomes")]
    public async Task<IActionResult> UpdateOutcomes(int id, [FromBody] UpdateProjectOutcomesDto dto, CancellationToken ct)
    {
        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });

        if (workScope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(project.CompanyId, ct);
        }
        else if (workScope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (project.CompanyId != workScope.LockedCompanyId)
                throw AppException.Forbidden("Không có quyền cập nhật kết quả dự án của hội sở khác.");
        }
        else if (workScope.CurrentEmployee == null || project.OwnerEmployeeId != workScope.CurrentEmployee.Id)
        {
            throw AppException.Forbidden("Chỉ chủ dự án hoặc quản trị viên mới có thể cập nhật kết quả dự án.");
        }

        if (project.Status == "COMPLETED" || project.Status == "CANCELLED")
            return Conflict(new { message = "Dự án đã kết thúc và không thể tự sửa kết quả." });

        project.ActualOutcomes = Text.Clean(dto.ActualOutcomes, 2000);
        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", id, "UpdateProjectOutcomes", new { hasOutcomes = !string.IsNullOrWhiteSpace(project.ActualOutcomes) }, companyId: project.CompanyId);
        return Ok(new { message = "Đã lưu báo cáo kết quả dự án.", project });
    }

    [HttpPost("{id:int}/complete-review")]
    public async Task<IActionResult> CompleteAndReview(int id, [FromBody] CompleteProjectReviewDto dto, CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });
        await _access.EnsureCompanyAsync(project.CompanyId, ct);

        if (project.Status == "CANCELLED")
            return Conflict(new { message = "Không thể đánh giá hoàn thành cho dự án đã hủy." });

        var actualOutcomes = Text.Required(dto.ActualOutcomes, "Kết quả đạt được", 2000).Trim();
        if (dto.CompletionScore < 0 || dto.CompletionScore > 100)
            return BadRequest(new { message = "Điểm mức độ hoàn thành phải nằm trong khoảng từ 0 đến 100." });

        var rating = string.IsNullOrWhiteSpace(dto.CompletionRating)
            ? string.Empty
            : dto.CompletionRating.Trim().ToUpperInvariant();
        if (!SupportedCompletionRatings.Contains(rating))
            return BadRequest(new { message = "Xếp loại mức độ hoàn thành chỉ chấp nhận EXCEEDED, ACHIEVED, PARTIAL hoặc NOT_ACHIEVED." });

        project.ActualOutcomes = actualOutcomes;
        project.CompletionScore = dto.CompletionScore;
        project.CompletionRating = rating;
        project.EvaluationNotes = Text.Clean(dto.EvaluationNotes, 2000);
        project.EvaluatedByUserId = _access.User.UserId();
        project.EvaluatedAtUtc = DateTime.UtcNow;

        if (dto.MarkCompleted && project.Status != "COMPLETED")
        {
            project.Status = "COMPLETED";
            project.CompletedAtUtc ??= DateTime.UtcNow;
            project.DirectorApprovedAt ??= DateTime.UtcNow;
            if (project.ProgressPercent <= 0)
            {
                var taskCount = await _db.Tasks.CountAsync(t => t.ProjectId == id && !t.IsTemplate, ct);
                if (taskCount == 0) project.ProgressPercent = dto.CompletionScore;
            }
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("Project", id, "CompleteProjectReview", new { project.CompletionScore, project.CompletionRating, project.Status }, companyId: project.CompanyId);
        await _db.SaveChangesAsync(ct);

        var reviewerId = _access.User.UserId();
        await _notifications.NotifyEmployeeByIdAsync(
            project.OwnerEmployeeId,
            $"🏆 Dự án {project.Name} đã được đánh giá ({project.CompletionScore}%)",
            $"Xếp loại: {project.CompletionRating} · Điểm hoàn thành: {project.CompletionScore}%.",
            "PROJECT",
            project.Id,
            excludeUserId: reviewerId,
            saveChanges: false,
            ct: ct);
        await _notifications.NotifyManagersAsync(
            project.CompanyId,
            null,
            $"🏆 Đánh giá hoàn thành dự án: {project.Name}",
            $"Mã {project.Code} đạt {project.CompletionScore}% ({project.CompletionRating}).",
            "PROJECT",
            project.Id,
            excludeUserId: reviewerId,
            saveChanges: false,
            ct: ct);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã lưu đánh giá mức độ hoàn thành dự án.", project });
    }

    private async Task<(Employee? Owner, List<int> DepartmentIds, string? Error)> ValidateProjectScope(
        SaveProjectDto dto,
        CancellationToken ct)
    {
        var owner = await _db.Employees.FirstOrDefaultAsync(employee => employee.Id == dto.OwnerEmployeeId, ct);
        if (owner == null || owner.CompanyId != dto.CompanyId)
            return (null, new List<int>(), "Người chủ trì phải thuộc hội sở đã chọn.");
        if (!owner.DepartmentId.HasValue)
            return (null, new List<int>(), "Người chủ trì phải thuộc một bộ phận tham gia dự án.");

        var departmentIds = (dto.DepartmentIds ?? new List<int>())
            .Where(departmentId => departmentId > 0)
            .ToHashSet();
        if (dto.DepartmentId.GetValueOrDefault() > 0)
            departmentIds.Add(dto.DepartmentId!.Value);
        if (departmentIds.Count == 0)
            departmentIds.Add(owner.DepartmentId.Value);

        if (!departmentIds.Contains(owner.DepartmentId.Value))
            return (null, new List<int>(), "Bộ phận của người chủ trì phải tham gia dự án.");

        var validDepartmentCount = await _db.Departments.CountAsync(department =>
            department.CompanyId == dto.CompanyId && departmentIds.Contains(department.Id), ct);
        if (validDepartmentCount != departmentIds.Count)
            return (null, new List<int>(), "Một hoặc nhiều bộ phận không thuộc hội sở đã chọn.");

        return (owner, departmentIds.OrderBy(departmentId => departmentId).ToList(), null);
    }

    private async Task<bool> CanReadProjectAsync(Project p, WorkAccessScope scope, CancellationToken ct)
    {
        if (scope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(p.CompanyId, ct);
            return true;
        }
        if (scope.LockedCompanyId != p.CompanyId) return false;
        if (scope.Level == WorkScopeLevel.ManagementDepartment) return true;

        var emp = scope.CurrentEmployee;
        if (emp == null) return false;
        if (p.OwnerEmployeeId == emp.Id) return true;

        if (scope.Level == WorkScopeLevel.PositionManager)
        {
            if (p.DepartmentId.HasValue && scope.ManagedDepartmentIds.Contains(p.DepartmentId.Value)) return true;
            if (await _db.ProjectDepartments.AnyAsync(link =>
                link.ProjectId == p.Id && scope.ManagedDepartmentIds.Contains(link.DepartmentId), ct))
                return true;
        }

        return await _db.Tasks.AnyAsync(task => task.ProjectId == p.Id &&
            (task.AssigneeId == emp.Id || task.BackupAssigneeId == emp.Id), ct);
    }

    private void EnsureFullCompanyProjectMutation(WorkAccessScope scope, int projectCompanyId)
    {
        if (scope.Level == WorkScopeLevel.Global) return;
        if (scope.Level == WorkScopeLevel.ManagementDepartment && scope.LockedCompanyId == projectCompanyId) return;
        throw AppException.Forbidden("Chỉ Giám đốc, Admin hoặc nhân sự Phòng Ban Quản Lý mới được quản lý hạng mục bàn giao.");
    }

    private async Task SyncProjectDepartmentsAsync(int projectId, List<int> departmentIds, CancellationToken ct)
    {
        var existing = await _db.ProjectDepartments
            .Where(link => link.ProjectId == projectId)
            .ToListAsync(ct);
        var departmentIdSet = departmentIds.ToHashSet();
        _db.ProjectDepartments.RemoveRange(existing.Where(link => !departmentIdSet.Contains(link.DepartmentId)));

        var existingDepartmentIdSet = existing.Select(link => link.DepartmentId).ToHashSet();
        foreach (var departmentId in departmentIdSet.Except(existingDepartmentIdSet))
            _db.ProjectDepartments.Add(new ProjectDepartment { ProjectId = projectId, DepartmentId = departmentId });
    }

    private async Task<string?> ValidateDeliverableScope(Project project, SaveProjectDeliverableDto dto, CancellationToken ct)
    {
        var department = await _db.Departments.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == dto.DepartmentId && item.CompanyId == project.CompanyId, ct);
        if (department == null)
            return "Bộ phận phụ trách không thuộc hội sở của dự án.";
        var lead = await _db.Employees.AsNoTracking()
            .FirstOrDefaultAsync(employee => employee.Id == dto.LeadEmployeeId && employee.CompanyId == project.CompanyId, ct);
        if (lead == null || lead.DepartmentId != dto.DepartmentId)
            return "Đầu mối phụ trách phải thuộc bộ phận đã chọn và cùng hội sở.";

        if (!dto.RequirementItemId.HasValue) return null;
        var item = await _db.PositionRequirementItems.AsNoTracking()
            .Where(requirement => requirement.Id == dto.RequirementItemId.Value && requirement.IsActive)
            .Join(_db.PositionRequirementProfiles.AsNoTracking(),
                requirement => requirement.ProfileId,
                profile => profile.Id,
                (requirement, profile) => new { Requirement = requirement, Profile = profile })
            .FirstOrDefaultAsync(ct);
        if (item == null ||
            item.Profile.CompanyId != project.CompanyId ||
            item.Profile.DepartmentId != dto.DepartmentId ||
            (item.Profile.PositionId.HasValue && item.Profile.PositionId != lead.PositionId))
            return "Yêu cầu công việc phải thuộc bộ phận hoặc vị trí của đầu mối phụ trách.";
        return null;
    }

    private async Task<bool> CanSubmitDeliverable(WorkAccessScope scope, ProjectDeliverable deliverable, CancellationToken ct)
    {
        if (scope.IsFullCompanyOrGlobal) return true;
        if (scope.CurrentEmployee != null && deliverable.LeadEmployeeId == scope.CurrentEmployee.Id) return true;
        var leadCode = await _db.Employees.AsNoTracking()
            .Where(employee => employee.Id == deliverable.LeadEmployeeId)
            .Select(employee => employee.EmployeeCode)
            .FirstOrDefaultAsync(ct);
        return !string.IsNullOrWhiteSpace(leadCode) &&
               leadCode.Equals(_access.User.GetEmployeeCode(), StringComparison.OrdinalIgnoreCase);
    }

    private static string? ValidateDeliverableFile(IFormFile file)
    {
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".zip", ".jpg", ".jpeg", ".png"
        };
        return allowed.Contains(extension) ? null : "Định dạng file không hỗ trợ.";
    }

    private async Task<string> StoreDeliverableFile(IFormFile file, int deliverableId, CancellationToken ct, string prefix = "deliverable")
    {
        var rootPath = _environment?.ContentRootPath ?? throw new InvalidOperationException("Application content root is unavailable.");
        var directory = Path.Combine(rootPath, "Storage", "ProjectDeliverables");
        Directory.CreateDirectory(directory);
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var fileName = $"{prefix}_{deliverableId}_{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        await using var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await file.CopyToAsync(stream, ct);
        return $"/storage/ProjectDeliverables/{fileName}";
    }

    private async Task RecalculateDeliverableProgress(int deliverableId, CancellationToken ct)
    {
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == deliverableId, ct);
        if (deliverable == null) return;
        var tasks = await _db.Tasks.Where(task => task.DeliverableId == deliverableId && !task.IsTemplate).ToListAsync(ct);
        deliverable.ProgressPercent = tasks.Count == 0 ? 0 : (int)Math.Round(tasks.Average(task => task.ProgressPercent));
        if (deliverable.Status is not ("SUBMITTED" or "APPROVED"))
            deliverable.Status = deliverable.ProgressPercent >= 100 ? "READY_TO_SUBMIT" : "IN_PROGRESS";
        await _db.SaveChangesAsync(ct);

        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == deliverable.ProjectId, ct);
        if (project == null || !project.UseDeliverables) return;
        var projectDeliverables = await _db.ProjectDeliverables.Where(item => item.ProjectId == project.Id).ToListAsync(ct);
        project.ProgressPercent = projectDeliverables.Count == 0
            ? 0
            : Math.Round((decimal)projectDeliverables.Average(item => item.ProgressPercent), 2);
        if (project.ProgressPercent > 0 && project.Status == "PLANNING")
            project.Status = "ACTIVE";
        await _db.SaveChangesAsync(ct);
    }

    private async Task RecalculateProjectProgress(int projectId, CancellationToken ct)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(item => item.Id == projectId, ct);
        if (project == null || !project.UseDeliverables) return;
        var deliverables = await _db.ProjectDeliverables
            .Where(item => item.ProjectId == projectId)
            .ToListAsync(ct);
        project.ProgressPercent = deliverables.Count == 0
            ? 0
            : Math.Round((decimal)deliverables.Average(item => item.ProgressPercent), 2);
        if (project.ProgressPercent > 0 && project.Status == "PLANNING")
            project.Status = "ACTIVE";
        await _db.SaveChangesAsync(ct);
    }
}
