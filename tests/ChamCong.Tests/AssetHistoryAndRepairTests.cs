using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class AssetHistoryAndRepairTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("AssetHistTest_" + Guid.NewGuid())
            .Options;
        return new AppDbContext(options);
    }

    private static (AccessService Access, HttpContextAccessor Http) CreateHrAccess(AppDbContext db)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, "1"),
            new(ClaimTypes.Name, "hr_admin"),
            new(ClaimTypes.Role, Roles.Admin)
        };
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, accessor), accessor);
    }

    [Fact]
    public async Task Assign_RepairDuringUsage_Transfer_Return_BuildsAccuratePeriodsAndRepairCosts()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "HQ", IsActive = true });
        db.Users.Add(new User { Id = 1, Username = "hr_admin", FullName = "HR Admin", Role = Roles.Admin });
        db.Employees.AddRange(
            new Employee { Id = 101, CompanyId = 1, EmployeeCode = "NV01", FullName = "Nguyen Van A", StartDate = DateTime.Today.AddYears(-1) },
            new Employee { Id = 102, CompanyId = 1, EmployeeCode = "NV02", FullName = "Tran Thi B", StartDate = DateTime.Today.AddYears(-1) }
        );
        db.Assets.Add(new Asset
        {
            Id = 10,
            CompanyId = 1,
            AssetCode = "LAP-001",
            AssetName = "Laptop Dell",
            Category = "LAPTOP",
            Status = "AVAILABLE"
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateHrAccess(db);
        var ctrl = new AssetsController(db, access, new AuditService(db, http));

        // 1. Assign to NV01 on Jan 1
        var jan1 = new DateTime(2026, 1, 1, 9, 0, 0);
        Assert.IsType<OkObjectResult>(await ctrl.Assign(10, new AssetsController.AssignmentRequest
        {
            EmployeeId = 101,
            ActionDate = jan1,
            ConditionNote = "Máy mới 100%"
        }, CancellationToken.None));

        // 2. Record repair while assigned to NV01 on Jan 15 (500,000 đ)
        var jan15 = new DateTime(2026, 1, 15, 14, 0, 0);
        Assert.IsType<OkObjectResult>(await ctrl.RecordRepair(10, new AssetsController.RecordRepairRequest
        {
            RepairDate = jan15,
            RepairCost = 500000m,
            RepairVendor = "Dell Service",
            ConditionNote = "Thay bàn phím bị liệt"
        }, CancellationToken.None));

        // 3. Transfer to NV02 on Feb 1
        var feb1 = new DateTime(2026, 2, 1, 10, 0, 0);
        Assert.IsType<OkObjectResult>(await ctrl.Transfer(10, new AssetsController.AssignmentRequest
        {
            EmployeeId = 102,
            ActionDate = feb1,
            ConditionNote = "Bàn giao lại cho NV02"
        }, CancellationToken.None));

        // 4. Return from NV02 on Feb 10
        var feb10 = new DateTime(2026, 2, 10, 17, 0, 0);
        Assert.IsType<OkObjectResult>(await ctrl.Return(10, new AssetsController.AssetActionRequest
        {
            ActionDate = feb10,
            ConditionNote = "Hoàn trả bình thường"
        }, CancellationToken.None));

        var historyRes = Assert.IsType<OkObjectResult>(await ctrl.GetHistory(10, CancellationToken.None));
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(historyRes.Value));
        var root = doc.RootElement;

        // Summary check
        var summary = root.GetProperty("summary");
        Assert.Equal(2, summary.GetProperty("totalAssignments").GetInt32());
        Assert.Equal(1, summary.GetProperty("totalRepairs").GetInt32());
        Assert.Equal(500000m, summary.GetProperty("totalRepairCost").GetDecimal());

        // Periods check (most recent first: NV02 then NV01)
        var periods = root.GetProperty("periods");
        Assert.Equal(2, periods.GetArrayLength());

        var p2 = periods[0]; // NV02: Feb 1 -> Feb 10 (10 days), no repairs
        Assert.Equal("Tran Thi B", p2.GetProperty("EmployeeName").GetString());
        Assert.Equal(10, p2.GetProperty("DurationDays").GetInt32());
        Assert.False(p2.GetProperty("HasRepairs").GetBoolean());
        Assert.Equal(0m, p2.GetProperty("PeriodRepairCost").GetDecimal());

        var p1 = periods[1]; // NV01: Jan 1 -> Feb 1 (32 days), 1 repair = 500,000
        Assert.Equal("Nguyen Van A", p1.GetProperty("EmployeeName").GetString());
        Assert.Equal(32, p1.GetProperty("DurationDays").GetInt32());
        Assert.True(p1.GetProperty("HasRepairs").GetBoolean());
        Assert.Equal(1, p1.GetProperty("RepairCount").GetInt32());
        Assert.Equal(500000m, p1.GetProperty("PeriodRepairCost").GetDecimal());
    }
}
