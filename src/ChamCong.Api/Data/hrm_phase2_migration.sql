-- =========================================================================
-- SUPERBRAIN HRM PHASE II MIGRATION: WORK MANAGEMENT
-- 3 bảng work management dùng chung cho Dự án, To-do và checklist
-- For databases with legacy prefixes, run table_name_standardization.sql first.
-- =========================================================================

-- 1. Projects
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Projects')
BEGIN
    CREATE TABLE dbo.Projects (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        CompanyId INT NOT NULL CONSTRAINT FK_hrm_Projects_Companies FOREIGN KEY REFERENCES dbo.Companies(Id),
        DepartmentId INT NULL CONSTRAINT FK_hrm_Projects_Departments FOREIGN KEY REFERENCES dbo.Departments(Id),
        Code VARCHAR(50) NOT NULL CONSTRAINT UQ_hrm_Projects_Code UNIQUE,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(1000) NULL,
        OwnerEmployeeId INT NOT NULL CONSTRAINT FK_hrm_Projects_Owner FOREIGN KEY REFERENCES dbo.Employees(Id),
        StartDate DATE NOT NULL,
        DueDate DATE NOT NULL,
        ProgressPercent DECIMAL(5,2) NOT NULL CONSTRAINT DF_hrm_Projects_Progress DEFAULT 0,
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_hrm_Projects_Status DEFAULT 'PLANNING', -- PLANNING, ACTIVE, ON_HOLD, COMPLETED, CANCELLED
        Priority VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Projects_Priority DEFAULT 'MEDIUM', -- LOW, MEDIUM, HIGH, CRITICAL
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_hrm_Projects_CreatedAt DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_hrm_Projects_Company ON dbo.Projects(CompanyId);
    CREATE INDEX IX_hrm_Projects_Status ON dbo.Projects(Status);
END;

-- 2. Tasks
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Tasks')
BEGIN
    CREATE TABLE dbo.Tasks (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskType VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Tasks_Type DEFAULT 'TODO', -- PROJECT, RECURRING, TODO
        ProjectId INT NULL CONSTRAINT FK_hrm_Tasks_Projects FOREIGN KEY REFERENCES dbo.Projects(Id),
        CompanyId INT NOT NULL CONSTRAINT FK_hrm_Tasks_Companies FOREIGN KEY REFERENCES dbo.Companies(Id),
        DepartmentId INT NULL CONSTRAINT FK_hrm_Tasks_Departments FOREIGN KEY REFERENCES dbo.Departments(Id),
        Title NVARCHAR(250) NOT NULL,
        Description NVARCHAR(1000) NULL,
        AssigneeId INT NOT NULL CONSTRAINT FK_hrm_Tasks_Assignee FOREIGN KEY REFERENCES dbo.Employees(Id),
        BackupAssigneeId INT NULL CONSTRAINT FK_hrm_Tasks_Backup FOREIGN KEY REFERENCES dbo.Employees(Id),
        AssignedByUserId INT NOT NULL CONSTRAINT FK_hrm_Tasks_AssignedBy FOREIGN KEY REFERENCES dbo.Users(Id),
        StartDate DATETIME2 NULL,
        DueDate DATETIME2 NOT NULL,
        CompletedAt DATETIME2 NULL,
        Priority VARCHAR(20) NOT NULL CONSTRAINT DF_hrm_Tasks_Priority DEFAULT 'MEDIUM', -- LOW, MEDIUM, HIGH, URGENT
        Status VARCHAR(30) NOT NULL CONSTRAINT DF_hrm_Tasks_Status DEFAULT 'TODO', -- BACKLOG, TODO, IN_PROGRESS, BLOCKED, DONE
        BlockerReason NVARCHAR(500) NULL,
        ProgressPercent INT NOT NULL CONSTRAINT DF_hrm_Tasks_Progress DEFAULT 0,
        RecurrenceRule VARCHAR(50) NULL, -- DAILY, WEEKLY:MON,WED,FRI, MONTHLY:25
        IsTemplate BIT NOT NULL CONSTRAINT DF_hrm_Tasks_IsTemplate DEFAULT 0,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_hrm_Tasks_CreatedAt DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_hrm_Tasks_Assignee ON dbo.Tasks(AssigneeId, DueDate);
    CREATE INDEX IX_hrm_Tasks_Project ON dbo.Tasks(ProjectId);
    CREATE INDEX IX_hrm_Tasks_Status ON dbo.Tasks(Status);
    CREATE INDEX IX_hrm_Tasks_Template ON dbo.Tasks(IsTemplate, TaskType);
END;

IF OBJECT_ID(N'dbo.Tasks', N'U') IS NOT NULL
BEGIN
    UPDATE dbo.Tasks
    SET Status = 'BACKLOG'
    WHERE UPPER(LTRIM(RTRIM(Status))) = 'REVIEW';
END;

-- 3. TaskChecklists
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'TaskChecklists')
BEGIN
    CREATE TABLE dbo.TaskChecklists (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskId INT NOT NULL CONSTRAINT FK_hrm_TaskChecklists_Tasks FOREIGN KEY REFERENCES dbo.Tasks(Id) ON DELETE CASCADE,
        StepOrder INT NOT NULL CONSTRAINT DF_hrm_TaskChecklists_Order DEFAULT 1,
        ItemTitle NVARCHAR(300) NOT NULL,
        IsCompleted BIT NOT NULL CONSTRAINT DF_hrm_TaskChecklists_IsCompleted DEFAULT 0,
        CompletedByUserId INT NULL CONSTRAINT FK_hrm_TaskChecklists_CompletedBy FOREIGN KEY REFERENCES dbo.Users(Id),
        CompletedAt DATETIME2 NULL
    );

    CREATE INDEX IX_hrm_TaskChecklists_TaskId ON dbo.TaskChecklists(TaskId);
END;

-- Retire previously installed KPI tables.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF OBJECT_ID(N'dbo.hrm_KpiEvaluationItems', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiEvaluationItems;
IF OBJECT_ID(N'dbo.hrm_KpiEvaluations', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiEvaluations;
IF OBJECT_ID(N'dbo.hrm_KpiTemplates', N'U') IS NOT NULL DROP TABLE dbo.hrm_KpiTemplates;

-- Retire the obsolete position catalog after preserving existing titles.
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
END;
