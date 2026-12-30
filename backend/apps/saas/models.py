import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStampedModel


class SubscriptionPlan(TimeStampedModel):
    """Configurable SaaS subscription tier with usage quotas and feature entitlements."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.SlugField(max_length=32, unique=True)
    name = models.CharField(max_length=80)
    description = models.TextField(blank=True, default="")
    monthly_price_cents = models.PositiveIntegerField(default=0)
    annual_price_cents = models.PositiveIntegerField(default=0)
    currency = models.CharField(max_length=8, default="USD")

    interviews_limit_monthly = models.PositiveIntegerField(default=5)
    resumes_limit_monthly = models.PositiveIntegerField(default=5)
    evaluations_limit_monthly = models.PositiveIntegerField(default=10)
    placements_limit_monthly = models.PositiveIntegerField(default=5)
    ai_requests_limit_monthly = models.PositiveIntegerField(default=120)

    feature_flags = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "saas_subscription_plans"
        ordering = ["sort_order", "monthly_price_cents", "name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Subscription(TimeStampedModel):
    """Active or historical user subscription state."""

    class BillingInterval(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        ANNUAL = "annual", "Annual"

    class Status(models.TextChoices):
        TRIALING = "trialing", "Trialing"
        ACTIVE = "active", "Active"
        PAST_DUE = "past_due", "Past Due"
        CANCELED = "canceled", "Canceled"
        EXPIRED = "expired", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="subscription",
    )
    plan = models.ForeignKey(
        SubscriptionPlan, on_delete=models.PROTECT, related_name="subscriptions"
    )
    billing_interval = models.CharField(
        max_length=16, choices=BillingInterval.choices, default=BillingInterval.MONTHLY
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    current_period_start = models.DateTimeField(default=timezone.now)
    current_period_end = models.DateTimeField(null=True, blank=True)
    cancel_at_period_end = models.BooleanField(default=False)
    canceled_at = models.DateTimeField(null=True, blank=True)
    provider_name = models.CharField(max_length=32, default="internal")
    external_subscription_id = models.CharField(max_length=128, blank=True, default="")

    class Meta:
        db_table = "saas_subscriptions"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.email} -> {self.plan.code} ({self.status})"


class SubscriptionUsage(TimeStampedModel):
    """Monthly per-user feature consumption & in-flight atomic reservation counters."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="monthly_usage_records",
        db_index=True,
    )
    period_key = models.CharField(max_length=7, db_index=True)  # e.g. "2026-12"

    interviews_used = models.PositiveIntegerField(default=0)
    interviews_reserved = models.PositiveIntegerField(default=0)
    resumes_used = models.PositiveIntegerField(default=0)
    resumes_reserved = models.PositiveIntegerField(default=0)
    evaluations_used = models.PositiveIntegerField(default=0)
    evaluations_reserved = models.PositiveIntegerField(default=0)
    placements_used = models.PositiveIntegerField(default=0)
    placements_reserved = models.PositiveIntegerField(default=0)
    ai_requests_used = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "saas_subscription_usage"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "period_key"],
                name="saas_usage_user_period_uniq",
            )
        ]


class UsageTransaction(TimeStampedModel):
    """Immutable atomic ledger tracking usage reservations, commits, and failure releases."""

    class FeatureType(models.TextChoices):
        INTERVIEWS = "interviews", "Interviews"
        RESUMES = "resumes", "Resumes"
        EVALUATIONS = "evaluations", "Evaluations"
        PLACEMENTS = "placements", "Placements"
        AI_REQUESTS = "ai_requests", "AI Requests"

    class Action(models.TextChoices):
        RESERVE = "reserve", "Reserve"
        COMMIT = "commit", "Commit"
        RELEASE = "release", "Release"
        GRANT = "grant", "Grant"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        COMMITTED = "committed", "Committed"
        RELEASED = "released", "Released"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="usage_transactions",
        db_index=True,
    )
    feature_type = models.CharField(max_length=24, choices=FeatureType.choices, db_index=True)
    action = models.CharField(max_length=16, choices=Action.choices)
    amount = models.PositiveIntegerField(default=1)
    idempotency_key = models.CharField(max_length=128, blank=True, default="", db_index=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    reference_id = models.CharField(max_length=128, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "saas_usage_transactions"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "idempotency_key"],
                condition=~models.Q(idempotency_key=""),
                name="saas_usage_tx_idempotency_uniq",
            )
        ]


