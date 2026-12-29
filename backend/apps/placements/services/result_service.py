from typing import Any

from apps.placements.models import PlacementDrive, PlacementRound, PlacementRoundResult
from apps.placements.services.schedule_service import is_round_result_announced


def serialize_visible_round_result(
    placement_round: PlacementRound, drive: PlacementDrive
) -> dict[str, Any]:
    """Return round result only if the scheduled announcement time has been reached."""
    res: PlacementRoundResult | None = getattr(placement_round, "round_result", None)
    if res is None:
        return {
            "round_id": str(placement_round.id),
            "round_number": placement_round.round_number,
            "name": placement_round.name,
            "round_type": placement_round.round_type,
            "status": placement_round.status,
            "result_released": False,
            "result_release_at": (
                placement_round.result_release_at.isoformat()
                if placement_round.result_release_at
                else None
            ),
            "message": (
                "Your interview evaluation is still processing."
                if placement_round.interview_session_id
                and placement_round.status in {PlacementRound.Status.SUBMITTED, PlacementRound.Status.IN_PROGRESS}
                else "Round has not been evaluated yet."
            ),
        }

    if not is_round_result_announced(placement_round, drive):
        return {
            "round_id": str(placement_round.id),
            "round_number": placement_round.round_number,
            "name": placement_round.name,
            "round_type": placement_round.round_type,
            "status": PlacementRound.Status.RESULT_PENDING,
            "result_released": False,
            "result_release_at": (
                placement_round.result_release_at.isoformat()
                if placement_round.result_release_at
                else None
            ),
            "message": (
                "Results are scheduled for release later in your multi-day simulation timeline."
            ),
        }

    answers_payload: list[dict[str, Any]] = []
    attempt = getattr(placement_round, "assessment_attempt", None)
    if attempt is not None:
        for ans in attempt.answers.select_related("question").order_by("question_order"):
            answers_payload.append(
                {
                    "question_id": str(ans.question_id),
                    "question_order": ans.question_order,
                    "prompt": ans.question.prompt,
                    "question_format": ans.question.question_format,
                    "subject": ans.question.subject,
                    "topic": ans.question.topic,
                    "selected_answer": ans.selected_answer,
                    "correct_answer": ans.question.correct_answer,
                    "is_correct": ans.is_correct,
                    "marks_awarded": ans.marks_awarded,
                    "explanation": ans.ai_feedback or ans.question.explanation,
                }
            )

    return {
        "round_id": str(placement_round.id),
        "round_number": placement_round.round_number,
        "name": placement_round.name,
        "round_type": placement_round.round_type,
        "status": placement_round.status,
        "result_released": True,
        "result_release_at": (
            placement_round.result_release_at.isoformat()
            if placement_round.result_release_at
            else None
        ),
        "score": res.score,
        "max_marks": res.max_marks,
        "percentage": res.percentage,
        "passing_percentage": placement_round.passing_percentage,
        "section_scores": res.section_scores,
        "correct_count": res.correct_count,
        "incorrect_count": res.incorrect_count,
        "unanswered_count": res.unanswered_count,
        "negative_marks_deducted": res.negative_marks_deducted,
        "qualified": res.qualified,
        "feedback": res.feedback,
        "weak_topics": res.weak_topics,
        "strong_topics": res.strong_topics,
        "evaluation_source": res.evaluation_source,
        "needs_admin_review": res.needs_admin_review,
        "announced_at": res.announced_at.isoformat(),
        "interview_session_id": (
            str(placement_round.interview_session_id)
            if placement_round.interview_session_id
            else None
        ),
        "answer_review": answers_payload,
    }
