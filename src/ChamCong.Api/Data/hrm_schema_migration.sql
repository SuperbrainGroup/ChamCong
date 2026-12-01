SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- SUPERBRAIN HRM ENTERPRISE - SQL SERVER MIGRATION (11 TABLES & EXPANSIONS)
-- Safe, Idempotent, Non-breaking for existing 40 tables
-- For databases with legacy prefixes, run table_name_standardization.sql first.
-- =========================================================================

-- 1. MỞ RỘNG BẢNG dbo.Employees
IF OBJECT_ID(N'dbo.Employees', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'PositionTitle')
    BEGIN
        ALTER TABLE dbo.Employees ADD PositionTitle NVARCHAR(150) NULL;
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'ManagerId')
    BEGIN
        ALTER TABLE dbo.Employees ADD ManagerId INT NULL;
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Employees_Manager')
    BEGIN
        ALTER TABLE dbo.Employees ADD CONSTRAINT FK_Employees_Manager FOREIGN KEY (ManagerId) REFERENCES dbo.Employees(Id);
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'BackupEmployeeId')
    BEGIN
        ALTER TABLE dbo.Employees ADD BackupEmployeeId INT NULL;
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Employees_Backup')
    BEGIN
        ALTER TABLE dbo.Employees ADD CONSTRAINT FK_Employees_Backup FOREIGN KEY (BackupEmployeeId) REFERENCES dbo.Employees(Id);
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'EmploymentStatus')
    BEGIN
        ALTER TABLE dbo.Employees ADD EmploymentStatus VARCHAR(30) NOT NULL CONSTRAINT DF_Employees_Status DEFAULT ('PROBATION');
    END
END
GO

