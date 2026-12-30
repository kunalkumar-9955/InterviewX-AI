from datetime import timedelta
from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.evaluations.models import InterviewEvaluation
from apps.interviews.models import InterviewSession
from apps.interviews.services.conversation_orchestrator import create_interview_session
from apps.placements.models import (
    AssessmentAnswer,
    AssessmentAttempt,
    AssessmentQuestion,
    CodingSubmission,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementRound,
    PlacementRoundResult,
)
from apps.placements.providers import get_code_execution_provider
from apps.placements.services.placement_report_service import build_or_update_final_report
from apps.placements.services.qualification_engine import (
    evaluate_assessment_attempt,
    sync_interview_round_result,
)
from apps.placements.services.question_generation_service import select_questions_for_round
from apps.placements.services.schedule_service import is_round_result_announced
from apps.saas.services.notification_service import create_user_notification


class RoundOrchestrationError(Exception):
    """Raised on invalid round state transitions, locked round access, or timer violations."""


def _advance_or_finalize_drive(
    drive: PlacementDrive,
    placement_round: PlacementRound,
    qualified: bool | None,
) -> None:
    """Update round & drive lifecycle after a round result is finalized and announced."""
    allow_fail = bool((drive.template_snapshot or {}).get("allow_fail_continuation", False))
    all_rounds = list(drive.rounds.order_by("round_number"))
    next_round = next(
        (r for r in all_rounds if r.round_number > placement_round.round_number),
        None,
    )

    if qualified is None:
        placement_round.status = PlacementRound.Status.NEEDS_REVIEW
        placement_round.completed_at = timezone.now()
        placement_round.save(update_fields=["status", "completed_at", "updated_at"])
        drive.status = PlacementDrive.Status.IN_PROGRESS
        drive.final_outcome = PlacementDrive.FinalOutcome.AWAITING_RESULTS
        drive.save(update_fields=["status", "final_outcome", "updated_at"])
        build_or_update_final_report(drive)
        return

    if qualified:
        placement_round.status = PlacementRound.Status.QUALIFIED
        placement_round.completed_at = timezone.now()
        placement_round.save(update_fields=["status", "completed_at", "updated_at"])
        if next_round is not None:
            if next_round.status == PlacementRound.Status.LOCKED:
                next_round.status = PlacementRound.Status.UPCOMING
                next_round.save(update_fields=["status", "updated_at"])
            drive.status = PlacementDrive.Status.IN_PROGRESS
            drive.current_round_number = next_round.round_number
            drive.final_outcome = PlacementDrive.FinalOutcome.IN_PROGRESS
            drive.save(
                update_fields=["status", "current_round_number", "final_outcome", "updated_at"]
            )
        else:
            drive.status = PlacementDrive.Status.COMPLETED
            drive.ended_at = timezone.now()
            drive.final_outcome = PlacementDrive.FinalOutcome.SIMULATED_SELECTION
            drive.save(update_fields=["status", "ended_at", "final_outcome", "updated_at"])
    else:
        placement_round.status = PlacementRound.Status.NOT_QUALIFIED
        placement_round.completed_at = timezone.now()
        placement_round.save(update_fields=["status", "completed_at", "updated_at"])
        if allow_fail and next_round is not None:
            if next_round.status == PlacementRound.Status.LOCKED:
                next_round.status = PlacementRound.Status.UPCOMING
                next_round.save(update_fields=["status", "updated_at"])
            drive.status = PlacementDrive.Status.IN_PROGRESS
            drive.current_round_number = next_round.round_number
            drive.save(update_fields=["status", "current_round_number", "updated_at"])
        else:
            for r in all_rounds:
                if r.round_number > placement_round.round_number and r.status == PlacementRound.Status.LOCKED:
                    r.status = PlacementRound.Status.CANCELLED
                    r.save(update_fields=["status", "updated_at"])
            drive.status = PlacementDrive.Status.REJECTED
            drive.ended_at = timezone.now()
            drive.final_outcome = PlacementDrive.FinalOutcome.NOT_SELECTED
            drive.save(update_fields=["status", "ended_at", "final_outcome", "updated_at"])

    build_or_update_final_report(drive)
    if drive.status in {PlacementDrive.Status.COMPLETED, PlacementDrive.Status.REJECTED}:
        try:
            create_user_notification(
                user=drive.user,
                category="placement",
                title=f"{drive.company.name} placement result available",
                message=f"Your {drive.company.name} ({drive.role.title}) drive finished with status: {drive.final_outcome}.",
                action_url=f"/placements/drives/{drive.id}/report",
            )
        except Exception:
            pass


