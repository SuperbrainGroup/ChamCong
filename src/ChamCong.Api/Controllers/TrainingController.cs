using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/training")]
[Authorize]
public class TrainingController : ControllerBase
{
    private static readonly HashSet<string> AllowedCategories = new(StringComparer.OrdinalIgnoreCase)
    {
        "POLICY", "SOP", "SKILL", "ONBOARDING"
    };

    private static readonly HashSet<string> AllowedFileTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "PDF", "VIDEO", "LINK", "DOCX"
    };

    private static readonly HashSet<string> AllowedUploadExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx",
        ".mp4", ".webm", ".mov", ".png", ".jpg", ".jpeg", ".webp", ".zip"
    };

    private const long MaxUploadBytes = 50 * 1024 * 1024; // 50 MB

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment? _env;

    public TrainingController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        IWebHostEnvironment? env = null)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _env = env;
    }

    // =========================================================================
    // DTOs
    // =========================================================================

    public class SaveDocumentDto
    {
        public int CompanyId { get; set; }
        public string Title { get; set; } = "";
        public string? Description { get; set; }
        public string Category { get; set; } = "SOP";
        public string FileUrl { get; set; } = "";
        public string FileType { get; set; } = "PDF";
        public bool IsMandatory { get; set; } = true;
        public List<TrainingTargetDto> Targets { get; set; } = new();
    }

    public class SaveQuestionDto
    {
        public int CompanyId { get; set; }
        public int? DocumentId { get; set; }
        public string QuestionText { get; set; } = "";
        public List<TrainingOptionDto> Options { get; set; } = new();
        public string CorrectOptionKey { get; set; } = "A";
        public string? Explanation { get; set; }
        public bool IsActive { get; set; } = true;
        public List<TrainingTargetDto> Targets { get; set; } = new();
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private async Task<(int CompanyId, int? LockedDepartmentId)> ResolveManagementScopeAsync(int? requestedCompanyId, CancellationToken ct)
    {
        // Admin, Director hoặc HR (theo Q1-A): quản lý toàn bộ tài liệu trong hội sở được cấp quyền (không khóa phòng ban)
        if (_access.IsDirectorOrAdmin || _access.User.IsHrRoleOnly())
        {
            var companyId = requestedCompanyId is > 0
                ? requestedCompanyId.Value
                : (await _access.AllowedCompanyIdsAsync(ct))?.FirstOrDefault() ?? 0;

            if (companyId <= 0)
            {
                companyId = await _db.Companies.AsNoTracking()
                    .Where(c => c.IsActive)
                    .OrderBy(c => c.Id)
                    .Select(c => c.Id)
                    .FirstOrDefaultAsync(ct);
            }

            if (companyId <= 0)
                throw AppException.Bad("Thiếu thông tin cơ sở (companyId).");

            await _access.EnsureCompanyAsync(companyId, ct);
            return (companyId, null);
        }

        // Nhân viên thuộc Phòng Ban Quản Lý (VD: Ban Giám Đốc) hoặc Trưởng bộ phận (PositionManager)
        var scope = await _access.ResolveWorkAccessScopeAsync(ct);
        if (scope.Level == WorkScopeLevel.ManagementDepartment && scope.LockedCompanyId.HasValue)
        {
            if (requestedCompanyId is > 0 && requestedCompanyId.Value != scope.LockedCompanyId.Value)
                throw AppException.Forbidden("Phòng Ban Quản Lý chỉ được quản lý tài liệu trong hội sở của mình.");
            return (scope.LockedCompanyId.Value, null);
        }

        if (scope.Level == WorkScopeLevel.PositionManager && scope.LockedCompanyId.HasValue)
        {
            if (!scope.LockedDepartmentId.HasValue)
                throw AppException.Forbidden("Trưởng bộ phận chưa được gán phòng ban.");
            if (requestedCompanyId is > 0 && requestedCompanyId.Value != scope.LockedCompanyId.Value)
                throw AppException.Forbidden("Trưởng bộ phận chỉ được quản lý tài liệu trong hội sở của mình.");
            return (scope.LockedCompanyId.Value, scope.LockedDepartmentId.Value);
        }

        throw AppException.Forbidden("Chỉ Admin, Giám đốc, HR, Phòng Ban Quản Lý hoặc Trưởng bộ phận mới có quyền quản lý đào tạo.");
    }

    private async Task<List<(int? DepartmentId, int? PositionId)>> ValidateAndNormalizeTargetsAsync(
        int companyId,
        int? lockedDepartmentId,
        List<TrainingTargetDto>? rawTargets,
        CancellationToken ct)
    {
        var normalized = TrainingHelper.DeduplicateTargets(rawTargets, lockedDepartmentId);

        var deptIds = normalized.Where(t => t.DepartmentId.HasValue).Select(t => t.DepartmentId!.Value).Distinct().ToList();
        if (deptIds.Count > 0)
        {
            var validDeptCount = await _db.Departments.AsNoTracking()
                .CountAsync(d => d.CompanyId == companyId && deptIds.Contains(d.Id), ct);
            if (validDeptCount != deptIds.Count)
                throw AppException.Bad("Có phòng ban không thuộc cơ sở hiện tại.");
        }

        var posIds = normalized.Where(t => t.PositionId.HasValue).Select(t => t.PositionId!.Value).Distinct().ToList();
        if (posIds.Count > 0)
        {
            var validPositions = await _db.JobPositions.AsNoTracking()
                .Where(p => p.CompanyId == companyId && posIds.Contains(p.Id))
                .Select(p => new { p.Id, p.DepartmentId })
                .ToListAsync(ct);

            if (validPositions.Count != posIds.Count)
                throw AppException.Bad("Có chức danh không thuộc cơ sở hiện tại.");

            if (lockedDepartmentId.HasValue && validPositions.Any(p => p.DepartmentId != lockedDepartmentId.Value))
                throw AppException.Forbidden("Trưởng bộ phận chỉ được chọn chức danh thuộc phòng ban của mình.");
        }

        return normalized;
    }

    private static bool IsOwnedByLockedDepartment(
        IEnumerable<(int? DepartmentId, int? PositionId)> targets,
        int lockedDepartmentId)
    {
        var list = targets.ToList();
        return list.Count > 0 && list.All(t => t.DepartmentId == lockedDepartmentId);
    }

    // =========================================================================
    // 1. FILE UPLOAD
    // =========================================================================

    [HttpPost("upload")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadFile(IFormFile file, CancellationToken ct)
    {
        await ResolveManagementScopeAsync(null, ct);

        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Vui lòng chọn tệp tài liệu hợp lệ." });

        if (file.Length > MaxUploadBytes)
            return BadRequest(new { message = "Dung lượng tệp tài liệu tối đa 50MB." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!AllowedUploadExtensions.Contains(ext))
            return BadRequest(new { message = "Định dạng tệp không hỗ trợ. Hỗ trợ PDF, Word, PowerPoint, Excel, Video (MP4/WEBM), Ảnh." });

        var rootPath = _env?.ContentRootPath ?? Directory.GetCurrentDirectory();
        var uploadDir = Path.Combine(rootPath, "Storage", "TrainingFiles");
        if (!Directory.Exists(uploadDir))
            Directory.CreateDirectory(uploadDir);

        var safeFileName = $"{Guid.NewGuid():N}_{Path.GetFileName(file.FileName)}";
        var fullPath = Path.Combine(uploadDir, safeFileName);

        await using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        var detectedType = ext switch
        {
            ".mp4" or ".webm" or ".mov" => "VIDEO",
            ".doc" or ".docx" or ".ppt" or ".pptx" or ".xls" or ".xlsx" => "DOCX",
            _ => "PDF"
        };

        return Ok(new
        {
            message = "Tải lên tài liệu thành công.",
            url = $"/storage/TrainingFiles/{safeFileName}",
            fileName = file.FileName,
            fileType = detectedType,
            size = file.Length
        });
    }

    // =========================================================================
    // 2. TRAINING DOCUMENTS CRUD
    // =========================================================================

    [HttpGet("documents")]
    public async Task<IActionResult> GetDocuments([FromQuery] int? companyId, CancellationToken ct)
    {
        var (resolvedCompanyId, lockedDeptId) = await ResolveManagementScopeAsync(companyId, ct);

        var docs = await _db.TrainingDocuments.AsNoTracking()
            .Include(d => d.Targets)
            .Where(d => d.CompanyId == resolvedCompanyId)
            .OrderByDescending(d => d.UpdatedAt)
            .ThenByDescending(d => d.Id)
            .ToListAsync(ct);

        if (lockedDeptId.HasValue)
        {
            docs = docs
                .Where(d => d.Targets.Any(t => t.DepartmentId == null || t.DepartmentId == lockedDeptId.Value))
                .ToList();
        }

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var posMap = await _db.JobPositions.AsNoTracking()
            .Where(p => p.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(p => p.Id, p => p.Title, ct);

        var activeEmployees = await _db.Employees.AsNoTracking()
            .Where(e => e.CompanyId == resolvedCompanyId
                && e.EmploymentStatus != "RESIGNED"
                && (e.EndDate == null || e.EndDate >= DateTime.Today))
            .Select(e => new { e.Id, e.DepartmentId, e.PositionId })
            .ToListAsync(ct);

        var docIds = docs.Select(d => d.Id).ToList();
        var viewsByDoc = await _db.TrainingDocumentViews.AsNoTracking()
            .Where(v => docIds.Contains(v.DocumentId))
            .GroupBy(v => v.DocumentId)
            .Select(g => new { DocumentId = g.Key, EmployeeIds = g.Select(x => x.EmployeeId).Distinct().ToList() })
            .ToDictionaryAsync(x => x.DocumentId, x => x.EmployeeIds.ToHashSet(), ct);

        var result = docs.Select(d =>
        {
            var targetTuples = d.Targets.Select(t => (t.DepartmentId, t.PositionId)).ToList();
            var assignedEmpIds = activeEmployees
                .Where(e => TrainingHelper.MatchesAnyTarget(targetTuples, e.DepartmentId, e.PositionId))
                .Select(e => e.Id)
                .ToHashSet();

            var viewedSet = viewsByDoc.GetValueOrDefault(d.Id) ?? new HashSet<int>();
            var viewedCount = assignedEmpIds.Count(id => viewedSet.Contains(id));

            return new
            {
                d.Id,
                d.CompanyId,
                d.Title,
                d.Description,
                d.Category,
                d.FileUrl,
                d.FileType,
                d.IsMandatory,
                d.CreatedByUserId,
                d.CreatedAt,
                d.UpdatedAt,
                assignedEmployeeCount = assignedEmpIds.Count,
                viewedEmployeeCount = viewedCount,
                canEdit = !lockedDeptId.HasValue || IsOwnedByLockedDepartment(targetTuples, lockedDeptId.Value),
                targets = d.Targets.Select(t => new
                {
                    t.Id,
                    t.DepartmentId,
                    departmentName = t.DepartmentId.HasValue ? deptMap.GetValueOrDefault(t.DepartmentId.Value) : null,
                    t.PositionId,
                    positionTitle = t.PositionId.HasValue ? posMap.GetValueOrDefault(t.PositionId.Value) : null
                })
            };
        });

        return Ok(result);
    }

    [HttpPost("documents")]
    public async Task<IActionResult> CreateDocument([FromBody] SaveDocumentDto dto, CancellationToken ct)
    {
        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(dto.CompanyId, ct);

        if (string.IsNullOrWhiteSpace(dto.Title))
            return BadRequest(new { message = "Vui lòng nhập tiêu đề tài liệu." });
        if (string.IsNullOrWhiteSpace(dto.FileUrl))
            return BadRequest(new { message = "Vui lòng tải lên tệp tài liệu hoặc nhập đường dẫn." });

        var category = AllowedCategories.Contains(dto.Category ?? "") ? dto.Category!.ToUpperInvariant() : "SOP";
        var fileType = AllowedFileTypes.Contains(dto.FileType ?? "") ? dto.FileType!.ToUpperInvariant() : "PDF";

        var targets = await ValidateAndNormalizeTargetsAsync(companyId, lockedDeptId, dto.Targets, ct);

        if (_db.Database.IsRelational())
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            var doc = await InsertDocumentWithTargetsAsync(companyId, dto, category, fileType, targets, ct);
            await tx.CommitAsync(ct);
            _audit.Log("TrainingDocument", doc.Id, "Create", new { doc.Title, targetsCount = targets.Count }, companyId: companyId);
            return Ok(new { id = doc.Id, message = "Đã tạo tài liệu đào tạo." });
        }
        else
        {
            var doc = await InsertDocumentWithTargetsAsync(companyId, dto, category, fileType, targets, ct);
            _audit.Log("TrainingDocument", doc.Id, "Create", new { doc.Title, targetsCount = targets.Count }, companyId: companyId);
            return Ok(new { id = doc.Id, message = "Đã tạo tài liệu đào tạo." });
        }
    }

    private async Task<TrainingDocument> InsertDocumentWithTargetsAsync(
        int companyId,
        SaveDocumentDto dto,
        string category,
        string fileType,
        List<(int? DepartmentId, int? PositionId)> targets,
        CancellationToken ct)
    {
        var now = DateTime.Now;
        var doc = new TrainingDocument
        {
            CompanyId = companyId,
            Title = dto.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim(),
            Category = category,
            FileUrl = dto.FileUrl.Trim(),
            FileType = fileType,
            IsMandatory = dto.IsMandatory,
            CreatedByUserId = User.UserId(),
            CreatedAt = now,
            UpdatedAt = now,
            Targets = targets.Select(t => new TrainingDocumentTarget
            {
                DepartmentId = t.DepartmentId,
                PositionId = t.PositionId
            }).ToList()
        };

        _db.TrainingDocuments.Add(doc);
        await _db.SaveChangesAsync(ct);
        return doc;
    }

    [HttpPut("documents/{id:int}")]
    public async Task<IActionResult> UpdateDocument(int id, [FromBody] SaveDocumentDto dto, CancellationToken ct)
    {
        var doc = await _db.TrainingDocuments
            .Include(d => d.Targets)
            .FirstOrDefaultAsync(d => d.Id == id, ct);

        if (doc == null) return NotFound(new { message = "Không tìm thấy tài liệu." });

        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(doc.CompanyId, ct);
        if (doc.CompanyId != companyId)
            throw AppException.Forbidden("Không có quyền chỉnh sửa tài liệu của cơ sở khác.");

        if (lockedDeptId.HasValue && !IsOwnedByLockedDepartment(doc.Targets.Select(t => (t.DepartmentId, t.PositionId)), lockedDeptId.Value))
            throw AppException.Forbidden("Trưởng bộ phận chỉ được chỉnh sửa tài liệu thuộc phạm vi phòng ban của mình.");

        if (string.IsNullOrWhiteSpace(dto.Title))
            return BadRequest(new { message = "Vui lòng nhập tiêu đề tài liệu." });
        if (string.IsNullOrWhiteSpace(dto.FileUrl))
            return BadRequest(new { message = "Vui lòng tải lên tệp tài liệu hoặc nhập đường dẫn." });

        var category = AllowedCategories.Contains(dto.Category ?? "") ? dto.Category!.ToUpperInvariant() : "SOP";
        var fileType = AllowedFileTypes.Contains(dto.FileType ?? "") ? dto.FileType!.ToUpperInvariant() : "PDF";
        var targets = await ValidateAndNormalizeTargetsAsync(companyId, lockedDeptId, dto.Targets, ct);

        if (_db.Database.IsRelational())
        {
            await using var tx = await _db.Database.BeginTransactionAsync(ct);
            await ApplyDocumentUpdateAsync(doc, dto, category, fileType, targets, ct);
            await tx.CommitAsync(ct);
        }
        else
        {
            await ApplyDocumentUpdateAsync(doc, dto, category, fileType, targets, ct);
        }

        _audit.Log("TrainingDocument", doc.Id, "Update", new { doc.Title, targetsCount = targets.Count }, companyId: companyId);
        return Ok(new { id = doc.Id, message = "Đã cập nhật tài liệu đào tạo." });
    }

    private async Task ApplyDocumentUpdateAsync(
        TrainingDocument doc,
        SaveDocumentDto dto,
        string category,
        string fileType,
        List<(int? DepartmentId, int? PositionId)> targets,
        CancellationToken ct)
    {
        doc.Title = dto.Title.Trim();
        doc.Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim();
        doc.Category = category;
        doc.FileUrl = dto.FileUrl.Trim();
        doc.FileType = fileType;
        doc.IsMandatory = dto.IsMandatory;
        doc.UpdatedAt = DateTime.Now;

        _db.TrainingDocumentTargets.RemoveRange(doc.Targets);
        doc.Targets = targets.Select(t => new TrainingDocumentTarget
        {
            DocumentId = doc.Id,
            DepartmentId = t.DepartmentId,
            PositionId = t.PositionId
        }).ToList();

        await _db.SaveChangesAsync(ct);
    }

    [HttpDelete("documents/{id:int}")]
    public async Task<IActionResult> DeleteDocument(int id, CancellationToken ct)
    {
        var doc = await _db.TrainingDocuments
            .Include(d => d.Targets)
            .FirstOrDefaultAsync(d => d.Id == id, ct);

        if (doc == null) return NotFound(new { message = "Không tìm thấy tài liệu." });

        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(doc.CompanyId, ct);
        if (doc.CompanyId != companyId)
            throw AppException.Forbidden("Không có quyền xóa tài liệu của cơ sở khác.");

        if (lockedDeptId.HasValue && !IsOwnedByLockedDepartment(doc.Targets.Select(t => (t.DepartmentId, t.PositionId)), lockedDeptId.Value))
            throw AppException.Forbidden("Trưởng bộ phận chỉ được xóa tài liệu thuộc phạm vi phòng ban của mình.");

        _db.TrainingDocuments.Remove(doc);
        await _db.SaveChangesAsync(ct);

        _audit.Log("TrainingDocument", id, "Delete", new { doc.Title }, companyId: companyId);
        return Ok(new { message = "Đã xóa tài liệu đào tạo." });
    }

    // =========================================================================
    // 3. TRAINING QUESTIONS (QUIZ BANK) CRUD
    // =========================================================================

    [HttpGet("questions")]
    public async Task<IActionResult> GetQuestions([FromQuery] int? companyId, [FromQuery] int? documentId, CancellationToken ct)
    {
        var (resolvedCompanyId, lockedDeptId) = await ResolveManagementScopeAsync(companyId, ct);

        var query = _db.TrainingQuestions.AsNoTracking()
            .Include(q => q.Targets)
            .Where(q => q.CompanyId == resolvedCompanyId);

        if (documentId.HasValue && documentId.Value > 0)
            query = query.Where(q => q.DocumentId == documentId.Value);

        var questions = await query
            .OrderByDescending(q => q.Id)
            .ToListAsync(ct);

        if (lockedDeptId.HasValue)
        {
            questions = questions
                .Where(q => q.Targets.Any(t => t.DepartmentId == null || t.DepartmentId == lockedDeptId.Value))
                .ToList();
        }

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var posMap = await _db.JobPositions.AsNoTracking()
            .Where(p => p.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(p => p.Id, p => p.Title, ct);

        var docMap = await _db.TrainingDocuments.AsNoTracking()
            .Where(d => d.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(d => d.Id, d => d.Title, ct);

        var result = questions.Select(q =>
        {
            var targetTuples = q.Targets.Select(t => (t.DepartmentId, t.PositionId)).ToList();
            return new
            {
                q.Id,
                q.CompanyId,
                q.DocumentId,
                documentTitle = q.DocumentId.HasValue ? docMap.GetValueOrDefault(q.DocumentId.Value) : null,
                q.QuestionText,
                options = TrainingHelper.ParseOptions(q.OptionsJson),
                q.CorrectOptionKey,
                q.Explanation,
                q.IsActive,
                q.CreatedByUserId,
                q.CreatedAt,
                canEdit = !lockedDeptId.HasValue || IsOwnedByLockedDepartment(targetTuples, lockedDeptId.Value),
                targets = q.Targets.Select(t => new
                {
                    t.Id,
                    t.DepartmentId,
                    departmentName = t.DepartmentId.HasValue ? deptMap.GetValueOrDefault(t.DepartmentId.Value) : null,
                    t.PositionId,
                    positionTitle = t.PositionId.HasValue ? posMap.GetValueOrDefault(t.PositionId.Value) : null
                })
            };
        });

        return Ok(result);
    }

    [HttpPost("questions")]
    public async Task<IActionResult> CreateQuestion([FromBody] SaveQuestionDto dto, CancellationToken ct)
    {
        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(dto.CompanyId, ct);

        var validationError = await ValidateQuestionDtoAsync(companyId, dto, ct);
        if (validationError != null) return BadRequest(new { message = validationError });

        var targets = await ValidateAndNormalizeTargetsAsync(companyId, lockedDeptId, dto.Targets, ct);
        var cleanOptions = CleanOptions(dto.Options);

        var question = new TrainingQuestion
        {
            CompanyId = companyId,
            DocumentId = dto.DocumentId is > 0 ? dto.DocumentId : null,
            QuestionText = dto.QuestionText.Trim(),
            OptionsJson = TrainingHelper.SerializeOptions(cleanOptions),
            CorrectOptionKey = dto.CorrectOptionKey.Trim().ToUpperInvariant(),
            Explanation = string.IsNullOrWhiteSpace(dto.Explanation) ? null : dto.Explanation.Trim(),
            IsActive = dto.IsActive,
            CreatedByUserId = User.UserId(),
            CreatedAt = DateTime.Now,
            Targets = targets.Select(t => new TrainingQuestionTarget
            {
                DepartmentId = t.DepartmentId,
                PositionId = t.PositionId
            }).ToList()
        };

        _db.TrainingQuestions.Add(question);
        await _db.SaveChangesAsync(ct);

        _audit.Log("TrainingQuestion", question.Id, "Create", new { question.QuestionText, targetsCount = targets.Count }, companyId: companyId);
        return Ok(new { id = question.Id, message = "Đã thêm câu hỏi trắc nghiệm." });
    }

    [HttpPut("questions/{id:int}")]
    public async Task<IActionResult> UpdateQuestion(int id, [FromBody] SaveQuestionDto dto, CancellationToken ct)
    {
        var question = await _db.TrainingQuestions
            .Include(q => q.Targets)
            .FirstOrDefaultAsync(q => q.Id == id, ct);

        if (question == null) return NotFound(new { message = "Không tìm thấy câu hỏi." });

        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(question.CompanyId, ct);
        if (question.CompanyId != companyId)
            throw AppException.Forbidden("Không có quyền chỉnh sửa câu hỏi của cơ sở khác.");

        if (lockedDeptId.HasValue && !IsOwnedByLockedDepartment(question.Targets.Select(t => (t.DepartmentId, t.PositionId)), lockedDeptId.Value))
            throw AppException.Forbidden("Trưởng bộ phận chỉ được chỉnh sửa câu hỏi thuộc phạm vi phòng ban của mình.");

        var validationError = await ValidateQuestionDtoAsync(companyId, dto, ct);
        if (validationError != null) return BadRequest(new { message = validationError });

        var targets = await ValidateAndNormalizeTargetsAsync(companyId, lockedDeptId, dto.Targets, ct);
        var cleanOptions = CleanOptions(dto.Options);

        question.DocumentId = dto.DocumentId is > 0 ? dto.DocumentId : null;
        question.QuestionText = dto.QuestionText.Trim();
        question.OptionsJson = TrainingHelper.SerializeOptions(cleanOptions);
        question.CorrectOptionKey = dto.CorrectOptionKey.Trim().ToUpperInvariant();
        question.Explanation = string.IsNullOrWhiteSpace(dto.Explanation) ? null : dto.Explanation.Trim();
        question.IsActive = dto.IsActive;

        _db.TrainingQuestionTargets.RemoveRange(question.Targets);
        question.Targets = targets.Select(t => new TrainingQuestionTarget
        {
            QuestionId = question.Id,
            DepartmentId = t.DepartmentId,
            PositionId = t.PositionId
        }).ToList();

        await _db.SaveChangesAsync(ct);

        _audit.Log("TrainingQuestion", question.Id, "Update", new { question.QuestionText, targetsCount = targets.Count }, companyId: companyId);
        return Ok(new { id = question.Id, message = "Đã cập nhật câu hỏi trắc nghiệm." });
    }

    [HttpDelete("questions/{id:int}")]
    public async Task<IActionResult> DeleteQuestion(int id, CancellationToken ct)
    {
        var question = await _db.TrainingQuestions
            .Include(q => q.Targets)
            .FirstOrDefaultAsync(q => q.Id == id, ct);

        if (question == null) return NotFound(new { message = "Không tìm thấy câu hỏi." });

        var (companyId, lockedDeptId) = await ResolveManagementScopeAsync(question.CompanyId, ct);
        if (question.CompanyId != companyId)
            throw AppException.Forbidden("Không có quyền xóa câu hỏi của cơ sở khác.");

        if (lockedDeptId.HasValue && !IsOwnedByLockedDepartment(question.Targets.Select(t => (t.DepartmentId, t.PositionId)), lockedDeptId.Value))
            throw AppException.Forbidden("Trưởng bộ phận chỉ được xóa câu hỏi thuộc phạm vi phòng ban của mình.");

        _db.TrainingQuestions.Remove(question);
        await _db.SaveChangesAsync(ct);

        _audit.Log("TrainingQuestion", id, "Delete", new { question.QuestionText }, companyId: companyId);
        return Ok(new { message = "Đã xóa câu hỏi trắc nghiệm." });
    }

    private async Task<string?> ValidateQuestionDtoAsync(int companyId, SaveQuestionDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.QuestionText))
            return "Vui lòng nhập nội dung câu hỏi.";

        var clean = CleanOptions(dto.Options);
        if (clean.Count < 2)
            return "Câu hỏi cần có ít nhất 2 lựa chọn đáp án hợp lệ.";

        var correctKey = dto.CorrectOptionKey?.Trim().ToUpperInvariant() ?? "";
        if (!clean.Any(o => o.Key == correctKey))
            return "Đáp án đúng phải khớp với một trong các lựa chọn đã nhập.";

        if (dto.DocumentId is > 0)
        {
            var docExists = await _db.TrainingDocuments.AsNoTracking()
                .AnyAsync(d => d.Id == dto.DocumentId.Value && d.CompanyId == companyId, ct);
            if (!docExists)
                return "Tài liệu ôn tập liên kết không tồn tại trong cơ sở này.";
        }

        return null;
    }

    private static List<TrainingOptionDto> CleanOptions(IEnumerable<TrainingOptionDto>? options)
    {
        return (options ?? Enumerable.Empty<TrainingOptionDto>())
            .Where(o => !string.IsNullOrWhiteSpace(o.Key) && !string.IsNullOrWhiteSpace(o.Text))
            .Select(o => new TrainingOptionDto
            {
                Key = o.Key.Trim().ToUpperInvariant(),
                Text = o.Text.Trim()
            })
            .GroupBy(o => o.Key)
            .Select(g => g.First())
            .ToList();
    }

    // =========================================================================
    // 4. TRAINING PROGRESS & QUIZ REPORTS
    // =========================================================================

    [HttpGet("reports")]
    public async Task<IActionResult> GetReports(
        [FromQuery] int? companyId,
        [FromQuery] int? departmentId,
        [FromQuery] int? positionId,
        CancellationToken ct)
    {
        var (resolvedCompanyId, lockedDeptId) = await ResolveManagementScopeAsync(companyId, ct);
        var effectiveDeptId = lockedDeptId ?? (departmentId is > 0 ? departmentId : null);

        var empQuery = _db.Employees.AsNoTracking()
            .Where(e => e.CompanyId == resolvedCompanyId
                && e.EmploymentStatus != "RESIGNED"
                && (e.EndDate == null || e.EndDate >= DateTime.Today));

        if (effectiveDeptId.HasValue)
            empQuery = empQuery.Where(e => e.DepartmentId == effectiveDeptId.Value);
        if (positionId is > 0)
            empQuery = empQuery.Where(e => e.PositionId == positionId.Value);

        var employees = await empQuery
            .OrderBy(e => e.SortOrder)
            .ThenBy(e => e.FullName)
            .Select(e => new
            {
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.DepartmentId,
                e.PositionId,
                e.PositionTitle
            })
            .ToListAsync(ct);

        var deptMap = await _db.Departments.AsNoTracking()
            .Where(d => d.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);

        var posMap = await _db.JobPositions.AsNoTracking()
            .Where(p => p.CompanyId == resolvedCompanyId)
            .ToDictionaryAsync(p => p.Id, p => p.Title, ct);

        var docs = await _db.TrainingDocuments.AsNoTracking()
            .Include(d => d.Targets)
            .Where(d => d.CompanyId == resolvedCompanyId)
            .Select(d => new
            {
                d.Id,
                Targets = d.Targets.Select(t => new { t.DepartmentId, t.PositionId }).ToList()
            })
            .ToListAsync(ct);

        var questions = await _db.TrainingQuestions.AsNoTracking()
            .Include(q => q.Targets)
            .Where(q => q.CompanyId == resolvedCompanyId && q.IsActive)
            .Select(q => new
            {
                q.Id,
                Targets = q.Targets.Select(t => new { t.DepartmentId, t.PositionId }).ToList()
            })
            .ToListAsync(ct);

        var empIds = employees.Select(e => e.Id).ToList();

        var views = await _db.TrainingDocumentViews.AsNoTracking()
            .Where(v => empIds.Contains(v.EmployeeId))
            .Select(v => new { v.EmployeeId, v.DocumentId })
            .ToListAsync(ct);
        var viewLookup = views
            .GroupBy(v => v.EmployeeId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.DocumentId).ToHashSet());

        var quizResults = await _db.TrainingQuizResults.AsNoTracking()
            .Where(r => empIds.Contains(r.EmployeeId))
            .ToDictionaryAsync(r => r.EmployeeId, ct);

        var reportRows = employees.Select(e =>
        {
            var assignedDocIds = docs
                .Where(d => TrainingHelper.MatchesAnyTarget(
                    d.Targets.Select(t => (t.DepartmentId, t.PositionId)),
                    e.DepartmentId,
                    e.PositionId))
                .Select(d => d.Id)
                .ToList();

            var viewedSet = viewLookup.GetValueOrDefault(e.Id) ?? new HashSet<int>();
            var viewedCount = assignedDocIds.Count(id => viewedSet.Contains(id));

            var assignedQuestionCount = questions.Count(q =>
                TrainingHelper.MatchesAnyTarget(
                    q.Targets.Select(t => (t.DepartmentId, t.PositionId)),
                    e.DepartmentId,
                    e.PositionId));

            quizResults.TryGetValue(e.Id, out var quiz);

            return new
            {
                employeeId = e.Id,
                e.EmployeeCode,
                e.FullName,
                e.DepartmentId,
                departmentName = e.DepartmentId.HasValue ? deptMap.GetValueOrDefault(e.DepartmentId.Value) : null,
                e.PositionId,
                positionTitle = e.PositionId.HasValue
                    ? posMap.GetValueOrDefault(e.PositionId.Value) ?? e.PositionTitle
                    : e.PositionTitle,
                totalDocuments = assignedDocIds.Count,
                viewedDocuments = viewedCount,
                totalQuestions = assignedQuestionCount,
                hasTakenQuiz = quiz != null,
                quizTotalQuestions = quiz?.TotalQuestions ?? assignedQuestionCount,
                correctCount = quiz?.CorrectCount ?? 0,
                scorePercent = quiz?.ScorePercent,
                attemptCount = quiz?.AttemptCount ?? 0,
                submittedAt = quiz?.SubmittedAt
            };
        }).ToList();

        return Ok(new
        {
            companyId = resolvedCompanyId,
            lockedDepartmentId = lockedDeptId,
            employees = reportRows
        });
    }
}
