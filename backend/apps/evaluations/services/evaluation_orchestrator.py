from concurrent.futures import ThreadPoolExecutor
import logging
import threading
from typing import Any

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone

from apps.evaluations.models import (
    ImprovementPlan,
    InterviewEvaluation,
    QuestionEvaluation,
)
from apps.evaluations.providers.base import (
    AIProviderUnavailableError,
    AIResponseValidationError,
    BaseAIProvider,
    BaseEvaluationProvider,
)
from apps.evaluations.providers.ollama import get_evaluation_provider
from apps.evaluations.services.answer_evaluator import evaluate_single_turn
from apps.evaluations.services.feedback_generator import synthesize_feedback_and_plan
from apps.evaluations.services.improvement_planner import build_normalized_improvement_plan
from apps.evaluations.services.scoring_engine import (
    aggregate_evaluation_scores,
    get_rubric_for_interview_type,
)
from apps.evaluations.services.transcript_analyzer import analyze_session_transcript
from apps.interviews.models import InterviewSession
from apps.saas.services.ai_usage_tracker import ai_usage_context
from apps.saas.services.notification_service import create_user_notification

logger = logging.getLogger(__name__)

STALE_PROCESSING_SECONDS = 300
_EVAL_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="ivx-eval")
_INFLIGHT_LOCK = threading.Lock()
_INFLIGHT_EVAL_IDS: set[str] = set()


class EvaluationStateError(Exception):
    """Raised when an interview session cannot be evaluated or retried in its current state."""


def _submit_background_job(eval_id: str, user_id: int) -> None:
    with _INFLIGHT_LOCK:
        if eval_id in _INFLIGHT_EVAL_IDS:
            return
        _INFLIGHT_EVAL_IDS.add(eval_id)

    def _worker() -> None:
        close_old_connections()
        try:
            run_evaluation_job(eval_id, user_id)
        except Exception:
            logger.exception("Unexpected error in background evaluation worker for %s", eval_id)
        finally:
            with _INFLIGHT_LOCK:
                _INFLIGHT_EVAL_IDS.discard(eval_id)
            close_old_connections()

    _EVAL_EXECUTOR.submit(_worker)


def schedule_session_evaluation_on_commit(session_id, user_id) -> InterviewEvaluation:
    """Create or retrieve a pending evaluation row and enqueue background execution on commit."""
    session = InterviewSession.objects.get(id=session_id, user_id=user_id)
    rubric = get_rubric_for_interview_type(session.interview_type)
    evaluation, _ = InterviewEvaluation.objects.get_or_create(
        interview_session=session,
        defaults={
            "user_id": user_id,
            "status": InterviewEvaluation.Status.PENDING,
            "rubric_version": rubric.rubric_version,
            "scoring_rubric": {
                "rubric_version": rubric.rubric_version,
                "interview_type": rubric.interview_type,
                "description": rubric.description,
                "weights": rubric.weights,
            },
        },
    )
    if evaluation.status == InterviewEvaluation.Status.PENDING and getattr(
        settings, "EVALUATION_AUTO_BACKGROUND", True
    ):
        eval_id_str = str(evaluation.id)
        transaction.on_commit(lambda: _submit_background_job(eval_id_str, user_id))
    return evaluation


def _is_stale_processing(evaluation: InterviewEvaluation) -> bool:
    if evaluation.status != InterviewEvaluation.Status.PROCESSING:
        return False
    if evaluation.processing_started_at is None:
        return True
    elapsed = (timezone.now() - evaluation.processing_started_at).total_seconds()
    return elapsed > STALE_PROCESSING_SECONDS


