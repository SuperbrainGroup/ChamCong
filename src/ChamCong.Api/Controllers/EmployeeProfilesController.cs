using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using ChamCong.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/employees/{id}")]
[Route("api/hrm/employees/{id}")]
[Authorize]
public class EmployeeProfilesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment _env;

    public EmployeeProfilesController(AppDbContext db, AccessService access, AuditService audit, IWebHostEnvironment env)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _env = env;
    }

    public class UpdateProfileDto
    {
        public string? AvatarUrl { get; set; }
        public string? Gender { get; set; }
        public DateTime? DateOfBirth { get; set; }
        public string? PlaceOfBirth { get; set; }
        public string? IdentityNumber { get; set; }
        public DateTime? IdentityIssueDate { get; set; }
        public string? IdentityIssuePlace { get; set; }
        public string? TaxCode { get; set; }
        public string? PermanentAddress { get; set; }
        public string? CurrentAddress { get; set; }
        public string? EmergencyContactName { get; set; }
        public string? EmergencyContactPhone { get; set; }
        public string? EmergencyRelation { get; set; }
        public string? BankAccountNumber { get; set; }
        public string? BankName { get; set; }
        public string? BankBranch { get; set; }
        public string? EducationLevel { get; set; }
        public string? Major { get; set; }
        public string? University { get; set; }
    }

    public class SaveDependentDto
    {
        public string FullName { get; set; } = "";
        public string Relationship { get; set; } = "";
        public DateTime? DateOfBirth { get; set; }
        public string? IdentityOrBirthCertNo { get; set; }
        public string? TaxCode { get; set; }
        public DateTime EffectiveFrom { get; set; }
        public DateTime? EffectiveTo { get; set; }
    }

    public class AddCertificateDto
    {
        public string Name { get; set; } = "";
        public string? Issuer { get; set; }
        public DateTime? IssueDate { get; set; }
        public DateTime? ExpiryDate { get; set; }
    }

    public class CertificateItem
    {
        public string Id { get; set; } = Guid.NewGuid().ToString("N");
        public string Name { get; set; } = "";
        public string? Issuer { get; set; }
        public string? IssueDate { get; set; }
        public string? ExpiryDate { get; set; }
        public string? FileUrl { get; set; }
        public string? FileName { get; set; }
    }

    /// <summary>
    /// Lấy toàn cảnh Hồ sơ Nhân sự 360° (Thông tin cơ bản, chức danh, định danh, hợp đồng, BHXH, quá trình công tác và phép năm).
    /// </summary>
    [HttpGet("profile-360")]
    public async Task<IActionResult> GetProfile360(int id, CancellationToken ct)
    {
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == id, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        // Bảo vệ truy cập: Nhân viên chỉ được xem hồ sơ của mình; HR/Admin/Director theo phân quyền
        if (_access.User.IsEmployee() && !_access.User.IsStaffOrAbove())
        {
            var myEmpCode = _access.User.GetEmployeeCode();
            if (string.IsNullOrEmpty(myEmpCode) || !emp.EmployeeCode.Equals(myEmpCode, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.Forbidden("Bạn chỉ có quyền xem hồ sơ 360° của chính mình.");
            }
        }
        else
        {
            await _access.EnsureCompanyAsync(emp.CompanyId, ct);
        }

        var dept = emp.DepartmentId.HasValue
            ? await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == emp.DepartmentId.Value, ct)
            : null;
        var group = await _db.EmployeeGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == emp.GroupId, ct);
        var manager = emp.ManagerId.HasValue
            ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(m => m.Id == emp.ManagerId.Value, ct)
            : null;
        var backup = emp.BackupEmployeeId.HasValue
            ? await _db.Employees.AsNoTracking().FirstOrDefaultAsync(b => b.Id == emp.BackupEmployeeId.Value, ct)
            : null;

        var profile = await _db.EmployeeProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.EmployeeId == id, ct);
        var dependents = await _db.EmployeeDependents.AsNoTracking().Where(d => d.EmployeeId == id).OrderBy(d => d.EffectiveFrom).ToListAsync(ct);
        var contracts = await _db.LaborContracts.AsNoTracking().Where(c => c.EmployeeId == id).OrderByDescending(c => c.EffectiveDate).ToListAsync(ct);
        var insurance = await _db.SocialInsurances.AsNoTracking().FirstOrDefaultAsync(s => s.EmployeeId == id, ct);
        var insuranceHistories = await _db.InsuranceHistories.AsNoTracking().Where(h => h.EmployeeId == id).OrderByDescending(h => h.CreatedAt).Take(20).ToListAsync(ct);
        var careerHistories = await _db.CareerHistories.AsNoTracking().Where(c => c.EmployeeId == id).OrderByDescending(c => c.EffectiveDate).ToListAsync(ct);

        short currentYear = (short)DateTime.Now.Year;
        var leaveFund = await _db.LeaveFunds.AsNoTracking().FirstOrDefaultAsync(l => l.EmployeeId == id && l.Year == currentYear, ct);
        var usedDays = await _db.LeaveLedger.AsNoTracking()
            .Where(l => l.EmployeeId == id && l.Year == currentYear)
            .SumAsync(l => (decimal?)l.Amount, ct) ?? 0;

        // Lấy thông tin tài khoản đăng nhập
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.EmployeeCode == emp.EmployeeCode && u.Companies.Any(c => c.CompanyId == emp.CompanyId), ct);
        bool isSelfEmployee = _access.User.IsEmployee() && !_access.User.IsStaffOrAbove();
        bool canViewDetailedSalary = _access.IsDirectorOrAdmin || isSelfEmployee;

        var contractViews = contracts.Select(c => new
        {
            c.Id,
            c.EmployeeId,
            c.ParentContractId,
            c.ContractNumber,
            c.ContractType,
            c.SignDate,
            c.EffectiveDate,
            c.ExpiryDate,
            InsuranceSalary = c.BaseSalary,
            BaseSalary = c.BaseSalary,
            AllowanceTotal = 0m,
            AllowancesJson = (string?)null,
            c.ScanFileUrl,
            c.Status,
            c.CreatedByUserId,
            c.CreatedAt
        }).ToList();

        var careerHistoryViews = careerHistories.Select(ch => new
        {
            ch.Id,
            ch.EmployeeId,
            ch.EventType,
            ch.EffectiveDate,
            ch.FromCompanyId,
            ch.ToCompanyId,
            ch.FromPositionTitle,
            ch.ToPositionTitle,
            OldSalary = canViewDetailedSalary ? ch.OldSalary : (decimal?)null,
            NewSalary = canViewDetailedSalary ? ch.NewSalary : (decimal?)null,
            ch.DecisionNumber,
            ch.Description,
            ch.AttachmentUrl,
            ch.CreatedByUserId,
            ch.CreatedAt
        }).ToList();

        return Ok(new
        {
            employee = new
            {
                emp.Id,
                emp.CompanyId,
                emp.EmployeeCode,
                emp.FullName,
                emp.DepartmentId,
                DepartmentName = dept?.Name,
                emp.GroupId,
                GroupName = group?.Name ?? "",
                emp.StartDate,
                emp.EndDate,
                emp.ExemptPunch,
                EmployeeType = emp.EmployeeType ?? "STANDARD",
                emp.DefaultNote,
                PositionTitle = emp.PositionTitle,
                emp.ManagerId,
                ManagerName = manager?.FullName,
                emp.BackupEmployeeId,
                BackupEmployeeName = backup?.FullName,
                EmploymentStatus = emp.EmploymentStatus ?? "PROBATION",
                HasAccount = user != null,
                Username = user?.Username,
                IsUserActive = user?.IsActive ?? false,
                emp.CreatedAt
            },
            seniority = SeniorityCalculator.Calculate(emp.StartDate, emp.EndDate),
            canViewDetailedSalary,
            profile = profile ?? new EmployeeProfile { EmployeeId = id },
            dependents,
            contracts = contractViews,
            activeContract = contractViews.FirstOrDefault(c => c.Status == "ACTIVE"),
            insurance,
            insuranceHistories,
            careerHistories = careerHistoryViews,
            leaveFund = leaveFund != null ? new
            {
                leaveFund.Year,
                leaveFund.AnnualOpening,
                leaveFund.CarryOpening,
                leaveFund.CompOpening,
                TotalUsed = usedDays,
                TotalAvailable = (leaveFund.AnnualOpening + leaveFund.CarryOpening + leaveFund.CompOpening) - usedDays
            } : null
        });
    }

    /// <summary>
    /// Cập nhật thông tin định danh, ngân hàng, học vấn trong EmployeeProfiles (Validate trùng CCCD).
    /// </summary>
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(int id, [FromBody] UpdateProfileDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var idNo = dto.IdentityNumber?.Trim();
        if (!string.IsNullOrWhiteSpace(idNo))
        {
            var isDuplicateId = await _db.EmployeeProfiles.AnyAsync(p => p.IdentityNumber == idNo && p.EmployeeId != id, ct);
            if (isDuplicateId)
            {
                return BadRequest(new { message = $"Số CCCD/CMND '{idNo}' đã tồn tại ở một hồ sơ nhân sự khác." });
            }
        }

        var profile = await _db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == id, ct);
        if (profile == null)
        {
            profile = new EmployeeProfile { EmployeeId = id };
            _db.EmployeeProfiles.Add(profile);
        }

        if (dto.AvatarUrl != null) profile.AvatarUrl = dto.AvatarUrl;
        profile.Gender = dto.Gender?.Trim();
        profile.DateOfBirth = dto.DateOfBirth;
        profile.PlaceOfBirth = Text.Clean(dto.PlaceOfBirth, 200);
        profile.IdentityNumber = idNo;
        profile.IdentityIssueDate = dto.IdentityIssueDate;
        profile.IdentityIssuePlace = Text.Clean(dto.IdentityIssuePlace, 200);
        profile.TaxCode = dto.TaxCode?.Trim();
        profile.PermanentAddress = Text.Clean(dto.PermanentAddress, 300);
        profile.CurrentAddress = Text.Clean(dto.CurrentAddress, 300);
        profile.EmergencyContactName = Text.Clean(dto.EmergencyContactName, 150);
        profile.EmergencyContactPhone = dto.EmergencyContactPhone?.Trim();
        profile.EmergencyRelation = Text.Clean(dto.EmergencyRelation, 50);
        profile.BankAccountNumber = dto.BankAccountNumber?.Trim();
        profile.BankName = Text.Clean(dto.BankName, 150);
        profile.BankBranch = Text.Clean(dto.BankBranch, 150);
        profile.EducationLevel = Text.Clean(dto.EducationLevel, 100);
        profile.Major = Text.Clean(dto.Major, 150);
        profile.University = Text.Clean(dto.University, 200);
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        _audit.Log("EmployeeProfile", id, "UpdateProfile", new { emp.EmployeeCode, idNo }, companyId: emp.CompanyId);

        return Ok(new { message = "Cập nhật hồ sơ nhân sự thành công.", profile });
    }

    /// <summary>
    /// Thêm người phụ thuộc giảm trừ gia cảnh (EmployeeDependents).
    /// </summary>
    [HttpPost("dependents")]
    public async Task<IActionResult> AddDependent(int id, [FromBody] SaveDependentDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var name = Text.Required(dto.FullName, "Họ tên người phụ thuộc", 150);
        var rel = Text.Required(dto.Relationship, "Mối quan hệ", 50);

        var dep = new EmployeeDependent
        {
            EmployeeId = id,
            FullName = name,
            Relationship = rel,
            DateOfBirth = dto.DateOfBirth,
            IdentityOrBirthCertNo = dto.IdentityOrBirthCertNo?.Trim(),
            TaxCode = dto.TaxCode?.Trim(),
            EffectiveFrom = dto.EffectiveFrom.Date,
            EffectiveTo = dto.EffectiveTo?.Date,
            CreatedAt = DateTime.UtcNow
        };

        _db.EmployeeDependents.Add(dep);
        await _db.SaveChangesAsync(ct);
        _audit.Log("EmployeeDependent", dep.Id, "AddDependent", new { id, name, rel }, companyId: emp.CompanyId);

        return Ok(new { message = "Thêm người phụ thuộc thành công.", dependent = dep });
    }

    /// <summary>
    /// Cập nhật người phụ thuộc.
    /// </summary>
    [HttpPut("dependents/{depId}")]
    public async Task<IActionResult> UpdateDependent(int id, int depId, [FromBody] SaveDependentDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var dep = await _db.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == depId && d.EmployeeId == id, ct);
        if (dep == null) return NotFound(new { message = "Không tìm thấy người phụ thuộc." });

        dep.FullName = Text.Required(dto.FullName, "Họ tên người phụ thuộc", 150);
        dep.Relationship = Text.Required(dto.Relationship, "Mối quan hệ", 50);
        dep.DateOfBirth = dto.DateOfBirth;
        dep.IdentityOrBirthCertNo = dto.IdentityOrBirthCertNo?.Trim();
        dep.TaxCode = dto.TaxCode?.Trim();
        dep.EffectiveFrom = dto.EffectiveFrom.Date;
        dep.EffectiveTo = dto.EffectiveTo?.Date;

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Cập nhật người phụ thuộc thành công.", dependent = dep });
    }

    /// <summary>
    /// Xóa người phụ thuộc.
    /// </summary>
    [HttpDelete("dependents/{depId}")]
    public async Task<IActionResult> DeleteDependent(int id, int depId, CancellationToken ct)
    {
        _access.EnsureHR();
        var dep = await _db.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == depId && d.EmployeeId == id, ct);
        if (dep == null) return NotFound(new { message = "Không tìm thấy người phụ thuộc." });

        _db.EmployeeDependents.Remove(dep);
        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã xóa người phụ thuộc." });
    }

    /// <summary>
    /// Upload giấy tờ chứng minh người phụ thuộc (Khai sinh / CCCD / Sổ hộ khẩu).
    /// </summary>
    [HttpPost("dependents/{depId}/upload")]
    public async Task<IActionResult> UploadDependentAttachment(int id, int depId, IFormFile file, CancellationToken ct)
    {
        _access.EnsureHR();
        var dep = await _db.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == depId && d.EmployeeId == id, ct);
        if (dep == null) return NotFound(new { message = "Không tìm thấy người phụ thuộc." });

        if (file == null || file.Length == 0) return BadRequest(new { message = "Tệp đính kèm không hợp lệ." });

        var storageDir = Path.Combine(_env.ContentRootPath, "Storage", "Dependents");
        if (!Directory.Exists(storageDir)) Directory.CreateDirectory(storageDir);

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var fileName = $"dep_{id}_{depId}_{Guid.NewGuid():N}{ext}";
        var filePath = Path.Combine(storageDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        dep.AttachmentUrl = $"/storage/Dependents/{fileName}";
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Tải lên tài liệu chứng minh thành công.", attachmentUrl = dep.AttachmentUrl });
    }

    /// <summary>
    /// Upload chứng chỉ chuyên môn vào CertificatesJson của EmployeeProfiles.
    /// </summary>
    [HttpPost("certificates")]
    public async Task<IActionResult> AddCertificate(int id, [FromForm] AddCertificateDto dto, IFormFile? file, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var certName = Text.Required(dto.Name, "Tên chứng chỉ / bằng cấp", 200);

        string? fileUrl = null;
        string? originalFileName = null;
        if (file != null && file.Length > 0)
        {
            var storageDir = Path.Combine(_env.ContentRootPath, "Storage", "Certificates");
            if (!Directory.Exists(storageDir)) Directory.CreateDirectory(storageDir);

            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            var fileName = $"cert_{id}_{Guid.NewGuid():N}{ext}";
            var filePath = Path.Combine(storageDir, fileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream, ct);
            }

            fileUrl = $"/storage/Certificates/{fileName}";
            originalFileName = file.FileName;
        }

        var profile = await _db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == id, ct);
        if (profile == null)
        {
            profile = new EmployeeProfile { EmployeeId = id };
            _db.EmployeeProfiles.Add(profile);
        }

        var certs = new List<CertificateItem>();
        if (!string.IsNullOrWhiteSpace(profile.CertificatesJson))
        {
            try
            {
                certs = JsonSerializer.Deserialize<List<CertificateItem>>(profile.CertificatesJson) ?? new List<CertificateItem>();
            }
            catch { }
        }

        var newCert = new CertificateItem
        {
            Id = Guid.NewGuid().ToString("N"),
            Name = certName,
            Issuer = Text.Clean(dto.Issuer, 200),
            IssueDate = dto.IssueDate?.ToString("yyyy-MM-dd"),
            ExpiryDate = dto.ExpiryDate?.ToString("yyyy-MM-dd"),
            FileUrl = fileUrl,
            FileName = originalFileName
        };

        certs.Add(newCert);
        profile.CertificatesJson = JsonSerializer.Serialize(certs);
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã lưu chứng chỉ thành công.", certificate = newCert, certificates = certs });
    }

    /// <summary>
    /// Xóa chứng chỉ khỏi CertificatesJson.
    /// </summary>
    [HttpDelete("certificates/{certId}")]
    public async Task<IActionResult> DeleteCertificate(int id, string certId, CancellationToken ct)
    {
        _access.EnsureHR();
        var profile = await _db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == id, ct);
        if (profile == null || string.IsNullOrWhiteSpace(profile.CertificatesJson))
        {
            return NotFound(new { message = "Không tìm thấy chứng chỉ." });
        }

        var certs = JsonSerializer.Deserialize<List<CertificateItem>>(profile.CertificatesJson) ?? new List<CertificateItem>();
        certs.RemoveAll(c => c.Id == certId);
        profile.CertificatesJson = JsonSerializer.Serialize(certs);
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Đã xóa chứng chỉ.", certificates = certs });
    }

    /// <summary>
    /// Upload ảnh đại diện Avatar cho nhân viên.
    /// </summary>
    [HttpPost("avatar")]
    public async Task<IActionResult> UploadAvatar(int id, IFormFile file, CancellationToken ct)
    {
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        if (_access.User.IsEmployee() && !_access.User.IsStaffOrAbove())
        {
            var myEmpCode = _access.User.GetEmployeeCode();
            if (string.IsNullOrEmpty(myEmpCode) || !emp.EmployeeCode.Equals(myEmpCode, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.Forbidden("Bạn chỉ có quyền đổi ảnh đại diện của chính mình.");
            }
        }
        else
        {
            _access.EnsureHR();
            await _access.EnsureCompanyAsync(emp.CompanyId, ct);
        }

        if (file == null || file.Length == 0) return BadRequest(new { message = "Vui lòng chọn ảnh hợp lệ." });

        var storageDir = Path.Combine(_env.ContentRootPath, "Storage", "Avatars");
        if (!Directory.Exists(storageDir)) Directory.CreateDirectory(storageDir);

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var fileName = $"avatar_{id}_{Guid.NewGuid():N}{ext}";
        var filePath = Path.Combine(storageDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        var profile = await _db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == id, ct);
        if (profile == null)
        {
            profile = new EmployeeProfile { EmployeeId = id };
            _db.EmployeeProfiles.Add(profile);
        }

        profile.AvatarUrl = $"/storage/Avatars/{fileName}";
        profile.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Cập nhật ảnh đại diện thành công.", avatarUrl = profile.AvatarUrl });
    }
}

