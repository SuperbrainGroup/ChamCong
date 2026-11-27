function Hash-Password([string]$password) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $salt = New-Object byte[] 16
    $rng.GetBytes($salt)
    $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($password, $salt, 210000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
    $key = $pbkdf2.GetBytes(32)
    $saltB64 = [Convert]::ToBase64String($salt)
    $keyB64 = [Convert]::ToBase64String($key)
    return "210000.$saltB64.$keyB64"
}

$adminHash = Hash-Password "Admin@123"
$hrHash = Hash-Password "Hr@123456"
$nvHash = Hash-Password "Nv@123456"

Write-Host "Updating database..."

$sql = @"
UPDATE Users 
SET PasswordHash = '$adminHash', MustChangePassword = 0, IsLocked = 0, FailedLoginCount = 0, IsActive = 1 
WHERE Username = 'admin';

UPDATE Users 
SET PasswordHash = '$hrHash', MustChangePassword = 0, IsLocked = 0, FailedLoginCount = 0, IsActive = 1 
WHERE Username = 'hr';

UPDATE Users 
SET PasswordHash = '$nvHash', MustChangePassword = 0, IsLocked = 0, FailedLoginCount = 0, IsActive = 1 
WHERE Role = 'Employee' OR Username LIKE 'nv%';
"@

sqlcmd -S ".\SQLEXPRESS" -d "ChamCong" -Q $sql

Write-Host "Passwords reset successfully for admin, hr, and all employees!"

