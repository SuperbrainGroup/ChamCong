using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/director")]
[Route("api/director")]
[Authorize]
public sealed class DirectorAssetsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public DirectorAssetsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    /// <summary>Tổng hợp tồn kho, phân bổ và cảnh báo tài sản của nhân sự sắp hoặc đã nghỉ.</summary>
    [HttpGet("asset-summary")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAssetSummary([FromQuery] int? companyId, CancellationToken ct)
    {
        _access.EnsureDirectorOrAdmin();
        var assets = _db.Assets.AsNoTracking();
        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            assets = assets.Where(asset => asset.CompanyId == companyId.Value);
        }
        else
        {
            var allowedCompanyIds = await _access.AllowedCompanyIdsAsync(ct);
            if (allowedCompanyIds != null)
                assets = assets.Where(asset => allowedCompanyIds.Contains(asset.CompanyId));
        }

        var totals = await assets
            .GroupBy(asset => asset.Status)
            .Select(group => new { status = group.Key, count = group.Count() })
            .ToListAsync(ct);
        var byCategory = await assets
            .GroupBy(asset => new { asset.Category, asset.Status })
            .Select(group => new { group.Key.Category, group.Key.Status, count = group.Count() })
            .ToListAsync(ct);
        var companyAllocation = await (
            from asset in assets
            join company in _db.Companies.AsNoTracking() on asset.CompanyId equals company.Id
            where asset.Status == "ASSIGNED"
            group asset by new { asset.CompanyId, company.Name } into assetGroup
            select new { assetGroup.Key.CompanyId, companyName = assetGroup.Key.Name, count = assetGroup.Count() }
        ).ToListAsync(ct);

        var assignedAssets = await (
            from asset in assets
            join employeeItem in _db.Employees.AsNoTracking() on asset.CurrentEmployeeId equals employeeItem.Id into employeeGroup
            from employee in employeeGroup.DefaultIfEmpty()
            where asset.Status == "ASSIGNED"
            select new
            {
                asset.CompanyId,
                asset.CurrentDepartmentId,
                EmployeeDepartmentId = employee != null ? employee.DepartmentId : null,
                asset.CurrentEmployeeId,
                EmployeeName = employee != null ? employee.FullName : null,
                EmployeeCode = employee != null ? employee.EmployeeCode : null,
                asset.AssetCode,
                asset.AssetName,
                asset.Category
            }
        ).ToListAsync(ct);

        var allocationDepartmentIds = assignedAssets
            .Select(asset => asset.CurrentDepartmentId ?? asset.EmployeeDepartmentId)
            .Where(id => id.HasValue)
            .Select(id => id!.Value)
            .Distinct()
            .ToList();
        var departmentNames = await _db.Departments.AsNoTracking()
            .Where(department => allocationDepartmentIds.Contains(department.Id))
            .ToDictionaryAsync(department => department.Id, department => department.Name, ct);
        var byDepartment = assignedAssets
            .GroupBy(asset => new
            {
                asset.CompanyId,
                DepartmentId = asset.CurrentDepartmentId ?? asset.EmployeeDepartmentId
            })
            .Select(group => new
            {
                group.Key.CompanyId,
                group.Key.DepartmentId,
                departmentName = group.Key.DepartmentId.HasValue && departmentNames.TryGetValue(group.Key.DepartmentId.Value, out var name) ? name : "Chưa phân bộ phận",
                count = group.Count()
            })
            .OrderBy(item => item.CompanyId)
            .ThenBy(item => item.departmentName)
            .ToList();

        var leavingCutoff = DateTime.Today.AddDays(30);
        var atRisk = await (
            from asset in assets
            join employee in _db.Employees.AsNoTracking() on asset.CurrentEmployeeId equals employee.Id
            where asset.Status == "ASSIGNED" &&
                (employee.EmploymentStatus == "RESIGNED" ||
                 (employee.EndDate.HasValue && employee.EndDate.Value <= leavingCutoff))
            select new
            {
                asset.CompanyId,
                asset.CurrentEmployeeId,
                employee.EmployeeCode,
                EmployeeName = employee.FullName,
                employee.EmploymentStatus,
                employee.EndDate,
                asset.Id,
                asset.AssetCode,
                asset.AssetName,
                asset.Category
            }
        ).ToListAsync(ct);
        var warnings = atRisk
            .GroupBy(item => new
            {
                item.CompanyId,
                item.CurrentEmployeeId,
                item.EmployeeCode,
                item.EmployeeName,
                item.EmploymentStatus,
                item.EndDate
            })
            .Select(group => new
            {
                group.Key.CompanyId,
                EmployeeId = group.Key.CurrentEmployeeId,
                group.Key.EmployeeCode,
                group.Key.EmployeeName,
                group.Key.EmploymentStatus,
                group.Key.EndDate,
                assets = group.Select(item => new { item.Id, item.AssetCode, item.AssetName, item.Category }).ToList()
            })
            .OrderBy(item => item.EndDate)
            .ToList();

        return Ok(new
        {
            totals,
            byCategory,
            companyAllocation,
            departmentAllocation = byDepartment,
            atRiskEmployees = warnings,
            asOfDate = DateTime.Today
        });
    }
}
