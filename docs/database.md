# Database Schema — InterviewX AI (Phase 1 – Phase 6)

Engine: **PostgreSQL 18** (`interviewx_db`, owner `interviewx_user`)

---

## Phase 1 Tables

- **`users` (`apps.users.models.User`)**: UUID PK, `full_name`, unique lowercase `email` (`users_email_ci_unique`), hashed `password`, `is_active`, `is_staff`, `is_superuser`, `date_joined`, `last_login`, `created_at`, `updated_at`.
- **`user_profiles` (`apps.users.models.UserProfile`)**: UUID PK, `user_id` (`OneToOneField` -> `users.id`, cascade), `profile_image`, `phone_number`, `education`, `current_role`, `bio`, `created_at`, `updated_at`.
- **`token_blacklist_*`**: SimpleJWT outstanding & blacklisted refresh tokens.

---

## Phase 2 Tables (`apps.resumes`)

### 1. `resumes` (`Resume`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `user_id` | `UUID` | `ForeignKey` -> `users.id` (`ON DELETE CASCADE`, indexed) |
| `original_filename` | `VARCHAR(255)` | Sanitized upload filename |
| `stored_file` | `VARCHAR(500)` | Relative path inside `PrivateResumeStorage` (`<user_id>/<uuid>.<ext>`) |
| `file_type` | `VARCHAR(10)` | `pdf` or `docx` |
| `mime_type` | `VARCHAR(120)` | Canonical MIME type |
| `file_size` | `BIGINT` | File size in bytes |
| `file_sha256` | `VARCHAR(64)` | Indexed SHA-256 digest |
| `processing_status` | `VARCHAR(20)` | `uploaded`, `processing`, `completed`, `failed` |
| `requires_ocr` | `BOOLEAN` | `True` when PDF lacks selectable text (scanned/image-only) |
| `page_count` | `INTEGER` | Extracted page count |
| `raw_extracted_text` | `TEXT` | Normalized source text extracted from document |
| `extraction_error` | `TEXT` | Sanitized user-safe error message |
| `processed_at` | `TIMESTAMPTZ` | Nullable completion timestamp |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 2. `extracted_resume_profiles` (`ExtractedResumeProfile`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `resume_id` | `UUID` | `OneToOneField` -> `resumes.id` (`ON DELETE CASCADE`) |
| `personal_info` | `JSONB` | `{full_name, email, phone, location}` |
| `education` | `JSONB` | List of `{institution, degree, field_of_study, start_year, end_year, grade}` |
| `skills` | `JSONB` | `{programming_languages, frameworks, databases, tools, technical_skills, soft_skills}` |
| `experience` | `JSONB` | List of `{company, job_title, duration, responsibilities, achievements}` |
| `projects` | `JSONB` | List of `{project_name, description, technologies, responsibilities, achievements}` |
| `certifications` | `JSONB` | List of `{name, issuing_organization, date}` |
| `additional_sections` | `JSONB` | `{internships, achievements, publications, extracurricular_activities}` |
| `is_user_edited` | `BOOLEAN` | Tracks manual user edits |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 3. `resume_analyses` (`ResumeAnalysis`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `resume_id` | `UUID` | `OneToOneField` -> `resumes.id` (`ON DELETE CASCADE`) |
| `status` | `VARCHAR(20)` | `pending`, `completed`, `unavailable`, `failed` |
| `provider_name` | `VARCHAR(50)` | Configured AI provider (e.g., `ollama`) |
| `model_name` | `VARCHAR(120)` | Configured model name (e.g., `llama3.2`) |
| `summary` | `TEXT` | AI-generated resume summary |
| `technical_skill_analysis` | `TEXT` | Skill coverage observations |
| `strengths` | `JSONB` | List of strings |
| `missing_or_unclear_info` | `JSONB` | List of strings |
| `project_presentation_quality` | `TEXT` | Grounded project review |
| `experience_relevance` | `TEXT` | Grounded experience review |
| `education_summary` | `TEXT` | Grounded education summary |
| `improvement_suggestions` | `JSONB` | List of strings |
| `recommended_technical_topics` | `JSONB` | List of strings |
| `potential_interview_areas` | `JSONB` | List of strings |
| `error_message` | `TEXT` | Sanitized unavailability/validation reason |
| `analyzed_at` | `TIMESTAMPTZ` | Nullable timestamp |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

---

## Phase 3 Tables (`apps.interviews`)

### 1. `interview_sessions` (`InterviewSession`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `user_id` | `UUID` | `ForeignKey` -> `users.id` (`ON DELETE CASCADE`, indexed) |
| `resume_id` | `UUID` | Nullable `ForeignKey` -> `resumes.id` (`ON DELETE SET NULL`) |
| `interview_type` | `VARCHAR(20)` | `hr`, `technical`, `behavioral`, `mixed` |
| `persona` | `VARCHAR(32)` | `friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer` |
| `target_role` | `VARCHAR(150)` | Target job title/role |
| `experience_level` | `VARCHAR(20)` | `intern`, `entry`, `mid`, `senior`, `lead` |
| `duration_minutes` | `INTEGER` | Positive integer (`10`–`60` via API) |
| `initial_difficulty` / `current_difficulty` | `VARCHAR(16)` | `easy`, `medium`, `hard` |
| `focus_topics` | `JSONB` | List of optional focus topics |
| `status` | `VARCHAR(20)` | Indexed; `draft`, `active`, `paused`, `completed`, `cancelled` |
| `current_stage` | `VARCHAR(24)` | `opening`, `technical`, `projects`, `behavioral`, `situational`, `closing` |
| `current_question` | `TEXT` | Active question text |
| `current_question_type` | `VARCHAR(32)` | Active question classification |
| `current_topic` | `VARCHAR(120)` | Active topic |
| `topics_covered` / `topics_remaining` | `JSONB` | Ordered topic tracking lists |
| `follow_up_count` | `INTEGER` | Consecutive follow-ups on current topic |
| `question_count` / `max_questions` | `INTEGER` | Session progress counters |
| `conversation_summary` | `TEXT` | Rolling bounded summary for context compression |
| `is_processing_turn` | `BOOLEAN` | Concurrency guard flag |
| `last_error` | `TEXT` | Sanitized recoverable AI/turn error message |
| `evaluation_summary` | `JSONB` | Generated only when session transitions to `completed` |
| `started_at` / `paused_at` / `ended_at` | `TIMESTAMPTZ` | Nullable lifecycle timestamps |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 2. `interview_turns` (`InterviewTurn`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `session_id` | `UUID` | `ForeignKey` -> `interview_sessions.id` (`ON DELETE CASCADE`, indexed) |
| `turn_number` | `INTEGER` | Unique per session (`interview_turn_session_number_uniq`) |
| `question_text` | `TEXT` | Question asked in this turn |
| `question_type` | `VARCHAR(32)` | `opening`, `technical`, `behavioral`, `project`, `situational`, `clarification`, `follow_up`, `closing` |
| `topic` | `VARCHAR(120)` | Turn topic |
| `difficulty` | `VARCHAR(16)` | Turn difficulty (`easy`, `medium`, `hard`) |
| `candidate_answer` | `TEXT` | Candidate response persisted prior to AI evaluation |
| `answer_submission_id` | `VARCHAR(64)` | Indexed; unique per session when non-empty (`interview_turn_session_submission_uniq`) |
| `answered_at` | `TIMESTAMPTZ` | Nullable submission timestamp |
| `response_type` | `VARCHAR(24)` | `acknowledge`, `clarify`, `probe`, `challenge`, `transition`, `explain` |
| `spoken_response` | `TEXT` | Candidate-visible interviewer response |
| `next_question` | `TEXT` | Next dynamic question returned for the subsequent turn |
| `internal_assessment` | `JSONB` | Hidden internal assessment notes (not exposed during active interview) |
| `difficulty_adjustment` | `VARCHAR(20)` | `maintain`, `increase`, `decrease` |
| `evidence` | `JSONB` | Grounded observations from the candidate's answer |
| `provider_name` / `model_name` | `VARCHAR` | AI provider & model used for the turn |
| `latency_ms` | `INTEGER` | Nullable AI turn latency in milliseconds |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

---

## Phase 4 Tables (`apps.voice`)

### 1. `voice_transcript_segments` (`TranscriptSegment`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `interview_session_id` | `UUID` | `ForeignKey` -> `interview_sessions.id` (`ON DELETE CASCADE`, indexed) |
| `interview_turn_id` | `UUID` | Nullable `ForeignKey` -> `interview_turns.id` (`ON DELETE CASCADE`, indexed) |
| `speaker` | `VARCHAR(20)` | `ai` or `candidate` |
| `text` | `TEXT` | Normalized transcript segment text |
| `timestamp` | `TIMESTAMPTZ` | Indexed event timestamp |
| `segment_type` | `VARCHAR(24)` | `question`, `response`, `answer`, `acknowledgement`, `closing` |
| `is_final` | `BOOLEAN` | Indexed partial vs final flag |
| `sequence_number` | `INTEGER` | Indexed ordering sequence within session |
| `client_event_id` | `VARCHAR(64)` | Indexed; unique per session when non-empty (`voice_transcript_session_event_uniq`) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 2. `voice_audio_sessions` (`AudioSession`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `interview_session_id` | `UUID` | `ForeignKey` -> `interview_sessions.id` (`ON DELETE CASCADE`, indexed) |
| `provider` | `VARCHAR(100)` | Combined `<stt_provider>+<tts_provider>` summary |
| `stt_provider` / `tts_provider` | `VARCHAR(50)` | Active speech providers for connection |
| `status` | `VARCHAR(20)` | Indexed; `initializing`, `active`, `paused`, `ended`, `error` |
| `started_at` / `ended_at` | `TIMESTAMPTZ` | Session lifecycle timestamps |
| `configuration_metadata` | `JSONB` | Non-PII audio configuration (e.g. `sample_rate`) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 3. `voice_events` (`VoiceEvent`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `interview_session_id` | `UUID` | `ForeignKey` -> `interview_sessions.id` (`ON DELETE CASCADE`, indexed) |
| `interview_turn_id` | `UUID` | Nullable `ForeignKey` -> `interview_turns.id` (`ON DELETE SET NULL`) |
| `event_type` | `VARCHAR(64)` | Indexed event name |
| `sequence_number` | `INTEGER` | Indexed monotonic WebSocket sequence |
| `timestamp` | `TIMESTAMPTZ` | Indexed event timestamp |
| `metadata` | `JSONB` | Event diagnostics (never stores raw audio or PII) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

---

## Phase 5 Tables (`apps.evaluations`)

### 1. `interview_evaluations` (`InterviewEvaluation`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `interview_session_id` | `UUID` | `OneToOneField` -> `interview_sessions.id` (`ON DELETE CASCADE`) |
| `user_id` | `UUID` | `ForeignKey` -> `users.id` (`ON DELETE CASCADE`, indexed) |
| `status` | `VARCHAR(24)` | Indexed; `pending`, `processing`, `completed`, `failed`, `needs_review` |
| `overall_score` | `DOUBLE` | Nullable deterministic weighted score (`0.0`–`100.0`) |
| `rubric_version` | `VARCHAR(48)` | Indexed rubric identifier (e.g., `v1-technical`, `v1-hr`, `v1-behavioral`, `v1-mixed`) |
| `scoring_rubric` | `JSONB` | Validated rubric weights and metadata |
| `category_scores` | `JSONB` | Per-dimension scores, weights, applicability, and rationales |
| `strengths` / `improvement_areas` | `JSONB` | Evidence-backed strengths and targeted weaknesses |
| `next_interview_recommendations` | `JSONB` | Role- and performance-specific practice focus |
| `executive_summary` | `TEXT` | Post-interview overview |
| `score_label` | `VARCHAR(64)` | Explicit estimate indicator (`AI-Generated Estimate`) |
| `confidence` | `DOUBLE` | Nullable AI/transcript confidence (`0.0`–`1.0`) |
| `total_questions` / `answered_questions` | `INTEGER` | Turn completion counts |
| `evaluator_provider` / `evaluator_model` | `VARCHAR` | Provider & model name (`ollama` / `qwen3:4b`) |
| `schema_version` / `attempt_count` | `VARCHAR` / `INTEGER` | Evaluation contract version and retry counter |
| `error_message` | `TEXT` | Sanitized user-safe failure reason |
| `processing_started_at` / `completed_at` | `TIMESTAMPTZ` | Nullable lifecycle timestamps |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 2. `question_evaluations` (`QuestionEvaluation`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `evaluation_id` | `UUID` | `ForeignKey` -> `interview_evaluations.id` (`ON DELETE CASCADE`, indexed) |
| `interview_turn_id` | `UUID` | `OneToOneField` -> `interview_turns.id` (`ON DELETE CASCADE`); unique with `evaluation_id` (`question_eval_eval_turn_uniq`) |
| `turn_number` | `INTEGER` | Ordered question index |
| `question_text` / `question_type` / `topic` / `difficulty` | `TEXT` / `VARCHAR` | Turn context snapshot |
| `candidate_answer` | `TEXT` | Verbatim persisted candidate answer |
| `answer_status` | `VARCHAR(32)` | `answered`, `incomplete`, `unanswered`, `uncertain_transcript` |
| `overall_question_score` | `DOUBLE` | Nullable deterministic weighted score for the question |
| `scores` | `JSONB` | Dimension-level `{ score, applicable, reason }` entries |
| `strengths` / `weaknesses` / `missing_concepts` / `recommended_topics` | `JSONB` | Structured per-turn feedback arrays |
| `factual_errors` | `JSONB` | List of `{ claim, correction }` objects |
| `suggested_answer` | `TEXT` | Stronger grounded example answer |
| `evidence` | `JSONB` | Grounded transcript excerpts verified against `candidate_answer` |
| `confidence` / `is_uncertain` / `uncertainty_reason` | `DOUBLE` / `BOOLEAN` / `TEXT` | Transcript & evaluation certainty indicators |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

### 3. `improvement_plans` (`ImprovementPlan`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key |
| `evaluation_id` | `UUID` | `OneToOneField` -> `interview_evaluations.id` (`ON DELETE CASCADE`) |
| `user_id` | `UUID` | `ForeignKey` -> `users.id` (`ON DELETE CASCADE`, indexed) |
| `items` | `JSONB` | Prioritized items (`topic`, `reason`, `related_question`, `turn_number`, `observed_weakness`, `learning_objectives`, `study_activity`, `practice_exercise`, `priority`, `estimated_minutes`, `success_criteria`) |
| `recommended_focus` | `JSONB` | Top priority topic list |
| `estimated_total_minutes` | `INTEGER` | Sum of study minutes across normalized items |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Audit timestamps |

---

## Phase 6 Tables (`apps.placements`)

- **`placement_companies` (`Company`)**: Catalogue company profiles (`name`, `slug`, `industry`, `company_category`, `official_website`, `is_active`).
- **`placement_company_roles` (`CompanyRole`)**: Company job tracks (`title`, `experience_level`, `required_skills`, `technical_topics`, `aptitude_requirements`, `interview_focus_areas`), unique `(company, slug)`.
- **`placement_recruitment_templates` (`CompanyRecruitmentTemplate`)**: Versioned (`(company, role, version)` unique) recruitment patterns with `source_type`, `source_reference`, `verification_status`, `last_verified_at`, `affiliation_disclaimer`, and `eligibility_criteria`.
- **`placement_round_templates` (`RecruitmentRoundTemplate`)**: Round specs (`round_number`, `round_type`, `duration_minutes`, `question_count`, `max_marks`, `passing_percentage`, `negative_marking_ratio`, `day_offset`, `result_delay_minutes`).
- **`placement_drives` (`PlacementDrive`)**: Candidate-owned simulations freezing `template_snapshot`, `schedule_mode`, `eligibility_status`, `simulated_clock_offset_minutes`, and `final_outcome`, with conditional unique constraint `placement_drive_active_uniq`.
- **`placement_registrations` (`PlacementRegistration`)**: Registration confirmation and eligibility snapshot linked 1:1 to `PlacementDrive`.
- **`placement_rounds` (`PlacementRound`)**: Drive rounds (`status`, UTC schedule timestamps, optional 1:1 link `interview_session_id` to `interview_sessions`).
- **`placement_assessment_questions` (`AssessmentQuestion`)**: Original practice question bank (`mcq`, `multiple_select`, `numerical`, `short_answer`, `code_output`, `sql_query`, `conceptual`, `coding_problem`).
- **`placement_assessment_attempts` (`AssessmentAttempt`)** & **`placement_assessment_answers` (`AssessmentAnswer`)**: Server-timed assessment sessions and candidate answers.
- **`placement_coding_submissions` (`CodingSubmission`)**: Persisted code submissions and sandbox execution status (`execution_unavailable` when isolated sandbox absent).
- **`placement_round_results` (`PlacementRoundResult`)**: Backend-graded scores, negative marking deductions, qualification verdict, and `announced_at` gate.
- **`placement_final_reports` (`PlacementFinalReport`)**: Final simulation summary (`outcome`, category averages, preparation plan, next simulation suggestion, disclaimer).
- **`placement_audit_events` (`PlacementAuditEvent`)**: Audit log for drive transitions and admin mutations.

---

## Phase 7 Tables (`apps.proctoring`)

- **`proctoring_policies` (`ProctoringPolicy`)**: Versioned integrity policies (`require_consent`, `require_camera`, `require_microphone`, `require_fullscreen`, `allow_browser_only_fallback`, `sensitivity`, `store_evidence_snapshots=False`, `retention_days`, `event_weights`, `warning_thresholds`).
- **`proctoring_sessions` (`ProctoringSession`)**: Reusable session linked to `interview_session` or `placement_round` (+ `placement_drive`) with conditional uniqueness constraints (`proctoring_active_interview_uniq`, `proctoring_active_placement_round_uniq`), sensor/fullscreen status fields, `risk_score`, `risk_level`, `review_status`, and `retain_until` / `retention_purged_at`.
- **`proctoring_consents` (`ProctoringConsent`)**: Informed consent snapshot (`accepted`, `disclosed_sensors`, `disclosed_local_processing`, `disclosed_transmitted_data`, `retention_days`).
- **`proctoring_events` (`ProctoringEvent`)**: Structured telemetry events (`event_type`, `category`, `classification`, `detection_source`, `verification_status`, `severity`, `confidence`, `duration_ms`, `is_duplicate_suppressed`, `weight_applied`, `warning_triggered`, `review_state`) with unique idempotency constraint `proctoring_event_client_id_uniq`.
- **`proctoring_risk_snapshots` (`ProctoringRiskSnapshot`)**: Audit history of server risk recalculations.
- **`proctoring_reviews` (`ProctoringReview`)**: Human review status separating `candidate_summary_note` from `private_admin_notes`.
- **`proctoring_appeals` (`ProctoringAppeal`)**: Candidate-submitted appeals with `reason_category`, written `explanation`, and admin `resolution_note` (separate from `private_admin_notes`).
- **`proctoring_audit_logs` (`ProctoringAuditLog`)**: Immutable log of session lifecycle, consent, admin resolutions, appeal decisions, and retention purges.

---

## Phase 8 Tables (`apps.users` updates & `apps.saas`)

- **`users` updates (`User`)** & **`user_account_deletion_requests` (`AccountDeletionRequest`)**: Added RBAC `role`, `suspended_at`, `suspended_reason`, `suspended_by`, and candidate-submitted GDPR account deletion queue.
- **`saas_subscription_plans` (`SubscriptionPlan`)**: Configurable tiers (`free`, `pro`, `premium`) with monthly limits (`interviews_limit_monthly`, `resumes_limit_monthly`, `evaluations_limit_monthly`, `placements_limit_monthly`, `ai_requests_limit_monthly`) and `feature_flags`.
- **`saas_subscriptions` (`Subscription`)**: One-to-one user entitlement tracking `billing_interval`, `status`, `current_period_start`, `current_period_end`, and `cancel_at_period_end`.
- **`saas_subscription_usage` (`SubscriptionUsage`)** & **`saas_usage_transactions` (`UsageTransaction`)**: Row-locked monthly counters (`*_used`, `*_reserved`) paired with atomic `reserve` / `commit` / `release` ledger rows and idempotency keys.
- **`saas_payment_transactions` (`PaymentTransaction`)** & **`saas_billing_events` (`BillingEvent`)**: Gateway-agnostic payment records and idempotent `(provider_name, external_event_id)` webhook logs.
- **`saas_ai_usage_logs` (`AIUsageLog`)**: Inference telemetry tracking latency, `provider` vs `estimated` vs `unavailable` token provenance, local `$0.00` vs estimated compute cost, and process memory.
- **`saas_platform_settings` (`PlatformSetting`)**: Runtime configuration (`registration_enabled`, `maintenance_mode`, `usage_enforcement_enabled`).
- **`saas_notifications` (`Notification`)**: Persistent in-app notifications & email delivery status ledger.
- **`saas_platform_audit_logs` (`PlatformAuditLog`)**: Immutable audit log for sensitive RBAC, user status, billing, setting, and backup operations.
- **`saas_database_backup_records` (`DatabaseBackupRecord`)**: Tracks `pg_dump` archives, byte size, SHA-256 checksums, and verification status.
- **`saas_platform_error_logs` (`PlatformErrorLog`)**: Sanitized 5xx error logs correlated via `X-Correlation-ID`.
