from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.proctoring.models import ProctoringEvent, ProctoringRiskSnapshot, ProctoringSession
from apps.proctoring.services.evidence_service import (
    PrivacyPolicyViolationError,
    sanitize_event_metadata,
)
from apps.proctoring.services.policy_seed import DEFAULT_EVENT_WEIGHTS
from apps.proctoring.services.risk_engine import (
    compute_event_weight,
    get_event_spec,
    recalculate_session_risk,
)
from apps.proctoring.services.session_service import ProctoringStateError


class EventValidationError(ValueError):
    """Raised on malformed event types, out-of-range metrics, or privacy violations."""


def ingest_proctoring_events(
    *,
    session: ProctoringSession,
    user,
    events_payload: list[dict[str, Any]],
) -> dict[str, Any]:
    """Validate, deduplicate, persist, and risk-score a batch of browser/CV/audio events."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")

    max_batch = getattr(settings, "PROCTORING_MAX_EVENT_BATCH", 25)
    if not isinstance(events_payload, list) or len(events_payload) == 0:
        raise EventValidationError("At least one event is required.")
    if len(events_payload) > max_batch:
        raise EventValidationError(f"Event batch cannot exceed {max_batch} items.")

    with transaction.atomic():
        session = ProctoringSession.objects.select_for_update(of=("self",)).get(id=session.id)
        if session.consent_status != ProctoringSession.ConsentStatus.ACCEPTED:
            raise ProctoringStateError(
                "Monitoring events cannot be ingested before explicit candidate consent."
            )
        if session.status in {
            ProctoringSession.Status.COMPLETED,
            ProctoringSession.Status.ABORTED,
            ProctoringSession.Status.EXPIRED,
        }:
            raise ProctoringStateError(
                f"Cannot ingest events for terminal proctoring session ({session.status})."
            )

        max_seq = (
            session.events.aggregate(max_seq=Max("sequence_number")).get("max_seq") or 0
        )
        cfg = session.monitoring_config or {}
        weights_cfg = cfg.get("event_weights") or DEFAULT_EVENT_WEIGHTS
        sensitivity = cfg.get("sensitivity") or session.policy.sensitivity
        allow_snapshots = bool(cfg.get("store_evidence_snapshots", False))

        created_events: list[ProctoringEvent] = []
        skipped_duplicates = 0

        for item in events_payload:
            event_type = str(item.get("event_type", "")).strip()
            spec = get_event_spec(event_type)
            if spec is None:
                raise EventValidationError(f"Unsupported event_type '{event_type}'.")

            client_event_id = str(item.get("client_event_id") or "").strip()[:64]
            if client_event_id and session.events.filter(client_event_id=client_event_id).exists():
                skipped_duplicates += 1
                continue

            try:
                confidence = float(item.get("confidence", 1.0))
            except (TypeError, ValueError) as exc:
                raise EventValidationError("confidence must be a number.") from exc
            if confidence < 0.0 or confidence > 1.0:
                raise EventValidationError("confidence must be between 0.0 and 1.0.")

            try:
                duration_ms = int(item.get("duration_ms", 0))
            except (TypeError, ValueError) as exc:
                raise EventValidationError("duration_ms must be an integer.") from exc
            if duration_ms < 0 or duration_ms > 86_400_000:
                raise EventValidationError("duration_ms out of acceptable bounds.")

            verification_status = str(item.get("verification_status", "confirmed")).strip()
            if verification_status not in {
                ProctoringEvent.VerificationStatus.CONFIRMED,
                ProctoringEvent.VerificationStatus.UNCERTAIN,
                ProctoringEvent.VerificationStatus.UNAVAILABLE,
            }:
                verification_status = ProctoringEvent.VerificationStatus.CONFIRMED

            raw_occ = item.get("occurred_at")
            occurred_at = timezone.now()
            if isinstance(raw_occ, str) and raw_occ.strip():
                parsed = parse_datetime(raw_occ)
                if parsed is not None:
                    occurred_at = (
                        timezone.make_aware(parsed, timezone.utc)
                        if timezone.is_naive(parsed)
                        else parsed
                    )

            try:
                sanitized_meta = sanitize_event_metadata(
                    item.get("metadata"),
                    allow_evidence_snapshots=allow_snapshots,
                )
            except PrivacyPolicyViolationError as exc:
                raise EventValidationError(str(exc)) from exc

            # Cooldown deduplication against recent identical non-suppressed events
            cooldown_sec = int((weights_cfg.get(event_type) or {}).get("cooldown_seconds", 10))
            recent_duplicate = False
            if cooldown_sec > 0:
                cutoff = occurred_at - timedelta(seconds=cooldown_sec)
                recent_duplicate = session.events.filter(
                    event_type=event_type,
                    is_duplicate_suppressed=False,
                    occurred_at__gte=cutoff,
                    occurred_at__lte=occurred_at + timedelta(seconds=2),
                ).exists()

            max_seq += 1
            ev = ProctoringEvent(
                session=session,
                user=user,
                event_type=event_type,
                category=spec["category"],
                classification=spec["classification"],
                detection_source=str(
                    item.get("detection_source") or spec["default_source"]
                )[:48],
                verification_status=verification_status,
                severity=str(item.get("severity") or spec["severity"]),
                confidence=round(confidence, 4),
                duration_ms=duration_ms,
                occurred_at=occurred_at,
                sequence_number=max_seq,
                client_event_id=client_event_id,
                is_duplicate_suppressed=recent_duplicate,
                related_assessment_label=(
                    str(item.get("related_assessment_label") or session.assessment_type)[:150]
                ),
                metadata=sanitized_meta,
            )
            if ev.severity not in {
                ProctoringEvent.Severity.INFO,
                ProctoringEvent.Severity.LOW,
                ProctoringEvent.Severity.MEDIUM,
                ProctoringEvent.Severity.HIGH,
            }:
                ev.severity = spec["severity"]

            ev.weight_applied = compute_event_weight(ev, weights_cfg, sensitivity)
            ev.save()
            created_events.append(ev)

            # Reflect hardware/fullscreen status cleanly on parent session
            if event_type == "fullscreen_entered":
                session.fullscreen_status = ProctoringSession.FullscreenStatus.ENTERED
            elif event_type == "fullscreen_exited":
                session.fullscreen_status = ProctoringSession.FullscreenStatus.EXITED
            elif event_type == "camera_disconnected":
                session.camera_permission = ProctoringSession.DevicePermissionStatus.DISCONNECTED
            elif event_type == "mic_disconnected":
                session.microphone_permission = ProctoringSession.DevicePermissionStatus.DISCONNECTED
            elif event_type == "vision_unavailable":
                session.vision_model_status = ProctoringSession.MonitorCapabilityStatus.UNAVAILABLE
            elif event_type == "audio_monitor_unavailable":
                session.audio_monitor_status = ProctoringSession.MonitorCapabilityStatus.UNAVAILABLE

        risk = recalculate_session_risk(session)
        warning_triggered = False
        warning_message = ""
        warning_level = risk.recommended_warning_level

        if any(
            ev.classification == ProctoringEvent.Classification.BEHAVIORAL
            and not ev.is_duplicate_suppressed
            for ev in created_events
        ) and warning_level:
            warning_triggered = True
            session.warning_count += 1
            for ev in created_events:
                if (
                    ev.classification == ProctoringEvent.Classification.BEHAVIORAL
                    and not ev.is_duplicate_suppressed
                ):
                    ev.warning_triggered = True
                    ev.warning_level = warning_level
                    ev.save(update_fields=["warning_triggered", "warning_level", "updated_at"])

            if warning_level == "human_review":
                warning_message = (
                    "Multiple independent integrity indicators were recorded. Your assessment has "
                    "been marked for human review; please stay in fullscreen and focused on this tab."
                )
            elif warning_level == "elevated":
                warning_message = (
                    "Repeated focus/integrity alerts detected. Keep your browser focused and fullscreen active."
                )
            else:
                warning_message = (
                    "Integrity notice: please keep fullscreen active and remain within the assessment window."
                )

        session.risk_score = risk.risk_score
        session.risk_level = risk.risk_level
        session.technical_issue_count = risk.technical_issue_count
        session.behavioral_event_count = risk.behavioral_event_count
        session.risk_explanation = {
            "category_scores": risk.category_scores,
            "independent_categories": risk.independent_categories,
            "explanation": risk.explanation,
            "disclaimer": risk.disclaimer,
        }
        if risk.needs_human_review and session.review_status == ProctoringSession.ReviewStatus.NOT_REQUIRED:
            session.review_status = ProctoringSession.ReviewStatus.PENDING_REVIEW
        if risk.auto_pause_recommended and session.status == ProctoringSession.Status.ACTIVE:
            session.status = ProctoringSession.Status.PAUSED
        session.save()

        if created_events:
            ProctoringRiskSnapshot.objects.create(
                session=session,
                risk_score=risk.risk_score,
                risk_level=risk.risk_level,
                category_scores=risk.category_scores,
                explanation=risk.explanation,
                trigger_event=created_events[-1],
            )

        return {
            "created_count": len(created_events),
            "skipped_duplicates": skipped_duplicates,
            "created_events": created_events,
            "risk_score": risk.risk_score,
            "risk_level": risk.risk_level,
            "review_status": session.review_status,
            "session_status": session.status,
            "warning_triggered": warning_triggered,
            "warning_level": warning_level,
            "warning_message": warning_message,
            "auto_paused": risk.auto_pause_recommended,
        }
