from typing import Any

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.proctoring.models import (
    ProctoringAuditLog,
    ProctoringEvent,
    ProctoringReview,
    ProctoringSession,
)
from apps.proctoring.services.risk_engine import recalculate_session_risk


def list_reviews_for_admin(status_filter: str | None = None):
    qs = ProctoringReview.objects.select_related(
        "session",
        "session__user",
        "session__policy",
        "reviewer",
    ).order_by("-updated_at")
    if status_filter:
        qs = qs.filter(status=status_filter)
    return qs


def resolve_review(
    *,
    review_id,
    admin_user,
    status: str,
    candidate_summary_note: str = "",
    private_admin_notes: str = "",
    final_decision: str = "",
    event_updates: list[dict[str, Any]] | None = None,
) -> ProctoringReview:
    """Resolve an administrative proctoring review, update event verdicts, and log audit trail."""
    with transaction.atomic():
        review = get_object_or_404(
            ProctoringReview.objects.select_for_update(of=("self",)).select_related("session"),
            id=review_id,
        )
        session = ProctoringSession.objects.select_for_update(of=("self",)).get(
            id=review.session_id
        )

        updated_events = 0
        for item in event_updates or []:
            ev_id = item.get("event_id")
            ev_state = item.get("review_state")
            if not ev_id or ev_state not in {
                ProctoringEvent.EventReviewState.VALID,
                ProctoringEvent.EventReviewState.INVALID,
                ProctoringEvent.EventReviewState.INCONCLUSIVE,
                ProctoringEvent.EventReviewState.UNREVIEWED,
            }:
                continue
            ev = ProctoringEvent.objects.filter(id=ev_id, session=session).first()
            if ev:
                ev.review_state = ev_state
                ev.save(update_fields=["review_state", "updated_at"])
                updated_events += 1

        if updated_events > 0:
            risk = recalculate_session_risk(session)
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

        review.reviewer = admin_user
        review.status = status
        if candidate_summary_note:
            review.candidate_summary_note = candidate_summary_note
        if private_admin_notes:
            review.private_admin_notes = private_admin_notes
        if final_decision:
            review.final_decision = final_decision
        if status in {
            ProctoringSession.ReviewStatus.CLEARED,
            ProctoringSession.ReviewStatus.FLAGGED_CONFIRMED,
            ProctoringSession.ReviewStatus.INCONCLUSIVE,
        }:
            review.decided_at = timezone.now()
        review.save()

        session.review_status = status
        session.save()
        review.session = session

        ProctoringAuditLog.objects.create(
            session=session,
            actor=admin_user,
            action="proctoring.admin_review_resolved",
            target_type="ProctoringReview",
            target_id=str(review.id),
            details={
                "status": status,
                "final_decision": final_decision,
                "updated_events": updated_events,
                "recalculated_risk_score": session.risk_score,
            },
        )
        return review
