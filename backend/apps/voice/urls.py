from django.urls import path

from apps.voice.views import (
    VoiceHealthView,
    VoiceSessionTranscriptsView,
    VoiceSynthesizeView,
)

urlpatterns = [
    path("voice/health/", VoiceHealthView.as_view(), name="voice-health"),
    path("voice/tts/", VoiceSynthesizeView.as_view(), name="voice-tts"),
    path(
        "voice/sessions/<uuid:session_id>/transcripts/",
        VoiceSessionTranscriptsView.as_view(),
        name="voice-session-transcripts",
    ),
]
