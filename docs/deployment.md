# InterviewX AI — Production Deployment Guide

## Architecture Topology

InterviewX AI runs as a modular monolith:
1. **PostgreSQL 18**: Primary relational persistence (`interviewx_db`, user `interviewx_user`).
2. **Django 5.2 + Channels + Daphne ASGI (`deploy/backend.Dockerfile`)**: Serves HTTP REST `/api/v1/*` and WebSocket `/ws/voice/*` & `/ws/proctoring/*` connections on port `8000`.
3. **Next.js App Router (`deploy/frontend.Dockerfile`)**: SSR + React client served on port `3000`.
4. **Nginx Reverse Proxy (`deploy/nginx.conf`)**: TLS termination (HTTPS + WSS), security headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), static asset serving, and upstream routing.
5. **Local AI / Speech**: Ollama (`qwen3:4b`) at `OLLAMA_BASE_URL`, faster-whisper / Vosk STT, and Edge / Windows SAPI TTS.

## Required Production Environment Variables

Configure `backend/.env` before starting production containers (`DJANGO_ENV=production` triggers strict runtime validation):
- `DJANGO_ENV=production`
- `DJANGO_DEBUG=False`
- `DJANGO_SECRET_KEY=<>=32-char cryptographic secret>`
- `DJANGO_ALLOWED_HOSTS=interviewx.example.com` (wildcards `*` are rejected at startup)
- `ENABLE_API_DOCS=False`
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`
- `AUTH_COOKIE_SECURE=True`, `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`
- `CORS_ALLOWED_ORIGINS=https://interviewx.example.com`
- `CSRF_TRUSTED_ORIGINS=https://interviewx.example.com`
- `PAYMENT_PROVIDER=disabled` (or configured `stripe`/`razorpay` + `PAYMENT_WEBHOOK_SECRET`)
- `EMAIL_PROVIDER_ENABLED=False` (or configured SMTP credentials)
- `SENTRY_DSN=` (optional external error telemetry; local PII-scrubbed DB error logging works regardless)

## Container Deployment Steps

First register a real operator account normally, then promote it safely with explicit confirmation:
```bash
docker compose -f deploy/docker-compose.prod.yml exec backend python manage.py promote_super_admin --email ops@example.com --confirm
```

```bash
docker compose -f deploy/docker-compose.prod.yml build
docker compose -f deploy/docker-compose.prod.yml up -d
docker compose -f deploy/docker-compose.prod.yml exec backend python manage.py check --deploy
```

- Both backend (`appuser`) and frontend (`nextjs`) containers execute as non-root UID `1001`, guarded by `.dockerignore` against `.env` or runtime storage leakage, with `mem_limit`/`cpus` resource limits and service `healthcheck` gates.

## Health Probes

- **Liveness**: `GET /api/v1/health/live/` (HTTP `200` when ASGI process responds)
- **Readiness**: `GET /api/v1/health/ready/` (HTTP `200` when PostgreSQL accepts `SELECT 1`; `503` otherwise)
- **System Health Admin Diagnostics**: `GET /api/v1/saas/admin/health/` (database latency, Ollama availability, speech provider status, payment & email configuration state, disk/memory metrics)
