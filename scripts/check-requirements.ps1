$ErrorActionPreference = "Stop"

function Resolve-PythonExe {
    foreach ($cmdName in @("python", "python3")) {
        $cmd = Get-Command $cmdName -ErrorAction SilentlyContinue
        if ($cmd -and $cmd.Source -notlike "*WindowsApps*") {
            return $cmd.Source
        }
    }
    $localPythons = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python*\python.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    foreach ($cand in $localPythons) {
        if (Test-Path $cand.FullName) { return $cand.FullName }
    }
    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        try {
            $exe = & $pyLauncher.Source -3 -c "import sys; print(sys.executable)" 2>$null
            if ($exe -and (Test-Path $exe)) { return $exe.Trim() }
        } catch {}
    }
    return $null
}

Write-Host "=== InterviewX AI Windows Environment Check ===" -ForegroundColor Cyan

$pyExe = Resolve-PythonExe
if ($pyExe) {
    $pyVer = & $pyExe --version 2>&1
    Write-Host "[OK] Python: $pyVer ($pyExe)" -ForegroundColor Green
} else {
    Write-Host "[MISSING] Python 3.12+ not found (Windows Store stub ignored)." -ForegroundColor Red
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
    Write-Host "[OK] Node.js: $(& $nodeCmd.Source --version)" -ForegroundColor Green
} else {
    Write-Host "[MISSING] Node.js 20+ not found." -ForegroundColor Red
}

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if ($npmCmd) {
    Write-Host "[OK] npm: $(& $npmCmd.Source --version)" -ForegroundColor Green
} else {
    Write-Host "[MISSING] npm not found." -ForegroundColor Red
}

$pgExe = Get-Command psql -ErrorAction SilentlyContinue
if (-not $pgExe) {
    $pgCand = Get-ChildItem "$env:LOCALAPPDATA\Programs\PostgreSQL\*\bin\psql.exe","C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pgCand) { $pgExe = $pgCand.FullName }
} else { $pgExe = $pgExe.Source }

if ($pgExe) {
    Write-Host "[OK] PostgreSQL CLI: $(& $pgExe --version) ($pgExe)" -ForegroundColor Green
} else {
    Write-Host "[WARN] psql CLI not found on PATH (Docker PostgreSQL can still be used)." -ForegroundColor Yellow
}

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if ($ollamaCmd) {
    Write-Host "[OK] Ollama: $(& $ollamaCmd.Source --version)" -ForegroundColor Green
    $listOut = & $ollamaCmd.Source list 2>&1 | Out-String
    if ($listOut -match "qwen3:4b") {
        Write-Host "[OK] Ollama model qwen3:4b installed." -ForegroundColor Green
    } else {
        Write-Host "[INFO] Ollama model qwen3:4b not found yet. Run: ollama pull qwen3:4b" -ForegroundColor Yellow
    }
} else {
    Write-Host "[WARN] Ollama not found. Install from https://ollama.com/ for local AI interviews & resume analysis." -ForegroundColor Yellow
}

$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if ($dockerCmd) {
    Write-Host "[OK] Docker: $(& $dockerCmd.Source --version)" -ForegroundColor Green
} else {
    Write-Host "[INFO] Docker not installed (native manual setup supported)." -ForegroundColor DarkGray
}

$driveRoot = (Get-Location).Drive.Name
$disk = Get-PSDrive -Name $driveRoot
$freeGb = [math]::Round($disk.Free / 1GB, 2)
Write-Host "[INFO] Available disk space on ${driveRoot}: ${freeGb} GB (recommend >= 10 GB)" -ForegroundColor Cyan
