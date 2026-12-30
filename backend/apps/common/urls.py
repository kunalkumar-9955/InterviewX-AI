from django.urls import path

from apps.common.views import HealthCheckView, LivenessCheckView, ReadinessCheckView

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("health/live/", LivenessCheckView.as_view(), name="health-live"),
    path("health/ready/", ReadinessCheckView.as_view(), name="health-ready"),
]
