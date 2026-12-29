# AI Evaluation, Scoring & Improvement Planning — InterviewX AI (Phase 5)

## Overview

Phase 5 adds `apps.evaluations`, a dedicated post-interview evaluation subsystem decoupled from live conversational turn generation (`apps.interviews`). Completed interviews automatically trigger a background evaluation job without blocking interview completion.

---

## Evaluation Pipeline

1. **Transcript Isolation (`transcript_analyzer.py`)**:
   - Reads ordered persisted `InterviewTurn` rows and final candidate `TranscriptSegment` rows (`speaker='candidate', is_final=True`).
   - Strictly excludes AI speech (`speaker='ai'`) and partial streaming speech (`is_final=False`).
   - Preserves verbatim candidate answers for display (`candidate_answer`) while sanitizing PII and neutralizing prompt-injection markers before AI inference.
   - Flags `unanswered`, `incomplete`, or low-confidence `uncertain_transcript` turns rather than inventing knowledge gaps.
2. **Question-Wise Evaluation (`answer_evaluator.py`)**:
   - Evaluates each answered turn independently against applicable rubric dimensions, question type, difficulty, and prior follow-up context via the shared `OllamaAIProvider` (`qwen3:4b`, `OLLAMA_THINK=False`).
   - Never assigns numeric scores to unanswered questions.
3. **Evidence Grounding (`evidence_extractor.py`)**:
   - Cross-checks proposed AI `evidence_quotes` against actual candidate answer text using normalized substring/keyword overlap (`>= 0.45`), discarding hallucinated claims.
4. **Deterministic Scoring Engine (`scoring_engine.py`)**:
   - Computes question scores (`compute_question_score`) and overall session score (`aggregate_evaluation_scores`) strictly in Python using validated category weights (never trusting an arbitrary overall score from the LLM).
   - Tracks `AI-Generated Estimate` score labels and separates `confidence` (`0.0–1.0`) from performance scores.
5. **Report & Learning Plan Synthesis (`feedback_generator.py`, `improvement_planner.py`)**:
   - Validates all `turn_number` references against real interview turns.
   - Deduplicates learning topics, assigns priorities (`high`, `medium`, `low`), attaches concrete practice exercises and success criteria, and calculates total study duration (`estimated_total_minutes`).
6. **Historical Trend Analytics (`report_builder.py`)**:
   - Compares only completed evaluations sharing the exact same `rubric_version` (`v1-technical`, `v1-hr`, `v1-behavioral`, `v1-mixed`).
   - Withholds score deltas and category trends when fewer than two compatible evaluations exist.

---

## Default Scoring Rubrics & Weights

All dimension weights are validated (`validate_rubric_weights`) to be non-negative and sum to **100%**. When a dimension does not apply to a specific question (for example `technical_accuracy` on an HR/Behavioral/Opening question), it is marked `applicable: false` (`score: null`) and weights are re-normalized across applicable dimensions.

| Dimension | Technical (`v1-technical`) | HR (`v1-hr`) | Behavioral (`v1-behavioral`) | Mixed (`v1-mixed`) |
| --- | --- | --- | --- | --- |
| Technical Accuracy | 30% | 0% (N/A) | 0% (N/A) | 25% |
| Conceptual Understanding | 20% | 10% | 0% (N/A) | 20% |
| Problem Solving | 20% | 10% | 30% | 20% |
| Practical Knowledge | 15% | 20% | 20% | 15% |
| Communication | 10% | 30% | 25% | 10% |
| Answer Relevance | 5% | 30% | 25% | 10% |

---

## Background Execution & Recovery

- Uses a bounded daemon `ThreadPoolExecutor(max_workers=2)` invoked via `transaction.on_commit(...)` after `end_interview_session` or evaluation trigger/retry requests (no Celery/Redis broker required).
- States: `pending` → `processing` → `completed` | `failed` | `needs_review`.
- Stale `processing` locks older than `300s` can be safely recovered via `POST /api/v1/evaluations/{id}/retry/`.
- Unanswered sessions or sessions where all answers are flagged `uncertain_transcript` transition cleanly to `needs_review`.

---

## Known Limitations

- Scores are explicitly labeled **AI-Generated Estimate** derived from `qwen3:4b` inference grounded in persisted transcripts; they are decision-support practice indicators, not authoritative hiring decisions.
- Because evaluation relies on local single-host `ThreadPoolExecutor` threads rather than a distributed task queue, restarting Daphne mid-evaluation marks the in-flight `processing` job stale until retried (automatically unlocked after `300s`).
- Historical trend comparisons intentionally withhold cross-rubric deltas (`v1-hr` vs `v1-technical`) to avoid misleading comparisons across incompatible scoring weights.
