from typing import Any
import uuid

from django.db import transaction
from django.utils import timezone

from apps.evaluations.services.evaluation_orchestrator import schedule_session_evaluation_on_commit
from apps.interviews.models import InterviewSession, InterviewTurn
from apps.interviews.services.conversation_state import (
    InvalidStateTransitionError,
    apply_turn_state_update,
    build_initial_topics,
    compute_max_questions,
    validate_status_transition,
)
from apps.interviews.services.interview_evaluator import (
    _deterministic_fallback_summary,
    generate_post_interview_evaluation,
)
from apps.interviews.services.question_generator import generate_opening_question
from apps.interviews.services.response_generator import generate_turn_response
from apps.interviews.services.turn_policy import sanitize_question_type, sanitize_stage
from apps.resumes.models import Resume
from apps.resumes.services.ai_provider import (
    AIProviderUnavailableError,
    AIResponseValidationError,
    BaseAIProvider,
)
from apps.saas.services.ai_usage_tracker import ai_usage_context
from apps.saas.services.notification_service import create_user_notification


class DuplicateSubmissionError(Exception):
    """Raised when an answer submission conflicts with concurrency or duplicate state."""


class TurnInProgressError(Exception):
    """Raised when a turn is already being processed concurrently."""


class RecoverableTurnAIError(Exception):
    """Raised when AI fails after candidate answer has already been persisted safely."""

    def __init__(self, message: str):
        super().__init__(message)
        self.user_message = message


def create_interview_session(
    *,
    user,
    interview_type: str,
    persona: str,
    target_role: str,
    experience_level: str,
    duration_minutes: int,
    difficulty: str,
    focus_topics: list[str],
    resume: Resume | None = None,
) -> InterviewSession:
    """Create a validated InterviewSession in draft status."""
    resume_profile_data: dict[str, Any] | None = None
    if resume is not None:
        profile = getattr(resume, "extracted_profile", None)
        if profile is not None:
            resume_profile_data = {
                "education": profile.education,
                "skills": profile.skills,
                "experience": profile.experience,
                "projects": profile.projects,
                "certifications": profile.certifications,
                "additional_sections": profile.additional_sections,
            }

    topics_remaining = build_initial_topics(
        interview_type=interview_type,
        target_role=target_role,
        focus_topics=focus_topics,
        resume_profile_data=resume_profile_data,
    )
    max_questions = compute_max_questions(duration_minutes)

    return InterviewSession.objects.create(
        user=user,
        resume=resume,
        interview_type=interview_type,
        persona=persona,
        target_role=target_role.strip(),
        experience_level=experience_level,
        duration_minutes=duration_minutes,
        initial_difficulty=difficulty,
        current_difficulty=difficulty,
        focus_topics=focus_topics,
        topics_remaining=topics_remaining,
        max_questions=max_questions,
        status=InterviewSession.Status.DRAFT,
        current_stage=InterviewSession.Stage.OPENING,
    )


def start_interview_session(
    session_id,
    user,
    provider: BaseAIProvider | None = None,
) -> InterviewSession:
    """Transition draft -> active and generate the opening question."""
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        validate_status_transition(session.status, InterviewSession.Status.ACTIVE)
        if session.is_processing_turn:
            raise TurnInProgressError("Interview session is currently busy.")
        session.is_processing_turn = True
        session.last_error = ""
        session.save(update_fields=["is_processing_turn", "last_error", "updated_at"])

    session_with_resume = InterviewSession.objects.select_related(
        "user__profile", "resume__extracted_profile"
    ).get(id=session_id, user=user)

    try:
        with ai_usage_context(
            user=user,
            request_type="interview_opening",
            interview_session_id=session_id,
        ):
            opening, provider_name, model_name, latency_ms = generate_opening_question(
                session_with_resume, provider=provider
            )
    except (AIProviderUnavailableError, AIResponseValidationError) as exc:
        with transaction.atomic():
            s_err = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
            s_err.is_processing_turn = False
            s_err.last_error = str(exc)
            s_err.save(update_fields=["is_processing_turn", "last_error", "updated_at"])
        raise RecoverableTurnAIError(str(exc)) from exc

    greeting = (opening.get("spoken_greeting") or "").strip()
    question_text = (opening.get("question_text") or "").strip()
    full_opening_question = f"{greeting} {question_text}".strip() if greeting else question_text
    question_type = sanitize_question_type(opening.get("question_type", ""), "opening")
    stage = sanitize_stage(opening.get("stage", ""), "opening")
    topic = (opening.get("topic") or "Introduction").strip()[:120]

    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        InterviewTurn.objects.create(
            session=session,
            turn_number=1,
            question_text=full_opening_question,
            question_type=question_type,
            topic=topic,
            difficulty=session.current_difficulty,
            provider_name=provider_name,
            model_name=model_name,
            latency_ms=latency_ms,
        )
        session.status = InterviewSession.Status.ACTIVE
        session.current_stage = stage
        session.current_topic = topic
        session.current_question = full_opening_question
        session.current_question_type = question_type
        session.question_count = 1
        session.started_at = timezone.now()
        session.is_processing_turn = False
        session.last_error = ""
        session.save()

    session.refresh_from_db()
    return session


