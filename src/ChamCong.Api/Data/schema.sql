-- =====================================================================
-- Phần mềm Tính Chấm Công (PRJ-TIME-ONPREM-2026) — Lược đồ CSDL
-- Tương thích SQL Server 2008 / 2008 R2 (COMPATIBILITY_LEVEL = 100).
-- Script idempotent; có dọn bảng KPI/Vị trí đã nghỉ, hãy sao lưu trước lần chạy đầu trên DB cũ.
-- Khi chạy thủ công trên DB cũ, chạy table_name_standardization.sql trước.
-- =====================================================================
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF OBJECT_ID(N'dbo.Companies', N'U') IS NULL
CREATE TABLE dbo.Companies (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Companies PRIMARY KEY,
    Code NVARCHAR(30) NOT NULL,
    Name NVARCHAR(200) NOT NULL,
    Logo VARBINARY(MAX) NULL,
    LogoContentType NVARCHAR(50) NULL,
    IsActive BIT NOT NULL CONSTRAINT DF_Companies_IsActive DEFAULT (1),
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_Companies_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_Companies_Code UNIQUE (Code)
)
GO

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
CREATE TABLE dbo.Users (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
    Username NVARCHAR(50) NOT NULL,
    FullName NVARCHAR(150) NOT NULL,
    PasswordHash NVARCHAR(500) NOT NULL,
    Role NVARCHAR(20) NOT NULL,
    IsActive BIT NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT (1),
    IsLocked BIT NOT NULL CONSTRAINT DF_Users_IsLocked DEFAULT (0),
    FailedLoginCount INT NOT NULL CONSTRAINT DF_Users_Failed DEFAULT (0),
    MustChangePassword BIT NOT NULL CONSTRAINT DF_Users_MustChange DEFAULT (1),
    LastLoginAt DATETIME NULL,
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_Users_Username UNIQUE (Username)
)
GO

IF OBJECT_ID(N'dbo.UserCompanies', N'U') IS NULL
CREATE TABLE dbo.UserCompanies (
    UserId INT NOT NULL,
    CompanyId INT NOT NULL,
    CONSTRAINT PK_UserCompanies PRIMARY KEY (UserId, CompanyId),
    CONSTRAINT FK_UserCompanies_Users FOREIGN KEY (UserId) REFERENCES dbo.Users (Id) ON DELETE CASCADE,
    CONSTRAINT FK_UserCompanies_Companies FOREIGN KEY (CompanyId) REFERENCES dbo.Companies (Id)
)
GO

IF OBJECT_ID(N'dbo.Departments', N'U') IS NULL
CREATE TABLE dbo.Departments (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Departments PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_Departments_Companies REFERENCES dbo.Companies (Id),
    Name NVARCHAR(100) NOT NULL,
    SortOrder INT NOT NULL CONSTRAINT DF_Departments_Sort DEFAULT (0),
    CONSTRAINT UQ_Departments_Name UNIQUE (CompanyId, Name)
)
GO

IF OBJECT_ID(N'dbo.EmployeeGroups', N'U') IS NULL
CREATE TABLE dbo.EmployeeGroups (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EmployeeGroups PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_EmployeeGroups_Companies REFERENCES dbo.Companies (Id),
    Code NVARCHAR(20) NOT NULL,
    Name NVARCHAR(100) NOT NULL,
    IsDefault BIT NOT NULL CONSTRAINT DF_EmployeeGroups_Default DEFAULT (0),
    CONSTRAINT UQ_EmployeeGroups_Code UNIQUE (CompanyId, Code)
)
GO

IF OBJECT_ID(N'dbo.Employees', N'U') IS NULL
CREATE TABLE dbo.Employees (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Employees PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_Employees_Companies REFERENCES dbo.Companies (Id),
    EmployeeCode NVARCHAR(30) NOT NULL,
    MachineCode NVARCHAR(30) NULL,
    FullName NVARCHAR(150) NOT NULL,
    MachineName NVARCHAR(150) NULL,
    DepartmentId INT NULL CONSTRAINT FK_Employees_Departments REFERENCES dbo.Departments (Id),
    GroupId INT NOT NULL CONSTRAINT FK_Employees_Groups REFERENCES dbo.EmployeeGroups (Id),
    StartDate DATE NOT NULL,
    EndDate DATE NULL,
    ExemptPunch BIT NOT NULL CONSTRAINT DF_Employees_Exempt DEFAULT (0),
    DefaultNote NVARCHAR(500) NULL,
    SortOrder INT NOT NULL CONSTRAINT DF_Employees_Sort DEFAULT (0),
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_Employees_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_Employees_Code UNIQUE (CompanyId, EmployeeCode)
)
GO

IF OBJECT_ID(N'dbo.Employees', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.Employees', N'MachineCode') IS NULL
        ALTER TABLE dbo.Employees ADD MachineCode NVARCHAR(30) NULL;
    IF COL_LENGTH(N'dbo.Employees', N'MachineName') IS NULL
        ALTER TABLE dbo.Employees ADD MachineName NVARCHAR(150) NULL;
END
GO

-- Mã máy chấm công duy nhất trong hội sở (filtered index — có từ SQL Server 2008)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Employees_MachineCode')
CREATE UNIQUE NONCLUSTERED INDEX UX_Employees_MachineCode ON dbo.Employees (CompanyId, MachineCode) WHERE MachineCode IS NOT NULL
GO

IF OBJECT_ID(N'dbo.AttendanceCodes', N'U') IS NULL
CREATE TABLE dbo.AttendanceCodes (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AttendanceCodes PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_AttendanceCodes_Companies REFERENCES dbo.Companies (Id),
    Code NVARCHAR(10) NOT NULL,
    Name NVARCHAR(150) NOT NULL,
    WorkValue DECIMAL(4,2) NOT NULL CONSTRAINT DF_AC_Work DEFAULT (0),
    HolidayValue DECIMAL(4,2) NOT NULL CONSTRAINT DF_AC_Holiday DEFAULT (0),
    AnnualLeaveValue DECIMAL(4,2) NOT NULL CONSTRAINT DF_AC_Annual DEFAULT (0),
    PaidLeaveValue DECIMAL(4,2) NOT NULL CONSTRAINT DF_AC_Paid DEFAULT (0),
    FundType TINYINT NOT NULL CONSTRAINT DF_AC_Fund DEFAULT (0),
    FundDeduct DECIMAL(4,2) NOT NULL CONSTRAINT DF_AC_Deduct DEFAULT (0),
    IsHalfLeave BIT NOT NULL CONSTRAINT DF_AC_Half DEFAULT (0),
    Color NVARCHAR(6) NULL,
    SortOrder INT NOT NULL CONSTRAINT DF_AC_Sort DEFAULT (0),
    IsSystem BIT NOT NULL CONSTRAINT DF_AC_System DEFAULT (0),
    Condition NVARCHAR(500) NULL,
    CONSTRAINT UQ_AttendanceCodes UNIQUE (CompanyId, Code)
)
GO

IF OBJECT_ID(N'dbo.ParameterValues', N'U') IS NULL
CREATE TABLE dbo.ParameterValues (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ParameterValues PRIMARY KEY,
    CompanyId INT NULL CONSTRAINT FK_ParameterValues_Companies REFERENCES dbo.Companies (Id),
    GroupId INT NULL CONSTRAINT FK_ParameterValues_Groups REFERENCES dbo.EmployeeGroups (Id),
    Code NVARCHAR(50) NOT NULL,
    Value NVARCHAR(100) NOT NULL,
    EffectiveFrom DATE NOT NULL,
    UpdatedBy NVARCHAR(50) NOT NULL,
    UpdatedAt DATETIME NOT NULL CONSTRAINT DF_ParameterValues_UpdatedAt DEFAULT (GETDATE()),
    CONSTRAINT UQ_ParameterValues UNIQUE (CompanyId, GroupId, Code, EffectiveFrom)
)
GO

IF OBJECT_ID(N'dbo.CalendarDays', N'U') IS NULL
CREATE TABLE dbo.CalendarDays (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CalendarDays PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_CalendarDays_Companies REFERENCES dbo.Companies (Id),
    [Date] DATE NOT NULL,
    DayType TINYINT NOT NULL,
    HalfSession NVARCHAR(2) NULL,
    ShiftStart SMALLINT NULL,
    ShiftEnd SMALLINT NULL,
    CompanyOffCode NVARCHAR(10) NULL,
    Note NVARCHAR(200) NULL,
    CONSTRAINT UQ_CalendarDays UNIQUE (CompanyId, [Date])
)
GO

IF OBJECT_ID(N'dbo.Periods', N'U') IS NULL
CREATE TABLE dbo.Periods (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Periods PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_Periods_Companies REFERENCES dbo.Companies (Id),
    [Year] SMALLINT NOT NULL,
    [Month] TINYINT NOT NULL,
    FromDate DATE NOT NULL,
    ToDate DATE NOT NULL,
    StandardDays DECIMAL(5,2) NOT NULL,
    StandardDaysManual BIT NOT NULL CONSTRAINT DF_Periods_StdManual DEFAULT (0),
    Status TINYINT NOT NULL CONSTRAINT DF_Periods_Status DEFAULT (0),
    ParamSnapshot NVARCHAR(MAX) NOT NULL,
    CodeSnapshot NVARCHAR(MAX) NOT NULL,
    CreatedBy NVARCHAR(50) NOT NULL,
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_Periods_CreatedAt DEFAULT (GETDATE()),
    CalculatedAt DATETIME NULL,
    ClosedBy NVARCHAR(50) NULL,
    ClosedAt DATETIME NULL,
    CONSTRAINT UQ_Periods UNIQUE (CompanyId, [Year], [Month])
)
GO

IF OBJECT_ID(N'dbo.ImportBatches', N'U') IS NULL
CREATE TABLE dbo.ImportBatches (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ImportBatches PRIMARY KEY,
    PeriodId INT NOT NULL CONSTRAINT FK_ImportBatches_Periods REFERENCES dbo.Periods (Id),
    FileName NVARCHAR(260) NOT NULL,
    FileHash NVARCHAR(64) NOT NULL,
    ImportedBy NVARCHAR(50) NOT NULL,
    ImportedAt DATETIME NOT NULL CONSTRAINT DF_ImportBatches_At DEFAULT (GETDATE()),
    TotalRows INT NOT NULL,
    ErrorRows INT NOT NULL,
    WarningRows INT NOT NULL,
    MatchedEmployees INT NOT NULL,
    UnmatchedCodes INT NOT NULL,
    IsCurrent BIT NOT NULL
)
GO

IF OBJECT_ID(N'dbo.RawPunches', N'U') IS NULL
CREATE TABLE dbo.RawPunches (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RawPunches PRIMARY KEY,
    PeriodId INT NOT NULL CONSTRAINT FK_RawPunches_Periods REFERENCES dbo.Periods (Id),
    BatchId INT NULL CONSTRAINT FK_RawPunches_Batches REFERENCES dbo.ImportBatches (Id),
    EmployeeId INT NULL,
    MachineCode NVARCHAR(30) NOT NULL,
    MachineName NVARCHAR(150) NULL,
    WorkDate DATE NOT NULL,
    InMin SMALLINT NULL,
    OutMin SMALLINT NULL,
    InTime NVARCHAR(20) NULL,
    OutTime NVARCHAR(20) NULL,
    MyTimeHours NVARCHAR(50) NULL,
    LeaveType NVARCHAR(100) NULL,
    LeaveStatus NVARCHAR(100) NULL,
    LeaveHours NVARCHAR(50) NULL,
    InOutStatus NVARCHAR(100) NULL,
    Reason NVARCHAR(500) NULL,
    ShiftApproval NVARCHAR(100) NULL,
    SourceRow INT NOT NULL
)
GO

IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'RawPunches' AND COLUMN_NAME = N'InTime')
    ALTER TABLE dbo.RawPunches ADD InTime NVARCHAR(20) NULL, OutTime NVARCHAR(20) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_RawPunches_Period')
CREATE NONCLUSTERED INDEX IX_RawPunches_Period ON dbo.RawPunches (PeriodId, EmployeeId, WorkDate) INCLUDE (InMin, OutMin, MachineCode)
GO

IF OBJECT_ID(N'dbo.LeaveRequests', N'U') IS NULL
CREATE TABLE dbo.LeaveRequests (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_LeaveRequests PRIMARY KEY,
    CompanyId INT NOT NULL CONSTRAINT FK_LeaveRequests_Companies REFERENCES dbo.Companies (Id),
    EmployeeId INT NOT NULL CONSTRAINT FK_LeaveRequests_Employees REFERENCES dbo.Employees (Id),
    [Date] DATE NOT NULL,
    Code NVARCHAR(10) NOT NULL,
    Reason NVARCHAR(500) NULL,
    Source NVARCHAR(10) NOT NULL,
    CreatedBy NVARCHAR(50) NOT NULL,
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_LeaveRequests_At DEFAULT (GETDATE()),
    CONSTRAINT UQ_LeaveRequests UNIQUE (EmployeeId, [Date])
)
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_LeaveRequests_Company')
CREATE NONCLUSTERED INDEX IX_LeaveRequests_Company ON dbo.LeaveRequests (CompanyId, [Date])
GO

IF OBJECT_ID(N'dbo.DayResults', N'U') IS NULL
CREATE TABLE dbo.DayResults (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DayResults PRIMARY KEY,
    PeriodId INT NOT NULL CONSTRAINT FK_DayResults_Periods REFERENCES dbo.Periods (Id),
    EmployeeId INT NOT NULL CONSTRAINT FK_DayResults_Employees REFERENCES dbo.Employees (Id),
    [Date] DATE NOT NULL,
    Code NVARCHAR(10) NULL,
    AutoCode NVARCHAR(10) NULL,
    PaidValue DECIMAL(4,2) NOT NULL,
    WorkedMinutes SMALLINT NULL,
    LateMinutes SMALLINT NOT NULL,
    EarlyMinutes SMALLINT NOT NULL,
    OtMinutes SMALLINT NOT NULL,
    InMin SMALLINT NULL,
    OutMin SMALLINT NULL,
    InTime NVARCHAR(20) NULL,
    OutTime NVARCHAR(20) NULL,
    Warnings NVARCHAR(1000) NULL,
    IsManual BIT NOT NULL CONSTRAINT DF_DayResults_Manual DEFAULT (0),
    ManualReason NVARCHAR(500) NULL,
    ManualBy NVARCHAR(50) NULL,
    ManualAt DATETIME NULL,
    OutOfEmployment BIT NOT NULL CONSTRAINT DF_DayResults_Out DEFAULT (0),
    CONSTRAINT UQ_DayResults UNIQUE (PeriodId, EmployeeId, [Date])
)
GO

IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'DayResults' AND COLUMN_NAME = N'InTime')
    ALTER TABLE dbo.DayResults ADD InTime NVARCHAR(20) NULL, OutTime NVARCHAR(20) NULL;
GO

