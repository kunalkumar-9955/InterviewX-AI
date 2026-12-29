import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStampedModel


class ProctoringPolicy(TimeStampedModel):
    """Configurable privacy-first proctoring policy for interviews and placement assessments."""

    class AssessmentScope(models.TextChoices):
        ALL = "all", "All Assessments"
        STANDALONE_INTERVIEW = "standalone_interview", "Standalone Interviews"
        PLACEMENT_ROUND = "placement_round", "Placement Rounds"

    class Sensitivity(models.TextChoices):
        LOW = "low", "Low (Conservative)"
        BALANCED = "balanced", "Balanced"
        STRICT = "strict", "Strict"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, unique=True)
    code = models.SlugField(max_length=64, unique=True)
    version = models.CharField(max_length=32, default="1.0.0")
    assessment_scope = models.CharField(
        max_length=32, choices=AssessmentScope.choices, default=AssessmentScope.ALL
    )
    require_consent = models.BooleanField(default=True)
    require_camera = models.BooleanField(default=False)
    require_microphone = models.BooleanField(default=False)
    require_fullscreen = models.BooleanField(default=True)
    allow_browser_only_fallback = models.BooleanField(default=True)
    sensitivity = models.CharField(
        max_length=24, choices=Sensitivity.choices, default=Sensitivity.BALANCED
    )
    auto_pause_on_high_risk = models.BooleanField(default=False)
    store_evidence_snapshots = models.BooleanField(default=False)
    retention_days = models.PositiveIntegerField(default=30)
    event_weights = models.JSONField(default=dict, blank=True)
    warning_thresholds = models.JSONField(default=dict, blank=True)
    disclosure_summary = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "proctoring_policies"
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} (v{self.version})"


