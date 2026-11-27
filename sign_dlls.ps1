$cert = Get-Item Cert:\CurrentUser\My\456DDB9811FCECAB4B24EF42DBF0E573F58860F3 -ErrorAction SilentlyContinue
if (-not $cert) {
    $cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.Subject -like "*ChamCongDev*" } | Select-Object -First 1
}
if (-not $cert) {
    $cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue | Select-Object -First 1
}

Write-Host "Using certificate: $($cert.Subject) ($($cert.Thumbprint))"

$targets = @(
    "src",
    "tests",
    "publish",
    "deploy",
    "C:\Workspaces\ChamCong_Api"
)

foreach ($target in $targets) {
    if (Test-Path $target) {
        $files = Get-ChildItem -Path $target -Include ChamCong*.dll, ChamCong*.exe -Recurse -File
        foreach ($f in $files) {
            $sig = Set-AuthenticodeSignature -FilePath $f.FullName -Certificate $cert
            Write-Host "$($f.FullName) => $($sig.Status)"
        }
    }
}
