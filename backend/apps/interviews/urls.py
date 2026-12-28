from django.urls import path

from apps.interviews.views import (
    InterviewAnswerView,
    InterviewCancelView,
    InterviewCurrentQuestionView,
    InterviewEndView,
    InterviewPauseView,
    InterviewResumeView,
    InterviewRetryTurnView,
    InterviewSessionDetailView,
    InterviewSessionListCreateView,
    InterviewStartView,
)

urlpatterns = [
    path("interviews/", InterviewSessionListCreateView.as_view(), name="interview-list-create"),
    path("interviews/<uuid:session_id>/", InterviewSessionDetailView.as_view(), name="interview-detail"),
    path("interviews/<uuid:session_id>/start/", InterviewStartView.as_view(), name="interview-start"),
    path(
        "interviews/<uuid:session_id>/current-question/",
        InterviewCurrentQuestionView.as_view(),
        name="interview-current-question",
    ),
    path("interviews/<uuid:session_id>/answer/", InterviewAnswerView.as_view(), name="interview-answer"),
    path(
        "interviews/<uuid:session_id>/retry-turn/",
        InterviewRetryTurnView.as_view(),
        name="interview-retry-turn",
    ),
    path("interviews/<uuid:session_id>/pause/", InterviewPauseView.as_view(), name="interview-pause"),
    path("interviews/<uuid:session_id>/resume/", InterviewResumeView.as_view(), name="interview-resume"),
    path("interviews/<uuid:session_id>/end/", InterviewEndView.as_view(), name="interview-end"),
    path("interviews/<uuid:session_id>/cancel/", InterviewCancelView.as_view(), name="interview-cancel"),
]
