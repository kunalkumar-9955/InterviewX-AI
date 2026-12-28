# Database Schema — InterviewX AI (Phase 1 & Phase 2)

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
