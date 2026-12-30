from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.evaluations.models import InterviewEvaluation
from apps.evaluations.permissions import IsEvaluationOwner
from apps.evaluations.serializers import (
    ImprovementPlanSerializer,
    InterviewEvaluationDetailSerializer,
    InterviewEvaluationListSerializer,
    InterviewEvaluationStatusSerializer,
    QuestionEvaluationSerializer,
    RequestEvaluationSerializer,
)
from apps.evaluations.services.evaluation_orchestrator import (
    EvaluationStateError,
    request_evaluation,
    retry_evaluation,
)
from apps.evaluations.services.report_builder import build_historical_performance_summary
from apps.interviews.models import InterviewSession
from apps.interviews.throttling import InterviewAIThrottle
from apps.saas.services.usage_service import (
    UsageQuotaExceededError,
    commit_feature_usage,
    release_feature_usage,
    reserve_feature_usage,
)


def _get_owned_session(request: Request, session_id) -> InterviewSession:
    return get_object_or_404(
        InterviewSession.objects.select_related("resume"),
        id=session_id,
        user=request.user,
    )


def _get_owned_session_evaluation(request: Request, session_id) -> InterviewEvaluation:
    session = _get_owned_session(request, session_id)
    return get_object_or_404(
        InterviewEvaluation.objects.select_related(
            "interview_session", "improvement_plan"
        ).prefetch_related("question_evaluations"),
        interview_session=session,
        user=request.user,
    )


class SessionEvaluationView(APIView):
    """Trigger (POST) or retrieve (GET) the Phase 5 evaluation report for a completed session."""

    permission_classes = (IsAuthenticated,)

    def get_throttles(self):
        if self.request.method == "POST":
            return [InterviewAIThrottle()]
        return []

    @extend_schema(responses={200: InterviewEvaluationDetailSerializer})
    def get(self, request: Request, session_id):
        evaluation = _get_owned_session_evaluation(request, session_id)
        return success_response(
            data=InterviewEvaluationDetailSerializer(evaluation).data,
            message="Interview evaluation retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(
        request=RequestEvaluationSerializer,
        responses={
            200: InterviewEvaluationDetailSerializer,
            202: InterviewEvaluationDetailSerializer,
        },
    )
    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        serializer = RequestEvaluationSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        weights = serializer.validated_data.get("weights")

        existing_eval = InterviewEvaluation.objects.filter(
            interview_session=session, user=request.user
        ).first()
        should_reserve = (
            existing_eval is None
            or existing_eval.status != InterviewEvaluation.Status.COMPLETED
        )
        usage_tx = None
        if should_reserve:
            try:
                usage_tx = reserve_feature_usage(
                    user=request.user,
                    feature_type="evaluations",
                    idempotency_key=request.headers.get("X-Idempotency-Key", "") or f"eval:{session.id}:{existing_eval.attempt_count if existing_eval else 0}",
                )
            except UsageQuotaExceededError as exc:
                return error_response(
                    message=str(exc),
                    errors={"quota": [str(exc)], "code": ["quota_exceeded"]},
                    status_code=status.HTTP_402_PAYMENT_REQUIRED,
                )

        try:
            evaluation, already_done = request_evaluation(
                session.id,
                request.user,
                custom_weights=weights,
                run_async=True,
            )
        except EvaluationStateError as exc:
            release_feature_usage(usage_tx, reason="evaluation_state_error")
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            release_feature_usage(usage_tx, reason="evaluation_request_error")
            raise

        if already_done:
            release_feature_usage(usage_tx, reason="already_completed")
        else:
            commit_feature_usage(usage_tx, reference_id=str(evaluation.id))

        evaluation = (
            InterviewEvaluation.objects.select_related("interview_session", "improvement_plan")
            .prefetch_related("question_evaluations")
            .get(id=evaluation.id)
        )
        code = (
            status.HTTP_200_OK
            if already_done and evaluation.status == InterviewEvaluation.Status.COMPLETED
            else status.HTTP_202_ACCEPTED
        )
        msg = (
            "Interview evaluation already completed."
            if code == status.HTTP_200_OK
            else "Interview evaluation scheduled."
        )
        return success_response(
            data=InterviewEvaluationDetailSerializer(evaluation).data,
            message=msg,
            status_code=code,
        )