def _create_linked_interview_session(
    drive: PlacementDrive, placement_round: PlacementRound, user
) -> InterviewSession:
    """Delegate technical/managerial/HR interview rounds cleanly to Phase 3 InterviewEngine."""
    cfg = placement_round.configuration_snapshot or {}
    if placement_round.round_type == "hr_interview":
        interview_type = cfg.get("interview_type") or InterviewSession.InterviewType.HR
        persona = cfg.get("persona") or InterviewSession.Persona.FRIENDLY_HR
    elif placement_round.round_type == "managerial_interview":
        interview_type = cfg.get("interview_type") or InterviewSession.InterviewType.BEHAVIORAL
        persona = cfg.get("persona") or InterviewSession.Persona.SENIOR_ENGINEER
    else:
        interview_type = cfg.get("interview_type") or InterviewSession.InterviewType.TECHNICAL
        persona = cfg.get("persona") or InterviewSession.Persona.TECHNICAL_INTERVIEWER

    topics = [str(t).strip() for t in (placement_round.topics or []) if str(t).strip()]
    company_tag = f"{drive.company.name} ({placement_round.name})"
    focus_topics = [company_tag, *topics][:8]

    return create_interview_session(
        user=user,
        interview_type=interview_type,
        persona=persona,
        target_role=f"{drive.role.title} — {drive.company.name} Simulation",
        experience_level=drive.role.experience_level,
        duration_minutes=max(10, min(60, int(placement_round.duration_minutes or 15))),
        difficulty=placement_round.difficulty or "medium",
        focus_topics=focus_topics,
        resume=drive.resume,
    )


