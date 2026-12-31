from django.db import transaction
from django.db.models import Avg, Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.common.throttling import CodingExecutionThrottle
from apps.interviews.throttling import InterviewAIThrottle
from apps.placements.models import (
    AssessmentAttempt,
    CodingSubmission,
    Company,
    CompanyRecruitmentTemplate,
    CompanyRole,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementRound,
    PlacementRoundResult,
    RecruitmentRoundTemplate,
)
from apps.placements.permissions import IsPlacementAdmin, IsPlacementDriveOwner
from apps.placements.providers import get_code_execution_provider
from apps.placements.serializers import (
    AdminCompanyRoleSerializer,
    AdminCompanySerializer,
    AdminTemplateCreateSerializer,
    AssessmentAnswerStateSerializer,
    CodingRunRequestSerializer,
    CodingSubmissionCreateSerializer,
    CodingSubmissionSerializer,
    CompanyDetailSerializer,
    CompanyListSerializer,
    CompanyRecruitmentTemplateSerializer,
    CompanyRoleSerializer,
    CreatePlacementDriveSerializer,
    EligibilityInputSerializer,
    PlacementAuditEventSerializer,
    PlacementDriveDetailSerializer,
    PlacementDriveListSerializer,
    PlacementFinalReportSerializer,
    PlacementRoundSerializer,
    SaveAnswersBatchSerializer,
)
from apps.placements.services.company_service import (
    get_company_detail,
    list_companies,
    list_company_roles,
)
from apps.placements.services.company_template_service import list_active_templates
from apps.placements.services.eligibility_service import evaluate_candidate_eligibility
from apps.placements.services.placement_drive_service import (
    DuplicateActiveDriveError,
    PlacementDriveError,
    cancel_placement_drive,
    create_placement_drive,
    start_placement_drive,
)
from apps.placements.services.placement_report_service import build_or_update_final_report
from apps.placements.services.result_service import serialize_visible_round_result
from apps.placements.services.round_orchestrator import (
    RoundOrchestrationError,
    _advance_or_finalize_drive,
    refresh_drive_progression,
    review_coding_solution_static,
    run_coding_sample_tests,
    save_round_answers,
    start_placement_round,
    submit_coding_solution,
    submit_placement_round,
)
from apps.placements.services.schedule_service import advance_simulation_clock
from apps.resumes.models import Resume
from apps.saas.services.usage_service import (
    UsageQuotaExceededError,
    commit_feature_usage,
    release_feature_usage,
    reserve_feature_usage,
)


def _get_owned_drive(request: Request, drive_id) -> PlacementDrive:
    return get_object_or_404(
        PlacementDrive.objects.select_related(
            "company", "role", "template", "resume", "final_report"
        ).prefetch_related("rounds__round_result", "rounds__interview_session"),
        id=drive_id,
        user=request.user,
    )


def _get_owned_round(request: Request, drive_id, round_id) -> tuple[PlacementDrive, PlacementRound]:
    drive = _get_owned_drive(request, drive_id)
    placement_round = get_object_or_404(
        PlacementRound.objects.select_related(
            "drive", "interview_session", "assessment_attempt", "round_result"
        ),
        id=round_id,
        drive=drive,
    )
    return drive, placement_round


