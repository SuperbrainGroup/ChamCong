using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Engine;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Services;

public record LeaveBalanceDetailDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    int Year,
    decimal AnnualOpening,     // Phép năm đầu kỳ
    decimal CarryOpening,      // Phép chuyển từ năm trước
    decimal CompOpening,       // Quỹ nghỉ bù
    decimal Accrued,           // Tích lũy trong năm / đến thời điểm tháng đó (+1 ngày mỗi kỳ làm việc >= 50% ngày công chuẩn)
    decimal TotalAnnualEarned, // Tổng phép năm (Đầu kỳ + Tích lũy)
    decimal AnnualUsed,        // Đã dùng phép năm
    decimal CarryUsed,         // Đã dùng phép chuyển
    decimal CompUsed,          // Đã dùng nghỉ bù
    decimal TotalUsed,         // Tổng số ngày đã sử dụng
    decimal PendingDays,       // Số ngày đang chờ HR duyệt
    decimal AvailableBalance,  // Số ngày phép năm còn lại khả dụng tại thời điểm đó
    bool IsExhausted,          // true nếu đã hết phép năm tại thời điểm đó
    int? Month = null,         // Tháng đang lọc (null nếu cả năm)
    decimal MonthUsed = 0m,    // Số ngày phép (tất cả các quỹ) đã sử dụng riêng trong tháng đó
    decimal MonthAnnualUsed = 0m // Số ngày phép năm đã sử dụng riêng trong tháng đó
);

public record LeaveLedgerItemDto(
    long Id,
    int EmployeeId,
    int? PeriodId,
    short Year,
    DateTime Date,
    string Fund,
    decimal Amount,
    decimal BalanceAfter,
    string? Code,
    string? Note,
    DateTime CreatedAt
);

public record AnnualLeaveResetPreviewItemDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    decimal CurrentBalance,
    decimal AfterResetBalance,
    decimal DeductedDays
);

public record AnnualLeaveResetRecordDto(
    int Id,
    int CompanyId,
    short Year,
    decimal CapDays,
    int AffectedEmployeesCount,
    int UnchangedEmployeesCount,
    decimal TotalDeductedDays,
    string ResetBy,
    DateTime ResetAt,
    string? Note
);

public record AnnualLeaveResetStatusDto(
    short Year,
    decimal CapDays,
    string EligibleDate,
    bool IsAfterMarch,
    bool HasReset,
    bool CanReset,
    AnnualLeaveResetRecordDto? ResetRecord,
    int PreviewAffectedCount,
    int PreviewUnchangedCount,
    decimal PreviewTotalDeductedDays,
    List<AnnualLeaveResetPreviewItemDto> PreviewItems
);

public record AnnualLeaveResetResultDto(
    string Message,
    AnnualLeaveResetRecordDto ResetRecord
);

public interface ILeaveService
{
    Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, CancellationToken ct = default);
    Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, int? month, CancellationToken ct = default);
    Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, int? month, int? excludeRequestId, CancellationToken ct = default);
    Task<List<LeaveBalanceDetailDto>> GetCompanyLeaveFundsAsync(int companyId, int year, CancellationToken ct = default);
    Task<List<LeaveBalanceDetailDto>> GetCompanyLeaveFundsAsync(int companyId, int year, int? month, CancellationToken ct = default);
    Task<List<LeaveLedgerItemDto>> GetEmployeeLedgerAsync(int employeeId, int year, CancellationToken ct = default);
    Task<int> RecalculateAndAccrueLeaveForPeriodAsync(int periodId, CancellationToken ct = default);
    Task RevertLeaveAccrualForPeriodAsync(int periodId, CancellationToken ct = default);
    Task SyncPeriodLeaveDeductionsAsync(int periodId, int? onlyEmployeeId = null, CancellationToken ct = default);
    Task SyncCompanyLeaveLedgerForYearAsync(int companyId, short year, CancellationToken ct = default);
    Task ValidateLeaveRequestAllowedAsync(int employeeId, string leaveCode, decimal daysRequested, DateTime fromDate, int? companyId = null, CancellationToken ct = default);
    Task ValidateLeaveRequestAllowedAsync(int employeeId, string leaveCode, decimal daysRequested, DateTime fromDate, int? companyId, int? excludeRequestId, CancellationToken ct = default);
    Task<decimal> ResolvePriorYearCarryOverAsync(int employeeId, int year, CancellationToken ct = default);
    Task<AnnualLeaveResetStatusDto> GetAnnualLeaveResetStatusAsync(int companyId, short year, DateTime? asOfDate = null, CancellationToken ct = default);
    Task<AnnualLeaveResetResultDto> ExecuteAnnualLeaveResetAsync(int companyId, short year, string performedBy, string? note = null, DateTime? asOfDate = null, CancellationToken ct = default);
}

public class LeaveService : ILeaveService
{
    public const string CodeAnnualReset = "ANNUAL_RESET";
    public const decimal AnnualResetCapDays = 3.0m;

    private readonly AppDbContext _db;

    public LeaveService(AppDbContext db)
    {
        _db = db;
    }

    private static bool ShouldAutoCarryPriorYear(LeaveFund? fund)
        => fund == null || (fund.CarryOpening == 0m && fund.AnnualOpening == 0m && fund.CompOpening == 0m);

    public Task<decimal> ResolvePriorYearCarryOverAsync(int employeeId, int year, CancellationToken ct = default)
        => ResolvePriorYearCarryOverInternalAsync(employeeId, year, 0, ct);

    private async Task<decimal> ResolvePriorYearCarryOverInternalAsync(int employeeId, int year, int depth, CancellationToken ct)
    {
        if (year <= 2020 || depth >= 2) return 0m;

        var prevYear = (short)(year - 1);
        var hasPrevData = await _db.LeaveFunds.AsNoTracking().AnyAsync(f => f.EmployeeId == employeeId && f.Year == prevYear, ct)
            || await _db.LeaveLedger.AsNoTracking().AnyAsync(l => l.EmployeeId == employeeId && l.Year == prevYear, ct);

        if (!hasPrevData) return 0m;

        var prevBalance = await GetEmployeeLeaveBalanceInternalAsync(employeeId, prevYear, null, null, depth + 1, ct);
        return Math.Max(0m, prevBalance.AvailableBalance);
    }

