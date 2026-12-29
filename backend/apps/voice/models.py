import uuid

from django.db import models
from django.utils import timezone

from apps.common.models import TimeStampedModel


class TranscriptSegment(TimeStampedModel):
    """Synchronized partial or final transcript segment within an interview session."""

    class Speaker(models.TextChoices):
        AI = "ai", "AI Interviewer"
        CANDIDATE = "candidate", "Candidate"

    class SegmentType(models.TextChoices):
        QUESTION = "question", "Question"
        RESPONSE = "response", "Response"
        ANSWER = "answer", "Answer"
        ACKNOWLEDGEMENT = "acknowledgement", "Acknowledgement"
        CLOSING = "closing", "Closing"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    interview_session = models.ForeignKey(
        "interviews.InterviewSession",
        on_delete=models.CASCADE,
        related_name="transcript_segments",
        db_index=True,
    )
    interview_turn = models.ForeignKey(
        "interviews.InterviewTurn",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="transcript_segments",
        db_index=True,
    )
    speaker = models.CharField(max_length=20, choices=Speaker.choices)
    text = models.TextField()
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)
    segment_type = models.CharField(
        max_length=24, choices=SegmentType.choices, default=SegmentType.QUESTION
    )
    is_final = models.BooleanField(default=False)
    sequence_number = models.PositiveIntegerField(default=0)
    client_event_id = models.CharField(max_length=64, blank=True, default="", db_index=True)

    class Meta:
        db_table = "voice_transcript_segments"
        ordering = ["sequence_number", "timestamp", "created_at"]
        indexes = [
            models.Index(fields=["interview_session", "sequence_number"]),
            models.Index(fields=["interview_session", "is_final"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["interview_session", "client_event_id"],
                condition=~models.Q(client_event_id=""),
                name="voice_transcript_session_event_uniq",
            )
        ]

    def __str__(self) -> str:
        return f"{self.speaker} ({self.segment_type}) #{self.sequence_number}"


class AudioSession(TimeStampedModel):
    """Lifecycle and provider configuration record for a live voice interview session."""

    class Status(models.TextChoices):
        INITIALIZING = "initializing", "Initializing"
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        ENDED = "ended", "Ended"
        ERROR = "error", "Error"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    interview_session = models.ForeignKey(
        "interviews.InterviewSession",
        on_delete=models.CASCADE,
        related_name="audio_sessions",
        db_index=True,
    )
    provider = models.CharField(max_length=100, default="local_vosk+edge_tts")
    stt_provider = models.CharField(max_length=50, default="local_vosk")
    tts_provider = models.CharField(max_length=50, default="edge_tts")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.INITIALIZING, db_index=True
    )
    started_at = models.DateTimeField(default=timezone.now)
    ended_at = models.DateTimeField(null=True, blank=True)
    configuration_metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "voice_audio_sessions"
        ordering = ["-started_at"]

    def __str__(self) -> str:
        return f"AudioSession {self.id} ({self.provider}, {self.status})"


class VoiceEvent(TimeStampedModel):
    """Audit event for real-time voice state transitions and diagnostics."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    interview_session = models.ForeignKey(
        "interviews.InterviewSession",
        on_delete=models.CASCADE,
        related_name="voice_events",
        db_index=True,
    )
    interview_turn = models.ForeignKey(
        "interviews.InterviewTurn",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="voice_events",
    )
    event_type = models.CharField(max_length=64, db_index=True)
    sequence_number = models.PositiveIntegerField(default=0)
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "voice_events"
        ordering = ["sequence_number", "timestamp"]
        indexes = [
            models.Index(fields=["interview_session", "event_type"]),
            models.Index(fields=["interview_session", "sequence_number"]),
        ]

    def __str__(self) -> str:
        return f"{self.event_type} (#{self.sequence_number})"
