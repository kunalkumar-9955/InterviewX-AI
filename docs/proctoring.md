# InterviewX AI — Phase 7: Intelligent Proctoring & Privacy Policy

## 1. Design Philosophy
InterviewX AI implements a **reusable, privacy-first assessment integrity engine** across:
- Standalone AI interviews (`/interviews/[id]`)
- Company placement assessment rounds (`/placements/[driveId]/round/[roundId]`: Aptitude, Technical, Coding, and Interview rounds)

**Core Ethical & Legal Safeguards:**
- **Indicators are never proof of cheating.** Every automated event is contextual evidence for human review.
- **No automatic guilt verdicts, bans, or disqualifications.** Technical interruptions (camera disconnection, microphone loss, WebGL/WASM unavailability) carry **0.0** risk weight.
- **No raw media capture by default.** `store_evidence_snapshots=False` on all default policies; inline base64 images, screenshots, video blobs, and PCM bytes are rejected server-side (`PrivacyPolicyViolationError`).
- **No biometric identification.** Face presence & head-pose geometry operate strictly inside the candidate's browser via `@mediapipe/tasks-vision` `FaceLandmarker` without facial recognition or demographic inference.

---

## 2. Policies & Configuration

Seeded policies (`python manage.py seed_proctoring_policies`):

| Policy Code | Consent | Camera | Microphone | Fullscreen | Browser-Only Fallback | Auto-Pause High Risk | Retention |
|---|---|---|---|---|---|---|---|
| `standard-integrity` | Required | Optional | Optional | Required | Allowed | No | 30 days |
| `voice-interview-standard` | Required | Optional | Required (shared) | Required | Allowed | No | 30 days |
| `strict-camera-mic` | Required | Required | Required | Required | Disabled | Optional (`True`) | 30 days |

---

## 3. Server-Side Risk Scoring Methodology

Clients never calculate authoritative risk scores. The backend (`apps/proctoring/services/risk_engine.py`) recomputes risk deterministically on every batch/review mutation:

1. **Classification Gate**: Only `behavioral_indicator` events with `confidence > 0` and non-`unavailable` verification contribute weight. `technical_issue`, `lifecycle`, and `informational` events contribute `0.0`.
2. **Deduplication & Cooldown**:
   - Identical `client_event_id` values are skipped cleanly.
   - Events repeating within their policy `cooldown_seconds` window are saved with `is_duplicate_suppressed=True` and contribute `0.0` weight.
3. **Weighted Calculation**:
   `weight = base_weight * clamp(confidence, 0.25..1.0) * verification_factor * (1 + min(0.5, duration_sec / 20)) * sensitivity_multiplier`
   - `uncertain` verification applies `0.55x` factor.
   - `sensitivity`: `low=0.75`, `balanced=1.0`, `strict=1.25`.
   - Total `risk_score` caps at `100.0`.
4. **Escalation & Warnings**:
   - First confirmed behavioral event -> `gentle` non-blocking warning.
   - Repeated behavioral indicators -> `elevated` warning.
   - Multiple independent high-confidence categories (`>= 2` categories & `risk_score >= 50`, or `risk_score >= 70`) -> `risk_level = needs_human_review` and creates a `ProctoringReview` queue item.

---

## 4. Data Retention & Candidate Rights

- `retain_until` is computed at session completion (`ended_at + retention_policy_days`).
- Expired non-held sessions are purged via `python manage.py purge_expired_proctoring_records`, redacting variable `metadata`, `browser_capabilities`, and `client_user_agent`, while keeping immutable `ProctoringAuditLog` entries.
- Candidates can inspect their timeline, submit appeals (`POST /api/v1/proctoring/sessions/{id}/appeals/`), or request self-deletion (`DELETE /api/v1/proctoring/sessions/{id}/telemetry/`) once any active review concludes.
- Staff reviewers use `/admin/proctoring` (`IsProctoringAdmin`), where `private_admin_notes` remain strictly isolated from candidate APIs.
