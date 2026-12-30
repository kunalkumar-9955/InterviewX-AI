from apps.saas.models import PlatformSetting
from apps.saas.services.audit_service import record_platform_audit


def get_platform_settings() -> PlatformSetting:
    """Retrieve or lazily create the singleton platform configuration row."""
    obj, _ = PlatformSetting.objects.get_or_create(
        key="default",
        defaults={
            "registration_enabled": True,
            "maintenance_mode": False,
            "ai_enabled": True,
            "usage_enforcement_enabled": True,
            "max_resume_file_mb": 5,
            "default_proctoring_policy": "standard-integrity",
            "email_notifications_enabled": False,
            "feature_flags": {
                "voice_interviews": True,
                "placement_simulator": True,
                "proctoring": True,
                "sandbox_coding_execution": False,
            },
            "notification_settings": {
                "notify_interview_complete": True,
                "notify_placement_result": True,
                "notify_usage_warnings": True,
                "notify_security_events": True,
            },
        },
    )
    return obj


def update_platform_settings(actor, payload: dict, correlation_id: str = "") -> PlatformSetting:
    """Update platform runtime settings (Super Admin gated in views) and record audit trail."""
    cfg = get_platform_settings()
    allowed_fields = (
        "registration_enabled",
        "maintenance_mode",
        "ai_enabled",
        "usage_enforcement_enabled",
        "max_resume_file_mb",
        "default_proctoring_policy",
        "email_notifications_enabled",
        "feature_flags",
        "notification_settings",
    )
    changed: dict = {}
    for field in allowed_fields:
        if field in payload:
            old_val = getattr(cfg, field)
            new_val = payload[field]
            if old_val != new_val:
                setattr(cfg, field, new_val)
                changed[field] = {"from": old_val, "to": new_val}

    cfg.updated_by = actor
    cfg.save()
    record_platform_audit(
        actor=actor,
        action="platform.settings_updated",
        target_type="PlatformSetting",
        target_id=str(cfg.id),
        correlation_id=correlation_id,
        details={"changed_fields": changed},
    )
    return cfg