def submit_candidate_answer(
    session_id,
    user,
    answer_text: str,
    submission_id: str | None = None,
    provider: BaseAIProvider | None = None,
) -> tuple[InterviewSession, InterviewTurn, bool]:
    """
    Process a candidate answer safely.
    Returns (session, processed_turn, was_duplicate_idempotent).
    Persists candidate_answer before calling AI so AI failure never loses the candidate's answer.
    """
    cleaned_answer = (answer_text or "").strip()
    sub_id = (submission_id or "").strip()[:64] or uuid.uuid4().hex

    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)

        # Idempotent check for duplicate submission_id
        existing_dup = session.turns.filter(answer_submission_id=sub_id).first()
        if existing_dup is not None:
            if existing_dup.spoken_response:
                return session, existing_dup, True
            raise RecoverableTurnAIError(
                "Your previous answer was saved, but the AI response is still pending. Please retry."
            )

        if session.status != InterviewSession.Status.ACTIVE:
            raise InvalidStateTransitionError(
                f"Cannot submit an answer while interview status is '{session.status}'."
            )
        if session.is_processing_turn:
            raise TurnInProgressError("Previous answer is still being processed. Please wait.")

        current_turn = session.turns.order_by("-turn_number").first()
        if current_turn is None:
            raise InvalidStateTransitionError("Interview has no active question.")
        if current_turn.candidate_answer:
            # Answer was already saved on an earlier failed AI attempt; prevent blind duplicate overwrite
            raise DuplicateSubmissionError(
                "This question already has a saved answer awaiting AI retry."
            )

        current_turn.candidate_answer = cleaned_answer
        current_turn.answer_submission_id = sub_id
        current_turn.answered_at = timezone.now()
        current_turn.save(
            update_fields=["candidate_answer", "answer_submission_id", "answered_at", "updated_at"]
        )

        session.is_processing_turn = True
        session.last_error = ""
        session.save(update_fields=["is_processing_turn", "last_error", "updated_at"])

    return _complete_turn_with_ai(session_id, user, current_turn.id, provider=provider)


def retry_pending_turn(
    session_id,
    user,
    provider: BaseAIProvider | None = None,
) -> tuple[InterviewSession, InterviewTurn]:
    """Retry AI processing for a turn whose candidate_answer was already persisted."""
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        if session.status != InterviewSession.Status.ACTIVE:
            raise InvalidStateTransitionError(
                f"Cannot retry turn while interview status is '{session.status}'."
            )
        if session.is_processing_turn:
            raise TurnInProgressError("Turn is already being processed.")

        pending_turn = (
            session.turns.filter(spoken_response="")
            .exclude(candidate_answer="")
            .order_by("-turn_number")
            .first()
        )
        if pending_turn is None:
            raise InvalidStateTransitionError("There is no pending answered turn to retry.")

        session.is_processing_turn = True
        session.last_error = ""
        session.save(update_fields=["is_processing_turn", "last_error", "updated_at"])

    updated_session, updated_turn, _ = _complete_turn_with_ai(
        session_id, user, pending_turn.id, provider=provider
    )
    return updated_session, updated_turn


