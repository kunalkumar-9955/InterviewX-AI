from django.urls import path

from apps.resumes.views import (
    AIProviderStatusView,
    ResumeAnalysisView,
    ResumeDetailView,
    ResumeListCreateView,
    ResumeProfileView,
    ResumeRetryView,
)

urlpatterns = [
    path("resumes/", ResumeListCreateView.as_view(), name="resume-list-create"),
    path("resumes/ai-status/", AIProviderStatusView.as_view(), name="resume-ai-status"),
    path("resumes/<uuid:resume_id>/", ResumeDetailView.as_view(), name="resume-detail"),
    path("resumes/<uuid:resume_id>/profile/", ResumeProfileView.as_view(), name="resume-profile"),
    path("resumes/<uuid:resume_id>/analysis/", ResumeAnalysisView.as_view(), name="resume-analysis"),
    path("resumes/<uuid:resume_id>/retry/", ResumeRetryView.as_view(), name="resume-retry"),
]
