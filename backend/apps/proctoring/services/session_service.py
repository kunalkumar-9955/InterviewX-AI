from datetime import timedelta
from typing import Any

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.interviews.models import InterviewSession
from apps.placements.models import PlacementRound
from apps.proctoring.models import (
    ProctoringAuditLog,
    ProctoringConsent,
    ProctoringReview,
    ProctoringSession,
)
from apps.proctoring.services.policy_seed import get_policy_by_code_or_default
from apps.proctoring.services.risk_engine import recalculate_session_risk

NON_TERMINAL_STATUSES = {
    ProctoringSession.Status.AWAITING_CONSENT,
    ProctoringSession.Status.PREFLIGHT,
    ProctoringSession.Status.ACTIVE,
    ProctoringSession.Status.PAUSED,
}


class ProctoringStateError(ValueError):
    """Raised when an invalid state transition or pre-condition violation is requested."""


def _build_monitoring_config(policy) -> dict[str, Any]:
    return {
        "policy_code": policy.code,
        "policy_name": policy.name,
        "policy_version": policy.version,
        "require_consent": policy.require_consent,
        "require_camera": policy.require_camera,
        "require_microphone": policy.require_microphone,
        "require_fullscreen": policy.require_fullscreen,
        "allow_browser_only_fallback": policy.allow_browser_only_fallback,
        "sensitivity": policy.sensitivity,
        "auto_pause_on_high_risk": policy.auto_pause_on_high_risk,
        "store_evidence_snapshots": policy.store_evidence_snapshots,
        "retention_days": policy.retention_days,
        "event_weights": policy.event_weights,
        "warning_thresholds": policy.warning_thresholds,
    }


def create_or_get_proctoring_session(
    *,
    user,
    assessment_type: str,
    interview_session_id=None,
    placement_round_id=None,
    policy_code: str | None = None,
    browser_capabilities: dict[str, Any] | None = None,
) -> ProctoringSession:
    """Create (or return existing active) ProctoringSession after verifying strict ownership."""
    if not interview_session_id and not placement_round_id:
        raise ProctoringStateError(
            "An owned interview_session_id or placement_round_id is required."
        )

    interview_session = None
    placement_round = None
    placement_drive = None

    if interview_session_id:
        interview_session = get_object_or_404(
            InterviewSession, id=interview_session_id, user=user
        )
    if placement_round_id:
        placement_round = get_object_or_404(
            PlacementRound.objects.select_related("drive"),
            id=placement_round_id,
            drive__user=user,
        )
        placement_drive = placement_round.drive

    policy = get_policy_by_code_or_default(policy_code, assessment_type=assessment_type)

    with transaction.atomic():
        if interview_session is not None:
            existing = ProctoringSession.objects.filter(
                interview_session=interview_session,
                status__in=NON_TERMINAL_STATUSES,
            ).first()
            if existing:
                return existing

        if placement_round is not None:
            existing = ProctoringSession.objects.filter(
                placement_round=placement_round,
                status__in=NON_TERMINAL_STATUSES,
            ).first()
            if existing:
                return existing

        session = ProctoringSession(
            user=user,
            policy=policy,
            assessment_type=assessment_type,
            interview_session=interview_session,
            placement_drive=placement_drive,
            placement_round=placement_round,
            status=ProctoringSession.Status.AWAITING_CONSENT,
            consent_status=ProctoringSession.ConsentStatus.PENDING,
            monitoring_config=_build_monitoring_config(policy),
            browser_capabilities=browser_capabilities or {},
            retention_policy_days=policy.retention_days,
        )
        session.full_clean()
        session.save()

        ProctoringAuditLog.objects.create(
            session=session,
            actor=user,
            action="proctoring.session_created",
            target_type="ProctoringSession",
            target_id=str(session.id),
            details={"assessment_type": assessment_type, "policy_code": policy.code},
        )
        return session


