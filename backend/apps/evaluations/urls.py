from django.urls import path

from apps.evaluations.views import (
    EvaluationDetailView,
    EvaluationListView,
    EvaluationRetryView,
    SessionEvaluationQuestionsView,
    SessionEvaluationStatusView,
    SessionEvaluationView,
    SessionImprovementPlanView,
)

urlpatterns = [
    path(
        "interviews/<uuid:session_id>/evaluation/",
        SessionEvaluationView.as_view(),
        name="session-evaluation",
    ),
    path(
        "interviews/<uuid:session_id>/evaluation/status/",
        SessionEvaluationStatusView.as_view(),
        name="session-evaluation-status",
    ),
    path(
        "interviews/<uuid:session_id>/evaluation/questions/",
        SessionEvaluationQuestionsView.as_view(),
        name="session-evaluation-questions",
    ),
    path(
        "interviews/<uuid:session_id>/improvement-plan/",
        SessionImprovementPlanView.as_view(),
        name="session-improvement-plan",
    ),
    path("evaluations/", EvaluationListView.as_view(), name="evaluation-list"),
    path(
        "evaluations/<uuid:evaluation_id>/",
        EvaluationDetailView.as_view(),
        name="evaluation-detail",
    ),
    path(
        "evaluations/<uuid:evaluation_id>/retry/",
        EvaluationRetryView.as_view(),
        name="evaluation-retry",
    ),
]
