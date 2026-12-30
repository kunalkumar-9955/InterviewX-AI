@echo off
setlocal

set "REPO_ROOT=%~dp0"
set "START_SCRIPT=%REPO_ROOT%scripts\start-windows.ps1"

if not exist "%START_SCRIPT%" (
    echo [ERROR] Startup script not found: "%START_SCRIPT%"
    exit /b 1
)

set "PS_EXE=powershell.exe"
where powershell.exe >nul 2>&1
if errorlevel 1 (
    if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" (
        set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
    ) else (
        echo [ERROR] Windows PowerShell was not found on this system.
        exit /b 1
    )
)

"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%START_SCRIPT%" %*
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Failed to start InterviewX AI ^(exit code %EXIT_CODE%^).
    echo         If first-time setup has not been completed, run:
    echo         powershell -ExecutionPolicy Bypass -File ".\scripts\setup-windows.ps1"
    exit /b %EXIT_CODE%
)

exit /b 0
