from django.core.paginator import Paginator
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.permissions import (
    IsAdminOrSuperAdmin,
    IsReviewerOrAbove,
    IsSuperAdmin,
)
from apps.common.responses import error_response, success_response
from apps.evaluations.models import InterviewEvaluation
from apps.interviews.models import InterviewSession
from apps.placements.models import PlacementDrive
from apps.resumes.models import Resume
from apps.saas.models import (
    AIUsageLog,
    BillingEvent,
    DatabaseBackupRecord,
    Notification,
    PaymentTransaction,
    PlatformAuditLog,
    Subscription,
    SubscriptionPlan,
    UsageTransaction,
)
from apps.saas.serializers import (
    AIUsageLogSerializer,
    AdminDeletionRequestSerializer,
    AdminUserListSerializer,
    BillingEventSerializer,
    DatabaseBackupRecordSerializer,
    NotificationSerializer,
    PaymentTransactionSerializer,
    PlatformAuditLogSerializer,
    PlatformSettingSerializer,
    SubscriptionPlanSerializer,
    SubscriptionSerializer,
    UsageTransactionSerializer,
)
from apps.saas.services.analytics_service import (
    get_admin_analytics,
    get_admin_dashboard_overview,
    get_candidate_analytics,
)
from apps.saas.services.audit_service import record_platform_audit
from apps.saas.services.backup_service import (
    create_database_backup,
    scan_orphan_uploaded_files,
    verify_database_backup,
)
from apps.saas.services.health_service import get_system_health_report
from apps.saas.services.notification_service import create_user_notification
from apps.saas.services.payment_provider import (
    get_payment_provider,
    process_verified_billing_webhook,
)
from apps.saas.services.settings_service import (
    get_platform_settings,
    update_platform_settings,
)
from apps.saas.services.subscription_service import (
    cancel_user_subscription,
    change_user_subscription_plan,
    ensure_default_plans_seeded,
)
from apps.saas.services.usage_service import get_user_entitlement_summary
from apps.users.models import AccountDeletionRequest, User
from apps.users.views import blacklist_user_refresh_tokens


def _paginate_qs(qs, request: Request, default_size: int = 20):
    try:
        page_num = max(1, int(request.query_params.get("page", 1)))
    except (TypeError, ValueError):
        page_num = 1
    try:
        page_size = max(1, min(100, int(request.query_params.get("page_size", default_size))))
    except (TypeError, ValueError):
        page_size = default_size

    paginator = Paginator(qs, page_size)
    page_obj = paginator.get_page(page_num)
    return page_obj, {
        "page": page_obj.number,
        "page_size": page_size,
        "total_items": paginator.count,
        "total_pages": paginator.num_pages,
    }


# ---------------------------------------------------------------------------
# Candidate SaaS Views
# ---------------------------------------------------------------------------


class PublicSubscriptionPlanListView(APIView):
    """List active subscription plans and payment gateway availability."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        ensure_default_plans_seeded()
        plans = SubscriptionPlan.objects.filter(is_active=True).order_by(
            "sort_order", "monthly_price_cents"
        )
        provider = get_payment_provider()
        return success_response(
            data={
                "plans": SubscriptionPlanSerializer(plans, many=True).data,
                "payment_gateway": {
                    "provider_name": provider.provider_name,
                    "configured": provider.is_configured(),
                },
            },
            message="Subscription plans retrieved.",
        )


class CandidateSubscriptionView(APIView):
    """Retrieve candidate subscription, monthly quotas, and recent transactions."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        entitlement = get_user_entitlement_summary(request.user)
        usage_txs = UsageTransaction.objects.filter(user=request.user).order_by("-created_at")[:20]
        pay_txs = PaymentTransaction.objects.filter(user=request.user).select_related("plan").order_by(
            "-created_at"
        )[:20]
        provider = get_payment_provider()
        return success_response(
            data={
                "entitlement": entitlement,
                "usage_transactions": UsageTransactionSerializer(usage_txs, many=True).data,
                "payment_transactions": PaymentTransactionSerializer(pay_txs, many=True).data,
                "payment_gateway": {
                    "provider_name": provider.provider_name,
                    "configured": provider.is_configured(),
                },
            },
            message="Subscription and usage details retrieved.",
        )