def start_placement_round(drive_id, round_id, user) -> PlacementRound:
    """Unlock/start an upcoming round cleanly while preventing round skipping or duplicate starts."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update(of=("self",)).select_related(
            "company", "role", "resume"
        ).get(id=drive_id, user=user)
        if drive.status in {
            PlacementDrive.Status.COMPLETED,
            PlacementDrive.Status.REJECTED,
            PlacementDrive.Status.CANCELLED,
        }:
            raise RoundOrchestrationError(f"Drive is already {drive.status}.")

        if drive.status != PlacementDrive.Status.IN_PROGRESS:
            drive.status = PlacementDrive.Status.IN_PROGRESS
            drive.started_at = drive.started_at or timezone.now()
            drive.final_outcome = PlacementDrive.FinalOutcome.IN_PROGRESS
            drive.save(update_fields=["status", "started_at", "final_outcome", "updated_at"])

        placement_round = PlacementRound.objects.select_for_update().get(id=round_id, drive=drive)
        if placement_round.status == PlacementRound.Status.LOCKED:
            raise RoundOrchestrationError("Previous rounds must be qualified before starting this round.")
        if placement_round.status in {
            PlacementRound.Status.QUALIFIED,
            PlacementRound.Status.NOT_QUALIFIED,
            PlacementRound.Status.SUBMITTED,
            PlacementRound.Status.RESULT_PENDING,
            PlacementRound.Status.CANCELLED,
        }:
            raise RoundOrchestrationError(
                f"Round cannot be started from status '{placement_round.status}'."
            )

        now = timezone.now()
        if placement_round.status == PlacementRound.Status.UPCOMING:
            placement_round.status = PlacementRound.Status.IN_PROGRESS
            placement_round.started_at = now
            placement_round.save(update_fields=["status", "started_at", "updated_at"])
            drive.current_round_number = placement_round.round_number
            drive.save(update_fields=["current_round_number", "updated_at"])

        if placement_round.round_type in {"aptitude", "technical_test", "coding"}:
            if not hasattr(placement_round, "assessment_attempt"):
                questions = select_questions_for_round(drive, placement_round)
                if not questions:
                    raise RoundOrchestrationError("No assessment questions available for this round.")
                expires_at = now + timedelta(minutes=max(5, int(placement_round.duration_minutes or 15)))
                attempt = AssessmentAttempt.objects.create(
                    placement_round=placement_round,
                    user=user,
                    question_ids=[str(q.id) for q in questions],
                    status=AssessmentAttempt.Status.IN_PROGRESS,
                    started_at=now,
                    expires_at=expires_at,
                )
                for idx, q in enumerate(questions, start=1):
                    AssessmentAnswer.objects.create(
                        attempt=attempt,
                        question=q,
                        question_order=idx,
                        selected_answer={},
                    )
        else:
            if placement_round.interview_session_id is None:
                session = _create_linked_interview_session(drive, placement_round, user)
                placement_round.interview_session = session
                placement_round.save(update_fields=["interview_session", "updated_at"])

        PlacementAuditEvent.objects.create(
            actor=user,
            drive=drive,
            company=drive.company,
            action="round.started",
            details={"round_number": placement_round.round_number, "round_type": placement_round.round_type},
        )

    return PlacementRound.objects.select_related(
        "drive", "interview_session", "assessment_attempt", "round_result"
    ).get(id=placement_round.id)


def save_round_answers(
    *,
    drive_id,
    round_id,
    user,
    answers_payload: list[dict[str, Any]],
) -> tuple[AssessmentAttempt, bool]:
    """Persist candidate answers atomically while checking server timer expiration."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update().get(id=drive_id, user=user)
        placement_round = PlacementRound.objects.select_for_update().get(id=round_id, drive=drive)
        attempt = getattr(placement_round, "assessment_attempt", None)
        if attempt is None:
            raise RoundOrchestrationError("No active assessment attempt for this round.")
        if attempt.status != AssessmentAttempt.Status.IN_PROGRESS:
            raise RoundOrchestrationError("Answers cannot be modified after submission.")

        now = timezone.now()
        if now > attempt.expires_at:
            # Server timer expired -> auto-submit immediately without accepting late edits
            expired_flag = True
        else:
            expired_flag = False
            qids_valid = set(str(q) for q in attempt.question_ids)
            for item in answers_payload:
                qid = str(item["question_id"])
                if qid not in qids_valid:
                    raise RoundOrchestrationError("Question does not belong to this assessment.")
                ans_obj = AssessmentAnswer.objects.select_for_update().get(
                    attempt=attempt, question_id=qid
                )
                if "selected_answer" in item and item["selected_answer"] is not None:
                    ans_obj.selected_answer = item["selected_answer"]
                    ans_obj.answered_at = now
                if "is_marked_for_review" in item:
                    ans_obj.is_marked_for_review = bool(item["is_marked_for_review"])
                ans_obj.save(
                    update_fields=[
                        "selected_answer",
                        "is_marked_for_review",
                        "answered_at",
                        "updated_at",
                    ]
                )

    if expired_flag:
        submit_placement_round(drive_id=drive_id, round_id=round_id, user=user, auto_expired=True)
        attempt.refresh_from_db()
        return attempt, True

    attempt.refresh_from_db()
    return attempt, False


