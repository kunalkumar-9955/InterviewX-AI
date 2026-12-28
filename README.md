# InterviewX AI

InterviewX AI is an AI-powered interview preparation and company-based recruitment simulation platform.

- **Phase 1 (Complete)**: Modular monolith foundation, PostgreSQL 18 custom `User`/`UserProfile`, JWT + `HttpOnly` refresh cookie authentication, protected dashboard, and profile management.
- **Phase 2 (Complete)**: Resume Intelligence — private PDF/DOCX storage, PyMuPDF & python-docx text extraction (with scanned/OCR detection), deterministic structured fact extraction, editable candidate resume profiles, and pluggable AI resume analysis (Ollama-first with strict JSON schema validation and PII/prompt-injection safeguards).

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

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, Axios, Lucide React, Sonner
- **Backend**: Python 3.13+ (verified on `3.15.2`), Django 5.2 LTS, Django REST Framework, Simple JWT, django-cors-headers, django-filter, drf-spectacular, python-dotenv, PyMuPDF, python-docx, httpx, jsonschema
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

- **Backend (`http://127.0.0.1:8000`)**:
  ```bash
  cd backend
  .\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
  ```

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
- [OS-Specific Setup Guide](docs/setup.md)
