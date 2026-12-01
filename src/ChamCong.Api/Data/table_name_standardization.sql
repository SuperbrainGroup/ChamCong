SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @RenameMap TABLE
(
    OldName sysname NOT NULL PRIMARY KEY,
    NewName sysname NOT NULL UNIQUE
);

INSERT INTO @RenameMap (OldName, NewName)
VALUES
    (N'hrm_CandidateInterviews', N'CandidateInterviews'),
    (N'hrm_Candidates', N'Candidates'),
    (N'hrm_CareerHistories', N'CareerHistories'),
    (N'hrm_DailyWorkLogs', N'DailyWorkLogs'),
    (N'hrm_EmployeeDependents', N'EmployeeDependents'),
    (N'hrm_EmployeeProfiles', N'EmployeeProfiles'),
    (N'hrm_InsuranceHistories', N'InsuranceHistories'),
    (N'hrm_LaborContracts', N'LaborContracts'),
    (N'hrm_OffboardingChecklists', N'OffboardingChecklists'),
    (N'hrm_OffboardingRequests', N'OffboardingRequests'),
    (N'hrm_Projects', N'Projects'),
    (N'hrm_SocialInsurances', N'SocialInsurances'),
    (N'hrm_TaskChecklists', N'TaskChecklists'),
    (N'hrm_Tasks', N'Tasks'),
    (N'tbl_BranchLocations', N'BranchLocations'),
    (N'tbl_BranchNetworks', N'BranchNetworks'),
    (N'tbl_DailyPunchSummary', N'DailyPunchSummary'),
    (N'tbl_EmployeeBranchAssignments', N'EmployeeBranchAssignments'),
    (N'tbl_EmployeeDevices', N'EmployeeDevices'),
    (N'tbl_EmployeeRequests', N'EmployeeRequests'),
    (N'tbl_HrAlerts', N'HrAlerts'),
    (N'tbl_HrBranchScopes', N'HrBranchScopes'),
    (N'tbl_Notifications', N'Notifications'),
    (N'tbl_PlatformSettings', N'PlatformSettings'),
    (N'tbl_RefreshTokens', N'RefreshTokens'),
    (N'tbl_RequestAttachments', N'RequestAttachments'),
    (N'tbl_SecurityAuditLog', N'SecurityAuditLog'),
    (N'tbl_TimeAdjustments', N'TimeAdjustments'),
    (N'tbl_TimesheetDisputes', N'TimesheetDisputes'),
    (N'tbl_TimesheetPublications', N'TimesheetPublications'),
    (N'tbl_TimesheetPublishedLines', N'TimesheetPublishedLines'),
    (N'tbl_UserRoles', N'UserRoles'),
    (N'tbl_WebAttendanceLogs', N'WebAttendanceLogs'),
    (N'tbl_WorkSchedules', N'WorkSchedules');

DECLARE @OldName sysname;
DECLARE @NewName sysname;
DECLARE @QualifiedOldName nvarchar(517);

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE TableNameCursor CURSOR LOCAL FAST_FORWARD FOR
        SELECT OldName, NewName
        FROM @RenameMap
        ORDER BY OldName;

    OPEN TableNameCursor;
    FETCH NEXT FROM TableNameCursor INTO @OldName, @NewName;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @QualifiedOldName = QUOTENAME(N'dbo') + N'.' + QUOTENAME(@OldName);

        IF OBJECT_ID(@QualifiedOldName, N'U') IS NOT NULL
        BEGIN
            IF OBJECT_ID(QUOTENAME(N'dbo') + N'.' + QUOTENAME(@NewName), N'U') IS NOT NULL
            BEGIN
                RAISERROR(N'Both dbo.%s and dbo.%s exist; table rename was aborted.', 16, 1, @OldName, @NewName);
            END;

            EXEC sys.sp_rename
                @objname = @QualifiedOldName,
                @newname = @NewName,
                @objtype = N'OBJECT';
        END;

        FETCH NEXT FROM TableNameCursor INTO @OldName, @NewName;
    END;

    CLOSE TableNameCursor;
    DEALLOCATE TableNameCursor;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF CURSOR_STATUS(N'local', N'TableNameCursor') >= 0
        CLOSE TableNameCursor;
    IF CURSOR_STATUS(N'local', N'TableNameCursor') > -3
        DEALLOCATE TableNameCursor;
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    DECLARE @ErrorMessage nvarchar(4000) = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @ErrorMessage);
END CATCH;
