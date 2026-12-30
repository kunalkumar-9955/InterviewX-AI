from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.interviews.models import InterviewSession
from apps.interviews.permissions import IsSessionOwner
from apps.interviews.serializers import (
    InterviewAnswerSerializer,
    InterviewCreateSerializer,
    InterviewSessionDetailSerializer,
    InterviewSessionListSerializer,
    InterviewTurnPublicSerializer,
)
from apps.interviews.services.conversation_orchestrator import (
    DuplicateSubmissionError,
    RecoverableTurnAIError,
    TurnInProgressError,
    cancel_interview_session,
    create_interview_session,
    end_interview_session,
    pause_interview_session,
    resume_interview_session,
    retry_pending_turn,
    start_interview_session,
    submit_candidate_answer,
)
from apps.interviews.services.conversation_state import InvalidStateTransitionError
from apps.interviews.throttling import InterviewAIThrottle
from apps.saas.services.usage_service import (
    UsageQuotaExceededError,
    commit_feature_usage,
    release_feature_usage,
    reserve_feature_usage,
)


def _get_owned_session(request: Request, session_id) -> InterviewSession:
    return get_object_or_404(
        InterviewSession.objects.select_related("resume").prefetch_related("turns"),
        id=session_id,
        user=request.user,
    )


class InterviewSessionListCreateView(APIView):
    """List current user's interview history or configure a new interview session."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: InterviewSessionListSerializer(many=True)})
    def get(self, request: Request):
        sessions = (
            InterviewSession.objects.filter(user=request.user)
            .select_related("resume")
            .order_by("-created_at")
        )
        return success_response(
            data={"sessions": InterviewSessionListSerializer(sessions, many=True).data},
            message="Interview sessions retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(
        request=InterviewCreateSerializer,
        responses={201: InterviewSessionDetailSerializer},
    )
    def post(self, request: Request):
        serializer = InterviewCreateSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data

        try:
            usage_tx = reserve_feature_usage(
                user=request.user,
                feature_type="interviews",
                idempotency_key=request.headers.get("X-Idempotency-Key", ""),
            )
        except UsageQuotaExceededError as exc:
            return error_response(
                message=str(exc),
                errors={"quota": [str(exc)], "code": ["quota_exceeded"]},
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
            )

        try:
            session = create_interview_session(
                user=request.user,
                interview_type=v["interview_type"],
                persona=v["persona"],
                target_role=v["target_role"],
                experience_level=v["experience_level"],
                duration_minutes=v["duration_minutes"],
                difficulty=v["difficulty"],
                focus_topics=v.get("focus_topics", []),
                resume=v.get("resume_id"),
            )
        except Exception:
            release_feature_usage(usage_tx, reason="interview_create_error")
            raise

        commit_feature_usage(usage_tx, reference_id=str(session.id))
        return success_response(
            data=InterviewSessionDetailSerializer(session).data,
            message="Interview session created.",
            status_code=status.HTTP_201_CREATED,
        )


class InterviewSessionDetailView(APIView):
    """Retrieve full details for an owned interview session."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    @extend_schema(responses={200: InterviewSessionDetailSerializer})
    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        return success_response(
            data=InterviewSessionDetailSerializer(session).data,
            message="Interview session retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class InterviewStartView(APIView):
    """Start a draft interview and generate its opening question."""

    permission_classes = (IsAuthenticated, IsSessionOwner)
    throttle_classes = (InterviewAIThrottle,)

    @extend_schema(responses={200: InterviewSessionDetailSerializer})
    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)

        try:
            started_session = start_interview_session(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except TurnInProgressError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        except RecoverableTurnAIError as exc:
            return error_response(
                message=exc.user_message,
                errors={"ai": [exc.user_message]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data=InterviewSessionDetailSerializer(started_session).data,
            message="Interview started successfully.",
            status_code=status.HTTP_200_OK,
        )


class InterviewCurrentQuestionView(APIView):
    """Retrieve the current question and progress for an owned interview session."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        current_turn = session.turns.order_by("-turn_number").first()
        return success_response(
            data={
                "session_id": str(session.id),
                "status": session.status,
                "current_stage": session.current_stage,
                "current_topic": session.current_topic,
                "current_difficulty": session.current_difficulty,
                "question_count": session.question_count,
                "max_questions": session.max_questions,
                "current_question": session.current_question,
                "current_question_type": session.current_question_type,
                "turn": (
                    InterviewTurnPublicSerializer(current_turn).data
                    if current_turn is not None
                    else None
                ),
            },
            message="Current question retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class InterviewAnswerView(APIView):
    """Submit a candidate answer and receive the interviewer's dynamic next turn."""

    permission_classes = (IsAuthenticated, IsSessionOwner)
    throttle_classes = (InterviewAIThrottle,)

    @extend_schema(
        request=InterviewAnswerSerializer,
        responses={200: InterviewSessionDetailSerializer},
    )
    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)

        serializer = InterviewAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            updated_session, latest_turn, was_duplicate = submit_candidate_answer(
                session_id=session.id,
                user=request.user,
                answer_text=serializer.validated_data["answer"],
                submission_id=serializer.validated_data.get("submission_id"),
            )
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except (TurnInProgressError, DuplicateSubmissionError) as exc:
            return error_response(
                message=str(exc),
                errors={"answer": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        except RecoverableTurnAIError as exc:
            return error_response(
                message=exc.user_message,
                errors={"ai": [exc.user_message]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "session": InterviewSessionDetailSerializer(updated_session).data,
                "latest_turn": InterviewTurnPublicSerializer(latest_turn).data,
                "idempotent_replay": was_duplicate,
            },
            message="Answer processed successfully.",
            status_code=status.HTTP_200_OK,
        )


class InterviewRetryTurnView(APIView):
    """Retry AI generation for a turn whose candidate answer was already persisted."""

    permission_classes = (IsAuthenticated, IsSessionOwner)
    throttle_classes = (InterviewAIThrottle,)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)

        try:
            updated_session, latest_turn = retry_pending_turn(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except TurnInProgressError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        except RecoverableTurnAIError as exc:
            return error_response(
                message=exc.user_message,
                errors={"ai": [exc.user_message]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "session": InterviewSessionDetailSerializer(updated_session).data,
                "latest_turn": InterviewTurnPublicSerializer(latest_turn).data,
            },
            message="Turn retried successfully.",
            status_code=status.HTTP_200_OK,
        )


class InterviewPauseView(APIView):
    """Pause an active interview session."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        try:
            updated = pause_interview_session(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except TurnInProgressError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        return success_response(
            data=InterviewSessionDetailSerializer(updated).data,
            message="Interview paused.",
            status_code=status.HTTP_200_OK,
        )


class InterviewResumeView(APIView):
    """Resume a paused interview session."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        try:
            updated = resume_interview_session(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=InterviewSessionDetailSerializer(updated).data,
            message="Interview resumed.",
            status_code=status.HTTP_200_OK,
        )


class InterviewEndView(APIView):
    """Complete an active or paused interview and generate evaluation summary."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        try:
            updated = end_interview_session(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except TurnInProgressError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        return success_response(
            data=InterviewSessionDetailSerializer(updated).data,
            message="Interview completed.",
            status_code=status.HTTP_200_OK,
        )


class InterviewCancelView(APIView):
    """Cancel a draft, active, or paused interview session."""

    permission_classes = (IsAuthenticated, IsSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        try:
            updated = cancel_interview_session(session.id, request.user)
        except InvalidStateTransitionError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except TurnInProgressError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        return success_response(
            data=InterviewSessionDetailSerializer(updated).data,
            message="Interview cancelled.",
            status_code=status.HTTP_200_OK,
        )
