using System.Security.Claims;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Tests;

public class JobPositionsControllerTests
{
    [Fact]
    public async Task Merge_ReassignsEmployeesAndDeletesSources()
    {
        using var db = CreateInMemoryDb();
        await SeedPositionData(db);
        db.JobPositions.Add(new JobPosition
        {
            Id = 12,
            CompanyId = 1,
            DepartmentId = 5,
            Code = "TEACHER_OLD",
            Title = "Class Teacher"
        });
        db.Employees.Add(new Employee
        {
            Id = 20,
            CompanyId = 1,
            EmployeeCode = "EMP-20",
            FullName = "Test Employee",
            DepartmentId = 5,
            PositionId = 12,
            PositionTitle = "Class Teacher",
            GroupId = 1,
            StartDate = DateTime.Today,
            EmploymentStatus = "OFFICIAL"
        });
        await db.SaveChangesAsync();

        var result = await CreateController(db).Merge(
            new JobPositionsController.MergeJobPositionsDto(10, new List<int> { 12 }),
            CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        var employee = await db.Employees.SingleAsync();
        Assert.Equal(10, employee.PositionId);
        Assert.Equal("Teacher", employee.PositionTitle);
        Assert.DoesNotContain(await db.JobPositions.ToListAsync(), position => position.Id == 12);
    }

    [Fact]
    public async Task Merge_RejectsDifferentDepartmentsWithoutChangingReferences()
    {
        using var db = CreateInMemoryDb();
        await SeedPositionData(db);
        db.Departments.Add(new Department { Id = 6, CompanyId = 1, Name = "Operations" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 12,
            CompanyId = 1,
            DepartmentId = 6,
            Code = "OPS",
            Title = "Operations"
        });
        await db.Employees.AddAsync(new Employee
        {
            Id = 20,
            CompanyId = 1,
            EmployeeCode = "EMP-20",
            FullName = "Test Employee",
            DepartmentId = 6,
            PositionId = 12,
            PositionTitle = "Operations",
            GroupId = 1,
            StartDate = DateTime.Today
        });
        await db.SaveChangesAsync();

        var result = await CreateController(db).Merge(
            new JobPositionsController.MergeJobPositionsDto(10, new List<int> { 12 }),
            CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Equal(12, (await db.Employees.SingleAsync()).PositionId);
        Assert.Equal(2, await db.JobPositions.CountAsync());
    }

    [Fact]
    public async Task Delete_RejectsPositionStillAssignedToEmployees()
    {
        using var db = CreateInMemoryDb();
        await SeedPositionData(db);
        db.Employees.Add(new Employee
        {
            Id = 20,
            CompanyId = 1,
            EmployeeCode = "EMP-20",
            FullName = "Test Employee",
            DepartmentId = 5,
            PositionId = 10,
            GroupId = 1,
            StartDate = DateTime.Today
        });
        await db.SaveChangesAsync();

        var result = await CreateController(db).Delete(10, null, CancellationToken.None);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Single(await db.JobPositions.ToListAsync());
    }

    private static async Task SeedPositionData(AppDbContext db)
    {
        db.Companies.Add(new Company { Id = 1, Code = "HQ1", Name = "Head Office 1" });
        db.Departments.Add(new Department { Id = 5, CompanyId = 1, Name = "Teaching" });
        db.JobPositions.Add(new JobPosition
        {
            Id = 10,
            CompanyId = 1,
            DepartmentId = 5,
            Code = "TEACHER",
            Title = "Teacher"
        });
        await db.SaveChangesAsync();
    }

    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new AppDbContext(options);
    }

    private static JobPositionsController CreateController(AppDbContext db)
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
        return new JobPositionsController(db, new AccessService(db, accessor), new AuditService(db, accessor))
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }
}
