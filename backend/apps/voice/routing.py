from django.urls import re_path

from apps.voice.consumers import InterviewVoiceConsumer

websocket_urlpatterns = [
    re_path(
        r"^ws/interviews/(?P<session_id>[0-9a-f-]+)/$",
        InterviewVoiceConsumer.as_asgi(),
    ),
]
