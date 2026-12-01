using System.ComponentModel.DataAnnotations;
using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/assets")]
[Route("api/hrm/assets")]
[Route("api/v1/assets")]
[Route("api/assets")]
[Authorize]
public sealed class AssetsController : ControllerBase
{
    private static readonly HashSet<string> Categories = new(StringComparer.Ordinal)
    {
        "LAPTOP", "PC", "PHONE", "PRINTER", "ACCESS_CARD", "SIM_CARD", "ACCOUNT", "OTHER"
    };

    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public AssetsController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    /// <summary>Thông tin cơ bản để tạo hoặc cập nhật tài sản, không bao gồm giá mua.</summary>
    public sealed record SaveAssetRequest
    {
        [Required]
        public int CompanyId { get; init; }

        [MaxLength(50)]
        public string? AssetCode { get; init; }

        [Required, MaxLength(200)]
        public required string AssetName { get; init; }

        [Required, MaxLength(30)]
        public required string Category { get; init; }

        [MaxLength(200)]
        public string? IdentifierInfo { get; init; }

        [MaxLength(500)]
        public string? Specifications { get; init; }

        public DateTime? WarrantyUntil { get; init; }
        public string? ConditionNote { get; init; }
    }

    /// <summary>Dữ liệu cấp phát hoặc điều chuyển tài sản cho một cá nhân hoặc phòng ban.</summary>
    public sealed record AssignmentRequest
    {
        public int? EmployeeId { get; init; }
        public int? DepartmentId { get; init; }
        [MaxLength(500)]
        public string? ConditionNote { get; init; }
        [MaxLength(500)]
        public string? HandoverFileUrl { get; init; }
    }

    /// <summary>Ghi chú khi thu hồi hoặc thay đổi tình trạng tài sản.</summary>
    public sealed record AssetActionRequest
    {
        [MaxLength(500)]
        public string? ConditionNote { get; init; }
        [MaxLength(500)]
        public string? HandoverFileUrl { get; init; }
    }

