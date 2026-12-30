from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.resumes.models import ExtractedResumeProfile, Resume, ResumeAnalysis
from apps.saas.services.usage_service import (
    UsageQuotaExceededError,
    commit_feature_usage,
    release_feature_usage,
    reserve_feature_usage,
)
from apps.resumes.permissions import IsResumeOwner
from apps.resumes.serializers import (
    ExtractedResumeProfileSerializer,
    ExtractedResumeProfileUpdateSerializer,
    ResumeAnalysisSerializer,
    ResumeDetailSerializer,
    ResumeListSerializer,
    ResumeUploadSerializer,
)
from apps.resumes.services.ai_provider import get_ai_provider
from apps.resumes.services.pipeline import process_resume_pipeline


def _get_owned_resume(request: Request, resume_id) -> Resume:
    resume = get_object_or_404(
        Resume.objects.select_related("extracted_profile", "analysis"),
        id=resume_id,
        user=request.user,
    )
    return resume


class ResumeListCreateView(APIView):
    """List current user's resumes or upload a new PDF/DOCX resume."""

    permission_classes = (IsAuthenticated,)
    parser_classes = (MultiPartParser, JSONParser)

    @extend_schema(responses={200: ResumeListSerializer(many=True)})
    def get(self, request: Request):
        resumes = (
            Resume.objects.filter(user=request.user)
            .select_related("extracted_profile", "analysis")
            .order_by("-created_at")
        )
        serializer = ResumeListSerializer(resumes, many=True)
        return success_response(
            data={"resumes": serializer.data},
            message="Resumes retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(request=ResumeUploadSerializer, responses={201: ResumeDetailSerializer})
    def post(self, request: Request):
        serializer = ResumeUploadSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        try:
            usage_tx = reserve_feature_usage(
                user=request.user,
                feature_type="resumes",
                idempotency_key=request.headers.get("X-Idempotency-Key", ""),
            )
        except UsageQuotaExceededError as exc:
            return error_response(
                message=str(exc),
                errors={"quota": [str(exc)], "code": ["quota_exceeded"]},
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
            )

        try:
            resume = serializer.save()
            processed_resume = process_resume_pipeline(resume)
        except Exception:
            release_feature_usage(usage_tx, reason="resume_upload_error")
            raise

        if processed_resume.processing_status == Resume.ProcessingStatus.FAILED:
            release_feature_usage(usage_tx, reason="resume_extraction_failed")
        else:
            commit_feature_usage(usage_tx, reference_id=str(processed_resume.id))

        detail = ResumeDetailSerializer(processed_resume)
        message = (
            "Resume uploaded, but text extraction requires OCR."
            if processed_resume.requires_ocr
            else "Resume uploaded and processed successfully."
        )
        return success_response(
            data=detail.data,
            message=message,
            status_code=status.HTTP_201_CREATED,
        )


class ResumeDetailView(APIView):
    """Retrieve or delete a single owned resume."""

    permission_classes = (IsAuthenticated, IsResumeOwner)

    def _get_object(self, request: Request, resume_id) -> Resume:
        resume = _get_owned_resume(request, resume_id)
        self.check_object_permissions(request, resume)
        return resume

    @extend_schema(responses={200: ResumeDetailSerializer})
    def get(self, request: Request, resume_id):
        resume = self._get_object(request, resume_id)
        return success_response(
            data=ResumeDetailSerializer(resume).data,
            message="Resume details retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    def delete(self, request: Request, resume_id):
        resume = self._get_object(request, resume_id)
        resume.delete()
        return success_response(
            data=None,
            message="Resume deleted successfully.",
            status_code=status.HTTP_200_OK,
        )


class ResumeProfileView(APIView):
    """Retrieve or update the extracted structured profile for an owned resume."""

    permission_classes = (IsAuthenticated, IsResumeOwner)

    def _get_profile(self, request: Request, resume_id) -> ExtractedResumeProfile | None:
        resume = _get_owned_resume(request, resume_id)
        self.check_object_permissions(request, resume)
        return getattr(resume, "extracted_profile", None)

    @extend_schema(responses={200: ExtractedResumeProfileSerializer})
    def get(self, request: Request, resume_id):
        profile = self._get_profile(request, resume_id)
        if profile is None:
            return error_response(
                message="Extracted profile is not available for this resume.",
                errors={"profile": ["No extracted profile exists yet."]},
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return success_response(
            data=ExtractedResumeProfileSerializer(profile).data,
            message="Extracted resume profile retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(
        request=ExtractedResumeProfileUpdateSerializer,
        responses={200: ExtractedResumeProfileSerializer},
    )
    def patch(self, request: Request, resume_id):
        profile = self._get_profile(request, resume_id)
        if profile is None:
            return error_response(
                message="Extracted profile is not available for this resume.",
                errors={"profile": ["No extracted profile exists yet."]},
                status_code=status.HTTP_404_NOT_FOUND,
            )
        serializer = ExtractedResumeProfileUpdateSerializer(
            instance=profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return success_response(
            data=ExtractedResumeProfileSerializer(updated).data,
            message="Extracted resume profile updated successfully.",
            status_code=status.HTTP_200_OK,
        )


class ResumeAnalysisView(APIView):
    """Retrieve the AI analysis status and results for an owned resume."""

    permission_classes = (IsAuthenticated, IsResumeOwner)

    @extend_schema(responses={200: ResumeAnalysisSerializer})
    def get(self, request: Request, resume_id):
        resume = _get_owned_resume(request, resume_id)
        self.check_object_permissions(request, resume)
        analysis = getattr(resume, "analysis", None)
        if analysis is None:
            analysis = ResumeAnalysis.objects.create(
                resume=resume,
                status=ResumeAnalysis.AnalysisStatus.PENDING,
            )
        return success_response(
            data=ResumeAnalysisSerializer(analysis).data,
            message="Resume analysis retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )


class ResumeRetryView(APIView):
    """Retry extraction and AI analysis for an owned resume."""

    permission_classes = (IsAuthenticated, IsResumeOwner)

    @extend_schema(responses={200: ResumeDetailSerializer})
    def post(self, request: Request, resume_id):
        resume = _get_owned_resume(request, resume_id)
        self.check_object_permissions(request, resume)

        reextract = bool(request.data.get("reextract", False))
        processed_resume = process_resume_pipeline(
            resume,
            preserve_user_edited_profile=not reextract,
        )
        return success_response(
            data=ResumeDetailSerializer(processed_resume).data,
            message="Resume processing retried.",
            status_code=status.HTTP_200_OK,
        )


class AIProviderStatusView(APIView):
    """Expose current AI provider availability status without leaking configuration secrets."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        provider = get_ai_provider()
        available, reason = provider.is_available()
        return success_response(
            data={
                "provider_name": provider.provider_name,
                "model_name": provider.model_name,
                "available": available,
                "message": reason,
            },
            message="AI provider status retrieved.",
            status_code=status.HTTP_200_OK,
        )
