# Windows Installation & Run Guide

Verified natively on Windows 11 with Python `3.15.2`, Node.js `v26.14.0`, PostgreSQL `18.7`, and Ollama `0.40.26`.

## 1. Prerequisites

1. **Python 3.12+** ([https://www.python.org/downloads/](https://www.python.org/downloads/) — check "Add Python to PATH"; avoid the empty Microsoft Store stub).
2. **Node.js 20+** ([https://nodejs.org/](https://nodejs.org/)).
3. **PostgreSQL 18** (local install on `127.0.0.1:5432`).
4. **Ollama** ([https://ollama.com/](https://ollama.com/)) with `ollama pull qwen3:4b`.

Create the PostgreSQL user and database before running setup (or after `setup-windows.ps1` generates `backend/.env`):
```sql
CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';
ALTER USER interviewx_user CREATEDB;
CREATE DATABASE interviewx_db OWNER interviewx_user;
```

## 2. Automated Check & First-Time Setup

```powershell
# Inspect prerequisites and free disk space
powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1

# Create .venv, install Python & npm dependencies, initialize missing .env files,
# run migrations + baseline seeds, and verify configuration
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```

> Existing `backend/.env` and `frontend/.env.local` files are **never overwritten**. If `backend\.env` was newly created, set `POSTGRES_PASSWORD` locally to match `interviewx_user`, then run:
> `cd backend; .\.venv\Scripts\python.exe manage.py migrate; .\.venv\Scripts\python.exe manage.py seed_saas_defaults; .\.venv\Scripts\python.exe manage.py seed_proctoring_policies`

## 3. Starting & Stopping Services (Single PowerShell Window)

```bat
start.bat
```
- Starts **both** Daphne (`http://localhost:8000`) and Next.js (`http://localhost:3000`) in **one** PowerShell supervisor window with `[BACKEND]` and `[FRONTEND]` log prefixes.
- Prevents accidental duplicate launches if ports `8000` / `3000` or repo processes are already running.
- Press `Ctrl+C` in the running window or run `stop.bat` from another terminal to terminate both services and their child process trees safely:
```bat
stop.bat
```
*(You can also invoke `powershell -ExecutionPolicy Bypass -File .\scripts\start-windows.ps1` and `.\scripts\stop-windows.ps1` directly.)*

## 4. Database Backups on Windows

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup_postgres.ps1 -VerifyIsolatedRestore
```
