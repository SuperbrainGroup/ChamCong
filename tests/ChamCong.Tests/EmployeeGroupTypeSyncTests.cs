using System.Security.Claims;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Tests;

public class EmployeeGroupTypeSyncTests
{
    [Theory]
    [InlineData("STANDARD", "REMOTE", "STANDARD")]
    [InlineData("REMOTE", "STANDARD", "REMOTE")]
    [InlineData("PARTTIME", "STANDARD", "PARTTIME")]
    [InlineData("PARTTIME_HOURLY", "STANDARD", "PARTTIME_HOURLY")]
    public async Task Create_UsesCanonicalGroupCodeAsEmployeeType(
        string groupCode,
        string requestedType,
        string expectedType)
    {
        using var db = CreateInMemoryDb();
        await SeedCompanyAndGroup(db, groupCode, 10);
        var controller = CreateController(db);

        var result = await controller.Create(1, NewEmployee(10, requestedType), CancellationToken.None);

        Assert.IsType<CreatedAtActionResult>(result);
        Assert.Equal(expectedType, (await db.Employees.SingleAsync()).EmployeeType);
        Assert.Equal(25, (await db.Employees.SingleAsync()).PositionId);
        Assert.Equal("Teacher", (await db.Employees.SingleAsync()).PositionTitle);
    }

    [Fact]
    public async Task Create_PreservesRequestedTypeForCustomGroup()
    {
        using var db = CreateInMemoryDb();
        await SeedCompanyAndGroup(db, "CUSTOM", 10);
        var controller = CreateController(db);

        var result = await controller.Create(1, NewEmployee(10, "PARTTIME"), CancellationToken.None);

        Assert.IsType<CreatedAtActionResult>(result);
        Assert.Equal("PARTTIME", (await db.Employees.SingleAsync()).EmployeeType);
    }

    [Fact]
    public async Task Create_RejectsGroupFromAnotherCompany()
    {
        using var db = CreateInMemoryDb();
        await SeedCompanyAndGroup(db, "STANDARD", 20, groupCompanyId: 2);
        var controller = CreateController(db);

        var result = await controller.Create(1, NewEmployee(20, "STANDARD"), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.Employees.ToListAsync());
    }

    [Fact]
    public async Task Create_RejectsUnsupportedEmployeeType()
    {
        using var db = CreateInMemoryDb();
        await SeedCompanyAndGroup(db, "CUSTOM", 10);
        var controller = CreateController(db);

        var result = await controller.Create(1, NewEmployee(10, "CONTRACTOR"), CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.Employees.ToListAsync());
    }

    [Fact]
    public async Task Update_UsesCanonicalGroupCodeAsEmployeeType()
    {
        using var db = CreateInMemoryDb();
        await SeedCompanyAndGroup(db, "REMOTE", 10);
        db.Employees.Add(new Employee
        {
            Id = 15,
            CompanyId = 1,
            EmployeeCode = "EMP-15",
            FullName = "Test Employee",
            GroupId = 10,
            StartDate = DateTime.Today
        });
        await db.SaveChangesAsync();
        var controller = CreateController(db);

        var result = await controller.Update(1, 15, NewEmployee(10, "STANDARD"), CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        Assert.Equal("REMOTE", (await db.Employees.SingleAsync()).EmployeeType);
    }

    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new AppDbContext(options);
    }

    private static async Task SeedCompanyAndGroup(
        AppDbContext db,
        string groupCode,
        int groupId,
        int groupCompanyId = 1)
    {
        db.Companies.AddRange(
            new Company { Id = 1, Code = "HQ1", Name = "Head Office 1" },
            new Company { Id = 2, Code = "HQ2", Name = "Head Office 2" });
        db.Departments.Add(new Department { Id = 5, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 25,
            CompanyId = 1,
            DepartmentId = 5,
            Code = "TEACHER",
            Title = "Teacher"
        });
        db.EmployeeGroups.Add(new EmployeeGroup
        {
            Id = groupId,
            CompanyId = groupCompanyId,
            Code = groupCode,
            Name = groupCode
        });
        await db.SaveChangesAsync();
    }

    private static EmployeesController CreateController(AppDbContext db)
    {
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.NameIdentifier, "99"),
                new Claim(ClaimTypes.Name, "admin"),
                new Claim(ClaimTypes.Role, Roles.Admin)
            }, "test"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        var controller = new EmployeesController(
            db,
            new AccessService(db, accessor),
            new AuditService(db, accessor),
            new PasswordService())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
        return controller;
    }

    private static EmployeesController.SaveEmployeeDto NewEmployee(int groupId, string employeeType) => new()
    {
        EmployeeCode = "EMP-NEW",
        FullName = "New Employee",
        DepartmentId = 5,
        PositionId = 25,
        GroupId = groupId,
        StartDate = DateTime.Today,
        EmployeeType = employeeType,
        CreateUserAccount = false
    };
}
