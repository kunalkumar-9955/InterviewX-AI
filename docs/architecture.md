# Architecture Overview — InterviewX AI (Phase 1 & Phase 2)

## Architectural Style

InterviewX AI uses a **modular monolith** architecture with clear separation between the Next.js presentation layer (`frontend/`) and the Django REST domain layer (`backend/`), backed by PostgreSQL 18 and private filesystem storage for sensitive candidate documents.

```text
Browser (Next.js App Router :3000)
   │  - In-memory JWT Access Token
   │  - HttpOnly Refresh Cookie (withCredentials: true)
   ▼
Django REST Framework API (:8000/api/v1)
   ├── apps.common   (health check, response envelope, exception handler, base models)
   ├── apps.users    (custom User, UserProfile, JWT auth lifecycle, ownership permissions)
   └── apps.resumes  (private storage, file validation, PDF/DOCX extraction,
                      deterministic parser, AI provider abstraction, resume endpoints)
   │
   ├──► PostgreSQL 18 (interviewx_db)
   ├──► Private Filesystem Storage (backend/private_storage/resumes/<user_id>/<uuid>.<ext>)
   └──► Local AI Provider (Ollama HTTP API, optional; graceful unavailable fallback)
```

---

## Module Boundaries

### Backend (`backend/`)
- **`config/`**: Django settings (`settings.py`), root URL routing (`urls.py`), ASGI/WSGI entrypoints.
- **`apps/common/`**: Shared cross-cutting primitives (`TimeStampedModel`, `success_response`, `error_response`, `custom_exception_handler`, `HealthCheckView`).
- **`apps/users/`**: Authentication, `User` / `UserProfile`, `HttpOnly` refresh cookies, and `IsAccountOwner`.
- **`apps/resumes/`**:
  - `storage.py`: `PrivateResumeStorage` extending `FileSystemStorage` outside `MEDIA_ROOT` with `url()` disabled.
  - `validators.py`: Extension, MIME type, file size, path traversal, magic bytes, and structural validation via `PyMuPDF` and `python-docx`.
  - `services/text_extractor.py`: Page-by-page PDF extraction (with scanned/empty PDF detection) and ordered DOCX paragraph/table extraction.
  - `services/structured_extractor.py`: Deterministic section-aware extractor populating `ExtractedResumeProfile` without fabricating missing values.
  - `services/ai_provider.py`: `BaseAIProvider` interface, `OllamaAIProvider`, `DisabledAIProvider`, PII redaction, untrusted-input prompt delimiters, and JSON Schema validator.
  - `services/pipeline.py`: Orchestrates extraction, deterministic parsing, and AI analysis with isolated failure handling.

### Frontend (`frontend/src/`)
- **`app/`**: Landing (`/`), Auth (`/login`, `/register`), Dashboard (`/dashboard`), Profile (`/profile`), and Resume Management (`/resumes`, `/resumes/[id]`).
- **`services/`**: `auth.service.ts` and `resume.service.ts` built over `apiClient`.
- **`components/resumes/`**: Upload card (drag-and-drop + progress), status badges, editable extracted profile panel, and AI analysis panel.
