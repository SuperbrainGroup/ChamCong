using ChamCong.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Services;

public static class RecurringServiceHelper
{
    public static readonly HashSet<string> AllowedCategories = new(StringComparer.OrdinalIgnoreCase)
    {
        "HOSTING_SERVER", "DOMAIN_SSL", "INTERNET_TELECOM", "SOFTWARE_SAAS", "OFFICE_UTILITY", "RENTAL", "OTHER"
    };

    public static readonly HashSet<string> AllowedEntryTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "EXPENSE", "INCOME"
    };

    public static readonly HashSet<string> AllowedBillingCycles = new(StringComparer.OrdinalIgnoreCase)
    {
        "MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "YEARLY", "ONE_TIME"
    };

    public static readonly HashSet<string> AllowedStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "ACTIVE", "PAUSED", "CANCELLED", "COMPLETED"
    };

    public static DateTime AdvanceNextDueDate(DateTime currentDueDate, string billingCycle, int preferredDueDay)
    {
        var day = Math.Clamp(preferredDueDay > 0 ? preferredDueDay : currentDueDate.Day, 1, 31);
        int monthsToAdd = billingCycle.Trim().ToUpperInvariant() switch
        {
            "MONTHLY" => 1,
            "QUARTERLY" => 3,
            "SEMI_ANNUAL" => 6,
            "YEARLY" => 12,
            _ => 0
        };

        if (monthsToAdd == 0) return currentDueDate.Date;

        var targetBase = new DateTime(currentDueDate.Year, currentDueDate.Month, 1).AddMonths(monthsToAdd);
        var daysInTargetMonth = DateTime.DaysInMonth(targetBase.Year, targetBase.Month);
        return new DateTime(targetBase.Year, targetBase.Month, Math.Min(day, daysInTargetMonth));
    }

    /// <summary>
    /// Tính danh sách ngày đến hạn của 1 dịch vụ rơi vào (year, month).
    /// Bao gồm cả NextDueDate hiện tại (nếu nằm trong tháng) và các kỳ lặp kế tiếp trong tháng mục tiêu.
    /// </summary>
    public static List<DateTime> ProjectDueDatesInMonth(RecurringService svc, int year, int month)
    {
        var result = new List<DateTime>();
        if (svc.Status != "ACTIVE") return result;

        var monthStart = new DateTime(year, month, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var anchor = svc.NextDueDate.Date;

        if (anchor >= monthStart && anchor <= monthEnd)
        {
            result.Add(anchor);
            return result;
        }

        // Nếu đang xem tháng tương lai sau NextDueDate, chiếu kỳ lặp tới tháng đó
        if (anchor < monthStart && !string.Equals(svc.BillingCycle, "ONE_TIME", StringComparison.OrdinalIgnoreCase))
        {
            var cursor = anchor;
            int guard = 0;
            while (cursor < monthStart && guard < 120)
            {
                cursor = AdvanceNextDueDate(cursor, svc.BillingCycle, svc.DueDay);
                guard++;
            }
            if (cursor >= monthStart && cursor <= monthEnd)
            {
                result.Add(cursor);
            }
        }

        return result;
    }

    public static (int DaysUntilDue, string UrgencyState) ComputeUrgency(DateTime dueDate, int reminderDaysBefore, DateTime today)
    {
        var days = (dueDate.Date - today.Date).Days;
        if (days < 0) return (days, "OVERDUE");
        if (days <= Math.Max(reminderDaysBefore, 0)) return (days, "DUE_SOON");
        return (days, "UPCOMING");
    }

    public static IQueryable<RecurringService> ApplyVisibilityScope(
        IQueryable<RecurringService> query,
        bool canViewAll,
        int userId,
        int? currentEmployeeId)
    {
        if (canViewAll) return query;

        return query.Where(s =>
            s.CreatedByUserId == userId ||
            (currentEmployeeId.HasValue && (
                s.CreatedByEmployeeId == currentEmployeeId.Value ||
                s.OwnerEmployeeId == currentEmployeeId.Value ||
                s.Managers.Any(m => m.EmployeeId == currentEmployeeId.Value)
            )));
    }
}
