using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/ess")]
[Route("api/ess")]
[Authorize]
public sealed class EssAssetsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public EssAssetsController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    /// <summary>Lấy tài sản cá nhân hiện đang được cấp phát cho nhân viên đăng nhập.</summary>
    [HttpGet("my-assets")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyAssets(CancellationToken ct)
    {
        var employee = await _access.GetCurrentEmployeeAsync(ct);
        if (employee == null)
            return BadRequest(new { message = "Chưa liên kết mã nhân viên với tài khoản này." });

        var items = await (
            from asset in _db.Assets.AsNoTracking()
            join company in _db.Companies.AsNoTracking() on asset.CompanyId equals company.Id
            join departmentItem in _db.Departments.AsNoTracking() on asset.CurrentDepartmentId equals departmentItem.Id into departmentGroup
            from department in departmentGroup.DefaultIfEmpty()
            where asset.CurrentEmployeeId == employee.Id && asset.Status == "ASSIGNED"
            orderby asset.Category, asset.AssetName
            select new
            {
                asset.Id,
                asset.AssetCode,
                asset.AssetName,
                asset.Category,
                asset.IdentifierInfo,
                asset.Specifications,
                asset.WarrantyUntil,
                asset.Status,
                asset.AssignedDate,
                asset.ConditionNote,
                CompanyName = company.Name,
                CurrentDepartmentName = department != null ? department.Name : null
            }
        ).ToListAsync(ct);

        return Ok(items);
    }
}