class CandidateSubscriptionChangeView(APIView):
    """Handle Free tier downgrades/switches directly and paid tiers honestly via payment provider."""

    permission_classes = (IsAuthenticated,)

    def post(self, request: Request):
        plan_code = str(request.data.get("plan_code") or "").strip().lower()
        billing_interval = str(request.data.get("billing_interval") or "monthly").strip().lower()
        if billing_interval not in {"monthly", "annual"}:
            billing_interval = "monthly"

        plan = SubscriptionPlan.objects.filter(code=plan_code, is_active=True).first()
        if plan is None:
            return error_response(
                message="Selected subscription plan is unavailable.",
                errors={"plan_code": ["Invalid or inactive plan."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        price = plan.annual_price_cents if billing_interval == "annual" else plan.monthly_price_cents
        if price == 0:
            sub = change_user_subscription_plan(
                user=request.user,
                target_plan=plan,
                billing_interval=billing_interval,
                actor=request.user,
                provider_name="internal",
            )
            create_user_notification(
                user=request.user,
                category="subscription",
                title=f"Switched to {plan.name}",
                message=f"Your account is now active on the {plan.name} plan.",
                action_url="/billing",
            )
            return success_response(
                data={
                    "subscription": SubscriptionSerializer(sub).data,
                    "checkout": {"configured": True, "status": "activated_free"},
                },
                message=f"Subscription updated to {plan.name}.",
            )

        provider = get_payment_provider()
        if not provider.is_configured():
            return error_response(
                message=(
                    "Paid payment gateway is disabled (no Stripe/Razorpay credentials configured). "
                    "Subscription was not changed."
                ),
                errors={
                    "payment": [
                        "Live payments are unconfigured in this environment. Contact an administrator."
                    ]
                },
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        checkout = provider.create_checkout_intent(
            user=request.user, plan=plan, billing_interval=billing_interval
        )
        return success_response(
            data={"checkout": checkout},
            message="Checkout intent created; awaiting verified webhook confirmation.",
            status_code=status.HTTP_202_ACCEPTED,
        )


class CandidateSubscriptionCancelView(APIView):
    """Cancel paid subscription renewal at period end or immediately."""

    permission_classes = (IsAuthenticated,)

    def post(self, request: Request):
        immediate = bool(request.data.get("immediate", False))
        sub = cancel_user_subscription(
            user=request.user, immediate=immediate, actor=request.user
        )
        create_user_notification(
            user=request.user,
            category="subscription",
            title="Subscription cancellation recorded",
            message=(
                "Your subscription returned to Free Starter immediately."
                if immediate
                else "Auto-renewal disabled; your current period remains active until expiry."
            ),
            action_url="/billing",
        )
        return success_response(
            data=SubscriptionSerializer(sub).data,
            message="Subscription cancellation updated.",
        )


class PaymentWebhookView(APIView):
    """Idempotent provider webhook receiver strictly verifying HMAC signature."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def post(self, request: Request):
        provider = get_payment_provider()
        sig = (
            request.META.get("HTTP_X_WEBHOOK_SIGNATURE")
            or request.META.get("HTTP_STRIPE_SIGNATURE")
            or ""
        )
        ok, msg, ev = process_verified_billing_webhook(
            provider=provider,
            raw_body=request.body or b"",
            signature=sig,
            payload=request.data if isinstance(request.data, dict) else {},
        )
        if not ok:
            return error_response(
                message=msg,
                errors={"webhook": [msg]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=BillingEventSerializer(ev).data if ev else {},
            message=msg,
        )


class CandidateAnalyticsView(APIView):
    """Candidate analytics summarizing interviews, compatible rubric trends, and placements."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        data = get_candidate_analytics(request.user)
        return success_response(data=data, message="Candidate analytics retrieved.")


class CandidateNotificationsView(APIView):
    """List in-app notifications or mark notifications as read."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        qs = Notification.objects.filter(
            user=request.user, channel=Notification.Channel.IN_APP
        ).order_by("-created_at")
        unread_count = qs.filter(is_read=False).count()
        items = list(qs[:40])
        return success_response(
            data={
                "notifications": NotificationSerializer(items, many=True).data,
                "unread_count": unread_count,
            },
            message="Notifications retrieved.",
        )

    def post(self, request: Request):
        notif_id = request.data.get("notification_id")
        now = timezone.now()
        qs = Notification.objects.filter(user=request.user, is_read=False)
        if notif_id:
            qs = qs.filter(id=notif_id)
        updated = qs.update(is_read=True, read_at=now)
        return success_response(
            data={"marked_read": updated},
            message="Notifications marked as read.",
        )


# ---------------------------------------------------------------------------
# Admin & Super Admin Views
# ---------------------------------------------------------------------------


class AdminOverviewView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        try:
            days = int(request.query_params.get("days", 30))
        except (TypeError, ValueError):
            days = 30
        overview = get_admin_dashboard_overview(days=days)
        overview["system_health"] = get_system_health_report()
        return success_response(data=overview, message="Admin overview retrieved.")


class AdminAnalyticsView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        try:
            days = int(request.query_params.get("days", 30))
        except (TypeError, ValueError):
            days = 30
        data = get_admin_analytics(days=days)
        return success_response(data=data, message="Platform analytics retrieved.")


class AdminSystemHealthView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        data = get_system_health_report()
        return success_response(data=data, message="System health report retrieved.")


class AdminUsersListView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        qs = User.objects.select_related("subscription__plan").order_by("-date_joined")
        search = (request.query_params.get("search") or "").strip()
        role = (request.query_params.get("role") or "").strip()
        status_param = (request.query_params.get("status") or "").strip()

        if search:
            qs = qs.filter(Q(email__icontains=search) | Q(full_name__icontains=search))
        if role:
            qs = qs.filter(role=role)
        if status_param == "active":
            qs = qs.filter(is_active=True)
        elif status_param == "suspended":
            qs = qs.filter(is_active=False)

        page_obj, meta = _paginate_qs(qs, request, default_size=20)
        return success_response(
            data={
                "users": AdminUserListSerializer(page_obj.object_list, many=True).data,
                "pagination": meta,
            },
            message="Users retrieved.",
        )


class AdminUserDetailView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request, user_id):
        target = get_object_or_404(
            User.objects.select_related("profile", "subscription__plan"), id=user_id
        )
        entitlement = get_user_entitlement_summary(target)
        activity = {
            "interviews_count": InterviewSession.objects.filter(user=target).count(),
            "resumes_count": Resume.objects.filter(user=target).count(),
            "evaluations_count": InterviewEvaluation.objects.filter(user=target).count(),
            "placements_count": PlacementDrive.objects.filter(user=target).count(),
            "ai_requests_count": AIUsageLog.objects.filter(user=target).count(),
        }
        return success_response(
            data={
                "user": AdminUserListSerializer(target).data,
                "profile": {
                    "phone_number": target.profile.phone_number if hasattr(target, "profile") else "",
                    "education": target.profile.education if hasattr(target, "profile") else "",
                    "current_role": target.profile.current_role if hasattr(target, "profile") else "",
                },
                "entitlement": entitlement,
                "activity": activity,
            },
            message="User detail retrieved.",
        )


class AdminUserStatusActionView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def post(self, request: Request, user_id):
        target = get_object_or_404(User, id=user_id)
        action = str(request.data.get("action") or "").strip().lower()
        reason = str(request.data.get("reason") or "").strip()[:500]

        if target.id == request.user.id:
            return error_response(
                message="You cannot suspend or deactivate your own active session.",
                errors={"user": ["Self-suspension is prohibited."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if target.is_super_admin_role and not request.user.is_super_admin_role:
            return error_response(
                message="Only a Super Admin can modify another Super Admin account.",
                errors={"role": ["Insufficient privilege."]},
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if action == "suspend":
            target.is_active = False
            target.suspended_at = timezone.now()
            target.suspended_reason = reason or "Suspended by platform administrator."
            target.suspended_by = request.user
            target.save(
                update_fields=[
                    "is_active",
                    "suspended_at",
                    "suspended_reason",
                    "suspended_by",
                    "updated_at",
                ]
            )
            revoked = blacklist_user_refresh_tokens(target)
            record_platform_audit(
                actor=request.user,
                action="user.suspended",
                target_type="User",
                target_id=str(target.id),
                correlation_id=getattr(request, "correlation_id", ""),
                details={"reason": target.suspended_reason, "revoked_tokens": revoked},
            )
            return success_response(
                data={"user": AdminUserListSerializer(target).data, "revoked_tokens": revoked},
                message="User account suspended and active sessions revoked.",
            )

        if action == "reactivate":
            target.is_active = True
            target.suspended_at = None
            target.suspended_reason = ""
            target.suspended_by = None
            target.save(
                update_fields=[
                    "is_active",
                    "suspended_at",
                    "suspended_reason",
                    "suspended_by",
                    "updated_at",
                ]
            )
            record_platform_audit(
                actor=request.user,
                action="user.reactivated",
                target_type="User",
                target_id=str(target.id),
                correlation_id=getattr(request, "correlation_id", ""),
            )
            create_user_notification(
                user=target,
                category="security",
                title="Account reactivated",
                message="Your InterviewX AI account has been reactivated by an administrator.",
                action_url="/dashboard",
            )
            return success_response(
                data={"user": AdminUserListSerializer(target).data},
                message="User account reactivated.",
            )

        return error_response(
            message="Provide action='suspend' or action='reactivate'.",
            errors={"action": ["Invalid action."]},
            status_code=status.HTTP_400_BAD_REQUEST,
        )


class AdminUserRoleUpdateView(APIView):
    """Assign RBAC roles with strict anti-escalation and self-modification prevention."""

    permission_classes = (IsAuthenticated, IsSuperAdmin)

    def post(self, request: Request, user_id):
        target = get_object_or_404(User, id=user_id)
        new_role = str(request.data.get("role") or "").strip()
        if new_role not in {
            User.Role.CANDIDATE,
            User.Role.MODERATOR,
            User.Role.ADMIN,
            User.Role.SUPER_ADMIN,
            User.Role.INSTITUTION_ADMIN,
        }:
            return error_response(
                message="Invalid role specified.",
                errors={"role": ["Unsupported role choice."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if target.id == request.user.id:
            return error_response(
                message="Administrators cannot modify their own role.",
                errors={"role": ["Self-role modification is blocked for safety."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        old_role = target.role
        target.role = new_role
        target.is_superuser = new_role == User.Role.SUPER_ADMIN
        target.is_staff = new_role in {
            User.Role.MODERATOR,
            User.Role.ADMIN,
            User.Role.SUPER_ADMIN,
        }
        target.save()
        record_platform_audit(
            actor=request.user,
            action="rbac.role_updated",
            target_type="User",
            target_id=str(target.id),
            correlation_id=getattr(request, "correlation_id", ""),
            details={"from": old_role, "to": new_role},
        )
        return success_response(
            data={"user": AdminUserListSerializer(target).data},
            message=f"User role updated to {new_role}.",
        )


class AdminDeletionRequestListResolveView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        reqs = AccountDeletionRequest.objects.select_related("user").order_by("-created_at")[:100]
        return success_response(
            data={"requests": AdminDeletionRequestSerializer(reqs, many=True).data},
            message="Deletion requests retrieved.",
        )

    def post(self, request: Request, req_id=None):
        req_obj = get_object_or_404(AccountDeletionRequest.objects.select_related("user"), id=req_id)
        decision = str(request.data.get("status") or "").strip()
        if decision not in {
            AccountDeletionRequest.Status.APPROVED,
            AccountDeletionRequest.Status.REJECTED,
            AccountDeletionRequest.Status.COMPLETED,
        }:
            return error_response(
                message="Invalid resolution status.",
                errors={"status": ["Use approved, rejected, or completed."]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        req_obj.status = decision
        req_obj.notes = str(request.data.get("notes") or "")[:1000]
        req_obj.reviewed_by = request.user
        req_obj.reviewed_at = timezone.now()
        req_obj.save()
        record_platform_audit(
            actor=request.user,
            action="user.deletion_request_resolved",
            target_type="AccountDeletionRequest",
            target_id=str(req_obj.id),
            correlation_id=getattr(request, "correlation_id", ""),
            details={"status": decision},
        )
        return success_response(
            data=AdminDeletionRequestSerializer(req_obj).data,
            message="Account deletion request updated.",
        )


class AdminPlansListCreateView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        ensure_default_plans_seeded()
        plans = SubscriptionPlan.objects.all().order_by("sort_order", "monthly_price_cents")
        return success_response(
            data={"plans": SubscriptionPlanSerializer(plans, many=True).data},
            message="All subscription plans retrieved.",
        )

    def post(self, request: Request):
        if not request.user.is_super_admin_role:
            return error_response(
                message="Only Super Admin accounts can create new billing plans.",
                errors={"role": ["Super Admin required."]},
                status_code=status.HTTP_403_FORBIDDEN,
            )
        serializer = SubscriptionPlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        plan = serializer.save()
        record_platform_audit(
            actor=request.user,
            action="billing.plan_created",
            target_type="SubscriptionPlan",
            target_id=str(plan.id),
            details={"code": plan.code},
        )
        return success_response(
            data=SubscriptionPlanSerializer(plan).data,
            message="Subscription plan created.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminPlanUpdateView(APIView):
    permission_classes = (IsAuthenticated, IsSuperAdmin)

    def patch(self, request: Request, plan_id):
        plan = get_object_or_404(SubscriptionPlan, id=plan_id)
        serializer = SubscriptionPlanSerializer(plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        record_platform_audit(
            actor=request.user,
            action="billing.plan_updated",
            target_type="SubscriptionPlan",
            target_id=str(updated.id),
            details={"code": updated.code},
        )
        return success_response(
            data=SubscriptionPlanSerializer(updated).data,
            message="Subscription plan updated.",
        )


class AdminSubscriptionsAndAssignView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        subs = Subscription.objects.select_related("user", "plan").order_by("-updated_at")
        page_obj, meta = _paginate_qs(subs, request, default_size=25)
        txs = PaymentTransaction.objects.select_related("user", "plan").order_by("-created_at")[:30]
        events = BillingEvent.objects.order_by("-created_at")[:30]
        return success_response(
            data={
                "subscriptions": SubscriptionSerializer(page_obj.object_list, many=True).data,
                "pagination": meta,
                "transactions": PaymentTransactionSerializer(txs, many=True).data,
                "billing_events": BillingEventSerializer(events, many=True).data,
            },
            message="Admin subscription records retrieved.",
        )

    def post(self, request: Request):
        if not request.user.is_super_admin_role:
            return error_response(
                message="Only Super Admin can manually assign user subscription tiers.",
                errors={"role": ["Super Admin required."]},
                status_code=status.HTTP_403_FORBIDDEN,
            )
        user_id = request.data.get("user_id")
        plan_code = str(request.data.get("plan_code") or "").strip().lower()
        target_user = get_object_or_404(User, id=user_id)
        plan = get_object_or_404(SubscriptionPlan, code=plan_code, is_active=True)
        sub = change_user_subscription_plan(
            user=target_user,
            target_plan=plan,
            billing_interval=str(request.data.get("billing_interval") or "monthly"),
            actor=request.user,
            provider_name="admin_override",
        )
        return success_response(
            data=SubscriptionSerializer(sub).data,
            message=f"Assigned {plan.name} to {target_user.email}.",
        )


class AdminAIUsageListView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        qs = AIUsageLog.objects.select_related("user").order_by("-created_at")
        req_type = (request.query_params.get("request_type") or "").strip()
        status_filter = (request.query_params.get("status") or "").strip()
        if req_type:
            qs = qs.filter(request_type=req_type)
        if status_filter:
            qs = qs.filter(status=status_filter)

        page_obj, meta = _paginate_qs(qs, request, default_size=25)
        analytics = get_admin_analytics(days=30)
        return success_response(
            data={
                "logs": AIUsageLogSerializer(page_obj.object_list, many=True).data,
                "pagination": meta,
                "summary": {
                    "ai_period_windows": analytics["ai_period_windows"],
                    "ai_by_model": analytics["ai_by_model"],
                    "ai_by_user": analytics["ai_by_user"],
                },
            },
            message="AI usage telemetry retrieved.",
        )


class AdminAuditLogsListView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        qs = PlatformAuditLog.objects.order_by("-created_at")
        action = (request.query_params.get("action") or "").strip()
        search = (request.query_params.get("search") or "").strip()
        if action:
            qs = qs.filter(action__icontains=action)
        if search:
            qs = qs.filter(
                Q(actor_email__icontains=search)
                | Q(action__icontains=search)
                | Q(target_type__icontains=search)
            )
        page_obj, meta = _paginate_qs(qs, request, default_size=30)
        return success_response(
            data={
                "logs": PlatformAuditLogSerializer(page_obj.object_list, many=True).data,
                "pagination": meta,
            },
            message="Audit logs retrieved.",
        )


class AdminPlatformSettingsView(APIView):
    permission_classes = (IsAuthenticated, IsAdminOrSuperAdmin)

    def get(self, request: Request):
        cfg = get_platform_settings()
        return success_response(
            data=PlatformSettingSerializer(cfg).data,
            message="Platform settings retrieved.",
        )

    def patch(self, request: Request):
        if not request.user.is_super_admin_role:
            return error_response(
                message="Sensitive platform configuration changes require Super Admin privileges.",
                errors={"role": ["Super Admin privilege required."]},
                status_code=status.HTTP_403_FORBIDDEN,
            )
        cfg = update_platform_settings(
            request.user,
            request.data if isinstance(request.data, dict) else {},
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return success_response(
            data=PlatformSettingSerializer(cfg).data,
            message="Platform settings updated and audited.",
        )


class AdminDatabaseBackupListCreateView(APIView):
    permission_classes = (IsAuthenticated, IsSuperAdmin)

    def get(self, request: Request):
        backups = DatabaseBackupRecord.objects.select_related("created_by").order_by("-created_at")[:30]
        orphan_scan = scan_orphan_uploaded_files(delete_orphans=False)
        return success_response(
            data={
                "backups": DatabaseBackupRecordSerializer(backups, many=True).data,
                "orphan_files": orphan_scan,
            },
            message="Backup history retrieved.",
        )

    def post(self, request: Request):
        try:
            rec = create_database_backup(
                actor=request.user,
                notes=str(request.data.get("notes") or "")[:500],
            )
        except Exception as exc:
            return error_response(
                message=str(exc),
                errors={"backup": [str(exc)]},
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return success_response(
            data=DatabaseBackupRecordSerializer(rec).data,
            message="Database backup created successfully.",
            status_code=status.HTTP_201_CREATED,
        )


class AdminDatabaseBackupVerifyView(APIView):
    permission_classes = (IsAuthenticated, IsSuperAdmin)

    def post(self, request: Request, backup_id):
        rec = get_object_or_404(DatabaseBackupRecord, id=backup_id)
        test_isolated = bool(request.data.get("test_isolated_restore", False))
        try:
            verified = verify_database_backup(
                backup=rec,
                actor=request.user,
                test_isolated_restore=test_isolated,
            )
        except Exception as exc:
            return error_response(
                message=str(exc),
                errors={"backup": [str(exc)]},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return success_response(
            data=DatabaseBackupRecordSerializer(verified).data,
            message="Backup verification succeeded.",
        )


class AdminOperationsResourceView(APIView):
    """Paginated read-only platform overview across interviews, resumes, evaluations, and placements."""

    permission_classes = (IsAuthenticated, IsReviewerOrAbove)

    def get(self, request: Request, resource: str):
        search = (request.query_params.get("search") or "").strip()

        if resource == "interviews":
            qs = InterviewSession.objects.select_related("user").order_by("-created_at")
            if search:
                qs = qs.filter(Q(user__email__icontains=search) | Q(target_role__icontains=search))
            page_obj, meta = _paginate_qs(qs, request)
            items = [
                {
                    "id": str(s.id),
                    "user_email": s.user.email,
                    "target_role": s.target_role,
                    "interview_type": s.interview_type,
                    "status": s.status,
                    "question_count": s.question_count,
                    "duration_minutes": s.duration_minutes,
                    "created_at": s.created_at.isoformat(),
                }
                for s in page_obj.object_list
            ]
        elif resource == "resumes":
            qs = Resume.objects.select_related("user", "analysis").order_by("-created_at")
            if search:
                qs = qs.filter(
                    Q(user__email__icontains=search) | Q(original_filename__icontains=search)
                )
            page_obj, meta = _paginate_qs(qs, request)
            items = [
                {
                    "id": str(r.id),
                    "user_email": r.user.email,
                    "original_filename": r.original_filename,
                    "file_type": r.file_type,
                    "processing_status": r.processing_status,
                    "analysis_status": r.analysis.status if hasattr(r, "analysis") else "pending",
                    "created_at": r.created_at.isoformat(),
                }
                for r in page_obj.object_list
            ]
        elif resource == "evaluations":
            qs = InterviewEvaluation.objects.select_related("user", "interview_session").order_by(
                "-created_at"
            )
            if search:
                qs = qs.filter(
                    Q(user__email__icontains=search)
                    | Q(interview_session__target_role__icontains=search)
                )
            page_obj, meta = _paginate_qs(qs, request)
            items = [
                {
                    "id": str(e.id),
                    "user_email": e.user.email,
                    "target_role": e.interview_session.target_role,
                    "rubric_version": e.rubric_version,
                    "status": e.status,
                    "overall_score": e.overall_score,
                    "evaluator_model": e.evaluator_model,
                    "created_at": e.created_at.isoformat(),
                }
                for e in page_obj.object_list
            ]
        elif resource == "placements":
            qs = PlacementDrive.objects.select_related("user", "company", "role").order_by(
                "-created_at"
            )
            if search:
                qs = qs.filter(
                    Q(user__email__icontains=search) | Q(company__name__icontains=search)
                )
            page_obj, meta = _paginate_qs(qs, request)
            items = [
                {
                    "id": str(d.id),
                    "user_email": d.user.email,
                    "company_name": d.company.name,
                    "role_title": d.role.title,
                    "status": d.status,
                    "eligibility_status": d.eligibility_status,
                    "final_outcome": d.final_outcome,
                    "created_at": d.created_at.isoformat(),
                }
                for d in page_obj.object_list
            ]
        else:
            return error_response(
                message="Unknown operational resource.",
                errors={"resource": ["Supported: interviews, resumes, evaluations, placements."]},
                status_code=status.HTTP_404_NOT_FOUND,
            )

        return success_response(
            data={"items": items, "pagination": meta},
            message=f"{resource.capitalize()} records retrieved.",
        )
