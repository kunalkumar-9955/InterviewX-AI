# API Reference — InterviewX AI (Phase 1 – Phase 4)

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

---

## Phase 3: Dynamic AI Interview Engine (All Require `Bearer` JWT)

Ownership is enforced on both queryset (`user=request.user`) and object level (`IsSessionOwner`). Accessing another user's session returns `404 Not Found`.

### 1. Create Interview Session
- **POST** `/api/v1/interviews/`
- Body: `{ interview_type, persona, target_role, experience_level, duration_minutes, difficulty, focus_topics?, resume_id? }`
- Validates that any `resume_id` belongs to the authenticated user and has `processing_status = "completed"`.
- **201 Created**: Returns `InterviewSessionDetail` in `draft` status (`evaluation_summary` is `null`).

### 2. List Interview History
- **GET** `/api/v1/interviews/`
- **200 OK**: `{ "sessions": [ ...InterviewSessionList ] }` ordered newest first.

### 3. Retrieve Interview Session Details
- **GET** `/api/v1/interviews/{session_id}/`
- **200 OK**: Returns `InterviewSessionDetail` with public `turns` (never includes `internal_assessment` and hides `evaluation_summary` while not `completed`).

### 4. Start Interview Session
- **POST** `/api/v1/interviews/{session_id}/start/` (`InterviewAIThrottle`)
- Transitions `draft` -> `active`, generates the opening AI question, creates Turn 1, and returns `InterviewSessionDetail` (`200 OK`).
- Returns `400` for invalid state transition, `409` if locked, `503` if the AI provider fails/is unavailable.

### 5. Retrieve Current Question
- **GET** `/api/v1/interviews/{session_id}/current-question/`
- **200 OK**: `{ session_id, status, current_stage, current_topic, current_difficulty, question_count, max_questions, current_question, current_question_type, turn }`.

