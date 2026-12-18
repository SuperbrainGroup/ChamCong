namespace ChamCong.Api.Services;

public record SenioritySummary(
    int Years,
    int Months,
    int Days,
    int TotalMonths,
    int TotalDays,
    decimal TotalYearsDecimal,
    string DisplayText,
    string FullDisplayText,
    int BonusAnnualLeaveDays,
    string TierCode,
    string TierLabel,
    DateTime ReferenceDate);

/// <summary>
/// Tính thâm niên công tác của nhân viên dựa trên ngày bắt đầu làm việc (StartDate)
/// và ngày kết thúc (EndDate, nếu đã nghỉ) hoặc mốc ngày đối chiếu (mặc định hôm nay).
/// </summary>
public static class SeniorityCalculator
{
    public static SenioritySummary Calculate(DateTime startDate, DateTime? endDate = null, DateTime? asOfDate = null)
    {
        var targetDate = (asOfDate ?? AttendancePunchService.ToVietnamTime(DateTime.UtcNow)).Date;
        var start = startDate.Date;
        var refDate = endDate.HasValue && endDate.Value.Date < targetDate
            ? endDate.Value.Date
            : targetDate;

        if (refDate < start)
        {
            return new SenioritySummary(
                Years: 0,
                Months: 0,
                Days: 0,
                TotalMonths: 0,
                TotalDays: 0,
                TotalYearsDecimal: 0m,
                DisplayText: "Chưa bắt đầu",
                FullDisplayText: "Chưa bắt đầu",
                BonusAnnualLeaveDays: 0,
                TierCode: "NOT_STARTED",
                TierLabel: "Chưa bắt đầu",
                ReferenceDate: refDate);
        }

        int years = refDate.Year - start.Year;
        if (start.AddYears(years) > refDate) years--;

        var afterYears = start.AddYears(years);
        int months = (refDate.Year - afterYears.Year) * 12 + (refDate.Month - afterYears.Month);
        if (afterYears.AddMonths(months) > refDate) months--;

        var afterMonths = afterYears.AddMonths(months);
        int days = (refDate - afterMonths).Days;

        int totalMonths = years * 12 + months;
        int totalDays = (refDate - start).Days;
        decimal totalYearsDecimal = Math.Round(totalDays / 365.25m, 1);

        var fullParts = new List<string>();
        if (years > 0) fullParts.Add($"{years} năm");
        if (months > 0) fullParts.Add($"{months} tháng");
        if (days > 0 || fullParts.Count == 0) fullParts.Add($"{days} ngày");
        string fullDisplay = string.Join(" ", fullParts);

        string shortDisplay;
        if (years > 0)
        {
            shortDisplay = months > 0 ? $"{years} năm {months} tháng" : $"{years} năm";
        }
        else if (months > 0)
        {
            shortDisplay = days > 0 ? $"{months} tháng {days} ngày" : $"{months} tháng";
        }
        else
        {
            shortDisplay = $"{days} ngày";
        }

        int bonusLeaveDays = years / 5; // Luật LĐ: Cứ đủ 5 năm tăng thêm 1 ngày phép năm

        string tierCode;
        string tierLabel;
        if (totalMonths < 3)
        {
            tierCode = "UNDER_3M";
            tierLabel = "Dưới 3 tháng";
        }
        else if (years < 1)
        {
            tierCode = "M3_TO_1Y";
            tierLabel = "3 – 12 tháng";
        }
        else if (years < 3)
        {
            tierCode = "Y1_TO_3Y";
            tierLabel = "1 – 3 năm";
        }
        else if (years < 5)
        {
            tierCode = "Y3_TO_5Y";
            tierLabel = "3 – 5 năm";
        }
        else
        {
            tierCode = "Y5_PLUS";
            tierLabel = "Từ 5 năm trở lên";
        }

        return new SenioritySummary(
            Years: years,
            Months: months,
            Days: days,
            TotalMonths: totalMonths,
            TotalDays: totalDays,
            TotalYearsDecimal: totalYearsDecimal,
            DisplayText: shortDisplay,
            FullDisplayText: fullDisplay,
            BonusAnnualLeaveDays: bonusLeaveDays,
            TierCode: tierCode,
            TierLabel: tierLabel,
            ReferenceDate: refDate);
    }
}
