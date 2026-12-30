# InterviewX AI — Community Edition

InterviewX AI Community Edition is a full-stack, local-first AI interview preparation, multi-round company placement simulation, voice conversation, and integrity platform licensed under the MIT License.

---

## 1. Introduction

InterviewX AI combines a **Django 5.2 + Channels (Daphne ASGI)** modular monolith, **PostgreSQL 18**, **Next.js 15 App Router**, browser-local **MediaPipe Vision**, and local **Ollama (`qwen3:4b`)** inference so students, job seekers, and educators can practice realistic technical, HR, and behavioral interviews without mandatory cloud subscriptions.

## 2. Purpose

Most interview prep tools either expose static question lists or stream sensitive candidate resumes and audio to proprietary third-party APIs. InterviewX AI Community Edition puts resume intelligence, adaptive interview orchestration, rubric-based evaluation, placement round simulation, and Super Admin governance on infrastructure you own and inspect.

## 3. Screenshots & Demo

> **Screenshot Placeholder**: No binary screenshots are committed in this initial Community Edition repository. Contributors adding genuine UI captures should save unredacted screenshots (free of personal emails, resumes, or secrets) under `docs/screenshots/` and link them here:
> - `docs/screenshots/dashboard.png` — Candidate Dashboard & Plan Quotas
> - `docs/screenshots/interview-studio.png` — Distraction-Free Voice Interview Studio
> - `docs/screenshots/evaluation-report.png` — Rubric-Separated Performance Report
> - `docs/screenshots/admin-console.png` — Super Admin Console & Analytics

## 4. Main Features (All 8 Implemented Phases)

