from django.contrib import admin

from apps.placements.models import (
    AssessmentAnswer,
    AssessmentAttempt,
    AssessmentQuestion,
    CodingSubmission,
    Company,
    CompanyRecruitmentTemplate,
    CompanyRole,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementFinalReport,
    PlacementRegistration,
    PlacementRound,
    PlacementRoundResult,
    RecruitmentRoundTemplate,
)

admin.site.register(Company)
admin.site.register(CompanyRole)
admin.site.register(CompanyRecruitmentTemplate)
admin.site.register(RecruitmentRoundTemplate)
admin.site.register(PlacementDrive)
admin.site.register(PlacementRegistration)
admin.site.register(PlacementRound)
admin.site.register(AssessmentQuestion)
admin.site.register(AssessmentAttempt)
admin.site.register(AssessmentAnswer)
admin.site.register(CodingSubmission)
admin.site.register(PlacementRoundResult)
admin.site.register(PlacementFinalReport)
admin.site.register(PlacementAuditEvent)
