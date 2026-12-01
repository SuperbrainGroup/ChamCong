using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/ess")]
[Route("api/hrm/ess")]
[Authorize]
public class EssTasksController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public EssTasksController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    public class QuickTodoDto
    {
        public string Title { get; set; } = "";
        public DateTime? DueDate { get; set; }
        public string? Priority { get; set; } = "MEDIUM";
    }

    public class ReportBlockerDto
    {
        public string BlockerReason { get; set; } = "";
    }

    private async Task<Employee?> GetCurrentEmployeeAsync(CancellationToken ct)
    {
        var empCode = _access.User.GetEmployeeCode();
        if (string.IsNullOrWhiteSpace(empCode))
        {
            var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == _access.User.UserId(), ct);
            empCode = user?.EmployeeCode;
        }

        if (string.IsNullOrWhiteSpace(empCode)) return null;
        return await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.EmployeeCode == empCode, ct);
    }

    /// <summary>
    /// Lấy danh sách công việc cá nhân (Overdue, Today, Upcoming) cho nhân viên trên cổng ESS.
    /// </summary>
    [HttpGet("my-today-tasks")]
    public async Task<IActionResult> GetMyTodayTasks(CancellationToken ct)
    {
        var emp = await GetCurrentEmployeeAsync(ct);
        if (emp == null) return BadRequest(new { message = "Chưa liên kết mã nhân viên với tài khoản này." });

        var today = DateTime.Today;
        var tomorrow = today.AddDays(1);

        // Lấy tất cả task được giao cho nhân viên (hoặc nhân viên làm backup)
        var tasks = await _db.Tasks.AsNoTracking()
            .Where(t => (t.AssigneeId == emp.Id || t.BackupAssigneeId == emp.Id) && !t.IsTemplate)
            .OrderBy(t => t.DueDate)
            .ToListAsync(ct);

        var taskIds = tasks.Select(t => t.Id).ToList();

        // Lấy toàn bộ checklists của các task
        var allChecklists = await _db.TaskChecklists.AsNoTracking()
            .Where(c => taskIds.Contains(c.TaskId))
            .OrderBy(c => c.StepOrder)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var checklistsByTask = allChecklists.GroupBy(c => c.TaskId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var projectIds = tasks.Where(t => t.ProjectId.HasValue).Select(t => t.ProjectId!.Value).Distinct().ToList();
        var projects = await _db.Projects.AsNoTracking()
            .Where(p => projectIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);

        var formattedTasks = tasks.Select(t =>
        {
            checklistsByTask.TryGetValue(t.Id, out var chkList);
            projects.TryGetValue(t.ProjectId ?? 0, out var prj);

            var isBackup = t.BackupAssigneeId == emp.Id && t.AssigneeId != emp.Id;

            return new
            {
                t.Id,
                t.TaskType,
                t.ProjectId,
                ProjectName = prj?.Name,
                ProjectCode = prj?.Code,
                t.Title,
                t.Description,
                t.DueDate,
                t.Priority,
                t.Status,
                t.BlockerReason,
                t.ProgressPercent,
                t.RequireAttachment,
                t.AttachmentType,
                t.AttachmentName,
                t.AttachmentUrl,
                IsBackup = isBackup,
                Checklists = chkList ?? new List<TaskChecklistItem>(),
                TotalChecklists = chkList?.Count ?? 0,
                CompletedChecklists = chkList?.Count(c => c.IsCompleted) ?? 0,
                IsOverdue = t.Status != "DONE" && t.DueDate.Date < today,
                IsToday = t.DueDate.Date == today,
                IsUpcoming = t.DueDate.Date > today
            };
        }).ToList();

        var overdue = formattedTasks.Where(t => t.IsOverdue).ToList();
        var todayTasks = formattedTasks.Where(t => t.IsToday).ToList();
        var upcoming = formattedTasks.Where(t => t.IsUpcoming).ToList();

        return Ok(new
        {
            date = today,
            stats = new
            {
                totalActive = formattedTasks.Count(t => t.Status != "DONE"),
                completedToday = formattedTasks.Count(t => t.Status == "DONE" && t.IsToday),
                blockedCount = formattedTasks.Count(t => t.Status == "BLOCKED"),
                overdueCount = overdue.Count
            },
            overdue,
            today = todayTasks,
            upcoming
        });
    }

    /// <summary>
    /// Thêm nhanh To-do list cá nhân (1-Click).
    /// </summary>
    [HttpPost("quick-todo")]
    public async Task<IActionResult> QuickAddTodo([FromBody] QuickTodoDto dto, CancellationToken ct)
    {
        var emp = await GetCurrentEmployeeAsync(ct);
        if (emp == null) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var title = Text.Required(dto.Title, "Nội dung việc cần làm", 250).Trim();
        var dueDate = dto.DueDate ?? DateTime.Today.AddHours(18); // mặc định 18h chiều nay
        var currentUserId = _access.User.UserId();

        var task = new TaskItem
        {
            TaskType = "TODO",
            CompanyId = emp.CompanyId,
            DepartmentId = emp.DepartmentId,
            Title = title,
            AssigneeId = emp.Id,
            AssignedByUserId = currentUserId,
            StartDate = DateTime.Today,
            DueDate = dueDate,
            Priority = string.IsNullOrWhiteSpace(dto.Priority) ? "MEDIUM" : dto.Priority.Trim().ToUpperInvariant(),
            Status = "TODO",
            ProgressPercent = 0,
            IsTemplate = false,
            CreatedAt = DateTime.UtcNow
        };

        _db.Tasks.Add(task);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Thêm đầu việc thành công.", task });
    }

    /// <summary>
    /// Tick nhanh checklist trực tiếp từ giao diện ESS (Cascade Task Progress).
    /// </summary>
    [HttpPut("tasks/{taskId}/toggle-checklist/{checklistId}")]
    public async Task<IActionResult> ToggleChecklist(int taskId, int checklistId, CancellationToken ct)
    {
        var emp = await GetCurrentEmployeeAsync(ct);
        if (emp == null) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });

        if (task.AssigneeId != emp.Id && task.BackupAssigneeId != emp.Id && !_access.User.IsStaffOrAbove())
        {
            throw AppException.Forbidden("Bạn không có quyền thao tác trên công việc này.");
        }
        await EnsureProjectIsInProgressAsync(task, ct);

        var item = await _db.TaskChecklists.FirstOrDefaultAsync(c => c.Id == checklistId && c.TaskId == taskId, ct);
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

        // Tự động tính toán lại tiến độ Task
        var allChecklists = await _db.TaskChecklists.Where(c => c.TaskId == taskId).ToListAsync(ct);
        if (allChecklists.Count > 0)
        {
            int completed = allChecklists.Count(c => c.IsCompleted);
            task.ProgressPercent = (int)Math.Round((double)completed / allChecklists.Count * 100);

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
        return Ok(new { message = "Cập nhật checklist thành công.", item, taskProgress = task.ProgressPercent, taskStatus = task.Status });
    }

    /// <summary>
    /// Báo vướng mắc (Blocker) cho công việc đang phụ trách.
    /// </summary>
    [HttpPut("tasks/{taskId}/report-blocker")]
    public async Task<IActionResult> ReportBlocker(int taskId, [FromBody] ReportBlockerDto dto, CancellationToken ct)
    {
        var emp = await GetCurrentEmployeeAsync(ct);
        if (emp == null) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });

        if (task.AssigneeId != emp.Id && task.BackupAssigneeId != emp.Id && !_access.User.IsStaffOrAbove())
        {
            throw AppException.Forbidden("Bạn không có quyền báo vướng mắc cho công việc này.");
        }
        await EnsureProjectIsInProgressAsync(task, ct);

        var reason = Text.Required(dto.BlockerReason, "Lý do vướng mắc (Blocker)", 500).Trim();
        task.Status = "BLOCKED";
        task.BlockerReason = reason;

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã gửi báo cáo vướng mắc tới Quản lý.", task });
    }

    /// <summary>
    /// Đánh dấu hoàn thành toàn bộ công việc (1-Click).
    /// </summary>
    [HttpPut("tasks/{taskId}/mark-done")]
    public async Task<IActionResult> MarkDone(int taskId, CancellationToken ct)
    {
        var emp = await GetCurrentEmployeeAsync(ct);
        if (emp == null) return BadRequest(new { message = "Chưa liên kết mã nhân viên." });

        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (task == null) return NotFound(new { message = "Không tìm thấy công việc." });

        if (task.AssigneeId != emp.Id && task.BackupAssigneeId != emp.Id && !_access.User.IsStaffOrAbove())
        {
            throw AppException.Forbidden("Bạn không có quyền thao tác trên công việc này.");
        }
        await EnsureProjectIsInProgressAsync(task, ct);

        if (task.RequireAttachment && !HasTaskAttachment(task))
            return BadRequest(new { message = "Công việc yêu cầu file hoặc link đính kèm trước khi hoàn thành." });

        task.Status = "DONE";
        task.ProgressPercent = 100;
        task.CompletedAt = DateTime.UtcNow;
        task.BlockerReason = null;

        var checklists = await _db.TaskChecklists.Where(c => c.TaskId == taskId).ToListAsync(ct);
        foreach (var c in checklists)
        {
            c.IsCompleted = true;
            c.CompletedAt = DateTime.UtcNow;
            c.CompletedByUserId = _access.User.UserId();
        }

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã hoàn thành công việc.", task });
    }

    private async Task EnsureProjectIsInProgressAsync(TaskItem task, CancellationToken ct)
    {
        if (!task.ProjectId.HasValue) return;

        var status = await _db.Projects.AsNoTracking()
            .Where(project => project.Id == task.ProjectId.Value && project.CompanyId == task.CompanyId)
            .Select(project => project.Status)
            .FirstOrDefaultAsync(ct);
        if (status != null && status != "ACTIVE")
            throw AppException.Conflict("Chỉ có thể cập nhật công việc trong dự án đang triển khai.");
    }

    private static bool HasTaskAttachment(TaskItem task) =>
        task.AttachmentType == "FILE" && !string.IsNullOrWhiteSpace(task.AttachmentStoredFileName) ||
        task.AttachmentType == "LINK" && !string.IsNullOrWhiteSpace(task.AttachmentUrl);
}
