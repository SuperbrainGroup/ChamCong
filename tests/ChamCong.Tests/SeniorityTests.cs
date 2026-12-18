using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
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

public class SeniorityTests
{
    private static AppDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options);
    }

    private static EmployeesController CreateEmployeesController(AppDbContext db)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, "1"),
            new Claim(ClaimTypes.Name, "hr_admin"),
            new Claim(ClaimTypes.Role, Roles.Admin)
        };
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, "mock"))
        };
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        return new EmployeesController(
            db,
            new AccessService(db, httpAccessor),
            new AuditService(db, httpAccessor),
            new PasswordService())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    [Fact]
    public void SeniorityCalculator_ComputesExactYearsMonthsDays_BonusLeave_AndEndDateCap()
    {
        // 1. Nhân viên 6 năm 8 tháng 18 ngày -> +1 phép thâm niên (>= 5 năm)
        var s1 = SeniorityCalculator.Calculate(
            startDate: new DateTime(2020, 3, 15),
            endDate: null,
            asOfDate: new DateTime(2026, 12, 3));
        Assert.Equal(6, s1.Years);
        Assert.Equal(8, s1.Months);
        Assert.Equal(18, s1.Days);
        Assert.Equal(80, s1.TotalMonths);
        Assert.Equal(1, s1.BonusAnnualLeaveDays);
        Assert.Equal("Y5_PLUS", s1.TierCode);
        Assert.Equal("6 năm 8 tháng", s1.DisplayText);
        Assert.Equal("6 năm 8 tháng 18 ngày", s1.FullDisplayText);

        // 2. Nhân viên đã nghỉ việc -> Chốt thâm niên tại EndDate thay vì asOfDate
        var s2 = SeniorityCalculator.Calculate(
            startDate: new DateTime(2024, 1, 10),
            endDate: new DateTime(2025, 6, 15),
            asOfDate: new DateTime(2026, 12, 3));
        Assert.Equal(1, s2.Years);
        Assert.Equal(5, s2.Months);
        Assert.Equal(5, s2.Days);
        Assert.Equal(new DateTime(2025, 6, 15), s2.ReferenceDate);
        Assert.Equal("Y1_TO_3Y", s2.TierCode);

        // 3. Nhân viên chưa đến ngày bắt đầu
        var s3 = SeniorityCalculator.Calculate(
            startDate: new DateTime(2027, 1, 1),
            endDate: null,
            asOfDate: new DateTime(2026, 12, 3));
        Assert.Equal(0, s3.TotalDays);
        Assert.Equal("NOT_STARTED", s3.TierCode);
        Assert.Equal("Chưa bắt đầu", s3.DisplayText);
    }

    [Fact]
    public async Task EmployeesController_GetAllAndExportSeniority_IncludeComputedSeniority()
    {
        using var db = CreateInMemoryDb();
        db.Companies.Add(new Company { Id = 1, Code = "HQ", Name = "Hội sở" });
        db.Departments.Add(new Department { Id = 10, CompanyId = 1, Name = "Đào tạo" });
        db.EmployeeGroups.Add(new EmployeeGroup { Id = 1, CompanyId = 1, Code = "STANDARD", Name = "Nhân sự chuẩn", IsDefault = true });
        db.Employees.AddRange(
            new Employee
            {
                Id = 101,
                CompanyId = 1,
                DepartmentId = 10,
                GroupId = 1,
                EmployeeCode = "SB001",
                FullName = "Nguyễn Văn Lâu Năm",
                StartDate = new DateTime(2016, 1, 1),
                EmploymentStatus = "OFFICIAL"
            },
            new Employee
            {
                Id = 102,
                CompanyId = 1,
                DepartmentId = 10,
                GroupId = 1,
                EmployeeCode = "SB002",
                FullName = "Trần Thị Mới Vào",
                StartDate = new DateTime(2026, 11, 1),
                EmploymentStatus = "PROBATION"
            }
        );
        await db.SaveChangesAsync();

        var controller = CreateEmployeesController(db);
        var res = await controller.GetAll(companyId: 1, queryCompanyId: null, keyword: null, asOfDate: "2026-12-03", ct: CancellationToken.None);
        var ok = Assert.IsType<OkObjectResult>(res);
        var list = Assert.IsAssignableFrom<List<EmployeesController.EmployeeDto>>(ok.Value);

        var sb001 = list.Single(x => x.EmployeeCode == "SB001");
        Assert.NotNull(sb001.Seniority);
        Assert.Equal(10, sb001.Seniority!.Years);
        Assert.Equal(11, sb001.Seniority.Months);
        Assert.Equal(2, sb001.Seniority.BonusAnnualLeaveDays);
        Assert.Equal("Y5_PLUS", sb001.Seniority.TierCode);

        var sb002 = list.Single(x => x.EmployeeCode == "SB002");
        Assert.NotNull(sb002.Seniority);
        Assert.Equal("UNDER_3M", sb002.Seniority!.TierCode);

        // Kiểm tra export Excel báo cáo thâm niên
        var exportRes = await controller.ExportSeniority(companyId: 1, asOfDate: "2026-12-03", includeTerminated: false, ct: CancellationToken.None);
        var fileRes = Assert.IsType<FileContentResult>(exportRes);
        Assert.True(fileRes.FileContents.Length > 0);

        using var ms = new System.IO.MemoryStream(fileRes.FileContents);
        using var wb = new XLWorkbook(ms);
        var ws = wb.Worksheet("ThamNienNhanVien");
        Assert.Equal("SB001", ws.Cell(2, 2).GetString());
        Assert.Equal("10 năm 11 tháng 2 ngày", ws.Cell(2, 10).GetString());
        Assert.Equal(2, ws.Cell(2, 14).GetValue<int>());
    }
}