IF OBJECT_ID(N'dbo.DayResultManualBackups', N'U') IS NULL
CREATE TABLE dbo.DayResultManualBackups (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DayResultManualBackups PRIMARY KEY,
    PeriodId INT NOT NULL CONSTRAINT FK_DayResultManualBackups_Periods REFERENCES dbo.Periods (Id),
    EmployeeId INT NOT NULL CONSTRAINT FK_DayResultManualBackups_Employees REFERENCES dbo.Employees (Id),
    [Date] DATE NOT NULL,
    Code NVARCHAR(10) NULL,
    PaidValue DECIMAL(4,2) NOT NULL,
    ManualReason NVARCHAR(500) NULL,
    ManualBy NVARCHAR(50) NULL,
    ManualAt DATETIME NULL,
    BackedUpAt DATETIME NOT NULL CONSTRAINT DF_DayResultManualBackups_At DEFAULT (GETDATE())
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_DayResultManualBackups_Period')
CREATE NONCLUSTERED INDEX IX_DayResultManualBackups_Period ON dbo.DayResultManualBackups (PeriodId, [Date]);
GO


IF OBJECT_ID(N'dbo.PeriodNotes', N'U') IS NULL
CREATE TABLE dbo.PeriodNotes (
    PeriodId INT NOT NULL CONSTRAINT FK_PeriodNotes_Periods REFERENCES dbo.Periods (Id),
    EmployeeId INT NOT NULL CONSTRAINT FK_PeriodNotes_Employees REFERENCES dbo.Employees (Id),
    Note NVARCHAR(500) NOT NULL,
    CONSTRAINT PK_PeriodNotes PRIMARY KEY (PeriodId, EmployeeId)
)
GO

IF OBJECT_ID(N'dbo.LeaveFunds', N'U') IS NULL
CREATE TABLE dbo.LeaveFunds (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_LeaveFunds PRIMARY KEY,
    EmployeeId INT NOT NULL CONSTRAINT FK_LeaveFunds_Employees REFERENCES dbo.Employees (Id),
    [Year] SMALLINT NOT NULL,
    AnnualOpening DECIMAL(5,2) NOT NULL,
    CarryOpening DECIMAL(5,2) NOT NULL,
    CompOpening DECIMAL(5,2) NOT NULL,
    CONSTRAINT UQ_LeaveFunds UNIQUE (EmployeeId, [Year]),
    CONSTRAINT CK_LeaveFunds_NonNegative CHECK (AnnualOpening >= 0 AND CarryOpening >= 0 AND CompOpening >= 0)
)
GO

IF OBJECT_ID(N'dbo.LeaveLedger', N'U') IS NULL
CREATE TABLE dbo.LeaveLedger (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_LeaveLedger PRIMARY KEY,
    EmployeeId INT NOT NULL CONSTRAINT FK_LeaveLedger_Employees REFERENCES dbo.Employees (Id),
    [Year] SMALLINT NOT NULL,
    Fund NVARCHAR(10) NOT NULL,
    PeriodId INT NULL CONSTRAINT FK_LeaveLedger_Periods REFERENCES dbo.Periods (Id),
    [Date] DATE NOT NULL,
    Code NVARCHAR(10) NULL,
    Amount DECIMAL(5,2) NOT NULL,
    Note NVARCHAR(200) NULL,
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_LeaveLedger_At DEFAULT (GETDATE())
)
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_LeaveLedger_Employee')
CREATE NONCLUSTERED INDEX IX_LeaveLedger_Employee ON dbo.LeaveLedger (EmployeeId, [Year]) INCLUDE (Fund, Amount, PeriodId)
GO

IF OBJECT_ID(N'dbo.AuditLogs', N'U') IS NULL
CREATE TABLE dbo.AuditLogs (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AuditLogs PRIMARY KEY,
    At DATETIME NOT NULL CONSTRAINT DF_AuditLogs_At DEFAULT (GETDATE()),
    UserId INT NULL,
    Username NVARCHAR(50) NOT NULL,
    CompanyId INT NULL,
    PeriodId INT NULL,
    Entity NVARCHAR(50) NOT NULL,
    EntityId NVARCHAR(50) NULL,
    Action NVARCHAR(50) NOT NULL,
    Detail NVARCHAR(MAX) NULL
)
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AuditLogs_At')
CREATE NONCLUSTERED INDEX IX_AuditLogs_At ON dbo.AuditLogs (At DESC) INCLUDE (CompanyId, PeriodId)
GO

IF OBJECT_ID(N'dbo.ExportHistory', N'U') IS NULL
CREATE TABLE dbo.ExportHistory (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ExportHistory PRIMARY KEY,
    PeriodId INT NOT NULL CONSTRAINT FK_ExportHistory_Periods REFERENCES dbo.Periods (Id),
    FileName NVARCHAR(260) NOT NULL,
    ExportedBy NVARCHAR(50) NOT NULL,
    ExportedAt DATETIME NOT NULL CONSTRAINT DF_ExportHistory_At DEFAULT (GETDATE()),
    PeriodStatus TINYINT NOT NULL
)
GO

-- Phân trang nhật ký bằng ROW_NUMBER() (SQL Server 2008 không có OFFSET/FETCH)
IF OBJECT_ID(N'dbo.sp_GetAuditLogsPaged', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_GetAuditLogsPaged
GO
CREATE PROCEDURE dbo.sp_GetAuditLogsPaged
    @CompanyIds NVARCHAR(MAX) = NULL,   -- danh sách Id phân tách dấu phẩy; NULL = tất cả (Admin)
    @PeriodId INT = NULL,
    @Keyword NVARCHAR(100) = NULL,
    @PageIndex INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Ids TABLE (Id INT PRIMARY KEY);
    IF @CompanyIds IS NOT NULL
    BEGIN
        DECLARE @x XML = CAST('<i>' + REPLACE(@CompanyIds, ',', '</i><i>') + '</i>' AS XML);
        INSERT INTO @Ids (Id) SELECT DISTINCT T.c.value('.', 'INT') FROM @x.nodes('/i') T(c) WHERE T.c.value('.', 'NVARCHAR(20)') <> '';
    END

    SELECT @TotalCount = COUNT(1)
    FROM dbo.AuditLogs a
    WHERE (@CompanyIds IS NULL OR a.CompanyId IN (SELECT Id FROM @Ids))
      AND (@PeriodId IS NULL OR a.PeriodId = @PeriodId)
      AND (@Keyword IS NULL OR a.Username LIKE '%' + @Keyword + '%' OR a.Entity LIKE '%' + @Keyword + '%'
           OR a.Action LIKE '%' + @Keyword + '%' OR a.Detail LIKE '%' + @Keyword + '%');

    WITH Paged AS (
        SELECT a.Id, a.At, a.Username, a.CompanyId, a.PeriodId, a.Entity, a.EntityId, a.Action, a.Detail,
               ROW_NUMBER() OVER (ORDER BY a.At DESC, a.Id DESC) AS RowNum
        FROM dbo.AuditLogs a
        WHERE (@CompanyIds IS NULL OR a.CompanyId IN (SELECT Id FROM @Ids))
          AND (@PeriodId IS NULL OR a.PeriodId = @PeriodId)
          AND (@Keyword IS NULL OR a.Username LIKE '%' + @Keyword + '%' OR a.Entity LIKE '%' + @Keyword + '%'
               OR a.Action LIKE '%' + @Keyword + '%' OR a.Detail LIKE '%' + @Keyword + '%')
    )
    SELECT Id, At, Username, CompanyId, PeriodId, Entity, EntityId, Action, Detail
    FROM Paged
    WHERE RowNum BETWEEN ((@PageIndex - 1) * @PageSize + 1) AND (@PageIndex * @PageSize)
    ORDER BY RowNum;
END
GO

-- =====================================================================
-- Dữ liệu hạt giống mặc định (Khởi tạo tài khoản Quản trị viên & Hội sở)
-- =====================================================================

-- 1. Khởi tạo tài khoản Quản trị viên (admin / Admin@123)
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Role = N'Admin')
BEGIN
    INSERT INTO dbo.Users (Username, FullName, PasswordHash, Role, IsActive, IsLocked, FailedLoginCount, MustChangePassword, CreatedAt)
    VALUES (
        N'admin',
        N'Quản trị viên Hệ thống',
        N'100000.2jJG99qLv18/LHM1KfWa9Q==.EIdAMZGAdoqrih/dMvhXRk3kHEhCFjKqUfJPVzOQ2JY=',
        N'Admin',
        1, 0, 0, 1, GETDATE()
    );
END
GO

-- 2. Khởi tạo Hội sở mặc định Superbrain
IF NOT EXISTS (SELECT 1 FROM dbo.Companies)
BEGIN
    INSERT INTO dbo.Companies (Code, Name, IsActive, CreatedAt)
    VALUES (N'SUPERBRAIN', N'Toán Trí Tuệ Superbrain Việt Nam', 1, GETDATE());
    
    DECLARE @CompId INT = SCOPE_IDENTITY();
    DECLARE @AdminId INT = (SELECT TOP 1 Id FROM dbo.Users WHERE Username = N'admin');
    
    IF @AdminId IS NOT NULL AND @CompId IS NOT NULL
    BEGIN
        INSERT INTO dbo.UserCompanies (UserId, CompanyId) VALUES (@AdminId, @CompId);
    END

    -- Khối nhân viên mặc định
    INSERT INTO dbo.EmployeeGroups (CompanyId, Code, Name, IsDefault)
    VALUES 
        (@CompId, N'STANDARD', N'Chuẩn (Global)', 1),
        (@CompId, N'PARTTIME', N'Part-time / Tạp vụ', 0),
        (@CompId, N'REMOTE', N'Remote / Online', 0);

    -- Phòng ban mặc định
    INSERT INTO dbo.Departments (CompanyId, Name, SortOrder)
    VALUES
        (@CompId, N'Ban Giám Đốc', 1),
        (@CompId, N'Phòng Đào Tạo & Chuyên Môn', 2),
        (@CompId, N'Phòng Hành Chính Nhân Sự', 3),
        (@CompId, N'Phòng Kinh Doanh & Marketing', 4),
        (@CompId, N'Bộ Phận Học Vụ & Giảng Dạy', 5);

    -- Các mã chấm công chuẩn
    INSERT INTO dbo.AttendanceCodes (CompanyId, Code, Name, WorkValue, HolidayValue, AnnualLeaveValue, PaidLeaveValue, FundType, FundDeduct, IsHalfLeave, Color, SortOrder, IsSystem)
    VALUES
        (@CompId, N'+', N'Làm việc đủ công', 1.0, 0, 0, 0, 0, 0, 0, N'16a34a', 1, 1),
        (@CompId, N'1/2', N'Làm nửa công', 0.5, 0, 0, 0, 0, 0, 1, N'ca8a04', 2, 1),
        (@CompId, N'P', N'Nghỉ phép năm', 0, 0, 1.0, 0, 1, 1.0, 0, N'2563eb', 3, 1),
        (@CompId, N'1/2P', N'Nghỉ phép nửa ngày', 0, 0, 0.5, 0, 1, 0.5, 1, N'0284c7', 4, 1),
        (@CompId, N'Ro', N'Nghỉ chế độ', 0, 0, 0, 1.0, 0, 0, 0, N'0d9488', 5, 1),
        (@CompId, N'L', N'Nghỉ Lễ / Tết', 0, 1.0, 0, 0, 0, 0, 0, N'e11d48', 6, 1),
        (@CompId, N'CT', N'Công tác', 1.0, 0, 0, 0, 0, 0, 0, N'7c3aed', 7, 1),
        (@CompId, N'B', N'Nghỉ bù', 0, 0, 0, 1.0, 2, 1.0, 0, N'9333ea', 8, 1),
        (@CompId, N'1/2B', N'Nghỉ bù nửa ngày', 0, 0, 0, 0.5, 2, 0.5, 1, N'a855f7', 9, 1),
        (@CompId, N'KL', N'Nghỉ không lương', 0, 0, 0, 0, 0, 0, 0, N'dc2626', 10, 1),
        (@CompId, N'Kp', N'Nghỉ không phép', 0, 0, 0, 0, 0, 0, 0, N'991b1b', 11, 1),
        (@CompId, N'Ts', N'Nghỉ thai sản', 0, 0, 0, 0, 0, 0, 0, N'db2777', 12, 1),
        (@CompId, N'V', N'Vắng mặt', 0, 0, 0, 0, 0, 0, 0, N'64748b', 13, 1),
        (@CompId, N'Off', N'Nghỉ tuần', 0, 0, 0, 0, 0, 0, 0, N'94a3b8', 14, 1);
END
GO

-- =========================================================================
-- PHASE 2 (ESS & CHẤM CÔNG DI ĐỘNG PWA) — SQL Server 2008 COMPATIBLE
-- =========================================================================

-- 1. Bổ sung các cột mở rộng cho bảng Phase 1
IF OBJECT_ID(N'dbo.Employees', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Employees' AND COLUMN_NAME = N'AttendanceSource')
        ALTER TABLE dbo.Employees ADD AttendanceSource NVARCHAR(10) NOT NULL CONSTRAINT DF_Employees_Source DEFAULT (N'APP');
END
GO

IF OBJECT_ID(N'dbo.RawPunches', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'RawPunches' AND COLUMN_NAME = N'Source')
        ALTER TABLE dbo.RawPunches ADD Source NVARCHAR(15) NOT NULL CONSTRAINT DF_RawPunches_Source DEFAULT (N'FILE');
END
GO

IF OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Users' AND COLUMN_NAME = N'EmployeeCode')
        ALTER TABLE dbo.Users ADD EmployeeCode NVARCHAR(30) NULL;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Users' AND COLUMN_NAME = N'LockedUntilUtc')
        ALTER TABLE dbo.Users ADD LockedUntilUtc DATETIME2(0) NULL;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Users' AND COLUMN_NAME = N'PrivacyConsentAtUtc')
        ALTER TABLE dbo.Users ADD PrivacyConsentAtUtc DATETIME2(0) NULL;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Users' AND COLUMN_NAME = N'PrivacyConsentVer')
        ALTER TABLE dbo.Users ADD PrivacyConsentVer VARCHAR(20) NULL;
END
GO

-- 2. Phân vai trò & Phạm vi quản trị HCNS
IF OBJECT_ID(N'dbo.UserRoles', N'U') IS NULL
CREATE TABLE dbo.UserRoles (
    UserID   INT         NOT NULL,
    RoleCode VARCHAR(20) NOT NULL,
    CONSTRAINT PK_UserRoles PRIMARY KEY (UserID, RoleCode),
    CONSTRAINT CK_UserRoles CHECK (RoleCode IN ('EMPLOYEE','HR','ADMIN','Operator')),
    CONSTRAINT FK_UserRoles_User FOREIGN KEY (UserID) REFERENCES dbo.Users(Id) ON DELETE CASCADE
);
GO

IF OBJECT_ID(N'dbo.HrBranchScopes', N'U') IS NULL
CREATE TABLE dbo.HrBranchScopes (
    UserID     INT          NOT NULL,
    BranchCode NVARCHAR(30) NOT NULL,
    FromDate   DATE         NOT NULL,
    ToDate     DATE         NULL,
    CONSTRAINT PK_HrScope PRIMARY KEY (UserID, BranchCode, FromDate),
    CONSTRAINT FK_HrScope_User FOREIGN KEY (UserID) REFERENCES dbo.Users(Id) ON DELETE CASCADE
);
GO

-- 3. Thiết bị chấm công 2 khe (Mobile / PC) & Refresh Tokens xoay vòng
IF OBJECT_ID(N'dbo.EmployeeDevices', N'U') IS NULL
CREATE TABLE dbo.EmployeeDevices (
    DeviceBindingID    INT IDENTITY(1,1) PRIMARY KEY,
    EmployeeCode       NVARCHAR(30) NOT NULL,
    DeviceType         VARCHAR(10)  NOT NULL,       -- 'MOBILE' | 'PC'
    SecretHash         CHAR(64)     NOT NULL,       -- SHA-256 của server secret token
    FingerprintHash    CHAR(64)     NULL,
    DeviceName         NVARCHAR(100) NULL,
    OperatingSystem    VARCHAR(50)  NULL,
    BrowserInfo        VARCHAR(100) NULL,
    RegisteredPublicIP VARCHAR(45)  NULL,
    ApprovalStatus     VARCHAR(10)  NOT NULL CONSTRAINT DF_Dev_Status DEFAULT ('PENDING'),
    IsActiveSlot       BIT          NOT NULL CONSTRAINT DF_Dev_Slot DEFAULT (1),
    RequestedAtUtc     DATETIME2(0) NOT NULL CONSTRAINT DF_Dev_Req DEFAULT (SYSUTCDATETIME()),
    DecidedByUserID    INT          NULL,
    DecidedAtUtc       DATETIME2(0) NULL,
    DecisionNote       NVARCHAR(255) NULL,
    LastUsedAtUtc      DATETIME2(0) NULL,
    LastUsedPublicIP   VARCHAR(45)  NULL,
    CONSTRAINT CK_Dev_Type   CHECK (DeviceType IN ('MOBILE','PC')),
    CONSTRAINT CK_Dev_Status CHECK (ApprovalStatus IN ('PENDING','APPROVED','REJECTED','REVOKED')),
    CONSTRAINT FK_Dev_Decider FOREIGN KEY (DecidedByUserID) REFERENCES dbo.Users(Id)
);
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_ActiveSlot' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
    DROP INDEX UX_Dev_ActiveSlot ON dbo.EmployeeDevices;
GO

-- Cho phép 1 tài khoản đăng ký nhiều địa chỉ MAC / thiết bị trên Mobile (Safari, PWA, App)
-- Chỉ giới hạn 1 khe PC hoạt động cho mỗi nhân viên
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_ActiveSlot_PC' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
CREATE UNIQUE NONCLUSTERED INDEX UX_Dev_ActiveSlot_PC ON dbo.EmployeeDevices(CompanyId, EmployeeCode) WHERE IsActiveSlot = 1 AND DeviceType = 'PC';
GO

-- Đảm bảo mỗi địa chỉ MAC / Fingerprint chỉ gán 1 lần cho cùng 1 nhân viên
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_Active_Emp_Fp' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
CREATE UNIQUE NONCLUSTERED INDEX UX_Dev_Active_Emp_Fp ON dbo.EmployeeDevices(CompanyId, EmployeeCode, FingerprintHash) WHERE FingerprintHash IS NOT NULL AND IsActiveSlot = 1;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_ActiveSecret')
CREATE UNIQUE NONCLUSTERED INDEX UX_Dev_ActiveSecret ON dbo.EmployeeDevices(SecretHash) WHERE IsActiveSlot = 1;
GO

-- Ràng buộc: Mỗi địa chỉ MAC của máy tính chỉ được gán cho 1 nhân viên duy nhất trong cùng hội sở (Chống chấm công hộ)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_EmployeeDevices_ActiveMac')
CREATE UNIQUE NONCLUSTERED INDEX UQ_EmployeeDevices_ActiveMac ON dbo.EmployeeDevices(CompanyId, FingerprintHash) WHERE FingerprintHash IS NOT NULL AND IsActiveSlot = 1 AND DeviceType = 'PC';
GO

IF OBJECT_ID(N'dbo.RefreshTokens', N'U') IS NULL
CREATE TABLE dbo.RefreshTokens (
    TokenID         BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserID          INT          NOT NULL,
    DeviceBindingID INT          NULL,
    TokenHash       CHAR(64)     NOT NULL,
    ExpiresAtUtc    DATETIME2(0) NOT NULL,
    RevokedAtUtc    DATETIME2(0) NULL,
    CreatedAtUtc    DATETIME2(0) NOT NULL CONSTRAINT DF_RT_Created DEFAULT (SYSUTCDATETIME()),
    CreatedPublicIP VARCHAR(45)  NULL,
    CONSTRAINT UQ_RT_TokenHash UNIQUE (TokenHash),
    CONSTRAINT FK_RT_User FOREIGN KEY (UserID) REFERENCES dbo.Users(Id) ON DELETE CASCADE,
    CONSTRAINT FK_RT_Dev  FOREIGN KEY (DeviceBindingID) REFERENCES dbo.EmployeeDevices(DeviceBindingID)
);
GO

-- 4. Phân công hội sở, Vị trí Geofence & Mạng Public IP
IF OBJECT_ID(N'dbo.EmployeeBranchAssignments', N'U') IS NULL
CREATE TABLE dbo.EmployeeBranchAssignments (
    AssignmentID INT IDENTITY(1,1) PRIMARY KEY,
    EmployeeCode NVARCHAR(30) NOT NULL,
    BranchCode   NVARCHAR(30) NOT NULL,
    IsPrimary    BIT          NOT NULL CONSTRAINT DF_EBA_Primary DEFAULT (0),
    FromDate     DATE         NOT NULL,
    ToDate       DATE         NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_EBA_Primary')
CREATE UNIQUE NONCLUSTERED INDEX UX_EBA_Primary ON dbo.EmployeeBranchAssignments(EmployeeCode) WHERE IsPrimary = 1 AND ToDate IS NULL;
GO

IF OBJECT_ID(N'dbo.BranchLocations', N'U') IS NULL
CREATE TABLE dbo.BranchLocations (
    LocationID   INT IDENTITY(1,1) PRIMARY KEY,
    BranchCode   NVARCHAR(30)  NOT NULL,
    LocationName NVARCHAR(100) NOT NULL,
    Latitude     DECIMAL(10,7) NOT NULL,
    Longitude    DECIMAL(10,7) NOT NULL,
    RadiusMeters INT           NOT NULL CONSTRAINT DF_Loc_Radius DEFAULT (50),
    IsActive     BIT           NOT NULL CONSTRAINT DF_Loc_Active DEFAULT (1),
    CONSTRAINT CK_Loc_Radius CHECK (RadiusMeters BETWEEN 20 AND 500)
);
GO

IF OBJECT_ID(N'dbo.BranchNetworks', N'U') IS NULL
CREATE TABLE dbo.BranchNetworks (
    NetworkID       INT IDENTITY(1,1) PRIMARY KEY,
    BranchCode      NVARCHAR(30)  NOT NULL,
    Cidr            VARCHAR(50)   NOT NULL,
    Description     NVARCHAR(100) NULL,
    IsActive        BIT           NOT NULL CONSTRAINT DF_Net_Active DEFAULT (1),
    ValidFrom       DATE          NOT NULL,
    ValidTo         DATE          NULL,
    CreatedByUserID INT           NULL,
    CreatedAtUtc    DATETIME2(0)  NOT NULL CONSTRAINT DF_Net_Created DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Net_Branch_Cidr UNIQUE (BranchCode, Cidr),
    CONSTRAINT FK_Net_User FOREIGN KEY (CreatedByUserID) REFERENCES dbo.Users(Id)
);
GO

-- 5. Lượt bấm chấm công Web/Mobile & Bảng quyết định
IF OBJECT_ID(N'dbo.WebAttendanceLogs', N'U') IS NULL
CREATE TABLE dbo.WebAttendanceLogs (
    WebLogID           BIGINT IDENTITY(1,1) PRIMARY KEY,
    ClientRequestId    UNIQUEIDENTIFIER NOT NULL,
    EmployeeCode       NVARCHAR(30)  NOT NULL,
    DeviceBindingID    INT           NULL,
    Channel            VARCHAR(10)   NOT NULL,             -- 'MOBILE_PWA' | 'PC_WEB'
    CheckTimeUtc       DATETIME2(3)  NOT NULL CONSTRAINT DF_Log_Time DEFAULT (SYSUTCDATETIME()),
    WorkDate           DATE          NOT NULL,
    DetectedBranchCode NVARCHAR(30)  NULL,
    CheckinPolicy      VARCHAR(25)   NOT NULL,
    Latitude           DECIMAL(10,7) NULL,
    Longitude          DECIMAL(10,7) NULL,
    GpsAccuracyMeters  DECIMAL(7,2)  NULL,
    DistanceMeters     DECIMAL(9,2)  NULL,
    ClientPublicIP     VARCHAR(45)   NOT NULL,
    IpOk               BIT           NULL,
    GpsState           VARCHAR(8)    NOT NULL,             -- OK | OUT | LOW_ACC | MISSING | NA
    VerificationStatus VARCHAR(15)   NOT NULL,             -- VALID | REVIEW | OUT_OF_OFFICE
    ReasonCode         VARCHAR(30)   NULL,                 -- GPS_DRIFT | OFF_NETWORK | OUTSIDE | WRONG_BRANCH | DEVICE_REJECTED
    ReviewState        VARCHAR(10)   NOT NULL CONSTRAINT DF_Log_RevState DEFAULT ('NONE'),
    ReviewedByUserID   INT           NULL,
    ReviewedAtUtc      DATETIME2(0)  NULL,
    ReviewNote         NVARCHAR(255) NULL,
    UserAgent          NVARCHAR(300) NULL,
    CONSTRAINT UQ_Log_Req UNIQUE (ClientRequestId),
    CONSTRAINT CK_Log_Channel CHECK (Channel IN ('MOBILE_PWA','PC_WEB')),
    CONSTRAINT CK_Log_Gps     CHECK (GpsState IN ('OK','OUT','LOW_ACC','MISSING','NA')),
    CONSTRAINT CK_Log_Verif   CHECK (VerificationStatus IN ('VALID','REVIEW','OUT_OF_OFFICE')),
    CONSTRAINT CK_Log_Review  CHECK (ReviewState IN ('NONE','PENDING','ACCEPTED','REJECTED')),
    CONSTRAINT FK_Log_Dev     FOREIGN KEY (DeviceBindingID) REFERENCES dbo.EmployeeDevices(DeviceBindingID) ON DELETE SET NULL,
    CONSTRAINT FK_Log_RevUser FOREIGN KEY (ReviewedByUserID) REFERENCES dbo.Users(Id)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Log_Emp_Date')
CREATE NONCLUSTERED INDEX IX_Log_Emp_Date ON dbo.WebAttendanceLogs(EmployeeCode, WorkDate, CheckTimeUtc);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Log_Review')
CREATE NONCLUSTERED INDEX IX_Log_Review ON dbo.WebAttendanceLogs(ReviewState, WorkDate);
GO

-- 6. Gộp dữ liệu ngày & Điều chỉnh giờ đã duyệt
IF OBJECT_ID(N'dbo.DailyPunchSummary', N'U') IS NULL
CREATE TABLE dbo.DailyPunchSummary (
    EmployeeCode     NVARCHAR(30) NOT NULL,
    WorkDate         DATE         NOT NULL,
    InTime           TIME(0)      NULL,
    OutTime          TIME(0)      NULL,
    Source           VARCHAR(12)  NOT NULL CONSTRAINT DF_DPS_Source DEFAULT ('APP'),
    InLogID          BIGINT       NULL,
    OutLogID         BIGINT       NULL,
    UsedPunchCount   INT          NOT NULL CONSTRAINT DF_DPS_PunchCount DEFAULT (0),
    HasPendingReview BIT          NOT NULL CONSTRAINT DF_DPS_Pending DEFAULT (0),
    BuiltAtUtc       DATETIME2(0) NOT NULL CONSTRAINT DF_DPS_Built DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_DailyPunch PRIMARY KEY (EmployeeCode, WorkDate)
);
GO

IF OBJECT_ID(N'dbo.TimeAdjustments', N'U') IS NULL
CREATE TABLE dbo.TimeAdjustments (
    AdjustmentID    INT IDENTITY(1,1) PRIMARY KEY,
    EmployeeCode    NVARCHAR(30) NOT NULL,
    WorkDate        DATE         NOT NULL,
    AdjInTime       TIME(0)      NULL,
    AdjOutTime      TIME(0)      NULL,
    SourceRequestID INT          NOT NULL,
    IsActive        BIT          NOT NULL CONSTRAINT DF_Adj_Active DEFAULT (1),
    CreatedAtUtc    DATETIME2(0) NOT NULL CONSTRAINT DF_Adj_Created DEFAULT (SYSUTCDATETIME())
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Adj_Active')
CREATE UNIQUE NONCLUSTERED INDEX UX_Adj_Active ON dbo.TimeAdjustments(EmployeeCode, WorkDate) WHERE IsActive = 1;
GO

-- 7. Đơn từ (Nghỉ phép / Giải trình) & File minh chứng
IF OBJECT_ID(N'dbo.EmployeeRequests', N'U') IS NULL
CREATE TABLE dbo.EmployeeRequests (
    RequestID        INT IDENTITY(1,1) PRIMARY KEY,
    RequestType      VARCHAR(15)   NOT NULL,        -- 'LEAVE' | 'REGULARIZATION'
    EmployeeCode     NVARCHAR(30)  NOT NULL,
    LeaveCode        NVARCHAR(10)  NULL,
    FromDate         DATE          NOT NULL,
    ToDate           DATE          NOT NULL,
    DayPart          VARCHAR(10)   NULL,            -- FULL | MORNING | AFTERNOON
    DaysRequested    DECIMAL(4,1)  NOT NULL,
    ReasonCode       VARCHAR(30)   NULL,
    Reason           NVARCHAR(500) NOT NULL,
    ActualTimeIn     TIME(0)       NULL,
    ActualTimeOut    TIME(0)       NULL,
    Status           VARCHAR(16)   NOT NULL CONSTRAINT DF_Req_Status DEFAULT ('PENDING_HR'),
    HRUserID         INT           NULL,
    HRDecidedAtUtc   DATETIME2(0)  NULL,
    HRNote           NVARCHAR(255) NULL,
    CancelledAtUtc   DATETIME2(0)  NULL,
    CreatedAtUtc     DATETIME2(0)  NOT NULL CONSTRAINT DF_Req_Created DEFAULT (SYSUTCDATETIME()),
    UpdatedAtUtc     DATETIME2(0)  NOT NULL CONSTRAINT DF_Req_Updated DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_Req_Type   CHECK (RequestType IN ('LEAVE','REGULARIZATION')),
    CONSTRAINT CK_Req_Status CHECK (Status IN ('PENDING_HR','APPROVED','REJECTED','CANCELLED')),
    CONSTRAINT CK_Req_Dates  CHECK (FromDate <= ToDate),
    CONSTRAINT FK_Req_HRUser FOREIGN KEY (HRUserID) REFERENCES dbo.Users(Id)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Req_Status')
CREATE NONCLUSTERED INDEX IX_Req_Status ON dbo.EmployeeRequests(Status, FromDate);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Req_Emp')
CREATE NONCLUSTERED INDEX IX_Req_Emp ON dbo.EmployeeRequests(EmployeeCode, FromDate, ToDate);
GO

IF OBJECT_ID(N'dbo.RequestAttachments', N'U') IS NULL
CREATE TABLE dbo.RequestAttachments (
    AttachmentID     INT IDENTITY(1,1) PRIMARY KEY,
    RequestID        INT          NOT NULL,
    OriginalFileName NVARCHAR(200) NOT NULL,
    StoredFileName   VARCHAR(100) NOT NULL,
    MimeType         VARCHAR(50)  NOT NULL,
    FileSizeBytes    INT          NOT NULL,
    Sha256           CHAR(64)     NOT NULL,
    UploadedAtUtc    DATETIME2(0) NOT NULL CONSTRAINT DF_Att_Created DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_Att_Req FOREIGN KEY (RequestID) REFERENCES dbo.EmployeeRequests(RequestID) ON DELETE CASCADE
);
GO

-- 8. Công bố bảng công phiên bản snapshot bất biến & Khiếu nại
IF OBJECT_ID(N'dbo.TimesheetPublications', N'U') IS NULL
CREATE TABLE dbo.TimesheetPublications (
    PublicationID     INT IDENTITY(1,1) PRIMARY KEY,
    PeriodID          INT          NOT NULL,
    BranchCode        NVARCHAR(30) NOT NULL,
    VersionNo         INT          NOT NULL CONSTRAINT DF_Pub_Ver DEFAULT (1),
    IsCurrent         BIT          NOT NULL CONSTRAINT DF_Pub_Current DEFAULT (1),
    PublishedByUserID INT          NOT NULL,
    PublishedAtUtc    DATETIME2(0) NOT NULL CONSTRAINT DF_Pub_Created DEFAULT (SYSUTCDATETIME()),
    RetractedAtUtc    DATETIME2(0) NULL,
    Note              NVARCHAR(255) NULL,
    CONSTRAINT UQ_Pub_Version UNIQUE (PeriodID, BranchCode, VersionNo),
    CONSTRAINT FK_Pub_Period FOREIGN KEY (PeriodID) REFERENCES dbo.Periods(Id),
    CONSTRAINT FK_Pub_User   FOREIGN KEY (PublishedByUserID) REFERENCES dbo.Users(Id)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Pub_Current')
CREATE UNIQUE NONCLUSTERED INDEX UX_Pub_Current ON dbo.TimesheetPublications(PeriodID, BranchCode) WHERE IsCurrent = 1;
GO

IF OBJECT_ID(N'dbo.TimesheetPublishedLines', N'U') IS NULL
CREATE TABLE dbo.TimesheetPublishedLines (
    LineID            INT IDENTITY(1,1) PRIMARY KEY,
    PublicationID     INT          NOT NULL,
    EmployeeCode      NVARCHAR(30) NOT NULL,
    DailyCodes        VARCHAR(400) NOT NULL,
    WorkDays          DECIMAL(5,1) NOT NULL,
    HolidayDays       DECIMAL(5,1) NOT NULL,
    AnnualLeaveDays   DECIMAL(5,1) NOT NULL,
    PaidLeaveDays     DECIMAL(5,1) NOT NULL,
    UnpaidLeaveDays   DECIMAL(5,1) NOT NULL,
    PaidDays          DECIMAL(5,1) NOT NULL,
    LateEarlyMinutes  INT          NOT NULL,
    LeaveBalanceAfter DECIMAL(5,1) NULL,
    Note              NVARCHAR(500) NULL,
    CONSTRAINT UQ_PubLine UNIQUE (PublicationID, EmployeeCode),
    CONSTRAINT FK_PubLine_Pub FOREIGN KEY (PublicationID) REFERENCES dbo.TimesheetPublications(PublicationID) ON DELETE CASCADE
);
GO

IF OBJECT_ID(N'dbo.TimesheetDisputes', N'U') IS NULL
CREATE TABLE dbo.TimesheetDisputes (
    DisputeID     INT IDENTITY(1,1) PRIMARY KEY,
    PublicationID INT           NOT NULL,
    EmployeeCode  NVARCHAR(30)  NOT NULL,
    WorkDate      DATE          NULL,
    Content       NVARCHAR(1000) NOT NULL,
    Status        VARCHAR(10)   NOT NULL CONSTRAINT DF_Disp_Status DEFAULT ('OPEN'),
    HRUserID      INT           NULL,
    HRResponse    NVARCHAR(500) NULL,
    CreatedAtUtc  DATETIME2(0)  NOT NULL CONSTRAINT DF_Disp_Created DEFAULT (SYSUTCDATETIME()),
    ResolvedAtUtc DATETIME2(0)  NULL,
    CONSTRAINT CK_Disp_Status CHECK (Status IN ('OPEN','ACCEPTED','REJECTED')),
    CONSTRAINT FK_Disp_Pub    FOREIGN KEY (PublicationID) REFERENCES dbo.TimesheetPublications(PublicationID),
    CONSTRAINT FK_Disp_HRUser FOREIGN KEY (HRUserID) REFERENCES dbo.Users(Id)
);
GO

-- 9. Thông báo, Cảnh báo HCNS & Nhật ký an ninh
IF OBJECT_ID(N'dbo.Notifications', N'U') IS NULL
CREATE TABLE dbo.Notifications (
    NotificationID BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserID         INT           NOT NULL,
    CompanyId      INT           NULL,
    BranchCode     NVARCHAR(50)  NULL,
    Title          NVARCHAR(120) NOT NULL,
    Body           NVARCHAR(300) NULL,
    LinkType       VARCHAR(20)   NULL,
    LinkID         INT           NULL,
    IsRead         BIT           NOT NULL CONSTRAINT DF_Noti_Read DEFAULT (0),
    CreatedAtUtc   DATETIME2(0)  NOT NULL CONSTRAINT DF_Noti_Created DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_Noti_User FOREIGN KEY (UserID) REFERENCES dbo.Users(Id) ON DELETE CASCADE,
    CONSTRAINT FK_Noti_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Noti_User')
CREATE NONCLUSTERED INDEX IX_Noti_User ON dbo.Notifications(UserID, IsRead, CreatedAtUtc);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Noti_User_Company')
CREATE NONCLUSTERED INDEX IX_Noti_User_Company ON dbo.Notifications(UserID, CompanyId, IsRead, CreatedAtUtc);
GO

IF OBJECT_ID(N'dbo.HrAlerts', N'U') IS NULL
CREATE TABLE dbo.HrAlerts (
    AlertID       INT IDENTITY(1,1) PRIMARY KEY,
    AlertType     VARCHAR(25)   NOT NULL,           -- IP_DRIFT | REPEAT_FLAG | DEVICE_ANOMALY
    BranchCode    NVARCHAR(30)  NULL,
    EmployeeCode  NVARCHAR(30)  NULL,
    Detail        NVARCHAR(500) NOT NULL,
    Status        VARCHAR(10)   NOT NULL CONSTRAINT DF_Alert_Status DEFAULT ('OPEN'),
    CreatedAtUtc  DATETIME2(0)  NOT NULL CONSTRAINT DF_Alert_Created DEFAULT (SYSUTCDATETIME()),
    AckedByUserID INT           NULL,
    AckedAtUtc    DATETIME2(0)  NULL,
    CONSTRAINT FK_Alert_User FOREIGN KEY (AckedByUserID) REFERENCES dbo.Users(Id)
);
GO

IF OBJECT_ID(N'dbo.SecurityAuditLog', N'U') IS NULL
CREATE TABLE dbo.SecurityAuditLog (
    LogID        BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserID       INT           NULL,
    EventType    VARCHAR(40)   NOT NULL,
    Detail       NVARCHAR(500) NULL,
    PublicIP     VARCHAR(45)   NULL,
    UserAgent    NVARCHAR(300) NULL,
    CreatedAtUtc DATETIME2(0)  NOT NULL CONSTRAINT DF_Sec_Created DEFAULT (SYSUTCDATETIME())
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Audit_Time')
CREATE NONCLUSTERED INDEX IX_Audit_Time ON dbo.SecurityAuditLog(CreatedAtUtc, EventType);
GO

IF OBJECT_ID(N'dbo.PlatformSettings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PlatformSettings (
        SettingKey   VARCHAR(50)   NOT NULL PRIMARY KEY,
        SettingValue NVARCHAR(MAX) NULL,
        Description  NVARCHAR(200) NULL,
        UpdatedAtUtc DATETIME2(0)  NOT NULL CONSTRAINT DF_Platform_Updated DEFAULT (SYSUTCDATETIME()),
        UpdatedBy    NVARCHAR(100) NULL
    );

    INSERT INTO dbo.PlatformSettings (SettingKey, SettingValue, Description)
    VALUES 
    ('SITE_TITLE', N'Hệ Thống Chấm Công Thông Minh', N'Tiêu đề hiển thị nền tảng'),
    ('SITE_SUBTITLE', N'Nền tảng Quản trị Chấm công & Nhân sự', N'Mô tả phụ'),
    ('LOGO_URL', N'', N'Đường dẫn logo thương hiệu'),
    ('FAVICON_URL', N'', N'Đường dẫn biểu tượng website'),
    ('COPYRIGHT_TEXT', N'© 2026 Bản quyền thuộc về Nền tảng Chấm công Doanh nghiệp.', N'Thông tin bản quyền chân trang');
END
GO

-- 10. ĐỒNG BỘ NÂNG CẤP: HỖ TRỢ TRÙNG MÃ NHÂN VIÊN GIỮA CÁC HỘI SỞ KHÁC NHAU (Idempotent)
-- Bổ sung CompanyId vào EmployeeRequests
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'EmployeeRequests' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.EmployeeRequests ADD CompanyId INT NULL CONSTRAINT FK_Req_Company REFERENCES dbo.Companies(Id);
END
GO

IF EXISTS (SELECT 1 FROM dbo.EmployeeRequests WHERE CompanyId IS NULL)
BEGIN
    UPDATE r SET r.CompanyId = e.CompanyId
    FROM dbo.EmployeeRequests r
    JOIN dbo.Employees e ON r.EmployeeCode = e.EmployeeCode
    WHERE r.CompanyId IS NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Req_Comp_Emp')
    CREATE NONCLUSTERED INDEX IX_Req_Comp_Emp ON dbo.EmployeeRequests(CompanyId, EmployeeCode);
GO

-- Bổ sung CompanyId vào EmployeeDevices
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'EmployeeDevices' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.EmployeeDevices ADD CompanyId INT NULL CONSTRAINT FK_Dev_Company REFERENCES dbo.Companies(Id);
END
GO

IF EXISTS (SELECT 1 FROM dbo.EmployeeDevices WHERE CompanyId IS NULL)
BEGIN
    UPDATE d SET d.CompanyId = e.CompanyId
    FROM dbo.EmployeeDevices d
    JOIN dbo.Employees e ON d.EmployeeCode = e.EmployeeCode
    WHERE d.CompanyId IS NULL;
END
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_ActiveSlot' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
    DROP INDEX UX_Dev_ActiveSlot ON dbo.EmployeeDevices;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_ActiveSlot_PC' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
    CREATE UNIQUE NONCLUSTERED INDEX UX_Dev_ActiveSlot_PC ON dbo.EmployeeDevices(CompanyId, EmployeeCode) WHERE IsActiveSlot = 1 AND DeviceType = 'PC';
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Dev_Active_Emp_Fp' AND object_id = OBJECT_ID('dbo.EmployeeDevices'))
    CREATE UNIQUE NONCLUSTERED INDEX UX_Dev_Active_Emp_Fp ON dbo.EmployeeDevices(CompanyId, EmployeeCode, FingerprintHash) WHERE FingerprintHash IS NOT NULL AND IsActiveSlot = 1;
GO

-- Bổ sung CompanyId vào DailyPunchSummary & Khóa chính
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'DailyPunchSummary' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.DailyPunchSummary ADD CompanyId INT NOT NULL CONSTRAINT DF_DPS_Comp DEFAULT (1);
END
GO

IF EXISTS (SELECT 1 FROM dbo.DailyPunchSummary WHERE CompanyId = 1)
BEGIN
    UPDATE s SET s.CompanyId = ISNULL(e.CompanyId, 1)
    FROM dbo.DailyPunchSummary s
    JOIN dbo.Employees e ON s.EmployeeCode = e.EmployeeCode
    WHERE s.CompanyId = 1;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE 
    WHERE TABLE_NAME = 'DailyPunchSummary' AND CONSTRAINT_NAME = 'PK_DailyPunch' AND COLUMN_NAME = 'CompanyId'
)
BEGIN
    ALTER TABLE dbo.DailyPunchSummary DROP CONSTRAINT PK_DailyPunch;
    ALTER TABLE dbo.DailyPunchSummary ADD CONSTRAINT PK_DailyPunch PRIMARY KEY (CompanyId, EmployeeCode, WorkDate);
END
GO

-- Bổ sung CompanyId vào TimeAdjustments
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'TimeAdjustments' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.TimeAdjustments ADD CompanyId INT NULL CONSTRAINT FK_Adj_Company REFERENCES dbo.Companies(Id);
END
GO

IF EXISTS (SELECT 1 FROM dbo.TimeAdjustments WHERE CompanyId IS NULL)
BEGIN
    UPDATE a SET a.CompanyId = e.CompanyId
    FROM dbo.TimeAdjustments a
    JOIN dbo.Employees e ON a.EmployeeCode = e.EmployeeCode
    WHERE a.CompanyId IS NULL;
END
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Adj_Active')
    DROP INDEX UX_Adj_Active ON dbo.TimeAdjustments;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Adj_Active')
    CREATE UNIQUE NONCLUSTERED INDEX UX_Adj_Active ON dbo.TimeAdjustments(CompanyId, EmployeeCode, WorkDate) WHERE IsActive = 1;
GO

-- Bổ sung CompanyId vào EmployeeBranchAssignments
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'EmployeeBranchAssignments' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.EmployeeBranchAssignments ADD CompanyId INT NULL CONSTRAINT FK_EBA_Company REFERENCES dbo.Companies(Id);
END
GO

IF EXISTS (SELECT 1 FROM dbo.EmployeeBranchAssignments WHERE CompanyId IS NULL)
BEGIN
    UPDATE a SET a.CompanyId = e.CompanyId
    FROM dbo.EmployeeBranchAssignments a
    JOIN dbo.Employees e ON a.EmployeeCode = e.EmployeeCode
    WHERE a.CompanyId IS NULL;
END
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_EBA_Primary')
    DROP INDEX UX_EBA_Primary ON dbo.EmployeeBranchAssignments;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_EBA_Primary')
    CREATE UNIQUE NONCLUSTERED INDEX UX_EBA_Primary ON dbo.EmployeeBranchAssignments(CompanyId, EmployeeCode) WHERE IsPrimary = 1 AND ToDate IS NULL;
GO

-- Bổ sung CompanyId vào WebAttendanceLogs
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'WebAttendanceLogs' AND COLUMN_NAME = 'CompanyId')
BEGIN
    ALTER TABLE dbo.WebAttendanceLogs ADD CompanyId INT NULL CONSTRAINT FK_Log_Company REFERENCES dbo.Companies(Id);
END
GO

IF EXISTS (SELECT 1 FROM dbo.WebAttendanceLogs WHERE CompanyId IS NULL)
BEGIN
    UPDATE l SET l.CompanyId = e.CompanyId
    FROM dbo.WebAttendanceLogs l
    JOIN dbo.Employees e ON l.EmployeeCode = e.EmployeeCode
    WHERE l.CompanyId IS NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Log_Comp_Emp_Date')
    CREATE NONCLUSTERED INDEX IX_Log_Comp_Emp_Date ON dbo.WebAttendanceLogs(CompanyId, EmployeeCode, WorkDate, CheckTimeUtc);
GO

-- 11. ĐỒNG BỘ NÂNG CẤP BẢNG MÃ QUY CHUẨN: V -> KP, XÓA NL, 1/2P -> P/2
IF EXISTS (SELECT 1 FROM dbo.AttendanceCodes WHERE Code = 'V')
BEGIN
    UPDATE source
    SET Code = 'KP', Name = N'Không Phép (KP)'
    FROM dbo.AttendanceCodes source
    WHERE source.Code = 'V'
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.AttendanceCodes target
          WHERE target.CompanyId = source.CompanyId AND target.Code = 'KP'
      );
END
GO

IF EXISTS (SELECT 1 FROM dbo.AttendanceCodes WHERE Code = 'NL')
BEGIN
    DELETE FROM dbo.AttendanceCodes WHERE Code = 'NL';
END
GO

IF EXISTS (SELECT 1 FROM dbo.AttendanceCodes WHERE Code = '1/2P')
BEGIN
    UPDATE source
    SET Code = 'P/2', Name = N'Nghỉ phép năm 1/2 ngày'
    FROM dbo.AttendanceCodes source
    WHERE source.Code = '1/2P'
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.AttendanceCodes target
          WHERE target.CompanyId = source.CompanyId AND target.Code = 'P/2'
      );
END
GO

-- 12. CỘT PHÂN LOẠI NHÂN SỰ: STANDARD | REMOTE | PARTTIME
IF OBJECT_ID(N'dbo.Employees', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'Employees' AND COLUMN_NAME = N'EmployeeType')
        ALTER TABLE dbo.Employees ADD EmployeeType NVARCHAR(20) NOT NULL CONSTRAINT DF_Employees_EmployeeType DEFAULT (N'STANDARD');
END
GO

-- 13. BẢNG ĐĂNG KÝ LỊCH LÀM VIỆC (DÀNH CHO REMOTE & PART-TIME)
IF OBJECT_ID(N'dbo.WorkSchedules', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkSchedules (
        ScheduleId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_tbl_WorkSchedules PRIMARY KEY,
        CompanyId INT NOT NULL,
        EmployeeId INT NULL,
        EmployeeCode NVARCHAR(30) NOT NULL,
        WorkDate DATE NOT NULL,
        ShiftCode NVARCHAR(20) NOT NULL CONSTRAINT DF_tbl_WorkSchedules_Shift DEFAULT (N'FULL'),
        StartTime NVARCHAR(10) NULL,
        EndTime NVARCHAR(10) NULL,
        Note NVARCHAR(250) NULL,
        Status NVARCHAR(20) NOT NULL CONSTRAINT DF_tbl_WorkSchedules_Status DEFAULT (N'REGISTERED'),
        RegisteredAtUtc DATETIME NOT NULL CONSTRAINT DF_tbl_WorkSchedules_RegAt DEFAULT (GETDATE()),
        RegisteredBy NVARCHAR(50) NULL,
        CONSTRAINT UQ_tbl_WorkSchedules_EmpDate UNIQUE (CompanyId, EmployeeCode, WorkDate)
    );
    CREATE NONCLUSTERED INDEX IX_tbl_WorkSchedules_CompDate ON dbo.WorkSchedules (CompanyId, WorkDate, EmployeeCode);
END
GO

-- 14. BỔ SUNG MÃ NGHỈ KHÔNG LƯƠNG KL CHO TẤT CẢ CÁC HỘI SỞ
IF OBJECT_ID(N'dbo.AttendanceCodes', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.AttendanceCodes (CompanyId, Code, Name, WorkValue, HolidayValue, AnnualLeaveValue, PaidLeaveValue, FundType, FundDeduct, IsHalfLeave, Color, SortOrder, IsSystem, Condition)
    SELECT c.Id, N'KL', N'Nghỉ không hưởng lương', 0, 0, 0, 0, 0, 0, 0, N'E2EFDA', 13, 1, N'Đã hết phép năm hoặc nghỉ việc riêng không hưởng lương; có đơn xin phép được duyệt'
    FROM dbo.Companies c
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AttendanceCodes a WHERE a.CompanyId = c.Id AND a.Code = N'KL');
END
GO



SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- SUPERBRAIN HRM ENTERPRISE - SQL SERVER MIGRATION (11 TABLES & EXPANSIONS)
-- Safe, Idempotent, Non-breaking for existing 40 tables
-- =========================================================================

-- MỞ RỘNG BẢNG dbo.Employees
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

-- 3. KHO CV & ỨNG VIÊN TUYỂN DỤNG (Candidates)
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

IF OBJECT_ID(N'dbo.Projects', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Projects (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_Projects PRIMARY KEY,
        CompanyId INT NOT NULL CONSTRAINT FK_hrm_Projects_Companies REFERENCES dbo.Companies(Id),
        DepartmentId INT NULL CONSTRAINT FK_hrm_Projects_Departments REFERENCES dbo.Departments(Id),
        Code VARCHAR(50) NOT NULL CONSTRAINT UQ_hrm_Projects_Code UNIQUE,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(1000) NULL,
        OwnerEmployeeId INT NOT NULL CONSTRAINT FK_hrm_Projects_Owner REFERENCES dbo.Employees(Id),
        StartDate DATE NOT NULL,
        DueDate DATE NOT NULL,
        ProgressPercent DECIMAL(5,2) NOT NULL CONSTRAINT DF_hrm_Projects_Progress DEFAULT (0),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_hrm_Projects_Status DEFAULT ('PLANNING'),
        Priority VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Projects_Priority DEFAULT ('MEDIUM'),
        Objectives NVARCHAR(2000) NULL,
        ExpectedBenefits NVARCHAR(2000) NULL,
        ActualOutcomes NVARCHAR(2000) NULL,
        CompletionScore INT NULL,
        CompletionRating VARCHAR(30) NULL,
        EvaluationNotes NVARCHAR(2000) NULL,
        EvaluatedByUserId INT NULL CONSTRAINT FK_hrm_Projects_EvaluatedBy REFERENCES dbo.Users(Id),
        EvaluatedAtUtc DATETIME2(0) NULL,
        CompletedAtUtc DATETIME2(0) NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_hrm_Projects_CreatedAt DEFAULT (SYSUTCDATETIME())
    );

    CREATE INDEX IX_hrm_Projects_Company ON dbo.Projects(CompanyId);
    CREATE INDEX IX_hrm_Projects_Status ON dbo.Projects(Status);
END
GO

IF OBJECT_ID(N'dbo.ProjectDepartments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectDepartments (
        ProjectId INT NOT NULL,
        DepartmentId INT NOT NULL,
        CONSTRAINT PK_hrm_ProjectDepartments PRIMARY KEY (ProjectId, DepartmentId),
        CONSTRAINT FK_hrm_ProjectDepartments_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_hrm_ProjectDepartments_Departments FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id)
    );
    CREATE INDEX IX_hrm_ProjectDepartments_Department ON dbo.ProjectDepartments(DepartmentId, ProjectId);
END
GO

INSERT INTO dbo.ProjectDepartments(ProjectId, DepartmentId)
SELECT project.Id, COALESCE(project.DepartmentId, owner.DepartmentId)
FROM dbo.Projects project
JOIN dbo.Employees owner ON owner.Id = project.OwnerEmployeeId
WHERE COALESCE(project.DepartmentId, owner.DepartmentId) IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.ProjectDepartments participant
      WHERE participant.ProjectId = project.Id
        AND participant.DepartmentId = COALESCE(project.DepartmentId, owner.DepartmentId)
  );
GO

IF OBJECT_ID(N'dbo.Tasks', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Tasks (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_Tasks PRIMARY KEY,
        TaskType VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Tasks_Type DEFAULT ('TODO'),
        ProjectId INT NULL CONSTRAINT FK_hrm_Tasks_Projects REFERENCES dbo.Projects(Id),
        CompanyId INT NOT NULL CONSTRAINT FK_hrm_Tasks_Companies REFERENCES dbo.Companies(Id),
        DepartmentId INT NULL CONSTRAINT FK_hrm_Tasks_Departments REFERENCES dbo.Departments(Id),
        Title NVARCHAR(250) NOT NULL,
        Description NVARCHAR(1000) NULL,
        AssigneeId INT NOT NULL CONSTRAINT FK_hrm_Tasks_Assignee REFERENCES dbo.Employees(Id),
        BackupAssigneeId INT NULL CONSTRAINT FK_hrm_Tasks_Backup REFERENCES dbo.Employees(Id),
        AssignedByUserId INT NOT NULL CONSTRAINT FK_hrm_Tasks_AssignedBy REFERENCES dbo.Users(Id),
        StartDate DATETIME2 NULL,
        DueDate DATETIME2 NOT NULL,
        CompletedAt DATETIME2 NULL,
        Priority VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Tasks_Priority DEFAULT ('MEDIUM'),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_hrm_Tasks_Status DEFAULT ('TODO'),
        BlockerReason NVARCHAR(500) NULL,
        ProgressPercent INT NOT NULL CONSTRAINT DF_hrm_Tasks_Progress DEFAULT (0),
        RecurrenceRule VARCHAR(50) NULL,
        IsTemplate BIT NOT NULL CONSTRAINT DF_hrm_Tasks_IsTemplate DEFAULT (0),
        RequireAttachment BIT NOT NULL CONSTRAINT DF_hrm_Tasks_RequireAttachment DEFAULT (0),
        AttachmentType VARCHAR(10) NULL,
        AttachmentName NVARCHAR(255) NULL,
        AttachmentUrl NVARCHAR(1000) NULL,
        AttachmentStoredFileName VARCHAR(100) NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_hrm_Tasks_CreatedAt DEFAULT (SYSUTCDATETIME())
    );

    CREATE INDEX IX_hrm_Tasks_Assignee ON dbo.Tasks(AssigneeId, DueDate);
    CREATE INDEX IX_hrm_Tasks_Project ON dbo.Tasks(ProjectId);
    CREATE INDEX IX_hrm_Tasks_Status ON dbo.Tasks(Status);
    CREATE INDEX IX_hrm_Tasks_Template ON dbo.Tasks(IsTemplate, TaskType);
END
GO

INSERT INTO dbo.ProjectDepartments(ProjectId, DepartmentId)
SELECT DISTINCT task.ProjectId, task.DepartmentId
FROM dbo.Tasks task
WHERE task.ProjectId IS NOT NULL
  AND task.DepartmentId IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.ProjectDepartments participant
      WHERE participant.ProjectId = task.ProjectId
        AND participant.DepartmentId = task.DepartmentId
  );
GO

IF OBJECT_ID(N'dbo.TaskChecklists', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaskChecklists (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hrm_TaskChecklists PRIMARY KEY,
        TaskId INT NOT NULL CONSTRAINT FK_hrm_TaskChecklists_Tasks REFERENCES dbo.Tasks(Id) ON DELETE CASCADE,
        StepOrder INT NOT NULL CONSTRAINT DF_hrm_TaskChecklists_Order DEFAULT (1),
        ItemTitle NVARCHAR(300) NOT NULL,
        IsCompleted BIT NOT NULL CONSTRAINT DF_hrm_TaskChecklists_IsCompleted DEFAULT (0),
        CompletedByUserId INT NULL CONSTRAINT FK_hrm_TaskChecklists_CompletedBy REFERENCES dbo.Users(Id),
        CompletedAt DATETIME2 NULL
    );

    CREATE INDEX IX_hrm_TaskChecklists_TaskId ON dbo.TaskChecklists(TaskId);
END
GO

IF OBJECT_ID(N'dbo.Assets', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Assets (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Assets PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL,
        AssetCode VARCHAR(50) NOT NULL,
        AssetName NVARCHAR(200) NOT NULL,
        Category VARCHAR(30) NOT NULL,
        IdentifierInfo NVARCHAR(200) NULL,
        Specifications NVARCHAR(500) NULL,
        WarrantyUntil DATE NULL,
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_Assets_Status DEFAULT ('AVAILABLE'),
        CurrentEmployeeId INT NULL,
        CurrentDepartmentId INT NULL,
        AssignedDate DATE NULL,
        ConditionNote NVARCHAR(500) NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_Assets_CreatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT UQ_Assets_AssetCode UNIQUE (AssetCode),
        CONSTRAINT FK_Assets_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT FK_Assets_Employee FOREIGN KEY (CurrentEmployeeId) REFERENCES dbo.Employees(Id),
        CONSTRAINT FK_Assets_Department FOREIGN KEY (CurrentDepartmentId) REFERENCES dbo.Departments(Id)
    );

    CREATE INDEX IX_Assets_Company_Status ON dbo.Assets(CompanyId, Status);
END
GO

IF OBJECT_ID(N'dbo.AssetHistories', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AssetHistories (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AssetHistories PRIMARY KEY CLUSTERED,
        AssetId INT NOT NULL,
        ActionType VARCHAR(30) NOT NULL,
        EmployeeId INT NULL,
        DepartmentId INT NULL,
        ActionDate DATETIME2(7) NOT NULL CONSTRAINT DF_AssetHistories_ActionDate DEFAULT (SYSDATETIME()),
        ConditionNote NVARCHAR(500) NULL,
        HandoverFileUrl NVARCHAR(500) NULL,
        PerformedByUserId INT NOT NULL,
        CONSTRAINT FK_AssetHist_Asset FOREIGN KEY (AssetId) REFERENCES dbo.Assets(Id) ON DELETE CASCADE,
        CONSTRAINT FK_AssetHist_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
        CONSTRAINT FK_AssetHist_Dept FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id),
        CONSTRAINT FK_AssetHist_User FOREIGN KEY (PerformedByUserId) REFERENCES dbo.Users(Id)
    );

    CREATE INDEX IX_AssetHistories_Asset_ActionDate ON dbo.AssetHistories(AssetId, ActionDate);
END
GO

IF OBJECT_ID(N'dbo.AssetHistories', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.AssetHistories', N'RepairCost') IS NULL
        ALTER TABLE dbo.AssetHistories ADD RepairCost DECIMAL(18,2) NULL;
    IF COL_LENGTH(N'dbo.AssetHistories', N'RepairVendor') IS NULL
        ALTER TABLE dbo.AssetHistories ADD RepairVendor NVARCHAR(200) NULL;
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
    DECLARE @preserveNewEmployeePositionId BIT = 0;
    IF OBJECT_ID(N'dbo.JobPositions', N'U') IS NOT NULL
       AND EXISTS (
            SELECT 1
            FROM sys.foreign_keys fk
            INNER JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
            INNER JOIN sys.columns c ON c.object_id = fkc.parent_object_id AND c.column_id = fkc.parent_column_id
            WHERE fk.parent_object_id = OBJECT_ID(N'dbo.Employees')
              AND fk.referenced_object_id = OBJECT_ID(N'dbo.JobPositions')
              AND c.name = N'PositionId'
       )
        SET @preserveNewEmployeePositionId = 1;

    IF COL_LENGTH(N'dbo.Employees', N'PositionTitle') IS NULL
        ALTER TABLE dbo.Employees ADD PositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.Candidates', N'PositionTitle') IS NULL
        ALTER TABLE dbo.Candidates ADD PositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.CareerHistories', N'FromPositionTitle') IS NULL
        ALTER TABLE dbo.CareerHistories ADD FromPositionTitle NVARCHAR(150) NULL;
    IF COL_LENGTH(N'dbo.CareerHistories', N'ToPositionTitle') IS NULL
        ALTER TABLE dbo.CareerHistories ADD ToPositionTitle NVARCHAR(150) NULL;

    IF COL_LENGTH(N'dbo.Employees', N'PositionId') IS NOT NULL AND @preserveNewEmployeePositionId = 0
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
          AND ((i.object_id = OBJECT_ID(N'dbo.Employees') AND c.name = N'PositionId' AND @preserveNewEmployeePositionId = 0)
            OR (i.object_id = OBJECT_ID(N'dbo.Candidates') AND c.name = N'PositionId')
            OR (i.object_id = OBJECT_ID(N'dbo.CareerHistories') AND c.name IN (N'FromPositionId', N'ToPositionId')))
    ) idx;
    IF LEN(@positionIndexSql) > 0 EXEC sp_executesql @positionIndexSql;

    IF COL_LENGTH(N'dbo.Employees', N'PositionId') IS NOT NULL AND @preserveNewEmployeePositionId = 0
        EXEC sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN PositionId';
    IF COL_LENGTH(N'dbo.Candidates', N'PositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.Candidates DROP COLUMN PositionId';
    IF COL_LENGTH(N'dbo.CareerHistories', N'FromPositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.CareerHistories DROP COLUMN FromPositionId';
    IF COL_LENGTH(N'dbo.CareerHistories', N'ToPositionId') IS NOT NULL EXEC sp_executesql N'ALTER TABLE dbo.CareerHistories DROP COLUMN ToPositionId';
    DROP TABLE dbo.hrm_JobPositions;
END
GO

IF OBJECT_ID(N'dbo.JobPositions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.JobPositions
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_JobPositions PRIMARY KEY,
        CompanyId INT NOT NULL,
        DepartmentId INT NOT NULL,
        ParentPositionId INT NULL,
        Code NVARCHAR(50) NOT NULL,
        Title NVARCHAR(150) NOT NULL,
        HeadcountQuota INT NOT NULL CONSTRAINT DF_JobPositions_HeadcountQuota DEFAULT (1),
        IsActive BIT NOT NULL CONSTRAINT DF_JobPositions_IsActive DEFAULT (1),
        CreatedAt DATETIME NOT NULL CONSTRAINT DF_JobPositions_CreatedAt DEFAULT (GETUTCDATE()),
        CONSTRAINT FK_JobPositions_Companies FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT FK_JobPositions_Departments FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id),
        CONSTRAINT FK_JobPositions_ParentPosition FOREIGN KEY (ParentPositionId) REFERENCES dbo.JobPositions(Id)
    );

    CREATE UNIQUE INDEX UX_JobPositions_Company_Code ON dbo.JobPositions(CompanyId, Code);
    CREATE UNIQUE INDEX UX_JobPositions_Company_Department_Title ON dbo.JobPositions(CompanyId, DepartmentId, Title);
END
GO

IF COL_LENGTH(N'dbo.JobPositions', N'ParentPositionId') IS NULL
    ALTER TABLE dbo.JobPositions ADD ParentPositionId INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_JobPositions_ParentPosition')
    ALTER TABLE dbo.JobPositions
        ADD CONSTRAINT FK_JobPositions_ParentPosition
        FOREIGN KEY (ParentPositionId) REFERENCES dbo.JobPositions(Id);
GO

IF COL_LENGTH(N'dbo.Employees', N'PositionId') IS NULL
    ALTER TABLE dbo.Employees ADD PositionId INT NULL;
GO

UPDATE e
SET PositionId = NULL
FROM dbo.Employees e
WHERE e.PositionId IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.JobPositions p WHERE p.Id = e.PositionId);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_Employees_JobPositions_PositionId'
      AND parent_object_id = OBJECT_ID(N'dbo.Employees')
)
    ALTER TABLE dbo.Employees
        ADD CONSTRAINT FK_Employees_JobPositions_PositionId
        FOREIGN KEY (PositionId) REFERENCES dbo.JobPositions(Id);
GO

;WITH LegacyTitles AS
(
    SELECT
        e.CompanyId,
        e.DepartmentId,
        MIN(LTRIM(RTRIM(e.PositionTitle))) AS Title
    FROM dbo.Employees e
    WHERE e.DepartmentId IS NOT NULL
      AND NULLIF(LTRIM(RTRIM(e.PositionTitle)), N'') IS NOT NULL
    GROUP BY e.CompanyId, e.DepartmentId, UPPER(LTRIM(RTRIM(e.PositionTitle)))
)
INSERT INTO dbo.JobPositions (CompanyId, DepartmentId, Code, Title, HeadcountQuota, IsActive)
SELECT
    legacy.CompanyId,
    legacy.DepartmentId,
    N'MIG_' + CONVERT(NVARCHAR(36), NEWID()),
    legacy.Title,
    1,
    1
FROM LegacyTitles legacy
WHERE NOT EXISTS (
    SELECT 1
    FROM dbo.JobPositions p
    WHERE p.CompanyId = legacy.CompanyId
      AND p.DepartmentId = legacy.DepartmentId
      AND UPPER(LTRIM(RTRIM(p.Title))) = UPPER(LTRIM(RTRIM(legacy.Title)))
);
GO

UPDATE e
SET PositionTitle = p.Title
FROM dbo.Employees e
INNER JOIN dbo.JobPositions p ON p.Id = e.PositionId
WHERE ISNULL(e.PositionTitle, N'') <> p.Title;
GO

UPDATE e
SET PositionId = p.Id,
    PositionTitle = p.Title
FROM dbo.Employees e
INNER JOIN dbo.JobPositions p
    ON p.CompanyId = e.CompanyId
   AND p.DepartmentId = e.DepartmentId
   AND UPPER(LTRIM(RTRIM(p.Title))) = UPPER(LTRIM(RTRIM(e.PositionTitle)))
WHERE e.PositionId IS NULL
  AND e.DepartmentId IS NOT NULL
  AND NULLIF(LTRIM(RTRIM(e.PositionTitle)), N'') IS NOT NULL;
GO

IF OBJECT_ID(N'dbo.PositionRequirementProfiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PositionRequirementProfiles
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PositionRequirementProfiles PRIMARY KEY,
        CompanyId INT NOT NULL,
        DepartmentId INT NOT NULL,
        PositionId INT NULL,
        Summary NVARCHAR(500) NULL,
        HiringSkills NVARCHAR(1000) NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_PositionRequirementProfiles_IsActive DEFAULT (1),
        CreatedByUserId INT NOT NULL,
        UpdatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_PositionRequirementProfiles_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT FK_PositionRequirementProfiles_Companies FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT FK_PositionRequirementProfiles_Departments FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id),
        CONSTRAINT FK_PositionRequirementProfiles_JobPositions FOREIGN KEY (PositionId) REFERENCES dbo.JobPositions(Id),
        CONSTRAINT FK_PositionRequirementProfiles_Users FOREIGN KEY (CreatedByUserId) REFERENCES dbo.Users(Id)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PositionRequirementProfiles') AND name = N'UX_PositionRequirementProfiles_Dept_Position')
    CREATE UNIQUE INDEX UX_PositionRequirementProfiles_Dept_Position
        ON dbo.PositionRequirementProfiles(CompanyId, DepartmentId, PositionId);
GO

IF OBJECT_ID(N'dbo.PositionRequirementItems', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PositionRequirementItems
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PositionRequirementItems PRIMARY KEY,
        ProfileId INT NOT NULL,
        SortOrder INT NOT NULL CONSTRAINT DF_PositionRequirementItems_SortOrder DEFAULT (1),
        RequirementTitle NVARCHAR(250) NOT NULL,
        ExpectedOutcome NVARCHAR(500) NULL,
        Frequency VARCHAR(20) NOT NULL CONSTRAINT DF_PositionRequirementItems_Frequency DEFAULT ('DAILY'),
        PriorityLevel VARCHAR(20) NOT NULL CONSTRAINT DF_PositionRequirementItems_PriorityLevel DEFAULT ('CORE'),
        RequireDeliverableFile BIT NOT NULL CONSTRAINT DF_PositionRequirementItems_RequireDeliverableFile DEFAULT (0),
        NeedDirectorApproval BIT NOT NULL CONSTRAINT DF_PositionRequirementItems_NeedDirectorApproval DEFAULT (0),
        DefaultChecklistJson NVARCHAR(MAX) NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_PositionRequirementItems_IsActive DEFAULT (1),
        CONSTRAINT FK_PositionRequirementItems_Profiles FOREIGN KEY (ProfileId)
            REFERENCES dbo.PositionRequirementProfiles(Id) ON DELETE CASCADE
    );
END
GO

IF OBJECT_ID(N'dbo.ProjectDeliverables', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectDeliverables
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ProjectDeliverables PRIMARY KEY,
        ProjectId INT NOT NULL,
        DepartmentId INT NOT NULL,
        RequirementItemId INT NULL,
        Title NVARCHAR(250) NOT NULL,
        LeadEmployeeId INT NOT NULL,
        DueDate DATE NOT NULL,
        RequireEvidence BIT NOT NULL CONSTRAINT DF_ProjectDeliverables_RequireEvidence DEFAULT (1),
        EvidenceFileUrl NVARCHAR(500) NULL,
        NeedDirectorApproval BIT NOT NULL CONSTRAINT DF_ProjectDeliverables_NeedDirectorApproval DEFAULT (1),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_ProjectDeliverables_Status DEFAULT ('IN_PROGRESS'),
        ProgressPercent INT NOT NULL CONSTRAINT DF_ProjectDeliverables_Progress DEFAULT (0),
        ApprovedByUserId INT NULL,
        ApprovedAt DATETIME2(7) NULL,
        DirectorNote NVARCHAR(500) NULL,
        CONSTRAINT FK_ProjectDeliverables_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ProjectDeliverables_Departments FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id),
        CONSTRAINT FK_ProjectDeliverables_RequirementItems FOREIGN KEY (RequirementItemId) REFERENCES dbo.PositionRequirementItems(Id),
        CONSTRAINT FK_ProjectDeliverables_LeadEmployees FOREIGN KEY (LeadEmployeeId) REFERENCES dbo.Employees(Id),
        CONSTRAINT FK_ProjectDeliverables_ApprovedByUsers FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.Users(Id)
    );
END
GO

IF COL_LENGTH(N'dbo.Projects', N'UseDeliverables') IS NULL
    ALTER TABLE dbo.Projects ADD UseDeliverables BIT NOT NULL CONSTRAINT DF_Projects_UseDeliverables DEFAULT (0);
IF COL_LENGTH(N'dbo.Projects', N'FinalDeliverableUrl') IS NULL
    ALTER TABLE dbo.Projects ADD FinalDeliverableUrl NVARCHAR(500) NULL;
IF COL_LENGTH(N'dbo.Projects', N'DirectorApprovedAt') IS NULL
    ALTER TABLE dbo.Projects ADD DirectorApprovedAt DATETIME2(7) NULL;
IF COL_LENGTH(N'dbo.Projects', N'Objectives') IS NULL
    ALTER TABLE dbo.Projects ADD Objectives NVARCHAR(2000) NULL;
IF COL_LENGTH(N'dbo.Projects', N'ExpectedBenefits') IS NULL
    ALTER TABLE dbo.Projects ADD ExpectedBenefits NVARCHAR(2000) NULL;
IF COL_LENGTH(N'dbo.Projects', N'ActualOutcomes') IS NULL
    ALTER TABLE dbo.Projects ADD ActualOutcomes NVARCHAR(2000) NULL;
IF COL_LENGTH(N'dbo.Projects', N'CompletionScore') IS NULL
    ALTER TABLE dbo.Projects ADD CompletionScore INT NULL;
IF COL_LENGTH(N'dbo.Projects', N'CompletionRating') IS NULL
    ALTER TABLE dbo.Projects ADD CompletionRating VARCHAR(30) NULL;
IF COL_LENGTH(N'dbo.Projects', N'EvaluationNotes') IS NULL
    ALTER TABLE dbo.Projects ADD EvaluationNotes NVARCHAR(2000) NULL;
IF COL_LENGTH(N'dbo.Projects', N'EvaluatedByUserId') IS NULL
    ALTER TABLE dbo.Projects ADD EvaluatedByUserId INT NULL;
IF COL_LENGTH(N'dbo.Projects', N'EvaluatedAtUtc') IS NULL
    ALTER TABLE dbo.Projects ADD EvaluatedAtUtc DATETIME2(0) NULL;
IF COL_LENGTH(N'dbo.Projects', N'CompletedAtUtc') IS NULL
    ALTER TABLE dbo.Projects ADD CompletedAtUtc DATETIME2(0) NULL;
GO

IF COL_LENGTH(N'dbo.Tasks', N'DeliverableId') IS NULL
    ALTER TABLE dbo.Tasks ADD DeliverableId INT NULL;
IF COL_LENGTH(N'dbo.Tasks', N'RequirementItemId') IS NULL
    ALTER TABLE dbo.Tasks ADD RequirementItemId INT NULL;
IF COL_LENGTH(N'dbo.Tasks', N'AttachmentType') IS NULL
    ALTER TABLE dbo.Tasks ADD AttachmentType VARCHAR(10) NULL;
IF COL_LENGTH(N'dbo.Tasks', N'AttachmentName') IS NULL
    ALTER TABLE dbo.Tasks ADD AttachmentName NVARCHAR(255) NULL;
IF COL_LENGTH(N'dbo.Tasks', N'AttachmentUrl') IS NULL
    ALTER TABLE dbo.Tasks ADD AttachmentUrl NVARCHAR(1000) NULL;
IF COL_LENGTH(N'dbo.Tasks', N'AttachmentStoredFileName') IS NULL
    ALTER TABLE dbo.Tasks ADD AttachmentStoredFileName VARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.Tasks', N'RequireAttachment') IS NULL
    ALTER TABLE dbo.Tasks ADD RequireAttachment BIT NOT NULL CONSTRAINT DF_hrm_Tasks_RequireAttachment DEFAULT (0);
IF COL_LENGTH(N'dbo.Tasks', N'TodayFocusDate') IS NULL
    ALTER TABLE dbo.Tasks ADD TodayFocusDate DATE NULL;
IF COL_LENGTH(N'dbo.Tasks', N'TodayFocusNote') IS NULL
    ALTER TABLE dbo.Tasks ADD TodayFocusNote NVARCHAR(500) NULL;
IF COL_LENGTH(N'dbo.Tasks', N'TodayMarkedAt') IS NULL
    ALTER TABLE dbo.Tasks ADD TodayMarkedAt DATETIME2(0) NULL;
GO

IF OBJECT_ID(N'dbo.LeaveAnnualResets', N'U') IS NULL
CREATE TABLE dbo.LeaveAnnualResets (
    Id                      INT IDENTITY(1,1) PRIMARY KEY,
    CompanyId               INT           NOT NULL,
    Year                    SMALLINT      NOT NULL,
    CapDays                 DECIMAL(5,2)  NOT NULL CONSTRAINT DF_LeaveAnnualResets_Cap DEFAULT (3.00),
    AffectedEmployeesCount  INT           NOT NULL CONSTRAINT DF_LeaveAnnualResets_Aff DEFAULT (0),
    UnchangedEmployeesCount INT           NOT NULL CONSTRAINT DF_LeaveAnnualResets_Unc DEFAULT (0),
    TotalDeductedDays       DECIMAL(8,2)  NOT NULL CONSTRAINT DF_LeaveAnnualResets_Ded DEFAULT (0.00),
    ResetBy                 NVARCHAR(100) NOT NULL,
    ResetAt                 DATETIME2(0)  NOT NULL CONSTRAINT DF_LeaveAnnualResets_At DEFAULT (GETDATE()),
    Note                    NVARCHAR(500) NULL,
    CONSTRAINT UQ_LeaveAnnualResets_Company_Year UNIQUE (CompanyId, Year),
    CONSTRAINT FK_LeaveAnnualResets_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id) ON DELETE CASCADE
);
GO

IF OBJECT_ID(N'dbo.WebAttendanceLogs', N'U') IS NOT NULL
BEGIN
    IF EXISTS (
        SELECT 1
        FROM sys.foreign_keys fk
        WHERE fk.name = N'FK_Log_Dev'
          AND fk.parent_object_id = OBJECT_ID(N'dbo.WebAttendanceLogs')
          AND fk.delete_referential_action <> 2 -- SET_NULL
    )
    BEGIN
        ALTER TABLE dbo.WebAttendanceLogs DROP CONSTRAINT FK_Log_Dev;
    END

    IF EXISTS (
        SELECT 1
        FROM sys.columns c
        WHERE c.object_id = OBJECT_ID(N'dbo.WebAttendanceLogs')
          AND c.name = N'DeviceBindingID'
          AND c.is_nullable = 0
    )
    BEGIN
        ALTER TABLE dbo.WebAttendanceLogs ALTER COLUMN DeviceBindingID INT NULL;
    END

    IF NOT EXISTS (
        SELECT 1
        FROM sys.foreign_keys fk
        WHERE fk.name = N'FK_Log_Dev'
          AND fk.parent_object_id = OBJECT_ID(N'dbo.WebAttendanceLogs')
    )
    BEGIN
        ALTER TABLE dbo.WebAttendanceLogs
            ADD CONSTRAINT FK_Log_Dev FOREIGN KEY (DeviceBindingID)
            REFERENCES dbo.EmployeeDevices(DeviceBindingID) ON DELETE SET NULL;
    END
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Tasks_ProjectDeliverables_DeliverableId')
    ALTER TABLE dbo.Tasks ADD CONSTRAINT FK_Tasks_ProjectDeliverables_DeliverableId
        FOREIGN KEY (DeliverableId) REFERENCES dbo.ProjectDeliverables(Id);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Tasks_PositionRequirementItems_RequirementItemId')
    ALTER TABLE dbo.Tasks ADD CONSTRAINT FK_Tasks_PositionRequirementItems_RequirementItemId
        FOREIGN KEY (RequirementItemId) REFERENCES dbo.PositionRequirementItems(Id);
GO

IF OBJECT_ID(N'dbo.Tasks', N'U') IS NOT NULL
BEGIN
    UPDATE dbo.Tasks
    SET Status = 'BACKLOG'
    WHERE UPPER(LTRIM(RTRIM(Status))) = 'REVIEW';
END
GO

IF COL_LENGTH(N'dbo.Candidates', N'PositionId') IS NULL
    ALTER TABLE dbo.Candidates ADD PositionId INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Candidates_JobPositions_PositionId')
    ALTER TABLE dbo.Candidates ADD CONSTRAINT FK_Candidates_JobPositions_PositionId
        FOREIGN KEY (PositionId) REFERENCES dbo.JobPositions(Id);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Candidates') AND name = N'IX_Candidates_PositionId')
    CREATE NONCLUSTERED INDEX IX_Candidates_PositionId ON dbo.Candidates(PositionId);
GO

IF OBJECT_ID(N'dbo.CandidateInterviewScores', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CandidateInterviewScores (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CandidateInterviewScores PRIMARY KEY,
        InterviewId INT NOT NULL,
        RequirementItemId INT NULL,
        CriterionTitle NVARCHAR(250) NOT NULL,
        Score DECIMAL(4,2) NOT NULL,
        Feedback NVARCHAR(500) NULL,
        CONSTRAINT FK_CandidateInterviewScores_Interviews FOREIGN KEY (InterviewId)
            REFERENCES dbo.CandidateInterviews(Id) ON DELETE CASCADE,
        CONSTRAINT FK_CandidateInterviewScores_RequirementItems FOREIGN KEY (RequirementItemId)
            REFERENCES dbo.PositionRequirementItems(Id),
        CONSTRAINT CK_CandidateInterviewScores_Score CHECK (Score >= 1 AND Score <= 10)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.CandidateInterviewScores') AND name = N'IX_CandidateInterviewScores_Interview')
    CREATE NONCLUSTERED INDEX IX_CandidateInterviewScores_Interview ON dbo.CandidateInterviewScores(InterviewId);
GO

-- =========================================================================
-- OFFBOARDING PER-COMPANY CHECKLIST TEMPLATES & HANDOVER ATTACHMENTS
-- =========================================================================
IF OBJECT_ID(N'dbo.OffboardingRequests', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.OffboardingRequests', N'Reason') IS NULL
        ALTER TABLE dbo.OffboardingRequests ADD Reason NVARCHAR(500) NULL;
END
GO

IF OBJECT_ID(N'dbo.OffboardingChecklists', N'U') IS NOT NULL
BEGIN
    ALTER TABLE dbo.OffboardingChecklists ALTER COLUMN Category VARCHAR(50) NOT NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'CategoryLabel') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD CategoryLabel NVARCHAR(120) NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'Description') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD Description NVARCHAR(500) NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'SortOrder') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD SortOrder INT NOT NULL CONSTRAINT DF_OffboardingChecklist_SortOrder DEFAULT (1);
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'RequireAttachment') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD RequireAttachment BIT NOT NULL CONSTRAINT DF_OffboardingChecklist_ReqAttach DEFAULT (0);
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'RequireHandoverConfirm') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD RequireHandoverConfirm BIT NOT NULL CONSTRAINT DF_OffboardingChecklist_ReqHandover DEFAULT (0);
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'HandoverConfirmed') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD HandoverConfirmed BIT NOT NULL CONSTRAINT DF_OffboardingChecklist_HandoverConfirmed DEFAULT (0);
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'HandoverConfirmedByUserId') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD HandoverConfirmedByUserId INT NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'HandoverConfirmedAt') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD HandoverConfirmedAt DATETIME2(0) NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'HandoverNote') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD HandoverNote NVARCHAR(500) NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'LinkedTaskId') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD LinkedTaskId INT NULL;
    IF COL_LENGTH(N'dbo.OffboardingChecklists', N'LinkedAssetId') IS NULL
        ALTER TABLE dbo.OffboardingChecklists ADD LinkedAssetId INT NULL;
