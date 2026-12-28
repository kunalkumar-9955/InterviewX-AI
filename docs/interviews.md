# Dynamic AI Interview Engine (Phase 3)

## Overview
The `apps.interviews` module implements a stateful, dynamic conversational AI interview engine backed by PostgreSQL (`InterviewSession`, `InterviewTurn`) and the shared pluggable `BaseAIProvider` interface (`OllamaAIProvider` verified live with `qwen3:4b`, `OLLAMA_THINK=False`).

---

## Modular Architecture (`backend/apps/interviews/services/`)

| Module | Responsibility |
| --- | --- |
| `interviewer_personas.py` | Defines personas (`friendly_hr`, `strict_hr`, `technical_interviewer`, `senior_engineer`) and interview-type guidance (`hr`, `technical`, `behavioral`, `mixed`). |
| `conversation_state.py` | Enforces valid session state transitions (`draft`, `active`, `paused`, `completed`, `cancelled`), computes `max_questions` from `duration_minutes`, initializes topic queues, and maintains a rolling `conversation_summary`. |
| `turn_policy.py` | Enforces follow-up caps, suppresses near-duplicate questions (`is_duplicate_question`), bounds difficulty transitions (`easy`, `medium`, `hard`), and defines JSON schemas for structured AI turn decisions. |
| `context_builder.py` | Builds bounded prompt contexts from resume facts (excluding `personal_info` and PII) and recent turns while wrapping untrusted candidate inputs in explicit delimiters. |
| `question_generator.py` | Generates persona- and resume-grounded opening questions using `BaseAIProvider.chat_json`. |
| `response_generator.py` | Generates validated multi-turn interviewer responses (`acknowledge`, `clarify`, `probe`, `challenge`, `transition`, `explain`) and dynamic follow-up/next-topic questions. |
| `interview_evaluator.py` | Generates grounded post-interview evaluation summaries only after session completion (never exposed mid-interview). |
| `conversation_orchestrator.py` | Coordinates row-locked (`select_for_update`), idempotent (`answer_submission_id`), and recoverable turn execution so candidate answers are never lost if an AI call fails. |

---

## Configuration & Security Controls
- **Rate Limiting**: `InterviewStartView`, `InterviewAnswerView`, and `InterviewRetryTurnView` apply `InterviewAIThrottle` (`INTERVIEW_AI_RATE_LIMIT`, default `30/minute`).
- **Ownership**: `IsSessionOwner` plus `user=request.user` queryset filters prevent cross-user session access, and `InterviewCreateSerializer` rejects unowned or unextracted resumes.
- **Safety & Privacy**: `OLLAMA_THINK=False` suppresses raw Qwen3 thinking output, `internal_assessment` stays server-side during active interviews, and prompt-injection delimiters isolate resume/answer text from system instructions.
