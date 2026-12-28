# InterviewX AI

InterviewX AI is an AI-powered interview preparation and company-based recruitment simulation platform.

**Phase 1** establishes the production-minded foundation: modular monolith architecture, PostgreSQL-backed custom user and profile models, secure JWT + HttpOnly refresh cookie authentication, protected frontend workspace, and automated backend, frontend, and end-to-end test suites.

---

## Features Implemented in Phase 1

- **Modular Monolith Backend (Django 5.2 LTS + DRF)**:
  - Custom `User` model (UUID primary key, email login identifier, case-insensitive unique email constraint, PBKDF2 password hashing).
  - `UserProfile` one-to-one model (optional profile image, phone number, education, current role, bio, timestamps).
  - Standardized JSON API response envelope (`success`, `message`, `data`, `errors`).
  - JWT access tokens + HttpOnly refresh token cookies with token rotation and logout blacklisting.
  - PostgreSQL health check (`/api/v1/health/`) and OpenAPI schema/Swagger docs (`/api/v1/docs/`).
- **Frontend SaaS Interface (Next.js App Router + TypeScript + Tailwind CSS + shadcn/ui)**:
  - Landing page with product overview and module roadmap.
  - Registration and Login pages with React Hook Form + Zod validation, password visibility toggle, and API error handling.
  - Protected Dashboard showing real user profile summary and upcoming Phase 2+ feature placeholders (marked **Coming Soon**).
  - Profile Settings page with live persistence and optional avatar upload.
  - In-memory access token management and automatic silent refresh via HttpOnly cookie.

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, Axios, Lucide React, Sonner
- **Backend**: Python 3.13+ (verified on 3.15.2), Django 5.2 LTS, Django REST Framework, Simple JWT, django-cors-headers, django-filter, drf-spectacular, python-dotenv
- **Database**: PostgreSQL 18, psycopg 3
- **Testing**: pytest, pytest-django, pytest-cov, Vitest, React Testing Library, Playwright

---

## Project Structure

```text
e:\InterviewX/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── (auth)/login/page.tsx
│   │   │   ├── (auth)/register/page.tsx
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── profile/page.tsx
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── components/
│   │   │   ├── auth/
│   │   │   ├── layout/
│   │   │   └── ui/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── providers/
│   │   ├── services/
│   │   └── types/
│   └── package.json
├── backend/
│   ├── config/
│   ├── apps/
│   │   ├── common/
│   │   └── users/
│   ├── manage.py
│   ├── pytest.ini
│   └── requirements.txt
├── docs/
│   ├── architecture.md
│   ├── api.md
│   ├── database.md
│   └── setup.md
├── tests/
│   └── e2e/
├── .env.example
├── .gitignore
└── README.md
```

---

## Installation & Environment Setup

1. **Copy environment templates** (never commit real `.env` files):
   - Copy `backend/.env.example` to `backend/.env` and set `DJANGO_SECRET_KEY` and `POSTGRES_PASSWORD`.
   - Copy `frontend/.env.example` to `frontend/.env.local`.

2. **Database Setup (PostgreSQL 18)**:
   Connect as a PostgreSQL superuser and create the dedicated role and database:
   ```sql
   CREATE USER interviewx_user WITH PASSWORD 'your_strong_password';
   CREATE DATABASE interviewx_db OWNER interviewx_user;
   GRANT ALL PRIVILEGES ON DATABASE interviewx_db TO interviewx_user;
   ```

3. **Backend Setup**:
   ```bash
   cd backend
   python -m venv .venv
   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
   # Linux/macOS: source .venv/bin/activate
   pip install -r requirements.txt
   python manage.py migrate
   ```

4. **Frontend Setup**:
   ```bash
   cd frontend
   npm install
   ```

---

## Running Locally

- **Backend (http://localhost:8000)**:
  ```bash
  cd backend
  .\.venv\Scripts\python.exe manage.py runserver 8000
  ```

- **Frontend (http://localhost:3000)**:
  ```bash
  cd frontend
  npm run dev
  ```

---

## Testing Commands

- **Backend tests (pytest + coverage)**:
  ```bash
  cd backend
  .\.venv\Scripts\python.exe -m pytest --cov=apps --cov-report=term-missing
  ```

- **Frontend unit/component tests (Vitest + React Testing Library)**:
  ```bash
  cd frontend
  npm test
  ```

- **End-to-End tests (Playwright)** *(requires backend on `:8000` and frontend on `:3000`)*:
  ```bash
  cd frontend
  npm run test:e2e
  ```

---

## Further Documentation

- [Architecture Overview](docs/architecture.md)
- [API Reference](docs/api.md)
- [Database Schema](docs/database.md)
- [OS-Specific Setup Guide](docs/setup.md)
