using ChamCong.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace ChamCong.Api.Services;

public interface INotificationService
{
    Task NotifyManagersAsync(
        int? companyId,
        string? branchCode,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        int? excludeUserId = null,
        bool saveChanges = true,
        CancellationToken ct = default);

    Task NotifyEmployeeAsync(
        int? companyId,
        string? employeeCode,
        string? branchCode,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        bool saveChanges = true,
        CancellationToken ct = default);

    Task NotifyEmployeeByIdAsync(
        int employeeId,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        int? excludeUserId = null,
        bool saveChanges = true,
        CancellationToken ct = default);

    Task NotifyEmployeesAsync(
        int companyId,
        string? branchCode,
        IEnumerable<string> employeeCodes,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        bool saveChanges = true,
        CancellationToken ct = default);
}

public class NotificationService : INotificationService
{
    private static readonly string[] ManagerRoles = { "Admin", "ADMIN", "HR", "Director", "DIRECTOR" };

    private readonly AppDbContext _db;
    private readonly ILogger<NotificationService>? _logger;

    public NotificationService(AppDbContext db, ILogger<NotificationService>? logger = null)
    {
        _db = db;
        _logger = logger;
    }

    public async Task NotifyManagersAsync(
        int? companyId,
        string? branchCode,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        int? excludeUserId = null,
        bool saveChanges = true,
        CancellationToken ct = default)
    {
        try
        {
            var effectiveBranch = await ResolveBranchCodeAsync(companyId, branchCode, ct);

            var query = _db.Users.AsNoTracking()
                .Where(u => u.IsActive && ManagerRoles.Contains(u.Role));

            if (companyId.HasValue)
            {
                query = query.Where(u =>
                    u.Companies.Any(c => c.CompanyId == companyId.Value) ||
                    ((u.Role == "Admin" || u.Role == "ADMIN" || u.Role == "Director" || u.Role == "DIRECTOR") &&
                     !u.Companies.Any()));
            }

            var recipientIds = await query.Select(u => u.Id).Distinct().ToListAsync(ct);
            if (excludeUserId.HasValue)
            {
                recipientIds = recipientIds.Where(id => id != excludeUserId.Value).ToList();
            }

            if (recipientIds.Count == 0) return;

            var now = DateTime.UtcNow;
            var safeTitle = Truncate(title, 120) ?? "Thông báo";
            var safeBody = Truncate(body, 300);
            var safeLinkType = Truncate(linkType, 20);
            var safeBranch = Truncate(effectiveBranch, 50);

            foreach (var uid in recipientIds)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = uid,
                    CompanyId = companyId,
                    BranchCode = safeBranch,
                    Title = safeTitle,
                    Body = safeBody,
                    LinkType = safeLinkType,
                    LinkId = linkId,
                    IsRead = false,
                    CreatedAtUtc = now
                });
            }

            if (saveChanges)
            {
                await _db.SaveChangesAsync(ct);
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Không thể gửi thông báo tới quản trị viên/HR/Giám đốc: {Message}", ex.Message);
        }
    }

    public async Task NotifyEmployeeAsync(
        int? companyId,
        string? employeeCode,
        string? branchCode,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        bool saveChanges = true,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(employeeCode)) return;

        try
        {
            var normalizedCode = employeeCode.Trim().ToLowerInvariant();
            var effectiveBranch = await ResolveBranchCodeAsync(companyId, branchCode, ct);

            var query = _db.Users.AsNoTracking()
                .Where(u => u.IsActive &&
                            ((u.EmployeeCode != null && u.EmployeeCode.ToLower() == normalizedCode) ||
                             u.Username.ToLower() == normalizedCode));

            if (companyId.HasValue)
            {
                query = query.Where(u =>
                    u.Companies.Any(c => c.CompanyId == companyId.Value) ||
                    !u.Companies.Any());
            }

            var recipientIds = await query.Select(u => u.Id).Distinct().ToListAsync(ct);
            if (recipientIds.Count == 0) return;

            var now = DateTime.UtcNow;
            var safeTitle = Truncate(title, 120) ?? "Thông báo";
            var safeBody = Truncate(body, 300);
            var safeLinkType = Truncate(linkType, 20);
            var safeBranch = Truncate(effectiveBranch, 50);

            foreach (var uid in recipientIds)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = uid,
                    CompanyId = companyId,
                    BranchCode = safeBranch,
                    Title = safeTitle,
                    Body = safeBody,
                    LinkType = safeLinkType,
                    LinkId = linkId,
                    IsRead = false,
                    CreatedAtUtc = now
                });
            }

            if (saveChanges)
            {
                await _db.SaveChangesAsync(ct);
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Không thể gửi thông báo tới nhân viên {EmployeeCode}: {Message}", employeeCode, ex.Message);
        }
    }

    public async Task NotifyEmployeeByIdAsync(
        int employeeId,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        int? excludeUserId = null,
        bool saveChanges = true,
        CancellationToken ct = default)
    {
        try
        {
            var emp = await _db.Employees.AsNoTracking()
                .Where(e => e.Id == employeeId)
                .Select(e => new { e.CompanyId, e.EmployeeCode })
                .FirstOrDefaultAsync(ct);
            if (emp == null || string.IsNullOrWhiteSpace(emp.EmployeeCode)) return;

            var normalizedCode = emp.EmployeeCode.Trim().ToLowerInvariant();
            var effectiveBranch = await ResolveBranchCodeAsync(emp.CompanyId, null, ct);

            var recipientIds = await _db.Users.AsNoTracking()
                .Where(u => u.IsActive &&
                            ((u.EmployeeCode != null && u.EmployeeCode.ToLower() == normalizedCode) ||
                             u.Username.ToLower() == normalizedCode) &&
                            (u.Companies.Any(c => c.CompanyId == emp.CompanyId) || !u.Companies.Any()))
                .Select(u => u.Id)
                .Distinct()
                .ToListAsync(ct);

            if (excludeUserId.HasValue)
            {
                recipientIds = recipientIds.Where(id => id != excludeUserId.Value).ToList();
            }
            if (recipientIds.Count == 0) return;

            var now = DateTime.UtcNow;
            var safeTitle = Truncate(title, 120) ?? "Thông báo";
            var safeBody = Truncate(body, 300);
            var safeLinkType = Truncate(linkType, 20);
            var safeBranch = Truncate(effectiveBranch, 50);

            foreach (var uid in recipientIds)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = uid,
                    CompanyId = emp.CompanyId,
                    BranchCode = safeBranch,
                    Title = safeTitle,
                    Body = safeBody,
                    LinkType = safeLinkType,
                    LinkId = linkId,
                    IsRead = false,
                    CreatedAtUtc = now
                });
            }

            if (saveChanges)
            {
                await _db.SaveChangesAsync(ct);
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Không thể gửi thông báo tới nhân viên Id={EmployeeId}: {Message}", employeeId, ex.Message);
        }
    }

    public async Task NotifyEmployeesAsync(
        int companyId,
        string? branchCode,
        IEnumerable<string> employeeCodes,
        string title,
        string? body,
        string linkType,
        int? linkId = null,
        bool saveChanges = true,
        CancellationToken ct = default)
    {
        try
        {
            var codeSet = employeeCodes
                .Where(c => !string.IsNullOrWhiteSpace(c))
                .Select(c => c.Trim())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (codeSet.Count == 0) return;

            var normalizedCodes = codeSet.ToList();
            var effectiveBranch = await ResolveBranchCodeAsync(companyId, branchCode, ct);

            var users = await _db.Users.AsNoTracking()
                .Where(u => u.IsActive &&
                            u.EmployeeCode != null &&
                            normalizedCodes.Contains(u.EmployeeCode) &&
                            (u.Companies.Any(c => c.CompanyId == companyId) || !u.Companies.Any()))
                .Select(u => u.Id)
                .Distinct()
                .ToListAsync(ct);

            if (users.Count == 0) return;

            var now = DateTime.UtcNow;
            var safeTitle = Truncate(title, 120) ?? "Thông báo";
            var safeBody = Truncate(body, 300);
            var safeLinkType = Truncate(linkType, 20);
            var safeBranch = Truncate(effectiveBranch, 50);

            foreach (var uid in users)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = uid,
                    CompanyId = companyId,
                    BranchCode = safeBranch,
                    Title = safeTitle,
                    Body = safeBody,
                    LinkType = safeLinkType,
                    LinkId = linkId,
                    IsRead = false,
                    CreatedAtUtc = now
                });
            }

            if (saveChanges)
            {
                await _db.SaveChangesAsync(ct);
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Không thể gửi thông báo hàng loạt cho hội sở {CompanyId}: {Message}", companyId, ex.Message);
        }
    }

    private async Task<string?> ResolveBranchCodeAsync(int? companyId, string? branchCode, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(branchCode)) return branchCode.Trim();
        if (!companyId.HasValue) return null;

        return await _db.Companies.AsNoTracking()
            .Where(c => c.Id == companyId.Value)
            .Select(c => c.Code)
            .FirstOrDefaultAsync(ct);
    }

    private static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var clean = value.Trim();
        return clean.Length <= maxLength ? clean : clean.Substring(0, maxLength - 3) + "...";
    }
}
