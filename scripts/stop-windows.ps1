$ErrorActionPreference = "SilentlyContinue"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$RunDir = Join-Path $RepoRoot ".run"
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"

$BackendPidFile = Join-Path $RunDir "backend.pid"
$FrontendPidFile = Join-Path $RunDir "frontend.pid"
$SupervisorPidFile = Join-Path $RunDir "supervisor.pid"
$StopSignalFile = Join-Path $RunDir "stop.signal"

$stoppedAny = $false

# Notify any foreground single-window supervisor first so it exits cleanly instead of treating termination as a crash
if (Test-Path $SupervisorPidFile) {
    if (-not (Test-Path $RunDir)) { New-Item -ItemType Directory -Path $RunDir -Force | Out-Null }
    Set-Content -Path $StopSignalFile -Value "stop" -ErrorAction SilentlyContinue
}

function Test-OwnedCommandLine {
    param(
        [string]$CommandLine,
        [string[]]$ExpectedHints
    )
    if (-not $CommandLine -or ($CommandLine -notlike "*$RepoRoot*")) {
        return $false
    }
    foreach ($hint in $ExpectedHints) {
        if ($CommandLine -like "*$hint*") { return $true }
    }
    return $false
}

function Stop-OwnedProcessTreeByPid {
    param(
        [int]$TargetPid,
        [string]$Label,
        [string[]]$ExpectedHints
    )
    if ($TargetPid -le 0 -or $TargetPid -eq $PID) {
        return $false
    }

    $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $TargetPid" -ErrorAction SilentlyContinue
    if (-not $cim) {
        return $false
    }
    if (-not (Test-OwnedCommandLine -CommandLine $cim.CommandLine -ExpectedHints $ExpectedHints)) {
        return $false
    }

    & taskkill.exe /PID $TargetPid /T /F *> $null
    if ($LASTEXITCODE -eq 0 -or -not (Get-Process -Id $TargetPid -ErrorAction SilentlyContinue)) {
        Write-Host "Stopped $Label (PID $TargetPid)." -ForegroundColor Yellow
        return $true
    }
    return $false
}

foreach ($entry in @(
    @{ File = $BackendPidFile; Label = "backend"; Hints = @("daphne", "config.asgi:application") },
    @{ File = $FrontendPidFile; Label = "frontend"; Hints = @("next", "npm") }
)) {
    if (Test-Path $entry.File) {
        $rawPid = (Get-Content $entry.File -ErrorAction SilentlyContinue | Select-Object -First 1)
        Remove-Item $entry.File -Force -ErrorAction SilentlyContinue
        if ($rawPid -and ($rawPid.Trim() -match '^\d+$')) {
            if (Stop-OwnedProcessTreeByPid -TargetPid ([int]$rawPid.Trim()) -Label $entry.Label -ExpectedHints $entry.Hints) {
                $stoppedAny = $true
            }
        }
    }
}

# Fallback sweep scoped strictly to processes whose command line contains this exact repository path
$candidates = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $cmd = $_.CommandLine
    if (-not $cmd) { return $false }
    $isRepoBackend = ($cmd -like "*$BackendDir*" -and ($cmd -like "*daphne*" -or $cmd -like "*config.asgi:application*"))
    $isRepoFrontend = ($cmd -like "*$FrontendDir*" -and ($cmd -like "*next*" -or $cmd -like "*npm*"))
    return ($isRepoBackend -or $isRepoFrontend)
}

foreach ($item in $candidates) {
    if (Stop-OwnedProcessTreeByPid -TargetPid ([int]$item.ProcessId) -Label "interviewx ($($item.Name))" -ExpectedHints @("daphne", "config.asgi:application", "next", "npm")) {
        $stoppedAny = $true
    }
}

# Wait briefly for foreground supervisor to observe stop.signal and clean up gracefully
if (Test-Path $SupervisorPidFile) {
    $supRaw = (Get-Content $SupervisorPidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($supRaw -and ($supRaw.Trim() -match '^\d+$')) {
        $supPid = [int]$supRaw.Trim()
        for ($i = 0; $i -lt 15; $i++) {
            if (-not (Get-Process -Id $supPid -ErrorAction SilentlyContinue)) { break }
            Start-Sleep -Milliseconds 100
        }
        if (Stop-OwnedProcessTreeByPid -TargetPid $supPid -Label "supervisor" -ExpectedHints @("start-windows.ps1")) {
            $stoppedAny = $true
        }
    }
    Remove-Item $SupervisorPidFile -Force -ErrorAction SilentlyContinue
}

Remove-Item $StopSignalFile -Force -ErrorAction SilentlyContinue

if (-not $stoppedAny) {
    Write-Host "No running InterviewX AI processes found." -ForegroundColor DarkGray
}
