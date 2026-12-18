using System.Security.Claims;
using System.Text;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Xunit;

namespace ChamCong.Tests;

public class OffboardingCustomizationAndHandoverTests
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

    private sealed class TempHostEnv : IWebHostEnvironment
    {
        public TempHostEnv(string root) { ContentRootPath = root; }
        public string ApplicationName { get; set; } = "ChamCong.Tests";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string ContentRootPath { get; set; }
        public string EnvironmentName { get; set; } = "Development";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = "";
    }

    private static (AccessService Access, AuditService Audit) CreateServices(
        AppDbContext db,
        int userId,
        string role,
        int companyId,
        string? employeeCode = null)
    {
        if (!db.Users.Any(u => u.Id == userId))
        {
            db.Users.Add(new User
            {
                Id = userId,
                Username = $"u_{userId}",
                FullName = $"User {userId}",
                Role = role,
                EmployeeCode = employeeCode,
                IsActive = true
            });
            db.SaveChanges();
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId.ToString()),
            new(ClaimTypes.Name, $"u_{userId}"),
            new(ClaimTypes.Role, role)
        };
        if (!string.IsNullOrWhiteSpace(employeeCode))
            claims.Add(new Claim("EmployeeCode", employeeCode));

        var http = new TestHttpContextAccessor
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"))
            }
        };

        if (!db.UserCompanies.Any(uc => uc.UserId == userId && uc.CompanyId == companyId))
        {
            db.UserCompanies.Add(new UserCompany { UserId = userId, CompanyId = companyId });
            db.SaveChanges();
        }

        return (new AccessService(db, http), new AuditService(db, http));
    }

    [Fact]
    public async Task CompanyTemplate_SaveCopyAndInitiate_UsesCompanySpecificChecklist()
    {
        using var db = CreateInMemoryDb();
        db.Companies.AddRange(
            new Company { Id = 1, Code = "C1", Name = "Company 1" },
            new Company { Id = 2, Code = "C2", Name = "Company 2" }
        );
        db.Employees.AddRange(
            new Employee { Id = 10, CompanyId = 1, EmployeeCode = "EMP10", FullName = "Leaving Emp" },
            new Employee { Id = 11, CompanyId = 1, EmployeeCode = "EMP11", FullName = "Handover Emp" }
        );
        await db.SaveChangesAsync();

        var (hrAccess, hrAudit) = CreateServices(db, userId: 100, role: Roles.HR, companyId: 1);
        var ctrl = new OffboardingController(db, hrAccess, hrAudit);

        // Save custom template for Company 1
        var saveRes = await ctrl.SaveCompanyTemplate(1, new OffboardingController.SaveCompanyTemplateDto
        {
            AutoIncludeOngoingTasks = false,
            AutoIncludeAssignedAssets = false,
            Items =
            [
                new OffboardingController.SaveTemplateItemDto
                {
                    Category = "CUSTOM_FINANCE",
                    CategoryLabel = "Tài chính riêng C1",
                    ItemName = "Hoàn ứng quỹ tiền mặt C1",
                    RequireAttachment = true,
                    RequireHandoverConfirm = true,
                    IsActive = true
                },
                new OffboardingController.SaveTemplateItemDto
                {
                    Category = "DIGITAL_DATA",
                    ItemName = "Bàn giao file Drive lớp học",
                    RequireAttachment = true,
                    RequireHandoverConfirm = true,
                    IsActive = true
                }
            ]
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(saveRes);

        // Copy template to Company 2 using fresh request AccessService where HR has access to both companies
        db.UserCompanies.Add(new UserCompany { UserId = 100, CompanyId = 2 });
        await db.SaveChangesAsync();
        var (hrMultiAccess, hrMultiAudit) = CreateServices(db, userId: 100, role: Roles.HR, companyId: 1);
        var multiCtrl = new OffboardingController(db, hrMultiAccess, hrMultiAudit);

        var copyRes = await multiCtrl.CopyCompanyTemplate(new OffboardingController.CopyTemplateDto
        {
            SourceCompanyId = 1,
            TargetCompanyId = 2
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(copyRes);

        var c2Items = await db.OffboardingChecklistTemplateItems.Where(x => x.CompanyId == 2).ToListAsync();
        Assert.Equal(2, c2Items.Count);
        Assert.Contains(c2Items, x => x.ItemName == "Hoàn ứng quỹ tiền mặt C1");

        // Initiate offboarding for employee in Company 1
        var initRes = await ctrl.Initiate(new OffboardingController.InitiateOffboardingDto
        {
            EmployeeId = 10,
            HandoverToEmployeeId = 11,
            ExpectedLastWorkingDate = DateTime.Today.AddDays(7),
            Reason = "Chuyển công tác"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(initRes);

        var generated = await db.OffboardingChecklists.ToListAsync();
        Assert.Equal(2, generated.Count);
        Assert.Contains(generated, g => g.ItemName == "Hoàn ứng quỹ tiền mặt C1" && g.RequireAttachment && g.RequireHandoverConfirm);
    }

    [Fact]
    public async Task HandoverFiles_UploadDownloadConfirmAndDirectorApprove_WorksEndToEndWithBolaProtection()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"offb-test-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);
        try
        {
            using var db = CreateInMemoryDb();
            db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Head Office" });
            db.Employees.AddRange(
                new Employee { Id = 20, CompanyId = 1, EmployeeCode = "LEAVING", FullName = "Người Nghỉ Việc" },
                new Employee { Id = 21, CompanyId = 1, EmployeeCode = "RECEIVER", FullName = "Người Tiếp Nhận" },
                new Employee { Id = 22, CompanyId = 1, EmployeeCode = "OUTSIDER", FullName = "Nhân Viên Khác" }
            );
            db.Tasks.Add(new TaskItem
            {
                Id = 300,
                CompanyId = 1,
                AssigneeId = 20,
                AssignedByUserId = 1,
                Title = "Hoàn thiện hồ sơ học viên",
                DueDate = DateTime.Today.AddDays(3),
                Status = "IN_PROGRESS",
                ProgressPercent = 60
            });
            await db.SaveChangesAsync();

            var env = new TempHostEnv(tempDir);
            var (hrAccess, hrAudit) = CreateServices(db, userId: 1, role: Roles.HR, companyId: 1);
            var hrCtrl = new OffboardingController(db, hrAccess, hrAudit, env);

            // HR configures 1 required-file item
            await hrCtrl.SaveCompanyTemplate(1, new OffboardingController.SaveCompanyTemplateDto
            {
                AutoIncludeOngoingTasks = true,
                AutoIncludeAssignedAssets = false,
                Items =
                [
                    new OffboardingController.SaveTemplateItemDto
                    {
                        Category = "DIGITAL_DATA",
                        ItemName = "Bàn giao danh sách học viên",
                        RequireAttachment = true,
                        RequireHandoverConfirm = true,
                        IsActive = true
                    }
                ]
            }, CancellationToken.None);

            await hrCtrl.Initiate(new OffboardingController.InitiateOffboardingDto
            {
                EmployeeId = 20,
                HandoverToEmployeeId = 21,
                ExpectedLastWorkingDate = DateTime.Today.AddDays(5)
            }, CancellationToken.None);

            var req = await db.OffboardingRequests.FirstAsync();
            var dataItem = await db.OffboardingChecklists.FirstAsync(c => c.Category == "DIGITAL_DATA");
            var taskItem = await db.OffboardingChecklists.FirstAsync(c => c.Category == "ONGOING_TASKS");

            // 1. Verify BackupAssigneeId was synced on the ongoing task
            var linkedTask = await db.Tasks.FirstAsync(t => t.Id == 300);
            Assert.Equal(21, linkedTask.BackupAssigneeId);

            // 2. HR cannot confirm required-attachment item before file is uploaded
            var blockedConfirm = await hrCtrl.UpdateChecklist(dataItem.Id, new OffboardingController.UpdateChecklistDto
            {
                IsConfirmed = true
            }, CancellationToken.None);
            Assert.IsType<BadRequestObjectResult>(blockedConfirm);

            // 3. Leaving employee uploads handover file to checklist item
            var (leavingAccess, leavingAudit) = CreateServices(db, userId: 20, role: Roles.Employee, companyId: 1, employeeCode: "LEAVING");
            var leavingCtrl = new OffboardingController(db, leavingAccess, leavingAudit, env);

            var fileBytes = Encoding.UTF8.GetBytes("student-list-csv-content");
            using var ms = new MemoryStream(fileBytes);
            IFormFile formFile = new FormFile(ms, 0, fileBytes.Length, "file", "danh_sach_hv.csv")
            {
                Headers = new HeaderDictionary(),
                ContentType = "text/csv"
            };

            var uploadRes = await leavingCtrl.AddChecklistAttachment(dataItem.Id, formFile, null, null, CancellationToken.None);
            Assert.IsType<OkObjectResult>(uploadRes);

            var attachment = await db.OffboardingChecklistAttachments.FirstAsync();

            // 4. Outsider employee is blocked (BOLA protection)
            var (outsiderAccess, outsiderAudit) = CreateServices(db, userId: 22, role: Roles.Employee, companyId: 1, employeeCode: "OUTSIDER");
            var outsiderCtrl = new OffboardingController(db, outsiderAccess, outsiderAudit, env);
            await Assert.ThrowsAsync<AppException>(() => outsiderCtrl.GetById(req.Id, CancellationToken.None));
            await Assert.ThrowsAsync<AppException>(() => outsiderCtrl.DownloadChecklistAttachment(attachment.Id, CancellationToken.None));

            // 5. Handover employee sees request in my-handovers, downloads file, and confirms receipt
            var (receiverAccess, receiverAudit) = CreateServices(db, userId: 21, role: Roles.Employee, companyId: 1, employeeCode: "RECEIVER");
            var receiverCtrl = new OffboardingController(db, receiverAccess, receiverAudit, env);

            var myHandovers = await receiverCtrl.GetMyHandovers(CancellationToken.None);
            Assert.IsType<OkObjectResult>(myHandovers);

            var downloadRes = await receiverCtrl.DownloadChecklistAttachment(attachment.Id, CancellationToken.None);
            var physicalFile = Assert.IsType<PhysicalFileResult>(downloadRes);
            Assert.Equal("danh_sach_hv.csv", physicalFile.FileDownloadName);

            var confirmRes = await receiverCtrl.HandoverConfirmChecklist(dataItem.Id, new OffboardingController.HandoverConfirmDto
            {
                Confirmed = true,
                Note = "Đã tải đầy đủ file"
            }, CancellationToken.None);
            Assert.IsType<OkObjectResult>(confirmRes);

            // 6. HR confirms all items -> READY_FOR_DIRECTOR -> Director approves
            Assert.IsType<OkObjectResult>(await hrCtrl.UpdateChecklist(dataItem.Id, new OffboardingController.UpdateChecklistDto { IsConfirmed = true }, CancellationToken.None));
            Assert.IsType<OkObjectResult>(await hrCtrl.UpdateChecklist(taskItem.Id, new OffboardingController.UpdateChecklistDto { IsConfirmed = true }, CancellationToken.None));

            var (dirAccess, dirAudit) = CreateServices(db, userId: 2, role: Roles.Director, companyId: 1);
            var dirCtrl = new OffboardingController(db, dirAccess, dirAudit, env);
            var approveRes = await dirCtrl.DirectorApprove(req.Id, CancellationToken.None);
            Assert.IsType<OkObjectResult>(approveRes);

            // Verify ongoing task transferred to Handover Employee
            var updatedTask = await db.Tasks.FirstAsync(t => t.Id == 300);
            Assert.Equal(21, updatedTask.AssigneeId);
            Assert.Null(updatedTask.BackupAssigneeId);

            // 7. Handover employee STILL can download the file even after COMPLETED!
            var postCompleteDownload = await receiverCtrl.DownloadChecklistAttachment(attachment.Id, CancellationToken.None);
            Assert.IsType<PhysicalFileResult>(postCompleteDownload);
        }
        finally
        {
            if (Directory.Exists(tempDir))
                Directory.Delete(tempDir, recursive: true);
        }
    }
}
