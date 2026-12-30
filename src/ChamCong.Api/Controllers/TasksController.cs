using System.Linq;
using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/tasks")]
[Route("api/hrm/tasks")]
[Route("api/v1/tasks")]
[Route("api/tasks")]
[Authorize]
public class TasksController : ControllerBase
{
    private static readonly HashSet<string> SupportedTaskStatuses = new(StringComparer.Ordinal)
    {
        "BACKLOG", "TODO", "IN_PROGRESS", "BLOCKED", "DONE"
    };

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment? _environment;
    private readonly INotificationService _notifications;

    public TasksController(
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

    public class SaveTaskDto
    {
        public string TaskType { get; set; } = "TODO"; // PROJECT, RECURRING, TODO
        public int? ProjectId { get; set; }
        public int? DeliverableId { get; set; }
        public int? RequirementItemId { get; set; }
        public int CompanyId { get; set; }
        public int? DepartmentId { get; set; }
        public string Title { get; set; } = "";
        public string? Description { get; set; }
        public int AssigneeId { get; set; }
        public int? BackupAssigneeId { get; set; }
        public DateTime? StartDate { get; set; }
        public DateTime DueDate { get; set; }
        public string Priority { get; set; } = "MEDIUM"; // LOW, MEDIUM, HIGH, URGENT
        public string Status { get; set; } = "TODO"; // BACKLOG, TODO, IN_PROGRESS, BLOCKED, DONE
        public string? BlockerReason { get; set; }
        public int ProgressPercent { get; set; }
        public string? RecurrenceRule { get; set; }
        public bool IsTemplate { get; set; }
        public bool RequireAttachment { get; set; }
        public bool? MarkForToday { get; set; }
        public string? TodayFocusNote { get; set; }
    }

    public class ToggleTodayFocusDto
    {
        public bool IsToday { get; set; }
        public DateTime? FocusDate { get; set; }
        public string? Note { get; set; }
    }

    public class UpdateTaskStatusDto
    {
        public string Status { get; set; } = "TODO"; // BACKLOG, TODO, IN_PROGRESS, BLOCKED, DONE
        public string? BlockerReason { get; set; }
        public int? ProgressPercent { get; set; }
    }

    public class SaveChecklistItemDto
    {
        public string ItemTitle { get; set; } = "";
        public int StepOrder { get; set; } = 1;
    }

    private static bool TryNormalizeTaskStatus(string? value, out string status)
    {
        status = value?.Trim().ToUpperInvariant() ?? string.Empty;
        return SupportedTaskStatuses.Contains(status);
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? projectId = null,
        [FromQuery] int? companyId = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] int? assigneeId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? taskType = null,
        [FromQuery] string? priority = null,
        [FromQuery] bool? isTemplate = null,
        CancellationToken ct = default,
        [FromQuery] bool? onlyToday = null,
        [FromQuery] string? focusDate = null)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;

        if (scope.Level == WorkScopeLevel.Self && currentEmp == null)
            return Ok(Array.Empty<object>());

        var q = from t in _db.Tasks.AsNoTracking()
                join c in _db.Companies.AsNoTracking() on t.CompanyId equals c.Id
                join a in _db.Employees.AsNoTracking() on t.AssigneeId equals a.Id
                join b in _db.Employees.AsNoTracking() on t.BackupAssigneeId equals b.Id into backupGrp
                from backup in backupGrp.DefaultIfEmpty()
                join p in _db.Projects.AsNoTracking() on t.ProjectId equals p.Id into projGrp
                from proj in projGrp.DefaultIfEmpty()
                join d in _db.Departments.AsNoTracking() on t.DepartmentId equals d.Id into deptGrp
                from dept in deptGrp.DefaultIfEmpty()
                select new
                {
                    Task = t,
                    CompanyName = c.Name,
                    CompanyCode = c.Code,
                    AssigneeName = a.FullName,
                    AssigneeCode = a.EmployeeCode,
                    AssigneeDeptId = a.DepartmentId,
                    AssigneePosId = a.PositionId,
                    BackupName = backup != null ? backup.FullName : null,
                    BackupCode = backup != null ? backup.EmployeeCode : null,
                    ProjectName = proj != null ? proj.Name : null,
                    ProjectCode = proj != null ? proj.Code : null,
                    DepartmentName = dept != null ? dept.Name : null
                };

        if (companyId.HasValue)
        {
            if (scope.Level == WorkScopeLevel.Global)
                await _access.EnsureCompanyAsync(companyId.Value, ct);
            else if (scope.LockedCompanyId != companyId.Value)
                throw AppException.NotFound();
            q = q.Where(x => x.Task.CompanyId == companyId.Value);
        }
        else
        {
            if (scope.Level == WorkScopeLevel.Global)
            {
                var allowed = await _access.AllowedCompanyIdsAsync(ct);
                if (allowed != null) q = q.Where(x => allowed.Contains(x.Task.CompanyId));
            }
            else if (scope.LockedCompanyId.HasValue)
            {
                q = q.Where(x => x.Task.CompanyId == scope.LockedCompanyId.Value);
            }
        }

        if (scope.Level == WorkScopeLevel.PositionManager && currentEmp != null)
        {
            var managedPosIds = scope.ManagedPositionIds;
            var isTopMgr = scope.IsTopDepartmentManager;
            var lockedDeptId = scope.LockedDepartmentId;
            q = q.Where(x =>
                x.Task.AssigneeId == currentEmp.Id ||
                x.Task.BackupAssigneeId == currentEmp.Id ||
                (x.AssigneePosId.HasValue && managedPosIds.Contains(x.AssigneePosId.Value)) ||
                (!x.AssigneePosId.HasValue && isTopMgr && lockedDeptId.HasValue && x.AssigneeDeptId == lockedDeptId.Value) ||
                _db.Projects.Any(project => project.Id == x.Task.ProjectId && project.OwnerEmployeeId == currentEmp.Id));
        }
        else if (scope.Level == WorkScopeLevel.Self && currentEmp != null)
        {
            q = q.Where(x => x.Task.AssigneeId == currentEmp.Id || x.Task.BackupAssigneeId == currentEmp.Id ||
                _db.Projects.Any(project => project.Id == x.Task.ProjectId && project.OwnerEmployeeId == currentEmp.Id));
        }

        if (projectId.HasValue) q = q.Where(x => x.Task.ProjectId == projectId.Value);
        if (departmentId.HasValue) q = q.Where(x => x.Task.DepartmentId == departmentId.Value);
        if (assigneeId.HasValue) q = q.Where(x => x.Task.AssigneeId == assigneeId.Value);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(x => x.Task.Status == status.Trim());
        if (!string.IsNullOrWhiteSpace(taskType)) q = q.Where(x => x.Task.TaskType == taskType.Trim());
        if (!string.IsNullOrWhiteSpace(priority)) q = q.Where(x => x.Task.Priority == priority.Trim());
        if (isTemplate.HasValue) q = q.Where(x => x.Task.IsTemplate == isTemplate.Value);

        var targetFocusDate = DateTime.Today;
        if (!string.IsNullOrWhiteSpace(focusDate) &&
            DateTime.TryParseExact(focusDate.Trim(), "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var parsedFocusDate))
        {
            targetFocusDate = parsedFocusDate.Date;
        }
        if (onlyToday == true)
        {
            q = q.Where(x => x.Task.TodayFocusDate.HasValue && x.Task.TodayFocusDate.Value.Date == targetFocusDate);
        }

        var rawList = await q.OrderBy(x => x.Task.DueDate).ToListAsync(ct);
        var taskIds = rawList.Select(x => x.Task.Id).ToList();

        // Lấy thống kê checklist cho từng task
        var checklistStats = await _db.TaskChecklists.AsNoTracking()
            .Where(c => taskIds.Contains(c.TaskId))
            .GroupBy(c => c.TaskId)
            .Select(g => new
            {
                TaskId = g.Key,
                Total = g.Count(),
                Completed = g.Count(c => c.IsCompleted)
            })
            .ToDictionaryAsync(x => x.TaskId, ct);

        var today = DateTime.Today;
        var result = rawList.Select(x =>
        {
            checklistStats.TryGetValue(x.Task.Id, out var stat);
            return new
            {
                x.Task.Id,
                x.Task.TaskType,
                x.Task.ProjectId,
                x.Task.DeliverableId,
                x.Task.RequirementItemId,
                x.ProjectName,
                x.ProjectCode,
                x.Task.CompanyId,
                x.CompanyName,
                x.CompanyCode,
                x.Task.DepartmentId,
                x.DepartmentName,
                x.Task.Title,
                x.Task.Description,
                x.Task.AssigneeId,
                x.AssigneeName,
                x.AssigneeCode,
                x.Task.BackupAssigneeId,
                x.BackupName,
                x.BackupCode,
                x.Task.AssignedByUserId,
                x.Task.StartDate,
                x.Task.DueDate,
                x.Task.CompletedAt,
                x.Task.Priority,
                x.Task.Status,
                x.Task.BlockerReason,
                x.Task.ProgressPercent,
                x.Task.RecurrenceRule,
                x.Task.IsTemplate,
                x.Task.RequireAttachment,
                x.Task.AttachmentType,
                x.Task.AttachmentName,
                x.Task.AttachmentUrl,
                x.Task.TodayFocusDate,
                x.Task.TodayFocusNote,
                x.Task.TodayMarkedAt,
                IsMarkedToday = x.Task.TodayFocusDate.HasValue && x.Task.TodayFocusDate.Value.Date == targetFocusDate,
                x.Task.CreatedAt,
                TotalChecklists = stat?.Total ?? 0,
                CompletedChecklists = stat?.Completed ?? 0,
                IsOverdue = x.Task.Status != "DONE" && x.Task.DueDate < today
            };
        });

        return Ok(result);
    }

    /// <summary>
    /// Đánh dấu hoặc bỏ đánh dấu công việc làm hôm nay để báo cáo cho Trưởng phòng / Ban Giám Đốc.
    /// </summary>
    [HttpPatch("{id:int}/today-focus")]
    public async Task<IActionResult> ToggleTodayFocus(int id, [FromBody] ToggleTodayFocusDto dto, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });

