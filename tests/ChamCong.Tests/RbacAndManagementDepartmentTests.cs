using System.Collections;
using System.Security.Claims;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace ChamCong.Tests;

public class RbacAndManagementDepartmentTests
{
    private static AppDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"RbacMgmt_{Guid.NewGuid():N}")
            .Options);

    private static (AccessService Access, HttpContextAccessor Http, ClaimsPrincipal User) CreateContext(
        AppDbContext db,
        int userId,
        string role,
        string? employeeCode = null,
        params int[] assignedCompanyIds)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User
            {
                Id = userId,
                Username = $"u{userId}",
                FullName = $"User {userId}",
                PasswordHash = "hash",
                Role = role,
                EmployeeCode = employeeCode,
                IsActive = true
            });
            foreach (var cid in assignedCompanyIds)
                db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = cid });
            db.SaveChanges();
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, $"u{userId}"),
            new(ClaimTypes.Role, role)
        };
        if (!string.IsNullOrWhiteSpace(employeeCode))
            claims.Add(new Claim("EmployeeCode", employeeCode));

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"));
        var httpContext = new DefaultHttpContext { User = principal };
        var http = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, http), http, principal);
    }

    private static T AttachUser<T>(T controller, ClaimsPrincipal user) where T : ControllerBase
    {
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user }
        };
        return controller;
    }

    // =========================================================================
    // 1. PHÒNG BAN QUẢN LÝ (IsManagementDepartment = true)
    // =========================================================================

    [Fact]
    public async Task ManagementDepartment_Employee_HasCompanyWideScope_OnWorkTrainingAndRecurringServices()
    {
        using var db = CreateDb();
        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ", Name = "Hội sở 1", IsActive = true },
            new Company { Id = 2, Code = "BR2", Name = "Chi nhánh 2", IsActive = true });
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Ban Giám Đốc", IsManagementDepartment = true },
            new Department { Id = 11, CompanyId = 1, Name = "Phòng Kỹ Thuật", IsManagementDepartment = false },
            new Department { Id = 12, CompanyId = 1, Name = "Phòng Kinh Doanh", IsManagementDepartment = false },
            new Department { Id = 20, CompanyId = 2, Name = "Phòng CN2", IsManagementDepartment = false });
        db.Employees.AddRange(
            new Employee { Id = 100, CompanyId = 1, DepartmentId = 10, EmployeeCode = "BGD01", FullName = "Trợ lý BGĐ", StartDate = DateTime.Today },
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 11, EmployeeCode = "DEV01", FullName = "Kỹ sư A", StartDate = DateTime.Today },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 12, EmployeeCode = "SALE01", FullName = "Kinh doanh B", StartDate = DateTime.Today },
            new Employee { Id = 201, CompanyId = 2, DepartmentId = 20, EmployeeCode = "BR201", FullName = "NV CN2", StartDate = DateTime.Today });

        db.Tasks.AddRange(
            new TaskItem { Id = 501, CompanyId = 1, DepartmentId = 11, Title = "Task Kỹ thuật", AssigneeId = 101, DueDate = DateTime.Today.AddDays(2) },
            new TaskItem { Id = 502, CompanyId = 1, DepartmentId = 12, Title = "Task Kinh doanh", AssigneeId = 102, DueDate = DateTime.Today.AddDays(3) },
            new TaskItem { Id = 503, CompanyId = 2, DepartmentId = 20, Title = "Task CN2", AssigneeId = 201, DueDate = DateTime.Today.AddDays(3) });

        db.RecurringServices.AddRange(
            new RecurringService { Id = 601, CompanyId = 1, ServiceCode = "DV-001", Name = "Cloud Server HQ", Amount = 5000000, NextDueDate = DateTime.Today.AddDays(5), CreatedByUserId = 999, OwnerEmployeeId = 101 },
            new RecurringService { Id = 602, CompanyId = 2, ServiceCode = "DV-002", Name = "Internet CN2", Amount = 1000000, NextDueDate = DateTime.Today.AddDays(5), CreatedByUserId = 999, OwnerEmployeeId = 201 });
        await db.SaveChangesAsync();

        var (access, http, principal) = CreateContext(db, 100, Roles.Employee, "BGD01", 1);
        var audit = new AuditService(db, http);

        // 1.1 Scope level là MANAGEMENT_DEPARTMENT
        var scope = await access.ResolveWorkAccessScopeAsync();
        Assert.Equal(WorkScopeLevel.ManagementDepartment, scope.Level);
        Assert.Equal("MANAGEMENT_DEPARTMENT", scope.LevelCode);

        // 1.2 Tasks: thấy toàn bộ task ở cả phòng Kỹ thuật & Kinh doanh trong Company 1, KHÔNG thấy Company 2
        var tasksCtrl = AttachUser(new TasksController(db, access, audit), principal);
        var taskListRes = Assert.IsType<OkObjectResult>(await tasksCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        var visibleTasks = ((IEnumerable)taskListRes.Value!).Cast<object>().ToList();
        Assert.Equal(2, visibleTasks.Count);

        // Tạo task giao cho nhân viên phòng khác trong cùng Company 1 -> OK
        var createTaskRes = await tasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 12,
            Title = "BGĐ giao việc phòng Kinh doanh",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(4)
        }, default);
        Assert.IsType<OkObjectResult>(createTaskRes);

        // Tạo task ở Company 2 -> Forbidden (403)
        var crossCompTaskEx = await Assert.ThrowsAsync<AppException>(() => tasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 2,
            DepartmentId = 20,
            Title = "Cross company task",
            AssigneeId = 201,
            DueDate = DateTime.Today.AddDays(4)
        }, default));
        Assert.Equal(403, crossCompTaskEx.Status);

        // 1.3 Projects: tạo dự án gán Owner là người phòng khác -> OK, nhưng ReviewDeliverable bị chặn (Director/Admin only)
        var projectsCtrl = AttachUser(new ProjectsController(db, access, audit), principal);
        var projRes = Assert.IsType<OkObjectResult>(await projectsCtrl.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentIds = new List<int> { 11, 12 },
            Code = "BGD-PRJ-01",
            Name = "Dự án toàn hội sở",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "ACTIVE"
        }, default));
        var createdProject = await db.Projects.SingleAsync(p => p.Code == "BGD-PRJ-01");
        Assert.Equal(101, createdProject.OwnerEmployeeId);

        var delivRes = await projectsCtrl.CreateDeliverable(createdProject.Id, new ProjectsController.SaveProjectDeliverableDto
        {
            DepartmentId = 11,
            Title = "Bàn giao Phase 1",
            LeadEmployeeId = 101,
            DueDate = DateTime.Today.AddDays(10)
        }, default);
        Assert.IsType<OkObjectResult>(delivRes);

        var reviewEx = await Assert.ThrowsAsync<AppException>(() => projectsCtrl.CompleteAndReview(createdProject.Id, new ProjectsController.CompleteProjectReviewDto
        {
            ActualOutcomes = "Done",
            CompletionScore = 95,
            CompletionRating = "ACHIEVED"
        }, default));
        Assert.Equal(403, reviewEx.Status);

        // 1.4 Training: tạo tài liệu toàn công ty (DepartmentId = null) -> OK
        var trainingCtrl = AttachUser(new TrainingController(db, access, audit), principal);
        var docRes = await trainingCtrl.CreateDocument(new TrainingController.SaveDocumentDto
        {
            CompanyId = 1,
            Title = "Quy định chung toàn công ty",
            FileUrl = "https://example.com/policy.pdf",
            Targets = new List<TrainingTargetDto> { new() { DepartmentId = null, PositionId = null } }
        }, default);
        Assert.IsType<OkObjectResult>(docRes);
        var createdTarget = await db.TrainingDocumentTargets.SingleAsync();
        Assert.Null(createdTarget.DepartmentId);

        // 1.5 Recurring Services: thấy toàn bộ dịch vụ của Company 1 (kể cả của người khác tạo), KHÔNG thấy Company 2
        var recCtrl = AttachUser(new RecurringServicesController(db, access, audit), principal);
        var recRes = Assert.IsType<OkObjectResult>(await recCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        var itemsProp = recRes.Value!.GetType().GetProperty("items")!.GetValue(recRes.Value) as IEnumerable;
        var recList = itemsProp!.Cast<object>().ToList();
        Assert.Single(recList); // Chỉ thấy DV-001 của Company 1
    }

    // =========================================================================
    // 2. CHỐNG LEO THANG ĐẶC QUYỀN IsManagementDepartment
    // =========================================================================

    [Fact]
    public async Task OnlyAdminOrDirector_CanFlag_IsManagementDepartment()
    {
        using var db = CreateDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Phòng Hành Chính", IsManagementDepartment = false });
        await db.SaveChangesAsync();

        // HR cố gắng tạo phòng IsManagementDepartment = true -> 403
        var (hrAccess, hrHttp, hrUser) = CreateContext(db, 200, Roles.HR, "HR01", 1);
        var hrMaster = AttachUser(new MasterDataController(db, hrAccess, new AuditService(db, hrHttp)), hrUser);
        var hrCreateRes = await hrMaster.CreateDepartment(1, new MasterDataController.SaveDepartmentDto("Ban Quản Lý Fake", 2, true), default);
        var hrCreateObj = Assert.IsType<ObjectResult>(hrCreateRes);
        Assert.Equal(403, hrCreateObj.StatusCode);

        // HR cố gắng sửa phòng hiện có sang IsManagementDepartment = true -> 403
        var hrUpdateRes = await hrMaster.UpdateDepartment(1, 10, new MasterDataController.SaveDepartmentDto("Phòng Hành Chính", 1, true), default);
        var hrUpdateObj = Assert.IsType<ObjectResult>(hrUpdateRes);
        Assert.Equal(403, hrUpdateObj.StatusCode);

        // Director bật IsManagementDepartment = true -> 200 OK
        var (dirAccess, dirHttp, dirUser) = CreateContext(db, 201, Roles.Director, "DIR01");
        var dirMaster = AttachUser(new MasterDataController(db, dirAccess, new AuditService(db, dirHttp)), dirUser);
        var dirUpdateRes = await dirMaster.UpdateDepartment(1, 10, new MasterDataController.SaveDepartmentDto("Ban Giám Đốc", 1, true), default);
        Assert.IsType<OkObjectResult>(dirUpdateRes);
        Assert.True((await db.Departments.SingleAsync(d => d.Id == 10)).IsManagementDepartment);
    }

    // =========================================================================
    // 3. CÂY CHỨC VỤ ĐỆ QUY NHIỀU CẤP (Dept Head -> Team Lead -> Staff)
    // =========================================================================

    [Fact]
    public async Task RecursiveJobPositionHierarchy_ScopesTasksBySubtreeOnly()
    {
        using var db = CreateDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Phòng Kỹ Thuật" },
            new Department { Id = 11, CompanyId = 1, Name = "Phòng Marketing" });

        // Cây 3 cấp: DeptHead(1) -> TeamLeadA(2) -> DevA(3)
        // Nhánh song song trong cùng phòng: DeptHead(1) -> TeamLeadB(4) -> DevB(5)
        db.JobPositions.AddRange(
            new JobPosition { Id = 1, CompanyId = 1, DepartmentId = 10, Title = "Trưởng phòng KT", ParentPositionId = null },
            new JobPosition { Id = 2, CompanyId = 1, DepartmentId = 10, Title = "Team Lead A", ParentPositionId = 1 },
            new JobPosition { Id = 3, CompanyId = 1, DepartmentId = 10, Title = "Dev A", ParentPositionId = 2 },
            new JobPosition { Id = 4, CompanyId = 1, DepartmentId = 10, Title = "Team Lead B", ParentPositionId = 1 },
            new JobPosition { Id = 5, CompanyId = 1, DepartmentId = 10, Title = "Dev B", ParentPositionId = 4 },
            new JobPosition { Id = 6, CompanyId = 1, DepartmentId = 11, Title = "NV Marketing", ParentPositionId = null });

        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, PositionId = 1, EmployeeCode = "HEAD", FullName = "Trưởng phòng", StartDate = DateTime.Today },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 10, PositionId = 2, EmployeeCode = "LEADA", FullName = "Lead A", StartDate = DateTime.Today },
            new Employee { Id = 103, CompanyId = 1, DepartmentId = 10, PositionId = 3, EmployeeCode = "DEVA", FullName = "Dev A", StartDate = DateTime.Today },
            new Employee { Id = 104, CompanyId = 1, DepartmentId = 10, PositionId = 4, EmployeeCode = "LEADB", FullName = "Lead B", StartDate = DateTime.Today },
            new Employee { Id = 105, CompanyId = 1, DepartmentId = 10, PositionId = 5, EmployeeCode = "DEVB", FullName = "Dev B", StartDate = DateTime.Today },
            new Employee { Id = 106, CompanyId = 1, DepartmentId = 11, PositionId = 6, EmployeeCode = "MKT", FullName = "NV MKT", StartDate = DateTime.Today });

        db.Tasks.AddRange(
            new TaskItem { Id = 701, CompanyId = 1, DepartmentId = 10, Title = "Task Trưởng phòng", AssigneeId = 101, DueDate = DateTime.Today.AddDays(1) },
            new TaskItem { Id = 702, CompanyId = 1, DepartmentId = 10, Title = "Task Lead A", AssigneeId = 102, DueDate = DateTime.Today.AddDays(1) },
            new TaskItem { Id = 703, CompanyId = 1, DepartmentId = 10, Title = "Task Dev A", AssigneeId = 103, DueDate = DateTime.Today.AddDays(1) },
            new TaskItem { Id = 704, CompanyId = 1, DepartmentId = 10, Title = "Task Dev B", AssigneeId = 105, DueDate = DateTime.Today.AddDays(1) },
            new TaskItem { Id = 705, CompanyId = 1, DepartmentId = 11, Title = "Task Marketing", AssigneeId = 106, DueDate = DateTime.Today.AddDays(1) });
        await db.SaveChangesAsync();

        // Trưởng phòng KT (Level 1): thấy cả 4 task của phòng KT (Head, Lead A, Dev A, Dev B), KHÔNG thấy Marketing
        var (headAccess, headHttp, headUser) = CreateContext(db, 301, Roles.Employee, "HEAD", 1);
        var headTasksCtrl = AttachUser(new TasksController(db, headAccess, new AuditService(db, headHttp)), headUser);
        var headRes = Assert.IsType<OkObjectResult>(await headTasksCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        Assert.Equal(4, ((IEnumerable)headRes.Value!).Cast<object>().Count());

        // Team Lead A (Level 2): chỉ thấy Task Lead A + Task Dev A (2 tasks), KHÔNG thấy Task Trưởng phòng và KHÔNG thấy Task Dev B!
        var (leadAccess, leadHttp, leadUser) = CreateContext(db, 302, Roles.Employee, "LEADA", 1);
        var leadTasksCtrl = AttachUser(new TasksController(db, leadAccess, new AuditService(db, leadHttp)), leadUser);
        var leadRes = Assert.IsType<OkObjectResult>(await leadTasksCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        Assert.Equal(2, ((IEnumerable)leadRes.Value!).Cast<object>().Count());

        // Team Lead A giao việc cho Dev A -> OK; giao việc cho Dev B (nhánh khác) -> BadRequest
        Assert.IsType<OkObjectResult>(await leadTasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            Title = "Giao cho Dev A",
            AssigneeId = 103,
            DueDate = DateTime.Today.AddDays(2)
        }, default));
        Assert.IsType<BadRequestObjectResult>(await leadTasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            Title = "Giao nhầm cho Dev B",
            AssigneeId = 105,
            DueDate = DateTime.Today.AddDays(2)
        }, default));

        // Dev A (Level 3): chỉ thấy đúng task của bản thân (Task Dev A + Giao cho Dev A = 2 tasks)
        var (devAccess, devHttp, devUser) = CreateContext(db, 303, Roles.Employee, "DEVA", 1);
        var devTasksCtrl = AttachUser(new TasksController(db, devAccess, new AuditService(db, devHttp)), devUser);
        var devRes = Assert.IsType<OkObjectResult>(await devTasksCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        Assert.Equal(2, ((IEnumerable)devRes.Value!).Cast<object>().Count());
    }

    // =========================================================================
    // 4. HR KHÔNG QUẢN LÝ -> SELF TRÊN DỰ ÁN/CÔNG VIỆC, GIỮ TOÀN QUYỀN ĐÀO TẠO
    // =========================================================================

    [Fact]
    public async Task NonManagerHr_IsSelfOnProjectsTasks_ButKeepsCompanyWideTraining()
    {
        using var db = CreateDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Phòng HCNS" },
            new Department { Id = 11, CompanyId = 1, Name = "Phòng Kỹ Thuật" });
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "HR01", FullName = "Chuyên viên HR", StartDate = DateTime.Today },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 11, EmployeeCode = "DEV01", FullName = "Dev A", StartDate = DateTime.Today });
        db.Tasks.AddRange(
            new TaskItem { Id = 801, CompanyId = 1, DepartmentId = 10, Title = "Task của HR", AssigneeId = 101, DueDate = DateTime.Today.AddDays(1) },
            new TaskItem { Id = 802, CompanyId = 1, DepartmentId = 11, Title = "Task của Dev", AssigneeId = 102, DueDate = DateTime.Today.AddDays(1) });
        await db.SaveChangesAsync();

        var (hrAccess, hrHttp, hrUser) = CreateContext(db, 401, Roles.HR, "HR01", 1);
        var audit = new AuditService(db, hrHttp);

        // 4.1 Scope trên công việc là SELF
        var scope = await hrAccess.ResolveWorkAccessScopeAsync();
        Assert.Equal(WorkScopeLevel.Self, scope.Level);

        // Chỉ thấy task của chính mình (1 task), không thấy task của Dev
        var tasksCtrl = AttachUser(new TasksController(db, hrAccess, audit), hrUser);
        var res = Assert.IsType<OkObjectResult>(await tasksCtrl.GetAll(null, null, null, null, null, null, null, null, default));
        Assert.Single(((IEnumerable)res.Value!).Cast<object>());

        // Không được tạo task giao cho Dev phòng khác -> 403
        var ex = await Assert.ThrowsAsync<AppException>(() => tasksCtrl.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            Title = "HR cố giao cho Dev",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(1)
        }, default));
        Assert.Equal(403, ex.Status);

        // 4.2 Đào tạo (Q1-A): HR vẫn được tạo tài liệu đào tạo toàn công ty
        var trainingCtrl = AttachUser(new TrainingController(db, hrAccess, audit), hrUser);
        var docRes = await trainingCtrl.CreateDocument(new TrainingController.SaveDocumentDto
        {
            CompanyId = 1,
            Title = "Sổ tay nhân viên mới",
            FileUrl = "https://example.com/handbook.pdf",
            Targets = new List<TrainingTargetDto> { new() { DepartmentId = null, PositionId = null } }
        }, default);
        Assert.IsType<OkObjectResult>(docRes);
    }

    // =========================================================================
    // 5. DIRECTOR BỊ CHẶN VẬN HÀNH CHẤM CÔNG / CẤU HÌNH, NHƯNG GIỮ DUYỆT NGHỈ PHÉP
    // =========================================================================

    [Fact]
    public async Task Director_BlockedFromAttendanceOpsAndConfig_ButCanApproveLeave()
    {
        using var db = CreateDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Phòng KT" });
        db.Employees.Add(new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "NV01", FullName = "Nguyễn Văn A", StartDate = DateTime.Today });
        db.EmployeeRequests.AddRange(
            new EmployeeRequest { RequestId = 901, CompanyId = 1, EmployeeCode = "NV01", RequestType = "LEAVE", LeaveCode = "KL", FromDate = DateTime.Today.AddDays(2), ToDate = DateTime.Today.AddDays(2), DaysRequested = 1, Reason = "Nghỉ việc riêng", Status = "PENDING_HR" },
            new EmployeeRequest { RequestId = 902, CompanyId = 1, EmployeeCode = "NV01", RequestType = "REGULARIZATION", FromDate = DateTime.Today.AddDays(-1), ToDate = DateTime.Today.AddDays(-1), ActualTimeIn = new TimeSpan(8, 0, 0), ActualTimeOut = new TimeSpan(17, 0, 0), Reason = "Quên chấm công", Status = "PENDING_HR" });
        await db.SaveChangesAsync();

        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var reqService = new EmployeeRequestService(db, config: config);

        // Director thử lưu lịch làm việc -> 403
        var (dirAccess, dirHttp, dirUser) = CreateContext(db, 501, Roles.Director, "DIR01");
        var dirAudit = new AuditService(db, dirHttp);

        var calCtrl = AttachUser(new CalendarController(db, dirAccess, dirAudit), dirUser);
        var calEx = await Assert.ThrowsAsync<AppException>(() =>
            calCtrl.SaveDay(1, new CalendarController.SaveDayDto(DateTime.Today.AddDays(5), 1, null, null, null, null, "Test"), default));
        Assert.Equal(403, calEx.Status);

        // Director thử lưu tham số -> 403
        var paramCtrl = AttachUser(new ParametersController(db, dirAccess, dirAudit), dirUser);
        var paramEx = await Assert.ThrowsAsync<AppException>(() =>
            paramCtrl.SaveShiftHours(1, new ParametersController.SaveShiftHoursRequestDto("08:00", "17:00", "12:00", 60, 30, 10, 2), default));
        Assert.Equal(403, paramEx.Status);

        // Director thử duyệt đơn GIẢI TRÌNH (REGULARIZATION) -> 403
        var hrReqCtrl = AttachUser(new HrRequestsController(reqService, db, dirAccess, dirAudit), dirUser);
        var regEx = await Assert.ThrowsAsync<AppException>(() =>
            hrReqCtrl.DecideRequest(902, new HrRequestsController.RequestDecisionDto("APPROVE", "OK"), default));
        Assert.Equal(403, regEx.Status);

        // Director duyệt đơn NGHỈ PHÉP (LEAVE) -> 200 OK!
        var leaveRes = await hrReqCtrl.DecideRequest(901, new HrRequestsController.RequestDecisionDto("APPROVE", "Duyệt phép"), default);
        Assert.IsType<OkObjectResult>(leaveRes);
        Assert.Equal("APPROVED", (await db.EmployeeRequests.SingleAsync(r => r.RequestId == 901)).Status);

        // HR lưu lịch làm việc -> 200 OK!
        var (hrAccess, hrHttp, hrUser) = CreateContext(db, 502, Roles.HR, "HR01", 1);
        var hrCalCtrl = AttachUser(new CalendarController(db, hrAccess, new AuditService(db, hrHttp)), hrUser);
        var hrCalRes = await hrCalCtrl.SaveDay(1, new CalendarController.SaveDayDto(DateTime.Today.AddDays(5), 1, null, null, null, null, "HR Save"), default);
        Assert.IsType<OkObjectResult>(hrCalRes);
    }
}