def record_consent(
    *,
    session: ProctoringSession,
    user,
    accepted: bool,
    client_user_agent: str = "",
) -> ProctoringSession:
    """Persist informed consent decision and transition status accordingly."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")

    with transaction.atomic():
        session = ProctoringSession.objects.select_for_update(of=("self",)).get(id=session.id)
        if session.status in {
            ProctoringSession.Status.COMPLETED,
            ProctoringSession.Status.EXPIRED,
        }:
            raise ProctoringStateError("Cannot modify consent on a completed session.")

        disclosed_sensors = ["browser_visibility_and_fullscreen"]
        if session.policy.require_camera or session.assessment_type in {
            "standalone_interview",
            "placement_interview",
            "aptitude",
            "technical_test",
            "coding",
        }:
            disclosed_sensors.append("optional_or_required_camera_local_vision")
        if session.policy.require_microphone or session.assessment_type in {
            "standalone_interview",
            "placement_interview",
        }:
            disclosed_sensors.append("microphone_local_vad")

        ProctoringConsent.objects.update_or_create(
            session=session,
            defaults={
                "user": user,
                "accepted": bool(accepted),
                "policy_version": session.policy.version,
                "disclosed_sensors": disclosed_sensors,
                "disclosed_local_processing": (
                    "Camera face-presence and microphone audio activity checks execute locally in "
                    "your browser using MediaPipe Tasks Vision and Web Audio API."
                ),
                "disclosed_transmitted_data": (
                    "Structured integrity indicator timestamps, confidence scores, duration metrics, "
                    "and browser focus/fullscreen events only. No raw camera frames or continuous "
                    "audio recordings are transmitted."
                ),
                "evidence_storage_enabled": bool(session.policy.store_evidence_snapshots),
                "retention_days": session.retention_policy_days,
                "consent_text_snapshot": session.policy.disclosure_summary,
                "consented_at": timezone.now(),
                "client_user_agent": (client_user_agent or "")[:255],
            },
        )

        if accepted:
            session.consent_status = ProctoringSession.ConsentStatus.ACCEPTED
            if session.status == ProctoringSession.Status.AWAITING_CONSENT:
                session.status = ProctoringSession.Status.PREFLIGHT
            action = "proctoring.consent_accepted"
        else:
            session.consent_status = ProctoringSession.ConsentStatus.DECLINED
            session.status = ProctoringSession.Status.ABORTED
            session.ended_at = timezone.now()
            action = "proctoring.consent_declined"

        session.save()
        ProctoringAuditLog.objects.create(
            session=session,
            actor=user,
            action=action,
            target_type="ProctoringConsent",
            target_id=str(session.id),
            details={"accepted": bool(accepted), "policy_version": session.policy.version},
        )
        return session


def update_preflight_and_start(
    *,
    session: ProctoringSession,
    user,
    camera_permission: str | None = None,
    microphone_permission: str | None = None,
    fullscreen_status: str | None = None,
    vision_model_status: str | None = None,
    audio_monitor_status: str | None = None,
    browser_capabilities: dict[str, Any] | None = None,
    start_monitoring: bool = False,
) -> ProctoringSession:
    """Update preflight hardware checks and optionally activate proctoring monitoring."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")

    with transaction.atomic():
        session = ProctoringSession.objects.select_for_update(of=("self",)).get(id=session.id)
        if camera_permission:
            session.camera_permission = camera_permission
        if microphone_permission:
            session.microphone_permission = microphone_permission
        if fullscreen_status:
            session.fullscreen_status = fullscreen_status
        if vision_model_status:
            session.vision_model_status = vision_model_status
        if audio_monitor_status:
            session.audio_monitor_status = audio_monitor_status
        if browser_capabilities is not None:
            session.browser_capabilities = browser_capabilities

        if start_monitoring:
            cfg = session.monitoring_config or {}
            if cfg.get("require_consent", True) and session.consent_status != ProctoringSession.ConsentStatus.ACCEPTED:
                raise ProctoringStateError(
                    "Explicit candidate consent is required before starting monitoring."
                )

            allow_fallback = bool(cfg.get("allow_browser_only_fallback", True))
            if (
                cfg.get("require_camera", False)
                and not allow_fallback
                and session.camera_permission != ProctoringSession.DevicePermissionStatus.GRANTED
            ):
                raise ProctoringStateError(
                    "Camera access is required by this assessment policy and fallback is disabled."
                )
            if (
                cfg.get("require_microphone", False)
                and not allow_fallback
                and session.microphone_permission != ProctoringSession.DevicePermissionStatus.GRANTED
            ):
                raise ProctoringStateError(
                    "Microphone access is required by this assessment policy and fallback is disabled."
                )

            session.status = ProctoringSession.Status.ACTIVE
            session.started_at = session.started_at or timezone.now()

        session.save()
        if start_monitoring:
            ProctoringAuditLog.objects.create(
                session=session,
                actor=user,
                action="proctoring.monitoring_started",
                target_type="ProctoringSession",
                target_id=str(session.id),
                details={
                    "camera_permission": session.camera_permission,
                    "microphone_permission": session.microphone_permission,
                    "vision_model_status": session.vision_model_status,
                },
            )
        return session


def serialize_compact_proctoring_summary(session: ProctoringSession | None) -> dict[str, Any] | None:
    if session is None:
        return None
    return {
        "id": str(session.id),
        "status": session.status,
        "consent_status": session.consent_status,
        "policy_code": session.policy.code if session.policy_id else "",
        "risk_score": session.risk_score,
        "risk_level": session.risk_level,
        "review_status": session.review_status,
        "behavioral_event_count": session.behavioral_event_count,
        "technical_issue_count": session.technical_issue_count,
    }


def complete_proctoring_session(*, session: ProctoringSession, user) -> ProctoringSession:
    """Finalize monitoring, calculate authoritative final risk, set retention, and queue review if needed."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")

    with transaction.atomic():
        session = ProctoringSession.objects.select_for_update(of=("self",)).get(id=session.id)
        if session.status == ProctoringSession.Status.COMPLETED:
            return session
        if session.status in {
            ProctoringSession.Status.AWAITING_CONSENT,
            ProctoringSession.Status.ABORTED,
        }:
            session.ended_at = session.ended_at or timezone.now()
            session.save(update_fields=["ended_at", "updated_at"])
            return session

        risk = recalculate_session_risk(session)
        now = timezone.now()
        session.status = ProctoringSession.Status.COMPLETED
        session.ended_at = session.ended_at or now
        session.retain_until = now + timedelta(days=session.retention_policy_days)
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

        if risk.needs_human_review or risk.risk_level in {
            ProctoringSession.RiskLevel.ELEVATED,
            ProctoringSession.RiskLevel.HIGH,
            ProctoringSession.RiskLevel.NEEDS_HUMAN_REVIEW,
        }:
            if session.review_status == ProctoringSession.ReviewStatus.NOT_REQUIRED:
                session.review_status = ProctoringSession.ReviewStatus.PENDING_REVIEW
            ProctoringReview.objects.get_or_create(
                session=session,
                defaults={
                    "status": ProctoringSession.ReviewStatus.PENDING_REVIEW,
                    "candidate_summary_note": (
                        "Automated signals crossed threshold for routine human verification. "
                        "This is not a misconduct ruling."
                    ),
                },
            )

        session.save()
        ProctoringAuditLog.objects.create(
            session=session,
            actor=user,
            action="proctoring.session_completed",
            target_type="ProctoringSession",
            target_id=str(session.id),
            details={
                "risk_score": session.risk_score,
                "risk_level": session.risk_level,
                "review_status": session.review_status,
            },
        )
        return session
