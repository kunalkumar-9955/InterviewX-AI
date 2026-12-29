from django.urls import re_path

from apps.proctoring.consumers import ProctoringConsumer

proctoring_websocket_urlpatterns = [
    re_path(
        r"^ws/proctoring/(?P<session_id>[0-9a-f-]+)/$",
        ProctoringConsumer.as_asgi(),
    ),
]
