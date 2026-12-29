# Architecture Overview — InterviewX AI (Phase 1 – Phase 4)

## Architectural Style

InterviewX AI uses a **modular monolith** architecture with clear separation between the Next.js presentation layer (`frontend/`) and the Django REST + Channels ASGI domain layer (`backend/`), backed by PostgreSQL 18 and private filesystem storage for sensitive candidate documents.

```text
Browser (Next.js App Router :3000)
   │  - In-memory JWT Access Token + HttpOnly Refresh Cookie
   │  - Web Audio PCM16 Mic Stream / SpeechRecognition / Local Camera Self-View
   ▼
Daphne ASGI Server (:8000 — HTTP + WebSockets /ws/interviews/<id>/)
   ├── apps.common      (health check, response envelope, exception handler, base models)
   ├── apps.users       (custom User, UserProfile, JWT auth lifecycle, ownership permissions)
   ├── apps.resumes     (private storage, file validation, PDF/DOCX extraction,
   │                     deterministic parser, AI provider abstraction, resume endpoints)
   ├── apps.interviews  (configurable sessions, persona prompts, bounded context builder,
   │                     turn policy, stateful multi-turn orchestrator, evaluator, APIs)
   └── apps.voice       (Channels WebSocket consumer, STT/TTS provider factories, audio processor,
                         ordered TranscriptSegment / AudioSession / VoiceEvent persistence)
   │
   ├──► PostgreSQL 18 (interviewx_db)
   ├──► Private Filesystem Storage (backend/private_storage/)
   └──► Local Ollama (qwen3:4b) + Local Vosk STT + Edge Neural TTS / Local SAPI TTS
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
  - `services/ai_provider.py`: `BaseAIProvider` interface (`analyze_resume` + `chat_json`), `OllamaAIProvider`, `DisabledAIProvider`, PII redaction, untrusted-input prompt delimiters, and JSON Schema validator.
  - `services/pipeline.py`: Orchestrates extraction, deterministic parsing, and AI analysis with isolated failure handling.
- **`apps/interviews/`**:
  - `services/interviewer_personas.py`: Persona (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`) and interview-type (`hr`, `technical`, `behavioral`, `mixed`) behavior definitions.
  - `services/conversation_state.py`: State machine transition validation (`draft` -> `active` <-> `paused` -> `completed` / `cancelled`), topic queue initialization, and bounded conversation summary updates.
  - `services/turn_policy.py`: Follow-up cap, duplicate question detection, difficulty progression, and turn decision schemas (`acknowledge`, `clarify`, `probe`, `challenge`, `transition`, `explain`).
  - `services/context_builder.py`: Bounded, PII-safe resume and recent-turn context builder isolating candidate answers inside untrusted delimiters.
  - `services/question_generator.py` & `services/response_generator.py`: JSON-schema-validated AI turn and opening question generators using the shared `BaseAIProvider.chat_json` contract.
  - `services/interview_evaluator.py`: Post-interview grounded evaluation generator (hidden until `completed` status).
  - `services/conversation_orchestrator.py`: Row-locked (`select_for_update`), idempotent orchestration persisting candidate answers before AI calls for recoverable retry on AI failures.

- **`apps/voice/`**:
  - `consumers.py` & `routing.py`: Authenticated `InterviewVoiceConsumer` over `ws/interviews/<uuid:session_id>/` validating ownership, sequencing, stale turns, and duplicate events while delegating turn orchestration to Phase 3 `apps.interviews`.
  - `services/`: `BaseSTTProvider`, `BaseTTSProvider`, `BaseAudioProcessor` (`PCM16AudioProcessor`), `STTProviderFactory`, `TTSProviderFactory`, `transcript_service.py`, `audio_session_service.py`, and `voice_event_service.py`.
  - `providers/`: `LocalVoskSTTProvider` (offline streaming Vosk), `BrowserSTTAdapter`, `EdgeTTSProvider` (neural voices + `WordBoundary` sync + LRU cache), `LocalSapiTTSProvider` (offline Windows SAPI WAV fallback), and `DisabledSTTProvider`/`DisabledTTSProvider`.

### Frontend (`frontend/src/`)
- **`app/`**: Landing (`/`), Auth (`/login`, `/register`), Dashboard (`/dashboard`), Profile (`/profile`), Resume Management (`/resumes`, `/resumes/[id]`), and Real-Time Voice AI Interviews (`/interviews`, `/interviews/new`, `/interviews/[id]`).
- **`hooks/use-voice-interview.ts`**: Real-time microphone capture (`AudioContext` + `AnalyserNode` RMS + PCM16 resampling), browser `SpeechRecognition` adapter support, progressive WordBoundary-synced audio playback, WebSocket reconnect/token refresh, and HTTP fallback.
- **`services/`**: `auth.service.ts`, `resume.service.ts`, `interview.service.ts`, and `voice.service.ts` built over `apiClient`.
- **`components/resumes/`**: Upload card (drag-and-drop + progress), status badges, editable extracted profile panel, and AI analysis panel.
- **`components/interviews/`**: Interview badges (`interview-badges.tsx`) and real-time voice panel (`voice-interview-panel.tsx`).
