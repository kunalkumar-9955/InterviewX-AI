# Resume Intelligence Module & AI Provider Guide (Phase 2)

## Overview
The `apps.resumes` module implements secure resume upload, private storage, deterministic PDF/DOCX extraction, structured candidate profile parsing, user editing, and pluggable AI-powered resume analysis.

---

## 1. File Validation & Private Storage
- **Supported Formats**: `.pdf` (`application/pdf`) and `.docx` (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
- **Size Limit**: Configurable via `RESUME_MAX_FILE_SIZE_MB` (default `5` MB).
- **Signature & Structural Validation**:
  - Rejects empty files, path traversal filenames (`..`, null bytes), mismatched MIME types, fake extensions, and corrupted files.
  - Verifies PDF `%PDF-` signature + `pymupdf.open()` (rejects password-protected or 0-page PDFs).
  - Verifies DOCX ZIP `PK` signature + `[Content_Types].xml` + `word/document.xml` + `python-docx` parsing.
- **Private Storage**: `PrivateResumeStorage` saves files under `backend/private_storage/resumes/<user_id>/<uuid>.<ext>` outside `MEDIA_ROOT` with `url()` disabled so private resumes are never publicly reachable.

---

## 2. Text Extraction & OCR Handling
- **PDF (`PyMuPDF`)**: Extracts text page by page (up to `RESUME_MAX_PAGES`, default `30`), normalizes Unicode (`NFKC`), and flags empty/image-only PDFs with `requires_ocr = true` and `processing_status = "failed"` instead of pretending OCR succeeded.
- **DOCX (`python-docx`)**: Extracts document headers, paragraphs, and table rows in document order while avoiding duplicated merged-cell text.

---

## 3. Deterministic Structured Fact Extraction
`extract_structured_profile()` separates extracted facts from AI recommendations:
- **Personal Info**: `full_name`, `email`, `phone`, `location` (`null` when not found).
- **Education**: `institution`, `degree`, `field_of_study`, `start_year`, `end_year`, `grade`.
- **Skills**: Categorized into `programming_languages`, `frameworks`, `databases`, `tools`, `technical_skills`, and `soft_skills`.
- **Experience**: Parsed strictly from Experience sections (a skill keyword never creates fabricated work experience).
- **Projects, Certifications & Additional Sections**: `internships`, `achievements`, `publications`, `extracurricular_activities`.

---

## 4. AI Provider Abstraction & Setup

### Configuration (`backend/.env`)
```env
AI_ENABLED=True
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b
OLLAMA_THINK=False
AI_TIMEOUT_SECONDS=90
AI_ALLOW_EXTERNAL_PROVIDER=False
```

> Note: `OLLAMA_THINK=False` uses Ollama's supported `/api/chat` `think` option so reasoning models such as `qwen3:4b` return direct JSON analysis without exposing internal thinking text.

### Installing & Running Local Ollama (Optional)
1. Install Ollama from https://ollama.com/
2. Pull the configured model: `ollama pull llama3.2`
3. Ensure the Ollama service is listening on `http://127.0.0.1:11434`.
4. Upload a new resume or click **Retry Analysis** on an existing resume.

### Security & Prompt-Injection Controls
- **PII Minimization**: Candidate `email` and `phone` are redacted (`[REDACTED_EMAIL]`, `[REDACTED_PHONE]`) and `personal_info` is omitted before sending resume text to the AI provider.
- **Untrusted Input Isolation**: Resume text is wrapped inside `<UNTRUSTED_RESUME_TEXT>...</UNTRUSTED_RESUME_TEXT>` with control tags stripped and explicit system instructions forbidding instruction overrides.
- **Schema Enforcement**: All AI responses are validated against `RESUME_ANALYSIS_JSON_SCHEMA` via `jsonschema.validate`; malformed responses set `status = "failed"` without breaking deterministic extraction.
- **External Provider Guard**: `AI_ALLOW_EXTERNAL_PROVIDER` defaults to `False` so candidate resumes are never sent to external cloud providers without explicit configuration and consent.