END
GO

IF OBJECT_ID(N'dbo.OffboardingTemplateSettings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.OffboardingTemplateSettings (
        CompanyId INT NOT NULL CONSTRAINT PK_OffboardingTemplateSettings PRIMARY KEY
            CONSTRAINT FK_OffboardingTemplateSettings_Company FOREIGN KEY REFERENCES dbo.Companies(Id) ON DELETE CASCADE,
        AutoIncludeOngoingTasks BIT NOT NULL CONSTRAINT DF_OffboardTplSet_Tasks DEFAULT (1),
        AutoIncludeAssignedAssets BIT NOT NULL CONSTRAINT DF_OffboardTplSet_Assets DEFAULT (1),
        UpdatedByUserId INT NULL,
        UpdatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_OffboardTplSet_UpdatedAt DEFAULT (SYSUTCDATETIME())
    );
END
GO

IF OBJECT_ID(N'dbo.OffboardingChecklistTemplateItems', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.OffboardingChecklistTemplateItems (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_OffboardingChecklistTemplateItems PRIMARY KEY,
        CompanyId INT NOT NULL CONSTRAINT FK_OffboardTplItem_Company FOREIGN KEY REFERENCES dbo.Companies(Id) ON DELETE CASCADE,
        Category VARCHAR(50) NOT NULL CONSTRAINT DF_OffboardTplItem_Cat DEFAULT ('PHYSICAL_ASSET'),
        CategoryLabel NVARCHAR(120) NULL,
        ItemName NVARCHAR(250) NOT NULL,
        Description NVARCHAR(500) NULL,
        SortOrder INT NOT NULL CONSTRAINT DF_OffboardTplItem_Sort DEFAULT (1),
        RequireAttachment BIT NOT NULL CONSTRAINT DF_OffboardTplItem_ReqAttach DEFAULT (0),
        RequireHandoverConfirm BIT NOT NULL CONSTRAINT DF_OffboardTplItem_ReqHandover DEFAULT (0),
        IsActive BIT NOT NULL CONSTRAINT DF_OffboardTplItem_Active DEFAULT (1),
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_OffboardTplItem_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2(0) NULL
    );
    CREATE NONCLUSTERED INDEX IX_OffboardTplItem_CompanySort ON dbo.OffboardingChecklistTemplateItems(CompanyId, SortOrder);
END
GO

IF OBJECT_ID(N'dbo.OffboardingChecklistAttachments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.OffboardingChecklistAttachments (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_OffboardingChecklistAttachments PRIMARY KEY,
        ChecklistItemId INT NOT NULL CONSTRAINT FK_OffboardAttach_Checklist FOREIGN KEY REFERENCES dbo.OffboardingChecklists(Id) ON DELETE CASCADE,
        OffboardingId INT NOT NULL,
        AttachmentType VARCHAR(10) NOT NULL CONSTRAINT DF_OffboardAttach_Type DEFAULT ('FILE'),
        FileName NVARCHAR(260) NOT NULL,
        AttachmentUrl NVARCHAR(1000) NULL,
        StoredFileName NVARCHAR(260) NULL,
        FileSizeBytes BIGINT NULL,
        MimeType NVARCHAR(120) NULL,
        UploadedByUserId INT NOT NULL,
        UploadedAt DATETIME2(0) NOT NULL CONSTRAINT DF_OffboardAttach_UploadedAt DEFAULT (SYSUTCDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_OffboardAttach_Checklist ON dbo.OffboardingChecklistAttachments(ChecklistItemId);
    CREATE NONCLUSTERED INDEX IX_OffboardAttach_Offboarding ON dbo.OffboardingChecklistAttachments(OffboardingId);
END
GO

-- =========================================================================
-- RETIRED KPI EVALUATION TABLES & COLUMNS CLEANUP (IDEMPOTENT)
-- =========================================================================
IF OBJECT_ID(N'dbo.KpiPeerReviews', N'U') IS NOT NULL DROP TABLE dbo.KpiPeerReviews;
IF OBJECT_ID(N'dbo.KpiScores', N'U') IS NOT NULL DROP TABLE dbo.KpiScores;
IF OBJECT_ID(N'dbo.KpiPeriods', N'U') IS NOT NULL DROP TABLE dbo.KpiPeriods;
IF OBJECT_ID(N'dbo.KpiTemplates', N'U') IS NOT NULL DROP TABLE dbo.KpiTemplates;
GO

IF COL_LENGTH(N'dbo.Departments', N'EvaluationMode') IS NOT NULL
BEGIN
    DECLARE @dfDept NVARCHAR(128);
    SELECT @dfDept = dc.name
    FROM sys.default_constraints dc
    INNER JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
    WHERE dc.parent_object_id = OBJECT_ID(N'dbo.Departments') AND c.name = N'EvaluationMode';
    IF @dfDept IS NOT NULL EXEC(N'ALTER TABLE dbo.Departments DROP CONSTRAINT [' + @dfDept + N']');
    ALTER TABLE dbo.Departments DROP COLUMN EvaluationMode;
END
GO

IF COL_LENGTH(N'dbo.JobPositions', N'EvaluationMode') IS NOT NULL
BEGIN
    DECLARE @dfPos NVARCHAR(128);
    SELECT @dfPos = dc.name
    FROM sys.default_constraints dc
    INNER JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
    WHERE dc.parent_object_id = OBJECT_ID(N'dbo.JobPositions') AND c.name = N'EvaluationMode';
    IF @dfPos IS NOT NULL EXEC(N'ALTER TABLE dbo.JobPositions DROP CONSTRAINT [' + @dfPos + N']');
    ALTER TABLE dbo.JobPositions DROP COLUMN EvaluationMode;
END
GO

-- =========================================================================
-- TRAINING & QUIZ SYSTEM (6 TABLES)
-- =========================================================================
IF OBJECT_ID(N'dbo.TrainingDocuments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingDocuments (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingDocuments PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL CONSTRAINT FK_TrainDoc_Company FOREIGN KEY REFERENCES dbo.Companies(Id),
        Title NVARCHAR(250) NOT NULL,
        Description NVARCHAR(1000) NULL,
        Category VARCHAR(50) NOT NULL CONSTRAINT DF_TrainDoc_Category DEFAULT ('SOP'),
        FileUrl NVARCHAR(500) NOT NULL,
        FileType VARCHAR(20) NOT NULL CONSTRAINT DF_TrainDoc_FileType DEFAULT ('PDF'),
        IsMandatory BIT NOT NULL CONSTRAINT DF_TrainDoc_Mandatory DEFAULT (1),
        CreatedByUserId INT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainDoc_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainDoc_UpdatedAt DEFAULT (SYSDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_TrainingDocuments_Company ON dbo.TrainingDocuments(CompanyId);
END
GO

IF OBJECT_ID(N'dbo.TrainingDocumentTargets', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingDocumentTargets (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingDocumentTargets PRIMARY KEY CLUSTERED,
        DocumentId INT NOT NULL CONSTRAINT FK_TrainDocTarget_Doc FOREIGN KEY REFERENCES dbo.TrainingDocuments(Id) ON DELETE CASCADE,
        DepartmentId INT NULL CONSTRAINT FK_TrainDocTarget_Dept FOREIGN KEY REFERENCES dbo.Departments(Id),
        PositionId INT NULL CONSTRAINT FK_TrainDocTarget_Pos FOREIGN KEY REFERENCES dbo.JobPositions(Id)
    );
    CREATE NONCLUSTERED INDEX IX_TrainingDocumentTargets_Doc ON dbo.TrainingDocumentTargets(DocumentId);
    CREATE NONCLUSTERED INDEX IX_TrainingDocumentTargets_Scope ON dbo.TrainingDocumentTargets(DepartmentId, PositionId);
END
GO

IF OBJECT_ID(N'dbo.TrainingQuestions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingQuestions (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingQuestions PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL CONSTRAINT FK_TrainQues_Company FOREIGN KEY REFERENCES dbo.Companies(Id),
        DocumentId INT NULL CONSTRAINT FK_TrainQues_Doc FOREIGN KEY REFERENCES dbo.TrainingDocuments(Id) ON DELETE SET NULL,
        QuestionText NVARCHAR(1000) NOT NULL,
        OptionsJson NVARCHAR(MAX) NOT NULL,
        CorrectOptionKey VARCHAR(10) NOT NULL,
        Explanation NVARCHAR(500) NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_TrainQues_IsActive DEFAULT (1),
        CreatedByUserId INT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainQues_CreatedAt DEFAULT (SYSDATETIME())
    );
    CREATE NONCLUSTERED INDEX IX_TrainingQuestions_Company ON dbo.TrainingQuestions(CompanyId, IsActive);
END
GO

IF OBJECT_ID(N'dbo.TrainingQuestionTargets', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingQuestionTargets (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingQuestionTargets PRIMARY KEY CLUSTERED,
        QuestionId INT NOT NULL CONSTRAINT FK_TrainQuesTarget_Ques FOREIGN KEY REFERENCES dbo.TrainingQuestions(Id) ON DELETE CASCADE,
        DepartmentId INT NULL CONSTRAINT FK_TrainQuesTarget_Dept FOREIGN KEY REFERENCES dbo.Departments(Id),
        PositionId INT NULL CONSTRAINT FK_TrainQuesTarget_Pos FOREIGN KEY REFERENCES dbo.JobPositions(Id)
    );
    CREATE NONCLUSTERED INDEX IX_TrainingQuestionTargets_Ques ON dbo.TrainingQuestionTargets(QuestionId);
    CREATE NONCLUSTERED INDEX IX_TrainingQuestionTargets_Scope ON dbo.TrainingQuestionTargets(DepartmentId, PositionId);
END
GO

IF OBJECT_ID(N'dbo.TrainingDocumentViews', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingDocumentViews (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingDocumentViews PRIMARY KEY CLUSTERED,
        DocumentId INT NOT NULL CONSTRAINT FK_TrainDocView_Doc FOREIGN KEY REFERENCES dbo.TrainingDocuments(Id) ON DELETE CASCADE,
        EmployeeId INT NOT NULL CONSTRAINT FK_TrainDocView_Emp FOREIGN KEY REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        FirstViewedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainDocView_First DEFAULT (SYSDATETIME()),
        LastViewedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainDocView_Last DEFAULT (SYSDATETIME()),
        CONSTRAINT UQ_TrainDocView_Doc_Emp UNIQUE (DocumentId, EmployeeId)
    );
END
GO

IF OBJECT_ID(N'dbo.TrainingQuizResults', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TrainingQuizResults (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrainingQuizResults PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL CONSTRAINT FK_TrainQuizResult_Company FOREIGN KEY REFERENCES dbo.Companies(Id),
        EmployeeId INT NOT NULL CONSTRAINT FK_TrainQuizResult_Emp FOREIGN KEY REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        TotalQuestions INT NOT NULL,
        CorrectCount INT NOT NULL,
        ScorePercent DECIMAL(5,2) NOT NULL,
        AttemptCount INT NOT NULL CONSTRAINT DF_TrainQuizResult_Attempt DEFAULT (1),
        LastAnswersJson NVARCHAR(MAX) NULL,
        SubmittedAt DATETIME2(7) NOT NULL CONSTRAINT DF_TrainQuizResult_Submitted DEFAULT (SYSDATETIME()),
        CONSTRAINT UQ_TrainQuizResult_Emp UNIQUE (EmployeeId)
    );
END
GO

-- ============================================================================
-- KHO BIỂU MẪU ĐỘNG, BẢN IN TRÌNH KÝ & CHỨNG TỪ ĐÍNH KÈM (3 BẢNG CHUẨN 3NF)
-- ============================================================================
IF OBJECT_ID(N'dbo.FormTemplates', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FormTemplates (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_FormTemplates PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL,
        FormCode VARCHAR(30) NOT NULL,
        Title NVARCHAR(200) NOT NULL,
        Category VARCHAR(50) NOT NULL,
        Description NVARCHAR(500) NULL,
        PaperSize VARCHAR(10) NOT NULL CONSTRAINT DF_FormTemplates_PaperSize DEFAULT ('A4'),
        Orientation VARCHAR(15) NOT NULL CONSTRAINT DF_FormTemplates_Orientation DEFAULT ('PORTRAIT'),
        RequireAttachment BIT NOT NULL CONSTRAINT DF_FormTemplates_RequireAttachment DEFAULT (0),
        AttachmentGuide NVARCHAR(300) NULL,
        HasAmountField BIT NOT NULL CONSTRAINT DF_FormTemplates_HasAmountField DEFAULT (0),
        FieldsSchemaJson NVARCHAR(MAX) NOT NULL,
        PrintTemplateHtml NVARCHAR(MAX) NOT NULL,
        AllowedDepartmentIds NVARCHAR(500) NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_FormTemplates_IsActive DEFAULT (1),
        CreatedByUserId INT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_FormTemplates_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_FormTemplates_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT UQ_FormTemplates_Company_Code UNIQUE (CompanyId, FormCode),
        CONSTRAINT FK_FormTemplates_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
    );
    CREATE NONCLUSTERED INDEX IX_FormTemplates_Company_Active ON dbo.FormTemplates(CompanyId, IsActive);
END
GO

IF OBJECT_ID(N'dbo.FormSubmissions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FormSubmissions (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_FormSubmissions PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL,
        TemplateId INT NOT NULL,
        SubmissionCode VARCHAR(50) NOT NULL,
        EmployeeId INT NOT NULL,
        DepartmentId INT NULL,
        Title NVARCHAR(250) NOT NULL,
        FormDataJson NVARCHAR(MAX) NOT NULL,
        TotalAmount DECIMAL(18, 2) NULL,
        PrintCount INT NOT NULL CONSTRAINT DF_FormSubmissions_PrintCount DEFAULT (1),
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_FormSubmissions_Status DEFAULT ('PRINTED_PENDING'),
        SignedPhotoUrl NVARCHAR(500) NULL,
        ConfirmedByUserId INT NULL,
        ConfirmedAt DATETIME2(7) NULL,
        Note NVARCHAR(500) NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_FormSubmissions_CreatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT UQ_FormSubmissions_Code UNIQUE (SubmissionCode),
        CONSTRAINT FK_FormSub_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT FK_FormSub_Template FOREIGN KEY (TemplateId) REFERENCES dbo.FormTemplates(Id),
        CONSTRAINT FK_FormSub_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
        CONSTRAINT FK_FormSub_Department FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id)
    );
    CREATE NONCLUSTERED INDEX IX_FormSubmissions_Company_Created ON dbo.FormSubmissions(CompanyId, CreatedAt);
    CREATE NONCLUSTERED INDEX IX_FormSubmissions_Employee ON dbo.FormSubmissions(EmployeeId, CreatedAt);
    CREATE NONCLUSTERED INDEX IX_FormSubmissions_Template_Status ON dbo.FormSubmissions(TemplateId, Status);
END
GO

IF OBJECT_ID(N'dbo.FormSubmissionAttachments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FormSubmissionAttachments (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_FormSubmissionAttachments PRIMARY KEY CLUSTERED,
        SubmissionId INT NOT NULL,
        FileName NVARCHAR(250) NOT NULL,
        FileUrl NVARCHAR(500) NOT NULL,
        FileType VARCHAR(20) NOT NULL,
        UploadedAt DATETIME2(7) NOT NULL CONSTRAINT DF_FormSubAttach_UploadedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT FK_FormAttach_Submission FOREIGN KEY (SubmissionId) REFERENCES dbo.FormSubmissions(Id) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_FormSubAttach_Submission ON dbo.FormSubmissionAttachments(SubmissionId);
END
GO

-- ============================================================================
-- RECURRING SERVICES & FIXED EXPENSES (DỊCH VỤ BÊN NGOÀI & KHOẢN PHÁT SINH CỐ ĐỊNH)
-- ============================================================================
IF OBJECT_ID(N'dbo.RecurringServices', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RecurringServices (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RecurringServices PRIMARY KEY CLUSTERED,
        CompanyId INT NOT NULL,
        ServiceCode VARCHAR(30) NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        EntryType VARCHAR(20) NOT NULL CONSTRAINT DF_RecSvc_EntryType DEFAULT ('EXPENSE'),
        Category VARCHAR(40) NOT NULL CONSTRAINT DF_RecSvc_Category DEFAULT ('OTHER'),
        ProviderName NVARCHAR(200) NULL,
        ProviderContact NVARCHAR(200) NULL,
        AccountIdentifier NVARCHAR(150) NULL,
        Amount DECIMAL(18, 2) NOT NULL CONSTRAINT DF_RecSvc_Amount DEFAULT (0),
        Currency VARCHAR(10) NOT NULL CONSTRAINT DF_RecSvc_Currency DEFAULT ('VND'),
        BillingCycle VARCHAR(20) NOT NULL CONSTRAINT DF_RecSvc_Cycle DEFAULT ('MONTHLY'),
        DueDay INT NOT NULL CONSTRAINT DF_RecSvc_DueDay DEFAULT (1),
        NextDueDate DATE NOT NULL,
        ReminderDaysBefore INT NOT NULL CONSTRAINT DF_RecSvc_Remind DEFAULT (7),
        AutoRenew BIT NOT NULL CONSTRAINT DF_RecSvc_AutoRenew DEFAULT (0),
        Status VARCHAR(20) NOT NULL CONSTRAINT DF_RecSvc_Status DEFAULT ('ACTIVE'),
        LastPaidDate DATE NULL,
        RecommendedFormCode VARCHAR(30) NOT NULL CONSTRAINT DF_RecSvc_FormCode DEFAULT ('DNTT'),
        Notes NVARCHAR(1000) NULL,
        CreatedByUserId INT NOT NULL,
        CreatedByEmployeeId INT NULL,
        OwnerEmployeeId INT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_RecSvc_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_RecSvc_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT FK_RecSvc_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT FK_RecSvc_Owner FOREIGN KEY (OwnerEmployeeId) REFERENCES dbo.Employees(Id)
    );
    CREATE NONCLUSTERED INDEX IX_RecurringServices_Company_Due ON dbo.RecurringServices(CompanyId, Status, NextDueDate);
    CREATE NONCLUSTERED INDEX IX_RecurringServices_Owner ON dbo.RecurringServices(OwnerEmployeeId, CompanyId);
END
GO

IF OBJECT_ID(N'dbo.RecurringServiceManagers', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RecurringServiceManagers (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RecurringServiceManagers PRIMARY KEY CLUSTERED,
        ServiceId INT NOT NULL,
        EmployeeId INT NOT NULL,
        ManagerRole VARCHAR(25) NOT NULL CONSTRAINT DF_RecSvcMgr_Role DEFAULT ('CO_MANAGER'),
        AddedByUserId INT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_RecSvcMgr_CreatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT FK_RecSvcMgr_Service FOREIGN KEY (ServiceId) REFERENCES dbo.RecurringServices(Id) ON DELETE CASCADE,
        CONSTRAINT FK_RecSvcMgr_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
        CONSTRAINT UX_RecSvcMgr_Service_Employee UNIQUE (ServiceId, EmployeeId)
    );
    CREATE NONCLUSTERED INDEX IX_RecSvcMgr_Employee ON dbo.RecurringServiceManagers(EmployeeId);
END
GO

IF OBJECT_ID(N'dbo.RecurringServicePaymentLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RecurringServicePaymentLogs (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RecurringServicePaymentLogs PRIMARY KEY CLUSTERED,
        ServiceId INT NOT NULL,
        DueDate DATE NOT NULL,
        PaidDate DATE NULL,
        Amount DECIMAL(18, 2) NOT NULL CONSTRAINT DF_RecSvcPay_Amount DEFAULT (0),
        Status VARCHAR(25) NOT NULL CONSTRAINT DF_RecSvcPay_Status DEFAULT ('PAID'),
        FormSubmissionId INT NULL,
        Note NVARCHAR(500) NULL,
        RecordedByUserId INT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_RecSvcPay_CreatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT FK_RecSvcPay_Service FOREIGN KEY (ServiceId) REFERENCES dbo.RecurringServices(Id) ON DELETE CASCADE,
        CONSTRAINT FK_RecSvcPay_FormSubmission FOREIGN KEY (FormSubmissionId) REFERENCES dbo.FormSubmissions(Id)
    );
    CREATE NONCLUSTERED INDEX IX_RecSvcPay_Service ON dbo.RecurringServicePaymentLogs(ServiceId, DueDate);
END
GO

-- ============================================================================
-- MANAGEMENT DEPARTMENT FLAG (PHÒNG BAN QUẢN LÝ — VD: BAN GIÁM ĐỐC)
-- ============================================================================
IF COL_LENGTH(N'dbo.Departments', N'IsManagementDepartment') IS NULL
BEGIN
    ALTER TABLE dbo.Departments
        ADD IsManagementDepartment BIT NOT NULL
        CONSTRAINT DF_Departments_IsManagementDepartment DEFAULT (0);
END
GO

IF COL_LENGTH(N'dbo.Departments', N'IsManagementDepartment') IS NOT NULL
BEGIN
    UPDATE dbo.Departments
    SET IsManagementDepartment = 1
    WHERE IsManagementDepartment = 0
      AND (Name LIKE N'%Ban Giám Đốc%' OR Name LIKE N'%Ban giám đốc%' OR UPPER(LTRIM(RTRIM(Name))) = 'BGD' OR UPPER(LTRIM(RTRIM(Name))) = N'BGĐ');
END
GO
