param(
    [switch]$SkipOllamaPull = $false
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

& (Join-Path $PSScriptRoot "check-requirements.ps1")

function Resolve-PythonExe {
    foreach ($cmdName in @("python", "python3")) {
        $cmd = Get-Command $cmdName -ErrorAction SilentlyContinue
        if ($cmd -and $cmd.Source -notlike "*WindowsApps*") { return $cmd.Source }
    }
    $localPythons = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python*\python.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    foreach ($cand in $localPythons) {
        if (Test-Path $cand.FullName) { return $cand.FullName }
    }
    throw "Python 3.12+ executable not found. Install Python from https://www.python.org/downloads/."
}

$PySystem = Resolve-PythonExe
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"

# 1. Preserve existing .env files; initialize from examples only if missing
$BackendEnv = Join-Path $BackendDir ".env"
$BackendExample = Join-Path $BackendDir ".env.example"
if (-not (Test-Path $BackendEnv)) {
    Copy-Item $BackendExample $BackendEnv
    $genSecret = & $PySystem -c "import secrets; print(secrets.token_urlsafe(48))"
    $content = Get-Content $BackendEnv -Raw
    $content = $content.Replace("replace-with-random-64-char-secret-key", $genSecret.Trim())
    Set-Content -Path $BackendEnv -Value $content -NoNewline
    Write-Host "[CREATED] backend/.env created from .env.example with a fresh DJANGO_SECRET_KEY." -ForegroundColor Yellow
    Write-Host "          IMPORTANT: Set POSTGRES_PASSWORD in backend/.env before starting against PostgreSQL." -ForegroundColor Yellow
} else {
    Write-Host "[PRESERVED] Existing backend/.env left untouched." -ForegroundColor Green
}

$FrontendEnv = Join-Path $FrontendDir ".env.local"
$FrontendExample = Join-Path $FrontendDir ".env.example"
if (-not (Test-Path $FrontendEnv)) {
    Copy-Item $FrontendExample $FrontendEnv
    Write-Host "[CREATED] frontend/.env.local created from .env.example." -ForegroundColor Green
} else {
    Write-Host "[PRESERVED] Existing frontend/.env.local left untouched." -ForegroundColor Green
}

# 2. Ensure required backend storage directories exist
foreach ($sub in @("private_storage", "private_storage\resumes", "private_storage\backups", "media", "staticfiles")) {
    $dirPath = Join-Path $BackendDir $sub
    if (-not (Test-Path $dirPath)) { New-Item -ItemType Directory -Path $dirPath -Force | Out-Null }
}

# 3. Create backend virtual environment & install dependencies
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating backend virtual environment..." -ForegroundColor Cyan
    & $PySystem -m venv (Join-Path $BackendDir ".venv")
}
Write-Host "Installing backend Python dependencies..." -ForegroundColor Cyan
& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r (Join-Path $BackendDir "requirements.txt")

# 4. Install frontend dependencies & run TypeScript verification
Set-Location $FrontendDir
if (Test-Path (Join-Path $FrontendDir "package-lock.json")) {
    npm.cmd ci
} else {
    npm.cmd install
}
npx.cmd tsc --noEmit

# 5. Verify Django config, test real PostgreSQL connection, run migrations & seeds
Set-Location $BackendDir
$prevPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $VenvPython manage.py check
if ($LASTEXITCODE -ne 0) {
    $ErrorActionPreference = $prevPref
    throw "Django system check failed."
}

& $VenvPython -c "import os, sys, django; os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings'); django.setup(); from django.db import connection; connection.ensure_connection()" *> $null
$dbReady = ($LASTEXITCODE -eq 0)

if ($dbReady) {
    & $VenvPython manage.py migrate --noinput
    if ($LASTEXITCODE -ne 0) { $ErrorActionPreference = $prevPref; throw "Database migration failed." }
    & $VenvPython manage.py seed_saas_defaults
    if ($LASTEXITCODE -ne 0) { $ErrorActionPreference = $prevPref; throw "seed_saas_defaults failed." }
    & $VenvPython manage.py seed_proctoring_policies
    if ($LASTEXITCODE -ne 0) { $ErrorActionPreference = $prevPref; throw "seed_proctoring_policies failed." }
    Write-Host "[OK] Database migrations and baseline seeds applied." -ForegroundColor Green
} else {
    Write-Host "[ACTION NEEDED] PostgreSQL is not reachable with current backend/.env credentials." -ForegroundColor Yellow
    Write-Host "                Create interviewx_db/interviewx_user, set POSTGRES_PASSWORD in backend/.env, then run:" -ForegroundColor Yellow
    Write-Host "                cd backend; .\.venv\Scripts\python.exe manage.py migrate" -ForegroundColor Yellow
}
$ErrorActionPreference = $prevPref

# 6. Check / optionally pull Ollama qwen3:4b
$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if ($ollama -and -not $SkipOllamaPull) {
    $models = & $ollama.Source list 2>&1 | Out-String
    if ($models -notmatch "qwen3:4b") {
        Write-Host "Pulling local AI model qwen3:4b (~2.5 GB)..." -ForegroundColor Cyan
        & $ollama.Source pull qwen3:4b
    }
}

Write-Host "`nSetup complete! Next steps:" -ForegroundColor Cyan
Write-Host "  1. Ensure PostgreSQL is running and POSTGRES_PASSWORD in backend/.env matches your database."
Write-Host "  2. Start services: .\scripts\start-windows.ps1"
Write-Host "  3. Optional Admin Console promotion after registering a user:"
Write-Host "     cd backend; .\.venv\Scripts\python.exe manage.py promote_super_admin --email you@example.com --confirm"
