# InterviewX AI — Community Edition

Repository: [https://github.com/kunalkumar-9955/InterviewX-AI](https://github.com/kunalkumar-9955/InterviewX-AI)

InterviewX AI Community Edition is a full-stack, local-first AI interview preparation, multi-round company placement simulation, voice conversation, and assessment integrity platform licensed under the **MIT License**.

---

## 1. Introduction & Purpose

Most interview prep tools either show static question lists or send sensitive candidate resumes and microphone audio to external third-party APIs. InterviewX AI Community Edition gives students, job seekers, educators, and open-source teams a complete, self-hosted platform powered by **Django 5.2 + Channels (Daphne ASGI)**, **PostgreSQL 18**, **Next.js 15 App Router**, browser-local **MediaPipe Vision**, and local **Ollama (`qwen3:4b`)** inference.

You can install and run the project **without any external AI coding tool** (Method A), or optionally use a terminal-capable AI coding assistant with [AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md) (Method B).

---

## 2. Main Features (Phases 1–8)

| Phase | Module | Capabilities | Runtime Notes |
| --- | --- | --- | --- |
| **1** | **Auth & Profile** (`apps.users`) | UUID user accounts, in-memory JWT access tokens, rotated/blacklisted `HttpOnly` refresh cookies, profile management | PostgreSQL |
| **2** | **Resume Intelligence** (`apps.resumes`) | `.pdf`/`.docx` signature & size validation, PyMuPDF & `python-docx` text extraction, scanned OCR detection, deterministic profile parsing, schema-validated AI review | PostgreSQL; Ollama optional (degrades cleanly) |
| **3** | **Dynamic AI Interview Engine** (`apps.interviews`) | `hr`, `technical`, `behavioral`, and `mixed` sessions; personas (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`); adaptive follow-ups & recovery retry | PostgreSQL + Ollama (`qwen3:4b`) |
| **4** | **Voice & Speech Studio** (`apps.voice`) | Daphne ASGI WebSockets (`/ws/interviews/{id}/`), distraction-free studio UI, Whisper (`base.en`) / Vosk / Web Speech STT, Edge TTS with progressive word sync & Windows SAPI fallback, VAD auto-submit | ASGI (`daphne`), Mic, Speaker; Internet for `edge_tts` (or `local_sapi` offline on Windows) |
| **5** | **AI Evaluation & Reports** (`apps.evaluations`) | Async post-interview evaluation, role-specific deterministic scoring rubrics, transcript-evidence extraction, executive feedback, prioritized improvement plans, Recharts visualizations | PostgreSQL + Ollama |
| **6** | **Company Placement Simulator** (`apps.placements`) | Configurable multi-round drives (aptitude, technical, coding submission UI, linked Phase 3–5 interviews), eligibility rules, accelerated/multi-day schedules, final report | PostgreSQL (+ Ollama for interview/subjective rounds) |
| **7** | **Intelligent Proctoring** (`apps.proctoring`) | Informed opt-in consent, browser focus/fullscreen telemetry, local MediaPipe `FaceLandmarker` monitoring, non-biometric audio-level checks, candidate appeals & admin review (`/admin/proctoring`) | Camera & Mic (when policy requires); raw video never uploaded |
| **8** | **Admin, SaaS & Production Prep** (`apps.saas`) | RBAC (`candidate`, `moderator`, `admin`, `super_admin`, `institution_admin`), suspension & token revocation, monthly plan quotas (`free`, `pro`, `premium`), HMAC webhook adapter, `AIUsageLog`, analytics, PII-scrubbed logs, verified backups | PostgreSQL (`pg_dump`/`pg_restore`); Payment/SMTP/Sentry disabled by default |

---

## 3. Screenshots

> **Honest Placeholder:** No screenshots are bundled in this release repository so zero sample personal data or mock screens are fabricated. After starting the app locally on `http://localhost:3000`, contributors capturing clean screenshots (with synthetic test data only) can save them under `docs/screenshots/` and link them here:
> - `docs/screenshots/dashboard.png` — Candidate Dashboard & Plan Quotas
> - `docs/screenshots/interview-studio.png` — Distraction-Free Voice Interview Studio
> - `docs/screenshots/evaluation-report.png` — Rubric-Separated Evaluation Report
> - `docs/screenshots/admin-console.png` — Super Admin Console & Analytics

---

## 4. Architecture & Technology Stack

InterviewX AI runs as a clean modular monolith:
- **Frontend (`frontend/`)**: Next.js `15.5.x` App Router, React `19`, TypeScript `5`, Tailwind CSS, shadcn/ui (`Radix UI`), React Hook Form, Zod, TanStack Query, Axios (with automatic refresh-cookie interceptor), Recharts, Sonner, Lucide React, and browser-local `@mediapipe/tasks-vision` (`frontend/public/mediapipe/`).
- **Backend (`backend/`)**: Python `3.12+` (verified on `3.15.2`; Docker targets `3.13`), Django `5.2 LTS`, Django REST Framework, Channels + Daphne ASGI (`config.asgi:application`), Simple JWT, `drf-spectacular`, PyMuPDF, `python-docx`, `httpx`, `edge-tts`, `vosk`, and `pywhispercpp`.
- **Database**: PostgreSQL `18` (`psycopg 3`), database `interviewx_db`.
- **Local AI**: Ollama (`http://127.0.0.1:11434`) running `qwen3:4b` with `OLLAMA_THINK=False`.

See [Architecture Overview](docs/architecture.md), [API Reference](docs/api.md), and [Database Schema](docs/database.md).

---

## 5. System Requirements

| Platform | Verification Status | Minimum Hardware & Software |
| --- | --- | --- |
| **Windows 10 / 11** | **Verified natively end-to-end** (Python `3.15.2`, Node `v26.14.0`, PostgreSQL `18.7`, Ollama `0.40.26`) | 8 GB RAM (16 GB+ recommended for concurrent Ollama + Whisper + Chromium), >= 10 GB free disk space, Python `3.12+` (real installer, not Windows Store stub), Node.js `20+`, PostgreSQL `18`, Ollama |
| **macOS (Apple Silicon / Intel)** | **Syntax-checked only** (`bash -n`; not runtime-tested on native macOS) | 8 GB+ RAM, >= 10 GB free disk space, Homebrew `python@3.13`, `node`, `postgresql@18`, Ollama |
| **Linux (Ubuntu/Debian/Fedora)** | **Syntax-checked only** (`bash -n`; not runtime-tested on native Linux) | 8 GB+ RAM, >= 10 GB free disk space, Python `3.12+` (`venv`/`pip`), Node.js `20+`, PostgreSQL `18` (`16+` compatible), `build-essential`, Ollama |

---

## 6. Installation

Choose **Method A (Normal Installation)** or **Method B (Optional AI-Assisted Installation)**. Detailed walkthroughs for both methods are in [Installation Guide](docs/installation.md).

First, clone the repository:
```bash
git clone https://github.com/kunalkumar-9955/InterviewX-AI.git
cd InterviewX-AI
```

### Method A: Normal Installation (Standard Scripts — No AI Coding Agent Needed)

#### Windows
```powershell
# 1. Check prerequisites and free disk space
powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1

# 2. First-time setup (creates .venv, installs pip & npm deps, creates missing .env files,
#    runs migrations & seeds when PostgreSQL is reachable, checks Ollama qwen3:4b)
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```
Full guide: [Windows Setup](docs/windows-setup.md).

#### macOS *(Bash syntax checked; verify runtime on macOS)*
```bash
chmod +x scripts/*.sh
./scripts/setup-macos.sh
```
Full guide: [macOS Setup](docs/macos-setup.md).

#### Linux *(Bash syntax checked; verify runtime on Linux)*
```bash
chmod +x scripts/*.sh
./scripts/setup-linux.sh
```
Full guide: [Linux Setup](docs/linux-setup.md).

#### Docker Compose *(Static templates verified; Docker CLI not installed on build host)*
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Edit backend/.env: set strong DJANGO_SECRET_KEY and POSTGRES_PASSWORD
# Run Ollama on host with qwen3:4b pulled, then start containers:
docker compose --env-file backend/.env up --build -d
```
Full guide: [Docker Setup](docs/docker-setup.md).

### Method B: Optional AI-Assisted Installation

If you use ChatGPT, Claude Code, Antigravity, Cursor, or another terminal-capable coding AI agent on the cloned repository folder, copy and paste the prompt in **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)**.

- The AI agent can inspect tools, generate `backend/.env` / `frontend/.env.local` from templates, run setup scripts, apply migrations, pull `qwen3:4b`, start services, and run verification checks.
- You still remain in control for GUI software installs, administrator (`sudo`/service) approvals, and entering private passwords locally (never paste secrets into AI chat).
- See [Installation Guide — Method B](docs/installation.md#method-b-optional-ai-assisted-installation) and [AI Setup Guide](docs/ai-setup.md).

---

## 7. Startup & Shutdown

All platform launchers run **both Backend (`127.0.0.1:8000`) and Frontend (`127.0.0.1:3000`) inside a single terminal window** with `[BACKEND]` and `[FRONTEND]` log prefixes, duplicate-start prevention, and safe repo-scoped process cleanup.

| Platform | Start (Single Window) | Stop Safely | Notes |
| --- | --- | --- | --- |
| **Windows** | `start.bat` (or `powershell -ExecutionPolicy Bypass -File .\scripts\start-windows.ps1`) | `Ctrl+C` in window or `stop.bat` | Opens only 1 PowerShell host; tested & verified on Windows 11 |
| **macOS** | `./scripts/start-macos.sh` | `Ctrl+C` in terminal or `./scripts/stop-macos.sh` | Syntax-checked (`bash -n`); untested on native macOS |
| **Linux** | `./scripts/start-linux.sh` | `Ctrl+C` in terminal or `./scripts/stop-linux.sh` | Syntax-checked (`bash -n`); untested on native Linux |

### Application URLs
- **Frontend App**: `http://localhost:3000`
- **Backend API Base**: `http://localhost:8000/api/v1`
- **Health Probes**: `http://localhost:8000/api/v1/health/live/` and `http://localhost:8000/api/v1/health/ready/`
- **Interactive API Docs** (`ENABLE_API_DOCS=True`): `http://localhost:8000/api/v1/docs/`

Optional Super Admin promotion after registering an account normally in the UI or API:
```bash
cd backend
python manage.py promote_super_admin --email your-email@example.com --confirm
```

---

## 8. AI Model Setup (Ollama)

InterviewX AI defaults to local inference via [Ollama](https://ollama.com/) (`qwen3:4b`, **Apache-2.0**, ~2.5 GB):
```bash
ollama pull qwen3:4b
ollama list
```
Default `backend/.env` configuration:
```env
AI_ENABLED=True
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b
OLLAMA_THINK=False
AI_TIMEOUT_SECONDS=90
```
Full guidance (hardware sizing, measured latency, `AI_PROVIDER=disabled` testing): [AI Setup Guide](docs/ai-setup.md).

---

## 9. Database Configuration

Create a dedicated PostgreSQL role and database (no default password is hardcoded):
```sql
CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';
ALTER USER interviewx_user CREATEDB;
CREATE DATABASE interviewx_db OWNER interviewx_user;
```
Update `POSTGRES_PASSWORD` inside `backend/.env` (never commit `.env`), then apply migrations and seeds:
```bash
cd backend
python manage.py migrate
python manage.py seed_saas_defaults
python manage.py seed_proctoring_policies
```
Isolated backup verification (Windows):
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup_postgres.ps1 -VerifyIsolatedRestore
```
See [Database Schema](docs/database.md) and [Backup & Recovery](docs/backup-recovery.md).

---

## 10. Testing & Verification Commands

```powershell
# Backend (67 tests, requires PostgreSQL test DB permissions for interviewx_user)
cd backend
.\.venv\Scripts\pytest.exe -q --cov=apps

# Frontend checks (37 unit tests + typecheck + lint + build)
cd frontend
npx tsc --noEmit
npx vitest run
npm run lint
npm run build

# Playwright End-to-End (7 specs; run against live backend :8000 and frontend :3000)
cd frontend
npm run test:e2e
```

---

## 11. Troubleshooting

Common setup errors (Windows Microsoft Store Python stub, PostgreSQL SCRAM auth, Ollama unavailability, Edge TTS offline fallback, ASGI vs WSGI WebSockets, upstream `npm audit` notes) are documented in [Troubleshooting Guide](docs/troubleshooting.md) and [Browser & Hardware Limitations](docs/browser-limitations.md).

---

## 12. Security & Privacy

- Resumes (`backend/private_storage/resumes/`), backups (`backend/private_storage/backups/`), and local `.env` files are gitignored and never served publicly.
- Browser camera proctoring (`MediaPipe FaceLandmarker`) executes locally in WebAssembly/WebGL without uploading raw video frames.
- **External Network Notice**: Default `VOICE_TTS_PROVIDER=edge_tts` sends question text online to Microsoft Edge speech servers; switch `VOICE_TTS_PROVIDER=local_sapi` (Windows) or `disabled` for offline TTS.
- Read [Privacy & Local Behavior](docs/privacy.md), [Security Overview](docs/security.md), and [SECURITY.md](SECURITY.md).

---

## 13. License & Third-Party Notices

- **Project License**: **MIT License** — see [LICENSE](LICENSE).
- **Third-Party Disclosures**: See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), including **PyMuPDF AGPL-3.0 / Artifex Commercial dual-licensing**, bundled MediaPipe Apache-2.0 browser files (`frontend/public/mediapipe/`), and runtime-pulled Ollama `qwen3:4b` (Apache-2.0) weights.

---

## 14. Contributing

Contributions are welcome via Pull Requests against `main`. Please read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/contributing.md](docs/contributing.md), and [CHANGELOG.md](CHANGELOG.md).

---

## 15. Frequently Asked Questions (FAQ)

- **Do I need an AI coding assistant to install InterviewX AI?**

  No. Method A (`setup-windows.ps1` + `start.bat` / `stop.bat` or OS shell scripts) works standalone without any coding AI agent.
- **Do I need an OpenAI or cloud API key?**

  No. Default resume analysis, dynamic interviewing, and evaluation use your local Ollama `qwen3:4b` model on `127.0.0.1:11434`.
- **Why does `start.bat` keep one PowerShell window open?**

  It supervises both Daphne (`backend`) and Next.js (`frontend`) together so you can read unified `[BACKEND]` and `[FRONTEND]` logs in one place and stop both cleanly with `Ctrl+C` or `stop.bat`.
- **Why must the backend run under `daphne` instead of `python manage.py runserver` or `gunicorn`?**

  Phase 4 live voice and Phase 7 proctoring telemetry use Django Channels WebSockets (`/ws/*`), which require an ASGI server (`daphne`).
- **Are macOS, Linux, and Docker ready out of the box?**

  All macOS/Linux `.sh` scripts pass `bash -n` syntax validation and Docker Compose files pass static YAML validation, but only Windows 11 was runtime-tested end-to-end on this build host. Always test on your target OS.
- **How do I access the Super Admin console (`/admin`)?**

  Register a normal user account first, then explicitly promote that email locally with `python manage.py promote_super_admin --email you@example.com --confirm`.
