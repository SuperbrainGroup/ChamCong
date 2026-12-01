using System.Security.Claims;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class TestHttpContextAccessor : IHttpContextAccessor
{
    public HttpContext? HttpContext { get; set; }
}

public class TestWebHostEnvironment : IWebHostEnvironment
{
    public string EnvironmentName { get; set; } = "Development";
    public string ApplicationName { get; set; } = "ChamCong.Api";
    public string WebRootPath { get; set; } = AppDomain.CurrentDomain.BaseDirectory;
    public Microsoft.Extensions.FileProviders.IFileProvider WebRootFileProvider { get; set; } = null!;
    public string ContentRootPath { get; set; } = AppDomain.CurrentDomain.BaseDirectory;
    public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = null!;
}

public class HrmPrompt01And02Tests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        var db = new AppDbContext(options);
        db.Database.EnsureCreated();
        return db;
    }

    private static (AccessService Access, IHttpContextAccessor Http) CreateAccessService(
        AppDbContext db,
        int userId = 999,
        string role = Roles.HR,
        int companyId = 1)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User { Id = userId, Username = "test_hr", FullName = "HR Test User", Role = role });
            db.SaveChanges();
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, "test_hr"),
            new(ClaimTypes.Role, role)
        };
        var identity = new ClaimsIdentity(claims, "TestAuth");
        var principal = new ClaimsPrincipal(identity);

        var context = new DefaultHttpContext { User = principal };
        var httpAccessor = new TestHttpContextAccessor { HttpContext = context };

        if (!db.UserCompanies.Any(uc => uc.UserId == userId && uc.CompanyId == companyId))
        {
            db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = companyId });
            db.SaveChanges();
        }

        return (new AccessService(db, httpAccessor), httpAccessor);
    }

    private static AuditService CreateAuditService(AppDbContext db, IHttpContextAccessor http)
    {
        return new AuditService(db, http);
    }

    [Fact]
    public async Task Candidate_Create_UpdateStage_AndInterviews_WorkProperly()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var passwordService = new PasswordService();
        var env = new TestWebHostEnvironment();

        var controller = new CandidatesController(db, access, audit, passwordService, env);

        // 1. Tạo ứng viên
        var candDto = new CandidatesController.CreateCandidateDto(
            CompanyId: 1,
            PositionTitle: "Quản lý cơ sở",
            FullName: "Lê Thu Hà",
            Phone: "0987654321",
            Email: "thuha@gmail.com",
            Gender: "Nữ",
            DateOfBirth: new DateTime(1996, 5, 15),
            Source: "TopCV",
            CvFilePath: "/storage/CandidateCvs/cv_thuha.pdf",
            ExpectedSalary: 12000000m,
            PipelineStage: "NEW",
            Tags: "Quản lý cơ sở, Tiếng Anh"
        );

        var createRes = await controller.Create(candDto, CancellationToken.None);
        Assert.IsType<OkObjectResult>(createRes);

        var cand = await db.Candidates.FirstAsync(c => c.Phone == "0987654321");
        Assert.Equal("NEW", cand.PipelineStage);
        Assert.Equal("Quản lý cơ sở", cand.PositionTitle);

        // 2. Thêm vòng phỏng vấn 1
        var interview1 = new CandidatesController.CreateInterviewDto(
            RoundNumber: 1,
            InterviewerUserId: 1,
            ScheduledAt: DateTime.UtcNow.AddDays(1),
            Score: 8.5m,
            Feedback: "Ứng viên giao tiếp tốt, tự tin",
            Result: "PASS"
        );
        var intRes = await controller.CreateInterview(cand.Id, interview1, CancellationToken.None);
        Assert.IsType<OkObjectResult>(intRes);

        // Pipeline stage tự động cập nhật sang INTERVIEW_1
        var updatedCand = await db.Candidates.FindAsync(cand.Id);
        Assert.Equal("INTERVIEW_1", updatedCand!.PipelineStage);

        // 3. Đổi stage nhanh sang HIRED
        var stageRes = await controller.UpdateStage(cand.Id, new CandidatesController.UpdateStageDto("HIRED"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(stageRes);
        Assert.Equal("HIRED", updatedCand.PipelineStage);
    }

    [Fact]
    public async Task Candidate_1ClickConvert_CreatesEmployeeProfileUserFundAndCareerHistory()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.EmployeeGroups.Add(new EmployeeGroup { Id = 1, CompanyId = 1, Code = "STANDARD", Name = "Khối Tiêu Chuẩn", IsDefault = true });
        db.Departments.Add(new Department { Id = 3, CompanyId = 1, Name = "Bộ Phận Tuyển Sinh" });

        // Ứng viên trúng tuyển
        var candidate = new Candidate
        {
            Id = 100,
            CompanyId = 1,
            PositionTitle = "Chuyên viên Tuyển Sinh",
            FullName = "Phạm Văn Minh",
            Phone = "0909123456",
            Email = "minh.pham@gmail.com",
            Gender = "Nam",
            DateOfBirth = new DateTime(1998, 8, 20),
            PipelineStage = "HIRED",
            CreatedAt = DateTime.UtcNow
        };
        db.Candidates.Add(candidate);

        // Thêm một nhân viên hiện có để kiểm tra tự sinh mã NV tiếp theo
        db.Employees.Add(new Employee { Id = 10, CompanyId = 1, EmployeeCode = "NV01", FullName = "Nhân viên cũ" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var passwordService = new PasswordService();
        var env = new TestWebHostEnvironment();

        var controller = new CandidatesController(db, access, audit, passwordService, env);

        // Gọi 1-Click Convert
        var convertDto = new CandidatesController.ConvertToEmployeeDto(
            EmployeeCode: null, // Tự sinh
            DepartmentId: 3,
            GroupId: 1,
            StartDate: new DateTime(2026, 12, 1),
            DefaultPassword: null,
            ManagerId: 10
        );

        var convertRes = await controller.ConvertToEmployee(100, convertDto, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(convertRes);

        // 1. Kiểm tra Employee được tạo
        var newEmp = await db.Employees.FirstOrDefaultAsync(e => e.FullName == "Phạm Văn Minh");
        Assert.NotNull(newEmp);
        Assert.Equal("NV02", newEmp.EmployeeCode); // Tự động nhảy NV01 -> NV02
        Assert.Equal("PROBATION", newEmp.EmploymentStatus);
        Assert.Equal("Chuyên viên Tuyển Sinh", newEmp.PositionTitle);
        Assert.Equal(10, newEmp.ManagerId);

        // 2. Kiểm tra Hồ sơ 360 (EmployeeProfiles)
        var profile = await db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == newEmp.Id);
        Assert.NotNull(profile);
        Assert.Equal("Nam", profile.Gender);
        Assert.Equal(new DateTime(1998, 8, 20), profile.DateOfBirth);
        Assert.Equal("0909123456", profile.EmergencyContactPhone);

        // 3. Kiểm tra Quỹ phép năm (LeaveFunds)
        var fund = await db.LeaveFunds.FirstOrDefaultAsync(f => f.EmployeeId == newEmp.Id && f.Year == 2026);
        Assert.NotNull(fund);
        Assert.Equal(0m, fund.AnnualOpening);

        // 4. Kiểm tra Tài khoản đăng nhập (Users)
        var user = await db.Users.FirstOrDefaultAsync(u => u.EmployeeCode == "NV02");
        Assert.NotNull(user);
        Assert.Equal("nv02", user.Username);
        Assert.Equal(Roles.Employee, user.Role);
        Assert.True(user.MustChangePassword);
        var temporaryPassword = Assert.IsType<string>(
            okResult.Value!.GetType().GetProperty("defaultPassword")!.GetValue(okResult.Value));
        Assert.Equal(48, temporaryPassword.Length);
        Assert.True(passwordService.VerifyPassword(temporaryPassword, user.PasswordHash));

        // 5. Kiểm tra Lịch sử công tác (CareerHistories)
        var career = await db.CareerHistories.FirstOrDefaultAsync(c => c.EmployeeId == newEmp.Id);
        Assert.NotNull(career);
        Assert.Equal("ONBOARDING", career.EventType);
        Assert.Equal(new DateTime(2026, 12, 1), career.EffectiveDate);
        Assert.Equal("Chuyên viên Tuyển Sinh", career.ToPositionTitle);

        // 6. Kiểm tra trạng thái ứng viên
        var candAfter = await db.Candidates.FindAsync(100);
        Assert.Equal(newEmp.Id, candAfter!.ConvertedEmployeeId);

        // 7. Thử convert lần 2 -> Phải bị từ chối
        var secondConvert = await controller.ConvertToEmployee(100, convertDto, CancellationToken.None);
        var badReq = Assert.IsType<BadRequestObjectResult>(secondConvert);
        Assert.Contains("đã được chuyển đổi", badReq.Value?.ToString() ?? "");
    }
}