class PaymentTransaction(TimeStampedModel):
    """Non-PCI payment transaction log across disabled/sandbox/Stripe/Razorpay adapters."""

    class Status(models.TextChoices):
        DISABLED = "disabled", "Provider Disabled"
        PENDING = "pending", "Pending"
        SUCCEEDED = "succeeded", "Succeeded"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="payment_transactions",
        db_index=True,
    )
    subscription = models.ForeignKey(
        Subscription,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.PROTECT)
    provider_name = models.CharField(max_length=32, default="disabled")
    external_transaction_id = models.CharField(max_length=128, blank=True, default="", db_index=True)
    amount_cents = models.PositiveIntegerField(default=0)
    currency = models.CharField(max_length=8, default="USD")
    billing_interval = models.CharField(max_length=16, default="monthly")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DISABLED, db_index=True
    )
    failure_reason = models.CharField(max_length=500, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "saas_payment_transactions"
        ordering = ["-created_at"]


class BillingEvent(TimeStampedModel):
    """Idempotent webhook/billing event record verified against provider signature."""

    class Status(models.TextChoices):
        RECEIVED = "received", "Received"
        PROCESSED = "processed", "Processed"
        IGNORED = "ignored", "Ignored"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    provider_name = models.CharField(max_length=32, db_index=True)
    external_event_id = models.CharField(max_length=128)
    event_type = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.RECEIVED)
    payload = models.JSONField(default=dict, blank=True)
    error_message = models.CharField(max_length=500, blank=True, default="")
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "saas_billing_events"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider_name", "external_event_id"],
                name="saas_billing_provider_event_uniq",
            )
        ]


class AIUsageLog(TimeStampedModel):
    """Provider-independent AI inference telemetry log capturing duration and honest token metrics."""

    class RequestType(models.TextChoices):
        RESUME_ANALYSIS = "resume_analysis", "Resume Analysis"
        QUESTION_GENERATION = "question_generation", "Question Generation"
        FOLLOW_UP = "follow_up", "Follow-up Response"
        EVALUATION = "evaluation", "Interview Evaluation"
        IMPROVEMENT_PLAN = "improvement_plan", "Improvement Plan"
        PLACEMENT_QUESTION = "placement_question", "Placement Question Generation"
        OTHER = "other", "Other"

    class TokenSource(models.TextChoices):
        PROVIDER = "provider", "Provider Reported"
        ESTIMATED = "estimated", "Estimated"
        UNAVAILABLE = "unavailable", "Unavailable"

    class Status(models.TextChoices):
        SUCCESS = "success", "Success"
        FAILED = "failed", "Failed"
        TIMEOUT = "timeout", "Timeout"
        UNAVAILABLE = "unavailable", "Unavailable"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ai_usage_logs",
        db_index=True,
    )
    provider_name = models.CharField(max_length=32, db_index=True)
    model_name = models.CharField(max_length=64, db_index=True)
    request_type = models.CharField(
        max_length=32, choices=RequestType.choices, default=RequestType.OTHER, db_index=True
    )
    interview_session_id = models.UUIDField(null=True, blank=True, db_index=True)
    resume_id = models.UUIDField(null=True, blank=True, db_index=True)

    duration_ms = models.PositiveIntegerField(default=0)
    input_tokens = models.PositiveIntegerField(null=True, blank=True)
    output_tokens = models.PositiveIntegerField(null=True, blank=True)
    estimated_tokens = models.PositiveIntegerField(null=True, blank=True)
    token_count_source = models.CharField(
        max_length=20, choices=TokenSource.choices, default=TokenSource.UNAVAILABLE
    )

    actual_cost_usd = models.DecimalField(max_digits=10, decimal_places=6, default=0)
    estimated_cost_usd = models.DecimalField(max_digits=10, decimal_places=6, default=0)
    cpu_percent = models.FloatField(null=True, blank=True)
    memory_mb = models.FloatField(null=True, blank=True)

    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.SUCCESS, db_index=True
    )
    failure_reason = models.CharField(max_length=255, blank=True, default="")
    retry_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "saas_ai_usage_logs"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["created_at", "request_type"]),
            models.Index(fields=["user", "-created_at"]),
        ]


