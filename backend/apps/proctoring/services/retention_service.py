from django.db import transaction
from django.utils import timezone

from apps.proctoring.models import (
    ProctoringAuditLog,
    ProctoringConsent,
    ProctoringSession,
)


def purge_expired_proctoring_records(*, actor=None, dry_run: bool = False) -> dict[str, int]:
    """Enforce retention policy by redacting expired event metadata and marking sessions purged."""
    now = timezone.now()
    eligible = ProctoringSession.objects.filter(
        retain_until__isnull=False,
        retain_until__lte=now,
        retention_purged_at__isnull=True,
    ).exclude(
        review_status__in=[
            ProctoringSession.ReviewStatus.PENDING_REVIEW,
            ProctoringSession.ReviewStatus.UNDER_REVIEW,
        ]
    )

    sessions_purged = 0
    events_scrubbed = 0

    if dry_run:
        return {
            "eligible_sessions": eligible.count(),
            "sessions_purged": 0,
            "events_scrubbed": 0,
        }

    for session in eligible:
        with transaction.atomic():
            scrubbed = session.events.exclude(metadata={}).update(metadata={})
            ProctoringConsent.objects.filter(session=session).update(client_user_agent="")
            session.browser_capabilities = {}
            session.retention_purged_at = now
            session.save(update_fields=["browser_capabilities", "retention_purged_at", "updated_at"])
            ProctoringAuditLog.objects.create(
                session=session,
                actor=actor,
                action="proctoring.retention_purged",
                target_type="ProctoringSession",
                target_id=str(session.id),
                details={"events_scrubbed": scrubbed},
            )
            sessions_purged += 1
            events_scrubbed += scrubbed

    return {
        "eligible_sessions": sessions_purged,
        "sessions_purged": sessions_purged,
        "events_scrubbed": events_scrubbed,
    }


def delete_candidate_session_telemetry(*, session: ProctoringSession, user) -> dict[str, int]:
    """Allow candidate retention deletion on completed sessions not under active human review."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")
    if session.status != ProctoringSession.Status.COMPLETED:
        raise ValueError("Only completed sessions can be purged on candidate request.")
    if session.review_status in {
        ProctoringSession.ReviewStatus.PENDING_REVIEW,
        ProctoringSession.ReviewStatus.UNDER_REVIEW,
    }:
        raise ValueError("Sessions currently pending administrative review cannot be self-purged.")

    with transaction.atomic():
        scrubbed = session.events.exclude(metadata={}).update(metadata={})
        ProctoringConsent.objects.filter(session=session).update(client_user_agent="")
        session.browser_capabilities = {}
        session.retention_purged_at = timezone.now()
        session.save(update_fields=["browser_capabilities", "retention_purged_at", "updated_at"])
        ProctoringAuditLog.objects.create(
            session=session,
            actor=user,
            action="proctoring.candidate_deletion_executed",
            target_type="ProctoringSession",
            target_id=str(session.id),
            details={"events_scrubbed": scrubbed},
        )
        return {"events_scrubbed": scrubbed}
