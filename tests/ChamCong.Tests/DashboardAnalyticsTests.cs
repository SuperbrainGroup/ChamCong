using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class DashboardAnalyticsTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static DashboardController CreateController(AppDbContext db, int userId, string role, int companyId = 1)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user-{userId}"),
            new Claim(ClaimTypes.Role, role),
            new Claim("CompanyId", companyId.ToString())
        };
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        var access = new AccessService(db, accessor);
        return new DashboardController(db, access)
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    private static async Task SeedFullScenarioAsync(AppDbContext db)
    {
        var today = DateTime.Today;
        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ", Name = "Superbrain Hội Sở", IsActive = true },
            new Company { Id = 2, Code = "HN", Name = "Chi nhánh Hà Nội", IsActive = true }
        );
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Phòng Vận Hành", SortOrder = 1 },
            new Department { Id = 11, CompanyId = 1, Name = "Phòng Kinh Doanh", SortOrder = 2 },
            new Department { Id = 20, CompanyId = 2, Name = "Phòng Hà Nội", SortOrder = 1 }
        );
        db.Users.AddRange(
            new User { Id = 1, Username = "admin", PasswordHash = "x", FullName = "Admin", Role = "Admin", IsActive = true },
            new User { Id = 2, Username = "hr1", PasswordHash = "x", FullName = "HR HQ", Role = "HR", IsActive = true },
            new User { Id = 3, Username = "emp1", PasswordHash = "x", FullName = "NV 1", Role = "Employee", EmployeeCode = "SB001", IsActive = true }
        );
        db.UserCompanies.AddRange(
            new UserCompany { UserId = 2, CompanyId = 1 },
            new UserCompany { UserId = 3, CompanyId = 1 }
        );

        // Company 1: 3 active employees with varied tenure + 1 resigned employee still holding an asset
        db.Employees.AddRange(
            new Employee
            {
                Id = 100, CompanyId = 1, DepartmentId = 10, EmployeeCode = "SB001", FullName = "Nguyễn Văn A",
                PositionTitle = "Trưởng nhóm", StartDate = today.AddYears(-6), EmploymentStatus = "OFFICIAL", EmployeeType = "STANDARD"
            },
            new Employee
            {
                Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "SB002", FullName = "Trần Thị B",
                PositionTitle = "Chuyên viên", StartDate = today.AddMonths(-18), EmploymentStatus = "OFFICIAL", EmployeeType = "REMOTE"
            },
            new Employee
            {
                Id = 102, CompanyId = 1, DepartmentId = 11, EmployeeCode = "SB003", FullName = "Lê Văn C",
                PositionTitle = "Tư vấn", StartDate = today.AddMonths(-2), EmploymentStatus = "PROBATION", EmployeeType = "STANDARD"
            },
            new Employee
            {
                Id = 103, CompanyId = 1, DepartmentId = 11, EmployeeCode = "SB004", FullName = "Phạm Văn Nghỉ",
                PositionTitle = "Tư vấn", StartDate = today.AddYears(-2), EndDate = today.AddDays(-5), EmploymentStatus = "RESIGNED", EmployeeType = "STANDARD"
            },
            // Company 2 employee (must NOT leak to HR of Company 1)
            new Employee
            {
                Id = 200, CompanyId = 2, DepartmentId = 20, EmployeeCode = "HN001", FullName = "Nhân sự Hà Nội",
                PositionTitle = "NV", StartDate = today.AddYears(-1), EmploymentStatus = "OFFICIAL", EmployeeType = "STANDARD"
            }
        );

        // Contracts (contains secret BaseSalary = 25,000,000 that MUST NEVER leak!)
        db.LaborContracts.AddRange(
            new LaborContract
            {
                Id = 1, EmployeeId = 100, ContractNumber = "HD-001", ContractType = "INDEFINITE",
                SignDate = today.AddYears(-5), EffectiveDate = today.AddYears(-5), ExpiryDate = null,
                BaseSalary = 25_000_000m, AllowanceTotal = 3_000_000m, Status = "ACTIVE"
            },
            new LaborContract
            {
                Id = 2, EmployeeId = 101, ContractNumber = "HD-002", ContractType = "FIXED_1Y",
                SignDate = today.AddMonths(-11), EffectiveDate = today.AddMonths(-11), ExpiryDate = today.AddDays(20),
                BaseSalary = 15_000_000m, AllowanceTotal = 1_500_000m, Status = "ACTIVE"
            }
        );
        db.SocialInsurances.Add(new SocialInsurance
        {
            EmployeeId = 100, IsParticipating = true, BookStatus = "COMPANY_HOLDING", CurrentInsuredSalary = 6_000_000m
        });

        // Recruitment candidates
        db.Candidates.AddRange(
            new Candidate { Id = 1, CompanyId = 1, FullName = "UV 1", PositionTitle = "Sales", Source = "TopCV", PipelineStage = "NEW" },
            new Candidate { Id = 2, CompanyId = 1, FullName = "UV 2", PositionTitle = "Sales", Source = "TopCV", PipelineStage = "INTERVIEW_1" },
            new Candidate { Id = 3, CompanyId = 1, FullName = "UV 3", PositionTitle = "Dev", Source = "Facebook", PipelineStage = "HIRED" },
            new Candidate { Id = 4, CompanyId = 2, FullName = "UV HN", PositionTitle = "Sales", Source = "TopCV", PipelineStage = "NEW" }
        );
        db.CandidateInterviews.Add(new CandidateInterview
        {
            Id = 1, CandidateId = 2, RoundNumber = 1, ScheduledAt = today.AddDays(2).AddHours(10), Result = "PENDING"
        });

        // Offboarding
        db.OffboardingRequests.Add(new OffboardingRequest
        {
            Id = 1, EmployeeId = 103, ResignType = "VOLUNTARY", ExpectedLastWorkingDate = today.AddDays(5), Status = "IN_PROGRESS"
        });
        db.OffboardingChecklists.AddRange(
            new OffboardingChecklist { Id = 1, OffboardingId = 1, ItemName = "Bàn giao Laptop", IsConfirmed = true },
            new OffboardingChecklist { Id = 2, OffboardingId = 1, ItemName = "Chốt sổ BHXH", IsConfirmed = false }
        );

        // Attendance, Leave & WorkLogs
        db.DailyPunchSummaries.AddRange(
            new DailyPunchSummary { CompanyId = 1, EmployeeCode = "SB001", WorkDate = today, InTime = new TimeSpan(7, 55, 0), Source = "APP" },
            new DailyPunchSummary { CompanyId = 1, EmployeeCode = "SB002", WorkDate = today, InTime = new TimeSpan(8, 25, 0), Source = "APP" }
        );
        db.WebAttendanceLogs.AddRange(
            new WebAttendanceLog { WebLogId = 1, CompanyId = 1, ClientRequestId = Guid.NewGuid(), EmployeeCode = "SB001", DeviceBindingId = 1, Channel = "PC_WEB", WorkDate = today, CheckTimeUtc = DateTime.UtcNow },
            new WebAttendanceLog { WebLogId = 2, CompanyId = 1, ClientRequestId = Guid.NewGuid(), EmployeeCode = "SB002", DeviceBindingId = 2, Channel = "MOBILE_PWA", WorkDate = today, CheckTimeUtc = DateTime.UtcNow }
        );
        db.LeaveFunds.Add(new LeaveFund { Id = 1, EmployeeId = 100, Year = (short)today.Year, AnnualOpening = 12m, CarryOpening = 2m });
        db.LeaveLedger.Add(new LeaveLedgerEntry { Id = 1, EmployeeId = 100, Year = (short)today.Year, Fund = "ANNUAL", Date = today, Amount = -3m });
        db.DailyWorkLogs.Add(new DailyWorkLog { Id = 1, EmployeeId = 100, WorkDate = today, KeyTasks = "Hoàn thiện báo cáo tháng", ProgressPercent = 80, Status = "IN_PROGRESS" });

        // Projects & Deliverables
        db.Projects.Add(new Project
        {
            Id = 1, CompanyId = 1, DepartmentId = 10, Code = "PRJ-01", Name = "Dự án Số hóa",
            OwnerEmployeeId = 100, StartDate = today.AddDays(-10), DueDate = today.AddDays(20), Status = "ACTIVE", ProgressPercent = 60
        });
        db.ProjectDeliverables.Add(new ProjectDeliverable
        {
            Id = 1, ProjectId = 1, DepartmentId = 10, LeadEmployeeId = 100, Title = "Bản nghiệm thu giai đoạn 1",
            DueDate = today.AddDays(5), NeedDirectorApproval = true, Status = "PENDING_APPROVAL", ProgressPercent = 100
        });

        // Training & Quiz
        db.TrainingDocuments.Add(new TrainingDocument
        {
            Id = 1, CompanyId = 1, Title = "Nội quy lao động", Category = "POLICY", FileType = "PDF", FileUrl = "/storage/doc1.pdf", IsMandatory = true,
            Targets = new List<TrainingDocumentTarget> { new() { DepartmentId = null, PositionId = null } }
        });
        db.TrainingDocumentViews.Add(new TrainingDocumentView { Id = 1, DocumentId = 1, EmployeeId = 100 });
        db.TrainingQuizResults.Add(new TrainingQuizResult { Id = 1, CompanyId = 1, EmployeeId = 100, TotalQuestions = 10, CorrectCount = 9, ScorePercent = 90m, AttemptCount = 1 });

        // Form Templates & Submissions
        db.FormTemplates.Add(new FormTemplate
        {
            Id = 1, CompanyId = 1, FormCode = "DNTT", Title = "Đề nghị thanh toán", Category = "FINANCE",
            HasAmountField = true, IsActive = true
        });
        db.FormSubmissions.AddRange(
            new FormSubmission
            {
                Id = 1, CompanyId = 1, TemplateId = 1, SubmissionCode = "DNTT-0001", EmployeeId = 100, DepartmentId = 10,
                Title = "Thanh toán văn phòng phẩm", TotalAmount = 1_500_000m, Status = "PRINTED_PENDING", CreatedAt = today
            },
            new FormSubmission
            {
                Id = 2, CompanyId = 1, TemplateId = 1, SubmissionCode = "DNTT-0002", EmployeeId = 101, DepartmentId = 10,
                Title = "Thanh toán công tác phí", TotalAmount = 2_500_000m, Status = "SIGNED_APPROVED", CreatedAt = today
            }
        );

        // Assets (including 1 at-risk asset held by resigned employee 103)
        db.Assets.AddRange(
            new Asset { Id = 1, CompanyId = 1, AssetCode = "LAP-01", AssetName = "Dell Latitude", Category = "LAPTOP", Status = "ASSIGNED", CurrentEmployeeId = 100, CurrentDepartmentId = 10 },
            new Asset { Id = 2, CompanyId = 1, AssetCode = "LAP-02", AssetName = "MacBook Air", Category = "LAPTOP", Status = "ASSIGNED", CurrentEmployeeId = 103, CurrentDepartmentId = 11 },
            new Asset { Id = 3, CompanyId = 1, AssetCode = "SIM-01", AssetName = "SIM Hotline", Category = "SIM_CARD", Status = "AVAILABLE" }
        );

        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task GetHrAnalytics_ReturnsTenureRecruitmentContractsAndNoSalaryLeak()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var controller = CreateController(db, userId: 2, role: "HR", companyId: 1);
        var result = await controller.GetHrAnalytics(companyId: 1, month: DateTime.Today.Month, year: DateTime.Today.Year, departmentId: null, ct: CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result);
        var json = JsonSerializer.Serialize(ok.Value);
        Assert.DoesNotContain("baseSalary", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("allowanceTotal", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("25000000", json);
        Assert.DoesNotContain("Nhân sự Hà Nội", json);

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        Assert.Equal(3, root.GetProperty("totalActiveEmployees").GetInt32());
        Assert.Equal(6, root.GetProperty("headcountTrend6Months").GetArrayLength());
        Assert.Equal(5, root.GetProperty("tenureDistribution").GetArrayLength());
        Assert.Equal(3, root.GetProperty("recruitment").GetProperty("totalCandidates").GetInt32());
        Assert.Equal(1, root.GetProperty("recruitment").GetProperty("hiredCount").GetInt32());
        Assert.Equal(1, root.GetProperty("contractsAndInsurance").GetProperty("expiringContracts").GetArrayLength());
        Assert.Equal(1, root.GetProperty("offboarding").GetProperty("activeCount").GetInt32());
    }

    [Fact]
    public async Task GetOperationsAnalytics_Returns6MonthTrendChannelsLeaveAndWorkTrend()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var controller = CreateController(db, userId: 1, role: "Admin", companyId: 1);
        var result = await controller.GetOperationsAnalytics(companyId: 1, month: DateTime.Today.Month, year: DateTime.Today.Year, departmentId: null, ct: CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result);
        var json = JsonSerializer.Serialize(ok.Value);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;

        Assert.Equal(6, root.GetProperty("attendanceTrend6Months").GetArrayLength());
        Assert.Equal(1, root.GetProperty("punchChannels").GetProperty("pcWeb").GetInt32());
        Assert.Equal(1, root.GetProperty("punchChannels").GetProperty("mobilePwa").GetInt32());
        Assert.Equal(14, root.GetProperty("dailyWorkTrend14Days").GetArrayLength());
        Assert.True(root.GetProperty("leaveUsageByDepartment").GetArrayLength() >= 1);
        Assert.Equal(1, root.GetProperty("projectsSummary").GetProperty("pendingDeliverables").GetArrayLength());
    }

    [Fact]
    public async Task GetResourcesAnalytics_And_AllInOne_ReturnTrainingFormsAndAtRiskAssets()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var controller = CreateController(db, userId: 1, role: "Admin", companyId: 1);
        var resAction = await controller.GetResourcesAnalytics(companyId: 1, month: DateTime.Today.Month, year: DateTime.Today.Year, departmentId: null, ct: CancellationToken.None);
        var resOk = Assert.IsType<OkObjectResult>(resAction);
        var resJson = JsonSerializer.Serialize(resOk.Value);
        Assert.DoesNotContain("purchasePrice", resJson, StringComparison.OrdinalIgnoreCase);

        using var resDoc = JsonDocument.Parse(resJson);
        var root = resDoc.RootElement;
        Assert.Equal(1, root.GetProperty("training").GetProperty("quizScoreBands").GetProperty("excellent").GetInt32());
        Assert.Equal(2, root.GetProperty("training").GetProperty("quizScoreBands").GetProperty("notTaken").GetInt32());
        Assert.Equal(6, root.GetProperty("forms").GetProperty("trend6Months").GetArrayLength());
        Assert.Equal(2, root.GetProperty("forms").GetProperty("monthTotalCount").GetInt32());
        Assert.Equal(4_000_000m, root.GetProperty("forms").GetProperty("totalRequestedAmount").GetDecimal());
        Assert.Equal(3, root.GetProperty("assets").GetProperty("totalCount").GetInt32());
        Assert.Equal(1, root.GetProperty("assets").GetProperty("atRiskCount").GetInt32());

        var allInOneAction = await controller.GetAllInOne(companyId: 1, workDate: DateTime.Today.ToString("yyyy-MM-dd"), departmentId: null, ct: CancellationToken.None);
        var allInOneOk = Assert.IsType<OkObjectResult>(allInOneAction);
        using var aioDoc = JsonDocument.Parse(JsonSerializer.Serialize(allInOneOk.Value));
        Assert.Equal(1, aioDoc.RootElement.GetProperty("pendingQueues").GetProperty("pendingFormSubmissions").GetInt32());
        Assert.Equal(1, aioDoc.RootElement.GetProperty("pendingQueues").GetProperty("atRiskAssets").GetInt32());
        Assert.Equal(2, aioDoc.RootElement.GetProperty("modulePulse").GetProperty("forms").GetProperty("monthTotalCount").GetInt32());
    }

    [Fact]
    public async Task ExportExecutiveExcel_Returns6SheetsWithoutSalaryColumns()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var controller = CreateController(db, userId: 2, role: "HR", companyId: 1);
        var action = await controller.ExportExecutiveExcel(companyId: 1, month: DateTime.Today.Month, year: DateTime.Today.Year, departmentId: null, ct: CancellationToken.None);

        var fileResult = Assert.IsType<FileContentResult>(action);
        Assert.True(fileResult.FileContents.Length > 0);

        using var ms = new MemoryStream(fileResult.FileContents);
        using var wb = new XLWorkbook(ms);
        Assert.Equal(6, wb.Worksheets.Count);
        Assert.NotNull(wb.Worksheet("TongQuan_KPI"));
        Assert.NotNull(wb.Worksheet("ChuyenCan_Thang"));
        Assert.NotNull(wb.Worksheet("NhanSu_ThamNien_HD"));
        Assert.NotNull(wb.Worksheet("TuyenDung_Offboarding"));
        Assert.NotNull(wb.Worksheet("DaoTao_Quiz"));
        Assert.NotNull(wb.Worksheet("BieuMau_TaiSan"));

        // Verify no salary headers or values appear on HR sheet
        var wsHr = wb.Worksheet("NhanSu_ThamNien_HD");
        var allHrText = string.Join(" ", wsHr.CellsUsed().Select(c => c.GetString()));
        Assert.DoesNotContain("25000000", allHrText);
        Assert.DoesNotContain("Lương cơ bản", allHrText, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task AnalyticsEndpoints_RejectEmployeeRole_With403()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var controller = CreateController(db, userId: 3, role: "Employee", companyId: 1);
        var r1 = await controller.GetHrAnalytics(1, null, null, null, ct: CancellationToken.None);
        var r2 = await controller.GetOperationsAnalytics(1, null, null, null, ct: CancellationToken.None);
        var r3 = await controller.GetResourcesAnalytics(1, null, null, null, ct: CancellationToken.None);
        var r4 = await controller.ExportExecutiveExcel(1, null, null, null, ct: CancellationToken.None);

        Assert.Equal(403, Assert.IsType<ObjectResult>(r1).StatusCode);
        Assert.Equal(403, Assert.IsType<ObjectResult>(r2).StatusCode);
        Assert.Equal(403, Assert.IsType<ObjectResult>(r3).StatusCode);
        Assert.Equal(403, Assert.IsType<ObjectResult>(r4).StatusCode);
    }

    [Fact]
    public async Task DateRangeFiltering_WorksAcrossOverviewAnalyticsAndExcel()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var today = DateTime.Today;
        string fromStr = today.AddDays(-6).ToString("yyyy-MM-dd");
        string toStr = today.ToString("yyyy-MM-dd");

        var controller = CreateController(db, userId: 1, role: "Admin", companyId: 1);

        var overviewRes = await controller.GetMonthlyOverview(
            companyId: 1, month: null, year: null, fromDate: fromStr, toDate: toStr, ct: CancellationToken.None);
        var overviewOk = Assert.IsType<OkObjectResult>(overviewRes);
        using var overviewDoc = JsonDocument.Parse(JsonSerializer.Serialize(overviewOk.Value));
        Assert.True(overviewDoc.RootElement.GetProperty("isCustomRange").GetBoolean());
        Assert.Equal(fromStr, overviewDoc.RootElement.GetProperty("fromDate").GetString());
        Assert.Equal(toStr, overviewDoc.RootElement.GetProperty("toDate").GetString());
        Assert.Equal(7, overviewDoc.RootElement.GetProperty("dailyTrend").GetArrayLength());

        var opsRes = await controller.GetOperationsAnalytics(
            companyId: 1, month: null, year: null, departmentId: null, fromDate: fromStr, toDate: toStr, ct: CancellationToken.None);
        var opsOk = Assert.IsType<OkObjectResult>(opsRes);
        using var opsDoc = JsonDocument.Parse(JsonSerializer.Serialize(opsOk.Value));
        Assert.Equal(7, opsDoc.RootElement.GetProperty("dailyWorkTrend14Days").GetArrayLength());

        var excelRes = await controller.ExportExecutiveExcel(
            companyId: 1, month: null, year: null, departmentId: null, fromDate: fromStr, toDate: toStr, ct: CancellationToken.None);
        var fileRes = Assert.IsType<FileContentResult>(excelRes);
        Assert.Contains(today.ToString("yyyyMMdd"), fileRes.FileDownloadName);
    }

    [Fact]
    public async Task GetEmployeeKpiAnalytics_ComputesTaskOriginsOverdueAndKpiScores()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var today = DateTime.Today;
        db.PositionRequirementProfiles.Add(new PositionRequirementProfile
        {
            Id = 1, CompanyId = 1, DepartmentId = 10, PositionId = null, IsActive = true
        });
        db.PositionRequirementItems.Add(new PositionRequirementItem
        {
            Id = 1, ProfileId = 1, RequirementTitle = "Lập báo cáo vận hành tuần", PriorityLevel = "CORE", IsActive = true
        });
        db.Tasks.AddRange(
            // Req task DONE on time for Emp 100
            new TaskItem
            {
                Id = 10, CompanyId = 1, DepartmentId = 10, AssigneeId = 100, RequirementItemId = 1,
                TaskType = "TODO", Title = "Báo cáo vận hành tuần 1", Status = "DONE", ProgressPercent = 100,
                DueDate = today.AddDays(1), CompletedAt = today, CreatedAt = today.AddDays(-2)
            },
            // Ad-hoc task OVERDUE for Emp 100
            new TaskItem
            {
                Id = 11, CompanyId = 1, DepartmentId = 10, AssigneeId = 100,
                TaskType = "TODO", Title = "Xử lý phát sinh khách hàng", Status = "IN_PROGRESS", ProgressPercent = 50,
                DueDate = today.AddDays(-2), CreatedAt = today.AddDays(-4)
            },
            // Project task IN_PROGRESS for Emp 101
            new TaskItem
            {
                Id = 12, CompanyId = 1, DepartmentId = 10, AssigneeId = 101, ProjectId = 1,
                TaskType = "PROJECT", Title = "Triển khai module số hóa", Status = "IN_PROGRESS", ProgressPercent = 60,
                DueDate = today.AddDays(3), CreatedAt = today.AddDays(-1)
            }
        );
        await db.SaveChangesAsync();

        var controller = CreateController(db, userId: 1, role: "Admin", companyId: 1);
        var res = await controller.GetEmployeeKpiAnalytics(
            companyId: 1, month: today.Month, year: today.Year, departmentId: null, ct: CancellationToken.None);
        var ok = Assert.IsType<OkObjectResult>(res);
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value));
        var root = doc.RootElement;
        var summary = root.GetProperty("summary");

        Assert.Equal(3, summary.GetProperty("totalTasks").GetInt32());
        Assert.Equal(1, summary.GetProperty("doneTasks").GetInt32());
        Assert.Equal(1, summary.GetProperty("overdueTasks").GetInt32());
        Assert.Equal(1, summary.GetProperty("requirementTasks").GetInt32());
        Assert.Equal(1, summary.GetProperty("projectTasks").GetInt32());
        Assert.Equal(1, summary.GetProperty("adhocTasks").GetInt32());
        Assert.True(summary.GetProperty("avgKpiScore").GetDouble() > 0);
        Assert.Equal(3, root.GetProperty("employees").GetArrayLength());
    }

    [Fact]
    public async Task GetMonthlyOverview_FiltersEmployeesByDepartmentId()
    {
        using var db = CreateInMemoryDb();
        await SeedFullScenarioAsync(db);

        var today = DateTime.Today;
        db.Departments.Add(new Department { Id = 99, CompanyId = 1, Name = "Kế toán" });
        db.Employees.Add(new Employee
        {
            Id = 299,
            CompanyId = 1,
            DepartmentId = 99,
            EmployeeCode = "KT99",
            FullName = "Nhân viên Kế toán",
            StartDate = today.AddMonths(-6),
            EmploymentStatus = "OFFICIAL"
        });
        await db.SaveChangesAsync();

        var controller = CreateController(db, userId: 1, role: "Admin", companyId: 1);

        var dept99Res = await controller.GetMonthlyOverview(
            companyId: 1, month: today.Month, year: today.Year, departmentId: 99, ct: CancellationToken.None);
        var ok = Assert.IsType<OkObjectResult>(dept99Res);
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value));
        Assert.Equal(1, doc.RootElement.GetProperty("kpis").GetProperty("totalEmployees").GetInt32());
    }

    [Fact]
    public void DirectorAssistantController_RequiresDirectorPolicy()
    {
        var authorizeAttr = typeof(DirectorAssistantController)
            .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true)
            .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>()
            .FirstOrDefault();

        Assert.NotNull(authorizeAttr);
        Assert.Equal("RequireDirector", authorizeAttr!.Policy);
    }
}