def _complete_turn_with_ai(
    session_id,
    user,
    turn_id,
    provider: BaseAIProvider | None = None,
) -> tuple[InterviewSession, InterviewTurn, bool]:
    session_snapshot = InterviewSession.objects.select_related(
        "user__profile", "resume__extracted_profile"
    ).get(id=session_id, user=user)
    turn_snapshot = InterviewTurn.objects.get(id=turn_id, session=session_snapshot)

    try:
        with ai_usage_context(
            user=user,
            request_type="interview_turn",
            interview_session_id=session_id,
        ):
            ai_result, provider_name, model_name, latency_ms = generate_turn_response(
                session=session_snapshot,
                current_question=turn_snapshot.question_text,
                candidate_answer=turn_snapshot.candidate_answer,
                provider=provider,
            )
    except (AIProviderUnavailableError, AIResponseValidationError) as exc:
        with transaction.atomic():
            s_err = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
            s_err.is_processing_turn = False
            s_err.last_error = str(exc)
            s_err.save(update_fields=["is_processing_turn", "last_error", "updated_at"])
        raise RecoverableTurnAIError(
            f"Your answer was saved safely, but the AI interviewer could not respond: {exc}"
        ) from exc

    conv_state = ai_result["conversation_state"]
    should_wrap_up = bool(conv_state.get("should_wrap_up", False))
    next_question = (ai_result.get("next_question") or "").strip()
    next_qtype = sanitize_question_type(ai_result.get("next_question_type", ""), "technical")
    next_stage = sanitize_stage(conv_state.get("next_stage", ""), session_snapshot.current_stage)
    next_topic = (ai_result.get("next_topic") or session_snapshot.current_topic or "").strip()[:120]

    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        turn = InterviewTurn.objects.select_for_update().get(id=turn_id, session=session)

        turn.response_type = ai_result["response_type"]
        turn.spoken_response = ai_result["spoken_response"]
        turn.next_question = next_question
        turn.internal_assessment = ai_result["internal_assessment"]
        turn.difficulty_adjustment = ai_result["difficulty_adjustment"]
        turn.evidence = ai_result["evidence"]
        turn.provider_name = provider_name
        turn.model_name = model_name
        turn.latency_ms = latency_ms
        turn.save()

        apply_turn_state_update(
            session,
            covered_topic=conv_state.get("covered_topic", ""),
            next_topic=next_topic,
            next_question=next_question if not should_wrap_up else "",
            next_question_type=next_qtype,
            next_stage=next_stage,
            difficulty_adjustment=ai_result["difficulty_adjustment"],
            response_type=ai_result["response_type"],
            summary_update=conv_state.get("summary_update", ""),
        )

        if should_wrap_up or session.question_count >= session.max_questions:
            session.status = InterviewSession.Status.COMPLETED
            session.current_stage = InterviewSession.Stage.CLOSING
            session.current_question = ""
            session.ended_at = timezone.now()
            session.is_processing_turn = False
            session.last_error = ""
            session.evaluation_summary = (
                generate_post_interview_evaluation(session, provider=provider)
                if provider is not None
                else _deterministic_fallback_summary(session)
            )
            session.save()
            schedule_session_evaluation_on_commit(session.id, user.id)
        else:
            next_turn_number = turn.turn_number + 1
            InterviewTurn.objects.create(
                session=session,
                turn_number=next_turn_number,
                question_text=next_question,
                question_type=next_qtype,
                topic=next_topic,
                difficulty=session.current_difficulty,
            )
            session.question_count = next_turn_number
            session.is_processing_turn = False
            session.last_error = ""
            session.save()

    session.refresh_from_db()
    turn.refresh_from_db()
    return session, turn, False


def pause_interview_session(session_id, user) -> InterviewSession:
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        validate_status_transition(session.status, InterviewSession.Status.PAUSED)
        if session.is_processing_turn:
            raise TurnInProgressError("Cannot pause while a turn is being processed.")
        session.status = InterviewSession.Status.PAUSED
        session.paused_at = timezone.now()
        session.save(update_fields=["status", "paused_at", "updated_at"])
    return session


def resume_interview_session(session_id, user) -> InterviewSession:
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        validate_status_transition(session.status, InterviewSession.Status.ACTIVE)
        session.status = InterviewSession.Status.ACTIVE
        session.paused_at = None
        session.save(update_fields=["status", "paused_at", "updated_at"])
    return session


def end_interview_session(
    session_id,
    user,
    provider: BaseAIProvider | None = None,
) -> InterviewSession:
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        validate_status_transition(session.status, InterviewSession.Status.COMPLETED)
        if session.is_processing_turn:
            raise TurnInProgressError("Cannot end interview while a turn is being processed.")
        session.status = InterviewSession.Status.COMPLETED
        session.current_stage = InterviewSession.Stage.CLOSING
        session.ended_at = timezone.now()
        session.evaluation_summary = (
            generate_post_interview_evaluation(session, provider=provider)
            if provider is not None
            else _deterministic_fallback_summary(session)
        )
        session.save(
            update_fields=[
                "status",
                "current_stage",
                "ended_at",
                "evaluation_summary",
                "updated_at",
            ]
        )
        schedule_session_evaluation_on_commit(session.id, user.id)
    session.refresh_from_db()
    try:
        create_user_notification(
            user=user,
            category="interview",
            title="Interview completed",
            message=f"Your {session.target_role} interview session has completed and evaluation has been queued.",
            action_url=f"/interviews/{session.id}/results",
        )
    except Exception:
        pass
    return session


def cancel_interview_session(session_id, user) -> InterviewSession:
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        validate_status_transition(session.status, InterviewSession.Status.CANCELLED)
        if session.is_processing_turn:
            raise TurnInProgressError("Cannot cancel while a turn is being processed.")
        session.status = InterviewSession.Status.CANCELLED
        session.ended_at = timezone.now()
        session.save(update_fields=["status", "ended_at", "updated_at"])
    return session
