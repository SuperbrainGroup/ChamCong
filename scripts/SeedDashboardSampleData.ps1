# ==============================================================================
# Superbrain ChamCong - Realistic Sample Data Seeder for Dashboard & Features
# Idempotent: safe to run multiple times without duplicating seeded records.
# Enriches CompanyId = 1 (SUPERBRAIN HQ) and CompanyId = 2 (SPBTG).
# ==============================================================================

$ErrorActionPreference = "Stop"

$appSettingsPath = Join-Path $PSScriptRoot "..\src\ChamCong.Api\appsettings.json"
$cfg = Get-Content $appSettingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
$connStr = $cfg.ConnectionStrings.DefaultConnection

$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()

function Exec-Sql {
    param([string]$Sql, [hashtable]$Params = @{})
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $Sql
    foreach ($k in $Params.Keys) {
        $val = $Params[$k]
        if ($null -eq $val) { $val = [DBNull]::Value }
        [void]$cmd.Parameters.AddWithValue("@$k", $val)
    }
    return $cmd.ExecuteNonQuery()
}

function Scalar-Sql {
    param([string]$Sql, [hashtable]$Params = @{})
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $Sql
    foreach ($k in $Params.Keys) {
        $val = $Params[$k]
        if ($null -eq $val) { $val = [DBNull]::Value }
        [void]$cmd.Parameters.AddWithValue("@$k", $val)
    }
    return $cmd.ExecuteScalar()
}

function Query-Table {
    param([string]$Sql, [hashtable]$Params = @{})
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $Sql
    foreach ($k in $Params.Keys) {
        $val = $Params[$k]
        if ($null -eq $val) { $val = [DBNull]::Value }
        [void]$cmd.Parameters.AddWithValue("@$k", $val)
    }
    $dt = New-Object System.Data.DataTable
    $da = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
    [void]$da.Fill($dt)
    return ,$dt
}

$today = [DateTime]::Today
$nowUtc = [DateTime]::UtcNow
$adminUserId = [int](Scalar-Sql "SELECT TOP 1 Id FROM Users WHERE Role='Admin' ORDER BY Id")
if ($adminUserId -le 0) { $adminUserId = 1 }

Write-Host "=== Bat dau nap du lieu sample cho Dashboard (Anchor Date: $($today.ToString('yyyy-MM-dd'))) ===" -ForegroundColor Cyan

