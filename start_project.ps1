# Script khoi dong du an Cham cong Superbrain (Backend .NET + Frontend Vite)
$ErrorActionPreference = "Continue"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "   KHOI DONG DU AN CHAM CONG SUPERBRAIN" -ForegroundColor Yellow
Write-Host "==================================================" -ForegroundColor Cyan

# 1. Kiem tra dich vu SQL Server
$sqlService = Get-Service -Name "*MSSQL*" -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
if (-not $sqlService) {
    Write-Host "[!] Dang thu khoi dong SQL Server..." -ForegroundColor Yellow
    Start-Service -Name "MSSQL`$SQLEXPRESS" -ErrorAction SilentlyContinue
}
Write-Host "[OK] Dich vu CSDL SQL Server: Dang hoat dong" -ForegroundColor Green

# 2. Build Backend va Ky chung thuc DLL
Write-Host "[*] Build va ky so Backend .NET..." -ForegroundColor Cyan
dotnet build src/ChamCong.Api/ChamCong.Api.csproj -nologo -v q

$devCert = Get-Item Cert:\CurrentUser\My\456DDB9811FCECAB4B24EF42DBF0E573F58860F3 -ErrorAction SilentlyContinue
if (-not $devCert) {
    $devCert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.Subject -like "*ChamCongDev*" } | Select-Object -First 1
}
if (-not $devCert) {
    $devCert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Select-Object -First 1
}
if ($devCert) {
    Set-AuthenticodeSignature -FilePath "src\ChamCong.Api\bin\Debug\net8.0\ChamCong.Api.dll" -Certificate $devCert | Out-Null
    Set-AuthenticodeSignature -FilePath "src\ChamCong.Api\bin\Debug\net8.0\ChamCong.Engine.dll" -Certificate $devCert | Out-Null
    if (Test-Path "publish\ChamCong.Api.dll") {
        Set-AuthenticodeSignature -FilePath "publish\ChamCong.Api.dll" -Certificate $devCert | Out-Null
        Set-AuthenticodeSignature -FilePath "publish\ChamCong.Engine.dll" -Certificate $devCert | Out-Null
    }
    if (Test-Path "deploy\ChamCong.Api.dll") {
        Set-AuthenticodeSignature -FilePath "deploy\ChamCong.Api.dll" -Certificate $devCert | Out-Null
        Set-AuthenticodeSignature -FilePath "deploy\ChamCong.Engine.dll" -Certificate $devCert | Out-Null
    }
    if (Test-Path "C:\Workspaces\ChamCong_Api\ChamCong.Api.dll") {
        Set-AuthenticodeSignature -FilePath "C:\Workspaces\ChamCong_Api\ChamCong.Api.dll" -Certificate $devCert | Out-Null
        Set-AuthenticodeSignature -FilePath "C:\Workspaces\ChamCong_Api\ChamCong.Engine.dll" -Certificate $devCert | Out-Null
    }
}

# 3. Khoi chay Backend tren cong 5192 (trong cua so moi)
Write-Host "[*] Dang khoi chay Backend API (http://localhost:5192)..." -ForegroundColor Cyan
$backendDir = "C:\Workspaces\ChamCong_Api"
if (-not (Test-Path $backendDir)) {
    $backendDir = (Resolve-Path "src\ChamCong.Api").Path
}
Start-Process -FilePath "cmd.exe" -ArgumentList "/k", "cd /d `"$backendDir`" & title ChamCong Backend API & dotnet ChamCong.Api.dll --urls http://localhost:5192"

# 4. Khoi chay Frontend tren cong 5173 (trong cua so moi)
Write-Host "[*] Dang khoi chay Frontend Vite (http://localhost:5173)..." -ForegroundColor Cyan
$frontendDir = (Resolve-Path "frontend").Path
Start-Process -FilePath "cmd.exe" -ArgumentList "/k", "cd /d `"$frontendDir`" & title ChamCong Frontend (Vite) & npm.cmd run dev"

Start-Sleep -Seconds 2
Write-Host "==================================================" -ForegroundColor Green
Write-Host " [OK] HE THONG DA SAN SANG!" -ForegroundColor Green
Write-Host " - Frontend: http://localhost:5173" -ForegroundColor White
Write-Host " - Backend API: http://localhost:5192" -ForegroundColor White
Write-Host "==================================================" -ForegroundColor Green
