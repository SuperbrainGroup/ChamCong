using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/forms")]
[Route("api/forms")]
[Authorize]
public class FormsController : ControllerBase
{
    private static readonly HashSet<string> AllowedStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "PRINTED_PENDING", "SIGNED_APPROVED", "REJECTED", "CANCELLED"
    };

    private static readonly HashSet<string> AllowedAttachmentExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".xlsx", ".xls", ".csv", ".doc", ".docx"
    };

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment? _env;
    private readonly INotificationService _notifications;

    public FormsController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        IWebHostEnvironment? env = null,
        INotificationService? notifications = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _env = env;
        _notifications = notifications ?? new NotificationService(db);
    }

    public class AttachmentInputDto
    {
        public string FileName { get; set; } = "";
        public string FileUrl { get; set; } = "";
        public string FileType { get; set; } = "OTHER";
    }

    public class CreateSubmissionDto
    {
        public int TemplateId { get; set; }
        public string Title { get; set; } = "";
        public string FormDataJson { get; set; } = "{}";
        public decimal? TotalAmount { get; set; }
        public List<AttachmentInputDto>? Attachments { get; set; }
    }

    public class UpdateSubmissionStatusDto
    {
        public string Status { get; set; } = "SIGNED_APPROVED"; // PRINTED_PENDING | SIGNED_APPROVED | REJECTED | CANCELLED
        public string? SignedPhotoUrl { get; set; }
        public string? Note { get; set; }
    }

    /// <summary>
    /// Lấy danh sách biểu mẫu nhân viên được phép sử dụng + thông tin hồ sơ tự động điền.
    /// </summary>
    [HttpGet("available-templates")]
    public async Task<IActionResult> GetAvailableTemplates([FromQuery] int? companyId, CancellationToken ct)
    {
        var emp = await ResolveCurrentEmployeeAsync(companyId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên gắn với tài khoản hiện tại." });

        int targetCompanyId = companyId ?? emp.CompanyId;
        if (_access.User.IsHR())
        {
            await _access.EnsureCompanyAsync(targetCompanyId, ct);
        }
        else if (targetCompanyId != emp.CompanyId)
        {
            targetCompanyId = emp.CompanyId;
        }

        if (!await _db.FormTemplates.AsNoTracking().AnyAsync(t => t.CompanyId == targetCompanyId, ct))
        {
            await FormTemplateSeeder.SeedDefaultsForCompanyAsync(_db, targetCompanyId, _access.User.UserId(), ct);
        }

        var comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == targetCompanyId, ct);
        var dept = emp.DepartmentId.HasValue
            ? await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == emp.DepartmentId.Value, ct)
            : null;

        var activeTemplates = await _db.FormTemplates.AsNoTracking()
            .Where(t => t.CompanyId == targetCompanyId && t.IsActive)
            .OrderBy(t => t.Category)
            .ThenBy(t => t.FormCode)
            .ToListAsync(ct);

        var filtered = activeTemplates.Where(t => IsDepartmentAllowed(t.AllowedDepartmentIds, emp.DepartmentId)).ToList();

        return Ok(new
        {
            employeeProfile = new
            {
                employeeId = emp.Id,
                fullName = emp.FullName,
                employeeCode = emp.EmployeeCode,
                departmentId = emp.DepartmentId,
                departmentName = dept?.Name ?? "Chưa phân bộ phận",
                positionTitle = string.IsNullOrWhiteSpace(emp.PositionTitle) ? "Nhân viên" : emp.PositionTitle,
                companyId = targetCompanyId,
                companyName = comp?.Name ?? "",
                companyCode = comp?.Code ?? "",
                todayDate = AttendancePunchService.ToVietnamTime(DateTime.UtcNow).ToString("dd/MM/yyyy")
            },
            templates = filtered.Select(t => new
            {
                t.Id,
                t.CompanyId,
                t.FormCode,
                t.Title,
                t.Category,
                t.Description,
                t.PaperSize,
                t.Orientation,
                t.RequireAttachment,
                t.AttachmentGuide,
                t.HasAmountField,
                t.FieldsSchemaJson,
                t.PrintTemplateHtml
            })
        });
    }

    /// <summary>
    /// Tải lên file chứng từ đính kèm (hóa đơn, báo giá) hoặc ảnh chụp bản đã ký tươi.
    /// </summary>
    [HttpPost("submissions/upload-attachment")]
    public async Task<IActionResult> UploadAttachment(IFormFile file, CancellationToken ct)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Vui lòng chọn tệp đính kèm." });
        if (file.Length > 15 * 1024 * 1024)
            return BadRequest(new { message = "Kích thước tệp không được vượt quá 15MB." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!AllowedAttachmentExtensions.Contains(ext))
            return BadRequest(new { message = $"Định dạng tệp '{ext}' không được hỗ trợ. Hỗ trợ PDF, ảnh, Excel, Word." });

        var rootPath = _env?.ContentRootPath ?? AppContext.BaseDirectory;
        var storageDir = Path.Combine(rootPath, "Storage", "Forms");
        if (!Directory.Exists(storageDir)) Directory.CreateDirectory(storageDir);

        var storedName = $"form_{DateTime.UtcNow:yyyyMMdd}_{Guid.NewGuid():N}{ext}";
        var fullPath = Path.Combine(storageDir, storedName);
        using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        string fileType = ext switch
        {
            ".pdf" => "PDF",
            ".png" or ".jpg" or ".jpeg" or ".webp" or ".gif" => "IMAGE",
            ".xlsx" or ".xls" or ".csv" => "EXCEL",
            _ => "OTHER"
        };

        return Ok(new
        {
            fileName = Path.GetFileName(file.FileName),
            fileUrl = $"/storage/Forms/{storedName}",
            fileType
        });
    }

    /// <summary>
    /// Tạo phiếu mới, kiểm tra đính kèm bắt buộc, tự sinh mã tuần tự FormCode-YYYYMM-XXXX.
    /// </summary>
    [HttpPost("submissions")]
    public async Task<IActionResult> CreateSubmission([FromBody] CreateSubmissionDto dto, CancellationToken ct)
    {
        var template = await _db.FormTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == dto.TemplateId, ct);
        if (template == null || !template.IsActive)
            return NotFound(new { message = "Biểu mẫu không tồn tại hoặc đã ngưng sử dụng." });

        var emp = await ResolveCurrentEmployeeAsync(template.CompanyId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên." });

        if (!_access.User.IsHR() && emp.CompanyId != template.CompanyId)
            throw AppException.Forbidden("Bạn không thuộc hội sở của biểu mẫu này.");
        if (_access.User.IsHR())
            await _access.EnsureCompanyAsync(template.CompanyId, ct);
        if (!IsDepartmentAllowed(template.AllowedDepartmentIds, emp.DepartmentId) && !_access.User.IsHR())
            throw AppException.Forbidden("Phòng ban của bạn không được phân quyền sử dụng biểu mẫu này.");

        var attachments = (dto.Attachments ?? new List<AttachmentInputDto>())
            .Where(a => !string.IsNullOrWhiteSpace(a.FileName) && !string.IsNullOrWhiteSpace(a.FileUrl))
            .ToList();

        if (template.RequireAttachment && attachments.Count == 0)
        {
            return BadRequest(new
            {
                message = string.IsNullOrWhiteSpace(template.AttachmentGuide)
                    ? "Biểu mẫu này bắt buộc đính kèm tệp chứng từ (hóa đơn / báo giá) trước khi lưu và in."
                    : $"Bắt buộc đính kèm chứng từ: {template.AttachmentGuide}"
            });
        }

        string formDataJson = string.IsNullOrWhiteSpace(dto.FormDataJson) ? "{}" : dto.FormDataJson.Trim();
        try
        {
            using var doc = JsonDocument.Parse(formDataJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
                return BadRequest(new { message = "Dữ liệu phiếu không hợp lệ." });
        }
        catch
        {
            return BadRequest(new { message = "FormDataJson không đúng định dạng JSON." });
        }

        var title = string.IsNullOrWhiteSpace(dto.Title) ? template.Title : dto.Title.Trim();
        if (title.Length > 250) title = title[..250];

        var now = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        string submissionCode = await GenerateNextSubmissionCodeAsync(template.FormCode, now, ct);
        decimal? computedAmount = FormPrintService.ComputeTotalAmount(template.HasAmountField, template.FieldsSchemaJson, formDataJson, dto.TotalAmount);

        var submission = new FormSubmission
        {
            CompanyId = template.CompanyId,
            TemplateId = template.Id,
            SubmissionCode = submissionCode,
            EmployeeId = emp.Id,
            DepartmentId = emp.DepartmentId,
            Title = title,
            FormDataJson = formDataJson,
            TotalAmount = computedAmount,
            PrintCount = 1,
            Status = "PRINTED_PENDING",
            CreatedAt = now,
            Attachments = attachments.Select(a => new FormSubmissionAttachment
            {
                FileName = a.FileName.Trim().Length > 250 ? a.FileName.Trim()[..250] : a.FileName.Trim(),
                FileUrl = a.FileUrl.Trim().Length > 500 ? a.FileUrl.Trim()[..500] : a.FileUrl.Trim(),
                FileType = string.IsNullOrWhiteSpace(a.FileType) ? "OTHER" : a.FileType.Trim().ToUpperInvariant(),
                UploadedAt = now
            }).ToList()
        };

        _db.FormSubmissions.Add(submission);
        await _db.SaveChangesAsync(ct);

        _audit.Log("FormSubmission", submission.Id, "CreateSubmission", new { submission.SubmissionCode, template.FormCode, submission.TotalAmount }, companyId: submission.CompanyId);

        string amountSnippet = submission.TotalAmount.HasValue ? $" · Số tiền: {FormPrintService.FormatMoney(submission.TotalAmount)} đ" : "";
        await _notifications.NotifyManagersAsync(
            submission.CompanyId,
            null,
            $"🖨️ Phiếu trình ký mới: {submission.SubmissionCode}",
            $"{emp.FullName} vừa tạo {template.Title}: {submission.Title}{amountSnippet}.",
            "FORM",
            submission.Id,
            excludeUserId: _access.User.UserId(),
            saveChanges: false,
            ct: ct);
        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = "Lưu phiếu thành công.",
            submission = new
            {
                submission.Id,
                submission.CompanyId,
                submission.TemplateId,
                submission.SubmissionCode,
                submission.EmployeeId,
                submission.DepartmentId,
                submission.Title,
                submission.FormDataJson,
                submission.TotalAmount,
                submission.PrintCount,
                submission.Status,
                submission.CreatedAt,
                attachments = submission.Attachments.Select(a => new { a.Id, a.FileName, a.FileUrl, a.FileType, a.UploadedAt })
            }
        });
    }

    /// <summary>
    /// Nhân bản một phiếu cũ của nhân viên sang phiếu mới (mã mới, trạng thái PRINTED_PENDING).
    /// </summary>
    [HttpPost("submissions/{id:int}/clone")]
    public async Task<IActionResult> CloneSubmission(int id, CancellationToken ct)
    {
        var source = await _db.FormSubmissions
            .AsNoTracking()
            .Include(s => s.Attachments)
            .FirstOrDefaultAsync(s => s.Id == id, ct);
        if (source == null) return NotFound(new { message = "Không tìm thấy phiếu gốc." });

        var emp = await ResolveCurrentEmployeeAsync(source.CompanyId, ct);
        if (!_access.User.IsHR())
        {
            if (emp == null || source.EmployeeId != emp.Id)
                throw AppException.Forbidden("Bạn chỉ được nhân bản phiếu do chính mình lập.");
        }
        else
        {
            await _access.EnsureCompanyAsync(source.CompanyId, ct);
        }

        var template = await _db.FormTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == source.TemplateId, ct);
        if (template == null || !template.IsActive)
            return BadRequest(new { message = "Biểu mẫu gốc đã ngưng hoạt động, không thể nhân bản phiếu." });

        int ownerEmpId = emp?.Id ?? source.EmployeeId;
        int? ownerDeptId = emp?.DepartmentId ?? source.DepartmentId;
        var now = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        string newCode = await GenerateNextSubmissionCodeAsync(template.FormCode, now, ct);

        var cloned = new FormSubmission
        {
            CompanyId = source.CompanyId,
            TemplateId = source.TemplateId,
            SubmissionCode = newCode,
            EmployeeId = ownerEmpId,
            DepartmentId = ownerDeptId,
            Title = source.Title,
            FormDataJson = source.FormDataJson,
            TotalAmount = source.TotalAmount,
            PrintCount = 1,
            Status = "PRINTED_PENDING",
            CreatedAt = now,
            Attachments = source.Attachments.Select(a => new FormSubmissionAttachment
            {
                FileName = a.FileName,
                FileUrl = a.FileUrl,
                FileType = a.FileType,
                UploadedAt = now
            }).ToList()
        };

        _db.FormSubmissions.Add(cloned);
        await _db.SaveChangesAsync(ct);
        _audit.Log("FormSubmission", cloned.Id, "CloneSubmission", new { sourceId = id, cloned.SubmissionCode }, companyId: cloned.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = $"Đã nhân bản thành phiếu mới {cloned.SubmissionCode}.",
            submission = new
            {
                cloned.Id,
                cloned.SubmissionCode,
                cloned.TemplateId,
                cloned.Title,
                cloned.FormDataJson,
                cloned.TotalAmount,
                cloned.PrintCount,
                cloned.Status,
                cloned.CreatedAt,
                attachments = cloned.Attachments.Select(a => new { a.Id, a.FileName, a.FileUrl, a.FileType, a.UploadedAt })
            }
        });
    }

    /// <summary>
    /// Trộn dữ liệu thật + QR Code + số tiền bằng chữ vào PrintTemplateHtml và tăng PrintCount.
    /// </summary>
    [HttpGet("submissions/{id:int}/render-print")]
    public async Task<IActionResult> RenderPrint(int id, [FromQuery] bool incrementPrint = true, CancellationToken ct = default)
    {
        var submission = await _db.FormSubmissions
            .Include(s => s.Attachments)
            .FirstOrDefaultAsync(s => s.Id == id, ct);
        if (submission == null) return NotFound(new { message = "Không tìm thấy phiếu đề xuất." });

        if (!_access.User.IsHR())
        {
            var currentEmp = await ResolveCurrentEmployeeAsync(submission.CompanyId, ct);
            if (currentEmp == null || currentEmp.Id != submission.EmployeeId)
                throw AppException.Forbidden("Bạn chỉ được in phiếu do chính mình lập.");
        }
        else
        {
            await _access.EnsureCompanyAsync(submission.CompanyId, ct);
        }

        var template = await _db.FormTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == submission.TemplateId, ct);
        if (template == null) return NotFound(new { message = "Không tìm thấy cấu hình biểu mẫu." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == submission.EmployeeId, ct)
                  ?? new Employee { EmployeeCode = "-", FullName = "-" };
        var comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == submission.CompanyId, ct)
                   ?? new Company { Code = "HQ", Name = "SUPERBRAIN" };
        string? deptName = submission.DepartmentId.HasValue
            ? await _db.Departments.AsNoTracking().Where(d => d.Id == submission.DepartmentId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct)
            : null;
        string? logoUrl = await _db.PlatformSettings.AsNoTracking()
            .Where(s => s.SettingKey == "LOGO_URL")
            .Select(s => s.SettingValue)
            .FirstOrDefaultAsync(ct);

        if (incrementPrint)
        {
            submission.PrintCount++;
            await _db.SaveChangesAsync(ct);
        }

        var html = FormPrintService.RenderPrintDocumentHtml(
            template,
            submission,
            emp,
            comp,
            deptName,
            submission.Attachments,
            logoUrl);

        return Ok(new
        {
            submission.Id,
            submission.SubmissionCode,
            submission.Title,
            template.PaperSize,
            template.Orientation,
            submission.PrintCount,
            html
        });
    }

    /// <summary>
    /// Danh sách phiếu do nhân viên hiện tại đã lập ("Phiếu của tôi").
    /// </summary>
    [HttpGet("submissions/my")]
    public async Task<IActionResult> GetMySubmissions([FromQuery] int? companyId, [FromQuery] string? status, CancellationToken ct)
    {
        var emp = await ResolveCurrentEmployeeAsync(companyId, ct);
        if (emp == null) return Ok(Array.Empty<object>());

        var q = _db.FormSubmissions.AsNoTracking()
            .Include(s => s.Attachments)
            .Where(s => s.EmployeeId == emp.Id);

        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            q = q.Where(s => s.Status == st);
        }

        var list = await q.OrderByDescending(s => s.CreatedAt).Take(200).ToListAsync(ct);
        var tplIds = list.Select(s => s.TemplateId).Distinct().ToList();
        var tpls = await _db.FormTemplates.AsNoTracking()
            .Where(t => tplIds.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, ct);

        var items = list.Select(s =>
        {
            tpls.TryGetValue(s.TemplateId, out var tpl);
            return new
            {
                s.Id,
                s.CompanyId,
                s.TemplateId,
                formCode = tpl?.FormCode ?? "",
                templateTitle = tpl?.Title ?? "",
                category = tpl?.Category ?? "FINANCE",
                paperSize = tpl?.PaperSize ?? "A4",
                orientation = tpl?.Orientation ?? "PORTRAIT",
                s.SubmissionCode,
                s.Title,
                s.FormDataJson,
                s.TotalAmount,
                s.PrintCount,
                s.Status,
                s.SignedPhotoUrl,
                s.Note,
                s.ConfirmedAt,
                s.CreatedAt,
                attachments = s.Attachments.Select(a => new { a.Id, a.FileName, a.FileUrl, a.FileType, a.UploadedAt })
            };
        });

        return Ok(items);
    }

    /// <summary>
    /// Danh sách tất cả phiếu trình ký dành cho Quản lý (Admin / Director / HR), hỗ trợ lọc đa chiều & tìm theo mã QR.
    /// </summary>
    [HttpGet("submissions")]
    public async Task<IActionResult> GetSubmissions(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] int? templateId,
        [FromQuery] string? status,
        [FromQuery] string? category,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] string? keyword,
        CancellationToken ct = default)
    {
        _access.EnsureHR();

        var q = await BuildFilteredSubmissionsQueryAsync(companyId, departmentId, templateId, status, category, month, year, keyword, ct);
        var rows = await q.OrderByDescending(s => s.CreatedAt).Take(500).ToListAsync(ct);
        var dtoList = await EnrichSubmissionsAsync(rows, ct);
        return Ok(dtoList);
    }

    /// <summary>
    /// Cập nhật trạng thái phiếu sau khi ký tươi (SIGNED_APPROVED, REJECTED, CANCELLED).
    /// </summary>
    [HttpPatch("submissions/{id:int}/status")]
    public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateSubmissionStatusDto dto, CancellationToken ct)
    {
        var submission = await _db.FormSubmissions.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (submission == null) return NotFound(new { message = "Không tìm thấy phiếu đề xuất." });

        var nextStatus = (dto.Status ?? "").Trim().ToUpperInvariant();
        if (!AllowedStatuses.Contains(nextStatus))
            return BadRequest(new { message = "Trạng thái chỉ chấp nhận PRINTED_PENDING, SIGNED_APPROVED, REJECTED hoặc CANCELLED." });

        bool isManager = _access.User.IsHR();
        if (!isManager)
        {
            var currentEmp = await ResolveCurrentEmployeeAsync(submission.CompanyId, ct);
            if (currentEmp == null || currentEmp.Id != submission.EmployeeId)
                throw AppException.Forbidden("Bạn không có quyền thay đổi trạng thái phiếu này.");
            if (nextStatus != "CANCELLED" || submission.Status != "PRINTED_PENDING")
                throw AppException.Forbidden("Nhân viên chỉ có thể hủy phiếu đang ở trạng thái Chờ ký tươi.");
        }
        else
        {
            await _access.EnsureCompanyAsync(submission.CompanyId, ct);
        }

        submission.Status = nextStatus;
        if (!string.IsNullOrWhiteSpace(dto.SignedPhotoUrl))
        {
            submission.SignedPhotoUrl = Text.Clean(dto.SignedPhotoUrl, 500);
        }
        if (dto.Note != null)
        {
            submission.Note = Text.Clean(dto.Note, 500);
        }

        if (isManager && nextStatus is "SIGNED_APPROVED" or "REJECTED")
        {
            submission.ConfirmedByUserId = _access.User.UserId();
            submission.ConfirmedAt = DateTime.Now;
        }

        await _db.SaveChangesAsync(ct);
        _audit.Log("FormSubmission", submission.Id, "UpdateFormStatus", new { submission.SubmissionCode, submission.Status, submission.Note }, companyId: submission.CompanyId);

        if (isManager && nextStatus is "SIGNED_APPROVED" or "REJECTED")
        {
            string statusLabel = nextStatus == "SIGNED_APPROVED" ? "Đã ký duyệt" : "Bị từ chối";
            await _notifications.NotifyEmployeeByIdAsync(
                submission.EmployeeId,
                nextStatus == "SIGNED_APPROVED"
                    ? $"✅ Phiếu {submission.SubmissionCode} đã được xác nhận ký duyệt"
                    : $"❌ Phiếu {submission.SubmissionCode} bị từ chối",
                string.IsNullOrWhiteSpace(submission.Note)
                    ? $"{submission.Title} — Trạng thái: {statusLabel}."
                    : $"{submission.Title} — Ghi chú: {submission.Note}",
                "FORM",
                submission.Id,
                excludeUserId: _access.User.UserId(),
                saveChanges: false,
                ct: ct);
        }

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = "Cập nhật trạng thái phiếu thành công.",
            submission = new
            {
                submission.Id,
                submission.SubmissionCode,
                submission.Status,
                submission.SignedPhotoUrl,
                submission.Note,
                submission.ConfirmedByUserId,
                submission.ConfirmedAt
            }
        });
    }

    /// <summary>
    /// Thống kê cuối tháng cho Giám đốc & Kế toán theo biểu mẫu, danh mục và phòng ban.
    /// </summary>
    [HttpGet("statistics")]
    public async Task<IActionResult> GetStatistics(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] int? month,
        [FromQuery] int? year,
        CancellationToken ct = default)
    {
        _access.EnsureHR();

        var now = AttendancePunchService.ToVietnamTime(DateTime.UtcNow);
        int targetMonth = month ?? now.Month;
        int targetYear = year ?? now.Year;

        var q = await BuildFilteredSubmissionsQueryAsync(companyId, departmentId, null, null, null, targetMonth, targetYear, null, ct);
        var list = await q.ToListAsync(ct);

        var tplIds = list.Select(s => s.TemplateId).Distinct().ToList();
        var tpls = await _db.FormTemplates.AsNoTracking()
            .Where(t => tplIds.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, ct);

        var deptIds = list.Where(s => s.DepartmentId.HasValue).Select(s => s.DepartmentId!.Value).Distinct().ToList();
        var depts = await _db.Departments.AsNoTracking()
            .Where(d => deptIds.Contains(d.Id))
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var nonCancelled = list.Where(s => s.Status != "CANCELLED").ToList();

        var byTemplate = list.GroupBy(s => s.TemplateId).Select(g =>
        {
            tpls.TryGetValue(g.Key, out var tpl);
            return new
            {
                templateId = g.Key,
                formCode = tpl?.FormCode ?? "",
                templateTitle = tpl?.Title ?? "",
                category = tpl?.Category ?? "FINANCE",
                totalCount = g.Count(),
                signedApprovedCount = g.Count(x => x.Status == "SIGNED_APPROVED"),
                printedPendingCount = g.Count(x => x.Status == "PRINTED_PENDING"),
                rejectedCount = g.Count(x => x.Status == "REJECTED"),
                totalAmount = g.Where(x => x.Status != "CANCELLED" && x.Status != "REJECTED").Sum(x => x.TotalAmount ?? 0m),
                approvedAmount = g.Where(x => x.Status == "SIGNED_APPROVED").Sum(x => x.TotalAmount ?? 0m)
            };
        }).OrderByDescending(x => x.totalCount).ToList();

        var byDepartment = list.GroupBy(s => s.DepartmentId ?? 0).Select(g => new
        {
            departmentId = g.Key == 0 ? (int?)null : g.Key,
            departmentName = g.Key > 0 && depts.TryGetValue(g.Key, out var dn) ? dn : "Chưa phân bộ phận",
            totalCount = g.Count(),
            signedApprovedCount = g.Count(x => x.Status == "SIGNED_APPROVED"),
            printedPendingCount = g.Count(x => x.Status == "PRINTED_PENDING"),
            totalAmount = g.Where(x => x.Status != "CANCELLED" && x.Status != "REJECTED").Sum(x => x.TotalAmount ?? 0m)
        }).OrderByDescending(x => x.totalCount).ToList();

        return Ok(new
        {
            month = targetMonth,
            year = targetYear,
            totalCount = list.Count,
            signedApprovedCount = list.Count(s => s.Status == "SIGNED_APPROVED"),
            printedPendingCount = list.Count(s => s.Status == "PRINTED_PENDING"),
            rejectedCount = list.Count(s => s.Status == "REJECTED"),
            cancelledCount = list.Count(s => s.Status == "CANCELLED"),
            totalPrintCount = list.Sum(s => s.PrintCount),
            totalRequestedAmount = nonCancelled.Where(s => s.Status != "REJECTED").Sum(s => s.TotalAmount ?? 0m),
            approvedAmount = list.Where(s => s.Status == "SIGNED_APPROVED").Sum(s => s.TotalAmount ?? 0m),
            pendingAmount = list.Where(s => s.Status == "PRINTED_PENDING").Sum(s => s.TotalAmount ?? 0m),
            byTemplate,
            byDepartment
        });
    }

    /// <summary>
    /// Xuất Excel đối chiếu cuối tháng cho Giám đốc & Kế toán.
    /// </summary>
    [HttpGet("submissions/export-excel")]
    public async Task<IActionResult> ExportExcel(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] int? templateId,
        [FromQuery] string? status,
        [FromQuery] string? category,
        [FromQuery] int? month,
        [FromQuery] int? year,
        CancellationToken ct = default)
    {
        _access.EnsureHR();

        var q = await BuildFilteredSubmissionsQueryAsync(companyId, departmentId, templateId, status, category, month, year, null, ct);
        var rows = await q.OrderByDescending(s => s.CreatedAt).ToListAsync(ct);

        var tplIds = rows.Select(s => s.TemplateId).Distinct().ToList();
        var tpls = await _db.FormTemplates.AsNoTracking().Where(t => tplIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, ct);
        var empIds = rows.Select(s => s.EmployeeId).Distinct().ToList();
        var emps = await _db.Employees.AsNoTracking().Where(e => empIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var deptIds = rows.Where(s => s.DepartmentId.HasValue).Select(s => s.DepartmentId!.Value).Distinct().ToList();
        var depts = await _db.Departments.AsNoTracking().Where(d => deptIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Name, ct);
        var compIds = rows.Select(s => s.CompanyId).Distinct().ToList();
        var comps = await _db.Companies.AsNoTracking().Where(c => compIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var confUserIds = rows.Where(s => s.ConfirmedByUserId.HasValue).Select(s => s.ConfirmedByUserId!.Value).Distinct().ToList();
        var confUsers = await _db.Users.AsNoTracking().Where(u => confUserIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ThongKeTrinhKy");
        var headers = new[]
        {
            "STT", "Mã Phiếu", "Ngày Lập", "Cơ Sở", "Loại Biểu Mẫu", "Trích Yếu Nội Dung",
            "Mã NV", "Người Đề Nghị", "Phòng Ban", "Tổng Số Tiền (VNĐ)", "Số Lần In",
            "Trạng Thái", "Người Xác Nhận", "Ngày Xác Nhận", "Chứng Từ Đính Kèm", "Ghi Chú"
        };

        for (int i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0056B3");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        }
        ws.Row(1).Height = 28;

        for (int i = 0; i < rows.Count; i++)
        {
            var s = rows[i];
            tpls.TryGetValue(s.TemplateId, out var tpl);
            emps.TryGetValue(s.EmployeeId, out var emp);
            int r = i + 2;
            ws.Cell(r, 1).SetValue(i + 1);
            ws.Cell(r, 2).SetValue(s.SubmissionCode);
            ws.Cell(r, 3).SetValue(s.CreatedAt.ToString("dd/MM/yyyy HH:mm"));
            ws.Cell(r, 4).SetValue(comps.GetValueOrDefault(s.CompanyId, "-"));
            ws.Cell(r, 5).SetValue(tpl != null ? $"[{tpl.FormCode}] {tpl.Title}" : "-");
            ws.Cell(r, 6).SetValue(s.Title);
            ws.Cell(r, 7).SetValue(emp?.EmployeeCode ?? "-");
            ws.Cell(r, 8).SetValue(emp?.FullName ?? "-");
            ws.Cell(r, 9).SetValue(s.DepartmentId.HasValue ? depts.GetValueOrDefault(s.DepartmentId.Value, "-") : "-");
            ws.Cell(r, 10).SetValue(s.TotalAmount ?? 0m);
            ws.Cell(r, 10).Style.NumberFormat.Format = "#,##0";
            ws.Cell(r, 11).SetValue(s.PrintCount);
            ws.Cell(r, 12).SetValue(StatusToVi(s.Status));
            ws.Cell(r, 13).SetValue(s.ConfirmedByUserId.HasValue ? confUsers.GetValueOrDefault(s.ConfirmedByUserId.Value, "-") : "-");
            ws.Cell(r, 14).SetValue(s.ConfirmedAt.HasValue ? s.ConfirmedAt.Value.ToString("dd/MM/yyyy HH:mm") : "-");
            ws.Cell(r, 15).SetValue(s.Attachments.Count > 0 ? string.Join("; ", s.Attachments.Select(a => a.FileName)) : "Không có");
            ws.Cell(r, 16).SetValue(s.Note ?? "");
        }

        ws.Columns(1, headers.Length).AdjustToContents(10, 46);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        string label = month.HasValue && year.HasValue ? $"T{month:D2}_{year}" : DateTime.Now.ToString("yyyyMMdd");
        return File(
            ms.ToArray(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"Thong_Ke_Phieu_Trinh_Ky_{label}.xlsx");
    }

    private async Task<IQueryable<FormSubmission>> BuildFilteredSubmissionsQueryAsync(
        int? companyId,
        int? departmentId,
        int? templateId,
        string? status,
        string? category,
        int? month,
        int? year,
        string? keyword,
        CancellationToken ct)
    {
        var q = _db.FormSubmissions.AsNoTracking().Include(s => s.Attachments).AsQueryable();

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(s => s.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(s => allowed.Contains(s.CompanyId));
        }

        if (departmentId.HasValue) q = q.Where(s => s.DepartmentId == departmentId.Value);
        if (templateId.HasValue) q = q.Where(s => s.TemplateId == templateId.Value);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            q = q.Where(s => s.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim().ToUpperInvariant();
            var matchingTplIds = await _db.FormTemplates.AsNoTracking()
                .Where(t => t.Category == cat)
                .Select(t => t.Id)
                .ToListAsync(ct);
            q = q.Where(s => matchingTplIds.Contains(s.TemplateId));
        }
        if (month.HasValue && year.HasValue && month.Value >= 1 && month.Value <= 12)
        {
            var from = new DateTime(year.Value, month.Value, 1);
            var to = from.AddMonths(1);
            q = q.Where(s => s.CreatedAt >= from && s.CreatedAt < to);
        }
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = keyword.Trim().Replace("FORM:", "", StringComparison.OrdinalIgnoreCase);
            var matchingEmpIds = await _db.Employees.AsNoTracking()
                .Where(e => e.FullName.Contains(kw) || e.EmployeeCode.Contains(kw))
                .Select(e => e.Id)
                .ToListAsync(ct);
            q = q.Where(s => s.SubmissionCode.Contains(kw) || s.Title.Contains(kw) || matchingEmpIds.Contains(s.EmployeeId));
        }

        return q;
    }

    private async Task<List<object>> EnrichSubmissionsAsync(List<FormSubmission> rows, CancellationToken ct)
    {
        var tplIds = rows.Select(s => s.TemplateId).Distinct().ToList();
        var tpls = await _db.FormTemplates.AsNoTracking().Where(t => tplIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, ct);
        var empIds = rows.Select(s => s.EmployeeId).Distinct().ToList();
        var emps = await _db.Employees.AsNoTracking().Where(e => empIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var deptIds = rows.Where(s => s.DepartmentId.HasValue).Select(s => s.DepartmentId!.Value).Distinct().ToList();
        var depts = await _db.Departments.AsNoTracking().Where(d => deptIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Name, ct);
        var compIds = rows.Select(s => s.CompanyId).Distinct().ToList();
        var comps = await _db.Companies.AsNoTracking().Where(c => compIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var confIds = rows.Where(s => s.ConfirmedByUserId.HasValue).Select(s => s.ConfirmedByUserId!.Value).Distinct().ToList();
        var confUsers = await _db.Users.AsNoTracking().Where(u => confIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        return rows.Select(s =>
        {
            tpls.TryGetValue(s.TemplateId, out var tpl);
            emps.TryGetValue(s.EmployeeId, out var emp);
            return (object)new
            {
                s.Id,
                s.CompanyId,
                companyName = comps.GetValueOrDefault(s.CompanyId, ""),
                s.TemplateId,
                formCode = tpl?.FormCode ?? "",
                templateTitle = tpl?.Title ?? "",
                category = tpl?.Category ?? "FINANCE",
                paperSize = tpl?.PaperSize ?? "A4",
                orientation = tpl?.Orientation ?? "PORTRAIT",
                s.SubmissionCode,
                s.EmployeeId,
                employeeCode = emp?.EmployeeCode ?? "",
                employeeName = emp?.FullName ?? "",
                s.DepartmentId,
                departmentName = s.DepartmentId.HasValue ? depts.GetValueOrDefault(s.DepartmentId.Value, "Chưa phân bộ phận") : "Chưa phân bộ phận",
                s.Title,
                s.FormDataJson,
                s.TotalAmount,
                s.PrintCount,
                s.Status,
                s.SignedPhotoUrl,
                s.ConfirmedByUserId,
                confirmedByName = s.ConfirmedByUserId.HasValue ? confUsers.GetValueOrDefault(s.ConfirmedByUserId.Value, "") : null,
                s.ConfirmedAt,
                s.Note,
                s.CreatedAt,
                attachments = s.Attachments.Select(a => new { a.Id, a.FileName, a.FileUrl, a.FileType, a.UploadedAt })
            };
        }).ToList();
    }

    private async Task<Employee?> ResolveCurrentEmployeeAsync(int? preferredCompanyId, CancellationToken ct)
    {
        var emp = await _access.GetCurrentEmployeeAsync(ct);
        if (emp != null) return emp;

        var uid = _access.User.UserId();
        var user = await _db.Users.Include(u => u.Companies).FirstOrDefaultAsync(u => u.Id == uid, ct);
        if (user == null) return null;

        int? cid = preferredCompanyId ?? user.Companies.FirstOrDefault()?.CompanyId;
        return await _access.EnsureEmployeeProfileAsync(user, cid, ct);
    }

    private async Task<string> GenerateNextSubmissionCodeAsync(string formCode, DateTime nowLocal, CancellationToken ct)
    {
        string prefix = $"{formCode.Trim().ToUpperInvariant()}-{nowLocal:yyyyMM}-";
        var existingCodes = await _db.FormSubmissions.AsNoTracking()
            .Where(s => s.SubmissionCode.StartsWith(prefix))
            .Select(s => s.SubmissionCode)
            .ToListAsync(ct);

        int maxSeq = 0;
        foreach (var code in existingCodes)
        {
            var suffix = code[prefix.Length..];
            if (int.TryParse(suffix, out int n) && n > maxSeq) maxSeq = n;
        }

        int nextSeq = maxSeq + 1;
        string candidate = $"{prefix}{nextSeq:D4}";
        while (await _db.FormSubmissions.AsNoTracking().AnyAsync(s => s.SubmissionCode == candidate, ct))
        {
            nextSeq++;
            candidate = $"{prefix}{nextSeq:D4}";
        }
        return candidate;
    }

    private static bool IsDepartmentAllowed(string? allowedDepartmentIdsJson, int? employeeDepartmentId)
    {
        if (string.IsNullOrWhiteSpace(allowedDepartmentIdsJson)) return true;
        try
        {
            var allowed = JsonSerializer.Deserialize<List<int>>(allowedDepartmentIdsJson);
            if (allowed == null || allowed.Count == 0) return true;
            return employeeDepartmentId.HasValue && allowed.Contains(employeeDepartmentId.Value);
        }
        catch
        {
            return true;
        }
    }

    private static string StatusToVi(string status) => status switch
    {
        "SIGNED_APPROVED" => "Đã ký duyệt",
        "REJECTED" => "Từ chối",
        "CANCELLED" => "Đã hủy",
        _ => "Chờ ký tươi"
    };
}
