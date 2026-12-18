using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/offboarding")]
[Route("api/hrm/offboarding")]
[Authorize]
public class OffboardingController : ControllerBase
{
    private static readonly HashSet<string> StandardCategories = new(StringComparer.Ordinal)
    {
        "PHYSICAL_ASSET", "DIGITAL_DATA", "ONGOING_TASKS", "INSURANCE_PAYROLL"
    };

    private static readonly HashSet<string> AllowedAttachmentExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
        ".csv", ".txt", ".zip", ".rar", ".7z", ".jpg", ".jpeg", ".png", ".webp"
    };

    private const long MaxAttachmentBytes = 25 * 1024 * 1024; // 25 MB

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment? _environment;
    private readonly INotificationService _notifications;

    public OffboardingController(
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

    // =========================================================================
    // DTOs
    // =========================================================================

    public class InitiateOffboardingDto
    {
        public int EmployeeId { get; set; }
        public string ResignType { get; set; } = "VOLUNTARY"; // VOLUNTARY, TERMINATED, CONTRACT_EXPIRED
        public DateTime ExpectedLastWorkingDate { get; set; }
        public int? HandoverToEmployeeId { get; set; }
        public string? Reason { get; set; }
    }

    public class UpdateChecklistDto
    {
        public bool IsConfirmed { get; set; }
        public string? Note { get; set; }
    }

    public class HandoverConfirmDto
    {
        public bool Confirmed { get; set; } = true;
        public string? Note { get; set; }
    }

    public class UpdateHandoverEmployeeDto
    {
        public int? HandoverToEmployeeId { get; set; }
    }

    public class SaveChecklistItemMetaDto
    {
        public string Category { get; set; } = "DIGITAL_DATA";
        public string? CategoryLabel { get; set; }
        public string ItemName { get; set; } = "";
        public string? Description { get; set; }
        public int SortOrder { get; set; } = 1;
        public bool RequireAttachment { get; set; }
        public bool RequireHandoverConfirm { get; set; }
    }

    public class SaveTemplateItemDto
    {
        public int? Id { get; set; }
        public string Category { get; set; } = "PHYSICAL_ASSET";
        public string? CategoryLabel { get; set; }
        public string ItemName { get; set; } = "";
        public string? Description { get; set; }
        public int SortOrder { get; set; } = 1;
        public bool RequireAttachment { get; set; }
        public bool RequireHandoverConfirm { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public class SaveCompanyTemplateDto
    {
        public bool AutoIncludeOngoingTasks { get; set; } = true;
        public bool AutoIncludeAssignedAssets { get; set; } = true;
        public List<SaveTemplateItemDto> Items { get; set; } = new();
    }

    public class CopyTemplateDto
    {
        public int SourceCompanyId { get; set; }
        public int TargetCompanyId { get; set; }
    }

    // =========================================================================
    // 1. CẤU HÌNH MẪU CHECKLIST THEO TỪNG CÔNG TY / HỘI SỞ
    // =========================================================================

    [HttpGet("templates")]
    public async Task<IActionResult> GetCompanyTemplate([FromQuery] int companyId, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        var companyExists = await _db.Companies.AsNoTracking().AnyAsync(c => c.Id == companyId, ct);
        if (!companyExists) return NotFound(new { message = "Không tìm thấy công ty / hội sở." });

        var settings = await _db.OffboardingTemplateSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.CompanyId == companyId, ct);

        var dbItems = await _db.OffboardingChecklistTemplateItems.AsNoTracking()
            .Where(i => i.CompanyId == companyId)
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.Id)
            .ToListAsync(ct);

        bool isCustomized = dbItems.Count > 0 || settings != null;
        var items = dbItems.Count > 0
            ? dbItems
            : BuildDefaultTemplateItems(companyId);

        return Ok(new
        {
            companyId,
            isCustomized,
            settings = new
            {
                autoIncludeOngoingTasks = settings?.AutoIncludeOngoingTasks ?? true,
                autoIncludeAssignedAssets = settings?.AutoIncludeAssignedAssets ?? true,
                updatedAt = settings?.UpdatedAt
            },
            items
        });
    }

    [HttpPut("templates")]
    public async Task<IActionResult> SaveCompanyTemplate(
        [FromQuery] int companyId,
        [FromBody] SaveCompanyTemplateDto dto,
        CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        var companyExists = await _db.Companies.AsNoTracking().AnyAsync(c => c.Id == companyId, ct);
        if (!companyExists) return NotFound(new { message = "Không tìm thấy công ty / hội sở." });

        if (dto.Items == null || dto.Items.Count == 0 || !dto.Items.Any(i => i.IsActive && !string.IsNullOrWhiteSpace(i.ItemName)))
            return BadRequest(new { message = "Mẫu checklist công ty phải có ít nhất 1 mục đang kích hoạt." });

        var now = DateTime.UtcNow;
        var userId = _access.User.UserId();

        var settings = await _db.OffboardingTemplateSettings.FirstOrDefaultAsync(s => s.CompanyId == companyId, ct);
        if (settings == null)
        {
            settings = new OffboardingTemplateSetting
            {
                CompanyId = companyId,
                AutoIncludeOngoingTasks = dto.AutoIncludeOngoingTasks,
                AutoIncludeAssignedAssets = dto.AutoIncludeAssignedAssets,
                UpdatedByUserId = userId,
                UpdatedAt = now
            };
            _db.OffboardingTemplateSettings.Add(settings);
        }
        else
        {
            settings.AutoIncludeOngoingTasks = dto.AutoIncludeOngoingTasks;
            settings.AutoIncludeAssignedAssets = dto.AutoIncludeAssignedAssets;
            settings.UpdatedByUserId = userId;
            settings.UpdatedAt = now;
        }

        var existingItems = await _db.OffboardingChecklistTemplateItems
            .Where(i => i.CompanyId == companyId)
            .ToListAsync(ct);
        if (existingItems.Count > 0)
            _db.OffboardingChecklistTemplateItems.RemoveRange(existingItems);

        int sortCounter = 1;
        foreach (var rawItem in dto.Items)
        {
            var itemName = Text.Clean(rawItem.ItemName, 250);
            if (string.IsNullOrWhiteSpace(itemName))
                return BadRequest(new { message = "Tên mục checklist không được để trống." });

            var (normalizedCat, catLabel) = NormalizeCategory(rawItem.Category, rawItem.CategoryLabel);
            _db.OffboardingChecklistTemplateItems.Add(new OffboardingChecklistTemplateItem
            {
                CompanyId = companyId,
                Category = normalizedCat,
                CategoryLabel = catLabel,
                ItemName = itemName,
                Description = Text.Clean(rawItem.Description, 500),
                SortOrder = rawItem.SortOrder > 0 ? rawItem.SortOrder : sortCounter,
                RequireAttachment = rawItem.RequireAttachment,
                RequireHandoverConfirm = rawItem.RequireHandoverConfirm,
                IsActive = rawItem.IsActive,
                CreatedAt = now,
                UpdatedAt = now
            });
            sortCounter++;
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingTemplate", companyId, "SaveCompanyTemplate", new
        {
            companyId,
            itemCount = dto.Items.Count,
            dto.AutoIncludeOngoingTasks,
            dto.AutoIncludeAssignedAssets
        }, companyId: companyId);

        var savedItems = await _db.OffboardingChecklistTemplateItems.AsNoTracking()
            .Where(i => i.CompanyId == companyId)
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.Id)
            .ToListAsync(ct);

        return Ok(new
        {
            message = "Đã lưu cấu hình mẫu checklist bàn giao cho công ty.",
            companyId,
            isCustomized = true,
            settings = new
            {
                settings.AutoIncludeOngoingTasks,
                settings.AutoIncludeAssignedAssets,
                settings.UpdatedAt
            },
            items = savedItems
        });
    }

    [HttpPost("templates/copy")]
    public async Task<IActionResult> CopyCompanyTemplate([FromBody] CopyTemplateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        if (dto.SourceCompanyId <= 0 || dto.TargetCompanyId <= 0 || dto.SourceCompanyId == dto.TargetCompanyId)
            return BadRequest(new { message = "Vui lòng chọn hai hội sở / công ty khác nhau để sao chép." });

        await _access.EnsureCompanyAsync(dto.SourceCompanyId, ct);
        await _access.EnsureCompanyAsync(dto.TargetCompanyId, ct);

        var sourceExists = await _db.Companies.AsNoTracking().AnyAsync(c => c.Id == dto.SourceCompanyId, ct);
        var targetExists = await _db.Companies.AsNoTracking().AnyAsync(c => c.Id == dto.TargetCompanyId, ct);
        if (!sourceExists || !targetExists)
            return NotFound(new { message = "Không tìm thấy công ty nguồn hoặc đích." });

        var sourceSettings = await _db.OffboardingTemplateSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.CompanyId == dto.SourceCompanyId, ct);
        var sourceItems = await _db.OffboardingChecklistTemplateItems.AsNoTracking()
            .Where(i => i.CompanyId == dto.SourceCompanyId)
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.Id)
            .ToListAsync(ct);

        if (sourceItems.Count == 0)
            sourceItems = BuildDefaultTemplateItems(dto.SourceCompanyId);

        var now = DateTime.UtcNow;
        var userId = _access.User.UserId();

        var targetSettings = await _db.OffboardingTemplateSettings.FirstOrDefaultAsync(s => s.CompanyId == dto.TargetCompanyId, ct);
        if (targetSettings == null)
        {
            targetSettings = new OffboardingTemplateSetting
            {
                CompanyId = dto.TargetCompanyId,
                AutoIncludeOngoingTasks = sourceSettings?.AutoIncludeOngoingTasks ?? true,
                AutoIncludeAssignedAssets = sourceSettings?.AutoIncludeAssignedAssets ?? true,
                UpdatedByUserId = userId,
                UpdatedAt = now
            };
            _db.OffboardingTemplateSettings.Add(targetSettings);
        }
        else
        {
            targetSettings.AutoIncludeOngoingTasks = sourceSettings?.AutoIncludeOngoingTasks ?? true;
            targetSettings.AutoIncludeAssignedAssets = sourceSettings?.AutoIncludeAssignedAssets ?? true;
            targetSettings.UpdatedByUserId = userId;
            targetSettings.UpdatedAt = now;
        }

        var existingTargetItems = await _db.OffboardingChecklistTemplateItems
            .Where(i => i.CompanyId == dto.TargetCompanyId)
            .ToListAsync(ct);
        if (existingTargetItems.Count > 0)
            _db.OffboardingChecklistTemplateItems.RemoveRange(existingTargetItems);

        foreach (var src in sourceItems)
        {
            _db.OffboardingChecklistTemplateItems.Add(new OffboardingChecklistTemplateItem
            {
                CompanyId = dto.TargetCompanyId,
                Category = src.Category,
                CategoryLabel = src.CategoryLabel,
                ItemName = src.ItemName,
                Description = src.Description,
                SortOrder = src.SortOrder,
                RequireAttachment = src.RequireAttachment,
                RequireHandoverConfirm = src.RequireHandoverConfirm,
                IsActive = src.IsActive,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingTemplate", dto.TargetCompanyId, "CopyCompanyTemplate", new
        {
            dto.SourceCompanyId,
            dto.TargetCompanyId,
            copiedCount = sourceItems.Count
        }, companyId: dto.TargetCompanyId);

        return Ok(new { message = $"Đã sao chép {sourceItems.Count} mục checklist sang công ty hiện tại." });
    }

    [HttpPost("templates/reset")]
    public async Task<IActionResult> ResetCompanyTemplate([FromQuery] int companyId, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(companyId, ct);

        var existingItems = await _db.OffboardingChecklistTemplateItems
            .Where(i => i.CompanyId == companyId)
            .ToListAsync(ct);
        if (existingItems.Count > 0)
            _db.OffboardingChecklistTemplateItems.RemoveRange(existingItems);

        var existingSettings = await _db.OffboardingTemplateSettings
            .FirstOrDefaultAsync(s => s.CompanyId == companyId, ct);
        if (existingSettings != null)
            _db.OffboardingTemplateSettings.Remove(existingSettings);

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingTemplate", companyId, "ResetCompanyTemplate", new { companyId }, companyId: companyId);
        return Ok(new { message = "Đã khôi phục mẫu checklist bàn giao về chuẩn mặc định Superbrain." });
    }

    // =========================================================================
    // 2. QUẢN LÝ HỒ SƠ OFFBOARDING (ADMIN/HR & ESS)
    // =========================================================================

    /// <summary>
    /// Danh sách yêu cầu nghỉ việc & quy trình bàn giao theo cơ sở.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId, [FromQuery] string? status, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();

        var q = from r in _db.OffboardingRequests.AsNoTracking()
                join e in _db.Employees.AsNoTracking() on r.EmployeeId equals e.Id
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                join h in _db.Employees.AsNoTracking() on r.HandoverToEmployeeId equals h.Id into handoverGrp
                from handover in handoverGrp.DefaultIfEmpty()
                join d in _db.Users.AsNoTracking() on r.DirectorApprovedBy equals d.Id into dirGrp
                from director in dirGrp.DefaultIfEmpty()
                select new
                {
                    Request = r,
                    Employee = e,
                    Company = comp,
                    HandoverEmployee = handover,
                    DirectorUser = director
                };

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(x => x.Employee.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(x => allowed.Contains(x.Employee.CompanyId));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            q = q.Where(x => x.Request.Status == status.Trim().ToUpperInvariant());
        }

        var items = await q.OrderByDescending(x => x.Request.CreatedAt).ToListAsync(ct);
        var reqIds = items.Select(x => x.Request.Id).ToList();

        var checklists = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => reqIds.Contains(c.OffboardingId))
            .ToListAsync(ct);

        var attachmentCounts = await _db.OffboardingChecklistAttachments.AsNoTracking()
            .Where(a => reqIds.Contains(a.OffboardingId))
            .GroupBy(a => a.OffboardingId)
            .ToDictionaryAsync(g => g.Key, g => g.Count(), ct);

        var checklistStats = checklists
            .GroupBy(c => c.OffboardingId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Total = g.Count(),
                    Confirmed = g.Count(c => c.IsConfirmed),
                    HandoverConfirmed = g.Count(c => c.HandoverConfirmed)
                }
            );

        var result = items.Select(x =>
        {
            var stats = checklistStats.GetValueOrDefault(x.Request.Id, new { Total = 0, Confirmed = 0, HandoverConfirmed = 0 });
            return new
            {
                x.Request.Id,
                x.Request.EmployeeId,
                EmployeeCode = x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.Request.ResignType,
                x.Request.ExpectedLastWorkingDate,
                x.Request.HandoverToEmployeeId,
                HandoverEmployeeName = x.HandoverEmployee != null ? x.HandoverEmployee.FullName : null,
                x.Request.Reason,
                x.Request.Status,
                x.Request.DirectorApprovedBy,
                DirectorName = x.DirectorUser != null ? x.DirectorUser.FullName : null,
                x.Request.DirectorApprovedAt,
                x.Request.CreatedAt,
                TotalChecklistItems = stats.Total,
                ConfirmedChecklistItems = stats.Confirmed,
                HandoverConfirmedItems = stats.HandoverConfirmed,
                AttachmentCount = attachmentCounts.GetValueOrDefault(x.Request.Id, 0),
                IsReadyForDirector = stats.Total > 0 && stats.Confirmed == stats.Total && x.Request.Status == "READY_FOR_DIRECTOR"
            };
        });

        return Ok(result);
    }

    /// <summary>
    /// Danh sách hồ sơ bàn giao liên quan đến nhân viên đang đăng nhập trên cổng ESS
    /// (với tư cách người sắp nghỉ việc hoặc người được chỉ định tiếp nhận bàn giao).
    /// </summary>
    [HttpGet("my-handovers")]
    public async Task<IActionResult> GetMyHandovers(CancellationToken ct)
    {
        var currentEmp = await _access.GetCurrentEmployeeAsync(ct);
        if (currentEmp == null)
        {
            return Ok(new
            {
                hasAccess = false,
                asLeavingEmployee = Array.Empty<object>(),
                asHandoverRecipient = Array.Empty<object>()
            });
        }

        var rawList = await (
            from r in _db.OffboardingRequests.AsNoTracking()
            join e in _db.Employees.AsNoTracking() on r.EmployeeId equals e.Id
            join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
            join h in _db.Employees.AsNoTracking() on r.HandoverToEmployeeId equals h.Id into handoverGrp
            from handover in handoverGrp.DefaultIfEmpty()
            where r.Status != "CANCELLED" &&
                  (r.EmployeeId == currentEmp.Id || r.HandoverToEmployeeId == currentEmp.Id)
            orderby r.CreatedAt descending
            select new
            {
                Request = r,
                LeavingEmployee = e,
                Company = comp,
                HandoverEmployee = handover
            }).ToListAsync(ct);

        if (rawList.Count == 0)
        {
            return Ok(new
            {
                hasAccess = false,
                asLeavingEmployee = Array.Empty<object>(),
                asHandoverRecipient = Array.Empty<object>()
            });
        }

        var reqIds = rawList.Select(x => x.Request.Id).ToList();
        var checklists = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => reqIds.Contains(c.OffboardingId))
            .ToListAsync(ct);
        var attachments = await _db.OffboardingChecklistAttachments.AsNoTracking()
            .Where(a => reqIds.Contains(a.OffboardingId))
            .ToListAsync(ct);

        var statsMap = checklists.GroupBy(c => c.OffboardingId)
            .ToDictionary(g => g.Key, g => new
            {
                Total = g.Count(),
                Confirmed = g.Count(c => c.IsConfirmed),
                HandoverRequired = g.Count(c => c.RequireHandoverConfirm),
                HandoverConfirmed = g.Count(c => c.HandoverConfirmed),
                PendingHandover = g.Count(c => c.RequireHandoverConfirm && !c.HandoverConfirmed)
            });

        var attachCountMap = attachments.GroupBy(a => a.OffboardingId)
            .ToDictionary(g => g.Key, g => g.Count());

        var mapped = rawList.Select(x =>
        {
            var st = statsMap.GetValueOrDefault(x.Request.Id, new
            {
                Total = 0, Confirmed = 0, HandoverRequired = 0, HandoverConfirmed = 0, PendingHandover = 0
            });
            return new
            {
                x.Request.Id,
                x.Request.EmployeeId,
                EmployeeCode = x.LeavingEmployee.EmployeeCode,
                EmployeeName = x.LeavingEmployee.FullName,
                PositionTitle = x.LeavingEmployee.PositionTitle,
                CompanyId = x.Company.Id,
                CompanyName = x.Company.Name,
                x.Request.ResignType,
                x.Request.ExpectedLastWorkingDate,
                x.Request.HandoverToEmployeeId,
                HandoverEmployeeName = x.HandoverEmployee?.FullName,
                x.Request.Reason,
                x.Request.Status,
                x.Request.DirectorApprovedAt,
                x.Request.CreatedAt,
                TotalChecklistItems = st.Total,
                ConfirmedChecklistItems = st.Confirmed,
                HandoverRequiredItems = st.HandoverRequired,
                HandoverConfirmedItems = st.HandoverConfirmed,
                PendingHandoverItems = st.PendingHandover,
                AttachmentCount = attachCountMap.GetValueOrDefault(x.Request.Id, 0),
                IsLeavingSelf = x.Request.EmployeeId == currentEmp.Id,
                IsHandoverRecipient = x.Request.HandoverToEmployeeId == currentEmp.Id
            };
        }).ToList();

        return Ok(new
        {
            hasAccess = true,
            currentEmployeeId = currentEmp.Id,
            asLeavingEmployee = mapped.Where(x => x.IsLeavingSelf).ToList(),
            asHandoverRecipient = mapped.Where(x => x.IsHandoverRecipient).ToList()
        });
    }

    /// <summary>
    /// Chi tiết yêu cầu nghỉ việc và danh mục bàn giao (kèm file đính kèm, liên kết Task/Asset và xác nhận 2 chiều).
    /// Cho phép Admin/HR/Director trong công ty, Nhân viên nghỉ việc, và Người nhận bàn giao truy cập.
    /// </summary>
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var req = await _db.OffboardingRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        var viewerRole = await ResolveViewerRoleAsync(req, emp, ct);

        var handoverEmp = req.HandoverToEmployeeId.HasValue
            ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.HandoverToEmployeeId.Value, ct)
            : null;

        var directorUser = req.DirectorApprovedBy.HasValue
            ? await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == req.DirectorApprovedBy.Value, ct)
            : null;

        var checklists = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => c.OffboardingId == id)
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.Category)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var attachments = await _db.OffboardingChecklistAttachments.AsNoTracking()
            .Where(a => a.OffboardingId == id)
            .OrderByDescending(a => a.UploadedAt)
            .ToListAsync(ct);

        var userIds = checklists.Where(c => c.ConfirmedByUserId.HasValue).Select(c => c.ConfirmedByUserId!.Value)
            .Concat(checklists.Where(c => c.HandoverConfirmedByUserId.HasValue).Select(c => c.HandoverConfirmedByUserId!.Value))
            .Concat(attachments.Select(a => a.UploadedByUserId))
            .Distinct()
            .ToList();

        var userNames = await _db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var linkedTaskIds = checklists.Where(c => c.LinkedTaskId.HasValue).Select(c => c.LinkedTaskId!.Value).Distinct().ToList();
        var linkedTasks = linkedTaskIds.Count > 0
            ? await _db.Tasks.AsNoTracking().Where(t => linkedTaskIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, ct)
            : new Dictionary<int, TaskItem>();

        var linkedAssetIds = checklists.Where(c => c.LinkedAssetId.HasValue).Select(c => c.LinkedAssetId!.Value).Distinct().ToList();
        var linkedAssets = linkedAssetIds.Count > 0
            ? await _db.Assets.AsNoTracking().Where(a => linkedAssetIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, ct)
            : new Dictionary<int, Asset>();

        var attachmentsByChecklist = attachments
            .GroupBy(a => a.ChecklistItemId)
            .ToDictionary(g => g.Key, g => g.Select(a => new
            {
                a.Id,
                a.ChecklistItemId,
                a.AttachmentType,
                a.FileName,
                a.AttachmentUrl,
                a.FileSizeBytes,
                a.MimeType,
                a.UploadedByUserId,
                UploadedByName = userNames.TryGetValue(a.UploadedByUserId, out var un) ? un : null,
                a.UploadedAt
            }).ToList());

        var checklistItems = checklists.Select(c =>
        {
            linkedTasks.TryGetValue(c.LinkedTaskId ?? 0, out var task);
            linkedAssets.TryGetValue(c.LinkedAssetId ?? 0, out var asset);
            var itemAttachments = attachmentsByChecklist.TryGetValue(c.Id, out var attList) ? attList : [];
            bool taskHasAttachment = task != null && (
                (task.AttachmentType == "FILE" && !string.IsNullOrWhiteSpace(task.AttachmentStoredFileName)) ||
                (task.AttachmentType == "LINK" && !string.IsNullOrWhiteSpace(task.AttachmentUrl)));

            return new
            {
                c.Id,
                c.OffboardingId,
                c.Category,
                c.CategoryLabel,
                c.ItemName,
                c.Description,
                c.SortOrder,
                c.RequireAttachment,
                c.RequireHandoverConfirm,
                c.HandoverConfirmed,
                c.HandoverConfirmedByUserId,
                HandoverConfirmedByName = c.HandoverConfirmedByUserId.HasValue && userNames.TryGetValue(c.HandoverConfirmedByUserId.Value, out var hcn) ? hcn : null,
                c.HandoverConfirmedAt,
                c.HandoverNote,
                c.LinkedTaskId,
                LinkedTask = task == null ? null : new
                {
                    task.Id,
                    task.Title,
                    task.Status,
                    task.ProgressPercent,
                    task.DueDate,
                    task.AttachmentType,
                    task.AttachmentName,
                    task.AttachmentUrl,
                    HasAttachment = taskHasAttachment
                },
                c.LinkedAssetId,
                LinkedAsset = asset == null ? null : new
                {
                    asset.Id,
                    asset.AssetCode,
                    asset.AssetName,
                    asset.Category,
                    asset.Status
                },
                c.IsConfirmed,
                c.ConfirmedByUserId,
                ConfirmedByName = c.ConfirmedByUserId.HasValue && userNames.TryGetValue(c.ConfirmedByUserId.Value, out var cn) ? cn : null,
                c.ConfirmedAt,
                c.Note,
                Attachments = itemAttachments,
                HasRequiredEvidence = !c.RequireAttachment || itemAttachments.Count > 0 || taskHasAttachment
            };
        }).ToList();

        return Ok(new
        {
            viewerRole,
            request = req,
            employee = emp != null ? new { emp.Id, emp.EmployeeCode, emp.FullName, emp.CompanyId, emp.PositionTitle, emp.EmploymentStatus } : null,
            handoverEmployee = handoverEmp != null ? new { handoverEmp.Id, handoverEmp.EmployeeCode, handoverEmp.FullName, handoverEmp.PositionTitle } : null,
            director = directorUser != null ? new { directorUser.Id, directorUser.FullName } : null,
            checklists = checklistItems,
            totalItems = checklists.Count,
            confirmedItems = checklists.Count(c => c.IsConfirmed),
            handoverConfirmedItems = checklists.Count(c => c.HandoverConfirmed),
            missingRequiredFilesCount = checklistItems.Count(c => c.RequireAttachment && !c.HasRequiredEvidence),
            isReadyForDirector = req.Status == "READY_FOR_DIRECTOR" || (checklists.Count > 0 && checklists.All(c => c.IsConfirmed))
        });
    }

    /// <summary>
    /// Khởi tạo quy trình nghỉ việc: sử dụng Mẫu Checklist của công ty nhân viên (fallback chuẩn 4 lớp nếu chưa tùy chỉnh),
    /// tự động quét Tasks chưa hoàn thành & Tài sản đang giữ, đồng thời thông báo cho Người nhận bàn giao.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Initiate([FromBody] InitiateOffboardingDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var hasActiveReq = await _db.OffboardingRequests.AnyAsync(
            r => r.EmployeeId == dto.EmployeeId && (r.Status == "IN_PROGRESS" || r.Status == "READY_FOR_DIRECTOR"), ct);
        if (hasActiveReq)
        {
            return BadRequest(new { message = $"Nhân viên '{emp.FullName}' ({emp.EmployeeCode}) hiện đã có yêu cầu nghỉ việc đang được xử lý." });
        }

        var handoverId = dto.HandoverToEmployeeId ?? emp.BackupEmployeeId;
        if (handoverId == emp.Id) handoverId = null;

        var req = new OffboardingRequest
        {
            EmployeeId = dto.EmployeeId,
            ResignType = (dto.ResignType ?? "VOLUNTARY").Trim().ToUpperInvariant(),
            ExpectedLastWorkingDate = dto.ExpectedLastWorkingDate.Date,
            HandoverToEmployeeId = handoverId,
            Reason = Text.Clean(dto.Reason, 500),
            Status = "IN_PROGRESS",
            CreatedAt = DateTime.UtcNow
        };

        _db.OffboardingRequests.Add(req);
        await _db.SaveChangesAsync(ct);

        var settings = await _db.OffboardingTemplateSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.CompanyId == emp.CompanyId, ct);
        bool autoIncludeTasks = settings?.AutoIncludeOngoingTasks ?? true;
        bool autoIncludeAssets = settings?.AutoIncludeAssignedAssets ?? true;

        var companyTemplateItems = await _db.OffboardingChecklistTemplateItems.AsNoTracking()
            .Where(t => t.CompanyId == emp.CompanyId && t.IsActive)
            .OrderBy(t => t.SortOrder)
            .ThenBy(t => t.Id)
            .ToListAsync(ct);

        bool usingDefaultTemplate = companyTemplateItems.Count == 0;
        var sourceTemplateItems = usingDefaultTemplate
            ? BuildDefaultTemplateItems(emp.CompanyId)
            : companyTemplateItems;

        var generatedChecklists = new List<OffboardingChecklist>();
        int sortOrder = 1;

        foreach (var tpl in sourceTemplateItems)
        {
            generatedChecklists.Add(new OffboardingChecklist
            {
                OffboardingId = req.Id,
                Category = tpl.Category,
                CategoryLabel = tpl.CategoryLabel,
                ItemName = tpl.ItemName,
                Description = tpl.Description,
                SortOrder = tpl.SortOrder > 0 ? tpl.SortOrder : sortOrder,
                RequireAttachment = tpl.RequireAttachment,
                RequireHandoverConfirm = tpl.RequireHandoverConfirm
            });
            sortOrder++;
        }

        // Quét tự động các đầu việc chưa hoàn thành trong Tasks
        if (autoIncludeTasks)
        {
            var ongoingTasks = await _db.Tasks
                .Where(t => t.AssigneeId == emp.Id && t.Status != "DONE" && !t.IsTemplate)
                .OrderBy(t => t.DueDate)
                .Take(20)
                .ToListAsync(ct);

            if (ongoingTasks.Count == 0 && usingDefaultTemplate)
            {
                generatedChecklists.Add(new OffboardingChecklist
                {
                    OffboardingId = req.Id,
                    Category = "ONGOING_TASKS",
                    ItemName = "Bàn giao tiến độ các lớp học đang phụ trách cho người thay thế",
                    SortOrder = sortOrder++,
                    RequireHandoverConfirm = true
                });
                generatedChecklists.Add(new OffboardingChecklist
                {
                    OffboardingId = req.Id,
                    Category = "ONGOING_TASKS",
                    ItemName = "Bàn giao toàn bộ đầu việc và dự án còn dang dở",
                    SortOrder = sortOrder++,
                    RequireHandoverConfirm = true
                });
            }
            else if (ongoingTasks.Count > 0)
            {
                foreach (var task in ongoingTasks)
                {
                    // Tự động gán BackupAssigneeId cho người nhận bàn giao để họ đọc & tải được file Task
                    if (handoverId.HasValue && (!task.BackupAssigneeId.HasValue || task.BackupAssigneeId == emp.BackupEmployeeId))
                    {
                        task.BackupAssigneeId = handoverId.Value;
                    }

                    generatedChecklists.Add(new OffboardingChecklist
                    {
                        OffboardingId = req.Id,
                        Category = "ONGOING_TASKS",
                        ItemName = $"Bàn giao việc: {task.Title} (Hạn: {task.DueDate:dd/MM/yyyy}, {task.ProgressPercent}%)",
                        Description = task.Description,
                        SortOrder = sortOrder++,
                        RequireAttachment = task.RequireAttachment,
                        RequireHandoverConfirm = true,
                        LinkedTaskId = task.Id
                    });
                }
            }
        }

        // Quét tự động tài sản đang được cấp phát cho nhân viên
        if (autoIncludeAssets)
        {
            var assignedAssets = await _db.Assets.AsNoTracking()
                .Where(a => a.CurrentEmployeeId == emp.Id && a.Status == "ASSIGNED")
                .OrderBy(a => a.AssetCode)
                .ToListAsync(ct);

            foreach (var asset in assignedAssets)
            {
                generatedChecklists.Add(new OffboardingChecklist
                {
                    OffboardingId = req.Id,
                    Category = "PHYSICAL_ASSET",
                    ItemName = $"Thu hồi tài sản: [{asset.AssetCode}] {asset.AssetName}",
                    Description = asset.IdentifierInfo,
                    SortOrder = sortOrder++,
                    LinkedAssetId = asset.Id
                });
            }
        }

        _db.OffboardingChecklists.AddRange(generatedChecklists);
        await _db.SaveChangesAsync(ct);

        // Gửi thông báo cho Người nhận bàn giao & Nhân viên nghỉ việc
        if (handoverId.HasValue)
        {
            var handoverEmp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == handoverId.Value, ct);
            if (handoverEmp != null)
            {
                await NotifyEmployeeAsync(
                    handoverEmp,
                    "📋 Bạn được chỉ định tiếp nhận bàn giao công việc",
                    $"Nhân sự {emp.FullName} ({emp.EmployeeCode}) dự kiến nghỉ ngày {req.ExpectedLastWorkingDate:dd/MM/yyyy}. Hãy truy cập mục Bàn Giao & Tiếp Nhận để xem file và xác nhận tài liệu.",
                    "OFFBOARDING",
                    req.Id,
                    ct);
            }
        }

        await NotifyEmployeeAsync(
            emp,
            "📋 Hồ sơ bàn giao nghỉ việc đã được khởi tạo",
            $"Hồ sơ bàn giao gồm {generatedChecklists.Count} hạng mục đã được mở. Vui lòng đính kèm file/tài liệu bàn giao tại cổng ESS.",
            "OFFBOARDING",
            req.Id,
            ct);

        await _notifications.NotifyManagersAsync(
            emp.CompanyId,
            null,
            "📋 Khởi tạo hồ sơ bàn giao nghỉ việc",
            $"Hồ sơ bàn giao của {emp.FullName} ({emp.EmployeeCode}) dự kiến nghỉ {req.ExpectedLastWorkingDate:dd/MM/yyyy} đã được mở ({generatedChecklists.Count} hạng mục).",
            "OFFBOARDING",
            req.Id,
            excludeUserId: _access.User.UserId(),
            saveChanges: true,
            ct: ct);

        _audit.Log("OffboardingRequest", req.Id, "InitiateOffboarding", new
        {
            emp.EmployeeCode,
            req.ResignType,
            req.ExpectedLastWorkingDate,
            req.HandoverToEmployeeId,
            checklistCount = generatedChecklists.Count
        }, companyId: emp.CompanyId);

        return Ok(new { message = "Khởi tạo quy trình bàn giao nghỉ việc thành công.", requestId = req.Id });
    }

    [HttpPut("{id:int}/handover-employee")]
    public async Task<IActionResult> UpdateHandoverEmployee(
        int id,
        [FromBody] UpdateHandoverEmployeeDto dto,
        CancellationToken ct)
    {
        _access.EnsureHR();
        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể thay đổi người nhận bàn giao khi hồ sơ đã hoàn tất hoặc bị hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        if (dto.HandoverToEmployeeId == req.EmployeeId)
            return BadRequest(new { message = "Người nhận bàn giao không thể trùng với nhân sự nghỉ việc." });

        Employee? handoverEmp = null;
        if (dto.HandoverToEmployeeId.HasValue && dto.HandoverToEmployeeId.Value > 0)
        {
            handoverEmp = await _db.Employees.AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == dto.HandoverToEmployeeId.Value, ct);
            if (handoverEmp == null)
                return NotFound(new { message = "Không tìm thấy nhân sự tiếp nhận bàn giao." });
            req.HandoverToEmployeeId = handoverEmp.Id;
        }
        else
        {
            req.HandoverToEmployeeId = null;
        }

        // Đồng bộ BackupAssigneeId cho các task đang gắn với checklist bàn giao
        var linkedTaskIds = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => c.OffboardingId == req.Id && c.LinkedTaskId.HasValue)
            .Select(c => c.LinkedTaskId!.Value)
            .ToListAsync(ct);
        if (linkedTaskIds.Count > 0 && req.HandoverToEmployeeId.HasValue)
        {
            var tasks = await _db.Tasks.Where(t => linkedTaskIds.Contains(t.Id) && t.Status != "DONE").ToListAsync(ct);
            foreach (var t in tasks)
            {
                t.BackupAssigneeId = req.HandoverToEmployeeId.Value;
            }
        }

        await _db.SaveChangesAsync(ct);

        if (handoverEmp != null && emp != null)
        {
            await NotifyEmployeeAsync(
                handoverEmp,
                "📋 Bạn được phân công tiếp nhận bàn giao",
                $"Bạn vừa được chỉ định làm người nhận bàn giao cho nhân sự {emp.FullName} ({emp.EmployeeCode}). Hãy kiểm tra tài liệu tại mục Bàn Giao & Tiếp Nhận.",
                "OFFBOARDING",
                req.Id,
                ct);
        }

        _audit.Log("OffboardingRequest", req.Id, "UpdateHandoverEmployee", new { req.HandoverToEmployeeId }, companyId: emp?.CompanyId);
        return Ok(new { message = "Đã cập nhật người tiếp nhận bàn giao.", handoverToEmployeeId = req.HandoverToEmployeeId });
    }

    // =========================================================================
    // 3. TÙY CHỈNH MỤC CHECKLIST TRỰC TIẾP TRÊN TỪNG HỒ SƠ & XÁC NHẬN 2 CHIỀU
    // =========================================================================

    [HttpPost("{id:int}/checklists")]
    public async Task<IActionResult> AddChecklistItem(
        int id,
        [FromBody] SaveChecklistItemMetaDto dto,
        CancellationToken ct)
    {
        _access.EnsureHR();
        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể chỉnh sửa checklist của hồ sơ đã chốt hoặc đã hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var itemName = Text.Clean(dto.ItemName, 250);
        if (string.IsNullOrWhiteSpace(itemName))
            return BadRequest(new { message = "Vui lòng nhập nội dung mục bàn giao." });

        var maxSort = await _db.OffboardingChecklists
            .Where(c => c.OffboardingId == id)
            .Select(c => (int?)c.SortOrder)
            .MaxAsync(ct) ?? 0;

        var (normalizedCat, catLabel) = NormalizeCategory(dto.Category, dto.CategoryLabel);
        var item = new OffboardingChecklist
        {
            OffboardingId = id,
            Category = normalizedCat,
            CategoryLabel = catLabel,
            ItemName = itemName,
            Description = Text.Clean(dto.Description, 500),
            SortOrder = dto.SortOrder > 0 ? dto.SortOrder : maxSort + 1,
            RequireAttachment = dto.RequireAttachment,
            RequireHandoverConfirm = dto.RequireHandoverConfirm
        };

        _db.OffboardingChecklists.Add(item);
        if (req.Status == "READY_FOR_DIRECTOR")
        {
            req.Status = "IN_PROGRESS";
        }
        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingChecklist", item.Id, "AddChecklistItem", new { id, item.ItemName, item.Category }, companyId: emp?.CompanyId);
        return Ok(new { message = "Đã thêm mục bàn giao vào hồ sơ.", item, reqStatus = req.Status });
    }

    [HttpPut("checklists/{checklistId:int}/meta")]
    public async Task<IActionResult> UpdateChecklistItemMeta(
        int checklistId,
        [FromBody] SaveChecklistItemMetaDto dto,
        CancellationToken ct)
    {
        _access.EnsureHR();
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể sửa checklist của hồ sơ đã hoàn tất hoặc đã hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var itemName = Text.Clean(dto.ItemName, 250);
        if (string.IsNullOrWhiteSpace(itemName))
            return BadRequest(new { message = "Vui lòng nhập nội dung mục bàn giao." });

        var (normalizedCat, catLabel) = NormalizeCategory(dto.Category, dto.CategoryLabel);
        item.Category = normalizedCat;
        item.CategoryLabel = catLabel;
        item.ItemName = itemName;
        item.Description = Text.Clean(dto.Description, 500);
        if (dto.SortOrder > 0) item.SortOrder = dto.SortOrder;
        item.RequireAttachment = dto.RequireAttachment;
        item.RequireHandoverConfirm = dto.RequireHandoverConfirm;

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingChecklist", item.Id, "UpdateChecklistItemMeta", new { item.ItemName, item.RequireAttachment }, companyId: emp?.CompanyId);
        return Ok(new { message = "Đã cập nhật mục bàn giao.", item });
    }

    [HttpDelete("checklists/{checklistId:int}")]
    public async Task<IActionResult> DeleteChecklistItem(int checklistId, CancellationToken ct)
    {
        _access.EnsureHR();
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể xóa mục checklist khi hồ sơ đã hoàn tất hoặc đã hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var attachments = await _db.OffboardingChecklistAttachments
            .Where(a => a.ChecklistItemId == checklistId)
            .ToListAsync(ct);

        foreach (var att in attachments)
        {
            if (!string.IsNullOrWhiteSpace(att.StoredFileName))
                DeleteStoredAttachmentFile(att.StoredFileName);
        }

        _db.OffboardingChecklists.Remove(item);
        await _db.SaveChangesAsync(ct);

        await RecalculateRequestStatusAsync(req, ct);
        _audit.Log("OffboardingChecklist", checklistId, "DeleteChecklistItem", new { item.ItemName }, companyId: emp?.CompanyId);
        return Ok(new { message = "Đã xóa mục bàn giao.", reqStatus = req.Status });
    }

    /// <summary>
    /// Xác nhận từng mục bàn giao bởi HR/Admin. Khi đủ 100%, tự động đẩy sang READY_FOR_DIRECTOR.
    /// </summary>
    [HttpPut("checklists/{checklistId:int}")]
    public async Task<IActionResult> UpdateChecklist(int checklistId, [FromBody] UpdateChecklistDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc tương ứng." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Hồ sơ đã chốt duyệt hoặc bị hủy, không thể thay đổi trạng thái." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        if (dto.IsConfirmed && item.RequireAttachment)
        {
            bool hasDirectAttach = await _db.OffboardingChecklistAttachments
                .AnyAsync(a => a.ChecklistItemId == checklistId, ct);
            bool hasLinkedTaskAttach = item.LinkedTaskId.HasValue && await _db.Tasks.AnyAsync(t =>
                t.Id == item.LinkedTaskId.Value &&
                ((t.AttachmentType == "FILE" && !string.IsNullOrWhiteSpace(t.AttachmentStoredFileName)) ||
                 (t.AttachmentType == "LINK" && !string.IsNullOrWhiteSpace(t.AttachmentUrl))), ct);

            if (!hasDirectAttach && !hasLinkedTaskAttach)
            {
                return BadRequest(new
                {
                    message = $"Mục '{item.ItemName}' bắt buộc phải đính kèm file hoặc link tài liệu bàn giao trước khi xác nhận hoàn tất."
                });
            }
        }

        item.IsConfirmed = dto.IsConfirmed;
        item.ConfirmedByUserId = dto.IsConfirmed ? _access.User.UserId() : null;
        item.ConfirmedAt = dto.IsConfirmed ? DateTime.UtcNow : null;
        item.Note = Text.Clean(dto.Note, 500);

        await _db.SaveChangesAsync(ct);
        await RecalculateRequestStatusAsync(req, ct);

        return Ok(new { message = "Cập nhật mục bàn giao thành công.", item, reqStatus = req.Status });
    }

    /// <summary>
    /// Người nhận bàn giao (Handover Employee) xác nhận đã tiếp nhận đầy đủ file/dữ liệu/công việc của mục checklist.
    /// </summary>
    [HttpPut("checklists/{checklistId:int}/handover-confirm")]
    public async Task<IActionResult> HandoverConfirmChecklist(
        int checklistId,
        [FromBody] HandoverConfirmDto dto,
        CancellationToken ct)
    {
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "CANCELLED")
            return BadRequest(new { message = "Hồ sơ nghỉ việc đã bị hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        var viewerRole = await ResolveViewerRoleAsync(req, emp, ct);

        if (viewerRole != "HANDOVER_EMPLOYEE" && viewerRole != "HR" && viewerRole != "DIRECTOR")
            throw AppException.Forbidden("Chỉ người tiếp nhận bàn giao hoặc HR mới có quyền xác nhận tiếp nhận.");

        if (dto.Confirmed && item.RequireAttachment)
        {
            bool hasDirectAttach = await _db.OffboardingChecklistAttachments
                .AnyAsync(a => a.ChecklistItemId == checklistId, ct);
            bool hasLinkedTaskAttach = item.LinkedTaskId.HasValue && await _db.Tasks.AnyAsync(t =>
                t.Id == item.LinkedTaskId.Value &&
                ((t.AttachmentType == "FILE" && !string.IsNullOrWhiteSpace(t.AttachmentStoredFileName)) ||
                 (t.AttachmentType == "LINK" && !string.IsNullOrWhiteSpace(t.AttachmentUrl))), ct);

            if (!hasDirectAttach && !hasLinkedTaskAttach)
            {
                return BadRequest(new
                {
                    message = $"Mục '{item.ItemName}' chưa có file hoặc link tài liệu đính kèm để xác nhận tiếp nhận."
                });
            }
        }

        item.HandoverConfirmed = dto.Confirmed;
        item.HandoverConfirmedByUserId = dto.Confirmed ? _access.User.UserId() : null;
        item.HandoverConfirmedAt = dto.Confirmed ? DateTime.UtcNow : null;
        item.HandoverNote = Text.Clean(dto.Note, 500);

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingChecklist", item.Id, "HandoverConfirm", new
        {
            reqId = req.Id,
            dto.Confirmed,
            viewerRole
        }, companyId: emp?.CompanyId);

        return Ok(new { message = dto.Confirmed ? "Đã xác nhận tiếp nhận bàn giao." : "Đã bỏ xác nhận tiếp nhận.", item });
    }

    // =========================================================================
    // 4. UPLOAD / TẢI FILE & LINK TÀI LIỆU BÀN GIAO
    // =========================================================================

    [HttpPost("checklists/{checklistId:int}/attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxAttachmentBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxAttachmentBytes)]
    public async Task<IActionResult> AddChecklistAttachment(
        int checklistId,
        [FromForm] IFormFile? file,
        [FromForm] string? link,
        [FromForm] string? linkTitle,
        CancellationToken ct)
    {
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể tải thêm tài liệu sau khi hồ sơ đã hoàn tất hoặc bị hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        var viewerRole = await ResolveViewerRoleAsync(req, emp, ct);
        if (viewerRole != "LEAVING_EMPLOYEE" && viewerRole != "HR" && viewerRole != "DIRECTOR")
            throw AppException.Forbidden("Chỉ nhân sự nghỉ việc hoặc HR/Admin mới được tải lên file bàn giao.");

        bool hasFile = file != null;
        bool hasLink = !string.IsNullOrWhiteSpace(link);
        if (hasFile == hasLink)
            return BadRequest(new { message = "Vui lòng chọn một file tải lên hoặc nhập một liên kết tài liệu (HTTPS)." });

        Uri? linkUri = null;
        if (hasLink)
        {
            if (!Uri.TryCreate(link!.Trim(), UriKind.Absolute, out linkUri) || linkUri.Scheme != Uri.UriSchemeHttps)
                return BadRequest(new { message = "Liên kết tài liệu phải là đường dẫn HTTPS hợp lệ." });
        }

        string? storedFileName = null;
        string? filePath = null;
        if (file != null)
        {
            if (file.Length == 0)
                return BadRequest(new { message = "File tải lên không hợp lệ (rỗng)." });
            if (file.Length > MaxAttachmentBytes)
                return BadRequest(new { message = "Dung lượng file bàn giao không được vượt quá 25 MB." });

            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!AllowedAttachmentExtensions.Contains(extension))
                return BadRequest(new { message = $"Định dạng file '{extension}' chưa được hỗ trợ." });

            var dir = GetAttachmentDirectory();
            Directory.CreateDirectory(dir);
            storedFileName = $"offb-{checklistId}-{Guid.NewGuid():N}{extension}";
            filePath = Path.Combine(dir, storedFileName);
        }

        var attachment = new OffboardingChecklistAttachment
        {
            ChecklistItemId = checklistId,
            OffboardingId = req.Id,
            AttachmentType = file != null ? "FILE" : "LINK",
            FileName = file != null
                ? Path.GetFileName(file.FileName)
                : (Text.Clean(linkTitle, 200) ?? $"{linkUri!.Host} - Tài liệu bàn giao"),
            AttachmentUrl = linkUri?.ToString(),
            StoredFileName = storedFileName,
            FileSizeBytes = file?.Length,
            MimeType = file?.ContentType,
            UploadedByUserId = _access.User.UserId(),
            UploadedAt = DateTime.UtcNow
        };

        try
        {
            if (file != null && filePath != null)
            {
                await using var stream = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                await file.CopyToAsync(stream, ct);
            }

            _db.OffboardingChecklistAttachments.Add(attachment);
            await _db.SaveChangesAsync(ct);
        }
        catch
        {
            if (filePath != null && System.IO.File.Exists(filePath))
                System.IO.File.Delete(filePath);
            throw;
        }

        // Thông báo cho người nhận bàn giao khi có file mới (tránh spam nếu người nhận chính là người vừa tải)
        if (req.HandoverToEmployeeId.HasValue && emp != null)
        {
            var handoverEmp = await _db.Employees.AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == req.HandoverToEmployeeId.Value, ct);
            if (handoverEmp != null)
            {
                await NotifyEmployeeAsync(
                    handoverEmp,
                    "📁 Có tài liệu bàn giao mới cần tiếp nhận",
                    $"{emp.FullName} đã đính kèm '{attachment.FileName}' vào mục '{item.ItemName}'.",
                    "OFFBOARDING",
                    req.Id,
                    ct);
            }
        }

        _audit.Log("OffboardingAttachment", attachment.Id, "UploadAttachment", new
        {
            checklistId,
            attachment.AttachmentType,
            attachment.FileName
        }, companyId: emp?.CompanyId);

        return Ok(new { message = "Đã đính kèm tài liệu bàn giao.", attachment });
    }

    [HttpGet("attachments/{attachmentId:int}/download")]
    public async Task<IActionResult> DownloadChecklistAttachment(int attachmentId, CancellationToken ct)
    {
        var att = await _db.OffboardingChecklistAttachments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId, ct);
        if (att == null) return NotFound(new { message = "Không tìm thấy tệp đính kèm." });

        var req = await _db.OffboardingRequests.AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == att.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        await ResolveViewerRoleAsync(req, emp, ct);

        if (att.AttachmentType != "FILE" || string.IsNullOrWhiteSpace(att.StoredFileName))
            return BadRequest(new { message = "Mục này là liên kết URL ngoài, không phải tệp tải trực tiếp." });

        if (Path.GetFileName(att.StoredFileName) != att.StoredFileName)
            return NotFound(new { message = "Không tìm thấy tệp đính kèm." });

        var filePath = Path.Combine(GetAttachmentDirectory(), att.StoredFileName);
        if (!System.IO.File.Exists(filePath))
            return NotFound(new { message = "Tệp bàn giao không còn tồn tại trên máy chủ." });

        var contentType = string.IsNullOrWhiteSpace(att.MimeType) ? "application/octet-stream" : att.MimeType;
        return PhysicalFile(filePath, contentType, att.FileName);
    }

    [HttpGet("checklists/{checklistId:int}/task-attachment/download")]
    public async Task<IActionResult> DownloadLinkedTaskAttachment(int checklistId, CancellationToken ct)
    {
        var item = await _db.OffboardingChecklists.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null || !item.LinkedTaskId.HasValue)
            return NotFound(new { message = "Mục này không liên kết công việc nào." });

        var req = await _db.OffboardingRequests.AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        await ResolveViewerRoleAsync(req, emp, ct);

        var task = await _db.Tasks.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == item.LinkedTaskId.Value, ct);
        if (task == null || task.AttachmentType != "FILE" || string.IsNullOrWhiteSpace(task.AttachmentStoredFileName))
            return NotFound(new { message = "Công việc liên kết không có file đính kèm." });

        if (Path.GetFileName(task.AttachmentStoredFileName) != task.AttachmentStoredFileName)
            return NotFound(new { message = "Không tìm thấy file đính kèm." });

        var taskDir = Path.Combine(_environment?.ContentRootPath ?? Directory.GetCurrentDirectory(), "App_Data", "TaskAttachments");
        var filePath = Path.Combine(taskDir, task.AttachmentStoredFileName);
        if (!System.IO.File.Exists(filePath))
            return NotFound(new { message = "Không tìm thấy file đính kèm trên máy chủ." });

        return PhysicalFile(filePath, "application/octet-stream", task.AttachmentName ?? "task-attachment");
    }

    [HttpDelete("attachments/{attachmentId:int}")]
    public async Task<IActionResult> DeleteChecklistAttachment(int attachmentId, CancellationToken ct)
    {
        var att = await _db.OffboardingChecklistAttachments.FirstOrDefaultAsync(a => a.Id == attachmentId, ct);
        if (att == null) return NotFound(new { message = "Không tìm thấy tệp đính kèm." });

        var req = await _db.OffboardingRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == att.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc." });
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED")
            return BadRequest(new { message = "Không thể xóa tài liệu của hồ sơ đã hoàn tất hoặc bị hủy." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        var viewerRole = await ResolveViewerRoleAsync(req, emp, ct);
        if (viewerRole != "LEAVING_EMPLOYEE" && viewerRole != "HR" && viewerRole != "DIRECTOR")
            throw AppException.Forbidden("Chỉ nhân sự nghỉ việc hoặc HR/Admin mới được xóa tài liệu bàn giao.");

        if (!string.IsNullOrWhiteSpace(att.StoredFileName))
            DeleteStoredAttachmentFile(att.StoredFileName);

        _db.OffboardingChecklistAttachments.Remove(att);
        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingAttachment", attachmentId, "DeleteAttachment", new { att.FileName, att.ChecklistItemId }, companyId: emp?.CompanyId);
        return Ok(new { message = "Đã xóa tài liệu đính kèm." });
    }

    // =========================================================================
    // 5. CHỐT DUYỆT BỞI BAN GIÁM ĐỐC & HỦY YÊU CẦU
    // =========================================================================

    /// <summary>
    /// PHÊ DUYỆT CHỐT DUYỆT BỞI BAN GIÁM ĐỐC (Director Only):
    /// Chốt hoàn tất nghỉ việc, chuyển giao toàn bộ Task đang mở sang Người nhận bàn giao,
    /// đánh dấu RESIGNED, khóa tài khoản Users, ghi nhận CareerHistories và gợi ý Báo giảm BHXH.
    /// </summary>
    [HttpPost("{id:int}/director-approve")]
    public async Task<IActionResult> DirectorApprove(int id, CancellationToken ct)
    {
        _access.EnsureDirector();

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        if (req.Status == "COMPLETED")
        {
            return BadRequest(new { message = "Hồ sơ nghỉ việc này đã được Giám đốc phê duyệt hoàn tất trước đó." });
        }

        var outstandingAssets = await _db.Assets.AsNoTracking()
            .Where(asset => asset.CurrentEmployeeId == emp.Id && asset.Status == "ASSIGNED")
            .Select(asset => new { asset.AssetCode, asset.AssetName, asset.Category })
            .ToListAsync(ct);
        if (outstandingAssets.Count > 0)
            return Conflict(new
            {
                message = $"Chưa thể chốt nghỉ việc vì nhân viên vẫn đang giữ {outstandingAssets.Count} tài sản. Vui lòng thu hồi trước.",
                assets = outstandingAssets
            });

        var currentUserId = _access.User.UserId();
        var now = DateTime.UtcNow;

        // 1. Cập nhật trạng thái yêu cầu offboarding
        req.Status = "COMPLETED";
        req.DirectorApprovedBy = currentUserId;
        req.DirectorApprovedAt = now;

        // 2. Chốt trạng thái nhân viên
        emp.EmploymentStatus = "RESIGNED";
        emp.EndDate = req.ExpectedLastWorkingDate.Date;

        // 3. Khóa tài khoản đăng nhập người dùng
        var linkedUsers = await _db.Users.Where(u => u.EmployeeCode == emp.EmployeeCode).ToListAsync(ct);
        foreach (var u in linkedUsers)
        {
            u.IsActive = false;
            u.IsLocked = true;
        }

        // 4. Tự động chuyển chủ trì các Task chưa hoàn thành sang Người nhận bàn giao
        int transferredTaskCount = 0;
        if (req.HandoverToEmployeeId.HasValue && req.HandoverToEmployeeId.Value != emp.Id)
        {
            var openTasks = await _db.Tasks
                .Where(t => t.AssigneeId == emp.Id && t.Status != "DONE" && !t.IsTemplate)
                .ToListAsync(ct);

            foreach (var t in openTasks)
            {
                t.AssigneeId = req.HandoverToEmployeeId.Value;
                if (t.BackupAssigneeId == req.HandoverToEmployeeId.Value)
                {
                    t.BackupAssigneeId = null;
                }
                transferredTaskCount++;
            }
        }

        // 5. Ghi nhận sự kiện nghỉ việc vào Quá trình công tác CareerHistories
        _db.CareerHistories.Add(new CareerHistory
        {
            EmployeeId = emp.Id,
            EventType = "RESIGNATION",
            EffectiveDate = req.ExpectedLastWorkingDate.Date,
            FromCompanyId = emp.CompanyId,
            FromPositionTitle = emp.PositionTitle,
            Description = $"Ban Giám Đốc phê duyệt hoàn tất thủ tục bàn giao và cho nghỉ việc ({req.ResignType})",
            CreatedByUserId = currentUserId,
            CreatedAt = now
        });

        // 6. Gợi ý Báo giảm BHXH vào InsuranceHistories
        var insurance = await _db.SocialInsurances.FirstOrDefaultAsync(s => s.EmployeeId == emp.Id, ct);
        if (insurance != null && insurance.IsParticipating)
        {
            insurance.IsParticipating = false;
            insurance.BookStatus = "FINALIZED";
            insurance.UpdatedAt = now;

            _db.InsuranceHistories.Add(new InsuranceHistory
            {
                EmployeeId = emp.Id,
                ChangeType = "DECREASE",
                EffectiveMonth = req.ExpectedLastWorkingDate.ToString("yyyy-MM"),
                SalaryAmount = insurance.CurrentInsuredSalary,
                Reason = $"Nghỉ việc ({req.ResignType}) - Giám đốc đã phê duyệt chốt nghỉ việc",
                Status = "SUGGESTED",
                CreatedAt = now
            });
        }

        await _db.SaveChangesAsync(ct);

        if (req.HandoverToEmployeeId.HasValue)
        {
            var handoverEmp = await _db.Employees.AsNoTracking()
                .FirstOrDefaultAsync(e => e.Id == req.HandoverToEmployeeId.Value, ct);
            if (handoverEmp != null)
            {
                await NotifyEmployeeAsync(
                    handoverEmp,
                    "✅ Bàn giao đã chốt duyệt — Quyền truy cập file vẫn được lưu giữ",
                    $"Hồ sơ bàn giao của {emp.FullName} đã hoàn tất ({transferredTaskCount} công việc đã chuyển sang bạn phụ trách). Bạn vẫn có thể xem và tải lại toàn bộ file bàn giao tại mục Bàn Giao & Tiếp Nhận.",
                    "OFFBOARDING",
                    req.Id,
                    ct);
            }
        }

        await _notifications.NotifyManagersAsync(
            emp.CompanyId,
            null,
            "✅ Hồ sơ bàn giao nghỉ việc đã được duyệt hoàn tất",
            $"Ban Giám Đốc đã duyệt hoàn tất hồ sơ bàn giao của {emp.FullName} ({emp.EmployeeCode}), chuyển giao {transferredTaskCount} công việc.",
            "OFFBOARDING",
            req.Id,
            excludeUserId: currentUserId,
            saveChanges: true,
            ct: ct);

        _audit.Log("OffboardingRequest", id, "DirectorApprove", new
        {
            emp.EmployeeCode,
            emp.FullName,
            req.ExpectedLastWorkingDate,
            transferredTaskCount,
            directorUserId = currentUserId
        }, companyId: emp.CompanyId);

        return Ok(new
        {
            message = $"Ban Giám Đốc đã phê duyệt hoàn tất nghỉ việc cho nhân sự '{emp.FullName}'. Tài khoản đăng nhập đã bị khóa, {transferredTaskCount} công việc đang mở đã được chuyển giao và hồ sơ BHXH đã được chuyển sang danh sách Báo giảm.",
            requestId = req.Id,
            employeeId = emp.Id,
            transferredTaskCount
        });
    }

    [HttpPost("{id:int}/cancel")]
    public async Task<IActionResult> Cancel(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        if (req.Status == "COMPLETED")
        {
            return BadRequest(new { message = "Không thể hủy yêu cầu đã được Giám đốc phê duyệt hoàn tất." });
        }

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        req.Status = "CANCELLED";
        await _db.SaveChangesAsync(ct);

        if (emp != null)
        {
            await NotifyEmployeeAsync(
                emp,
                "Hồ sơ bàn giao nghỉ việc đã được hủy",
                $"Yêu cầu nghỉ việc & bàn giao của {emp.FullName} ({emp.EmployeeCode}) đã được HCNS hủy.",
                "OFFBOARDING",
                req.Id,
                ct);
            await _notifications.NotifyManagersAsync(
                emp.CompanyId,
                null,
                "Hồ sơ bàn giao nghỉ việc đã hủy",
                $"Hồ sơ bàn giao của {emp.FullName} ({emp.EmployeeCode}) đã được hủy bởi {_access.Username}.",
                "OFFBOARDING",
                req.Id,
                excludeUserId: _access.User.UserId(),
                saveChanges: true,
                ct: ct);
        }

        return Ok(new { message = "Đã hủy yêu cầu nghỉ việc." });
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private async Task<string> ResolveViewerRoleAsync(OffboardingRequest req, Employee? leavingEmp, CancellationToken ct)
    {
        if (_access.User.IsDirectorOrAdmin())
            return _access.User.IsDirector() ? "DIRECTOR" : "HR";

        if (_access.User.IsStaffOrAbove())
        {
            if (leavingEmp != null)
                await _access.EnsureCompanyAsync(leavingEmp.CompanyId, ct);
            return "HR";
        }

        var currentEmp = await _access.GetCurrentEmployeeAsync(ct);
        if (currentEmp != null)
        {
            if (currentEmp.Id == req.EmployeeId) return "LEAVING_EMPLOYEE";
            if (req.HandoverToEmployeeId.HasValue && currentEmp.Id == req.HandoverToEmployeeId.Value) return "HANDOVER_EMPLOYEE";
        }

        throw AppException.Forbidden("Bạn không có quyền truy cập hồ sơ bàn giao này.");
    }

    private async Task RecalculateRequestStatusAsync(OffboardingRequest req, CancellationToken ct)
    {
        if (req.Status == "COMPLETED" || req.Status == "CANCELLED") return;

        var allItems = await _db.OffboardingChecklists.Where(c => c.OffboardingId == req.Id).ToListAsync(ct);
        bool allConfirmed = allItems.Count > 0 && allItems.All(c => c.IsConfirmed);

        if (allConfirmed && req.Status == "IN_PROGRESS")
        {
            req.Status = "READY_FOR_DIRECTOR";
            await _db.SaveChangesAsync(ct);
        }
        else if (!allConfirmed && req.Status == "READY_FOR_DIRECTOR")
        {
            req.Status = "IN_PROGRESS";
            await _db.SaveChangesAsync(ct);
        }
    }

    private static (string Category, string? CategoryLabel) NormalizeCategory(string? rawCategory, string? rawLabel)
    {
        var cat = string.IsNullOrWhiteSpace(rawCategory) ? "DIGITAL_DATA" : rawCategory.Trim().ToUpperInvariant();
        if (cat.Length > 50) cat = cat[..50];

        if (StandardCategories.Contains(cat))
            return (cat, null);

        var label = Text.Clean(rawLabel, 120);
        if (string.IsNullOrWhiteSpace(label))
            label = cat.Replace("_", " ");

        if (!cat.StartsWith("CUSTOM_", StringComparison.Ordinal))
            cat = $"CUSTOM_{cat}";
        if (cat.Length > 50) cat = cat[..50];

        return (cat, label);
    }

    private static List<OffboardingChecklistTemplateItem> BuildDefaultTemplateItems(int companyId) =>
    [
        new() { CompanyId = companyId, Category = "PHYSICAL_ASSET", SortOrder = 1, ItemName = "Bàn giao chìa khóa, thẻ từ và quyền ra vào cơ sở", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true },
        new() { CompanyId = companyId, Category = "PHYSICAL_ASSET", SortOrder = 2, ItemName = "Bàn giao laptop / máy vi tính và thiết bị văn phòng", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true },
        new() { CompanyId = companyId, Category = "PHYSICAL_ASSET", SortOrder = 3, ItemName = "Bàn giao đồng phục Superbrain và giáo cụ giảng dạy", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true },

        new() { CompanyId = companyId, Category = "DIGITAL_DATA", SortOrder = 4, ItemName = "Bàn giao quyền quản trị email công việc & tài khoản hệ thống", RequireAttachment = false, RequireHandoverConfirm = true, IsActive = true },
        new() { CompanyId = companyId, Category = "DIGITAL_DATA", SortOrder = 5, ItemName = "Bàn giao danh sách phụ huynh, học viên & nhóm Zalo lớp học", RequireAttachment = false, RequireHandoverConfirm = true, IsActive = true },
        new() { CompanyId = companyId, Category = "DIGITAL_DATA", SortOrder = 6, ItemName = "Bàn giao tài liệu nghiệp vụ, SOP, giáo án điện tử", RequireAttachment = false, RequireHandoverConfirm = true, IsActive = true },

        new() { CompanyId = companyId, Category = "INSURANCE_PAYROLL", SortOrder = 7, ItemName = "Chốt bảng chấm công tháng cuối cùng và các khoản phụ cấp", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true },
        new() { CompanyId = companyId, Category = "INSURANCE_PAYROLL", SortOrder = 8, ItemName = "Chốt sổ BHXH và lập hồ sơ báo giảm bảo hiểm", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true },
        new() { CompanyId = companyId, Category = "INSURANCE_PAYROLL", SortOrder = 9, ItemName = "Tất toán công nợ, tiền lương cuối và ký cam kết bảo mật thông tin", RequireAttachment = false, RequireHandoverConfirm = false, IsActive = true }
    ];

    private string GetAttachmentDirectory() =>
        Path.Combine(_environment?.ContentRootPath ?? Directory.GetCurrentDirectory(), "App_Data", "OffboardingAttachments");

    private void DeleteStoredAttachmentFile(string storedFileName)
    {
        if (Path.GetFileName(storedFileName) != storedFileName) return;
        var filePath = Path.Combine(GetAttachmentDirectory(), storedFileName);
        if (System.IO.File.Exists(filePath))
        {
            try { System.IO.File.Delete(filePath); } catch { }
        }
    }

    private Task NotifyEmployeeAsync(
        Employee targetEmp,
        string title,
        string body,
        string linkType,
        int linkId,
        CancellationToken ct)
    {
        return _notifications.NotifyEmployeeAsync(
            targetEmp.CompanyId,
            targetEmp.EmployeeCode,
            null,
            title,
            body,
            linkType,
            linkId,
            saveChanges: true,
            ct: ct);
    }
}
