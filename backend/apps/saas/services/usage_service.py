from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.saas.models import SubscriptionUsage, UsageTransaction
from apps.saas.services.settings_service import get_platform_settings
from apps.saas.services.subscription_service import ensure_user_subscription


class UsageQuotaExceededError(Exception):
    """Raised when a user's active plan monthly limit has been exhausted."""

    def __init__(self, feature_type: str, limit: int, used: int, plan_name: str):
        self.feature_type = feature_type
        self.limit = limit
        self.used = used
        self.plan_name = plan_name
        super().__init__(
            f"Monthly {feature_type} limit ({used}/{limit}) reached on your {plan_name} plan. "
            "Upgrade your plan or contact an administrator."
        )


def current_period_key() -> str:
    return timezone.now().strftime("%Y-%m")


def _feature_fields(feature_type: str) -> tuple[str, str, str]:
    mapping = {
        "interviews": ("interviews_used", "interviews_reserved", "interviews_limit_monthly"),
        "resumes": ("resumes_used", "resumes_reserved", "resumes_limit_monthly"),
        "evaluations": ("evaluations_used", "evaluations_reserved", "evaluations_limit_monthly"),
        "placements": ("placements_used", "placements_reserved", "placements_limit_monthly"),
    }
    if feature_type not in mapping:
        raise ValueError(f"Unsupported quota feature '{feature_type}'.")
    return mapping[feature_type]


def reserve_feature_usage(
    *,
    user,
    feature_type: str,
    idempotency_key: str = "",
    reference_id: str = "",
    amount: int = 1,
) -> UsageTransaction | None:
    """Atomically reserve quota under row lock prior to executing a limited operation."""
    cfg = get_platform_settings()
    sub = ensure_user_subscription(user)
    if not cfg.usage_enforcement_enabled:
        return None
    # Platform admins/super admins bypass candidate quota blocks during administrative QA
    if getattr(user, "is_admin_role", False):
        return None

    used_field, reserved_field, limit_field = _feature_fields(feature_type)
    period = current_period_key()

    with transaction.atomic():
        if idempotency_key:
            existing = UsageTransaction.objects.filter(
                user=user, idempotency_key=idempotency_key
            ).first()
            if existing is not None:
                return existing

        usage_row, _ = SubscriptionUsage.objects.select_for_update().get_or_create(
            user=user, period_key=period
        )
        limit = int(getattr(sub.plan, limit_field, 0))
        effective_used = int(getattr(usage_row, used_field, 0)) + int(
            getattr(usage_row, reserved_field, 0)
        )
        if effective_used + amount > limit:
            raise UsageQuotaExceededError(feature_type, limit, effective_used, sub.plan.name)

        setattr(usage_row, reserved_field, int(getattr(usage_row, reserved_field, 0)) + amount)
        usage_row.save(update_fields=[reserved_field, "updated_at"])

        return UsageTransaction.objects.create(
            user=user,
            feature_type=feature_type,
            action=UsageTransaction.Action.RESERVE,
            amount=amount,
            idempotency_key=idempotency_key[:128],
            status=UsageTransaction.Status.PENDING,
            reference_id=str(reference_id)[:128],
            metadata={"period_key": period, "plan_code": sub.plan.code},
        )


def commit_feature_usage(tx: UsageTransaction | None, reference_id: str = "") -> None:
    """Convert a reserved usage slot into permanent consumption once the operation succeeds."""
    if tx is None:
        return
    used_field, reserved_field, _ = _feature_fields(tx.feature_type)
    period = (tx.metadata or {}).get("period_key") or current_period_key()

    with transaction.atomic():
        locked_tx = UsageTransaction.objects.select_for_update().get(id=tx.id)
        if locked_tx.status != UsageTransaction.Status.PENDING:
            return
        usage_row, _ = SubscriptionUsage.objects.select_for_update().get_or_create(
            user=locked_tx.user, period_key=period
        )
        reserved_now = int(getattr(usage_row, reserved_field, 0))
        setattr(usage_row, reserved_field, max(0, reserved_now - locked_tx.amount))
        setattr(usage_row, used_field, int(getattr(usage_row, used_field, 0)) + locked_tx.amount)
        usage_row.save(update_fields=[reserved_field, used_field, "updated_at"])

        locked_tx.action = UsageTransaction.Action.COMMIT
        locked_tx.status = UsageTransaction.Status.COMMITTED
        if reference_id:
            locked_tx.reference_id = str(reference_id)[:128]
        locked_tx.save(update_fields=["action", "status", "reference_id", "updated_at"])