def request_evaluation(
    session_id,
    user,
    *,
    custom_weights: dict[str, float] | None = None,
    provider: BaseAIProvider | BaseEvaluationProvider | None = None,
    run_async: bool = True,
) -> tuple[InterviewEvaluation, bool]:
    """Idempotently request post-interview evaluation for an owned completed session.

    Returns (evaluation, already_completed_or_running).
    """
    with transaction.atomic():
        session = InterviewSession.objects.select_for_update().get(id=session_id, user=user)
        if session.status != InterviewSession.Status.COMPLETED:
            raise EvaluationStateError(
                "Only completed interviews can be evaluated. Please complete the interview first."
            )

        rubric = get_rubric_for_interview_type(
            session.interview_type, custom_weights=custom_weights
        )
        rubric_payload = {
            "rubric_version": rubric.rubric_version,
            "interview_type": rubric.interview_type,
            "description": rubric.description,
            "weights": rubric.weights,
        }

        evaluation = (
            InterviewEvaluation.objects.select_for_update()
            .filter(interview_session=session)
            .first()
        )
        if evaluation is not None:
            if evaluation.status == InterviewEvaluation.Status.COMPLETED:
                return evaluation, True
            if (
                evaluation.status == InterviewEvaluation.Status.PROCESSING
                and not _is_stale_processing(evaluation)
            ):
                return evaluation, True
            if (
                evaluation.status == InterviewEvaluation.Status.PENDING
                and str(evaluation.id) in _INFLIGHT_EVAL_IDS
            ):
                return evaluation, True

            evaluation.status = InterviewEvaluation.Status.PENDING
            evaluation.error_message = ""
            if custom_weights is not None:
                evaluation.rubric_version = rubric.rubric_version
                evaluation.scoring_rubric = rubric_payload
            evaluation.save(
                update_fields=[
                    "status",
                    "error_message",
                    "rubric_version",
                    "scoring_rubric",
                    "updated_at",
                ]
            )
        else:
            evaluation = InterviewEvaluation.objects.create(
                interview_session=session,
                user=user,
                status=InterviewEvaluation.Status.PENDING,
                rubric_version=rubric.rubric_version,
                scoring_rubric=rubric_payload,
            )

        eval_id_str = str(evaluation.id)
        if run_async:
            transaction.on_commit(lambda: _submit_background_job(eval_id_str, user.id))

    if not run_async:
        return run_evaluation_job(eval_id_str, user.id, provider=provider), False
    return evaluation, False


def retry_evaluation(
    evaluation_id,
    user,
    *,
    provider: BaseAIProvider | BaseEvaluationProvider | None = None,
    run_async: bool = True,
) -> InterviewEvaluation:
    """Safely retry a failed, needs_review, or stale-processing evaluation owned by user."""
    with transaction.atomic():
        evaluation = (
            InterviewEvaluation.objects.select_for_update()
            .select_related("interview_session")
            .get(id=evaluation_id, user=user)
        )
        if evaluation.status == InterviewEvaluation.Status.COMPLETED:
            return evaluation
        if (
            evaluation.status == InterviewEvaluation.Status.PROCESSING
            and not _is_stale_processing(evaluation)
        ):
            raise EvaluationStateError("Evaluation is already in progress.")
        if evaluation.interview_session.status != InterviewSession.Status.COMPLETED:
            raise EvaluationStateError("Cannot evaluate an incomplete interview session.")

        evaluation.status = InterviewEvaluation.Status.PENDING
        evaluation.error_message = ""
        evaluation.save(update_fields=["status", "error_message", "updated_at"])
        eval_id_str = str(evaluation.id)
        if run_async:
            transaction.on_commit(lambda: _submit_background_job(eval_id_str, user.id))

    if not run_async:
        return run_evaluation_job(eval_id_str, user.id, provider=provider)
    return evaluation


def _resolve_provider(
    provider: BaseAIProvider | BaseEvaluationProvider | None,
) -> BaseEvaluationProvider:
    if isinstance(provider, BaseEvaluationProvider):
        return provider
    return get_evaluation_provider(provider)


