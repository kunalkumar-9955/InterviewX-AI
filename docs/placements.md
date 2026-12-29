# Company Placement Drive Simulator — InterviewX AI (Phase 6)

## Overview

Phase 6 adds `apps.placements`, a configurable multi-round recruitment drive simulation system covering company templates, role selection, eligibility checks, timed objective/subjective assessments, isolated coding sandbox interfaces, live Phase 3–5 interview round integration, scheduled result releases, and final placement reports.

---

## Key Capabilities

1. **Company Catalogue & Versioned Templates**:
   - Seeded idempotently via `python manage.py seed_placement_catalogue` (or automatically on first catalogue query) with 11 representative companies (`TCS`, `Infosys`, `Wipro`, `Accenture`, `Cognizant`, `Capgemini`, `HCLTech`, `Tech Mahindra`, `Amazon`, `Microsoft`, `Google`) and distinct job roles (`Software Engineer`, `Full Stack Developer`, `Backend Developer`, `Frontend Developer`, `Python Developer`, `Java Developer`, `Data Analyst`, `Data Scientist`, `Machine Learning Engineer`, `AI Engineer`, `Cloud Engineer`, `DevOps Engineer`, `QA Engineer`).
   - Creating a `PlacementDrive` freezes a complete `template_snapshot` and `template_version` so subsequent admin template updates (`v2.0.0`) never corrupt ongoing or historical drives.
2. **Eligibility Checker**:
   - Evaluates `degree`, `branch`, `graduation_year`, `cgpa` / `percentage`, `active_backlogs`, `experience_years`, and `skills` (using candidate input plus optional Phase 2 resume skills).
   - Never invents missing facts; distinguishes `eligible`, `ineligible`, and `unknown` while supporting practice simulations with explicit labeling.
3. **Schedule Modes & Result Announcement Gating**:
   - `accelerated_practice`: Consecutive rounds with immediate result availability.
   - `multi_day_simulation`: UTC round windows and delayed result releases (`result_pending` until effective simulation clock passes `result_release_at`), testable via `/api/v1/placements/drives/{drive_id}/advance-clock/`.
   - `custom_schedule`: Explicit custom round start/end/release timestamps.
4. **Assessments & Coding Sandbox Honesty**:
   - **Aptitude (`quantitative`, `logical_reasoning`, `verbal`)** and **Technical (`dsa`, `python`, `java`, `javascript`, `sql`, `dbms`, `operating_systems`, `computer_networks`, `oop`, `web_development`, `django`, `react`, `machine_learning`, `ai_fundamentals`, `cloud_devops`)**: Original practice questions in `mcq`, `multiple_select`, `numerical`, `code_output`, `sql_query`, `short_answer`, and `conceptual` formats with server-enforced timers, negative marking, section thresholds, and auto-submit on expiry.
   - **Coding Assessment**: Full problem statement, constraints, visible examples, language selector, and `CodingSubmission` persistence; `DisabledSandboxCodeExecutionProvider` explicitly marks execution `execution_unavailable` unless an isolated container sandbox (Docker/Firecracker) is configured. Never simulates test passes or runs candidate code inside the Django process.
5. **Phase 3–5 Interview & Evaluation Integration**:
   - `technical_interview`, `managerial_interview`, and `hr_interview` rounds instantiate linked `InterviewSession` records (`placement_round.interview_session`) executed inside `/interviews/[sessionId]` and scored via Phase 5 `InterviewEvaluation` (`v1-technical` vs `v1-behavioral` vs `v1-hr` rubrics) without code duplication.