def submit_coding_solution(
    *,
    drive_id,
    round_id,
    user,
    question_id,
    language: str,
    source_code: str,
) -> CodingSubmission:
    """Persist candidate coding solution safely and invoke pluggable sandbox provider (never fake)."""
    with transaction.atomic():
        drive = PlacementDrive.objects.get(id=drive_id, user=user)
        placement_round = PlacementRound.objects.get(id=round_id, drive=drive)
        if placement_round.round_type != "coding":
            raise RoundOrchestrationError("Coding submissions apply only to coding rounds.")
        if placement_round.status != PlacementRound.Status.IN_PROGRESS:
            raise RoundOrchestrationError("Coding round is not active.")
        question = AssessmentQuestion.objects.get(id=question_id)

        provider = get_code_execution_provider()
        spec = question.coding_spec or {}
        exec_res = provider.execute_submission(
            language=language,
            source_code=source_code,
            test_cases=spec.get("visible_test_cases") or [],
            time_limit_ms=int(spec.get("time_limit_ms", 2000)),
            memory_limit_mb=int(spec.get("memory_limit_mb", 256)),
        )
        submission = CodingSubmission.objects.create(
            placement_round=placement_round,
            question=question,
            user=user,
            language=language,
            source_code=source_code,
            execution_status=exec_res.status,
            execution_message=exec_res.message,
            test_results=exec_res.test_results,
        )
    return submission


