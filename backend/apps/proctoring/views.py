from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.settings import api_settings
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.proctoring.models import (
    ProctoringEvent,
    ProctoringReview,
    ProctoringSession,
)
from apps.proctoring.permissions import IsProctoringAdmin, IsProctoringSessionOwner
from apps.proctoring.providers import get_proctoring_capabilities
from apps.proctoring.serializers import (
    AdminAppealResolveSerializer,
    AdminAppealSerializer,
    AdminReviewDetailSerializer,
    AdminReviewListSerializer,
    AdminReviewResolveSerializer,
    CandidateAppealSerializer,
    ProctoringAppealCreateSerializer,
    ProctoringConsentSubmitSerializer,
    ProctoringEventSerializer,
    ProctoringPolicySerializer,
    ProctoringPreflightUpdateSerializer,
    ProctoringSessionCreateSerializer,
    ProctoringSessionSerializer,
)
from apps.proctoring.services.appeal_service import resolve_appeal, submit_appeal
from apps.proctoring.services.event_processor import (
    EventValidationError,
    ingest_proctoring_events,
)
from apps.proctoring.services.policy_seed import seed_default_policies
from apps.proctoring.services.retention_service import delete_candidate_session_telemetry
from apps.proctoring.services.review_service import list_reviews_for_admin, resolve_review
from apps.proctoring.services.session_service import (
    ProctoringStateError,
    complete_proctoring_session,
    create_or_get_proctoring_session,
    record_consent,
    update_preflight_and_start,
)


def _get_owned_session(request: Request, session_id) -> ProctoringSession:
    return get_object_or_404(
        ProctoringSession.objects.select_related("policy", "consent_record", "review").prefetch_related(
            "appeals"
        ),
        id=session_id,
        user=request.user,
    )


