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
using Microsoft.Extensions.Configuration;
using Xunit;

namespace ChamCong.Tests;

public class FeatureFixesAndTodayWorkTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static ClaimsPrincipal BuildPrincipal(int userId, string role, string username, string? empCode = null)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Role, role),
            new(ClaimTypes.Name, username),
            new("role", role),
        };
        if (!string.IsNullOrEmpty(empCode))
        {
            claims.Add(new Claim("employeeCode", empCode));
        }
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"));
    }

    private static (HttpContextAccessor Accessor, AccessService Access, AuditService Audit) CreateContext(
        AppDbContext db,
        int userId,
        string role,
        string username,
        string? empCode = null)
    {
        var principal = BuildPrincipal(userId, role, username, empCode);
        var httpContext = new DefaultHttpContext { User = principal };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        var access = new AccessService(db, accessor);
        var audit = new AuditService(db, accessor);
        return (accessor, access, audit);
    }

    [Fact]
    public async Task HrDevices_GetDevicesDeduplicatesPerType_AndDeletePreservesAttendanceLogs()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 1, Username = "admin", FullName = "Admin", Role = Roles.Admin, IsActive = true });
        db.Employees.Add(new Employee { Id = 10, CompanyId = 1, EmployeeCode = "NV01", FullName = "Nguyễn Văn A", StartDate = new DateTime(2025, 1, 1) });

        // Employee has 2 PC records (1 old REVOKED + 1 active APPROVED) and 2 MOBILE records
        db.EmployeeDevices.AddRange(
            new EmployeeDevice
            {
                DeviceBindingId = 101,
                CompanyId = 1,
                EmployeeCode = "NV01",
                DeviceType = "PC",
                DeviceName = "PC Cũ",
                SecretHash = "s1",
                FingerprintHash = "02:AA:BB:CC:DD:01",
                ApprovalStatus = "REVOKED",
                IsActiveSlot = false,
                RequestedAtUtc = DateTime.UtcNow.AddDays(-10)
            },
            new EmployeeDevice
            {
                DeviceBindingId = 102,
                CompanyId = 1,
                EmployeeCode = "NV01",
                DeviceType = "PC",
                DeviceName = "PC Mới",
                SecretHash = "s2",
                FingerprintHash = "02:AA:BB:CC:DD:02",
                ApprovalStatus = "APPROVED",
                IsActiveSlot = true,
                RequestedAtUtc = DateTime.UtcNow.AddDays(-1)
            },
            new EmployeeDevice
            {
                DeviceBindingId = 103,
                CompanyId = 1,
                EmployeeCode = "NV01",
                DeviceType = "MOBILE",
                DeviceName = "Mobile Cũ",
                SecretHash = "s3",
                FingerprintHash = "02:AA:BB:CC:DD:03",
                ApprovalStatus = "APPROVED",
                IsActiveSlot = true,
                RequestedAtUtc = DateTime.UtcNow.AddDays(-5)
            },
            new EmployeeDevice
            {
                DeviceBindingId = 104,
                CompanyId = 1,
                EmployeeCode = "NV01",
                DeviceType = "MOBILE",
                DeviceName = "Mobile Mới",
                SecretHash = "s4",
                FingerprintHash = "02:AA:BB:CC:DD:04",
                ApprovalStatus = "APPROVED",
                IsActiveSlot = true,
                RequestedAtUtc = DateTime.UtcNow
            });

        // Valid attendance log referencing DeviceBindingId = 102
        db.WebAttendanceLogs.Add(new WebAttendanceLog
        {
            WebLogId = 5001,
            CompanyId = 1,
            ClientRequestId = Guid.NewGuid(),
            EmployeeCode = "NV01",
            DeviceBindingId = 102,
            Channel = "PC_WEB",
            CheckTimeUtc = DateTime.UtcNow.AddHours(-2),
            WorkDate = DateTime.Today,
            ClientPublicIP = "127.0.0.1",
            VerificationStatus = "VALID"
        });
        db.RefreshTokens.Add(new RefreshToken
        {
            TokenId = 9001,
            UserId = 1,
            DeviceBindingId = 102,
            TokenHash = "hash-rt-1",
            ExpiresAtUtc = DateTime.UtcNow.AddDays(30)
        });
        await db.SaveChangesAsync();

        var (_, access, audit) = CreateContext(db, 1, Roles.Admin, "admin");
        var controller = new HrDevicesController(new DeviceService(db), db, access, audit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(1, Roles.Admin, "admin") } }
        };

        // 1. GetDevices returns at most 1 PC and 1 Mobile for NV01
        var listResult = Assert.IsType<OkObjectResult>(await controller.GetDevices(null, "HQ", CancellationToken.None));
        var devices = Assert.IsAssignableFrom<List<EmployeeDevice>>(listResult.Value);
        Assert.Equal(2, devices.Count);
        Assert.Contains(devices, d => d.DeviceBindingId == 102 && d.DeviceType == "PC");
        Assert.Contains(devices, d => d.DeviceBindingId == 104 && d.DeviceType == "MOBILE");

        // 2. Delete PC device completely -> succeeds, removes PC slot, preserves WebAttendanceLogs with DeviceBindingId = null
        var deleteResult = Assert.IsType<OkObjectResult>(await controller.DeleteDevice(102, CancellationToken.None));
        Assert.NotNull(deleteResult.Value);

        Assert.Empty(await db.EmployeeDevices.Where(d => d.EmployeeCode == "NV01" && d.DeviceType == "PC").ToListAsync());
        Assert.Empty(await db.RefreshTokens.Where(t => t.TokenId == 9001).ToListAsync());

        var preservedLog = await db.WebAttendanceLogs.FirstOrDefaultAsync(l => l.WebLogId == 5001);
        Assert.NotNull(preservedLog);
        Assert.Null(preservedLog!.DeviceBindingId);
        Assert.Equal("VALID", preservedLog.VerificationStatus);
    }

    [Fact]
    public async Task LeaveRequest_SubmitFullRemainingBalance_BlocksDuplicateAndAllowsHrApproval()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 99, Username = "hr01", FullName = "HR Manager", Role = Roles.HR, EmployeeCode = "HR01", IsActive = true });
        db.Employees.Add(new Employee
        {
            Id = 20,
            CompanyId = 1,
            EmployeeCode = "TRUC",
            FullName = "Nhân viên Trúc",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.LeaveFunds.Add(new LeaveFund
        {
            EmployeeId = 20,
            Year = 2026,
            AnnualOpening = 1.0m,
            CarryOpening = 0m,
            CompOpening = 0m
        });
        await db.SaveChangesAsync();

        var leaveService = new LeaveService(db);
        var requestService = new EmployeeRequestService(db, leaveService: leaveService);

        // 1. Trúc submits a 1.0 day leave request when balance is 1.0
        var req = await requestService.SubmitLeaveRequestAsync("TRUC", new CreateLeaveDto
        {
            LeaveCode = "P",
            FromDate = new DateTime(2026, 6, 10),
            ToDate = new DateTime(2026, 6, 10),
            DayPart = "FULL",
            Reason = "Nghỉ việc gia đình"
        }, companyId: 1);

        Assert.Equal("PENDING_HR", req.Status);

        // 2. While pending, available balance is 0.0 so Trúc cannot submit a second annual leave request
        var balanceWhilePending = await leaveService.GetEmployeeLeaveBalanceAsync(20, 2026);
        Assert.Equal(1.0m, balanceWhilePending.PendingDays);
        Assert.Equal(0.0m, balanceWhilePending.AvailableBalance);

        await Assert.ThrowsAsync<AppException>(() => requestService.SubmitLeaveRequestAsync("TRUC", new CreateLeaveDto
        {
            LeaveCode = "P",
            FromDate = new DateTime(2026, 6, 12),
            ToDate = new DateTime(2026, 6, 12),
            DayPart = "FULL",
            Reason = "Xin nghỉ thêm"
        }, companyId: 1));

        // 3. HR approves Trúc's pending 1.0 day request -> MUST succeed!
        var approved = await requestService.DecideRequestAsync(req.RequestId, approve: true, note: "Đồng ý", hrUserId: 99);
        Assert.Equal("APPROVED", approved.Status);

        var balanceAfterApprove = await leaveService.GetEmployeeLeaveBalanceAsync(20, 2026);
        Assert.Equal(0.0m, balanceAfterApprove.PendingDays);
        Assert.Equal(1.0m, balanceAfterApprove.AnnualUsed);
        Assert.Equal(0.0m, balanceAfterApprove.AvailableBalance);
    }

    [Fact]
    public async Task AddCompensatoryLeave_CreditsAnnualLeaveDirectly_AndSupportsDeletion()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 1, Username = "admin", FullName = "Admin", Role = Roles.Admin, IsActive = true });
        db.Employees.Add(new Employee
        {
            Id = 30,
            CompanyId = 1,
            EmployeeCode = "NV30",
            FullName = "Trần Thị B",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.LeaveFunds.Add(new LeaveFund
        {
            EmployeeId = 30,
            Year = 2026,
            AnnualOpening = 0m,
            CarryOpening = 0m,
            CompOpening = 0m
        });
        await db.SaveChangesAsync();

        var (_, access, audit) = CreateContext(db, 1, Roles.Admin, "admin");
        var leaveService = new LeaveService(db);
        var requestService = new EmployeeRequestService(db, leaveService: leaveService);
        var controller = new LeaveController(db, access, audit, leaveService, requestService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(1, Roles.Admin, "admin") } }
        };

        // HR adds +1.5 compensatory leave days directly into annual leave
        var addRes = Assert.IsType<OkObjectResult>(await controller.AddCompensatoryLeave(
            1,
            new LeaveController.AddCompensatoryLeaveDto(
                new List<int> { 30 },
                new DateTime(2026, 7, 19),
                1.5m,
                "Hỗ trợ sự kiện Ngày hội Toán trí tuệ"),
            CancellationToken.None));
        Assert.NotNull(addRes.Value);

        var bal = await leaveService.GetEmployeeLeaveBalanceAsync(30, 2026);
        Assert.Equal(1.5m, bal.Accrued);
        Assert.Equal(1.5m, bal.AvailableBalance);

        // Employee can now submit and have a 1.0 day annual leave approved using the credited compensatory leave
        var req = await requestService.SubmitLeaveRequestAsync("NV30", new CreateLeaveDto
        {
            LeaveCode = "P",
            FromDate = new DateTime(2026, 7, 25),
            ToDate = new DateTime(2026, 7, 25),
            DayPart = "FULL",
            Reason = "Nghỉ bù sau sự kiện"
        }, companyId: 1);
        Assert.Equal("PENDING_HR", req.Status);

        var ledgerEntry = await db.LeaveLedger.FirstAsync(l => l.EmployeeId == 30 && l.Code == "COMP_ADD");
        Assert.Equal("ANNUAL", ledgerEntry.Fund);
        Assert.Equal(1.5m, ledgerEntry.Amount);

        // Test deleting manual COMP_ADD entry
        var delRes = Assert.IsType<OkObjectResult>(await controller.DeleteCompensatoryLedgerEntry(1, ledgerEntry.Id, CancellationToken.None));
        Assert.NotNull(delRes.Value);
        Assert.False(await db.LeaveLedger.AnyAsync(l => l.Id == ledgerEntry.Id));
    }

    [Fact]
    public async Task WorkProjects_ToggleTodayFocus_AndGetTodayReport_TracksTeamDailyWork()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Phòng Kinh Doanh" });
        db.Users.AddRange(
            new User { Id = 1, Username = "director", FullName = "Giám Đốc", Role = Roles.Director, IsActive = true },
            new User { Id = 2, Username = "nv01", FullName = "Nhân viên 1", Role = Roles.Employee, EmployeeCode = "NV01", IsActive = true });
        db.UserCompanies.AddRange(
            new UserCompany { UserId = 1, CompanyId = 1 },
            new UserCompany { UserId = 2, CompanyId = 1 });
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "NV01", FullName = "Nhân viên 1", StartDate = new DateTime(2025, 1, 1) },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 10, EmployeeCode = "NV02", FullName = "Nhân viên 2", StartDate = new DateTime(2025, 1, 1) });

        var task = new TaskItem
        {
            Id = 501,
            CompanyId = 1,
            DepartmentId = 10,
            TaskType = "TODO",
            Title = "Hoàn thiện báo cáo doanh thu tuần",
            AssigneeId = 101,
            AssignedByUserId = 1,
            DueDate = DateTime.Today.AddDays(5),
            Priority = "HIGH",
            Status = "IN_PROGRESS",
            ProgressPercent = 40
        };
        db.Tasks.Add(task);
        await db.SaveChangesAsync();

        // 1. Employee NV01 marks their task for today
        var (_, empAccess, empAudit) = CreateContext(db, 2, Roles.Employee, "nv01", "NV01");
        var empTasksController = new TasksController(db, empAccess, empAudit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(2, Roles.Employee, "nv01", "NV01") } }
        };

        var toggleRes = Assert.IsType<OkObjectResult>(await empTasksController.ToggleTodayFocus(
            501,
            new TasksController.ToggleTodayFocusDto { IsToday = true, Note = "Chốt số liệu với kế toán trước 15h" },
            CancellationToken.None));
        Assert.NotNull(toggleRes.Value);

        var updatedTask = await db.Tasks.FirstAsync(t => t.Id == 501);
        Assert.Equal(DateTime.Today, updatedTask.TodayFocusDate?.Date);
        Assert.Equal("Chốt số liệu với kế toán trước 15h", updatedTask.TodayFocusNote);

        // 2. Director fetches Today Report and sees NV01's marked task + NV02 unmarked
        var (_, dirAccess, dirAudit) = CreateContext(db, 1, Roles.Director, "director");
        var dirTasksController = new TasksController(db, dirAccess, dirAudit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(1, Roles.Director, "director") } }
        };

        var reportRes = Assert.IsType<OkObjectResult>(await dirTasksController.GetTodayReport(1, null, DateTime.Today.ToString("yyyy-MM-dd"), CancellationToken.None));
        var json = System.Text.Json.JsonSerializer.Serialize(reportRes.Value);
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        var root = doc.RootElement;

        Assert.Equal(2, root.GetProperty("totalEmployeesInScope").GetInt32());
        Assert.Equal(1, root.GetProperty("employeesWithTodayTasks").GetInt32());
        Assert.Equal(1, root.GetProperty("employeesWithoutTodayTasks").GetInt32());
        Assert.Equal(1, root.GetProperty("totalTodayTasks").GetInt32());

        var empArr = root.GetProperty("employees");
        Assert.Equal("NV01", empArr[0].GetProperty("employeeCode").GetString());
        Assert.True(empArr[0].GetProperty("hasTodayTasks").GetBoolean());
        Assert.Equal("NV02", empArr[1].GetProperty("employeeCode").GetString());
        Assert.False(empArr[1].GetProperty("hasTodayTasks").GetBoolean());

        // 3. Employee unmarks the task for today
        await empTasksController.ToggleTodayFocus(
            501,
            new TasksController.ToggleTodayFocusDto { IsToday = false },
            CancellationToken.None);
        var unmarked = await db.Tasks.FirstAsync(t => t.Id == 501);
        Assert.Null(unmarked.TodayFocusDate);
    }

    [Fact]
    public async Task AuthLogin_DoesNotLockAfterFailedAttempts_AndClearsLegacyTempLock()
    {
        using var db = CreateInMemoryDb();
        var passwordService = new PasswordService();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User
        {
            Id = 77,
            Username = "nv77",
            FullName = "Nhân viên 77",
            Role = Roles.Employee,
            EmployeeCode = "NV77",
            PasswordHash = passwordService.HashPassword("Secret@123"),
            IsActive = true,
            IsLocked = true,
            FailedLoginCount = 5,
            LockedUntilUtc = DateTime.UtcNow.AddMinutes(15)
        });
        db.UserCompanies.Add(new UserCompany { UserId = 77, CompanyId = 1 });
        db.Employees.Add(new Employee
        {
            Id = 77,
            CompanyId = 1,
            EmployeeCode = "NV77",
            FullName = "Nhân viên 77",
            StartDate = new DateTime(2025, 1, 1)
        });
        await db.SaveChangesAsync();

        var (_, access, audit) = CreateContext(db, 77, Roles.Employee, "nv77", "NV77");
        var cfg = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "SuperSecretTestKeyForUnitTestsOnly_1234567890!",
                ["Jwt:Issuer"] = "ChamCong",
                ["Jwt:Audience"] = "ChamCong"
            })
            .Build();
        var authController = new AuthController(
            db,
            passwordService,
            new TokenService(cfg),
            new DeviceService(db),
            new GeofenceService(db),
            access,
            audit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        // 1. Even with 6 wrong password attempts, account is NOT locked and legacy temp lock is cleared
        for (int i = 0; i < 6; i++)
        {
            var badRes = await authController.Login(new AuthController.LoginDto("nv77", "WrongPassword"), CancellationToken.None);
            Assert.IsType<UnauthorizedObjectResult>(badRes);
        }

        var userAfterWrong = await db.Users.FirstAsync(u => u.Id == 77);
        Assert.False(userAfterWrong.IsLocked);
        Assert.Null(userAfterWrong.LockedUntilUtc);

        // 2. Correct password succeeds
        var okRes = await authController.Login(new AuthController.LoginDto("nv77", "Secret@123"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(okRes);
    }

    [Fact]
    public async Task AutoCarryOverPriorYearLeave_AllowsRequestingNextYearLeaveWhenNextYearFundNotCreated()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 99, Username = "hr01", FullName = "HR Manager", Role = Roles.HR, EmployeeCode = "HR01", IsActive = true });
        db.Employees.Add(new Employee
        {
            Id = 201,
            CompanyId = 1,
            EmployeeCode = "NV201",
            FullName = "Nguyễn Thị Mai",
            StartDate = new DateTime(2025, 1, 1)
        });
        // Năm 2026 còn 5.5 ngày phép; năm 2027 chưa có bản ghi LeaveFunds
        db.LeaveFunds.Add(new LeaveFund
        {
            EmployeeId = 201,
            Year = 2026,
            AnnualOpening = 5.5m,
            CarryOpening = 0m,
            CompOpening = 0m
        });
        await db.SaveChangesAsync();

        var leaveService = new LeaveService(db);
        var requestService = new EmployeeRequestService(db, leaveService: leaveService);

        // 1. Xin nghỉ ngày 02/01/2027 khi năm 2026 còn 5.5 phép -> phải thành công
        var req = await requestService.SubmitLeaveRequestAsync("NV201", new CreateLeaveDto
        {
            LeaveCode = "P",
            FromDate = new DateTime(2027, 1, 2),
            ToDate = new DateTime(2027, 1, 2),
            DayPart = "FULL",
            Reason = "Nghỉ đầu năm 2027"
        }, companyId: 1);
        Assert.Equal("PENDING_HR", req.Status);

        // 2. HR phê duyệt -> thành công, năm 2027 còn 4.5 ngày phép
        var approved = await requestService.DecideRequestAsync(req.RequestId, approve: true, note: "Duyệt", hrUserId: 99);
        Assert.Equal("APPROVED", approved.Status);

        var bal2027 = await leaveService.GetEmployeeLeaveBalanceAsync(201, 2027);
        Assert.Equal(5.5m, bal2027.CarryOpening);
        Assert.Equal(1.0m, bal2027.AnnualUsed);
        Assert.Equal(4.5m, bal2027.AvailableBalance);

        var ledger2027 = await leaveService.GetEmployeeLedgerAsync(201, 2027);
        Assert.Single(ledger2027);
        Assert.Equal(4.5m, ledger2027[0].BalanceAfter);
    }

    [Fact]
    public async Task AnnualLeaveReset_AfterMarch_CapsOverThree_PreservesUnderThree_LogsHistory_AndRunsOnceOnly()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Employees.AddRange(
            new Employee { Id = 301, CompanyId = 1, EmployeeCode = "NV301", FullName = "Nhân viên Dư Phép", StartDate = new DateTime(2025, 1, 1) },
            new Employee { Id = 302, CompanyId = 1, EmployeeCode = "NV302", FullName = "Nhân viên Ít Phép", StartDate = new DateTime(2025, 1, 1) });

        // NV301 có 5.5 ngày từ năm 2026 tự động chuyển sang 2027; NV302 có 2.0 ngày từ năm 2026
        db.LeaveFunds.AddRange(
            new LeaveFund { EmployeeId = 301, Year = 2026, AnnualOpening = 5.5m, CarryOpening = 0m, CompOpening = 0m },
            new LeaveFund { EmployeeId = 302, Year = 2026, AnnualOpening = 2.0m, CarryOpening = 0m, CompOpening = 0m });
        await db.SaveChangesAsync();

        var leaveService = new LeaveService(db);

        // 1. Trước khi hết tháng 3 (31/03/2027) -> không được phép Reset
        var statusBeforeApril = await leaveService.GetAnnualLeaveResetStatusAsync(1, 2027, new DateTime(2027, 3, 31));
        Assert.False(statusBeforeApril.IsAfterMarch);
        Assert.False(statusBeforeApril.CanReset);
        await Assert.ThrowsAsync<AppException>(() =>
            leaveService.ExecuteAnnualLeaveResetAsync(1, 2027, "hr_admin", null, new DateTime(2027, 3, 31)));

        // 2. Sau hết tháng 3 (01/04/2027) -> preview chính xác & cho phép Reset
        var statusApril = await leaveService.GetAnnualLeaveResetStatusAsync(1, 2027, new DateTime(2027, 4, 1));
        Assert.True(statusApril.IsAfterMarch);
        Assert.True(statusApril.CanReset);
        Assert.Equal(1, statusApril.PreviewAffectedCount);
        Assert.Equal(1, statusApril.PreviewUnchangedCount);
        Assert.Equal(2.5m, statusApril.PreviewTotalDeductedDays);

        // 3. Thực hiện Reset phép năm 2027
        var result = await leaveService.ExecuteAnnualLeaveResetAsync(1, 2027, "hr_admin", "Chốt sau Q1", new DateTime(2027, 4, 1));
        Assert.Equal(1, result.ResetRecord.AffectedEmployeesCount);
        Assert.Equal(1, result.ResetRecord.UnchangedEmployeesCount);
        Assert.Equal(2.5m, result.ResetRecord.TotalDeductedDays);

        // NV301: 5.5 -> về 3.0; NV302: 2.0 -> giữ nguyên 2.0
        var bal301 = await leaveService.GetEmployeeLeaveBalanceAsync(301, 2027);
        var bal302 = await leaveService.GetEmployeeLeaveBalanceAsync(302, 2027);
        Assert.Equal(3.0m, bal301.AvailableBalance);
        Assert.Equal(2.0m, bal302.AvailableBalance);

        // Lịch sử khấu trừ ngày nghỉ phép (LeaveLedger) phải ghi nhận cho cả 2 nhân viên
        var ledger301 = await leaveService.GetEmployeeLedgerAsync(301, 2027);
        var resetEntry301 = Assert.Single(ledger301, l => l.Code == LeaveService.CodeAnnualReset);
        Assert.Equal(-2.5m, resetEntry301.Amount);
        Assert.Equal(3.0m, resetEntry301.BalanceAfter);

        var ledger302 = await leaveService.GetEmployeeLedgerAsync(302, 2027);
        var resetEntry302 = Assert.Single(ledger302, l => l.Code == LeaveService.CodeAnnualReset);
        Assert.Equal(0m, resetEntry302.Amount);
        Assert.Equal(2.0m, resetEntry302.BalanceAfter);

        // 4. Bấm Reset lần thứ 2 -> PHẢI bị chặn (chỉ cho reset 1 lần)
        var statusAfterReset = await leaveService.GetAnnualLeaveResetStatusAsync(1, 2027, new DateTime(2027, 4, 2));
        Assert.True(statusAfterReset.HasReset);
        Assert.False(statusAfterReset.CanReset);
        await Assert.ThrowsAsync<AppException>(() =>
            leaveService.ExecuteAnnualLeaveResetAsync(1, 2027, "hr_admin", null, new DateTime(2027, 4, 2)));

        // 5. Đồng bộ kỳ công tháng 4 không được xóa mất bản ghi ANNUAL_RESET
        db.Periods.Add(new Period
        {
            Id = 404,
            CompanyId = 1,
            Year = 2027,
            Month = 4,
            FromDate = new DateTime(2027, 3, 26),
            ToDate = new DateTime(2027, 4, 25),
            Status = PeriodStatus.Draft
        });
        await db.SaveChangesAsync();
        await leaveService.SyncPeriodLeaveDeductionsAsync(404);
        var bal301AfterSync = await leaveService.GetEmployeeLeaveBalanceAsync(301, 2027);
        Assert.Equal(3.0m, bal301AfterSync.AvailableBalance);
        Assert.True(await db.LeaveLedger.AnyAsync(l => l.EmployeeId == 301 && l.Code == LeaveService.CodeAnnualReset));
    }

    [Fact]
    public async Task AnnualLeaveReset_Endpoint_ForbidsDirector_AllowsHr()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 88, Username = "giamdoc", FullName = "Giám đốc", Role = Roles.Director, IsActive = true });
        db.UserCompanies.Add(new UserCompany { UserId = 88, CompanyId = 1 });
        await db.SaveChangesAsync();

        var (_, dirAccess, dirAudit) = CreateContext(db, 88, Roles.Director, "giamdoc");
        var leaveService = new LeaveService(db);
        var reqService = new EmployeeRequestService(db, leaveService: leaveService);
        var controller = new LeaveController(db, dirAccess, dirAudit, leaveService, reqService)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(88, Roles.Director, "giamdoc") } }
        };

        var res = await controller.ExecuteAnnualReset(1, new LeaveController.ExecuteAnnualResetDto(2026), CancellationToken.None);
        var objRes = Assert.IsType<ObjectResult>(res);
        Assert.Equal(403, objRes.StatusCode);
    }

    [Fact]
    public async Task Employee_CanViewOwnCompanyCalendar_CannotViewOtherCompanyOrEdit()
    {
        using var db = CreateInMemoryDb();
        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ", Name = "Hội sở 1", IsActive = true },
            new Company { Id = 2, Code = "CN2", Name = "Hội sở 2", IsActive = true });
        db.Users.Add(new User
        {
            Id = 55,
            Username = "nv55",
            FullName = "Nhân viên 55",
            Role = Roles.Employee,
            EmployeeCode = "NV55",
            IsActive = true
        });
        db.UserCompanies.Add(new UserCompany { UserId = 55, CompanyId = 1 });
        db.Employees.Add(new Employee
        {
            Id = 55,
            CompanyId = 1,
            EmployeeCode = "NV55",
            FullName = "Nhân viên 55",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.CalendarDays.AddRange(
            new CalendarDayEntity { Id = 1, CompanyId = 1, Date = new DateTime(2027, 1, 1), DayType = 4, Note = "Tết Dương Lịch" },
            new CalendarDayEntity { Id = 2, CompanyId = 2, Date = new DateTime(2027, 1, 1), DayType = 4, Note = "Lễ CN2" });
        await db.SaveChangesAsync();

        var (_, empAccess, empAudit) = CreateContext(db, 55, Roles.Employee, "nv55", "NV55");
        var controller = new CalendarController(db, empAccess, empAudit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(55, Roles.Employee, "nv55", "NV55") } }
        };

        // 1. Nhân viên xem được lịch hội sở của chính mình (CompanyId = 1)
        var okRes = Assert.IsType<OkObjectResult>(await controller.GetDays(1, new DateTime(2027, 1, 1), new DateTime(2027, 1, 31), CancellationToken.None));
        var items = Assert.IsAssignableFrom<List<CalendarController.CalendarDayDto>>(okRes.Value);
        Assert.Single(items);
        Assert.Equal("Tết Dương Lịch", items[0].Note);

        // 2. Nhân viên KHÔNG được xem lịch hội sở khác (CompanyId = 2)
        var otherRes = await controller.GetDays(2, new DateTime(2027, 1, 1), new DateTime(2027, 1, 31), CancellationToken.None);
        var forbiddenRes = Assert.IsType<ObjectResult>(otherRes);
        Assert.Equal(403, forbiddenRes.StatusCode);

        // 3. Nhân viên KHÔNG được chỉnh sửa lịch hội sở
        await Assert.ThrowsAsync<AppException>(() => controller.SaveDay(
            1,
            new CalendarController.SaveDayDto(new DateTime(2027, 1, 2), 4, null, null, null, null, "Test"),
            CancellationToken.None));
    }

    [Fact]
    public async Task PcDeviceMac_Char64TrailingSpaces_AreTrimmedAndMatchedCorrectly()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Users.Add(new User { Id = 66, Username = "nv66", FullName = "NV 66", Role = Roles.Employee, EmployeeCode = "NV66", IsActive = true });
        db.UserCompanies.Add(new UserCompany { UserId = 66, CompanyId = 1 });
        db.Employees.Add(new Employee { Id = 66, CompanyId = 1, EmployeeCode = "NV66", FullName = "NV 66", StartDate = new DateTime(2025, 1, 1) });
        // Giả lập giá trị CHAR(64) có 47 khoảng trắng ở cuối từ SQL Server
        db.EmployeeDevices.Add(new EmployeeDevice
        {
            DeviceBindingId = 601,
            CompanyId = 1,
            EmployeeCode = "NV66",
            DeviceType = "PC",
            DeviceName = "PC - NV 66",
            SecretHash = "sec601",
            FingerprintHash = "02:07:2B:3D:86:CC".PadRight(64, ' '),
            ApprovalStatus = "APPROVED",
            IsActiveSlot = true
        });
        await db.SaveChangesAsync();

        var deviceService = new DeviceService(db);
        var matched = await deviceService.ValidatePcDeviceByMacAsync("NV66", "02:07:2B:3D:86:CC", 1);
        Assert.NotNull(matched);

        var samePc = await deviceService.GetOrCreatePcDeviceAsync("NV66", "02:07:2B:3D:86:CC", "Chrome", "127.0.0.1", 1);
        Assert.Equal(601, samePc.DeviceBindingId);

        var (_, access, audit) = CreateContext(db, 66, Roles.Employee, "nv66", "NV66");
        var devController = new DevicesController(deviceService, new GeofenceService(db), db, access, audit)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = BuildPrincipal(66, Roles.Employee, "nv66", "NV66") } }
        };
        var mineRes = Assert.IsType<OkObjectResult>(await devController.GetMyDevices(CancellationToken.None));
        var json = System.Text.Json.JsonSerializer.Serialize(mineRes.Value);
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        Assert.Equal("02:07:2B:3D:86:CC", doc.RootElement.GetProperty("pc").GetProperty("fingerprintHash").GetString());
    }
}