class PlatformSetting(TimeStampedModel):
    """Centralized runtime settings controllable by Super Admin."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    key = models.CharField(max_length=32, unique=True, default="default")
    registration_enabled = models.BooleanField(default=True)
    maintenance_mode = models.BooleanField(default=False)
    ai_enabled = models.BooleanField(default=True)
    usage_enforcement_enabled = models.BooleanField(default=True)
    max_resume_file_mb = models.PositiveIntegerField(default=5)
    default_proctoring_policy = models.CharField(max_length=64, default="standard-integrity")
    email_notifications_enabled = models.BooleanField(default=False)
    feature_flags = models.JSONField(default=dict, blank=True)
    notification_settings = models.JSONField(default=dict, blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="platform_settings_updates",
    )

    class Meta:
        db_table = "saas_platform_settings"


class Notification(TimeStampedModel):
    """In-app and configurable email notification delivery record."""

    class Category(models.TextChoices):
        SUBSCRIPTION = "subscription", "Subscription"
        USAGE = "usage", "Usage Limit"
        SECURITY = "security", "Security"
        INTERVIEW = "interview", "Interview"
        PLACEMENT = "placement", "Placement"
        APPEAL = "appeal", "Appeal"
        SYSTEM = "system", "System"

    class Channel(models.TextChoices):
        IN_APP = "in_app", "In-App"
        EMAIL = "email", "Email"

    class DeliveryStatus(models.TextChoices):
        DELIVERED = "delivered", "Delivered"
        SKIPPED_UNCONFIGURED = "skipped_unconfigured", "Skipped (Email Provider Disabled)"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
        db_index=True,
    )
    category = models.CharField(
        max_length=24, choices=Category.choices, default=Category.SYSTEM, db_index=True
    )
    title = models.CharField(max_length=150)
    message = models.TextField()
    channel = models.CharField(max_length=16, choices=Channel.choices, default=Channel.IN_APP)
    delivery_status = models.CharField(
        max_length=24, choices=DeliveryStatus.choices, default=DeliveryStatus.DELIVERED
    )
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    action_url = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "saas_notifications"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "is_read", "-created_at"]),
        ]


class PlatformAuditLog(TimeStampedModel):
    """Immutable platform-wide audit log for RBAC, billing, security, settings, and backups."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="platform_audit_logs",
    )
    actor_email = models.EmailField(max_length=255, blank=True, default="")
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=64, db_index=True)
    target_id = models.CharField(max_length=128, blank=True, default="")
    correlation_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "saas_platform_audit_logs"
        ordering = ["-created_at"]


class DatabaseBackupRecord(TimeStampedModel):
    """Tracked PostgreSQL backup artifacts & checksum/restore validation results."""

    class Status(models.TextChoices):
        CREATED = "created", "Created"
        VERIFIED = "verified", "Verified"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    file_name = models.CharField(max_length=255)
    file_size_bytes = models.BigIntegerField(default=0)
    checksum_sha256 = models.CharField(max_length=64, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.CREATED)
    verified_at = models.DateTimeField(null=True, blank=True)
    verification_notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="database_backups_triggered",
    )

    class Meta:
        db_table = "saas_database_backups"
        ordering = ["-created_at"]


class PlatformErrorLog(TimeStampedModel):
    """Sanitized recent exception/5xx log for observability without secrets or PII."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    correlation_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    method = models.CharField(max_length=12, blank=True, default="")
    path = models.CharField(max_length=255, blank=True, default="", db_index=True)
    status_code = models.PositiveIntegerField(default=500)
    error_type = models.CharField(max_length=120, blank=True, default="")
    sanitized_message = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        db_table = "saas_error_logs"
        ordering = ["-created_at"]