class SessionEvaluationStatusView(APIView):
    """Lightweight polling endpoint returning the evaluation lifecycle status for a session."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: InterviewEvaluationStatusSerializer})
    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        evaluation = InterviewEvaluation.objects.filter(
            interview_session=session, user=request.user
        ).first()
        if evaluation is None:
            return success_response(
                data={
                    "id": None,
                    "interview_session_id": str(session.id),
                    "status": "not_started",
                    "attempt_count": 0,
                    "total_questions": session.turns.count(),
                    "answered_questions": session.turns.exclude(candidate_answer="").count(),
                    "evaluator_provider": "",
                    "evaluator_model": "",
                    "error_message": "",
                    "processing_started_at": None,
                    "completed_at": None,
                },
                message="Evaluation has not been requested for this session yet.",
                status_code=status.HTTP_200_OK,
            )
        return success_response(
            data=InterviewEvaluationStatusSerializer(evaluation).data,
            message="Evaluation status retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class SessionEvaluationQuestionsView(APIView):
    """Retrieve per-question evaluations and transcript evidence for a session."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: QuestionEvaluationSerializer(many=True)})
    def get(self, request: Request, session_id):
        evaluation = _get_owned_session_evaluation(request, session_id)
        items = evaluation.question_evaluations.order_by("turn_number")
        return success_response(
            data={
                "evaluation_id": str(evaluation.id),
                "status": evaluation.status,
                "questions": QuestionEvaluationSerializer(items, many=True).data,
            },
            message="Question evaluations retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class SessionImprovementPlanView(APIView):
    """Retrieve the personalized learning plan derived from a session's evaluation."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: ImprovementPlanSerializer})
    def get(self, request: Request, session_id):
        evaluation = _get_owned_session_evaluation(request, session_id)
        plan = getattr(evaluation, "improvement_plan", None)
        if plan is None:
            return success_response(
                data={
                    "evaluation_id": str(evaluation.id),
                    "status": evaluation.status,
                    "items": [],
                    "recommended_focus": [],
                    "estimated_total_minutes": 0,
                },
                message="Improvement plan is not available yet.",
                status_code=status.HTTP_200_OK,
            )
        return success_response(
            data=ImprovementPlanSerializer(plan).data,
            message="Improvement plan retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class EvaluationListView(APIView):
    """List the candidate's evaluation reports and compatible historical trend analytics."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: InterviewEvaluationListSerializer(many=True)})
    def get(self, request: Request):
        rubric_filter = (request.query_params.get("rubric_version") or "").strip() or None
        evaluations = (
            InterviewEvaluation.objects.filter(user=request.user)
            .select_related("interview_session", "improvement_plan")
            .order_by("-created_at")
        )
        history_summary = build_historical_performance_summary(
            request.user, rubric_version=rubric_filter
        )
        return success_response(
            data={
                "evaluations": InterviewEvaluationListSerializer(evaluations, many=True).data,
                "history_summary": history_summary,
            },
            message="Evaluations retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class EvaluationDetailView(APIView):
    """Retrieve a specific evaluation report owned by the authenticated candidate."""

    permission_classes = (IsAuthenticated, IsEvaluationOwner)

    @extend_schema(responses={200: InterviewEvaluationDetailSerializer})
    def get(self, request: Request, evaluation_id):
        evaluation = get_object_or_404(
            InterviewEvaluation.objects.select_related(
                "interview_session", "improvement_plan"
            ).prefetch_related("question_evaluations"),
            id=evaluation_id,
            user=request.user,
        )
        self.check_object_permissions(request, evaluation)
        return success_response(
            data=InterviewEvaluationDetailSerializer(evaluation).data,
            message="Evaluation report retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class EvaluationRetryView(APIView):
    """Safely retry a failed or needs_review evaluation job."""

    permission_classes = (IsAuthenticated, IsEvaluationOwner)
    throttle_classes = (InterviewAIThrottle,)

    @extend_schema(responses={202: InterviewEvaluationDetailSerializer})
    def post(self, request: Request, evaluation_id):
        evaluation = get_object_or_404(
            InterviewEvaluation.objects.select_related("interview_session"),
            id=evaluation_id,
            user=request.user,
        )
        self.check_object_permissions(request, evaluation)
        try:
            updated = retry_evaluation(evaluation.id, request.user, run_async=True)
        except EvaluationStateError as exc:
            return error_response(
                message=str(exc),
                errors={"evaluation": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )

        refreshed = (
            InterviewEvaluation.objects.select_related("interview_session", "improvement_plan")
            .prefetch_related("question_evaluations")
            .get(id=updated.id)
        )
        return success_response(
            data=InterviewEvaluationDetailSerializer(refreshed).data,
            message="Evaluation retry scheduled.",
            status_code=status.HTTP_202_ACCEPTED,
        )