def run_evaluation_job(
    evaluation_id: str,
    user_id: int,
    *,
    provider: BaseAIProvider | BaseEvaluationProvider | None = None,
) -> InterviewEvaluation:
    """Execute the complete multi-stage Phase 5 evaluation pipeline synchronously."""
    with transaction.atomic():
        evaluation = (
            InterviewEvaluation.objects.select_for_update()
            .select_related("interview_session", "user")
            .get(id=evaluation_id, user_id=user_id)
        )
        if evaluation.status == InterviewEvaluation.Status.COMPLETED:
            return evaluation
        if (
            evaluation.status == InterviewEvaluation.Status.PROCESSING
            and not _is_stale_processing(evaluation)
        ):
            return evaluation

        evaluation.status = InterviewEvaluation.Status.PROCESSING
        evaluation.processing_started_at = timezone.now()
        evaluation.attempt_count += 1
        evaluation.error_message = ""
        evaluation.save(
            update_fields=[
                "status",
                "processing_started_at",
                "attempt_count",
                "error_message",
                "updated_at",
            ]
        )
        session = evaluation.interview_session
        stored_weights = (evaluation.scoring_rubric or {}).get("weights")
        rubric = get_rubric_for_interview_type(
            session.interview_type,
            custom_weights=stored_weights if isinstance(stored_weights, dict) else None,
        )

    eval_provider = _resolve_provider(provider)
    eval_user = evaluation.user

    try:
        analyzed_turns = analyze_session_transcript(session)
        answered_turns = [t for t in analyzed_turns if t.answer_status != "unanswered"]

        if not answered_turns:
            with transaction.atomic():
                ev = InterviewEvaluation.objects.select_for_update().get(id=evaluation_id)
                ev.question_evaluations.all().delete()
                for t in analyzed_turns:
                    q_res = evaluate_single_turn(session, t, rubric, eval_provider)
                    QuestionEvaluation.objects.create(
                        evaluation=ev,
                        interview_turn=q_res["turn"],
                        turn_number=q_res["turn_number"],
                        question_text=q_res["question_text"],
                        question_type=q_res["question_type"],
                        topic=q_res["topic"],
                        difficulty=q_res["difficulty"],
                        candidate_answer=q_res["candidate_answer"],
                        answer_status=q_res["answer_status"],
                        overall_question_score=None,
                        scores=q_res["scores"],
                        strengths=[],
                        weaknesses=q_res["weaknesses"],
                        factual_errors=[],
                        missing_concepts=q_res["missing_concepts"],
                        suggested_answer="",
                        recommended_topics=q_res["recommended_topics"],
                        evidence=[],
                        confidence=1.0,
                        is_uncertain=False,
                        uncertainty_reason="",
                    )
                ev.status = InterviewEvaluation.Status.NEEDS_REVIEW
                ev.overall_score = None
                ev.category_scores = {}
                ev.strengths = []
                ev.improvement_areas = []
                ev.next_interview_recommendations = [
                    f"Complete at least one answered question during a {session.interview_type} interview for {session.target_role} to unlock AI scoring."
                ]
                ev.executive_summary = (
                    "This interview ended before any candidate answers were recorded. "
                    "Automated scoring cannot evaluate unanswered sessions."
                )
                ev.confidence = None
                ev.total_questions = len(analyzed_turns)
                ev.answered_questions = 0
                ev.evaluator_provider = eval_provider.provider_name
                ev.evaluator_model = eval_provider.model_name
                ev.error_message = "No candidate answers were recorded for evaluation."
                ev.save()
            return ev

        available, avail_reason = eval_provider.is_available()
        if not available:
            raise AIProviderUnavailableError(avail_reason)

        with ai_usage_context(
            user=eval_user,
            request_type="evaluation",
            interview_session_id=session.id,
        ):
            question_results: list[dict[str, Any]] = []
            for analyzed_turn in analyzed_turns:
                question_results.append(
                    evaluate_single_turn(session, analyzed_turn, rubric, eval_provider)
                )

            overall_score, category_scores, avg_confidence = aggregate_evaluation_scores(
                question_results, rubric
            )
            synthesis = synthesize_feedback_and_plan(
                session=session,
                question_evals=question_results,
                category_scores=category_scores,
                overall_score=overall_score,
                provider=eval_provider,
            )
        plan_items, recommended_focus, total_minutes = build_normalized_improvement_plan(
            synthesis.get("learning_plan_items") or [],
            question_results,
        )

        all_uncertain = all(
            q["is_uncertain"]
            for q in question_results
            if q["answer_status"] != "unanswered"
        )
        final_status = (
            InterviewEvaluation.Status.NEEDS_REVIEW
            if all_uncertain
            else InterviewEvaluation.Status.COMPLETED
        )

        with transaction.atomic():
            ev = (
                InterviewEvaluation.objects.select_for_update()
                .select_related("interview_session")
                .get(id=evaluation_id)
            )
            ev.question_evaluations.all().delete()
            for q_res in question_results:
                QuestionEvaluation.objects.create(
                    evaluation=ev,
                    interview_turn=q_res["turn"],
                    turn_number=q_res["turn_number"],
                    question_text=q_res["question_text"],
                    question_type=q_res["question_type"],
                    topic=q_res["topic"],
                    difficulty=q_res["difficulty"],
                    candidate_answer=q_res["candidate_answer"],
                    answer_status=q_res["answer_status"],
                    overall_question_score=q_res["overall_question_score"],
                    scores=q_res["scores"],
                    strengths=q_res["strengths"],
                    weaknesses=q_res["weaknesses"],
                    factual_errors=q_res["factual_errors"],
                    missing_concepts=q_res["missing_concepts"],
                    suggested_answer=q_res["suggested_answer"],
                    recommended_topics=q_res["recommended_topics"],
                    evidence=q_res["evidence"],
                    confidence=q_res["confidence"],
                    is_uncertain=q_res["is_uncertain"],
                    uncertainty_reason=q_res["uncertainty_reason"],
                )

            ImprovementPlan.objects.update_or_create(
                evaluation=ev,
                defaults={
                    "user_id": ev.user_id,
                    "items": plan_items,
                    "recommended_focus": recommended_focus,
                    "estimated_total_minutes": total_minutes,
                },
            )

            ev.status = final_status
            ev.overall_score = overall_score
            ev.rubric_version = rubric.rubric_version
            ev.scoring_rubric = {
                "rubric_version": rubric.rubric_version,
                "interview_type": rubric.interview_type,
                "description": rubric.description,
                "weights": rubric.weights,
            }
            ev.category_scores = category_scores
            ev.strengths = synthesis["strengths"]
            ev.improvement_areas = synthesis["improvement_areas"]
            ev.next_interview_recommendations = synthesis["next_interview_recommendations"]
            ev.executive_summary = synthesis["executive_summary"]
            ev.confidence = avg_confidence
            ev.total_questions = len(analyzed_turns)
            ev.answered_questions = len(answered_turns)
            ev.evaluator_provider = eval_provider.provider_name
            ev.evaluator_model = eval_provider.model_name
            ev.error_message = (
                "Candidate answers had low transcript confidence and require human review."
                if final_status == InterviewEvaluation.Status.NEEDS_REVIEW
                else ""
            )
            ev.completed_at = timezone.now()
            ev.save()

            # Sync legacy compatibility summary cleanly onto InterviewSession
            sess_locked = InterviewSession.objects.select_for_update().get(id=ev.interview_session_id)
            tech_cat = category_scores.get("technical_accuracy") or category_scores.get("problem_solving") or {}
            comm_cat = category_scores.get("communication") or {}
            sess_locked.evaluation_summary = {
                "overall_summary": synthesis["executive_summary"],
                "strengths": [s["title"] for s in synthesis["strengths"]],
                "areas_for_improvement": [a["title"] for a in synthesis["improvement_areas"]],
                "technical_depth_summary": tech_cat.get("rationale") or "Evaluated against session rubric.",
                "communication_summary": comm_cat.get("rationale") or "Evaluated against communication criteria.",
                "recommended_next_topics": recommended_focus,
                "evidence_highlights": [
                    s["evidence"] for s in synthesis["strengths"] if s.get("evidence")
                ][:4],
            }
            sess_locked.save(update_fields=["evaluation_summary", "updated_at"])

        try:
            create_user_notification(
                user=eval_user,
                category="evaluation",
                title="Evaluation report ready",
                message=f"Performance evaluation for {session.target_role} finished (score: {overall_score or 'N/A'}).",
                action_url=f"/interviews/{ev.interview_session_id}/results",
            )
        except Exception:
            pass

        return ev

    except (AIProviderUnavailableError, AIResponseValidationError) as exc:
        logger.warning("Evaluation %s did not complete cleanly: %s", evaluation_id, exc)
        with transaction.atomic():
            ev = InterviewEvaluation.objects.select_for_update().get(id=evaluation_id)
            ev.status = InterviewEvaluation.Status.FAILED
            ev.evaluator_provider = eval_provider.provider_name
            ev.evaluator_model = eval_provider.model_name
            ev.error_message = str(exc)[:500]
            ev.save(
                update_fields=[
                    "status",
                    "evaluator_provider",
                    "evaluator_model",
                    "error_message",
                    "updated_at",
                ]
            )
        return ev
