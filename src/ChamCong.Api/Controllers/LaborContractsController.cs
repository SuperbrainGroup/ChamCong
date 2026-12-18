using ChamCong.Api.Data;
using ChamCong.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Controllers;

[ApiController]
[Route("api/v1/hrm/contracts")]
[Route("api/hrm/contracts")]
[Authorize]
public class LaborContractsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AccessService _access;
    private readonly AuditService _audit;
    private readonly IWebHostEnvironment _env;

    public LaborContractsController(AppDbContext db, AccessService access, AuditService audit, IWebHostEnvironment env)
    {
        _db = db;
        _access = access;
        _audit = audit;
        _env = env;
    }

    public class SaveContractDto
    {
        public int EmployeeId { get; set; }
        public int? ParentContractId { get; set; }
        public string ContractNumber { get; set; } = "";
        public string ContractType { get; set; } = "PROBATION"; // PROBATION, FIXED_1Y, FIXED_3Y, INDEFINITE, COLLABORATOR, APPENDIX
        public DateTime SignDate { get; set; }
        public DateTime EffectiveDate { get; set; }
        public DateTime? ExpiryDate { get; set; }
        /// <summary>Lương đóng BHXH của hợp đồng lao động (mới).</summary>
        public decimal? InsuranceSalary { get; set; }
        /// <summary>Tương thích ngược — ánh xạ sang lương đóng bảo hiểm; không lưu lương cơ bản/phụ cấp chi tiết trên HĐLĐ.</summary>
        public decimal BaseSalary { get; set; }
        public decimal AllowanceTotal { get; set; }
        public string? AllowancesJson { get; set; }
        public string Status { get; set; } = "ACTIVE"; // DRAFT, ACTIVE, EXPIRED, TERMINATED
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId, [FromQuery] int? employeeId, [FromQuery] string? status, [FromQuery] string? contractType, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();

        var q = from c in _db.LaborContracts.AsNoTracking()
                join e in _db.Employees.AsNoTracking() on c.EmployeeId equals e.Id
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                select new { Contract = c, Employee = e, Company = comp };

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

        if (employeeId.HasValue) q = q.Where(x => x.Contract.EmployeeId == employeeId.Value);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(x => x.Contract.Status == status.Trim());
        if (!string.IsNullOrWhiteSpace(contractType)) q = q.Where(x => x.Contract.ContractType == contractType.Trim());

        var items = await q.OrderByDescending(x => x.Contract.EffectiveDate)
            .Select(x => new
            {
                x.Contract.Id,
                x.Contract.EmployeeId,
                EmployeeCode = x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.Contract.ParentContractId,
                x.Contract.ContractNumber,
                x.Contract.ContractType,
                x.Contract.SignDate,
                x.Contract.EffectiveDate,
                x.Contract.ExpiryDate,
                InsuranceSalary = x.Contract.BaseSalary,
                BaseSalary = x.Contract.BaseSalary,
                AllowanceTotal = 0m,
                AllowancesJson = (string?)null,
                x.Contract.ScanFileUrl,
                x.Contract.Status,
                x.Contract.CreatedAt
            })
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>
    /// Danh sách hợp đồng sắp hết hạn trong vòng N ngày tới (Mặc định 30 ngày).
    /// </summary>
    [HttpGet("expiring")]
    public async Task<IActionResult> GetExpiring([FromQuery] int? companyId, [FromQuery] int days = 30, CancellationToken ct = default)
    {
        _access.EnsureStaffOrAbove();
        var targetDate = DateTime.Today.AddDays(days);
        var today = DateTime.Today;

        var q = from c in _db.LaborContracts.AsNoTracking()
                join e in _db.Employees.AsNoTracking() on c.EmployeeId equals e.Id
                join comp in _db.Companies.AsNoTracking() on e.CompanyId equals comp.Id
                where c.Status == "ACTIVE" && c.ExpiryDate != null && c.ExpiryDate >= today && c.ExpiryDate <= targetDate
                select new { Contract = c, Employee = e, Company = comp };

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

        var list = await q.OrderBy(x => x.Contract.ExpiryDate)
            .Select(x => new
            {
                x.Contract.Id,
                x.Contract.EmployeeId,
                EmployeeCode = x.Employee.EmployeeCode,
                EmployeeName = x.Employee.FullName,
                CompanyId = x.Employee.CompanyId,
                CompanyName = x.Company.Name,
                x.Contract.ContractNumber,
                x.Contract.ContractType,
                x.Contract.EffectiveDate,
                x.Contract.ExpiryDate,
                DaysRemaining = (x.Contract.ExpiryDate!.Value.Date - today).Days,
                InsuranceSalary = x.Contract.BaseSalary,
                BaseSalary = x.Contract.BaseSalary,
                x.Contract.Status
            })
            .ToListAsync(ct);

        return Ok(list);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        _access.EnsureStaffOrAbove();
        var contract = await _db.LaborContracts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract == null) return NotFound(new { message = "Không tìm thấy hợp đồng." });

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == contract.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        return Ok(new
        {
            contract = new
            {
                contract.Id,
                contract.EmployeeId,
                contract.ParentContractId,
                contract.ContractNumber,
                contract.ContractType,
                contract.SignDate,
                contract.EffectiveDate,
                contract.ExpiryDate,
                InsuranceSalary = contract.BaseSalary,
                BaseSalary = contract.BaseSalary,
                AllowanceTotal = 0m,
                AllowancesJson = (string?)null,
                contract.ScanFileUrl,
                contract.Status,
                contract.CreatedByUserId,
                contract.CreatedAt
            },
            employee = emp != null ? new { emp.Id, emp.EmployeeCode, emp.FullName, emp.CompanyId } : null
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveContractDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == dto.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var contractNo = Text.Required(dto.ContractNumber, "Số hợp đồng", 50).Trim();
        if (await _db.LaborContracts.AnyAsync(c => c.ContractNumber == contractNo, ct))
        {
            return BadRequest(new { message = $"Số hợp đồng '{contractNo}' đã tồn tại trong hệ thống." });
        }

        var insuranceSalary = dto.InsuranceSalary ?? dto.BaseSalary;
        if (insuranceSalary < 0)
        {
            return BadRequest(new { message = "Lương đóng bảo hiểm không được nhỏ hơn 0." });
        }

        var contract = new LaborContract
        {
            EmployeeId = dto.EmployeeId,
            ParentContractId = dto.ParentContractId,
            ContractNumber = contractNo,
            ContractType = dto.ContractType.Trim().ToUpperInvariant(),
            SignDate = dto.SignDate.Date,
            EffectiveDate = dto.EffectiveDate.Date,
            ExpiryDate = dto.ExpiryDate?.Date,
            // Hợp đồng lao động chỉ quản lý lương đóng BHXH; không lưu lương cơ bản + phụ cấp chi tiết
            BaseSalary = insuranceSalary,
            AllowanceTotal = 0m,
            AllowancesJson = null,
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "ACTIVE" : dto.Status.Trim().ToUpperInvariant(),
            CreatedByUserId = _access.User.UserId(),
            CreatedAt = DateTime.UtcNow
        };

        _db.LaborContracts.Add(contract);
        await _db.SaveChangesAsync(ct);

        // Nếu hợp đồng được kích hoạt ngay, chạy tự động hóa
        if (contract.Status == "ACTIVE")
        {
            await HandleContractActivated(contract, emp, ct);
        }

        _audit.Log("LaborContract", contract.Id, "CreateContract", new { contractNo, emp.EmployeeCode, contract.ContractType }, companyId: emp.CompanyId);

        return CreatedAtAction(nameof(GetById), new { id = contract.Id }, contract);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] SaveContractDto dto, CancellationToken ct)
    {
        _access.EnsureHR();
        var contract = await _db.LaborContracts.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract == null) return NotFound(new { message = "Không tìm thấy hợp đồng." });

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == contract.EmployeeId, ct);
        if (emp != null) await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        var contractNo = Text.Required(dto.ContractNumber, "Số hợp đồng", 50).Trim();
        if (await _db.LaborContracts.AnyAsync(c => c.ContractNumber == contractNo && c.Id != id, ct))
        {
            return BadRequest(new { message = $"Số hợp đồng '{contractNo}' đã tồn tại ở hợp đồng khác." });
        }

        var insuranceSalary = dto.InsuranceSalary ?? dto.BaseSalary;
        if (insuranceSalary < 0)
        {
            return BadRequest(new { message = "Lương đóng bảo hiểm không được nhỏ hơn 0." });
        }

        var oldStatus = contract.Status;
        contract.ContractNumber = contractNo;
        contract.ContractType = dto.ContractType.Trim().ToUpperInvariant();
        contract.SignDate = dto.SignDate.Date;
        contract.EffectiveDate = dto.EffectiveDate.Date;
        contract.ExpiryDate = dto.ExpiryDate?.Date;
        contract.BaseSalary = insuranceSalary;
        contract.AllowanceTotal = 0m;
        contract.AllowancesJson = null;
        contract.Status = dto.Status.Trim().ToUpperInvariant();

        await _db.SaveChangesAsync(ct);

        if (oldStatus != "ACTIVE" && contract.Status == "ACTIVE" && emp != null)
        {
            await HandleContractActivated(contract, emp, ct);
        }

        _audit.Log("LaborContract", id, "UpdateContract", new { contractNo, contract.Status }, companyId: emp?.CompanyId);

        return Ok(new { message = "Cập nhật hợp đồng thành công.", contract });
    }

    /// <summary>
    /// Kích hoạt hợp đồng lao động: Cập nhật EmploymentStatus = 'OFFICIAL' nếu là HĐ chính thức, ghi nhận vào CareerHistories và gợi ý Báo tăng BHXH.
    /// </summary>
    [HttpPost("{id}/activate")]
    public async Task<IActionResult> Activate(int id, CancellationToken ct)
    {
        _access.EnsureHR();
        var contract = await _db.LaborContracts.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract == null) return NotFound(new { message = "Không tìm thấy hợp đồng." });

        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == contract.EmployeeId, ct);
        if (emp == null) return NotFound(new { message = "Không tìm thấy nhân viên." });
        await _access.EnsureCompanyAsync(emp.CompanyId, ct);

        contract.Status = "ACTIVE";
        await HandleContractActivated(contract, emp, ct);

        await _db.SaveChangesAsync(ct);
        _audit.Log("LaborContract", id, "ActivateContract", new { contract.ContractNumber, emp.EmployeeCode }, companyId: emp.CompanyId);

        return Ok(new { message = "Kích hoạt hợp đồng thành công.", contract });
    }

    [HttpPost("{id}/upload-scan")]
    public async Task<IActionResult> UploadScan(int id, IFormFile file, CancellationToken ct)
    {
        _access.EnsureHR();
        var contract = await _db.LaborContracts.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract == null) return NotFound(new { message = "Không tìm thấy hợp đồng." });

        if (file == null || file.Length == 0) return BadRequest(new { message = "Vui lòng chọn file scan hợp đồng." });

        var storageDir = Path.Combine(_env.ContentRootPath, "Storage", "Contracts");
        if (!Directory.Exists(storageDir)) Directory.CreateDirectory(storageDir);

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var fileName = $"contract_{id}_{Guid.NewGuid():N}{ext}";
        var filePath = Path.Combine(storageDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, ct);
        }

        contract.ScanFileUrl = $"/storage/Contracts/{fileName}";
        await _db.SaveChangesAsync(ct);

        return Ok(new { message = "Tải lên bản scan hợp đồng thành công.", scanFileUrl = contract.ScanFileUrl });
    }

    private async Task HandleContractActivated(LaborContract contract, Employee emp, CancellationToken ct)
    {
        // 1. Chuyển các hợp đồng đang active trước đó của nhân sự thành EXPIRED
        var prevActiveContracts = await _db.LaborContracts
            .Where(c => c.EmployeeId == emp.Id && c.Id != contract.Id && c.Status == "ACTIVE")
            .ToListAsync(ct);
        foreach (var c in prevActiveContracts)
        {
            c.Status = "EXPIRED";
        }

        // 2. Nếu là HĐ chính thức (FIXED_1Y, FIXED_3Y, INDEFINITE), cập nhật trạng thái nhân viên
        bool isOfficial = contract.ContractType is "FIXED_1Y" or "FIXED_3Y" or "INDEFINITE";
        if (isOfficial && emp.EmploymentStatus != "OFFICIAL")
        {
            emp.EmploymentStatus = "OFFICIAL";
        }

        // 3. Ghi nhận sự kiện vào quá trình công tác CareerHistories
        _db.CareerHistories.Add(new CareerHistory
        {
            EmployeeId = emp.Id,
            EventType = isOfficial ? "PROMOTION" : (contract.ContractType == "PROBATION" ? "ONBOARDING" : "SALARY_CHANGE"),
            EffectiveDate = contract.EffectiveDate,
            ToCompanyId = emp.CompanyId,
            ToPositionTitle = emp.PositionTitle,
            NewSalary = null,
            DecisionNumber = contract.ContractNumber,
            Description = $"Ký kết/kích hoạt hợp đồng {contract.ContractType} số {contract.ContractNumber}",
            CreatedByUserId = _access.User.UserId(),
            CreatedAt = DateTime.UtcNow
        });

        // 4. Kiểm tra BHXH: Nếu chưa có sổ BHXH hoặc chưa tham gia, tự động gợi ý Báo tăng BHXH (INCREASE)
        var insurance = await _db.SocialInsurances.FirstOrDefaultAsync(s => s.EmployeeId == emp.Id, ct);
        if (insurance == null)
        {
            insurance = new SocialInsurance
            {
                EmployeeId = emp.Id,
                CurrentInsuredSalary = contract.BaseSalary,
                IsParticipating = true,
                BookStatus = "COMPANY_HOLDING",
                UpdatedAt = DateTime.UtcNow
            };
            _db.SocialInsurances.Add(insurance);

            _db.InsuranceHistories.Add(new InsuranceHistory
            {
                EmployeeId = emp.Id,
                ChangeType = "INCREASE",
                EffectiveMonth = contract.EffectiveDate.ToString("yyyy-MM"),
                SalaryAmount = contract.BaseSalary,
                Reason = $"Ký hợp đồng {contract.ContractType} - Báo tăng BHXH mới",
                Status = "SUGGESTED",
                CreatedAt = DateTime.UtcNow
            });
        }
        else if (!insurance.IsParticipating)
        {
            insurance.IsParticipating = true;
            insurance.CurrentInsuredSalary = contract.BaseSalary;
            insurance.UpdatedAt = DateTime.UtcNow;

            _db.InsuranceHistories.Add(new InsuranceHistory
            {
                EmployeeId = emp.Id,
                ChangeType = "INCREASE",
                EffectiveMonth = contract.EffectiveDate.ToString("yyyy-MM"),
                SalaryAmount = contract.BaseSalary,
                Reason = $"Ký hợp đồng {contract.ContractType} - Báo tăng tham gia lại BHXH",
                Status = "SUGGESTED",
                CreatedAt = DateTime.UtcNow
            });
        }
        else if (insurance.CurrentInsuredSalary != contract.BaseSalary)
        {
            // Điều chỉnh mức đóng BHXH
            _db.InsuranceHistories.Add(new InsuranceHistory
            {
                EmployeeId = emp.Id,
                ChangeType = "SALARY_ADJUST",
                EffectiveMonth = contract.EffectiveDate.ToString("yyyy-MM"),
                SalaryAmount = contract.BaseSalary,
                Reason = $"Điều chỉnh lương đóng BHXH theo HĐ {contract.ContractNumber} từ {insurance.CurrentInsuredSalary:N0} lên {contract.BaseSalary:N0}",
                Status = "SUGGESTED",
                CreatedAt = DateTime.UtcNow
            });
            insurance.CurrentInsuredSalary = contract.BaseSalary;
            insurance.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(ct);
    }
}