    /// <summary>Lọc tài sản theo cơ sở, loại, trạng thái và từ khóa.</summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAll(
        [FromQuery] int? companyId,
        [FromQuery] string? category,
        [FromQuery] string? status,
        [FromQuery] string? keyword,
        [FromQuery] int? employeeId,
        CancellationToken ct)
    {
        _access.EnsureHR();
        var allowedCompanyIds = await _access.AllowedCompanyIdsAsync(ct);
        var baseQuery = _db.Assets.AsNoTracking();

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            baseQuery = baseQuery.Where(asset => asset.CompanyId == companyId.Value);
        }
        else if (allowedCompanyIds != null)
        {
            baseQuery = baseQuery.Where(asset => allowedCompanyIds.Contains(asset.CompanyId));
        }

        if (employeeId.HasValue)
            baseQuery = baseQuery.Where(asset => asset.CurrentEmployeeId == employeeId.Value);

        var statusCounts = await baseQuery
            .GroupBy(asset => asset.Status)
            .Select(group => new { status = group.Key, count = group.Count() })
            .ToListAsync(ct);
        var categoryCounts = await baseQuery
            .GroupBy(asset => asset.Category)
            .Select(group => new { category = group.Key, count = group.Count() })
            .ToListAsync(ct);

        var q = from asset in baseQuery
                join company in _db.Companies.AsNoTracking() on asset.CompanyId equals company.Id
                join employeeItem in _db.Employees.AsNoTracking() on asset.CurrentEmployeeId equals employeeItem.Id into employeeGroup
                from employee in employeeGroup.DefaultIfEmpty()
                join departmentItem in _db.Departments.AsNoTracking() on asset.CurrentDepartmentId equals departmentItem.Id into departmentGroup
                from department in departmentGroup.DefaultIfEmpty()
                select new
                {
                    asset.Id,
                    asset.CompanyId,
                    CompanyName = company.Name,
                    asset.AssetCode,
                    asset.AssetName,
                    asset.Category,
                    asset.IdentifierInfo,
                    asset.Specifications,
                    asset.WarrantyUntil,
                    asset.Status,
                    asset.CurrentEmployeeId,
                    CurrentEmployeeName = employee != null ? employee.FullName : null,
                    asset.CurrentDepartmentId,
                    CurrentDepartmentName = department != null ? department.Name : null,
                    asset.AssignedDate,
                    asset.ConditionNote,
                    asset.CreatedAt
                };

        if (!string.IsNullOrWhiteSpace(category))
            q = q.Where(asset => asset.Category == category.Trim().ToUpperInvariant());
        if (!string.IsNullOrWhiteSpace(status))
            q = q.Where(asset => asset.Status == status.Trim().ToUpperInvariant());
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var search = keyword.Trim();
            q = q.Where(asset =>
                asset.AssetCode.Contains(search) ||
                asset.AssetName.Contains(search) ||
                (asset.IdentifierInfo != null && asset.IdentifierInfo.Contains(search)) ||
                (asset.CurrentEmployeeName != null && asset.CurrentEmployeeName.Contains(search)) ||
                (asset.CurrentDepartmentName != null && asset.CurrentDepartmentName.Contains(search)));
        }

        var items = await q.OrderBy(asset => asset.AssetCode).ToListAsync(ct);
        return Ok(new { items, statistics = new { statusCounts, categoryCounts } });
    }

    /// <summary>Nhập mới một tài sản vào kho.</summary>
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Create([FromBody] SaveAssetRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        await _access.EnsureCompanyAsync(request.CompanyId, ct);
        if (!TryNormalizeCategory(request.Category, out var category))
            return BadRequest(new { message = "Nhóm tài sản không hợp lệ." });

        var assetCode = string.IsNullOrWhiteSpace(request.AssetCode)
            ? await GenerateAssetCodeAsync(category, ct)
            : request.AssetCode.Trim().ToUpperInvariant();
        if (await _db.Assets.AnyAsync(asset => asset.AssetCode == assetCode, ct))
            return Conflict(new { message = $"Mã tài sản '{assetCode}' đã tồn tại." });

        var asset = new Asset
        {
            CompanyId = request.CompanyId,
            AssetCode = assetCode,
            AssetName = Text.Required(request.AssetName, "Tên tài sản", 200).Trim(),
            Category = category,
            IdentifierInfo = Text.Clean(request.IdentifierInfo, 200),
            Specifications = Text.Clean(request.Specifications, 500),
            WarrantyUntil = request.WarrantyUntil?.Date,
            ConditionNote = Text.Clean(request.ConditionNote, 500),
            Status = "AVAILABLE",
            CreatedAt = DateTime.Now
        };
        _db.Assets.Add(asset);
        await _db.SaveChangesAsync(ct);
        _audit.Log("Asset", asset.Id, "Create", new { asset.AssetCode, asset.Category }, companyId: asset.CompanyId);
        return CreatedAtAction(nameof(GetHistory), new { id = asset.Id }, new { asset });
    }

    /// <summary>Cập nhật thông tin tài sản đang quản lý.</summary>
    [HttpPut("{id:int}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(int id, [FromBody] SaveAssetRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await _db.Assets.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        await _access.EnsureCompanyAsync(asset.CompanyId, ct);
        if (request.CompanyId != asset.CompanyId)
            return BadRequest(new { message = "Không thể chuyển tài sản sang cơ sở khác khi cập nhật thông tin." });
        if (!TryNormalizeCategory(request.Category, out var category))
            return BadRequest(new { message = "Nhóm tài sản không hợp lệ." });

        var assetCode = string.IsNullOrWhiteSpace(request.AssetCode)
            ? asset.AssetCode
            : request.AssetCode.Trim().ToUpperInvariant();
        if (await _db.Assets.AnyAsync(item => item.Id != id && item.AssetCode == assetCode, ct))
            return Conflict(new { message = $"Mã tài sản '{assetCode}' đã tồn tại." });

        asset.AssetCode = assetCode;
        asset.AssetName = Text.Required(request.AssetName, "Tên tài sản", 200).Trim();
        asset.Category = category;
        asset.IdentifierInfo = Text.Clean(request.IdentifierInfo, 200);
        asset.Specifications = Text.Clean(request.Specifications, 500);
        asset.WarrantyUntil = request.WarrantyUntil?.Date;
        asset.ConditionNote = Text.Clean(request.ConditionNote, 500);
        await _db.SaveChangesAsync(ct);
        _audit.Log("Asset", asset.Id, "Update", new { asset.AssetCode, asset.Category }, companyId: asset.CompanyId);
        return Ok(new { message = "Đã cập nhật tài sản.", asset });
    }

    /// <summary>Cấp phát tài sản cho nhân viên hoặc phòng ban.</summary>
    [HttpPost("{id:int}/assign")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Assign(int id, [FromBody] AssignmentRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await GetAssetForWriteAsync(id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        if (asset.Status != "AVAILABLE")
            return Conflict(new { message = "Chỉ có thể cấp phát tài sản đang còn trong kho." });

        var target = await ValidateAssignmentTargetAsync(asset.CompanyId, request.EmployeeId, request.DepartmentId, ct);
        if (target.Error != null) return BadRequest(new { message = target.Error });
        asset.Status = "ASSIGNED";
        asset.CurrentEmployeeId = request.EmployeeId;
        asset.CurrentDepartmentId = request.DepartmentId;
        asset.AssignedDate = DateTime.Today;
        asset.ConditionNote = Text.Clean(request.ConditionNote, 500);
        await AddHistoryAsync(asset, "ASSIGN", request.EmployeeId, request.DepartmentId, request.ConditionNote, request.HandoverFileUrl, ct);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã cấp phát tài sản.", asset });
    }

    /// <summary>Thu hồi tài sản về kho và ghi nhận bàn giao.</summary>
    [HttpPost("{id:int}/return")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Return(int id, [FromBody] AssetActionRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await GetAssetForWriteAsync(id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        if (asset.Status != "ASSIGNED")
            return Conflict(new { message = "Tài sản này hiện không được cấp phát." });
        if (asset.Category is "SIM_CARD" or "ACCOUNT" && string.IsNullOrWhiteSpace(request.ConditionNote))
            return BadRequest(new { message = "Vui lòng xác nhận đã thu hồi SIM vật lý hoặc đổi mật khẩu tài khoản trong ghi chú." });

        var previousEmployeeId = asset.CurrentEmployeeId;
        var previousDepartmentId = asset.CurrentDepartmentId;
        asset.Status = "AVAILABLE";
        asset.CurrentEmployeeId = null;
        asset.CurrentDepartmentId = null;
        asset.AssignedDate = null;
        asset.ConditionNote = Text.Clean(request.ConditionNote, 500);
        await AddHistoryAsync(asset, "RETURN", previousEmployeeId, previousDepartmentId, request.ConditionNote, request.HandoverFileUrl, ct);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã thu hồi tài sản về kho.", asset });
    }

    /// <summary>Chuyển trực tiếp tài sản đang cấp phát sang nhân viên hoặc phòng ban khác.</summary>
    [HttpPost("{id:int}/transfer")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Transfer(int id, [FromBody] AssignmentRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await GetAssetForWriteAsync(id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        if (asset.Status != "ASSIGNED")
            return Conflict(new { message = "Chỉ có thể điều chuyển tài sản đang được cấp phát." });

        var target = await ValidateAssignmentTargetAsync(asset.CompanyId, request.EmployeeId, request.DepartmentId, ct);
        if (target.Error != null) return BadRequest(new { message = target.Error });
        asset.CurrentEmployeeId = request.EmployeeId;
        asset.CurrentDepartmentId = request.DepartmentId;
        asset.AssignedDate = DateTime.Today;
        asset.ConditionNote = Text.Clean(request.ConditionNote, 500);
        await AddHistoryAsync(asset, "TRANSFER", request.EmployeeId, request.DepartmentId, request.ConditionNote, request.HandoverFileUrl, ct);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã điều chuyển tài sản.", asset });
    }

    /// <summary>Chuyển tài sản sang bảo trì, đưa tài sản đã sửa về kho hoặc ngưng sử dụng.</summary>
    [HttpPost("{id:int}/status")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateAssetStatusRequest request, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await GetAssetForWriteAsync(id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        var status = request.Status.Trim().ToUpperInvariant();
        if (status is not ("MAINTENANCE" or "INACTIVE" or "AVAILABLE"))
            return BadRequest(new { message = "Tình trạng tài sản không hợp lệ." });
        if (asset.Status == "ASSIGNED")
            return Conflict(new { message = "Thu hồi hoặc điều chuyển tài sản trước khi báo sửa/ngưng sử dụng." });
        if (status == "AVAILABLE" && asset.Status != "MAINTENANCE")
            return Conflict(new { message = "Chỉ tài sản đang bảo trì mới có thể được đưa trở lại kho." });

        asset.Status = status;
        asset.ConditionNote = Text.Clean(request.ConditionNote, 500);
        var actionType = status switch
        {
            "MAINTENANCE" => "MAINTENANCE",
            "AVAILABLE" => "REPAIR_COMPLETED",
            _ => "DEACTIVATE"
        };
        await AddHistoryAsync(asset, actionType, null, null, request.ConditionNote, request.HandoverFileUrl, ct);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã cập nhật tình trạng tài sản.", asset });
    }

    /// <summary>Lấy lịch sử cấp phát, thu hồi, điều chuyển và bảo trì của tài sản.</summary>
    [HttpGet("{id:int}/history")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetHistory(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var asset = await _db.Assets.AsNoTracking().FirstOrDefaultAsync(item => item.Id == id, ct);
        if (asset == null) return NotFound(new { message = "Không tìm thấy tài sản." });
        await _access.EnsureCompanyAsync(asset.CompanyId, ct);

        var history = await _db.AssetHistories.AsNoTracking()
            .Where(item => item.AssetId == id)
            .OrderByDescending(item => item.ActionDate)
            .ToListAsync(ct);
        var employeeIds = history.Where(item => item.EmployeeId.HasValue).Select(item => item.EmployeeId!.Value).Distinct().ToList();
        var departmentIds = history.Where(item => item.DepartmentId.HasValue).Select(item => item.DepartmentId!.Value).Distinct().ToList();
        var userIds = history.Select(item => item.PerformedByUserId).Distinct().ToList();
        var employeeNames = await _db.Employees.AsNoTracking()
            .Where(item => employeeIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.FullName, ct);
        var departmentNames = await _db.Departments.AsNoTracking()
            .Where(item => departmentIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, ct);
        var userNames = await _db.Users.AsNoTracking()
            .Where(item => userIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.FullName, ct);

        return Ok(new
        {
            asset = new { asset.Id, asset.AssetCode, asset.AssetName, asset.Category },
            items = history.Select(item => new
            {
                item.Id,
                item.ActionType,
                item.EmployeeId,
                EmployeeName = item.EmployeeId.HasValue && employeeNames.TryGetValue(item.EmployeeId.Value, out var employeeName) ? employeeName : null,
                item.DepartmentId,
                DepartmentName = item.DepartmentId.HasValue && departmentNames.TryGetValue(item.DepartmentId.Value, out var departmentName) ? departmentName : null,
                item.ActionDate,
                item.ConditionNote,
                item.HandoverFileUrl,
                item.PerformedByUserId,
                PerformedByName = userNames.TryGetValue(item.PerformedByUserId, out var userName) ? userName : null
            })
        });
    }

    private async Task<Asset?> GetAssetForWriteAsync(int id, CancellationToken ct)
    {
        var asset = await _db.Assets.FirstOrDefaultAsync(item => item.Id == id, ct);
        if (asset != null) await _access.EnsureCompanyAsync(asset.CompanyId, ct);
        return asset;
    }

    private async Task<(Employee? Employee, Department? Department, string? Error)> ValidateAssignmentTargetAsync(
        int companyId,
        int? employeeId,
        int? departmentId,
        CancellationToken ct)
    {
        if (employeeId.HasValue == departmentId.HasValue)
            return (null, null, "Chọn đúng một người nhận hoặc phòng ban sử dụng chung.");

        if (employeeId.HasValue)
        {
            var employee = await _db.Employees.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == employeeId.Value && item.CompanyId == companyId, ct);
            return employee == null
                ? (null, null, "Nhân viên không thuộc cơ sở của tài sản.")
                : (employee, null, null);
        }

        var department = await _db.Departments.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == departmentId!.Value && item.CompanyId == companyId, ct);
        return department == null
            ? (null, null, "Phòng ban không thuộc cơ sở của tài sản.")
            : (null, department, null);
    }

    private async Task AddHistoryAsync(
        Asset asset,
        string actionType,
        int? employeeId,
        int? departmentId,
        string? conditionNote,
        string? handoverFileUrl,
        CancellationToken ct)
    {
        _db.AssetHistories.Add(new AssetHistory
        {
            AssetId = asset.Id,
            ActionType = actionType,
            EmployeeId = employeeId,
            DepartmentId = departmentId,
            ActionDate = DateTime.Now,
            ConditionNote = Text.Clean(conditionNote, 500),
            HandoverFileUrl = Text.Clean(handoverFileUrl, 500),
            PerformedByUserId = _access.User.UserId()
        });
        await _db.SaveChangesAsync(ct);
        _audit.Log("Asset", asset.Id, actionType, new { asset.AssetCode, employeeId, departmentId }, companyId: asset.CompanyId);
    }

    private async Task<string> GenerateAssetCodeAsync(string category, CancellationToken ct)
    {
        var prefix = category switch
        {
            "LAPTOP" => "LAP",
            "PC" => "PC",
            "PHONE" => "PHN",
            "SIM_CARD" => "SIM",
            "PRINTER" => "PRN",
            "ACCESS_CARD" => "AC",
            "ACCOUNT" => "ACC",
            _ => "AST"
        };
        var existing = await _db.Assets.AsNoTracking()
            .Where(asset => asset.AssetCode.StartsWith(prefix + "-"))
            .Select(asset => asset.AssetCode)
            .ToListAsync(ct);
        var codes = existing.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var sequence = 1;
        string code;
        do
        {
            code = $"{prefix}-{sequence++:000}";
        } while (codes.Contains(code));
        return code;
    }

    private static bool TryNormalizeCategory(string? value, out string category)
    {
        category = value?.Trim().ToUpperInvariant() ?? "";
        return Categories.Contains(category);
    }

    /// <summary>Trạng thái cho phép chuyển tài sản sang sửa chữa hoặc ngưng dùng.</summary>
    public sealed record UpdateAssetStatusRequest
    {
        [Required]
        public required string Status { get; init; }
        [MaxLength(500)]
        public string? ConditionNote { get; init; }
        [MaxLength(500)]
        public string? HandoverFileUrl { get; init; }
    }
}
