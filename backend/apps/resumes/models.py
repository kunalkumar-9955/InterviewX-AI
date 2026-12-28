import os
import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver

from apps.common.models import TimeStampedModel
from apps.resumes.storage import private_resume_storage


def resume_upload_path(instance: "Resume", filename: str) -> str:
    """Generate a randomized server-side relative path scoped to the owning user."""
    ext = Path(filename).suffix.lower().lstrip(".") or instance.file_type or "bin"
    return f"{instance.user_id}/{uuid.uuid4().hex}.{ext}"


def default_personal_info() -> dict:
    return {
        "full_name": None,
        "email": None,
        "phone": None,
        "location": None,
    }


def default_skills() -> dict:
    return {
        "programming_languages": [],
        "frameworks": [],
        "databases": [],
        "tools": [],
        "technical_skills": [],
        "soft_skills": [],
    }


def default_additional_sections() -> dict:
    return {
        "internships": [],
        "achievements": [],
        "publications": [],
        "extracurricular_activities": [],
    }


class Resume(TimeStampedModel):
    """Uploaded candidate resume with private storage and processing status."""

    class FileType(models.TextChoices):
        PDF = "pdf", "PDF"
        DOCX = "docx", "DOCX"

    class ProcessingStatus(models.TextChoices):
        UPLOADED = "uploaded", "Uploaded"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="resumes",
        db_index=True,
    )
    original_filename = models.CharField(max_length=255)
    stored_file = models.FileField(
        storage=private_resume_storage,
        upload_to=resume_upload_path,
        max_length=500,
    )
    file_type = models.CharField(max_length=10, choices=FileType.choices)
    mime_type = models.CharField(max_length=120, blank=True, default="")
    file_size = models.PositiveBigIntegerField()
    file_sha256 = models.CharField(max_length=64, db_index=True)
    processing_status = models.CharField(
        max_length=20,
        choices=ProcessingStatus.choices,
        default=ProcessingStatus.UPLOADED,
        db_index=True,
    )
    requires_ocr = models.BooleanField(default=False)
    page_count = models.PositiveIntegerField(default=0)
    raw_extracted_text = models.TextField(blank=True, default="")
    extraction_error = models.TextField(blank=True, default="")
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "resumes"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.original_filename} ({self.processing_status})"


@receiver(post_delete, sender=Resume)
def delete_resume_file_on_delete(sender, instance: Resume, **kwargs) -> None:
    """Safely remove the stored private file from disk when a Resume record is deleted."""
    if instance.stored_file and instance.stored_file.name:
        file_name = instance.stored_file.name
        storage = instance.stored_file.storage
        try:
            if storage.exists(file_name):
                storage.delete(file_name)
        except OSError:
            pass
        # Clean up empty user subdirectory if possible
        try:
            parent_dir = Path(storage.path(file_name)).parent
            if parent_dir.exists() and not any(parent_dir.iterdir()):
                os.rmdir(parent_dir)
        except (OSError, NotImplementedError):
            pass


class ExtractedResumeProfile(TimeStampedModel):
    """Deterministic structured information extracted from a resume."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resume = models.OneToOneField(
        Resume,
        on_delete=models.CASCADE,
        related_name="extracted_profile",
    )
    personal_info = models.JSONField(default=default_personal_info)
    education = models.JSONField(default=list)
    skills = models.JSONField(default=default_skills)
    experience = models.JSONField(default=list)
    projects = models.JSONField(default=list)
    certifications = models.JSONField(default=list)
    additional_sections = models.JSONField(default=default_additional_sections)
    is_user_edited = models.BooleanField(default=False)

    class Meta:
        db_table = "extracted_resume_profiles"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"ExtractedProfile({self.resume_id})"


class ResumeAnalysis(TimeStampedModel):
    """AI-generated resume analysis, strictly separated from extracted facts."""

    class AnalysisStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        COMPLETED = "completed", "Completed"
        UNAVAILABLE = "unavailable", "Unavailable"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resume = models.OneToOneField(
        Resume,
        on_delete=models.CASCADE,
        related_name="analysis",
    )
    status = models.CharField(
        max_length=20,
        choices=AnalysisStatus.choices,
        default=AnalysisStatus.PENDING,
        db_index=True,
    )
    provider_name = models.CharField(max_length=50, blank=True, default="")
    model_name = models.CharField(max_length=120, blank=True, default="")
    summary = models.TextField(blank=True, default="")
    technical_skill_analysis = models.TextField(blank=True, default="")
    strengths = models.JSONField(default=list)
    missing_or_unclear_info = models.JSONField(default=list)
    project_presentation_quality = models.TextField(blank=True, default="")
    experience_relevance = models.TextField(blank=True, default="")
    education_summary = models.TextField(blank=True, default="")
    improvement_suggestions = models.JSONField(default=list)
    recommended_technical_topics = models.JSONField(default=list)
    potential_interview_areas = models.JSONField(default=list)
    error_message = models.TextField(blank=True, default="")
    analyzed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "resume_analyses"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"ResumeAnalysis({self.resume_id}: {self.status})"
