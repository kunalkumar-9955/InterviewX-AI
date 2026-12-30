$ErrorActionPreference = "SilentlyContinue"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RunDir = Join-Path $RepoRoot ".run"

foreach ($name in @("backend", "frontend")) {
    $pidFile = Join-Path $RunDir "$name.pid"
    if (Test-Path $pidFile) {
        $procId = Get-Content $pidFile
        if ($procId) {
            Stop-Process -Id ([int]$procId) -Force
            Write-Host "Stopped $name (PID $procId)." -ForegroundColor Yellow
        }
        Remove-Item $pidFile -Force
    }
}
