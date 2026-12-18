using System.Collections;
using System.Security.Claims;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChamCong.Tests;

public class WorkProjectAuthorizationTests
{
    [Fact]
    public async Task RequiredAttachment_AllowsProgressButBlocksCompletionUntilEvidenceExists()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Tasks.Add(new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            DepartmentId = 10,
            AssigneeId = 101,
            Title = "Task requiring evidence",
            DueDate = DateTime.Today.AddDays(1),
            RequireAttachment = true
        });
        db.TaskChecklists.Add(new TaskChecklistItem
        {
            Id = 501,
            TaskId = 301,
            StepOrder = 1,
            ItemTitle = "Complete the work"
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var tasks = new TasksController(db, access, new AuditService(db, http));
        var essTasks = new EssTasksController(db, access);

        Assert.IsType<OkObjectResult>(await tasks.UpdateStatus(
            301,
            new TasksController.UpdateTaskStatusDto { Status = "IN_PROGRESS" },
            CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await tasks.UpdateStatus(
            301,
            new TasksController.UpdateTaskStatusDto { Status = "DONE" },
            CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await essTasks.MarkDone(301, CancellationToken.None));

        Assert.IsType<OkObjectResult>(await essTasks.ToggleChecklist(301, 501, CancellationToken.None));
        var task = await db.Tasks.SingleAsync();
        Assert.Equal(100, task.ProgressPercent);
        Assert.Equal("IN_PROGRESS", task.Status);

        Assert.IsType<OkObjectResult>(await tasks.SetAttachment(
            301,
            null,
            "https://drive.google.com/file/d/evidence/view",
            CancellationToken.None));
        Assert.IsType<OkObjectResult>(await essTasks.MarkDone(301, CancellationToken.None));
        Assert.Equal("DONE", (await db.Tasks.SingleAsync()).Status);
    }

    [Fact]
    public async Task RepairedAsset_CanReturnToStockAndRecordsHistory()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Assets.Add(new Asset
        {
            Id = 701,
            CompanyId = 1,
            AssetCode = "LAP-701",
            AssetName = "Laptop",
            Category = "LAPTOP",
            Status = "MAINTENANCE"
        });
        db.Assets.Add(new Asset
        {
            Id = 702,
            CompanyId = 1,
            AssetCode = "LAP-702",
            AssetName = "Inactive laptop",
            Category = "LAPTOP",
            Status = "INACTIVE"
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 900, Roles.HR, "hr900", 1);
        var controller = new AssetsController(db, access, new AuditService(db, http));

        Assert.IsType<OkObjectResult>(await controller.UpdateStatus(
            701,
            new AssetsController.UpdateAssetStatusRequest { Status = "AVAILABLE" },
            CancellationToken.None));
        Assert.IsType<ConflictObjectResult>(await controller.UpdateStatus(
            702,
            new AssetsController.UpdateAssetStatusRequest { Status = "AVAILABLE" },
            CancellationToken.None));
        Assert.Equal("AVAILABLE", (await db.Assets.SingleAsync(asset => asset.Id == 701)).Status);
        Assert.Equal("REPAIR_COMPLETED", (await db.AssetHistories.SingleAsync()).ActionType);
    }

    [Fact]
    public async Task TaskCreate_NormalizesZeroOptionalIdsToNull()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        var (access, http) = CreateAccess(db, 900, Roles.Director, "dir900", 1);
        var controller = new TasksController(db, access, new AuditService(db, http));

        var result = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 0,
            ProjectId = 0,
            DeliverableId = 0,
            RequirementItemId = 0,
            BackupAssigneeId = 0,
            Title = "Independent task",
            AssigneeId = 101,
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        var task = await db.Tasks.SingleAsync();
        Assert.Equal(10, task.DepartmentId);
        Assert.Null(task.ProjectId);
        Assert.Null(task.DeliverableId);
        Assert.Null(task.RequirementItemId);
        Assert.Null(task.BackupAssigneeId);
    }

    [Fact]
    public async Task RegularEmployee_CanCreateOnlySelfAssignedPersonalTaskWithoutProject()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new TasksController(db, access, new AuditService(db, http));

        var result = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            ProjectId = 0,
            DepartmentId = 0,
            AssigneeId = 0,
            TaskType = "RECURRING",
            IsTemplate = true,
            RecurrenceRule = "DAILY",
            Title = "Personal task",
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        var task = await db.Tasks.SingleAsync();
        Assert.Null(task.ProjectId);
        Assert.Equal(101, task.AssigneeId);
        Assert.Equal(10, task.DepartmentId);
        Assert.Equal("TODO", task.TaskType);
        Assert.False(task.IsTemplate);
        Assert.Null(task.RecurrenceRule);

        await Assert.ThrowsAsync<AppException>(() => controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            AssigneeId = 102,
            Title = "Task for another employee",
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None));
        Assert.Single(await db.Tasks.ToListAsync());
    }

    [Fact]
    public async Task TasksCannotBeCreatedOrUpdatedInCompletedProjects()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Projects.Add(new Project
        {
            Id = 401,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PROJECT-CLOSED",
            Name = "Completed project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "COMPLETED"
        });
        db.Tasks.Add(new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            DepartmentId = 10,
            ProjectId = 401,
            AssigneeId = 101,
            Title = "Closed project task",
            DueDate = DateTime.Today.AddDays(1)
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new TasksController(db, access, new AuditService(db, http));

        var createException = await Assert.ThrowsAsync<AppException>(() => controller.Create(
            new TasksController.SaveTaskDto
            {
                CompanyId = 1,
                DepartmentId = 10,
                ProjectId = 401,
                Title = "New task in completed project",
                AssigneeId = 101,
                DueDate = DateTime.Today.AddDays(2)
            },
            CancellationToken.None));
        Assert.Equal(409, createException.Status);

        var updateException = await Assert.ThrowsAsync<AppException>(() => controller.Update(
            301,
            new TasksController.SaveTaskDto
            {
                CompanyId = 1,
                DepartmentId = 10,
                ProjectId = 401,
                Title = "Updated task in completed project",
                AssigneeId = 101,
                DueDate = DateTime.Today.AddDays(2)
            },
            CancellationToken.None));
        Assert.Equal(409, updateException.Status);

        var essTasks = new EssTasksController(db, access);
        var essException = await Assert.ThrowsAsync<AppException>(() => essTasks.MarkDone(
            301,
            CancellationToken.None));
        Assert.Equal(409, essException.Status);

        var projects = new ProjectsController(db, access, new AuditService(db, http));
        var projectList = Assert.IsType<OkObjectResult>(
            await projects.GetAll(1, null, null, null, CancellationToken.None));
        Assert.Single(((IEnumerable)projectList.Value!).Cast<object>());
        Assert.IsType<OkObjectResult>(await projects.GetById(401, CancellationToken.None));
        Assert.IsType<ConflictObjectResult>(await projects.Update(
            401,
            new ProjectsController.SaveProjectDto
            {
                CompanyId = 1,
                DepartmentId = 10,
                DepartmentIds = new List<int> { 10 },
                Code = "PROJECT-CLOSED",
                Name = "Attempted reopen",
                OwnerEmployeeId = 101,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30),
                Status = "ACTIVE"
            },
            CancellationToken.None));
    }

    [Fact]
    public async Task ProjectOwner_CanManageOneGoogleDriveAttachmentPerTask()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Projects.Add(new Project
        {
            Id = 401,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PROJECT-ATTACH",
            Name = "Attachment project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "ACTIVE"
        });
        db.Tasks.Add(new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            DepartmentId = 10,
            ProjectId = 401,
            AssigneeId = 102,
            Title = "Task with attachment",
            DueDate = DateTime.Today.AddDays(1)
        });
        await db.SaveChangesAsync();

        db.Employees.Add(new Employee
        {
            Id = 103,
            CompanyId = 1,
            DepartmentId = 10,
            EmployeeCode = "EMP-103",
            FullName = "Unassigned Employee",
            StartDate = DateTime.Today
        });
        await db.SaveChangesAsync();

        var (ownerAccess, ownerHttp) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var tasks = new TasksController(db, ownerAccess, new AuditService(db, ownerHttp));
        var saved = await tasks.SetAttachment(
            301,
            null,
            "https://drive.google.com/file/d/example/view",
            CancellationToken.None);
        Assert.IsType<OkObjectResult>(saved);

        var task = await db.Tasks.SingleAsync();
        Assert.Equal("LINK", task.AttachmentType);
        Assert.Equal("Google Drive", task.AttachmentName);
        Assert.Equal("https://drive.google.com/file/d/example/view", task.AttachmentUrl);

        var projects = new ProjectsController(db, ownerAccess, new AuditService(db, ownerHttp));
        var projectDetails = Assert.IsType<OkObjectResult>(
            await projects.GetById(401, CancellationToken.None));
        var projectTasks = (IEnumerable)projectDetails.Value!.GetType().GetProperty("tasks")!.GetValue(projectDetails.Value)!;
        Assert.Equal("LINK", Assert.Single(projectTasks.Cast<TaskItem>()).AttachmentType);

        var invalidLink = await tasks.SetAttachment(
            301,
            null,
            "https://drive.google.com.example.org/file/d/example",
            CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(invalidLink);
        Assert.Equal("https://drive.google.com/file/d/example/view", (await db.Tasks.SingleAsync()).AttachmentUrl);

        Assert.IsType<OkObjectResult>(await tasks.DeleteAttachment(301, CancellationToken.None));
        task = await db.Tasks.SingleAsync();
        Assert.Null(task.AttachmentType);
        Assert.Null(task.AttachmentName);
        Assert.Null(task.AttachmentUrl);

        var (otherAccess, otherHttp) = CreateAccess(db, 902, Roles.Employee, "EMP-103");
        var otherTasks = new TasksController(db, otherAccess, new AuditService(db, otherHttp));
        await Assert.ThrowsAsync<AppException>(() => otherTasks.SetAttachment(
            301,
            null,
            "https://docs.google.com/document/d/example",
            CancellationToken.None));
    }

    [Fact]
    public async Task DepartmentManager_SeesAndCreatesTasksOnlyInTheirDepartment()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.JobPositions.AddRange(
            new JobPosition
            {
                Id = 20,
                CompanyId = 1,
                DepartmentId = 10,
                Code = "HEAD",
                Title = "Department Head"
            },
            new JobPosition
            {
                Id = 21,
                CompanyId = 1,
                DepartmentId = 10,
                ParentPositionId = 20,
                Code = "STAFF",
                Title = "Department Staff"
            });
        db.Employees.Add(
            new Employee
            {
                Id = 100,
                CompanyId = 1,
                DepartmentId = 10,
                PositionId = 20,
                EmployeeCode = "MGR-100",
                FullName = "Department Manager",
                StartDate = DateTime.Today
            });
        var teamMember = await db.Employees.SingleAsync(employee => employee.Id == 101);
        teamMember.PositionId = 21;
        db.Tasks.AddRange(
            new TaskItem
            {
                Id = 301,
                CompanyId = 1,
                DepartmentId = 10,
                AssigneeId = 101,
                Title = "Same department",
                DueDate = DateTime.Today.AddDays(1)
            },
            new TaskItem
            {
                Id = 302,
                CompanyId = 1,
                DepartmentId = 11,
                AssigneeId = 102,
                Title = "Other department",
                DueDate = DateTime.Today.AddDays(1)
            });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 900, Roles.Employee, "MGR-100");
        var controller = new TasksController(db, access, new AuditService(db, http));
        var listResult = Assert.IsType<OkObjectResult>(
            await controller.GetAll(null, null, null, null, null, null, null, null, CancellationToken.None));
        var visibleTasks = ((IEnumerable)listResult.Value!).Cast<object>().ToList();
        Assert.Single(visibleTasks);
        Assert.Equal("Same department", visibleTasks[0].GetType().GetProperty("Title")!.GetValue(visibleTasks[0]));

        var allowedResult = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            Title = "Team task",
            AssigneeId = 101,
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(allowedResult);

        var deniedResult = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            Title = "Cross department",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(deniedResult);
        Assert.Equal(3, await db.Tasks.CountAsync());

        Assert.IsType<NotFoundObjectResult>(await controller.GetById(302, CancellationToken.None));
    }

    [Fact]
    public async Task RegularEmployee_SeesAndCanUpdateOnlyAssignedTasks()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Tasks.AddRange(
            new TaskItem
            {
                Id = 301,
                CompanyId = 1,
                DepartmentId = 10,
                AssigneeId = 101,
                Title = "Personal task",
                DueDate = DateTime.Today.AddDays(1)
            },
            new TaskItem
            {
                Id = 302,
                CompanyId = 1,
                DepartmentId = 11,
                AssigneeId = 102,
                Title = "Other employee task",
                DueDate = DateTime.Today.AddDays(1)
            });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new TasksController(db, access, new AuditService(db, http));

        var listResult = Assert.IsType<OkObjectResult>(
            await controller.GetAll(null, null, null, null, null, null, null, null, CancellationToken.None));
        var visibleTasks = ((IEnumerable)listResult.Value!).Cast<object>().ToList();
        Assert.Single(visibleTasks);
        Assert.Equal("Personal task", visibleTasks[0].GetType().GetProperty("Title")!.GetValue(visibleTasks[0]));
        Assert.IsType<NotFoundObjectResult>(await controller.GetById(302, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.UpdateStatus(
            301,
            new TasksController.UpdateTaskStatusDto { Status = "DONE" },
            CancellationToken.None));
        await Assert.ThrowsAsync<AppException>(() => controller.UpdateStatus(
            302,
            new TasksController.UpdateTaskStatusDto { Status = "DONE" },
            CancellationToken.None));
    }

    [Fact]
    public async Task RegularEmployee_SeesOnlyProjectsTheyOwnOrHaveTasksIn()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Projects.AddRange(
            new Project
            {
                Id = 401,
                CompanyId = 1,
                DepartmentId = 11,
                Code = "PROJECT-OWN",
                Name = "Assigned project",
                OwnerEmployeeId = 102,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30)
            },
            new Project
            {
                Id = 402,
                CompanyId = 1,
                DepartmentId = 11,
                Code = "PROJECT-OTHER",
                Name = "Unrelated project",
                OwnerEmployeeId = 102,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30)
            },
            new Project
            {
                Id = 403,
                CompanyId = 1,
                DepartmentId = 10,
                Code = "PROJECT-OWNER",
                Name = "Owned project",
                OwnerEmployeeId = 101,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30)
            });
        db.ProjectDepartments.AddRange(
            new ProjectDepartment { ProjectId = 401, DepartmentId = 10 },
            new ProjectDepartment { ProjectId = 401, DepartmentId = 11 });
        db.Tasks.AddRange(
            new TaskItem
            {
                Id = 301,
                CompanyId = 1,
                DepartmentId = 10,
                ProjectId = 401,
                AssigneeId = 101,
                Title = "Assigned project task",
                DueDate = DateTime.Today.AddDays(1)
            },
            new TaskItem
            {
                Id = 302,
                CompanyId = 1,
                DepartmentId = 11,
                ProjectId = 402,
                AssigneeId = 102,
                Title = "Unrelated project task",
                DueDate = DateTime.Today.AddDays(1)
            },
            new TaskItem
            {
                Id = 303,
                CompanyId = 1,
                DepartmentId = 11,
                ProjectId = 401,
                AssigneeId = 102,
                Title = "Other department task",
                DueDate = DateTime.Today.AddDays(1)
            });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new ProjectsController(db, access, new AuditService(db, http));
        var result = Assert.IsType<OkObjectResult>(
            await controller.GetAll(null, null, null, null, CancellationToken.None));
        var visibleProjects = ((IEnumerable)result.Value!).Cast<object>().ToList();

        Assert.Equal(new[] { 401, 403 }, visibleProjects
            .Select(project => (int)project.GetType().GetProperty("Id")!.GetValue(project)!)
            .OrderBy(id => id)
            .ToArray());
        var ownProjectResult = Assert.IsType<OkObjectResult>(await controller.GetById(401, CancellationToken.None));
        var ownProject = ownProjectResult.Value!;
        var projectTasks = (IEnumerable)ownProject.GetType().GetProperty("tasks")!.GetValue(ownProject)!;
        var visibleProjectTasks = projectTasks.Cast<TaskItem>().ToList();
        Assert.Single(visibleProjectTasks);
        Assert.Equal(301, visibleProjectTasks[0].Id);
        Assert.IsType<OkObjectResult>(await controller.GetById(403, CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await controller.GetById(402, CancellationToken.None));
    }

    [Fact]
    public async Task DepartmentManager_SeesProjectsParticipatingInTheirDepartment()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.JobPositions.AddRange(
            new JobPosition
            {
                Id = 20,
                CompanyId = 1,
                DepartmentId = 10,
                Code = "HEAD",
                Title = "Department Head"
            },
            new JobPosition
            {
                Id = 21,
                CompanyId = 1,
                DepartmentId = 10,
                ParentPositionId = 20,
                Code = "STAFF",
                Title = "Department Staff"
            });
        db.Employees.Add(new Employee
        {
            Id = 100,
            CompanyId = 1,
            DepartmentId = 10,
            PositionId = 20,
            EmployeeCode = "MGR-100",
            FullName = "Department Manager",
            StartDate = DateTime.Today
        });
        db.Projects.Add(new Project
        {
            Id = 401,
            CompanyId = 1,
            DepartmentId = 11,
            Code = "PROJECT-CROSS",
            Name = "Cross-department project",
            OwnerEmployeeId = 102,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30)
        });
        db.ProjectDepartments.AddRange(
            new ProjectDepartment { ProjectId = 401, DepartmentId = 10 },
            new ProjectDepartment { ProjectId = 401, DepartmentId = 11 });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 900, Roles.Employee, "MGR-100");
        var controller = new ProjectsController(db, access, new AuditService(db, http));
        var result = Assert.IsType<OkObjectResult>(
            await controller.GetAll(null, null, null, null, CancellationToken.None));
        var visibleProjects = ((IEnumerable)result.Value!).Cast<object>().ToList();

        Assert.Single(visibleProjects);
    }

    [Fact]
    public async Task ProjectCreate_RejectsOwnerOutsideSelectedDepartment()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        var (access, http) = CreateAccess(db, 900, Roles.Director, "dir900", 1);
        var controller = new ProjectsController(db, access, new AuditService(db, http));

        var result = await controller.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PROJECT-1",
            Name = "Department project",
            OwnerEmployeeId = 102,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30)
        }, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.Projects.ToListAsync());
    }

    [Fact]
    public async Task ProjectCreate_SavesMultipleParticipatingDepartments()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        var (access, http) = CreateAccess(db, 900, Roles.Director, "dir900", 1);
        var controller = new ProjectsController(db, access, new AuditService(db, http));

        var result = await controller.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentIds = new List<int> { 10, 11 },
            Code = "PROJECT-MULTI",
            Name = "Multi-department project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30)
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        Assert.Equal(new[] { 10, 11 }, (await db.ProjectDepartments.OrderBy(link => link.DepartmentId)
            .Select(link => link.DepartmentId).ToListAsync()).ToArray());
    }

    [Fact]
    public async Task RegularEmployee_CanSelectMultipleProjectDepartmentsOnCreateAndUpdate()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Companies.Add(new Company { Id = 2, Code = "BR2", Name = "Other Branch" });
        db.Departments.Add(new Department { Id = 12, CompanyId = 2, Name = "Other Branch Department" });
        await db.SaveChangesAsync();
        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new ProjectsController(db, access, new AuditService(db, http));

        var departmentResult = Assert.IsType<OkObjectResult>(
            await controller.GetAvailableDepartments(CancellationToken.None));
        var departments = ((IEnumerable)departmentResult.Value!).Cast<object>().ToList();
        Assert.Equal(new[] { 10, 11 }, departments
            .Select(department => (int)department.GetType().GetProperty("Id")!.GetValue(department)!)
            .OrderBy(departmentId => departmentId)
            .ToArray());

        var createResult = await controller.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10, 11 },
            Code = "EMPLOYEE-MULTI",
            Name = "Employee multi-department project",
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(createResult);
        var project = await db.Projects.SingleAsync();
        Assert.Equal(101, project.OwnerEmployeeId);
        Assert.Equal(new[] { 10, 11 }, await db.ProjectDepartments
            .OrderBy(link => link.DepartmentId)
            .Select(link => link.DepartmentId)
            .ToArrayAsync());

        var updateResult = await controller.Update(project.Id, new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10 },
            Code = "EMPLOYEE-MULTI",
            Name = "Updated employee multi-department project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(45),
            Status = "ACTIVE"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateResult);
        Assert.Equal(new[] { 10 }, await db.ProjectDepartments
            .OrderBy(link => link.DepartmentId)
            .Select(link => link.DepartmentId)
            .ToArrayAsync());
    }

    [Fact]
    public async Task RegularEmployee_CanCreateAndUpdateOwnedProjectAndCreateTaskWithoutDeliverable()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var audit = new AuditService(db, http);
        var projects = new ProjectsController(db, access, audit);

        var createProjectResult = Assert.IsType<OkObjectResult>(await projects.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10 },
            Code = "EMPLOYEE-PROJECT",
            Name = "Employee-owned project",
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "ACTIVE"
        }, CancellationToken.None));
        var project = await db.Projects.SingleAsync();
        Assert.Equal(101, project.OwnerEmployeeId);

        var updateResult = await projects.Update(project.Id, new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10 },
            Code = "EMPLOYEE-PROJECT",
            Name = "Updated employee-owned project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(45),
            Status = "ACTIVE"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateResult);

        var tasks = new TasksController(db, access, audit);
        var createTaskResult = await tasks.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            ProjectId = project.Id,
            Title = "Task without handover",
            AssigneeId = 101,
            DueDate = DateTime.Today.AddDays(2)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(createTaskResult);
        Assert.Null((await db.Tasks.SingleAsync()).DeliverableId);

        var (nonOwnerAccess, nonOwnerHttp) = CreateAccess(db, 902, Roles.Employee, "EMP-102");
        var nonOwnerProjects = new ProjectsController(db, nonOwnerAccess, new AuditService(db, nonOwnerHttp));
        await Assert.ThrowsAsync<AppException>(() => nonOwnerProjects.Update(project.Id, new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10 },
            Code = "EMPLOYEE-PROJECT",
            Name = "Unauthorized update",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30)
        }, CancellationToken.None));
    }

    [Fact]
    public async Task ProjectOwner_CanSeeAndManageTasksAcrossParticipatingDepartments()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Projects.Add(new Project
        {
            Id = 401,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PROJECT-MULTI",
            Name = "Multi-department project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "ACTIVE",
            UseDeliverables = true
        });
        db.ProjectDepartments.AddRange(
            new ProjectDepartment { ProjectId = 401, DepartmentId = 10 },
            new ProjectDepartment { ProjectId = 401, DepartmentId = 11 });
        db.Tasks.Add(new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 401,
            AssigneeId = 102,
            Title = "Task assigned to another department",
            DueDate = DateTime.Today.AddDays(1)
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var tasks = new TasksController(db, access, new AuditService(db, http));
        var listResult = Assert.IsType<OkObjectResult>(
            await tasks.GetAll(null, null, null, null, null, null, null, null, CancellationToken.None));
        Assert.Single(((IEnumerable)listResult.Value!).Cast<object>());

        var assigneesResult = Assert.IsType<OkObjectResult>(
            await tasks.GetDepartmentAssignees(401, CancellationToken.None));
        Assert.Equal(2, ((IEnumerable)assigneesResult.Value!).Cast<object>().Count());

        var createResult = await tasks.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 401,
            Title = "Owner-created task",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(3)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(createResult);

        var updateResult = await tasks.Update(301, new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 401,
            Title = "Owner-updated task",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(4)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateResult);
        Assert.Equal("Owner-updated task", (await db.Tasks.SingleAsync(task => task.Id == 301)).Title);
    }

    [Fact]
    public async Task AssignedEmployee_CanEditTaskFieldsButCannotMoveTaskToAnotherProject()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Projects.AddRange(
            new Project
            {
                Id = 401,
                CompanyId = 1,
                DepartmentId = 10,
                Code = "PROJECT-ASSIGNED",
                Name = "Assigned project",
                OwnerEmployeeId = 102,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30),
                Status = "ACTIVE",
                UseDeliverables = false
            },
            new Project
            {
                Id = 402,
                CompanyId = 1,
                DepartmentId = 10,
                Code = "PROJECT-OTHER",
                Name = "Other project",
                OwnerEmployeeId = 102,
                StartDate = DateTime.Today,
                DueDate = DateTime.Today.AddDays(30),
                Status = "ACTIVE",
                UseDeliverables = false
            });
        db.ProjectDepartments.AddRange(
            new ProjectDepartment { ProjectId = 401, DepartmentId = 10 },
            new ProjectDepartment { ProjectId = 401, DepartmentId = 11 },
            new ProjectDepartment { ProjectId = 402, DepartmentId = 10 });
        db.Tasks.Add(new TaskItem
        {
            Id = 301,
            CompanyId = 1,
            DepartmentId = 10,
            ProjectId = 401,
            AssigneeId = 101,
            Title = "Assigned task",
            DueDate = DateTime.Today.AddDays(1)
        });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 901, Roles.Employee, "EMP-101");
        var controller = new TasksController(db, access, new AuditService(db, http));
        var result = await controller.Update(301, new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 401,
            Title = "Edited by assignee",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(2)
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(result);
        Assert.Equal("Edited by assignee", (await db.Tasks.SingleAsync(task => task.Id == 301)).Title);

        var movedTask = await db.Tasks.SingleAsync(task => task.Id == 301);
        await Assert.ThrowsAsync<AppException>(() => controller.Update(301, new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 402,
            Title = "Move to unrelated project",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(2)
        }, CancellationToken.None));
        Assert.Equal(401, movedTask.ProjectId);
    }

    [Fact]
    public async Task TaskCreate_AllowsOnlyParticipatingDepartmentsForProjectAssignments()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);
        db.Departments.Add(new Department { Id = 12, CompanyId = 1, Name = "Finance" });
        db.Employees.Add(new Employee
        {
            Id = 103,
            CompanyId = 1,
            DepartmentId = 12,
            EmployeeCode = "EMP-103",
            FullName = "Finance Employee",
            StartDate = DateTime.Today
        });
        db.Projects.Add(new Project
        {
            Id = 401,
            CompanyId = 1,
            DepartmentId = 10,
            Code = "PROJECT-MULTI",
            Name = "Multi-department project",
            OwnerEmployeeId = 101,
            StartDate = DateTime.Today,
            DueDate = DateTime.Today.AddDays(30),
            Status = "ACTIVE",
            UseDeliverables = false
        });
        db.ProjectDepartments.AddRange(
            new ProjectDepartment { ProjectId = 401, DepartmentId = 10 },
            new ProjectDepartment { ProjectId = 401, DepartmentId = 11 });
        await db.SaveChangesAsync();

        var (access, http) = CreateAccess(db, 900, Roles.Director, "dir900", 1);
        var controller = new TasksController(db, access, new AuditService(db, http));
        var validResult = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 11,
            ProjectId = 401,
            Title = "Task for participating department",
            AssigneeId = 102,
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);
        var invalidResult = await controller.Create(new TasksController.SaveTaskDto
        {
            CompanyId = 1,
            DepartmentId = 12,
            ProjectId = 401,
            Title = "Task for unrelated department",
            AssigneeId = 103,
            DueDate = DateTime.Today.AddDays(1)
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(validResult);
        Assert.IsType<BadRequestObjectResult>(invalidResult);
        Assert.Single(await db.Tasks.ToListAsync());
    }

    [Fact]
    public void ProjectsController_HasSingleResolvableDependencyConstructor()
    {
        using var db = CreateInMemoryDb();
        var (access, http) = CreateAccess(db, 900, Roles.HR, "hr900", 1);
        var services = new ServiceCollection()
            .AddSingleton(db)
            .AddSingleton(access)
            .AddSingleton(new AuditService(db, http))
            .BuildServiceProvider();

        Assert.NotNull(ActivatorUtilities.CreateInstance<ProjectsController>(services));
    }

    private sealed class IsolatedHttpContextAccessor(HttpContext context) : IHttpContextAccessor
    {
        public HttpContext? HttpContext { get; set; } = context;
    }

    private static (AccessService Access, IHttpContextAccessor Http) CreateIsolatedAccess(
        AppDbContext db,
        int userId,
        string role,
        string employeeCode,
        int? companyId = null)
    {
        db.Users.Add(new User
        {
            Id = userId,
            Username = $"user{userId}",
            FullName = $"User {userId}",
            Role = role,
            EmployeeCode = employeeCode
        });
        if (companyId.HasValue)
            db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = companyId.Value });
        db.SaveChanges();

        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user{userId}"),
            new Claim(ClaimTypes.Role, role)
        }, "TestAuth"));
        var http = new IsolatedHttpContextAccessor(new DefaultHttpContext { User = principal });
        return (new AccessService(db, http), http);
    }

    [Fact]
    public async Task ProjectLifecycle_ObjectivesBenefitsOutcomesAndDirectorEvaluation_WorksAndEnforcesPermissions()
    {
        using var db = CreateInMemoryDb();
        await SeedDepartmentsAndEmployees(db);

        var (ownerAccess, ownerHttp) = CreateIsolatedAccess(db, 901, Roles.Employee, "EMP-101", 1);
        var (directorAccess, directorHttp) = CreateIsolatedAccess(db, 902, Roles.Director, "DIR-902", 1);

        var ownerProjects = new ProjectsController(db, ownerAccess, new AuditService(db, ownerHttp));
        var directorProjects = new ProjectsController(db, directorAccess, new AuditService(db, directorHttp));

        // 1. Tạo dự án với Mục tiêu & Lợi ích kỳ vọng
        var createResult = Assert.IsType<OkObjectResult>(await ownerProjects.Create(new ProjectsController.SaveProjectDto
        {
            CompanyId = 1,
            DepartmentId = 10,
            DepartmentIds = new List<int> { 10 },
            Code = "PRJ-EVAL-01",
            Name = "Nâng cao chất lượng học vụ T12",
            Objectives = "Hoàn thành 100% chuẩn hóa giáo án mới và đào tạo 100% giáo viên.",
            ExpectedBenefits = "Giảm 30% thời gian chuẩn bị bài giảng và tăng tỷ lệ hài lòng phụ huynh lên 95%.",
            Description = "Phạm vi toàn khối giảng dạy",
            StartDate = DateTime.Today.AddDays(-10),
            DueDate = DateTime.Today.AddDays(10),
            Status = "ACTIVE",
            Priority = "HIGH"
        }, CancellationToken.None));
        Assert.NotNull(createResult.Value);

        var createdProject = await db.Projects.SingleAsync();
        Assert.Equal("Hoàn thành 100% chuẩn hóa giáo án mới và đào tạo 100% giáo viên.", createdProject.Objectives);
        Assert.Equal("Giảm 30% thời gian chuẩn bị bài giảng và tăng tỷ lệ hài lòng phụ huynh lên 95%.", createdProject.ExpectedBenefits);

        // Thêm 1 task DONE đúng hạn và 1 task quá hạn để kiểm tra chỉ số tự động
        db.Tasks.AddRange(
            new TaskItem
            {
                CompanyId = 1,
                DepartmentId = 10,
                ProjectId = createdProject.Id,
                Title = "Chuẩn hóa giáo án",
                AssigneeId = 101,
                AssignedByUserId = 901,
                DueDate = DateTime.Today.AddDays(2),
                CompletedAt = DateTime.Today,
                ProgressPercent = 100,
                Status = "DONE"
            },
            new TaskItem
            {
                CompanyId = 1,
                DepartmentId = 10,
                ProjectId = createdProject.Id,
                Title = "Tập huấn giáo viên",
                AssigneeId = 101,
                AssignedByUserId = 901,
                DueDate = DateTime.Today.AddDays(-1),
                ProgressPercent = 50,
                Status = "IN_PROGRESS"
            }
        );
        await db.SaveChangesAsync();

        // 2. Chủ dự án cập nhật kết quả đạt được trước nghiệm thu
        Assert.IsType<OkObjectResult>(await ownerProjects.UpdateOutcomes(
            createdProject.Id,
            new ProjectsController.UpdateProjectOutcomesDto
            {
                ActualOutcomes = "Đã chuẩn hóa 100% bộ giáo án và tổ chức xong 2/2 buổi tập huấn."
            },
            CancellationToken.None));

        // Nhân viên thường không có quyền chốt đánh giá hoàn thành dự án
        var forbidEx = await Assert.ThrowsAsync<AppException>(() => ownerProjects.CompleteAndReview(
            createdProject.Id,
            new ProjectsController.CompleteProjectReviewDto
            {
                ActualOutcomes = "Tự đánh giá",
                CompletionScore = 95,
                CompletionRating = "EXCEEDED"
            },
            CancellationToken.None));
        Assert.Equal(403, forbidEx.Status);

        // 3. Validate đầu vào sai bị từ chối
        Assert.IsType<BadRequestObjectResult>(await directorProjects.CompleteAndReview(
            createdProject.Id,
            new ProjectsController.CompleteProjectReviewDto
            {
                ActualOutcomes = "Kết quả hợp lệ",
                CompletionScore = 150,
                CompletionRating = "ACHIEVED"
            },
            CancellationToken.None));

        Assert.IsType<BadRequestObjectResult>(await directorProjects.CompleteAndReview(
            createdProject.Id,
            new ProjectsController.CompleteProjectReviewDto
            {
                ActualOutcomes = "Kết quả hợp lệ",
                CompletionScore = 90,
                CompletionRating = "UNKNOWN"
            },
            CancellationToken.None));

        // 4. Giám đốc đánh giá mức độ hoàn thành & đóng dự án
        Assert.IsType<OkObjectResult>(await directorProjects.CompleteAndReview(
            createdProject.Id,
            new ProjectsController.CompleteProjectReviewDto
            {
                ActualOutcomes = "Hoàn tất chuẩn hóa 100% giáo án, tỷ lệ hài lòng phụ huynh đạt 96%.",
                CompletionScore = 96,
                CompletionRating = "EXCEEDED",
                EvaluationNotes = "Vượt mục tiêu đề ra và tiết kiệm ngân sách.",
                MarkCompleted = true
            },
            CancellationToken.None));

        var finalized = await db.Projects.SingleAsync();
        Assert.Equal("COMPLETED", finalized.Status);
        Assert.Equal(96, finalized.CompletionScore);
        Assert.Equal("EXCEEDED", finalized.CompletionRating);
        Assert.Equal(902, finalized.EvaluatedByUserId);
        Assert.NotNull(finalized.EvaluatedAtUtc);
        Assert.NotNull(finalized.CompletedAtUtc);

        // Dự án đã COMPLETED không cho tự sửa kết quả từ Chủ dự án nữa
        Assert.IsType<ConflictObjectResult>(await ownerProjects.UpdateOutcomes(
            createdProject.Id,
            new ProjectsController.UpdateProjectOutcomesDto { ActualOutcomes = "Sửa sau khi đóng" },
            CancellationToken.None));

        // 5. GetById trả về đầy đủ dữ liệu đánh giá và chỉ số tự động
        var detailRes = Assert.IsType<OkObjectResult>(await directorProjects.GetById(createdProject.Id, CancellationToken.None));
        var detailType = detailRes.Value!.GetType();
        Assert.Equal("User 902", detailType.GetProperty("evaluatedByName")?.GetValue(detailRes.Value));
        Assert.Equal(2, detailType.GetProperty("totalTasks")?.GetValue(detailRes.Value));
        Assert.Equal(1, detailType.GetProperty("completedTasks")?.GetValue(detailRes.Value));
        Assert.Equal(1, detailType.GetProperty("onTimeTasksCount")?.GetValue(detailRes.Value));
        Assert.Equal(1, detailType.GetProperty("overdueTasksCount")?.GetValue(detailRes.Value));
    }

    private static async Task SeedDepartmentsAndEmployees(AppDbContext db)
    {
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
        db.Departments.AddRange(
            new Department { Id = 10, CompanyId = 1, Name = "Teaching" },
            new Department { Id = 11, CompanyId = 1, Name = "Operations" });
        db.Employees.AddRange(
            new Employee
            {
                Id = 101,
                CompanyId = 1,
                DepartmentId = 10,
                EmployeeCode = "EMP-101",
                FullName = "Teaching Employee",
                StartDate = DateTime.Today
            },
            new Employee
            {
                Id = 102,
                CompanyId = 1,
                DepartmentId = 11,
                EmployeeCode = "EMP-102",
                FullName = "Operations Employee",
                StartDate = DateTime.Today
            });
        await db.SaveChangesAsync();
    }

    private static (AccessService Access, IHttpContextAccessor Http) CreateAccess(
        AppDbContext db,
        int userId,
        string role,
        string employeeCode,
        int? companyId = null)
    {
        db.Users.Add(new User
        {
            Id = userId,
            Username = $"user{userId}",
            FullName = $"User {userId}",
            Role = role,
            EmployeeCode = employeeCode
        });
        if (companyId.HasValue)
            db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = companyId.Value });
        db.SaveChanges();

        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user{userId}"),
            new Claim(ClaimTypes.Role, role)
        }, "TestAuth"));
        var http = new HttpContextAccessor { HttpContext = new DefaultHttpContext { User = principal } };
        return (new AccessService(db, http), http);
    }

    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        var db = new AppDbContext(options);
        db.Database.EnsureCreated();
        return db;
    }
}
