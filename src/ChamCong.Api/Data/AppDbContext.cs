using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Company> Companies => Set<Company>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserCompany> UserCompanies => Set<UserCompany>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<JobPosition> JobPositions => Set<JobPosition>();
    public DbSet<EmployeeGroup> EmployeeGroups => Set<EmployeeGroup>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<AttendanceCode> AttendanceCodes => Set<AttendanceCode>();
    public DbSet<ParameterValue> ParameterValues => Set<ParameterValue>();
    public DbSet<CalendarDayEntity> CalendarDays => Set<CalendarDayEntity>();
    public DbSet<Period> Periods => Set<Period>();
    public DbSet<ImportBatch> ImportBatches => Set<ImportBatch>();
    public DbSet<RawPunch> RawPunches => Set<RawPunch>();
    public DbSet<LeaveRequest> LeaveRequests => Set<LeaveRequest>();
    public DbSet<DayResult> DayResults => Set<DayResult>();
    public DbSet<DayResultManualBackup> DayResultManualBackups => Set<DayResultManualBackup>();
    public DbSet<PeriodNote> PeriodNotes => Set<PeriodNote>();
    public DbSet<LeaveFund> LeaveFunds => Set<LeaveFund>();
    public DbSet<LeaveLedgerEntry> LeaveLedger => Set<LeaveLedgerEntry>();
    public DbSet<LeaveAnnualReset> LeaveAnnualResets => Set<LeaveAnnualReset>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ExportHistory> ExportHistory => Set<ExportHistory>();

    // --- PHASE 2 DBSETS ---
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<HrBranchScope> HrBranchScopes => Set<HrBranchScope>();
    public DbSet<EmployeeDevice> EmployeeDevices => Set<EmployeeDevice>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<EmployeeBranchAssignment> EmployeeBranchAssignments => Set<EmployeeBranchAssignment>();
    public DbSet<BranchLocation> BranchLocations => Set<BranchLocation>();
    public DbSet<BranchNetwork> BranchNetworks => Set<BranchNetwork>();
    public DbSet<WebAttendanceLog> WebAttendanceLogs => Set<WebAttendanceLog>();
    public DbSet<DailyPunchSummary> DailyPunchSummaries => Set<DailyPunchSummary>();
    public DbSet<TimeAdjustment> TimeAdjustments => Set<TimeAdjustment>();
    public DbSet<EmployeeRequest> EmployeeRequests => Set<EmployeeRequest>();
    public DbSet<RequestAttachment> RequestAttachments => Set<RequestAttachment>();
    public DbSet<TimesheetPublication> TimesheetPublications => Set<TimesheetPublication>();
    public DbSet<TimesheetPublishedLine> TimesheetPublishedLines => Set<TimesheetPublishedLine>();
    public DbSet<TimesheetDispute> TimesheetDisputes => Set<TimesheetDispute>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<HrAlert> HrAlerts => Set<HrAlert>();
    public DbSet<SecurityAuditLog> SecurityAuditLogs => Set<SecurityAuditLog>();
    public DbSet<PlatformSetting> PlatformSettings => Set<PlatformSetting>();
    public DbSet<WorkSchedule> WorkSchedules => Set<WorkSchedule>();

    // --- HRM EXPANSION DBSETS ---
    public DbSet<Candidate> Candidates => Set<Candidate>();
    public DbSet<CandidateInterview> CandidateInterviews => Set<CandidateInterview>();
    public DbSet<CandidateInterviewScore> CandidateInterviewScores => Set<CandidateInterviewScore>();
    public DbSet<EmployeeProfile> EmployeeProfiles => Set<EmployeeProfile>();
    public DbSet<EmployeeDependent> EmployeeDependents => Set<EmployeeDependent>();
    public DbSet<LaborContract> LaborContracts => Set<LaborContract>();
    public DbSet<SocialInsurance> SocialInsurances => Set<SocialInsurance>();
    public DbSet<InsuranceHistory> InsuranceHistories => Set<InsuranceHistory>();
    public DbSet<CareerHistory> CareerHistories => Set<CareerHistory>();
    public DbSet<OffboardingRequest> OffboardingRequests => Set<OffboardingRequest>();
    public DbSet<OffboardingChecklist> OffboardingChecklists => Set<OffboardingChecklist>();
    public DbSet<OffboardingTemplateSetting> OffboardingTemplateSettings => Set<OffboardingTemplateSetting>();
    public DbSet<OffboardingChecklistTemplateItem> OffboardingChecklistTemplateItems => Set<OffboardingChecklistTemplateItem>();
    public DbSet<OffboardingChecklistAttachment> OffboardingChecklistAttachments => Set<OffboardingChecklistAttachment>();
    public DbSet<DailyWorkLog> DailyWorkLogs => Set<DailyWorkLog>();
    public DbSet<PositionRequirementProfile> PositionRequirementProfiles => Set<PositionRequirementProfile>();
    public DbSet<PositionRequirementItem> PositionRequirementItems => Set<PositionRequirementItem>();

    // --- PHASE II: WORK MANAGEMENT DBSETS ---
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectDepartment> ProjectDepartments => Set<ProjectDepartment>();
    public DbSet<ProjectDeliverable> ProjectDeliverables => Set<ProjectDeliverable>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<TaskChecklistItem> TaskChecklists => Set<TaskChecklistItem>();
    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<AssetHistory> AssetHistories => Set<AssetHistory>();

    // --- TRAINING & QUIZ SYSTEM ---
    public DbSet<TrainingDocument> TrainingDocuments => Set<TrainingDocument>();
    public DbSet<TrainingDocumentTarget> TrainingDocumentTargets => Set<TrainingDocumentTarget>();
    public DbSet<TrainingQuestion> TrainingQuestions => Set<TrainingQuestion>();
    public DbSet<TrainingQuestionTarget> TrainingQuestionTargets => Set<TrainingQuestionTarget>();
    public DbSet<TrainingDocumentView> TrainingDocumentViews => Set<TrainingDocumentView>();
    public DbSet<TrainingQuizResult> TrainingQuizResults => Set<TrainingQuizResult>();

    // --- DYNAMIC FORM TEMPLATES & SUBMISSIONS ---
    public DbSet<FormTemplate> FormTemplates => Set<FormTemplate>();
    public DbSet<FormSubmission> FormSubmissions => Set<FormSubmission>();
    public DbSet<FormSubmissionAttachment> FormSubmissionAttachments => Set<FormSubmissionAttachment>();

    // --- RECURRING SERVICES & FIXED EXPENSES ---
    public DbSet<RecurringService> RecurringServices => Set<RecurringService>();
    public DbSet<RecurringServiceManager> RecurringServiceManagers => Set<RecurringServiceManager>();
    public DbSet<RecurringServicePaymentLog> RecurringServicePaymentLogs => Set<RecurringServicePaymentLog>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Lược đồ do db/schema.sql quản lý (tương thích SQL Server 2008), EF chỉ ánh xạ.
        b.Entity<Company>().ToTable("Companies");
        b.Entity<User>().ToTable("Users").HasMany(u => u.Companies).WithOne().HasForeignKey(x => x.UserId);
        b.Entity<UserCompany>().ToTable("UserCompanies").HasKey(x => new { x.UserId, x.CompanyId });
        b.Entity<Department>(e =>
        {
            e.ToTable("Departments");
            e.Property(x => x.IsManagementDepartment).HasDefaultValue(false);
        });
        b.Entity<JobPosition>(e =>
        {
            e.ToTable("JobPositions");
            e.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.DepartmentId, x.Title }).IsUnique();
            e.Property(x => x.Code).HasMaxLength(50);
            e.Property(x => x.Title).HasMaxLength(150);
            e.Property(x => x.HeadcountQuota).HasDefaultValue(1);
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.ParentPositionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<EmployeeGroup>().ToTable("EmployeeGroups");
        b.Entity<Employee>(e =>
        {
            e.ToTable("Employees");
            e.Property(x => x.StartDate).HasColumnType("date");
            e.Property(x => x.EndDate).HasColumnType("date");
            e.Property(x => x.EmployeeType).HasMaxLength(20).HasDefaultValue("STANDARD");
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AttendanceCode>(e =>
        {
            e.ToTable("AttendanceCodes");
            foreach (var p in new[] { "WorkValue", "HolidayValue", "AnnualLeaveValue", "PaidLeaveValue", "FundDeduct" })
                e.Property(p).HasColumnType("decimal(4,2)");
        });
        b.Entity<ParameterValue>(e =>
        {
            e.ToTable("ParameterValues");
            e.Property(x => x.EffectiveFrom).HasColumnType("date");
        });
        b.Entity<CalendarDayEntity>(e =>
        {
            e.ToTable("CalendarDays");
            e.Property(x => x.Date).HasColumnType("date");
        });
        b.Entity<Period>(e =>
        {
            e.ToTable("Periods");
            e.Property(x => x.FromDate).HasColumnType("date");
            e.Property(x => x.ToDate).HasColumnType("date");
            e.Property(x => x.StandardDays).HasColumnType("decimal(5,2)");
            e.Property(x => x.Status).HasConversion<byte>();
        });
        b.Entity<ImportBatch>().ToTable("ImportBatches");
        b.Entity<RawPunch>(e =>
        {
            e.ToTable("RawPunches");
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.InTime).HasMaxLength(20);
            e.Property(x => x.OutTime).HasMaxLength(20);
        });
        b.Entity<LeaveRequest>(e =>
        {
            e.ToTable("LeaveRequests");
            e.Property(x => x.Date).HasColumnType("date");
        });
        b.Entity<DayResult>(e =>
        {
            e.ToTable("DayResults");
            e.Property(x => x.Date).HasColumnType("date");
            e.Property(x => x.PaidValue).HasColumnType("decimal(4,2)");
            e.Property(x => x.InTime).HasMaxLength(20);
            e.Property(x => x.OutTime).HasMaxLength(20);
        });
        b.Entity<DayResultManualBackup>(e =>
        {
            e.ToTable("DayResultManualBackups");
            e.Property(x => x.Date).HasColumnType("date");
            e.Property(x => x.PaidValue).HasColumnType("decimal(4,2)");
        });
        b.Entity<PeriodNote>().ToTable("PeriodNotes").HasKey(x => new { x.PeriodId, x.EmployeeId });
        b.Entity<LeaveFund>(e =>
        {
            e.ToTable("LeaveFunds");
            e.Property(x => x.AnnualOpening).HasColumnType("decimal(5,2)");
            e.Property(x => x.CarryOpening).HasColumnType("decimal(5,2)");
            e.Property(x => x.CompOpening).HasColumnType("decimal(5,2)");
        });
        b.Entity<LeaveLedgerEntry>(e =>
        {
            e.ToTable("LeaveLedger");
            e.Property(x => x.Date).HasColumnType("date");
            e.Property(x => x.Amount).HasColumnType("decimal(5,2)");
        });
        b.Entity<LeaveAnnualReset>(e =>
        {
            e.ToTable("LeaveAnnualResets");
            e.Property(x => x.CapDays).HasColumnType("decimal(5,2)");
            e.Property(x => x.TotalDeductedDays).HasColumnType("decimal(8,2)");
            e.Property(x => x.ResetBy).HasMaxLength(100);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.CompanyId, x.Year }).IsUnique();
        });
        b.Entity<AuditLog>().ToTable("AuditLogs");
        b.Entity<ExportHistory>(e =>
        {
            e.ToTable("ExportHistory");
            e.Property(x => x.PeriodStatus).HasConversion<byte>();
        });

        // --- PHASE 2 TABLE MAPPINGS ---
        b.Entity<UserRole>().ToTable("UserRoles").HasKey(x => new { x.UserId, x.RoleCode });
        b.Entity<HrBranchScope>(e =>
        {
            e.ToTable("HrBranchScopes").HasKey(x => new { x.UserId, x.BranchCode, x.FromDate });
            e.Property(x => x.FromDate).HasColumnType("date");
            e.Property(x => x.ToDate).HasColumnType("date");
        });
        b.Entity<EmployeeDevice>(e =>
        {
            e.ToTable("EmployeeDevices").HasKey(x => x.DeviceBindingId);
            // Cột FingerprintHash trong SQL Server là CHAR(64) nên luôn bị pad khoảng trắng ở cuối -> tự động Trim khi đọc/ghi
            e.Property(x => x.FingerprintHash).HasConversion(
                v => string.IsNullOrWhiteSpace(v) ? null : v.Trim(),
                v => string.IsNullOrWhiteSpace(v) ? null : v.Trim());
            e.Property(x => x.RequestedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.DecidedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.LastUsedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<RefreshToken>(e =>
        {
            e.ToTable("RefreshTokens").HasKey(x => x.TokenId);
            e.Property(x => x.ExpiresAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.RevokedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<EmployeeBranchAssignment>(e =>
        {
            e.ToTable("EmployeeBranchAssignments").HasKey(x => x.AssignmentId);
            e.Property(x => x.FromDate).HasColumnType("date");
            e.Property(x => x.ToDate).HasColumnType("date");
        });
        b.Entity<BranchLocation>(e =>
        {
            e.ToTable("BranchLocations").HasKey(x => x.LocationId);
            e.Property(x => x.Latitude).HasColumnType("decimal(10,7)");
            e.Property(x => x.Longitude).HasColumnType("decimal(10,7)");
        });
        b.Entity<BranchNetwork>(e =>
        {
            e.ToTable("BranchNetworks").HasKey(x => x.NetworkId);
            e.Property(x => x.ValidFrom).HasColumnType("date");
            e.Property(x => x.ValidTo).HasColumnType("date");
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<WebAttendanceLog>(e =>
        {
            e.ToTable("WebAttendanceLogs").HasKey(x => x.WebLogId);
            e.Property(x => x.CheckTimeUtc).HasColumnType("datetime2(3)");
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.Latitude).HasColumnType("decimal(10,7)");
            e.Property(x => x.Longitude).HasColumnType("decimal(10,7)");
            e.Property(x => x.GpsAccuracyMeters).HasColumnType("decimal(7,2)");
            e.Property(x => x.DistanceMeters).HasColumnType("decimal(9,2)");
            e.Property(x => x.ReviewedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<DailyPunchSummary>(e =>
        {
            e.ToTable("DailyPunchSummary").HasKey(x => new { x.CompanyId, x.EmployeeCode, x.WorkDate });
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.InTime).HasColumnType("time(0)");
            e.Property(x => x.OutTime).HasColumnType("time(0)");
            e.Property(x => x.BuiltAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<TimeAdjustment>(e =>
        {
            e.ToTable("TimeAdjustments").HasKey(x => x.AdjustmentId);
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.AdjInTime).HasColumnType("time(0)");
            e.Property(x => x.AdjOutTime).HasColumnType("time(0)");
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<EmployeeRequest>(e =>
        {
            e.ToTable("EmployeeRequests").HasKey(x => x.RequestId);
            e.Property(x => x.FromDate).HasColumnType("date");
            e.Property(x => x.ToDate).HasColumnType("date");
            e.Property(x => x.DaysRequested).HasColumnType("decimal(4,1)");
            e.Property(x => x.ActualTimeIn).HasColumnType("time(0)");
            e.Property(x => x.ActualTimeOut).HasColumnType("time(0)");
            e.Property(x => x.HRDecidedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.CancelledAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.UpdatedAtUtc).HasColumnType("datetime2(0)");
            e.HasMany(x => x.Attachments).WithOne().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<RequestAttachment>(e =>
        {
            e.ToTable("RequestAttachments").HasKey(x => x.AttachmentId);
            e.Property(x => x.UploadedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<TimesheetPublication>(e =>
        {
            e.ToTable("TimesheetPublications").HasKey(x => x.PublicationId);
            e.Property(x => x.PublishedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.RetractedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<TimesheetPublishedLine>(e =>
        {
            e.ToTable("TimesheetPublishedLines").HasKey(x => x.LineId);
            e.Property(x => x.WorkDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.HolidayDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.AnnualLeaveDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.PaidLeaveDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.UnpaidLeaveDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.PaidDays).HasColumnType("decimal(5,1)");
            e.Property(x => x.LeaveBalanceAfter).HasColumnType("decimal(5,1)");
        });
        b.Entity<TimesheetDispute>(e =>
        {
            e.ToTable("TimesheetDisputes").HasKey(x => x.DisputeId);
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.ResolvedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<Notification>(e =>
        {
            e.ToTable("Notifications").HasKey(x => x.NotificationId);
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<HrAlert>(e =>
        {
            e.ToTable("HrAlerts").HasKey(x => x.AlertId);
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.AckedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<SecurityAuditLog>(e =>
        {
            e.ToTable("SecurityAuditLog").HasKey(x => x.LogId);
            e.Property(x => x.CreatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<PlatformSetting>(e =>
        {
            e.ToTable("PlatformSettings").HasKey(x => x.SettingKey);
            e.Property(x => x.SettingKey).HasMaxLength(50);
            e.Property(x => x.UpdatedAtUtc).HasColumnType("datetime2(0)");
        });
        b.Entity<WorkSchedule>(e =>
        {
            e.ToTable("WorkSchedules").HasKey(x => x.ScheduleId);
            e.Property(x => x.WorkDate).HasColumnType("date");
            e.Property(x => x.EmployeeCode).HasMaxLength(30);
            e.Property(x => x.ShiftCode).HasMaxLength(20);
            e.Property(x => x.StartTime).HasMaxLength(10);
            e.Property(x => x.EndTime).HasMaxLength(10);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.RegisteredBy).HasMaxLength(50);
            e.Property(x => x.RegisteredAtUtc).HasColumnType("datetime2(0)");
        });

        // HRM Tables mapping
        b.Entity<Candidate>(e =>
        {
            e.ToTable("Candidates");
            e.Property(x => x.ExpectedSalary).HasColumnType("decimal(18,2)");
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.PositionId);
        });
        b.Entity<CandidateInterview>(e =>
        {
            e.ToTable("CandidateInterviews");
            e.Property(x => x.Score).HasColumnType("decimal(4,2)");
            e.HasOne<Candidate>().WithMany().HasForeignKey(x => x.CandidateId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CandidateInterviewScore>(e =>
        {
            e.ToTable("CandidateInterviewScores");
            e.Property(x => x.CriterionTitle).HasMaxLength(250);
            e.Property(x => x.Score).HasColumnType("decimal(4,2)");
            e.HasOne(x => x.Interview).WithMany(x => x.Criteria).HasForeignKey(x => x.InterviewId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<PositionRequirementItem>().WithMany().HasForeignKey(x => x.RequirementItemId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<EmployeeProfile>(e =>
        {
            e.ToTable("EmployeeProfiles");
            e.HasKey(x => x.EmployeeId);
        });
        b.Entity<EmployeeDependent>().ToTable("EmployeeDependents");
        b.Entity<LaborContract>(e =>
        {
            e.ToTable("LaborContracts");
            e.Property(x => x.BaseSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.AllowanceTotal).HasColumnType("decimal(18,2)");
        });
        b.Entity<SocialInsurance>(e =>
        {
            e.ToTable("SocialInsurances");
            e.HasKey(x => x.EmployeeId);
            e.Property(x => x.CurrentInsuredSalary).HasColumnType("decimal(18,2)");
        });
        b.Entity<InsuranceHistory>(e =>
        {
            e.ToTable("InsuranceHistories");
            e.Property(x => x.SalaryAmount).HasColumnType("decimal(18,2)");
        });
        b.Entity<CareerHistory>(e =>
        {
            e.ToTable("CareerHistories");
            e.Property(x => x.OldSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.NewSalary).HasColumnType("decimal(18,2)");
        });
        b.Entity<OffboardingRequest>(e =>
        {
            e.ToTable("OffboardingRequests");
            e.Property(x => x.Reason).HasMaxLength(500);
        });
        b.Entity<OffboardingChecklist>(e =>
        {
            e.ToTable("OffboardingChecklists");
            e.Property(x => x.Category).HasMaxLength(50);
            e.Property(x => x.CategoryLabel).HasMaxLength(120);
            e.Property(x => x.ItemName).HasMaxLength(250);
            e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.HandoverNote).HasMaxLength(500);
            e.Property(x => x.Note).HasMaxLength(500);
        });
        b.Entity<OffboardingTemplateSetting>(e =>
        {
            e.ToTable("OffboardingTemplateSettings");
            e.HasKey(x => x.CompanyId);
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OffboardingChecklistTemplateItem>(e =>
        {
            e.ToTable("OffboardingChecklistTemplateItems");
            e.Property(x => x.Category).HasMaxLength(50);
            e.Property(x => x.CategoryLabel).HasMaxLength(120);
            e.Property(x => x.ItemName).HasMaxLength(250);
            e.Property(x => x.Description).HasMaxLength(500);
            e.HasIndex(x => new { x.CompanyId, x.SortOrder });
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OffboardingChecklistAttachment>(e =>
        {
            e.ToTable("OffboardingChecklistAttachments");
            e.Property(x => x.AttachmentType).HasMaxLength(10);
            e.Property(x => x.FileName).HasMaxLength(260);
            e.Property(x => x.AttachmentUrl).HasMaxLength(1000);
            e.Property(x => x.StoredFileName).HasMaxLength(260);
            e.Property(x => x.MimeType).HasMaxLength(120);
            e.HasIndex(x => x.ChecklistItemId);
            e.HasIndex(x => x.OffboardingId);
            e.HasOne<OffboardingChecklist>().WithMany().HasForeignKey(x => x.ChecklistItemId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<DailyWorkLog>(e =>
        {
            e.ToTable("DailyWorkLogs");
            e.Property(x => x.WorkDate).HasColumnType("date");
        });
        b.Entity<PositionRequirementProfile>(e =>
        {
            e.ToTable("PositionRequirementProfiles");
            e.HasIndex(x => new { x.CompanyId, x.DepartmentId, x.PositionId }).IsUnique();
            e.Property(x => x.Summary).HasMaxLength(500);
            e.Property(x => x.HiringSkills).HasMaxLength(1000);
            e.Property(x => x.UpdatedAt).HasColumnType("datetime2(7)");
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PositionRequirementItem>(e =>
        {
            e.ToTable("PositionRequirementItems");
            e.Property(x => x.RequirementTitle).HasMaxLength(250);
            e.Property(x => x.ExpectedOutcome).HasMaxLength(500);
            e.Property(x => x.Frequency).HasMaxLength(20).HasDefaultValue("DAILY");
            e.Property(x => x.PriorityLevel).HasMaxLength(20).HasDefaultValue("CORE");
            e.Property(x => x.DefaultChecklistJson).HasColumnType("nvarchar(max)");
            e.HasOne(x => x.Profile).WithMany(x => x.Items).HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        });

        // --- PHASE II: WORK MANAGEMENT TABLE MAPPINGS ---
        b.Entity<Project>(e =>
        {
            e.ToTable("Projects");
            e.Property(x => x.StartDate).HasColumnType("date");
            e.Property(x => x.DueDate).HasColumnType("date");
            e.Property(x => x.ProgressPercent).HasColumnType("decimal(5,2)");
            e.Property(x => x.DirectorApprovedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.Objectives).HasMaxLength(2000);
            e.Property(x => x.ExpectedBenefits).HasMaxLength(2000);
            e.Property(x => x.ActualOutcomes).HasMaxLength(2000);
            e.Property(x => x.CompletionRating).HasMaxLength(30);
            e.Property(x => x.EvaluationNotes).HasMaxLength(2000);
            e.Property(x => x.EvaluatedAtUtc).HasColumnType("datetime2(0)");
            e.Property(x => x.CompletedAtUtc).HasColumnType("datetime2(0)");
            e.HasOne<User>().WithMany().HasForeignKey(x => x.EvaluatedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ProjectDepartment>(e =>
        {
            e.ToTable("ProjectDepartments");
            e.HasKey(x => new { x.ProjectId, x.DepartmentId });
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ProjectDeliverable>(e =>
        {
            e.ToTable("ProjectDeliverables");
            e.Property(x => x.DueDate).HasColumnType("date");
            e.Property(x => x.Title).HasMaxLength(250);
            e.Property(x => x.Status).HasMaxLength(30).HasDefaultValue("IN_PROGRESS");
            e.Property(x => x.EvidenceFileUrl).HasMaxLength(500);
            e.Property(x => x.DirectorNote).HasMaxLength(500);
            e.Property(x => x.ApprovedAt).HasColumnType("datetime2(7)");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.LeadEmployeeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PositionRequirementItem>().WithMany().HasForeignKey(x => x.RequirementItemId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.ApprovedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TaskItem>(e =>
        {
            e.ToTable("Tasks");
            e.Property(x => x.AttachmentType).HasMaxLength(10);
            e.Property(x => x.AttachmentName).HasMaxLength(255);
            e.Property(x => x.AttachmentUrl).HasMaxLength(1000);
            e.Property(x => x.AttachmentStoredFileName).HasMaxLength(100);
            e.Property(x => x.TodayFocusDate).HasColumnType("date");
            e.Property(x => x.TodayFocusNote).HasMaxLength(500);
            e.Property(x => x.TodayMarkedAt).HasColumnType("datetime2(0)");
            e.HasOne<ProjectDeliverable>().WithMany().HasForeignKey(x => x.DeliverableId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PositionRequirementItem>().WithMany().HasForeignKey(x => x.RequirementItemId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TaskChecklistItem>(e =>
        {
            e.ToTable("TaskChecklists");
        });

        b.Entity<Asset>(e =>
        {
            e.ToTable("Assets");
            e.HasIndex(x => x.AssetCode).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.Status });
            e.Property(x => x.AssetCode).HasMaxLength(50);
            e.Property(x => x.AssetName).HasMaxLength(200);
            e.Property(x => x.Category).HasMaxLength(30);
            e.Property(x => x.IdentifierInfo).HasMaxLength(200);
            e.Property(x => x.Specifications).HasMaxLength(500);
            e.Property(x => x.WarrantyUntil).HasColumnType("date");
            e.Property(x => x.Status).HasMaxLength(30).HasDefaultValue("AVAILABLE");
            e.Property(x => x.AssignedDate).HasColumnType("date");
            e.Property(x => x.ConditionNote).HasMaxLength(500);
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.CurrentEmployeeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.CurrentDepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<AssetHistory>(e =>
        {
            e.ToTable("AssetHistories");
            e.HasIndex(x => new { x.AssetId, x.ActionDate });
            e.Property(x => x.ActionType).HasMaxLength(30);
            e.Property(x => x.ConditionNote).HasMaxLength(500);
            e.Property(x => x.HandoverFileUrl).HasMaxLength(500);
            e.Property(x => x.RepairCost).HasColumnType("decimal(18,2)");
            e.Property(x => x.RepairVendor).HasMaxLength(200);
            e.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.PerformedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TrainingDocument>(e =>
        {
            e.ToTable("TrainingDocuments");
            e.Property(x => x.Title).HasMaxLength(250);
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.Category).HasMaxLength(50).HasDefaultValue("SOP");
            e.Property(x => x.FileUrl).HasMaxLength(500);
            e.Property(x => x.FileType).HasMaxLength(20).HasDefaultValue("PDF");
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.UpdatedAt).HasColumnType("datetime2(7)");
            e.HasIndex(x => x.CompanyId);
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TrainingDocumentTarget>(e =>
        {
            e.ToTable("TrainingDocumentTargets");
            e.HasIndex(x => x.DocumentId);
            e.HasIndex(x => new { x.DepartmentId, x.PositionId });
            e.HasOne<TrainingDocument>().WithMany(d => d.Targets).HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TrainingQuestion>(e =>
        {
            e.ToTable("TrainingQuestions");
            e.Property(x => x.QuestionText).HasMaxLength(1000);
            e.Property(x => x.CorrectOptionKey).HasMaxLength(10);
            e.Property(x => x.Explanation).HasMaxLength(500);
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.HasIndex(x => new { x.CompanyId, x.IsActive });
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<TrainingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<TrainingQuestionTarget>(e =>
        {
            e.ToTable("TrainingQuestionTargets");
            e.HasIndex(x => x.QuestionId);
            e.HasIndex(x => new { x.DepartmentId, x.PositionId });
            e.HasOne<TrainingQuestion>().WithMany(q => q.Targets).HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<JobPosition>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<TrainingDocumentView>(e =>
        {
            e.ToTable("TrainingDocumentViews");
            e.Property(x => x.FirstViewedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.LastViewedAt).HasColumnType("datetime2(7)");
            e.HasIndex(x => new { x.DocumentId, x.EmployeeId }).IsUnique();
            e.HasOne<TrainingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<TrainingQuizResult>(e =>
        {
            e.ToTable("TrainingQuizResults");
            e.Property(x => x.ScorePercent).HasColumnType("decimal(5,2)");
            e.Property(x => x.SubmittedAt).HasColumnType("datetime2(7)");
            e.HasIndex(x => x.EmployeeId).IsUnique();
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<FormTemplate>(e =>
        {
            e.ToTable("FormTemplates");
            e.HasIndex(x => new { x.CompanyId, x.FormCode }).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.IsActive });
            e.Property(x => x.FormCode).HasMaxLength(30);
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Category).HasMaxLength(50);
            e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.PaperSize).HasMaxLength(10).HasDefaultValue("A4");
            e.Property(x => x.Orientation).HasMaxLength(15).HasDefaultValue("PORTRAIT");
            e.Property(x => x.AttachmentGuide).HasMaxLength(300);
            e.Property(x => x.AllowedDepartmentIds).HasMaxLength(500);
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.UpdatedAt).HasColumnType("datetime2(7)");
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<FormSubmission>(e =>
        {
            e.ToTable("FormSubmissions");
            e.HasIndex(x => x.SubmissionCode).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.CreatedAt });
            e.HasIndex(x => new { x.EmployeeId, x.CreatedAt });
            e.HasIndex(x => new { x.TemplateId, x.Status });
            e.Property(x => x.SubmissionCode).HasMaxLength(50);
            e.Property(x => x.Title).HasMaxLength(250);
            e.Property(x => x.TotalAmount).HasColumnType("decimal(18,2)");
            e.Property(x => x.Status).HasMaxLength(30).HasDefaultValue("PRINTED_PENDING");
            e.Property(x => x.SignedPhotoUrl).HasMaxLength(500);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.ConfirmedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<FormTemplate>().WithMany().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<FormSubmissionAttachment>(e =>
        {
            e.ToTable("FormSubmissionAttachments");
            e.HasIndex(x => x.SubmissionId);
            e.Property(x => x.FileName).HasMaxLength(250);
            e.Property(x => x.FileUrl).HasMaxLength(500);
            e.Property(x => x.FileType).HasMaxLength(20);
            e.Property(x => x.UploadedAt).HasColumnType("datetime2(7)");
            e.HasOne<FormSubmission>().WithMany(s => s.Attachments).HasForeignKey(x => x.SubmissionId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<RecurringService>(e =>
        {
            e.ToTable("RecurringServices");
            e.HasIndex(x => new { x.CompanyId, x.Status, x.NextDueDate });
            e.HasIndex(x => new { x.OwnerEmployeeId, x.CompanyId });
            e.Property(x => x.ServiceCode).HasMaxLength(30);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.EntryType).HasMaxLength(20).HasDefaultValue("EXPENSE");
            e.Property(x => x.Category).HasMaxLength(40).HasDefaultValue("OTHER");
            e.Property(x => x.ProviderName).HasMaxLength(200);
            e.Property(x => x.ProviderContact).HasMaxLength(200);
            e.Property(x => x.AccountIdentifier).HasMaxLength(150);
            e.Property(x => x.Amount).HasColumnType("decimal(18,2)");
            e.Property(x => x.Currency).HasMaxLength(10).HasDefaultValue("VND");
            e.Property(x => x.BillingCycle).HasMaxLength(20).HasDefaultValue("MONTHLY");
            e.Property(x => x.NextDueDate).HasColumnType("date");
            e.Property(x => x.LastPaidDate).HasColumnType("date");
            e.Property(x => x.Status).HasMaxLength(20).HasDefaultValue("ACTIVE");
            e.Property(x => x.RecommendedFormCode).HasMaxLength(30).HasDefaultValue("DNTT");
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.Property(x => x.UpdatedAt).HasColumnType("datetime2(7)");
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.OwnerEmployeeId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<RecurringServiceManager>(e =>
        {
            e.ToTable("RecurringServiceManagers");
            e.HasIndex(x => new { x.ServiceId, x.EmployeeId }).IsUnique();
            e.HasIndex(x => x.EmployeeId);
            e.Property(x => x.ManagerRole).HasMaxLength(25).HasDefaultValue("CO_MANAGER");
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.HasOne<RecurringService>().WithMany(s => s.Managers).HasForeignKey(x => x.ServiceId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<RecurringServicePaymentLog>(e =>
        {
            e.ToTable("RecurringServicePaymentLogs");
            e.HasIndex(x => new { x.ServiceId, x.DueDate });
            e.Property(x => x.DueDate).HasColumnType("date");
            e.Property(x => x.PaidDate).HasColumnType("date");
            e.Property(x => x.Amount).HasColumnType("decimal(18,2)");
            e.Property(x => x.Status).HasMaxLength(25).HasDefaultValue("PAID");
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.CreatedAt).HasColumnType("datetime2(7)");
            e.HasOne<RecurringService>().WithMany(s => s.PaymentLogs).HasForeignKey(x => x.ServiceId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<FormSubmission>().WithMany().HasForeignKey(x => x.FormSubmissionId).OnDelete(DeleteBehavior.SetNull);
        });

        foreach (var entity in b.Model.GetEntityTypes())
            foreach (var prop in entity.GetProperties().Where(p => p.ClrType == typeof(DateTime) || p.ClrType == typeof(DateTime?)))
                if (prop.GetColumnType() == null) prop.SetColumnType("datetime");
    }
}
