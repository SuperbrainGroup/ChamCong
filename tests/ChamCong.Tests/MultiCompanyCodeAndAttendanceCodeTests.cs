using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ChamCong.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace ChamCong.Tests;

public class MultiCompanyCodeAndAttendanceCodeTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new AppDbContext(options);
    }

    private static (AccessService Access, DefaultHttpContext HttpContext) CreateAccess(
        AppDbContext db,
        int userId,
        string username,
        string role,
        string? employeeCode = null)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, role)
        };
        if (!string.IsNullOrWhiteSpace(employeeCode))
        {
            claims.Add(new Claim("employee_code", employeeCode));
        }

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, accessor), httpContext);
    }

    [Fact]
    public async Task SameEmployeeCodeAcrossCompanies_PersonalTimesheetAndAccess_LoadsOwnCompanyOnly()
    {
        using var db = CreateInMemoryDb();

        db.Companies.AddRange(
            new Company { Id = 1, Code = "SPB1", Name = "Hội sở 1" },
            new Company { Id = 2, Code = "SPB2", Name = "Hội sở 2" }
        );

        db.Users.AddRange(
            new User { Id = 10, Username = "nv_spb1", FullName = "Nguyễn Văn A", Role = Roles.Employee, EmployeeCode = "00001", IsActive = true },
            new User { Id = 20, Username = "nv_spb2", FullName = "Trần Thị B", Role = Roles.Employee, EmployeeCode = "00001", IsActive = true }
        );
        db.UserCompanies.AddRange(
            new UserCompany { UserId = 10, CompanyId = 1 },
            new UserCompany { UserId = 20, CompanyId = 2 }
        );

        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, EmployeeCode = "00001", FullName = "Nguyễn Văn A", StartDate = new DateTime(2026, 1, 1) },
            new Employee { Id = 202, CompanyId = 2, EmployeeCode = "00001", FullName = "Trần Thị B", StartDate = new DateTime(2026, 1, 1) }
        );

        db.Periods.AddRange(
            new Period { Id = 1001, CompanyId = 1, Month = 10, Year = 2026, FromDate = new DateTime(2026, 10, 1), ToDate = new DateTime(2026, 10, 31), StandardDays = 26, Status = PeriodStatus.Closed },
            new Period { Id = 2002, CompanyId = 2, Month = 11, Year = 2026, FromDate = new DateTime(2026, 11, 1), ToDate = new DateTime(2026, 11, 30), StandardDays = 26, Status = PeriodStatus.Closed }
        );

        db.DayResults.AddRange(
            new DayResult { Id = 1, PeriodId = 1001, EmployeeId = 101, Date = new DateTime(2026, 10, 5), Code = "1", AutoCode = "1" },
            new DayResult { Id = 2, PeriodId = 2002, EmployeeId = 202, Date = new DateTime(2026, 11, 5), Code = "P", AutoCode = "P" }
        );
        await db.SaveChangesAsync();

        var (access2, http2) = CreateAccess(db, 20, "nv_spb2", Roles.Employee, "00001");
        // Even with a spoofed header pointing at company 1, Employee 2 must never resolve Company 1's employee
        http2.Request.Headers["X-Company-Id"] = "1";

        var resolvedEmp2 = await access2.GetCurrentEmployeeAsync();
        Assert.NotNull(resolvedEmp2);
        Assert.Equal(202, resolvedEmp2!.Id);
        Assert.Equal(2, resolvedEmp2.CompanyId);
        Assert.Equal("Trần Thị B", resolvedEmp2.FullName);

        var pubService = new TimesheetPublicationService(db, NullLogger<TimesheetPublicationService>.Instance);
        var audit = new AuditService(db, new HttpContextAccessor { HttpContext = http2 });
        var leaveService = new LeaveService(db);

        var controller2 = new TimesheetController(pubService, db, audit, leaveService, access2)
        {
            ControllerContext = new ControllerContext { HttpContext = http2 }
        };

        var periodsRes = Assert.IsType<OkObjectResult>(await controller2.GetMyPeriods(CancellationToken.None, companyId: 1));
        var periodsJson = JsonDocument.Parse(JsonSerializer.Serialize(periodsRes.Value)).RootElement;
        Assert.Equal(1, periodsJson.GetArrayLength());
        Assert.Equal(2002, periodsJson[0].GetProperty("id").GetInt32());

        var tsRes = Assert.IsType<OkObjectResult>(await controller2.GetMyTimesheet(periodId: 0, CancellationToken.None, companyId: 1));
        var tsJson = JsonDocument.Parse(JsonSerializer.Serialize(tsRes.Value)).RootElement;
        Assert.Equal(202, tsJson.GetProperty("employee").GetProperty("Id").GetInt32());
        Assert.Equal("Trần Thị B", tsJson.GetProperty("employee").GetProperty("FullName").GetString());
        Assert.Equal(2002, tsJson.GetProperty("period").GetProperty("id").GetInt32());

        // Verify Company 1 user still loads Company 1's employee
        var (access1, http1) = CreateAccess(db, 10, "nv_spb1", Roles.Employee, "00001");
        var controller1 = new TimesheetController(pubService, db, audit, leaveService, access1)
        {
            ControllerContext = new ControllerContext { HttpContext = http1 }
        };
        var ts1Res = Assert.IsType<OkObjectResult>(await controller1.GetMyTimesheet(periodId: 0, CancellationToken.None));
        var ts1Json = JsonDocument.Parse(JsonSerializer.Serialize(ts1Res.Value)).RootElement;
        Assert.Equal(101, ts1Json.GetProperty("employee").GetProperty("Id").GetInt32());
        Assert.Equal("Nguyễn Văn A", ts1Json.GetProperty("employee").GetProperty("FullName").GetString());
        Assert.Equal(1001, ts1Json.GetProperty("period").GetProperty("id").GetInt32());
    }

    [Fact]
    public async Task MasterDataCodes_AdminCanCreateRenameAndDeletePerCompany()
    {
        using var db = CreateInMemoryDb();
        db.Companies.AddRange(
            new Company { Id = 1, Code = "SPB1", Name = "Hội sở 1" },
            new Company { Id = 2, Code = "SPB2", Name = "Hội sở 2" }
        );
        db.Employees.AddRange(
            new Employee { Id = 10, CompanyId = 1, EmployeeCode = "NV01", FullName = "NV 1" },
            new Employee { Id = 20, CompanyId = 2, EmployeeCode = "NV02", FullName = "NV 2" }
        );
        db.Periods.AddRange(
            new Period { Id = 100, CompanyId = 1, Month = 11, Year = 2026, FromDate = new DateTime(2026, 11, 1), ToDate = new DateTime(2026, 11, 30) },
            new Period { Id = 200, CompanyId = 2, Month = 11, Year = 2026, FromDate = new DateTime(2026, 11, 1), ToDate = new DateTime(2026, 11, 30) }
        );
        db.AttendanceCodes.AddRange(
            new AttendanceCode { Id = 1, CompanyId = 1, Code = "P/2K", Name = "Nghỉ 0.5P + 0.5KL", AnnualLeaveValue = 0.5m, FundType = 1, FundDeduct = 0.5m, SortOrder = 7, IsSystem = true },
            new AttendanceCode { Id = 2, CompanyId = 2, Code = "P/2K", Name = "Nghỉ 0.5P + 0.5KL", AnnualLeaveValue = 0.5m, FundType = 1, FundDeduct = 0.5m, SortOrder = 7, IsSystem = true },
            new AttendanceCode { Id = 3, CompanyId = 2, Code = "L/2", Name = "Nghỉ lễ nửa ngày", WorkValue = 0.5m, HolidayValue = 0.5m, IsHalfLeave = true, SortOrder = 4, IsSystem = true },
            new AttendanceCode { Id = 4, CompanyId = 2, Code = "BL/2", Name = "Nghỉ bù nửa ngày", WorkValue = 0.5m, AnnualLeaveValue = 0.5m, IsHalfLeave = true, FundType = 2, FundDeduct = 0.5m, SortOrder = 9, IsSystem = true }
        );
        db.DayResults.AddRange(
            new DayResult { Id = 50, PeriodId = 100, EmployeeId = 10, Date = new DateTime(2026, 11, 2), Code = "P/2K", AutoCode = "P/2K" },
            new DayResult { Id = 51, PeriodId = 200, EmployeeId = 20, Date = new DateTime(2026, 11, 2), Code = "P/2K", AutoCode = "P/2K" }
        );
        db.LeaveRequests.Add(new LeaveRequest { Id = 60, CompanyId = 2, EmployeeId = 20, Date = new DateTime(2026, 11, 2), Code = "P/2K" });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 1, "admin", Roles.Admin);
        var audit = new AuditService(db, new HttpContextAccessor { HttpContext = http });
        var ctrl = new MasterDataController(db, access, audit)
        {
            ControllerContext = new ControllerContext { HttpContext = http }
        };

        // 1. Add custom code CT in company 2
        var createRes = await ctrl.CreateCode(2, new MasterDataController.SaveAttendanceCodeDto(
            "CT", "Công tác ngoài hội sở", 1m, 0m, 0m, 0m, 0, 0m, false, "DBEAFE", 15, "Có quyết định công tác"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(createRes);
        Assert.True(await db.AttendanceCodes.AnyAsync(c => c.CompanyId == 2 && c.Code == "CT" && !c.IsSystem));
        Assert.False(await db.AttendanceCodes.AnyAsync(c => c.CompanyId == 1 && c.Code == "CT"));

        // Duplicate rejection (case-insensitive)
        var dupRes = await ctrl.CreateCode(2, new MasterDataController.SaveAttendanceCodeDto(
            "ct", "Trùng", 1m, 0m, 0m, 0m, 0, 0m, false, null, 16, null), CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(dupRes);

        // 2. Rename code "P/2K" -> "P2K" in company 2 cascades inside company 2 only
        var updateRes = await ctrl.UpdateCode(2, 2, new MasterDataController.SaveAttendanceCodeDto(
            "P2K", "Nghỉ nửa phép + nửa không lương", 0m, 0m, 0.5m, 0m, 1, 0.5m, true, "F8C9CF", 7, null), CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateRes);

        var c2Code = await db.AttendanceCodes.FindAsync(2);
        var c1Code = await db.AttendanceCodes.FindAsync(1);
        var dr2 = await db.DayResults.FindAsync(51L);
        var dr1 = await db.DayResults.FindAsync(50L);
        var lr2 = await db.LeaveRequests.FindAsync(60);

        Assert.Equal("P2K", c2Code!.Code);
        Assert.Equal("P2K", dr2!.Code);
        Assert.Equal("P2K", dr2.AutoCode);
        Assert.Equal("P2K", lr2!.Code);
        Assert.Equal("P/2K", c1Code!.Code);
        Assert.Equal("P/2K", dr1!.Code);

        // 3. Delete unused system codes (L/2, BL/2) in company 2
        Assert.IsType<OkObjectResult>(await ctrl.DeleteCode(2, 3, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await ctrl.DeleteCode(2, 4, CancellationToken.None));
        Assert.False(await db.AttendanceCodes.AnyAsync(c => c.CompanyId == 2 && (c.Code == "L/2" || c.Code == "BL/2")));

        // Deleting a code currently used in DayResults is blocked safely
        var blockedDel = await ctrl.DeleteCode(2, 2, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(blockedDel);
    }

    [Fact]
    public async Task PartTimeSchedule_Branch13To20_Excludes08To17AndAllowsCustomShiftTimes()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 2, Code = "SPB2", Name = "Cơ sở Chiều Tối" });
        db.ParameterValues.AddRange(
            new ParameterValue { CompanyId = 2, Code = ParamCatalog.ShiftStandardHours, Value = "13:00-20:00", EffectiveFrom = DateTime.Today.AddDays(-1) },
            new ParameterValue { CompanyId = 2, Code = ParamCatalog.LunchBreakMinutes, Value = "0", EffectiveFrom = DateTime.Today.AddDays(-1) }
        );
        db.Users.Add(new User { Id = 30, Username = "pt_spb2", FullName = "NV Part-time", Role = Roles.Employee, EmployeeCode = "PT01", IsActive = true });
        db.UserCompanies.Add(new UserCompany { UserId = 30, CompanyId = 2 });
        db.Employees.Add(new Employee
        {
            Id = 301,
            CompanyId = 2,
            EmployeeCode = "PT01",
            FullName = "NV Part-time",
            EmployeeType = "PARTTIME",
            StartDate = DateTime.Today.AddDays(-10)
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 30, "pt_spb2", Roles.Employee, "PT01");
        var audit = new AuditService(db, new HttpContextAccessor { HttpContext = http });
        var ctrl = new WorkSchedulesController(db, access, audit)
        {
            ControllerContext = new ControllerContext { HttpContext = http }
        };

        // 1. GetMySchedules exposes 13:00-20:00 shift options and NO 08:00-17:00 or MORNING shift
        var myRes = Assert.IsType<OkObjectResult>(await ctrl.GetMySchedules(null, null, CancellationToken.None));
        var myJson = JsonDocument.Parse(JsonSerializer.Serialize(myRes.Value)).RootElement;
        var companyShift = myJson.GetProperty("companyShift");
        Assert.Equal("13:00", companyShift.GetProperty("ShiftStart").GetString());
        Assert.Equal("20:00", companyShift.GetProperty("ShiftEnd").GetString());

        var availCodes = companyShift.GetProperty("AvailableShifts").EnumerateArray()
            .Select(x => x.GetProperty("Code").GetString())
            .ToList();
        Assert.DoesNotContain("MORNING", availCodes);
        Assert.Contains("FULL", availCodes);

        var tomorrow = DateTime.Today.AddDays(1);

        // 2. Trying to register MORNING or 08:00-17:00 on 13:00-20:00 branch is rejected
        var badMorning = await ctrl.RegisterSchedules(new WorkSchedulesController.RegisterScheduleRequest
        {
            Dates = new List<DateTime> { tomorrow },
            ShiftCode = "MORNING"
        }, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(badMorning);

        var bad08To17 = await ctrl.RegisterSchedules(new WorkSchedulesController.RegisterScheduleRequest
        {
            Dates = new List<DateTime> { tomorrow },
            ShiftCode = "CUSTOM",
            StartTime = "08:00",
            EndTime = "17:00"
        }, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(bad08To17);

        // 3. Part-time employee can register custom time window within 13:00-20:00
        var customOk = await ctrl.RegisterSchedules(new WorkSchedulesController.RegisterScheduleRequest
        {
            Dates = new List<DateTime> { tomorrow },
            ShiftCode = "CUSTOM",
            StartTime = "14:30",
            EndTime = "19:00",
            Note = "Dạy ca tối"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(customOk);

        var saved = await db.WorkSchedules.FirstOrDefaultAsync(s => s.CompanyId == 2 && s.EmployeeCode == "PT01" && s.WorkDate == tomorrow);
        Assert.NotNull(saved);
        Assert.Equal("CUSTOM", saved!.ShiftCode);
        Assert.Equal("14:30", saved.StartTime);
        Assert.Equal("19:00", saved.EndTime);

        // 4. Registering FULL resolves to 13:00-20:00 (not 08:00-17:00)
        var dayAfter = DateTime.Today.AddDays(2);
        var fullOk = await ctrl.RegisterSchedules(new WorkSchedulesController.RegisterScheduleRequest
        {
            Dates = new List<DateTime> { dayAfter },
            ShiftCode = "FULL"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(fullOk);

        var savedFull = await db.WorkSchedules.FirstOrDefaultAsync(s => s.CompanyId == 2 && s.EmployeeCode == "PT01" && s.WorkDate == dayAfter);
        Assert.NotNull(savedFull);
        Assert.Equal("FULL", savedFull!.ShiftCode);
        Assert.Equal("13:00", savedFull.StartTime);
        Assert.Equal("20:00", savedFull.EndTime);
    }
}
