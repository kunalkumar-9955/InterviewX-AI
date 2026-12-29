from typing import Any

from rest_framework import serializers

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.resumes.models import Resume


class InterviewCreateSerializer(serializers.Serializer):
    """Validate configuration for creating a new AI interview session."""

    interview_type = serializers.ChoiceField(
        choices=InterviewSession.InterviewType.choices,
        default=InterviewSession.InterviewType.MIXED,
    )
    persona = serializers.ChoiceField(
        choices=InterviewSession.Persona.choices,
        default=InterviewSession.Persona.TECHNICAL_INTERVIEWER,
    )
    target_role = serializers.CharField(max_length=150, trim_whitespace=True)
    experience_level = serializers.ChoiceField(
        choices=InterviewSession.ExperienceLevel.choices,
        default=InterviewSession.ExperienceLevel.ENTRY,
    )
    duration_minutes = serializers.IntegerField(min_value=10, max_value=60, default=20)
    difficulty = serializers.ChoiceField(
        choices=InterviewSession.DifficultyLevel.choices,
        default=InterviewSession.DifficultyLevel.MEDIUM,
    )
    focus_topics = serializers.ListField(
        child=serializers.CharField(max_length=80, trim_whitespace=True),
        required=False,
        default=list,
        max_length=10,
    )
    resume_id = serializers.UUIDField(required=False, allow_null=True, default=None)

    def validate_target_role(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Target job role must be at least 2 characters.")
        return cleaned

    def validate_focus_topics(self, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in value:
            norm = item.strip()
            if norm and norm.lower() not in seen:
                seen.add(norm.lower())
                cleaned.append(norm)
        return cleaned

    def validate_resume_id(self, value):
        if value is None:
            return None
        user = self.context["request"].user
        resume = Resume.objects.filter(id=value, user=user).select_related("extracted_profile").first()
        if resume is None:
            raise serializers.ValidationError("Selected resume was not found for your account.")
        if resume.processing_status != Resume.ProcessingStatus.COMPLETED:
            raise serializers.ValidationError(
                "Selected resume must complete text extraction before starting an interview."
            )
        return resume


class InterviewAnswerSerializer(serializers.Serializer):
    """Validate candidate answer submission."""

    answer = serializers.CharField(max_length=4000, trim_whitespace=True)
    submission_id = serializers.CharField(
        max_length=64, required=False, allow_blank=True, default=""
    )

    def validate_answer(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Please provide an answer before submitting.")
        return cleaned


class InterviewTurnPublicSerializer(serializers.ModelSerializer):
    """Public turn view — never exposes internal_assessment during active interviews."""

    class Meta:
        model = InterviewTurn
        fields = (
            "id",
            "turn_number",
            "question_text",
            "question_type",
            "topic",
            "difficulty",
            "candidate_answer",
            "answered_at",
            "response_type",
            "spoken_response",
            "latency_ms",
            "created_at",
        )
        read_only_fields = fields


class InterviewSessionListSerializer(serializers.ModelSerializer):
    """Summary serializer for interview history list."""

    resume_id = serializers.UUIDField(source="resume.id", read_only=True, allow_null=True)
    resume_filename = serializers.SerializerMethodField()

    class Meta:
        model = InterviewSession
        fields = (
            "id",
            "interview_type",
            "persona",
            "target_role",
            "experience_level",
            "duration_minutes",
            "initial_difficulty",
            "current_difficulty",
            "status",
            "current_stage",
            "question_count",
            "max_questions",
            "resume_id",
            "resume_filename",
            "started_at",
            "paused_at",
            "ended_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_resume_filename(self, obj: InterviewSession) -> str | None:
        return obj.resume.original_filename if obj.resume else None


class InterviewSessionDetailSerializer(InterviewSessionListSerializer):
    """Detailed session serializer hiding evaluation_summary until interview completion."""

    turns = InterviewTurnPublicSerializer(many=True, read_only=True)
    evaluation_summary = serializers.SerializerMethodField()
    has_pending_answer = serializers.SerializerMethodField()
    placement_context = serializers.SerializerMethodField()
    proctoring_summary = serializers.SerializerMethodField()

    class Meta(InterviewSessionListSerializer.Meta):
        fields = InterviewSessionListSerializer.Meta.fields + (
            "focus_topics",
            "current_question",
            "current_question_type",
            "current_topic",
            "topics_covered",
            "topics_remaining",
            "follow_up_count",
            "is_processing_turn",
            "last_error",
            "has_pending_answer",
            "turns",
            "evaluation_summary",
            "placement_context",
            "proctoring_summary",
        )
        read_only_fields = fields

    def get_evaluation_summary(self, obj: InterviewSession) -> dict[str, Any] | None:
        if obj.status != InterviewSession.Status.COMPLETED:
            return None
        return obj.evaluation_summary or {}

    def get_has_pending_answer(self, obj: InterviewSession) -> bool:
        return obj.turns.filter(spoken_response="").exclude(candidate_answer="").exists()

    def get_placement_context(self, obj: InterviewSession) -> dict[str, Any] | None:
        pr = getattr(obj, "placement_round", None)
        if pr is None:
            return None
        return {
            "drive_id": str(pr.drive_id),
            "round_id": str(pr.id),
            "round_number": pr.round_number,
            "round_name": pr.name,
            "company_name": pr.drive.company.name if pr.drive_id else "",
        }

    def get_proctoring_summary(self, obj: InterviewSession) -> dict[str, Any] | None:
        from apps.proctoring.services.session_service import serialize_compact_proctoring_summary

        ps = obj.proctoring_sessions.select_related("policy").order_by("-created_at").first()
        return serialize_compact_proctoring_summary(ps)
