# InterviewX AI

InterviewX AI is an AI-powered interview preparation and company-based recruitment simulation platform.

- **Phase 1 (Complete)**: Modular monolith foundation, PostgreSQL 18 custom `User`/`UserProfile`, JWT + `HttpOnly` refresh cookie authentication, protected dashboard, and profile management.
- **Phase 2 (Complete)**: Resume Intelligence — private PDF/DOCX storage, PyMuPDF & python-docx text extraction (with scanned/OCR detection), deterministic structured fact extraction, editable candidate resume profiles, and pluggable AI resume analysis (Ollama-first with strict JSON schema validation and PII/prompt-injection safeguards).
- **Phase 3 (Complete)**: Dynamic AI Interview Engine — configurable interview sessions (`hr`, `technical`, `behavioral`, `mixed`) and interviewer personas (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`), resume-grounded dynamic question generation, natural multi-turn orchestration (`acknowledge`, `clarify`, `probe`, `challenge`, `transition`, `explain`), bounded context management, row-locked concurrency + duplicate-submission protection, pause/resume/end lifecycle, and post-interview evaluation.
- **Phase 4 (Complete)**: Real-Time Voice & Video Interview — Django Channels + Daphne ASGI WebSockets (`/ws/interviews/<session_id>/`), natural English neural TTS (`edge-tts` with exact `WordBoundary` sync + offline Windows SAPI fallback), local Whisper (`base.en`) & Vosk STT, VAD auto-submission, distraction-free Active Interview Studio, and synchronized transcript persistence.
- **Phase 5 (Complete)**: AI Evaluation, Detailed Performance Reports & Personalized Improvement Engine — dedicated `apps.evaluations` domain (`InterviewEvaluation`, `QuestionEvaluation`, `ImprovementPlan`), non-blocking post-commit evaluation execution (`pending` → `processing` → `completed`/`failed`/`needs_review`), role-specific deterministic scoring rubrics, transcript-evidence verification, personalized study plans, historical compatible-rubric trend analytics, and `/interviews/[id]/results` dashboard.
- **Phase 6 (Complete)**: Company-Based Placement Drive Simulator — `apps.placements` (`11` illustrative companies, role-specific templates, template versioning, eligibility verification with practice override, accelerated & multi-day schedules with simulation clock, aptitude/technical/coding engines, Phase 3–5 interview/evaluation round integration, admin APIs, and `/placements/*` workflows).
- **Phase 7 (Complete)**: Intelligent Proctoring & Assessment Integrity System — `apps.proctoring` (opt-in consent workflow, local camera/microphone/fullscreen/browser monitors, event timeline, bounded risk scoring, appeals, and admin integrity review console).
- **Phase 8 (Complete)**: Admin Console, SaaS Platform & Production Hardening — `apps.saas` (RBAC hierarchy, user suspension & token revocation, password changes & GDPR deletion requests, configurable plans & atomic quota enforcement, HMAC webhook payment adapter, AI usage telemetry, Recharts analytics, correlation-ID observability, PostgreSQL `pg_dump` backups/verification, production Docker/Nginx templates, and `/admin/*` + `/billing` interfaces).

---

## Implemented Features

### Phase 1 — Foundation & Authentication
- Custom `User` (UUID PK, email identifier, case-insensitive uniqueness) & `UserProfile`.
- JWT access tokens in frontend memory + rotated/blacklisted `HttpOnly` refresh cookies.
- Protected Dashboard and Candidate Profile settings.

### Phase 2 — Resume Intelligence
- **Secure Resume Upload & Private Storage**: Accepts `.pdf` and `.docx` up to configurable max size (`5 MB` default), validates extensions, MIME types, magic signatures, and document structure, and stores files under `backend/private_storage/resumes/` with randomized filenames (never publicly URL-accessible).
- **Text Extraction**:
  - **PDF**: Page-by-page extraction via `PyMuPDF`, Unicode normalization, and explicit detection of empty/image-only/scanned PDFs (`requires_ocr = true` instead of faking OCR).
  - **DOCX**: Ordered paragraph and table extraction via `python-docx`.
- **Deterministic Structured Extraction**: Extracts factual `personal_info`, `education`, categorized `skills`, `experience`, `projects`, `certifications`, and `additional_sections` without inventing missing fields or inferring work experience from skill keywords.
- **Pluggable AI Resume Analysis**:
  - `BaseAIProvider` abstraction with `OllamaAIProvider` (`/api/tags` + `/api/chat`) and `DisabledAIProvider`.
  - Strips PII (email/phone) and neutralizes prompt-injection markers before AI inference, and validates AI output against a strict JSON Schema.
  - When Ollama or a model is unavailable, deterministic extraction succeeds and AI analysis is honestly marked `unavailable`.
- **Frontend Resume Workspace (`/resumes`, `/resumes/[id]`)**: Drag-and-drop upload with real upload progress, processing/AI status badges, editable extracted profile, analysis viewer, retry action, and confirmed deletion.

### Phase 3 — Dynamic AI Interview Engine
- **Session Configuration (`/interviews/new`)**: Choose interview type (`hr`, `technical`, `behavioral`, `mixed`), interviewer persona (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`), target job role, experience level, duration (`10`–`60` min), initial difficulty, optional focus topics, and an optional extracted resume owned by the current user.
- **Natural Multi-Turn Orchestration (`apps.interviews`)**:
  - Uses the shared `BaseAIProvider.chat_json` / `OllamaAIProvider` pipeline (verified live with `qwen3:4b`, `OLLAMA_THINK=False`) with strict JSON Schema validation and hidden internal assessments during active interviews.
  - Supports structured response decisions (`acknowledge`, `clarify`, `probe`, `challenge`, `transition`, `explain`), follow-up caps, duplicate-question suppression, and adaptive difficulty adjustments.
  - Bounded context construction omits resume PII (`personal_info`, emails, phone numbers) and isolates untrusted candidate text inside explicit delimiters.
- **Safe Session Lifecycle & Recovery (`/interviews`, `/interviews/[id]`)**:
  - Validated transitions across `draft`, `active`, `paused`, `completed`, and `cancelled` states.
  - Row locking (`select_for_update`), `submission_id` idempotency, answer preservation on AI failure (`Retry Pending Turn`), pause/resume controls, end-interview confirmation, and post-interview evaluation summary revealed only after completion.
  - Endpoint rate throttling (`INTERVIEW_AI_RATE_LIMIT`, default `30/minute`).

### Phase 4 — Real-Time Voice Interview
- **Pluggable Speech Providers (`apps.voice`)**:
  - **STT**: `LocalVoskSTTProvider` (100% offline 16kHz PCM streaming via `vosk`) and `BrowserSTTAdapter` (`SpeechRecognition` adapter) behind `STTProviderFactory`.
  - **TTS**: `EdgeTTSProvider` (natural neural English voices matched by persona with millisecond `WordBoundary` alignment + bounded audio cache) and `LocalSapiTTSProvider` (offline Windows `System.Speech` WAV fallback) behind `TTSProviderFactory`.
- **Authenticated ASGI WebSockets (`channels` + `daphne`)**: JWT auth handshake, session ownership enforcement, monotonic event sequencing, stale turn guards, token refresh support, and automatic exponential-backoff reconnects.
- **Real-Time Interview Room (`/interviews/[id]`)**: Mic & speaker verification, live RMS audio level bar, silence detection, progressive word-synced AI transcript during speech, live partial & final candidate speech recognition, **Finish Answer**, **Repeat Question**, **Stop Audio**, optional local self-view camera preview (zero proctoring/recording), and typed fallback.

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, Axios, Lucide React, Sonner
- **Backend**: Python 3.13+ (verified on `3.15.2`), Django 5.2 LTS, Django Channels + Daphne (ASGI), Django REST Framework, Simple JWT, django-cors-headers, django-filter, drf-spectacular, python-dotenv, PyMuPDF, python-docx, httpx, jsonschema, edge-tts, vosk
- **Database**: PostgreSQL 18, psycopg 3
- **AI Provider (Optional Local)**: Ollama (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`)
- **Testing**: pytest, pytest-django, pytest-cov, Vitest, React Testing Library, Playwright

---

## Installation & Environment Setup

1. **Copy environment templates** (never commit real `.env` files):
   - Copy `backend/.env.example` to `backend/.env` and set `DJANGO_SECRET_KEY` and `POSTGRES_PASSWORD`.
   - Copy `frontend/.env.example` to `frontend/.env.local`.

2. **Database Setup (PostgreSQL 18)**:
   ```sql
   CREATE USER interviewx_user WITH PASSWORD 'your_strong_password';
   ALTER USER interviewx_user CREATEDB;
   CREATE DATABASE interviewx_db OWNER interviewx_user;
   ```

3. **Backend Setup**:
   ```bash
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe manage.py migrate
   ```

4. **Frontend Setup**:
   ```bash
   cd frontend
   npm install
   ```

---

## Running Locally

- **Backend (`http://127.0.0.1:8000` — HTTP + WebSockets via Daphne ASGI)**:
  ```bash
  cd backend
  .\.venv\Scripts\daphne.exe -b 127.0.0.1 -p 8000 config.asgi:application
  ```
  > Or `manage.py runserver 127.0.0.1:8000` (runs Daphne ASGI automatically when `"daphne"` is in `INSTALLED_APPS`).

- **Frontend (`http://127.0.0.1:3000`)**:
  ```bash
  cd frontend
  npm.cmd run dev -- -H 127.0.0.1 -p 3000
  ```

---

## Testing Commands

```powershell
# Backend tests (pytest + coverage)
cd backend
.\.venv\Scripts\python.exe -m pytest --cov=apps --cov-report=term-missing

# Frontend typecheck, Vitest, and production build
cd frontend
npm.cmd run typecheck
npm.cmd test
npm.cmd run build

# End-to-End Playwright tests (requires backend on :8000 and frontend on :3000)
cd frontend
npm.cmd run test:e2e
```

---

## Documentation

- [Architecture Overview](docs/architecture.md)
- [API Reference](docs/api.md)
- [Database Schema](docs/database.md)
- [Resume Intelligence & AI Setup](docs/resumes.md)
- [Dynamic AI Interview Engine](docs/interviews.md)
- [Real-Time Voice & Speech Guide](docs/voice.md)
- [AI Evaluation & Scoring Guide](docs/evaluations.md)
- [Company Placement Simulator Guide](docs/placements.md)
- [Company Template Source Policy](docs/company-template-source-policy.md)
- [OS-Specific Setup Guide](docs/setup.md)
- [Phase 7 Proctoring & Privacy Policy](docs/proctoring.md)
- [Browser & Hardware Limitations](docs/browser-limitations.md)
- [Phase 8 SaaS & Admin Architecture](docs/saas-architecture.md)
- [Production Deployment Guide](docs/deployment.md)
- [PostgreSQL Backup & Recovery](docs/backup-recovery.md)
- [Security Audit Summary](docs/security-audit.md)
