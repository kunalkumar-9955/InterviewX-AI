# Architecture Overview — InterviewX AI (Phase 1 – Phase 6)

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
   │                     turn policy, stateful multi-turn orchestrator, fast completion summary, APIs)
   ├── apps.voice       (Channels WebSocket consumer, STT/TTS provider factories, audio processor,
   │                     ordered TranscriptSegment / AudioSession / VoiceEvent persistence)
   └── apps.evaluations (post-interview transcript analyzer, rubric scoring engine, evidence filter,
                         answer evaluator, learning planner, historical trend builder, background orchestrator)
   └── apps.placements  (company catalogue, versioned templates, eligibility checker, multi-day scheduler,
                         aptitude/technical/coding engines, Phase 3-5 round orchestration, admin audit)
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

- **`apps/evaluations/`**:
  - `providers/`: `BaseEvaluationProvider`, `EvaluationProviderWrapper` (reusing `OllamaAIProvider` cleanly), and `DisabledEvaluationProvider`.
  - `services/transcript_analyzer.py`: Builds clean turn inputs strictly from persisted candidate turns & final `TranscriptSegment` rows, excluding AI speech and partials while preserving verbatim answers.
  - `services/scoring_engine.py`: Role-specific rubrics (`technical`, `hr`, `behavioral`, `mixed`), dimension applicability logic, weight validation (`sum=100%`), and deterministic overall score aggregation.
  - `services/evidence_extractor.py` & `services/evaluation_validator.py`: Strict JSON schema validation and transcript grounding checks rejecting hallucinated quotes or invalid turn numbers.
  - `services/answer_evaluator.py`, `feedback_generator.py`, `improvement_planner.py`, `report_builder.py`, `evaluation_orchestrator.py`: Non-blocking `ThreadPoolExecutor` post-commit job execution (`pending` -> `processing` -> `completed`/`failed`/`needs_review`), retry & stale-lock recovery, and compatible-rubric trend calculation.

### Frontend (`frontend/src/`)
- **`app/`**: Landing (`/`), Auth (`/login`, `/register`), Dashboard (`/dashboard`), Profile (`/profile`), Resume Management (`/resumes`, `/resumes/[id]`), AI Interviews & History (`/interviews`, `/interviews/new`), Distraction-Free Active Interview Studio (`/interviews/[id]`), and Post-Interview Evaluation Report (`/interviews/[id]/results`).
- **`hooks/use-voice-interview.ts`**: Real-time microphone capture (`AudioContext` + `AnalyserNode` RMS + PCM16 resampling), Whisper STT + Web Speech support, progressive WordBoundary-synced audio playback, WebSocket reconnect/token refresh, and fullscreen lifecycle tracking.
- **`services/`**: `auth.service.ts`, `resume.service.ts`, `interview.service.ts`, `voice.service.ts`, and `evaluation.service.ts` built over `apiClient`.
- **`components/resumes/`**: Upload card (drag-and-drop + progress), status badges, editable extracted profile panel, and AI analysis panel.
- **`components/interviews/`**: Interview badges (`interview-badges.tsx`) and distraction-free 2-participant `ActiveInterviewStudio` (`active-interview-studio.tsx`).
- **`components/evaluations/`**: `EvaluationProcessingCard`, `CategoryPerformanceChart`, `QuestionEvaluationAccordion`, `ImprovementPlanPanel`, and `PerformanceHistoryPanel`.
- **`components/placements/` & `/placements/*`**: Company cards, details, role selector, round timeline, multi-day schedule/clock controls, `AptitudeAssessment`, `TechnicalAssessment`, `CodingAssessment` (with explicit sandbox availability guard), `RoundResultCard`, `FinalPlacementReportCard`, and `PlacementHistoryPanel`.
- **`apps/proctoring` (Backend) & `hooks/use-proctoring.ts` + `components/proctoring/` + `/admin/proctoring` (Frontend)**:
  - Reusable integrity layer serving both standalone interviews (`/interviews/[id]`) and placement assessment rounds (`/placements/[driveId]/round/[roundId]`).
  - Client browser DOM monitoring (`useBrowserMonitor`), local MediaPipe Tasks Vision `FaceLandmarker` monitoring (`useCameraMonitor` using local WASM & `.task` assets under `frontend/public/mediapipe/`), and non-biometric Web Audio spectral VAD (`useAudioMonitor` coordinating cleanly with Phase 4 microphone streams without interrupting TTS/STT).
  - Server-side deterministic risk calculator (`risk_engine.py`), warning escalation, privacy sanitizer (`evidence_service.py`), retention enforcement, candidate appeal workflow, and audited staff review console (`/admin/proctoring`).
  - Related documentation: [Phase 7 Proctoring Policy](proctoring.md) and [Browser Limitations](browser-limitations.md).
- **Phase 8 (`apps.saas` + `/admin/*` + `/billing` + `deploy/`)**: Central RBAC (`candidate | moderator | admin | super_admin | institution_admin`), atomic monthly quota reservation (`select_for_update`), provider-independent HMAC payment webhooks, `CorrelationIdAndObservabilityMiddleware` with PII-scrubbing `PlatformErrorLog`, `pg_dump`/`pg_restore` backup verification, and Docker + Nginx TLS production templates ([SaaS Architecture](saas-architecture.md), [Deployment Guide](deployment.md), [Security Audit](security-audit.md)).
