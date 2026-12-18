using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class TrainingSystemTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("TrainingTest_" + Guid.NewGuid())
            .Options;
        return new AppDbContext(options);
    }

    private static (AccessService Access, HttpContextAccessor Http) CreateAccess(
        AppDbContext db,
        int userId,
        string role,
        string employeeCode = "")
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, "user_" + userId),
            new(ClaimTypes.Role, role),
            new("EmployeeCode", employeeCode)
        };
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, accessor), accessor);
    }

    private static async Task SeedOrgAsync(AppDbContext db)
    {
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Superbrain HQ", IsActive = true });
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Kinh Doanh" },
            new Department { Id = 20, CompanyId = 1, Name = "Dao Tao" }
        );
        db.JobPositions.AddRange(
            new JobPosition { Id = 100, CompanyId = 1, DepartmentId = 10, Code = "TP_KD", Title = "Truong Phong KD" },
            new JobPosition { Id = 101, CompanyId = 1, DepartmentId = 10, ParentPositionId = 100, Code = "NV_KD", Title = "Nhan Vien KD" },
            new JobPosition { Id = 201, CompanyId = 1, DepartmentId = 20, Code = "GV", Title = "Giao Vien" }
        );
        db.Employees.AddRange(
            new Employee { Id = 1000, CompanyId = 1, EmployeeCode = "MGR-KD", FullName = "Manager KD", DepartmentId = 10, PositionId = 100, StartDate = DateTime.Today.AddYears(-1) },
            new Employee { Id = 1001, CompanyId = 1, EmployeeCode = "EMP-KD", FullName = "Staff KD", DepartmentId = 10, PositionId = 101, StartDate = DateTime.Today.AddMonths(-3) },
            new Employee { Id = 1002, CompanyId = 1, EmployeeCode = "EMP-GV", FullName = "Teacher", DepartmentId = 20, PositionId = 201, StartDate = DateTime.Today.AddMonths(-2) }
        );
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task MatrixMatching_LoadsDistinctDocumentsAndQuiz_AndHidesCorrectOption()
    {
        using var db = CreateInMemoryDb();
        await SeedOrgAsync(db);

        // 1. All-All doc
        db.TrainingDocuments.Add(new TrainingDocument
        {
            Id = 1,
            CompanyId = 1,
            Title = "Noi quy chung",
            FileUrl = "/storage/TrainingFiles/policy.pdf",
            CreatedByUserId = 1,
            Targets = new List<TrainingDocumentTarget>
            {
                new() { DepartmentId = null, PositionId = null },
                new() { DepartmentId = 10, PositionId = null } // Overlapping target must still yield DISTINCT 1 doc
            }
        });
        // 2. Dept 20 only doc (should NOT appear for EMP-KD)
        db.TrainingDocuments.Add(new TrainingDocument
        {
            Id = 2,
            CompanyId = 1,
            Title = "Giao an Dao tao",
            FileUrl = "/storage/TrainingFiles/gv.pdf",
            CreatedByUserId = 1,
            Targets = new List<TrainingDocumentTarget> { new() { DepartmentId = 20, PositionId = null } }
        });

        // Quiz questions
        db.TrainingQuestions.AddRange(
            new TrainingQuestion
            {
                Id = 11,
                CompanyId = 1,
                QuestionText = "Cau hoi chung?",
                OptionsJson = TrainingHelper.SerializeOptions(new[]
                {
                    new TrainingOptionDto { Key = "A", Text = "Dung" },
                    new TrainingOptionDto { Key = "B", Text = "Sai" }
                }),
                CorrectOptionKey = "A",
                Explanation = "Giai thich bi mat",
                CreatedByUserId = 1,
                Targets = new List<TrainingQuestionTarget> { new() { DepartmentId = null, PositionId = null } }
            },
            new TrainingQuestion
            {
                Id = 12,
                CompanyId = 1,
                QuestionText = "Cau hoi rieng NV KD?",
                OptionsJson = TrainingHelper.SerializeOptions(new[]
                {
                    new TrainingOptionDto { Key = "A", Text = "Chon A" },
                    new TrainingOptionDto { Key = "B", Text = "Chon B" }
                }),
                CorrectOptionKey = "B",
                Explanation = "Bi mat KD",
                CreatedByUserId = 1,
                Targets = new List<TrainingQuestionTarget> { new() { DepartmentId = 10, PositionId = 101 } }
            }
        );
        await db.SaveChangesAsync();

        var (access, _) = CreateAccess(db, 9001, Roles.Employee, "EMP-KD");
        var ess = new EssTrainingController(db, access);

        // Documents check
        var docsRes = Assert.IsType<OkObjectResult>(await ess.GetMyDocuments(CancellationToken.None));
        var docsJson = JsonSerializer.Serialize(docsRes.Value);
        using (var jdoc = JsonDocument.Parse(docsJson))
        {
            Assert.Equal(1, jdoc.RootElement.GetArrayLength());
            Assert.Equal("Noi quy chung", jdoc.RootElement[0].GetProperty("Title").GetString());
        }

        // Quiz check: 2 questions, NO CorrectOptionKey / Explanation exposed
        var quizRes = Assert.IsType<OkObjectResult>(await ess.GetMyQuiz(CancellationToken.None));
        var quizJson = JsonSerializer.Serialize(quizRes.Value);
        Assert.DoesNotContain("CorrectOptionKey", quizJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Giai thich bi mat", quizJson);
    }

    [Fact]
    public async Task SubmitQuiz_GradesAndUpsertsSingleLastResultPerEmployee()
    {
        using var db = CreateInMemoryDb();
        await SeedOrgAsync(db);

        db.TrainingQuestions.AddRange(
            new TrainingQuestion
            {
                Id = 21,
                CompanyId = 1,
                QuestionText = "Q1",
                OptionsJson = "[{\"key\":\"A\",\"text\":\"1\"},{\"key\":\"B\",\"text\":\"2\"}]",
                CorrectOptionKey = "A",
                CreatedByUserId = 1,
                Targets = new List<TrainingQuestionTarget> { new() { DepartmentId = null, PositionId = null } }
            },
            new TrainingQuestion
            {
                Id = 22,
                CompanyId = 1,
                QuestionText = "Q2",
                OptionsJson = "[{\"key\":\"A\",\"text\":\"1\"},{\"key\":\"B\",\"text\":\"2\"}]",
                CorrectOptionKey = "B",
                CreatedByUserId = 1,
                Targets = new List<TrainingQuestionTarget> { new() { DepartmentId = null, PositionId = null } }
            }
        );
        await db.SaveChangesAsync();

        var (access, _) = CreateAccess(db, 9001, Roles.Employee, "EMP-KD");
        var ess = new EssTrainingController(db, access);

        // Attempt 1: 1/2 = 50%
        var res1 = Assert.IsType<OkObjectResult>(await ess.SubmitQuiz(new EssTrainingController.SubmitQuizDto
        {
            Answers = new()
            {
                new() { QuestionId = 21, SelectedOptionKey = "A" },
                new() { QuestionId = 22, SelectedOptionKey = "A" }
            }
        }, CancellationToken.None));

        using (var d1 = JsonDocument.Parse(JsonSerializer.Serialize(res1.Value)))
        {
            Assert.Equal(50m, d1.RootElement.GetProperty("scorePercent").GetDecimal());
            Assert.Equal(1, d1.RootElement.GetProperty("attemptCount").GetInt32());
        }

        // Attempt 2: 2/2 = 100% -> overwrites same row, AttemptCount = 2
        var res2 = Assert.IsType<OkObjectResult>(await ess.SubmitQuiz(new EssTrainingController.SubmitQuizDto
        {
            Answers = new()
            {
                new() { QuestionId = 21, SelectedOptionKey = "A" },
                new() { QuestionId = 22, SelectedOptionKey = "B" }
            }
        }, CancellationToken.None));

        using (var d2 = JsonDocument.Parse(JsonSerializer.Serialize(res2.Value)))
        {
            Assert.Equal(100m, d2.RootElement.GetProperty("scorePercent").GetDecimal());
            Assert.Equal(2, d2.RootElement.GetProperty("attemptCount").GetInt32());
        }

        var rows = await db.TrainingQuizResults.Where(r => r.EmployeeId == 1001).ToListAsync();
        Assert.Single(rows);
        Assert.Equal(100m, rows[0].ScorePercent);
        Assert.Equal(2, rows[0].AttemptCount);
    }

    [Fact]
    public async Task DepartmentManager_CannotCreateDocumentForOtherDepartment()
    {
        using var db = CreateInMemoryDb();
        await SeedOrgAsync(db);

        var (access, http) = CreateAccess(db, 9000, Roles.Employee, "MGR-KD");
        var ctrl = new TrainingController(db, access, new AuditService(db, http));

        // Manager tries to pass PositionId 201 (belongs to Dept 20) -> Forbidden
        await Assert.ThrowsAsync<AppException>(() => ctrl.CreateDocument(new TrainingController.SaveDocumentDto
        {
            CompanyId = 1,
            Title = "Invalid Cross Dept",
            FileUrl = "/storage/TrainingFiles/a.pdf",
            Targets = new() { new TrainingTargetDto { DepartmentId = 20, PositionId = 201 } }
        }, CancellationToken.None));
    }
}
