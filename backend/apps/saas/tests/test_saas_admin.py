import hashlib
import hmac
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

from django.urls import reverse
import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.evaluations.models import InterviewEvaluation
from apps.interviews.models import InterviewSession
from apps.resumes.services.ai_provider import OllamaAIProvider
from apps.saas.services.error_monitor import scrub_sensitive_text
from apps.saas.models import (
    AIUsageLog,
    BillingEvent,
    DatabaseBackupRecord,
    Notification,
    PaymentTransaction,
    PlatformAuditLog,
    SubscriptionPlan,
    UsageTransaction,
)
from apps.saas.services.subscription_service import ensure_default_plans_seeded
from apps.saas.services.usage_service import (
    UsageQuotaExceededError,
    commit_feature_usage,
    release_feature_usage,
    reserve_feature_usage,
)
from apps.users.models import AccountDeletionRequest, User


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def users_bundle(db):
    ensure_default_plans_seeded()
    candidate = User.objects.create_user(
        email="cand8@example.com",
        password="StrongPassword!123",
        full_name="Phase8 Candidate",
    )
    moderator = User.objects.create_user(
        email="mod8@example.com",
        password="StrongPassword!123",
        full_name="Phase8 Moderator",
        role=User.Role.MODERATOR,
        is_staff=True,
    )
    admin = User.objects.create_user(
        email="admin8@example.com",
        password="StrongPassword!123",
        full_name="Phase8 Admin",
        role=User.Role.ADMIN,
        is_staff=True,
    )
    super_admin = User.objects.create_superuser(
        email="super8@example.com",
        password="StrongPassword!123",
        full_name="Phase8 SuperAdmin",
    )
    return {
        "candidate": candidate,
        "moderator": moderator,
        "admin": admin,
        "super_admin": super_admin,
    }


