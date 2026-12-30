# Windows Installation & Run Guide

Verified natively on Windows 11 with Python `3.15.2`, Node.js `v26.14.0`, PostgreSQL `18`, and Ollama `0.40.26`.

## 1. Prerequisites

1. **Python 3.12+** (https://www.python.org/downloads/ — check "Add Python to PATH"; avoid Microsoft Store stub).
2. **Node.js 20+** (https://nodejs.org/).
3. **PostgreSQL 18** (local install on `127.0.0.1:5432`).
4. **Ollama** (https://ollama.com/) with `ollama pull qwen3:4b`.

## 2. Automated Check & Setup

```powershell
# Inspect prerequisites and free disk space
powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1

# Create .venv, install Python & npm dependencies, initialize missing .env files,
# run migrations + baseline seeds, and verify configuration
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```

> Existing `backend/.env` and `frontend/.env.local` files are **never overwritten**. If `backend/.env` was newly generated, set `POSTGRES_PASSWORD` to match your PostgreSQL `interviewx_user` password, then run `.\backend\.venv\Scripts\python.exe .\backend\manage.py migrate`.

## 3. Starting & Stopping Services

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-windows.ps1
# Frontend -> http://localhost:3000
# Backend  -> http://localhost:8000 (Daphne ASGI + WebSockets)

powershell -ExecutionPolicy Bypass -File .\scripts\stop-windows.ps1
```

## 4. Database Backups on Windows

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup_postgres.ps1 -VerifyIsolatedRestore
```
