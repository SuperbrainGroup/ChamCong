using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Infrastructure;

/// <summary>Lỗi nghiệp vụ trả về cho client với mã HTTP tương ứng.</summary>
public class AppException : Exception
{
    public int Status { get; }
    public object? Data2 { get; }
    public AppException(int status, string message, object? data = null) : base(message) { Status = status; Data2 = data; }
    public static AppException NotFound(string msg = "Dữ liệu không tồn tại hoặc bạn không có quyền truy cập.") => new(404, msg);
    public static AppException Forbidden(string msg = "Bạn không có quyền thực hiện thao tác này.") => new(403, msg);
    public static AppException Bad(string msg, object? data = null) => new(400, msg, data);
    public static AppException Conflict(string msg) => new(409, msg);
}

public enum WorkScopeLevel
{
    Global,
    ManagementDepartment,
    PositionManager,
    Self
}

public sealed record WorkAccessScope(
    WorkScopeLevel Level,
    Employee? CurrentEmployee,
    int? LockedCompanyId,
    int? LockedDepartmentId,
    bool IsTopDepartmentManager,
    HashSet<int> ManagedPositionIds,
    HashSet<int> ManagedDepartmentIds)
{
    public bool IsFullCompanyOrGlobal => Level is WorkScopeLevel.Global or WorkScopeLevel.ManagementDepartment;
    public bool CanManageWork => Level != WorkScopeLevel.Self;

    public string LevelCode => Level switch
    {
        WorkScopeLevel.Global => "GLOBAL",
        WorkScopeLevel.ManagementDepartment => "MANAGEMENT_DEPARTMENT",
        WorkScopeLevel.PositionManager => "POSITION_MANAGER",
        _ => "SELF"
    };

    public bool ManagesDepartment(int? departmentId)
    {
        if (Level is WorkScopeLevel.Global or WorkScopeLevel.ManagementDepartment) return true;
        return departmentId.HasValue && ManagedDepartmentIds.Contains(departmentId.Value);
    }

    public bool ManagesEmployeePosition(int? departmentId, int? positionId)
    {
        if (Level is WorkScopeLevel.Global or WorkScopeLevel.ManagementDepartment) return true;
        if (Level != WorkScopeLevel.PositionManager) return false;
        if (positionId.HasValue && ManagedPositionIds.Contains(positionId.Value)) return true;
        // Trưởng bộ phận cấp cao nhất của phòng quản lý cả nhân viên cùng phòng chưa gán PositionId
        if (!positionId.HasValue && IsTopDepartmentManager && LockedDepartmentId.HasValue && departmentId == LockedDepartmentId.Value)
            return true;
        return false;
    }
}

public static class ClaimsExtensions
{
    public static int UserId(this ClaimsPrincipal u) => int.Parse(u.FindFirstValue(ClaimTypes.NameIdentifier) ?? "0");
    public static string Username(this ClaimsPrincipal u) => u.FindFirstValue(ClaimTypes.Name) ?? "";
    public static string GetEmployeeCode(this ClaimsPrincipal u) => u.FindFirstValue("EmployeeCode") ?? "";
    public static bool IsAdmin(this ClaimsPrincipal u) => u.IsInRole(Roles.Admin) || u.IsInRole("ADMIN");
    public static bool IsDirector(this ClaimsPrincipal u) => u.IsInRole(Roles.Director) || u.IsInRole("DIRECTOR");
    public static bool IsDirectorOrAdmin(this ClaimsPrincipal u) => IsAdmin(u) || IsDirector(u);
    public static bool IsHrRoleOnly(this ClaimsPrincipal u) => u.IsInRole(Roles.HR) || u.IsInRole("HR") || u.IsInRole("OPERATOR") || u.IsInRole("Operator");
    public static bool IsAttendanceOperator(this ClaimsPrincipal u) => IsAdmin(u) || IsHrRoleOnly(u);
    public static bool IsHR(this ClaimsPrincipal u) => IsAdmin(u) || IsDirector(u) || IsHrRoleOnly(u);
    public static bool IsOperator(this ClaimsPrincipal u) => IsAttendanceOperator(u);
    public static bool IsStaffOrAbove(this ClaimsPrincipal u) => IsHR(u);
    public static bool IsEmployee(this ClaimsPrincipal u) => u.IsInRole(Roles.Employee) || u.IsInRole("EMPLOYEE");
}

