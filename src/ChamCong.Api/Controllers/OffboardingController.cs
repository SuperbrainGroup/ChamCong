using System.Linq;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/offboarding")]
[Route("api/hrm/offboarding")]
[Authorize]
public class OffboardingController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;

    public OffboardingController(AppDbContext db, AccessService access, AuditService audit)
    {
        _db = db;
        _access = access;
        _audit = audit;
    }

    public class InitiateOffboardingDto
    {
        public int EmployeeId { get; set; }
        public string ResignType { get; set; } = "VOLUNTARY"; // VOLUNTARY, TERMINATED, CONTRACT_EXPIRED
        public DateTime ExpectedLastWorkingDate { get; set; }
        public int? HandoverToEmployeeId { get; set; }
        public string? Reason { get; set; }
    }

    public class UpdateChecklistDto
    {
        public bool IsConfirmed { get; set; }
        public string? Note { get; set; }
    }

    /// <summary>
    /// Danh sách yêu cầu nghỉ việc & quy trình bàn giao theo cơ sở.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId, [FromQuery] string? status, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();

        var q = from r in _db.OffboardingRequests.AsNoTracking()
                join e in _db.Employees.AsNoTracking() on r.EmployeeId equals e.Id
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                join h in _db.Employees.AsNoTracking() on r.HandoverToEmployeeId equals h.Id into handoverGrp
                from handover in handoverGrp.DefaultIfEmpty()
                join d in _db.Users.AsNoTracking() on r.DirectorApprovedBy equals d.Id into dirGrp
                from director in dirGrp.DefaultIfEmpty()
                select new
                {
                    Request = r,
                    Employee = e,
                    Company = comp,
                    HandoverEmployee = handover,
                    DirectorUser = director
                };

        if (companyId.HasValue)
        {
            await _access.EnsureCompanyAsync(companyId.Value, ct);
            q = q.Where(x => x.Employee.CompanyId == companyId.Value);
        }
        else
        {
            var allowed = await _access.AllowedCompanyIdsAsync(ct);
            if (allowed != null) q = q.Where(x => allowed.Contains(x.Employee.CompanyId));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            q = q.Where(x => x.Request.Status == status.Trim().ToUpperInvariant());
        }

        var items = await q.OrderByDescending(x => x.Request.CreatedAt).ToListAsync(ct);
        var reqIds = items.Select(x => x.Request.Id).ToList();

        var checklists = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => reqIds.Contains(c.OffboardingId))
            .ToListAsync(ct);

        var checklistStats = checklists
            .GroupBy(c => c.OffboardingId)
            .ToDictionary(
                g => g.Key,
                g => new { Total = g.Count(), Confirmed = g.Count(c => c.IsConfirmed) }
            );

        var result = items.Select(x =>
        {
            var stats = checklistStats.GetValueOrDefault(x.Request.Id, new { Total = 0, Confirmed = 0 });
            return new
            {
                x.Request.Id,
                x.Request.EmployeeId,
                EmployeeCode = x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.Request.ResignType,
                x.Request.ExpectedLastWorkingDate,
                x.Request.HandoverToEmployeeId,
                HandoverEmployeeName = x.HandoverEmployee != null ? x.HandoverEmployee.FullName : null,
                x.Request.Status,
                x.Request.DirectorApprovedBy,
                DirectorName = x.DirectorUser != null ? x.DirectorUser.FullName : null,
                x.Request.DirectorApprovedAt,
                x.Request.CreatedAt,
                TotalChecklistItems = stats.Total,
                ConfirmedChecklistItems = stats.Confirmed,
                IsReadyForDirector = stats.Total > 0 && stats.Confirmed == stats.Total && x.Request.Status == "READY_FOR_DIRECTOR"
            };
        });

        return Ok(result);
    }

    /// <summary>
    /// Chi tiết yêu cầu nghỉ việc và danh mục bàn giao 4 nhóm (Tài sản, Dữ liệu, Công việc, BHXH & Lương).
    /// </summary>
    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        var req = await _db.OffboardingRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var handoverEmp = req.HandoverToEmployeeId.HasValue
            ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.HandoverToEmployeeId.Value, ct)
            : null;

        var directorUser = req.DirectorApprovedBy.HasValue
            ? await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == req.DirectorApprovedBy.Value, ct)
            : null;

        var checklists = await _db.OffboardingChecklists.AsNoTracking()
            .Where(c => c.OffboardingId == id)
            .OrderBy(c => c.Category)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var confirmerIds = checklists.Where(c => c.ConfirmedByUserId.HasValue).Select(c => c.ConfirmedByUserId!.Value).Distinct().ToList();
        var confirmers = await _db.Users.AsNoTracking().Where(u => confirmerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var checklistItems = checklists.Select(c => new
        {
            c.Id,
            c.OffboardingId,
            c.Category,
            c.ItemName,
            c.IsConfirmed,
            c.ConfirmedByUserId,
            ConfirmedByName = c.ConfirmedByUserId.HasValue && confirmers.TryGetValue(c.ConfirmedByUserId.Value, out var cn) ? cn : null,
            c.ConfirmedAt,
            c.Note
        }).ToList();

        return Ok(new
        {
            request = req,
            employee = emp != null ? new { emp.Id, emp.EmployeeCode, emp.FullName, emp.CompanyId, emp.EmploymentStatus } : null,
            handoverEmployee = handoverEmp != null ? new { handoverEmp.Id, handoverEmp.EmployeeCode, handoverEmp.FullName } : null,
            director = directorUser != null ? new { directorUser.Id, directorUser.FullName } : null,
            checklists = checklistItems,
            totalItems = checklists.Count,
            confirmedItems = checklists.Count(c => c.IsConfirmed),
            isReadyForDirector = req.Status == "READY_FOR_DIRECTOR" || (checklists.Count > 0 && checklists.All(c => c.IsConfirmed))
        });
    }

    /// <summary>
    /// Khởi tạo quy trình nghỉ việc và tự động sinh checklist 4 lớp chống mất dữ liệu và đứt gãy công việc.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Initiate([FromBody] InitiateOffboardingDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        // Kiểm tra xem đã có yêu cầu nghỉ việc nào đang chạy không
        var hasActiveReq = await _db.OffboardingRequests.AnyAsync(r => r.EmployeeId == dto.EmployeeId && (r.Status == "IN_PROGRESS" || r.Status == "READY_FOR_DIRECTOR"), ct);
        if (hasActiveReq)
        {
            return BadRequest(new { message = $"Nhân viên '{emp.FullName}' ({emp.EmployeeCode}) hiện đã có yêu cầu nghỉ việc đang được xử lý." });
        }

        // Người nhận bàn giao: nếu không chỉ định, lấy mặc định từ BackupEmployeeId
        var handoverId = dto.HandoverToEmployeeId ?? emp.BackupEmployeeId;

        var req = new OffboardingRequest
        {
            EmployeeId = dto.EmployeeId,
            ResignType = dto.ResignType.Trim().ToUpperInvariant(),
            ExpectedLastWorkingDate = dto.ExpectedLastWorkingDate.Date,
            HandoverToEmployeeId = handoverId,
            Status = "IN_PROGRESS",
            CreatedAt = DateTime.UtcNow
        };

        _db.OffboardingRequests.Add(req);
        await _db.SaveChangesAsync(ct);

        // Tự động sinh danh mục bàn giao 4 nhóm chuẩn Superbrain
        var defaultChecklist = new List<OffboardingChecklist>
        {
            // Nhóm 1: Tài sản vật lý
            new() { OffboardingId = req.Id, Category = "PHYSICAL_ASSET", ItemName = "Bàn giao chìa khóa, thẻ từ và quyền ra vào cơ sở" },
            new() { OffboardingId = req.Id, Category = "PHYSICAL_ASSET", ItemName = "Bàn giao laptop / máy vi tính và thiết bị văn phòng" },
            new() { OffboardingId = req.Id, Category = "PHYSICAL_ASSET", ItemName = "Bàn giao đồng phục Superbrain và giáo cụ giảng dạy" },

            // Nhóm 2: Dữ liệu & Tài khoản số
            new() { OffboardingId = req.Id, Category = "DIGITAL_DATA", ItemName = "Bàn giao quyền quản trị email công việc & tài khoản hệ thống" },
            new() { OffboardingId = req.Id, Category = "DIGITAL_DATA", ItemName = "Bàn giao danh sách phụ huynh, học viên & nhóm Zalo lớp học" },
            new() { OffboardingId = req.Id, Category = "DIGITAL_DATA", ItemName = "Bàn giao tài liệu nghiệp vụ, SOP, giáo án điện tử" },

            // Nhóm 4: BHXH & Tài chính tiền lương
            new() { OffboardingId = req.Id, Category = "INSURANCE_PAYROLL", ItemName = "Chốt bảng chấm công tháng cuối cùng và các khoản phụ cấp" },
            new() { OffboardingId = req.Id, Category = "INSURANCE_PAYROLL", ItemName = "Chốt sổ BHXH và lập hồ sơ báo giảm bảo hiểm" },
            new() { OffboardingId = req.Id, Category = "INSURANCE_PAYROLL", ItemName = "Tất toán công nợ, tiền lương cuối và ký cam kết bảo mật thông tin" }
        };

        // Nhóm 3: Quét tự động các đầu việc chưa hoàn thành trong Tasks để đưa vào checklist bàn giao
        var ongoingTasks = await _db.Tasks.AsNoTracking()
            .Where(t => t.AssigneeId == emp.Id && t.Status != "DONE" && !t.IsTemplate)
            .Take(10)
            .ToListAsync(ct);

        if (ongoingTasks.Count == 0)
        {
            defaultChecklist.Add(new OffboardingChecklist { OffboardingId = req.Id, Category = "ONGOING_TASKS", ItemName = "Bàn giao tiến độ các lớp học đang phụ trách cho người thay thế" });
            defaultChecklist.Add(new OffboardingChecklist { OffboardingId = req.Id, Category = "ONGOING_TASKS", ItemName = "Bàn giao toàn bộ đầu việc và dự án còn dang dở" });
        }
        else
        {
            foreach (var task in ongoingTasks)
            {
                defaultChecklist.Add(new OffboardingChecklist
                {
                    OffboardingId = req.Id,
                    Category = "ONGOING_TASKS",
                    ItemName = $"Bàn giao việc: {task.Title} (Hạn: {task.DueDate:dd/MM/yyyy}, {task.ProgressPercent}%)"
                });
            }
        }

        _db.OffboardingChecklists.AddRange(defaultChecklist);
        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingRequest", req.Id, "InitiateOffboarding", new { emp.EmployeeCode, req.ResignType, req.ExpectedLastWorkingDate }, companyId: emp.CompanyId);

        return Ok(new { message = "Khởi tạo quy trình bàn giao nghỉ việc thành công.", requestId = req.Id });
    }

    /// <summary>
    /// Xác nhận từng mục bàn giao trong checklist. Khi đủ 100%, hệ thống tự động đẩy sang trạng thái READY_FOR_DIRECTOR.
    /// </summary>
    [HttpPut("checklists/{checklistId}")]
    public async Task<IActionResult> UpdateChecklist(int checklistId, [FromBody] UpdateChecklistDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var item = await _db.OffboardingChecklists.FirstOrDefaultAsync(c => c.Id == checklistId, ct);
        if (item == null) return NotFound(new { message = "Không tìm thấy mục bàn giao." });

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == item.OffboardingId, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy hồ sơ nghỉ việc tương ứng." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        item.IsConfirmed = dto.IsConfirmed;
        item.ConfirmedByUserId = dto.IsConfirmed ? _access.User.UserId() : null;
        item.ConfirmedAt = dto.IsConfirmed ? DateTime.UtcNow : null;
        item.Note = Text.Clean(dto.Note, 500);

        await _db.SaveChangesAsync(ct);

        // Kiểm tra xem tất cả checklist của yêu cầu này đã được xác nhận chưa
        var allItems = await _db.OffboardingChecklists.Where(c => c.OffboardingId == req.Id).ToListAsync(ct);
        bool allConfirmed = allItems.Count > 0 && allItems.All(c => c.IsConfirmed);

        if (allConfirmed && req.Status == "IN_PROGRESS")
        {
            req.Status = "READY_FOR_DIRECTOR";
            await _db.SaveChangesAsync(ct);
        }
        else if (!allConfirmed && req.Status == "READY_FOR_DIRECTOR")
        {
            req.Status = "IN_PROGRESS";
            await _db.SaveChangesAsync(ct);
        }

        return Ok(new { message = "Cập nhật mục bàn giao thành công.", item, reqStatus = req.Status });
    }

    /// <summary>
    /// PHÊ DUYỆT CHỐT DUYỆT BỞI BAN GIÁM ĐỐC (Director Only):
    /// Chốt hoàn tất nghỉ việc, tự động set Employees.IsActive = 0, EmploymentStatus = 'RESIGNED',
    /// khóa tài khoản Users.IsActive = 0, ghi nhận sự kiện RESIGNATION vào CareerHistories,
    /// và tự động gợi ý Báo giảm BHXH.
    /// </summary>
    [HttpPost("{id}/director-approve")]
    public async Task<IActionResult> DirectorApprove(int id, CancellationToken ct)
    {
        // Yêu cầu quyền Ban Giám Đốc (Director)
        _access.EnsureDirector();

        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == req.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        if (req.Status == "COMPLETED")
        {
            return BadRequest(new { message = "Hồ sơ nghỉ việc này đã được Giám đốc phê duyệt hoàn tất trước đó." });
        }

        var outstandingAssets = await _db.Assets.AsNoTracking()
            .Where(asset => asset.CurrentEmployeeId == emp.Id && asset.Status == "ASSIGNED")
            .Select(asset => new { asset.AssetCode, asset.AssetName, asset.Category })
            .ToListAsync(ct);
        if (outstandingAssets.Count > 0)
            return Conflict(new
            {
                message = $"Chưa thể chốt nghỉ việc vì nhân viên vẫn đang giữ {outstandingAssets.Count} tài sản. Vui lòng thu hồi trước.",
                assets = outstandingAssets
            });

        var currentUserId = _access.User.UserId();
        var now = DateTime.UtcNow;

        // 1. Cập nhật trạng thái yêu cầu offboarding
        req.Status = "COMPLETED";
        req.DirectorApprovedBy = currentUserId;
        req.DirectorApprovedAt = now;

        // 2. Chốt trạng thái nhân viên
        emp.EmploymentStatus = "RESIGNED";
        emp.EndDate = req.ExpectedLastWorkingDate.Date;

        // 3. Khóa tài khoản đăng nhập người dùng
        var linkedUsers = await _db.Users.Where(u => u.EmployeeCode == emp.EmployeeCode).ToListAsync(ct);
        foreach (var u in linkedUsers)
        {
            u.IsActive = false;
            u.IsLocked = true;
        }

        // 4. Ghi nhận sự kiện nghỉ việc vào Quá trình công tác CareerHistories
        _db.CareerHistories.Add(new CareerHistory
        {
            EmployeeId = emp.Id,
            EventType = "RESIGNATION",
            EffectiveDate = req.ExpectedLastWorkingDate.Date,
            FromCompanyId = emp.CompanyId,
            FromPositionTitle = emp.PositionTitle,
            Description = $"Ban Giám Đốc phê duyệt hoàn tất thủ tục bàn giao và cho nghỉ việc ({req.ResignType})",
            CreatedByUserId = currentUserId,
            CreatedAt = now
        });

        // 5. Gợi ý Báo giảm BHXH vào InsuranceHistories
        var insurance = await _db.SocialInsurances.FirstOrDefaultAsync(s => s.EmployeeId == emp.Id, ct);
        if (insurance != null && insurance.IsParticipating)
        {
            insurance.IsParticipating = false;
            insurance.BookStatus = "FINALIZED";
            insurance.UpdatedAt = now;

            _db.InsuranceHistories.Add(new InsuranceHistory
            {
                EmployeeId = emp.Id,
                ChangeType = "DECREASE",
                EffectiveMonth = req.ExpectedLastWorkingDate.ToString("yyyy-MM"),
                SalaryAmount = insurance.CurrentInsuredSalary,
                Reason = $"Nghỉ việc ({req.ResignType}) - Giám đốc đã phê duyệt chốt nghỉ việc",
                Status = "SUGGESTED",
                CreatedAt = now
            });
        }

        await _db.SaveChangesAsync(ct);

        _audit.Log("OffboardingRequest", id, "DirectorApprove", new
        {
            emp.EmployeeCode,
            emp.FullName,
            req.ExpectedLastWorkingDate,
            directorUserId = currentUserId
        }, companyId: emp.CompanyId);

        return Ok(new
        {
            message = $"Ban Giám Đốc đã phê duyệt hoàn tất nghỉ việc cho nhân sự '{emp.FullName}'. Tài khoản đăng nhập đã bị khóa và hồ sơ BHXH đã được chuyển sang danh sách Báo giảm.",
            requestId = req.Id,
            employeeId = emp.Id
        });
    }

    [HttpPost("{id}/cancel")]
    public async Task<IActionResult> Cancel(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var req = await _db.OffboardingRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (req == null) return NotFound(new { message = "Không tìm thấy yêu cầu nghỉ việc." });

        if (req.Status == "COMPLETED")
        {
            return BadRequest(new { message = "Không thể hủy yêu cầu đã được Giám đốc phê duyệt hoàn tất." });
        }

        req.Status = "CANCELLED";
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Đã hủy yêu cầu nghỉ việc." });
    }
}