class ProctoringSession(TimeStampedModel):
    """Central reusable proctoring session linked to either an InterviewSession or PlacementRound."""

    class AssessmentType(models.TextChoices):
        STANDALONE_INTERVIEW = "standalone_interview", "Standalone Interview"
        PLACEMENT_INTERVIEW = "placement_interview", "Placement Interview"
        APTITUDE = "aptitude", "Aptitude Assessment"
        TECHNICAL_TEST = "technical_test", "Technical Assessment"
        CODING = "coding", "Coding Assessment"

    class Status(models.TextChoices):
        AWAITING_CONSENT = "awaiting_consent", "Awaiting Consent"
        PREFLIGHT = "preflight", "Pre-Flight Check"
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        COMPLETED = "completed", "Completed"
        ABORTED = "aborted", "Aborted"
        EXPIRED = "expired", "Expired"

    class ConsentStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"
        WITHDRAWN = "withdrawn", "Withdrawn"

    class DevicePermissionStatus(models.TextChoices):
        NOT_REQUESTED = "not_requested", "Not Requested"
        GRANTED = "granted", "Granted"
        DENIED = "denied", "Denied"
        UNAVAILABLE = "unavailable", "Unavailable"
        DISCONNECTED = "disconnected", "Disconnected"

    class FullscreenStatus(models.TextChoices):
        UNKNOWN = "unknown", "Unknown"
        ENTERED = "entered", "Entered"
        EXITED = "exited", "Exited"
        UNSUPPORTED = "unsupported", "Unsupported"
        DENIED = "denied", "Denied"

    class MonitorCapabilityStatus(models.TextChoices):
        INACTIVE = "inactive", "Inactive"
        READY = "ready", "Ready"
        ACTIVE = "active", "Active"
        UNAVAILABLE = "unavailable", "Unavailable"
        ERROR = "error", "Error"

    class RiskLevel(models.TextChoices):
        LOW = "low", "Low"
        MODERATE = "moderate", "Moderate"
        ELEVATED = "elevated", "Elevated"
        HIGH = "high", "High"
        NEEDS_HUMAN_REVIEW = "needs_human_review", "Needs Human Review"

    class ReviewStatus(models.TextChoices):
        NOT_REQUIRED = "not_required", "Not Required"
        PENDING_REVIEW = "pending_review", "Pending Human Review"
        UNDER_REVIEW = "under_review", "Under Review"
        CLEARED = "cleared", "Cleared"
        FLAGGED_CONFIRMED = "flagged_confirmed", "Flagged Confirmed"
        INCONCLUSIVE = "inconclusive", "Inconclusive"
        NEEDS_MORE_INFO = "needs_more_info", "Needs Additional Information"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="proctoring_sessions",
        db_index=True,
    )
    policy = models.ForeignKey(
        ProctoringPolicy, on_delete=models.PROTECT, related_name="sessions"
    )
    assessment_type = models.CharField(
        max_length=32, choices=AssessmentType.choices, db_index=True
    )

    interview_session = models.ForeignKey(
        "interviews.InterviewSession",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_sessions",
    )
    placement_drive = models.ForeignKey(
        "placements.PlacementDrive",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_sessions",
    )
    placement_round = models.ForeignKey(
        "placements.PlacementRound",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_sessions",
    )

    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.AWAITING_CONSENT, db_index=True
    )
    consent_status = models.CharField(
        max_length=20, choices=ConsentStatus.choices, default=ConsentStatus.PENDING, db_index=True
    )
    camera_permission = models.CharField(
        max_length=20,
        choices=DevicePermissionStatus.choices,
        default=DevicePermissionStatus.NOT_REQUESTED,
    )
    microphone_permission = models.CharField(
        max_length=20,
        choices=DevicePermissionStatus.choices,
        default=DevicePermissionStatus.NOT_REQUESTED,
    )
    fullscreen_status = models.CharField(
        max_length=20, choices=FullscreenStatus.choices, default=FullscreenStatus.UNKNOWN
    )
    vision_model_status = models.CharField(
        max_length=20,
        choices=MonitorCapabilityStatus.choices,
        default=MonitorCapabilityStatus.INACTIVE,
    )
    audio_monitor_status = models.CharField(
        max_length=20,
        choices=MonitorCapabilityStatus.choices,
        default=MonitorCapabilityStatus.INACTIVE,
    )

    monitoring_config = models.JSONField(default=dict, blank=True)
    browser_capabilities = models.JSONField(default=dict, blank=True)

    risk_score = models.FloatField(default=0.0)
    risk_level = models.CharField(
        max_length=24, choices=RiskLevel.choices, default=RiskLevel.LOW, db_index=True
    )
    risk_explanation = models.JSONField(default=dict, blank=True)
    review_status = models.CharField(
        max_length=24, choices=ReviewStatus.choices, default=ReviewStatus.NOT_REQUIRED, db_index=True
    )

    warning_count = models.PositiveIntegerField(default=0)
    technical_issue_count = models.PositiveIntegerField(default=0)
    behavioral_event_count = models.PositiveIntegerField(default=0)

    retention_policy_days = models.PositiveIntegerField(default=30)
    retain_until = models.DateTimeField(null=True, blank=True, db_index=True)
    retention_purged_at = models.DateTimeField(null=True, blank=True)

    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "proctoring_sessions"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status", "-created_at"]),
            models.Index(fields=["review_status", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["interview_session"],
                condition=models.Q(
                    interview_session__isnull=False,
                    status__in=["awaiting_consent", "preflight", "active", "paused"],
                ),
                name="proctoring_active_interview_uniq",
            ),
            models.UniqueConstraint(
                fields=["placement_round"],
                condition=models.Q(
                    placement_round__isnull=False,
                    status__in=["awaiting_consent", "preflight", "active", "paused"],
                ),
                name="proctoring_active_placement_round_uniq",
            ),
        ]

    def clean(self):
        if not self.interview_session_id and not self.placement_round_id:
            raise ValidationError(
                "ProctoringSession must be linked to an interview session or placement round."
            )
        if self.interview_session_id and self.interview_session.user_id != self.user_id:
            raise ValidationError("Candidate does not own the linked interview session.")
        if self.placement_drive_id and self.placement_drive.user_id != self.user_id:
            raise ValidationError("Candidate does not own the linked placement drive.")
        if self.placement_round_id and self.placement_round.drive.user_id != self.user_id:
            raise ValidationError("Candidate does not own the linked placement round.")

    def __str__(self) -> str:
        return f"ProctoringSession {self.id} ({self.assessment_type}, {self.status})"


