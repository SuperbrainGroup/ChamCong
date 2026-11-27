using System.Security.Claims;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using ChamCong.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace ChamCong.Tests;

/// <summary>Bộ ca kiểm thử mẫu Phụ lục C (giả định Q1=A, Q2=A, Q3 phạt toàn bộ từ giờ vào ca).</summary>
public class EngineTests
{
    private static readonly Dictionary<string, CodeDef> CodesMap = Codes.Defaults().ToDictionary(c => c.Code);
    private static readonly DateTime D = new(2026, 9, 7);

    private static int T(int h, int m) => h * 60 + m;

    private static EmployeeInfo Emp(EngineParams? p = null, DateTime? start = null, bool exempt = false) => new()
    {
        Id = 1, StartDate = start ?? new DateTime(2020, 1, 1), ExemptPunch = exempt, Params = p ?? new EngineParams()
    };

    private static CalendarDay Work(DateTime? d = null) => new() { Date = d ?? D, Type = DayType.Work };

    private static DayOutcome Calc(int? i, int? o, string? leave = null, CalendarDay? day = null, EmployeeInfo? emp = null) =>
        DayCalculator.Calculate(emp ?? Emp(), day ?? Work(), new Punch { In = i, Out = o }, leave, CodesMap);

    [Fact]
    public async Task ReimportPeriod4AndVerify()
    {
        var connStr = "Server=.\\SQLEXPRESS;Database=ChamCong;Trusted_Connection=True;TrustServerCertificate=True;";
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlServer(connStr, o => o.UseCompatibilityLevel(100)).Options;
        using var db = new AppDbContext(options);
        var period = await db.Periods.FindAsync(4);
        var filePath = @"C:\Users\ADMIN\Downloads\Dữ liệu Chấm công.xlsx";
        if (period == null || period.Status == PeriodStatus.Closed || !File.Exists(filePath)) return;

        var httpContext = new DefaultHttpContext();
        httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1"),
            new Claim(ClaimTypes.Name, "admin"),
            new Claim(ClaimTypes.Role, "Admin")
        }, "TestAuth"));
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        var accessService = new AccessService(db, httpAccessor);
        var auditService = new AuditService(db, httpAccessor);
        var calcService = new CalculationService(db, accessService, auditService);
        var importService = new ImportService(db, accessService, auditService);

        using var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);

        var report = await importService.InspectAndImportPunchesAsync(4, fs, "Dữ liệu Chấm công.xlsx", commit: true, CancellationToken.None);
        Assert.True(report.TotalRows > 0);

        // Run calculation
        await calcService.CalculatePeriodAsync(4, resetManual: false, CancellationToken.None);

        // Verify RawPunches: NO negative numbers, InTime is populated
        var punches = await db.RawPunches.Where(p => p.PeriodId == 4).ToListAsync();
        Assert.All(punches.Where(p => p.InMin.HasValue), p => Assert.True(p.InMin >= 0 && p.InMin < 1440, $"InMin was {p.InMin}"));
        Assert.All(punches.Where(p => p.OutMin.HasValue), p => Assert.True(p.OutMin >= 0 && p.OutMin < 1440, $"OutMin was {p.OutMin}"));

        // Verify DayResults: NO negative numbers, InTime is populated
        var days = await db.DayResults.Where(d => d.PeriodId == 4).ToListAsync();
        Assert.All(days.Where(d => d.InMin.HasValue), d => Assert.True(d.InMin >= 0 && d.InMin < 1440, $"Day InMin was {d.InMin}"));
        Assert.All(days.Where(d => d.OutMin.HasValue), d => Assert.True(d.OutMin >= 0 && d.OutMin < 1440, $"Day OutMin was {d.OutMin}"));

        // Check Employee 4 (Đoan Thục) on 2026-09-17
        var dayRow = days.FirstOrDefault(d => d.EmployeeId == 4 && d.Date == new DateTime(2026, 9, 17));
        Assert.NotNull(dayRow);
        Assert.Equal("11:23:42", dayRow.InTime);
        Assert.Equal("17:32:35", dayRow.OutTime);
        Assert.Equal(683, (int)dayRow.InMin!.Value);
        Assert.Equal(1052, (int)dayRow.OutMin!.Value);
        Console.WriteLine($"SUCCESS: Emp 4 on 2026-09-17 has InTime={dayRow.InTime}, OutTime={dayRow.OutTime}, InMin={dayRow.InMin}, OutMin={dayRow.OutMin}, LateMin={dayRow.LateMinutes}, EarlyMin={dayRow.EarlyMinutes}");
    }

    [Fact] // #1 bù giờ đối xứng
    public void Case01_FlexCompensated()
    {
        var r = Calc(T(8, 31), T(17, 35));
        Assert.Equal("1", r.Code); Assert.Equal(1m, r.PaidValue); Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // #2 vào sau 08:45 không được bù
    public void Case02_AfterFlexWindow()
    {
        var r = Calc(T(8, 46), T(17, 34));
        Assert.Equal("1", r.Code); Assert.Equal(46, r.LateEarlyMinutes);
    }

    [Fact] // #3 có OT
    public void Case03_Overtime()
    {
        var r = Calc(T(8, 29), T(19, 20));
        Assert.Equal("1", r.Code); Assert.Equal(0, r.LateEarlyMinutes); Assert.Equal(111, r.OtMinutes);
    }

    [Fact] // #4 giảm công và vẫn phạt phút trễ
    public void Case04_HalfDayLate()
    {
        var r = Calc(T(9, 49), T(17, 50));
        Assert.Equal("0.5", r.Code); Assert.Equal(0.5m, r.PaidValue); Assert.Equal(109, r.LateEarlyMinutes);
    }

    [Fact] // #5 nghi nghỉ sáng
    public void Case05_SuspectMorningOff()
    {
        var r = Calc(T(11, 23), T(17, 32));
        Assert.Equal("0.5", r.Code); Assert.Equal(203, r.LateEarlyMinutes);
        Assert.Contains(r.Warnings, w => w.Contains("Nghi nghỉ nửa buổi"));
    }

    [Fact] // #6 vào 12:48 không có đơn: đi sớm ca chiều (13h), không phạt trễ sáng, nhận 0.5 công
    public void Case06_NoLeaveRequest()
    {
        var r = Calc(T(12, 48), T(18, 20));
        Assert.Equal("0.5", r.Code);
        Assert.Equal(0.5m, r.PaidValue);
        Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // Checkin 12:30 (trong giờ nghỉ trưa 12h-13h): đi sớm ca chiều, không tính trễ sáng, nhận 0.5 công
    public void Case_CheckinDuringLunchBreak_12h30_NotLate_HalfDayCredit()
    {
        var r = Calc(T(12, 30), T(17, 0));
        Assert.Equal("0.5", r.Code);
        Assert.Equal(0.5m, r.PaidValue);
        Assert.Equal(0, r.LateMinutes);
        Assert.Equal(0, r.EarlyMinutes);
        Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // Quẹt 07:51 -> 16:13 (7.37h, trễ 0p, về sớm 47p < 120p): làm việc cả sáng lẫn chiều -> tính đủ 1.0 công và phạt 47p về sớm
    public void Case_EarlyDeparture_07h51_To_16h13_CalculatesFullDay_And_47MinEarly()
    {
        var r = Calc(T(7, 51), T(16, 13));
        Assert.Equal("1", r.Code);
        Assert.Equal(1.0m, r.PaidValue);
        Assert.Equal(0, r.LateMinutes);
        Assert.Equal(47, r.EarlyMinutes);
        Assert.Equal(47, r.LateEarlyMinutes);
        Assert.Equal(442, r.WorkedMinutes); // 7.37 giờ = 442 phút
    }

    [Fact] // #7 có đơn P/2
    public void Case07_WithHalfLeave()
    {
        var r = Calc(T(12, 48), T(18, 20), "P/2");
        Assert.Equal("P/2", r.Code); Assert.Equal(1m, r.PaidValue); Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // #8 chỉ có giờ vào
    public void Case08_OnlyIn()
    {
        var r = Calc(T(7, 34), null);
        Assert.Equal("?", r.Code); Assert.Equal(0m, r.PaidValue);
    }

    [Fact] // #9 chỉ có giờ ra
    public void Case09_OnlyOut()
    {
        var r = Calc(null, T(16, 0));
        Assert.Equal("?", r.Code);
    }

    [Fact] // #10 ngày 25/09 không khai báo giờ ca riêng → phạt sớm 78
    public void Case10_EarlyLeaveWithoutCustomShift()
    {
        var r = Calc(T(6, 34), T(15, 42));
        Assert.Equal("1", r.Code); Assert.Equal(78, r.LateEarlyMinutes);
    }

    [Fact] // #10b có giờ ca riêng 08:00–15:30 → không phạt
    public void Case10b_CustomShift()
    {
        var day = new CalendarDay { Date = D, Type = DayType.Work, ShiftStart = T(8, 0), ShiftEnd = T(15, 30) };
        var r = Calc(T(6, 34), T(15, 42), day: day);
        Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // #11 không quẹt
    public void Case11_NoPunch()
    {
        Assert.Equal(Codes.Vacant, Calc(null, null).Code);
    }

    [Fact] // #12 ngày Lễ kể cả không quẹt
    public void Case12_Holiday()
    {
        var r = Calc(null, null, day: new CalendarDay { Date = new DateTime(2026, 9, 2), Type = DayType.Holiday });
        Assert.Equal("L", r.Code); Assert.Equal(1m, r.PaidValue);
    }

    [Fact] // #13 nhân viên mới, trước ngày bắt đầu → trống
    public void Case13_BeforeStartDate()
    {
        var r = Calc(T(8, 0), T(17, 0), emp: Emp(start: new DateTime(2026, 9, 14)));
        Assert.Null(r.Code); Assert.True(r.OutOfEmployment);
    }

    [Fact] // #14 ngày bị hoán đổi 09-Jan-2026 trong kỳ 26/08–25/09 → 01/09
    public void Case14_SwappedDate()
    {
        var c = DataCleaner.DateCandidates(new DateTime(2026, 1, 9));
        var res = DataCleaner.ResolveDates(new List<(string, List<DateTime>)> { ("1", c) }, new DateTime(2026, 8, 26), new DateTime(2026, 9, 25));
        Assert.Equal(new DateTime(2026, 9, 1), res[0]);
    }

    [Fact]
    public void TextDate_MDY()
    {
        var c = DataCleaner.DateCandidates("8/26/2026");
        var res = DataCleaner.ResolveDates(new List<(string, List<DateTime>)> { ("1", c) }, new DateTime(2026, 8, 26), new DateTime(2026, 9, 25));
        Assert.Equal(new DateTime(2026, 8, 26), res[0]);
    }

    [Fact]
    public void Grace_NotLate()
    {
        var r = Calc(T(8, 7), T(17, 0));
        Assert.Equal(0, r.LateEarlyMinutes);
    }

    [Fact] // Q2 = A: vào 08:35, ra 17:20 → phạt 15 phút
    public void Flex_Shortfall()
    {
        Assert.Equal(15, Calc(T(8, 35), T(17, 20)).LateEarlyMinutes);
        var pB = new EngineParams { ShortfallOnly = false };
        Assert.Equal(35, Calc(T(8, 35), T(17, 20), emp: Emp(pB)).LateEarlyMinutes);
    }

    [Fact] // Q1: vào 09:00 ra 18:30 → A: 1.0; B: 0.5
    public void WorkedHoursModes()
    {
        Assert.Equal("1", Calc(T(9, 0), T(18, 30)).Code);
        var pB = new EngineParams { WorkedActual = false };
        Assert.Equal("0.5", Calc(T(9, 0), T(18, 30), emp: Emp(pB)).Code);
    }

    [Fact]
    public void LunchOverlapPartial()
    {
        Assert.Equal(T(5, 20), DayCalculator.WorkedMinutes(new EngineParams(), T(12, 48), T(18, 20), null, null));
    }

    [Fact]
    public void ExemptPunch()
    {
        Assert.Equal("1", Calc(null, null, emp: Emp(exempt: true)).Code);
    }

    [Fact]
    public void Summary_SampleNumbers()
    {
        var days = new List<(string?, int, int)>();
        for (int i = 0; i < 21; i++) days.Add(("1", 0, 0));
        days.Add(("L", 0, 0)); days.Add(("L", 0, 0)); days.Add(("P", 65, 0)); days.Add(("P", 0, 0));
        var s = SummaryCalculator.Summarize(days, CodesMap, 25);
        Assert.Equal(21, s.WorkDays); Assert.Equal(2, s.HolidayDays); Assert.Equal(2, s.AnnualLeaveDays);
        Assert.Equal(25, s.PaidDays); Assert.Equal(0, s.UnpaidDays); Assert.Equal(1.1m, s.LateEarlyHours);
    }

    [Fact]
    public void Summary_NewEmployee()
    {
        var days = Enumerable.Range(0, 9).Select(_ => ((string?)"1", 0, 0)).ToList();
        var s = SummaryCalculator.Summarize(days, CodesMap, 25);
        Assert.Equal(16, s.UnpaidDays);
    }

    [Fact]
    public void Ledger_OrderAndNoNegative()
    {
        var warnings = new Dictionary<DateTime, List<string>>();
        var lines = LeaveLedgerCalculator.Allocate(
            new[] { (new DateTime(2026, 9, 1), "P"), (new DateTime(2026, 9, 2), "P"), (new DateTime(2026, 9, 3), "BL") },
            CodesMap, _ => new LeaveBalance { Carry = 0.5m, Annual = 1m, Comp = 0 }, warnings);
        Assert.Equal(-0.5m, lines.Where(l => l.Fund == "CARRY").Sum(l => l.Amount));
        Assert.Equal(-1m, lines.Where(l => l.Fund == "ANNUAL").Sum(l => l.Amount));
        Assert.True(warnings.ContainsKey(new DateTime(2026, 9, 2)));
        Assert.True(warnings.ContainsKey(new DateTime(2026, 9, 3)));
    }

    [Fact]
    public void Leave_FullAndHalfDay_PAndP2_DeductionAndPaidValue()
    {
        // 1. Kiểm tra mã P (1 ngày phép = 1P): trừ 1.0 quỹ phép, hưởng 1.0 công phép
        var warnings = new Dictionary<DateTime, List<string>>();
        var days = new[]
        {
            (new DateTime(2026, 9, 10), "P"),    // 1 ngày phép (1P)
            (new DateTime(2026, 9, 11), "P/2")   // Nửa ngày phép (P/2)
        };
        var lines = LeaveLedgerCalculator.Allocate(
            days,
            CodesMap,
            _ => new LeaveBalance { Carry = 0m, Annual = 5.0m, Comp = 0m },
            warnings
        );

        Assert.Equal(-1.5m, lines.Sum(l => l.Amount)); // Tổng trừ đúng 1.5 ngày phép
        Assert.Equal(-1.0m, lines.First(l => l.Date == new DateTime(2026, 9, 10)).Amount); // 1P trừ 1.0
        Assert.Equal(-0.5m, lines.First(l => l.Date == new DateTime(2026, 9, 11)).Amount); // P/2 trừ 0.5
        Assert.Empty(warnings);

        // 2. Kiểm tra tính công thực tế trong ngày:
        // Case A: Nghỉ phép cả ngày (P)
        var outcomeFullP = Calc(null, null, leave: "P");
        Assert.Equal("P", outcomeFullP.Code);
        Assert.Equal(1.0m, outcomeFullP.PaidValue);

        // Case B: Nghỉ phép nửa ngày (P/2) kết hợp đi làm buổi chiều (13:00 -> 17:30 = 4.5h >= 3.5h)
        var outcomeHalfP = Calc(T(13, 0), T(17, 30), leave: "P/2");
        Assert.Equal("P/2", outcomeHalfP.Code);
        Assert.Equal(1.0m, outcomeHalfP.PaidValue); // 0.5 công phép + 0.5 công đi làm = 1.0 ngày hưởng lương!

        // Case C: Đăng ký P/2 nhưng không đi làm -> fallback sang P/2K
        var outcomeHalfPNoPunch = Calc(null, null, leave: "P/2");
        Assert.Equal("P/2K", outcomeHalfPNoPunch.Code);
        Assert.Equal(0.5m, outcomeHalfPNoPunch.PaidValue); // Chỉ hưởng 0.5 công phép, nửa ngày còn lại trừ lương!
    }

    [Fact]
    public void ExportAttendanceSheet_CreatesTwoSheets_WithTimesNewRoman()
    {
        var exportService = new ChamCong.Api.Services.ExcelExportService();
        var company = new ChamCong.Api.Data.Company { Id = 1, Code = "SB", Name = "Superbrain Headquarters" };
        var period = new ChamCong.Api.Data.Period
        {
            Id = 1,
            CompanyId = 1,
            Month = 9,
            Year = 2026,
            FromDate = new DateTime(2026, 9, 1),
            ToDate = new DateTime(2026, 9, 30),
            StandardDays = 25
        };
        var employees = new List<ChamCong.Api.Data.Employee>
        {
            new ChamCong.Api.Data.Employee { Id = 1, EmployeeCode = "SB001", FullName = "Nguyễn Văn A", CompanyId = 1 }
        };
        var departments = new Dictionary<int, ChamCong.Api.Data.Department>();
        var dayResults = new List<ChamCong.Api.Data.DayResult>();
        var notes = new Dictionary<int, string>();
        var codes = new Dictionary<string, ChamCong.Engine.CodeDef>();

        var bytes = exportService.ExportAttendanceSheet(company, period, employees, departments, dayResults, notes, codes, isDraft: true);
        Assert.NotNull(bytes);
        Assert.True(bytes.Length > 0);

        using var ms = new MemoryStream(bytes);
        using var wb = new ClosedXML.Excel.XLWorkbook(ms);

        Assert.Equal(3, wb.Worksheets.Count);
        Assert.True(wb.Worksheets.Contains("Chấm công"));
        Assert.True(wb.Worksheets.Contains("Đi trễ về sớm"));
        Assert.True(wb.Worksheets.Contains("Phép năm"));

        var ws1 = wb.Worksheet("Chấm công");
        var ws2 = wb.Worksheet("Đi trễ về sớm");
        var ws3 = wb.Worksheet("Phép năm");

        Assert.Equal("Times New Roman", ws1.Style.Font.FontName);
        Assert.Equal("Times New Roman", ws2.Style.Font.FontName);
        Assert.Equal("Times New Roman", ws3.Style.Font.FontName);

        Assert.Equal("Phép năm còn lại", ws1.Cell(3, 12).GetString());
        Assert.Equal("Nghỉ không lương", ws1.Cell(3, 14).GetString());
    }

    [Fact]
    public void ExportAttendanceSheet_PhepNam_OnlyShowsUpToPeriodMonth_AndLeavesFutureMonthsBlank()
    {
        var exportService = new ChamCong.Api.Services.ExcelExportService();
        var company = new ChamCong.Api.Data.Company { Id = 1, Code = "SB", Name = "Superbrain Headquarters" };
        var period = new ChamCong.Api.Data.Period
        {
            Id = 1,
            CompanyId = 1,
            Month = 8, // Tháng 8/2026
            Year = 2026,
            FromDate = new DateTime(2026, 8, 1),
            ToDate = new DateTime(2026, 8, 31),
            StandardDays = 26
        };
        var employees = new List<ChamCong.Api.Data.Employee>
        {
            new ChamCong.Api.Data.Employee { Id = 10, EmployeeCode = "SB010", FullName = "Trần Thị B", CompanyId = 1, StartDate = new DateTime(2020, 1, 1) }
        };
        var departments = new Dictionary<int, ChamCong.Api.Data.Department>();
        var dayResults = new List<ChamCong.Api.Data.DayResult>();
        var notes = new Dictionary<int, string>();
        var codes = new Dictionary<string, ChamCong.Engine.CodeDef>();

        // Giả lập dữ liệu nghỉ phép cả năm từ T1 đến T12
        var yearlyLeave = new Dictionary<int, Dictionary<int, decimal>>
        {
            [10] = new Dictionary<int, decimal>
            {
                [1] = 1m, [2] = 0m, [3] = 0.5m, [4] = 1m, [5] = 0m, [6] = 2m, [7] = 1m, [8] = 0.5m,
                [9] = 2m, [10] = 1m, [11] = 1.5m, [12] = 2m // T9..T12 có data trong DB nhưng không được hiện trong kỳ T8
            }
        };

        var bytes = exportService.ExportAttendanceSheet(company, period, employees, departments, dayResults, notes, codes, isDraft: false, yearlyLeave);
        using var ms = new MemoryStream(bytes);
        using var wb = new ClosedXML.Excel.XLWorkbook(ms);

        var wsPhepNam = wb.Worksheet("Phép năm");
        // Kiểm tra tiêu đề các cột mới: Phép năm (Đầu kỳ), Tích lũy (Đến T8), Tổng phép hưởng, Đã dùng trong T8, Tồn phép (Tại T8)
        Assert.Equal("Phép năm (Đầu kỳ)", wsPhepNam.Cell(4, 8).GetString());
        Assert.Equal("Tích lũy (Đến T8)", wsPhepNam.Cell(4, 9).GetString());
        Assert.Equal("Tổng phép hưởng", wsPhepNam.Cell(4, 10).GetString());
        Assert.Equal("Đã dùng trong T8", wsPhepNam.Cell(4, 23).GetString());
        Assert.Equal("Dùng lũy kế (T1-T8)", wsPhepNam.Cell(4, 24).GetString());
        Assert.Equal("Tồn phép (Tại T8)", wsPhepNam.Cell(4, 25).GetString());

        // Dòng nhân viên là dòng 7
        // Cột T1 là col 11, T8 là col 18
        // Cột T9 là col 19, T10 là col 20, T11 là col 21, T12 là col 22
        Assert.Equal(1.0, wsPhepNam.Cell(7, 11).GetDouble());  // T1
        Assert.Equal(0.5, wsPhepNam.Cell(7, 18).GetDouble());  // T8

        // T9..T12 phải hoàn toàn rỗng (Blank)
        Assert.True(wsPhepNam.Cell(7, 19).IsEmpty()); // T9
        Assert.True(wsPhepNam.Cell(7, 20).IsEmpty()); // T10
        Assert.True(wsPhepNam.Cell(7, 21).IsEmpty()); // T11
        Assert.True(wsPhepNam.Cell(7, 22).IsEmpty()); // T12

        // Dòng CỘNG (dòng 8) cho T9..T12 cũng phải rỗng
        Assert.True(wsPhepNam.Cell(8, 19).IsEmpty());
        Assert.True(wsPhepNam.Cell(8, 20).IsEmpty());
        Assert.True(wsPhepNam.Cell(8, 21).IsEmpty());
        Assert.True(wsPhepNam.Cell(8, 22).IsEmpty());

        // Kiểm tra sheet Chấm công: Cột 12 tham chiếu Sheet Phép năm cột Y7 (Tồn phép Tại T8)
        var wsChamCong = wb.Worksheet("Chấm công");
        Assert.Equal("'Phép năm'!Y7", wsChamCong.Cell(6, 12).FormulaA1);

        // Kiểm tra công thức Tồn phép (cột Y) = Tổng phép hưởng (J) - Đã dùng trong tháng (W)
        Assert.Equal("IF((J7-W7)<0, 0, J7-W7)", wsPhepNam.Cell(7, 25).FormulaA1);
    }

    [Fact]
    public void ExportAttendanceSheet_PhepNam_TonPhep_SubtractsCurrentMonthUsedNotCumulative()
    {
        var exportService = new ChamCong.Api.Services.ExcelExportService();
        var company = new ChamCong.Api.Data.Company { Id = 1, Code = "SB", Name = "Superbrain Headquarters" };
        var period = new ChamCong.Api.Data.Period
        {
            Id = 1,
            CompanyId = 1,
            Month = 2,
            Year = 2026,
            FromDate = new DateTime(2026, 2, 1),
            ToDate = new DateTime(2026, 2, 28),
            StandardDays = 24
        };
        var employees = new List<ChamCong.Api.Data.Employee>
        {
            new ChamCong.Api.Data.Employee { Id = 10, EmployeeCode = "SB010", FullName = "Trần Thị B", CompanyId = 1, StartDate = new DateTime(2020, 1, 1) }
        };
        var departments = new Dictionary<int, ChamCong.Api.Data.Department>();
        var dayResults = new List<ChamCong.Api.Data.DayResult>();
        var notes = new Dictionary<int, string>();
        var codes = new Dictionary<string, ChamCong.Engine.CodeDef>();

        // T1 nghỉ 1 ngày, T2 nghỉ 1 ngày => Dùng lũy kế = 2, Đã dùng trong T2 = 1
        var yearlyLeave = new Dictionary<int, Dictionary<int, decimal>>
        {
            [10] = new Dictionary<int, decimal> { [1] = 1m, [2] = 1m }
        };
        var leaveBalances = new Dictionary<int, ChamCong.Api.Services.LeaveBalanceDetailDto>
        {
            [10] = new ChamCong.Api.Services.LeaveBalanceDetailDto(
                EmployeeId: 10,
                EmployeeCode: "SB010",
                FullName: "Trần Thị B",
                Year: 2026,
                AnnualOpening: 2m,
                CarryOpening: 0m,
                CompOpening: 0m,
                Accrued: 0m,
                TotalAnnualEarned: 2m,
                AnnualUsed: 2m,
                CarryUsed: 0m,
                CompUsed: 0m,
                TotalUsed: 2m,
                PendingDays: 0m,
                AvailableBalance: 1m,
                IsExhausted: false,
                Month: 2,
                MonthUsed: 1m,
                MonthAnnualUsed: 1m)
        };

        var bytes = exportService.ExportAttendanceSheet(company, period, employees, departments, dayResults, notes, codes, isDraft: false, yearlyLeave, leaveBalances);
        using var ms = new MemoryStream(bytes);
        using var wb = new ClosedXML.Excel.XLWorkbook(ms);

        var wsPhepNam = wb.Worksheet("Phép năm");
        Assert.Equal("IF((J7-W7)<0, 0, J7-W7)", wsPhepNam.Cell(7, 25).FormulaA1);
        Assert.Equal(2.0, wsPhepNam.Cell(7, 10).GetDouble()); // Tổng phép hưởng (J7) = 2
        Assert.Equal(1.0, wsPhepNam.Cell(7, 23).GetDouble()); // Đã dùng trong T2 (W7) = 1
        Assert.Equal(2.0, wsPhepNam.Cell(7, 24).GetDouble()); // Dùng lũy kế (X7) = 2
        Assert.Equal(1.0, wsPhepNam.Cell(7, 25).GetDouble()); // Tồn phép (Y7) = J7 - W7 = 2 - 1 = 1
    }

    [Fact]
    public async Task ExportExcel_Period11_IncludesApprovedLeaveAndManualOverrides_IncludingPrevMonth26To31()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("ExportExcelLeaveTest_" + Guid.NewGuid())
            .Options;
        using var db = new AppDbContext(options);

        var httpContext = new DefaultHttpContext();
        httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1"),
            new Claim(ClaimTypes.Name, "hr"),
            new Claim(ClaimTypes.Role, "HR")
        }, "TestAuth"));
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        var accessService = new AccessService(db, httpAccessor);
        var auditService = new AuditService(db, httpAccessor);
        var leaveService = new LeaveService(db);
        var exportService = new ExcelExportService();
        var pubService = new TimesheetPublicationService(db, Microsoft.Extensions.Logging.Abstractions.NullLogger<TimesheetPublicationService>.Instance);

        var controller = new ChamCong.Api.Controllers.PeriodsController(
            db, accessService, auditService, null!, null!, exportService, pubService, leaveService);

        db.Companies.Add(new Company { Id = 1, Code = "SB", Name = "Superbrain" });
        db.UserCompanies.Add(new UserCompany { UserId = 1, CompanyId = 1 });
        db.Employees.Add(new Employee
        {
            Id = 101,
            CompanyId = 1,
            EmployeeCode = "SB101",
            FullName = "Nguyễn Văn Test",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.LeaveFunds.Add(new LeaveFund { EmployeeId = 101, Year = 2026, AnnualOpening = 12m, CarryOpening = 0m, CompOpening = 0m });

        foreach (var cd in Codes.Defaults())
        {
            db.AttendanceCodes.Add(new AttendanceCode
            {
                CompanyId = 1,
                Code = cd.Code,
                Name = cd.Name,
                WorkValue = cd.WorkValue,
                HolidayValue = cd.HolidayValue,
                AnnualLeaveValue = cd.AnnualLeaveValue,
                PaidLeaveValue = cd.PaidLeaveValue,
                FundType = (byte)cd.FundType,
                FundDeduct = cd.FundDeduct,
                IsHalfLeave = cd.IsHalfLeave,
                Color = cd.Color,
                SortOrder = cd.SortOrder,
                IsSystem = cd.IsSystem
            });
        }

        // Kỳ công Tháng 11/2026 chạy từ 26/10/2026 đến 25/11/2026
        var period11 = new Period
        {
            Id = 11,
            CompanyId = 1,
            Year = 2026,
            Month = 11,
            FromDate = new DateTime(2026, 10, 26),
            ToDate = new DateTime(2026, 11, 25),
            StandardDays = 26,
            Status = PeriodStatus.Calculated,
            CreatedBy = "hr"
        };
        db.Periods.Add(period11);

        // 1. Đơn phép được duyệt (28/10/2026 - Thứ 4) chưa kịp chạy CalculatePeriodAsync lại (DayResult vẫn là KP)
        db.DayResults.Add(new DayResult
        {
            Id = 1,
            PeriodId = 11,
            EmployeeId = 101,
            Date = new DateTime(2026, 10, 28),
            Code = "KP",
            IsManual = false
        });
        db.LeaveRequests.Add(new LeaveRequest
        {
            Id = 1,
            CompanyId = 1,
            EmployeeId = 101,
            Date = new DateTime(2026, 10, 28),
            Code = "P",
            Source = "APP",
            CreatedBy = "hr"
        });

        // 2. Nhân sự duyệt/chỉnh sửa tại tab "Kiểm tra & Giải trình" hoặc "Bảng chấm công" (03/11 -> P/2, 10/11 -> P)
        db.DayResults.Add(new DayResult
        {
            Id = 2,
            PeriodId = 11,
            EmployeeId = 101,
            Date = new DateTime(2026, 11, 3),
            Code = "?",
            IsManual = false
        });
        db.DayResults.Add(new DayResult
        {
            Id = 3,
            PeriodId = 11,
            EmployeeId = 101,
            Date = new DateTime(2026, 11, 10),
            Code = "1",
            IsManual = false
        });
        await db.SaveChangesAsync();

        await controller.OverrideCell(11, new ChamCong.Api.Controllers.PeriodsController.OverrideCellDto(101, new DateTime(2026, 11, 3), "P/2", "Duyệt phép nửa ngày"), CancellationToken.None);
        await controller.OverrideCell(11, new ChamCong.Api.Controllers.PeriodsController.OverrideCellDto(101, new DateTime(2026, 11, 10), "P", "Duyệt phép cả ngày"), CancellationToken.None);

        // Kiểm tra LeaveLedger đã được đồng bộ đủ 2.5 ngày phép cho kỳ 11
        var periodLedgers = await db.LeaveLedger.Where(l => l.PeriodId == 11 && l.EmployeeId == 101 && l.Amount < 0).ToListAsync();
        Assert.Equal(-2.5m, periodLedgers.Sum(l => l.Amount));

        // Xuất Excel và kiểm tra
        var actionResult = await controller.ExportExcel(11, CancellationToken.None);
        var fileResult = Assert.IsType<Microsoft.AspNetCore.Mvc.FileContentResult>(actionResult);

        using var ms = new MemoryStream(fileResult.FileContents);
        using var wb = new ClosedXML.Excel.XLWorkbook(ms);

        var ws1 = wb.Worksheet("Chấm công");
        var ws3 = wb.Worksheet("Phép năm");

        // Sheet 1: Cột K (Nghỉ phép năm) = 2.5 (1.0 ngày 28/10 + 0.5 ngày 03/11 + 1.0 ngày 10/11)
        Assert.Equal(2.5, ws1.Cell(6, 11).GetDouble());

        // Sheet 3: T10 (col 20) phải rỗng vì 28/10 thuộc kỳ T11; T11 (col 21) = 2.5; W7 (Đã dùng trong T11) = 2.5; Y7 (Tồn phép) = 12 - 2.5 = 9.5
        Assert.True(ws3.Cell(7, 20).IsEmpty());
        Assert.Equal(2.5, ws3.Cell(7, 21).GetDouble());
        Assert.Equal(2.5, ws3.Cell(7, 23).GetDouble());
        Assert.Equal(9.5, ws3.Cell(7, 25).GetDouble());
    }

    [Fact]
    public void HalfDay_NoonCheckout_07h46_13h23_And_AfternoonCheckin_13h15_17h00_SessionLateOnly()
    {
        // 1. Check-in sáng 07:46, check-out trưa 13:23 (không phép) => 0.5 công, 0 đi trễ, 0 về sớm (không bị tính 217p)
        var amNoLeave = Calc(T(7, 46), T(13, 23));
        Assert.Equal("0.5", amNoLeave.Code);
        Assert.Equal(0.5m, amNoLeave.PaidValue);
        Assert.Equal(0, amNoLeave.LateMinutes);
        Assert.Equal(0, amNoLeave.EarlyMinutes);

        // 2. Check-in sáng 07:46, check-out trưa 13:23 (có phép P/2) => 1.0 công (0.5 làm + 0.5 phép), 0 đi trễ, 0 về sớm
        var amWithLeave = Calc(T(7, 46), T(13, 23), leave: "P/2");
        Assert.Equal("P/2", amWithLeave.Code);
        Assert.Equal(1.0m, amWithLeave.PaidValue);
        Assert.Equal(0, amWithLeave.LateMinutes);
        Assert.Equal(0, amWithLeave.EarlyMinutes);

        // 3. Check-in chiều 13:15, check-out 17:00 (không phép) => 0.5 công, chỉ tính trễ ca chiều 15p (không tính 315p từ 08:00)
        var pmNoLeave = Calc(T(13, 15), T(17, 0));
        Assert.Equal("0.5", pmNoLeave.Code);
        Assert.Equal(0.5m, pmNoLeave.PaidValue);
        Assert.Equal(15, pmNoLeave.LateMinutes);
        Assert.Equal(0, pmNoLeave.EarlyMinutes);

        // 4. Check-in chiều 13:15, check-out 17:00 (có phép P/2) => 1.0 công, chỉ tính trễ ca chiều 15p
        var pmWithLeave = Calc(T(13, 15), T(17, 0), leave: "P/2");
        Assert.Equal("P/2", pmWithLeave.Code);
        Assert.Equal(1.0m, pmWithLeave.PaidValue);
        Assert.Equal(15, pmWithLeave.LateMinutes);
        Assert.Equal(0, pmWithLeave.EarlyMinutes);
    }

    [Fact]
    public async Task TimesheetEndpoints_HalfDayNoonCheckout_ClearsStale217EarlyMinutes_AndAppliesApprovedLeave()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("TimesheetHalfDayTest_" + Guid.NewGuid())
            .Options;
        using var db = new AppDbContext(options);

        db.Companies.Add(new Company { Id = 1, Code = "SB", Name = "Superbrain" });
        db.Users.Add(new User { Id = 10, Username = "nv01", PasswordHash = "x", Role = "Employee", EmployeeCode = "SB010", FullName = "NV Test" });
        db.UserCompanies.Add(new UserCompany { UserId = 10, CompanyId = 1 });
        db.Employees.Add(new Employee
        {
            Id = 10,
            CompanyId = 1,
            EmployeeCode = "SB010",
            FullName = "NV Test",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.LeaveFunds.Add(new LeaveFund { EmployeeId = 10, Year = 2026, AnnualOpening = 12m });

        foreach (var cd in Codes.Defaults())
        {
            db.AttendanceCodes.Add(new AttendanceCode
            {
                CompanyId = 1,
                Code = cd.Code,
                Name = cd.Name,
                WorkValue = cd.WorkValue,
                HolidayValue = cd.HolidayValue,
                AnnualLeaveValue = cd.AnnualLeaveValue,
                PaidLeaveValue = cd.PaidLeaveValue,
                FundType = (byte)cd.FundType,
                FundDeduct = cd.FundDeduct,
                IsHalfLeave = cd.IsHalfLeave,
                Color = cd.Color,
                SortOrder = cd.SortOrder,
                IsSystem = cd.IsSystem
            });
        }

        db.Periods.Add(new Period
        {
            Id = 5,
            CompanyId = 1,
            Year = 2026,
            Month = 11,
            FromDate = new DateTime(2026, 11, 1),
            ToDate = new DateTime(2026, 11, 30),
            StandardDays = 25,
            Status = PeriodStatus.Closed,
            CreatedBy = "hr"
        });

        // Ngày 10/11: 07:46 -> 13:23 (không phép), DB cũ bị lưu nhầm EarlyMinutes = 217
        db.DayResults.Add(new DayResult
        {
            Id = 1,
            PeriodId = 5,
            EmployeeId = 10,
            Date = new DateTime(2026, 11, 10),
            Code = "0.5",
            PaidValue = 0.5m,
            InMin = 7 * 60 + 46,
            OutMin = 13 * 60 + 23,
            InTime = "07:46",
            OutTime = "13:23",
            LateMinutes = 0,
            EarlyMinutes = 217
        });

        // Ngày 11/11: 07:46 -> 13:23, có đơn phép P/2 được duyệt, DB cũ vẫn ghi 0.5 và EarlyMinutes = 217
        db.DayResults.Add(new DayResult
        {
            Id = 2,
            PeriodId = 5,
            EmployeeId = 10,
            Date = new DateTime(2026, 11, 11),
            Code = "0.5",
            PaidValue = 0.5m,
            InMin = 7 * 60 + 46,
            OutMin = 13 * 60 + 23,
            InTime = "07:46",
            OutTime = "13:23",
            LateMinutes = 0,
            EarlyMinutes = 217
        });
        db.LeaveRequests.Add(new LeaveRequest
        {
            Id = 1,
            CompanyId = 1,
            EmployeeId = 10,
            Date = new DateTime(2026, 11, 11),
            Code = "P/2",
            Source = "APP",
            CreatedBy = "hr"
        });

        await db.SaveChangesAsync();

        var httpContext = new DefaultHttpContext();
        httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "10"),
            new Claim(ClaimTypes.Name, "nv01"),
            new Claim(ClaimTypes.Role, "Admin")
        }, "TestAuth"));
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        var accessService = new AccessService(db, httpAccessor);
        var auditService = new AuditService(db, httpAccessor);
        var leaveService = new LeaveService(db);
        var pubService = new TimesheetPublicationService(db, Microsoft.Extensions.Logging.Abstractions.NullLogger<TimesheetPublicationService>.Instance);

        var tsController = new ChamCong.Api.Controllers.TimesheetController(pubService, db, auditService, leaveService)
        {
            ControllerContext = new Microsoft.AspNetCore.Mvc.ControllerContext { HttpContext = httpContext }
        };
        var hrTsController = new ChamCong.Api.Controllers.HrTimesheetController(pubService, db, accessService, auditService, leaveService)
        {
            ControllerContext = new Microsoft.AspNetCore.Mvc.ControllerContext { HttpContext = httpContext }
        };

        // Kiểm tra Bảng chấm công cá nhân (GetMyTimesheet)
        var mineResult = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await tsController.GetMyTimesheet(5, CancellationToken.None));
        var mineJson = System.Text.Json.JsonSerializer.Serialize(mineResult.Value);
        using (var doc = System.Text.Json.JsonDocument.Parse(mineJson))
        {
            var summary = doc.RootElement.GetProperty("summary");
            Assert.Equal(1.0m, summary.GetProperty("workDays").GetDecimal());
            Assert.Equal(0.5m, summary.GetProperty("annualLeaveDays").GetDecimal());
            Assert.Equal(1.5m, summary.GetProperty("paidDays").GetDecimal());
            Assert.Equal(0, summary.GetProperty("totalLateMinutes").GetInt32());
            Assert.Equal(0, summary.GetProperty("totalEarlyMinutes").GetInt32());

            var lb = doc.RootElement.GetProperty("leaveBalance");
            Assert.Equal(12.0m, lb.GetProperty("opening").GetDecimal());
            Assert.Equal(0.5m, lb.GetProperty("monthUsed").GetDecimal());
            Assert.Equal(11.5m, lb.GetProperty("available").GetDecimal());
        }

        // Kiểm tra Bảng chấm công nhân viên (GetEmployeeTimesheet)
        var empResult = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await hrTsController.GetEmployeeTimesheet(10, null, 5, 1, CancellationToken.None));
        var empJson = System.Text.Json.JsonSerializer.Serialize(empResult.Value);
        using (var doc = System.Text.Json.JsonDocument.Parse(empJson))
        {
            var summary = doc.RootElement.GetProperty("summary");
            Assert.Equal(1.0m, summary.GetProperty("workDays").GetDecimal());
            Assert.Equal(0.5m, summary.GetProperty("annualLeaveDays").GetDecimal());
            Assert.Equal(1.5m, summary.GetProperty("paidDays").GetDecimal());
            Assert.Equal(0, summary.GetProperty("totalLateMinutes").GetInt32());
            Assert.Equal(0, summary.GetProperty("totalEarlyMinutes").GetInt32());

            var lb = doc.RootElement.GetProperty("leaveBalance");
            Assert.Equal(12.0m, lb.GetProperty("opening").GetDecimal());
            Assert.Equal(0.5m, lb.GetProperty("monthUsed").GetDecimal());
            Assert.Equal(11.5m, lb.GetProperty("available").GetDecimal());
        }
    }

    [Fact]
    public async Task LeaveController_GetFunds_SyncsApprovedLeavesAndAttendanceApprovals_ReturnsCorrectUsedAndAvailable()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("LeaveFundsSyncTest_" + Guid.NewGuid())
            .Options;
        using var db = new AppDbContext(options);

        db.Companies.Add(new Company { Id = 1, Code = "SB", Name = "Superbrain" });
        db.UserCompanies.Add(new UserCompany { UserId = 1, CompanyId = 1 });
        db.Employees.Add(new Employee
        {
            Id = 50,
            CompanyId = 1,
            EmployeeCode = "SB050",
            FullName = "Phạm Văn Quỹ Phép",
            StartDate = new DateTime(2025, 1, 1)
        });
        db.LeaveFunds.Add(new LeaveFund { EmployeeId = 50, Year = 2026, AnnualOpening = 10m, CarryOpening = 0m, CompOpening = 0m });

        foreach (var cd in Codes.Defaults())
        {
            db.AttendanceCodes.Add(new AttendanceCode
            {
                CompanyId = 1,
                Code = cd.Code,
                Name = cd.Name,
                WorkValue = cd.WorkValue,
                HolidayValue = cd.HolidayValue,
                AnnualLeaveValue = cd.AnnualLeaveValue,
                PaidLeaveValue = cd.PaidLeaveValue,
                FundType = (byte)cd.FundType,
                FundDeduct = cd.FundDeduct,
                IsHalfLeave = cd.IsHalfLeave,
                Color = cd.Color,
                SortOrder = cd.SortOrder,
                IsSystem = cd.IsSystem
            });
        }

        // Kỳ T10 đã chốt: có 1 ngày P do nhân sự duyệt tay khi chấm công (chưa từng ghi LeaveLedger) + 1 ngày tích lũy (+1)
        db.Periods.Add(new Period
        {
            Id = 10,
            CompanyId = 1,
            Year = 2026,
            Month = 10,
            FromDate = new DateTime(2026, 9, 26),
            ToDate = new DateTime(2026, 10, 25),
            StandardDays = 26,
            Status = PeriodStatus.Closed,
            CreatedBy = "hr"
        });
        db.DayResults.Add(new DayResult
        {
            Id = 1,
            PeriodId = 10,
            EmployeeId = 50,
            Date = new DateTime(2026, 10, 12),
            Code = "P",
            IsManual = true,
            ManualReason = "Nhân sự duyệt khi chấm công"
        });
        db.LeaveLedger.Add(new LeaveLedgerEntry
        {
            EmployeeId = 50,
            Year = 2026,
            PeriodId = 10,
            Date = new DateTime(2026, 10, 25),
            Fund = "ANNUAL",
            Code = "ACCRUAL",
            Amount = 1.0m,
            Note = "Cộng 1 ngày phép T10"
        });

        // Kỳ T11 chưa chốt: có 1 ngày P/2 duyệt khi chấm công
        db.Periods.Add(new Period
        {
            Id = 11,
            CompanyId = 1,
            Year = 2026,
            Month = 11,
            FromDate = new DateTime(2026, 10, 26),
            ToDate = new DateTime(2026, 11, 25),
            StandardDays = 26,
            Status = PeriodStatus.Calculated,
            CreatedBy = "hr"
        });
        db.DayResults.Add(new DayResult
        {
            Id = 2,
            PeriodId = 11,
            EmployeeId = 50,
            Date = new DateTime(2026, 11, 5),
            Code = "P/2",
            IsManual = true
        });

        // Đơn phép năm được duyệt ngoài kỳ (T12 - 2 ngày: Thứ 3 & Thứ 4) qua LeaveRequests (chưa có LeaveLedger)
        db.LeaveRequests.Add(new LeaveRequest
        {
            Id = 10,
            CompanyId = 1,
            EmployeeId = 50,
            Date = new DateTime(2026, 12, 1),
            Code = "P",
            Source = "MANUAL",
            CreatedBy = "hr"
        });
        db.LeaveRequests.Add(new LeaveRequest
        {
            Id = 11,
            CompanyId = 1,
            EmployeeId = 50,
            Date = new DateTime(2026, 12, 2),
            Code = "P",
            Source = "MANUAL",
            CreatedBy = "hr"
        });

        await db.SaveChangesAsync();

        var httpContext = new DefaultHttpContext();
        httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, "1"),
            new Claim(ClaimTypes.Name, "hr"),
            new Claim(ClaimTypes.Role, "HR")
        }, "TestAuth"));
        var httpAccessor = new HttpContextAccessor { HttpContext = httpContext };
        var accessService = new AccessService(db, httpAccessor);
        var auditService = new AuditService(db, httpAccessor);
        var leaveService = new LeaveService(db);
        var reqService = new EmployeeRequestService(db, leaveService: leaveService);
        var leaveController = new ChamCong.Api.Controllers.LeaveController(db, accessService, auditService, leaveService, reqService);

        // 1. Xem tất cả năm 2026 (month = null):
        // Đầu kỳ 10 + Tích lũy 1 (chỉ từ kỳ đã chốt T10) = 11.
        // Đã sử dụng = 1 (T10) + 0.5 (T11) + 2 (T12) = 3.5.
        // Khả dụng = 11 - 3.5 = 7.5.
        var allResult = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await leaveController.GetFunds(1, 2026, null, CancellationToken.None));
        var allList = Assert.IsAssignableFrom<IEnumerable<ChamCong.Api.Controllers.LeaveController.LeaveFundDto>>(allResult.Value);
        var dtoAll = Assert.Single(allList);
        Assert.Equal(1.0m, dtoAll.Accrued);
        Assert.Equal(3.5m, dtoAll.TotalUsed);
        Assert.Equal(7.5m, dtoAll.AvailableBalance);

        // 2. Xem tại kỳ đã chốt Tháng 10/2026:
        // Đầu kỳ 10 + Tích lũy 1 = 11; Đã dùng T10 = 1; Tồn tại T10 = 10.
        var octResult = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await leaveController.GetFunds(1, 2026, 10, CancellationToken.None));
        var octList = Assert.IsAssignableFrom<IEnumerable<ChamCong.Api.Controllers.LeaveController.LeaveFundDto>>(octResult.Value);
        var dtoOct = Assert.Single(octList);
        Assert.Equal(1.0m, dtoOct.MonthUsed);
        Assert.Equal(1.0m, dtoOct.TotalUsed);
        Assert.Equal(10.0m, dtoOct.AvailableBalance);
    }
}