-- 2. KHO CV & ỨNG VIÊN TUYỂN DỤNG (Candidates)
IF OBJECT_ID(N'dbo.Candidates', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Candidates (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_Candidates PRIMARY KEY,
        CompanyId INT NOT NULL CONSTRAINT FK_Candidates_Company REFERENCES dbo.Companies(Id),
        PositionTitle NVARCHAR(150) NULL,
        FullName NVARCHAR(150) NOT NULL,
        Phone VARCHAR(30) NOT NULL,
        Email VARCHAR(150) NULL,
        Gender VARCHAR(10) NULL,
        DateOfBirth DATE NULL,
        Source VARCHAR(50) NULL,
        CvFilePath NVARCHAR(500) NULL,
        ExpectedSalary DECIMAL(18,2) NULL,
        PipelineStage VARCHAR(30) NOT NULL CONSTRAINT DF_Candidates_Stage DEFAULT ('NEW'), -- NEW, SCREENING, INTERVIEW_1, INTERVIEW_2, OFFER, HIRED, REJECTED, TALENT_POOL
        Tags NVARCHAR(300) NULL,
        ConvertedEmployeeId INT NULL CONSTRAINT FK_Candidates_ConvertedEmp REFERENCES dbo.Employees(Id),
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Candidates_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2(0) NULL
    );
    CREATE NONCLUSTERED INDEX IX_hrm_Candidates_CompanyStage ON dbo.Candidates(CompanyId, PipelineStage);
END
GO

-- 4. LỊCH SỬ PHỎNG VẤN & ĐÁNH GIÁ (CandidateInterviews)
IF OBJECT_ID(N'dbo.CandidateInterviews', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CandidateInterviews (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_CandidateInterviews PRIMARY KEY,
        CandidateId INT NOT NULL CONSTRAINT FK_Interviews_Candidate REFERENCES dbo.Candidates(Id) ON DELETE CASCADE,
        RoundNumber INT NOT NULL CONSTRAINT DF_Interviews_Round DEFAULT (1),
        InterviewerUserId INT NULL CONSTRAINT FK_Interviews_Interviewer REFERENCES dbo.Users(Id),
        ScheduledAt DATETIME2(0) NOT NULL,
        Score DECIMAL(4,2) NULL,
        Feedback NVARCHAR(1000) NULL,
        Result VARCHAR(20) NOT NULL CONSTRAINT DF_Interviews_Result DEFAULT ('PENDING'), -- PASS, FAIL, PENDING
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Interviews_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_hrm_CandidateInterviews_Candidate ON dbo.CandidateInterviews(CandidateId);
END
GO

-- 5. HỒ SƠ NHÂN SỰ CHI TIẾT 360° (EmployeeProfiles - Quan hệ 1:1)
IF OBJECT_ID(N'dbo.EmployeeProfiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeProfiles (
        EmployeeId INT NOT NULL CONSTRAINT PK_hrm_EmployeeProfiles PRIMARY KEY CONSTRAINT FK_Profiles_Employee REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        AvatarUrl NVARCHAR(500) NULL,
        Gender VARCHAR(10) NULL,
        DateOfBirth DATE NULL,
        PlaceOfBirth NVARCHAR(200) NULL,
        IdentityNumber VARCHAR(20) NULL,
        IdentityIssueDate DATE NULL,
        IdentityIssuePlace NVARCHAR(200) NULL,
        TaxCode VARCHAR(30) NULL,
        PermanentAddress NVARCHAR(300) NULL,
        CurrentAddress NVARCHAR(300) NULL,
        EmergencyContactName NVARCHAR(150) NULL,
        EmergencyContactPhone VARCHAR(30) NULL,
        EmergencyRelation NVARCHAR(50) NULL,
        BankAccountNumber VARCHAR(50) NULL,
        BankName NVARCHAR(150) NULL,
        BankBranch NVARCHAR(150) NULL,
        EducationLevel NVARCHAR(100) NULL,
        Major NVARCHAR(150) NULL,
        University NVARCHAR(200) NULL,
        CertificatesJson NVARCHAR(MAX) NULL,
        UpdatedAt DATETIME2(0) NULL
    );
END
GO

-- 6. NGƯỜI PHỤ THUỘC GIẢM TRỪ GIA CẢNH (EmployeeDependents)
IF OBJECT_ID(N'dbo.EmployeeDependents', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeDependents (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_EmployeeDependents PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_Dependents_Employee REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        FullName NVARCHAR(150) NOT NULL,
        Relationship NVARCHAR(50) NOT NULL,
        DateOfBirth DATE NULL,
        IdentityOrBirthCertNo VARCHAR(30) NULL,
        TaxCode VARCHAR(30) NULL,
        EffectiveFrom DATE NOT NULL,
        EffectiveTo DATE NULL,
        AttachmentUrl NVARCHAR(500) NULL,
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Dependents_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_hrm_Dependents_Employee ON dbo.EmployeeDependents(EmployeeId);
END
GO

-- 7. HỢP ĐỒNG LAO ĐỘNG & PHỤ LỤC (LaborContracts)
IF OBJECT_ID(N'dbo.LaborContracts', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.LaborContracts (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_LaborContracts PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_Contracts_Employee REFERENCES dbo.Employees(Id),
        ParentContractId INT NULL CONSTRAINT FK_Contracts_Parent REFERENCES dbo.LaborContracts(Id),
        ContractNumber VARCHAR(50) NOT NULL,
        ContractType VARCHAR(30) NOT NULL, -- PROBATION, FIXED_1Y, FIXED_3Y, INDEFINITE, COLLABORATOR, APPENDIX
        SignDate DATE NOT NULL,
        EffectiveDate DATE NOT NULL,
        ExpiryDate DATE NULL,
        BaseSalary DECIMAL(18,2) NOT NULL CONSTRAINT DF_Contracts_Salary DEFAULT (0),
        AllowanceTotal DECIMAL(18,2) NOT NULL CONSTRAINT DF_Contracts_Allowances DEFAULT (0),
        AllowancesJson NVARCHAR(MAX) NULL,
        ScanFileUrl NVARCHAR(500) NULL,
        Status VARCHAR(20) NOT NULL CONSTRAINT DF_Contracts_Status DEFAULT ('ACTIVE'), -- DRAFT, ACTIVE, EXPIRED, TERMINATED
        CreatedByUserId INT NULL CONSTRAINT FK_Contracts_Creator REFERENCES dbo.Users(Id),
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Contracts_Created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_hrm_LaborContracts_No UNIQUE (ContractNumber)
    );
    CREATE NONCLUSTERED INDEX IX_hrm_LaborContracts_Employee ON dbo.LaborContracts(EmployeeId);
    CREATE NONCLUSTERED INDEX IX_hrm_LaborContracts_Expiry ON dbo.LaborContracts(ExpiryDate, Status);
END
GO

-- 8. SỔ BHXH & THẺ BHYT (SocialInsurances - Quan hệ 1:1)
IF OBJECT_ID(N'dbo.SocialInsurances', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SocialInsurances (
        EmployeeId INT NOT NULL CONSTRAINT PK_hrm_SocialInsurances PRIMARY KEY CONSTRAINT FK_Insurances_Employee REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        SocialInsuranceNo VARCHAR(20) NULL,
        HealthInsuranceNo VARCHAR(25) NULL,
        HospitalCode VARCHAR(50) NULL,
        HospitalName NVARCHAR(200) NULL,
        BookStatus VARCHAR(30) NOT NULL CONSTRAINT DF_Insurances_Status DEFAULT ('COMPANY_HOLDING'), -- COMPANY_HOLDING, EMPLOYEE_HOLDING, MERGING, FINALIZED
        CurrentInsuredSalary DECIMAL(18,2) NOT NULL CONSTRAINT DF_Insurances_Salary DEFAULT (0),
        IsParticipating BIT NOT NULL CONSTRAINT DF_Insurances_Part DEFAULT (1),
        UpdatedAt DATETIME2(0) NULL
    );
END
GO

-- 9. BIẾN ĐỘNG BẢO HIỂM (InsuranceHistories)
IF OBJECT_ID(N'dbo.InsuranceHistories', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.InsuranceHistories (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_InsuranceHistories PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_InsHistories_Employee REFERENCES dbo.Employees(Id),
        ChangeType VARCHAR(30) NOT NULL, -- INCREASE, DECREASE, SALARY_ADJUST, SICK_LEAVE, MATERNITY
        EffectiveMonth VARCHAR(7) NOT NULL, -- YYYY-MM
        SalaryAmount DECIMAL(18,2) NOT NULL,
        Reason NVARCHAR(300) NULL,
        Status VARCHAR(20) NOT NULL CONSTRAINT DF_InsHist_Status DEFAULT ('APPROVED'), -- SUGGESTED, SUBMITTED, APPROVED
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_InsHist_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_hrm_InsHistories_Employee ON dbo.InsuranceHistories(EmployeeId);
END
GO

-- 10. QUÁ TRÌNH CÔNG TÁC & BỔ NHIỆM (CareerHistories)
IF OBJECT_ID(N'dbo.CareerHistories', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CareerHistories (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_CareerHistories PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_Career_Employee REFERENCES dbo.Employees(Id),
        EventType VARCHAR(30) NOT NULL, -- ONBOARDING, TRANSFER, PROMOTION, SALARY_CHANGE, REWARD, DISCIPLINE, RESIGNATION
        EffectiveDate DATE NOT NULL,
        FromCompanyId INT NULL CONSTRAINT FK_Career_FromComp REFERENCES dbo.Companies(Id),
        ToCompanyId INT NULL CONSTRAINT FK_Career_ToComp REFERENCES dbo.Companies(Id),
        FromPositionTitle NVARCHAR(150) NULL,
        ToPositionTitle NVARCHAR(150) NULL,
        OldSalary DECIMAL(18,2) NULL,
        NewSalary DECIMAL(18,2) NULL,
        DecisionNumber VARCHAR(50) NULL,
        Description NVARCHAR(1000) NULL,
        AttachmentUrl NVARCHAR(500) NULL,
        CreatedByUserId INT NULL CONSTRAINT FK_Career_Creator REFERENCES dbo.Users(Id),
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Career_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_hrm_CareerHistories_Employee ON dbo.CareerHistories(EmployeeId);
END
GO

-- 11. YÊU CẦU NGHỈ VIỆC & OFFBOARDING (OffboardingRequests)
IF OBJECT_ID(N'dbo.OffboardingRequests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.OffboardingRequests (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_OffboardingRequests PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_Offboarding_Employee REFERENCES dbo.Employees(Id),
        ResignType VARCHAR(30) NOT NULL CONSTRAINT DF_Offboard_Type DEFAULT ('VOLUNTARY'), -- VOLUNTARY, TERMINATED, CONTRACT_EXPIRED
        ExpectedLastWorkingDate DATE NOT NULL,
        HandoverToEmployeeId INT NULL CONSTRAINT FK_Offboard_HandoverEmp REFERENCES dbo.Employees(Id),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_Offboard_Status DEFAULT ('IN_PROGRESS'), -- IN_PROGRESS, READY_FOR_DIRECTOR, COMPLETED, CANCELLED
        DirectorApprovedBy INT NULL CONSTRAINT FK_Offboard_Director REFERENCES dbo.Users(Id),
        DirectorApprovedAt DATETIME2(0) NULL,
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Offboard_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_hrm_Offboarding_Employee ON dbo.OffboardingRequests(EmployeeId);
    CREATE NONCLUSTERED INDEX IX_hrm_Offboarding_Status ON dbo.OffboardingRequests(Status);
END
GO

-- 12. DANH MỤC BÀN GIAO 3 LỚP (OffboardingChecklists)
IF OBJECT_ID(N'dbo.OffboardingChecklists', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.OffboardingChecklists (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_OffboardingChecklists PRIMARY KEY,
        OffboardingId INT NOT NULL CONSTRAINT FK_Checklist_Offboard REFERENCES dbo.OffboardingRequests(Id) ON DELETE CASCADE,
        Category VARCHAR(30) NOT NULL, -- PHYSICAL_ASSET, DIGITAL_DATA, ONGOING_TASKS, INSURANCE_PAYROLL
        ItemName NVARCHAR(250) NOT NULL,
        IsConfirmed BIT NOT NULL CONSTRAINT DF_Checklist_Confirmed DEFAULT (0),
        ConfirmedByUserId INT NULL CONSTRAINT FK_Checklist_Confirmer REFERENCES dbo.Users(Id),
        ConfirmedAt DATETIME2(0) NULL,
        Note NVARCHAR(500) NULL
    );
    CREATE NONCLUSTERED INDEX IX_hrm_Checklists_Offboarding ON dbo.OffboardingChecklists(OffboardingId);
END
GO

IF OBJECT_ID(N'dbo.DailyWorkLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DailyWorkLogs (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DailyWorkLogs PRIMARY KEY,
        EmployeeId INT NOT NULL CONSTRAINT FK_DailyWorkLogs_Employee REFERENCES dbo.Employees(Id),
        WorkDate DATE NOT NULL,
        KeyTasks NVARCHAR(1000) NOT NULL CONSTRAINT DF_DailyWorkLogs_KeyTasks DEFAULT (N''),
        ProgressPercent INT NOT NULL CONSTRAINT DF_DailyWorkLogs_Progress DEFAULT (0),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_DailyWorkLogs_Status DEFAULT ('IN_PROGRESS'),
        Notes NVARCHAR(1000) NULL,
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyWorkLogs_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2(0) NULL
    );
    CREATE NONCLUSTERED INDEX IX_DailyWorkLogs_EmployeeDate ON dbo.DailyWorkLogs(EmployeeId, WorkDate);
END
GO

-- Remove the retired KPI and position catalog data while retaining employee titles.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF OBJECT_ID(N'dbo.hrm_KpiEvaluationItems', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiEvaluationItems;
IF OBJECT_ID(N'dbo.hrm_KpiEvaluations', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiEvaluations;
IF OBJECT_ID(N'dbo.hrm_KpiTemplates', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiTemplates;
GO

IF OBJECT_ID(N'dbo.hrm_JobPositions', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.Employees', N'PositionTitle') IS NULL
        ALTER TABLE dbo.Employees ADD PositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.Candidates', N'PositionTitle') IS NULL
        ALTER TABLE dbo.Candidates ADD PositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.CareerHistories', N'FromPositionTitle') IS NULL
        ALTER TABLE dbo.CareerHistories ADD FromPositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.CareerHistories', N'ToPositionTitle') IS NULL
        ALTER TABLE dbo.CareerHistories ADD ToPositionTitle NVARCHAR(150) NULL;

    IF COL_LENGTH(N'dbo.Employees', N'PositionId') IS NOT NULL
        EXEC sp_executesql N'UPDATE e SET PositionTitle = p.Title FROM dbo.Employees e INNER JOIN dbo.hrm_JobPositions p ON p.Id = e.PositionId WHERE e.PositionTitle IS NULL';
    IF COL_LENGTH(N'dbo.Candidates', N'PositionId') IS NOT NULL
        EXEC sp_executesql N'UPDATE c SET PositionTitle = p.Title FROM dbo.Candidates c INNER JOIN dbo.hrm_JobPositions p ON p.Id = c.PositionId WHERE c.PositionTitle IS NULL';
    IF COL_LENGTH(N'dbo.CareerHistories', N'FromPositionId') IS NOT NULL
        EXEC sp_executesql N'UPDATE h SET FromPositionTitle = p.Title FROM dbo.CareerHistories h INNER JOIN dbo.hrm_JobPositions p ON p.Id = h.FromPositionId WHERE h.FromPositionTitle IS NULL';
    IF COL_LENGTH(N'dbo.CareerHistories', N'ToPositionId') IS NOT NULL
        EXEC sp_executesql N'UPDATE h SET ToPositionTitle = p.Title FROM dbo.CareerHistories h INNER JOIN dbo.hrm_JobPositions p ON p.Id = h.ToPositionId WHERE h.ToPositionTitle IS NULL';

    DECLARE @positionFkSql NVARCHAR(MAX) = N'';
    SELECT @positionFkSql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(fk.parent_object_id)) + N'.'
        + QUOTENAME(OBJECT_NAME(fk.parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(fk.name) + N';'
    FROM sys.foreign_keys fk
    WHERE fk.referenced_object_id = OBJECT_ID(N'dbo.hrm_JobPositions');
    IF LEN(@positionFkSql) > 0 EXEC sp_executesql @positionFkSql;

    DECLARE @positionIndexSql NVARCHAR(MAX) = N'';
    SELECT @positionIndexSql += N'DROP INDEX ' + QUOTENAME(idx.name) + N' ON '
        + QUOTENAME(OBJECT_SCHEMA_NAME(idx.object_id)) + N'.' + QUOTENAME(OBJECT_NAME(idx.object_id)) + N';'
    FROM (
        SELECT DISTINCT i.object_id, i.name
        FROM sys.indexes i
        INNER JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
        INNER JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
        WHERE i.is_primary_key = 0 AND i.is_unique_constraint = 0 AND i.name IS NOT NULL
          AND ((i.object_id = OBJECT_ID(N'dbo.Employees') AND c.name = N'PositionId')
            OR (i.object_id = OBJECT_ID(N'dbo.Candidates') AND c.name = N'PositionId')
            OR (i.object_id = OBJECT_ID(N'dbo.CareerHistories') AND c.name IN (N'FromPositionId', N'ToPositionId')))
    ) idx;
    IF LEN(@positionIndexSql) > 0 EXEC sp_executesql @positionIndexSql;

    IF COL_LENGTH(N'dbo.Employees', N'PositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN PositionId';
    IF COL_LENGTH(N'dbo.Candidates', N'PositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.Candidates DROP COLUMN PositionId';
    IF COL_LENGTH(N'dbo.CareerHistories', N'FromPositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.CareerHistories DROP COLUMN FromPositionId';
    IF COL_LENGTH(N'dbo.CareerHistories', N'ToPositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.CareerHistories DROP COLUMN ToPositionId';
    DROP TABLE dbo.hrm_JobPositions;
END
GO
