using System.Security.Claims;
using System.Collections;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class HrmPrompts07To10Tests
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
        int companyId = 1,
        string? employeeCode = null)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User
            {
                Id = userId,
                Username = $"user_{userId}",
                FullName = $"User {userId}",
                Role = role,
                EmployeeCode = employeeCode
            });
            db.SaveChanges();
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, $"user_{userId}"),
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
    public async Task CandidateInterview_StoresCriterionScoresAndDerivesAverage()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 20,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "TEACHER",
            Title = "Teacher"
        });
        db.PositionRequirementProfiles.Add(new PositionRequirementProfile
        {
            Id = 30,
            CompanyId = 1,
            DepartmentId = 10,
            PositionId = 20,
            CreatedByUserId = 1
        });
        db.PositionRequirementItems.Add(new PositionRequirementItem
        {
            Id = 40,
            ProfileId = 30,
            RequirementTitle = "Lesson delivery",
            PriorityLevel = "CORE"
        });
        db.Candidates.Add(new Candidate
        {
            Id = 50,
            CompanyId = 1,
            PositionId = 20,
            PositionTitle = "Teacher",
            FullName = "Candidate One",
            Phone = "555-0100"
        });
        await db.SaveChangesAsync();
        var (access, http) = CreateAccessService(db);
        var controller = new CandidatesController(db, access, CreateAuditService(db, http), null!, null!);

        var result = await controller.CreateInterview(50, new CandidatesController.CreateInterviewDto(
            1,
            null,
            DateTime.UtcNow,
            8m,
            null,
            "PENDING",
            new List<CandidatesController.InterviewCriterionDto>
            {
                new(40, "Lesson delivery", 8m, "Clear explanation"),
                new(null, "Communication", 10m, null)
            }), CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        var interview = await db.CandidateInterviews.SingleAsync();
        Assert.Equal(9m, interview.Score);
        var scores = await db.CandidateInterviewScores.Where(score => score.InterviewId == interview.Id).ToListAsync();
        Assert.Equal(2, scores.Count);
        Assert.Contains(scores, score => score.RequirementItemId == 40);
    }

    [Fact]
    public async Task CandidateInterview_RejectsRequirementOutsideCandidatesPosition()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 20,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "TEACHER",
            Title = "Teacher"
        });
        db.Candidates.Add(new Candidate
        {
            Id = 50,
            CompanyId = 1,
            PositionId = 20,
            FullName = "Candidate One",
            Phone = "555-0100"
        });
        await db.SaveChangesAsync();
        var (access, http) = CreateAccessService(db);
        var controller = new CandidatesController(db, access, CreateAuditService(db, http), null!, null!);

        var result = await controller.CreateInterview(50, new CandidatesController.CreateInterviewDto(
            1,
            null,
            DateTime.UtcNow,
            null,
            null,
            "PENDING",
            new List<CandidatesController.InterviewCriterionDto>
            {
                new(999, "Foreign requirement", 8m, null)
            }), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.CandidateInterviews.ToListAsync());
    }

    [Fact]
    public async Task WorkAlignment_CountsCoveredCoreAndAdhocTasks()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 20,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "TEACHER",
            Title = "Teacher"
        });
        db.Employees.Add(new Employee
        {
            Id = 100,
            CompanyId = 1,
            DepartmentId = 10,
            PositionId = 20,
            PositionTitle = "Teacher",
            EmployeeCode = "SB100",
            FullName = "Test Employee",
            StartDate = DateTime.Today,
            EmploymentStatus = "OFFICIAL"
        });
        db.PositionRequirementProfiles.Add(new PositionRequirementProfile
        {
            Id = 30,
            CompanyId = 1,
            DepartmentId = 10,
            PositionId = 20,
            CreatedByUserId = 1
        });
        db.PositionRequirementItems.Add(new PositionRequirementItem
        {
            Id = 40,
            ProfileId = 30,
            RequirementTitle = "Deliver lessons",
            PriorityLevel = "CORE"
        });
        db.Tasks.AddRange(
            new TaskItem
            {
                Id = 50,
                CompanyId = 1,
                DepartmentId = 10,
                AssigneeId = 100,
                Title = "Lesson task",
                DueDate = DateTime.Today,
                RequirementItemId = 40,
                CreatedAt = DateTime.UtcNow
            },
            new TaskItem
            {
                Id = 51,
                CompanyId = 1,
                DepartmentId = 10,
                AssigneeId = 100,
                Title = "Ad hoc task",
                DueDate = DateTime.Today,
                CreatedAt = DateTime.UtcNow
            });
        await db.SaveChangesAsync();
        var (access, _) = CreateAccessService(db, userId: 1, role: Roles.Director);
        var controller = new DirectorWorkAlignmentController(db, access);

        var result = await controller.Get(1, 10, DateTime.Today, DateTime.Today, CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result);
        var employeeRows = (IEnumerable)ok.Value!.GetType().GetProperty("employees")!.GetValue(ok.Value)!;
        var row = employeeRows.Cast<object>().Single();
        Assert.Equal(1, row.GetType().GetProperty("CoveredRequirementsCount")!.GetValue(row));
        Assert.Equal(1, row.GetType().GetProperty("CoreWorkCount")!.GetValue(row));
        Assert.Equal(1, row.GetType().GetProperty("AdhocWorkCount")!.GetValue(row));
        Assert.Equal(50m, row.GetType().GetProperty("AlignmentRate")!.GetValue(row));
    }

    [Fact]
    public async Task Recruitment_OpenPositionsUsesActiveHeadcountAndGeneratesJdFromRequirements()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 20,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "TEACHER",
            Title = "Teacher",
            HeadcountQuota = 2
        });
        db.Employees.AddRange(
            new Employee
            {
                Id = 100,
                CompanyId = 1,
                DepartmentId = 10,
                PositionId = 20,
                EmployeeCode = "SB100",
                FullName = "Active employee",
                StartDate = DateTime.Today,
                EmploymentStatus = "OFFICIAL"
            },
            new Employee
            {
                Id = 101,
                CompanyId = 1,
                DepartmentId = 10,
                PositionId = 20,
                EmployeeCode = "SB101",
                FullName = "Former employee",
                StartDate = DateTime.Today.AddYears(-1),
                EndDate = DateTime.Today.AddDays(-1),
                EmploymentStatus = "RESIGNED"
            });
        db.PositionRequirementProfiles.Add(new PositionRequirementProfile
        {
            Id = 30,
            CompanyId = 1,
            DepartmentId = 10,
            PositionId = 20,
            Summary = "Teach and support learners",
            HiringSkills = "Communication",
            CreatedByUserId = 1
        });
        db.PositionRequirementItems.Add(new PositionRequirementItem
        {
            Id = 40,
            ProfileId = 30,
            RequirementTitle = "Deliver lessons",
            ExpectedOutcome = "Meet learning outcomes",
            PriorityLevel = "CORE"
        });
        await db.SaveChangesAsync();
        var (access, _) = CreateAccessService(db);
        var controller = new RecruitmentController(db, access);

        var openPositionsResult = Assert.IsType<OkObjectResult>(
            await controller.GetOpenPositions(1, CancellationToken.None));
        var openPositions = ((IEnumerable)openPositionsResult.Value!).Cast<object>().ToList();
        Assert.Single(openPositions);
        Assert.Equal(1, openPositions[0].GetType().GetProperty("ShortageCount")!.GetValue(openPositions[0]));

        var jobDescriptionResult = Assert.IsType<OkObjectResult>(
            await controller.GenerateJobDescription(20, CancellationToken.None));
        Assert.NotNull(jobDescriptionResult.Value);
    }

    // =========================================================================
    // PROMPT 07: Projects CRUD & Task Kanban with Cascade Progress & Offboarding
    // =========================================================================

    [Fact]
    public async Task Projects_And_Tasks_CascadeProgress_AutomaticallyUpdates()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Phòng Đào Tạo" });
        db.Employees.Add(new Employee { Id = 100, CompanyId = 1, DepartmentId = 10, EmployeeCode = "SB001", FullName = "Nguyễn Văn A" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db, userId: 1, role: Roles.Director, companyId: 1);
        var audit = CreateAuditService(db, http);

        var projectsCtrl = new ProjectsController(db, access, audit);
        var tasksCtrl = new TasksController(db, access, audit);

        // 1. Tạo dự án
        var projRes = await projectsCtrl.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PRJ2026_01",
            Name = "Chiến dịch Nâng cấp Giáo trình 2026",
            OwnerEmployeeId = 100,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Priority = "HIGH",
            Status = "ACTIVE"
        }, default);

        var okProj = Assert.IsType<OkObjectResult>(projRes);
        dynamic projData = okProj.Value!;
        int projectId = projData.project.Id;

        var deliverable = new ProjectDeliverable
        {
            ProjectId = projectId,
            DepartmentId = 10,
            Title = "Bộ giáo trình nâng cấp",
            LeadEmployeeId = 100,
            DueDate = DateTime.Today.AddDays(14),
            RequireEvidence = false,
            NeedDirectorApproval = false,
            Status = "IN_PROGRESS"
        };
        db.ProjectDeliverables.Add(deliverable);
        await db.SaveChangesAsync();

        // 2. Tạo task gắn vào hạng mục bàn giao của dự án
        var taskRes = await tasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            ProjectId = projectId,
            DeliverableId = deliverable.Id,
            Title = "Soạn thảo bài học Mod 1",
            AssigneeId = 100,
            DueDate = DateTime.Today.AddDays(7)
        }, default);

        var okTask = Assert.IsType<OkObjectResult>(taskRes);
        dynamic taskData = okTask.Value!;
        int taskId = taskData.task.Id;

        // 3. Thêm 2 bước checklist
        await tasksCtrl.AddChecklist(taskId, new TasksController.SaveChecklistItemDto { ItemTitle = "Bước 1: Nghiên cứu đề cương", StepOrder = 1 }, default);
        await tasksCtrl.AddChecklist(taskId, new TasksController.SaveChecklistItemDto { ItemTitle = "Bước 2: Viết nội dung chi tiết", StepOrder = 2 }, default);

        var checklists = await db.TaskChecklists.Where(c => c.TaskId == taskId).OrderBy(c => c.StepOrder).ToListAsync();
        Assert.Equal(2, checklists.Count);
        Assert.False(checklists[0].IsCompleted);

        // 4. Tick hoàn thành bước 1 -> Tiến độ task thành 50%, Status = IN_PROGRESS
        var toggle1 = await tasksCtrl.ToggleChecklist(taskId, checklists[0].Id, default);
        Assert.IsType<OkObjectResult>(toggle1);

        var updatedTask = await db.Tasks.FirstAsync(t => t.Id == taskId);
        Assert.Equal(50, updatedTask.ProgressPercent);
        Assert.Equal("IN_PROGRESS", updatedTask.Status);

        // Tiến độ dự án cha cũng thành 50%
        var updatedProj = await db.Projects.FirstAsync(p => p.Id == projectId);
        Assert.Equal(50m, updatedProj.ProgressPercent);

        // 5. Tick tiếp bước 2 -> Tiến độ task thành 100%, Status tự chuyển thành DONE
        var toggle2 = await tasksCtrl.ToggleChecklist(taskId, checklists[1].Id, default);
        Assert.IsType<OkObjectResult>(toggle2);

        updatedTask = await db.Tasks.FirstAsync(t => t.Id == taskId);
        Assert.Equal(100, updatedTask.ProgressPercent);
        Assert.Equal("DONE", updatedTask.Status);
        Assert.NotNull(updatedTask.CompletedAt);

        // Dự án cha thành 100%
        updatedProj = await db.Projects.FirstAsync(p => p.Id == projectId);
        Assert.Equal(100m, updatedProj.ProgressPercent);
    }

    [Fact]
    public async Task Offboarding_Initiate_AutomaticallyCaptures_OngoingTasks()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee { Id = 101, CompanyId = 1, EmployeeCode = "SB101", FullName = "Trần Thị B", EmploymentStatus = "OFFICIAL" });
        db.Employees.Add(new Employee { Id = 102, CompanyId = 1, EmployeeCode = "SB102", FullName = "Lê Văn C", EmploymentStatus = "OFFICIAL" });

        // Tạo 2 task chưa xong cho nhân sự 101
        db.Tasks.Add(new TaskItem { Id = 201, CompanyId = 1, AssigneeId = 101, Title = "Việc dở dang 1", DueDate = DateTime.Today.AddDays(5), Status = "IN_PROGRESS" });
        db.Tasks.Add(new TaskItem { Id = 202, CompanyId = 1, AssigneeId = 101, Title = "Việc dở dang 2", DueDate = DateTime.Today.AddDays(10), Status = "TODO" });
        // 1 task đã xong
        db.Tasks.Add(new TaskItem { Id = 203, CompanyId = 1, AssigneeId = 101, Title = "Việc đã xong", DueDate = DateTime.Today.AddDays(-2), Status = "DONE" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db, userId: 1, role: Roles.HR, companyId: 1);
        var audit = CreateAuditService(db, http);

        var offboardingCtrl = new OffboardingController(db, access, audit);
        var res = await offboardingCtrl.Initiate(new OffboardingController.InitiateOffboardingDto
        {
            EmployeeId = 101,
            ResignType = "VOLUNTARY",
            ExpectedLastWorkingDate = DateTime.Today.AddDays(15),
            HandoverToEmployeeId = 102
        }, default);

        Assert.IsType<OkObjectResult>(res);

        // Kiểm tra checklist ONGOING_TASKS được sinh tự động cho 2 việc dở dang
        var ongoingTaskChecklists = await db.OffboardingChecklists
            .Where(c => c.Category == "ONGOING_TASKS")
            .ToListAsync();

        Assert.Equal(2, ongoingTaskChecklists.Count);
        Assert.Contains(ongoingTaskChecklists, c => c.ItemName.Contains("Việc dở dang 1"));
        Assert.Contains(ongoingTaskChecklists, c => c.ItemName.Contains("Việc dở dang 2"));
    }

    // =========================================================================
    // PROMPT 08: Recurring SOP Templates & ESS "Việc Hôm Nay"
    // =========================================================================

    [Fact]
    public async Task RecurringTasks_Generation_And_EssTodayTasks_Flow()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee { Id = 105, CompanyId = 1, PositionTitle = "Giáo viên Lead", EmployeeCode = "SB105", FullName = "Giáo Viên Lan", EmploymentStatus = "OFFICIAL" });

        // Tạo 1 Recurring Template
        var template = new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            Title = "Checklist Chuẩn bị Phòng học Buổi sáng",
            TaskType = "RECURRING",
            RecurrenceRule = "DAILY",
            IsTemplate = true,
            AssigneeId = 105,
            DueDate = DateTime.Today
        };
        db.Tasks.Add(template);
        db.TaskChecklists.Add(new TaskChecklistItem { TaskId = 301, StepOrder = 1, ItemTitle = "Bật máy lạnh 25 độ" });
        db.TaskChecklists.Add(new TaskChecklistItem { TaskId = 301, StepOrder = 2, ItemTitle = "Kiểm tra học cụ" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db, userId: 1, role: Roles.Director, companyId: 1);
        var audit = CreateAuditService(db, http);

        var tasksCtrl = new TasksController(db, access, audit);

        // 1. Chạy sinh task định kỳ
        var genRes = await tasksCtrl.GenerateRecurringTasks(1, default);
        Assert.IsType<OkObjectResult>(genRes);

        // Kiểm tra task mới sinh cho nhân viên SB105 (IsTemplate = false)
        var generatedTasks = await db.Tasks.Where(t => !t.IsTemplate && t.AssigneeId == 105).ToListAsync();
        Assert.Single(generatedTasks);
        var genTask = generatedTasks[0];
        Assert.Equal("Checklist Chuẩn bị Phòng học Buổi sáng", genTask.Title);

        var genChecklists = await db.TaskChecklists.Where(c => c.TaskId == genTask.Id).ToListAsync();
        Assert.Equal(2, genChecklists.Count);

        // 2. ESS User gọi my-today-tasks
        var (essAccess, _) = CreateAccessService(db, userId: 105, role: Roles.Employee, companyId: 1, employeeCode: "SB105");
        var essCtrl = new EssTasksController(db, essAccess);

        var todayRes = await essCtrl.GetMyTodayTasks(default);
        var okToday = Assert.IsType<OkObjectResult>(todayRes);
        dynamic todayData = okToday.Value!;
        Assert.NotNull(todayData.today);

        // 3. Nhân viên thêm quick to-do
        var quickRes = await essCtrl.QuickAddTodo(new EssTasksController.QuickTodoDto
        {
            Title = "Gặp phụ huynh bé Bo",
            DueDate = DateTime.Today
        }, default);
        Assert.IsType<OkObjectResult>(quickRes);

        var myTodos = await db.Tasks.Where(t => t.AssigneeId == 105 && t.TaskType == "TODO").ToListAsync();
        Assert.Single(myTodos);

        // 4. Nhân viên báo vướng mắc (Blocker)
        var blockerRes = await essCtrl.ReportBlocker(genTask.Id, new EssTasksController.ReportBlockerDto
        {
            BlockerReason = "Máy lạnh phòng số 2 bị hỏng không mát"
        }, default);
        Assert.IsType<OkObjectResult>(blockerRes);

        var blockedTask = await db.Tasks.FirstAsync(t => t.Id == genTask.Id);
        Assert.Equal("BLOCKED", blockedTask.Status);
        Assert.Equal("Máy lạnh phòng số 2 bị hỏng không mát", blockedTask.BlockerReason);
    }

}