/// <summary>Kiểm soát truy cập theo hội sở (chống BOLA/IDOR): mọi truy vấn theo Id đều đi qua đây.</summary>
public class AccessService
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor _http;
    private HashSet<int>? _allowed;

    public AccessService(AppDbContext db, IHttpContextAccessor http) { _db = db; _http = http; }

    public ClaimsPrincipal User => _http.HttpContext!.User;
    public string Username => User.Username();
    public bool IsAdmin => User.IsAdmin();
    public bool IsDirector => User.IsDirector();
    public bool IsDirectorOrAdmin => User.IsDirectorOrAdmin();

    /// <summary>null = toàn quyền (Admin hoặc Director).</summary>
    public async Task<HashSet<int>?> AllowedCompanyIdsAsync(CancellationToken ct = default)
    {
        if (IsAdmin || IsDirector) return null;
        if (_allowed != null) return _allowed;
        var uid = User.UserId();
        _allowed = (await _db.UserCompanies.AsNoTracking().Where(x => x.UserId == uid).Select(x => x.CompanyId).ToListAsync(ct)).ToHashSet();
        return _allowed;
    }

    public async Task EnsureCompanyAsync(int companyId, CancellationToken ct = default)
    {
        var allowed = await AllowedCompanyIdsAsync(ct);
        if (allowed != null && !allowed.Contains(companyId)) throw AppException.NotFound();
    }

    private int? ResolveHeaderCompanyId()
    {
        var raw = _http.HttpContext?.Request.Headers["X-Company-Id"].FirstOrDefault();
        return int.TryParse(raw, out var id) && id > 0 ? id : null;
    }

    public Task<Employee?> GetCurrentEmployeeAsync(CancellationToken ct = default)
        => GetCurrentEmployeeAsync(null, false, ct);

    public Task<Employee?> GetCurrentEmployeeAsync(int? companyId, bool tracking = false, CancellationToken ct = default)
    {
        if (_http.HttpContext?.User?.Identity?.IsAuthenticated != true)
            return Task.FromResult<Employee?>(null);

        return ResolveEmployeeForUserAsync(
            User.UserId(),
            User.GetEmployeeCode(),
            assignedCompanyIds: null,
            preferredCompanyId: companyId,
            tracking: tracking,
            ct: ct);
    }

    public async Task<Employee?> ResolveEmployeeForUserAsync(
        int userId,
        string? employeeCode = null,
        IReadOnlyCollection<int>? assignedCompanyIds = null,
        int? preferredCompanyId = null,
        bool tracking = false,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(employeeCode))
        {
            employeeCode = await _db.Users.AsNoTracking()
                .Where(user => user.Id == userId)
                .Select(user => user.EmployeeCode)
                .FirstOrDefaultAsync(ct);
        }
        if (string.IsNullOrWhiteSpace(employeeCode)) return null;

        assignedCompanyIds ??= await _db.UserCompanies.AsNoTracking()
            .Where(uc => uc.UserId == userId)
            .OrderBy(uc => uc.CompanyId)
            .Select(uc => uc.CompanyId)
            .ToListAsync(ct);

        var effectivePreferred = preferredCompanyId ?? ResolveHeaderCompanyId();
        bool isPrivileged = _http.HttpContext?.User?.Identity?.IsAuthenticated == true && (IsAdmin || IsDirector);
        bool hasAssignedCompanies = assignedCompanyIds.Count > 0;
        bool canUsePreferredOutsideAssigned = isPrivileged && effectivePreferred.HasValue;

        IQueryable<Employee> query = tracking ? _db.Employees : _db.Employees.AsNoTracking();
        var candidates = await query
            .Where(item => item.EmployeeCode == employeeCode &&
                           (!hasAssignedCompanies ||
                            assignedCompanyIds.Contains(item.CompanyId) ||
                            (canUsePreferredOutsideAssigned && item.CompanyId == effectivePreferred!.Value)))
            .OrderBy(item => item.Id)
            .ToListAsync(ct);

        if (candidates.Count == 0) return null;

        if (effectivePreferred.HasValue)
        {
            bool preferredAllowed = !hasAssignedCompanies || isPrivileged || assignedCompanyIds.Contains(effectivePreferred.Value);
            if (preferredAllowed)
            {
                var exact = candidates.FirstOrDefault(e => e.CompanyId == effectivePreferred.Value && e.EmploymentStatus != "RESIGNED")
                         ?? candidates.FirstOrDefault(e => e.CompanyId == effectivePreferred.Value);
                if (exact != null) return exact;
            }
        }

        if (hasAssignedCompanies)
        {
            foreach (var cid in assignedCompanyIds)
            {
                var match = candidates.FirstOrDefault(e => e.CompanyId == cid && e.EmploymentStatus != "RESIGNED")
                         ?? candidates.FirstOrDefault(e => e.CompanyId == cid);
                if (match != null) return match;
            }
            return null;
        }

        return candidates.FirstOrDefault(e => e.EmploymentStatus != "RESIGNED") ?? candidates[0];
    }

    /// <summary>
    /// Phân giải phạm vi quyền Dự án & Công việc / Tài liệu theo 2 trục:
    /// 1) Global: Admin & Director (mọi Hội sở).
    /// 2) ManagementDepartment: Nhân sự thuộc phòng IsManagementDepartment = true (VD: Ban Giám Đốc) -> toàn bộ phòng ban trong Hội sở.
    /// 3) PositionManager: Chức danh có cấp dưới theo cây JobPositions.ParentPositionId (đệ quy nhiều cấp).
    /// 4) Self: Nhân viên thường (và HR không giữ chức vụ quản lý / không thuộc Phòng Quản Lý).
    /// </summary>
    public async Task<WorkAccessScope> ResolveWorkAccessScopeAsync(CancellationToken ct = default)
    {
        if (IsDirectorOrAdmin)
        {
            return new WorkAccessScope(
                WorkScopeLevel.Global,
                null,
                null,
                null,
                false,
                new HashSet<int>(),
                new HashSet<int>());
        }

        var employee = await GetCurrentEmployeeAsync(ct);
        if (employee == null ||
            employee.EndDate < DateTime.Today ||
            employee.EmploymentStatus == "RESIGNED")
        {
            if (User.IsHrRoleOnly())
            {
                var allowed = await AllowedCompanyIdsAsync(ct);
                return new WorkAccessScope(
                    WorkScopeLevel.Self,
                    null,
                    allowed?.FirstOrDefault(),
                    null,
                    false,
                    new HashSet<int>(),
                    new HashSet<int>());
            }
            throw AppException.Forbidden("Không tìm thấy hồ sơ nhân viên đang hoạt động.");
        }

        return await ResolveWorkAccessScopeForEmployeeAsync(employee, ct);
    }

    public async Task<WorkAccessScope> ResolveWorkAccessScopeForEmployeeAsync(Employee employee, CancellationToken ct = default)
    {
        if (employee.EndDate < DateTime.Today || employee.EmploymentStatus == "RESIGNED")
        {
            return new WorkAccessScope(
                WorkScopeLevel.Self,
                employee,
                employee.CompanyId,
                employee.DepartmentId,
                false,
                new HashSet<int>(),
                new HashSet<int>());
        }

        // Kiểm tra phòng ban đặc biệt: Phòng Ban Quản Lý (VD: Ban Giám Đốc)
        if (employee.DepartmentId.HasValue)
        {
            var isManagementDept = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == employee.DepartmentId.Value && d.CompanyId == employee.CompanyId)
                .Select(d => d.IsManagementDepartment)
                .FirstOrDefaultAsync(ct);

            if (isManagementDept)
            {
                var allDeptIds = (await _db.Departments.AsNoTracking()
                    .Where(d => d.CompanyId == employee.CompanyId)
                    .Select(d => d.Id)
                    .ToListAsync(ct)).ToHashSet();

                return new WorkAccessScope(
                    WorkScopeLevel.ManagementDepartment,
                    employee,
                    employee.CompanyId,
                    null,
                    true,
                    new HashSet<int>(),
                    allDeptIds);
            }
        }

        // Duyệt cây chức danh đệ quy theo ParentPositionId trong cùng Hội sở
        if (employee.PositionId.HasValue)
        {
            var companyPositions = await _db.JobPositions.AsNoTracking()
                .Where(p => p.CompanyId == employee.CompanyId)
                .Select(p => new { p.Id, p.DepartmentId, p.ParentPositionId })
                .ToListAsync(ct);

            var childrenByParent = companyPositions
                .Where(p => p.ParentPositionId.HasValue)
                .GroupBy(p => p.ParentPositionId!.Value)
                .ToDictionary(g => g.Key, g => g.ToList());

            var managedPosIds = new HashSet<int>();
            var managedDeptIds = new HashSet<int>();
            var queue = new Queue<int>();
            queue.Enqueue(employee.PositionId.Value);

            while (queue.Count > 0)
            {
                var currentPosId = queue.Dequeue();
                if (!childrenByParent.TryGetValue(currentPosId, out var kids)) continue;
                foreach (var child in kids)
                {
                    if (managedPosIds.Add(child.Id))
                    {
                        managedDeptIds.Add(child.DepartmentId);
                        queue.Enqueue(child.Id);
                    }
                }
            }

            if (managedPosIds.Count > 0)
            {
                managedPosIds.Add(employee.PositionId.Value);
                if (employee.DepartmentId.HasValue)
                    managedDeptIds.Add(employee.DepartmentId.Value);

                var myPos = companyPositions.FirstOrDefault(p => p.Id == employee.PositionId.Value);
                bool hasParentInSameDept = myPos?.ParentPositionId != null &&
                    companyPositions.Any(p => p.Id == myPos.ParentPositionId.Value && p.DepartmentId == employee.DepartmentId);

                return new WorkAccessScope(
                    WorkScopeLevel.PositionManager,
                    employee,
                    employee.CompanyId,
                    employee.DepartmentId,
                    !hasParentInSameDept,
                    managedPosIds,
                    managedDeptIds);
            }
        }

        return new WorkAccessScope(
            WorkScopeLevel.Self,
            employee,
            employee.CompanyId,
            employee.DepartmentId,
            false,
            new HashSet<int>(),
            new HashSet<int>());
    }

    public async Task<Employee?> GetDepartmentManagerEmployeeAsync(CancellationToken ct = default)
    {
        if (IsDirectorOrAdmin) return null;
        var scope = await ResolveWorkAccessScopeAsync(ct);
        return scope.Level is WorkScopeLevel.PositionManager or WorkScopeLevel.ManagementDepartment
            ? scope.CurrentEmployee
            : null;
    }

    public async Task<Employee?> EnsureWorkManagementAccessAsync(CancellationToken ct = default)
    {
        if (IsDirectorOrAdmin) return null;

        var scope = await ResolveWorkAccessScopeAsync(ct);
        if (scope.Level == WorkScopeLevel.Self || scope.CurrentEmployee == null)
            throw AppException.Forbidden("Chỉ quản trị viên, phòng quản lý hoặc trưởng bộ phận mới được truy cập chức năng này.");
        return scope.CurrentEmployee;
    }

    public async Task<(Employee? Manager, Employee? Employee)> EnsureWorkReadAccessAsync(CancellationToken ct = default)
    {
        var scope = await ResolveWorkAccessScopeAsync(ct);
        return scope.Level switch
        {
            WorkScopeLevel.Global => (null, null),
            WorkScopeLevel.ManagementDepartment => (scope.CurrentEmployee, null),
            WorkScopeLevel.PositionManager => (scope.CurrentEmployee, null),
            _ => (null, scope.CurrentEmployee ?? throw AppException.Forbidden("Không tìm thấy hồ sơ nhân viên đang hoạt động."))
        };
    }

    public async Task EnsureWorkDepartmentAsync(
        int companyId,
        int? departmentId,
        CancellationToken ct = default)
    {
        var scope = await ResolveWorkAccessScopeAsync(ct);
        if (scope.Level == WorkScopeLevel.Global)
        {
            await EnsureCompanyAsync(companyId, ct);
            return;
        }

        if (scope.Level == WorkScopeLevel.ManagementDepartment)
        {
            if (scope.LockedCompanyId != companyId)
                throw AppException.Forbidden("Phòng quản lý chỉ được thao tác trong hội sở của mình.");
            return;
        }

        if (scope.Level == WorkScopeLevel.PositionManager)
        {
            if (scope.LockedCompanyId != companyId || !scope.ManagesDepartment(departmentId))
                throw AppException.Forbidden("Bạn chỉ được quản lý công việc trong bộ phận thuộc phạm vi phụ trách của mình.");
            return;
        }

        throw AppException.Forbidden("Bạn không có quyền quản lý công việc của bộ phận này.");
    }

    /// <summary>Danh sách mã hội sở được phép truy cập (null = toàn quyền Admin hoặc Director).</summary>
    public async Task<HashSet<string>?> AllowedBranchCodesAsync(CancellationToken ct = default)
    {
        if (IsAdmin || IsDirector) return null;
        var allowed = await AllowedCompanyIdsAsync(ct);
        if (allowed == null) return null;
        var codes = await _db.Companies.AsNoTracking()
            .Where(c => allowed.Contains(c.Id))
            .Select(c => c.Code)
            .ToListAsync(ct);
        return codes.ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>Bảo vệ chống BOLA: Kiểm tra xem user có quyền quản trị hội sở này không.</summary>
    public async Task EnsureBranchAsync(string branchCode, CancellationToken ct = default)
    {
        if (IsAdmin || IsDirector) return;
        var allowed = await AllowedBranchCodesAsync(ct);
        if (allowed != null && !allowed.Contains(branchCode))
        {
            throw AppException.Forbidden($"Bạn không có quyền quản lý cấu hình của cơ sở '{branchCode}'.");
        }
    }

    /// <summary>Danh sách mã nhân viên thuộc các cơ sở được phân quyền (null = toàn quyền Admin hoặc Director).</summary>
    public async Task<HashSet<string>?> AllowedEmployeeCodesAsync(CancellationToken ct = default)
    {
        if (IsAdmin || IsDirector) return null;
        var allowedCompanyIds = await AllowedCompanyIdsAsync(ct);
        if (allowedCompanyIds == null) return null;

        var branchCodes = await AllowedBranchCodesAsync(ct) ?? new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var directEmpCodes = await _db.Employees.AsNoTracking()
            .Where(e => allowedCompanyIds.Contains(e.CompanyId))
            .Select(e => e.EmployeeCode)
            .ToListAsync(ct);

        var assignedEmpCodes = await _db.EmployeeBranchAssignments.AsNoTracking()
            .Where(a => branchCodes.Contains(a.BranchCode) && (a.ToDate == null || a.ToDate >= DateTime.Today))
            .Select(a => a.EmployeeCode)
            .ToListAsync(ct);

        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var code in directEmpCodes) set.Add(code);
        foreach (var code in assignedEmpCodes) set.Add(code);
        return set;
    }

    /// <summary>Bảo vệ chống BOLA: Kiểm tra xem nhân viên này có thuộc cơ sở của user không.</summary>
    public async Task EnsureEmployeeCodeAsync(string employeeCode, int? companyId = null, CancellationToken ct = default)
    {
        if (IsAdmin) return;
        var allowedCompanies = await AllowedCompanyIdsAsync(ct);
        if (allowedCompanies != null && companyId.HasValue && !allowedCompanies.Contains(companyId.Value))
        {
            throw AppException.Forbidden($"Bạn không có quyền quản trị nhân sự '{employeeCode}' thuộc cơ sở khác.");
        }
        var allowed = await AllowedEmployeeCodesAsync(ct);
        if (allowed != null && !allowed.Contains(employeeCode))
        {
            throw AppException.Forbidden($"Bạn không có quyền quản trị nhân sự '{employeeCode}' thuộc cơ sở khác.");
        }
    }

    public async Task<Period> GetPeriodAsync(int periodId, bool tracking = false, CancellationToken ct = default)
    {
        var q = tracking ? _db.Periods : _db.Periods.AsNoTracking();
        var p = await q.FirstOrDefaultAsync(x => x.Id == periodId, ct) ?? throw AppException.NotFound();
        await EnsureCompanyAsync(p.CompanyId, ct);
        return p;
    }

    public async Task<Employee> GetEmployeeAsync(int employeeId, CancellationToken ct = default)
    {
        var e = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(x => x.Id == employeeId, ct) ?? throw AppException.NotFound();
        await EnsureCompanyAsync(e.CompanyId, ct);
        return e;
    }

    /// <summary>Đảm bảo tài khoản người dùng (đặc biệt là HR/Admin) có mã nhân viên và hồ sơ Employee để chấm công không bị lỗi hệ thống.</summary>
    public async Task<Employee> EnsureEmployeeProfileAsync(User user, int? companyId = null, CancellationToken ct = default)
    {
        int effectiveCompanyId = companyId 
            ?? user.Companies.FirstOrDefault()?.CompanyId 
            ?? (await _db.UserCompanies.Where(uc => uc.UserId == user.Id).Select(uc => uc.CompanyId).FirstOrDefaultAsync(ct));

        if (effectiveCompanyId == 0)
        {
            var defaultComp = await _db.Companies.FirstOrDefaultAsync(ct);
            effectiveCompanyId = defaultComp?.Id ?? 1;
        }

        bool userUpdated = false;
        if (string.IsNullOrWhiteSpace(user.EmployeeCode))
        {
            user.EmployeeCode = user.Username.Equals("hr", StringComparison.OrdinalIgnoreCase) 
                ? "HR01" 
                : (string.Equals(user.Role, Roles.HR, StringComparison.OrdinalIgnoreCase) ? $"HR{user.Id:D3}" : $"EMP{user.Id:D3}");
            userUpdated = true;
        }

        var dbUser = await _db.Users.FirstOrDefaultAsync(u => u.Id == user.Id, ct);
        if (dbUser != null && string.IsNullOrWhiteSpace(dbUser.EmployeeCode))
        {
            dbUser.EmployeeCode = user.EmployeeCode;
            userUpdated = true;
        }

        if (userUpdated)
        {
            await _db.SaveChangesAsync(ct);
        }

        var emp = await _db.Employees.FirstOrDefaultAsync(e => 
            e.EmployeeCode == user.EmployeeCode && 
            (e.CompanyId == effectiveCompanyId || effectiveCompanyId == 0), ct);

        if (emp == null)
        {
            var defaultGroup = await _db.EmployeeGroups.FirstOrDefaultAsync(g => g.CompanyId == effectiveCompanyId && g.IsDefault, ct)
                               ?? await _db.EmployeeGroups.FirstOrDefaultAsync(g => g.CompanyId == effectiveCompanyId, ct);

            emp = new Employee
            {
                CompanyId = effectiveCompanyId,
                EmployeeCode = user.EmployeeCode,
                FullName = !string.IsNullOrWhiteSpace(user.FullName) ? user.FullName : user.Username,
                GroupId = defaultGroup?.Id ?? 0,
                StartDate = new DateTime(2025, 1, 1),
                AttendanceSource = "APP",
                EmployeeType = "STANDARD"
            };
            _db.Employees.Add(emp);
            await _db.SaveChangesAsync(ct);
        }

        // Đảm bảo có phân công hội sở
        var comp = await _db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == effectiveCompanyId, ct);
        if (comp != null)
        {
            var hasBranchAssign = await _db.EmployeeBranchAssignments.AnyAsync(a => 
                a.EmployeeCode == user.EmployeeCode && a.BranchCode == comp.Code, ct);
            if (!hasBranchAssign)
            {
                _db.EmployeeBranchAssignments.Add(new EmployeeBranchAssignment
                {
                    CompanyId = effectiveCompanyId,
                    EmployeeCode = user.EmployeeCode,
                    BranchCode = comp.Code,
                    IsPrimary = true,
                    FromDate = new DateTime(2025, 1, 1)
                });
                await _db.SaveChangesAsync(ct);
            }
        }

        return emp;
    }

    public void EnsureDirector()
    {
        if (!IsDirector) throw AppException.Forbidden("Yêu cầu quyền Ban Giám Đốc (Director).");
    }

    public void EnsureDirectorOrAdmin()
    {
        if (!IsDirectorOrAdmin) throw AppException.Forbidden("Yêu cầu quyền Ban Giám Đốc (Director) hoặc Quản trị viên.");
    }

    public void EnsureAdmin()
    {
        if (!IsAdmin) throw AppException.Forbidden("Yêu cầu quyền Quản trị viên (Admin).");
    }

    public void EnsureHR()
    {
        if (!User.IsHR()) throw AppException.Forbidden("Yêu cầu quyền Quản trị nhân sự (HR).");
    }

    public void EnsureOperatorOrAdmin()
    {
        if (!User.IsAttendanceOperator())
            throw AppException.Forbidden("Yêu cầu quyền Quản trị viên (Admin) hoặc Nhân sự Chấm công (HR). Ban Giám Đốc không thao tác phân hệ vận hành chấm công / cấu hình tham số.");
    }

    public void EnsureAttendanceOpsAccess() => EnsureOperatorOrAdmin();

    public void EnsureLeaveApprovalAccess()
    {
        if (!User.IsHR())
            throw AppException.Forbidden("Yêu cầu quyền Quản trị, Ban Giám Đốc hoặc Nhân sự (HR) để duyệt nghỉ phép.");
    }

    public void EnsureStaffOrAbove()
    {
        if (!User.IsStaffOrAbove()) throw AppException.Forbidden("Tài khoản nhân viên không có quyền truy cập chức năng này.");
    }
}