        await EnsureTaskEditAccessAsync(task, ct);

        var targetDate = (dto.FocusDate ?? DateTime.Today).Date;
        if (dto.IsToday)
        {
            task.TodayFocusDate = targetDate;
            task.TodayMarkedAt = DateTime.UtcNow;
            if (dto.Note != null)
            {
                task.TodayFocusNote = Text.Clean(dto.Note, 500);
            }
        }
        else
        {
            task.TodayFocusDate = null;
            task.TodayMarkedAt = null;
            if (dto.Note != null)
            {
                task.TodayFocusNote = Text.Clean(dto.Note, 500);
            }
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log(
            "TaskItem",
            task.Id,
            dto.IsToday ? "MarkTodayFocus" : "UnmarkTodayFocus",
            new { task.Title, TodayFocusDate = task.TodayFocusDate?.ToString("yyyy-MM-dd"), task.TodayFocusNote },
            companyId: task.CompanyId);

        return Ok(new
        {
            id = task.Id,
            todayFocusDate = task.TodayFocusDate,
            todayFocusNote = task.TodayFocusNote,
            todayMarkedAt = task.TodayMarkedAt,
            isMarkedToday = task.TodayFocusDate.HasValue && task.TodayFocusDate.Value.Date == DateTime.Today,
            message = dto.IsToday
                ? $"Đã đánh dấu \"{task.Title}\" là công việc làm hôm nay ({targetDate:dd/MM/yyyy})."
                : $"Đã bỏ đánh dấu công việc hôm nay cho \"{task.Title}\"."
        });
    }

