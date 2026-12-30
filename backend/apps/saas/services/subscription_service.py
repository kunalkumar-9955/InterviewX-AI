from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.saas.models import Subscription, SubscriptionPlan
from apps.saas.services.audit_service import record_platform_audit

DEFAULT_PLANS = [
    {
        "code": "free",
        "name": "Free Starter",
        "description": "Foundational interview & resume preparation tier.",
        "monthly_price_cents": 0,
        "annual_price_cents": 0,
        "currency": "USD",
        "interviews_limit_monthly": 5,
        "resumes_limit_monthly": 5,
        "evaluations_limit_monthly": 10,
        "placements_limit_monthly": 5,
        "ai_requests_limit_monthly": 120,
        "feature_flags": {
            "voice_interviews": True,
            "detailed_evaluations": True,
            "placement_simulator": True,
            "proctoring": True,
            "priority_support": False,
        },
        "is_active": True,
        "sort_order": 1,
    },
    {
        "code": "pro",
        "name": "Pro Candidate",
        "description": "Higher monthly limits for active interview & placement candidates.",
        "monthly_price_cents": 1900,
        "annual_price_cents": 19000,
        "currency": "USD",
        "interviews_limit_monthly": 30,
        "resumes_limit_monthly": 20,
        "evaluations_limit_monthly": 50,
        "placements_limit_monthly": 20,
        "ai_requests_limit_monthly": 600,
        "feature_flags": {
            "voice_interviews": True,
            "detailed_evaluations": True,
            "placement_simulator": True,
            "proctoring": True,
            "priority_support": True,
        },
        "is_active": True,
        "sort_order": 2,
    },
    {
        "code": "premium",
        "name": "Premium Career Suite",
        "description": "Extended capacity and priority analytics for intensive placement cycles.",
        "monthly_price_cents": 4900,
        "annual_price_cents": 49000,
        "currency": "USD",
        "interviews_limit_monthly": 120,
        "resumes_limit_monthly": 60,
        "evaluations_limit_monthly": 200,
        "placements_limit_monthly": 60,
        "ai_requests_limit_monthly": 2500,
        "feature_flags": {
            "voice_interviews": True,
            "detailed_evaluations": True,
            "placement_simulator": True,
            "proctoring": True,
            "priority_support": True,
            "export_analytics": True,
        },
        "is_active": True,
        "sort_order": 3,
    },
]


def ensure_default_plans_seeded() -> list[SubscriptionPlan]:
    plans: list[SubscriptionPlan] = []
    for cfg in DEFAULT_PLANS:
        plan, _ = SubscriptionPlan.objects.get_or_create(
            code=cfg["code"],
            defaults=cfg,
        )
        plans.append(plan)
    return plans


def ensure_user_subscription(user) -> Subscription:
    """Guarantee an active subscription record (defaults to Free Starter) and handle expiration."""
    ensure_default_plans_seeded()
    sub = Subscription.objects.select_related("plan").filter(user=user).first()
    if sub is not None:
        now = timezone.now()
        if (
            sub.status in {Subscription.Status.ACTIVE, Subscription.Status.TRIALING}
            and sub.current_period_end is not None
            and sub.current_period_end <= now
        ):
            free_plan = SubscriptionPlan.objects.get(code="free")
            if sub.cancel_at_period_end or sub.plan.code != "free":
                sub.plan = free_plan
                sub.status = Subscription.Status.ACTIVE
                sub.cancel_at_period_end = False
                sub.current_period_start = now
                sub.current_period_end = now + timedelta(days=30)
                sub.save()
        return sub

    free_plan = SubscriptionPlan.objects.get(code="free")
    now = timezone.now()
    return Subscription.objects.create(
        user=user,
        plan=free_plan,
        billing_interval=Subscription.BillingInterval.MONTHLY,
        status=Subscription.Status.ACTIVE,
        current_period_start=now,
        current_period_end=now + timedelta(days=30),
        provider_name="internal",
    )


def change_user_subscription_plan(
    *,
    user,
    target_plan: SubscriptionPlan,
    billing_interval: str = "monthly",
    actor=None,
    provider_name: str = "internal",
    start_trial_days: int = 0,
) -> Subscription:
    """Upgrade, downgrade, or trial-activate a user subscription atomically."""
    if not target_plan.is_active:
        raise ValueError("Selected subscription plan is currently inactive.")

    with transaction.atomic():
        sub = ensure_user_subscription(user)
        sub = Subscription.objects.select_for_update().get(id=sub.id)
        old_code = sub.plan.code
        now = timezone.now()
        period_days = 365 if billing_interval == "annual" else 30

        sub.plan = target_plan
        sub.billing_interval = (
            Subscription.BillingInterval.ANNUAL
            if billing_interval == "annual"
            else Subscription.BillingInterval.MONTHLY
        )
        if start_trial_days > 0:
            sub.status = Subscription.Status.TRIALING
            sub.trial_ends_at = now + timedelta(days=start_trial_days)
        else:
            sub.status = Subscription.Status.ACTIVE
            sub.trial_ends_at = None

        sub.cancel_at_period_end = False
        sub.canceled_at = None
        sub.current_period_start = now
        sub.current_period_end = now + timedelta(days=period_days)
        sub.provider_name = provider_name
        sub.save()

        record_platform_audit(
            actor=actor or user,
            action="subscription.plan_changed",
            target_type="Subscription",
            target_id=str(sub.id),
            details={"from": old_code, "to": target_plan.code, "interval": billing_interval},
        )
        return sub


def cancel_user_subscription(*, user, immediate: bool = False, actor=None) -> Subscription:
    with transaction.atomic():
        sub = ensure_user_subscription(user)
        sub = Subscription.objects.select_for_update().get(id=sub.id)
        now = timezone.now()
        if immediate:
            free_plan = SubscriptionPlan.objects.get(code="free")
            sub.plan = free_plan
            sub.status = Subscription.Status.ACTIVE
            sub.canceled_at = now
            sub.cancel_at_period_end = False
        else:
            sub.cancel_at_period_end = True
            sub.canceled_at = now
        sub.save()

        record_platform_audit(
            actor=actor or user,
            action="subscription.canceled",
            target_type="Subscription",
            target_id=str(sub.id),
            details={"immediate": immediate},
        )
        return sub
