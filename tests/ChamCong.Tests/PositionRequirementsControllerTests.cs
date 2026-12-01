using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Tests;

public class PositionRequirementsControllerTests
{
    [Fact]
    public async Task CreateOrUpdate_CreatesProfileAndChecklistItems()
    {
        using var db = CreateInMemoryDb();
        await SeedPositionData(db);
        var controller = CreateController(db);

        var result = await controller.CreateOrUpdate(new PositionRequirementsController.SavePositionRequirementProfileDto
        {
            CompanyId = 1,
            DepartmentId = 5,
            PositionId = 10,
            Summary = "Teach and support students",
            HiringSkills = "Teaching experience",
            Items =
            {
                new PositionRequirementsController.SaveRequirementItemDto
                {
                    SortOrder = 1,
                    RequirementTitle = "Deliver lessons",
                    Frequency = "DAILY",
                    PriorityLevel = "CORE",
                    DefaultChecklistJson = "[\"Prepare lesson\",\"Review outcome\"]"
                }
            }
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        var profile = await db.PositionRequirementProfiles.SingleAsync();
        var item = await db.PositionRequirementItems.SingleAsync();
        Assert.Equal(10, profile.PositionId);
        Assert.Equal(profile.Id, item.ProfileId);
        Assert.Equal("Deliver lessons", item.RequirementTitle);
        Assert.Equal("[\"Prepare lesson\",\"Review outcome\"]", item.DefaultChecklistJson);
    }

    [Fact]
    public async Task CreateOrUpdate_RejectsMalformedChecklistJson()
    {
        using var db = CreateInMemoryDb();
        await SeedPositionData(db);
        var controller = CreateController(db);

        var result = await controller.CreateOrUpdate(new PositionRequirementsController.SavePositionRequirementProfileDto
        {
            CompanyId = 1,
            DepartmentId = 5,
            Items =
            {
                new PositionRequirementsController.SaveRequirementItemDto
                {
                    RequirementTitle = "Deliver lessons",
                    DefaultChecklistJson = "{\"step\":\"Prepare lesson\"}"
                }
            }
        }, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.PositionRequirementProfiles.ToListAsync());
    }

    [Fact]
    public async Task EffectiveDuties_ReturnsDepartmentAndPositionRequirements()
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
            PositionTitle = "Teacher",
            GroupId = 1,
            StartDate = DateTime.Today
        });
        var commonProfile = new PositionRequirementProfile
        {
            Id = 30,
            CompanyId = 1,
            DepartmentId = 5,
            CreatedByUserId = 99
        };
        var positionProfile = new PositionRequirementProfile
        {
            Id = 31,
            CompanyId = 1,
            DepartmentId = 5,
            PositionId = 10,
            CreatedByUserId = 99
        };
        db.PositionRequirementProfiles.AddRange(commonProfile, positionProfile);
        db.PositionRequirementItems.AddRange(
            new PositionRequirementItem
            {
                ProfileId = 30,
                RequirementTitle = "Team collaboration",
                PriorityLevel = "CORE"
            },
            new PositionRequirementItem
            {
                ProfileId = 31,
                RequirementTitle = "Deliver lessons",
                PriorityLevel = "CORE"
            });
        await db.SaveChangesAsync();

        var result = await CreateController(db).GetEffectiveDuties(20, CancellationToken.None);

        var response = Assert.IsType<OkObjectResult>(result);
        var json = JsonSerializer.Serialize(response.Value);
        Assert.Contains("Team collaboration", json);
        Assert.Contains("Deliver lessons", json);
        Assert.Contains("DEPARTMENT_COMMON", json);
        Assert.Contains("POSITION_SPECIFIC", json);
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

    private static PositionRequirementsController CreateController(AppDbContext db)
    {
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.NameIdentifier, "99"),
                new Claim(ClaimTypes.Name, "director"),
                new Claim(ClaimTypes.Role, Roles.Admin)
            }, "test"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        return new PositionRequirementsController(db, new AccessService(db, accessor), new AuditService(db, accessor))
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }
}
