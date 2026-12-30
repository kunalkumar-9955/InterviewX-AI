from rest_framework import serializers

from apps.saas.models import (
    AIUsageLog,
    BillingEvent,
    DatabaseBackupRecord,
    Notification,
    PaymentTransaction,
    PlatformAuditLog,
    PlatformSetting,
    Subscription,
    SubscriptionPlan,
    UsageTransaction,
)
from apps.users.models import AccountDeletionRequest, User


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = (
            "id",
            "code",
            "name",
            "description",
            "monthly_price_cents",
            "annual_price_cents",
            "currency",
            "interviews_limit_monthly",
            "resumes_limit_monthly",
            "evaluations_limit_monthly",
            "placements_limit_monthly",
            "ai_requests_limit_monthly",
            "feature_flags",
            "is_active",
            "sort_order",
        )


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = SubscriptionPlanSerializer(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Subscription
        fields = (
            "id",
            "user_id",
            "user_email",
            "user_name",
            "plan",
            "billing_interval",
            "status",
            "trial_ends_at",
            "current_period_start",
            "current_period_end",
            "cancel_at_period_end",
            "canceled_at",
            "provider_name",
            "created_at",
            "updated_at",
        )


class UsageTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = UsageTransaction
        fields = (
            "id",
            "feature_type",
            "action",
            "amount",
            "status",
            "reference_id",
            "metadata",
            "created_at",
        )


class PaymentTransactionSerializer(serializers.ModelSerializer):
    plan_code = serializers.CharField(source="plan.code", read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = PaymentTransaction
        fields = (
            "id",
            "user_id",
            "user_email",
            "plan_code",
            "provider_name",
            "external_transaction_id",
            "amount_cents",
            "currency",
            "billing_interval",
            "status",
            "failure_reason",
            "created_at",
        )


class BillingEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = BillingEvent
        fields = (
            "id",
            "provider_name",
            "external_event_id",
            "event_type",
            "status",
            "error_message",
            "processed_at",
            "created_at",
        )


class AIUsageLogSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True, allow_null=True)

    class Meta:
        model = AIUsageLog
        fields = (
            "id",
            "user_id",
            "user_email",
            "provider_name",
            "model_name",
            "request_type",
            "interview_session_id",
            "resume_id",
            "duration_ms",
            "input_tokens",
            "output_tokens",
            "estimated_tokens",
            "token_count_source",
            "actual_cost_usd",
            "estimated_cost_usd",
            "cpu_percent",
            "memory_mb",
            "status",
            "failure_reason",
            "retry_count",
            "created_at",
        )


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = (
            "id",
            "category",
            "title",
            "message",
            "channel",
            "delivery_status",
            "is_read",
            "read_at",
            "action_url",
            "created_at",
        )


class PlatformSettingSerializer(serializers.ModelSerializer):
    updated_by_email = serializers.EmailField(
        source="updated_by.email", read_only=True, allow_null=True
    )

    class Meta:
        model = PlatformSetting
        fields = (
            "id",
            "key",
            "registration_enabled",
            "maintenance_mode",
            "ai_enabled",
            "usage_enforcement_enabled",
            "max_resume_file_mb",
            "default_proctoring_policy",
            "email_notifications_enabled",
            "feature_flags",
            "notification_settings",
            "updated_by_email",
            "updated_at",
        )


class PlatformAuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlatformAuditLog
        fields = (
            "id",
            "actor_email",
            "action",
            "target_type",
            "target_id",
            "correlation_id",
            "details",
            "created_at",
        )


class DatabaseBackupRecordSerializer(serializers.ModelSerializer):
    created_by_email = serializers.EmailField(
        source="created_by.email", read_only=True, allow_null=True
    )

    class Meta:
        model = DatabaseBackupRecord
        fields = (
            "id",
            "file_name",
            "file_size_bytes",
            "checksum_sha256",
            "status",
            "verified_at",
            "verification_notes",
            "created_by_email",
            "created_at",
        )


class AdminUserListSerializer(serializers.ModelSerializer):
    plan_code = serializers.SerializerMethodField()
    plan_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "full_name",
            "email",
            "role",
            "is_active",
            "is_staff",
            "date_joined",
            "last_login",
            "suspended_at",
            "suspended_reason",
            "plan_code",
            "plan_name",
        )

    def get_plan_code(self, obj: User) -> str:
        sub = getattr(obj, "subscription", None)
        return sub.plan.code if sub and sub.plan_id else "free"

    def get_plan_name(self, obj: User) -> str:
        sub = getattr(obj, "subscription", None)
        return sub.plan.name if sub and sub.plan_id else "Free Starter"


class AdminDeletionRequestSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = AccountDeletionRequest
        fields = (
            "id",
            "user_id",
            "user_email",
            "user_name",
            "reason",
            "status",
            "notes",
            "reviewed_at",
            "created_at",
        )