class ProctoringPolicyListView(APIView):
    """List active proctoring policies and honest browser capability descriptors."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: ProctoringPolicySerializer(many=True)})
    def get(self, request: Request):
        policies = seed_default_policies()
        return success_response(
            data={
                "policies": ProctoringPolicySerializer(policies, many=True).data,
                "capabilities": get_proctoring_capabilities(),
            },
            message="Proctoring policies and capabilities retrieved.",
        )


class ProctoringSessionListCreateView(APIView):
    """List current candidate's proctoring sessions or create/reuse one for an assessment."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        sessions = (
            ProctoringSession.objects.filter(user=request.user)
            .select_related("policy", "consent_record", "review")
            .prefetch_related("appeals")
            .order_by("-created_at")[:50]
        )
        return success_response(
            data={"sessions": ProctoringSessionSerializer(sessions, many=True).data},
            message="Proctoring sessions retrieved.",
        )

    @extend_schema(request=ProctoringSessionCreateSerializer, responses={201: ProctoringSessionSerializer})
    def post(self, request: Request):
        serializer = ProctoringSessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        try:
            session = create_or_get_proctoring_session(
                user=request.user,
                assessment_type=v["assessment_type"],
                interview_session_id=v.get("interview_session_id"),
                placement_round_id=v.get("placement_round_id"),
                policy_code=v.get("policy_code") or None,
                browser_capabilities=v.get("browser_capabilities") or {},
            )
        except ProctoringStateError as exc:
            return error_response(
                message=str(exc),
                errors={"session": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data=ProctoringSessionSerializer(session).data,
            message="Proctoring session initialized.",
            status_code=status.HTTP_201_CREATED,
        )


class ProctoringSessionDetailView(APIView):
    """Retrieve a single owned proctoring session."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        return success_response(
            data=ProctoringSessionSerializer(session).data,
            message="Proctoring session retrieved.",
        )


class ProctoringConsentView(APIView):
    """Record explicit informed consent or decline before any monitoring activates."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        serializer = ProctoringConsentSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            updated = record_consent(
                session=session,
                user=request.user,
                accepted=serializer.validated_data["accepted"],
                client_user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
        except ProctoringStateError as exc:
            return error_response(
                message=str(exc),
                errors={"consent": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=ProctoringSessionSerializer(updated).data,
            message=(
                "Proctoring consent accepted."
                if updated.consent_status == ProctoringSession.ConsentStatus.ACCEPTED
                else "Proctoring consent declined."
            ),
        )


class ProctoringPreflightView(APIView):
    """Record camera/mic/fullscreen preflight checks and optionally activate monitoring."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        serializer = ProctoringPreflightUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        try:
            updated = update_preflight_and_start(
                session=session,
                user=request.user,
                camera_permission=v.get("camera_permission"),
                microphone_permission=v.get("microphone_permission"),
                fullscreen_status=v.get("fullscreen_status"),
                vision_model_status=v.get("vision_model_status"),
                audio_monitor_status=v.get("audio_monitor_status"),
                browser_capabilities=v.get("browser_capabilities"),
                start_monitoring=bool(v.get("start_monitoring", False)),
            )
        except ProctoringStateError as exc:
            return error_response(
                message=str(exc),
                errors={"preflight": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=ProctoringSessionSerializer(updated).data,
            message="Pre-flight status updated.",
        )


class ProctoringEventThrottle(UserRateThrottle):
    """Rate limit high-frequency event ingestion while respecting dynamic settings."""

    scope = "proctoring_events"

    def get_rate(self) -> str | None:
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return super().get_rate()


class ProctoringEventsView(APIView):
    """List or ingest rate-limited proctoring events for an owned session."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def get_throttles(self):
        if self.request.method == "POST":
            return [ProctoringEventThrottle()]
        return []

    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        events = session.events.all().order_by("sequence_number", "occurred_at")
        return success_response(
            data={"events": ProctoringEventSerializer(events, many=True).data},
            message="Proctoring events retrieved.",
        )

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)

        if isinstance(request.data, dict) and isinstance(request.data.get("events"), list):
            events_payload = request.data["events"]
        elif isinstance(request.data, dict) and request.data.get("event_type"):
            events_payload = [request.data]
        else:
            return error_response(
                message="Provide an 'event_type' object or an 'events' array.",
                errors={"events": ["Invalid event payload format."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = ingest_proctoring_events(
                session=session,
                user=request.user,
                events_payload=events_payload,
            )
        except (EventValidationError, ProctoringStateError) as exc:
            return error_response(
                message=str(exc),
                errors={"events": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data={
                "created_count": result["created_count"],
                "skipped_duplicates": result["skipped_duplicates"],
                "events": ProctoringEventSerializer(result["created_events"], many=True).data,
                "risk_score": result["risk_score"],
                "risk_level": result["risk_level"],
                "review_status": result["review_status"],
                "session_status": result["session_status"],
                "warning_triggered": result["warning_triggered"],
                "warning_level": result["warning_level"],
                "warning_message": result["warning_message"],
                "auto_paused": result["auto_paused"],
            },
            message="Proctoring events recorded.",
            status_code=status.HTTP_201_CREATED,
        )


class ProctoringCompleteView(APIView):
    """Complete monitoring and finalize server risk computation + retention timer."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        completed = complete_proctoring_session(session=session, user=request.user)
        return success_response(
            data=ProctoringSessionSerializer(completed).data,
            message="Proctoring session completed.",
        )


class ProctoringSummaryView(APIView):
    """Retrieve candidate-safe post-assessment integrity report & event explanations."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        events = list(
            session.events.filter(is_duplicate_suppressed=False).order_by(
                "sequence_number", "occurred_at"
            )
        )
        return success_response(
            data={
                "session": ProctoringSessionSerializer(session).data,
                "events": ProctoringEventSerializer(events, many=True).data,
                "disclaimer": (
                    "Automated proctoring indicators highlight signals such as focus changes, "
                    "fullscreen exits, or local sensor detections for human context. "
                    "They are never automatic proof of misconduct or rejection."
                ),
            },
            message="Proctoring integrity summary retrieved.",
        )


class ProctoringAppealsView(APIView):
    """List or submit candidate appeals for flagged events or review outcomes."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def get(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        appeals = session.appeals.all().order_by("-created_at")
        return success_response(
            data={"appeals": CandidateAppealSerializer(appeals, many=True).data},
            message="Appeals retrieved.",
        )

    def post(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        serializer = ProctoringAppealCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        appeal = submit_appeal(
            session=session,
            user=request.user,
            explanation=v["explanation"],
            reason_category=v["reason_category"],
            related_event_id=v.get("related_event_id"),
        )
        return success_response(
            data=CandidateAppealSerializer(appeal).data,
            message="Appeal submitted for human review.",
            status_code=status.HTTP_201_CREATED,
        )


class ProctoringDeleteTelemetryView(APIView):
    """Allow candidate to purge non-held completed session metadata under retention rights."""

    permission_classes = (IsAuthenticated, IsProctoringSessionOwner)

    def delete(self, request: Request, session_id):
        session = _get_owned_session(request, session_id)
        self.check_object_permissions(request, session)
        try:
            res = delete_candidate_session_telemetry(session=session, user=request.user)
        except ValueError as exc:
            return error_response(
                message=str(exc),
                errors={"retention": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=res,
            message="Proctoring telemetry metadata purged.",
        )


class AdminProctoringReviewListView(APIView):
    """Admin review queue listing flagged sessions and appeal counts."""

    permission_classes = (IsAuthenticated, IsProctoringAdmin)

    def get(self, request: Request):
        status_filter = request.query_params.get("status")
        reviews = list_reviews_for_admin(status_filter=status_filter)
        return success_response(
            data={"reviews": AdminReviewListSerializer(reviews, many=True).data},
            message="Admin proctoring review queue retrieved.",
        )


class AdminProctoringReviewDetailView(APIView):
    """Admin detail endpoint exposing full timeline, risk explanation, appeals, and audit logs."""

    permission_classes = (IsAuthenticated, IsProctoringAdmin)

    def get(self, request: Request, review_id):
        review = get_object_or_404(
            ProctoringReview.objects.select_related(
                "session", "session__user", "session__policy", "session__consent_record", "reviewer"
            ).prefetch_related(
                "session__events",
                "session__appeals",
                "session__risk_snapshots",
                "session__audit_logs",
                "session__audit_logs__actor",
            ),
            id=review_id,
        )
        return success_response(
            data=AdminReviewDetailSerializer(review).data,
            message="Admin review detail retrieved.",
        )


class AdminProctoringReviewResolveView(APIView):
    """Admin action to verify events (`valid|invalid|inconclusive`) and resolve a review."""

    permission_classes = (IsAuthenticated, IsProctoringAdmin)

    def post(self, request: Request, review_id):
        serializer = AdminReviewResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        review = resolve_review(
            review_id=review_id,
            admin_user=request.user,
            status=v["status"],
            candidate_summary_note=v.get("candidate_summary_note", ""),
            private_admin_notes=v.get("private_admin_notes", ""),
            final_decision=v.get("final_decision", ""),
            event_updates=v.get("event_updates") or [],
        )
        return success_response(
            data=AdminReviewDetailSerializer(review).data,
            message="Proctoring review updated and audited.",
        )


class AdminProctoringAppealResolveView(APIView):
    """Admin action to resolve a candidate appeal with audit logging."""

    permission_classes = (IsAuthenticated, IsProctoringAdmin)

    def post(self, request: Request, appeal_id):
        serializer = AdminAppealResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        appeal = resolve_appeal(
            appeal_id=appeal_id,
            admin_user=request.user,
            status=v["status"],
            resolution_note=v.get("resolution_note", ""),
            private_admin_notes=v.get("private_admin_notes", ""),
        )
        return success_response(
            data=AdminAppealSerializer(appeal).data,
            message="Candidate appeal resolved and audited.",
        )
