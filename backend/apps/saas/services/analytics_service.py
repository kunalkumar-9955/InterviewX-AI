from datetime import timedelta
from typing import Any

from django.db.models import Avg, Count, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from apps.evaluations.models import ImprovementPlan, InterviewEvaluation
from apps.interviews.models import InterviewSession
from apps.placements.models import PlacementDrive, PlacementRound, PlacementRoundResult
from apps.proctoring.models import ProctoringAppeal, ProctoringReview
from apps.resumes.models import Resume
from apps.saas.models import (
    AIUsageLog,
    PlatformAuditLog,
    Subscription,
)
from apps.users.models import AccountDeletionRequest, User


def get_admin_dashboard_overview(*, days: int = 30) -> dict[str, Any]:
    """Aggregate real platform metrics directly inside PostgreSQL."""
    now = timezone.now()
    since = now - timedelta(days=max(1, min(365, days)))
    since_7d = now - timedelta(days=7)

    user_agg = User.objects.aggregate(
        total_users=Count("id"),
        active_users=Count("id", filter=Q(is_active=True)),
        suspended_users=Count("id", filter=Q(is_active=False)),
        new_7d=Count("id", filter=Q(date_joined__gte=since_7d)),
    )
    interview_agg = InterviewSession.objects.aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=InterviewSession.Status.COMPLETED)),
        active=Count("id", filter=Q(status=InterviewSession.Status.ACTIVE)),
        avg_duration_minutes=Avg("duration_minutes"),
    )
    resume_agg = Resume.objects.aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(processing_status=Resume.ProcessingStatus.COMPLETED)),
    )
    eval_agg = InterviewEvaluation.objects.aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=InterviewEvaluation.Status.COMPLETED)),
        avg_score=Avg("overall_score", filter=Q(status=InterviewEvaluation.Status.COMPLETED)),
    )
    drive_agg = PlacementDrive.objects.aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=PlacementDrive.Status.COMPLETED)),
    )
    proctor_agg = {
        "pending_reviews": ProctoringReview.objects.filter(
            status__in=["pending_review", "under_review"]
        ).count(),
        "pending_appeals": ProctoringAppeal.objects.filter(
            status__in=["submitted", "under_review"]
        ).count(),
        "pending_deletion_requests": AccountDeletionRequest.objects.filter(
            status=AccountDeletionRequest.Status.PENDING
        ).count(),
    }

    ai_agg = AIUsageLog.objects.filter(created_at__gte=since).aggregate(
        total_requests=Count("id"),
        success_count=Count("id", filter=Q(status=AIUsageLog.Status.SUCCESS)),
        failed_count=Count(
            "id",
            filter=Q(
                status__in=[
                    AIUsageLog.Status.FAILED,
                    AIUsageLog.Status.TIMEOUT,
                    AIUsageLog.Status.UNAVAILABLE,
                ]
            ),
        ),
        avg_duration_ms=Avg("duration_ms"),
        total_input_tokens=Sum("input_tokens"),
        total_output_tokens=Sum("output_tokens"),
        total_estimated_cost=Sum("estimated_cost_usd"),
    )

    sub_counts = list(
        Subscription.objects.values("plan__code", "plan__name")
        .annotate(count=Count("id"))
        .order_by("plan__code")
    )

    recent_audits = list(
        PlatformAuditLog.objects.values(
            "id", "action", "actor_email", "target_type", "target_id", "created_at"
        ).order_by("-created_at")[:12]
    )

    return {
        "window_days": days,
        "users": user_agg,
        "interviews": interview_agg,
        "resumes": resume_agg,
        "evaluations": eval_agg,
        "placements": drive_agg,
        "proctoring_and_moderation": proctor_agg,
        "ai_usage": {
            "total_requests": ai_agg["total_requests"] or 0,
            "success_count": ai_agg["success_count"] or 0,
            "failed_count": ai_agg["failed_count"] or 0,
            "avg_duration_ms": round(float(ai_agg["avg_duration_ms"] or 0.0), 1),
            "total_input_tokens": ai_agg["total_input_tokens"] or 0,
            "total_output_tokens": ai_agg["total_output_tokens"] or 0,
            "total_estimated_cost_usd": float(ai_agg["total_estimated_cost"] or 0.0),
        },
        "subscriptions": sub_counts,
        "recent_audits": recent_audits,
    }