/// <summary>
/// Cổng tự phục vụ ESS: Nhân viên tự xem và cập nhật hồ sơ 360° cá nhân.
/// </summary>
[ApiController]
[Route("api/v1/hrm/profile-360/me")]
[Route("api/hrm/profile-360/me")]
[Authorize]
public class EssEmployeeProfileController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;

    public EssEmployeeProfileController(AppDbContext db, AccessService access)
    {
        _db = db;
        _access = access;
    }

    public class EssUpdateProfileDto
    {
        public string? CurrentAddress { get; set; }
        public string? EmergencyContactName { get; set; }
        public string? EmergencyContactPhone { get; set; }
        public string? EmergencyRelation { get; set; }
        public string? BankAccountNumber { get; set; }
        public string? BankName { get; set; }
        public string? BankBranch { get; set; }
    }

    [HttpGet]
    public async Task<IActionResult> GetMyProfile(CancellationToken ct)
    {
        var emp = await _access.GetCurrentEmployeeAsync(ct);
        if (emp == null)
        {
            return NotFound(new { message = "Không tìm thấy hồ sơ nhân viên trong hệ thống." });
        }

        return RedirectToAction("GetProfile360", "EmployeeProfiles", new { id = emp.Id });
    }

    [HttpPut]
    public async Task<IActionResult> UpdateMyProfile([FromBody] EssUpdateProfileDto dto, CancellationToken ct)
    {
        var emp = await _access.GetCurrentEmployeeAsync(null, tracking: true, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });

        var profile = await _db.EmployeeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == emp.Id, ct);
        if (profile == null)
        {
            profile = new EmployeeProfile { EmployeeId = emp.Id };
            _db.EmployeeProfiles.Add(profile);
        }

        if (dto.CurrentAddress != null) profile.CurrentAddress = Text.Clean(dto.CurrentAddress, 300);
        if (dto.EmergencyContactName != null) profile.EmergencyContactName = Text.Clean(dto.EmergencyContactName, 150);
        if (dto.EmergencyContactPhone != null) profile.EmergencyContactPhone = dto.EmergencyContactPhone.Trim();
        if (dto.EmergencyRelation != null) profile.EmergencyRelation = Text.Clean(dto.EmergencyRelation, 50);
        if (dto.BankAccountNumber != null) profile.BankAccountNumber = dto.BankAccountNumber.Trim();
        if (dto.BankName != null) profile.BankName = Text.Clean(dto.BankName, 150);
        if (dto.BankBranch != null) profile.BankBranch = Text.Clean(dto.BankBranch, 150);
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(new { message = "Cập nhật thông tin cá nhân thành công.", profile });
    }
}