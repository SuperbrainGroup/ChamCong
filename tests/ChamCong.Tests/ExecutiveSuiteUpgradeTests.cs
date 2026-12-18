using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class ExecutiveSuiteUpgradeTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static (DefaultHttpContext Http, AccessService Access, AuditService Audit) CreateContext(
        AppDbContext db,
        int userId,
        string role,
        string? employeeCode = null,
        params int[] companyIds)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User
            {
                Id = userId,
                Username = $"u{userId}",
                FullName = $"User {userId}",
                Role = role,
                EmployeeCode = employeeCode,
                IsActive = true
            });
            foreach (var cid in companyIds)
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

        var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock")) };
        var accessor = new HttpContextAccessor { HttpContext = http };
        return (http, new AccessService(db, accessor), new AuditService(db, accessor));
    }

    [Fact]
    public async Task RecurringServices_RbacIsolation_AndCycleAdvance_WorkAccurately()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở chính", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Kỹ thuật" });
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "EMP1", FullName = "Nguyễn A", StartDate = DateTime.Today.AddYears(-1) },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 10, EmployeeCode = "EMP2", FullName = "Trần B (TP)", StartDate = DateTime.Today.AddYears(-1) },
            new Employee { Id = 103, CompanyId = 1, DepartmentId = 10, EmployeeCode = "EMP3", FullName = "Lê C", StartDate = DateTime.Today.AddYears(-1) }
        );
        await db.SaveChangesAsync();

        // 1. Director tạo khoản VPS và gán cho EMP1 quản lý
        var (dirHttp, dirAccess, dirAudit) = CreateContext(db, 1, Roles.Director, null, 1);
        var dirCtrl = new RecurringServicesController(db, dirAccess, dirAudit)
        {
            ControllerContext = new ControllerContext { HttpContext = dirHttp }
        };
        var createRes = await dirCtrl.Create(new RecurringServicesController.SaveRecurringServiceDto
        {
            CompanyId = 1,
            Name = "VPS Production",
            Category = "HOSTING_SERVER",
            Amount = 2_500_000,
            BillingCycle = "MONTHLY",
            NextDueDate = new DateTime(2026, 1, 31),
            OwnerEmployeeId = 101
        }, CancellationToken.None);
        var createdJson = JsonDocument.Parse(JsonSerializer.Serialize((createRes as OkObjectResult)!.Value));
        int vpsId = createdJson.RootElement.GetProperty("id").GetInt32();

        // 2. EMP1 tự tạo 1 khoản Internet và thêm EMP2 cùng quản lý
        var (emp1Http, emp1Access, emp1Audit) = CreateContext(db, 2, Roles.Employee, "EMP1", 1);
        var emp1Ctrl = new RecurringServicesController(db, emp1Access, emp1Audit)
        {
            ControllerContext = new ControllerContext { HttpContext = emp1Http }
        };
        var emp1CreateRes = await emp1Ctrl.Create(new RecurringServicesController.SaveRecurringServiceDto
        {
            CompanyId = 1,
            Name = "Internet Viettel",
            Category = "INTERNET_TELECOM",
            Amount = 880_000,
            BillingCycle = "MONTHLY",
            NextDueDate = new DateTime(2026, 12, 20),
            ManagerEmployeeIds = new List<int> { 102 }
        }, CancellationToken.None);
        var netId = JsonDocument.Parse(JsonSerializer.Serialize((emp1CreateRes as OkObjectResult)!.Value))
            .RootElement.GetProperty("id").GetInt32();

        // Director thấy cả 2 khoản
        var dirList = await dirCtrl.GetAll(1, null, null, null, null, null, null, null, CancellationToken.None) as OkObjectResult;
        var dirItems = JsonDocument.Parse(JsonSerializer.Serialize(dirList!.Value)).RootElement.GetProperty("items");
        Assert.Equal(2, dirItems.GetArrayLength());

        // EMP1 thấy cả 2 khoản (1 được Director gán + 1 tự tạo)
        var emp1List = await emp1Ctrl.GetAll(1, null, null, null, null, null, null, null, CancellationToken.None) as OkObjectResult;
        Assert.Equal(2, JsonDocument.Parse(JsonSerializer.Serialize(emp1List!.Value)).RootElement.GetProperty("items").GetArrayLength());

        // EMP2 chỉ thấy khoản Internet (1 khoản được EMP1 thêm làm đồng quản lý)
        var (emp2Http, emp2Access, emp2Audit) = CreateContext(db, 3, Roles.Employee, "EMP2", 1);
        var emp2Ctrl = new RecurringServicesController(db, emp2Access, emp2Audit)
        {
            ControllerContext = new ControllerContext { HttpContext = emp2Http }
        };
        var emp2List = await emp2Ctrl.GetAll(1, null, null, null, null, null, null, null, CancellationToken.None) as OkObjectResult;
        Assert.Equal(1, JsonDocument.Parse(JsonSerializer.Serialize(emp2List!.Value)).RootElement.GetProperty("items").GetArrayLength());

        // EMP3 không thấy khoản nào và bị chặn 403 khi cố gọi GetById
        var (emp3Http, emp3Access, emp3Audit) = CreateContext(db, 4, Roles.Employee, "EMP3", 1);
        var emp3Ctrl = new RecurringServicesController(db, emp3Access, emp3Audit)
        {
            ControllerContext = new ControllerContext { HttpContext = emp3Http }
        };
        var emp3List = await emp3Ctrl.GetAll(1, null, null, null, null, null, null, null, CancellationToken.None) as OkObjectResult;
        Assert.Equal(0, JsonDocument.Parse(JsonSerializer.Serialize(emp3List!.Value)).RootElement.GetProperty("items").GetArrayLength());
        var forbidden = await emp3Ctrl.GetById(netId, CancellationToken.None) as ObjectResult;
        Assert.Equal(403, forbidden!.StatusCode);

        // MarkPaid cho VPS (hạn 31/01/2026) -> tịnh tiến an toàn sang 28/02/2026 (khôi phục HttpContext cho EMP1)
        var (emp1PayHttp, emp1PayAccess, emp1PayAudit) = CreateContext(db, 2, Roles.Employee, "EMP1", 1);
        var emp1PayCtrl = new RecurringServicesController(db, emp1PayAccess, emp1PayAudit)
        {
            ControllerContext = new ControllerContext { HttpContext = emp1PayHttp }
        };
        var paidRes = await emp1PayCtrl.MarkPaid(vpsId, new RecurringServicesController.MarkPaidDto
        {
            PaidDate = new DateTime(2026, 1, 30),
            AdvanceCycle = true
        }, CancellationToken.None) as OkObjectResult;
        Assert.NotNull(paidRes);
        var nextDue = JsonDocument.Parse(JsonSerializer.Serialize(paidRes!.Value)).RootElement.GetProperty("nextDueDate").GetString();
        Assert.Equal("2026-02-28", nextDue);
    }

    [Fact]
    public async Task ExecutiveCalendar_AggregatesBirthdaysServicesContractsAndSchedulesInOneView()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Vận hành" });
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, DepartmentId = 10, EmployeeCode = "NV01", FullName = "Nguyễn Sinh Nhật", EmployeeType = "STANDARD", EmploymentStatus = "OFFICIAL", StartDate = new DateTime(2024, 1, 1) },
            new Employee { Id = 102, CompanyId = 1, DepartmentId = 10, EmployeeCode = "PT01", FullName = "Trần PartTime", EmployeeType = "PARTTIME", EmploymentStatus = "OFFICIAL", StartDate = new DateTime(2025, 1, 1) }
        );
        db.EmployeeProfiles.Add(new EmployeeProfile { EmployeeId = 101, DateOfBirth = new DateTime(1996, 2, 29) }); // Leap-year birthday
        db.LaborContracts.Add(new LaborContract
        {
            Id = 1,
            EmployeeId = 101,
            ContractNumber = "HD-2026-01",
            ContractType = "FIXED_1Y",
            SignDate = new DateTime(2025, 2, 15),
            EffectiveDate = new DateTime(2025, 2, 15),
            ExpiryDate = new DateTime(2026, 2, 15),
            Status = "ACTIVE"
        });
        db.RecurringServices.Add(new RecurringService
        {
            Id = 1,
            CompanyId = 1,
            ServiceCode = "DV-001",
            Name = "Gia hạn tên miền",
            EntryType = "EXPENSE",
            Category = "DOMAIN_SSL",
            Amount = 450_000,
            BillingCycle = "YEARLY",
            DueDay = 20,
            NextDueDate = new DateTime(2026, 2, 20),
            Status = "ACTIVE",
            CreatedByUserId = 1
        });
        db.WorkSchedules.Add(new WorkSchedule
        {
            ScheduleId = 1,
            CompanyId = 1,
            EmployeeId = 102,
            EmployeeCode = "PT01",
            WorkDate = new DateTime(2026, 2, 10),
            ShiftCode = "MORNING",
            Status = "REGISTERED"
        });
        await db.SaveChangesAsync();

        var (http, access, _) = CreateContext(db, 1, Roles.Director, null, 1);
        var ctrl = new DashboardController(db, access) { ControllerContext = new ControllerContext { HttpContext = http } };
        var res = await ctrl.GetExecutiveCalendar(1, 2, 2026, CancellationToken.None) as OkObjectResult;
        Assert.NotNull(res);

        var root = JsonDocument.Parse(JsonSerializer.Serialize(res!.Value)).RootElement;
        var summary = root.GetProperty("summary");
        Assert.Equal(1, summary.GetProperty("birthdaysCount").GetInt32());
        Assert.Equal(1, summary.GetProperty("servicesDueCount").GetInt32());
        Assert.Equal(1, summary.GetProperty("contractsExpiringCount").GetInt32());
        Assert.Equal(1, summary.GetProperty("scheduleDaysCount").GetInt32());
        // 29/02 trên năm 2026 không nhuận được chuẩn hóa an toàn thành 28/02/2026
        Assert.Equal("2026-02-28", root.GetProperty("birthdays")[0].GetProperty("date").GetString());
    }

    private sealed class StubHttpMessageHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> _handler;
        public StubHttpMessageHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler) => _handler = handler;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => _handler(request, cancellationToken);
    }

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        private readonly HttpMessageHandler _handler;
        public StubHttpClientFactory(HttpMessageHandler handler) => _handler = handler;
        public HttpClient CreateClient(string name) => new(_handler, disposeHandler: false);
    }

    [Fact]
    public async Task AiProviderService_AutoProbesWorkingModel_AndFailsGracefullyWhenNoModelWorks()
    {
        // Case 1: Model đầu trả 404, model thứ 2 (gpt-4.1-mini) trả 200 -> tự chọn gpt-4.1-mini
        var fallbackHandler = new StubHttpMessageHandler(async (req, ct) =>
        {
            var body = req.Content != null ? await req.Content.ReadAsStringAsync(ct) : "";
            if (body.Contains("gpt-4o-mini"))
                return new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent("{\"error\":{\"message\":\"model not found\"}}") };
            if (body.Contains("gpt-4.1-mini"))
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("{\"choices\":[{\"message\":{\"content\":\"OK\"}}]}", Encoding.UTF8, "application/json")
                };
            return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        });

        var svc1 = new AiProviderService(new StubHttpClientFactory(fallbackHandler));
        var probeOk = await svc1.TestAndDetectModelAsync("sk-test-valid-key-123456");
        Assert.True(probeOk.Success);
        Assert.Equal("openai", probeOk.Provider);
        Assert.Equal("gpt-4.1-mini", probeOk.Model);

        // Case 2: Mọi provider đều 401 -> trả về Success = false kèm thông báo lỗi ngay
        var failHandler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized)
            {
                Content = new StringContent("{\"error\":{\"message\":\"Invalid API key\"}}")
            }));
        var svc2 = new AiProviderService(new StubHttpClientFactory(failHandler));
        var probeFail = await svc2.TestAndDetectModelAsync("AIzaInvalidKey1234567890");
        Assert.False(probeFail.Success);
        Assert.Contains("Không tìm thấy model AI nào sử dụng được", probeFail.Message);
    }
}
