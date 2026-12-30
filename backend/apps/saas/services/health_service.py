from datetime import timedelta
import os
from pathlib import Path
import shutil
import time
from typing import Any

from django.conf import settings
from django.db import DatabaseError, connections
from django.utils import timezone

from apps.resumes.services.ai_provider import get_ai_provider
from apps.saas.models import DatabaseBackupRecord, PlatformErrorLog
from apps.saas.services.ai_usage_tracker import get_process_memory_mb
from apps.saas.services.error_monitor import get_error_monitor_adapter
from apps.saas.services.notification_service import get_email_provider
from apps.saas.services.payment_provider import get_payment_provider


def check_database_health() -> dict[str, Any]:
    start = time.perf_counter()
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1;")
            cursor.fetchone()
        ms = round((time.perf_counter() - start) * 1000.0, 2)
        return {"status": "connected", "response_time_ms": ms}
    except DatabaseError:
        return {"status": "unreachable", "response_time_ms": None}


def check_storage_health() -> dict[str, Any]:
    root = Path(getattr(settings, "PRIVATE_STORAGE_ROOT", Path(settings.BASE_DIR) / "private_storage"))
    try:
        root.mkdir(parents=True, exist_ok=True)
        probe = root / ".healthcheck_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        usage = shutil.disk_usage(root)
        return {
            "status": "writable",
            "free_gb": round(usage.free / (1024**3), 2),
            "total_gb": round(usage.total / (1024**3), 2),
        }
    except Exception:
        return {"status": "unavailable", "free_gb": None, "total_gb": None}


def get_system_health_report() -> dict[str, Any]:
    """Comprehensive admin-only system & dependency health report (zero secrets exposed)."""
    db = check_database_health()
    storage = check_storage_health()
    ai_provider = get_ai_provider()
    ai_available, ai_reason = ai_provider.is_available()

    since_24h = timezone.now() - timedelta(hours=24)
    recent_errors = list(
        PlatformErrorLog.objects.filter(created_at__gte=since_24h)
        .values("id", "correlation_id", "method", "path", "status_code", "error_type", "sanitized_message", "created_at")
        .order_by("-created_at")[:15]
    )

    latest_backup = DatabaseBackupRecord.objects.order_by("-created_at").first()
    email_provider = get_email_provider()
    payment_provider = get_payment_provider()
    error_monitor = get_error_monitor_adapter()

    return {
        "overall_status": (
            "healthy"
            if db["status"] == "connected" and storage["status"] == "writable"
            else "degraded"
        ),
        "environment": getattr(settings, "ENVIRONMENT", "development"),
        "debug": bool(settings.DEBUG),
        "database": db,
        "storage": storage,
        "ai_provider": {
            "provider_name": ai_provider.provider_name,
            "model_name": ai_provider.model_name,
            "available": ai_available,
            "detail": ai_reason,
        },
        "websocket": {
            "asgi_configured": True,
            "channel_backend": (
                settings.CHANNEL_LAYERS.get("default", {}).get("BACKEND", "").rsplit(".", 1)[-1]
            ),
        },
        "resources": {
            "process_memory_mb": get_process_memory_mb(),
            "cpu_count": os.cpu_count(),
        },
        "integrations": {
            "email_provider": email_provider.provider_name,
            "email_configured": email_provider.is_configured(),
            "payment_provider": payment_provider.provider_name,
            "payment_configured": payment_provider.is_configured(),
            "error_monitor": error_monitor.name,
            "error_monitor_enabled": error_monitor.is_enabled(),
        },
        "api_errors_24h": PlatformErrorLog.objects.filter(created_at__gte=since_24h).count(),
        "recent_errors": recent_errors,
        "latest_backup": (
            {
                "id": str(latest_backup.id),
                "file_name": latest_backup.file_name,
                "status": latest_backup.status,
                "file_size_bytes": latest_backup.file_size_bytes,
                "created_at": latest_backup.created_at.isoformat(),
                "verified_at": latest_backup.verified_at.isoformat()
                if latest_backup.verified_at
                else None,
            }
            if latest_backup
            else None
        ),
    }
