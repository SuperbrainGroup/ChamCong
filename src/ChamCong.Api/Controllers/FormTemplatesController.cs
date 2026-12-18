using System.Text.Json;
using System.Text.RegularExpressions;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/form-templates")]
[Route("api/form-templates")]
[Authorize]
public class FormTemplatesController : ControllerBase
{
    private static readonly HashSet<string> AllowedPaperSizes = new(StringComparer.OrdinalIgnoreCase) { "A4", "A5" };
    private static readonly HashSet<string> AllowedOrientations = new(StringComparer.OrdinalIgnoreCase) { "PORTRAIT", "LANDSCAPE" };
    private static readonly HashSet<string> AllowedCategories = new(StringComparer.OrdinalIgnoreCase) { "FINANCE", "WAREHOUSE", "HR", "ACADEMIC" };

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public FormTemplatesController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class SaveFormTemplateDto
    {
        public int CompanyId { get; set; }
        public string FormCode { get; set; } = "";
        public string Title { get; set; } = "";
        public string Category { get; set; } = "FINANCE";
        public string? Description { get; set; }
        public string PaperSize { get; set; } = "A4";
        public string Orientation { get; set; } = "PORTRAIT";
        public bool RequireAttachment { get; set; }
        public string? AttachmentGuide { get; set; }
        public bool HasAmountField { get; set; }
        public string FieldsSchemaJson { get; set; } = "[]";
        public string PrintTemplateHtml { get; set; } = "";
        public List<int>? AllowedDepartmentIds { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public class PreviewPrintTemplateDto
    {
        public int? CompanyId { get; set; }
        public string FormCode { get; set; } = "FORM";
        public string Title { get; set; } = "Biểu mẫu xem trước";
        public string PaperSize { get; set; } = "A4";
        public string Orientation { get; set; } = "PORTRAIT";
        public bool HasAmountField { get; set; }
        public string FieldsSchemaJson { get; set; } = "[]";
        public string PrintTemplateHtml { get; set; } = "";
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] string? category,
        [FromQuery] bool includeInactive = true,
        CancellationToken ct = default)
    {
        _access.EnsureHR();

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            if (!await _db.FormTemplates.AsNoTracking().AnyAsync(t => t.CompanyId == companyId.Value, ct))
            {
                await FormTemplateSeeder.SeedDefaultsForCompanyAsync(_db, companyId.Value, _access.User.UserId(), ct);
            }
        }

        var q = _db.FormTemplates.AsNoTracking();
        if (companyId.HasValue)
        {
            q = q.Where(t => t.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(t => allowed.Contains(t.CompanyId));
        }

        if (!includeInactive) q = q.Where(t => t.IsActive);
        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim().ToUpperInvariant();
            q = q.Where(t => t.Category == cat);
        }

        var templates = await q.OrderByDescending(t => t.IsActive).ThenBy(t => t.Category).ThenBy(t => t.FormCode).ToListAsync(ct);
        var templateIds = templates.Select(t => t.Id).ToList();
        var subCounts = templateIds.Count > 0
            ? await _db.FormSubmissions.AsNoTracking()
                .Where(s => templateIds.Contains(s.TemplateId))
                .GroupBy(s => s.TemplateId)
                .Select(g => new { TemplateId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.TemplateId, x => x.Count, ct)
            : new Dictionary<int, int>();

        var result = templates.Select(t => MapTemplateResponse(t, subCounts.GetValueOrDefault(t.Id, 0)));
        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var tpl = await _db.FormTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (tpl == null) return NotFound(new { message = "Không tìm thấy biểu mẫu." });
        await _access.EnsureCompanyAsync(tpl.CompanyId, ct);

        int count = await _db.FormSubmissions.AsNoTracking().CountAsync(s => s.TemplateId == id, ct);
        return Ok(MapTemplateResponse(tpl, count));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveFormTemplateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        if (dto.CompanyId <= 0) return BadRequest(new { message = "Vui lòng chọn hội sở / công ty." });
        await _access.EnsureCompanyAsync(dto.CompanyId, ct);

        var (error, code, title, category, paperSize, orientation, schemaJson) = ValidateDto(dto);
        if (error != null) return BadRequest(new { message = error });

        if (await _db.FormTemplates.AnyAsync(t => t.CompanyId == dto.CompanyId && t.FormCode == code, ct))
        {
            return BadRequest(new { message = $"Mã biểu mẫu '{code}' đã tồn tại trong hội sở này." });
        }

        var now = DateTime.Now;
        var tpl = new FormTemplate
        {
            CompanyId = dto.CompanyId,
            FormCode = code,
            Title = title,
            Category = category,
            Description = Text.Clean(dto.Description, 500),
            PaperSize = paperSize,
            Orientation = orientation,
            RequireAttachment = dto.RequireAttachment,
            AttachmentGuide = Text.Clean(dto.AttachmentGuide, 300),
            HasAmountField = dto.HasAmountField,
            FieldsSchemaJson = schemaJson,
            PrintTemplateHtml = dto.PrintTemplateHtml ?? "",
            AllowedDepartmentIds = SerializeDepartmentIds(dto.AllowedDepartmentIds),
            IsActive = dto.IsActive,
            CreatedByUserId = _access.User.UserId(),
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.FormTemplates.Add(tpl);
        await _db.SaveChangesAsync(ct);
        _audit.Log("FormTemplate", tpl.Id, "CreateFormTemplate", new { tpl.FormCode, tpl.Title, tpl.PaperSize, tpl.Orientation }, companyId: tpl.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Tạo biểu mẫu thành công.", template = MapTemplateResponse(tpl, 0) });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveFormTemplateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var tpl = await _db.FormTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (tpl == null) return NotFound(new { message = "Không tìm thấy biểu mẫu." });
        await _access.EnsureCompanyAsync(tpl.CompanyId, ct);

        var (error, code, title, category, paperSize, orientation, schemaJson) = ValidateDto(dto);
        if (error != null) return BadRequest(new { message = error });

        if (await _db.FormTemplates.AnyAsync(t => t.CompanyId == tpl.CompanyId && t.FormCode == code && t.Id != id, ct))
        {
            return BadRequest(new { message = $"Mã biểu mẫu '{code}' đã được dùng cho biểu mẫu khác." });
        }

        tpl.FormCode = code;
        tpl.Title = title;
        tpl.Category = category;
        tpl.Description = Text.Clean(dto.Description, 500);
        tpl.PaperSize = paperSize;
        tpl.Orientation = orientation;
        tpl.RequireAttachment = dto.RequireAttachment;
        tpl.AttachmentGuide = Text.Clean(dto.AttachmentGuide, 300);
        tpl.HasAmountField = dto.HasAmountField;
        tpl.FieldsSchemaJson = schemaJson;
        tpl.PrintTemplateHtml = dto.PrintTemplateHtml ?? "";
        tpl.AllowedDepartmentIds = SerializeDepartmentIds(dto.AllowedDepartmentIds);
        tpl.IsActive = dto.IsActive;
        tpl.UpdatedAt = DateTime.Now;

        await _db.SaveChangesAsync(ct);
        _audit.Log("FormTemplate", tpl.Id, "UpdateFormTemplate", new { tpl.FormCode, tpl.Title, tpl.IsActive }, companyId: tpl.CompanyId);
        await _db.SaveChangesAsync(ct);

        int count = await _db.FormSubmissions.AsNoTracking().CountAsync(s => s.TemplateId == id, ct);
        return Ok(new { message = "Cập nhật biểu mẫu thành công.", template = MapTemplateResponse(tpl, count) });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var tpl = await _db.FormTemplates.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (tpl == null) return NotFound(new { message = "Không tìm thấy biểu mẫu." });
        await _access.EnsureCompanyAsync(tpl.CompanyId, ct);

        bool hasSubmissions = await _db.FormSubmissions.AnyAsync(s => s.TemplateId == id, ct);
        if (hasSubmissions)
        {
            tpl.IsActive = false;
            tpl.UpdatedAt = DateTime.Now;
            await _db.SaveChangesAsync(ct);
            _audit.Log("FormTemplate", tpl.Id, "DeactivateFormTemplate", new { tpl.FormCode }, companyId: tpl.CompanyId);
            await _db.SaveChangesAsync(ct);
            return Ok(new { message = "Biểu mẫu đã có phiếu phát sinh nên được chuyển sang trạng thái Ngưng sử dụng.", deactivated = true });
        }

        _db.FormTemplates.Remove(tpl);
        await _db.SaveChangesAsync(ct);
        _audit.Log("FormTemplate", id, "DeleteFormTemplate", new { tpl.FormCode, tpl.Title }, companyId: tpl.CompanyId);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã xóa biểu mẫu thành công.", deactivated = false });
    }

    [HttpPost("{id:int}/clone")]
    public async Task<IActionResult> Clone(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var src = await _db.FormTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);
        if (src == null) return NotFound(new { message = "Không tìm thấy biểu mẫu gốc." });
        await _access.EnsureCompanyAsync(src.CompanyId, ct);

        var existingCodes = (await _db.FormTemplates.AsNoTracking()
            .Where(t => t.CompanyId == src.CompanyId)
            .Select(t => t.FormCode)
            .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        string baseCode = src.FormCode.Length > 22 ? src.FormCode[..22] : src.FormCode;
        string newCode = $"{baseCode}_COPY";
        int suffix = 2;
        while (existingCodes.Contains(newCode))
        {
            newCode = $"{baseCode}_COPY{suffix}";
            suffix++;
        }

        var now = DateTime.Now;
        var clone = new FormTemplate
        {
            CompanyId = src.CompanyId,
            FormCode = newCode,
            Title = $"{src.Title} (Bản sao)",
            Category = src.Category,
            Description = src.Description,
            PaperSize = src.PaperSize,
            Orientation = src.Orientation,
            RequireAttachment = src.RequireAttachment,
            AttachmentGuide = src.AttachmentGuide,
            HasAmountField = src.HasAmountField,
            FieldsSchemaJson = src.FieldsSchemaJson,
            PrintTemplateHtml = src.PrintTemplateHtml,
            AllowedDepartmentIds = src.AllowedDepartmentIds,
            IsActive = true,
            CreatedByUserId = _access.User.UserId(),
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.FormTemplates.Add(clone);
        await _db.SaveChangesAsync(ct);
        _audit.Log("FormTemplate", clone.Id, "CloneFormTemplate", new { sourceId = id, clone.FormCode }, companyId: clone.CompanyId);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Nhân bản biểu mẫu thành công.", template = MapTemplateResponse(clone, 0) });
    }

    [HttpPost("preview-print")]
    public async Task<IActionResult> PreviewPrint([FromBody] PreviewPrintTemplateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        Company? comp = null;
        if (dto.CompanyId.HasValue)
        {
            await _access.EnsureCompanyAsync(dto.CompanyId.Value, ct);
            comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == dto.CompanyId.Value, ct);
        }
        comp ??= await _db.Companies.AsNoTracking().FirstOrDefaultAsync(ct) ?? new Company { Code = "HQ", Name = "SUPERBRAIN VIETNAM" };

        var logoUrl = await _db.PlatformSettings.AsNoTracking()
            .Where(s => s.SettingKey == "LOGO_URL")
            .Select(s => s.SettingValue)
            .FirstOrDefaultAsync(ct);

        string paperSize = AllowedPaperSizes.Contains(dto.PaperSize ?? "") ? dto.PaperSize!.Trim().ToUpperInvariant() : "A4";
        string orientation = AllowedOrientations.Contains(dto.Orientation ?? "") ? dto.Orientation!.Trim().ToUpperInvariant() : "PORTRAIT";

        var html = FormPrintService.RenderSamplePreviewHtml(
            paperSize,
            orientation,
            dto.FormCode,
            dto.Title,
            dto.FieldsSchemaJson,
            dto.PrintTemplateHtml,
            dto.HasAmountField,
            comp.Name,
            comp.Code,
            logoUrl);

        return Ok(new { paperSize, orientation, html });
    }

    private static (string? Error, string Code, string Title, string Category, string PaperSize, string Orientation, string SchemaJson) ValidateDto(SaveFormTemplateDto dto)
    {
        var rawCode = (dto.FormCode ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(rawCode))
            return ("Mã biểu mẫu không được để trống.", "", "", "", "", "", "");
        if (rawCode.Length > 30 || !Regex.IsMatch(rawCode, @"^[A-Z0-9_-]+$"))
            return ("Mã biểu mẫu chỉ gồm chữ in hoa không dấu, số, dấu gạch dưới hoặc gạch ngang (tối đa 30 ký tự).", "", "", "", "", "", "");

        var title = (dto.Title ?? "").Trim();
        if (string.IsNullOrWhiteSpace(title))
            return ("Tên biểu mẫu không được để trống.", "", "", "", "", "", "");
        if (title.Length > 200) title = title[..200];

        var category = string.IsNullOrWhiteSpace(dto.Category) ? "FINANCE" : dto.Category.Trim().ToUpperInvariant();
        if (!AllowedCategories.Contains(category))
            return ("Nhóm biểu mẫu chỉ hỗ trợ FINANCE, WAREHOUSE, HR hoặc ACADEMIC.", "", "", "", "", "", "");

        var paperSize = string.IsNullOrWhiteSpace(dto.PaperSize) ? "A4" : dto.PaperSize.Trim().ToUpperInvariant();
        if (!AllowedPaperSizes.Contains(paperSize))
            return ("Khổ giấy chỉ hỗ trợ A4 hoặc A5.", "", "", "", "", "", "");

        var orientation = string.IsNullOrWhiteSpace(dto.Orientation) ? "PORTRAIT" : dto.Orientation.Trim().ToUpperInvariant();
        if (!AllowedOrientations.Contains(orientation))
            return ("Hướng giấy chỉ hỗ trợ PORTRAIT hoặc LANDSCAPE.", "", "", "", "", "", "");

        var schemaJson = string.IsNullOrWhiteSpace(dto.FieldsSchemaJson) ? "[]" : dto.FieldsSchemaJson.Trim();
        try
        {
            using var doc = JsonDocument.Parse(schemaJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Array)
                return ("FieldsSchemaJson phải là một mảng JSON hợp lệ.", "", "", "", "", "", "");
        }
        catch
        {
            return ("FieldsSchemaJson không đúng định dạng JSON.", "", "", "", "", "", "");
        }

        return (null, rawCode, title, category, paperSize, orientation, schemaJson);
    }

    private static string? SerializeDepartmentIds(List<int>? ids)
    {
        if (ids == null || ids.Count == 0) return null;
        var clean = ids.Where(x => x > 0).Distinct().OrderBy(x => x).ToList();
        return clean.Count == 0 ? null : JsonSerializer.Serialize(clean);
    }

    private static List<int> ParseDepartmentIds(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new List<int>();
        try
        {
            return JsonSerializer.Deserialize<List<int>>(json) ?? new List<int>();
        }
        catch
        {
            return new List<int>();
        }
    }

    private static object MapTemplateResponse(FormTemplate t, int submissionCount) => new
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
        t.PrintTemplateHtml,
        allowedDepartmentIds = ParseDepartmentIds(t.AllowedDepartmentIds),
        t.IsActive,
        t.CreatedByUserId,
        t.CreatedAt,
        t.UpdatedAt,
        submissionCount
    };
}
