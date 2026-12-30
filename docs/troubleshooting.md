# Troubleshooting Guide

## 1. Windows: `Python was not found; run without arguments to install from the Microsoft Store`
Windows includes a `WindowsApps\python.exe` store stub earlier in `PATH`. Either disable it in **Windows Settings → App execution aliases**, or run `.\scripts\setup-windows.ps1` which locates real Python installations under `%LOCALAPPDATA%\Programs\Python\Python3*` automatically.

## 2. PostgreSQL Authentication / Connection Errors
- Confirm PostgreSQL is running on `127.0.0.1:5432`.
- Verify `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD` in `backend/.env` match your created role (`CREATE USER interviewx_user ...`).
- Never paste production database passwords into shell history or tracked files.

## 3. Ollama AI Features Show `unavailable`
- Verify Ollama is running: `curl http://127.0.0.1:11434/api/tags`.
- Pull the configured model: `ollama pull qwen3:4b`.
- If running inside Docker, confirm `OLLAMA_BASE_URL=http://host.docker.internal:11434` is reachable from the container.

## 4. Voice Interview Audio / Edge TTS Issues
- If you are offline or behind a strict proxy, `edge-tts` cannot reach Microsoft Edge TTS servers. On Windows, the backend automatically falls back to `local_sapi`, or you can set `VOICE_TTS_PROVIDER=local_sapi` / `disabled` in `backend/.env`.
- Browser microphone capture and camera proctoring require HTTPS or `http://localhost` / `http://127.0.0.1` secure context.

## 5. WebSocket Connection Errors (`4401` / Timeout)
- Ensure you start the backend via ASGI (`daphne -b 127.0.0.1 -p 8000 config.asgi:application`), **not** plain WSGI `gunicorn`.
- Behind Nginx, verify `/ws/` preserves `Upgrade` / `Connection` headers and sets `proxy_read_timeout 3600s` (already included in `deploy/nginx.conf`).

## 6. Dependency Audit Advisories (`npm audit`)
- `next@15.x` and `zod@3.x` carry upstream `npm audit` advisories fixed only via breaking upgrades (`next@16` / `zod@4`). Do not run `npm audit fix --force` blindly without full regression testing.