class CompanyListView(APIView):
    """Browse active companies in the placement simulator catalogue."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: CompanyListSerializer(many=True)})
    def get(self, request: Request):
        search = str(request.query_params.get("search") or "")
        category = str(request.query_params.get("category") or "")
        role_q = str(request.query_params.get("role") or "")
        companies = list_companies(search=search, category=category, role_query=role_q)
        return success_response(
            data={"companies": CompanyListSerializer(companies, many=True).data},
            message="Companies retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class CompanyDetailView(APIView):
    """Retrieve company profile, roles, verification metadata, and templates."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: CompanyDetailSerializer})
    def get(self, request: Request, company_id):
        try:
            company = get_company_detail(company_id)
        except Company.DoesNotExist:
            return error_response(
                message="Company not found.",
                errors={"company": ["Company not found."]},
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return success_response(
            data=CompanyDetailSerializer(company).data,
            message="Company details retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class CompanyRoleListView(APIView):
    """List active roles and templates for a specific company."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: CompanyRoleSerializer(many=True)})
    def get(self, request: Request, company_id):
        get_object_or_404(Company, id=company_id, is_active=True)
        roles = list_company_roles(company_id)
        return success_response(
            data={"roles": CompanyRoleSerializer(roles, many=True).data},
            message="Company roles retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class RecruitmentTemplateListView(APIView):
    """List active recruitment templates."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: CompanyRecruitmentTemplateSerializer(many=True)})
    def get(self, request: Request):
        company_id = request.query_params.get("company_id")
        role_id = request.query_params.get("role_id")
        templates = list_active_templates(company_id=company_id, role_id=role_id)
        return success_response(
            data={"templates": CompanyRecruitmentTemplateSerializer(templates, many=True).data},
            message="Recruitment templates retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class EligibilityCheckView(APIView):
    """Preview candidate eligibility without creating a drive."""

    permission_classes = (IsAuthenticated,)

    def post(self, request: Request):
        template_id = request.data.get("template_id")
        company_id = request.data.get("company_id")
        role_id = request.data.get("role_id")
        resume_id = request.data.get("resume_id")

        if template_id:
            template = get_object_or_404(CompanyRecruitmentTemplate, id=template_id, is_active=True)
        elif company_id and role_id:
            template = get_object_or_404(
                CompanyRecruitmentTemplate, company_id=company_id, role_id=role_id, is_active=True
            )
        else:
            return error_response(
                message="Provide template_id or company_id and role_id.",
                errors={"template": ["Template identifier required."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        resume = None
        if resume_id:
            resume = get_object_or_404(Resume, id=resume_id, user=request.user)

        elig_ser = EligibilityInputSerializer(
            data=request.data.get("candidate_eligibility_input") or {}
        )
        elig_ser.is_valid(raise_exception=True)
        status_val, details = evaluate_candidate_eligibility(
            user=request.user,
            template=template,
            candidate_input=elig_ser.validated_data,
            resume=resume,
            practice_override=bool(request.data.get("practice_override", False)),
        )
        return success_response(
            data={"eligibility_status": status_val, "details": details},
            message="Eligibility evaluation completed.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveListCreateView(APIView):
    """List candidate's placement drives or register for a new simulation drive."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={200: PlacementDriveListSerializer(many=True)})
    def get(self, request: Request):
        drives = (
            PlacementDrive.objects.filter(user=request.user)
            .select_related("company", "role")
            .order_by("-created_at")
        )
        return success_response(
            data={"drives": PlacementDriveListSerializer(drives, many=True).data},
            message="Placement drives retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(
        request=CreatePlacementDriveSerializer,
        responses={201: PlacementDriveDetailSerializer},
    )
    def post(self, request: Request):
        ser = CreatePlacementDriveSerializer(
            data=request.data, context={"request": request}
        )
        ser.is_valid(raise_exception=True)
        v = ser.validated_data

        try:
            usage_tx = reserve_feature_usage(
                user=request.user,
                feature_type="placements",
                idempotency_key=request.headers.get("X-Idempotency-Key", ""),
            )
        except UsageQuotaExceededError as exc:
            return error_response(
                message=str(exc),
                errors={"quota": [str(exc)], "code": ["quota_exceeded"]},
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
            )

        try:
            drive = create_placement_drive(
                user=request.user,
                company_id=v["company_id"],
                role_id=v["role_id"],
                template_id=v.get("template_id"),
                resume=v.get("resume_id"),
                schedule_mode=v["schedule_mode"],
                candidate_eligibility_input=v.get("candidate_eligibility_input"),
                practice_override=v["practice_override"],
                allow_duplicate_active=v["allow_duplicate_active"],
                user_timezone=v["user_timezone"],
                custom_schedules=v.get("custom_schedules"),
            )
        except DuplicateActiveDriveError as exc:
            release_feature_usage(usage_tx, reason="duplicate_active_drive")
            return error_response(
                message=str(exc),
                errors={"drive": [str(exc)]},
                status_code=status.HTTP_409_CONFLICT,
            )
        except PlacementDriveError as exc:
            release_feature_usage(usage_tx, reason="placement_drive_error")
            return error_response(
                message=str(exc),
                errors={"drive": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            release_feature_usage(usage_tx, reason="placement_drive_unexpected_error")
            raise

        commit_feature_usage(usage_tx, reference_id=str(drive.id))

        return success_response(
            data=PlacementDriveDetailSerializer(drive).data,
            message="Placement drive registered successfully.",
            status_code=status.HTTP_201_CREATED,
        )


class PlacementDriveDetailView(APIView):
    """Retrieve owned placement drive details, syncing interview/result state automatically."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    @extend_schema(responses={200: PlacementDriveDetailSerializer})
    def get(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        drive = refresh_drive_progression(drive.id, request.user)
        return success_response(
            data=PlacementDriveDetailSerializer(drive).data,
            message="Placement drive retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveOverviewView(APIView):
    """Return full round overview, schedule, criteria, and preparation guidance before starting."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def get(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        drive = refresh_drive_progression(drive.id, request.user)
        return success_response(
            data={
                "drive": PlacementDriveDetailSerializer(drive).data,
                "rounds": PlacementRoundSerializer(drive.rounds.order_by("round_number"), many=True).data,
                "disclaimer": (drive.template_snapshot or {}).get("affiliation_disclaimer", ""),
            },
            message="Placement drive overview retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveStartView(APIView):
    """Start an owned placement drive."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def post(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        try:
            started = start_placement_drive(drive.id, request.user)
        except PlacementDriveError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=PlacementDriveDetailSerializer(started).data,
            message="Placement drive started.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveCancelView(APIView):
    """Withdraw from an active/ready placement drive."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def post(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        try:
            cancelled = cancel_placement_drive(drive.id, request.user)
            build_or_update_final_report(cancelled)
        except PlacementDriveError as exc:
            return error_response(
                message=str(exc),
                errors={"status": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=PlacementDriveDetailSerializer(
                _get_owned_drive(request, drive_id)
            ).data,
            message="Placement drive withdrawn.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveAdvanceClockView(APIView):
    """Advance the simulation clock offset for accelerated testing of multi-day schedules."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def post(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        hours = float(request.data.get("hours") or 0.0)
        minutes = int(request.data.get("minutes") or 0)
        advance_simulation_clock(drive, hours=hours, minutes=minutes)
        updated = refresh_drive_progression(drive.id, request.user)
        return success_response(
            data=PlacementDriveDetailSerializer(updated).data,
            message="Simulation clock advanced.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundListView(APIView):
    """List all rounds for an owned placement drive."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def get(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        drive = refresh_drive_progression(drive.id, request.user)
        return success_response(
            data={"rounds": PlacementRoundSerializer(drive.rounds.order_by("round_number"), many=True).data},
            message="Placement rounds retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundStartView(APIView):
    """Start a specific unlocked placement round."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        try:
            started_round = start_placement_round(drive.id, round_id, request.user)
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"round": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=PlacementRoundSerializer(started_round).data,
            message="Placement round started.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundQuestionsView(APIView):
    """Retrieve active round questions, timer metadata, and saved candidate answers."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def get(self, request: Request, drive_id, round_id):
        drive, placement_round = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        sandbox_ok, sandbox_reason = get_code_execution_provider().is_available()

        attempt = getattr(placement_round, "assessment_attempt", None)
        if attempt is None:
            return success_response(
                data={
                    "round": PlacementRoundSerializer(placement_round).data,
                    "attempt": None,
                    "items": [],
                    "coding_sandbox": {"available": sandbox_ok, "reason": sandbox_reason},
                    "coding_submissions": [],
                },
                message="Round has not started assessment attempt yet.",
                status_code=status.HTTP_200_OK,
            )

        answers = attempt.answers.select_related("question").order_by("question_order")
        coding_subs = CodingSubmission.objects.filter(
            placement_round=placement_round, user=request.user
        ).order_by("-submitted_at")
        remaining_seconds = max(
            0, int((attempt.expires_at - timezone.now()).total_seconds())
        )
        return success_response(
            data={
                "round": PlacementRoundSerializer(placement_round).data,
                "attempt": {
                    "id": str(attempt.id),
                    "status": attempt.status,
                    "started_at": attempt.started_at.isoformat(),
                    "expires_at": attempt.expires_at.isoformat(),
                    "remaining_seconds": remaining_seconds,
                    "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
                },
                "items": AssessmentAnswerStateSerializer(answers, many=True).data,
                "coding_sandbox": {"available": sandbox_ok, "reason": sandbox_reason},
                "coding_submissions": CodingSubmissionSerializer(coding_subs, many=True).data,
            },
            message="Assessment questions retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundAnswersView(APIView):
    """Auto-save candidate answers during an active assessment round."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        ser = SaveAnswersBatchSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        try:
            attempt, was_expired = save_round_answers(
                drive_id=drive.id,
                round_id=round_id,
                user=request.user,
                answers_payload=ser.validated_data["answers"],
            )
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"answers": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        return success_response(
            data={
                "attempt_id": str(attempt.id),
                "status": attempt.status,
                "auto_expired": was_expired,
            },
            message="Assessment timer expired; answers auto-submitted."
            if was_expired
            else "Answers saved.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundCodingRunView(APIView):
    """Run candidate code against visible sample tests or custom stdin in isolated Docker sandbox."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)
    throttle_classes = (CodingExecutionThrottle,)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        ser = CodingRunRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data
        try:
            run_data = run_coding_sample_tests(
                drive_id=drive.id,
                round_id=round_id,
                user=request.user,
                question_id=v["question_id"],
                language=v["language"],
                source_code=v["source_code"],
                custom_input=v.get("custom_input"),
            )
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"coding": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=run_data,
            message=run_data.get("message") or "Sample test run finished.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundCodingReviewView(APIView):
    """Optional AI static complexity & code quality feedback (never claims runtime test execution)."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)
    throttle_classes = (InterviewAIThrottle,)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        ser = CodingSubmissionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data
        try:
            review = review_coding_solution_static(
                drive_id=drive.id,
                round_id=round_id,
                user=request.user,
                question_id=v["question_id"],
                language=v["language"],
                source_code=v["source_code"],
            )
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"coding": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=review,
            message=review.get("notice") or "Static review complete.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundCodingSubmitView(APIView):
    """Submit code solution safely against isolated Docker sandbox without faking execution."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)
    throttle_classes = (CodingExecutionThrottle,)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        ser = CodingSubmissionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data
        try:
            sub = submit_coding_solution(
                drive_id=drive.id,
                round_id=round_id,
                user=request.user,
                question_id=v["question_id"],
                language=v["language"],
                source_code=v["source_code"],
            )
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"coding": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=CodingSubmissionSerializer(sub).data,
            message="Code submission recorded.",
            status_code=status.HTTP_201_CREATED,
        )


class PlacementRoundSubmitView(APIView):
    """Idempotently submit and evaluate an assessment/coding/interview placement round."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)
    throttle_classes = (InterviewAIThrottle,)

    def post(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        submission_id = str(request.data.get("submission_id") or "")
        try:
            submitted_round, idempotent = submit_placement_round(
                drive_id=drive.id,
                round_id=round_id,
                user=request.user,
                submission_id=submission_id,
            )
        except RoundOrchestrationError as exc:
            return error_response(
                message=str(exc),
                errors={"round": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        refreshed_drive = _get_owned_drive(request, drive.id)
        return success_response(
            data={
                "idempotent_replay": idempotent,
                "round": PlacementRoundSerializer(submitted_round).data,
                "drive": PlacementDriveDetailSerializer(refreshed_drive).data,
                "result": serialize_visible_round_result(submitted_round, refreshed_drive),
            },
            message="Round submitted.",
            status_code=status.HTTP_200_OK,
        )


class PlacementRoundResultView(APIView):
    """Retrieve round result if scheduled announcement time has passed."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def get(self, request: Request, drive_id, round_id):
        drive, _ = _get_owned_round(request, drive_id, round_id)
        self.check_object_permissions(request, drive)
        refreshed_drive = refresh_drive_progression(drive.id, request.user)
        placement_round = refreshed_drive.rounds.get(id=round_id)
        return success_response(
            data=serialize_visible_round_result(placement_round, refreshed_drive),
            message="Round result status retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementDriveResultsView(APIView):
    """Retrieve the complete Final Placement Report and announced round results for a drive."""

    permission_classes = (IsAuthenticated, IsPlacementDriveOwner)

    def get(self, request: Request, drive_id):
        drive = _get_owned_drive(request, drive_id)
        self.check_object_permissions(request, drive)
        drive = refresh_drive_progression(drive.id, request.user)
        report = build_or_update_final_report(drive)
        rounds = drive.rounds.select_related("round_result", "interview_session").order_by("round_number")
        round_results = [serialize_visible_round_result(r, drive) for r in rounds]
        return success_response(
            data={
                "drive": PlacementDriveDetailSerializer(drive).data,
                "final_report": PlacementFinalReportSerializer(report).data,
                "round_results": round_results,
            },
            message="Placement drive report retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class PlacementHistoryView(APIView):
    """List candidate's past & active placement simulations with summary statistics."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        drives = (
            PlacementDrive.objects.filter(user=request.user)
            .select_related("company", "role", "final_report")
            .order_by("-created_at")
        )
        completed = [d for d in drives if d.status in {PlacementDrive.Status.COMPLETED, PlacementDrive.Status.REJECTED}]
        selected_count = sum(
            1 for d in completed if d.final_outcome == PlacementDrive.FinalOutcome.SIMULATED_SELECTION
        )
        scores = [
            d.final_report.overall_percentage
            for d in drives
            if getattr(d, "final_report", None) and d.final_report.overall_percentage is not None
        ]
        avg_score = round(sum(scores) / len(scores), 1) if scores else None
        return success_response(
            data={
                "drives": PlacementDriveListSerializer(drives, many=True).data,
                "summary": {
                    "total_drives": len(drives),
                    "completed_drives": len(completed),
                    "simulated_selections": selected_count,
                    "average_overall_percentage": avg_score,
                },
            },
            message="Placement history retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


# --- Admin Endpoints (Strict IsPlacementAdmin Permission) ---


class AdminCompanyListCreateView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def get(self, request: Request):
        companies = Company.objects.all().order_by("name")
        return success_response(
            data={"companies": AdminCompanySerializer(companies, many=True).data},
            message="Admin company catalogue retrieved.",
            status_code=status.HTTP_200_OK,
        )

    def post(self, request: Request):
        ser = AdminCompanySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        company = ser.save()
        PlacementAuditEvent.objects.create(
            actor=request.user,
            company=company,
            action="admin.company.created",
            details={"name": company.name, "slug": company.slug},
        )
        return success_response(
            data=AdminCompanySerializer(company).data,
            message="Company created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminCompanyDetailView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def patch(self, request: Request, company_id):
        company = get_object_or_404(Company, id=company_id)
        ser = AdminCompanySerializer(company, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        updated = ser.save()
        PlacementAuditEvent.objects.create(
            actor=request.user,
            company=updated,
            action="admin.company.updated",
            details={"fields": sorted(request.data.keys())},
        )
        return success_response(
            data=AdminCompanySerializer(updated).data,
            message="Company updated.",
            status_code=status.HTTP_200_OK,
        )


class AdminCompanyRoleCreateView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def post(self, request: Request, company_id):
        company = get_object_or_404(Company, id=company_id)
        ser = AdminCompanyRoleSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        role = ser.save(company=company)
        PlacementAuditEvent.objects.create(
            actor=request.user,
            company=company,
            action="admin.role.created",
            details={"title": role.title, "slug": role.slug},
        )
        return success_response(
            data=AdminCompanyRoleSerializer(role).data,
            message="Role created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminTemplateCreateView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def post(self, request: Request):
        ser = AdminTemplateCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data
        company = get_object_or_404(Company, id=v["company_id"])
        role = get_object_or_404(CompanyRole, id=v["role_id"], company=company)

        with transaction.atomic():
            if v["is_active"]:
                CompanyRecruitmentTemplate.objects.filter(
                    company=company, role=role, is_active=True
                ).update(is_active=False)

            tpl = CompanyRecruitmentTemplate.objects.create(
                company=company,
                role=role,
                version=v["version"],
                is_active=v["is_active"],
                eligibility_criteria=v["eligibility_criteria"],
                source_type=v["source_type"],
                source_reference=v["source_reference"],
                verification_status=v["verification_status"],
                preparation_guidance=v["preparation_guidance"],
                allow_fail_continuation=v["allow_fail_continuation"],
            )
            for r in v["rounds"]:
                RecruitmentRoundTemplate.objects.create(template=tpl, **r)

            PlacementAuditEvent.objects.create(
                actor=request.user,
                company=company,
                action="admin.template.created",
                details={"role": role.title, "version": tpl.version},
            )

        return success_response(
            data=CompanyRecruitmentTemplateSerializer(tpl).data,
            message="Recruitment template created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminTemplateDetailView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def patch(self, request: Request, template_id):
        tpl = get_object_or_404(CompanyRecruitmentTemplate, id=template_id)
        if "is_active" in request.data:
            tpl.is_active = bool(request.data["is_active"])
            tpl.save(update_fields=["is_active", "updated_at"])
        PlacementAuditEvent.objects.create(
            actor=request.user,
            company=tpl.company,
            action="admin.template.updated",
            details={"template_id": str(tpl.id), "is_active": tpl.is_active},
        )
        return success_response(
            data=CompanyRecruitmentTemplateSerializer(tpl).data,
            message="Template updated.",
            status_code=status.HTTP_200_OK,
        )


class AdminStatsAndReviewsView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def get(self, request: Request):
        flagged = PlacementRoundResult.objects.filter(needs_admin_review=True).select_related(
            "placement_round", "drive__company", "drive__role", "user"
        )[:25]
        audits = PlacementAuditEvent.objects.select_related("actor")[:25]
        stats = {
            "total_companies": Company.objects.count(),
            "total_templates": CompanyRecruitmentTemplate.objects.count(),
            "total_drives": PlacementDrive.objects.count(),
            "drives_by_status": list(
                PlacementDrive.objects.values("status").annotate(count=Count("id"))
            ),
            "avg_round_percentage": PlacementRoundResult.objects.aggregate(
                avg=Avg("percentage")
            )["avg"],
        }
        return success_response(
            data={
                "stats": stats,
                "flagged_results": [
                    {
                        "result_id": str(fr.id),
                        "drive_id": str(fr.drive_id),
                        "company": fr.drive.company.name,
                        "role": fr.drive.role.title,
                        "round_name": fr.placement_round.name,
                        "feedback": fr.feedback,
                        "evaluation_source": fr.evaluation_source,
                    }
                    for fr in flagged
                ],
                "audit_events": PlacementAuditEventSerializer(audits, many=True).data,
            },
            message="Admin placement statistics retrieved.",
            status_code=status.HTTP_200_OK,
        )


class AdminReviewResultView(APIView):
    permission_classes = (IsAuthenticated, IsPlacementAdmin)

    def post(self, request: Request, result_id):
        res = get_object_or_404(
            PlacementRoundResult.objects.select_related("placement_round", "drive"),
            id=result_id,
        )
        qualified = bool(request.data.get("qualified", False))
        score = request.data.get("score")
        notes = str(request.data.get("notes") or "").strip()

        with transaction.atomic():
            if score is not None:
                res.score = float(score)
                res.percentage = round((res.score / max(1.0, res.max_marks)) * 100.0, 1)
            res.qualified = qualified
            res.needs_admin_review = False
            res.evaluation_source = PlacementRoundResult.EvaluationSource.ADMIN_REVIEW
            res.admin_review_notes = notes
            if notes:
                res.feedback = f"Admin review decision: {notes}"
            res.announced_at = res.announced_at or timezone.now()
            res.save()

            _advance_or_finalize_drive(res.drive, res.placement_round, qualified)
            PlacementAuditEvent.objects.create(
                actor=request.user,
                drive=res.drive,
                company=res.drive.company,
                action="admin.result.reviewed",
                details={"result_id": str(res.id), "qualified": qualified},
            )

        return success_response(
            data={"result_id": str(res.id), "qualified": res.qualified, "percentage": res.percentage},
            message="Round result reviewed.",
            status_code=status.HTTP_200_OK,
        )
