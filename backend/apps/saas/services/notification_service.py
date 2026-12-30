from abc import ABC, abstractmethod
import logging
from typing import Any

from django.conf import settings
from django.core.mail import send_mail

from apps.saas.models import Notification

logger = logging.getLogger(__name__)


class BaseEmailNotificationProvider(ABC):
    provider_name: str = "base"

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True only when real SMTP/API email sending is configured and enabled."""

    @abstractmethod
    def send(self, *, to_email: str, subject: str, body: str) -> tuple[str, str]:
        """Return (delivery_status, detail_message)."""


class DisabledEmailNotificationProvider(BaseEmailNotificationProvider):
    provider_name = "disabled"

    def is_configured(self) -> bool:
        return False

    def send(self, *, to_email: str, subject: str, body: str) -> tuple[str, str]:
        return (
            Notification.DeliveryStatus.SKIPPED_UNCONFIGURED,
            "Email delivery disabled until SMTP/provider credentials are configured.",
        )


class DjangoSMTPEmailProvider(BaseEmailNotificationProvider):
    provider_name = "django_smtp"

    def is_configured(self) -> bool:
        return bool(
            getattr(settings, "EMAIL_PROVIDER_ENABLED", False)
            and getattr(settings, "EMAIL_HOST", "")
        )

    def send(self, *, to_email: str, subject: str, body: str) -> tuple[str, str]:
        if not self.is_configured():
            return (
                Notification.DeliveryStatus.SKIPPED_UNCONFIGURED,
                "SMTP host not configured.",
            )
        try:
            send_mail(
                subject=subject,
                message=body,
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "no-reply@interviewx.local"),
                recipient_list=[to_email],
                fail_silently=False,
            )
            return Notification.DeliveryStatus.DELIVERED, "Email sent."
        except Exception as exc:
            logger.warning("Email send failed: %s", type(exc).__name__)
            return Notification.DeliveryStatus.FAILED, "Email delivery failed."


def get_email_provider() -> BaseEmailNotificationProvider:
    if getattr(settings, "EMAIL_PROVIDER_ENABLED", False) and getattr(settings, "EMAIL_HOST", ""):
        return DjangoSMTPEmailProvider()
    return DisabledEmailNotificationProvider()


def create_user_notification(
    *,
    user,
    category: str,
    title: str,
    message: str,
    action_url: str = "",
    metadata: dict[str, Any] | None = None,
    send_email_if_configured: bool = False,
) -> Notification:
    """Create an in-app notification and optionally dispatch via configured email adapter."""
    notif = Notification.objects.create(
        user=user,
        category=category,
        title=title[:150],
        message=message,
        channel=Notification.Channel.IN_APP,
        delivery_status=Notification.DeliveryStatus.DELIVERED,
        action_url=action_url[:255],
        metadata=metadata or {},
    )

    if send_email_if_configured:
        provider = get_email_provider()
        delivery_status, _ = provider.send(
            to_email=user.email,
            subject=f"InterviewX AI — {title}",
            body=message,
        )
        Notification.objects.create(
            user=user,
            category=category,
            title=title[:150],
            message=message,
            channel=Notification.Channel.EMAIL,
            delivery_status=delivery_status,
            action_url=action_url[:255],
            metadata={"provider": provider.provider_name},
        )

    return notif
