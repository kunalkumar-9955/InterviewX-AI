from typing import Any

from django.core.files.base import ContentFile
from rest_framework import serializers

from apps.resumes.models import ExtractedResumeProfile, Resume, ResumeAnalysis
from apps.resumes.validators import validate_resume_upload


class ResumeUploadSerializer(serializers.Serializer):
    """Validate uploaded PDF/DOCX resume file."""

    file = serializers.FileField(write_only=True)

    def validate_file(self, value):
        return validate_resume_upload(value)

    def create(self, validated_data: dict[str, Any]) -> Resume:
        user = self.context["request"].user
        upload = validated_data["file"]

        resume = Resume(
            user=user,
            original_filename=upload.original_filename,
            file_type=upload.file_type,
            mime_type=upload.mime_type,
            file_size=upload.file_size,
            file_sha256=upload.sha256,
            processing_status=Resume.ProcessingStatus.UPLOADED,
        )
        resume.stored_file.save(
            upload.original_filename,
            ContentFile(upload.raw_bytes),
            save=False,
        )
        resume.save()
        return resume


class ExtractedResumeProfileSerializer(serializers.ModelSerializer):
    """Serializer for extracted factual candidate profile data."""

    resume_id = serializers.UUIDField(source="resume.id", read_only=True)

    class Meta:
        model = ExtractedResumeProfile
        fields = (
            "id",
            "resume_id",
            "personal_info",
            "education",
            "skills",
            "experience",
            "projects",
            "certifications",
            "additional_sections",
            "is_user_edited",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "resume_id", "is_user_edited", "created_at", "updated_at")


class ExtractedResumeProfileUpdateSerializer(serializers.Serializer):
    """Validate partial updates to extracted candidate profile fields."""

    personal_info = serializers.DictField(required=False)
    education = serializers.ListField(child=serializers.DictField(), required=False)
    skills = serializers.DictField(required=False)
    experience = serializers.ListField(child=serializers.DictField(), required=False)
    projects = serializers.ListField(child=serializers.DictField(), required=False)
    certifications = serializers.ListField(child=serializers.DictField(), required=False)
    additional_sections = serializers.DictField(required=False)

    def validate_personal_info(self, value: dict[str, Any]) -> dict[str, Any]:
        allowed_keys = {"full_name", "email", "phone", "location"}
        cleaned: dict[str, str | None] = {}
        for key in allowed_keys:
            if key in value:
                raw = value[key]
                if raw is None:
                    cleaned[key] = None
                elif isinstance(raw, str):
                    cleaned[key] = raw.strip() or None
                else:
                    raise serializers.ValidationError(f"'{key}' must be a string or null.")
        return cleaned

    def validate_skills(self, value: dict[str, Any]) -> dict[str, list[str]]:
        allowed_buckets = (
            "programming_languages",
            "frameworks",
            "databases",
            "tools",
            "technical_skills",
            "soft_skills",
        )
        cleaned: dict[str, list[str]] = {}
        for bucket in allowed_buckets:
            raw_list = value.get(bucket, [])
            if not isinstance(raw_list, list):
                raise serializers.ValidationError(f"'{bucket}' must be a list of strings.")
            cleaned[bucket] = [
                str(item).strip() for item in raw_list if isinstance(item, str) and item.strip()
            ]
        return cleaned

    def validate_additional_sections(self, value: dict[str, Any]) -> dict[str, Any]:
        cleaned: dict[str, Any] = {}
        for key in ("achievements", "publications", "extracurricular_activities"):
            raw = value.get(key, [])
            if not isinstance(raw, list):
                raise serializers.ValidationError(f"'{key}' must be a list of strings.")
            cleaned[key] = [
                str(item).strip() for item in raw if isinstance(item, str) and item.strip()
            ]
        internships = value.get("internships", [])
        if not isinstance(internships, list):
            raise serializers.ValidationError("'internships' must be a list.")
        cleaned["internships"] = internships
        return cleaned

    def update(self, instance: ExtractedResumeProfile, validated_data: dict[str, Any]) -> ExtractedResumeProfile:
        if "personal_info" in validated_data:
            merged = dict(instance.personal_info or {})
            merged.update(validated_data["personal_info"])
            instance.personal_info = merged

        for field in ("education", "skills", "experience", "projects", "certifications"):
            if field in validated_data:
                setattr(instance, field, validated_data[field])

        if "additional_sections" in validated_data:
            merged_add = dict(instance.additional_sections or {})
            merged_add.update(validated_data["additional_sections"])
            instance.additional_sections = merged_add

        instance.is_user_edited = True
        instance.save()
        return instance


class ResumeAnalysisSerializer(serializers.ModelSerializer):
    """Serializer for AI-generated resume analysis."""

    resume_id = serializers.UUIDField(source="resume.id", read_only=True)

    class Meta:
        model = ResumeAnalysis
        fields = (
            "id",
            "resume_id",
            "status",
            "provider_name",
            "model_name",
            "summary",
            "technical_skill_analysis",
            "strengths",
            "missing_or_unclear_info",
            "project_presentation_quality",
            "experience_relevance",
            "education_summary",
            "improvement_suggestions",
            "recommended_technical_topics",
            "potential_interview_areas",
            "error_message",
            "analyzed_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class ResumeListSerializer(serializers.ModelSerializer):
    """Summary serializer for listing user's resumes (never exposes private storage paths)."""

    analysis_status = serializers.SerializerMethodField()
    has_extracted_profile = serializers.SerializerMethodField()

    class Meta:
        model = Resume
        fields = (
            "id",
            "original_filename",
            "file_type",
            "mime_type",
            "file_size",
            "processing_status",
            "requires_ocr",
            "page_count",
            "extraction_error",
            "processed_at",
            "analysis_status",
            "has_extracted_profile",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_analysis_status(self, obj: Resume) -> str:
        analysis = getattr(obj, "analysis", None)
        return analysis.status if analysis is not None else ResumeAnalysis.AnalysisStatus.PENDING

    def get_has_extracted_profile(self, obj: Resume) -> bool:
        return hasattr(obj, "extracted_profile")


class ResumeDetailSerializer(ResumeListSerializer):
    """Detailed resume serializer including extracted text, structured profile, and analysis."""

    extracted_profile = ExtractedResumeProfileSerializer(read_only=True)
    analysis = ResumeAnalysisSerializer(read_only=True)

    class Meta(ResumeListSerializer.Meta):
        fields = ResumeListSerializer.Meta.fields + (
            "raw_extracted_text",
            "extracted_profile",
            "analysis",
        )
        read_only_fields = fields
