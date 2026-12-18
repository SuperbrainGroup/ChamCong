using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace ChamCong.Tests;

public class NotificationServiceTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static (AccessService Access, IHttpContextAccessor HttpAccessor) CreateAccess(
        AppDbContext db,
        int userId,
        string role,
        int companyId = 1,
        string? employeeCode = null)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user-{userId}"),
            new Claim(ClaimTypes.Role, role),
            new Claim("CompanyId", companyId.ToString())
        };
        if (!string.IsNullOrWhiteSpace(employeeCode))
        {
            claims.Add(new Claim("EmployeeCode", employeeCode));
        }

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock"))
        };
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, httpAccessor), httpAccessor);
    }

    private static async Task SeedUsersAndCompaniesAsync(AppDbContext db)
    {
        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ", Name = "Hội sở chính", IsActive = true },
            new Company { Id = 2, Code = "CN2", Name = "Chi nhánh 2", IsActive = true }
        );

        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Vận hành", SortOrder = 1 },
            new Department { Id = 20, CompanyId = 2, Name = "Đào tạo", SortOrder = 1 }
        );

        db.Employees.AddRange(
            new Employee
            {
                Id = 101,
                CompanyId = 1,
                DepartmentId = 10,
                EmployeeCode = "EMP001",
                FullName = "Nguyễn Văn Chủ Dự Án",
                StartDate = new DateTime(2025, 1, 1)
            },
            new Employee
            {
                Id = 102,
                CompanyId = 1,
                DepartmentId = 10,
                EmployeeCode = "EMP002",
                FullName = "Trần Thị Thực Hiện",
                StartDate = new DateTime(2025, 1, 1)
            },
            new Employee
            {
                Id = 201,
                CompanyId = 2,
                DepartmentId = 20,
                EmployeeCode = "EMP001", // Trùng mã ở công ty 2 để kiểm tra cách ly đa công ty
                FullName = "Lê Văn Công Ty Hai",
                StartDate = new DateTime(2025, 1, 1)
            }
        );

        db.Users.AddRange(
            // Global Admin (không gán UserCompanies -> có quyền toàn hệ thống)
            new User { Id = 1, Username = "admin_global", FullName = "Admin Tổng", Role = Roles.Admin, IsActive = true },
            // HR công ty 1 (active)
            new User
            {
                Id = 2,
                Username = "hr_c1",
                FullName = "HR Hội sở",
                Role = Roles.HR,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 2, CompanyId = 1 } }
            },
            // Director công ty 1 (active)
            new User
            {
                Id = 3,
                Username = "dir_c1",
                FullName = "Giám đốc Hội sở",
                Role = Roles.Director,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 3, CompanyId = 1 } }
            },
            // Global Director (không gán UserCompanies -> nhận thông báo mọi công ty)
            new User { Id = 4, Username = "dir_global", FullName = "Giám đốc Tổng", Role = Roles.Director, IsActive = true },
            // Inactive HR công ty 1 -> KHÔNG được nhận thông báo
            new User
            {
                Id = 5,
                Username = "hr_inactive",
                FullName = "HR Ngưng hoạt động",
                Role = Roles.HR,
                IsActive = false,
                Companies = new List<UserCompany> { new UserCompany { UserId = 5, CompanyId = 1 } }
            },
            // HR công ty 2 -> KHÔNG được nhận thông báo của công ty 1
            new User
            {
                Id = 6,
                Username = "hr_c2",
                FullName = "HR Chi nhánh 2",
                Role = Roles.HR,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 6, CompanyId = 2 } }
            },
            // Director công ty 2 -> KHÔNG được nhận thông báo của công ty 1
            new User
            {
                Id = 7,
                Username = "dir_c2",
                FullName = "Giám đốc Chi nhánh 2",
                Role = Roles.Director,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 7, CompanyId = 2 } }
            },
            // Nhân viên 101 thuộc công ty 1
            new User
            {
                Id = 10,
                Username = "emp101",
                FullName = "Nguyễn Văn Chủ Dự Án",
                EmployeeCode = "EMP001",
                Role = Roles.Employee,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 10, CompanyId = 1 } }
            },
            // Nhân viên 102 thuộc công ty 1
            new User
            {
                Id = 11,
                Username = "emp102",
                FullName = "Trần Thị Thực Hiện",
                EmployeeCode = "EMP002",
                Role = Roles.Employee,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 11, CompanyId = 1 } }
            },
            // Nhân viên 201 thuộc công ty 2 (trùng EmployeeCode = EMP001)
            new User
            {
                Id = 12,
                Username = "emp201",
                FullName = "Lê Văn Công Ty Hai",
                EmployeeCode = "EMP001",
                Role = Roles.Employee,
                IsActive = true,
                Companies = new List<UserCompany> { new UserCompany { UserId = 12, CompanyId = 2 } }
            }
        );

        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task NotifyManagersAsync_TargetsActiveAdminHrDirector_WithCompanyIsolationAndExclusion()
    {
        using var db = CreateInMemoryDb();
        await SeedUsersAndCompaniesAsync(db);
        var service = new NotificationService(db);

        await service.NotifyManagersAsync(
            companyId: 1,
            branchCode: "HQ",
            title: "Cần duyệt đơn",
            body: "Nhân viên vừa gửi đơn mới.",
            linkType: "LEAVE",
            linkId: 99,
            excludeUserId: 4);

        var notifiedUserIds = await db.Notifications
            .OrderBy(n => n.UserId)
            .Select(n => n.UserId)
            .ToListAsync();

        // Expected: User 1 (Admin global), User 2 (HR C1), User 3 (Director C1)
        // Excluded: User 4 (excludeUserId), User 5 (inactive), User 6 & 7 (Company 2), Employees 10-12
        Assert.Equal(new[] { 1, 2, 3 }, notifiedUserIds);
        Assert.All(await db.Notifications.ToListAsync(), n =>
        {
            Assert.Equal(1, n.CompanyId);
            Assert.Equal("HQ", n.BranchCode);
            Assert.Equal("LEAVE", n.LinkType);
            Assert.Equal(99, n.LinkId);
        });
    }

    [Fact]
    public async Task NotifyEmployeeAsync_IsolatesDuplicateEmployeeCodeByCompany()
    {
        using var db = CreateInMemoryDb();
        await SeedUsersAndCompaniesAsync(db);
        var service = new NotificationService(db);

        await service.NotifyEmployeeAsync(
            companyId: 1,
            employeeCode: "EMP001",
            branchCode: "HQ",
            title: "Thông báo riêng Công ty 1",
            body: "Nội dung chỉ dành cho nhân viên công ty 1.",
            linkType: "OFFBOARD",
            linkId: 5);

        var notifs = await db.Notifications.ToListAsync();
        var single = Assert.Single(notifs);
        Assert.Equal(10, single.UserId); // User 12 (EMP001 ở Company 2) không bị gửi nhầm
        Assert.Equal(1, single.CompanyId);
    }

    [Fact]
    public async Task EmployeeRequestService_SubmitLeaveRequest_NotifiesEmployeeAndAdminHrDirector()
    {
        using var db = CreateInMemoryDb();
        await SeedUsersAndCompaniesAsync(db);
        db.LeaveFunds.Add(new LeaveFund
        {
            EmployeeId = 101,
            Year = (short)DateTime.Today.Year,
            AnnualOpening = 12
        });
        await db.SaveChangesAsync();

        var requestService = new EmployeeRequestService(db, notifications: new NotificationService(db));
        var req = await requestService.SubmitLeaveRequestAsync("EMP001", new CreateLeaveDto
        {
            LeaveCode = "P",
            FromDate = DateTime.Today.AddDays(1),
            ToDate = DateTime.Today.AddDays(1),
            DayPart = "FULL",
            Reason = "Việc gia đình"
        }, companyId: 1);

        var notifs = await db.Notifications.ToListAsync();
        var userIds = notifs.Select(n => n.UserId).OrderBy(x => x).ToArray();

        // Admin (1), HR C1 (2), Director C1 (3), Global Director (4), Employee EMP001 C1 (10)
        Assert.Equal(new[] { 1, 2, 3, 4, 10 }, userIds);
        Assert.All(notifs, n =>
        {
            Assert.Equal("LEAVE", n.LinkType);
            Assert.Equal(req.RequestId, n.LinkId);
        });
    }

    [Fact]
    public async Task TimesheetPublicationService_SubmitDispute_NotifiesAdminHrDirector()
    {
        using var db = CreateInMemoryDb();
        await SeedUsersAndCompaniesAsync(db);
        db.Periods.Add(new Period
        {
            Id = 50,
            CompanyId = 1,
            Year = (short)DateTime.Today.Year,
            Month = (byte)DateTime.Today.Month,
            FromDate = new DateTime(DateTime.Today.Year, DateTime.Today.Month, 1),
            ToDate = new DateTime(DateTime.Today.Year, DateTime.Today.Month, 28),
            Status = PeriodStatus.Calculated
        });
        db.TimesheetPublications.Add(new TimesheetPublication
        {
            PublicationId = 77,
            PeriodId = 50,
            BranchCode = "HQ",
            VersionNo = 1,
            IsCurrent = true,
            PublishedByUserId = 2,
            PublishedAtUtc = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var pubService = new TimesheetPublicationService(
            db,
            NullLogger<TimesheetPublicationService>.Instance,
            new NotificationService(db));

        var dispute = await pubService.SubmitDisputeAsync(
            publicationId: 77,
            employeeCode: "EMP002",
            workDate: DateTime.Today,
            content: "Thiếu giờ tăng ca ngày hôm nay");

        var notifs = await db.Notifications.ToListAsync();
        var userIds = notifs.Select(n => n.UserId).OrderBy(x => x).ToArray();

        Assert.Equal(new[] { 1, 2, 3, 4 }, userIds);
        Assert.All(notifs, n =>
        {
            Assert.Equal("DISPUTE", n.LinkType);
            Assert.Equal(dispute.DisputeId, n.LinkId);
            Assert.Equal(1, n.CompanyId);
            Assert.Equal("HQ", n.BranchCode);
        });
    }

    [Fact]
    public async Task ProjectsAndTasks_StatusAndEvaluation_NotifyOwnerAndAdminHrDirector()
    {
        using var db = CreateInMemoryDb();
        await SeedUsersAndCompaniesAsync(db);

        db.Projects.Add(new Project
        {
            Id = 500,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PRJ-NOTIF",
            Name = "Dự án Chuẩn hóa Thông báo",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today.AddDays(-7),
            DueDate = DateTime.Today.AddDays(7),
            Status = "ACTIVE"
        });
        db.Tasks.Add(new TaskItem
        {
            Id = 600,
            TaskType = "PROJECT",
            ProjectId = 500,
            CompanyId = 1,
            DepartmentId = 10,
            Title = "Hoàn thiện module thông báo",
            AssigneeId = 102,
            AssignedByUserId = 2,
            DueDate = DateTime.Today.AddDays(3),
            Status = "IN_PROGRESS",
            ProgressPercent = 50
        });
        await db.SaveChangesAsync();

        // 1. Nhân viên 102 báo task chuyển BLOCKED -> Thông báo cho Chủ dự án (101) + Admin (1), HR (2), Director (3, 4)
        var (empAccess, empHttp) = CreateAccess(db, userId: 11, role: Roles.Employee, companyId: 1, employeeCode: "EMP002");
        var tasksController = new TasksController(db, empAccess, new AuditService(db, empHttp), notifications: new NotificationService(db));
        var taskRes = await tasksController.UpdateStatus(600, new TasksController.UpdateTaskStatusDto
        {
            Status = "BLOCKED",
            BlockerReason = "Chờ API đối tác"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(taskRes);

        var taskNotifs = await db.Notifications.Where(n => n.LinkType == "TASK" && n.LinkId == 600).ToListAsync();
        Assert.Equal(new[] { 1, 2, 3, 4, 10 }, taskNotifs.Select(n => n.UserId).OrderBy(x => x).ToArray());

        // 2. Giám đốc Hội sở (userId=3) đánh giá hoàn thành dự án -> Thông báo cho Chủ dự án (101) + Admin (1), HR (2), Giám đốc Tổng (4)
        var (dirAccess, dirHttp) = CreateAccess(db, userId: 3, role: Roles.Director, companyId: 1);
        var projectsController = new ProjectsController(db, dirAccess, new AuditService(db, dirHttp), notifications: new NotificationService(db));
        var reviewRes = await projectsController.CompleteAndReview(500, new ProjectsController.CompleteProjectReviewDto
        {
            ActualOutcomes = "Đã triển khai đầy đủ thông báo cho Admin, HR, Director và Nhân viên",
            CompletionScore = 95,
            CompletionRating = "EXCEEDED",
            EvaluationNotes = "Đạt chuẩn vận hành",
            MarkCompleted = true
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(reviewRes);

        var projectNotifs = await db.Notifications.Where(n => n.LinkType == "PROJECT" && n.LinkId == 500).ToListAsync();
        Assert.Equal(new[] { 1, 2, 4, 10 }, projectNotifs.Select(n => n.UserId).OrderBy(x => x).ToArray());
    }
}
