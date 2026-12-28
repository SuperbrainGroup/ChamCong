using System.Text;
using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/assistant")]
[Route("api/assistant")]
[Authorize(Policy = "RequireDirector")]
public class DirectorAssistantController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly IAiProviderService _ai;

    public DirectorAssistantController(AppDbContext db, AccessService access, IAiProviderService ai)
    {
        _db = db;
        _access = access;
        _ai = ai;
    }

    public class AssistantChatRequest
    {
        public int? CompanyId { get; set; }
        public string Message { get; set; } = "";
        public string? Provider { get; set; }
        public string? Model { get; set; }
        public List<AiChatTurn>? History { get; set; }
    }

    /// <summary>
    /// Tổng hợp Snapshot điều hành thời gian thực cho Trợ lý Giám đốc (dùng cho cả Non-AI lẫn AI Agent).
    /// </summary>
    [HttpGet("context")]
    public async Task<IActionResult> GetExecutiveContext([FromQuery] int? companyId, CancellationToken ct)
    {
        if (companyId.HasValue) await _access.EnsureCompanyAsync(companyId.Value, ct);
        var snapshot = await BuildExecutiveSnapshotAsync(companyId, ct);
        return Ok(snapshot);
    }

    /// <summary>
    /// Tự động nhận diện nhà cung cấp & test model khả dụng từ API Key trong Header X-AI-Api-Key.
    /// TUYỆT ĐỐI KHÔNG lưu API Key vào CSDL hay log.
    /// </summary>
    [HttpPost("ai/test-key")]
    public async Task<IActionResult> TestAiKey(CancellationToken ct)
    {
        var apiKey = Request.Headers["X-AI-Api-Key"].FirstOrDefault()?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(apiKey))
            return BadRequest(new { success = false, message = "Vui lòng nhập API Key để kiểm tra." });

        var result = await _ai.TestAndDetectModelAsync(apiKey, ct);
        if (!result.Success)
            return BadRequest(result);

        return Ok(result);
    }

    /// <summary>
    /// Chat với AI Agent dùng API Key từ trình duyệt Giám đốc (Header X-AI-Api-Key) + dữ liệu live doanh nghiệp.
    /// </summary>
    [HttpPost("ai/chat")]
    public async Task<IActionResult> ChatWithAi([FromBody] AssistantChatRequest req, CancellationToken ct)
    {
        var apiKey = Request.Headers["X-AI-Api-Key"].FirstOrDefault()?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(apiKey))
            return BadRequest(new { message = "Chưa có API Key AI. Vui lòng nhập API Key hoặc chuyển sang chế độ Mặc định." });

        var message = (req.Message ?? "").Trim();
        if (string.IsNullOrWhiteSpace(message))
            return BadRequest(new { message = "Vui lòng nhập nội dung câu hỏi." });

        if (req.CompanyId.HasValue) await _access.EnsureCompanyAsync(req.CompanyId.Value, ct);

        var snapshot = await BuildExecutiveSnapshotAsync(req.CompanyId, ct);
        var contextJson = JsonSerializer.Serialize(snapshot, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        var sb = new StringBuilder();
        sb.AppendLine("Bạn là Trợ lý Điều hành AI chuyên nghiệp cho Ban Giám Đốc hệ thống Superbrain.");
        sb.AppendLine("Nguyên tắc trả lời:");
        sb.AppendLine("1. Chỉ trả lời trung thực dựa trên DỮ LIỆU THỰC TẾ của hệ thống bên dưới, không bịa số liệu.");
        sb.AppendLine("2. Trả lời bằng tiếng Việt súc tích, rõ ràng, có gạch đầu dòng, nêu rõ tên nhân sự, mã, số tiền (VNĐ) và hạn ngày (DD/MM/YYYY) khi có.");
        sb.AppendLine("3. Nếu có điểm rủi ro (việc quá hạn/vướng mắc, hợp đồng sắp hết hạn, dịch vụ sắp tới hạn thanh toán, đơn chờ duyệt), chủ động gợi ý 1-2 hành động ưu tiên cho Giám đốc.");
        sb.AppendLine("4. TUYỆT ĐỐI tuân thủ phạm vi dữ liệu được cung cấp bên dưới: không suy đoán hoặc tiết lộ thông tin lương, hợp đồng, phép tồn hay chi phí của cá nhân/hội sở không có trong snapshot.");
        sb.AppendLine();
        sb.AppendLine("=== DỮ LIỆU THỰC TẾ HỆ THỐNG (JSON) ===");
        sb.AppendLine(contextJson);

        var aiResult = await _ai.ChatWithContextAsync(
            apiKey,
            req.Provider,
            req.Model,
            sb.ToString(),
            message,
            req.History,
            ct);

        if (!aiResult.Success)
            return StatusCode(502, new { message = aiResult.ErrorMessage ?? "Không thể nhận phản hồi từ AI." });

        return Ok(new
        {
            reply = aiResult.Reply,
            provider = aiResult.Provider,
            providerLabel = aiResult.Provider != null ? AiProviderService.GetProviderLabel(aiResult.Provider) : null,
            model = aiResult.Model
        });
    }

    private async Task<object> BuildExecutiveSnapshotAsync(int? companyId, CancellationToken ct)
    {
        var nowLocal = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        var today = nowLocal.Date;
        var monthStart = new DateTime(today.Year, today.Month, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var in30Days = today.AddDays(30);

        var allowedCompanyIds = await _access.AllowedCompanyIdsAsync(ct);
        var companiesQuery = _db.Companies.AsNoTracking().Where(c => c.IsActive);
        if (companyId.HasValue) companiesQuery = companiesQuery.Where(c => c.Id == companyId.Value);
        else if (allowedCompanyIds != null) companiesQuery = companiesQuery.Where(c => allowedCompanyIds.Contains(c.Id));
        var companies = await companiesQuery.Select(c => new { c.Id, c.Code, c.Name }).ToListAsync(ct);
        var compIds = companies.Select(c => c.Id).ToList();
        var compNameMap = companies.ToDictionary(c => c.Id, c => c.Name);

        var employees = await _db.Employees.AsNoTracking()
            .Where(e => compIds.Contains(e.CompanyId) && e.EmploymentStatus != "RESIGNED" && (e.EndDate == null || e.EndDate >= today))
            .Select(e => new { e.Id, e.CompanyId, e.EmployeeCode, e.FullName, e.DepartmentId, e.PositionTitle, e.EmployeeType })
            .ToListAsync(ct);
        var empIds = employees.Select(e => e.Id).ToList();
        var empMap = employees.ToDictionary(e => e.Id);

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => compIds.Contains(d.CompanyId))
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        // 1. Sinh nhật trong tháng hiện tại
        var profiles = empIds.Count > 0
            ? await _db.EmployeeProfiles.AsNoTracking()
                .Where(p => empIds.Contains(p.EmployeeId) && p.DateOfBirth != null)
                .Select(p => new { p.EmployeeId, p.DateOfBirth })
                .ToListAsync(ct)
            : new();

        var birthdaysThisMonth = profiles
            .Where(p => p.DateOfBirth!.Value.Month == today.Month)
            .OrderBy(p => p.DateOfBirth!.Value.Day)
            .Select(p =>
            {
                var emp = empMap[p.EmployeeId];
                var dob = p.DateOfBirth!.Value;
                int safeDay = Math.Min(dob.Day, DateTime.DaysInMonth(today.Year, today.Month));
                return new
                {
                    employeeId = emp.Id,
                    emp.EmployeeCode,
                    emp.FullName,
                    departmentName = emp.DepartmentId.HasValue ? deptMap.GetValueOrDefault(emp.DepartmentId.Value) : null,
                    birthdayDate = new DateTime(today.Year, today.Month, safeDay).ToString("yyyy-MM-dd"),
                    turningAge = today.Year - dob.Year
                };
            }).ToList();

        // 2. Hợp đồng lao động sắp hết hạn (<= 30 ngày)
        var expiringContracts = empIds.Count > 0
            ? await _db.LaborContracts.AsNoTracking()
                .Where(c => empIds.Contains(c.EmployeeId) && c.Status == "ACTIVE" && c.ExpiryDate != null && c.ExpiryDate <= in30Days)
                .OrderBy(c => c.ExpiryDate)
                .Take(20)
                .ToListAsync(ct)
            : new();

        var expiringContractItems = expiringContracts.Select(c =>
        {
            empMap.TryGetValue(c.EmployeeId, out var emp);
            return new
            {
                contractId = c.Id,
                c.ContractNumber,
                c.ContractType,
                employeeId = c.EmployeeId,
                employeeCode = emp?.EmployeeCode ?? "",
                employeeName = emp?.FullName ?? "",
                expiryDate = c.ExpiryDate?.ToString("yyyy-MM-dd"),
                daysRemaining = c.ExpiryDate.HasValue ? (c.ExpiryDate.Value.Date - today).Days : 0
            };
        }).ToList();

        // 3. Dịch vụ bên ngoài & khoản phát sinh cố định sắp đến hạn (trong tháng hoặc <= 14 ngày / quá hạn)
        var activeServices = await _db.RecurringServices.AsNoTracking()
            .Where(s => compIds.Contains(s.CompanyId) && s.Status == "ACTIVE")
            .OrderBy(s => s.NextDueDate)
            .ToListAsync(ct);

        var upcomingServices = activeServices
            .Where(s => s.NextDueDate.Date <= today.AddDays(30) ||
                        RecurringServiceHelper.ProjectDueDatesInMonth(s, today.Year, today.Month).Count > 0)
            .Take(25)
            .Select(s =>
            {
                var (daysUntil, urgency) = RecurringServiceHelper.ComputeUrgency(s.NextDueDate, s.ReminderDaysBefore, today);
                var owner = s.OwnerEmployeeId.HasValue && empMap.TryGetValue(s.OwnerEmployeeId.Value, out var o) ? o : null;
                return new
                {
                    s.Id,
                    s.ServiceCode,
                    s.Name,
                    s.EntryType,
                    s.Category,
                    s.ProviderName,
                    s.Amount,
                    s.BillingCycle,
                    nextDueDate = s.NextDueDate.ToString("yyyy-MM-dd"),
                    daysUntilDue = daysUntil,
                    urgencyState = urgency,
                    ownerName = owner?.FullName
                };
            }).ToList();

        decimal monthRecurringExpense = activeServices
            .Where(s => s.EntryType == "EXPENSE" &&
                        (RecurringServiceHelper.ProjectDueDatesInMonth(s, today.Year, today.Month).Count > 0 || s.NextDueDate.Date < today))
            .Sum(s => s.Amount);

        // 4. Chấm công hôm nay & Lịch Part-time / Remote hôm nay
        var todayPunches = await _db.DailyPunchSummaries.AsNoTracking()
            .Where(p => compIds.Contains(p.CompanyId) && p.WorkDate == today)
            .ToListAsync(ct);

        var todaySchedules = await _db.WorkSchedules.AsNoTracking()
            .Where(s => compIds.Contains(s.CompanyId) && s.WorkDate == today)
            .ToListAsync(ct);

        var empCodeMap = employees
            .GroupBy(e => e.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var todayPartTimeRemote = todaySchedules.Select(s =>
        {
            empCodeMap.TryGetValue(s.EmployeeCode, out var emp);
            return new
            {
                s.EmployeeCode,
                fullName = emp?.FullName ?? s.EmployeeCode,
                employeeType = emp?.EmployeeType ?? "PARTTIME",
                s.ShiftCode,
                s.StartTime,
                s.EndTime,
                s.Note
            };
        }).ToList();

        // 5. Công việc & Dự án trọng tâm
        var activeTasks = await _db.Tasks.AsNoTracking()
            .Where(t => compIds.Contains(t.CompanyId) && !t.IsTemplate)
            .ToListAsync(ct);

        var openTasks = activeTasks.Where(t => t.Status != "DONE").ToList();
        var overdueTasks = openTasks.Where(t => t.DueDate.Date < today)
            .OrderBy(t => t.DueDate)
            .Take(15)
            .Select(t => new
            {
                t.Id,
                t.Title,
                t.Status,
                dueDate = t.DueDate.ToString("yyyy-MM-dd"),
                t.ProgressPercent,
                assigneeName = empMap.TryGetValue(t.AssigneeId, out var a) ? a.FullName : "",
                departmentName = t.DepartmentId.HasValue ? deptMap.GetValueOrDefault(t.DepartmentId.Value) : null,
                t.BlockerReason
            }).ToList();

        var blockedTasks = openTasks.Where(t => t.Status == "BLOCKED")
            .Take(15)
            .Select(t => new
            {
                t.Id,
                t.Title,
                dueDate = t.DueDate.ToString("yyyy-MM-dd"),
                assigneeName = empMap.TryGetValue(t.AssigneeId, out var a) ? a.FullName : "",
                t.BlockerReason
            }).ToList();

        // 6. Hàng đợi chờ phê duyệt
        var pendingLeaves = await _db.EmployeeRequests.AsNoTracking()
            .CountAsync(r => r.CompanyId.HasValue && compIds.Contains(r.CompanyId.Value) && r.Status == "PENDING" && r.RequestType == "LEAVE", ct);
        var pendingRegularizations = await _db.EmployeeRequests.AsNoTracking()
            .CountAsync(r => r.CompanyId.HasValue && compIds.Contains(r.CompanyId.Value) && r.Status == "PENDING" && r.RequestType != "LEAVE", ct);
        var pendingForms = await _db.FormSubmissions.AsNoTracking()
            .CountAsync(f => compIds.Contains(f.CompanyId) && f.Status == "PRINTED_PENDING", ct);
        var pendingDeliverables = await _db.ProjectDeliverables.AsNoTracking()
            .Join(_db.Projects.AsNoTracking(), d => d.ProjectId, p => p.Id, (d, p) => new { d, p })
            .CountAsync(x => compIds.Contains(x.p.CompanyId) && x.d.Status == "SUBMITTED", ct);

        return new
        {
            asOfDate = today.ToString("yyyy-MM-dd"),
            scope = companyId.HasValue && compNameMap.TryGetValue(companyId.Value, out var cname) ? cname : "Toàn bộ Hội sở",
            workforce = new
            {
                totalActiveEmployees = employees.Count,
                partTimeOrRemoteCount = employees.Count(e => e.EmployeeType is "PARTTIME" or "PARTTIME_HOURLY" or "REMOTE"),
                punchedInTodayCount = todayPunches.Count(p => p.InTime.HasValue)
            },
            todayPartTimeRemote,
            birthdaysThisMonth,
            expiringContracts = expiringContractItems,
            recurringServices = new
            {
                monthExpenseTotal = monthRecurringExpense,
                overdueCount = activeServices.Count(s => s.NextDueDate.Date < today),
                dueSoonCount = activeServices.Count(s => (s.NextDueDate.Date - today).Days is >= 0 and <= 7),
                items = upcomingServices
            },
            tasksOverview = new
            {
                totalTasks = activeTasks.Count,
                doneTasks = activeTasks.Count(t => t.Status == "DONE"),
                openTasks = openTasks.Count,
                overdueCount = openTasks.Count(t => t.DueDate.Date < today),
                blockedCount = openTasks.Count(t => t.Status == "BLOCKED"),
                topOverdueTasks = overdueTasks,
                topBlockedTasks = blockedTasks
            },
            pendingApprovals = new
            {
                pendingLeaves,
                pendingRegularizations,
                pendingForms,
                pendingDeliverables,
                total = pendingLeaves + pendingRegularizations + pendingForms + pendingDeliverables
            }
        };
    }
}
