namespace ChamCong.Api.Data;

// =========================================================================
// SUPERBRAIN HRM ENTERPRISE - ENTITY MODELS (11 TABLES)
// =========================================================================

public class Candidate
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int? PositionId { get; set; }
    public string? PositionTitle { get; set; }
    public string FullName { get; set; } = "";
    public string Phone { get; set; } = "";
    public string? Email { get; set; }
    public string? Gender { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? Source { get; set; }
    public string? CvFilePath { get; set; }
    public decimal? ExpectedSalary { get; set; }
    public string PipelineStage { get; set; } = "NEW"; // NEW, SCREENING, INTERVIEW_1, INTERVIEW_2, OFFER, HIRED, REJECTED, TALENT_POOL
    public string? Tags { get; set; }
    public int? ConvertedEmployeeId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public class CandidateInterview
{
    public int Id { get; set; }
    public int CandidateId { get; set; }
    public int RoundNumber { get; set; } = 1;
    public int? InterviewerUserId { get; set; }
    public DateTime ScheduledAt { get; set; }
    public decimal? Score { get; set; }
    public string? Feedback { get; set; }
    public string Result { get; set; } = "PENDING"; // PASS, FAIL, PENDING
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<CandidateInterviewScore> Criteria { get; set; } = new();
}

public class CandidateInterviewScore
{
    public int Id { get; set; }
    public int InterviewId { get; set; }
    public int? RequirementItemId { get; set; }
    public string CriterionTitle { get; set; } = "";
    public decimal Score { get; set; }
    public string? Feedback { get; set; }
    public CandidateInterview? Interview { get; set; }
}

public class EmployeeProfile
{
    public int EmployeeId { get; set; }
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
    public string? CertificatesJson { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class EmployeeDependent
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string FullName { get; set; } = "";
    public string Relationship { get; set; } = "";
    public DateTime? DateOfBirth { get; set; }
    public string? IdentityOrBirthCertNo { get; set; }
    public string? TaxCode { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? AttachmentUrl { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class LaborContract
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int? ParentContractId { get; set; }
    public string ContractNumber { get; set; } = "";
    public string ContractType { get; set; } = "PROBATION"; // PROBATION, FIXED_1Y, FIXED_3Y, INDEFINITE, COLLABORATOR, APPENDIX
    public DateTime SignDate { get; set; }
    public DateTime EffectiveDate { get; set; }
    public DateTime? ExpiryDate { get; set; }
    public decimal BaseSalary { get; set; }
    public decimal AllowanceTotal { get; set; }
    public string? AllowancesJson { get; set; }
    public string? ScanFileUrl { get; set; }
    public string Status { get; set; } = "ACTIVE"; // DRAFT, ACTIVE, EXPIRED, TERMINATED
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class SocialInsurance
{
    public int EmployeeId { get; set; }
    public string? SocialInsuranceNo { get; set; }
    public string? HealthInsuranceNo { get; set; }
    public string? HospitalCode { get; set; }
    public string? HospitalName { get; set; }
    public string BookStatus { get; set; } = "COMPANY_HOLDING"; // COMPANY_HOLDING, EMPLOYEE_HOLDING, MERGING, FINALIZED
    public decimal CurrentInsuredSalary { get; set; }
    public bool IsParticipating { get; set; } = true;
    public DateTime? UpdatedAt { get; set; }
}

public class InsuranceHistory
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string ChangeType { get; set; } = "INCREASE"; // INCREASE, DECREASE, SALARY_ADJUST, SICK_LEAVE, MATERNITY
    public string EffectiveMonth { get; set; } = ""; // YYYY-MM
    public decimal SalaryAmount { get; set; }
    public string? Reason { get; set; }
    public string Status { get; set; } = "APPROVED"; // SUGGESTED, SUBMITTED, APPROVED
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class CareerHistory
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string EventType { get; set; } = "ONBOARDING"; // ONBOARDING, TRANSFER, PROMOTION, SALARY_CHANGE, REWARD, DISCIPLINE, RESIGNATION
    public DateTime EffectiveDate { get; set; }
    public int? FromCompanyId { get; set; }
    public int? ToCompanyId { get; set; }
    public string? FromPositionTitle { get; set; }
    public string? ToPositionTitle { get; set; }
    public decimal? OldSalary { get; set; }
    public decimal? NewSalary { get; set; }
    public string? DecisionNumber { get; set; }
    public string? Description { get; set; }
    public string? AttachmentUrl { get; set; }
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class OffboardingRequest
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string ResignType { get; set; } = "VOLUNTARY"; // VOLUNTARY, TERMINATED, CONTRACT_EXPIRED
    public DateTime ExpectedLastWorkingDate { get; set; }
    public int? HandoverToEmployeeId { get; set; }
    public string? Reason { get; set; }
    public string Status { get; set; } = "IN_PROGRESS"; // IN_PROGRESS, READY_FOR_DIRECTOR, COMPLETED, CANCELLED
    public int? DirectorApprovedBy { get; set; }
    public DateTime? DirectorApprovedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class OffboardingChecklist
{
    public int Id { get; set; }
    public int OffboardingId { get; set; }
    public string Category { get; set; } = "PHYSICAL_ASSET"; // PHYSICAL_ASSET, DIGITAL_DATA, ONGOING_TASKS, INSURANCE_PAYROLL, CUSTOM_*
    public string? CategoryLabel { get; set; }
    public string ItemName { get; set; } = "";
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 1;
    public bool RequireAttachment { get; set; }
    public bool RequireHandoverConfirm { get; set; }
    public bool HandoverConfirmed { get; set; }
    public int? HandoverConfirmedByUserId { get; set; }
    public DateTime? HandoverConfirmedAt { get; set; }
    public string? HandoverNote { get; set; }
    public int? LinkedTaskId { get; set; }
    public int? LinkedAssetId { get; set; }
    public bool IsConfirmed { get; set; }
    public int? ConfirmedByUserId { get; set; }
    public DateTime? ConfirmedAt { get; set; }
    public string? Note { get; set; }
}

public class OffboardingTemplateSetting
{
    public int CompanyId { get; set; }
    public bool AutoIncludeOngoingTasks { get; set; } = true;
    public bool AutoIncludeAssignedAssets { get; set; } = true;
    public int? UpdatedByUserId { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class OffboardingChecklistTemplateItem
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public string Category { get; set; } = "PHYSICAL_ASSET";
    public string? CategoryLabel { get; set; }
    public string ItemName { get; set; } = "";
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 1;
    public bool RequireAttachment { get; set; }
    public bool RequireHandoverConfirm { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public class OffboardingChecklistAttachment
{
    public int Id { get; set; }
    public int ChecklistItemId { get; set; }
    public int OffboardingId { get; set; }
    public string AttachmentType { get; set; } = "FILE"; // FILE, LINK
    public string FileName { get; set; } = "";
    public string? AttachmentUrl { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? StoredFileName { get; set; }
    public long? FileSizeBytes { get; set; }
    public string? MimeType { get; set; }
    public int UploadedByUserId { get; set; }
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}

public class DailyWorkLog
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public DateTime WorkDate { get; set; }
    public string KeyTasks { get; set; } = "";
    public int ProgressPercent { get; set; }
    public string Status { get; set; } = "IN_PROGRESS"; // IN_PROGRESS, COMPLETED, BLOCKED
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public class PositionRequirementProfile
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int DepartmentId { get; set; }
    public int? PositionId { get; set; }
    public string? Summary { get; set; }
    public string? HiringSkills { get; set; }
    public bool IsActive { get; set; } = true;
    public int CreatedByUserId { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<PositionRequirementItem> Items { get; set; } = new();
}

public class PositionRequirementItem
{
    public int Id { get; set; }
    public int ProfileId { get; set; }
    public int SortOrder { get; set; } = 1;
    public string RequirementTitle { get; set; } = "";
    public string? ExpectedOutcome { get; set; }
    public string Frequency { get; set; } = "DAILY";
    public string PriorityLevel { get; set; } = "CORE";
    public bool RequireDeliverableFile { get; set; }
    public bool NeedDirectorApproval { get; set; }
    public string? DefaultChecklistJson { get; set; }
    public bool IsActive { get; set; } = true;
    public PositionRequirementProfile? Profile { get; set; }
}

// =========================================================================
// PHASE II: WORK MANAGEMENT (PROJECTS, TASKS, CHECKLISTS)
// =========================================================================

public class Project
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int? DepartmentId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public int OwnerEmployeeId { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime DueDate { get; set; }
    public decimal ProgressPercent { get; set; }
    public string Status { get; set; } = "PLANNING"; // PLANNING, ACTIVE, ON_HOLD, COMPLETED, CANCELLED
    public string Priority { get; set; } = "MEDIUM"; // LOW, MEDIUM, HIGH, CRITICAL
    public bool UseDeliverables { get; set; }
    public string? FinalDeliverableUrl { get; set; }
    public DateTime? DirectorApprovedAt { get; set; }
    public string? Objectives { get; set; }
    public string? ExpectedBenefits { get; set; }
    public string? ActualOutcomes { get; set; }
    public int? CompletionScore { get; set; }
    public string? CompletionRating { get; set; } // EXCEEDED, ACHIEVED, PARTIAL, NOT_ACHIEVED
    public string? EvaluationNotes { get; set; }
    public int? EvaluatedByUserId { get; set; }
    public DateTime? EvaluatedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ProjectDepartment
{
    public int ProjectId { get; set; }
    public int DepartmentId { get; set; }
}

public class ProjectDeliverable
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public int DepartmentId { get; set; }
    public int? RequirementItemId { get; set; }
    public string Title { get; set; } = "";
    public int LeadEmployeeId { get; set; }
    public DateTime DueDate { get; set; }
    public bool RequireEvidence { get; set; } = true;
    public string? EvidenceFileUrl { get; set; }
    public bool NeedDirectorApproval { get; set; } = true;
    public string Status { get; set; } = "IN_PROGRESS";
    public int ProgressPercent { get; set; }
    public int? ApprovedByUserId { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public string? DirectorNote { get; set; }
}

public class TaskItem
{
    public int Id { get; set; }
    public string TaskType { get; set; } = "TODO"; // PROJECT, RECURRING, TODO
    public int? ProjectId { get; set; }
    public int? DeliverableId { get; set; }
    public int? RequirementItemId { get; set; }
    public int CompanyId { get; set; }
    public int? DepartmentId { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public int AssigneeId { get; set; }
    public int? BackupAssigneeId { get; set; }
    public int AssignedByUserId { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime DueDate { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string Priority { get; set; } = "MEDIUM"; // LOW, MEDIUM, HIGH, URGENT
    public string Status { get; set; } = "TODO"; // BACKLOG, TODO, IN_PROGRESS, BLOCKED, DONE
    public string? BlockerReason { get; set; }
    public int ProgressPercent { get; set; }
    public string? RecurrenceRule { get; set; } // DAILY, WEEKLY:MON,WED,FRI, MONTHLY:25
    public bool IsTemplate { get; set; }
    public bool RequireAttachment { get; set; }
    public string? AttachmentType { get; set; }
    public string? AttachmentName { get; set; }
    public string? AttachmentUrl { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? AttachmentStoredFileName { get; set; }
    public DateTime? TodayFocusDate { get; set; }
    public string? TodayFocusNote { get; set; }
    public DateTime? TodayMarkedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class TaskChecklistItem
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public int StepOrder { get; set; } = 1;
    public string ItemTitle { get; set; } = "";
    public bool IsCompleted { get; set; }
    public int? CompletedByUserId { get; set; }
    public DateTime? CompletedAt { get; set; }
}

public class Asset
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public string AssetCode { get; set; } = "";
    public string AssetName { get; set; } = "";
    public string Category { get; set; } = "OTHER";
    public string? IdentifierInfo { get; set; }
    public string? Specifications { get; set; }
    public DateTime? WarrantyUntil { get; set; }
    public string Status { get; set; } = "AVAILABLE";
    public int? CurrentEmployeeId { get; set; }
    public int? CurrentDepartmentId { get; set; }
    public DateTime? AssignedDate { get; set; }
    public string? ConditionNote { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
}

public class AssetHistory
{
    public int Id { get; set; }
    public int AssetId { get; set; }
    public string ActionType { get; set; } = "";
    public int? EmployeeId { get; set; }
    public int? DepartmentId { get; set; }
    public DateTime ActionDate { get; set; } = DateTime.Now;
    public string? ConditionNote { get; set; }
    public string? HandoverFileUrl { get; set; }
    public decimal? RepairCost { get; set; }
    public string? RepairVendor { get; set; }
    public int PerformedByUserId { get; set; }
}

// =========================================================================
// TRAINING & QUIZ SYSTEM (6 TABLES)
// =========================================================================

public class TrainingDocument
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public string Category { get; set; } = "SOP"; // POLICY | SOP | SKILL | ONBOARDING
    public string FileUrl { get; set; } = "";
    public string FileType { get; set; } = "PDF"; // PDF | VIDEO | LINK | DOCX
    public bool IsMandatory { get; set; } = true;
    public int CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime UpdatedAt { get; set; } = DateTime.Now;
    public List<TrainingDocumentTarget> Targets { get; set; } = new();
}

public class TrainingDocumentTarget
{
    public int Id { get; set; }
    public int DocumentId { get; set; }
    public int? DepartmentId { get; set; }
    public int? PositionId { get; set; }
}

public class TrainingQuestion
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int? DocumentId { get; set; }
    public string QuestionText { get; set; } = "";
    public string OptionsJson { get; set; } = "[]";
    public string CorrectOptionKey { get; set; } = "A";
    public string? Explanation { get; set; }
    public bool IsActive { get; set; } = true;
    public int CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public List<TrainingQuestionTarget> Targets { get; set; } = new();
}

public class TrainingQuestionTarget
{
    public int Id { get; set; }
    public int QuestionId { get; set; }
    public int? DepartmentId { get; set; }
    public int? PositionId { get; set; }
}

public class TrainingDocumentView
{
    public int Id { get; set; }
    public int DocumentId { get; set; }
    public int EmployeeId { get; set; }
    public DateTime FirstViewedAt { get; set; } = DateTime.Now;
    public DateTime LastViewedAt { get; set; } = DateTime.Now;
}

public class TrainingQuizResult
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int EmployeeId { get; set; }
    public int TotalQuestions { get; set; }
    public int CorrectCount { get; set; }
    public decimal ScorePercent { get; set; }
    public int AttemptCount { get; set; } = 1;
    public string? LastAnswersJson { get; set; }
    public DateTime SubmittedAt { get; set; } = DateTime.Now;
}

// =========================================================================
// DYNAMIC FORM TEMPLATES, SUBMISSIONS & PRINT SYSTEM
// =========================================================================

public class FormTemplate
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public string FormCode { get; set; } = "";
    public string Title { get; set; } = "";
    public string Category { get; set; } = "FINANCE"; // FINANCE | WAREHOUSE | HR | ACADEMIC
    public string? Description { get; set; }
    public string PaperSize { get; set; } = "A4"; // A4 | A5
    public string Orientation { get; set; } = "PORTRAIT"; // PORTRAIT | LANDSCAPE
    public bool RequireAttachment { get; set; }
    public string? AttachmentGuide { get; set; }
    public bool HasAmountField { get; set; }
    public string FieldsSchemaJson { get; set; } = "[]";
    public string PrintTemplateHtml { get; set; } = "";
    public string? AllowedDepartmentIds { get; set; } // NULL = all departments; or JSON int array "[1,2]"
    public bool IsActive { get; set; } = true;
    public int CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime UpdatedAt { get; set; } = DateTime.Now;
}

public class FormSubmission
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int TemplateId { get; set; }
    public string SubmissionCode { get; set; } = "";
    public int EmployeeId { get; set; }
    public int? DepartmentId { get; set; }
    public string Title { get; set; } = "";
    public string FormDataJson { get; set; } = "{}";
    public decimal? TotalAmount { get; set; }
    public int PrintCount { get; set; } = 1;
    public string Status { get; set; } = "PRINTED_PENDING"; // PRINTED_PENDING | SIGNED_APPROVED | REJECTED | CANCELLED
    public string? SignedPhotoUrl { get; set; }
    public int? ConfirmedByUserId { get; set; }
    public DateTime? ConfirmedAt { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public List<FormSubmissionAttachment> Attachments { get; set; } = new();
}

public class FormSubmissionAttachment
{
    public int Id { get; set; }
    public int SubmissionId { get; set; }
    public string FileName { get; set; } = "";
    public string FileUrl { get; set; } = "";
    public string FileType { get; set; } = "OTHER"; // PDF | IMAGE | EXCEL | OTHER
    public DateTime UploadedAt { get; set; } = DateTime.Now;
}

// =========================================================================
// RECURRING SERVICES & FIXED EXPENSES (DỊCH VỤ BÊN NGOÀI & KHOẢN CỐ ĐỊNH)
// =========================================================================

public class RecurringService
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public string ServiceCode { get; set; } = "";
    public string Name { get; set; } = "";
    public string EntryType { get; set; } = "EXPENSE"; // EXPENSE | INCOME
    public string Category { get; set; } = "OTHER"; // HOSTING_SERVER | DOMAIN_SSL | INTERNET_TELECOM | SOFTWARE_SAAS | OFFICE_UTILITY | RENTAL | OTHER
    public string? ProviderName { get; set; }
    public string? ProviderContact { get; set; }
    public string? AccountIdentifier { get; set; }
    public decimal Amount { get; set; }
    public string Currency { get; set; } = "VND";
    public string BillingCycle { get; set; } = "MONTHLY"; // MONTHLY | QUARTERLY | SEMI_ANNUAL | YEARLY | ONE_TIME
    public int DueDay { get; set; } = 1;
    public DateTime NextDueDate { get; set; }
    public int ReminderDaysBefore { get; set; } = 7;
    public bool AutoRenew { get; set; }
    public string Status { get; set; } = "ACTIVE"; // ACTIVE | PAUSED | CANCELLED | COMPLETED
    public DateTime? LastPaidDate { get; set; }
    public string RecommendedFormCode { get; set; } = "DNTT"; // DNTT | DNMH | DNTU
    public string? Notes { get; set; }
    public int CreatedByUserId { get; set; }
    public int? CreatedByEmployeeId { get; set; }
    public int? OwnerEmployeeId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime UpdatedAt { get; set; } = DateTime.Now;
    public List<RecurringServiceManager> Managers { get; set; } = new();
    public List<RecurringServicePaymentLog> PaymentLogs { get; set; } = new();
}

public class RecurringServiceManager
{
    public int Id { get; set; }
    public int ServiceId { get; set; }
    public int EmployeeId { get; set; }
    public string ManagerRole { get; set; } = "CO_MANAGER"; // PRIMARY | DEPARTMENT_HEAD | CO_MANAGER
    public int AddedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
}

public class RecurringServicePaymentLog
{
    public int Id { get; set; }
    public int ServiceId { get; set; }
    public DateTime DueDate { get; set; }
    public DateTime? PaidDate { get; set; }
    public decimal Amount { get; set; }
    public string Status { get; set; } = "PAID"; // FORM_CREATED | PAID
    public int? FormSubmissionId { get; set; }
    public string? Note { get; set; }
    public int RecordedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
}