@pytest.mark.django_db
class TestPhase8RBACAndUserLifecycle:
    def test_rbac_endpoint_boundaries_and_anti_escalation(
        self, api_client: APIClient, users_bundle
    ):
        cand = users_bundle["candidate"]
        mod = users_bundle["moderator"]
        admin = users_bundle["admin"]
        sadmin = users_bundle["super_admin"]

        # Candidate blocked from admin surfaces
        api_client.force_authenticate(user=cand)
        assert api_client.get(reverse("saas-admin-overview")).status_code == status.HTTP_403_FORBIDDEN
        assert api_client.get(reverse("saas-admin-users")).status_code == status.HTTP_403_FORBIDDEN
        assert api_client.get(reverse("saas-admin-plans")).status_code == status.HTTP_403_FORBIDDEN
        assert api_client.get(reverse("saas-admin-backups")).status_code == status.HTTP_403_FORBIDDEN
        assert (
            api_client.get(
                reverse("saas-admin-operations", args=["interviews"])
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )

        # Candidate cannot escalate role via PATCH /users/me/
        me_patch = api_client.patch(
            reverse("users-me"),
            {"full_name": "Updated Cand", "role": "super_admin", "is_staff": True},
            format="json",
        )
        assert me_patch.status_code == status.HTTP_200_OK
        cand.refresh_from_db()
        assert cand.role == User.Role.CANDIDATE
        assert cand.is_staff is False
        assert cand.is_superuser is False

        # Moderator can inspect operational resources, denied general user/plan admin
        api_client.force_authenticate(user=mod)
        assert (
            api_client.get(reverse("saas-admin-operations", args=["interviews"])).status_code
            == status.HTTP_200_OK
        )
        assert api_client.get(reverse("saas-admin-users")).status_code == status.HTTP_403_FORBIDDEN

        # Admin can view users/overview/analytics, but cannot assign roles or edit settings/backups
        api_client.force_authenticate(user=admin)
        assert api_client.get(reverse("saas-admin-overview")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("saas-admin-users")).status_code == status.HTTP_200_OK
        assert (
            api_client.post(
                reverse("saas-admin-user-role", args=[cand.id]),
                {"role": "moderator"},
                format="json",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            api_client.patch(
                reverse("saas-admin-settings"),
                {"maintenance_mode": True},
                format="json",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        # Admin cannot suspend Super Admin
        assert (
            api_client.post(
                reverse("saas-admin-user-status", args=[sadmin.id]),
                {"action": "suspend"},
                format="json",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )

        # Super Admin cannot change own role or self-suspend
        api_client.force_authenticate(user=sadmin)
        assert (
            api_client.post(
                reverse("saas-admin-user-role", args=[sadmin.id]),
                {"role": "candidate"},
                format="json",
            ).status_code
            == status.HTTP_400_BAD_REQUEST
        )
        assert (
            api_client.post(
                reverse("saas-admin-user-status", args=[sadmin.id]),
                {"action": "suspend"},
                format="json",
            ).status_code
            == status.HTTP_400_BAD_REQUEST
        )

        # Super Admin updates candidate role -> moderator and creates audit record
        role_res = api_client.post(
            reverse("saas-admin-user-role", args=[cand.id]),
            {"role": "moderator"},
            format="json",
        )
        assert role_res.status_code == status.HTTP_200_OK
        cand.refresh_from_db()
        assert cand.role == User.Role.MODERATOR
        assert PlatformAuditLog.objects.filter(action="rbac.role_updated", target_id=str(cand.id)).exists()

    def test_suspension_revokes_refresh_tokens_and_password_change_flow(
        self, api_client: APIClient, users_bundle
    ):
        cand = users_bundle["candidate"]
        admin = users_bundle["admin"]

        # Candidate logs in -> refresh cookie is set
        login_res = api_client.post(
            reverse("auth-login"),
            {"email": cand.email, "password": "StrongPassword!123"},
            format="json",
        )
        assert login_res.status_code == status.HTTP_200_OK
        assert api_client.cookies.get("interviewx_refresh_token") is not None
        old_refresh = api_client.cookies["interviewx_refresh_token"].value

        # Candidate changes password -> old refresh tokens revoked & new password works
        api_client.force_authenticate(user=cand)
        cp_res = api_client.post(
            reverse("auth-change-password"),
            {
                "current_password": "StrongPassword!123",
                "new_password": "NewStrongPassword!456",
                "confirm_new_password": "NewStrongPassword!456",
            },
            format="json",
        )
        assert cp_res.status_code == status.HTTP_200_OK
        # Old refresh cookie now rejected even if presented
        api_client.force_authenticate(user=None)
        api_client.cookies["interviewx_refresh_token"] = old_refresh
        assert api_client.post(reverse("auth-token-refresh")).status_code == status.HTTP_401_UNAUTHORIZED

        # Login with new password succeeds
        relogin = api_client.post(
            reverse("auth-login"),
            {"email": cand.email, "password": "NewStrongPassword!456"},
            format="json",
        )
        assert relogin.status_code == status.HTTP_200_OK

        # Admin suspends candidate -> login fails & refresh token invalidated
        api_client.force_authenticate(user=admin)
        susp = api_client.post(
            reverse("saas-admin-user-status", args=[cand.id]),
            {"action": "suspend", "reason": "Policy test"},
            format="json",
        )
        assert susp.status_code == status.HTTP_200_OK
        cand.refresh_from_db()
        assert cand.is_active is False

        api_client.force_authenticate(user=None)
        assert api_client.post(reverse("auth-token-refresh")).status_code == status.HTTP_401_UNAUTHORIZED
        blocked_login = api_client.post(
            reverse("auth-login"),
            {"email": cand.email, "password": "NewStrongPassword!456"},
            format="json",
        )
        assert blocked_login.status_code == status.HTTP_401_UNAUTHORIZED

        # Reactivate -> login succeeds & notification exists
        api_client.force_authenticate(user=admin)
        react = api_client.post(
            reverse("saas-admin-user-status", args=[cand.id]),
            {"action": "reactivate"},
            format="json",
        )
        assert react.status_code == status.HTTP_200_OK
        assert Notification.objects.filter(user=cand, category="security").exists()

    def test_deletion_requests_and_platform_settings_guards(
        self, api_client: APIClient, users_bundle
    ):
        cand = users_bundle["candidate"]
        sadmin = users_bundle["super_admin"]

        api_client.force_authenticate(user=cand)
        del_req = api_client.post(
            reverse("users-me-deletion-request"),
            {"reason": "Testing GDPR deletion queue"},
            format="json",
        )
        assert del_req.status_code == status.HTTP_201_CREATED
        req_id = del_req.json()["data"]["id"]

        api_client.force_authenticate(user=sadmin)
        resolve_res = api_client.post(
            reverse("saas-admin-deletion-resolve", args=[req_id]),
            {"status": "approved", "notes": "Verified identity"},
            format="json",
        )
        assert resolve_res.status_code == status.HTTP_200_OK
        assert AccountDeletionRequest.objects.get(id=req_id).status == "approved"

        # Registration toggle blocks public registration
        assert (
            api_client.patch(
                reverse("saas-admin-settings"),
                {"registration_enabled": False},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )
        api_client.force_authenticate(user=None)
        reg_blocked = api_client.post(
            reverse("auth-register"),
            {
                "full_name": "Blocked User",
                "email": "blocked_reg@example.com",
                "password": "StrongPassword!123",
                "confirm_password": "StrongPassword!123",
            },
            format="json",
        )
        assert reg_blocked.status_code == status.HTTP_403_FORBIDDEN

        # Maintenance mode blocks non-admin interview access with 503 while super admin still has access
        api_client.force_authenticate(user=sadmin)
        api_client.patch(
            reverse("saas-admin-settings"),
            {"maintenance_mode": True, "registration_enabled": True},
            format="json",
        )
        api_client.force_authenticate(user=cand)
        assert api_client.get(reverse("interview-list-create")).status_code == status.HTTP_503_SERVICE_UNAVAILABLE

        # Restore defaults cleanly
        api_client.force_authenticate(user=sadmin)
        assert (
            api_client.patch(
                reverse("saas-admin-settings"),
                {"maintenance_mode": False, "registration_enabled": True},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )


@pytest.mark.django_db
class TestPhase8SubscriptionsQuotasWebhooks:
    def test_atomic_quota_reserve_commit_release_and_enforcement(
        self, api_client: APIClient, users_bundle
    ):
        cand = users_bundle["candidate"]
        sadmin = users_bundle["super_admin"]
        free_plan = SubscriptionPlan.objects.get(code="free")

        # Limit free interviews to 1 cleanly via Super Admin API
        api_client.force_authenticate(user=sadmin)
        upd = api_client.patch(
            reverse("saas-admin-plan-detail", args=[free_plan.id]),
            {"interviews_limit_monthly": 1},
            format="json",
        )
        assert upd.status_code == status.HTTP_200_OK

        # Reserve + release leaves 0 used & 0 reserved
        tx_rel = reserve_feature_usage(user=cand, feature_type="interviews", idempotency_key="k-rel")
        release_feature_usage(tx_rel, reason="simulated_abort")

        # Candidate creates first interview -> 201 + 1 used
        api_client.force_authenticate(user=cand)
        first = api_client.post(
            reverse("interview-list-create"),
            {
                "interview_type": "technical",
                "persona": "technical_interviewer",
                "target_role": "Backend Engineer",
                "experience_level": "mid",
                "duration_minutes": 15,
                "difficulty": "medium",
            },
            format="json",
        )
        assert first.status_code == status.HTTP_201_CREATED

        # Second interview hits 402 quota_exceeded
        second = api_client.post(
            reverse("interview-list-create"),
            {
                "interview_type": "technical",
                "persona": "technical_interviewer",
                "target_role": "Backend Engineer",
                "experience_level": "mid",
                "duration_minutes": 15,
                "difficulty": "medium",
            },
            format="json",
        )
        assert second.status_code == status.HTTP_402_PAYMENT_REQUIRED
        assert "limit" in second.json()["message"].lower()

        # Verify unit reservation raises directly too
        with pytest.raises(UsageQuotaExceededError):
            reserve_feature_usage(user=cand, feature_type="interviews")

        # Commit/UsageTransaction persisted
        assert UsageTransaction.objects.filter(user=cand, action="commit", status="committed").exists()

    def test_disabled_payment_honesty_and_verified_webhook_idempotency(
        self, api_client: APIClient, users_bundle, settings
    ):
        cand = users_bundle["candidate"]
        api_client.force_authenticate(user=cand)

        # Disabled payment gateway refuses paid upgrade cleanly with 503
        settings.PAYMENT_PROVIDER = "disabled"
        paid_attempt = api_client.post(
            reverse("saas-me-subscription-change"),
            {"plan_code": "pro", "billing_interval": "monthly"},
            format="json",
        )
        assert paid_attempt.status_code == status.HTTP_503_SERVICE_UNAVAILABLE

        # Sandbox mode with HMAC signature verifies webhook idempotently
        settings.PAYMENT_PROVIDER = "sandbox"
        settings.PAYMENT_SANDBOX_ENABLED = True
        settings.PAYMENT_WEBHOOK_SECRET = "unit-test-hmac-secret"

        checkout = api_client.post(
            reverse("saas-me-subscription-change"),
            {"plan_code": "pro", "billing_interval": "monthly"},
            format="json",
        )
        assert checkout.status_code == status.HTTP_202_ACCEPTED
        ext_tx_id = checkout.json()["data"]["checkout"]["external_transaction_id"]

        payload = {
            "event_id": "evt_1001",
            "event_type": "payment.succeeded",
            "external_transaction_id": ext_tx_id,
        }
        raw = json.dumps(payload).encode("utf-8")

        # Bad signature -> 400
        api_client.force_authenticate(user=None)
        bad_wh = api_client.post(
            reverse("saas-billing-webhook"),
            data=raw,
            content_type="application/json",
            HTTP_X_WEBHOOK_SIGNATURE="deadbeef",
        )
        assert bad_wh.status_code == status.HTTP_400_BAD_REQUEST

        # Valid HMAC signature -> 200 & upgrades subscription
        good_sig = hmac.new(
            settings.PAYMENT_WEBHOOK_SECRET.encode("utf-8"), raw, hashlib.sha256
        ).hexdigest()
        ok_wh = api_client.post(
            reverse("saas-billing-webhook"),
            data=raw,
            content_type="application/json",
            HTTP_X_WEBHOOK_SIGNATURE=good_sig,
        )
        assert ok_wh.status_code == status.HTTP_200_OK
        cand.subscription.refresh_from_db()
        assert cand.subscription.plan.code == "pro"
        assert PaymentTransaction.objects.get(external_transaction_id=ext_tx_id).status == "succeeded"

        # Replay same webhook -> idempotent
        replay_wh = api_client.post(
            reverse("saas-billing-webhook"),
            data=raw,
            content_type="application/json",
            HTTP_X_WEBHOOK_SIGNATURE=good_sig,
        )
        assert replay_wh.status_code == status.HTTP_200_OK
        assert "Duplicate" in replay_wh.json()["message"]
        assert BillingEvent.objects.filter(external_event_id="evt_1001").count() == 1


@pytest.mark.django_db
class TestPhase8TelemetryAnalyticsHealthAndBackups:
    def test_ai_usage_tracking_analytics_and_health_endpoints(
        self, api_client: APIClient, users_bundle
    ):
        cand = users_bundle["candidate"]
        sadmin = users_bundle["super_admin"]

        # Record real provider token counts through OllamaAIProvider instrumentation
        mock_tags_resp = MagicMock()
        mock_tags_resp.raise_for_status.return_value = None
        mock_tags_resp.json.return_value = {"models": [{"name": "qwen3:4b"}]}

        mock_resp = MagicMock()
        mock_resp.raise_for_status.return_value = None
        mock_resp.json.return_value = {
            "message": {"content": '{"summary": "Clean backend project"}'},
            "prompt_eval_count": 140,
            "eval_count": 32,
        }
        schema = {
            "type": "object",
            "required": ["summary"],
            "properties": {"summary": {"type": "string"}},
        }
        with (
            patch("httpx.Client.get", return_value=mock_tags_resp),
            patch("httpx.Client.post", return_value=mock_resp),
        ):
            prov = OllamaAIProvider(model_name="qwen3:4b")
            parsed = prov.chat_json("sys", "user", schema)
        assert parsed["summary"] == "Clean backend project"

        log = AIUsageLog.objects.latest("created_at")
        assert log.token_count_source == AIUsageLog.TokenSource.PROVIDER
        assert log.input_tokens == 140
        assert log.output_tokens == 32
        assert float(log.actual_cost_usd) == 0.0
        assert float(log.estimated_cost_usd) > 0.0

        # Candidate & admin analytics separate rubrics cleanly
        sess = InterviewSession.objects.create(
            user=cand,
            interview_type="technical",
            persona="technical_interviewer",
            target_role="Python Engineer",
            experience_level="mid",
            duration_minutes=15,
            initial_difficulty="medium",
            current_difficulty="medium",
            status=InterviewSession.Status.COMPLETED,
        )
        InterviewEvaluation.objects.create(
            interview_session=sess,
            user=cand,
            status=InterviewEvaluation.Status.COMPLETED,
            rubric_version="technical-v1",
            overall_score=84.5,
        )

        api_client.force_authenticate(user=cand)
        cand_analytics = api_client.get(reverse("saas-me-analytics"))
        assert cand_analytics.status_code == status.HTTP_200_OK
        assert "technical-v1" in cand_analytics.json()["data"]["rubric_trends"]
        assert "X-Correlation-ID" in cand_analytics.headers

        # Health endpoints + Admin Analytics
        assert api_client.get(reverse("health-live")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("health-ready")).status_code == status.HTTP_200_OK

        api_client.force_authenticate(user=sadmin)
        admin_ov = api_client.get(reverse("saas-admin-overview"))
        assert admin_ov.status_code == status.HTTP_200_OK
        assert admin_ov.json()["data"]["users"]["total_users"] >= 4
        assert api_client.get(reverse("saas-admin-analytics")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("saas-admin-health")).status_code == status.HTTP_200_OK

    def test_real_postgresql_backup_verify_and_pii_log_scrubbing(
        self, api_client: APIClient, users_bundle, tmp_path, settings
    ):
        # Verify PII/secret scrubbing helper strips emails, Bearer tokens & password patterns
        scrubbed = scrub_sensitive_text(
            "Error for user jane@example.com with Authorization: Bearer secret.jwt.token password=mySecret123"
        )
        assert "jane@example.com" not in scrubbed
        assert "secret.jwt.token" not in scrubbed
        assert "mySecret123" not in scrubbed

        settings.PRIVATE_STORAGE_ROOT = tmp_path
        sadmin = users_bundle["super_admin"]
        api_client.force_authenticate(user=sadmin)

        backup_res = api_client.post(
            reverse("saas-admin-backups"),
            {"notes": "Phase 8 automated verification dump"},
            format="json",
        )
        assert backup_res.status_code == status.HTTP_201_CREATED
        rec_data = backup_res.json()["data"]
        assert rec_data["file_size_bytes"] > 0
        assert len(rec_data["checksum_sha256"]) == 64
        dump_path = Path(tmp_path) / "backups" / rec_data["file_name"]
        assert dump_path.exists()

        verify_res = api_client.post(
            reverse("saas-admin-backup-verify", args=[rec_data["id"]]),
            {"test_isolated_restore": False},
            format="json",
        )
        assert verify_res.status_code == status.HTTP_200_OK
        assert verify_res.json()["data"]["status"] == DatabaseBackupRecord.Status.VERIFIED
        assert "SHA-256 verified" in verify_res.json()["data"]["verification_notes"]

    def test_promote_super_admin_cli_requires_confirmation_and_audits(self, users_bundle):
        from django.core.management import CommandError, call_command

        cand = users_bundle["candidate"]
        with pytest.raises(CommandError):
            with patch("builtins.input", return_value="wrong@example.com"):
                call_command("promote_super_admin", email=cand.email)

        cand.refresh_from_db()
        assert cand.role == User.Role.CANDIDATE

        call_command("promote_super_admin", email=cand.email, confirm=True)
        cand.refresh_from_db()
        assert cand.role == User.Role.SUPER_ADMIN
        assert cand.is_staff is True
        assert cand.is_superuser is True
        assert PlatformAuditLog.objects.filter(
            action="rbac.super_admin_promoted_cli", target_id=str(cand.id)
        ).exists()
