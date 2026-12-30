from abc import ABC, abstractmethod
import hashlib
import hmac
from typing import Any
import uuid

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.saas.models import BillingEvent, PaymentTransaction, SubscriptionPlan
from apps.saas.services.subscription_service import change_user_subscription_plan


class BasePaymentProvider(ABC):
    provider_name: str = "disabled"

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True only when gateway credentials or explicit sandbox mode are configured."""

    @abstractmethod
    def create_checkout_intent(
        self, *, user, plan: SubscriptionPlan, billing_interval: str
    ) -> dict[str, Any]:
        """Initialize checkout session without fabricating completed payment success."""

    @abstractmethod
    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        """Verify HMAC webhook signature securely."""


class DisabledPaymentProvider(BasePaymentProvider):
    provider_name = "disabled"

    def is_configured(self) -> bool:
        return False

    def create_checkout_intent(
        self, *, user, plan: SubscriptionPlan, billing_interval: str
    ) -> dict[str, Any]:
        return {
            "configured": False,
            "provider_name": self.provider_name,
            "status": PaymentTransaction.Status.DISABLED,
            "message": (
                "Live payment gateway is disabled (no Stripe/Razorpay credentials configured). "
                "Paid checkout is unavailable in this environment."
            ),
        }

    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        return False


class SandboxWebhookPaymentProvider(BasePaymentProvider):
    """Explicitly enabled sandbox adapter using HMAC-SHA256 webhook verification (never live money)."""

    provider_name = "sandbox"

    def is_configured(self) -> bool:
        return bool(getattr(settings, "PAYMENT_WEBHOOK_SECRET", ""))

    def create_checkout_intent(
        self, *, user, plan: SubscriptionPlan, billing_interval: str
    ) -> dict[str, Any]:
        amount_cents = (
            plan.annual_price_cents if billing_interval == "annual" else plan.monthly_price_cents
        )
        tx = PaymentTransaction.objects.create(
            user=user,
            plan=plan,
            provider_name=self.provider_name,
            external_transaction_id=f"sbx_tx_{uuid.uuid4().hex[:16]}",
            amount_cents=amount_cents,
            currency=plan.currency,
            billing_interval=billing_interval,
            status=PaymentTransaction.Status.PENDING,
            metadata={"mode": "sandbox_pending_webhook"},
        )
        return {
            "configured": True,
            "provider_name": self.provider_name,
            "transaction_id": str(tx.id),
            "external_transaction_id": tx.external_transaction_id,
            "status": tx.status,
            "message": "Sandbox checkout created; awaits verified webhook confirmation.",
        }

    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        secret = getattr(settings, "PAYMENT_WEBHOOK_SECRET", "")
        if not secret or not signature:
            return False
        expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature.strip())


class StripeAdapter(SandboxWebhookPaymentProvider):
    provider_name = "stripe"

    def is_configured(self) -> bool:
        return bool(
            getattr(settings, "STRIPE_SECRET_KEY", "")
            and getattr(settings, "PAYMENT_WEBHOOK_SECRET", "")
        )


class RazorpayAdapter(SandboxWebhookPaymentProvider):
    provider_name = "razorpay"

    def is_configured(self) -> bool:
        return bool(
            getattr(settings, "RAZORPAY_KEY_ID", "")
            and getattr(settings, "RAZORPAY_KEY_SECRET", "")
            and getattr(settings, "PAYMENT_WEBHOOK_SECRET", "")
        )


def get_payment_provider() -> BasePaymentProvider:
    key = getattr(settings, "PAYMENT_PROVIDER", "disabled").strip().lower()
    if key == "sandbox" and getattr(settings, "PAYMENT_SANDBOX_ENABLED", False):
        return SandboxWebhookPaymentProvider()
    if key == "stripe" and StripeAdapter().is_configured():
        return StripeAdapter()
    if key == "razorpay" and RazorpayAdapter().is_configured():
        return RazorpayAdapter()
    return DisabledPaymentProvider()


def process_verified_billing_webhook(
    *,
    provider: BasePaymentProvider,
    raw_body: bytes,
    signature: str,
    payload: dict[str, Any],
) -> tuple[bool, str, BillingEvent | None]:
    """Idempotently verify signature and reconcile transaction/subscription status."""
    if not provider.verify_webhook_signature(raw_body=raw_body, signature=signature):
        return False, "Invalid webhook signature.", None

    external_event_id = str(payload.get("event_id") or "").strip()
    event_type = str(payload.get("event_type") or "").strip()
    ext_tx_id = str(payload.get("external_transaction_id") or "").strip()

    if not external_event_id or not event_type:
        return False, "Webhook missing event_id or event_type.", None

    with transaction.atomic():
        event_obj, created = BillingEvent.objects.get_or_create(
            provider_name=provider.provider_name,
            external_event_id=external_event_id,
            defaults={
                "event_type": event_type,
                "status": BillingEvent.Status.RECEIVED,
                "payload": payload,
            },
        )
        if not created and event_obj.status == BillingEvent.Status.PROCESSED:
            return True, "Duplicate webhook event ignored idempotently.", event_obj

        tx = (
            PaymentTransaction.objects.select_for_update()
            .select_related("user", "plan")
            .filter(external_transaction_id=ext_tx_id)
            .first()
        )
        if tx is None:
            event_obj.status = BillingEvent.Status.IGNORED
            event_obj.error_message = "Transaction reference not found."
            event_obj.processed_at = timezone.now()
            event_obj.save()
            return True, "Event ignored: matching transaction not found.", event_obj

        if event_type == "payment.succeeded":
            tx.status = PaymentTransaction.Status.SUCCEEDED
            sub = change_user_subscription_plan(
                user=tx.user,
                target_plan=tx.plan,
                billing_interval=tx.billing_interval,
                provider_name=provider.provider_name,
            )
            tx.subscription = sub
            tx.save(update_fields=["status", "subscription", "updated_at"])
        elif event_type == "payment.failed":
            tx.status = PaymentTransaction.Status.FAILED
            tx.failure_reason = str(payload.get("failure_reason") or "Payment failed")[:500]
            tx.save(update_fields=["status", "failure_reason", "updated_at"])
        elif event_type == "payment.refunded":
            tx.status = PaymentTransaction.Status.REFUNDED
            tx.save(update_fields=["status", "updated_at"])

        event_obj.status = BillingEvent.Status.PROCESSED
        event_obj.processed_at = timezone.now()
        event_obj.save(update_fields=["status", "processed_at", "updated_at"])
        return True, "Webhook reconciled successfully.", event_obj
