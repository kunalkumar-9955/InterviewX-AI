[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$RunDir = Join-Path $RepoRoot ".run"
New-Item -ItemType Directory -Path $RunDir -Force | Out-Null

$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$DaphneExe = Join-Path $BackendDir ".venv\Scripts\daphne.exe"
$BackendEnv = Join-Path $BackendDir ".env"
$FrontendModules = Join-Path $FrontendDir "node_modules"

if (-not (Test-Path $DaphneExe)) {
    throw "Backend virtual environment not initialized. Run .\scripts\setup-windows.ps1 first."
}
if (-not (Test-Path $BackendEnv)) {
    throw "Missing backend\.env. Run .\scripts\setup-windows.ps1 first."
}
if (-not (Test-Path $FrontendModules)) {
    throw "Frontend dependencies not installed. Run .\scripts\setup-windows.ps1 first."
}

$BackendPidFile = Join-Path $RunDir "backend.pid"
$FrontendPidFile = Join-Path $RunDir "frontend.pid"
$SupervisorPidFile = Join-Path $RunDir "supervisor.pid"
$StopSignalFile = Join-Path $RunDir "stop.signal"

function Test-InterviewXProcessAlive {
    param(
        [string]$PidFilePath,
        [string]$CommandHint
    )
    if (-not (Test-Path $PidFilePath)) {
        return $null
    }
    $raw = (Get-Content $PidFilePath -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not ($raw -and $raw.Trim() -match '^\d+$')) {
        return $null
    }
    $targetPid = [int]$raw.Trim()
    if ($targetPid -eq $PID) {
        return $null
    }
    $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $targetPid" -ErrorAction SilentlyContinue
    if ($cim -and $cim.CommandLine -and ($cim.CommandLine -like "*$RepoRoot*") -and ($cim.CommandLine -like "*$CommandHint*")) {
        return $targetPid
    }
    return $null
}

$existingSupervisor = Test-InterviewXProcessAlive -PidFilePath $SupervisorPidFile -CommandHint "start-windows.ps1"
$existingBackend = Test-InterviewXProcessAlive -PidFilePath $BackendPidFile -CommandHint "config.asgi:application"
$existingFrontend = Test-InterviewXProcessAlive -PidFilePath $FrontendPidFile -CommandHint "next"

if ($existingSupervisor -or $existingBackend -or $existingFrontend) {
    $runningDesc = @()
    if ($existingSupervisor) { $runningDesc += "Supervisor PID $existingSupervisor" }
    if ($existingBackend) { $runningDesc += "Backend PID $existingBackend" }
    if ($existingFrontend) { $runningDesc += "Frontend PID $existingFrontend" }
    throw "InterviewX AI is already running ($($runningDesc -join ', ')). Stop it first with .\stop.bat."
}

$activeListeners = Get-NetTCPConnection -LocalPort 8000,3000 -State Listen -ErrorAction SilentlyContinue
if ($activeListeners) {
    $busyPorts = ($activeListeners | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object) -join ", "
    throw "Port(s) $busyPorts already in use. Stop the process using those port(s) before starting InterviewX AI."
}

# Clean up stale state files from any prior abnormal termination
Remove-Item $BackendPidFile, $FrontendPidFile, $SupervisorPidFile, $StopSignalFile -Force -ErrorAction SilentlyContinue

function New-HeadlessServiceProcess {
    param(
        [string]$FileName,
        [string]$Arguments,
        [string]$WorkingDirectory,
        [hashtable]$ExtraEnv = @{}
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FileName
    $psi.Arguments = $Arguments
    $psi.WorkingDirectory = $WorkingDirectory
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true

    foreach ($key in $ExtraEnv.Keys) {
        $psi.EnvironmentVariables[$key] = $ExtraEnv[$key]
    }

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    [void]$proc.Start()
    return $proc
}

function Write-PrefixedLog {
    param(
        [string]$Prefix,
        [string]$Line,
        [ConsoleColor]$Color
    )
    if ($null -eq $Line) { return }
    Write-Host "[$Prefix] " -ForegroundColor $Color -NoNewline
    Write-Host $Line
}

function Stop-OwnedProcessTree {
    param(
        [System.Diagnostics.Process]$Process,
        [string]$Label
    )
    if ($null -eq $Process) { return }
    try {
        if (-not $Process.HasExited) {
            & taskkill.exe /PID $Process.Id /T /F *> $null
            [void]$Process.WaitForExit(3000)
            Write-PrefixedLog -Prefix "SYSTEM" -Line "Stopped $Label (PID $($Process.Id))." -Color Yellow
        }
    } catch {
        # Process already exited cleanly
    } finally {
        $Process.Dispose()
    }
}

$NextBin = Join-Path $FrontendModules "next\dist\bin\next"
$NodeExe = Get-Command "node.exe" -ErrorAction SilentlyContinue
if ($NodeExe -and (Test-Path $NextBin)) {
    $FrontendFileName = $NodeExe.Source
    $FrontendArgs = "`"$NextBin`" dev -H 127.0.0.1 -p 3000"
} else {
    $FrontendFileName = "cmd.exe"
    $FrontendArgs = "/c npm.cmd run dev -- -H 127.0.0.1 -p 3000"
}

$backendProc = $null
$frontendProc = $null
$exitCode = 0

try {
    Set-Content -Path $SupervisorPidFile -Value $PID

    Write-PrefixedLog -Prefix "SYSTEM" -Line "Starting InterviewX AI (single-window mode)..." -Color Green
    Write-PrefixedLog -Prefix "SYSTEM" -Line "Frontend: http://localhost:3000" -Color Green
    Write-PrefixedLog -Prefix "SYSTEM" -Line "Backend:  http://localhost:8000 (API Docs: http://localhost:8000/api/v1/docs/)" -Color Green
    Write-PrefixedLog -Prefix "SYSTEM" -Line "Press Ctrl+C in this window or run .\stop.bat from another terminal to stop both services.`n" -Color DarkCyan

    $backendProc = New-HeadlessServiceProcess `
        -FileName $DaphneExe `
        -Arguments "-b 127.0.0.1 -p 8000 config.asgi:application" `
        -WorkingDirectory $BackendDir `
        -ExtraEnv @{ PYTHONUNBUFFERED = "1" }
    Set-Content -Path $BackendPidFile -Value $backendProc.Id

    $frontendProc = New-HeadlessServiceProcess `
        -FileName $FrontendFileName `
        -Arguments $FrontendArgs `
        -WorkingDirectory $FrontendDir `
        -ExtraEnv @{ NO_COLOR = "1"; FORCE_COLOR = "0" }
    Set-Content -Path $FrontendPidFile -Value $frontendProc.Id

    $beOutTask = $backendProc.StandardOutput.ReadLineAsync()
    $beErrTask = $backendProc.StandardError.ReadLineAsync()
    $feOutTask = $frontendProc.StandardOutput.ReadLineAsync()
    $feErrTask = $frontendProc.StandardError.ReadLineAsync()

    while ($true) {
        if ($beOutTask -and $beOutTask.IsCompleted) {
            $line = $beOutTask.GetAwaiter().GetResult()
            if ($null -ne $line) {
                Write-PrefixedLog -Prefix "BACKEND" -Line $line -Color Cyan
                $beOutTask = $backendProc.StandardOutput.ReadLineAsync()
            } else {
                $beOutTask = $null
            }
        }
        if ($beErrTask -and $beErrTask.IsCompleted) {
            $line = $beErrTask.GetAwaiter().GetResult()
            if ($null -ne $line) {
                Write-PrefixedLog -Prefix "BACKEND" -Line $line -Color Cyan
                $beErrTask = $backendProc.StandardError.ReadLineAsync()
            } else {
                $beErrTask = $null
            }
        }
        if ($feOutTask -and $feOutTask.IsCompleted) {
            $line = $feOutTask.GetAwaiter().GetResult()
            if ($null -ne $line) {
                Write-PrefixedLog -Prefix "FRONTEND" -Line $line -Color Magenta
                $feOutTask = $frontendProc.StandardOutput.ReadLineAsync()
            } else {
                $feOutTask = $null
            }
        }
        if ($feErrTask -and $feErrTask.IsCompleted) {
            $line = $feErrTask.GetAwaiter().GetResult()
            if ($null -ne $line) {
                Write-PrefixedLog -Prefix "FRONTEND" -Line $line -Color Magenta
                $feErrTask = $frontendProc.StandardError.ReadLineAsync()
            } else {
                $feErrTask = $null
            }
        }

        if (Test-Path $StopSignalFile) {
            Write-PrefixedLog -Prefix "SYSTEM" -Line "Stop signal received. Shutting down InterviewX AI..." -Color Yellow
            break
        }

        if ($backendProc.HasExited -or $frontendProc.HasExited) {
            # Brief drain window so final error lines are emitted before exiting
            Start-Sleep -Milliseconds 200
            foreach ($pair in @(
                @{ Task = $beOutTask; Reader = $backendProc.StandardOutput; Prefix = "BACKEND"; Color = [ConsoleColor]::Cyan },
                @{ Task = $beErrTask; Reader = $backendProc.StandardError; Prefix = "BACKEND"; Color = [ConsoleColor]::Cyan },
                @{ Task = $feOutTask; Reader = $frontendProc.StandardOutput; Prefix = "FRONTEND"; Color = [ConsoleColor]::Magenta },
                @{ Task = $feErrTask; Reader = $frontendProc.StandardError; Prefix = "FRONTEND"; Color = [ConsoleColor]::Magenta }
            )) {
                if ($pair.Task -and $pair.Task.IsCompleted) {
                    $tail = $pair.Task.GetAwaiter().GetResult()
                    if ($null -ne $tail) { Write-PrefixedLog -Prefix $pair.Prefix -Line $tail -Color $pair.Color }
                }
                while (-not $pair.Reader.EndOfStream) {
                    $rem = $pair.Reader.ReadLine()
                    if ($null -ne $rem) { Write-PrefixedLog -Prefix $pair.Prefix -Line $rem -Color $pair.Color }
                }
            }

            if (Test-Path $StopSignalFile) {
                Write-PrefixedLog -Prefix "SYSTEM" -Line "InterviewX AI stopped." -Color Yellow
                break
            }

            if ($backendProc.HasExited) {
                Write-PrefixedLog -Prefix "SYSTEM" -Line "Backend exited unexpectedly with exit code $($backendProc.ExitCode)." -Color Red
            }
            if ($frontendProc.HasExited) {
                Write-PrefixedLog -Prefix "SYSTEM" -Line "Frontend exited unexpectedly with exit code $($frontendProc.ExitCode)." -Color Red
            }
            $exitCode = 1
            break
        }

        $pendingTasks = New-Object System.Collections.Generic.List[System.Threading.Tasks.Task]
        foreach ($t in @($beOutTask, $beErrTask, $feOutTask, $feErrTask)) {
            if ($null -ne $t) { $pendingTasks.Add($t) }
        }

        if ($pendingTasks.Count -gt 0) {
            [void][System.Threading.Tasks.Task]::WaitAny($pendingTasks.ToArray(), 150)
        } else {
            Start-Sleep -Milliseconds 150
        }
    }
} finally {
    Stop-OwnedProcessTree -Process $backendProc -Label "Backend"
    Stop-OwnedProcessTree -Process $frontendProc -Label "Frontend"
    Remove-Item $BackendPidFile, $FrontendPidFile, $SupervisorPidFile, $StopSignalFile -Force -ErrorAction SilentlyContinue
}

exit $exitCode