class ProctoringConsent(TimeStampedModel):
    """Explicit informed consent record captured before monitoring starts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.OneToOneField(
        ProctoringSession, on_delete=models.CASCADE, related_name="consent_record"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="proctoring_consents"
    )
    accepted = models.BooleanField(default=False)
    policy_version = models.CharField(max_length=32, default="1.0.0")
    disclosed_sensors = models.JSONField(default=list, blank=True)
    disclosed_local_processing = models.TextField()
    disclosed_transmitted_data = models.TextField()
    evidence_storage_enabled = models.BooleanField(default=False)
    retention_days = models.PositiveIntegerField(default=30)
    consent_text_snapshot = models.TextField()
    consented_at = models.DateTimeField(default=timezone.now)
    client_user_agent = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "proctoring_consents"

    def __str__(self) -> str:
        return f"Consent ({'accepted' if self.accepted else 'declined'}) for {self.session_id}"


class ProctoringEvent(TimeStampedModel):
    """Structured integrity, browser, local CV, or local audio telemetry event."""

    class Category(models.TextChoices):
        BROWSER = "browser", "Browser / Focus"
        VISION = "vision", "Local Vision"
        AUDIO = "audio", "Local Audio"
        TECHNICAL = "technical", "Technical"
        LIFECYCLE = "lifecycle", "Lifecycle"

    class Classification(models.TextChoices):
        BEHAVIORAL = "behavioral_indicator", "Behavioral Indicator"
        TECHNICAL = "technical_issue", "Technical Issue"
        LIFECYCLE = "lifecycle", "Lifecycle"
        INFORMATIONAL = "informational", "Informational"

    class VerificationStatus(models.TextChoices):
        CONFIRMED = "confirmed", "Confirmed"
        UNCERTAIN = "uncertain", "Uncertain"
        UNAVAILABLE = "unavailable", "Unavailable"

    class Severity(models.TextChoices):
        INFO = "info", "Info"
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"

    class EventReviewState(models.TextChoices):
        UNREVIEWED = "unreviewed", "Unreviewed"
        VALID = "valid", "Valid Indicator"
        INVALID = "invalid", "Invalid / False Positive"
        INCONCLUSIVE = "inconclusive", "Inconclusive"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ProctoringSession, on_delete=models.CASCADE, related_name="events", db_index=True
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="proctoring_events"
    )
    event_type = models.CharField(max_length=64, db_index=True)
    category = models.CharField(max_length=24, choices=Category.choices, db_index=True)
    classification = models.CharField(
        max_length=32,
        choices=Classification.choices,
        default=Classification.BEHAVIORAL,
        db_index=True,
    )
    detection_source = models.CharField(max_length=48, default="browser_dom")
    verification_status = models.CharField(
        max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.CONFIRMED
    )
    severity = models.CharField(
        max_length=16, choices=Severity.choices, default=Severity.LOW, db_index=True
    )
    confidence = models.FloatField(default=1.0)
    duration_ms = models.PositiveIntegerField(default=0)
    occurred_at = models.DateTimeField(default=timezone.now, db_index=True)
    sequence_number = models.PositiveIntegerField(default=0)
    client_event_id = models.CharField(max_length=64, blank=True, default="", db_index=True)

    is_duplicate_suppressed = models.BooleanField(default=False)
    weight_applied = models.FloatField(default=0.0)
    warning_triggered = models.BooleanField(default=False)
    warning_level = models.CharField(max_length=24, blank=True, default="")
    review_state = models.CharField(
        max_length=20,
        choices=EventReviewState.choices,
        default=EventReviewState.UNREVIEWED,
    )
    related_assessment_label = models.CharField(max_length=150, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "proctoring_events"
        ordering = ["sequence_number", "occurred_at", "created_at"]
        indexes = [
            models.Index(fields=["session", "event_type", "-occurred_at"]),
            models.Index(fields=["session", "sequence_number"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "client_event_id"],
                condition=~models.Q(client_event_id=""),
                name="proctoring_event_client_id_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.event_type} ({self.severity}, conf={self.confidence:.2f})"


class ProctoringRiskSnapshot(TimeStampedModel):
    """Historical snapshot of server-recalculated risk progression."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ProctoringSession, on_delete=models.CASCADE, related_name="risk_snapshots", db_index=True
    )
    risk_score = models.FloatField(default=0.0)
    risk_level = models.CharField(max_length=24, default="low")
    category_scores = models.JSONField(default=dict, blank=True)
    explanation = models.TextField(blank=True, default="")
    trigger_event = models.ForeignKey(
        ProctoringEvent, on_delete=models.SET_NULL, null=True, blank=True
    )

    class Meta:
        db_table = "proctoring_risk_snapshots"
        ordering = ["-created_at"]