    /// <summary>
    /// Báo cáo công việc hôm nay theo nhân viên cho Trưởng phòng / Ban Giám Đốc theo dõi nhân sự hôm nay đang làm gì.
    /// </summary>
    [HttpGet("today-report")]
    public async Task<IActionResult> GetTodayReport(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] string? date,
        CancellationToken ct = default)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;

        var targetDate = DateTime.Today;
        if (!string.IsNullOrWhiteSpace(date) &&
            DateTime.TryParseExact(date.Trim(), "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var parsedDate))
        {
            targetDate = parsedDate.Date;
        }

        if (scope.Level == WorkScopeLevel.Self && currentEmp == null)
        {
            return Ok(new
            {
                date = targetDate.ToString("yyyy-MM-dd"),
                totalEmployeesInScope = 0,
                employeesWithTodayTasks = 0,
                employeesWithoutTodayTasks = 0,
                totalTodayTasks = 0,
                completedTodayTasks = 0,
                inProgressTodayTasks = 0,
                blockedTodayTasks = 0,
                employees = Array.Empty<object>()
            });
        }

        // 1. Lọc danh sách nhân sự trong phạm vi quản lý
        var empQuery = _db.Employees.AsNoTracking()
            .Where(e => (e.EndDate == null || e.EndDate >= targetDate) && e.EmploymentStatus != "RESIGNED");

        if (companyId.HasValue)
        {
            if (scope.Level == WorkScopeLevel.Global)
            {
                await _access.EnsureCompanyAsync(companyId.Value, ct);
                empQuery = empQuery.Where(e => e.CompanyId == companyId.Value);
            }
            else if (scope.LockedCompanyId.HasValue)
            {
                if (scope.LockedCompanyId.Value != companyId.Value)
                {
                    return Ok(new
                    {
                        date = targetDate.ToString("yyyy-MM-dd"),
                        totalEmployeesInScope = 0,
                        employeesWithTodayTasks = 0,
                        employeesWithoutTodayTasks = 0,
                        totalTodayTasks = 0,
                        completedTodayTasks = 0,
                        inProgressTodayTasks = 0,
                        blockedTodayTasks = 0,
                        employees = Array.Empty<object>()
                    });
                }
                empQuery = empQuery.Where(e => e.CompanyId == scope.LockedCompanyId.Value);
            }
        }
        else
        {
            if (scope.Level == WorkScopeLevel.Global)
            {
                var allowed = await _access.AllowedCompanyIdsAsync(ct);
                if (allowed != null) empQuery = empQuery.Where(e => allowed.Contains(e.CompanyId));
            }
            else if (scope.LockedCompanyId.HasValue)
            {
                empQuery = empQuery.Where(e => e.CompanyId == scope.LockedCompanyId.Value);
            }
        }

        if (scope.Level == WorkScopeLevel.PositionManager && currentEmp != null)
        {
            var managedPosIds = scope.ManagedPositionIds;
            var isTopMgr = scope.IsTopDepartmentManager;
            var lockedDeptId = scope.LockedDepartmentId;
            empQuery = empQuery.Where(e =>
                e.Id == currentEmp.Id ||
                (e.PositionId.HasValue && managedPosIds.Contains(e.PositionId.Value)) ||
                (!e.PositionId.HasValue && isTopMgr && lockedDeptId.HasValue && e.DepartmentId == lockedDeptId.Value));
        }
        else if (scope.Level == WorkScopeLevel.Self && currentEmp != null)
        {
            empQuery = empQuery.Where(e => e.Id == currentEmp.Id);
        }

        if (departmentId.HasValue && departmentId.Value > 0)
        {
            empQuery = empQuery.Where(e => e.DepartmentId == departmentId.Value);
        }

        var employees = await empQuery
            .OrderBy(e => e.DepartmentId)
            .ThenBy(e => e.SortOrder)
            .ThenBy(e => e.FullName)
            .ToListAsync(ct);

        var empIds = employees.Select(e => e.Id).ToList();
        var deptIds = employees.Where(e => e.DepartmentId.HasValue).Select(e => e.DepartmentId!.Value).Distinct().ToList();
        var deptMap = deptIds.Count > 0
            ? await _db.Departments.AsNoTracking()
                .Where(d => deptIds.Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.Name, ct)
            : new Dictionary<int, string>();

        // 2. Lấy toàn bộ task được đánh dấu làm trong ngày targetDate của các nhân sự trong phạm vi
        var markedTasks = empIds.Count > 0
            ? await (from t in _db.Tasks.AsNoTracking()
                     join p in _db.Projects.AsNoTracking() on t.ProjectId equals p.Id into projGrp
                     from proj in projGrp.DefaultIfEmpty()
                     where !t.IsTemplate &&
                           t.TodayFocusDate.HasValue &&
                           t.TodayFocusDate.Value.Date == targetDate &&
                           (empIds.Contains(t.AssigneeId) || (t.BackupAssigneeId.HasValue && empIds.Contains(t.BackupAssigneeId.Value)))
                     orderby t.Priority == "URGENT" ? 0 : t.Priority == "HIGH" ? 1 : t.Priority == "MEDIUM" ? 2 : 3, t.DueDate
                     select new
                     {
                         Task = t,
                         ProjectName = proj != null ? proj.Name : null,
                         ProjectCode = proj != null ? proj.Code : null
                     }).ToListAsync(ct)
            : new();

        var taskIds = markedTasks.Select(x => x.Task.Id).ToList();
        var checklistStats = taskIds.Count > 0
            ? await _db.TaskChecklists.AsNoTracking()
                .Where(c => taskIds.Contains(c.TaskId))
                .GroupBy(c => c.TaskId)
                .Select(g => new { TaskId = g.Key, Total = g.Count(), Completed = g.Count(c => c.IsCompleted) })
                .ToDictionaryAsync(x => x.TaskId, ct)
            : new();

        var today = DateTime.Today;
        var tasksByEmpId = new Dictionary<int, List<object>>();
        foreach (var item in markedTasks)
        {
            checklistStats.TryGetValue(item.Task.Id, out var stat);
            var formatted = new
            {
                item.Task.Id,
                item.Task.Title,
                item.Task.Description,
                item.Task.ProjectId,
                item.ProjectName,
                item.ProjectCode,
                item.Task.Status,
                item.Task.Priority,
                item.Task.ProgressPercent,
                item.Task.DueDate,
                item.Task.BlockerReason,
                item.Task.TodayFocusDate,
                item.Task.TodayFocusNote,
                item.Task.TodayMarkedAt,
                IsMarkedToday = item.Task.TodayFocusDate.HasValue && item.Task.TodayFocusDate.Value.Date == today,
                IsOverdue = item.Task.Status != "DONE" && item.Task.DueDate < today,
                TotalChecklists = stat?.Total ?? 0,
                CompletedChecklists = stat?.Completed ?? 0
            };

            if (!tasksByEmpId.TryGetValue(item.Task.AssigneeId, out var list))
            {
                list = new List<object>();
                tasksByEmpId[item.Task.AssigneeId] = list;
            }
            list.Add(formatted);
        }

        var empItems = employees.Select(e =>
        {
            tasksByEmpId.TryGetValue(e.Id, out var eTasks);
            var empMarkedRaw = markedTasks.Where(x => x.Task.AssigneeId == e.Id).ToList();
            string deptName = e.DepartmentId.HasValue && deptMap.TryGetValue(e.DepartmentId.Value, out var dn) ? dn : "Chưa phân bộ phận";

            return new
            {
                employeeId = e.Id,
                employeeCode = e.EmployeeCode,
                fullName = e.FullName,
                departmentId = e.DepartmentId,
                departmentName = deptName,
                positionTitle = e.PositionTitle ?? "",
                hasTodayTasks = empMarkedRaw.Count > 0,
                totalTodayTasks = empMarkedRaw.Count,
                completedCount = empMarkedRaw.Count(x => x.Task.Status == "DONE"),
                inProgressCount = empMarkedRaw.Count(x => x.Task.Status == "IN_PROGRESS"),
                blockedCount = empMarkedRaw.Count(x => x.Task.Status == "BLOCKED"),
                avgProgress = empMarkedRaw.Count > 0 ? (int)Math.Round(empMarkedRaw.Average(x => x.Task.ProgressPercent)) : 0,
                tasks = eTasks ?? new List<object>()
            };
        })
        .OrderByDescending(x => x.hasTodayTasks)
        .ThenByDescending(x => x.blockedCount)
        .ThenBy(x => x.departmentName)
        .ThenBy(x => x.fullName)
        .ToList();

        return Ok(new
        {
            date = targetDate.ToString("yyyy-MM-dd"),
            totalEmployeesInScope = empItems.Count,
            employeesWithTodayTasks = empItems.Count(x => x.hasTodayTasks),
            employeesWithoutTodayTasks = empItems.Count(x => !x.hasTodayTasks),
            totalTodayTasks = markedTasks.Count,
            completedTodayTasks = markedTasks.Count(x => x.Task.Status == "DONE"),
            inProgressTodayTasks = markedTasks.Count(x => x.Task.Status == "IN_PROGRESS"),
            blockedTodayTasks = markedTasks.Count(x => x.Task.Status == "BLOCKED"),
            employees = empItems
        });
    }

    [HttpGet("department-assignees")]
    public async Task<IActionResult> GetDepartmentAssignees([FromQuery] int? projectId, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;
        HashSet<int>? departmentIds = null;
        int companyId;
        bool filterByManagedPosition = false;

        if (projectId.HasValue)
        {
            var project = await _db.Projects.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == projectId.Value, ct);
            if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });

            companyId = project.CompanyId;
            var projectDeptIds = (await _db.ProjectDepartments.AsNoTracking()
                .Where(link => link.ProjectId == project.Id)
                .Select(link => link.DepartmentId)
                .ToListAsync(ct))
                .ToHashSet();
            if (project.DepartmentId.HasValue)
                projectDeptIds.Add(project.DepartmentId.Value);

            if (scope.Level == WorkScopeLevel.Global)
            {
                await _access.EnsureCompanyAsync(project.CompanyId, ct);
                departmentIds = projectDeptIds;
            }
            else if (scope.Level == WorkScopeLevel.ManagementDepartment)
            {
                if (scope.LockedCompanyId != project.CompanyId)
                    return NotFound(new { message = "Không tìm thấy dự án." });
                departmentIds = projectDeptIds;
            }
            else if (currentEmp != null)
            {
                if (currentEmp.CompanyId != project.CompanyId)
                    return NotFound(new { message = "Không tìm thấy dự án." });

                var isOwner = project.OwnerEmployeeId == currentEmp.Id;
                var isAssigned = await _db.Tasks.AnyAsync(task =>
                    task.ProjectId == project.Id &&
                    (task.AssigneeId == currentEmp.Id || task.BackupAssigneeId == currentEmp.Id), ct);

                if (scope.Level == WorkScopeLevel.PositionManager)
                {
                    var deptParticipates = projectDeptIds.Overlaps(scope.ManagedDepartmentIds);
                    if (!isOwner && !isAssigned && !deptParticipates)
                        return NotFound(new { message = "Không tìm thấy dự án." });
                    departmentIds = projectDeptIds;
                    filterByManagedPosition = !isOwner;
                }
                else
                {
                    if (!isOwner && !isAssigned)
                        return NotFound(new { message = "Không tìm thấy dự án." });
                    departmentIds = projectDeptIds;
                }
            }
            else
            {
                return NotFound(new { message = "Không tìm thấy dự án." });
            }
        }
        else
        {
            if (scope.Level == WorkScopeLevel.ManagementDepartment && scope.LockedCompanyId.HasValue)
            {
                companyId = scope.LockedCompanyId.Value;
                departmentIds = null; // Toàn bộ nhân sự trong Hội sở
            }
            else if (scope.Level == WorkScopeLevel.PositionManager && scope.LockedCompanyId.HasValue)
            {
                companyId = scope.LockedCompanyId.Value;
                departmentIds = scope.ManagedDepartmentIds;
                filterByManagedPosition = true;
            }
            else
            {
                throw AppException.Forbidden("Chỉ trưởng bộ phận hoặc Phòng Ban Quản Lý mới sử dụng danh sách nhân sự này.");
            }
        }

        var empQuery = _db.Employees.AsNoTracking()
            .Where(employee =>
                employee.CompanyId == companyId &&
                (!employee.EndDate.HasValue || employee.EndDate.Value >= DateTime.Today) &&
                employee.EmploymentStatus != "RESIGNED");

        if (departmentIds != null)
        {
            empQuery = empQuery.Where(employee =>
                employee.DepartmentId.HasValue && departmentIds.Contains(employee.DepartmentId.Value));
        }

        var employees = await empQuery
            .OrderBy(employee => employee.FullName)
            .Select(employee => new
            {
                employee.Id,
                employee.CompanyId,
                employee.EmployeeCode,
                employee.FullName,
                employee.DepartmentId,
                employee.PositionId,
                employee.PositionTitle,
                employee.EmploymentStatus
            })
            .ToListAsync(ct);

        if (filterByManagedPosition)
        {
            employees = employees
                .Where(e => scope.ManagesEmployeePosition(e.DepartmentId, e.PositionId))
                .ToList();
        }

        return Ok(employees);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        if (!await CanReadTaskAsync(task, ct))
            return NotFound(new { message = "Không tìm thấy công việc." });

        var assignee = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == task.AssigneeId, ct);
        var backup = task.BackupAssigneeId.HasValue ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == task.BackupAssigneeId.Value, ct) : null;
        var project = task.ProjectId.HasValue ? await _db.Projects.AsNoTracking().FirstOrDefaultAsync(p => p.Id == task.ProjectId.Value, ct) : null;
        var checklists = await _db.TaskChecklists.AsNoTracking()
            .Where(c => c.TaskId == id)
            .OrderBy(c => c.StepOrder)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        return Ok(new
        {
            task,
            assignee = assignee != null ? new { assignee.Id, assignee.EmployeeCode, assignee.FullName } : null,
            backup = backup != null ? new { backup.Id, backup.EmployeeCode, backup.FullName } : null,
            project = project != null ? new { project.Id, project.Code, project.Name } : null,
            checklists,
            totalChecklists = checklists.Count,
            completedChecklists = checklists.Count(c => c.IsCompleted)
        });
    }

    [HttpGet("{id:int}/attachment/file")]
    public async Task<IActionResult> DownloadAttachment(int id, CancellationToken ct)
    {
        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(item => item.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        if (!await CanReadTaskAsync(task, ct))
            return NotFound(new { message = "Không tìm thấy công việc." });
        if (task.AttachmentType != "FILE" || string.IsNullOrWhiteSpace(task.AttachmentStoredFileName))
            return NotFound(new { message = "Task không có file đính kèm." });

        var storedFileName = task.AttachmentStoredFileName;
        if (Path.GetFileName(storedFileName) != storedFileName)
            return NotFound(new { message = "Không tìm thấy file đính kèm." });
        var filePath = Path.Combine(GetTaskAttachmentDirectory(), storedFileName);
        if (!System.IO.File.Exists(filePath))
            return NotFound(new { message = "Không tìm thấy file đính kèm." });

        return PhysicalFile(
            filePath,
            "application/octet-stream",
            task.AttachmentName ?? "task-attachment");
    }

    [HttpPut("{id:int}/attachment")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 20 * 1024 * 1024)]
    public async Task<IActionResult> SetAttachment(
        int id,
        [FromForm] IFormFile? file,
        [FromForm] string? link,
        CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskEditAccessAsync(task, ct);

        if (file != null && file.Length == 0)
            return BadRequest(new { message = "File đính kèm không hợp lệ." });

        var hasFile = file != null;
        var hasLink = !string.IsNullOrWhiteSpace(link);
        if (hasFile == hasLink)
            return BadRequest(new { message = "Chọn một file hoặc nhập một liên kết Google Drive." });

        Uri? driveUri = null;
        if (hasLink)
        {
            if (!Uri.TryCreate(link?.Trim(), UriKind.Absolute, out driveUri) ||
                driveUri.Scheme != Uri.UriSchemeHttps ||
                !(driveUri.Host.Equals("drive.google.com", StringComparison.OrdinalIgnoreCase) ||
                  driveUri.Host.Equals("docs.google.com", StringComparison.OrdinalIgnoreCase)))
                return BadRequest(new { message = "Nhập liên kết Google Drive hoặc Google Docs hợp lệ (HTTPS)." });
        }

        string? storedFileName = null;
        string? filePath = null;
        if (file != null)
        {
            if (file.Length > 20 * 1024 * 1024)
                return BadRequest(new { message = "File đính kèm không được vượt quá 20 MB." });

            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            var allowedExtensions = new HashSet<string>(StringComparer.Ordinal)
            {
                ".csv", ".doc", ".docx", ".jpg", ".jpeg", ".pdf", ".png", ".ppt", ".pptx", ".txt", ".xls", ".xlsx"
            };
            if (!allowedExtensions.Contains(extension))
                return BadRequest(new { message = "Định dạng file chưa được hỗ trợ." });

            Directory.CreateDirectory(GetTaskAttachmentDirectory());
            storedFileName = $"task-{task.Id}-{Guid.NewGuid():N}{extension}";
            filePath = Path.Combine(GetTaskAttachmentDirectory(), storedFileName);
        }

        var previousStoredFileName = task.AttachmentStoredFileName;
        try
        {
            if (file != null && filePath != null)
            {
                await using var stream = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                await file.CopyToAsync(stream, ct);
            }

            task.AttachmentType = file != null ? "FILE" : "LINK";
            task.AttachmentName = file != null
                ? Path.GetFileName(file.FileName)
                : driveUri!.Host.StartsWith("docs.", StringComparison.OrdinalIgnoreCase) ? "Google Docs" : "Google Drive";
            task.AttachmentUrl = driveUri?.ToString();
            task.AttachmentStoredFileName = storedFileName;
            await _db.SaveChangesAsync(ct);
        }
        catch
        {
            if (filePath != null && System.IO.File.Exists(filePath))
                System.IO.File.Delete(filePath);
            throw;
        }

        if (!string.IsNullOrWhiteSpace(previousStoredFileName) &&
            previousStoredFileName != storedFileName)
            DeleteStoredTaskAttachment(task.Id, previousStoredFileName);

        _audit.Log("TaskItem", task.Id, "UpdateTaskAttachment",
            new { task.AttachmentType, task.AttachmentName }, companyId: task.CompanyId);
        return Ok(new
        {
            message = "Đã cập nhật file đính kèm.",
            attachment = new { task.AttachmentType, task.AttachmentName, task.AttachmentUrl }
        });
    }

    [HttpDelete("{id:int}/attachment")]
    public async Task<IActionResult> DeleteAttachment(int id, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskEditAccessAsync(task, ct);
        if (task.RequireAttachment && task.Status == "DONE")
            return BadRequest(new { message = "Không thể xóa đính kèm bắt buộc khi công việc đã hoàn thành." });

        var previousStoredFileName = task.AttachmentStoredFileName;
        task.AttachmentType = null;
        task.AttachmentName = null;
        task.AttachmentUrl = null;
        task.AttachmentStoredFileName = null;
        await _db.SaveChangesAsync(ct);
        if (!string.IsNullOrWhiteSpace(previousStoredFileName))
            DeleteStoredTaskAttachment(task.Id, previousStoredFileName);

        _audit.Log("TaskItem", task.Id, "DeleteTaskAttachment", new { task.Title }, companyId: task.CompanyId);
        return Ok(new { message = "Đã xóa file đính kèm." });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveTaskDto dto, CancellationToken ct)
    {
        dto.ProjectId = dto.ProjectId.GetValueOrDefault() > 0 ? dto.ProjectId : null;
        dto.DeliverableId = dto.DeliverableId.GetValueOrDefault() > 0 ? dto.DeliverableId : null;
        dto.RequirementItemId = dto.RequirementItemId.GetValueOrDefault() > 0 ? dto.RequirementItemId : null;
        dto.DepartmentId = dto.DepartmentId.GetValueOrDefault() > 0 ? dto.DepartmentId : null;
        dto.BackupAssigneeId = dto.BackupAssigneeId.GetValueOrDefault() > 0 ? dto.BackupAssigneeId : null;

        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        var currentEmp = scope.CurrentEmployee;
        bool isProjectOwner = false;

        if (scope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        }
        else if (scope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (dto.CompanyId != scope.LockedCompanyId)
                throw AppException.Forbidden("Không thể tạo công việc ngoài hội sở của bạn.");
        }
        else if (scope.Level == WorkScopeLevel.PositionManager)
        {
            if (currentEmp == null || dto.CompanyId != scope.LockedCompanyId)
                throw AppException.Forbidden("Không thể tạo công việc ngoài hội sở của bạn.");
            if (dto.ProjectId.HasValue)
            {
                isProjectOwner = await _db.Projects.AnyAsync(project =>
                    project.Id == dto.ProjectId.Value &&
                    project.CompanyId == currentEmp.CompanyId &&
                    project.OwnerEmployeeId == currentEmp.Id, ct);
            }
        }
        else
        {
            if (currentEmp == null)
                throw AppException.Forbidden("Không tìm thấy hồ sơ nhân viên đang hoạt động.");
            if (dto.CompanyId != currentEmp.CompanyId)
                throw AppException.Forbidden("Không thể tạo công việc ngoài hội sở của bạn.");

            if (dto.ProjectId.HasValue)
            {
                if (!await _db.Projects.AnyAsync(project =>
                    project.Id == dto.ProjectId.Value &&
                    project.CompanyId == currentEmp.CompanyId &&
                    project.OwnerEmployeeId == currentEmp.Id, ct))
                    throw AppException.Forbidden("Chỉ chủ dự án mới được tạo công việc trong dự án của mình.");
                isProjectOwner = true;
            }
            else
            {
                if (dto.AssigneeId > 0 && dto.AssigneeId != currentEmp.Id)
                    throw AppException.Forbidden("Công việc cá nhân chỉ có thể được giao cho chính bạn.");
                if (dto.DepartmentId.HasValue && dto.DepartmentId != currentEmp.DepartmentId)
                    throw AppException.Forbidden("Công việc cá nhân phải thuộc bộ phận của bạn.");
                if (dto.BackupAssigneeId.HasValue)
                    throw AppException.Forbidden("Công việc cá nhân không hỗ trợ người dự phòng.");

                dto.AssigneeId = currentEmp.Id;
                dto.DepartmentId = currentEmp.DepartmentId;
                dto.TaskType = "TODO";
                dto.IsTemplate = false;
                dto.RecurrenceRule = null;
            }
        }

        await EnsureProjectIsInProgressAsync(dto.ProjectId, dto.CompanyId, ct);
        if (!TryNormalizeTaskStatus(dto.Status, out var status))
        {
            return BadRequest(new { message = "Trạng thái công việc không hợp lệ." });
        }
        if (status == "DONE" && dto.RequireAttachment)
            return BadRequest(new { message = "Công việc yêu cầu file hoặc link đính kèm trước khi hoàn thành." });
        var title = Text.Required(dto.Title, "Tiêu đề công việc", 250).Trim();
        var assignee = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.AssigneeId, ct);
        if (assignee == null || assignee.CompanyId != dto.CompanyId)
            return BadRequest(new { message = "Người được giao việc không hợp lệ trong hội sở đã chọn." });
        if (scope.Level == WorkScopeLevel.PositionManager && !isProjectOwner &&
            !scope.ManagesEmployeePosition(assignee.DepartmentId, assignee.PositionId))
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc cho nhân viên thuộc quyền quản lý của mình." });
        var taskDepartmentId = dto.DepartmentId ?? assignee.DepartmentId;
        if (scope.Level == WorkScopeLevel.PositionManager && !isProjectOwner &&
            !scope.ManagesDepartment(taskDepartmentId))
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc trong bộ phận thuộc quyền quản lý của mình." });
        var scopeValidation = await ValidateTaskScope(dto, assignee, ct);
        if (scopeValidation != null) return BadRequest(new { message = scopeValidation });

        var currentUserId = _access.User.UserId();
        var taskType = string.IsNullOrWhiteSpace(dto.TaskType) ? "TODO" : dto.TaskType.Trim().ToUpperInvariant();
        var requirementItemId = dto.RequirementItemId;
        if (dto.DeliverableId.HasValue)
        {
            var deliverableRequirementId = await _db.ProjectDeliverables.AsNoTracking()
                .Where(item => item.Id == dto.DeliverableId.Value)
                .Select(item => item.RequirementItemId)
                .FirstOrDefaultAsync(ct);
            requirementItemId ??= deliverableRequirementId;
        }

        var task = new TaskItem
        {
            TaskType = taskType,
            ProjectId = dto.ProjectId,
            DeliverableId = dto.DeliverableId,
            RequirementItemId = requirementItemId,
            CompanyId = dto.CompanyId,
            DepartmentId = taskDepartmentId,
            Title = title,
            Description = Text.Clean(dto.Description, 1000),
            AssigneeId = dto.AssigneeId,
            BackupAssigneeId = dto.BackupAssigneeId,
            AssignedByUserId = currentUserId,
            StartDate = dto.StartDate,
            DueDate = dto.DueDate,
            Priority = string.IsNullOrWhiteSpace(dto.Priority) ? "MEDIUM" : dto.Priority.Trim().ToUpperInvariant(),
            Status = status,
            BlockerReason = Text.Clean(dto.BlockerReason, 500),
            ProgressPercent = Math.Clamp(dto.ProgressPercent, 0, 100),
            RecurrenceRule = dto.RecurrenceRule?.Trim(),
            IsTemplate = dto.IsTemplate,
            RequireAttachment = dto.RequireAttachment,
            TodayFocusDate = dto.MarkForToday == true ? DateTime.Today : null,
            TodayFocusNote = dto.MarkForToday == true ? Text.Clean(dto.TodayFocusNote, 500) : null,
            TodayMarkedAt = dto.MarkForToday == true ? DateTime.UtcNow : null,
            CreatedAt = DateTime.UtcNow
        };

        _db.Tasks.Add(task);
        await _db.SaveChangesAsync(ct);
        await AddDefaultRequirementChecklists(task, ct);
        if (task.DeliverableId.HasValue)
            await RecalculateDeliverableProgress(task.DeliverableId.Value, ct);
        else if (task.ProjectId.HasValue)
            await RecalculateProjectProgress(task.ProjectId.Value, ct);
        _audit.Log("TaskItem", task.Id, "CreateTask", new { task.Title, task.TaskType, task.AssigneeId }, companyId: task.CompanyId);
        await _db.SaveChangesAsync(ct);

        if (!task.IsTemplate)
        {
            await _notifications.NotifyEmployeeByIdAsync(
                task.AssigneeId,
                $"📌 Công việc mới: {task.Title}",
                $"Hạn hoàn thành: {task.DueDate:dd/MM/yyyy} · Độ ưu tiên: {task.Priority}.",
                "TASK",
                task.Id,
                excludeUserId: currentUserId,
                saveChanges: false,
                ct: ct);

            if (task.BackupAssigneeId.HasValue && task.BackupAssigneeId.Value != task.AssigneeId)
            {
                await _notifications.NotifyEmployeeByIdAsync(
                    task.BackupAssigneeId.Value,
                    $"📌 Công việc phối hợp: {task.Title}",
                    $"Bạn là người dự phòng thực hiện công việc đến hạn {task.DueDate:dd/MM/yyyy}.",
                    "TASK",
                    task.Id,
                    excludeUserId: currentUserId,
                    saveChanges: false,
                    ct: ct);
            }

            await _db.SaveChangesAsync(ct);
        }

        return Ok(new { message = "Tạo công việc thành công.", task });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveTaskDto dto, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        var access = await EnsureTaskEditAccessAsync(task, ct);
        var scope = access.Scope;
        if (scope.Level == WorkScopeLevel.Self)
        {
            if (dto.CompanyId != task.CompanyId ||
                dto.ProjectId.GetValueOrDefault() != task.ProjectId.GetValueOrDefault() ||
                dto.DeliverableId.GetValueOrDefault() != task.DeliverableId.GetValueOrDefault() ||
                dto.RequirementItemId.GetValueOrDefault() != task.RequirementItemId.GetValueOrDefault() ||
                dto.IsTemplate != task.IsTemplate)
                throw AppException.Forbidden("Không thể chuyển công việc sang dự án hoặc hạng mục khác.");

            if (!access.IsProjectOwner && !task.ProjectId.HasValue &&
                (dto.AssigneeId != task.AssigneeId ||
                 dto.BackupAssigneeId.GetValueOrDefault() != task.BackupAssigneeId.GetValueOrDefault() ||
                 dto.DepartmentId.GetValueOrDefault() != task.DepartmentId.GetValueOrDefault()))
                throw AppException.Forbidden("Bạn không thể đổi người nhận hoặc bộ phận của công việc độc lập.");
        }
        else if (scope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(dto.CompanyId, ct);
        }
        else if (dto.CompanyId != scope.LockedCompanyId)
        {
            throw AppException.Forbidden("Không thể cập nhật công việc ngoài hội sở của bạn.");
        }
        if (!TryNormalizeTaskStatus(dto.Status, out var status))
        {
            return BadRequest(new { message = "Trạng thái công việc không hợp lệ." });
        }
        if (status == "DONE" && dto.RequireAttachment && !HasTaskAttachment(task))
        {
            if (task.Status != "DONE")
                return BadRequest(new { message = "Công việc yêu cầu file hoặc link đính kèm trước khi hoàn thành." });
            status = "IN_PROGRESS";
        }

        dto.ProjectId = dto.ProjectId.GetValueOrDefault() > 0 ? dto.ProjectId : null;
        dto.DeliverableId = dto.DeliverableId.GetValueOrDefault() > 0 ? dto.DeliverableId : null;
        dto.RequirementItemId = dto.RequirementItemId.GetValueOrDefault() > 0 ? dto.RequirementItemId : null;
        dto.DepartmentId = dto.DepartmentId.GetValueOrDefault() > 0 ? dto.DepartmentId : null;
        dto.BackupAssigneeId = dto.BackupAssigneeId.GetValueOrDefault() > 0 ? dto.BackupAssigneeId : null;
        await EnsureProjectIsInProgressAsync(dto.ProjectId, dto.CompanyId, ct);
        var assignee = await _db.Employees.FirstOrDefaultAsync(employee => employee.Id == dto.AssigneeId, ct);
        if (assignee == null || assignee.CompanyId != dto.CompanyId)
            return BadRequest(new { message = "Người được giao việc không hợp lệ trong hội sở đã chọn." });
        if (scope.Level == WorkScopeLevel.PositionManager && !access.IsProjectOwner &&
            !scope.ManagesEmployeePosition(assignee.DepartmentId, assignee.PositionId))
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc cho nhân viên thuộc quyền quản lý của mình." });
        var taskDepartmentId = dto.DepartmentId ?? assignee.DepartmentId;
        if (scope.Level == WorkScopeLevel.PositionManager && !access.IsProjectOwner &&
            !scope.ManagesDepartment(taskDepartmentId))
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc trong bộ phận thuộc quyền quản lý của mình." });
        var scopeValidation = await ValidateTaskScope(dto, assignee, ct);
        if (scopeValidation != null) return BadRequest(new { message = scopeValidation });

        var previousProjectId = task.ProjectId;
        var previousDeliverableId = task.DeliverableId;
        var requirementItemId = dto.RequirementItemId;
        if (dto.DeliverableId.HasValue)
        {
            var deliverableRequirementId = await _db.ProjectDeliverables.AsNoTracking()
                .Where(item => item.Id == dto.DeliverableId.Value)
                .Select(item => item.RequirementItemId)
                .FirstOrDefaultAsync(ct);
            requirementItemId ??= deliverableRequirementId;
        }

        task.TaskType = dto.TaskType.Trim().ToUpperInvariant();
        task.ProjectId = dto.ProjectId;
        task.DeliverableId = dto.DeliverableId;
        task.RequirementItemId = requirementItemId;
        task.CompanyId = dto.CompanyId;
        task.DepartmentId = taskDepartmentId;
        task.Title = Text.Required(dto.Title, "Tiêu đề công việc", 250).Trim();
        task.Description = Text.Clean(dto.Description, 1000);
        task.AssigneeId = dto.AssigneeId;
        task.BackupAssigneeId = dto.BackupAssigneeId;
        task.StartDate = dto.StartDate;
        task.DueDate = dto.DueDate;
        task.Priority = dto.Priority.Trim().ToUpperInvariant();
        task.Status = status;
        task.BlockerReason = Text.Clean(dto.BlockerReason, 500);
        task.ProgressPercent = Math.Clamp(dto.ProgressPercent, 0, 100);
        task.RecurrenceRule = dto.RecurrenceRule?.Trim();
        task.IsTemplate = dto.IsTemplate;
        task.RequireAttachment = dto.RequireAttachment;
        if (dto.MarkForToday.HasValue)
        {
            if (dto.MarkForToday.Value)
            {
                task.TodayFocusDate = task.TodayFocusDate?.Date == DateTime.Today ? task.TodayFocusDate : DateTime.Today;
                task.TodayMarkedAt ??= DateTime.UtcNow;
                if (dto.TodayFocusNote != null)
                {
                    task.TodayFocusNote = Text.Clean(dto.TodayFocusNote, 500);
                }
            }
            else
            {
                task.TodayFocusDate = null;
                task.TodayMarkedAt = null;
                if (dto.TodayFocusNote != null)
                {
                    task.TodayFocusNote = Text.Clean(dto.TodayFocusNote, 500);
                }
            }
        }
        else if (dto.TodayFocusNote != null)
        {
            task.TodayFocusNote = Text.Clean(dto.TodayFocusNote, 500);
        }

        if (task.Status == "DONE" && task.CompletedAt == null)
        {
            task.CompletedAt = DateTime.UtcNow;
            task.ProgressPercent = 100;
        }

        await _db.SaveChangesAsync(ct);
        if (previousDeliverableId.HasValue) await RecalculateDeliverableProgress(previousDeliverableId.Value, ct);
        else if (previousProjectId.HasValue) await RecalculateProjectProgress(previousProjectId.Value, ct);
        if (task.DeliverableId.HasValue)
            await RecalculateDeliverableProgress(task.DeliverableId.Value, ct);
        else if (task.ProjectId.HasValue)
            await RecalculateProjectProgress(task.ProjectId.Value, ct);

        _audit.Log("TaskItem", id, "UpdateTask", new { task.Title, task.Status }, companyId: task.CompanyId);
        return Ok(new { message = "Cập nhật công việc thành công.", task });
    }

    [HttpPut("{id}/status")]
    public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateTaskStatusDto dto, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskStatusAccessAsync(task, ct);

        if (!TryNormalizeTaskStatus(dto.Status, out var newStatus))
        {
            return BadRequest(new { message = "Trạng thái công việc không hợp lệ." });
        }
        if (newStatus == "DONE" && task.RequireAttachment && !HasTaskAttachment(task))
            return BadRequest(new { message = "Công việc yêu cầu file hoặc link đính kèm trước khi hoàn thành." });
        task.Status = newStatus;

        if (newStatus == "BLOCKED")
        {
            task.BlockerReason = Text.Required(dto.BlockerReason, "Lý do vướng mắc (Blocker)", 500);
        }
        else
        {
            task.BlockerReason = null;
        }

        if (newStatus == "DONE")
        {
            task.ProgressPercent = 100;
            task.CompletedAt = DateTime.UtcNow;
            // Đánh dấu hoàn tất toàn bộ checklist nếu có
            var checklists = await _db.TaskChecklists.Where(c => c.TaskId == id).ToListAsync(ct);
            foreach (var c in checklists)
            {
                c.IsCompleted = true;
                c.CompletedAt = DateTime.UtcNow;
                c.CompletedByUserId = _access.User.UserId();
            }
        }
        else if (dto.ProgressPercent.HasValue)
        {
            task.ProgressPercent = Math.Clamp(dto.ProgressPercent.Value, 0, 100);
        }

        await _db.SaveChangesAsync(ct);
        if (task.DeliverableId.HasValue)
            await RecalculateDeliverableProgress(task.DeliverableId.Value, ct);
        else if (task.ProjectId.HasValue)
            await RecalculateProjectProgress(task.ProjectId.Value, ct);

        if (newStatus == "BLOCKED")
        {
            var actorId = _access.User.UserId();
            await _notifications.NotifyManagersAsync(
                task.CompanyId,
                null,
                $"🚧 Công việc gặp vướng mắc: {task.Title}",
                $"Lý do Blocker: {task.BlockerReason}",
                "TASK",
                task.Id,
                excludeUserId: actorId,
                saveChanges: false,
                ct: ct);
            if (task.ProjectId.HasValue)
            {
                var projOwnerId = await _db.Projects.AsNoTracking()
                    .Where(p => p.Id == task.ProjectId.Value)
                    .Select(p => (int?)p.OwnerEmployeeId)
                    .FirstOrDefaultAsync(ct);
                if (projOwnerId.HasValue)
                {
                    await _notifications.NotifyEmployeeByIdAsync(
                        projOwnerId.Value,
                        $"🚧 Công việc dự án bị vướng mắc: {task.Title}",
                        $"Lý do: {task.BlockerReason}",
                        "TASK",
                        task.Id,
                        excludeUserId: actorId,
                        saveChanges: false,
                        ct: ct);
                }
            }
            await _db.SaveChangesAsync(ct);
        }
        else if (newStatus == "DONE" && task.ProjectId.HasValue)
        {
            var actorId = _access.User.UserId();
            var proj = await _db.Projects.AsNoTracking()
                .Where(p => p.Id == task.ProjectId.Value)
                .Select(p => new { p.Name, p.OwnerEmployeeId })
                .FirstOrDefaultAsync(ct);
            if (proj != null)
            {
                await _notifications.NotifyEmployeeByIdAsync(
                    proj.OwnerEmployeeId,
                    $"✅ Hoàn thành việc dự án: {task.Title}",
                    $"Công việc thuộc dự án {proj.Name} vừa được đánh dấu hoàn thành.",
                    "TASK",
                    task.Id,
                    excludeUserId: actorId,
                    saveChanges: false,
                    ct: ct);
            }
            await _notifications.NotifyManagersAsync(
                task.CompanyId,
                null,
                $"✅ Hoàn thành việc dự án: {task.Title}",
                $"Công việc thuộc dự án {(proj?.Name ?? $"#{task.ProjectId}")} đã hoàn thành.",
                "TASK",
                task.Id,
                excludeUserId: actorId,
                saveChanges: false,
                ct: ct);
            await _db.SaveChangesAsync(ct);
        }

        return Ok(new { message = "Cập nhật trạng thái công việc thành công.", task });
    }

    // =========================================================================
    // CHECKLIST ENDPOINTS (CASCADE PROGRESS)
    // =========================================================================

    [HttpPost("{id}/checklists")]
    public async Task<IActionResult> AddChecklist(int id, [FromBody] SaveChecklistItemDto dto, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskManagementAccessAsync(task, ct);

        var item = new TaskChecklistItem
        {
            TaskId = id,
            StepOrder = dto.StepOrder,
            ItemTitle = Text.Required(dto.ItemTitle, "Nội dung mục checklist", 300),
            IsCompleted = false
        };

        _db.TaskChecklists.Add(item);
        await _db.SaveChangesAsync(ct);
        await RecalculateTaskProgress(task, ct);

        return Ok(new { message = "Thêm mục checklist thành công.", checklist = item });
    }

    [HttpPut("{id}/checklists/{checklistId}/toggle")]
    public async Task<IActionResult> ToggleChecklist(int id, int checklistId, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskStatusAccessAsync(task, ct);

        var item = await _db.TaskChecklists.FirstOrDefaultAsync(c => c.Id == checklistId && c.TaskId == id, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục checklist." });

        item.IsCompleted = !item.IsCompleted;
        if (item.IsCompleted)
        {
            item.CompletedByUserId = _access.User.UserId();
            item.CompletedAt = DateTime.UtcNow;
        }
        else
        {
            item.CompletedByUserId = null;
            item.CompletedAt = null;
        }

        await _db.SaveChangesAsync(ct);
        await RecalculateTaskProgress(task, ct);

        return Ok(new { message = "Cập nhật tiến độ checklist thành công.", item, task });
    }

    [HttpDelete("{id}/checklists/{checklistId}")]
    public async Task<IActionResult> DeleteChecklist(int id, int checklistId, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        await EnsureTaskManagementAccessAsync(task, ct);

        var item = await _db.TaskChecklists.FirstOrDefaultAsync(c => c.Id == checklistId && c.TaskId == id, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục checklist." });

        _db.TaskChecklists.Remove(item);
        await _db.SaveChangesAsync(ct);
        await RecalculateTaskProgress(task, ct);

        return Ok(new { message = "Xóa mục checklist thành công." });
    }

    // =========================================================================
    // PROMPT 08: RECURRING TASKS GENERATOR
    // =========================================================================

    [HttpPost("generate-recurring")]
    public async Task<IActionResult> GenerateRecurringTasks([FromQuery] int? companyId, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (!scope.IsFullCompanyOrGlobal)
            throw AppException.Forbidden("Chỉ Giám đốc, Admin hoặc nhân sự Phòng Ban Quản Lý mới được khởi tạo công việc định kỳ.");

        var q = _db.Tasks.Where(t => t.TaskType == "RECURRING" && t.IsTemplate);
        if (scope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (companyId.HasValue && companyId.Value != scope.LockedCompanyId)
                throw AppException.Forbidden("Không có quyền khởi tạo công việc định kỳ của hội sở khác.");
            q = q.Where(t => t.CompanyId == scope.LockedCompanyId!.Value);
        }
        else if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(t => t.CompanyId == companyId.Value);
        }

        var templates = await q.ToListAsync(ct);
        if (templates.Count == 0)
        {
            return Ok(new { message = "Không có mẫu công việc định kỳ nào cần khởi tạo.", generatedCount = 0 });
        }

        var today = DateTime.Today;
        int generatedCount = 0;

        foreach (var t in templates)
        {
            // Kiểm tra xem hôm nay đã tạo task từ mẫu này cho Assignee chưa
            var exists = await _db.Tasks.AnyAsync(x => x.Title == t.Title && x.AssigneeId == t.AssigneeId && x.DueDate.Date == today && !x.IsTemplate, ct);
            if (!exists)
            {
                var newTask = new TaskItem
                {
                    TaskType = "RECURRING",
                    ProjectId = t.ProjectId,
                    CompanyId = t.CompanyId,
                    DepartmentId = t.DepartmentId,
                    Title = t.Title,
                    Description = t.Description,
                    AssigneeId = t.AssigneeId,
                    BackupAssigneeId = t.BackupAssigneeId,
                    AssignedByUserId = _access.User.UserId(),
                    StartDate = today,
                    DueDate = today.AddHours(17).AddMinutes(30), // 17:30 cuối ca
                    Priority = t.Priority,
                    Status = "TODO",
                    ProgressPercent = 0,
                    IsTemplate = false,
                    RequireAttachment = t.RequireAttachment,
                    CreatedAt = DateTime.UtcNow
                };
                _db.Tasks.Add(newTask);
                await _db.SaveChangesAsync(ct);

                // Copy các checklist steps từ template
                var templateChecklists = await _db.TaskChecklists.AsNoTracking().Where(c => c.TaskId == t.Id).OrderBy(c => c.StepOrder).ToListAsync(ct);
                foreach (var c in templateChecklists)
                {
                    _db.TaskChecklists.Add(new TaskChecklistItem
                    {
                        TaskId = newTask.Id,
                        StepOrder = c.StepOrder,
                        ItemTitle = c.ItemTitle,
                        IsCompleted = false
                    });
                }
                await _db.SaveChangesAsync(ct);
                generatedCount++;
            }
        }

        return Ok(new { message = $"Đã tự động khởi tạo thành công {generatedCount} công việc định kỳ trong ngày.", generatedCount });
    }

    // =========================================================================
    // CASCADE PROGRESS LOGIC
    // =========================================================================

    private async Task RecalculateTaskProgress(TaskItem task, CancellationToken ct)
    {
        var checklists = await _db.TaskChecklists.Where(c => c.TaskId == task.Id).ToListAsync(ct);
        if (checklists.Count > 0)
        {
            int completed = checklists.Count(c => c.IsCompleted);
            task.ProgressPercent = (int)Math.Round((double)completed / checklists.Count * 100);

            if (task.ProgressPercent == 100)
            {
                if (task.RequireAttachment && !HasTaskAttachment(task))
                {
                    if (task.Status == "DONE" || task.Status == "BACKLOG" || task.Status == "TODO")
                        task.Status = "IN_PROGRESS";
                    task.CompletedAt = null;
                }
                else
                {
                    task.Status = "DONE";
                    task.CompletedAt = DateTime.UtcNow;
                    task.BlockerReason = null;
                }
            }
            else if (task.ProgressPercent > 0 && (task.Status == "BACKLOG" || task.Status == "TODO"))
            {
                task.Status = "IN_PROGRESS";
            }
            else if (task.ProgressPercent < 100 && task.Status == "DONE")
            {
                task.Status = "IN_PROGRESS";
                task.CompletedAt = null;
            }
        }

        await _db.SaveChangesAsync(ct);
        if (task.DeliverableId.HasValue)
            await RecalculateDeliverableProgress(task.DeliverableId.Value, ct);
        else if (task.ProjectId.HasValue)
            await RecalculateProjectProgress(task.ProjectId.Value, ct);
    }

    private async Task EnsureTaskManagementAccessAsync(TaskItem task, CancellationToken ct)
    {
        await EnsureTaskEditAccessAsync(task, ct);
    }

    private async Task EnsureTaskStatusAccessAsync(TaskItem task, CancellationToken ct)
    {
        await EnsureTaskEditAccessAsync(task, ct);
    }

    private async Task<bool> CanReadTaskAsync(TaskItem task, CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (scope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(task.CompanyId, ct);
            return true;
        }
        if (scope.LockedCompanyId != task.CompanyId) return false;
        if (scope.Level == WorkScopeLevel.ManagementDepartment) return true;

        var emp = scope.CurrentEmployee;
        if (emp == null) return false;

        if (task.AssigneeId == emp.Id || task.BackupAssigneeId == emp.Id) return true;
        if (task.ProjectId.HasValue && await _db.Projects.AnyAsync(project =>
            project.Id == task.ProjectId.Value && project.OwnerEmployeeId == emp.Id, ct))
            return true;

        if (scope.Level == WorkScopeLevel.PositionManager)
        {
            var assignee = await _db.Employees.AsNoTracking()
                .Where(e => e.Id == task.AssigneeId)
                .Select(e => new { e.DepartmentId, e.PositionId })
                .FirstOrDefaultAsync(ct);
            if (assignee != null && scope.ManagesEmployeePosition(assignee.DepartmentId, assignee.PositionId))
                return true;
        }

        return false;
    }

    private async Task<(WorkAccessScope Scope, bool IsProjectOwner)> EnsureTaskEditAccessAsync(
        TaskItem task,
        CancellationToken ct)
    {
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (scope.Level == WorkScopeLevel.Global)
        {
            await _access.EnsureCompanyAsync(task.CompanyId, ct);
            await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
            return (scope, false);
        }

        if (scope.LockedCompanyId != task.CompanyId)
            throw AppException.Forbidden("Bạn không có quyền cập nhật công việc này.");

        if (scope.Level == WorkScopeLevel.ManagementDepartment)
        {
            await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
            return (scope, false);
        }

        var emp = scope.CurrentEmployee
            ?? throw AppException.Forbidden("Bạn không có quyền cập nhật công việc này.");

        var ownsProject = task.ProjectId.HasValue && await _db.Projects.AnyAsync(project =>
            project.Id == task.ProjectId.Value &&
            project.CompanyId == task.CompanyId &&
            project.OwnerEmployeeId == emp.Id, ct);
        var isAssignee = task.AssigneeId == emp.Id || task.BackupAssigneeId == emp.Id;

        if (scope.Level == WorkScopeLevel.PositionManager)
        {
            var managesAssignee = false;
            if (!ownsProject && !isAssignee)
            {
                var assignee = await _db.Employees.AsNoTracking()
                    .Where(e => e.Id == task.AssigneeId)
                    .Select(e => new { e.DepartmentId, e.PositionId })
                    .FirstOrDefaultAsync(ct);
                managesAssignee = assignee != null && scope.ManagesEmployeePosition(assignee.DepartmentId, assignee.PositionId);
            }
            if (!ownsProject && !isAssignee && !managesAssignee)
                throw AppException.Forbidden("Bạn không có quyền cập nhật công việc này.");
            await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
            return (scope, ownsProject);
        }

        if (!ownsProject && !isAssignee)
            throw AppException.Forbidden("Chỉ chủ dự án hoặc người được giao mới được cập nhật công việc này.");

        await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
        return (scope, ownsProject);
    }

    private async Task EnsureProjectIsInProgressAsync(int? projectId, int companyId, CancellationToken ct)
    {
        if (!projectId.HasValue) return;

        var status = await _db.Projects.AsNoTracking()
            .Where(project => project.Id == projectId.Value && project.CompanyId == companyId)
            .Select(project => project.Status)
            .FirstOrDefaultAsync(ct);
        if (status != null && status != "ACTIVE")
            throw AppException.Conflict("Chỉ có thể tạo hoặc cập nhật công việc trong dự án đang triển khai.");
    }

    private string GetTaskAttachmentDirectory() =>
        Path.Combine(_environment?.ContentRootPath ?? Directory.GetCurrentDirectory(), "App_Data", "TaskAttachments");

    private static bool HasTaskAttachment(TaskItem task) =>
        task.AttachmentType == "FILE" && !string.IsNullOrWhiteSpace(task.AttachmentStoredFileName) ||
        task.AttachmentType == "LINK" && !string.IsNullOrWhiteSpace(task.AttachmentUrl);

    private void DeleteStoredTaskAttachment(int taskId, string storedFileName)
    {
        if (Path.GetFileName(storedFileName) != storedFileName ||
            !storedFileName.StartsWith($"task-{taskId}-", StringComparison.Ordinal))
            return;

        var filePath = Path.Combine(GetTaskAttachmentDirectory(), storedFileName);
        if (System.IO.File.Exists(filePath))
            System.IO.File.Delete(filePath);
    }

    private async Task<string?> ValidateTaskScope(SaveTaskDto dto, Employee assignee, CancellationToken ct)
    {
        Project? project = null;
        var projectDepartmentIds = new HashSet<int>();
        if (dto.ProjectId.HasValue)
        {
            project = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(item => item.Id == dto.ProjectId.Value, ct);
            if (project == null || project.CompanyId != dto.CompanyId)
                return "Dự án không thuộc hội sở đã chọn.";
            projectDepartmentIds = (await _db.ProjectDepartments.AsNoTracking()
                .Where(link => link.ProjectId == project.Id)
                .Select(link => link.DepartmentId)
                .ToListAsync(ct))
                .ToHashSet();
            if (project.DepartmentId.HasValue)
                projectDepartmentIds.Add(project.DepartmentId.Value);
            if (!assignee.DepartmentId.HasValue || !projectDepartmentIds.Contains(assignee.DepartmentId.Value))
                return "Dự án không thuộc bộ phận của nhân viên được giao.";
        }

        if (dto.DepartmentId.HasValue && dto.DepartmentId != assignee.DepartmentId)
            return "Bộ phận công việc phải trùng với bộ phận của nhân viên được giao.";

        ProjectDeliverable? deliverable = null;
        if (dto.DeliverableId.HasValue)
        {
            deliverable = await _db.ProjectDeliverables.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == dto.DeliverableId.Value, ct);
            if (deliverable == null ||
                project == null ||
                deliverable.ProjectId != project.Id ||
                deliverable.DepartmentId != assignee.DepartmentId)
                return "Hạng mục bàn giao không phù hợp với dự án hoặc bộ phận của nhân viên.";
        }

        if (dto.RequirementItemId.HasValue)
        {
            var requirement = await _db.PositionRequirementItems.AsNoTracking()
                .Where(item => item.Id == dto.RequirementItemId.Value && item.IsActive)
                .Join(_db.PositionRequirementProfiles.AsNoTracking(),
                    item => item.ProfileId,
                    profile => profile.Id,
                    (item, profile) => new { Item = item, Profile = profile })
                .FirstOrDefaultAsync(ct);
            if (requirement == null ||
                requirement.Profile.CompanyId != assignee.CompanyId ||
                requirement.Profile.DepartmentId != assignee.DepartmentId ||
                (requirement.Profile.PositionId.HasValue && requirement.Profile.PositionId != assignee.PositionId))
                return "Yêu cầu công việc không áp dụng cho nhân viên được giao.";
            if (deliverable?.RequirementItemId.HasValue == true &&
                deliverable.RequirementItemId != dto.RequirementItemId)
                return "Yêu cầu công việc phải trùng với yêu cầu đã gắn vào hạng mục bàn giao.";
        }

        if (dto.BackupAssigneeId.HasValue)
        {
            var backup = await _db.Employees.AsNoTracking()
                .FirstOrDefaultAsync(employee => employee.Id == dto.BackupAssigneeId.Value, ct);
            if (backup == null || backup.CompanyId != dto.CompanyId)
                return "Người dự phòng không thuộc hội sở đã chọn.";
            if (project != null &&
                (!backup.DepartmentId.HasValue || !projectDepartmentIds.Contains(backup.DepartmentId.Value)))
                return "Bộ phận của người dự phòng không tham gia dự án.";
        }
        return null;
    }

    private async Task AddDefaultRequirementChecklists(TaskItem task, CancellationToken ct)
    {
        if (!task.RequirementItemId.HasValue) return;
        var json = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => item.Id == task.RequirementItemId.Value)
            .Select(item => item.DefaultChecklistJson)
            .FirstOrDefaultAsync(ct);
        if (string.IsNullOrWhiteSpace(json)) return;

        using var document = JsonDocument.Parse(json);
        var stepOrder = 1;
        foreach (var step in document.RootElement.EnumerateArray())
        {
            var title = step.GetString();
            if (string.IsNullOrWhiteSpace(title)) continue;
            _db.TaskChecklists.Add(new TaskChecklistItem
            {
                TaskId = task.Id,
                StepOrder = stepOrder++,
                ItemTitle = title.Trim(),
                IsCompleted = false
            });
        }
        if (stepOrder > 1)
            await _db.SaveChangesAsync(ct);
    }

    private async Task RecalculateDeliverableProgress(int deliverableId, CancellationToken ct)
    {
        var deliverable = await _db.ProjectDeliverables.FirstOrDefaultAsync(item => item.Id == deliverableId, ct);
        if (deliverable == null) return;
        var tasks = await _db.Tasks.Where(task => task.DeliverableId == deliverableId && !task.IsTemplate).ToListAsync(ct);
        deliverable.ProgressPercent = tasks.Count == 0 ? 0 : (int)Math.Round(tasks.Average(task => task.ProgressPercent));
        if (deliverable.Status is not ("SUBMITTED" or "APPROVED"))
            deliverable.Status = deliverable.ProgressPercent == 100 ? "READY_TO_SUBMIT" : "IN_PROGRESS";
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
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId, ct);
        if (project == null) return;
        if (project.UseDeliverables)
        {
            var deliverables = await _db.ProjectDeliverables.Where(item => item.ProjectId == projectId).ToListAsync(ct);
            project.ProgressPercent = deliverables.Count == 0
                ? 0
                : Math.Round((decimal)deliverables.Average(item => item.ProgressPercent), 2);
            if (project.ProgressPercent > 0 && project.Status == "PLANNING")
                project.Status = "ACTIVE";
            await _db.SaveChangesAsync(ct);
            return;
        }

        var tasks = await _db.Tasks.Where(t => t.ProjectId == projectId && !t.IsTemplate).ToListAsync(ct);
        if (tasks.Count > 0)
        {
            decimal avg = (decimal)tasks.Average(t => t.ProgressPercent);
            project.ProgressPercent = Math.Round(avg, 2);

            if (project.ProgressPercent == 100 && project.Status != "COMPLETED")
            {
                project.Status = "COMPLETED";
            }
            else if (project.ProgressPercent > 0 && project.Status == "PLANNING")
            {
                project.Status = "ACTIVE";
            }
        }
        else
        {
            project.ProgressPercent = 0;
        }

        await _db.SaveChangesAsync(ct);
    }
}
