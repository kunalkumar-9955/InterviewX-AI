from django.contrib import admin

from apps.proctoring.models import (
    ProctoringAppeal,
    ProctoringAuditLog,
    ProctoringConsent,
    ProctoringEvent,
    ProctoringPolicy,
    ProctoringReview,
    ProctoringRiskSnapshot,
    ProctoringSession,
)

admin.site.register(ProctoringPolicy)
admin.site.register(ProctoringSession)
admin.site.register(ProctoringConsent)
admin.site.register(ProctoringEvent)
admin.site.register(ProctoringRiskSnapshot)
admin.site.register(ProctoringReview)
admin.site.register(ProctoringAppeal)
admin.site.register(ProctoringAuditLog)