### 6. Submit Candidate Answer
- **POST** `/api/v1/interviews/{session_id}/answer/` (`InterviewAIThrottle`)
- Body: `{ "answer": "...", "submission_id": "..." }`
- Persists `candidate_answer` atomically before invoking the AI provider, detects duplicate `submission_id` replays (`idempotent_replay: true`), validates structured AI turn JSON (`response_type`, `spoken_response`, `next_question`, `internal_assessment`, `difficulty_adjustment`, `evidence`, `conversation_state`), updates session state, and creates the next turn when the interview continues.
- Returns `200 OK`: `{ session, latest_turn, idempotent_replay }`.
- Returns `409` on concurrent processing/duplicate conflict or `503` on recoverable AI failure (preserving the candidate's submitted answer).

### 7. Retry Pending Turn
- **POST** `/api/v1/interviews/{session_id}/retry-turn/` (`InterviewAIThrottle`)
- Re-runs AI response generation for a persisted candidate answer whose prior AI turn failed (`has_pending_answer = true`).
- **200 OK**: `{ session, latest_turn }`.

### 8. Pause / Resume / End / Cancel Interview
- **POST** `/api/v1/interviews/{session_id}/pause/` (`active` -> `paused`)
- **POST** `/api/v1/interviews/{session_id}/resume/` (`paused` -> `active`)
- **POST** `/api/v1/interviews/{session_id}/end/` (`active` or `paused` -> `completed`; generates and reveals `evaluation_summary`)
- **POST** `/api/v1/interviews/{session_id}/cancel/` (`draft`, `active`, or `paused` -> `cancelled`)

---

## Phase 4: Real-Time Voice & Speech (REST + WebSockets)

### REST Endpoints (`/api/v1/voice/`, Require `Bearer` JWT)

1. **`GET /api/v1/voice/health/`** — Returns availability and configuration status for `local_vosk`, `browser_web_speech`, `edge_tts`, and `local_sapi`.
2. **`POST /api/v1/voice/tts/`** (`VoiceTTSThrottle`, `60/minute`) — Synthesizes speech for an owned `session_id` + `text`, returning `audio_base64`, `mime_type`, `provider`, `voice`, `latency_ms`, and `word_boundaries`.
3. **`GET /api/v1/voice/sessions/{session_id}/transcripts/`** (`IsVoiceSessionOwner`) — Returns ordered `transcript_segments`, recent `audio_sessions`, and `recent_events`. Cross-user requests return `404 Not Found`.

### WebSocket Endpoint: `ws://127.0.0.1:8000/ws/interviews/{session_id}/`

- **Authentication**: First frame must be `{"type": "auth", "token": "<access_jwt>"}` within `10s`. Unauthenticated or unowned connections close with `4401` / `4403`. Supports `{"type": "auth.refresh", "token": "<new_jwt>"}`.
- **Client Events**: `interview.start`, `tts.repeat`, `tts.stop`, `candidate.audio.started`, binary PCM16 mono 16kHz frames (or `candidate.audio.chunk`), `candidate.audio.stopped`, `candidate.transcript.partial`, `candidate.transcript.final`, `candidate.answer.complete`, `interview.retry_turn`, `interview.pause`, `interview.resume`, `interview.end`, `fullscreen.entered`, `fullscreen.exited`, `ping`.
- **Server Events**: `interview.connected`, `interview.started`, `ai.thinking`, `ai.audio.preparing`, `ai.transcript.partial`, `ai.audio.started` (with `word_boundaries`), `ai.audio.chunk`, `ai.audio.completed`, `ai.transcript.final`, `candidate.audio.started`, `candidate.transcript.partial`, `candidate.transcript.final`, `candidate.answer.completed`, `interview.turn.updated`, `interview.paused`, `interview.resumed`, `interview.error`, `interview.completed`, `pong`.

---

## Phase 5: AI Evaluation, Scoring & Improvement Plans (Authenticated)

All Phase 5 endpoints require `Authorization: Bearer <access_token>` and strictly scope resources to `user=request.user` (cross-user access returns `404 Not Found`).

### 1. Trigger or Retrieve Session Evaluation
- **POST** `/api/v1/interviews/{session_id}/evaluation/` (`InterviewAIThrottle`)
  - Optional body: `{ "weights": { ...custom dimension weights summing to 100... } }`
  - Returns `202 Accepted` when a new/retried evaluation job is scheduled, or `200 OK` if already `completed` (idempotent).
  - Returns `400 Bad Request` if the session is not `completed` or custom weights are invalid.
- **GET** `/api/v1/interviews/{session_id}/evaluation/`
  - **200 OK**: Full `InterviewEvaluationDetail` including `overall_score` (`AI-Generated Estimate`), `scoring_rubric`, `category_scores`, `strengths`, `improvement_areas`, `next_interview_recommendations`, nested `question_evaluations`, and `improvement_plan`.

### 2. Poll Evaluation Status
- **GET** `/api/v1/interviews/{session_id}/evaluation/status/`
- **200 OK**: Lightweight `{ id, interview_session_id, status, attempt_count, total_questions, answered_questions, evaluator_provider, evaluator_model, error_message, processing_started_at, completed_at }`. Returns `"status": "not_started"` if no evaluation exists yet.

### 3. Question-Wise Evaluations
- **GET** `/api/v1/interviews/{session_id}/evaluation/questions/`
- **200 OK**: `{ evaluation_id, status, questions: [ ...QuestionEvaluation ] }` with verbatim `candidate_answer`, dimension `scores`, `factual_errors`, `missing_concepts`, `suggested_answer`, `recommended_topics`, `evidence`, `confidence`, and `is_uncertain`.

### 4. Personalized Learning Plan
- **GET** `/api/v1/interviews/{session_id}/improvement-plan/`
- **200 OK**: `{ id, items, recommended_focus, estimated_total_minutes, created_at, updated_at }`.

### 5. Evaluation History & Compatible Trend Analytics
- **GET** `/api/v1/evaluations/` (optional `?rubric_version=v1-technical`)
- **200 OK**: `{ evaluations: [ ...InterviewEvaluationList ], history_summary: { trend_available, score_delta, average_score, category_trends, repeated_weaknesses, recommended_future_focus, timeline } }`.

### 6. Evaluation Detail & Retry
- **GET** `/api/v1/evaluations/{evaluation_id}/` — Retrieve report by evaluation ID (`IsEvaluationOwner`).
- **POST** `/api/v1/evaluations/{evaluation_id}/retry/` (`InterviewAIThrottle`) — Safely retries `failed`, `needs_review`, or stale `processing` jobs (`202 Accepted`; returns `409 Conflict` if actively running).

---

## Phase 6: Company Placement Drive Simulator (Authenticated)

All candidate endpoints require `Authorization: Bearer <access_token>` and enforce `user=request.user` ownership (`404 Not Found` across users). Administrative endpoints enforce `IsPlacementAdmin` (`is_staff` / `is_superuser`, `403 Forbidden` for regular users).

### Catalogue & Eligibility
- **GET** `/api/v1/placements/companies/` (`?search=&category=&role=`) — Browse active companies.
- **GET** `/api/v1/placements/companies/{company_id}/` — Company detail, roles, verification status, source references, and disclaimer.
- **GET** `/api/v1/placements/companies/{company_id}/roles/` — Active job roles and recruitment templates.
- **GET** `/api/v1/placements/templates/` (`?company_id=&role_id=`) — Active versioned templates.
- **POST** `/api/v1/placements/eligibility-check/` — Evaluates candidate inputs + optional resume context (`eligible`, `ineligible`, `unknown`) without inventing missing fields.

### Placement Drives, Rounds & Assessments
- **POST** `/api/v1/placements/drives/` — Registers a simulation drive with frozen `template_snapshot`, round schedule (`accelerated_practice` / `multi_day_simulation` / `custom_schedule`), and duplicate active drive guard (`409` unless `allow_duplicate_active=true`).
- **GET** `/api/v1/placements/drives/` — List candidate's placement drives.
- **GET** `/api/v1/placements/drives/{drive_id}/` & `/overview/` — Complete round timeline preview, schedule, thresholds, and disclaimer.
- **POST** `/api/v1/placements/drives/{drive_id}/start/` — Activates drive (`in_progress`) and ensures Round 1 is unlocked.
- **POST** `/api/v1/placements/drives/{drive_id}/cancel/` — Withdraws drive cleanly.
- **POST** `/api/v1/placements/drives/{drive_id}/advance-clock/` — Advances simulation clock (`hours`/`minutes`) for accelerated testing of delayed multi-day result announcements.
- **GET** `/api/v1/placements/drives/{drive_id}/rounds/` — List rounds for the drive.
- **POST** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/start/` — Unlocks active `upcoming` round (rejects `locked` rounds with `400`), initializes timed `AssessmentAttempt` or creates linked Phase 3 `InterviewSession`.
- **GET** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/questions/` — Active questions (strips `correct_answer` and `hidden_test_cases`), server `remaining_seconds`, saved answers, and `coding_sandbox` availability.
- **POST** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/answers/` — Auto-saves answers while enforcing server `expires_at` (`auto_expired: true` triggers immediate submission).
- **POST** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/coding-submit/` — Saves source code cleanly; marks `execution_unavailable` when no isolated sandbox runner exists.
- **POST** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/submit/` (`InterviewAIThrottle`) — Idempotent grading (objective + AI subjective + Phase 5 interview sync), negative marking, section thresholds, and progression.
- **GET** `/api/v1/placements/drives/{drive_id}/rounds/{round_id}/result/` — Returns announced round result (`result_pending` masked until `effective_now >= result_release_at`).
- **GET** `/api/v1/placements/drives/{drive_id}/results/` — Full `PlacementFinalReport` + announced round results.
- **GET** `/api/v1/placements/history/` — Past drives and simulation metrics.

### Placement Administration (`IsPlacementAdmin`)
- **GET/POST** `/api/v1/placements/admin/companies/`, **PATCH** `/api/v1/placements/admin/companies/{company_id}/`
- **POST** `/api/v1/placements/admin/companies/{company_id}/roles/`
- **POST** `/api/v1/placements/admin/templates/`, **PATCH** `/api/v1/placements/admin/templates/{template_id}/`
- **GET** `/api/v1/placements/admin/stats/` — Aggregate statistics, flagged results, and `PlacementAuditEvent` logs.
- **POST** `/api/v1/placements/admin/results/{result_id}/review/` — Admin approval/override for `needs_review` rounds.

---

## Phase 7: Intelligent Proctoring & Assessment Integrity (`/api/v1/proctoring/`)

All proctoring endpoints use strict candidate ownership (`IsProctoringSessionOwner`) or staff privileges (`IsProctoringAdmin`). Client telemetry never dictates risk scores directly; all scoring runs deterministically on the backend.

### Policies & Session Lifecycle
- **GET** `/api/v1/proctoring/policies/` — List active monitoring policies and honest local CV/Audio capability descriptors.
- **GET/POST** `/api/v1/proctoring/sessions/` — List user sessions or create/reuse an active `ProctoringSession` bound to an owned `interview_session_id` or `placement_round_id`.
- **GET** `/api/v1/proctoring/sessions/{id}/` — Retrieve session state, consent record, and candidate-safe review status.
- **POST** `/api/v1/proctoring/sessions/{id}/consent/` — Record explicit informed acceptance or decline before any sensors activate.
- **POST** `/api/v1/proctoring/sessions/{id}/preflight/` — Persist camera/mic/fullscreen/vision readiness checks and optionally start monitoring (`start_monitoring: true`).
- **GET/POST** `/api/v1/proctoring/sessions/{id}/events/` — Retrieve session timeline or ingest rate-limited (`120/minute` scoped throttle) telemetry events (`tab_hidden`, `fullscreen_exited`, `face_absent`, `multiple_faces`, `head_pose_away`, `background_speech_indicator`, `camera_disconnected`, etc.). Rejects raw video/audio base64 payloads by policy.
- **POST** `/api/v1/proctoring/sessions/{id}/complete/` — Finalize monitoring, recompute authoritative risk score, set `retain_until`, and queue `ProctoringReview` if warranted.
- **GET** `/api/v1/proctoring/sessions/{id}/summary/` — Retrieve post-assessment integrity report and explanation disclaimer (`private_admin_notes` strictly excluded).
- **GET/POST** `/api/v1/proctoring/sessions/{id}/appeals/` — List or submit candidate appeals referencing optional flagged events.
- **DELETE** `/api/v1/proctoring/sessions/{id}/telemetry/` — Candidate retention deletion request scrubbing metadata on completed sessions not under active human review.

### WebSocket Channel
- **WS** `ws://.../ws/proctoring/{session_id}/` — Authenticated via `{ "type": "auth", "token": "<access_jwt>" }`; supports `{ "type": "proctoring.events", ... }` streaming with server risk acknowledgements (`proctoring.ack`).

### Administrative Review & Appeals (`IsProctoringAdmin`)
- **GET** `/api/v1/proctoring/admin/reviews/` — List flagged sessions and pending appeal counts.
- **GET** `/api/v1/proctoring/admin/reviews/{id}/` — Full review detail including events, risk snapshots, appeals, audit trail, and `private_admin_notes`.
- **POST** `/api/v1/proctoring/admin/reviews/{id}/resolve/` — Mark individual events `valid | invalid | inconclusive`, recalculate risk, set outcome (`cleared`, `inconclusive`, `needs_more_info`, `flagged_confirmed`), and append `ProctoringAuditLog`.
- **POST** `/api/v1/proctoring/admin/appeals/{id}/resolve/` — Resolve candidate appeals (`accepted`, `rejected`, `needs_more_info`) with audit trail.

---

## Phase 8: Admin Console, SaaS Subscriptions, Observability & Backups

### Health Probes & Account Security
- **GET** `/api/v1/health/live/` — Liveness probe (`200` when ASGI worker responds).
- **GET** `/api/v1/health/ready/` — Readiness probe (`200` on PostgreSQL `SELECT 1`, `503` otherwise).
- **POST** `/api/v1/auth/change-password/` (`AuthUserThrottle`) — Verify current password, update password, blacklist prior refresh tokens, emit rotated cookie.
- **GET/POST** `/api/v1/users/me/deletion-request/` — Submit or list candidate GDPR account deletion requests.

### Candidate SaaS (`/api/v1/saas/`)
- **GET** `/api/v1/saas/plans/` — List active tiers and honest payment gateway configuration state.
- **GET** `/api/v1/saas/me/subscription/` — Active subscription, atomic monthly `quotas`, `usage_transactions`, and `payment_transactions`.
- **POST** `/api/v1/saas/me/subscription/change/` — Activate free tiers directly; return `503` when paid provider is `disabled`, or `202` pending webhook intent in `sandbox`/`stripe`/`razorpay`.
- **POST** `/api/v1/saas/me/subscription/cancel/` — Cancel renewal at period end or downgrade immediately.
- **GET** `/api/v1/saas/me/analytics/` — Candidate progress series grouped strictly by compatible `rubric_version`.
- **GET/POST** `/api/v1/saas/me/notifications/` — Retrieve in-app notifications or mark read.
- **POST** `/api/v1/saas/billing/webhook/` — Constant-time HMAC-SHA256 verified, idempotent billing webhook handler.

### Super Admin & Admin Console (`/api/v1/saas/admin/`)
- **GET** `/api/v1/saas/admin/overview/` & **GET** `/api/v1/saas/admin/analytics/` (`IsAdminOrSuperAdmin`) — PostgreSQL-aggregated platform metrics and Recharts time-series datasets.
- **GET** `/api/v1/saas/admin/health/` (`IsAdminOrSuperAdmin`) — Full dependency health (PostgreSQL latency, Ollama, speech, billing, email, Sentry, disk/memory).
- **GET** `/api/v1/saas/admin/users/`, **GET** `/api/v1/saas/admin/users/{id}/`, **POST** `/api/v1/saas/admin/users/{id}/status/` (`IsAdminOrSuperAdmin`) — Search, filter, inspect, suspend (blacklists refresh tokens), and reactivate accounts.
- **POST** `/api/v1/saas/admin/users/{id}/role/` (`IsSuperAdmin`) — Assign RBAC roles with anti-self-modification and audit logging.
- **GET** `/api/v1/saas/admin/deletion-requests/`, **POST** `/api/v1/saas/admin/deletion-requests/{id}/resolve/` (`IsAdminOrSuperAdmin`).
- **GET/POST** `/api/v1/saas/admin/plans/`, **PATCH** `/api/v1/saas/admin/plans/{id}/`, **GET** `/api/v1/saas/admin/subscriptions/`, **POST** `/api/v1/saas/admin/subscriptions/assign/` (`IsSuperAdmin` for mutations).
- **GET** `/api/v1/saas/admin/ai-usage/`, **GET** `/api/v1/saas/admin/audit-logs/`, **GET** `/api/v1/saas/admin/operations/{resource}/` (`interviews | resumes | evaluations | placements`).
- **GET/PATCH** `/api/v1/saas/admin/settings/` (`IsSuperAdmin` for `PATCH`) — Runtime `registration_enabled`, `maintenance_mode`, `usage_enforcement_enabled`.
- **GET/POST** `/api/v1/saas/admin/backups/`, **POST** `/api/v1/saas/admin/backups/{id}/verify/` (`IsSuperAdmin`) — Real `pg_dump` archives, orphan file detection, SHA-256 + `pg_restore` verification.
