import logging
from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.resumes.models import ExtractedResumeProfile, Resume, ResumeAnalysis
from apps.resumes.services.ai_provider import (
    AIProviderUnavailableError,
    AIResponseValidationError,
    BaseAIProvider,
    build_sanitized_ai_payload,
    get_ai_provider,
)
from apps.resumes.services.structured_extractor import extract_structured_profile
from apps.resumes.services.text_extractor import ResumeExtractionError, extract_resume_text
from apps.saas.services.ai_usage_tracker import ai_usage_context

logger = logging.getLogger(__name__)


def _read_resume_bytes(resume: Resume) -> bytes:
    with resume.stored_file.open("rb") as handle:
        return handle.read()


def run_ai_analysis_for_resume(
    resume: Resume,
    profile_data: dict[str, Any],
    provider: BaseAIProvider | None = None,
) -> ResumeAnalysis:
    """Run AI analysis using the configured provider, gracefully handling unavailability."""
    ai_provider = provider or get_ai_provider()
    analysis, _ = ResumeAnalysis.objects.get_or_create(resume=resume)
    analysis.provider_name = ai_provider.provider_name
    analysis.model_name = ai_provider.model_name

    sanitized_payload = build_sanitized_ai_payload(resume.raw_extracted_text, profile_data)

    try:
        with ai_usage_context(
            user=resume.user,
            request_type="resume_analysis",
            resume_id=resume.id,
        ):
            result = ai_provider.analyze_resume(sanitized_payload)
        analysis.status = ResumeAnalysis.AnalysisStatus.COMPLETED
        analysis.summary = result["summary"]
        analysis.technical_skill_analysis = result["technical_skill_analysis"]
        analysis.strengths = result["strengths"]
        analysis.missing_or_unclear_info = result["missing_or_unclear_info"]
        analysis.project_presentation_quality = result["project_presentation_quality"]
        analysis.experience_relevance = result["experience_relevance"]
        analysis.education_summary = result["education_summary"]
        analysis.improvement_suggestions = result["improvement_suggestions"]
        analysis.recommended_technical_topics = result["recommended_technical_topics"]
        analysis.potential_interview_areas = result["potential_interview_areas"]
        analysis.error_message = ""
        analysis.analyzed_at = timezone.now()
    except AIProviderUnavailableError as exc:
        analysis.status = ResumeAnalysis.AnalysisStatus.UNAVAILABLE
        analysis.error_message = str(exc)
    except AIResponseValidationError as exc:
        analysis.status = ResumeAnalysis.AnalysisStatus.FAILED
        analysis.error_message = str(exc)
    except Exception:
        logger.warning("Unexpected AI analysis failure for resume_id=%s", resume.id)
        analysis.status = ResumeAnalysis.AnalysisStatus.FAILED
        analysis.error_message = "AI analysis could not be completed due to a provider error."

    analysis.save()
    return analysis


def process_resume_pipeline(
    resume: Resume,
    preserve_user_edited_profile: bool = True,
    provider: BaseAIProvider | None = None,
) -> Resume:
    """Execute text extraction, deterministic structured parsing, and AI analysis."""
    resume.processing_status = Resume.ProcessingStatus.PROCESSING
    resume.extraction_error = ""
    resume.save(update_fields=["processing_status", "extraction_error", "updated_at"])

    try:
        raw_bytes = _read_resume_bytes(resume)
        extraction = extract_resume_text(resume.file_type, raw_bytes)
    except ResumeExtractionError as exc:
        resume.processing_status = Resume.ProcessingStatus.FAILED
        resume.requires_ocr = exc.requires_ocr
        resume.extraction_error = exc.user_message
        resume.processed_at = timezone.now()
        resume.save(
            update_fields=[
                "processing_status",
                "requires_ocr",
                "extraction_error",
                "processed_at",
                "updated_at",
            ]
        )
        analysis, _ = ResumeAnalysis.objects.get_or_create(resume=resume)
        analysis.status = ResumeAnalysis.AnalysisStatus.UNAVAILABLE
        analysis.error_message = "AI analysis requires successful text extraction."
        analysis.save(update_fields=["status", "error_message", "updated_at"])
        return resume
    except Exception:
        logger.warning("Unexpected extraction error for resume_id=%s", resume.id)
        resume.processing_status = Resume.ProcessingStatus.FAILED
        resume.requires_ocr = False
        resume.extraction_error = "Failed to read the uploaded resume file."
        resume.processed_at = timezone.now()
        resume.save(
            update_fields=[
                "processing_status",
                "requires_ocr",
                "extraction_error",
                "processed_at",
                "updated_at",
            ]
        )
        return resume

    structured = extract_structured_profile(extraction.text)

    with transaction.atomic():
        resume.raw_extracted_text = extraction.text
        resume.page_count = extraction.page_count
        resume.requires_ocr = False
        resume.extraction_error = ""
        resume.processing_status = Resume.ProcessingStatus.COMPLETED
        resume.processed_at = timezone.now()
        resume.save(
            update_fields=[
                "raw_extracted_text",
                "page_count",
                "requires_ocr",
                "extraction_error",
                "processing_status",
                "processed_at",
                "updated_at",
            ]
        )

        profile, created = ExtractedResumeProfile.objects.get_or_create(
            resume=resume,
            defaults=structured,
        )
        if not created and not (preserve_user_edited_profile and profile.is_user_edited):
            profile.personal_info = structured["personal_info"]
            profile.education = structured["education"]
            profile.skills = structured["skills"]
            profile.experience = structured["experience"]
            profile.projects = structured["projects"]
            profile.certifications = structured["certifications"]
            profile.additional_sections = structured["additional_sections"]
            profile.save()

    profile_payload = {
        "personal_info": profile.personal_info,
        "education": profile.education,
        "skills": profile.skills,
        "experience": profile.experience,
        "projects": profile.projects,
        "certifications": profile.certifications,
        "additional_sections": profile.additional_sections,
    }
    run_ai_analysis_for_resume(resume, profile_payload, provider=provider)
    resume.refresh_from_db()
    return resume