def get_admin_analytics(*, days: int = 30) -> dict[str, Any]:
    """Produce PostgreSQL time-series and distribution breakdowns for Recharts dashboards."""
    now = timezone.now()
    safe_days = max(1, min(365, days))
    since = now - timedelta(days=safe_days)

    registrations_by_day = [
        {"date": str(r["day"]), "count": r["count"]}
        for r in User.objects.filter(date_joined__gte=since)
        .annotate(day=TruncDate("date_joined"))
        .values("day")
        .annotate(count=Count("id"))
        .order_by("day")
    ]

    interviews_by_type = [
        {
            "interview_type": r["interview_type"],
            "total": r["total"],
            "completed": r["completed"],
            "avg_duration_minutes": round(float(r["avg_dur"] or 0.0), 1),
        }
        for r in InterviewSession.objects.filter(created_at__gte=since)
        .values("interview_type")
        .annotate(
            total=Count("id"),
            completed=Count("id", filter=Q(status=InterviewSession.Status.COMPLETED)),
            avg_dur=Avg("duration_minutes"),
        )
        .order_by("interview_type")
    ]

    ai_by_day = [
        {
            "date": str(r["day"]),
            "requests": r["requests"],
            "errors": r["errors"],
            "avg_ms": round(float(r["avg_ms"] or 0.0), 1),
        }
        for r in AIUsageLog.objects.filter(created_at__gte=since)
        .annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(
            requests=Count("id"),
            errors=Count("id", filter=~Q(status=AIUsageLog.Status.SUCCESS)),
            avg_ms=Avg("duration_ms"),
        )
        .order_by("day")
    ]

    ai_by_model = list(
        AIUsageLog.objects.filter(created_at__gte=since)
        .values("provider_name", "model_name")
        .annotate(
            requests=Count("id"),
            errors=Count("id", filter=~Q(status=AIUsageLog.Status.SUCCESS)),
            avg_ms=Avg("duration_ms"),
        )
        .order_by("-requests")
    )

    ai_by_user = list(
        AIUsageLog.objects.filter(created_at__gte=since, user__isnull=False)
        .values("user_id", "user__email", "user__full_name")
        .annotate(
            requests=Count("id"),
            avg_ms=Avg("duration_ms"),
            estimated_cost_usd=Sum("estimated_cost_usd"),
        )
        .order_by("-requests")[:15]
    )

    placement_rounds = [
        {
            "round_type": r["placement_round__round_type"],
            "total": r["total"],
            "qualified": r["qualified"],
            "avg_percentage": round(float(r["avg_pct"] or 0.0), 1),
        }
        for r in PlacementRoundResult.objects.filter(created_at__gte=since)
        .values("placement_round__round_type")
        .annotate(
            total=Count("id"),
            qualified=Count("id", filter=Q(qualified=True)),
            avg_pct=Avg("percentage"),
        )
        .order_by("placement_round__round_type")
    ]

    eval_by_rubric = [
        {
            "rubric_version": r["rubric_version"],
            "count": r["count"],
            "avg_score": round(float(r["avg_score"] or 0.0), 1),
        }
        for r in InterviewEvaluation.objects.filter(
            status=InterviewEvaluation.Status.COMPLETED, created_at__gte=since
        )
        .values("rubric_version")
        .annotate(count=Count("id"), avg_score=Avg("overall_score"))
        .order_by("rubric_version")
    ]

    total_users = User.objects.count()
    paid_subs = Subscription.objects.filter(
        plan__monthly_price_cents__gt=0,
        status__in=[Subscription.Status.ACTIVE, Subscription.Status.TRIALING],
    ).count()

    return {
        "window_days": safe_days,
        "registrations_by_day": registrations_by_day,
        "interviews_by_type": interviews_by_type,
        "ai_by_day": ai_by_day,
        "ai_by_model": ai_by_model,
        "ai_by_user": ai_by_user,
        "placement_round_qualification": placement_rounds,
        "evaluations_by_rubric": eval_by_rubric,
        "subscription_conversion": {
            "total_users": total_users,
            "paid_active_subscriptions": paid_subs,
            "conversion_rate_percent": round((paid_subs / total_users) * 100.0, 2)
            if total_users > 0
            else 0.0,
        },
        "resume_volume": Resume.objects.filter(created_at__gte=since).count(),
        "ai_period_windows": {
            "daily_requests": AIUsageLog.objects.filter(
                created_at__gte=now - timedelta(days=1)
            ).count(),
            "weekly_requests": AIUsageLog.objects.filter(
                created_at__gte=now - timedelta(days=7)
            ).count(),
            "monthly_requests": AIUsageLog.objects.filter(
                created_at__gte=now - timedelta(days=30)
            ).count(),
        },
    }


def get_candidate_analytics(user: User) -> dict[str, Any]:
    """Candidate analytics grouping evaluations strictly by compatible rubric_version."""
    evals = list(
        InterviewEvaluation.objects.filter(
            user=user, status=InterviewEvaluation.Status.COMPLETED
        )
        .select_related("interview_session")
        .order_by("created_at")
    )

    trends_by_rubric: dict[str, list[dict[str, Any]]] = {}
    for ev in evals:
        bucket = trends_by_rubric.setdefault(ev.rubric_version, [])
        bucket.append(
            {
                "evaluation_id": str(ev.id),
                "date": ev.created_at.strftime("%Y-%m-%d"),
                "target_role": ev.interview_session.target_role,
                "overall_score": round(float(ev.overall_score or 0.0), 1),
                "score_label": ev.score_label,
            }
        )

    plan_count = ImprovementPlan.objects.filter(user=user).count()
    latest_plan = (
        ImprovementPlan.objects.filter(user=user).order_by("-created_at").first()
    )

    drives = PlacementDrive.objects.filter(user=user).aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=PlacementDrive.Status.COMPLETED)),
        selections=Count(
            "id", filter=Q(final_outcome=PlacementDrive.FinalOutcome.SIMULATED_SELECTION)
        ),
    )

    interviews = InterviewSession.objects.filter(user=user).aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=InterviewSession.Status.COMPLETED)),
    )

    return {
        "interviews": interviews,
        "placements": drives,
        "improvement_plans_count": plan_count,
        "recommended_focus_topics": latest_plan.recommended_focus if latest_plan else [],
        "rubric_trends": trends_by_rubric,
        "compatibility_note": (
            "Trends are grouped strictly by scoring rubric version so Technical, HR, "
            "Behavioral, and Mixed evaluations are never compared across incompatible rubrics."
        ),
    }
