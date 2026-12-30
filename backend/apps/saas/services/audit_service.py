from typing import Any

from apps.saas.models import PlatformAuditLog


def record_platform_audit(
    *,
    actor=None,
    action: str,
    target_type: str,
    target_id: str = "",
    correlation_id: str = "",
    details: dict[str, Any] | None = None,
) -> PlatformAuditLog:
    """Append an immutable administrative/security audit record without leaking secrets."""
    actor_email = getattr(actor, "email", "") if actor else ""
    return PlatformAuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        actor_email=actor_email,
        action=action[:80],
        target_type=target_type[:64],
        target_id=str(target_id)[:128],
        correlation_id=correlation_id[:64],
        details=details or {},
    )
