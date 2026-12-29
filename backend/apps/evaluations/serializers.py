from rest_framework import serializers

from apps.evaluations.models import (
    ImprovementPlan,
    InterviewEvaluation,
    QuestionEvaluation,
)
from apps.evaluations.services.scoring_engine import (
    ScoringValidationError,
    validate_rubric_weights,
)


class RequestEvaluationSerializer(serializers.Serializer):
    """Validate optional custom rubric weights on evaluation trigger."""

    weights = serializers.DictField(
        child=serializers.FloatField(min_value=0.0, max_value=100.0),
        required=False,
        default=None,
        allow_null=True,
    )

    def validate_weights(self, value):
        if value is None:
            return None
        try:
            return validate_rubric_weights(value)
        except ScoringValidationError as exc:
            raise serializers.ValidationError(str(exc)) from exc


class QuestionEvaluationSerializer(serializers.ModelSerializer):
    """Serialized per-question evaluation with verbatim candidate answer and grounded evidence."""

    class Meta:
        model = QuestionEvaluation
        fields = (
            "id",
            "turn_number",
            "interview_turn_id",
            "question_text",
            "question_type",
            "topic",
            "difficulty",
            "candidate_answer",
            "answer_status",
            "overall_question_score",
            "scores",
            "strengths",
            "weaknesses",
            "factual_errors",
            "missing_concepts",
            "suggested_answer",
            "recommended_topics",
            "evidence",
            "confidence",
            "is_uncertain",
            "uncertainty_reason",
            "created_at",
        )
        read_only_fields = fields


class ImprovementPlanSerializer(serializers.ModelSerializer):
    """Serialized personalized learning plan items and focus recommendations."""

    class Meta:
        model = ImprovementPlan
        fields = (
            "id",
            "items",
            "recommended_focus",
            "estimated_total_minutes",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class InterviewEvaluationStatusSerializer(serializers.ModelSerializer):
    """Lightweight evaluation status payload for non-blocking polling."""

    interview_session_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = InterviewEvaluation
        fields = (
            "id",
            "interview_session_id",
            "status",
            "attempt_count",
            "total_questions",
            "answered_questions",
            "evaluator_provider",
            "evaluator_model",
            "error_message",
            "processing_started_at",
            "completed_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class InterviewEvaluationListSerializer(serializers.ModelSerializer):
    """Summary evaluation item for performance history listing."""

    interview_session_id = serializers.UUIDField(read_only=True)
    target_role = serializers.CharField(source="interview_session.target_role", read_only=True)
    interview_type = serializers.CharField(
        source="interview_session.interview_type", read_only=True
    )
    persona = serializers.CharField(source="interview_session.persona", read_only=True)
    experience_level = serializers.CharField(
        source="interview_session.experience_level", read_only=True
    )
    interview_date = serializers.DateTimeField(
        source="interview_session.ended_at", read_only=True, allow_null=True
    )

    class Meta:
        model = InterviewEvaluation
        fields = (
            "id",
            "interview_session_id",
            "target_role",
            "interview_type",
            "persona",
            "experience_level",
            "interview_date",
            "status",
            "overall_score",
            "rubric_version",
            "score_label",
            "confidence",
            "total_questions",
            "answered_questions",
            "evaluator_provider",
            "evaluator_model",
            "completed_at",
            "created_at",
        )
        read_only_fields = fields


class InterviewEvaluationDetailSerializer(InterviewEvaluationListSerializer):
    """Complete evaluation report payload including question evaluations and learning plan."""

    question_evaluations = QuestionEvaluationSerializer(many=True, read_only=True)
    improvement_plan = ImprovementPlanSerializer(read_only=True, allow_null=True)

    class Meta(InterviewEvaluationListSerializer.Meta):
        fields = InterviewEvaluationListSerializer.Meta.fields + (
            "scoring_rubric",
            "category_scores",
            "strengths",
            "improvement_areas",
            "next_interview_recommendations",
            "executive_summary",
            "schema_version",
            "error_message",
            "attempt_count",
            "processing_started_at",
            "updated_at",
            "question_evaluations",
            "improvement_plan",
        )
