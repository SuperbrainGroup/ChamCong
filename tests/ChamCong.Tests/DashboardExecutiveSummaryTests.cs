using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class DashboardExecutiveSummaryTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static DashboardController CreateController(AppDbContext db, int userId, string role, params int[] companyIds)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User
            {
                Id = userId,
                Username = $"user_{userId}",
                FullName = $"User {userId}",
                Role = role,
                IsActive = true
            });
            foreach (var cid in companyIds)
            {
                db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = cid });
            }
            db.SaveChanges();
        }

        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user_{userId}"),
            new Claim(ClaimTypes.Role, role)
        };
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock"))
        };
        var access = new AccessService(db, new HttpContextAccessor { HttpContext = httpContext });
        return new DashboardController(db, access)
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    [Fact]
    public async Task GetAllInOne_AggregatesWorkforceDailyWorkProjectsTasksAndQueues_WithCompanyIsolation()
    {
        using var db = CreateInMemoryDb();
        var today = DateTime.Today;

        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ", Name = "Hội sở chính", IsActive = true },
            new Company { Id = 2, Code = "CN2", Name = "Chi nhánh 2", IsActive = true }
        );
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Kinh doanh", SortOrder = 1 },
            new Department { Id = 11, CompanyId = 1, Name = "Đào tạo", SortOrder = 2 },
            new Department { Id = 20, CompanyId = 2, Name = "Vận hành CN2", SortOrder = 1 }
        );
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "NV01", FullName = "Nguyễn Văn A", EmployeeType = "STANDARD", EmploymentStatus = "OFFICIAL", StartDate = today.AddMonths(-6) },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 11, EmployeeCode = "NV02", FullName = "Trần Thị B", EmployeeType = "PARTTIME_HOURLY", EmploymentStatus = "PROBATION", StartDate = today.AddMonths(-1) },
            new Employee { Id = 201, CompanyId = 2, DepartmentId = 20, EmployeeCode = "NV99", FullName = "Lê Văn Công Ty 2", EmployeeType = "REMOTE", EmploymentStatus = "OFFICIAL", StartDate = today.AddMonths(-3) }
        );

        db.DailyPunchSummaries.Add(new DailyPunchSummary
        {
            CompanyId = 1,
            EmployeeCode = "NV01",
            WorkDate = today,
            InTime = new TimeSpan(7, 55, 0)
        });
        db.DailyWorkLogs.AddRange(
            new DailyWorkLog { Id = 1, EmployeeId = 101, WorkDate = today, KeyTasks = "Chăm sóc khách hàng", ProgressPercent = 100, Status = "COMPLETED" },
            new DailyWorkLog { Id = 2, EmployeeId = 201, WorkDate = today, KeyTasks = "Việc công ty 2", ProgressPercent = 50, Status = "IN_PROGRESS" }
        );

        db.Projects.AddRange(
            new Project { Id = 301, CompanyId = 1, DepartmentId = 10, Code = "PRJ1", Name = "Dự án Tuyển sinh", OwnerEmployeeId = 101, Status = "ACTIVE", StartDate = today.AddDays(-5), DueDate = today.AddDays(10), ProgressPercent = 60 },
            new Project { Id = 302, CompanyId = 2, DepartmentId = 20, Code = "PRJ2", Name = "Dự án CN2", OwnerEmployeeId = 201, Status = "ACTIVE", StartDate = today.AddDays(-5), DueDate = today.AddDays(10), ProgressPercent = 40 }
        );
        db.Tasks.AddRange(
            new TaskItem { Id = 401, CompanyId = 1, DepartmentId = 10, ProjectId = 301, AssigneeId = 101, Title = "Task xong", Status = "DONE", DueDate = today.AddDays(1) },
            new TaskItem { Id = 402, CompanyId = 1, DepartmentId = 11, ProjectId = 301, AssigneeId = 102, Title = "Task vướng mắc", Status = "BLOCKED", BlockerReason = "Thiếu tài liệu", DueDate = today.AddDays(-1) },
            new TaskItem { Id = 403, CompanyId = 2, DepartmentId = 20, ProjectId = 302, AssigneeId = 201, Title = "Task CN2", Status = "TODO", DueDate = today.AddDays(2) }
        );

        db.EmployeeRequests.AddRange(
            new EmployeeRequest { RequestId = 501, CompanyId = 1, RequestType = "LEAVE", EmployeeCode = "NV01", Status = "PENDING_HR", Reason = "Nghỉ phép" },
            new EmployeeRequest { RequestId = 502, CompanyId = 2, RequestType = "LEAVE", EmployeeCode = "NV99", Status = "PENDING_HR", Reason = "Nghỉ phép CN2" }
        );
        db.EmployeeDevices.Add(new EmployeeDevice
        {
            DeviceBindingId = 601,
            CompanyId = 1,
            EmployeeCode = "NV02",
            ApprovalStatus = "PENDING",
            IsActiveSlot = true,
            SecretHash = "hash"
        });
        db.LaborContracts.Add(new LaborContract
        {
            Id = 701,
            EmployeeId = 101,
            ContractNumber = "HD-01",
            ContractType = "FIXED_1Y",
            SignDate = today.AddYears(-1),
            EffectiveDate = today.AddYears(-1),
            ExpiryDate = today.AddDays(15),
            BaseSalary = 6000000m,
            Status = "ACTIVE"
        });
        db.OffboardingRequests.Add(new OffboardingRequest
        {
            Id = 801,
            EmployeeId = 102,
            Status = "READY_FOR_DIRECTOR",
            ExpectedLastWorkingDate = today.AddDays(7)
        });

        await db.SaveChangesAsync();

        var controller = CreateController(db, userId: 10, role: Roles.HR, companyIds: 1);
        var result = await controller.GetAllInOne(companyId: 1, workDate: today.ToString("yyyy-MM-dd"), departmentId: null, ct: CancellationToken.None);

        var ok = Assert.IsType<OkObjectResult>(result);
        var json = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value)).RootElement;

        // Workforce: chỉ 2 NV của Company 1
        var workforce = json.GetProperty("workforce");
        Assert.Equal(2, workforce.GetProperty("totalEmployees").GetInt32());
        Assert.Equal(1, workforce.GetProperty("byType").GetProperty("standard").GetInt32());
        Assert.Equal(1, workforce.GetProperty("byType").GetProperty("parttimeHourly").GetInt32());

        // DailyWork
        var dailyWork = json.GetProperty("dailyWork");
        Assert.Equal(1, dailyWork.GetProperty("punchedCount").GetInt32());
        Assert.Equal(1, dailyWork.GetProperty("submittedCount").GetInt32());
        Assert.Equal(1, dailyWork.GetProperty("completedCount").GetInt32());

        // Projects & Tasks (chỉ Company 1)
        var projectsAndTasks = json.GetProperty("projectsAndTasks");
        Assert.Equal(1, projectsAndTasks.GetProperty("totalProjects").GetInt32());
        Assert.Equal(2, projectsAndTasks.GetProperty("totalTasks").GetInt32());
        Assert.Equal(1, projectsAndTasks.GetProperty("taskStatusBreakdown").GetProperty("done").GetInt32());
        Assert.Equal(1, projectsAndTasks.GetProperty("taskStatusBreakdown").GetProperty("blocked").GetInt32());
        Assert.Equal(1, projectsAndTasks.GetProperty("overdueTasks").GetInt32());

        // Queues (không tính đơn của Company 2)
        var queues = json.GetProperty("pendingQueues");
        Assert.Equal(1, queues.GetProperty("pendingLeaves").GetInt32());
        Assert.Equal(1, queues.GetProperty("pendingDevices").GetInt32());
        Assert.Equal(1, queues.GetProperty("expiringContracts").GetInt32());
        Assert.Equal(1, queues.GetProperty("pendingOffboardings").GetInt32());
        Assert.Equal(1, queues.GetProperty("readyForDirectorOffboardings").GetInt32());
    }
}