| Phase | Module | Key Capabilities | Requirements / Optional Dependencies |
| --- | --- | --- | --- |
| **1** | **Auth & Profile** (`apps.users`) | UUID user accounts, JWT in-memory access tokens, rotated/blacklisted `HttpOnly` refresh cookies, profile image & bio management | PostgreSQL |
| **2** | **Resume Intelligence** (`apps.resumes`) | Private `.pdf`/`.docx` upload validation, PyMuPDF & python-docx extraction, scanned OCR detection, deterministic profile parsing, schema-validated AI review | PostgreSQL; Local AI (`Ollama`) optional (degrades cleanly) |
| **3** | **Dynamic AI Interview Engine** (`apps.interviews`) | `hr`, `technical`, `behavioral`, `mixed` sessions; personas (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`); adaptive follow-ups & recovery retry | PostgreSQL + Ollama (`qwen3:4b`) |
| **4** | **Voice & Speech Studio** (`apps.voice`) | Real-time Daphne ASGI WebSockets (`/ws/interviews/{id}/`), Whisper (`base.en`) / Vosk / Web Speech STT, neural Edge TTS with word sync + Windows SAPI fallback, VAD auto-submit | ASGI (`daphne`), Microphone, Speaker; Internet for `edge_tts` (or `local_sapi` offline on Windows) |
| **5** | **AI Evaluation & Reports** (`apps.evaluations`) | Async post-interview evaluation, role-specific deterministic scoring rubrics, transcript-evidence extraction, executive feedback, prioritized study plans, rubric-separated charts | PostgreSQL + Ollama |
| **6** | **Company Placement Simulator** (`apps.placements`) | Configurable multi-round drives (aptitude, technical, coding submission UI, linked Phase 3–5 interviews), eligibility rules, accelerated/multi-day schedules, final report | PostgreSQL (+ Ollama for interview/subjective rounds) |
| **7** | **Intelligent Proctoring** (`apps.proctoring`) | Informed opt-in consent, browser tab/fullscreen telemetry, local MediaPipe `FaceLandmarker` monitoring, non-biometric audio level activity, human review & appeals (`/admin/proctoring`) | Camera & Microphone (when policy requires); raw video never uploaded |
| **8** | **Admin, SaaS & Production Prep** (`apps.saas`) | RBAC (`candidate`, `moderator`, `admin`, `super_admin`, `institution_admin`), user suspension & token revocation, monthly plan quotas (`free`, `pro`, `premium`), HMAC webhook billing adapter, `AIUsageLog`, Recharts analytics, correlation-ID PII-scrubbed logs, `pg_dump`/`pg_restore` verification | PostgreSQL (`pg_dump`/`pg_restore`); Payment/SMTP/Sentry disabled by default |

## 5. Architecture Overview

InterviewX AI runs as a modular monolith:
- **Frontend** (`frontend/`): Next.js 15 App Router, TypeScript, Tailwind CSS, shadcn/ui, Axios with automatic refresh-cookie interceptor, Recharts analytics, and MediaPipe Vision (`frontend/public/mediapipe/`).
- **Backend** (`backend/`): Django 5.2 + Django REST Framework + Channels + Daphne ASGI (`config.asgi:application`) serving REST (`/api/v1/*`) and WebSockets (`/ws/interviews/*`, `/ws/proctoring/*`).
- **Database**: PostgreSQL 18 (`interviewx_db`).
- **AI & Speech**: Local Ollama (`127.0.0.1:11434`), local Whisper/Vosk STT, and Edge TTS / Windows SAPI TTS.

See [Architecture Overview](docs/architecture.md) and [SaaS Architecture](docs/saas-architecture.md).

## 6. Technology Stack

- **Frontend**: Next.js `15.5.x`, React `19.x`, TypeScript `5.x`, Tailwind CSS, React Hook Form, Zod, TanStack Query, Axios, Recharts, Lucide React, Sonner, `@mediapipe/tasks-vision`
- **Backend**: Python `3.12+` (verified on `3.15.2`; `3.13` in Docker), Django `5.2 LTS`, DRF, Channels + Daphne, Simple JWT, `drf-spectacular`, PyMuPDF, `python-docx`, `httpx`, `edge-tts`, `vosk`, `pywhispercpp`
- **Database**: PostgreSQL `18` (`psycopg 3`)
- **AI**: Ollama (`qwen3:4b`)
- **Testing**: `pytest`, `pytest-django`, `pytest-cov`, Vitest, React Testing Library, Playwright

## 7. System Requirements

- **OS**: Windows 10/11 (natively verified), macOS, or Linux
- **RAM**: 8 GB minimum; 16 GB+ recommended for smooth concurrent Ollama + Whisper + Chromium execution
- **Disk**: >= 10 GB free (dependencies + ~2.5 GB Ollama `qwen3:4b` weights)
- **Software**: Python `3.12+`, Node.js `20+`, PostgreSQL `18` (or Docker), Ollama (`https://ollama.com/`)

## 8. Windows Quick Start

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
# Edit backend/.env -> set POSTGRES_PASSWORD to match your local PostgreSQL user, then migrate if prompted
powershell -ExecutionPolicy Bypass -File .\scripts\start-windows.ps1
```
Full guide: [Windows Setup](docs/windows-setup.md).

## 9. macOS Quick Start

```bash
chmod +x scripts/*.sh
./scripts/setup-macos.sh
./scripts/start-macos.sh
```
Full guide: [macOS Setup](docs/macos-setup.md).

## 10. Linux Quick Start

```bash
chmod +x scripts/*.sh
./scripts/setup-linux.sh
./scripts/start-linux.sh
```
Full guide: [Linux Setup](docs/linux-setup.md).

## 11. Docker Quick Start

Ensure Ollama is running on your host (`ollama serve` and `ollama pull qwen3:4b`):
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Update DJANGO_SECRET_KEY and POSTGRES_PASSWORD in backend/.env
docker compose --env-file backend/.env up --build -d
```
Full guide: [Docker Setup](docs/docker-setup.md). Production Compose + Nginx TLS template lives under `deploy/`.

## 12. Manual Installation

Step-by-step manual instructions for both installation methods are documented in [Installation Guide](docs/installation.md).

## 13. AI Model Setup

Install Ollama from [https://ollama.com/](https://ollama.com/) and pull the default Apache-2.0 model:
```bash
ollama pull qwen3:4b
ollama list
```
See [AI Setup Guide](docs/ai-setup.md) for RAM/CPU guidance, latency benchmarks, model switching, and offline `AI_PROVIDER=disabled` testing.

## 14. Database Setup

Supports either a local PostgreSQL 18 instance or Docker Compose PostgreSQL (`pg_local_data` volume):
```sql
CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';
ALTER USER interviewx_user CREATEDB;
CREATE DATABASE interviewx_db OWNER interviewx_user;
```
Backup & isolated restore verification script:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup_postgres.ps1 -VerifyIsolatedRestore
```
See [Database Schema](docs/database.md) and [Backup & Recovery](docs/backup-recovery.md).

## 15. Environment Configuration

- Backend template: [backend/.env.example](backend/.env.example) → copy to `backend/.env`
- Frontend template: [frontend/.env.example](frontend/.env.example) → copy to `frontend/.env.local`
- Keep `DJANGO_ENV=development` locally and set `DJANGO_ENV=production`, `DJANGO_DEBUG=False`, HTTPS cookies, and explicit hosts before public deployment. Never commit real `.env` files.

## 16. Starting the Application

- Windows: `.\scripts\start-windows.ps1` / `.\scripts\stop-windows.ps1`
- macOS / Linux: `./scripts/start-macos.sh` / `./scripts/start-linux.sh`
- Manual backend (ASGI required for WebSockets): `cd backend && daphne -b 127.0.0.1 -p 8000 config.asgi:application`
- Manual frontend: `cd frontend && npm run dev -- -H 127.0.0.1 -p 3000`

Optional Super Admin promotion after registering your user normally via UI/API:
```bash
cd backend
python manage.py promote_super_admin --email you@example.com --confirm
```

## 17. Local URLs

- **Frontend App**: `http://localhost:3000`
- **Backend API Base**: `http://localhost:8000/api/v1`
- **Health Probes**: `http://localhost:8000/api/v1/health/live/`, `/api/v1/health/ready/`
- **Interactive API Docs (when `ENABLE_API_DOCS=True`)**: `http://localhost:8000/api/v1/docs/`

## 18. API Documentation

- Live Swagger UI: `http://localhost:8000/api/v1/docs/` (`http://localhost:8000/api/v1/schema/`)
- Written reference across Phases 1–8: [API Reference](docs/api.md)

## 19. Testing

```powershell
# Backend (requires PostgreSQL test DB permissions)
cd backend
.\.venv\Scripts\pytest.exe -q --cov=apps

# Frontend typecheck, unit tests, lint, production build
cd frontend
npx tsc --noEmit
npx vitest run
npm run lint
npm run build

# Playwright End-to-End (requires running backend :8000 and frontend :3000)
cd frontend
npm run test:e2e
```

## 20. Troubleshooting

See [Troubleshooting Guide](docs/troubleshooting.md) and [Browser & Hardware Limitations](docs/browser-limitations.md).

## 21. Privacy and Security

- Candidate resumes (`backend/private_storage/resumes/`), backups (`backend/private_storage/backups/`), and error logs stay out of public paths and scrub secrets/emails.
- MediaPipe face monitoring runs strictly inside your browser without storing raw video frames.
- **Internet Notice**: Default `edge_tts` sends question text online to Microsoft Edge speech servers; switch `VOICE_TTS_PROVIDER=local_sapi` (Windows) or `disabled` for strictly offline mode.
- Read [Privacy Policy & Local Behavior](docs/privacy.md), [Security Overview](docs/security.md), and [SECURITY.md](SECURITY.md).

## 22. Known Limitations

- **CPU AI Latency**: Running `qwen3:4b` + Whisper on CPU-only hosts slows concurrent multi-user sessions (~1.35s for compact JSON; longer for multi-turn evaluation). GPU acceleration is recommended for concurrent traffic.
- **Coding Assessment Sandbox**: Coding submissions save source code and inspect syntax safely, marking execution `"execution_unavailable"` unless an external isolated sandbox runner is wired.
- **Payments, SMTP & Sentry**: Disabled by default (`PAYMENT_PROVIDER=disabled`, `EMAIL_PROVIDER_ENABLED=False`, empty `SENTRY_DSN`); paid upgrades cleanly refuse processing until configured.
- **Upstream npm Advisories**: `next@15.x` (`postcss`) and `zod@3.x` report upstream `npm audit` advisories requiring breaking major version upgrades (`next@16`, `zod@4`).
- **Docker Verification**: Docker Compose templates were verified statically and follow standard specs, but Docker was not installed on the original Windows build host.

## 23. Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## 24. License

Licensed under the **MIT License** — see [LICENSE](LICENSE).

## 25. Third-Party Notices & Attributions

All third-party libraries, bundled browser MediaPipe Apache-2.0 assets, runtime Ollama `qwen3:4b` Apache-2.0 model terms, and **PyMuPDF AGPL-3.0 / Artifex dual-licensing** disclosures are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
