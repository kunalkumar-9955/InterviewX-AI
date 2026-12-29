from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.proctoring.models import (
    ProctoringAppeal,
    ProctoringAuditLog,
    ProctoringEvent,
    ProctoringReview,
    ProctoringSession,
)


def submit_appeal(
    *,
    session: ProctoringSession,
    user,
    explanation: str,
    reason_category: str = ProctoringAppeal.ReasonCategory.FALSE_POSITIVE,
    related_event_id=None,
) -> ProctoringAppeal:
    """Allow the owning candidate to file an appeal against a proctoring event or review status."""
    if session.user_id != user.id:
        raise PermissionError("Forbidden")

    related_event = None
    if related_event_id:
        related_event = get_object_or_404(
            ProctoringEvent, id=related_event_id, session=session
        )

    with transaction.atomic():
        appeal = ProctoringAppeal.objects.create(
            session=session,
            user=user,
            related_event=related_event,
            reason_category=reason_category,
            explanation=explanation.strip(),
            status=ProctoringAppeal.Status.SUBMITTED,
        )

        # Ensure a review record exists so administrators can triage the appeal in queue
        review, _ = ProctoringReview.objects.get_or_create(
            session=session,
            defaults={
                "status": ProctoringSession.ReviewStatus.PENDING_REVIEW,
                "candidate_summary_note": "Candidate submitted an appeal for review.",
            },
        )
        if session.review_status in {
            ProctoringSession.ReviewStatus.NOT_REQUIRED,
            ProctoringSession.ReviewStatus.NEEDS_MORE_INFO,
        }:
            session.review_status = ProctoringSession.ReviewStatus.PENDING_REVIEW
            session.save(update_fields=["review_status", "updated_at"])
        if review.status == ProctoringSession.ReviewStatus.NOT_REQUIRED:
            review.status = ProctoringSession.ReviewStatus.PENDING_REVIEW
            review.save(update_fields=["status", "updated_at"])

        ProctoringAuditLog.objects.create(
            session=session,
            actor=user,
            action="proctoring.appeal_submitted",
            target_type="ProctoringAppeal",
            target_id=str(appeal.id),
            details={
                "reason_category": reason_category,
                "related_event_id": str(related_event.id) if related_event else None,
            },
        )
        return appeal


def resolve_appeal(
    *,
    appeal_id,
    admin_user,
    status: str,
    resolution_note: str = "",
    private_admin_notes: str = "",
) -> ProctoringAppeal:
    """Resolve a candidate appeal from the admin review console with full audit logging."""
    with transaction.atomic():
        appeal = get_object_or_404(
            ProctoringAppeal.objects.select_for_update(of=("self",)).select_related("session"),
            id=appeal_id,
        )
        appeal.status = status
        if resolution_note:
            appeal.resolution_note = resolution_note
        if private_admin_notes:
            appeal.private_admin_notes = private_admin_notes
        appeal.reviewed_by = admin_user
        appeal.resolved_at = timezone.now()
        appeal.save()

        session = ProctoringSession.objects.select_for_update(of=("self",)).get(
            id=appeal.session_id
        )
        if status == ProctoringAppeal.Status.ACCEPTED:
            if appeal.related_event_id:
                appeal.related_event.review_state = ProctoringEvent.EventReviewState.INVALID
                appeal.related_event.save(update_fields=["review_state", "updated_at"])
            session.review_status = ProctoringSession.ReviewStatus.CLEARED
            session.save(update_fields=["review_status", "updated_at"])
            ProctoringReview.objects.filter(session=session).update(
                status=ProctoringSession.ReviewStatus.CLEARED,
                reviewer=admin_user,
                candidate_summary_note=resolution_note or "Appeal accepted; session cleared.",
                decided_at=timezone.now(),
            )
        elif status == ProctoringAppeal.Status.NEEDS_MORE_INFO:
            session.review_status = ProctoringSession.ReviewStatus.NEEDS_MORE_INFO
            session.save(update_fields=["review_status", "updated_at"])

        ProctoringAuditLog.objects.create(
            session=session,
            actor=admin_user,
            action="proctoring.appeal_resolved",
            target_type="ProctoringAppeal",
            target_id=str(appeal.id),
            details={"status": status},
        )
        return appeal
