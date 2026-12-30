from django.contrib import admin

from apps.saas.models import (
    AIUsageLog,
    BillingEvent,
    DatabaseBackupRecord,
    Notification,
    PaymentTransaction,
    PlatformAuditLog,
    PlatformErrorLog,
    PlatformSetting,
    Subscription,
    SubscriptionPlan,
    SubscriptionUsage,
    UsageTransaction,
)

for model_cls in (
    SubscriptionPlan,
    Subscription,
    SubscriptionUsage,
    UsageTransaction,
    PaymentTransaction,
    BillingEvent,
    AIUsageLog,
    PlatformSetting,
    Notification,
    PlatformAuditLog,
    DatabaseBackupRecord,
    PlatformErrorLog,
):
    admin.site.register(model_cls)
