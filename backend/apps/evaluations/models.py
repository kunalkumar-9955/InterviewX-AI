import uuid

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel


class InterviewEvaluation(TimeStampedModel):
    """Normalized post-interview AI evaluation report owned by the candidate."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        NEEDS_REVIEW = "needs_review", "Needs Review"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    interview_session = models.OneToOneField(
        "interviews.InterviewSession",
        on_delete=models.CASCADE,
        related_name="evaluation_report",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="interview_evaluations",
        db_index=True,
    )

    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    overall_score = models.FloatField(null=True, blank=True)
    rubric_version = models.CharField(max_length=48, default="v1-mixed", db_index=True)
    scoring_rubric = models.JSONField(default=dict)
    category_scores = models.JSONField(default=dict)

    strengths = models.JSONField(default=list)
    improvement_areas = models.JSONField(default=list)
    next_interview_recommendations = models.JSONField(default=list)
    executive_summary = models.TextField(blank=True, default="")

    score_label = models.CharField(max_length=64, default="AI-Generated Estimate")
    confidence = models.FloatField(null=True, blank=True)

    total_questions = models.PositiveIntegerField(default=0)
    answered_questions = models.PositiveIntegerField(default=0)

    evaluator_provider = models.CharField(max_length=64, blank=True, default="")
    evaluator_model = models.CharField(max_length=120, blank=True, default="")
    schema_version = models.CharField(max_length=16, default="1.0")
    error_message = models.TextField(blank=True, default="")
    attempt_count = models.PositiveIntegerField(default=0)

    processing_started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "interview_evaluations"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status", "-completed_at"]),
            models.Index(fields=["user", "rubric_version", "status"]),
        ]

    def __str__(self) -> str:
        return f"Evaluation {self.id} ({self.interview_session_id}, {self.status})"


class QuestionEvaluation(TimeStampedModel):
    """Per-question answer evaluation grounded in persisted turn and transcript data."""

    class AnswerStatus(models.TextChoices):
        ANSWERED = "answered", "Answered"
        INCOMPLETE = "incomplete", "Incomplete"
        UNANSWERED = "unanswered", "Unanswered"
        UNCERTAIN_TRANSCRIPT = "uncertain_transcript", "Uncertain Transcript"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evaluation = models.ForeignKey(
        InterviewEvaluation,
        on_delete=models.CASCADE,
        related_name="question_evaluations",
        db_index=True,
    )
    interview_turn = models.OneToOneField(
        "interviews.InterviewTurn",
        on_delete=models.CASCADE,
        related_name="question_evaluation",
    )
    turn_number = models.PositiveIntegerField()
    question_text = models.TextField()
    question_type = models.CharField(max_length=32, default="technical")
    topic = models.CharField(max_length=120, blank=True, default="")
    difficulty = models.CharField(max_length=16, default="medium")

    candidate_answer = models.TextField(blank=True, default="")
    answer_status = models.CharField(
        max_length=32,
        choices=AnswerStatus.choices,
        default=AnswerStatus.ANSWERED,
    )
    overall_question_score = models.FloatField(null=True, blank=True)
    scores = models.JSONField(default=dict)

    strengths = models.JSONField(default=list)
    weaknesses = models.JSONField(default=list)
    factual_errors = models.JSONField(default=list)
    missing_concepts = models.JSONField(default=list)
    suggested_answer = models.TextField(blank=True, default="")
    recommended_topics = models.JSONField(default=list)
    evidence = models.JSONField(default=list)

    confidence = models.FloatField(null=True, blank=True)
    is_uncertain = models.BooleanField(default=False)
    uncertainty_reason = models.TextField(blank=True, default="")

    class Meta:
        db_table = "question_evaluations"
        ordering = ["turn_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["evaluation", "interview_turn"],
                name="question_eval_eval_turn_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"QuestionEval Turn {self.turn_number} ({self.answer_status})"


class ImprovementPlan(TimeStampedModel):
    """Structured, actionable learning plan derived from evaluated interview weaknesses."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    evaluation = models.OneToOneField(
        InterviewEvaluation,
        on_delete=models.CASCADE,
        related_name="improvement_plan",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="improvement_plans",
        db_index=True,
    )
    items = models.JSONField(default=list)
    recommended_focus = models.JSONField(default=list)
    estimated_total_minutes = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "improvement_plans"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"ImprovementPlan {self.id} ({self.estimated_total_minutes}m)"
