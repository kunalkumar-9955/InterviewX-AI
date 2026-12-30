# Changelog

All notable releases of **InterviewX AI Community Edition** are documented in this file.

## [1.0.0-community] — Community Edition Public Release

First open-source Community Edition release under the MIT License (`LICENSE`), consolidating all eight completed phases alongside cross-platform setup automation, documentation, and CI quality workflows:

### Core Platform Capabilities (Phases 1–8)
- **Phase 1 — Foundation & Authentication**: Custom UUID `User` / `UserProfile`, JWT in-memory access tokens + rotated/blacklisted `HttpOnly` refresh cookies, protected dashboard, and profile management.
- **Phase 2 — Resume Intelligence**: Private `.pdf` / `.docx` upload validation and storage, PyMuPDF + python-docx extraction (explicit OCR-required detection for scanned PDFs), deterministic structured fact extraction, and schema-validated AI analysis via Ollama.
- **Phase 3 — Dynamic AI Interview Engine**: Configurable `hr`, `technical`, `behavioral`, and `mixed` interviews with interviewer personas, bounded resume-grounded context, row-locked concurrency + idempotency, pause/resume/end lifecycle, and post-interview summaries.
- **Phase 4 — Real-Time Voice Interview**: Authenticated Django Channels + Daphne ASGI WebSockets, local Whisper (`base.en`) / Vosk STT, Edge TTS (online neural voice with `WordBoundary` sync) + offline Windows SAPI fallback, VAD auto-submission, and distraction-free active studio.
- **Phase 5 — AI Evaluation & Learning Plans**: Question-wise evaluation, deterministic role-appropriate scoring rubrics, transcript-evidence verification, executive feedback, personalized study plans, and rubric-separated trend charts.
- **Phase 6 — Company Placement Drive Simulator**: Multi-round company recruitment templates (aptitude, technical, coding submission/honest execution status, linked Phase 3–5 interview rounds), eligibility checker, accelerated/multi-day schedules, and placement reports.
- **Phase 7 — Intelligent Proctoring & Integrity**: Explicit informed consent flow, local DOM/fullscreen/MediaPipe face-landmarker/audio-activity telemetry, bounded server risk scoring, human review console (`/admin/proctoring`), and candidate appeals.
- **Phase 8 — Admin Console, SaaS Quotas, Backups & Production Hardening**: RBAC roles (`candidate`, `moderator`, `admin`, `super_admin`, `institution_admin`), user suspension + token revocation, subscription tiers + atomic row-locked quotas, HMAC-verified payment webhook adapters, `AIUsageLog` telemetry, Recharts analytics, correlation-ID PII-scrubbed observability, PostgreSQL `pg_dump` / `pg_restore` verification, and Docker + Nginx TLS templates.

### Community Edition Additions
- Added `LICENSE` (MIT) and comprehensive `THIRD_PARTY_NOTICES.md` (explicitly documenting PyMuPDF AGPL-3.0 / commercial dual-licensing, Google MediaPipe Apache-2.0 assets, Ollama `qwen3:4b` Apache-2.0, Edge TTS external behavior, and npm/PyPI dependencies).
- Added `CONTRIBUTING.md`, `SECURITY.md`, cross-platform setup/start/stop scripts (`scripts/setup-windows.ps1`, `start-windows.ps1`, `stop-windows.ps1`, `check-requirements.ps1`, plus macOS & Linux `.sh` scripts), local `docker-compose.yml`, comprehensive `docs/`, and `.github/workflows/ci.yml`.
