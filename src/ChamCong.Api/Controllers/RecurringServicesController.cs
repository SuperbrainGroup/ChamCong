using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/recurring-services")]
[Route("api/recurring-services")]
[Authorize]
public class RecurringServicesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly INotificationService _notifications;

    public RecurringServicesController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        INotificationService? notifications = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _notifications = notifications ?? new NotificationService(_db);
    }

    public class SaveRecurringServiceDto
    {
        public int CompanyId { get; set; }
        public string Name { get; set; } = "";
        public string EntryType { get; set; } = "EXPENSE"; // EXPENSE | INCOME
        public string Category { get; set; } = "OTHER";
        public string? ProviderName { get; set; }
        public string? ProviderContact { get; set; }
        public string? AccountIdentifier { get; set; }
        public decimal Amount { get; set; }
        public string Currency { get; set; } = "VND";
        public string BillingCycle { get; set; } = "MONTHLY";
        public int? DueDay { get; set; }
        public DateTime NextDueDate { get; set; }
        public int ReminderDaysBefore { get; set; } = 7;
        public bool AutoRenew { get; set; }
        public string Status { get; set; } = "ACTIVE";
        public string RecommendedFormCode { get; set; } = "DNTT";
        public string? Notes { get; set; }
        public int? OwnerEmployeeId { get; set; }
        public List<int>? ManagerEmployeeIds { get; set; }
    }

    public class MarkPaidDto
    {
        public DateTime? PaidDate { get; set; }
        public decimal? Amount { get; set; }
        public int? FormSubmissionId { get; set; }
        public string? Note { get; set; }
        public bool AdvanceCycle { get; set; } = true;
    }

    public class LinkFormDto
    {
        public int FormSubmissionId { get; set; }
        public decimal? Amount { get; set; }
        public string? Note { get; set; }
    }

    private sealed record RecurringScope(
        bool CanViewAllInCompany,
        bool IsGlobal,
        int? CompanyId,
        Employee? CurrentEmployee);

    private async Task<RecurringScope> ResolveScopeAsync(int? requestedCompanyId, CancellationToken ct)
    {
        if (_access.IsDirectorOrAdmin)
        {
            if (requestedCompanyId.HasValue)
                await _access.EnsureCompanyAsync(requestedCompanyId.Value, ct);
            return new RecurringScope(true, true, requestedCompanyId, await _access.GetCurrentEmployeeAsync(requestedCompanyId, false, ct));
        }

        var workScope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (workScope.Level == WorkScopeLevel.ManagementDepartment && workScope.LockedCompanyId.HasValue)
        {
            if (requestedCompanyId.HasValue && requestedCompanyId.Value != workScope.LockedCompanyId.Value)
                throw AppException.Forbidden("Phòng Ban Quản Lý chỉ có quyền quản lý khoản chi trong hội sở của mình.");
            return new RecurringScope(true, false, workScope.LockedCompanyId.Value, workScope.CurrentEmployee);
        }

        var emp = workScope.CurrentEmployee ?? await _access.GetCurrentEmployeeAsync(requestedCompanyId, false, ct);
        if (emp == null)
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (requestedCompanyId.HasValue)
            {
                await _access.EnsureCompanyAsync(requestedCompanyId.Value, ct);
                return new RecurringScope(false, false, requestedCompanyId, null);
            }
            return new RecurringScope(false, false, allowed?.FirstOrDefault(), null);
        }

        var resolvedCompanyId = requestedCompanyId ?? emp.CompanyId;
        if (_access.User.IsHR())
            await _access.EnsureCompanyAsync(resolvedCompanyId, ct);
        else if (resolvedCompanyId != emp.CompanyId)
            resolvedCompanyId = emp.CompanyId;

        return new RecurringScope(false, false, resolvedCompanyId, emp);
    }

    private async Task<bool> CanAccessServiceAsync(RecurringService svc, RecurringScope scope, CancellationToken ct)
    {
        if (scope.IsGlobal)
        {
            await _access.EnsureCompanyAsync(svc.CompanyId, ct);
            return true;
        }
        if (scope.CanViewAllInCompany && scope.CompanyId == svc.CompanyId)
            return true;

        var uid = _access.User.UserId();
        if (svc.CreatedByUserId == uid) return true;
        var emp = scope.CurrentEmployee;
        if (emp == null) return false;
        if (svc.CreatedByEmployeeId == emp.Id || svc.OwnerEmployeeId == emp.Id) return true;
        return await _db.RecurringServiceManagers.AsNoTracking()
            .AnyAsync(m => m.ServiceId == svc.Id && m.EmployeeId == emp.Id, ct);
    }

    /// <summary>Danh sách nhân viên trong cùng Hội sở để gán quản lý / đồng quản lý + tự động gợi ý Trưởng phòng.</summary>
    [HttpGet("assignable-employees")]
    public async Task<IActionResult> GetAssignableEmployees([FromQuery] int? companyId, CancellationToken ct)
    {
        var scope = await ResolveScopeAsync(companyId, ct);
        var resolvedCompanyId = scope.CompanyId;
        var currentEmp = scope.CurrentEmployee;
        int targetCompanyId = resolvedCompanyId ?? currentEmp?.CompanyId ?? 0;
        if (targetCompanyId <= 0)
        {
            targetCompanyId = await _db.Companies.AsNoTracking()
                .Where(c => c.IsActive)
                .OrderBy(c => c.Id)
                .Select(c => c.Id)
                .FirstOrDefaultAsync(ct);
        }
        if (targetCompanyId <= 0) return Ok(new { currentEmployeeId = currentEmp?.Id, departmentManagerIds = Array.Empty<int>(), employees = Array.Empty<object>() });

        var departments = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == targetCompanyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var positions = await _db.JobPositions.AsNoTracking()
            .Where(p => p.CompanyId == targetCompanyId)
            .ToListAsync(ct);

        var parentPositionIds = positions
            .Where(p => p.ParentPositionId.HasValue)
            .Select(p => p.ParentPositionId!.Value)
            .ToHashSet();

        var employees = await _db.Employees.AsNoTracking()
            .Where(e => e.CompanyId == targetCompanyId &&
                        e.EmploymentStatus != "RESIGNED" &&
                        (e.EndDate == null || e.EndDate >= DateTime.Today))
            .OrderBy(e => e.FullName)
            .Select(e => new
            {
                e.Id,
                e.CompanyId,
                e.EmployeeCode,
                e.FullName,
                e.DepartmentId,
                e.PositionId,
                e.PositionTitle
            })
            .ToListAsync(ct);

        // Xác định Trưởng phòng của nhân viên hiện tại (để UI có nút 1 chạm "Thêm Trưởng phòng")
        var myDeptManagerIds = new List<int>();
        if (currentEmp?.DepartmentId != null)
        {
            var myPosParentId = currentEmp.PositionId.HasValue
                ? positions.FirstOrDefault(p => p.Id == currentEmp.PositionId.Value)?.ParentPositionId
                : null;

            myDeptManagerIds = employees
                .Where(e => e.Id != currentEmp.Id && e.DepartmentId == currentEmp.DepartmentId &&
                            ((myPosParentId.HasValue && e.PositionId == myPosParentId.Value) ||
                             (e.PositionId.HasValue && parentPositionIds.Contains(e.PositionId.Value))))
                .Select(e => e.Id)
                .Distinct()
                .ToList();
        }

        return Ok(new
        {
            companyId = targetCompanyId,
            currentEmployeeId = currentEmp?.Id,
            canViewAll = scope.CanViewAllInCompany,
            departmentManagerIds = myDeptManagerIds,
            employees = employees.Select(e => new
            {
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.DepartmentId,
                departmentName = e.DepartmentId.HasValue ? departments.GetValueOrDefault(e.DepartmentId.Value) : null,
                e.PositionTitle,
                isDepartmentManager = e.PositionId.HasValue && parentPositionIds.Contains(e.PositionId.Value)
            })
        });
    }

    /// <summary>Danh sách khoản dịch vụ bên ngoài & phát sinh cố định theo phân quyền.</summary>
    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] string? category,
        [FromQuery] string? entryType,
        [FromQuery] string? billingCycle,
        [FromQuery] string? status,
        [FromQuery] string? search,
        [FromQuery] int? month,
        [FromQuery] int? year,
        CancellationToken ct = default)
    {
        var scope = await ResolveScopeAsync(companyId, ct);
        var resolvedCompanyId = scope.CompanyId;
        var currentEmp = scope.CurrentEmployee;
        var uid = _access.User.UserId();
        var today = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).Date;

        var q = _db.RecurringServices
            .AsNoTracking()
            .Include(s => s.Managers)
            .AsQueryable();

        if (resolvedCompanyId.HasValue && resolvedCompanyId.Value > 0)
        {
            q = q.Where(s => s.CompanyId == resolvedCompanyId.Value);
        }
        else if (!scope.IsGlobal)
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null && allowed.Count > 0)
                q = q.Where(s => allowed.Contains(s.CompanyId));
            else if (currentEmp != null)
                q = q.Where(s => s.CompanyId == currentEmp.CompanyId);
        }

        q = RecurringServiceHelper.ApplyVisibilityScope(q, scope.CanViewAllInCompany, uid, currentEmp?.Id);

        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim().ToUpperInvariant();
            q = q.Where(s => s.Category == cat);
        }
        if (!string.IsNullOrWhiteSpace(entryType))
        {
            var et = entryType.Trim().ToUpperInvariant();
            q = q.Where(s => s.EntryType == et);
        }
        if (!string.IsNullOrWhiteSpace(billingCycle))
        {
            var bc = billingCycle.Trim().ToUpperInvariant();
            q = q.Where(s => s.BillingCycle == bc);
        }
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            q = q.Where(s => s.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            q = q.Where(s =>
                s.Name.ToLower().Contains(term) ||
                s.ServiceCode.ToLower().Contains(term) ||
                (s.ProviderName != null && s.ProviderName.ToLower().Contains(term)) ||
                (s.AccountIdentifier != null && s.AccountIdentifier.ToLower().Contains(term)));
        }

        var list = await q
            .OrderBy(s => s.Status != "ACTIVE")
            .ThenBy(s => s.NextDueDate)
            .ThenBy(s => s.Id)
            .ToListAsync(ct);

        if (month.HasValue && year.HasValue && month.Value is >= 1 and <= 12)
        {
            list = list.Where(s =>
                RecurringServiceHelper.ProjectDueDatesInMonth(s, year.Value, month.Value).Count > 0 ||
                (s.NextDueDate.Year == year.Value && s.NextDueDate.Month == month.Value))
                .ToList();
        }

        var dtoList = await EnrichServicesAsync(list, today, ct);

        int targetMonth = month ?? today.Month;
        int targetYear = year ?? today.Year;
        decimal monthExpenseTotal = list
            .Where(s => s.Status == "ACTIVE" && s.EntryType == "EXPENSE" &&
                        (RecurringServiceHelper.ProjectDueDatesInMonth(s, targetYear, targetMonth).Count > 0 ||
                         (s.NextDueDate.Date < new DateTime(targetYear, targetMonth, 1) && s.NextDueDate.Date < today)))
            .Sum(s => s.Amount);
        decimal monthIncomeTotal = list
            .Where(s => s.Status == "ACTIVE" && s.EntryType == "INCOME" &&
                        RecurringServiceHelper.ProjectDueDatesInMonth(s, targetYear, targetMonth).Count > 0)
            .Sum(s => s.Amount);

        var activeList = list.Where(s => s.Status == "ACTIVE").ToList();
        int overdueCount = activeList.Count(s => s.NextDueDate.Date < today);
        int dueSoonCount = activeList.Count(s =>
        {
            var d = (s.NextDueDate.Date - today).Days;
            return d >= 0 && d <= Math.Max(s.ReminderDaysBefore, 7);
        });

        return Ok(new
        {
            canViewAll = scope.CanViewAllInCompany,
            summary = new
            {
                totalCount = list.Count,
                activeCount = activeList.Count,
                overdueCount,
                dueSoonCount,
                monthExpenseTotal,
                monthIncomeTotal
            },
            items = dtoList
        });
    }

    /// <summary>Dữ liệu hiển thị Dạng Lịch Tháng cho các khoản dịch vụ / chi phí cố định.</summary>
    [HttpGet("calendar")]
    public async Task<IActionResult> GetCalendar(
        [FromQuery] int? companyId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        CancellationToken ct = default)
    {
        var today = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).Date;
        int targetMonth = month is >= 1 and <= 12 ? month.Value : today.Month;
        int targetYear = year is >= 2020 and <= 2100 ? year.Value : today.Year;

        var scope = await ResolveScopeAsync(companyId, ct);
        var resolvedCompanyId = scope.CompanyId;
        var currentEmp = scope.CurrentEmployee;
        var uid = _access.User.UserId();

        var q = _db.RecurringServices
            .AsNoTracking()
            .Include(s => s.Managers)
            .Where(s => s.Status == "ACTIVE");

        if (resolvedCompanyId.HasValue && resolvedCompanyId.Value > 0)
            q = q.Where(s => s.CompanyId == resolvedCompanyId.Value);
        else if (!scope.IsGlobal && currentEmp != null)
            q = q.Where(s => s.CompanyId == currentEmp.CompanyId);

        q = RecurringServiceHelper.ApplyVisibilityScope(q, scope.CanViewAllInCompany, uid, currentEmp?.Id);

        var services = await q.ToListAsync(ct);
        var enriched = await EnrichServicesAsync(services, today, ct);
        var enrichedMap = enriched.ToDictionary(x => x.Id);

        var events = new List<object>();
        decimal totalMonthExpense = 0m;
        decimal totalMonthIncome = 0m;

        foreach (var svc in services)
        {
            var dueDates = RecurringServiceHelper.ProjectDueDatesInMonth(svc, targetYear, targetMonth);
            foreach (var due in dueDates)
            {
                if (svc.EntryType == "INCOME") totalMonthIncome += svc.Amount;
                else totalMonthExpense += svc.Amount;

                var (daysUntil, urgency) = RecurringServiceHelper.ComputeUrgency(due, svc.ReminderDaysBefore, today);
                var dto = enrichedMap[svc.Id];
                events.Add(new
                {
                    serviceId = svc.Id,
                    date = due.ToString("yyyy-MM-dd"),
                    day = due.Day,
                    svc.ServiceCode,
                    svc.Name,
                    svc.EntryType,
                    svc.Category,
                    svc.ProviderName,
                    svc.Amount,
                    svc.Currency,
                    svc.BillingCycle,
                    svc.RecommendedFormCode,
                    daysUntilDue = daysUntil,
                    urgencyState = urgency,
                    ownerName = dto.OwnerName,
                    managers = dto.Managers
                });
            }
        }

        // Thêm các khoản quá hạn từ trước tháng đang xem (nếu đang xem tháng hiện tại)
        var overdueCarryOver = new List<object>();
        var monthStart = new DateTime(targetYear, targetMonth, 1);
        if (targetYear == today.Year && targetMonth == today.Month)
        {
            foreach (var svc in services.Where(s => s.NextDueDate.Date < monthStart))
            {
                var dto = enrichedMap[svc.Id];
                overdueCarryOver.Add(new
                {
                    serviceId = svc.Id,
                    dueDate = svc.NextDueDate.ToString("yyyy-MM-dd"),
                    svc.ServiceCode,
                    svc.Name,
                    svc.EntryType,
                    svc.Category,
                    svc.ProviderName,
                    svc.Amount,
                    daysOverdue = (today - svc.NextDueDate.Date).Days,
                    ownerName = dto.OwnerName
                });
            }
        }

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            totalMonthExpense,
            totalMonthIncome,
            eventCount = events.Count,
            events,
            overdueCarryOver
        });
    }

    /// <summary>Chi tiết 1 khoản dịch vụ kèm danh sách người quản lý và lịch sử thanh toán / biểu mẫu liên kết.</summary>
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var svc = await _db.RecurringServices
            .AsNoTracking()
            .Include(s => s.Managers)
            .Include(s => s.PaymentLogs)
            .FirstOrDefaultAsync(s => s.Id == id, ct);

        if (svc == null) return NotFound(new { message = "Không tìm thấy khoản dịch vụ / chi phí." });

        var scope = await ResolveScopeAsync(svc.CompanyId, ct);
        if (!await CanAccessServiceAsync(svc, scope, ct))
            return StatusCode(403, new { message = "Bạn không có quyền xem khoản dịch vụ này." });

        var today = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).Date;
        var dto = (await EnrichServicesAsync(new List<RecurringService> { svc }, today, ct)).First();

        var formIds = svc.PaymentLogs.Where(l => l.FormSubmissionId.HasValue).Select(l => l.FormSubmissionId!.Value).Distinct().ToList();
        var formMap = formIds.Count > 0
            ? await _db.FormSubmissions.AsNoTracking()
                .Where(f => formIds.Contains(f.Id))
                .ToDictionaryAsync(f => f.Id, f => new { f.Id, f.SubmissionCode, f.Title, f.Status, f.TotalAmount, f.CreatedAt }, ct)
            : new();

        var logs = svc.PaymentLogs
            .OrderByDescending(l => l.CreatedAt)
            .Select(l => new
            {
                l.Id,
                dueDate = l.DueDate.ToString("yyyy-MM-dd"),
                paidDate = l.PaidDate?.ToString("yyyy-MM-dd"),
                l.Amount,
                l.Status,
                l.FormSubmissionId,
                formSubmission = l.FormSubmissionId.HasValue && formMap.TryGetValue(l.FormSubmissionId.Value, out var f) ? f : null,
                l.Note,
                l.CreatedAt
            })
            .ToList();

        return Ok(new
        {
            service = dto,
            paymentLogs = logs
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveRecurringServiceDto dto, CancellationToken ct)
    {
        var scope = await ResolveScopeAsync(dto.CompanyId > 0 ? dto.CompanyId : null, ct);
        var resolvedCompanyId = scope.CompanyId;
        var currentEmp = scope.CurrentEmployee;
        int companyId = resolvedCompanyId ?? currentEmp?.CompanyId ?? 0;
        if (companyId <= 0) return BadRequest(new { message = "Vui lòng chọn hội sở / công ty." });

        var name = Text.Required(dto.Name, "Tên dịch vụ / khoản mục", 200);
        if (dto.Amount < 0) return BadRequest(new { message = "Số tiền không được âm." });

        var entryType = string.IsNullOrWhiteSpace(dto.EntryType) ? "EXPENSE" : dto.EntryType.Trim().ToUpperInvariant();
        if (!RecurringServiceHelper.AllowedEntryTypes.Contains(entryType)) entryType = "EXPENSE";

        var category = string.IsNullOrWhiteSpace(dto.Category) ? "OTHER" : dto.Category.Trim().ToUpperInvariant();
        if (!RecurringServiceHelper.AllowedCategories.Contains(category)) category = "OTHER";

        var cycle = string.IsNullOrWhiteSpace(dto.BillingCycle) ? "MONTHLY" : dto.BillingCycle.Trim().ToUpperInvariant();
        if (!RecurringServiceHelper.AllowedBillingCycles.Contains(cycle)) cycle = "MONTHLY";

        var status = string.IsNullOrWhiteSpace(dto.Status) ? "ACTIVE" : dto.Status.Trim().ToUpperInvariant();
        if (!RecurringServiceHelper.AllowedStatuses.Contains(status)) status = "ACTIVE";

        var formCode = string.IsNullOrWhiteSpace(dto.RecommendedFormCode) ? "DNTT" : dto.RecommendedFormCode.Trim().ToUpperInvariant();
        var nextDue = dto.NextDueDate == default ? DateTime.Today : dto.NextDueDate.Date;
        var dueDay = Math.Clamp(dto.DueDay ?? nextDue.Day, 1, 31);

        int? ownerEmpId = dto.OwnerEmployeeId;
        if (!scope.CanViewAllInCompany)
        {
            // Nhân viên / HR tự tạo -> mặc định chính mình là người quản lý chính
            ownerEmpId = currentEmp?.Id ?? ownerEmpId;
        }
        else if (ownerEmpId.HasValue)
        {
            var validOwner = await _db.Employees.AsNoTracking()
                .AnyAsync(e => e.Id == ownerEmpId.Value && e.CompanyId == companyId, ct);
            if (!validOwner) return BadRequest(new { message = "Nhân viên được gán phụ trách không thuộc hội sở đã chọn." });
        }

        // Validate danh sách đồng quản lý trong cùng hội sở
        var managerIds = (dto.ManagerEmployeeIds ?? new List<int>())
            .Where(id => id > 0)
            .Distinct()
            .ToList();
        if (ownerEmpId.HasValue && !managerIds.Contains(ownerEmpId.Value))
            managerIds.Add(ownerEmpId.Value);
        if (currentEmp != null && !scope.CanViewAllInCompany && !managerIds.Contains(currentEmp.Id))
            managerIds.Add(currentEmp.Id);

        var validManagerIds = managerIds.Count > 0
            ? await _db.Employees.AsNoTracking()
                .Where(e => e.CompanyId == companyId && managerIds.Contains(e.Id))
                .Select(e => e.Id)
                .ToListAsync(ct)
            : new List<int>();

        int existingCount = await _db.RecurringServices.AsNoTracking().CountAsync(s => s.CompanyId == companyId, ct);
        string prefix = entryType == "INCOME" ? "THU" : "DV";
        string serviceCode = $"{prefix}-{DateTime.Now:yyMM}-{(existingCount + 1):D3}";

        var now = DateTime.Now;
        var uid = _access.User.UserId();
        var entity = new RecurringService
        {
            CompanyId = companyId,
            ServiceCode = serviceCode,
            Name = name,
            EntryType = entryType,
            Category = category,
            ProviderName = Text.Clean(dto.ProviderName, 200),
            ProviderContact = Text.Clean(dto.ProviderContact, 200),
            AccountIdentifier = Text.Clean(dto.AccountIdentifier, 150),
            Amount = dto.Amount,
            Currency = string.IsNullOrWhiteSpace(dto.Currency) ? "VND" : dto.Currency.Trim().ToUpperInvariant(),
            BillingCycle = cycle,
            DueDay = dueDay,
            NextDueDate = nextDue,
            ReminderDaysBefore = Math.Clamp(dto.ReminderDaysBefore, 0, 60),
            AutoRenew = dto.AutoRenew,
            Status = status,
            RecommendedFormCode = formCode,
            Notes = Text.Clean(dto.Notes, 1000),
            CreatedByUserId = uid,
            CreatedByEmployeeId = currentEmp?.Id,
            OwnerEmployeeId = ownerEmpId,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.RecurringServices.Add(entity);
        await _db.SaveChangesAsync(ct);

        foreach (var empId in validManagerIds)
        {
            _db.RecurringServiceManagers.Add(new RecurringServiceManager
            {
                ServiceId = entity.Id,
                EmployeeId = empId,
                ManagerRole = empId == ownerEmpId ? "PRIMARY" : "CO_MANAGER",
                AddedByUserId = uid,
                CreatedAt = now
            });
        }
        await _db.SaveChangesAsync(ct);

        // Gửi thông báo cho các nhân viên được gán quản lý
        foreach (var empId in validManagerIds)
        {
            await _notifications.NotifyEmployeeByIdAsync(
                empId,
                $"💳 Bạn được gán quản lý khoản: {entity.Name}",
                $"Số tiền: {entity.Amount:N0} {entity.Currency} · Hạn tiếp theo: {entity.NextDueDate:dd/MM/yyyy}.",
                "RECURRING_SERVICE",
                entity.Id,
                excludeUserId: uid,
                saveChanges: false,
                ct: ct);
        }

        _audit.Log("RecurringService", entity.Id, "Create", new { entity.ServiceCode, entity.Name, entity.Amount, entity.NextDueDate }, companyId: companyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { id = entity.Id, serviceCode = entity.ServiceCode, message = "Đã tạo khoản dịch vụ / phát sinh cố định thành công." });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveRecurringServiceDto dto, CancellationToken ct)
    {
        var entity = await _db.RecurringServices
            .Include(s => s.Managers)
            .FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return NotFound(new { message = "Không tìm thấy khoản dịch vụ." });

        var scope = await ResolveScopeAsync(entity.CompanyId, ct);
        var currentEmp = scope.CurrentEmployee;
        if (!await CanAccessServiceAsync(entity, scope, ct))
            return StatusCode(403, new { message = "Bạn không có quyền chỉnh sửa khoản dịch vụ này." });

        var name = Text.Required(dto.Name, "Tên dịch vụ / khoản mục", 200);
        if (dto.Amount < 0) return BadRequest(new { message = "Số tiền không được âm." });

        var entryType = string.IsNullOrWhiteSpace(dto.EntryType) ? entity.EntryType : dto.EntryType.Trim().ToUpperInvariant();
        if (RecurringServiceHelper.AllowedEntryTypes.Contains(entryType)) entity.EntryType = entryType;

        var category = string.IsNullOrWhiteSpace(dto.Category) ? entity.Category : dto.Category.Trim().ToUpperInvariant();
        if (RecurringServiceHelper.AllowedCategories.Contains(category)) entity.Category = category;

        var cycle = string.IsNullOrWhiteSpace(dto.BillingCycle) ? entity.BillingCycle : dto.BillingCycle.Trim().ToUpperInvariant();
        if (RecurringServiceHelper.AllowedBillingCycles.Contains(cycle)) entity.BillingCycle = cycle;

        var status = string.IsNullOrWhiteSpace(dto.Status) ? entity.Status : dto.Status.Trim().ToUpperInvariant();
        if (RecurringServiceHelper.AllowedStatuses.Contains(status)) entity.Status = status;

        entity.Name = name;
        entity.ProviderName = Text.Clean(dto.ProviderName, 200);
        entity.ProviderContact = Text.Clean(dto.ProviderContact, 200);
        entity.AccountIdentifier = Text.Clean(dto.AccountIdentifier, 150);
        entity.Amount = dto.Amount;
        entity.Currency = string.IsNullOrWhiteSpace(dto.Currency) ? "VND" : dto.Currency.Trim().ToUpperInvariant();
        entity.NextDueDate = dto.NextDueDate == default ? entity.NextDueDate : dto.NextDueDate.Date;
        entity.DueDay = Math.Clamp(dto.DueDay ?? entity.NextDueDate.Day, 1, 31);
        entity.ReminderDaysBefore = Math.Clamp(dto.ReminderDaysBefore, 0, 60);
        entity.AutoRenew = dto.AutoRenew;
        entity.RecommendedFormCode = string.IsNullOrWhiteSpace(dto.RecommendedFormCode) ? "DNTT" : dto.RecommendedFormCode.Trim().ToUpperInvariant();
        entity.Notes = Text.Clean(dto.Notes, 1000);
        entity.UpdatedAt = DateTime.Now;

        if (scope.CanViewAllInCompany && dto.OwnerEmployeeId.HasValue)
        {
            var validOwner = await _db.Employees.AsNoTracking()
                .AnyAsync(e => e.Id == dto.OwnerEmployeeId.Value && e.CompanyId == entity.CompanyId, ct);
            if (!validOwner) return BadRequest(new { message = "Người phụ trách không thuộc hội sở này." });
            entity.OwnerEmployeeId = dto.OwnerEmployeeId;
        }

        if (dto.ManagerEmployeeIds != null)
        {
            var desiredIds = dto.ManagerEmployeeIds.Where(x => x > 0).Distinct().ToList();
            if (entity.OwnerEmployeeId.HasValue && !desiredIds.Contains(entity.OwnerEmployeeId.Value))
                desiredIds.Add(entity.OwnerEmployeeId.Value);
            if (!scope.CanViewAllInCompany && currentEmp != null && !desiredIds.Contains(currentEmp.Id))
                desiredIds.Add(currentEmp.Id);

            var validIds = desiredIds.Count > 0
                ? await _db.Employees.AsNoTracking()
                    .Where(e => e.CompanyId == entity.CompanyId && desiredIds.Contains(e.Id))
                    .Select(e => e.Id)
                    .ToListAsync(ct)
                : new List<int>();

            var validSet = validIds.ToHashSet();
            var toRemove = entity.Managers.Where(m => !validSet.Contains(m.EmployeeId)).ToList();
            if (toRemove.Count > 0) _db.RecurringServiceManagers.RemoveRange(toRemove);

            var existingSet = entity.Managers.Select(m => m.EmployeeId).ToHashSet();
            var uid = _access.User.UserId();
            var newlyAdded = new List<int>();
            foreach (var empId in validIds)
            {
                if (!existingSet.Contains(empId))
                {
                    _db.RecurringServiceManagers.Add(new RecurringServiceManager
                    {
                        ServiceId = entity.Id,
                        EmployeeId = empId,
                        ManagerRole = empId == entity.OwnerEmployeeId ? "PRIMARY" : "CO_MANAGER",
                        AddedByUserId = uid,
                        CreatedAt = DateTime.Now
                    });
                    newlyAdded.Add(empId);
                }
            }

            foreach (var empId in newlyAdded)
            {
                await _notifications.NotifyEmployeeByIdAsync(
                    empId,
                    $"💳 Bạn được thêm vào danh sách quản lý: {entity.Name}",
                    $"Số tiền: {entity.Amount:N0} {entity.Currency} · Hạn: {entity.NextDueDate:dd/MM/yyyy}.",
                    "RECURRING_SERVICE",
                    entity.Id,
                    excludeUserId: uid,
                    saveChanges: false,
                    ct: ct);
            }
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("RecurringService", entity.Id, "Update", new { entity.ServiceCode, entity.Name, entity.Amount, entity.Status }, companyId: entity.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã cập nhật khoản dịch vụ thành công." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.RecurringServices.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return NotFound(new { message = "Không tìm thấy khoản dịch vụ." });

        var scope = await ResolveScopeAsync(entity.CompanyId, ct);
        var currentEmp = scope.CurrentEmployee;
        var uid = _access.User.UserId();
        bool canDelete = (scope.IsGlobal || (scope.CanViewAllInCompany && scope.CompanyId == entity.CompanyId))
            || entity.CreatedByUserId == uid
            || (currentEmp != null && entity.OwnerEmployeeId == currentEmp.Id);
        if (!canDelete)
            return StatusCode(403, new { message = "Chỉ Giám đốc/Admin, Phòng Ban Quản Lý hoặc người tạo khoản dịch vụ mới có quyền xóa." });

        _db.RecurringServices.Remove(entity);
        await _db.SaveChangesAsync(ct);
        _audit.Log("RecurringService", id, "Delete", new { entity.ServiceCode, entity.Name }, companyId: entity.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã xóa khoản dịch vụ thành công." });
    }

    /// <summary>Đánh dấu đã thanh toán kỳ hiện tại và tự động chuyển sang kỳ đến hạn tiếp theo.</summary>
    [HttpPost("{id:int}/mark-paid")]
    public async Task<IActionResult> MarkPaid(int id, [FromBody] MarkPaidDto dto, CancellationToken ct)
    {
        var entity = await _db.RecurringServices.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return NotFound(new { message = "Không tìm thấy khoản dịch vụ." });

        var scope = await ResolveScopeAsync(entity.CompanyId, ct);
        if (!await CanAccessServiceAsync(entity, scope, ct))
            return StatusCode(403, new { message = "Bạn không có quyền cập nhật thanh toán cho khoản này." });

        var paidDate = (dto.PaidDate ?? DateTime.Today).Date;
        var paidAmount = dto.Amount ?? entity.Amount;

        var log = new RecurringServicePaymentLog
        {
            ServiceId = entity.Id,
            DueDate = entity.NextDueDate.Date,
            PaidDate = paidDate,
            Amount = paidAmount,
            Status = "PAID",
            FormSubmissionId = dto.FormSubmissionId,
            Note = Text.Clean(dto.Note, 500),
            RecordedByUserId = _access.User.UserId(),
            CreatedAt = DateTime.Now
        };
        _db.RecurringServicePaymentLogs.Add(log);

        entity.LastPaidDate = paidDate;
        if (dto.AdvanceCycle)
        {
            if (entity.BillingCycle == "ONE_TIME")
                entity.Status = "COMPLETED";
            else
                entity.NextDueDate = RecurringServiceHelper.AdvanceNextDueDate(entity.NextDueDate, entity.BillingCycle, entity.DueDay);
        }
        entity.UpdatedAt = DateTime.Now;

        await _db.SaveChangesAsync(ct);
        _audit.Log("RecurringService", entity.Id, "MarkPaid", new { paidDate, paidAmount, nextDueDate = entity.NextDueDate }, companyId: entity.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = entity.BillingCycle == "ONE_TIME"
                ? "Đã ghi nhận thanh toán và hoàn tất khoản chi một lần."
                : $"Đã ghi nhận thanh toán. Kỳ hạn tiếp theo: {entity.NextDueDate:dd/MM/yyyy}.",
            nextDueDate = entity.NextDueDate.ToString("yyyy-MM-dd"),
            status = entity.Status
        });
    }

    /// <summary>Ghi nhận liên kết Phiếu đề nghị thanh toán / mua hàng đã được tạo nhanh từ khoản dịch vụ.</summary>
    [HttpPost("{id:int}/link-form")]
    public async Task<IActionResult> LinkFormSubmission(int id, [FromBody] LinkFormDto dto, CancellationToken ct)
    {
        var entity = await _db.RecurringServices.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (entity == null) return NotFound(new { message = "Không tìm thấy khoản dịch vụ." });

        var scope = await ResolveScopeAsync(entity.CompanyId, ct);
        if (!await CanAccessServiceAsync(entity, scope, ct))
            return StatusCode(403, new { message = "Bạn không có quyền liên kết biểu mẫu cho khoản này." });

        var formExists = await _db.FormSubmissions.AsNoTracking()
            .AnyAsync(f => f.Id == dto.FormSubmissionId && f.CompanyId == entity.CompanyId, ct);
        if (!formExists) return BadRequest(new { message = "Không tìm thấy phiếu trình ký tương ứng." });

        _db.RecurringServicePaymentLogs.Add(new RecurringServicePaymentLog
        {
            ServiceId = entity.Id,
            DueDate = entity.NextDueDate.Date,
            PaidDate = null,
            Amount = dto.Amount ?? entity.Amount,
            Status = "FORM_CREATED",
            FormSubmissionId = dto.FormSubmissionId,
            Note = Text.Clean(dto.Note, 500) ?? "Đã tạo nhanh phiếu trình ký từ khoản dịch vụ",
            RecordedByUserId = _access.User.UserId(),
            CreatedAt = DateTime.Now
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã liên kết phiếu trình ký với khoản dịch vụ." });
    }

    private sealed class EnrichedServiceDto
    {
        public int Id { get; set; }
        public int CompanyId { get; set; }
        public string CompanyName { get; set; } = "";
        public string ServiceCode { get; set; } = "";
        public string Name { get; set; } = "";
        public string EntryType { get; set; } = "EXPENSE";
        public string Category { get; set; } = "OTHER";
        public string? ProviderName { get; set; }
        public string? ProviderContact { get; set; }
        public string? AccountIdentifier { get; set; }
        public decimal Amount { get; set; }
        public string Currency { get; set; } = "VND";
        public string BillingCycle { get; set; } = "MONTHLY";
        public int DueDay { get; set; }
        public string NextDueDate { get; set; } = "";
        public int ReminderDaysBefore { get; set; }
        public bool AutoRenew { get; set; }
        public string Status { get; set; } = "ACTIVE";
        public string? LastPaidDate { get; set; }
        public string RecommendedFormCode { get; set; } = "DNTT";
        public string? Notes { get; set; }
        public int CreatedByUserId { get; set; }
        public int? OwnerEmployeeId { get; set; }
        public string? OwnerName { get; set; }
        public string? OwnerCode { get; set; }
        public int DaysUntilDue { get; set; }
        public string UrgencyState { get; set; } = "UPCOMING";
        public List<object> Managers { get; set; } = new();
        public List<int> ManagerEmployeeIds { get; set; } = new();
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    private async Task<List<EnrichedServiceDto>> EnrichServicesAsync(List<RecurringService> list, DateTime today, CancellationToken ct)
    {
        if (list.Count == 0) return new();

        var companyIds = list.Select(s => s.CompanyId).Distinct().ToList();
        var compMap = await _db.Companies.AsNoTracking()
            .Where(c => companyIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var empIds = list.Where(s => s.OwnerEmployeeId.HasValue).Select(s => s.OwnerEmployeeId!.Value)
            .Concat(list.SelectMany(s => s.Managers.Select(m => m.EmployeeId)))
            .Distinct()
            .ToList();

        var empMap = empIds.Count > 0
            ? await _db.Employees.AsNoTracking()
                .Where(e => empIds.Contains(e.Id))
                .ToDictionaryAsync(e => e.Id, e => new { e.Id, e.EmployeeCode, e.FullName, e.DepartmentId, e.PositionTitle }, ct)
            : new();

        var deptIds = empMap.Values.Where(e => e.DepartmentId.HasValue).Select(e => e.DepartmentId!.Value).Distinct().ToList();
        var deptMap = deptIds.Count > 0
            ? await _db.Departments.AsNoTracking()
                .Where(d => deptIds.Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.Name, ct)
            : new();

        return list.Select(s =>
        {
            var (daysUntil, urgency) = s.Status == "ACTIVE"
                ? RecurringServiceHelper.ComputeUrgency(s.NextDueDate, s.ReminderDaysBefore, today)
                : (0, s.Status);

            var owner = s.OwnerEmployeeId.HasValue && empMap.TryGetValue(s.OwnerEmployeeId.Value, out var o) ? o : null;
            var mgrList = s.Managers.Select(m =>
            {
                empMap.TryGetValue(m.EmployeeId, out var emp);
                return (object)new
                {
                    employeeId = m.EmployeeId,
                    employeeCode = emp?.EmployeeCode ?? "",
                    fullName = emp?.FullName ?? $"NV #{m.EmployeeId}",
                    departmentName = emp?.DepartmentId != null ? deptMap.GetValueOrDefault(emp.DepartmentId.Value) : null,
                    positionTitle = emp?.PositionTitle,
                    managerRole = m.ManagerRole
                };
            }).ToList();

            return new EnrichedServiceDto
            {
                Id = s.Id,
                CompanyId = s.CompanyId,
                CompanyName = compMap.GetValueOrDefault(s.CompanyId, ""),
                ServiceCode = s.ServiceCode,
                Name = s.Name,
                EntryType = s.EntryType,
                Category = s.Category,
                ProviderName = s.ProviderName,
                ProviderContact = s.ProviderContact,
                AccountIdentifier = s.AccountIdentifier,
                Amount = s.Amount,
                Currency = s.Currency,
                BillingCycle = s.BillingCycle,
                DueDay = s.DueDay,
                NextDueDate = s.NextDueDate.ToString("yyyy-MM-dd"),
                ReminderDaysBefore = s.ReminderDaysBefore,
                AutoRenew = s.AutoRenew,
                Status = s.Status,
                LastPaidDate = s.LastPaidDate?.ToString("yyyy-MM-dd"),
                RecommendedFormCode = s.RecommendedFormCode,
                Notes = s.Notes,
                CreatedByUserId = s.CreatedByUserId,
                OwnerEmployeeId = s.OwnerEmployeeId,
                OwnerName = owner?.FullName,
                OwnerCode = owner?.EmployeeCode,
                DaysUntilDue = daysUntil,
                UrgencyState = urgency,
                Managers = mgrList,
                ManagerEmployeeIds = s.Managers.Select(m => m.EmployeeId).Distinct().ToList(),
                CreatedAt = s.CreatedAt,
                UpdatedAt = s.UpdatedAt
            };
        }).ToList();
    }
}
