using System.Security.Cryptography;
using System.Text.RegularExpressions;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/candidates")]
[Route("api/candidates")]
[Route("api/hrm/candidates")]
[Authorize]
public class CandidatesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IPasswordService _passwordService;
    private readonly IWebHostEnvironment _env;

    public CandidatesController(
        AppDbContext db,
        AccessService access,
        AuditService audit,
        IPasswordService passwordService,
        IWebHostEnvironment env)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _passwordService = passwordService;
        _env = env;
    }

    public record CandidateDto(
        int Id,
        int CompanyId,
        string CompanyName,
        string? PositionTitle,
        string FullName,
        string Phone,
        string? Email,
        string? Gender,
        DateTime? DateOfBirth,
        string? Source,
        string? CvFilePath,
        decimal? ExpectedSalary,
        string PipelineStage,
        string? Tags,
        int? ConvertedEmployeeId,
        string? ConvertedEmployeeCode,
        int InterviewCount,
        DateTime CreatedAt,
        DateTime? UpdatedAt,
        int? PositionId
    );

    public record CreateCandidateDto(
        int CompanyId,
        string? PositionTitle,
        string FullName,
        string Phone,
        string? Email,
        string? Gender,
        DateTime? DateOfBirth,
        string? Source,
        string? CvFilePath,
        decimal? ExpectedSalary,
        string? PipelineStage,
        string? Tags,
        int? PositionId = null
    );

    public record UpdateCandidateDto(
        string? PositionTitle,
        string FullName,
        string Phone,
        string? Email,
        string? Gender,
        DateTime? DateOfBirth,
        string? Source,
        string? CvFilePath,
        decimal? ExpectedSalary,
        string PipelineStage,
        string? Tags,
        int? PositionId = null
    );

    public record UpdateStageDto(string PipelineStage);

    public record InterviewDto(
        int Id,
        int CandidateId,
        int RoundNumber,
        int? InterviewerUserId,
        string? InterviewerName,
        DateTime ScheduledAt,
        decimal? Score,
        string? Feedback,
        string Result,
        DateTime CreatedAt,
        IReadOnlyList<InterviewCriterionDto> Criteria
    );

    public record InterviewCriterionDto(
        int? RequirementItemId,
        string CriterionTitle,
        decimal? Score,
        string? Feedback
    );

    public record CreateInterviewDto(
        int RoundNumber,
        int? InterviewerUserId,
        DateTime ScheduledAt,
        decimal? Score,
        string? Feedback,
        string Result,
        List<InterviewCriterionDto>? Criteria = null
    );

    public record ConvertToEmployeeDto(
        string? EmployeeCode = null,
        int? DepartmentId = null,
        int? GroupId = null,
        DateTime? StartDate = null,
        string? DefaultPassword = null,
        int? ManagerId = null
    );

    // =========================================================================
    // 1. CANDIDATES CRUD
    // =========================================================================

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] string? stage,
        [FromQuery] string? source,
        [FromQuery] string? search,
        CancellationToken ct)
    {
        _access.EnsureHR();

        var allowedCompanies = await _access.AllowedCompanyIdsAsync(ct);
        var q = _db.Candidates.AsNoTracking().AsQueryable();

        if (allowedCompanies != null)
        {
            q = q.Where(c => allowedCompanies.Contains(c.CompanyId));
        }

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(c => c.CompanyId == companyId.Value);
        }

        if (!string.IsNullOrWhiteSpace(stage) && stage != "ALL")
        {
            q = q.Where(c => c.PipelineStage == stage.Trim().ToUpper());
        }

        if (!string.IsNullOrWhiteSpace(source) && source != "ALL")
        {
            q = q.Where(c => c.Source == source.Trim());
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            q = q.Where(c => c.FullName.ToLower().Contains(s)
                          || c.Phone.Contains(s)
                          || (c.Email != null && c.Email.ToLower().Contains(s))
                          || (c.Tags != null && c.Tags.ToLower().Contains(s))
                          || (c.PositionTitle != null && c.PositionTitle.ToLower().Contains(s)));
        }

        var list = await q.OrderByDescending(c => c.CreatedAt).ToListAsync(ct);

        var companyMap = await _db.Companies.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var empCodeMap = await _db.Employees.AsNoTracking()
            .Where(e => list.Select(c => c.ConvertedEmployeeId).Contains(e.Id))
            .ToDictionaryAsync(e => e.Id, e => e.EmployeeCode, ct);

        var interviewCounts = await _db.CandidateInterviews.AsNoTracking()
            .Where(i => list.Select(c => c.Id).Contains(i.CandidateId))
            .GroupBy(i => i.CandidateId)
            .Select(g => new { CandidateId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.CandidateId, x => x.Count, ct);

        var result = list.Select(c => new CandidateDto(
            c.Id,
            c.CompanyId,
            companyMap.GetValueOrDefault(c.CompanyId, "Cơ sở " + c.CompanyId),
            c.PositionTitle,
            c.FullName,
            c.Phone,
            c.Email,
            c.Gender,
            c.DateOfBirth,
            c.Source,
            c.CvFilePath,
            c.ExpectedSalary,
            c.PipelineStage,
            c.Tags,
            c.ConvertedEmployeeId,
            c.ConvertedEmployeeId.HasValue ? empCodeMap.GetValueOrDefault(c.ConvertedEmployeeId.Value) : null,
            interviewCounts.GetValueOrDefault(c.Id, 0),
            c.CreatedAt,
            c.UpdatedAt,
            c.PositionId
        ));

        return Ok(result);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        _access.EnsureHR();

        var c = await _db.Candidates.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (c == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(c.CompanyId, ct);

        var company = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(co => co.Id == c.CompanyId, ct);
        var emp = c.ConvertedEmployeeId.HasValue ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == c.ConvertedEmployeeId.Value, ct) : null;
        var interviewCount = await _db.CandidateInterviews.CountAsync(i => i.CandidateId == id, ct);

        var dto = new CandidateDto(
            c.Id,
            c.CompanyId,
            company?.Name ?? "Cơ sở " + c.CompanyId,
            c.PositionTitle,
            c.FullName,
            c.Phone,
            c.Email,
            c.Gender,
            c.DateOfBirth,
            c.Source,
            c.CvFilePath,
            c.ExpectedSalary,
            c.PipelineStage,
            c.Tags,
            c.ConvertedEmployeeId,
            emp?.EmployeeCode,
            interviewCount,
            c.CreatedAt,
            c.UpdatedAt,
            c.PositionId
        );

        return Ok(dto);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCandidateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(dto.CompanyId, ct);

        var fullName = Text.Required(dto.FullName, "Họ và tên ứng viên", 150).Trim();
        var phone = Text.Required(dto.Phone, "Số điện thoại", 30).Trim();
        var requestedPositionId = dto.PositionId == 0 ? null : dto.PositionId;
        var position = await GetCandidatePosition(dto.CompanyId, requestedPositionId, ct);
        if (requestedPositionId.HasValue && position == null)
            return BadRequest(new { message = "Vị trí ứng tuyển không hợp lệ trong hội sở đã chọn." });

        var stage = string.IsNullOrWhiteSpace(dto.PipelineStage) ? "NEW" : dto.PipelineStage.Trim().ToUpper();
        var validStages = new[] { "NEW", "SCREENING", "INTERVIEW_1", "INTERVIEW_2", "OFFER", "HIRED", "REJECTED", "TALENT_POOL" };
        if (!validStages.Contains(stage)) stage = "NEW";

        var candidate = new Candidate
        {
            CompanyId = dto.CompanyId,
            PositionId = position?.Id,
            PositionTitle = position?.Title ?? Text.Clean(dto.PositionTitle, 150),
            FullName = fullName,
            Phone = phone,
            Email = dto.Email?.Trim(),
            Gender = dto.Gender?.Trim(),
            DateOfBirth = dto.DateOfBirth,
            Source = dto.Source?.Trim(),
            CvFilePath = dto.CvFilePath?.Trim(),
            ExpectedSalary = dto.ExpectedSalary,
            PipelineStage = stage,
            Tags = dto.Tags?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _db.Candidates.Add(candidate);
        await _db.SaveChangesAsync(ct);

        _audit.Log("Candidate", candidate.Id, "Create", new { candidate.FullName, candidate.Phone, candidate.PipelineStage });

        return Ok(new { message = "Thêm mới hồ sơ ứng viên thành công.", id = candidate.Id });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateCandidateDto dto, CancellationToken ct)
    {
        _access.EnsureHR();

        var c = await _db.Candidates.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (c == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(c.CompanyId, ct);

        var fullName = Text.Required(dto.FullName, "Họ và tên ứng viên", 150).Trim();
        var phone = Text.Required(dto.Phone, "Số điện thoại", 30).Trim();
        var requestedPositionId = dto.PositionId == 0 ? null : dto.PositionId ?? c.PositionId;
        var position = await GetCandidatePosition(c.CompanyId, requestedPositionId, ct);
        if (requestedPositionId.HasValue && position == null)
            return BadRequest(new { message = "Vị trí ứng tuyển không hợp lệ trong hội sở đã chọn." });

        var stage = string.IsNullOrWhiteSpace(dto.PipelineStage) ? c.PipelineStage : dto.PipelineStage.Trim().ToUpper();
        var validStages = new[] { "NEW", "SCREENING", "INTERVIEW_1", "INTERVIEW_2", "OFFER", "HIRED", "REJECTED", "TALENT_POOL" };
        if (!validStages.Contains(stage)) stage = c.PipelineStage;

        c.PositionId = position?.Id;
        c.PositionTitle = position?.Title ?? Text.Clean(dto.PositionTitle, 150);
        c.FullName = fullName;
        c.Phone = phone;
        c.Email = dto.Email?.Trim();
        c.Gender = dto.Gender?.Trim();
        c.DateOfBirth = dto.DateOfBirth;
        c.Source = dto.Source?.Trim();
        c.CvFilePath = dto.CvFilePath?.Trim();
        c.ExpectedSalary = dto.ExpectedSalary;
        c.PipelineStage = stage;
        c.Tags = dto.Tags?.Trim();
        c.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);

        _audit.Log("Candidate", c.Id, "Update", new { c.FullName, c.PipelineStage });

        return Ok(new { message = "Cập nhật thông tin ứng viên thành công." });
    }

    [HttpPatch("{id}/stage")]
    public async Task<IActionResult> UpdateStage(int id, [FromBody] UpdateStageDto dto, CancellationToken ct)
    {
        _access.EnsureHR();

        var c = await _db.Candidates.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (c == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(c.CompanyId, ct);

        var stage = dto.PipelineStage?.Trim().ToUpper();
        var validStages = new[] { "NEW", "SCREENING", "INTERVIEW_1", "INTERVIEW_2", "OFFER", "HIRED", "REJECTED", "TALENT_POOL" };
        if (string.IsNullOrEmpty(stage) || !validStages.Contains(stage))
        {
            return BadRequest(new { message = "Trạng thái phễu tuyển dụng không hợp lệ." });
        }

        var oldStage = c.PipelineStage;
        c.PipelineStage = stage;
        c.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);

        _audit.Log("Candidate", c.Id, "ChangeStage", new { from = oldStage, to = stage });

        return Ok(new { message = $"Đã chuyển ứng viên sang giai đoạn {stage}.", stage = c.PipelineStage });
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        _access.EnsureHR();

        var c = await _db.Candidates.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (c == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(c.CompanyId, ct);

        if (c.ConvertedEmployeeId.HasValue)
        {
            return BadRequest(new { message = "Không thể xóa hồ sơ ứng viên đã được chuyển đổi thành Nhân viên chính thức." });
        }

        _db.Candidates.Remove(c);
        await _db.SaveChangesAsync(ct);

        _audit.Log("Candidate", id, "Delete", $"Xóa ứng viên: {c.FullName}");

        return Ok(new { message = "Xóa hồ sơ ứng viên thành công." });
    }

    [HttpPost("upload-cv")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadCv(IFormFile file, CancellationToken ct)
    {
        _access.EnsureHR();

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn file CV hợp lệ." });
        }

        if (file.Length > 20 * 1024 * 1024)
        {
            return BadRequest(new { message = "Dung lượng file CV không được vượt quá 20MB." });
        }

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var allowed = new[] { ".pdf", ".docx", ".doc", ".png", ".jpg", ".jpeg" };
        if (!allowed.Contains(ext))
        {
            return BadRequest(new { message = "Định dạng file không hỗ trợ. Vui lòng tải file PDF, DOCX hoặc ảnh CV." });
        }

        var uploadDir = Path.Combine(_env.ContentRootPath, "Storage", "CandidateCvs");
        if (!Directory.Exists(uploadDir))
        {
            Directory.CreateDirectory(uploadDir);
        }

        var safeFileName = $"{Guid.NewGuid():N}_{Path.GetFileName(file.FileName)}";
        var fullPath = Path.Combine(uploadDir, safeFileName);

        using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        var publicUrl = $"/storage/CandidateCvs/{safeFileName}";

        return Ok(new
        {
            message = "Tải lên CV ứng viên thành công.",
            url = publicUrl,
            fileName = file.FileName,
            size = file.Length
        });
    }

    // =========================================================================
    // 2. CANDIDATE INTERVIEWS CRUD
    // =========================================================================

    [HttpGet("{candidateId}/interviews")]
    public async Task<IActionResult> GetInterviews(int candidateId, CancellationToken ct)
    {
        _access.EnsureHR();

        var candidate = await _db.Candidates.AsNoTracking().FirstOrDefaultAsync(c => c.Id == candidateId, ct);
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(candidate.CompanyId, ct);

        var interviews = await _db.CandidateInterviews.AsNoTracking()
            .Where(i => i.CandidateId == candidateId)
            .OrderBy(i => i.RoundNumber)
            .ToListAsync(ct);
        var interviewIds = interviews.Select(interview => interview.Id).ToList();
        var criterionMap = await _db.CandidateInterviewScores.AsNoTracking()
            .Where(score => interviewIds.Contains(score.InterviewId))
            .OrderBy(score => score.Id)
            .ToListAsync(ct);

        var userMap = await _db.Users.AsNoTracking()
            .Where(u => interviews.Select(i => i.InterviewerUserId).Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var result = interviews.Select(i => new InterviewDto(
            i.Id,
            i.CandidateId,
            i.RoundNumber,
            i.InterviewerUserId,
            i.InterviewerUserId.HasValue ? userMap.GetValueOrDefault(i.InterviewerUserId.Value) : null,
            i.ScheduledAt,
            i.Score,
            i.Feedback,
            i.Result,
            i.CreatedAt,
            criterionMap.Where(score => score.InterviewId == i.Id)
                .Select(score => new InterviewCriterionDto(score.RequirementItemId, score.CriterionTitle, score.Score, score.Feedback))
                .ToList()
        ));

        return Ok(result);
    }

    [HttpGet("{candidateId:int}/interview-criteria")]
    public async Task<IActionResult> GetInterviewCriteria(int candidateId, CancellationToken ct)
    {
        _access.EnsureHR();
        var candidate = await _db.Candidates.AsNoTracking().FirstOrDefaultAsync(item => item.Id == candidateId, ct);
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });
        await _access.EnsureCompanyAsync(candidate.CompanyId, ct);
        if (!candidate.PositionId.HasValue)
            return Ok(new { positionId = (int?)null, positionTitle = candidate.PositionTitle, criteria = Array.Empty<object>(), hiringSkills = Array.Empty<string>() });

        var position = await _db.JobPositions.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == candidate.PositionId.Value && item.CompanyId == candidate.CompanyId, ct);
        if (position == null) return BadRequest(new { message = "Vị trí ứng tuyển không còn hợp lệ." });
        var profiles = await _db.PositionRequirementProfiles.AsNoTracking()
            .Where(profile => profile.CompanyId == position.CompanyId &&
                profile.DepartmentId == position.DepartmentId &&
                profile.IsActive &&
                (profile.PositionId == null || profile.PositionId == position.Id))
            .ToListAsync(ct);
        var profileIds = profiles.Select(profile => profile.Id).ToList();
        var criteria = await _db.PositionRequirementItems.AsNoTracking()
            .Where(item => profileIds.Contains(item.ProfileId) && item.IsActive && item.PriorityLevel == "CORE")
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .Select(item => new { item.Id, item.RequirementTitle })
            .ToListAsync(ct);
        var skills = profiles.SelectMany(profile => (profile.HiringSkills ?? "")
                .Split(new[] { '\r', '\n', ',', ';' }, StringSplitOptions.RemoveEmptyEntries))
            .Select(skill => skill.Trim())
            .Where(skill => skill.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        return Ok(new { positionId = position.Id, positionTitle = position.Title, criteria, hiringSkills = skills });
    }

    [HttpPost("{candidateId}/interviews")]
    public async Task<IActionResult> CreateInterview(int candidateId, [FromBody] CreateInterviewDto dto, CancellationToken ct)
    {
        _access.EnsureHR();

        var candidate = await _db.Candidates.FirstOrDefaultAsync(c => c.Id == candidateId, ct);
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(candidate.CompanyId, ct);

        var round = dto.RoundNumber > 0 ? dto.RoundNumber : 1;
        var result = string.IsNullOrWhiteSpace(dto.Result) ? "PENDING" : dto.Result.Trim().ToUpper();
        if (!new[] { "PASS", "FAIL", "PENDING" }.Contains(result)) result = "PENDING";
        var scoreValidation = await ValidateInterviewCriteria(candidate, dto.Criteria, ct);
        if (scoreValidation.Error != null) return BadRequest(new { message = scoreValidation.Error });

        var interview = new CandidateInterview
        {
            CandidateId = candidateId,
            RoundNumber = round,
            InterviewerUserId = dto.InterviewerUserId,
            ScheduledAt = dto.ScheduledAt,
            Score = scoreValidation.OverallScore ?? dto.Score,
            Feedback = dto.Feedback?.Trim(),
            Result = result,
            CreatedAt = DateTime.UtcNow
        };

        _db.CandidateInterviews.Add(interview);
        foreach (var criterion in scoreValidation.Scores)
            interview.Criteria.Add(criterion);

        // Tự động cập nhật PipelineStage của ứng viên nếu phù hợp
        if (candidate.PipelineStage == "NEW" || candidate.PipelineStage == "SCREENING")
        {
            candidate.PipelineStage = round == 1 ? "INTERVIEW_1" : "INTERVIEW_2";
            candidate.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log("CandidateInterview", interview.Id, "Create", new { candidateId, round, result });

        return Ok(new { message = "Thêm vòng phỏng vấn thành công.", id = interview.Id });
    }

    [HttpPut("{candidateId}/interviews/{interviewId}")]
    public async Task<IActionResult> UpdateInterview(int candidateId, int interviewId, [FromBody] CreateInterviewDto dto, CancellationToken ct)
    {
        _access.EnsureHR();

        var interview = await _db.CandidateInterviews.FirstOrDefaultAsync(i => i.Id == interviewId && i.CandidateId == candidateId, ct);
        if (interview == null) return NotFound(new { message = "Vòng phỏng vấn không tồn tại." });

        var candidate = await _db.Candidates.FirstOrDefaultAsync(c => c.Id == candidateId, ct);
        if (candidate != null) await _access.EnsureCompanyAsync(candidate.CompanyId, ct);

        var result = string.IsNullOrWhiteSpace(dto.Result) ? "PENDING" : dto.Result.Trim().ToUpper();
        if (!new[] { "PASS", "FAIL", "PENDING" }.Contains(result)) result = "PENDING";
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });
        var scoreValidation = await ValidateInterviewCriteria(candidate, dto.Criteria, ct);
        if (scoreValidation.Error != null) return BadRequest(new { message = scoreValidation.Error });

        interview.RoundNumber = dto.RoundNumber > 0 ? dto.RoundNumber : interview.RoundNumber;
        interview.InterviewerUserId = dto.InterviewerUserId;
        interview.ScheduledAt = dto.ScheduledAt;
        interview.Score = scoreValidation.OverallScore ?? dto.Score;
        interview.Feedback = dto.Feedback?.Trim();
        interview.Result = result;
        var priorScores = await _db.CandidateInterviewScores.Where(score => score.InterviewId == interview.Id).ToListAsync(ct);
        _db.CandidateInterviewScores.RemoveRange(priorScores);
        foreach (var criterion in scoreValidation.Scores)
        {
            criterion.InterviewId = interview.Id;
            _db.CandidateInterviewScores.Add(criterion);
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log("CandidateInterview", interview.Id, "Update", new { candidateId, interview.RoundNumber, result });

        return Ok(new { message = "Cập nhật vòng phỏng vấn thành công." });
    }

    [HttpDelete("{candidateId}/interviews/{interviewId}")]
    public async Task<IActionResult> DeleteInterview(int candidateId, int interviewId, CancellationToken ct)
    {
        _access.EnsureHR();

        var interview = await _db.CandidateInterviews.FirstOrDefaultAsync(i => i.Id == interviewId && i.CandidateId == candidateId, ct);
        if (interview == null) return NotFound(new { message = "Vòng phỏng vấn không tồn tại." });

        _db.CandidateInterviews.Remove(interview);
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã xóa vòng phỏng vấn." });
    }

    // =========================================================================
    // 3. TRANSACTION 1-CLICK CONVERT CANDIDATE -> EMPLOYEE
    // =========================================================================

    [HttpGet("{id}/suggest-code")]
    public async Task<IActionResult> SuggestEmployeeCode(int id, CancellationToken ct)
    {
        _access.EnsureHR();

        var candidate = await _db.Candidates.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(candidate.CompanyId, ct);

        var suggestedCode = await GenerateNextEmployeeCodeAsync(candidate.CompanyId, ct);

        return Ok(new
        {
            candidateId = candidate.Id,
            fullName = candidate.FullName,
            companyId = candidate.CompanyId,
            suggestedCode,
            positionTitle = candidate.PositionTitle
        });
    }

    [HttpPost("{id}/convert-to-employee")]
    public async Task<IActionResult> ConvertToEmployee(int id, [FromBody] ConvertToEmployeeDto dto, CancellationToken ct)
    {
        _access.EnsureHR();

        var candidate = await _db.Candidates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (candidate == null) return NotFound(new { message = "Ứng viên không tồn tại." });

        await _access.EnsureCompanyAsync(candidate.CompanyId, ct);

        if (candidate.ConvertedEmployeeId.HasValue)
        {
            return BadRequest(new { message = $"Ứng viên này đã được chuyển đổi thành Nhân viên (ID: {candidate.ConvertedEmployeeId.Value}). Không thể chuyển đổi lại." });
        }

        // 1. Xác định mã nhân viên (EmployeeCode)
        string empCode = dto.EmployeeCode?.Trim().ToUpper() ?? "";
        if (string.IsNullOrWhiteSpace(empCode))
        {
            empCode = await GenerateNextEmployeeCodeAsync(candidate.CompanyId, ct);
        }

        var codeExists = await _db.Employees.AnyAsync(e => e.CompanyId == candidate.CompanyId && e.EmployeeCode == empCode, ct);
        if (codeExists)
        {
            return BadRequest(new { message = $"Mã nhân viên '{empCode}' đã tồn tại trong cơ sở này. Vui lòng chọn mã khác." });
        }

        // 2. Xác định nhóm nhân viên (EmployeeGroup)
        int groupId = dto.GroupId ?? 0;
        if (groupId <= 0)
        {
            var defGroup = await _db.EmployeeGroups.FirstOrDefaultAsync(g => g.CompanyId == candidate.CompanyId && g.IsDefault, ct)
                        ?? await _db.EmployeeGroups.FirstOrDefaultAsync(g => g.CompanyId == candidate.CompanyId, ct);
            if (defGroup != null)
            {
                groupId = defGroup.Id;
            }
            else
            {
                var newGroup = new EmployeeGroup
                {
                    CompanyId = candidate.CompanyId,
                    Code = "STANDARD",
                    Name = "Khối Nhân Viên Tiêu Chuẩn",
                    IsDefault = true
                };
                _db.EmployeeGroups.Add(newGroup);
                await _db.SaveChangesAsync(ct);
                groupId = newGroup.Id;
            }
        }

        var candidatePosition = candidate.PositionId.HasValue
            ? await _db.JobPositions.AsNoTracking()
                .FirstOrDefaultAsync(position =>
                    position.Id == candidate.PositionId.Value &&
                    position.CompanyId == candidate.CompanyId &&
                    position.IsActive, ct)
            : null;
        if (candidate.PositionId.HasValue && candidatePosition == null)
            return BadRequest(new { message = "Vị trí ứng tuyển không còn hợp lệ. Hãy cập nhật vị trí trước khi tiếp nhận." });
        if (candidatePosition != null && dto.DepartmentId.HasValue && dto.DepartmentId.Value != candidatePosition.DepartmentId)
            return BadRequest(new { message = "Bộ phận tiếp nhận phải khớp với bộ phận của vị trí ứng tuyển." });

        // 3. Xác định bộ phận (Department)
        int? deptId = candidatePosition?.DepartmentId ?? dto.DepartmentId;

        var startDate = dto.StartDate ?? DateTime.Today;

        // BẮT ĐẦU TRANSACTION ĐẢM BẢO TÍNH TOÀN VẸN
        using var transaction = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            // 4. Tạo bản ghi Employee
            var employee = new Employee
            {
                CompanyId = candidate.CompanyId,
                EmployeeCode = empCode,
                FullName = candidate.FullName,
                DepartmentId = deptId,
                GroupId = groupId,
                PositionId = candidatePosition?.Id,
                PositionTitle = candidatePosition?.Title ?? candidate.PositionTitle,
                ManagerId = dto.ManagerId,
                StartDate = startDate,
                EmploymentStatus = "PROBATION",
                EmployeeType = "STANDARD",
                AttendanceSource = "APP",
                CreatedAt = DateTime.Now
            };

            _db.Employees.Add(employee);
            await _db.SaveChangesAsync(ct);

            // 5. Tạo bản ghi Hồ sơ nhân sự 360 (EmployeeProfiles)
            var profile = new EmployeeProfile
            {
                EmployeeId = employee.Id,
                Gender = candidate.Gender,
                DateOfBirth = candidate.DateOfBirth,
                EmergencyContactPhone = candidate.Phone,
                AvatarUrl = null,
                UpdatedAt = DateTime.UtcNow
            };
            _db.EmployeeProfiles.Add(profile);

            // 6. Khởi tạo Quỹ phép năm (LeaveFunds) cho năm hiện tại
            var year = (short)startDate.Year;
            var hasFund = await _db.LeaveFunds.AnyAsync(f => f.EmployeeId == employee.Id && f.Year == year, ct);
            if (!hasFund)
            {
                _db.LeaveFunds.Add(new LeaveFund
                {
                    EmployeeId = employee.Id,
                    Year = year,
                    AnnualOpening = 0m,
                    CarryOpening = 0m,
                    CompOpening = 0m
                });
            }

            // 7. Tạo tài khoản đăng nhập (Users)
            var baseUsername = empCode.ToLowerInvariant();
            var username = baseUsername;
            int counter = 1;
            while (await _db.Users.AnyAsync(u => u.Username == username, ct))
            {
                username = $"{baseUsername}_{counter++}";
            }

            var rawPassword = string.IsNullOrWhiteSpace(dto.DefaultPassword)
                ? GenerateTemporaryPassword()
                : dto.DefaultPassword.Trim();
            var user = new User
            {
                Username = username,
                FullName = employee.FullName,
                EmployeeCode = employee.EmployeeCode,
                PasswordHash = _passwordService.HashPassword(rawPassword),
                Role = Roles.Employee,
                IsActive = true,
                MustChangePassword = true,
                CreatedAt = DateTime.Now
            };
            user.Companies.Add(new UserCompany
            {
                CompanyId = candidate.CompanyId
            });

            _db.Users.Add(user);
            await _db.SaveChangesAsync(ct);

            // 8. Ghi nhận quá trình công tác (CareerHistories) sự kiện ONBOARDING
            var career = new CareerHistory
            {
                EmployeeId = employee.Id,
                EventType = "ONBOARDING",
                EffectiveDate = startDate,
                ToCompanyId = employee.CompanyId,
                ToPositionTitle = employee.PositionTitle,
                Description = $"Tiếp nhận nhân sự mới từ tuyển dụng ứng viên #{candidate.Id} ({candidate.FullName}).",
                CreatedByUserId = _access.User.UserId(),
                CreatedAt = DateTime.UtcNow
            };
            _db.CareerHistories.Add(career);

            // 9. Cập nhật hồ sơ ứng viên
            candidate.ConvertedEmployeeId = employee.Id;
            candidate.PipelineStage = "HIRED";
            candidate.UpdatedAt = DateTime.UtcNow;

            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            _audit.Log("Candidate", candidate.Id, "ConvertToEmployee", new
            {
                candidate.Id,
                EmployeeId = employee.Id,
                EmployeeCode = employee.EmployeeCode,
                Username = user.Username
            });

            return Ok(new
            {
                message = $"Chuyển đổi thành công! Đã tạo nhân viên {employee.FullName} ({employee.EmployeeCode}) và tài khoản @{user.Username}.",
                employeeId = employee.Id,
                employeeCode = employee.EmployeeCode,
                userId = user.Id,
                username = user.Username,
                defaultPassword = rawPassword
            });
        }
        catch (Exception ex)
        {
            await transaction.RollbackAsync(ct);
            return StatusCode(500, new { message = "Lỗi trong quá trình chuyển đổi ứng viên sang nhân sự: " + ex.Message });
        }
    }

    private static string GenerateTemporaryPassword() =>
        Convert.ToHexString(RandomNumberGenerator.GetBytes(24));

    private Task<JobPosition?> GetCandidatePosition(int companyId, int? positionId, CancellationToken ct)
    {
        if (!positionId.HasValue) return Task.FromResult<JobPosition?>(null);
        return _db.JobPositions.AsNoTracking()
            .FirstOrDefaultAsync(position => position.Id == positionId.Value && position.CompanyId == companyId && position.IsActive, ct);
    }

    private async Task<(decimal? OverallScore, List<CandidateInterviewScore> Scores, string? Error)> ValidateInterviewCriteria(
        Candidate candidate,
        List<InterviewCriterionDto>? criteria,
        CancellationToken ct)
    {
        var savedScores = new List<CandidateInterviewScore>();
        if (criteria == null || criteria.Count == 0) return (null, savedScores, null);

        var requirementIds = criteria
            .Where(item => item.RequirementItemId.HasValue)
            .Select(item => item.RequirementItemId!.Value)
            .ToList();
        if (requirementIds.Distinct().Count() != requirementIds.Count)
            return (null, savedScores, "Không thể chấm lặp cùng một yêu cầu công việc.");

        if (requirementIds.Count > 0)
        {
            if (!candidate.PositionId.HasValue)
                return (null, savedScores, "Ứng viên chưa được liên kết với vị trí công việc.");
            var position = await _db.JobPositions.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == candidate.PositionId.Value && item.CompanyId == candidate.CompanyId, ct);
            if (position == null) return (null, savedScores, "Vị trí ứng tuyển không hợp lệ.");
            var profileIds = await _db.PositionRequirementProfiles.AsNoTracking()
                .Where(profile => profile.CompanyId == candidate.CompanyId &&
                    profile.DepartmentId == position.DepartmentId &&
                    profile.IsActive &&
                    (profile.PositionId == null || profile.PositionId == position.Id))
                .Select(profile => profile.Id)
                .ToListAsync(ct);
            var validRequirementIds = await _db.PositionRequirementItems.AsNoTracking()
                .Where(item => profileIds.Contains(item.ProfileId) &&
                    item.IsActive && item.PriorityLevel == "CORE" &&
                    requirementIds.Contains(item.Id))
                .Select(item => item.Id)
                .ToListAsync(ct);
            if (validRequirementIds.Count != requirementIds.Count)
                return (null, savedScores, "Một hoặc nhiều tiêu chí không thuộc khung CORE của vị trí ứng tuyển.");
        }

        foreach (var criterion in criteria)
        {
            var title = Text.Required(criterion.CriterionTitle, "Tiêu chí phỏng vấn", 250).Trim();
            if (!criterion.Score.HasValue || criterion.Score < 1 || criterion.Score > 10)
                return (null, savedScores, $"Tiêu chí '{title}' phải được chấm từ 1 đến 10.");
            savedScores.Add(new CandidateInterviewScore
            {
                RequirementItemId = criterion.RequirementItemId,
                CriterionTitle = title,
                Score = criterion.Score.Value,
                Feedback = Text.Clean(criterion.Feedback, 500)
            });
        }

        return (Math.Round(savedScores.Average(item => item.Score), 2), savedScores, null);
    }

    private async Task<string> GenerateNextEmployeeCodeAsync(int companyId, CancellationToken ct)
    {
        var existingCodes = await _db.Employees.AsNoTracking()
            .Where(e => e.CompanyId == companyId)
            .Select(e => e.EmployeeCode)
            .ToListAsync(ct);

        int maxNum = 0;
        foreach (var c in existingCodes)
        {
            var match = Regex.Match(c, @"^NV(\d+)$", RegexOptions.IgnoreCase);
            if (match.Success && int.TryParse(match.Groups[1].Value, out int n))
            {
                if (n > maxNum) maxNum = n;
            }
        }

        int nextNum = maxNum + 1;
        string nextCode = $"NV{nextNum:D2}";

        while (existingCodes.Contains(nextCode, StringComparer.OrdinalIgnoreCase))
        {
            nextNum++;
            nextCode = $"NV{nextNum:D2}";
        }

        return nextCode;
    }
}
