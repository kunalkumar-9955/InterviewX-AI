import uuid

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel


class InterviewSession(TimeStampedModel):
    """Configurable, stateful dynamic AI interview session owned by a candidate."""

    class InterviewType(models.TextChoices):
        HR = "hr", "HR"
        TECHNICAL = "technical", "Technical"
        BEHAVIORAL = "behavioral", "Behavioral"
        MIXED = "mixed", "Mixed"

    class Persona(models.TextChoices):
        FRIENDLY_HR = "friendly_hr", "Friendly HR"
        STRICT_HR = "strict_hr", "Strict HR"
        TECHNICAL_INTERVIEWER = "technical_interviewer", "Technical Interviewer"
        SENIOR_ENGINEER = "senior_engineer", "Senior Engineer"

    class ExperienceLevel(models.TextChoices):
        INTERN = "intern", "Intern"
        ENTRY = "entry", "Entry Level"
        MID = "mid", "Mid Level"
        SENIOR = "senior", "Senior"
        LEAD = "lead", "Lead / Staff"

    class DifficultyLevel(models.TextChoices):
        EASY = "easy", "Easy"
        MEDIUM = "medium", "Medium"
        HARD = "hard", "Hard"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class Stage(models.TextChoices):
        OPENING = "opening", "Opening"
        TECHNICAL = "technical", "Technical"
        PROJECTS = "projects", "Projects"
        BEHAVIORAL = "behavioral", "Behavioral"
        SITUATIONAL = "situational", "Situational"
        CLOSING = "closing", "Closing"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="interview_sessions",
        db_index=True,
    )
    resume = models.ForeignKey(
        "resumes.Resume",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="interview_sessions",
    )

    interview_type = models.CharField(
        max_length=20, choices=InterviewType.choices, default=InterviewType.MIXED
    )
    persona = models.CharField(
        max_length=32, choices=Persona.choices, default=Persona.TECHNICAL_INTERVIEWER
    )
    target_role = models.CharField(max_length=150)
    experience_level = models.CharField(
        max_length=20, choices=ExperienceLevel.choices, default=ExperienceLevel.ENTRY
    )
    duration_minutes = models.PositiveIntegerField(default=20)
    initial_difficulty = models.CharField(
        max_length=16, choices=DifficultyLevel.choices, default=DifficultyLevel.MEDIUM
    )
    current_difficulty = models.CharField(
        max_length=16, choices=DifficultyLevel.choices, default=DifficultyLevel.MEDIUM
    )
    focus_topics = models.JSONField(default=list)

    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    current_stage = models.CharField(
        max_length=24, choices=Stage.choices, default=Stage.OPENING
    )
    current_question = models.TextField(blank=True, default="")
    current_question_type = models.CharField(max_length=32, blank=True, default="")
    current_topic = models.CharField(max_length=120, blank=True, default="")
    topics_covered = models.JSONField(default=list)
    topics_remaining = models.JSONField(default=list)
    follow_up_count = models.PositiveIntegerField(default=0)
    question_count = models.PositiveIntegerField(default=0)
    max_questions = models.PositiveIntegerField(default=6)
    conversation_summary = models.TextField(blank=True, default="")

    is_processing_turn = models.BooleanField(default=False)
    last_error = models.TextField(blank=True, default="")

    evaluation_summary = models.JSONField(default=dict)

    started_at = models.DateTimeField(null=True, blank=True)
    paused_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "interview_sessions"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.target_role} ({self.interview_type}, {self.status})"


class InterviewTurn(TimeStampedModel):
    """Single question-answer-response turn persisted within an InterviewSession."""

    class QuestionType(models.TextChoices):
        OPENING = "opening", "Opening"
        TECHNICAL = "technical", "Technical"
        BEHAVIORAL = "behavioral", "Behavioral"
        PROJECT = "project", "Project"
        SITUATIONAL = "situational", "Situational"
        CLARIFICATION = "clarification", "Clarification"
        FOLLOW_UP = "follow_up", "Follow-up"
        CLOSING = "closing", "Closing"

    class ResponseType(models.TextChoices):
        ACKNOWLEDGE = "acknowledge", "Acknowledge"
        CLARIFY = "clarify", "Clarify"
        PROBE = "probe", "Probe"
        CHALLENGE = "challenge", "Challenge"
        TRANSITION = "transition", "Transition"
        EXPLAIN = "explain", "Explain"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        InterviewSession,
        on_delete=models.CASCADE,
        related_name="turns",
        db_index=True,
    )
    turn_number = models.PositiveIntegerField()
    question_text = models.TextField()
    question_type = models.CharField(
        max_length=32, choices=QuestionType.choices, default=QuestionType.OPENING
    )
    topic = models.CharField(max_length=120, blank=True, default="")
    difficulty = models.CharField(max_length=16, default="medium")

    candidate_answer = models.TextField(blank=True, default="")
    answer_submission_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    answered_at = models.DateTimeField(null=True, blank=True)

    response_type = models.CharField(max_length=24, blank=True, default="")
    spoken_response = models.TextField(blank=True, default="")
    next_question = models.TextField(blank=True, default="")
    internal_assessment = models.JSONField(default=dict)
    difficulty_adjustment = models.CharField(max_length=20, blank=True, default="maintain")
    evidence = models.JSONField(default=list)

    provider_name = models.CharField(max_length=50, blank=True, default="")
    model_name = models.CharField(max_length=120, blank=True, default="")
    latency_ms = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        db_table = "interview_turns"
        ordering = ["turn_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "turn_number"],
                name="interview_turn_session_number_uniq",
            ),
            models.UniqueConstraint(
                fields=["session", "answer_submission_id"],
                condition=~models.Q(answer_submission_id=""),
                name="interview_turn_session_submission_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"Session {self.session_id} - Turn {self.turn_number}"
