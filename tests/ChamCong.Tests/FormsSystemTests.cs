using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using ChamCong.Api.Controllers;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

public class FormsSystemTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static (AccessService Access, AuditService Audit) CreateServices(
        AppDbContext db,
        int userId,
        string role,
        int companyId = 1,
        string? employeeCode = null)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, $"user-{userId}"),
            new Claim(ClaimTypes.Role, role),
            new Claim("CompanyId", companyId.ToString())
        };
        if (!string.IsNullOrWhiteSpace(employeeCode))
        {
            claims.Add(new Claim("EmployeeCode", employeeCode));
        }

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock"))
        };
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        return (new AccessService(db, accessor), new AuditService(db, accessor));
    }

    private static async Task SeedBaseDataAsync(AppDbContext db)
    {
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Superbrain Hội Sở", IsActive = true });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Phòng Vận Hành", SortOrder = 1 });
        db.Users.AddRange(
            new User { Id = 1, Username = "admin", PasswordHash = "x", FullName = "Quản trị viên", Role = "Admin", IsActive = true },
            new User { Id = 2, Username = "hr1", PasswordHash = "x", FullName = "Nhân sự Kế toán", Role = "HR", IsActive = true },
            new User { Id = 3, Username = "emp1", PasswordHash = "x", FullName = "Nguyễn Văn A", Role = "Employee", EmployeeCode = "SB001", IsActive = true }
        );
        db.UserCompanies.AddRange(
            new UserCompany { UserId = 2, CompanyId = 1 },
            new UserCompany { UserId = 3, CompanyId = 1 }
        );
        db.Employees.AddRange(
            new Employee
            {
                Id = 100,
                CompanyId = 1,
                DepartmentId = 10,
                EmployeeCode = "SB001",
                FullName = "Nguyễn Văn A",
                PositionTitle = "Chuyên viên vận hành",
                StartDate = new DateTime(2024, 1, 1)
            },
            new Employee
            {
                Id = 101,
                CompanyId = 1,
                DepartmentId = 10,
                EmployeeCode = "SB002",
                FullName = "Trần Thị B",
                PositionTitle = "Nhân sự",
                StartDate = new DateTime(2024, 1, 1)
            }
        );
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task FormTemplateSeeder_SeedsFourStandardTemplates_Idempotently()
    {
        using var db = CreateInMemoryDb();
        await SeedBaseDataAsync(db);

        await FormTemplateSeeder.SeedDefaultsForCompanyAsync(db, 1, createdByUserId: 1);
        await FormTemplateSeeder.SeedDefaultsForCompanyAsync(db, 1, createdByUserId: 1);

        var templates = await db.FormTemplates.Where(t => t.CompanyId == 1).ToListAsync();
        Assert.Equal(4, templates.Count);
        Assert.Contains(templates, t => t.FormCode == "DNTT" && t.PaperSize == "A4" && t.Orientation == "PORTRAIT" && t.RequireAttachment && t.HasAmountField);
        Assert.Contains(templates, t => t.FormCode == "DNTU" && t.PaperSize == "A4" && !t.RequireAttachment && t.HasAmountField);
        Assert.Contains(templates, t => t.FormCode == "DNMH" && t.RequireAttachment && t.HasAmountField);
        Assert.Contains(templates, t => t.FormCode == "PXK" && t.PaperSize == "A5" && t.Orientation == "LANDSCAPE" && !t.HasAmountField);
    }

    [Fact]
    public void FormPrintService_VietnameseWords_QrSvg_And_RenderHtml_WorkCorrectly()
    {
        Assert.Equal("Không đồng", FormPrintService.NumberToVietnameseWords(0));
        Assert.Equal("Một triệu năm trăm nghìn đồng chẵn", FormPrintService.NumberToVietnameseWords(1_500_000m));
        Assert.Equal("Hai mươi lăm triệu không trăm lẻ năm nghìn đồng chẵn", FormPrintService.NumberToVietnameseWords(25_005_000m));

        var qr = FormPrintService.GenerateQrSvg("FORM:DNTT-202612-0001", 64);
        Assert.Contains("<svg", qr);
        Assert.Contains("<rect", qr);

        var dntt = FormTemplateSeeder.BuildDefaultTemplates(1).First(t => t.FormCode == "DNTT");
        var formData = JsonSerializer.Serialize(new
        {
            noi_dung_chi = "In tờ rơi <script>alert(1)</script>",
            hinh_thuc_thanh_toan = "Chuyển khoản",
            thong_tin_thu_huong = "190312345 - Techcombank",
            bang_ke_chi_phi = new[]
            {
                new { name = "In tờ rơi A5", qty = 2, unitPrice = 500000, note = "Có VAT" },
                new { name = "Standee chữ X", qty = 1, unitPrice = 500000, note = "" }
            }
        });

        decimal? computed = FormPrintService.ComputeTotalAmount(true, dntt.FieldsSchemaJson, formData);
        Assert.Equal(1_500_000m, computed);

        var sub = new FormSubmission
        {
            SubmissionCode = "DNTT-202612-0001",
            Title = "Thanh toán in ấn tuyển sinh",
            FormDataJson = formData,
            TotalAmount = computed,
            CreatedAt = new DateTime(2026, 12, 3, 10, 0, 0)
        };
        var emp = new Employee { EmployeeCode = "SB001", FullName = "Nguyễn Văn A", PositionTitle = "Chuyên viên" };
        var comp = new Company { Code = "HQ", Name = "Superbrain Hội Sở" };
        var atts = new List<FormSubmissionAttachment>
        {
            new FormSubmissionAttachment { FileName = "HoaDon_01.pdf", FileUrl = "/storage/Forms/hd.pdf", FileType = "PDF" }
        };

        string html = FormPrintService.RenderPrintDocumentHtml(dntt, sub, emp, comp, "Phòng Vận Hành", atts);
        Assert.Contains("@page { size: A4 portrait;", html);
        Assert.Contains("DNTT-202612-0001", html);
        Assert.Contains("Một triệu năm trăm nghìn đồng chẵn", html);
        Assert.Contains("HoaDon_01.pdf", html);
        Assert.Contains("<svg", html);
        // XSS script tag must be encoded, not raw
        Assert.DoesNotContain("<script>alert(1)</script>", html);
        Assert.Contains("&lt;script&gt;alert(1)&lt;/script&gt;", html);

        var pxk = FormTemplateSeeder.BuildDefaultTemplates(1).First(t => t.FormCode == "PXK");
        string pxkHtml = FormPrintService.RenderSamplePreviewHtml(
            pxk.PaperSize, pxk.Orientation, pxk.FormCode, pxk.Title, pxk.FieldsSchemaJson, pxk.PrintTemplateHtml, pxk.HasAmountField, comp.Name, comp.Code);
        Assert.Contains("@page { size: A5 landscape;", pxkHtml);
    }

    [Fact]
    public async Task FormTemplatesController_Crud_Clone_And_SoftDeactivate_Work()
    {
        using var db = CreateInMemoryDb();
        await SeedBaseDataAsync(db);
        var (access, audit) = CreateServices(db, userId: 1, role: "Admin");
        var ctrl = new FormTemplatesController(db, access, audit);

        // Create
        var createRes = await ctrl.Create(new FormTemplatesController.SaveFormTemplateDto
        {
            CompanyId = 1,
            FormCode = "GDDN",
            Title = "Giấy Đề Nghị Công Tác",
            Category = "HR",
            PaperSize = "A4",
            Orientation = "PORTRAIT",
            RequireAttachment = false,
            HasAmountField = false,
            FieldsSchemaJson = "[{\"key\":\"dia_diem\",\"label\":\"Địa điểm\",\"type\":\"TEXT\",\"required\":true}]",
            PrintTemplateHtml = "<h1>{{tieu_de_phieu}}</h1><p>{{dia_diem}}</p>",
            AllowedDepartmentIds = new List<int> { 10 }
        }, CancellationToken.None);

        Assert.IsType<OkObjectResult>(createRes);
        var created = await db.FormTemplates.FirstAsync(t => t.FormCode == "GDDN");

        // Clone
        var cloneRes = await ctrl.Clone(created.Id, CancellationToken.None);
        Assert.IsType<OkObjectResult>(cloneRes);
        var cloned = await db.FormTemplates.FirstOrDefaultAsync(t => t.FormCode == "GDDN_COPY");
        Assert.NotNull(cloned);

        // Hard delete cloned (no submissions)
        var delCloned = await ctrl.Delete(cloned!.Id, CancellationToken.None);
        Assert.IsType<OkObjectResult>(delCloned);
        Assert.False(await db.FormTemplates.AnyAsync(t => t.Id == cloned.Id));

        // Add submission to original -> delete should soft-deactivate instead of hard delete
        db.FormSubmissions.Add(new FormSubmission
        {
            CompanyId = 1,
            TemplateId = created.Id,
            SubmissionCode = "GDDN-202612-0001",
            EmployeeId = 100,
            DepartmentId = 10,
            Title = "Đi công tác",
            FormDataJson = "{}",
            Status = "PRINTED_PENDING",
            CreatedAt = DateTime.Now
        });
        await db.SaveChangesAsync();

        var softDelRes = await ctrl.Delete(created.Id, CancellationToken.None);
        Assert.IsType<OkObjectResult>(softDelRes);
        var reloaded = await db.FormTemplates.FindAsync(created.Id);
        Assert.NotNull(reloaded);
        Assert.False(reloaded!.IsActive);
    }

    [Fact]
    public async Task FormsController_FullWorkflow_Validation_Permissions_Stats_And_Excel()
    {
        using var db = CreateInMemoryDb();
        await SeedBaseDataAsync(db);
        await FormTemplateSeeder.SeedDefaultsForCompanyAsync(db, 1, 1);

        var dntt = await db.FormTemplates.FirstAsync(t => t.FormCode == "DNTT");

        // Employee submits DNTT
        var (empAccess, empAudit) = CreateServices(db, userId: 3, role: "Employee", companyId: 1, employeeCode: "SB001");
        var empCtrl = new FormsController(db, empAccess, empAudit, notifications: new NotificationService(db));

        var formDataJson = JsonSerializer.Serialize(new
        {
            noi_dung_chi = "Thanh toán mua văn phòng phẩm",
            hinh_thuc_thanh_toan = "Chuyển khoản",
            bang_ke_chi_phi = new[]
            {
                new { name = "Giấy A4 Double A", qty = 5, unitPrice = 85000, note = "" },
                new { name = "Bút bi xanh", qty = 10, unitPrice = 5000, note = "" }
            }
        });

        // 1. Missing required attachment -> 400 BadRequest
        var missingAttRes = await empCtrl.CreateSubmission(new FormsController.CreateSubmissionDto
        {
            TemplateId = dntt.Id,
            Title = "Mua VPP tháng 12",
            FormDataJson = formDataJson,
            Attachments = new List<FormsController.AttachmentInputDto>()
        }, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(missingAttRes);

        // 2. With attachment -> succeeds, computes 475,000, generates sequential code -0001
        var createRes1 = await empCtrl.CreateSubmission(new FormsController.CreateSubmissionDto
        {
            TemplateId = dntt.Id,
            Title = "Mua VPP tháng 12",
            FormDataJson = formDataJson,
            Attachments = new List<FormsController.AttachmentInputDto>
            {
                new() { FileName = "HoaDon_VPP.pdf", FileUrl = "/storage/Forms/vpp.pdf", FileType = "PDF" }
            }
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(createRes1);

        var sub1 = await db.FormSubmissions.Include(s => s.Attachments).FirstAsync();
        Assert.EndsWith("-0001", sub1.SubmissionCode);
        Assert.Equal(475_000m, sub1.TotalAmount);
        Assert.Equal("PRINTED_PENDING", sub1.Status);
        Assert.Equal(1, sub1.PrintCount);
        Assert.Single(sub1.Attachments);

        // Verify notification sent to Admin/HR managers
        var managerNotis = await db.Notifications.Where(n => n.LinkType == "FORM" && n.LinkId == sub1.Id).ToListAsync();
        Assert.NotEmpty(managerNotis);

        // 3. RenderPrint increments PrintCount -> 2
        var printRes = await empCtrl.RenderPrint(sub1.Id, incrementPrint: true, CancellationToken.None);
        Assert.IsType<OkObjectResult>(printRes);
        var refreshedSub1 = await db.FormSubmissions.FindAsync(sub1.Id);
        Assert.Equal(2, refreshedSub1!.PrintCount);

        // 4. CloneSubmission creates sequential code -0002
        var cloneRes = await empCtrl.CloneSubmission(sub1.Id, CancellationToken.None);
        Assert.IsType<OkObjectResult>(cloneRes);
        var sub2 = await db.FormSubmissions.OrderByDescending(s => s.Id).FirstAsync();
        Assert.NotEqual(sub1.Id, sub2.Id);
        Assert.EndsWith("-0002", sub2.SubmissionCode);

        // 5. Employee CANNOT approve own submission (Forbidden)
        await Assert.ThrowsAsync<AppException>(() => empCtrl.UpdateStatus(sub1.Id, new FormsController.UpdateSubmissionStatusDto
        {
            Status = "SIGNED_APPROVED"
        }, CancellationToken.None));

        // Employee CAN cancel own PRINTED_PENDING submission (sub2)
        var cancelRes = await empCtrl.UpdateStatus(sub2.Id, new FormsController.UpdateSubmissionStatusDto
        {
            Status = "CANCELLED",
            Note = "Tạo nhầm"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(cancelRes);
        Assert.Equal("CANCELLED", (await db.FormSubmissions.FindAsync(sub2.Id))!.Status);

        // 6. HR confirms SIGNED_APPROVED on sub1 with signed photo + note
        var (hrAccess, hrAudit) = CreateServices(db, userId: 2, role: "HR", companyId: 1);
        var hrCtrl = new FormsController(db, hrAccess, hrAudit, notifications: new NotificationService(db));
        var approveRes = await hrCtrl.UpdateStatus(sub1.Id, new FormsController.UpdateSubmissionStatusDto
        {
            Status = "SIGNED_APPROVED",
            SignedPhotoUrl = "/storage/Forms/signed_sub1.jpg",
            Note = "Giám đốc đã ký tươi, kế toán đã chi"
        }, CancellationToken.None);
        Assert.IsType<OkObjectResult>(approveRes);

        var approvedSub1 = await db.FormSubmissions.FindAsync(sub1.Id);
        Assert.Equal("SIGNED_APPROVED", approvedSub1!.Status);
        Assert.Equal("/storage/Forms/signed_sub1.jpg", approvedSub1.SignedPhotoUrl);
        Assert.Equal(2, approvedSub1.ConfirmedByUserId);

        // Verify employee received confirmation notification
        Assert.True(await db.Notifications.AnyAsync(n => n.UserId == 3 && n.LinkType == "FORM" && n.LinkId == sub1.Id));

        // 7. GetStatistics returns accurate monthly totals
        var statsRes = await hrCtrl.GetStatistics(1, null, sub1.CreatedAt.Month, sub1.CreatedAt.Year, CancellationToken.None);
        var statsOk = Assert.IsType<OkObjectResult>(statsRes);
        var statsJson = JsonSerializer.Serialize(statsOk.Value);
        using (var doc = JsonDocument.Parse(statsJson))
        {
            Assert.Equal(2, doc.RootElement.GetProperty("totalCount").GetInt32());
            Assert.Equal(1, doc.RootElement.GetProperty("signedApprovedCount").GetInt32());
            Assert.Equal(1, doc.RootElement.GetProperty("cancelledCount").GetInt32());
            Assert.Equal(475_000m, doc.RootElement.GetProperty("approvedAmount").GetDecimal());
        }

        // 8. ExportExcel returns valid xlsx workbook
        var excelRes = await hrCtrl.ExportExcel(1, null, null, null, null, sub1.CreatedAt.Month, sub1.CreatedAt.Year, CancellationToken.None);
        var fileRes = Assert.IsType<FileContentResult>(excelRes);
        Assert.NotEmpty(fileRes.FileContents);
        using var ms = new MemoryStream(fileRes.FileContents);
        using var wb = new XLWorkbook(ms);
        var ws = wb.Worksheet("ThongKeTrinhKy");
        Assert.Equal(sub1.SubmissionCode, ws.Cell(3, 2).GetString() == sub1.SubmissionCode ? ws.Cell(3, 2).GetString() : ws.Cell(2, 2).GetString());
    }
}
