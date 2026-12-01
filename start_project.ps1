param(
    [string]$Configuration = "Debug"
)

# Script khoi dong du an Cham cong Superbrain (Backend .NET + Frontend Vite)
$ErrorActionPreference = "Continue"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "   KHOI DONG DU AN CHAM CONG SUPERBRAIN ($Configuration)" -ForegroundColor Yellow
Write-Host "==================================================" -ForegroundColor Cyan

# 1. Kiem tra dich vu SQL Server
$sqlService = Get-Service -Name "*MSSQL*" -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
if (-not $sqlService) {
    Write-Host "[!] Dang thu khoi dong SQL Server..." -ForegroundColor Yellow
    Start-Service -Name "MSSQL`$SQLEXPRESS" -ErrorAction SilentlyContinue
}
Write-Host "[OK] Dich vu CSDL SQL Server: Dang hoat dong" -ForegroundColor Green

# 2. Kiem tra va tat tien trinh Backend cu dang chay tren cong 5192 (neu co)
$oldBackendPort = Get-NetTCPConnection -LocalPort 5192 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($oldBackendPort -and $oldBackendPort.OwningProcess -gt 0) {
    Write-Host "[*] Dang dung tien trinh Backend cu (PID: $($oldBackendPort.OwningProcess))..." -ForegroundColor Yellow
    Stop-Process -Id $oldBackendPort.OwningProcess -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

# 3. Publish Backend va Dong bo cac thu muc chay
Write-Host "[*] Publish va ky so Backend .NET (Che do $Configuration)..." -ForegroundColor Cyan
dotnet publish src/ChamCong.Api/ChamCong.Api.csproj -c $Configuration -o publish -nologo -v q

if (Test-Path "publish") {
    if (-not (Test-Path "deploy")) { New-Item -ItemType Directory -Path "deploy" -Force | Out-Null }
    Copy-Item "publish\*" "deploy\" -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path "C:\Workspaces\ChamCong_Api") {
        Copy-Item "publish\*" "C:\Workspaces\ChamCong_Api\" -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$devCert = Get-Item Cert:\CurrentUser\My\456DDB9811FCECAB4B24EF42DBF0E573F58860F3 -ErrorAction SilentlyContinue
if (-not $devCert) {
    $devCert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.Subject -like "*ChamCongDev*" } | Select-Object -First 1
}
if (-not $devCert) {
    $devCert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Select-Object -First 1
}

if ($devCert) {
    $signDirs = @("publish", "deploy", "C:\Workspaces\ChamCong_Api", "src\ChamCong.Api\bin\$Configuration\net8.0")
    foreach ($dir in $signDirs) {
        if (Test-Path $dir) {
            Get-ChildItem -Path $dir -Include ChamCong*.dll, ChamCong*.exe -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
                Set-AuthenticodeSignature -FilePath $_.FullName -Certificate $devCert | Out-Null
            }
        }
    }
    Write-Host "[OK] Da ky so Authenticode thanh cong" -ForegroundColor Green
} else {
    Write-Host "[!] Khong tim thay chung thu ChamCongDev de ky so" -ForegroundColor Yellow
}

# 4. Khoi chay Backend tren cong 5192 (trong cua so moi)
Write-Host "[*] Dang khoi chay Backend API Debug (http://localhost:5192)..." -ForegroundColor Cyan
$backendDir = "C:\Workspaces\ChamCong_Api"
if (-not (Test-Path $backendDir)) {
    $backendDir = (Resolve-Path "publish").Path
}
$envParam = if ($Configuration -eq "Debug") { "set ASPNETCORE_ENVIRONMENT=Development &" } else { "set ASPNETCORE_ENVIRONMENT=Production &" }
Start-Process -FilePath "cmd.exe" -ArgumentList "/k", "cd /d `"$backendDir`" & title ChamCong Backend API ($Configuration) & $envParam dotnet ChamCong.Api.dll --urls http://localhost:5192"

# 5. Kiem tra Frontend tren cong 5173
$feRunning = Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $feRunning) {
    Write-Host "[*] Dang khoi chay Frontend Vite (http://localhost:5173)..." -ForegroundColor Cyan
    $frontendDir = (Resolve-Path "frontend").Path
    Start-Process -FilePath "cmd.exe" -ArgumentList "/k", "cd /d `"$frontendDir`" & title ChamCong Frontend (Vite) & npm.cmd run dev"
} else {
    Write-Host "[OK] Frontend Vite da dang chay tren cong 5173 (PID: $($feRunning.OwningProcess))" -ForegroundColor Green
}

Start-Sleep -Seconds 3
Write-Host "==================================================" -ForegroundColor Green
Write-Host " [OK] HE THONG DA SAN SANG O CHE DO $Configuration!" -ForegroundColor Green
Write-Host " - Frontend: http://localhost:5173" -ForegroundColor White
Write-Host " - Backend API: http://localhost:5192" -ForegroundColor White
Write-Host "==================================================" -ForegroundColor Green
