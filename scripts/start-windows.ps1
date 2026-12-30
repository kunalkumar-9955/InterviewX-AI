$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RunDir = Join-Path $RepoRoot ".run"
New-Item -ItemType Directory -Path $RunDir -Force | Out-Null

$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$DaphneExe = Join-Path $BackendDir ".venv\Scripts\daphne.exe"

if (-not (Test-Path $DaphneExe)) {
    throw "Backend virtual environment not initialized. Run .\scripts\setup-windows.ps1 first."
}

$backendProc = Start-Process -FilePath $DaphneExe `
    -ArgumentList "-b", "127.0.0.1", "-p", "8000", "config.asgi:application" `
    -WorkingDirectory $BackendDir `
    -PassThru

$frontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev", "--", "-H", "127.0.0.1", "-p", "3000" `
    -WorkingDirectory $FrontendDir `
    -PassThru

Set-Content -Path (Join-Path $RunDir "backend.pid") -Value $backendProc.Id
Set-Content -Path (Join-Path $RunDir "frontend.pid") -Value $frontendProc.Id

Write-Host "Started InterviewX AI:" -ForegroundColor Green
Write-Host "  Frontend: http://localhost:3000 (PID $($frontendProc.Id))"
Write-Host "  Backend:  http://localhost:8000 (PID $($backendProc.Id))"
Write-Host "  API Docs: http://localhost:8000/api/v1/docs/ (when ENABLE_API_DOCS=True)"
Write-Host "Run .\scripts\stop-windows.ps1 to stop both processes."
