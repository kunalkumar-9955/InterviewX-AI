# API Reference — InterviewX AI (Phase 1 & Phase 2)

Base URL: `http://127.0.0.1:8000/api/v1`

OpenAPI Interactive Docs: `http://127.0.0.1:8000/api/v1/docs/`

All endpoints use the standard envelope:
- Success: `{ "success": true, "message": "...", "data": ..., "errors": null }`
- Failure: `{ "success": false, "message": "...", "data": null, "errors": {...} }`

---

## Phase 1: Health, Authentication & User Profile

- `GET /api/v1/health/` (`AllowAny`) — Verifies service and PostgreSQL connectivity.
- `POST /api/v1/auth/register/` (`AllowAny`) — Creates `User` + `UserProfile` (`201 Created`).
- `POST /api/v1/auth/login/` (`AllowAny`) — Returns JWT `access` + `user` and sets `HttpOnly` refresh cookie.
- `POST /api/v1/auth/token/refresh/` (`AllowAny` + refresh cookie) — Rotates refresh cookie and returns new `access` token.
- `POST /api/v1/auth/logout/` (`AllowAny` + refresh cookie) — Blacklists refresh token and clears cookie.
- `GET /api/v1/users/me/` (`IsAuthenticated`) — Retrieves current user and profile.
- `PATCH /api/v1/users/me/` (`IsAuthenticated`) — Updates current user and profile.

---

## Phase 2: Resume Intelligence (All Require `Bearer` JWT)

Ownership is enforced on both queryset (`user=request.user`) and object level (`IsResumeOwner`). Accessing another user's resume returns `404 Not Found`.

### 1. Upload Resume
- **POST** `/api/v1/resumes/` (`multipart/form-data`, field `file`: `.pdf` or `.docx`, max `5 MB` default)
- **201 Created**: Validates file signature/structure, stores privately, runs extraction + structured parsing + AI analysis, and returns full `ResumeDetail` payload (`processing_status`, `requires_ocr`, `raw_extracted_text`, `extracted_profile`, `analysis`).
- **400 Bad Request**: Unsupported extension, mismatched MIME, empty/corrupted file, oversized file, or invalid filename.

### 2. List Current User's Resumes
- **GET** `/api/v1/resumes/`
- **200 OK**: `{ "resumes": [ ...ResumeSummary ] }` ordered newest first.

### 3. Retrieve Resume Details
- **GET** `/api/v1/resumes/{resume_id}/`
- **200 OK**: Full resume metadata, `raw_extracted_text`, `extracted_profile`, and `analysis` (never exposes internal storage paths or public file URLs).

### 4. Delete Resume
- **DELETE** `/api/v1/resumes/{resume_id}/`
- **200 OK**: Deletes `Resume`, `ExtractedResumeProfile`, `ResumeAnalysis`, and removes the stored private file from disk.

### 5. Retrieve Extracted Profile
- **GET** `/api/v1/resumes/{resume_id}/profile/`
- **200 OK**: Returns `ExtractedResumeProfile` (`personal_info`, `education`, `skills`, `experience`, `projects`, `certifications`, `additional_sections`, `is_user_edited`).

### 6. Update Extracted Profile
- **PATCH** `/api/v1/resumes/{resume_id}/profile/`
- **200 OK**: Updates editable extracted fields in PostgreSQL and sets `is_user_edited = true`.

### 7. Retrieve Resume AI Analysis
- **GET** `/api/v1/resumes/{resume_id}/analysis/`
- **200 OK**: Returns `ResumeAnalysis` (`status`: `pending` | `completed` | `unavailable` | `failed`, `provider_name`, `model_name`, and grounded analysis fields when `completed`).

### 8. Retry Processing / AI Analysis
- **POST** `/api/v1/resumes/{resume_id}/retry/`
- Optional body: `{ "reextract": false }` (`true` re-overwrites user-edited extracted profile).
- **200 OK**: Re-runs extraction and AI analysis pipeline and returns updated `ResumeDetail`.

### 9. Check AI Provider Availability
- **GET** `/api/v1/resumes/ai-status/`
- **200 OK**: `{ "provider_name": "ollama", "model_name": "llama3.2", "available": false, "message": "..." }`.
