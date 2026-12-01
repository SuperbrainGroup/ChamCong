using System.Linq;
using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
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

    public TasksController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        IWebHostEnvironment? environment = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _environment = environment;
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
        [FromQuery] int? projectId,
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] int? assigneeId,
        [FromQuery] string? status,
        [FromQuery] string? taskType,
        [FromQuery] string? priority,
        [FromQuery] bool? isTemplate,
        CancellationToken ct = default)
    {
        var (manager, employee) = await _access.EnsureWorkReadAccessAsync(ct);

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
                    BackupName = backup != null ? backup.FullName : null,
                    BackupCode = backup != null ? backup.EmployeeCode : null,
                    ProjectName = proj != null ? proj.Name : null,
                    ProjectCode = proj != null ? proj.Code : null,
                    DepartmentName = dept != null ? dept.Name : null
                };

        if (companyId.HasValue)
        {
            if (employee != null && employee.CompanyId != companyId.Value)
                throw AppException.NotFound();
            if (manager != null)
                await _access.EnsureWorkDepartmentAsync(companyId.Value, manager.DepartmentId, ct);
            else if (employee == null)
                await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(x => x.Task.CompanyId == companyId.Value);
        }
        else
        {
            if (manager != null)
                q = q.Where(x => x.Task.CompanyId == manager.CompanyId);
            else if (employee != null)
                q = q.Where(x => x.Task.CompanyId == employee.CompanyId);
            else
            {
                var allowed = await _access.AllowedCompanyIdsAsync(ct);
                if (allowed != null) q = q.Where(x => allowed.Contains(x.Task.CompanyId));
            }
        }

        if (manager != null)
            q = q.Where(x => x.Task.CompanyId == manager.CompanyId && x.Task.DepartmentId == manager.DepartmentId);
        if (employee != null)
            q = q.Where(x => x.Task.AssigneeId == employee.Id || x.Task.BackupAssigneeId == employee.Id ||
                _db.Projects.Any(project => project.Id == x.Task.ProjectId && project.OwnerEmployeeId == employee.Id));
        if (projectId.HasValue) q = q.Where(x => x.Task.ProjectId == projectId.Value);
        if (departmentId.HasValue) q = q.Where(x => x.Task.DepartmentId == departmentId.Value);
        if (assigneeId.HasValue) q = q.Where(x => x.Task.AssigneeId == assigneeId.Value);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(x => x.Task.Status == status.Trim());
        if (!string.IsNullOrWhiteSpace(taskType)) q = q.Where(x => x.Task.TaskType == taskType.Trim());
        if (!string.IsNullOrWhiteSpace(priority)) q = q.Where(x => x.Task.Priority == priority.Trim());
        if (isTemplate.HasValue) q = q.Where(x => x.Task.IsTemplate == isTemplate.Value);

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
                x.Task.CreatedAt,
                TotalChecklists = stat?.Total ?? 0,
                CompletedChecklists = stat?.Completed ?? 0,
                IsOverdue = x.Task.Status != "DONE" && x.Task.DueDate < today
            };
        });

        return Ok(result);
    }

    [HttpGet("department-assignees")]
    public async Task<IActionResult> GetDepartmentAssignees([FromQuery] int? projectId, CancellationToken ct)
    {
        var (manager, employee) = await _access.EnsureWorkReadAccessAsync(ct);
        HashSet<int> departmentIds;
        int companyId;

        if (projectId.HasValue)
        {
            var project = await _db.Projects.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == projectId.Value, ct);
            if (project == null) return NotFound(new { message = "Không tìm thấy dự án." });

            companyId = project.CompanyId;
            if (manager != null)
            {
                if (manager.CompanyId != project.CompanyId ||
                    !await _db.ProjectDepartments.AnyAsync(link =>
                        link.ProjectId == project.Id && link.DepartmentId == manager.DepartmentId, ct) &&
                    project.DepartmentId != manager.DepartmentId)
                    return NotFound(new { message = "Không tìm thấy dự án." });
                departmentIds = new HashSet<int> { manager.DepartmentId!.Value };
            }
            else if (employee != null)
            {
                var isOwner = project.OwnerEmployeeId == employee.Id;
                var isAssigned = await _db.Tasks.AnyAsync(task =>
                    task.ProjectId == project.Id &&
                    (task.AssigneeId == employee.Id || task.BackupAssigneeId == employee.Id), ct);
                if (employee.CompanyId != project.CompanyId || (!isOwner && !isAssigned))
                    return NotFound(new { message = "Không tìm thấy dự án." });

                departmentIds = (await _db.ProjectDepartments.AsNoTracking()
                    .Where(link => link.ProjectId == project.Id)
                    .Select(link => link.DepartmentId)
                    .ToListAsync(ct))
                    .ToHashSet();
                if (project.DepartmentId.HasValue)
                    departmentIds.Add(project.DepartmentId.Value);
            }
            else
            {
                await _access.EnsureCompanyAsync(project.CompanyId, ct);
                departmentIds = (await _db.ProjectDepartments.AsNoTracking()
                    .Where(link => link.ProjectId == project.Id)
                    .Select(link => link.DepartmentId)
                    .ToListAsync(ct))
                    .ToHashSet();
                if (project.DepartmentId.HasValue)
                    departmentIds.Add(project.DepartmentId.Value);
            }
        }
        else
        {
            var authorizedManager = await _access.EnsureWorkManagementAccessAsync(ct);
            if (authorizedManager == null)
                throw AppException.Forbidden("Chỉ trưởng bộ phận mới sử dụng danh sách nhân sự trong bộ phận.");
            manager = authorizedManager;
            companyId = manager.CompanyId;
            departmentIds = new HashSet<int> { manager.DepartmentId!.Value };
        }

        var employees = await _db.Employees.AsNoTracking()
            .Where(employee =>
                employee.CompanyId == companyId &&
                employee.DepartmentId.HasValue &&
                departmentIds.Contains(employee.DepartmentId.Value) &&
                (!employee.EndDate.HasValue || employee.EndDate.Value >= DateTime.Today) &&
                employee.EmploymentStatus != "RESIGNED")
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

        var (manager, employee) = await _access.EnsureWorkReadAccessAsync(ct);
        if (employee != null)
        {
            if (dto.CompanyId != employee.CompanyId)
                throw AppException.Forbidden("Không thể tạo công việc ngoài hội sở của bạn.");

            if (dto.ProjectId.HasValue)
            {
                if (!await _db.Projects.AnyAsync(project =>
                    project.Id == dto.ProjectId.Value &&
                    project.CompanyId == employee.CompanyId &&
                    project.OwnerEmployeeId == employee.Id, ct))
                    throw AppException.Forbidden("Chỉ chủ dự án mới được tạo công việc trong dự án của mình.");
            }
            else
            {
                if (dto.AssigneeId > 0 && dto.AssigneeId != employee.Id)
                    throw AppException.Forbidden("Công việc cá nhân chỉ có thể được giao cho chính bạn.");
                if (dto.DepartmentId.HasValue && dto.DepartmentId != employee.DepartmentId)
                    throw AppException.Forbidden("Công việc cá nhân phải thuộc bộ phận của bạn.");
                if (dto.BackupAssigneeId.HasValue)
                    throw AppException.Forbidden("Công việc cá nhân không hỗ trợ người dự phòng.");

                dto.AssigneeId = employee.Id;
                dto.DepartmentId = employee.DepartmentId;
                dto.TaskType = "TODO";
                dto.IsTemplate = false;
                dto.RecurrenceRule = null;
            }
        }
        else if (manager == null)
        {
            await _access.EnsureCompanyAsync(dto.CompanyId, ct);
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
        if (manager != null && assignee.DepartmentId != manager.DepartmentId)
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc cho nhân viên trong bộ phận của mình." });
        var taskDepartmentId = dto.DepartmentId ?? assignee.DepartmentId;
        if (manager != null && taskDepartmentId != manager.DepartmentId)
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc trong bộ phận của mình." });
        if (employee == null)
            await _access.EnsureWorkDepartmentAsync(dto.CompanyId, taskDepartmentId, ct);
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

        return Ok(new { message = "Tạo công việc thành công.", task });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveTaskDto dto, CancellationToken ct)
    {
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });
        var access = await EnsureTaskEditAccessAsync(task, ct);
        var manager = access.Manager;
        if (access.Employee != null)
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
        else
        {
            await _access.EnsureWorkDepartmentAsync(task.CompanyId, task.DepartmentId, ct);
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
        if (manager != null && assignee.DepartmentId != manager.DepartmentId)
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc cho nhân viên trong bộ phận của mình." });
        var taskDepartmentId = dto.DepartmentId ?? assignee.DepartmentId;
        if (manager != null && taskDepartmentId != manager.DepartmentId)
            return BadRequest(new { message = "Trưởng bộ phận chỉ được giao việc trong bộ phận của mình." });
        if (access.Employee == null)
            await _access.EnsureWorkDepartmentAsync(dto.CompanyId, taskDepartmentId, ct);
        else if (dto.CompanyId != access.Employee.CompanyId)
            throw AppException.Forbidden("Không thể cập nhật công việc ngoài hội sở của bạn.");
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
        _access.EnsureStaffOrAbove();

        var q = _db.Tasks.Where(t => t.TaskType == "RECURRING" && t.IsTemplate);
        if (companyId.HasValue) q = q.Where(t => t.CompanyId == companyId.Value);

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
        var (manager, employee) = await _access.EnsureWorkReadAccessAsync(ct);
        if (manager != null)
            return task.CompanyId == manager.CompanyId && task.DepartmentId == manager.DepartmentId;

        if (employee != null)
        {
            var ownsProject = task.ProjectId.HasValue && await _db.Projects.AnyAsync(project =>
                project.Id == task.ProjectId.Value && project.OwnerEmployeeId == employee.Id, ct);
            return task.CompanyId == employee.CompanyId &&
                (ownsProject || task.AssigneeId == employee.Id || task.BackupAssigneeId == employee.Id);
        }

        await _access.EnsureCompanyAsync(task.CompanyId, ct);
        return true;
    }

    private async Task<(Employee? Manager, Employee? Employee, bool IsProjectOwner)> EnsureTaskEditAccessAsync(
        TaskItem task,
        CancellationToken ct)
    {
        var (manager, employee) = await _access.EnsureWorkReadAccessAsync(ct);
        if (manager != null)
        {
            if (manager.CompanyId != task.CompanyId || manager.DepartmentId != task.DepartmentId)
                throw AppException.Forbidden("Bạn không có quyền cập nhật công việc này.");
            await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
            return (manager, null, false);
        }

        if (employee == null)
        {
            await _access.EnsureCompanyAsync(task.CompanyId, ct);
            await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
            return (null, null, false);
        }

        var ownsProject = task.ProjectId.HasValue && await _db.Projects.AnyAsync(project =>
            project.Id == task.ProjectId.Value &&
            project.CompanyId == task.CompanyId &&
            project.OwnerEmployeeId == employee.Id, ct);
        var isAssignee = task.AssigneeId == employee.Id || task.BackupAssigneeId == employee.Id;
        if (employee.CompanyId != task.CompanyId || (!ownsProject && !isAssignee))
            throw AppException.Forbidden("Chỉ chủ dự án hoặc người được giao mới được cập nhật công việc này.");

        await EnsureProjectIsInProgressAsync(task.ProjectId, task.CompanyId, ct);
        return (null, employee, ownsProject);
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