    public Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, CancellationToken ct = default)
        => GetEmployeeLeaveBalanceInternalAsync(employeeId, year, null, null, 0, ct);

    public Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, int? month, CancellationToken ct = default)
        => GetEmployeeLeaveBalanceInternalAsync(employeeId, year, month, null, 0, ct);

    public Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceAsync(int employeeId, int year, int? month, int? excludeRequestId, CancellationToken ct = default)
        => GetEmployeeLeaveBalanceInternalAsync(employeeId, year, month, excludeRequestId, 0, ct);

    private async Task<LeaveBalanceDetailDto> GetEmployeeLeaveBalanceInternalAsync(int employeeId, int year, int? month, int? excludeRequestId, int depth, CancellationToken ct = default)
    {
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct)
            ?? throw AppException.NotFound("Không tìm thấy nhân viên.");

        var fund = await _db.LeaveFunds.AsNoTracking().FirstOrDefaultAsync(f => f.EmployeeId == employeeId && f.Year == year, ct);

        decimal annualOpening = fund?.AnnualOpening ?? 0m;
        decimal carryOpening = fund?.CarryOpening ?? 0m;
        decimal compOpening = fund?.CompOpening ?? 0m;

        // Tự động chuyển phép tồn của năm cũ sang năm mới khi năm mới chưa được khởi tạo/cài đặt quỹ phép riêng
        if (ShouldAutoCarryPriorYear(fund))
        {
            carryOpening = await ResolvePriorYearCarryOverInternalAsync(employeeId, year, depth, ct);
        }

        var ledgerQuery = _db.LeaveLedger
            .AsNoTracking()
            .Where(l => l.EmployeeId == employeeId && l.Year == year);

        List<Period> allYearPeriods = new();
        List<Period> closedPeriods = new();
        HashSet<int> closedPeriodIds = new();
        Dictionary<int, int> periodMonthById = new();
        Period? targetClosedPeriod = null;
        Period? targetPeriod = null;
        DateTime? cutoffDate = null;

        allYearPeriods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == emp.CompanyId && p.Year == year)
            .OrderBy(p => p.Month)
            .ToListAsync(ct);

        periodMonthById = allYearPeriods.ToDictionary(p => p.Id, p => (int)p.Month);
        closedPeriods = allYearPeriods.Where(p => p.Status == PeriodStatus.Closed || p.Status == PeriodStatus.Calculated).ToList();
        closedPeriodIds = closedPeriods.Select(p => p.Id).ToHashSet();

        if (month.HasValue && month.Value >= 1 && month.Value <= 12)
        {
            targetClosedPeriod = closedPeriods.FirstOrDefault(p => p.Month == month.Value);
            targetPeriod = allYearPeriods.FirstOrDefault(p => p.Month == month.Value);
            var fallbackCutoff = new DateTime(year, month.Value, DateTime.DaysInMonth(year, month.Value), 23, 59, 59);
            cutoffDate = targetClosedPeriod != null
                ? targetClosedPeriod.ToDate
                : (targetPeriod != null && targetPeriod.ToDate > fallbackCutoff ? targetPeriod.ToDate : fallbackCutoff);
            ledgerQuery = ledgerQuery.Where(l => l.Date <= cutoffDate.Value);
        }

        var ledger = await ledgerQuery.ToListAsync(ct);

        decimal accrued = 0m;
        decimal annualUsed = 0m;
        decimal carryUsed = 0m;
        decimal compUsed = 0m;
        decimal monthUsed = 0m;
        decimal monthAnnualUsed = 0m;
        decimal monthAccrued = 0m;
        decimal priorUsed = 0m;
        decimal priorAccrued = 0m;

        DateTime? priorCutoff = (month.HasValue && month.Value > 1)
            ? new DateTime(year, month.Value - 1, DateTime.DaysInMonth(year, month.Value - 1), 23, 59, 59)
            : null;

        foreach (var l in ledger)
        {
            // Khi xem theo tháng cụ thể, bỏ qua các giao dịch từ kỳ công chưa chốt.
            // Khi xem tổng hợp cả năm (month == null), chỉ tính tích lũy (+1) từ kỳ đã chốt nhưng vẫn tính đủ các ngày phép đã sử dụng (từ kỳ đã chốt, kỳ đang chấm công và đơn phép đã duyệt).
            if (l.PeriodId.HasValue && !closedPeriodIds.Contains(l.PeriodId.Value))
            {
                if (month.HasValue || l.Amount > 0)
                {
                    continue;
                }
            }

            var (isInSelectedMonth, isPriorToMonth) = ClassifyLedgerMonth(
                l, year, month, periodMonthById, allYearPeriods, targetPeriod, priorCutoff);

            if (l.Amount > 0)
            {
                accrued += l.Amount;
                if (isInSelectedMonth) monthAccrued += l.Amount;
                if (isPriorToMonth) priorAccrued += l.Amount;
            }
            else
            {
                var deduct = Math.Abs(l.Amount);
                if (isInSelectedMonth) monthUsed += deduct;
                if (isPriorToMonth) priorUsed += deduct;

                if (string.Equals(l.Fund, "CARRY", StringComparison.OrdinalIgnoreCase))
                {
                    carryUsed += deduct;
                }
                else if (string.Equals(l.Fund, "COMP", StringComparison.OrdinalIgnoreCase))
                {
                    compUsed += deduct;
                }
                else
                {
                    annualUsed += deduct;
                    if (isInSelectedMonth)
                    {
                        monthAnnualUsed += deduct;
                    }
                }
            }
        }

        // Lấy số ngày đang chờ duyệt (Pending) cho các đơn xin phép năm
        var pendingQuery = _db.EmployeeRequests
            .AsNoTracking()
            .Where(r => r.EmployeeCode == emp.EmployeeCode &&
                        (r.CompanyId == null || r.CompanyId == emp.CompanyId) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "PENDING_HR" &&
                        r.FromDate.Year == year &&
                        r.LeaveCode != null && r.LeaveCode.StartsWith("P"));

        if (excludeRequestId.HasValue)
        {
            pendingQuery = pendingQuery.Where(r => r.RequestId != excludeRequestId.Value);
        }

        if (cutoffDate.HasValue)
        {
            pendingQuery = pendingQuery.Where(r => r.FromDate <= cutoffDate.Value);
        }

        var pendingDays = await pendingQuery.SumAsync(r => (decimal?)r.DaysRequested, ct) ?? 0m;

        decimal effectiveOpening;
        decimal effectiveAccrued;
        decimal totalAnnualEarned;
        decimal availableBalance;

        if (month.HasValue && month.Value >= 1 && month.Value <= 12)
        {
            // "cách tính phép số dư đầu kỳ của tháng này sẽ bằng số phép tồn của tháng trước"
            if (month.Value == 1)
            {
                effectiveOpening = annualOpening + carryOpening;
            }
            else
            {
                decimal priorRemaining = (annualOpening + carryOpening + priorAccrued) - priorUsed;
                effectiveOpening = Math.Max(0m, priorRemaining);
            }

            effectiveAccrued = monthAccrued;
            totalAnnualEarned = effectiveOpening + effectiveAccrued;
            availableBalance = Math.Max(0m, totalAnnualEarned - monthUsed - pendingDays);
        }
        else
        {
            effectiveOpening = annualOpening;
            effectiveAccrued = accrued;
            totalAnnualEarned = annualOpening + carryOpening + accrued;
            decimal totalEarnedAll = totalAnnualEarned + compOpening;
            decimal totalUsed = annualUsed + carryUsed + compUsed;
            availableBalance = Math.Max(0m, totalEarnedAll - totalUsed - pendingDays);
        }

        bool isExhausted = availableBalance <= 0m;

        return new LeaveBalanceDetailDto(
            emp.Id,
            emp.EmployeeCode,
            emp.FullName,
            year,
            effectiveOpening,
            carryOpening,
            compOpening,
            effectiveAccrued,
            totalAnnualEarned,
            annualUsed,
            carryUsed,
            compUsed,
            month.HasValue ? (priorUsed + monthUsed) : (annualUsed + carryUsed + compUsed),
            pendingDays,
            availableBalance,
            isExhausted,
            month,
            monthUsed,
            monthAnnualUsed
        );
    }

    public Task<List<LeaveBalanceDetailDto>> GetCompanyLeaveFundsAsync(int companyId, int year, CancellationToken ct = default)
        => GetCompanyLeaveFundsInternalAsync(companyId, year, null, 0, ct);

    public Task<List<LeaveBalanceDetailDto>> GetCompanyLeaveFundsAsync(int companyId, int year, int? month, CancellationToken ct = default)
        => GetCompanyLeaveFundsInternalAsync(companyId, year, month, 0, ct);

    private async Task<List<LeaveBalanceDetailDto>> GetCompanyLeaveFundsInternalAsync(int companyId, int year, int? month, int depth, CancellationToken ct = default)
    {
        var employees = await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId)
            .OrderBy(e => e.SortOrder)
            .ThenBy(e => e.EmployeeCode)
            .ToListAsync(ct);

        var empIds = employees.Select(e => e.Id).ToList();

        var funds = await _db.LeaveFunds
            .AsNoTracking()
            .Where(f => f.Year == year && empIds.Contains(f.EmployeeId))
            .ToDictionaryAsync(f => f.EmployeeId, ct);

        // Nạp phép tồn năm trước (Year - 1) một lần duy nhất nếu có nhân viên cần tự động kết chuyển sang năm hiện tại
        var autoCarryByEmpId = new Dictionary<int, decimal>();
        if (year > 2020 && depth < 2 && employees.Any(e => ShouldAutoCarryPriorYear(funds.GetValueOrDefault(e.Id))))
        {
            var prevYear = (short)(year - 1);
            var hasPrevYearData = empIds.Count > 0 && (
                await _db.LeaveFunds.AsNoTracking().AnyAsync(f => f.Year == prevYear && empIds.Contains(f.EmployeeId), ct) ||
                await _db.LeaveLedger.AsNoTracking().AnyAsync(l => l.Year == prevYear && empIds.Contains(l.EmployeeId), ct));

            if (hasPrevYearData)
            {
                var prevFunds = await GetCompanyLeaveFundsInternalAsync(companyId, prevYear, null, depth + 1, ct);
                foreach (var pf in prevFunds)
                {
                    autoCarryByEmpId[pf.EmployeeId] = Math.Max(0m, pf.AvailableBalance);
                }
            }
        }

        // 1. Tải danh sách tất cả các kỳ công trong năm của hội sở (để xác định đúng ranh giới 26..25 của từng kỳ)
        var allYearPeriods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == companyId && p.Year == year)
            .OrderBy(p => p.Month)
            .ToListAsync(ct);
        var periodMonthById = allYearPeriods.ToDictionary(p => p.Id, p => (int)p.Month);
        var closedPeriods = allYearPeriods.Where(p => p.Status == PeriodStatus.Closed).ToList();
        var closedPeriodIds = closedPeriods.Select(p => p.Id).ToHashSet();

        var targetPeriod = month.HasValue ? allYearPeriods.FirstOrDefault(p => p.Month == month.Value) : null;
        DateTime? cutoffDate = null;
        if (month.HasValue && month.Value >= 1 && month.Value <= 12)
        {
            var closedTarget = closedPeriods.FirstOrDefault(p => p.Month == month.Value);
            var fallbackCutoff = new DateTime(year, month.Value, DateTime.DaysInMonth(year, month.Value), 23, 59, 59);
            cutoffDate = closedTarget != null
                ? closedTarget.ToDate
                : (targetPeriod != null && targetPeriod.ToDate > fallbackCutoff ? targetPeriod.ToDate : fallbackCutoff);
        }

        var ledgerQuery = _db.LeaveLedger
            .AsNoTracking()
            .Where(l => l.Year == year && empIds.Contains(l.EmployeeId));

        if (cutoffDate.HasValue)
        {
            ledgerQuery = ledgerQuery.Where(l => l.Date <= cutoffDate.Value);
        }

        var ledgerList = await ledgerQuery.ToListAsync(ct);
        var ledgerMap = ledgerList.GroupBy(l => l.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());

        var pendingQuery = _db.EmployeeRequests
            .AsNoTracking()
            .Where(r => (r.CompanyId == companyId || r.CompanyId == null) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "PENDING_HR" &&
                        r.FromDate.Year == year &&
                        r.LeaveCode != null && r.LeaveCode.StartsWith("P"));

        if (cutoffDate.HasValue)
        {
            pendingQuery = pendingQuery.Where(r => r.FromDate <= cutoffDate.Value);
        }

        var pendingList = await pendingQuery
            .GroupBy(r => r.EmployeeCode)
            .Select(g => new { EmployeeCode = g.Key, Pending = g.Sum(x => x.DaysRequested) })
            .ToDictionaryAsync(x => x.EmployeeCode, x => x.Pending, ct);

        DateTime? priorCutoff = (month.HasValue && month.Value > 1)
            ? new DateTime(year, month.Value - 1, DateTime.DaysInMonth(year, month.Value - 1), 23, 59, 59)
            : null;

        var result = new List<LeaveBalanceDetailDto>();

        foreach (var emp in employees)
        {
            funds.TryGetValue(emp.Id, out var fund);
            ledgerMap.TryGetValue(emp.Id, out var empLedger);
            pendingList.TryGetValue(emp.EmployeeCode, out var pending);

            decimal annualOpening = fund?.AnnualOpening ?? 0m;
            decimal carryOpening = fund?.CarryOpening ?? 0m;
            decimal compOpening = fund?.CompOpening ?? 0m;
            if (ShouldAutoCarryPriorYear(fund) && autoCarryByEmpId.TryGetValue(emp.Id, out var autoCarry))
            {
                carryOpening = autoCarry;
            }

            decimal accrued = 0m;
            decimal annualUsed = 0m;
            decimal carryUsed = 0m;
            decimal compUsed = 0m;
            decimal monthUsed = 0m;
            decimal monthAnnualUsed = 0m;
            decimal monthAccrued = 0m;
            decimal priorUsed = 0m;
            decimal priorAccrued = 0m;

            if (empLedger != null)
            {
                foreach (var l in empLedger)
                {
                    // Khi lọc theo tháng cụ thể, bỏ qua giao dịch từ kỳ chưa chốt.
                    // Khi xem tổng hợp cả năm (month == null), chỉ bỏ qua giao dịch CỘNG phép (+1) từ kỳ chưa chốt, còn giao dịch TRỪ phép đã sử dụng vẫn tính đủ.
                    if (l.PeriodId.HasValue && !closedPeriodIds.Contains(l.PeriodId.Value))
                    {
                        if (month.HasValue || l.Amount > 0)
                        {
                            continue;
                        }
                    }

                    var (isInSelectedMonth, isPriorToMonth) = ClassifyLedgerMonth(
                        l, year, month, periodMonthById, allYearPeriods, targetPeriod, priorCutoff);

                    if (l.Amount > 0)
                    {
                        accrued += l.Amount;
                        if (isInSelectedMonth) monthAccrued += l.Amount;
                        if (isPriorToMonth) priorAccrued += l.Amount;
                    }
                    else
                    {
                        var deduct = Math.Abs(l.Amount);
                        if (isInSelectedMonth) monthUsed += deduct;
                        if (isPriorToMonth) priorUsed += deduct;

                        if (string.Equals(l.Fund, "CARRY", StringComparison.OrdinalIgnoreCase))
                        {
                            carryUsed += deduct;
                        }
                        else if (string.Equals(l.Fund, "COMP", StringComparison.OrdinalIgnoreCase))
                        {
                            compUsed += deduct;
                        }
                        else
                        {
                            annualUsed += deduct;
                            if (isInSelectedMonth)
                            {
                                monthAnnualUsed += deduct;
                            }
                        }
                    }
                }
            }

            decimal effectiveOpening;
            decimal effectiveAccrued;
            decimal totalAnnualEarned;
            decimal availableBalance;

            if (month.HasValue && month.Value >= 1 && month.Value <= 12)
            {
                // "cách tính phép số dư đầu kỳ của tháng này sẽ bằng số phép tồn của tháng trước"
                if (month.Value == 1)
                {
                    effectiveOpening = annualOpening + carryOpening;
                }
                else
                {
                    decimal priorRemaining = (annualOpening + carryOpening + priorAccrued) - priorUsed;
                    effectiveOpening = Math.Max(0m, priorRemaining);
                }

                effectiveAccrued = monthAccrued;
                totalAnnualEarned = effectiveOpening + effectiveAccrued;
                availableBalance = Math.Max(0m, totalAnnualEarned - monthUsed - pending);
            }
            else
            {
                effectiveOpening = annualOpening;
                effectiveAccrued = accrued;
                totalAnnualEarned = annualOpening + carryOpening + accrued;
                decimal totalEarnedAll = totalAnnualEarned + compOpening;
                decimal totalUsed = annualUsed + carryUsed + compUsed;
                availableBalance = Math.Max(0m, totalEarnedAll - totalUsed - pending);
            }

            result.Add(new LeaveBalanceDetailDto(
                emp.Id,
                emp.EmployeeCode,
                emp.FullName,
                year,
                effectiveOpening,
                carryOpening,
                compOpening,
                effectiveAccrued,
                totalAnnualEarned,
                annualUsed,
                carryUsed,
                compUsed,
                month.HasValue ? (priorUsed + monthUsed) : (annualUsed + carryUsed + compUsed),
                pending,
                availableBalance,
                availableBalance <= 0m,
                month,
                monthUsed,
                monthAnnualUsed
            ));
        }

        return result;
    }

    public async Task<List<LeaveLedgerItemDto>> GetEmployeeLedgerAsync(int employeeId, int year, CancellationToken ct = default)
    {
        var fund = await _db.LeaveFunds.AsNoTracking().FirstOrDefaultAsync(f => f.EmployeeId == employeeId && f.Year == year, ct);
        decimal carryOpening = fund?.CarryOpening ?? 0m;
        if (ShouldAutoCarryPriorYear(fund))
        {
            carryOpening = await ResolvePriorYearCarryOverInternalAsync(employeeId, year, 0, ct);
        }
        decimal runningBalance = (fund?.AnnualOpening ?? 0m) + carryOpening + (fund?.CompOpening ?? 0m);

        var list = await _db.LeaveLedger
            .AsNoTracking()
            .Where(l => l.EmployeeId == employeeId && l.Year == year)
            .OrderBy(l => l.Date)
            .ThenBy(l => l.Id)
            .ToListAsync(ct);

        var dtos = new List<LeaveLedgerItemDto>();
        foreach (var l in list)
        {
            runningBalance += l.Amount; // l.Amount > 0 là cộng phép (+1), < 0 là trừ phép (-1)
            dtos.Add(new LeaveLedgerItemDto(
                l.Id,
                l.EmployeeId,
                l.PeriodId,
                l.Year,
                l.Date,
                l.Fund,
                l.Amount,
                Math.Max(0m, runningBalance),
                l.Code,
                l.Note,
                l.CreatedAt
            ));
        }

        return dtos;
    }

    public async Task<int> RecalculateAndAccrueLeaveForPeriodAsync(int periodId, CancellationToken ct = default)
    {
        var period = await _db.Periods.FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw AppException.NotFound("Không tìm thấy kỳ công.");

        // 1. Xóa các bản ghi ACCRUAL cũ của kỳ này để chống cộng trùng nếu chốt lại
        var oldAccruals = await _db.LeaveLedger
            .Where(l => l.PeriodId == periodId && (l.Code == "ACCRUAL" || l.Code == "+1" || (l.Note != null && l.Note.Contains("Cộng 1 ngày phép"))))
            .ToListAsync(ct);

        if (oldAccruals.Count > 0)
        {
            _db.LeaveLedger.RemoveRange(oldAccruals);
        }

        // 2. Lấy dữ liệu DayResults của kỳ công
        var dayResults = await _db.DayResults
            .Where(r => r.PeriodId == periodId && !r.OutOfEmployment)
            .ToListAsync(ct);

        if (dayResults.Count == 0)
        {
            await _db.SaveChangesAsync(ct);
            return 0;
        }

        var codes = await _db.AttendanceCodes
            .AsNoTracking()
            .Where(c => c.CompanyId == period.CompanyId)
            .ToDictionaryAsync(c => c.Code, c => c, StringComparer.OrdinalIgnoreCase, ct);

        // 3. Nhóm theo nhân viên và tính tổng ngày công làm việc thực tế
        var empGroups = dayResults.GroupBy(r => r.EmployeeId);
        int accruedCount = 0;

        foreach (var g in empGroups)
        {
            int empId = g.Key;
            decimal workedDays = 0m;

            foreach (var r in g)
            {
                var code = string.IsNullOrEmpty(r.Code) ? r.AutoCode : r.Code;
                if (!string.IsNullOrEmpty(code))
                {
                    if (codes.TryGetValue(code, out var ac))
                    {
                        workedDays += ac.WorkValue;
                    }
                    else if (code == "+" || code == "CT" || code == "1")
                    {
                        workedDays += 1.0m;
                    }
                    else if (code == "1/2")
                    {
                        workedDays += 0.5m;
                    }
                }
            }

            // Quy định: Làm việc từ đủ 50% ngày công chuẩn của kỳ công (ví dụ tháng 24 ngày chuẩn -> từ 12 ngày trở đi) thì được +1 ngày phép năm
            decimal standardDays = period.StandardDays > 0 ? period.StandardDays : 26.0m;
            decimal requiredWorkedDays = standardDays * 0.5m;

            if (workedDays >= requiredWorkedDays)
            {
                // Đảm bảo có bản ghi LeaveFunds trong năm (tự động chuyển phép tồn năm cũ nếu chưa có)
                var hasFund = await _db.LeaveFunds.AnyAsync(f => f.EmployeeId == empId && f.Year == (short)period.Year, ct);
                if (!hasFund)
                {
                    var carryFromPrev = await ResolvePriorYearCarryOverInternalAsync(empId, period.Year, 0, ct);
                    _db.LeaveFunds.Add(new LeaveFund
                    {
                        EmployeeId = empId,
                        Year = (short)period.Year,
                        AnnualOpening = 0m,
                        CarryOpening = carryFromPrev,
                        CompOpening = 0m
                    });
                }

                _db.LeaveLedger.Add(new LeaveLedgerEntry
                {
                    EmployeeId = empId,
                    Year = (short)period.Year,
                    Fund = "ANNUAL",
                    PeriodId = period.Id,
                    Date = period.ToDate,
                    Code = "ACCRUAL",
                    Amount = 1.0m, // +1 ngày phép năm
                    Note = $"Cộng 1 ngày phép năm do làm việc đủ {workedDays:0.##}/{standardDays:0.##} ngày công (≥ 50%) kỳ Tháng {period.Month:00}/{period.Year}",
                    CreatedAt = DateTime.Now
                });

                accruedCount++;
            }
        }

        await _db.SaveChangesAsync(ct);
        return accruedCount;
    }

    public async Task RevertLeaveAccrualForPeriodAsync(int periodId, CancellationToken ct = default)
    {
        var accruals = await _db.LeaveLedger
            .Where(l => l.PeriodId == periodId && (l.Code == "ACCRUAL" || l.Code == "+1" || (l.Note != null && l.Note.Contains("Cộng 1 ngày phép"))))
            .ToListAsync(ct);

        if (accruals.Count > 0)
        {
            _db.LeaveLedger.RemoveRange(accruals);
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task SyncPeriodLeaveDeductionsAsync(int periodId, int? onlyEmployeeId = null, CancellationToken ct = default)
    {
        var period = await _db.Periods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId, ct);
        if (period == null) return;

        var codesList = await _db.AttendanceCodes
            .AsNoTracking()
            .Where(c => c.CompanyId == period.CompanyId)
            .ToListAsync(ct);

        var codesMap = codesList
            .GroupBy(c => c.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g =>
            {
                var c = g.First();
                return new CodeDef
                {
                    Code = c.Code,
                    Name = c.Name,
                    WorkValue = c.WorkValue,
                    HolidayValue = c.HolidayValue,
                    AnnualLeaveValue = c.AnnualLeaveValue,
                    PaidLeaveValue = c.PaidLeaveValue,
                    FundType = (FundType)c.FundType,
                    FundDeduct = c.FundDeduct,
                    IsHalfLeave = c.IsHalfLeave,
                    Color = c.Color,
                    SortOrder = c.SortOrder,
                    IsSystem = c.IsSystem,
                    Condition = c.Condition
                };
            }, StringComparer.OrdinalIgnoreCase);

        var empQuery = _db.Employees.AsNoTracking().Where(e => e.CompanyId == period.CompanyId);
        if (onlyEmployeeId.HasValue)
        {
            empQuery = empQuery.Where(e => e.Id == onlyEmployeeId.Value);
        }
        var employees = await empQuery.ToListAsync(ct);
        if (employees.Count == 0) return;

        var empIds = employees.Select(e => e.Id).ToList();

        var dayResultsQuery = _db.DayResults.AsNoTracking().Where(r => r.PeriodId == periodId);
        if (onlyEmployeeId.HasValue)
        {
            dayResultsQuery = dayResultsQuery.Where(r => r.EmployeeId == onlyEmployeeId.Value);
        }
        var dayResults = await dayResultsQuery.ToListAsync(ct);

        var approvedLeaves = await BuildApprovedLeaveMapAsync(
            _db, period.CompanyId, employees, period.FromDate.Date, period.ToDate.Date, ct);

        var calDays = await _db.CalendarDays
            .AsNoTracking()
            .Where(c => c.CompanyId == period.CompanyId && c.Date >= period.FromDate.Date && c.Date <= period.ToDate.Date)
            .ToListAsync(ct);
        var calMap = calDays
            .GroupBy(c => c.Date.Date)
            .ToDictionary(g => g.Key, g => (DayType)g.First().DayType);

        var mergedResults = MergePeriodDayResultsWithApprovedLeaves(
            period.Id, period.FromDate, period.ToDate, employees, dayResults, approvedLeaves, calMap, codesMap);

        var oldLedgers = await _db.LeaveLedger
            .Where(l =>
                ((l.PeriodId == period.Id && l.Amount < 0) ||
                 (l.PeriodId == null && l.Amount < 0 && l.Code != CodeAnnualReset && l.Date >= period.FromDate.Date && l.Date <= period.ToDate.Date)) &&
                empIds.Contains(l.EmployeeId))
            .ToListAsync(ct);
        if (oldLedgers.Count > 0)
        {
            _db.LeaveLedger.RemoveRange(oldLedgers);
        }

        var currentFunds = await _db.LeaveFunds
            .AsNoTracking()
            .Where(f => f.Year == period.Year && empIds.Contains(f.EmployeeId))
            .ToDictionaryAsync(f => f.EmployeeId, ct);

        var otherLedgers = await _db.LeaveLedger
            .AsNoTracking()
            .Where(l => l.Year == period.Year && empIds.Contains(l.EmployeeId) &&
                        !(l.PeriodId == period.Id && l.Amount < 0) &&
                        !(l.PeriodId == null && l.Amount < 0 && l.Code != CodeAnnualReset && l.Date >= period.FromDate.Date && l.Date <= period.ToDate.Date))
            .ToListAsync(ct);
        var otherLedgerMap = otherLedgers.GroupBy(l => l.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());

        foreach (var emp in employees)
        {
            currentFunds.TryGetValue(emp.Id, out var fund);
            var empDays = mergedResults
                .Where(r => r.EmployeeId == emp.Id && !r.OutOfEmployment && !string.IsNullOrEmpty(r.Code))
                .OrderBy(r => r.Date)
                .Select(r => (r.Date, r.Code!))
                .ToList();

            decimal otherCarryUsed = 0m;
            decimal otherCompUsed = 0m;
            if (otherLedgerMap.TryGetValue(emp.Id, out var oList))
            {
                foreach (var ol in oList)
                {
                    if (ol.Amount < 0)
                    {
                        var d = Math.Abs(ol.Amount);
                        if (string.Equals(ol.Fund, "CARRY", StringComparison.OrdinalIgnoreCase)) otherCarryUsed += d;
                        else if (string.Equals(ol.Fund, "COMP", StringComparison.OrdinalIgnoreCase)) otherCompUsed += d;
                    }
                }
            }

            decimal effectiveCarryOpen = fund?.CarryOpening ?? 0m;
            if (ShouldAutoCarryPriorYear(fund))
            {
                effectiveCarryOpen = await ResolvePriorYearCarryOverInternalAsync(emp.Id, period.Year, 0, ct);
            }
            decimal remCarry = Math.Max(0m, effectiveCarryOpen - otherCarryUsed);
            decimal remComp = Math.Max(0m, (fund?.CompOpening ?? 0m) - otherCompUsed);

            foreach (var (dDate, dCode) in empDays)
            {
                if (!codesMap.TryGetValue(dCode, out var def) || def.FundType == FundType.None || def.FundDeduct <= 0)
                    continue;

                decimal need = def.FundDeduct;
                if (def.FundType == FundType.Comp)
                {
                    var takeComp = Math.Min(need, remComp);
                    if (takeComp > 0)
                    {
                        remComp -= takeComp;
                        need -= takeComp;
                        _db.LeaveLedger.Add(new LeaveLedgerEntry
                        {
                            EmployeeId = emp.Id,
                            Year = period.Year,
                            Fund = LeaveLedgerCalculator.FundComp,
                            PeriodId = period.Id,
                            Date = dDate,
                            Code = def.Code,
                            Amount = -takeComp,
                            Note = $"Khấu trừ phép bù kỳ {period.Month:00}/{period.Year}"
                        });
                    }
                    if (need > 0)
                    {
                        _db.LeaveLedger.Add(new LeaveLedgerEntry
                        {
                            EmployeeId = emp.Id,
                            Year = period.Year,
                            Fund = LeaveLedgerCalculator.FundAnnual,
                            PeriodId = period.Id,
                            Date = dDate,
                            Code = def.Code,
                            Amount = -need,
                            Note = $"Khấu trừ phép kỳ {period.Month:00}/{period.Year}"
                        });
                    }
                }
                else
                {
                    var takeCarry = Math.Min(need, remCarry);
                    if (takeCarry > 0)
                    {
                        remCarry -= takeCarry;
                        need -= takeCarry;
                        _db.LeaveLedger.Add(new LeaveLedgerEntry
                        {
                            EmployeeId = emp.Id,
                            Year = period.Year,
                            Fund = LeaveLedgerCalculator.FundCarry,
                            PeriodId = period.Id,
                            Date = dDate,
                            Code = def.Code,
                            Amount = -takeCarry,
                            Note = $"Khấu trừ phép tồn kỳ {period.Month:00}/{period.Year}"
                        });
                    }
                    if (need > 0)
                    {
                        _db.LeaveLedger.Add(new LeaveLedgerEntry
                        {
                            EmployeeId = emp.Id,
                            Year = period.Year,
                            Fund = LeaveLedgerCalculator.FundAnnual,
                            PeriodId = period.Id,
                            Date = dDate,
                            Code = def.Code,
                            Amount = -need,
                            Note = $"Khấu trừ phép kỳ {period.Month:00}/{period.Year}"
                        });
                    }
                }
            }
        }

        await _db.SaveChangesAsync(ct);
    }

    public async Task SyncCompanyLeaveLedgerForYearAsync(int companyId, short year, CancellationToken ct = default)
    {
        var yearPeriods = await _db.Periods
            .AsNoTracking()
            .Where(p => p.CompanyId == companyId && p.Year == year)
            .OrderBy(p => p.Month)
            .ToListAsync(ct);

        var periodIdsWithResults = await _db.DayResults
            .AsNoTracking()
            .Where(r => yearPeriods.Select(p => p.Id).Contains(r.PeriodId))
            .Select(r => r.PeriodId)
            .Distinct()
            .ToListAsync(ct);
        var hasResultSet = periodIdsWithResults.ToHashSet();

        var syncedPeriods = yearPeriods
            .Where(p => p.Status == PeriodStatus.Closed || p.Status == PeriodStatus.Calculated || hasResultSet.Contains(p.Id))
            .ToList();

        foreach (var p in syncedPeriods)
        {
            await SyncPeriodLeaveDeductionsAsync(p.Id, null, ct);
        }

        // Bổ sung các đơn nghỉ phép đã duyệt nằm ngoài khoảng ngày của các kỳ đã đồng bộ (vd: tháng chưa tạo/chưa tính kỳ công)
        var employees = await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId)
            .ToListAsync(ct);
        if (employees.Count == 0) return;

        var empIds = employees.Select(e => e.Id).ToList();
        var empMap = employees.ToDictionary(e => e.Id);
        var yearStart = new DateTime(year, 1, 1);
        var yearEnd = new DateTime(year, 12, 31);

        var approvedLeaves = await BuildApprovedLeaveMapAsync(_db, companyId, employees, yearStart, yearEnd, ct);
        if (approvedLeaves.Count == 0) return;

        var codesList = await _db.AttendanceCodes
            .AsNoTracking()
            .Where(c => c.CompanyId == companyId)
            .ToListAsync(ct);
        var codesMap = codesList
            .GroupBy(c => c.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => new CodeDef
            {
                Code = g.First().Code,
                FundType = (FundType)g.First().FundType,
                FundDeduct = g.First().FundDeduct,
                IsHalfLeave = g.First().IsHalfLeave
            }, StringComparer.OrdinalIgnoreCase);

        var calDays = await _db.CalendarDays
            .AsNoTracking()
            .Where(c => c.CompanyId == companyId && c.Date >= yearStart && c.Date <= yearEnd)
            .ToListAsync(ct);
        var calMap = calDays.GroupBy(c => c.Date.Date).ToDictionary(g => g.Key, g => (DayType)g.First().DayType);

        var existingUnlinkedLedgers = await _db.LeaveLedger
            .AsNoTracking()
            .Where(l => l.Year == year && empIds.Contains(l.EmployeeId) && l.PeriodId == null && l.Amount < 0 && l.Code != CodeAnnualReset)
            .ToListAsync(ct);
        var ledgersByEmp = existingUnlinkedLedgers.GroupBy(l => l.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());

        var approvedEmpReqs = await _db.EmployeeRequests
            .AsNoTracking()
            .Where(r => (r.CompanyId == companyId || r.CompanyId == null) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "APPROVED" &&
                        r.FromDate <= yearEnd &&
                        r.ToDate >= yearStart)
            .ToListAsync(ct);
        var empReqsByCode = approvedEmpReqs
            .GroupBy(r => r.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        bool addedAny = false;
        foreach (var ((empId, date), rawCode) in approvedLeaves.OrderBy(kv => kv.Key.Date))
        {
            if (date.Year != year) continue;
            if (syncedPeriods.Any(p => date >= p.FromDate.Date && date <= p.ToDate.Date)) continue;
            if (!empMap.TryGetValue(empId, out var emp)) continue;
            if (date < emp.StartDate.Date || (emp.EndDate.HasValue && date > emp.EndDate.Value.Date)) continue;
            if (IsNonLeaveCalendarDay(date, calMap)) continue;
            if (!codesMap.TryGetValue(rawCode, out var def) || def.FundType == FundType.None || def.FundDeduct <= 0) continue;

            ledgersByEmp.TryGetValue(empId, out var empLedgers);
            bool alreadyCovered = empLedgers != null && empLedgers.Any(l => l.Date.Date == date.Date);
            if (!alreadyCovered && empLedgers != null && empReqsByCode.TryGetValue(emp.EmployeeCode, out var reqs))
            {
                var matchingReq = reqs.FirstOrDefault(r => r.FromDate.Date <= date && date <= r.ToDate.Date);
                if (matchingReq != null)
                {
                    alreadyCovered = empLedgers.Any(l => l.Note != null && l.Note.Contains($"#{matchingReq.RequestId}"));
                }
            }

            if (!alreadyCovered)
            {
                var entry = new LeaveLedgerEntry
                {
                    EmployeeId = empId,
                    Year = year,
                    Fund = def.FundType == FundType.Comp ? LeaveLedgerCalculator.FundComp : LeaveLedgerCalculator.FundAnnual,
                    PeriodId = null,
                    Date = date,
                    Code = def.Code,
                    Amount = -Math.Abs(def.FundDeduct),
                    Note = $"Đơn nghỉ phép ngày {date:dd/MM/yyyy} ({def.Code})",
                    CreatedAt = DateTime.Now
                };
                _db.LeaveLedger.Add(entry);
                if (!ledgersByEmp.TryGetValue(empId, out var list))
                {
                    list = new List<LeaveLedgerEntry>();
                    ledgersByEmp[empId] = list;
                }
                list.Add(entry);
                addedAny = true;
            }
        }

        if (addedAny)
        {
            await _db.SaveChangesAsync(ct);
        }
    }

    public static string NormalizeLeaveCode(string? code)
    {
        var c = (code ?? "").Trim();
        if (string.Equals(c, "1/2P", StringComparison.OrdinalIgnoreCase)) return "P/2";
        if (string.Equals(c, "1P", StringComparison.OrdinalIgnoreCase)) return "P";
        return c;
    }

    public static async Task<Dictionary<(int EmployeeId, DateTime Date), string>> BuildApprovedLeaveMapAsync(
        AppDbContext db,
        int companyId,
        List<Employee> employees,
        DateTime fromDate,
        DateTime toDate,
        CancellationToken ct)
    {
        var empIds = employees.Select(e => e.Id).ToList();
        var empByCode = employees
            .GroupBy(e => e.EmployeeCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var result = new Dictionary<(int EmployeeId, DateTime Date), string>();

        // 1. Nguồn LeaveRequests (đơn duyệt từ ESS, HR tạo trực tiếp, hoặc import Excel)
        var leaveReqs = await db.LeaveRequests
            .AsNoTracking()
            .Where(l => l.CompanyId == companyId && empIds.Contains(l.EmployeeId) && l.Date >= fromDate.Date && l.Date <= toDate.Date)
            .ToListAsync(ct);

        foreach (var l in leaveReqs)
        {
            var norm = NormalizeLeaveCode(l.Code);
            if (!string.IsNullOrEmpty(norm))
            {
                result[(l.EmployeeId, l.Date.Date)] = norm;
            }
        }

        // 2. Bổ sung từ EmployeeRequests (LEAVE, APPROVED) phòng trường hợp chưa có bản ghi LeaveRequests
        var toDateExclusive = toDate.Date.AddDays(1);
        var approvedEmpReqs = await db.EmployeeRequests
            .AsNoTracking()
            .Where(r => (r.CompanyId == companyId || r.CompanyId == null) &&
                        r.RequestType == "LEAVE" &&
                        r.Status == "APPROVED" &&
                        r.FromDate < toDateExclusive &&
                        r.ToDate >= fromDate.Date)
            .ToListAsync(ct);

        foreach (var req in approvedEmpReqs)
        {
            if (!empByCode.TryGetValue(req.EmployeeCode, out var emp)) continue;

            var reqCode = NormalizeLeaveCode(req.LeaveCode);
            var effectiveCode = (req.DayPart == "MORNING" || req.DayPart == "AFTERNOON") &&
                                (string.Equals(reqCode, "P", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(reqCode))
                ? "P/2"
                : (string.IsNullOrEmpty(reqCode) ? "P" : reqCode);

            var start = req.FromDate.Date < fromDate.Date ? fromDate.Date : req.FromDate.Date;
            var end = req.ToDate.Date > toDate.Date ? toDate.Date : req.ToDate.Date;
            for (var d = start; d <= end; d = d.AddDays(1))
            {
                result.TryAdd((emp.Id, d), effectiveCode);
            }
        }

        return result;
    }

    public static bool IsNonLeaveCalendarDay(DateTime date, IReadOnlyDictionary<DateTime, DayType> calMap)
    {
        if (calMap.TryGetValue(date.Date, out var dt))
        {
            return dt == DayType.WeeklyOff || dt == DayType.Holiday || dt == DayType.CompanyOff;
        }
        return date.DayOfWeek == DayOfWeek.Sunday;
    }

    public static List<DayResult> MergePeriodDayResultsWithApprovedLeaves(
        int periodId,
        DateTime fromDate,
        DateTime toDate,
        List<Employee> employees,
        List<DayResult> rawDayResults,
        IReadOnlyDictionary<(int EmployeeId, DateTime Date), string> approvedLeaves,
        IReadOnlyDictionary<DateTime, DayType> calMap,
        IReadOnlyDictionary<string, CodeDef> codes)
    {
        var merged = rawDayResults
            .Select(r => new DayResult
            {
                Id = r.Id,
                PeriodId = r.PeriodId,
                EmployeeId = r.EmployeeId,
                Date = r.Date,
                Code = string.IsNullOrEmpty(r.Code) ? r.Code : CanonicalizeCode(r.Code, codes),
                AutoCode = r.AutoCode,
                PaidValue = r.PaidValue,
                WorkedMinutes = r.WorkedMinutes,
                LateMinutes = r.LateMinutes,
                EarlyMinutes = r.EarlyMinutes,
                OtMinutes = r.OtMinutes,
                InMin = r.InMin,
                OutMin = r.OutMin,
                InTime = r.InTime,
                OutTime = r.OutTime,
                Warnings = r.Warnings,
                IsManual = r.IsManual,
                ManualReason = r.ManualReason,
                ManualBy = r.ManualBy,
                ManualAt = r.ManualAt,
                OutOfEmployment = r.OutOfEmployment
            })
            .ToList();

        var empMap = employees.ToDictionary(e => e.Id);
        var resultMap = merged
            .GroupBy(r => (r.EmployeeId, r.Date.Date))
            .ToDictionary(g => g.Key, g => g.First());

        var from = fromDate.Date;
        var to = toDate.Date;

        foreach (var ((empId, date), rawLeaveCode) in approvedLeaves)
        {
            if (date < from || date > to) continue;
            if (!empMap.TryGetValue(empId, out var emp)) continue;
            if (date < emp.StartDate.Date || (emp.EndDate.HasValue && date > emp.EndDate.Value.Date)) continue;
            if (IsNonLeaveCalendarDay(date, calMap)) continue;

            var canonicalLeave = CanonicalizeCode(rawLeaveCode, codes);

            if (resultMap.TryGetValue((empId, date), out var existing))
            {
                // Nếu nhân sự đã chấm công duyệt/sửa tay tại tab "Kiểm tra & Giải trình" hoặc "Bảng chấm công", giữ nguyên lựa chọn đó
                if (existing.IsManual || existing.OutOfEmployment) continue;

                // Giữ mã P/2K nếu tính công tự động đã xác định nghỉ P/2 nhưng không đi làm nửa buổi còn lại
                if (string.Equals(canonicalLeave, Codes.AnnualHalf, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(existing.Code, Codes.AnnualHalfUnpaid, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                if (!string.Equals(existing.Code, canonicalLeave, StringComparison.OrdinalIgnoreCase))
                {
                    existing.Code = canonicalLeave;
                }
            }
            else
            {
                var synthetic = new DayResult
                {
                    PeriodId = periodId,
                    EmployeeId = empId,
                    Date = date,
                    Code = canonicalLeave,
                    OutOfEmployment = false,
                    IsManual = false
                };
                merged.Add(synthetic);
                resultMap[(empId, date)] = synthetic;
            }
        }

        return merged;
    }

    private static string CanonicalizeCode(string rawCode, IReadOnlyDictionary<string, CodeDef> codes)
    {
        var norm = NormalizeLeaveCode(rawCode);
        if (codes.TryGetValue(norm, out var def))
        {
            return def.Code;
        }
        return norm;
    }

    public static async Task<Dictionary<int, EngineParams>> ResolveEmployeeEngineParamsMapAsync(
        AppDbContext db,
        int companyId,
        IEnumerable<Employee> employees,
        DateTime effectiveDate,
        CancellationToken ct)
    {
        var paramValues = await db.ParameterValues
            .AsNoTracking()
            .Where(p => (p.CompanyId == null || p.CompanyId == companyId) && p.EffectiveFrom <= effectiveDate)
            .OrderBy(p => p.EffectiveFrom)
            .ToListAsync(ct);

        var sysParams = paramValues.Where(p => p.CompanyId == null && p.GroupId == null)
            .GroupBy(p => p.Code).ToDictionary(g => g.Key, g => g.Last().Value);
        var comParams = paramValues.Where(p => p.CompanyId == companyId && p.GroupId == null)
            .GroupBy(p => p.Code).ToDictionary(g => g.Key, g => g.Last().Value);
        var grpParams = paramValues.Where(p => p.CompanyId == companyId && p.GroupId != null)
            .GroupBy(p => (p.GroupId!.Value, p.Code)).ToDictionary(g => g.Key, g => g.Last().Value);

        var map = new Dictionary<int, EngineParams>();
        foreach (var emp in employees)
        {
            var resolved = new Dictionary<string, string>(sysParams);
            foreach (var kvp in comParams) resolved[kvp.Key] = kvp.Value;
            foreach (var pDef in ParamCatalog.All)
            {
                if (grpParams.TryGetValue((emp.GroupId, pDef.Code), out var gv))
                {
                    resolved[pDef.Code] = gv;
                }
            }
            map[emp.Id] = EngineParams.FromValues(resolved);
        }
        return map;
    }

    public static CalendarDay ToEngineCalendarDay(DateTime date, IReadOnlyDictionary<DateTime, CalendarDayEntity> calEntities)
    {
        var dt = date.Date;
        if (calEntities.TryGetValue(dt, out var calEnt))
        {
            return new CalendarDay
            {
                Date = dt,
                Type = (DayType)calEnt.DayType,
                HalfSession = calEnt.HalfSession,
                ShiftStart = calEnt.ShiftStart,
                ShiftEnd = calEnt.ShiftEnd,
                CompanyOffCode = calEnt.CompanyOffCode,
                Note = calEnt.Note
            };
        }

        return new CalendarDay
        {
            Date = dt,
            Type = dt.DayOfWeek == DayOfWeek.Sunday ? DayType.WeeklyOff
                 : dt.DayOfWeek == DayOfWeek.Saturday ? DayType.HalfWork
                 : DayType.Work
        };
    }

    public static (int LateMinutes, int EarlyMinutes) ComputeSessionAdjustedLateEarly(
        DayResult r,
        string? rawCode,
        CodeDef? codeDef,
        Employee emp,
        EngineParams engParams,
        CalendarDay cal,
        IReadOnlyDictionary<string, CodeDef> codes,
        bool preserveZeroGraceOnLate)
    {
        if (r.OutOfEmployment) return (0, 0);

        // Ngày nghỉ cả ngày (không làm việc): không tính đi trễ về sớm
        if (codeDef != null && codeDef.WorkValue == 0 &&
            (codeDef.PaidValue > 0 || string.Equals(codeDef.Code, Codes.UnpaidLeave, StringComparison.OrdinalIgnoreCase) ||
             string.Equals(codeDef.Code, Codes.Absent, StringComparison.OrdinalIgnoreCase) || string.Equals(codeDef.Code, Codes.OldVacant, StringComparison.OrdinalIgnoreCase)))
        {
            return (0, 0);
        }

        int? inMin = r.InMin ?? ParseClockMinutes(r.InTime);
        int? outMin = r.OutMin ?? ParseClockMinutes(r.OutTime);
        if (!inMin.HasValue || !outMin.HasValue || outMin.Value <= inMin.Value)
        {
            return (r.LateMinutes, r.EarlyMinutes);
        }

        bool isHalfLeaveCode = codeDef?.IsHalfLeave == true ||
            string.Equals(rawCode, Codes.AnnualHalf, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(rawCode, Codes.AnnualHalfUnpaid, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(rawCode, Codes.CompHalf, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(rawCode, Codes.HalfHoliday, StringComparison.OrdinalIgnoreCase);

        bool isHalfWorkCode = string.Equals(rawCode, Codes.Half, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(rawCode, "1/2", StringComparison.OrdinalIgnoreCase) ||
            (codeDef != null && codeDef.WorkValue == 0.5m && !isHalfLeaveCode);

        if (!isHalfLeaveCode && !isHalfWorkCode)
        {
            return (r.LateMinutes, r.EarlyMinutes);
        }

        var empInfo = new EmployeeInfo
        {
            Id = emp.Id,
            StartDate = emp.StartDate,
            EndDate = emp.EndDate,
            ExemptPunch = emp.ExemptPunch,
            Params = engParams
        };

        string? leaveParam = isHalfLeaveCode
            ? (string.Equals(rawCode, Codes.AnnualHalfUnpaid, StringComparison.OrdinalIgnoreCase) ? Codes.AnnualHalf : (codeDef?.Code ?? rawCode))
            : null;

        // Xác định ân hạn (nếu trước đó DB đã miễn trễ và chỉ trễ trong ngưỡng GraceMinutes thì giữ nguyên 0)
        bool gracePardoned = preserveZeroGraceOnLate && r.LateMinutes == 0;
        var outcome = DayCalculator.Calculate(empInfo, cal, new Punch { In = inMin, Out = outMin }, leaveParam, codes, gracePardoned);

        int late = outcome.LateMinutes;
        if (preserveZeroGraceOnLate && r.LateMinutes == 0 && late > 0 && late <= engParams.GraceMinutes)
        {
            late = 0;
        }
        return (late, outcome.EarlyMinutes);
    }

    private static int? ParseClockMinutes(string? timeStr)
    {
        if (string.IsNullOrWhiteSpace(timeStr)) return null;
        var parts = timeStr.Trim().Split(':');
        if (parts.Length >= 2 && int.TryParse(parts[0], out var hh) && int.TryParse(parts[1], out var mm))
        {
            if (hh >= 0 && hh < 24 && mm >= 0 && mm < 60) return hh * 60 + mm;
        }
        return null;
    }

    private static (bool IsInSelectedMonth, bool IsPriorToMonth) ClassifyLedgerMonth(
        LeaveLedgerEntry l,
        int year,
        int? month,
        IReadOnlyDictionary<int, int> periodMonthById,
        List<Period> allYearPeriods,
        Period? targetPeriod,
        DateTime? priorCutoff)
    {
        if (!month.HasValue) return (false, false);

        if (l.PeriodId.HasValue && periodMonthById.TryGetValue(l.PeriodId.Value, out var pMonth))
        {
            return (pMonth == month.Value, pMonth < month.Value);
        }

        var d = l.Date.Date;
        if (targetPeriod != null)
        {
            if (d >= targetPeriod.FromDate.Date && d <= targetPeriod.ToDate.Date)
            {
                return (true, false);
            }
            if (d < targetPeriod.FromDate.Date)
            {
                return (false, true);
            }
            return (false, false);
        }

        var matchingPeriod = allYearPeriods.FirstOrDefault(p => d >= p.FromDate.Date && d <= p.ToDate.Date);
        if (matchingPeriod != null)
        {
            return (matchingPeriod.Month == month.Value, matchingPeriod.Month < month.Value);
        }

        bool inCalMonth = l.Date.Year == year && l.Date.Month == month.Value;
        bool priorCalMonth = month.Value > 1 && priorCutoff.HasValue && l.Date <= priorCutoff.Value && !inCalMonth;
        return (inCalMonth, priorCalMonth);
    }

    public Task ValidateLeaveRequestAllowedAsync(
        int employeeId,
        string leaveCode,
        decimal daysRequested,
        DateTime fromDate,
        int? companyId = null,
        CancellationToken ct = default)
        => ValidateLeaveRequestAllowedAsync(employeeId, leaveCode, daysRequested, fromDate, companyId, null, ct);

    public async Task ValidateLeaveRequestAllowedAsync(
        int employeeId,
        string leaveCode,
        decimal daysRequested,
        DateTime fromDate,
        int? companyId,
        int? excludeRequestId,
        CancellationToken ct = default)
    {
        // Kiểm tra xem mã có thuộc nhóm trừ quỹ phép năm không
        bool isAnnual = leaveCode.StartsWith("P", StringComparison.OrdinalIgnoreCase);
        if (!isAnnual)
        {
            return; // Các loại nghỉ khác (KL: Nghỉ không lương, Ro: Chế độ, L: Lễ...) không bị chặn theo quỹ phép năm
        }

        var balance = await GetEmployeeLeaveBalanceAsync(employeeId, fromDate.Year, null, excludeRequestId, ct);

        if (balance.AvailableBalance <= 0m)
        {
            throw AppException.Bad(
                $"Nhân viên {balance.FullName} ({balance.EmployeeCode}) đã sử dụng hết ngày phép năm (quỹ phép không đủ, hiện còn 0 ngày). " +
                $"Không thể nghỉ phép năm hưởng lương (mã {leaveCode}). Vui lòng chọn loại nghỉ khác (ví dụ: Nghỉ không lương - KL) hoặc liên hệ HCNS.");
        }

        if (daysRequested > balance.AvailableBalance)
        {
            throw AppException.Bad(
                $"Số dư ngày phép năm không đủ (quỹ phép không đủ): Nhân viên {balance.FullName} chỉ còn {balance.AvailableBalance:0.##} ngày phép khả dụng, " +
                $"nhưng yêu cầu {daysRequested:0.##} ngày. Vui lòng chọn loại nghỉ khác (ví dụ: Nghỉ không lương - KL) hoặc điều chỉnh lại thời gian nghỉ.");
        }
    }

    public async Task<AnnualLeaveResetStatusDto> GetAnnualLeaveResetStatusAsync(
        int companyId,
        short year,
        DateTime? asOfDate = null,
        CancellationToken ct = default)
    {
        var today = (asOfDate ?? DateTime.Today).Date;
        var eligibleDate = new DateTime(year, 4, 1);
        var isAfterMarch = today >= eligibleDate;

        var existingReset = await _db.LeaveAnnualResets
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.CompanyId == companyId && r.Year == year, ct);

        if (existingReset != null)
        {
            return new AnnualLeaveResetStatusDto(
                year,
                existingReset.CapDays,
                eligibleDate.ToString("yyyy-MM-dd"),
                isAfterMarch,
                HasReset: true,
                CanReset: false,
                new AnnualLeaveResetRecordDto(
                    existingReset.Id,
                    existingReset.CompanyId,
                    existingReset.Year,
                    existingReset.CapDays,
                    existingReset.AffectedEmployeesCount,
                    existingReset.UnchangedEmployeesCount,
                    existingReset.TotalDeductedDays,
                    existingReset.ResetBy,
                    existingReset.ResetAt,
                    existingReset.Note),
                existingReset.AffectedEmployeesCount,
                existingReset.UnchangedEmployeesCount,
                existingReset.TotalDeductedDays,
                new List<AnnualLeaveResetPreviewItemDto>()
            );
        }

        var activeEmpIds = (await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId &&
                        e.EmploymentStatus != "RESIGNED" &&
                        (e.EndDate == null || e.EndDate >= today))
            .Select(e => e.Id)
            .ToListAsync(ct))
            .ToHashSet();

        var companyFunds = await GetCompanyLeaveFundsAsync(companyId, year, null, ct);
        var activeFunds = companyFunds.Where(f => activeEmpIds.Contains(f.EmployeeId)).ToList();

        var previewItems = new List<AnnualLeaveResetPreviewItemDto>();
        int unchangedCount = 0;
        decimal totalDeducted = 0m;

        foreach (var f in activeFunds)
        {
            decimal postedBalance = Math.Max(0m, (f.TotalAnnualEarned + f.CompOpening) - f.TotalUsed);
            if (postedBalance > AnnualResetCapDays)
            {
                decimal deduct = Math.Round(postedBalance - AnnualResetCapDays, 2);
                totalDeducted += deduct;
                previewItems.Add(new AnnualLeaveResetPreviewItemDto(
                    f.EmployeeId,
                    f.EmployeeCode,
                    f.FullName,
                    Math.Round(postedBalance, 2),
                    AnnualResetCapDays,
                    deduct));
            }
            else
            {
                unchangedCount++;
            }
        }

        return new AnnualLeaveResetStatusDto(
            year,
            AnnualResetCapDays,
            eligibleDate.ToString("yyyy-MM-dd"),
            isAfterMarch,
            HasReset: false,
            CanReset: isAfterMarch,
            ResetRecord: null,
            previewItems.Count,
            unchangedCount,
            Math.Round(totalDeducted, 2),
            previewItems
        );
    }

    public async Task<AnnualLeaveResetResultDto> ExecuteAnnualLeaveResetAsync(
        int companyId,
        short year,
        string performedBy,
        string? note = null,
        DateTime? asOfDate = null,
        CancellationToken ct = default)
    {
        var today = (asOfDate ?? DateTime.Today).Date;
        var eligibleDate = new DateTime(year, 4, 1);

        if (today < eligibleDate)
        {
            throw AppException.Bad($"Chỉ được thực hiện Reset phép năm {year} sau khi hết tháng 3 (từ ngày 01/04/{year}).");
        }

        var alreadyReset = await _db.LeaveAnnualResets
            .AsNoTracking()
            .AnyAsync(r => r.CompanyId == companyId && r.Year == year, ct);

        if (alreadyReset)
        {
            throw AppException.Conflict($"Quỹ phép năm {year} đã được Reset trước đó. Nút Reset phép năm chỉ được phép thực hiện duy nhất 1 lần cho mỗi năm.");
        }

        await SyncCompanyLeaveLedgerForYearAsync(companyId, year, ct);

        var activeEmployees = await _db.Employees
            .AsNoTracking()
            .Where(e => e.CompanyId == companyId &&
                        e.EmploymentStatus != "RESIGNED" &&
                        (e.EndDate == null || e.EndDate >= today))
            .OrderBy(e => e.SortOrder)
            .ThenBy(e => e.EmployeeCode)
            .ToListAsync(ct);

        var companyFunds = await GetCompanyLeaveFundsAsync(companyId, year, null, ct);
        var fundBalanceMap = companyFunds.ToDictionary(f => f.EmployeeId);

        var activeEmpIds = activeEmployees.Select(e => e.Id).ToList();
        var existingFundsMap = await _db.LeaveFunds
            .Where(f => f.Year == year && activeEmpIds.Contains(f.EmployeeId))
            .ToDictionaryAsync(f => f.EmployeeId, ct);

        var cleanNote = Text.Clean(note, 300);
        int affectedCount = 0;
        int unchangedCount = 0;
        decimal totalDeducted = 0m;

        foreach (var emp in activeEmployees)
        {
            if (!fundBalanceMap.TryGetValue(emp.Id, out var bal)) continue;

            // Đảm bảo LeaveFund của năm được ghi nhận chính thức (kèm CarryOpening đã kết chuyển từ năm trước)
            if (!existingFundsMap.TryGetValue(emp.Id, out var dbFund))
            {
                dbFund = new LeaveFund
                {
                    EmployeeId = emp.Id,
                    Year = year,
                    AnnualOpening = bal.AnnualOpening,
                    CarryOpening = bal.CarryOpening,
                    CompOpening = bal.CompOpening
                };
                _db.LeaveFunds.Add(dbFund);
            }
            else if (ShouldAutoCarryPriorYear(dbFund) && bal.CarryOpening > 0m)
            {
                dbFund.CarryOpening = bal.CarryOpening;
            }

            decimal postedBalance = Math.Round(Math.Max(0m, (bal.TotalAnnualEarned + bal.CompOpening) - bal.TotalUsed), 2);
            if (postedBalance > AnnualResetCapDays)
            {
                decimal deduct = Math.Round(postedBalance - AnnualResetCapDays, 2);
                affectedCount++;
                totalDeducted += deduct;

                var entryNote = $"Reset phép năm {year} sau hết tháng 3: tồn {postedBalance:0.##} ngày → còn {AnnualResetCapDays:0.##} ngày (khấu trừ {deduct:0.##} ngày)"
                    + (string.IsNullOrWhiteSpace(cleanNote) ? "" : $" · {cleanNote}");

                _db.LeaveLedger.Add(new LeaveLedgerEntry
                {
                    EmployeeId = emp.Id,
                    Year = year,
                    Fund = LeaveLedgerCalculator.FundAnnual,
                    PeriodId = null,
                    Date = today,
                    Code = CodeAnnualReset,
                    Amount = -deduct,
                    Note = entryNote,
                    CreatedAt = DateTime.Now
                });
            }
            else
            {
                unchangedCount++;

                var entryNote = $"Reset phép năm {year} sau hết tháng 3: giữ nguyên {postedBalance:0.##} ngày (≤ {AnnualResetCapDays:0.##} ngày)"
                    + (string.IsNullOrWhiteSpace(cleanNote) ? "" : $" · {cleanNote}");

                _db.LeaveLedger.Add(new LeaveLedgerEntry
                {
                    EmployeeId = emp.Id,
                    Year = year,
                    Fund = LeaveLedgerCalculator.FundAnnual,
                    PeriodId = null,
                    Date = today,
                    Code = CodeAnnualReset,
                    Amount = 0m,
                    Note = entryNote,
                    CreatedAt = DateTime.Now
                });
            }
        }

        var resetRecord = new LeaveAnnualReset
        {
            CompanyId = companyId,
            Year = year,
            CapDays = AnnualResetCapDays,
            AffectedEmployeesCount = affectedCount,
            UnchangedEmployeesCount = unchangedCount,
            TotalDeductedDays = Math.Round(totalDeducted, 2),
            ResetBy = string.IsNullOrWhiteSpace(performedBy) ? "HR/Admin" : performedBy.Trim(),
            ResetAt = DateTime.Now,
            Note = cleanNote
        };
        _db.LeaveAnnualResets.Add(resetRecord);
        await _db.SaveChangesAsync(ct);

        var recordDto = new AnnualLeaveResetRecordDto(
            resetRecord.Id,
            resetRecord.CompanyId,
            resetRecord.Year,
            resetRecord.CapDays,
            resetRecord.AffectedEmployeesCount,
            resetRecord.UnchangedEmployeesCount,
            resetRecord.TotalDeductedDays,
            resetRecord.ResetBy,
            resetRecord.ResetAt,
            resetRecord.Note);

        return new AnnualLeaveResetResultDto(
            $"Đã Reset phép năm {year} thành công: {affectedCount} nhân viên (> {AnnualResetCapDays:0.#} ngày) được đưa về {AnnualResetCapDays:0.#} ngày (khấu trừ tổng {totalDeducted:0.##} ngày), {unchangedCount} nhân viên (≤ {AnnualResetCapDays:0.#} ngày) được giữ nguyên.",
            recordDto);
    }
}