def submit_placement_round(
    *,
    drive_id,
    round_id,
    user,
    submission_id: str = "",
    auto_expired: bool = False,
    ai_provider=None,
) -> tuple[PlacementRound, bool]:
    """Idempotently submit an assessment, coding, or completed interview round."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update().get(id=drive_id, user=user)
        placement_round = PlacementRound.objects.select_for_update().get(id=round_id, drive=drive)

        if placement_round.status in {
            PlacementRound.Status.SUBMITTED,
            PlacementRound.Status.RESULT_PENDING,
            PlacementRound.Status.QUALIFIED,
            PlacementRound.Status.NOT_QUALIFIED,
            PlacementRound.Status.NEEDS_REVIEW,
        }:
            return placement_round, True

        if placement_round.status != PlacementRound.Status.IN_PROGRESS:
            raise RoundOrchestrationError(
                f"Round cannot be submitted from status '{placement_round.status}'."
            )

        now = timezone.now()
        placement_round.submitted_at = now
        placement_round.save(update_fields=["submitted_at", "updated_at"])

        if placement_round.round_type in {"aptitude", "technical_test"}:
            attempt = AssessmentAttempt.objects.select_for_update().get(placement_round=placement_round)
            if submission_id and attempt.submission_id == submission_id:
                return placement_round, True
            attempt.is_auto_submitted = auto_expired or (now > attempt.expires_at)
            attempt.status = (
                AssessmentAttempt.Status.EXPIRED
                if attempt.is_auto_submitted
                else AssessmentAttempt.Status.EVALUATED
            )
            attempt.submitted_at = now
            if submission_id:
                attempt.submission_id = submission_id[:64]
            attempt.save()

            round_result = evaluate_assessment_attempt(
                placement_round, attempt, ai_provider=ai_provider
            )
            if is_round_result_announced(placement_round, drive):
                _advance_or_finalize_drive(drive, placement_round, round_result.qualified)
            else:
                placement_round.status = PlacementRound.Status.RESULT_PENDING
                placement_round.save(update_fields=["status", "updated_at"])
                drive.final_outcome = PlacementDrive.FinalOutcome.AWAITING_RESULTS
                drive.save(update_fields=["final_outcome", "updated_at"])
                build_or_update_final_report(drive)

        elif placement_round.round_type == "coding":
            provider = get_code_execution_provider()
            sandbox_ok, sandbox_reason = provider.is_available()
            attempt = getattr(placement_round, "assessment_attempt", None)
            if attempt is not None:
                attempt.status = AssessmentAttempt.Status.SUBMITTED
                attempt.submitted_at = now
                attempt.save(update_fields=["status", "submitted_at", "updated_at"])
            PlacementRoundResult.objects.update_or_create(
                placement_round=placement_round,
                defaults={
                    "drive": drive,
                    "user": user,
                    "score": None,
                    "max_marks": placement_round.max_marks,
                    "percentage": None,
                    "qualified": None,
                    "feedback": sandbox_reason,
                    "evaluation_source": PlacementRoundResult.EvaluationSource.CODING_UNAVAILABLE,
                    "needs_admin_review": not sandbox_ok,
                    "announced_at": placement_round.result_release_at or now,
                },
            )
            _advance_or_finalize_drive(drive, placement_round, None)

        else:
            # Interview round linked to Phase 3–5 InterviewSession
            session = placement_round.interview_session
            if session is None or session.status != InterviewSession.Status.COMPLETED:
                raise RoundOrchestrationError(
                    "Please complete the linked AI interview session before finalizing this round."
                )
            round_result = sync_interview_round_result(placement_round)
            if round_result is None:
                placement_round.status = PlacementRound.Status.SUBMITTED
                placement_round.save(update_fields=["status", "updated_at"])
                build_or_update_final_report(drive)
            elif not is_round_result_announced(placement_round, drive):
                placement_round.status = PlacementRound.Status.RESULT_PENDING
                placement_round.save(update_fields=["status", "updated_at"])
                drive.final_outcome = PlacementDrive.FinalOutcome.AWAITING_RESULTS
                drive.save(update_fields=["final_outcome", "updated_at"])
                build_or_update_final_report(drive)
            else:
                _advance_or_finalize_drive(drive, placement_round, round_result.qualified)

    placement_round.refresh_from_db()
    return placement_round, False


def refresh_drive_progression(drive_id, user) -> PlacementDrive:
    """Sync any completed interview evaluations or timed result announcements for a drive."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update().get(id=drive_id, user=user)
        rounds = list(
            drive.rounds.select_for_update(of=("self",))
            .select_related("interview_session", "round_result")
            .order_by("round_number")
        )
        for r in rounds:
            # 1. Sync linked interview round once InterviewSession + Phase 5 Evaluation finish
            if (
                r.round_type in {"technical_interview", "managerial_interview", "hr_interview"}
                and r.status in {PlacementRound.Status.IN_PROGRESS, PlacementRound.Status.SUBMITTED}
                and r.interview_session_id
                and r.interview_session.status == InterviewSession.Status.COMPLETED
            ):
                eval_obj = InterviewEvaluation.objects.filter(
                    interview_session_id=r.interview_session_id
                ).first()
                if eval_obj and eval_obj.status in {
                    InterviewEvaluation.Status.COMPLETED,
                    InterviewEvaluation.Status.FAILED,
                    InterviewEvaluation.Status.NEEDS_REVIEW,
                }:
                    res = sync_interview_round_result(r)
                    if res is not None:
                        if is_round_result_announced(r, drive):
                            _advance_or_finalize_drive(drive, r, res.qualified)
                        else:
                            r.status = PlacementRound.Status.RESULT_PENDING
                            r.save(update_fields=["status", "updated_at"])
                            drive.final_outcome = PlacementDrive.FinalOutcome.AWAITING_RESULTS
                            drive.save(update_fields=["final_outcome", "updated_at"])
                            build_or_update_final_report(drive)

            # 2. Release result_pending rounds if simulation clock reached result_release_at
            elif r.status == PlacementRound.Status.RESULT_PENDING and is_round_result_announced(r, drive):
                res = getattr(r, "round_result", None)
                if res is not None:
                    _advance_or_finalize_drive(drive, r, res.qualified)

    return (
        PlacementDrive.objects.select_related("company", "role", "template", "resume", "final_report")
        .prefetch_related("rounds__round_result", "rounds__interview_session")
        .get(id=drive.id)
    )