# ------------------------------------------------------------------------------
# Helper: Seed full cohesive dataset for a given CompanyId
# ------------------------------------------------------------------------------
function Seed-CompanyData {
    param(
        [int]$CompanyId,
        [string]$Prefix,
        [string]$BranchCode
    )

    Write-Host "`n--- Dang nap du lieu cho CompanyId=$CompanyId ($Prefix) ---" -ForegroundColor Yellow

    # 1. Ensure Departments exist
    $deptNames = @(
        "Ban Giám Đốc",
        "Nhân sự - Hành chính",
        "Kinh doanh & Nhượng quyền",
        "Đào tạo & Học thuật",
        "Marketing & Truyền thông",
        "Công nghệ (IT)"
    )
    $existingDepts = Query-Table "SELECT Id, Name FROM Departments WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    if ($existingDepts.Rows.Count -eq 0) {
        $sort = 1
        foreach ($dn in $deptNames) {
            [void](Exec-Sql "INSERT INTO Departments (CompanyId, Name, SortOrder) VALUES (@c, @n, @s)" @{ c = $CompanyId; n = $dn; s = $sort })
            $sort++
        }
        $existingDepts = Query-Table "SELECT Id, Name FROM Departments WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    }
    $deptIds = @()
    foreach ($r in $existingDepts.Rows) { $deptIds += [int]$r["Id"] }
    $deptCount = $deptIds.Count

    # Ensure at least 1 EmployeeGroup
    $groupId = Scalar-Sql "SELECT TOP 1 Id FROM EmployeeGroups WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    if ($null -eq $groupId -or $groupId -is [DBNull]) {
        $groupId = Scalar-Sql "SELECT TOP 1 Id FROM EmployeeGroups ORDER BY Id"
    }
    if ($null -eq $groupId -or $groupId -is [DBNull]) { $groupId = 1 } else { $groupId = [int]$groupId }

    # 2. Ensure JobPositions exist
    $posDefs = @(
        @{ Code = "${Prefix}_GD"; Title = "Giám đốc điều hành"; DeptIdx = 0 },
        @{ Code = "${Prefix}_HR"; Title = "Chuyên viên Nhân sự"; DeptIdx = 1 },
        @{ Code = "${Prefix}_KD"; Title = "Chuyên viên Kinh doanh"; DeptIdx = 2 },
        @{ Code = "${Prefix}_DT"; Title = "Chuyên viên Đào tạo"; DeptIdx = 3 },
        @{ Code = "${Prefix}_MKT"; Title = "Chuyên viên Marketing"; DeptIdx = 4 },
        @{ Code = "${Prefix}_IT"; Title = "Kỹ sư Phần mềm"; DeptIdx = 5 }
    )
    $posIds = @()
    foreach ($pd in $posDefs) {
        $dId = $deptIds[$pd.DeptIdx % $deptCount]
        $pidVal = Scalar-Sql "SELECT TOP 1 Id FROM JobPositions WHERE CompanyId=@c AND Code=@code" @{ c = $CompanyId; code = $pd.Code }
        if ($null -eq $pidVal -or $pidVal -is [DBNull]) {
            $pidVal = Scalar-Sql @"
INSERT INTO JobPositions (CompanyId, DepartmentId, Code, Title, HeadcountQuota, IsActive, CreatedAt)
OUTPUT INSERTED.Id
VALUES (@c, @d, @code, @t, 5, 1, GETUTCDATE())
"@ @{ c = $CompanyId; d = $dId; code = $pd.Code; t = $pd.Title }
        }
        $posIds += [int]$pidVal
    }

    # Assign missing DepartmentId/PositionId on existing employees of this company
    $existingEmps = Query-Table "SELECT Id, DepartmentId, PositionId, PositionTitle, EmploymentStatus FROM Employees WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    $eIdx = 0
    foreach ($er in $existingEmps.Rows) {
        $eid = [int]$er["Id"]
        $dId = if ($er["DepartmentId"] -is [DBNull]) { $deptIds[$eIdx % $deptCount] } else { [int]$er["DepartmentId"] }
        $posId = if ($er["PositionId"] -is [DBNull]) { $posIds[$eIdx % $posIds.Count] } else { [int]$er["PositionId"] }
        $pTitle = if ($er["PositionTitle"] -is [DBNull] -or [string]::IsNullOrWhiteSpace($er["PositionTitle"])) { $posDefs[$eIdx % $posDefs.Count].Title } else { [string]$er["PositionTitle"] }
        $status = if ([string]$er["EmploymentStatus"] -eq "PROBATION" -and ($eIdx % 3 -ne 0)) { "OFFICIAL" } else { [string]$er["EmploymentStatus"] }
        [void](Exec-Sql "UPDATE Employees SET DepartmentId=@d, PositionId=@p, PositionTitle=@pt, EmploymentStatus=@st WHERE Id=@id" @{
            d = $dId; p = $posId; pt = $pTitle; st = $status; id = $eid
        })
        $eIdx++
    }

    # 3. Seed Sample Employees with rich tenure bands, work types & statuses
    $sampleEmps = @(
        @{ Code = "${Prefix}101"; Name = "Nguyễn Minh Quân";     DeptIdx = 5; PosIdx = 5; Type = "STANDARD";        Status = "OFFICIAL";  StartMonthsAgo = 68; EndDaysAgo = $null }, # >= 5y
        @{ Code = "${Prefix}102"; Name = "Trần Thảo Vy";         DeptIdx = 2; PosIdx = 2; Type = "STANDARD";        Status = "OFFICIAL";  StartMonthsAgo = 44; EndDaysAgo = $null }, # 3-5y
        @{ Code = "${Prefix}103"; Name = "Lê Hoàng Nam";         DeptIdx = 3; PosIdx = 3; Type = "STANDARD";        Status = "OFFICIAL";  StartMonthsAgo = 26; EndDaysAgo = $null }, # 1-3y
        @{ Code = "${Prefix}104"; Name = "Phạm Ngọc Ánh";        DeptIdx = 4; PosIdx = 4; Type = "REMOTE";          Status = "OFFICIAL";  StartMonthsAgo = 18; EndDaysAgo = $null }, # 1-3y
        @{ Code = "${Prefix}105"; Name = "Võ Đức Thịnh";         DeptIdx = 5; PosIdx = 5; Type = "REMOTE";          Status = "OFFICIAL";  StartMonthsAgo = 10; EndDaysAgo = $null }, # 6m-1y
        @{ Code = "${Prefix}106"; Name = "Đặng Thùy Linh";       DeptIdx = 1; PosIdx = 1; Type = "STANDARD";        Status = "OFFICIAL";  StartMonthsAgo = 8;  EndDaysAgo = $null }, # 6m-1y
        @{ Code = "${Prefix}107"; Name = "Bùi Gia Huy";          DeptIdx = 2; PosIdx = 2; Type = "STANDARD";        Status = "PROBATION"; StartMonthsAgo = 2;  EndDaysAgo = $null }, # <6m (new hire)
        @{ Code = "${Prefix}108"; Name = "Hoàng Khánh Chi";      DeptIdx = 3; PosIdx = 3; Type = "PARTTIME";        Status = "OFFICIAL";  StartMonthsAgo = 15; EndDaysAgo = $null }, # 1-3y
        @{ Code = "${Prefix}109"; Name = "Ngô Bảo Trâm";         DeptIdx = 4; PosIdx = 4; Type = "PARTTIME_HOURLY"; Status = "PROBATION"; StartMonthsAgo = 1;  EndDaysAgo = $null }, # <6m (new hire)
        @{ Code = "${Prefix}110"; Name = "Đỗ Thị Mỹ Duyên";      DeptIdx = 1; PosIdx = 1; Type = "STANDARD";        Status = "MATERNITY"; StartMonthsAgo = 30; EndDaysAgo = $null }, # Maternity
        @{ Code = "${Prefix}111"; Name = "Phan Văn Khải";        DeptIdx = 2; PosIdx = 2; Type = "STANDARD";        Status = "RESIGNED";  StartMonthsAgo = 22; EndDaysAgo = 12 },    # Resigned (at-risk asset)
        @{ Code = "${Prefix}112"; Name = "Lý Thanh Tùng";        DeptIdx = 3; PosIdx = 3; Type = "STANDARD";        Status = "RESIGNED";  StartMonthsAgo = 14; EndDaysAgo = 42 }     # Resigned 1.5m ago
    )

    foreach ($se in $sampleEmps) {
        $exists = Scalar-Sql "SELECT TOP 1 Id FROM Employees WHERE CompanyId=@c AND EmployeeCode=@code" @{ c = $CompanyId; code = $se.Code }
        if ($null -eq $exists -or $exists -is [DBNull]) {
            $dId = $deptIds[$se.DeptIdx % $deptCount]
            $posId = $posIds[$se.PosIdx % $posIds.Count]
            $pTitle = $posDefs[$se.PosIdx % $posDefs.Count].Title
            $startDt = $today.AddMonths(-$se.StartMonthsAgo)
            $endDt = if ($null -ne $se.EndDaysAgo) { $today.AddDays(-$se.EndDaysAgo) } else { $null }
            [void](Exec-Sql @"
INSERT INTO Employees
(CompanyId, EmployeeCode, FullName, DepartmentId, GroupId, StartDate, EndDate, ExemptPunch, SortOrder, CreatedAt, AttendanceSource, EmployeeType, PositionTitle, EmploymentStatus, PositionId)
VALUES
(@c, @code, @name, @d, @g, @st, @en, 0, 50, GETDATE(), 'WEB', @etype, @pt, @estatus, @pid)
"@ @{
                c = $CompanyId; code = $se.Code; name = $se.Name; d = $dId; g = $groupId
                st = $startDt; en = $endDt; etype = $se.Type; pt = $pTitle; estatus = $se.Status; pid = $posId
            })
        }
    }

    # Reload all employees of this company
    $allEmpsDt = Query-Table "SELECT Id, EmployeeCode, FullName, DepartmentId, PositionId, PositionTitle, StartDate, EndDate, EmploymentStatus, EmployeeType FROM Employees WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    $activeEmps = @()
    $resignedEmps = @()
    foreach ($r in $allEmpsDt.Rows) {
        if ([string]$r["EmploymentStatus"] -eq "RESIGNED") { $resignedEmps += $r }
        else { $activeEmps += $r }
    }
    Write-Host "  Employees: $($activeEmps.Count) active, $($resignedEmps.Count) resigned"

    # 4. DailyPunchSummary & WebAttendanceLogs (6 months: Jul..Dec 2026)
    $sixMonthsStart = (New-Object DateTime($today.Year, $today.Month, 1)).AddMonths(-5)
    $punchInserted = 0
    $webLogInserted = 0
    $empCounter = 0
    foreach ($emp in $activeEmps) {
        $empCounter++
        $code = [string]$emp["EmployeeCode"]
        $eStart = ([DateTime]$emp["StartDate"]).Date
        $iterStart = if ($eStart -gt $sixMonthsStart) { $eStart } else { $sixMonthsStart }
        if ($iterStart -gt $today) { continue }

        # Check if already seeded for this employee in current month
        $hasRecent = [int](Scalar-Sql "SELECT COUNT(*) FROM DailyPunchSummary WHERE CompanyId=@c AND EmployeeCode=@code AND WorkDate >= @d" @{
            c = $CompanyId; code = $code; d = $today.AddDays(-20)
        })
        if ($hasRecent -ge 5) { continue }

        $d = $iterStart
        while ($d -le $today) {
            if ($d.DayOfWeek -ne [DayOfWeek]::Sunday -and $d.DayOfWeek -ne [DayOfWeek]::Saturday) {
                $hash = ($empCounter * 31 + $d.Day * 17 + $d.Month * 13) % 100
                # Skip ~5% as leave/off; skip 1 employee on today for "Chua cham cong"
                if ($d -eq $today -and $empCounter -eq $activeEmps.Count) {
                    $d = $d.AddDays(1); continue
                }
                if ($hash -lt 95) {
                    $isLate = ($hash -ge 82) # ~13% late
                    if ($isLate) {
                        $lateMins = 12 + ($hash % 28) # 08:12 - 08:39
                        $inTs = New-TimeSpan -Hours 8 -Minutes $lateMins
                    } else {
                        $earlyMins = 40 + ($hash % 20) # 07:40 - 07:59
                        $inTs = New-TimeSpan -Hours 7 -Minutes $earlyMins
                    }
                    $outTs = New-TimeSpan -Hours 17 -Minutes (5 + ($hash % 25))
                    $existsP = [int](Scalar-Sql "SELECT COUNT(*) FROM DailyPunchSummary WHERE CompanyId=@c AND EmployeeCode=@code AND WorkDate=@wd" @{
                        c = $CompanyId; code = $code; wd = $d
                    })
                    if ($existsP -eq 0) {
                        [void](Exec-Sql @"
INSERT INTO DailyPunchSummary (EmployeeCode, WorkDate, InTime, OutTime, Source, UsedPunchCount, HasPendingReview, BuiltAtUtc, CompanyId)
VALUES (@code, @wd, @inT, @outT, 'APP', 2, 0, GETUTCDATE(), @c)
"@ @{ code = $code; wd = $d; inT = $inTs; outT = $outTs; c = $CompanyId })
                        $punchInserted++
                    }

                    # Also insert WebAttendanceLogs for the last 45 days for PC_WEB / MOBILE_PWA channel chart
                    if ($d -ge $today.AddDays(-45)) {
                        $existsW = [int](Scalar-Sql "SELECT COUNT(*) FROM WebAttendanceLogs WHERE CompanyId=@c AND EmployeeCode=@code AND WorkDate=@wd" @{
                            c = $CompanyId; code = $code; wd = $d
                        })
                        if ($existsW -eq 0) {
                            $channel = if (($hash % 10) -lt 6) { "PC_WEB" } else { "MOBILE_PWA" }
                            $checkUtc = $d.Add($inTs).AddHours(-7)
                            [void](Exec-Sql @"
INSERT INTO WebAttendanceLogs
(ClientRequestId, EmployeeCode, DeviceBindingID, Channel, CheckTimeUtc, WorkDate, DetectedBranchCode, CheckinPolicy, ClientPublicIP, IpOk, GpsState, VerificationStatus, ReviewState, CompanyId)
VALUES
(NEWID(), @code, 1, @ch, @ct, @wd, @br, 'OFFICE', '14.161.22.10', 1, 'OK', 'VALID', 'NONE', @c)
"@ @{ code = $code; ch = $channel; ct = $checkUtc; wd = $d; br = $BranchCode; c = $CompanyId })
                            $webLogInserted++
                        }
                    }
                }
            }
            $d = $d.AddDays(1)
        }
    }
    Write-Host "  Attendance seeded: $punchInserted DailyPunchSummary, $webLogInserted WebAttendanceLogs"

    # 5. DailyWorkLogs (Last 14 days including today)
    $workSamples = @(
        "Cập nhật tiến độ triển khai hệ thống và rà soát báo cáo tuần",
        "Chăm sóc khách hàng nhượng quyền, chốt hợp đồng tái ký Q4",
        "Soạn giáo án Toán trí tuệ nâng cao và kiểm tra chất lượng lớp",
        "Chạy chiến dịch tuyển sinh tháng 12 và tối ưu chi phí quảng cáo",
        "Đối chiếu bảng công tháng 11, cập nhật hồ sơ BHXH & hợp đồng mới",
        "Kiểm thử module báo cáo Dashboard và tối ưu hiệu năng API"
    )
    $wlInserted = 0
    for ($dayOff = 13; $dayOff -ge 0; $dayOff--) {
        $wd = $today.AddDays(-$dayOff)
        if ($wd.DayOfWeek -eq [DayOfWeek]::Sunday) { continue }
        $idx = 0
        foreach ($emp in $activeEmps) {
            $idx++
            # Leave 2 employees without daily worklog today so "Chua nop" shows
            if ($dayOff -eq 0 -and $idx -ge ($activeEmps.Count - 1)) { continue }
            if ($wd.DayOfWeek -eq [DayOfWeek]::Saturday -and ($idx % 2 -eq 0)) { continue }

            $eid = [int]$emp["Id"]
            $existsWl = [int](Scalar-Sql "SELECT COUNT(*) FROM DailyWorkLogs WHERE EmployeeId=@e AND WorkDate=@wd" @{ e = $eid; wd = $wd })
            if ($existsWl -eq 0) {
                $seed = ($idx * 13 + $dayOff * 7) % 10
                $status = if ($seed -eq 0) { "BLOCKED" } elseif ($seed -le 5) { "COMPLETED" } else { "IN_PROGRESS" }
                $prog = if ($status -eq "COMPLETED") { 100 } elseif ($status -eq "BLOCKED") { 45 } else { 70 + ($seed * 3) }
                if ($prog -gt 95 -and $status -ne "COMPLETED") { $prog = 90 }
                $taskText = $workSamples[($idx + $dayOff) % $workSamples.Count]
                [void](Exec-Sql @"
INSERT INTO DailyWorkLogs (EmployeeId, WorkDate, KeyTasks, ProgressPercent, Status, Notes, CreatedAt, UpdatedAt)
VALUES (@e, @wd, @kt, @pr, @st, @nt, GETUTCDATE(), GETUTCDATE())
"@ @{
                    e = $eid; wd = $wd; kt = $taskText; pr = $prog; st = $status
                    nt = if ($status -eq "BLOCKED") { "Đang chờ xác nhận tài liệu từ bộ phận liên quan" } else { "Đúng tiến độ" }
                })
                $wlInserted++
            }
        }
    }
    Write-Host "  DailyWorkLogs seeded: $wlInserted"

    # 6. PositionRequirementProfiles & PositionRequirementItems
    $reqItemIdsByDept = @{}
    foreach ($dId in $deptIds) {
        $profId = Scalar-Sql "SELECT TOP 1 Id FROM PositionRequirementProfiles WHERE CompanyId=@c AND DepartmentId=@d" @{ c = $CompanyId; d = $dId }
        if ($null -eq $profId -or $profId -is [DBNull]) {
            $profId = Scalar-Sql @"
INSERT INTO PositionRequirementProfiles (CompanyId, DepartmentId, PositionId, Summary, HiringSkills, IsActive, CreatedByUserId, UpdatedAt)
OUTPUT INSERTED.Id
VALUES (@c, @d, NULL, N'Bộ tiêu chuẩn yêu cầu công việc định kỳ theo phòng ban', N'Kỹ năng lập kế hoạch, báo cáo KPI', 1, @u, GETUTCDATE())
"@ @{ c = $CompanyId; d = $dId; u = $adminUserId }
        }
        $profId = [int]$profId
        $existingReqs = Query-Table "SELECT Id FROM PositionRequirementItems WHERE ProfileId=@p ORDER BY Id" @{ p = $profId }
        if ($existingReqs.Rows.Count -eq 0) {
            $reqTitles = @(
                @{ T = "Lập & gửi báo cáo tiến độ tuần đúng hạn"; P = "CORE"; F = "WEEKLY" },
                @{ T = "Rà soát chất lượng công việc & hồ sơ nghiệp vụ"; P = "CORE"; F = "DAILY" },
                @{ T = "Cập nhật KPI tháng & đề xuất cải tiến quy trình"; P = "IMPORTANT"; F = "MONTHLY" }
            )
            $so = 1
            foreach ($rt in $reqTitles) {
                [void](Exec-Sql @"
INSERT INTO PositionRequirementItems (ProfileId, SortOrder, RequirementTitle, ExpectedOutcome, Frequency, PriorityLevel, RequireDeliverableFile, NeedDirectorApproval, IsActive)
VALUES (@p, @so, @t, N'Hoàn thành đúng SLA >= 95%', @f, @pr, 0, 0, 1)
"@ @{ p = $profId; so = $so; t = $rt.T; f = $rt.F; pr = $rt.P })
                $so++
            }
            $existingReqs = Query-Table "SELECT Id FROM PositionRequirementItems WHERE ProfileId=@p ORDER BY Id" @{ p = $profId }
        }
        $ids = @()
        foreach ($r in $existingReqs.Rows) { $ids += [int]$r["Id"] }
        $reqItemIdsByDept[$dId] = $ids
    }

    # 7. Projects & ProjectDeliverables
    $projDefs = @(
        @{ Code = "${Prefix}-PRJ01"; Name = "Số hóa Quy trình Chấm công & HRM"; Status = "ACTIVE";    Priority = "HIGH";   Prog = 78; StartDays = -45; DueDays = 20 },
        @{ Code = "${Prefix}-PRJ02"; Name = "Chiến dịch Tuyển sinh Q4/2026";     Status = "ACTIVE";    Priority = "CRITICAL"; Prog = 62; StartDays = -30; DueDays = 15 },
        @{ Code = "${Prefix}-PRJ03"; Name = "Chuẩn hóa Bộ Tài liệu Đào tạo";     Status = "COMPLETED"; Priority = "MEDIUM"; Prog = 100; StartDays = -90; DueDays = -10 },
        @{ Code = "${Prefix}-PRJ04"; Name = "Mở rộng Mạng lưới Chi nhánh 2027";  Status = "PLANNING";  Priority = "HIGH";   Prog = 20; StartDays = -5;  DueDays = 60 },
        @{ Code = "${Prefix}-PRJ05"; Name = "Kiểm kê & Nâng cấp Hạ tầng IT";     Status = "ON_HOLD";   Priority = "LOW";    Prog = 40; StartDays = -40; DueDays = 30 }
    )
    $projectIds = @()
    $pIdx = 0
    foreach ($pd in $projDefs) {
        $ownerEmp = $activeEmps[$pIdx % $activeEmps.Count]
        $ownerId = [int]$ownerEmp["Id"]
        $dId = [int]$ownerEmp["DepartmentId"]
        $projId = Scalar-Sql "SELECT TOP 1 Id FROM Projects WHERE CompanyId=@c AND Code=@code" @{ c = $CompanyId; code = $pd.Code }
        if ($null -eq $projId -or $projId -is [DBNull]) {
            $projId = Scalar-Sql @"
INSERT INTO Projects
(CompanyId, DepartmentId, Code, Name, Description, OwnerEmployeeId, StartDate, DueDate, ProgressPercent, Status, Priority, CreatedAt, UseDeliverables)
OUTPUT INSERTED.Id
VALUES (@c, @d, @code, @n, N'Dự án trọng điểm theo kế hoạch điều hành năm 2026', @o, @sd, @dd, @pr, @st, @pri, GETUTCDATE(), 1)
"@ @{
                c = $CompanyId; d = $dId; code = $pd.Code; n = $pd.Name; o = $ownerId
                sd = $today.AddDays($pd.StartDays); dd = $today.AddDays($pd.DueDays); pr = $pd.Prog; st = $pd.Status; pri = $pd.Priority
            }
        }
        $projectIds += [int]$projId
        $pIdx++
    }

    # Seed ProjectDeliverables (including PENDING_APPROVAL for Director)
    $delivExists = [int](Scalar-Sql "SELECT COUNT(*) FROM ProjectDeliverables d JOIN Projects p ON d.ProjectId=p.Id WHERE p.CompanyId=@c" @{ c = $CompanyId })
    if ($delivExists -eq 0 -and $projectIds.Count -ge 2) {
        $lead1 = $activeEmps[0]
        $lead2 = $activeEmps[1 % $activeEmps.Count]
        [void](Exec-Sql @"
INSERT INTO ProjectDeliverables (ProjectId, DepartmentId, Title, LeadEmployeeId, DueDate, RequireEvidence, NeedDirectorApproval, Status, ProgressPercent)
VALUES
(@p1, @d1, N'Báo cáo nghiệm thu Giai đoạn 1 — Hệ thống Dashboard', @l1, @due1, 1, 1, 'PENDING_APPROVAL', 100),
(@p2, @d2, N'Bộ ấn phẩm & Kế hoạch ngân sách Tuyển sinh T12', @l2, @due2, 1, 1, 'SUBMITTED', 95)
"@ @{
            p1 = $projectIds[0]; d1 = [int]$lead1["DepartmentId"]; l1 = [int]$lead1["Id"]; due1 = $today.AddDays(3)
            p2 = $projectIds[1]; d2 = [int]$lead2["DepartmentId"]; l2 = [int]$lead2["Id"]; due2 = $today.AddDays(5)
        })
    }

    # 8. Tasks (Rich KPI & Work-Origin distribution per employee!)
    $existingTaskCount = [int](Scalar-Sql "SELECT COUNT(*) FROM Tasks WHERE CompanyId=@c AND IsTemplate=0" @{ c = $CompanyId })
    if ($existingTaskCount -lt 20) {
        $reqTaskTitles = @(
            "Lập báo cáo KPI tuần theo chuẩn vị trí",
            "Rà soát hồ sơ nghiệp vụ & chất lượng dịch vụ",
            "Kiểm tra tuân thủ quy trình vận hành chuẩn SOP",
            "Tổng hợp số liệu báo cáo định kỳ gửi Ban Giám Đốc"
        )
        $projTaskTitles = @(
            "Triển khai hạng mục tích hợp dữ liệu dự án",
            "Thiết kế tài liệu hướng dẫn & đào tạo nội bộ dự án",
            "Kiểm thử UAT và ghi nhận phản hồi chi nhánh"
        )
        $recTaskTitles = @(
            "Kiểm tra hệ thống chấm công & đối chiếu log đầu tuần",
            "Tổng hợp lịch đào tạo & nhắc lịch định kỳ thứ 6"
        )
        $adhocTaskTitles = @(
            "Hỗ trợ xử lý yêu cầu gấp từ chi nhánh nhượng quyền",
            "Điều chỉnh biểu mẫu phát sinh theo yêu cầu kiểm toán",
            "Xử lý sự cố thiết bị & hỗ trợ người dùng đột xuất"
        )

        $tasksInserted = 0
        $eIdx = 0
        foreach ($emp in $activeEmps) {
            $eIdx++
            # Leave last 1 employee with 0 tasks to test "Chua giao viec" tier
            if ($eIdx -eq $activeEmps.Count -and $activeEmps.Count -ge 6) { continue }

            $eid = [int]$emp["Id"]
            $dId = [int]$emp["DepartmentId"]
            $deptReqs = $reqItemIdsByDept[$dId]
            $reqId1 = if ($deptReqs -and $deptReqs.Count -gt 0) { $deptReqs[0] } else { $null }
            $reqId2 = if ($deptReqs -and $deptReqs.Count -gt 1) { $deptReqs[1] } else { $reqId1 }

            # Create varied performance profiles:
            # Profile 0 (Excellent): 6 tasks, 5 done on time, 1 in-progress, high requirement ratio
            # Profile 1 (Good): 5 tasks, 3 done on time, 1 in-progress, 1 todo
            # Profile 2 (Average): 5 tasks, 2 done, 1 overdue, 1 in-progress, 1 adhoc
            # Profile 3 (Needs Improvement): 5 tasks, 1 done late, 2 overdue, 1 blocked, high adhoc
            $profile = $eIdx % 4
            $empTaskSpecs = switch ($profile) {
                0 {
                    @(
                        @{ Title = $reqTaskTitles[0];  Type = "TODO";      Req = $reqId1; Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -8;  CompOff = -9;  Pri = "HIGH" },
                        @{ Title = $reqTaskTitles[1];  Type = "TODO";      Req = $reqId2; Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -5;  CompOff = -6;  Pri = "MEDIUM" },
                        @{ Title = $projTaskTitles[0]; Type = "PROJECT";   Req = $null;   Proj = $projectIds[0]; Status = "DONE";       Prog = 100; DueOff = -3;  CompOff = -3;  Pri = "HIGH" },
                        @{ Title = $recTaskTitles[0];  Type = "RECURRING"; Req = $null;   Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -1;  CompOff = -1;  Pri = "MEDIUM" },
                        @{ Title = $projTaskTitles[1]; Type = "PROJECT";   Req = $null;   Proj = $projectIds[1]; Status = "DONE";       Prog = 100; DueOff = 1;   CompOff = 0;   Pri = "HIGH" },
                        @{ Title = $reqTaskTitles[2];  Type = "TODO";      Req = $reqId1; Proj = $null;         Status = "IN_PROGRESS"; Prog = 75;  DueOff = 4;   CompOff = $null; Pri = "HIGH" }
                    )
                }
                1 {
                    @(
                        @{ Title = $reqTaskTitles[0];  Type = "TODO";      Req = $reqId1; Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -6;  CompOff = -6;  Pri = "HIGH" },
                        @{ Title = $projTaskTitles[0]; Type = "PROJECT";   Req = $null;   Proj = $projectIds[0]; Status = "DONE";       Prog = 100; DueOff = -2;  CompOff = -3;  Pri = "MEDIUM" },
                        @{ Title = $adhocTaskTitles[0];Type = "TODO";      Req = $null;   Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -1;  CompOff = -1;  Pri = "MEDIUM" },
                        @{ Title = $reqTaskTitles[2];  Type = "TODO";      Req = $reqId2; Proj = $null;         Status = "IN_PROGRESS"; Prog = 65;  DueOff = 3;   CompOff = $null; Pri = "HIGH" },
                        @{ Title = $recTaskTitles[1];  Type = "RECURRING"; Req = $null;   Proj = $null;         Status = "TODO";        Prog = 20;  DueOff = 5;   CompOff = $null; Pri = "LOW" }
                    )
                }
                2 {
                    @(
                        @{ Title = $reqTaskTitles[1];  Type = "TODO";      Req = $reqId1; Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -7;  CompOff = -7;  Pri = "MEDIUM" },
                        @{ Title = $adhocTaskTitles[1];Type = "TODO";      Req = $null;   Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -4;  CompOff = -2;  Pri = "MEDIUM" },
                        @{ Title = $projTaskTitles[2]; Type = "PROJECT";   Req = $null;   Proj = $projectIds[1]; Status = "IN_PROGRESS"; Prog = 55; DueOff = -2;  CompOff = $null; Pri = "HIGH" },
                        @{ Title = $adhocTaskTitles[0];Type = "TODO";      Req = $null;   Proj = $null;         Status = "IN_PROGRESS"; Prog = 40;  DueOff = 2;   CompOff = $null; Pri = "MEDIUM" },
                        @{ Title = $reqTaskTitles[3];  Type = "TODO";      Req = $reqId2; Proj = $null;         Status = "TODO";        Prog = 10;  DueOff = 6;   CompOff = $null; Pri = "LOW" }
                    )
                }
                default {
                    @(
                        @{ Title = $adhocTaskTitles[2];Type = "TODO";      Req = $null;   Proj = $null;         Status = "DONE";        Prog = 100; DueOff = -5;  CompOff = -3;  Pri = "MEDIUM" },
                        @{ Title = $reqTaskTitles[0];  Type = "TODO";      Req = $reqId1; Proj = $null;         Status = "BLOCKED";     Prog = 35;  DueOff = -3;  CompOff = $null; Pri = "URGENT" },
                        @{ Title = $adhocTaskTitles[0];Type = "TODO";      Req = $null;   Proj = $null;         Status = "IN_PROGRESS"; Prog = 30;  DueOff = -2;  CompOff = $null; Pri = "HIGH" },
                        @{ Title = $adhocTaskTitles[1];Type = "TODO";      Req = $null;   Proj = $null;         Status = "TODO";        Prog = 0;   DueOff = 2;   CompOff = $null; Pri = "MEDIUM" },
                        @{ Title = $projTaskTitles[0]; Type = "PROJECT";   Req = $null;   Proj = $projectIds[0]; Status = "IN_PROGRESS"; Prog = 45; DueOff = 4;   CompOff = $null; Pri = "HIGH" }
                    )
                }
            }

            foreach ($ts in $empTaskSpecs) {
                $dueDt = $today.AddDays($ts.DueOff)
                $compDt = if ($null -ne $ts.CompOff) { $today.AddDays($ts.CompOff) } else { $null }
                $createdDt = $today.AddDays([Math]::Min(-10, $ts.DueOff - 4))
                $blocker = if ($ts.Status -eq "BLOCKED") { "Đang chờ phê duyệt số liệu từ chi nhánh đối tác" } else { $null }
                [void](Exec-Sql @"
INSERT INTO Tasks
(TaskType, ProjectId, RequirementItemId, CompanyId, DepartmentId, Title, Description, AssigneeId, AssignedByUserId, StartDate, DueDate, CompletedAt, Priority, Status, BlockerReason, ProgressPercent, IsTemplate, RequireAttachment, CreatedAt)
VALUES
(@tt, @pid, @rid, @c, @d, @t, N'Công việc mẫu phục vụ theo dõi KPI và tiến độ điều hành', @a, @u, @sd, @dd, @cd, @pri, @st, @bl, @prog, 0, 0, @cr)
"@ @{
                    tt = $ts.Type; pid = $ts.Proj; rid = $ts.Req; c = $CompanyId; d = $dId
                    t = $ts.Title; a = $eid; u = $adminUserId; sd = $createdDt; dd = $dueDt; cd = $compDt
                    pri = $ts.Pri; st = $ts.Status; bl = $blocker; prog = $ts.Prog; cr = $createdDt
                })
                $tasksInserted++
            }
        }
        Write-Host "  Tasks seeded: $tasksInserted"
    }

    # 9. LaborContracts & SocialInsurances
    $cTypes = @("INDEFINITE", "FIXED_3Y", "FIXED_1Y", "PROBATION", "COLLABORATOR")
    $bStatuses = @("COMPANY_HOLDING", "EMPLOYEE_HOLDING", "WAITING_CLOSURE")
    $cInserted = 0; $insInserted = 0
    $idx = 0
    foreach ($emp in $activeEmps) {
        $idx++
        $eid = [int]$emp["Id"]
        $eCode = [string]$emp["EmployeeCode"]
        $eStart = ([DateTime]$emp["StartDate"]).Date

        $hasC = [int](Scalar-Sql "SELECT COUNT(*) FROM LaborContracts WHERE EmployeeId=@e" @{ e = $eid })
        if ($hasC -eq 0) {
            $ct = if ([string]$emp["EmploymentStatus"] -eq "PROBATION") { "PROBATION" } else { $cTypes[($idx - 1) % 4] }
            # Make 3 contracts expire within next 14..45 days for alert & expiring table!
            $expDt = if ($idx -le 3) {
                $today.AddDays(12 + $idx * 10)
            } elseif ($ct -eq "INDEFINITE") {
                $null
            } else {
                $today.AddMonths(8 + ($idx % 12))
            }
            $cNum = "HD-$Prefix-$($today.Year)-$($eid.ToString('D3'))"
            [void](Exec-Sql @"
INSERT INTO LaborContracts
(EmployeeId, ContractNumber, ContractType, SignDate, EffectiveDate, ExpiryDate, BaseSalary, AllowanceTotal, Status, CreatedByUserId, CreatedAt)
VALUES (@e, @cn, @ct, @sd, @ed, @ex, 0, 0, 'ACTIVE', @u, GETUTCDATE())
"@ @{ e = $eid; cn = $cNum; ct = $ct; sd = $eStart; ed = $eStart; ex = $expDt; u = $adminUserId })
            $cInserted++
        }

        $hasIns = [int](Scalar-Sql "SELECT COUNT(*) FROM SocialInsurances WHERE EmployeeId=@e" @{ e = $eid })
        if ($hasIns -eq 0) {
            $isPart = if ([string]$emp["EmploymentStatus"] -eq "PROBATION") { 0 } else { 1 }
            $bSt = $bStatuses[$idx % $bStatuses.Count]
            [void](Exec-Sql @"
INSERT INTO SocialInsurances
(EmployeeId, SocialInsuranceNo, HealthInsuranceNo, HospitalCode, HospitalName, BookStatus, CurrentInsuredSalary, IsParticipating, UpdatedAt)
VALUES (@e, @si, @hi, '79001', N'Bệnh viện Nhân Dân Gia Định', @bs, 5500000, @ip, GETUTCDATE())
"@ @{ e = $eid; si = "7926$($eid.ToString('D6'))"; hi = "DN479$($eid.ToString('D8'))"; bs = $bSt; ip = $isPart })
            $insInserted++
        }
    }
    Write-Host "  Contracts & Insurance seeded: $cInserted contracts, $insInserted insurances"

    # 10. Candidates & CandidateInterviews
    $existingCands = [int](Scalar-Sql "SELECT COUNT(*) FROM Candidates WHERE CompanyId=@c" @{ c = $CompanyId })
    if ($existingCands -lt 8) {
        $candDefs = @(
            @{ Name = "Nguyễn Thị Lan Anh"; Pos = "Chuyên viên Kinh doanh"; Src = "TopCV";       Stage = "NEW" },
            @{ Name = "Trần Minh Đức";      Pos = "Kỹ sư Phần mềm";         Src = "LinkedIn";    Stage = "NEW" },
            @{ Name = "Lê Thị Ngọc Mai";    Pos = "Chuyên viên Đào tạo";    Src = "Facebook";    Stage = "NEW" },
            @{ Name = "Phạm Quốc Bảo";      Pos = "Chuyên viên Marketing";  Src = "TopCV";       Stage = "SCREENING" },
            @{ Name = "Vũ Hoàng Yến";       Pos = "Chuyên viên Nhân sự";    Src = "VietnamWorks";Stage = "SCREENING" },
            @{ Name = "Đặng Anh Tuấn";      Pos = "Chuyên viên Kinh doanh"; Src = "Facebook";    Stage = "SCREENING" },
            @{ Name = "Hoàng Thị Thanh Tâm";Pos = "Chuyên viên Đào tạo";    Src = "TopCV";       Stage = "INTERVIEW_1" },
            @{ Name = "Bùi Minh Khang";     Pos = "Kỹ sư Phần mềm";         Src = "LinkedIn";    Stage = "INTERVIEW_1" },
            @{ Name = "Ngô Phương Thảo";    Pos = "Chuyên viên Marketing";  Src = "Giới thiệu";  Stage = "INTERVIEW_2" },
            @{ Name = "Đỗ Quang Huy";       Pos = "Chuyên viên Kinh doanh"; Src = "TopCV";       Stage = "INTERVIEW_2" },
            @{ Name = "Phan Ngọc Trâm";     Pos = "Chuyên viên Đào tạo";    Src = "Facebook";    Stage = "OFFER" },
            @{ Name = "Lý Hoàng Long";      Pos = "Kỹ sư Phần mềm";         Src = "LinkedIn";    Stage = "OFFER" },
            @{ Name = "Trịnh Mỹ Linh";      Pos = "Chuyên viên Kinh doanh"; Src = "Giới thiệu";  Stage = "HIRED" },
            @{ Name = "Võ Tấn Phát";        Pos = "Chuyên viên Đào tạo";    Src = "TopCV";       Stage = "HIRED" },
            @{ Name = "Hồ Bích Ngọc";       Pos = "Chuyên viên Marketing";  Src = "Facebook";    Stage = "HIRED" },
            @{ Name = "Cao Văn Dũng";       Pos = "Chuyên viên Kinh doanh"; Src = "VietnamWorks";Stage = "REJECTED" },
            @{ Name = "Mai Thị Thu Hà";     Pos = "Chuyên viên Nhân sự";    Src = "TopCV";       Stage = "TALENT_POOL" }
        )
        $ivCount = 0
        $cIdx = 0
        foreach ($cd in $candDefs) {
            $cIdx++
            $cidVal = Scalar-Sql @"
INSERT INTO Candidates
(CompanyId, PositionTitle, FullName, Phone, Email, Gender, Source, PipelineStage, CreatedAt, UpdatedAt)
OUTPUT INSERTED.Id
VALUES (@c, @pos, @n, @ph, @em, 'OTHER', @src, @st, @cr, @up)
"@ @{
                c = $CompanyId; pos = $cd.Pos; n = $cd.Name
                ph = "090$($CompanyId)$($cIdx.ToString('D6'))"
                em = "ungvien$($CompanyId)_$($cIdx)@example.com"
                src = $cd.Src; st = $cd.Stage
                cr = $today.AddDays(-($cIdx * 2)); up = $today.AddDays(-1)
            }
            if ($cd.Stage -eq "INTERVIEW_1" -or $cd.Stage -eq "INTERVIEW_2") {
                $ivCount++
                $round = if ($cd.Stage -eq "INTERVIEW_2") { 2 } else { 1 }
                [void](Exec-Sql @"
INSERT INTO CandidateInterviews (CandidateId, RoundNumber, InterviewerUserId, ScheduledAt, Result, CreatedAt)
VALUES (@cid, @r, @u, @sch, 'PENDING', GETUTCDATE())
"@ @{ cid = [int]$cidVal; r = $round; u = $adminUserId; sch = $today.AddDays($ivCount).AddHours(9 + $ivCount) })
            }
        }
        Write-Host "  Candidates seeded: $($candDefs.Count), Upcoming interviews: $ivCount"
    }

    # 11. OffboardingRequests & OffboardingChecklists
    $existingOff = [int](Scalar-Sql "SELECT COUNT(*) FROM OffboardingRequests o JOIN Employees e ON o.EmployeeId=e.Id WHERE e.CompanyId=@c" @{ c = $CompanyId })
    if ($existingOff -eq 0 -and $resignedEmps.Count -ge 2) {
        $handoverId = [int]$activeEmps[0]["Id"]
        $offDefs = @(
            @{ EmpId = [int]$resignedEmps[0]["Id"]; Type = "VOLUNTARY";        Status = "READY_FOR_DIRECTOR"; LastDay = $today.AddDays(3);  DoneItems = 4 },
            @{ EmpId = [int]$resignedEmps[1]["Id"]; Type = "CONTRACT_EXPIRED"; Status = "IN_PROGRESS";        LastDay = $today.AddDays(10); DoneItems = 2 }
        )
        foreach ($od in $offDefs) {
            $offId = [int](Scalar-Sql @"
INSERT INTO OffboardingRequests
(EmployeeId, ResignType, ExpectedLastWorkingDate, HandoverToEmployeeId, Status, CreatedAt, Reason)
OUTPUT INSERTED.Id
VALUES (@e, @rt, @ld, @ho, @st, @cr, N'Chuyển định hướng công việc cá nhân')
"@ @{ e = $od.EmpId; rt = $od.Type; ld = $od.LastDay; ho = $handoverId; st = $od.Status; cr = $today.AddDays(-7) })

            $clItems = @(
                @{ Cat = "ASSETS"; Name = "Thu hồi Laptop & thiết bị cấp phát" },
                @{ Cat = "DATA";   Name = "Bàn giao tài liệu & dữ liệu công việc" },
                @{ Cat = "HR";     Name = "Chốt bảng công & đối chiếu ngày phép" },
                @{ Cat = "IT";     Name = "Thu hồi tài khoản email & hệ thống nội bộ" }
            )
            $so = 1
            foreach ($cli in $clItems) {
                $isConf = if ($so -le $od.DoneItems) { 1 } else { 0 }
                [void](Exec-Sql @"
INSERT INTO OffboardingChecklists
(OffboardingId, Category, ItemName, IsConfirmed, SortOrder, RequireAttachment, RequireHandoverConfirm, HandoverConfirmed)
VALUES (@oid, @cat, @name, @conf, @so, 0, 0, @conf)
"@ @{ oid = $offId; cat = $cli.Cat; name = $cli.Name; conf = $isConf; so = $so })
                $so++
            }
        }
        Write-Host "  Offboarding seeded: 2 cases with checklists"
    }

    # 12. LeaveFunds, LeaveLedger & Pending EmployeeRequests
    $lfInserted = 0
    $idx = 0
    foreach ($emp in $activeEmps) {
        $idx++
        $eid = [int]$emp["Id"]
        $hasLf = [int](Scalar-Sql "SELECT COUNT(*) FROM LeaveFunds WHERE EmployeeId=@e AND Year=@y" @{ e = $eid; y = $today.Year })
        if ($hasLf -eq 0) {
            [void](Exec-Sql "INSERT INTO LeaveFunds (EmployeeId, Year, AnnualOpening, CarryOpening, CompOpening) VALUES (@e, @y, 12, 2, 0)" @{ e = $eid; y = $today.Year })
            $usedDays = 2 + ($idx % 7)
            [void](Exec-Sql @"
INSERT INTO LeaveLedger (EmployeeId, Year, Fund, Date, Code, Amount, Note, CreatedAt)
VALUES (@e, @y, 'ANNUAL', @dt, 'P', @amt, N'Nghỉ phép năm đã sử dụng trong năm', GETDATE())
"@ @{ e = $eid; y = $today.Year; dt = $today.AddDays(-15); amt = -$usedDays })
            $lfInserted++
        }
    }
    $pendingReqCount = [int](Scalar-Sql "SELECT COUNT(*) FROM EmployeeRequests WHERE CompanyId=@c AND Status='PENDING_HR'" @{ c = $CompanyId })
    if ($pendingReqCount -lt 2 -and $activeEmps.Count -ge 2) {
        [void](Exec-Sql @"
INSERT INTO EmployeeRequests
(RequestType, EmployeeCode, LeaveCode, FromDate, ToDate, DayPart, DaysRequested, ReasonCode, Reason, Status, CreatedAtUtc, UpdatedAtUtc, CompanyId)
VALUES
('LEAVE', @c1, 'P', @f1, @t1, 'FULL', 1, 'PERSONAL', N'Xin nghỉ phép giải quyết việc gia đình', 'PENDING_HR', GETUTCDATE(), GETUTCDATE(), @cid),
('REGULARIZATION', @c2, NULL, @f2, @f2, 'FULL', 0, 'FORGOT_PUNCH', N'Đi gặp khách hàng sáng sớm nên chấm công trễ', 'PENDING_HR', GETUTCDATE(), GETUTCDATE(), @cid)
"@ @{
            c1 = [string]$activeEmps[0]["EmployeeCode"]; f1 = $today.AddDays(2); t1 = $today.AddDays(2)
            c2 = [string]$activeEmps[1]["EmployeeCode"]; f2 = $today.AddDays(-1); cid = $CompanyId
        })
    }
    Write-Host "  LeaveFunds seeded: $lfInserted"

    # 13. TrainingDocuments, Targets, Views, Questions & QuizResults
    $existingDocs = [int](Scalar-Sql "SELECT COUNT(*) FROM TrainingDocuments WHERE CompanyId=@c" @{ c = $CompanyId })
    if ($existingDocs -eq 0) {
        $docDefs = @(
            @{ T = "Nội quy lao động & Văn hóa Superbrain 2026"; Cat = "POLICY";     Mand = 1 },
            @{ T = "Quy trình Chấm công, Nghỉ phép & Biểu mẫu";  Cat = "SOP";        Mand = 1 },
            @{ T = "Kỹ năng Quản lý KPI & Báo cáo công việc";    Cat = "SKILL";      Mand = 0 },
            @{ T = "An toàn thông tin & Bảo mật dữ liệu nội bộ"; Cat = "COMPLIANCE"; Mand = 1 }
        )
        $docIds = @()
        foreach ($dd in $docDefs) {
            $docId = [int](Scalar-Sql @"
INSERT INTO TrainingDocuments
(CompanyId, Title, Description, Category, FileUrl, FileType, IsMandatory, CreatedByUserId, CreatedAt, UpdatedAt)
OUTPUT INSERTED.Id
VALUES (@c, @t, N'Tài liệu đào tạo chuẩn hóa toàn hệ thống Superbrain', @cat, '/storage/sample-training.pdf', 'PDF', @m, @u, GETUTCDATE(), GETUTCDATE())
"@ @{ c = $CompanyId; t = $dd.T; cat = $dd.Cat; m = $dd.Mand; u = $adminUserId })
            [void](Exec-Sql "INSERT INTO TrainingDocumentTargets (DocumentId, DepartmentId, PositionId) VALUES (@d, NULL, NULL)" @{ d = $docId })
            $docIds += $docId
        }

        # Seed 5 TrainingQuestions
        for ($qi = 1; $qi -le 5; $qi++) {
            [void](Exec-Sql @"
INSERT INTO TrainingQuestions
(CompanyId, DocumentId, QuestionText, OptionsJson, CorrectOptionKey, Explanation, IsActive, CreatedByUserId, CreatedAt)
VALUES (@c, @doc, @qt, @opt, 'A', N'Đáp án đúng theo quy định nội bộ.', 1, @u, GETUTCDATE())
"@ @{
                c = $CompanyId; doc = $docIds[0]
                qt = "Câu hỏi đánh giá kiến thức nội quy & SOP số $qi"
                opt = '[{"key":"A","text":"Thực hiện đúng quy trình chuẩn"},{"key":"B","text":"Bỏ qua bước xác nhận"},{"key":"C","text":"Không cần lưu hồ sơ"}]'
                u = $adminUserId
            })
        }

        # Seed Document Views & Quiz Results across score bands (Excellent, Average, NeedsReview, NotTaken)
        $eIdx = 0
        foreach ($emp in $activeEmps) {
            $eIdx++
            $eid = [int]$emp["Id"]
            $docsToView = if ($eIdx % 5 -eq 0) { 1 } elseif ($eIdx % 3 -eq 0) { 2 } else { 4 }
            for ($vi = 0; $vi -lt [Math]::Min($docsToView, $docIds.Count); $vi++) {
                [void](Exec-Sql "INSERT INTO TrainingDocumentViews (DocumentId, EmployeeId, FirstViewedAt, LastViewedAt) VALUES (@d, @e, GETUTCDATE(), GETUTCDATE())" @{
                    d = $docIds[$vi]; e = $eid
                })
            }
            # ~75% took quiz, 25% not taken
            if ($eIdx % 4 -ne 0) {
                $score = switch ($eIdx % 5) {
                    1 { 95 }
                    2 { 85 }
                    3 { 70 }
                    4 { 40 }
                    default { 90 }
                }
                $correct = [int][Math]::Round($score / 10.0)
                [void](Exec-Sql @"
INSERT INTO TrainingQuizResults
(CompanyId, EmployeeId, TotalQuestions, CorrectCount, ScorePercent, AttemptCount, LastAnswersJson, SubmittedAt)
VALUES (@c, @e, 10, @cor, @sc, 1, '{}', @sub)
"@ @{ c = $CompanyId; e = $eid; cor = $correct; sc = $score; sub = $today.AddDays(-($eIdx % 12)) })
            }
        }
        Write-Host "  Training seeded: $($docIds.Count) docs, 5 questions, views & quiz results"
    }

    # 14. FormSubmissions across 6 months (linked to existing FormTemplates!)
    $tplDt = Query-Table "SELECT Id, FormCode, Title FROM FormTemplates WHERE CompanyId=@c ORDER BY Id" @{ c = $CompanyId }
    $existingSubs = [int](Scalar-Sql "SELECT COUNT(*) FROM FormSubmissions WHERE CompanyId=@c" @{ c = $CompanyId })
    if ($existingSubs -lt 8 -and $tplDt.Rows.Count -gt 0) {
        $subTitles = @(
            "Thanh toán chi phí văn phòng phẩm & in ấn giáo trình",
            "Tạm ứng chi phí tổ chức hội thảo nhượng quyền",
            "Đề nghị mua sắm thiết bị văn phòng & linh kiện IT",
            "Đề nghị xuất kho bộ tài liệu học viên mới",
            "Thanh toán chi phí truyền thông Facebook & Google Ads"
        )
        $subInserted = 0
        for ($mOff = 5; $mOff -ge 0; $mOff--) {
            $mAnchor = (New-Object DateTime($today.Year, $today.Month, 1)).AddMonths(-$mOff)
            $countInMonth = if ($mOff -eq 0) { 6 } else { 4 }
            for ($si = 0; $si -lt $countInMonth; $si++) {
                $tpl = $tplDt.Rows[($mOff + $si) % $tplDt.Rows.Count]
                $emp = $activeEmps[($mOff * 3 + $si) % $activeEmps.Count]
                $dayInMonth = if ($mOff -eq 0) { [Math]::Min($today.Day, 1 + ($si % $today.Day)) } else { 3 + ($si * 5) }
                $createdAt = (New-Object DateTime($mAnchor.Year, $mAnchor.Month, $dayInMonth)).AddHours(9 + $si)
                $status = if ($mOff -eq 0 -and $si -ge 3) { "PRINTED_PENDING" } elseif ($si -eq 3 -and $mOff -eq 2) { "REJECTED" } else { "SIGNED_APPROVED" }
                $amount = (1200000 + (($mOff + 1) * ($si + 1) * 750000))
                $subCode = "$($tpl['FormCode'])-$Prefix-$($mAnchor.ToString('yyMM'))-$($si + 1)"
                [void](Exec-Sql @"
INSERT INTO FormSubmissions
(CompanyId, TemplateId, SubmissionCode, EmployeeId, DepartmentId, Title, FormDataJson, TotalAmount, PrintCount, Status, ConfirmedByUserId, ConfirmedAt, CreatedAt)
VALUES (@c, @tid, @sc, @e, @d, @t, '{}', @amt, 1, @st, @cb, @ca, @cr)
"@ @{
                    c = $CompanyId; tid = [int]$tpl["Id"]; sc = $subCode; e = [int]$emp["Id"]; d = [int]$emp["DepartmentId"]
                    t = $subTitles[($mOff + $si) % $subTitles.Count]; amt = $amount; st = $status
                    cb = if ($status -eq "SIGNED_APPROVED") { $adminUserId } else { $null }
                    ca = if ($status -eq "SIGNED_APPROVED") { $createdAt.AddHours(3) } else { $null }
                    cr = $createdAt
                })
                $subInserted++
            }
        }
        Write-Host "  FormSubmissions seeded: $subInserted"
    }

    # 15. Assets (including 2 at-risk assets held by RESIGNED employees!)
    $existingAssets = [int](Scalar-Sql "SELECT COUNT(*) FROM Assets WHERE CompanyId=@c" @{ c = $CompanyId })
    if ($existingAssets -eq 0) {
        $assetDefs = @(
            @{ Code = "${Prefix}-LAP01"; Name = "Dell Latitude 5430";       Cat = "LAPTOP";      Status = "ASSIGNED";    EmpIdx = 0 },
            @{ Code = "${Prefix}-LAP02"; Name = "MacBook Air M2";           Cat = "LAPTOP";      Status = "ASSIGNED";    EmpIdx = 1 },
            @{ Code = "${Prefix}-LAP03"; Name = "Lenovo ThinkPad E14";      Cat = "LAPTOP";      Status = "ASSIGNED";    EmpIdx = 2 },
            @{ Code = "${Prefix}-LAP04"; Name = "HP ProBook 450 G9";        Cat = "LAPTOP";      Status = "ASSIGNED";    EmpIdx = 3 },
            @{ Code = "${Prefix}-LAP05"; Name = "Dell Inspiron 15";         Cat = "LAPTOP";      Status = "AVAILABLE";   EmpIdx = -1 },
            @{ Code = "${Prefix}-PC01";  Name = "PC Văn phòng Core i5";     Cat = "PC";          Status = "ASSIGNED";    EmpIdx = 4 },
            @{ Code = "${Prefix}-PC02";  Name = "PC Đồ họa Marketing";      Cat = "PC";          Status = "ASSIGNED";    EmpIdx = 5 },
            @{ Code = "${Prefix}-PC03";  Name = "PC Lễ tân & Kế toán";      Cat = "PC";          Status = "MAINTENANCE"; EmpIdx = -1 },
            @{ Code = "${Prefix}-PH01";  Name = "iPhone 14 Hotline KD";     Cat = "PHONE";       Status = "ASSIGNED";    EmpIdx = 6 },
            @{ Code = "${Prefix}-PH02";  Name = "Samsung A54 CSKH";         Cat = "PHONE";       Status = "AVAILABLE";   EmpIdx = -1 },
            @{ Code = "${Prefix}-PRT01"; Name = "Máy in HP LaserJet Pro";   Cat = "PRINTER";     Status = "ASSIGNED";    EmpIdx = 1 },
            @{ Code = "${Prefix}-SIM01"; Name = "SIM Hotline 0901.xxx.001"; Cat = "SIM_CARD";    Status = "ASSIGNED";    EmpIdx = 2 },
            @{ Code = "${Prefix}-CRD01"; Name = "Thẻ ra vào Văn phòng #01"; Cat = "ACCESS_CARD"; Status = "ASSIGNED";    EmpIdx = 0 },
            @{ Code = "${Prefix}-ACC01"; Name = "Tài khoản Canva Pro Team"; Cat = "ACCOUNT";     Status = "ASSIGNED";    EmpIdx = 3 },
            @{ Code = "${Prefix}-LAP06"; Name = "Asus ZenBook 14 (Cũ)";     Cat = "LAPTOP";      Status = "INACTIVE";    EmpIdx = -1 }
        )
        $aInserted = 0
        foreach ($ad in $assetDefs) {
            $eIdVal = if ($ad.EmpIdx -ge 0) { [int]$activeEmps[$ad.EmpIdx % $activeEmps.Count]["Id"] } else { $null }
            $dIdVal = if ($ad.EmpIdx -ge 0) { [int]$activeEmps[$ad.EmpIdx % $activeEmps.Count]["DepartmentId"] } else { $null }
            [void](Exec-Sql @"
INSERT INTO Assets
(CompanyId, AssetCode, AssetName, Category, Status, CurrentEmployeeId, CurrentDepartmentId, AssignedDate, ConditionNote, CreatedAt)
VALUES (@c, @code, @n, @cat, @st, @e, @d, @ad, N'Hoạt động tốt', GETUTCDATE())
"@ @{
                c = $CompanyId; code = $ad.Code; n = $ad.Name; cat = $ad.Cat; st = $ad.Status
                e = $eIdVal; d = $dIdVal; ad = if ($null -ne $eIdVal) { $today.AddMonths(-6) } else { $null }
            })
            $aInserted++
        }

        # Add 2 AT-RISK assets still ASSIGNED to RESIGNED employees
        if ($resignedEmps.Count -ge 2) {
            [void](Exec-Sql @"
INSERT INTO Assets (CompanyId, AssetCode, AssetName, Category, Status, CurrentEmployeeId, CurrentDepartmentId, AssignedDate, ConditionNote, CreatedAt)
VALUES
(@c, @c1, N'Laptop Dell Vostro 3420 (Cần thu hồi)', 'LAPTOP', 'ASSIGNED', @e1, @d1, @ad, N'NV đã nghỉ việc - chưa bàn giao lại', GETUTCDATE()),
(@c, @c2, N'SIM Hotline Kinh Doanh (Cần thu hồi)', 'SIM_CARD', 'ASSIGNED', @e2, @d2, @ad, N'NV đã nghỉ việc - cần thu hồi gấp', GETUTCDATE())
"@ @{
                c = $CompanyId
                c1 = "${Prefix}-RISK01"; e1 = [int]$resignedEmps[0]["Id"]; d1 = [int]$resignedEmps[0]["DepartmentId"]
                c2 = "${Prefix}-RISK02"; e2 = [int]$resignedEmps[1]["Id"]; d2 = [int]$resignedEmps[1]["DepartmentId"]
                ad = $today.AddMonths(-10)
            })
            $aInserted += 2
        }
        Write-Host "  Assets seeded: $aInserted (bao gom 2 tai san can thu hoi)"
    }
}

Seed-CompanyData -CompanyId 1 -Prefix "SB" -BranchCode "HQ"
Seed-CompanyData -CompanyId 2 -Prefix "TG" -BranchCode "TG"

$conn.Close()
Write-Host "`n=== HOAN TAT NAP DU LIEU SAMPLE CHO DASHBOARD! ===" -ForegroundColor Green