/// <summary>Nhật ký thao tác — chỉ thêm, không sửa/xóa.</summary>
public class AuditService
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor _http;
    private static readonly JsonSerializerOptions Json = new() { WriteIndented = false, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public AuditService(AppDbContext db, IHttpContextAccessor http) { _db = db; _http = http; }

    /// <summary>Thêm bản ghi nhật ký vào context (được lưu cùng SaveChanges của thao tác).</summary>
    public void Log(string entity, object? entityId, string action, object? detail = null, int? companyId = null, int? periodId = null)
    {
        var u = _http.HttpContext?.User;
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = u?.Identity?.IsAuthenticated == true ? u.UserId() : null,
            Username = u?.Identity?.IsAuthenticated == true ? u.Username() : "(hệ thống)",
            Entity = entity,
            EntityId = entityId?.ToString(),
            Action = action,
            Detail = detail switch { null => null, string s => s, _ => JsonSerializer.Serialize(detail, Json) },
            CompanyId = companyId,
            PeriodId = periodId,
        });
    }
}

public static class Text
{
    /// <summary>Làm sạch chuỗi nhập: cắt khoảng trắng, bỏ ký tự điều khiển, giới hạn độ dài.</summary>
    public static string? Clean(string? s, int max = 500)
    {
        if (s == null) return null;
        var t = new string(s.Where(c => !char.IsControl(c) || c == '\n').ToArray()).Trim();
        if (t.Length > max) t = t[..max];
        return t.Length == 0 ? null : t;
    }

    public static string Required(string? s, string field, int max = 200) =>
        Clean(s, max) ?? throw AppException.Bad($"{field} không được để trống");
}