class ProctoringReview(TimeStampedModel):
    """Human review record distinguishing candidate-visible explanations from private admin notes."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.OneToOneField(
        ProctoringSession, on_delete=models.CASCADE, related_name="review"
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_reviews_conducted",
    )
    status = models.CharField(
        max_length=24,
        choices=ProctoringSession.ReviewStatus.choices,
        default=ProctoringSession.ReviewStatus.PENDING_REVIEW,
        db_index=True,
    )
    candidate_summary_note = models.TextField(blank=True, default="")
    private_admin_notes = models.TextField(blank=True, default="")
    final_decision = models.CharField(max_length=64, blank=True, default="")
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "proctoring_reviews"
        ordering = ["-updated_at"]


class ProctoringAppeal(TimeStampedModel):
    """Candidate appeal workflow for flagged events or review outcomes."""

    class ReasonCategory(models.TextChoices):
        TECHNICAL_ISSUE = "technical_issue", "Technical / Connectivity / Hardware Issue"
        ENVIRONMENT_NOISE = "environment_noise", "Household / Ambient Environment"
        ACCESSIBILITY_NEED = "accessibility_need", "Accessibility or Assistive Setup"
        FALSE_POSITIVE = "false_positive", "Detection False Positive"
        OTHER = "other", "Other Context"

    class Status(models.TextChoices):
        SUBMITTED = "submitted", "Submitted"
        UNDER_REVIEW = "under_review", "Under Review"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"
        NEEDS_MORE_INFO = "needs_more_info", "Needs Additional Information"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ProctoringSession, on_delete=models.CASCADE, related_name="appeals", db_index=True
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="proctoring_appeals"
    )
    related_event = models.ForeignKey(
        ProctoringEvent, on_delete=models.SET_NULL, null=True, blank=True, related_name="appeals"
    )
    reason_category = models.CharField(
        max_length=32, choices=ReasonCategory.choices, default=ReasonCategory.FALSE_POSITIVE
    )
    explanation = models.TextField()
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.SUBMITTED, db_index=True
    )
    resolution_note = models.TextField(blank=True, default="")
    private_admin_notes = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_appeals_resolved",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "proctoring_appeals"
        ordering = ["-created_at"]


class ProctoringAuditLog(TimeStampedModel):
    """Immutable audit log of consent, administrative review, appeal resolution, and retention purges."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ProctoringSession,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="proctoring_audit_actions",
    )
    action = models.CharField(max_length=64, db_index=True)
    target_type = models.CharField(max_length=64)
    target_id = models.CharField(max_length=64)
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "proctoring_audit_logs"
        ordering = ["-created_at"]