def release_feature_usage(tx: UsageTransaction | None, reason: str = "") -> None:
    """Release an unused reservation when the upstream operation fails before completion."""
    if tx is None:
        return
    _, reserved_field, _ = _feature_fields(tx.feature_type)
    period = (tx.metadata or {}).get("period_key") or current_period_key()

    with transaction.atomic():
        locked_tx = UsageTransaction.objects.select_for_update().get(id=tx.id)
        if locked_tx.status != UsageTransaction.Status.PENDING:
            return
        usage_row, _ = SubscriptionUsage.objects.select_for_update().get_or_create(
            user=locked_tx.user, period_key=period
        )
        reserved_now = int(getattr(usage_row, reserved_field, 0))
        setattr(usage_row, reserved_field, max(0, reserved_now - locked_tx.amount))
        usage_row.save(update_fields=[reserved_field, "updated_at"])

        locked_tx.action = UsageTransaction.Action.RELEASE
        locked_tx.status = UsageTransaction.Status.RELEASED
        meta = dict(locked_tx.metadata or {})
        if reason:
            meta["release_reason"] = reason[:200]
        locked_tx.metadata = meta
        locked_tx.save(update_fields=["action", "status", "metadata", "updated_at"])


def get_user_entitlement_summary(user) -> dict[str, Any]:
    """Return active subscription tier, monthly usage vs limits, and recent transactions."""
    sub = ensure_user_subscription(user)
    period = current_period_key()
    usage_row, _ = SubscriptionUsage.objects.get_or_create(user=user, period_key=period)
    plan = sub.plan
    return {
        "period_key": period,
        "plan": {
            "id": str(plan.id),
            "code": plan.code,
            "name": plan.name,
            "monthly_price_cents": plan.monthly_price_cents,
            "annual_price_cents": plan.annual_price_cents,
            "currency": plan.currency,
            "feature_flags": plan.feature_flags,
        },
        "subscription": {
            "id": str(sub.id),
            "status": sub.status,
            "billing_interval": sub.billing_interval,
            "current_period_start": sub.current_period_start.isoformat() if sub.current_period_start else None,
            "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
            "cancel_at_period_end": sub.cancel_at_period_end,
            "provider_name": sub.provider_name,
        },
        "quotas": {
            "interviews": {
                "used": usage_row.interviews_used,
                "reserved": usage_row.interviews_reserved,
                "limit": plan.interviews_limit_monthly,
                "remaining": max(0, plan.interviews_limit_monthly - usage_row.interviews_used - usage_row.interviews_reserved),
            },
            "resumes": {
                "used": usage_row.resumes_used,
                "reserved": usage_row.resumes_reserved,
                "limit": plan.resumes_limit_monthly,
                "remaining": max(0, plan.resumes_limit_monthly - usage_row.resumes_used - usage_row.resumes_reserved),
            },
            "evaluations": {
                "used": usage_row.evaluations_used,
                "reserved": usage_row.evaluations_reserved,
                "limit": plan.evaluations_limit_monthly,
                "remaining": max(0, plan.evaluations_limit_monthly - usage_row.evaluations_used - usage_row.evaluations_reserved),
            },
            "placements": {
                "used": usage_row.placements_used,
                "reserved": usage_row.placements_reserved,
                "limit": plan.placements_limit_monthly,
                "remaining": max(0, plan.placements_limit_monthly - usage_row.placements_used - usage_row.placements_reserved),
            },
            "ai_requests": {
                "used": usage_row.ai_requests_used,
                "reserved": 0,
                "limit": plan.ai_requests_limit_monthly,
            },
        },
    }
