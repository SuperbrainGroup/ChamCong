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

public class HrmPrompts03To06Tests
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

    // =========================================================================
    // PROMPT 03: Profile 360, CCCD Uniqueness, Dependents
    // =========================================================================

    [Fact]
    public async Task Profile_Update_EnforcesCccdUniqueness()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });

        var emp1 = new Employee
        {
            Id = 1,
            CompanyId = 1,
            EmployeeCode = "SB001",
            FullName = "Nguyễn Văn A",
            EmploymentStatus = "PROBATION"
        };
        var emp2 = new Employee
        {
            Id = 2,
            CompanyId = 1,
            EmployeeCode = "SB002",
            FullName = "Trần Thị B",
            EmploymentStatus = "PROBATION"
        };
        db.Employees.AddRange(emp1, emp2);

        // Đã có profile 1 với CCCD "079090001111"
        db.EmployeeProfiles.Add(new EmployeeProfile
        {
            EmployeeId = 1,
            IdentityNumber = "079090001111"
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var env = new TestWebHostEnvironment();
        var controller = new EmployeeProfilesController(db, access, audit, env);

        // Cố tình update Emp 2 với cùng CCCD như Emp 1
        var updateDto = new EmployeeProfilesController.UpdateProfileDto
        {
            Gender = "FEMALE",
            DateOfBirth = new DateTime(1995, 5, 20),
            IdentityNumber = "079090001111", // Duplicate!
            TaxCode = "888999",
            BankAccountNumber = "123456",
            BankName = "Vietcombank",
            PermanentAddress = "TP.HCM"
        };

        var actionResult = await controller.UpdateProfile(2, updateDto, CancellationToken.None);
        var badRequest = Assert.IsType<BadRequestObjectResult>(actionResult);
        Assert.NotNull(badRequest.Value);
    }

    [Fact]
    public async Task Dependents_Crud_Success()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee { Id = 1, CompanyId = 1, EmployeeCode = "SB001", FullName = "Nguyễn Văn A" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var env = new TestWebHostEnvironment();
        var controller = new EmployeeProfilesController(db, access, audit, env);

        var addDto = new EmployeeProfilesController.SaveDependentDto
        {
            FullName = "Nguyễn Con A",
            Relationship = "CHILD",
            DateOfBirth = new DateTime(2020, 1, 1),
            TaxCode = "999888111",
            EffectiveFrom = new DateTime(2020, 1, 1)
        };

        var actionResult = await controller.AddDependent(1, addDto, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.NotNull(okResult.Value);

        // Query profile 360 to verify dependent is included
        var profileResult = await controller.GetProfile360(1, CancellationToken.None);
        var profileOk = Assert.IsType<OkObjectResult>(profileResult);
        Assert.NotNull(profileOk.Value);
    }

    // =========================================================================
    // PROMPT 04: Labor Contracts & Insurance KL >= 14 Monthly Scan
    // =========================================================================

    [Fact]
    public async Task Contract_Activate_UpdatesOfficialStatus_AndCreatesCareerHistoryAndInsuranceSuggestion()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        var emp = new Employee
        {
            Id = 10,
            CompanyId = 1,
            EmployeeCode = "SB010",
            FullName = "Lê Văn Thử Việc",
            EmploymentStatus = "PROBATION"
        };
        db.Employees.Add(emp);

        var contract = new LaborContract
        {
            Id = 100,
            EmployeeId = 10,
            ContractNumber = "HDLD-2026-001",
            ContractType = "FIXED_1Y",
            SignDate = DateTime.Today,
            EffectiveDate = DateTime.Today,
            BaseSalary = 12000000,
            AllowanceTotal = 2000000,
            Status = "DRAFT"
        };
        db.LaborContracts.Add(contract);
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var env = new TestWebHostEnvironment();
        var controller = new LaborContractsController(db, access, audit, env);

        var actionResult = await controller.Activate(100, CancellationToken.None);
        Assert.IsType<OkObjectResult>(actionResult);

        // Kiểm tra Employee được cập nhật thành OFFICIAL
        var updatedEmp = await db.Employees.FindAsync(10);
        Assert.NotNull(updatedEmp);
        Assert.Equal("OFFICIAL", updatedEmp.EmploymentStatus);

        // Kiểm tra Career History được tự động ghi nhận
        var careerHistory = await db.CareerHistories.FirstOrDefaultAsync(c => c.EmployeeId == 10);
        Assert.NotNull(careerHistory);
        Assert.Equal("PROMOTION", careerHistory.EventType);

        // Kiểm tra Social Insurance suggestion INCREASE
        var insuranceHistory = await db.InsuranceHistories.FirstOrDefaultAsync(h => h.EmployeeId == 10);
        Assert.NotNull(insuranceHistory);
        Assert.Equal("INCREASE", insuranceHistory.ChangeType);
    }

    [Fact]
    public async Task Insurance_ScanMonthly_DetectsUnpaidLeaveGte14Days_GeneratesDecreaseSuggestion()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        var emp = new Employee
        {
            Id = 20,
            CompanyId = 1,
            EmployeeCode = "SB020",
            FullName = "Phạm Thị Nghỉ Nhiều",
            EmploymentStatus = "OFFICIAL"
        };
        db.Employees.Add(emp);

        // Tạo bảo hiểm xã hội đang ACTIVE
        db.SocialInsurances.Add(new SocialInsurance
        {
            EmployeeId = 20,
            SocialInsuranceNo = "7912345678",
            IsParticipating = true,
            CurrentInsuredSalary = 10000000
        });

        // Tạo 15 ngày kết quả công nghỉ không lương (Code == 'KL') trong tháng 11/2026
        for (int day = 1; day <= 15; day++)
        {
            db.DayResults.Add(new DayResult
            {
                EmployeeId = 20,
                PeriodId = 1,
                Date = new DateTime(2026, 11, day),
                Code = "KL",
                PaidValue = 0
            });
        }
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var controller = new SocialInsurancesController(db, access, audit);

        var actionResult = await controller.ScanMonthlyAttendance(companyId: 1, month: "2026-11", ct: CancellationToken.None);
        Assert.IsType<OkObjectResult>(actionResult);

        // Kiểm tra hệ thống tự động sinh 1 bản ghi giảm BHXH
        var decreaseSuggestion = await db.InsuranceHistories.FirstOrDefaultAsync(h => h.EmployeeId == 20 && h.ChangeType == "DECREASE");
        Assert.NotNull(decreaseSuggestion);
        Assert.Contains("Nghỉ không lương", decreaseSuggestion.Reason);
        Assert.Equal("2026-11", decreaseSuggestion.EffectiveMonth);
    }

    // =========================================================================
    // PROMPT 05: 3-Tier Offboarding Gatekeeper & Director Approval
    // =========================================================================

    [Fact]
    public async Task Offboarding_Init_Generates11ChecklistItems_Across4Categories()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee { Id = 30, CompanyId = 1, EmployeeCode = "SB030", FullName = "Hoàng Văn Bàn Giao" });
        db.Employees.Add(new Employee { Id = 31, CompanyId = 1, EmployeeCode = "SB031", FullName = "Người Tiếp Nhận" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db);
        var audit = CreateAuditService(db, http);
        var controller = new OffboardingController(db, access, audit);

        var initDto = new OffboardingController.InitiateOffboardingDto
        {
            EmployeeId = 30,
            ResignType = "VOLUNTARY",
            ExpectedLastWorkingDate = DateTime.Today.AddDays(30),
            HandoverToEmployeeId = 31,
            Reason = "Chuyển nơi cư trú"
        };

        var actionResult = await controller.Initiate(initDto, CancellationToken.None);
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        Assert.NotNull(okResult.Value);

        // Kiểm tra tạo đủ 11 checklist items
        var checklists = await db.OffboardingChecklists.ToListAsync();
        Assert.Equal(11, checklists.Count);
        Assert.Contains(checklists, c => c.Category == "PHYSICAL_ASSET");
        Assert.Contains(checklists, c => c.Category == "DIGITAL_DATA");
        Assert.Contains(checklists, c => c.Category == "ONGOING_TASKS");
        Assert.Contains(checklists, c => c.Category == "INSURANCE_PAYROLL");
    }

    [Fact]
    public async Task Offboarding_DirectorApprove_RequiresDirectorRole_LocksLogin_AndMarksResigned()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });

        // Tạo User gắn với Nhân viên
        var user = new User { Id = 50, Username = "sb050", EmployeeCode = "SB050", FullName = "Nhân Sự Nghỉ", Role = Roles.Employee, IsLocked = false, IsActive = true };
        var emp = new Employee { Id = 50, CompanyId = 1, EmployeeCode = "SB050", FullName = "Nhân Sự Nghỉ", EmploymentStatus = "OFFICIAL" };
        var offboarding = new OffboardingRequest
        {
            Id = 500,
            EmployeeId = 50,
            Status = "READY_FOR_DIRECTOR",
            ExpectedLastWorkingDate = DateTime.Today
        };
        db.Users.Add(user);
        db.Employees.Add(emp);
        db.OffboardingRequests.Add(offboarding);
        await db.SaveChangesAsync();

        // 1. Nếu là role HR thường (không phải Director/Admin) => AppException Forbidden
        var (hrAccess, hrHttp) = CreateAccessService(db, userId: 101, role: Roles.HR);
        var hrAudit = CreateAuditService(db, hrHttp);
        var hrController = new OffboardingController(db, hrAccess, hrAudit);

        await Assert.ThrowsAsync<AppException>(() => hrController.DirectorApprove(500, CancellationToken.None));

        // 2. Nếu là role Director => Thành công duyệt chốt
        var (dirAccess, dirHttp) = CreateAccessService(db, userId: 102, role: Roles.Director);
        var dirAudit = CreateAuditService(db, dirHttp);
        var dirController = new OffboardingController(db, dirAccess, dirAudit);

        var dirAction = await dirController.DirectorApprove(500, CancellationToken.None);
        Assert.IsType<OkObjectResult>(dirAction);

        // Kiểm tra User bị khóa đăng nhập
        var updatedUser = await db.Users.FindAsync(50);
        Assert.NotNull(updatedUser);
        Assert.True(updatedUser.IsLocked);

        // Kiểm tra Employee được cập nhật RESIGNED
        var updatedEmp = await db.Employees.FindAsync(50);
        Assert.NotNull(updatedEmp);
        Assert.Equal("RESIGNED", updatedEmp.EmploymentStatus);

        // Kiểm tra Request chuyển thành COMPLETED
        var updatedReq = await db.OffboardingRequests.FindAsync(500);
        Assert.NotNull(updatedReq);
        Assert.Equal("COMPLETED", updatedReq.Status);
    }

    // =========================================================================
    // PROMPT 06: Daily Work Logs & Executive Director Dashboard
    // =========================================================================

    [Fact]
    public async Task DailyWorkLog_CheckInAndBranchSummary_Success()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee { Id = 60, CompanyId = 1, EmployeeCode = "SB060", FullName = "Nhân viên Báo cáo" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccessService(db, userId: 60, role: Roles.Employee, employeeCode: "SB060");
        var controller = new DailyWorkLogsController(db, access);

        var saveDto = new DailyWorkLogsController.SaveDailyWorkDto
        {
            KeyTasks = "1. Dạy 2 ca toán trí tuệ\n2. Trao đổi phụ huynh học viên mới",
            ProgressPercent = 100,
            Status = "COMPLETED",
            Notes = "Đã hoàn thành tốt"
        };

        var saveAction = await controller.Save(saveDto, CancellationToken.None);
        Assert.IsType<OkObjectResult>(saveAction);

        // Query today work log
        var todayAction = await controller.GetToday(CancellationToken.None);
        var okToday = Assert.IsType<OkObjectResult>(todayAction);
        Assert.NotNull(okToday.Value);

        // Query branch summary for manager
        var (mgrAccess, mgrHttp) = CreateAccessService(db, userId: 999, role: Roles.HR);
        var mgrController = new DailyWorkLogsController(db, mgrAccess);

        var summaryAction = await mgrController.GetBranchSummary(companyId: 1, date: DateTime.Today.ToString("yyyy-MM-dd"), ct: CancellationToken.None);
        var okSummary = Assert.IsType<OkObjectResult>(summaryAction);
        Assert.NotNull(okSummary.Value);
    }

    [Fact]
    public async Task LaborContracts_OnlyManageInsuranceSalary_ClearsDetailedAllowances_AndHidesDetailedSalaryFromHR()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở Superbrain" });
        db.Employees.Add(new Employee
        {
            Id = 70,
            CompanyId = 1,
            EmployeeCode = "SB070",
            FullName = "Nguyễn Văn Bảo Hiểm",
            EmploymentStatus = "PROBATION"
        });
        db.CareerHistories.Add(new CareerHistory
        {
            Id = 701,
            EmployeeId = 70,
            EventType = "SALARY_CHANGE",
            EffectiveDate = DateTime.Today.AddMonths(-1),
            OldSalary = 12000000m,
            NewSalary = 15000000m,
            Description = "Điều chỉnh lương định kỳ"
        });
        await db.SaveChangesAsync();

        var (hrAccess, hrHttp) = CreateAccessService(db, userId: 710, role: Roles.HR);
        var contractsController = new LaborContractsController(db, hrAccess, CreateAuditService(db, hrHttp), new TestWebHostEnvironment());

        // Tạo HĐLĐ chỉ lưu Lương đóng BHXH (dù payload có gửi kèm AllowanceTotal)
        var createRes = await contractsController.Create(new LaborContractsController.SaveContractDto
        {
            EmployeeId = 70,
            ContractNumber = "HDLD-BH-001",
            ContractType = "FIXED_1Y",
            SignDate = DateTime.Today,
            EffectiveDate = DateTime.Today,
            InsuranceSalary = 5500000m,
            BaseSalary = 15000000m,
            AllowanceTotal = 2500000m,
            AllowancesJson = "{\"lunch\":1000000}",
            Status = "ACTIVE"
        }, CancellationToken.None);

        var createdResult = Assert.IsType<CreatedAtActionResult>(createRes);
        var savedContract = Assert.IsType<LaborContract>(createdResult.Value);
        Assert.Equal(5500000m, savedContract.BaseSalary);
        Assert.Equal(0m, savedContract.AllowanceTotal);
        Assert.Null(savedContract.AllowancesJson);

        var ins = await db.SocialInsurances.FirstAsync(s => s.EmployeeId == 70);
        Assert.Equal(5500000m, ins.CurrentInsuredSalary);

        // CareerHistory tạo từ HĐLĐ không gán NewSalary chi tiết
        var autoCareer = await db.CareerHistories.FirstAsync(c => c.EmployeeId == 70 && c.DecisionNumber == "HDLD-BH-001");
        Assert.Null(autoCareer.NewSalary);

        // HR không được xem OldSalary/NewSalary trong CareerHistories & bị chặn ghi lương chi tiết
        var hrCareerController = new CareerHistoriesController(db, hrAccess, CreateAuditService(db, hrHttp));
        var hrGetRes = Assert.IsType<OkObjectResult>(await hrCareerController.GetByEmployee(70, CancellationToken.None));
        var hrCareerList = Assert.IsAssignableFrom<IEnumerable<object>>(hrGetRes.Value);
        var salaryRow = hrCareerList.First(item => (int)item.GetType().GetProperty("Id")!.GetValue(item)! == 701);
        Assert.Null(salaryRow.GetType().GetProperty("OldSalary")!.GetValue(salaryRow));
        Assert.Null(salaryRow.GetType().GetProperty("NewSalary")!.GetValue(salaryRow));

        await Assert.ThrowsAsync<AppException>(() => hrCareerController.Create(new CareerHistoriesController.SaveCareerHistoryDto
        {
            EmployeeId = 70,
            EventType = "SALARY_CHANGE",
            EffectiveDate = DateTime.Today,
            OldSalary = 15000000m,
            NewSalary = 18000000m,
            Description = "HR thử sửa lương chi tiết"
        }, CancellationToken.None));

        // Director có quyền xem lương chi tiết trong CareerHistories
        var (dirAccess, dirHttp) = CreateAccessService(db, userId: 711, role: Roles.Director);
        var dirCareerController = new CareerHistoriesController(db, dirAccess, CreateAuditService(db, dirHttp));
        var dirGetRes = Assert.IsType<OkObjectResult>(await dirCareerController.GetByEmployee(70, CancellationToken.None));
        var dirCareerList = Assert.IsAssignableFrom<IEnumerable<object>>(dirGetRes.Value);
        var dirSalaryRow = dirCareerList.First(item => (int)item.GetType().GetProperty("Id")!.GetValue(item)! == 701);
        Assert.Equal(12000000m, (decimal?)dirSalaryRow.GetType().GetProperty("OldSalary")!.GetValue(dirSalaryRow));
        Assert.Equal(15000000m, (decimal?)dirSalaryRow.GetType().GetProperty("NewSalary")!.GetValue(dirSalaryRow));
    }

}
