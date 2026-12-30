param(
    [switch]$VerifyIsolatedRestore = $false
)

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\backend")

if ($VerifyIsolatedRestore) {
    .\.venv\Scripts\python.exe manage.py backup_database --verify --verify-isolated-restore
} else {
    .\.venv\Scripts\python.exe manage.py backup_database --verify
}
