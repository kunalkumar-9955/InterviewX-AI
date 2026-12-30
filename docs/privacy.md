# Privacy & Local-First Behavior

InterviewX AI Community Edition is engineered with local-first defaults so sensitive candidate data stays on your machine whenever offline providers are used.

## Data Storage Locations

| Data Category | Storage Location | Visibility / Retention |
| --- | --- | --- |
| **User Accounts, Interviews, Evaluations, Placements, Billing, Audit Logs** | PostgreSQL (`interviewx_db`) | Accessible only to authenticated owner or authorized `admin`/`super_admin` |
| **Uploaded Resumes (`.pdf`, `.docx`)** | `backend/private_storage/resumes/` | Private filesystem outside public `/media/` or `/static/`; randomized filenames |
| **Database Backups (`.dump`)** | `backend/private_storage/backups/` | Super Admin only; SHA-256 checksum verified |
| **Camera / Vision Processing (`MediaPipe`)** | **100% Client Browser Memory** | Raw camera frames & audio recordings are **never uploaded or saved** (`PROCTORING_STORE_RAW_MEDIA_DEFAULT = False`); only structured event metadata (`tab_hidden`, `face_absent`, etc.) transmits after explicit consent |

## What Stays Offline vs. What Uses Internet Access

| Feature / Provider | Runs Locally? | External Network Transmission? |
| --- | --- | --- |
| **Authentication, PostgreSQL, Django APIs, Next.js UI** | Yes | None (`127.0.0.1`) |
| **Resume Extraction (`PyMuPDF` / `python-docx`)** | Yes | None |
| **AI Inference (`Ollama qwen3:4b`)** | Yes (`127.0.0.1:11434`) | None (PII emails/phones stripped from prompts prior to inference) |
| **Local STT (`local_whisper` / `local_vosk`)** | Yes | None after model download |
| **Browser Face Monitoring (`@mediapipe/tasks-vision`)** | Yes (local WASM/model in `frontend/public/mediapipe/`) | None |
| **`edge_tts` (Default Voice Synthesis)** | **No (Online Service)** | **Yes** — Sends AI interviewer question text to Microsoft Edge Read Aloud service over the internet. Switch `VOICE_TTS_PROVIDER=local_sapi` on Windows (or `disabled`) for offline operation. |
| **Optional Payment (`STRIPE_*` / `RAZORPAY_*`), Email (`EMAIL_PROVIDER_ENABLED`), Sentry (`SENTRY_DSN`)** | No | **Disabled by default** (`disabled` / `False` / empty); zero calls made unless explicitly enabled |

> **Honest Offline Disclosure**: Because `edge-tts` defaults to `edge_tts` for natural English neural speech, the default voice configuration sends interviewer questions over the internet. Set `VOICE_TTS_PROVIDER=local_sapi` (Windows) or `disabled` for completely air-gapped local execution.
