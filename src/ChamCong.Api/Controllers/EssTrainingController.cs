using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/ess/training")]
[Authorize]
public class EssTrainingController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public EssTrainingController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    public class SubmitQuizAnswerDto
    {
        public int QuestionId { get; set; }
        public string SelectedOptionKey { get; set; } = "";
    }

    public class SubmitQuizDto
    {
        public List<SubmitQuizAnswerDto> Answers { get; set; } = new();
    }

    private async Task<Employee> RequireCurrentEmployeeAsync(CancellationToken ct)
    {
        var emp = await _access.GetCurrentEmployeeAsync(ct);
        if (emp == null)
            throw AppException.NotFound("Không tìm thấy hồ sơ nhân viên đang hoạt động.");
        return emp;
    }

    // =========================================================================
    // 1. TÀI LIỆU ĐÀO TẠO ÁP DỤNG CHO NHÂN VIÊN
    // =========================================================================

    [HttpGet("documents")]
    public async Task<IActionResult> GetMyDocuments(CancellationToken ct)
    {
        var emp = await RequireCurrentEmployeeAsync(ct);

        var docs = await _db.TrainingDocuments.AsNoTracking()
            .Include(d => d.Targets)
            .Where(d => d.CompanyId == emp.CompanyId)
            .OrderByDescending(d => d.IsMandatory)
            .ThenByDescending(d => d.UpdatedAt)
            .ToListAsync(ct);

        var matchedDocs = docs
            .Where(d => TrainingHelper.MatchesAnyTarget(
                d.Targets.Select(t => (t.DepartmentId, t.PositionId)),
                emp.DepartmentId,
                emp.PositionId))
            .ToList();

        var docIds = matchedDocs.Select(d => d.Id).ToList();
        var views = await _db.TrainingDocumentViews.AsNoTracking()
            .Where(v => v.EmployeeId == emp.Id && docIds.Contains(v.DocumentId))
            .ToDictionaryAsync(v => v.DocumentId, ct);

        return Ok(matchedDocs.Select(d =>
        {
            views.TryGetValue(d.Id, out var view);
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
                d.CreatedAt,
                d.UpdatedAt,
                isViewed = view != null,
                firstViewedAt = view?.FirstViewedAt,
                lastViewedAt = view?.LastViewedAt
            };
        }));
    }

    [HttpPost("documents/{id:int}/view")]
    public async Task<IActionResult> MarkDocumentViewed(int id, CancellationToken ct)
    {
        var emp = await RequireCurrentEmployeeAsync(ct);

        var doc = await _db.TrainingDocuments.AsNoTracking()
            .Include(d => d.Targets)
            .FirstOrDefaultAsync(d => d.Id == id && d.CompanyId == emp.CompanyId, ct);

        if (doc == null)
            return NotFound(new { message = "Không tìm thấy tài liệu đào tạo." });

        if (!TrainingHelper.MatchesAnyTarget(
            doc.Targets.Select(t => (t.DepartmentId, t.PositionId)),
            emp.DepartmentId,
            emp.PositionId))
        {
            return StatusCode(403, new { message = "Tài liệu này không thuộc phạm vi phân quyền của bạn." });
        }

        var now = DateTime.Now;
        var existing = await _db.TrainingDocumentViews
            .FirstOrDefaultAsync(v => v.DocumentId == id && v.EmployeeId == emp.Id, ct);

        if (existing == null)
        {
            existing = new TrainingDocumentView
            {
                DocumentId = id,
                EmployeeId = emp.Id,
                FirstViewedAt = now,
                LastViewedAt = now
            };
            _db.TrainingDocumentViews.Add(existing);
        }
        else
        {
            existing.LastViewedAt = now;
        }

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            documentId = id,
            isViewed = true,
            firstViewedAt = existing.FirstViewedAt,
            lastViewedAt = existing.LastViewedAt
        });
    }

    // =========================================================================
    // 2. BÀI TEST TRẮC NGHIỆM (QUIZ) & CHẤM ĐIỂM UPSERT
    // =========================================================================

    [HttpGet("quiz")]
    public async Task<IActionResult> GetMyQuiz(CancellationToken ct)
    {
        var emp = await RequireCurrentEmployeeAsync(ct);

        var questions = await _db.TrainingQuestions.AsNoTracking()
            .Include(q => q.Targets)
            .Where(q => q.CompanyId == emp.CompanyId && q.IsActive)
            .OrderBy(q => q.Id)
            .ToListAsync(ct);

        var matchedQuestions = questions
            .Where(q => TrainingHelper.MatchesAnyTarget(
                q.Targets.Select(t => (t.DepartmentId, t.PositionId)),
                emp.DepartmentId,
                emp.PositionId))
            .ToList();

        var docIds = matchedQuestions
            .Where(q => q.DocumentId.HasValue)
            .Select(q => q.DocumentId!.Value)
            .Distinct()
            .ToList();

        var docMap = docIds.Count > 0
            ? await _db.TrainingDocuments.AsNoTracking()
                .Where(d => docIds.Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.Title, ct)
            : new Dictionary<int, string>();

        var lastResult = await _db.TrainingQuizResults.AsNoTracking()
            .FirstOrDefaultAsync(r => r.EmployeeId == emp.Id, ct);

        return Ok(new
        {
            totalQuestions = matchedQuestions.Count,
            // Tuyệt đối KHÔNG trả về CorrectOptionKey và Explanation trước khi nộp bài
            questions = matchedQuestions.Select(q => new
            {
                q.Id,
                q.DocumentId,
                documentTitle = q.DocumentId.HasValue ? docMap.GetValueOrDefault(q.DocumentId.Value) : null,
                q.QuestionText,
                options = TrainingHelper.ParseOptions(q.OptionsJson)
            }),
            lastResult = lastResult == null ? null : new
            {
                lastResult.TotalQuestions,
                lastResult.CorrectCount,
                lastResult.ScorePercent,
                lastResult.AttemptCount,
                lastResult.SubmittedAt
            }
        });
    }

    [HttpPost("quiz/submit")]
    public async Task<IActionResult> SubmitQuiz([FromBody] SubmitQuizDto dto, CancellationToken ct)
    {
        var emp = await RequireCurrentEmployeeAsync(ct);

        var questions = await _db.TrainingQuestions.AsNoTracking()
            .Include(q => q.Targets)
            .Where(q => q.CompanyId == emp.CompanyId && q.IsActive)
            .OrderBy(q => q.Id)
            .ToListAsync(ct);

        var matchedQuestions = questions
            .Where(q => TrainingHelper.MatchesAnyTarget(
                q.Targets.Select(t => (t.DepartmentId, t.PositionId)),
                emp.DepartmentId,
                emp.PositionId))
            .ToList();

        if (matchedQuestions.Count == 0)
            return BadRequest(new { message = "Hiện chưa có câu hỏi trắc nghiệm nào được giao cho vị trí của bạn." });

        var answerMap = (dto?.Answers ?? new List<SubmitQuizAnswerDto>())
            .GroupBy(a => a.QuestionId)
            .ToDictionary(g => g.Key, g => (g.Last().SelectedOptionKey ?? "").Trim().ToUpperInvariant());

        int correctCount = 0;
        var details = new List<object>();
        var savedAnswers = new List<object>();

        foreach (var q in matchedQuestions)
        {
            answerMap.TryGetValue(q.Id, out var selectedKey);
            selectedKey ??= "";
            var correctKey = (q.CorrectOptionKey ?? "").Trim().ToUpperInvariant();
            var isCorrect = !string.IsNullOrEmpty(selectedKey) && selectedKey == correctKey;
            if (isCorrect) correctCount++;

            savedAnswers.Add(new
            {
                questionId = q.Id,
                selectedOptionKey = selectedKey,
                correctOptionKey = correctKey,
                isCorrect
            });

            details.Add(new
            {
                questionId = q.Id,
                q.QuestionText,
                options = TrainingHelper.ParseOptions(q.OptionsJson),
                selectedOptionKey = selectedKey,
                correctOptionKey = correctKey,
                isCorrect,
                q.Explanation
            });
        }

        int totalQuestions = matchedQuestions.Count;
        decimal scorePercent = Math.Round((decimal)correctCount * 100m / totalQuestions, 2);
        var now = DateTime.Now;
        var answersJson = JsonSerializer.Serialize(savedAnswers);

        // UPSERT: Mỗi nhân viên chỉ lưu đúng 1 kết quả lần làm cuối cùng (UNIQUE EmployeeId)
        var existingResult = await _db.TrainingQuizResults
            .FirstOrDefaultAsync(r => r.EmployeeId == emp.Id, ct);

        if (existingResult == null)
        {
            existingResult = new TrainingQuizResult
            {
                CompanyId = emp.CompanyId,
                EmployeeId = emp.Id,
                TotalQuestions = totalQuestions,
                CorrectCount = correctCount,
                ScorePercent = scorePercent,
                AttemptCount = 1,
                LastAnswersJson = answersJson,
                SubmittedAt = now
            };
            _db.TrainingQuizResults.Add(existingResult);
        }
        else
        {
            existingResult.CompanyId = emp.CompanyId;
            existingResult.TotalQuestions = totalQuestions;
            existingResult.CorrectCount = correctCount;
            existingResult.ScorePercent = scorePercent;
            existingResult.AttemptCount += 1;
            existingResult.LastAnswersJson = answersJson;
            existingResult.SubmittedAt = now;
        }

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            message = "Đã nộp bài và cập nhật kết quả lần làm cuối cùng.",
            totalQuestions,
            correctCount,
            scorePercent,
            attemptCount = existingResult.AttemptCount,
            submittedAt = existingResult.SubmittedAt,
            details
        });
    }
}
