"""Root URL configuration for InterviewX AI backend."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.common.urls")),
    path("api/v1/", include("apps.users.urls")),
    path("api/v1/", include("apps.resumes.urls")),
    path("api/v1/", include("apps.interviews.urls")),
    path("api/v1/", include("apps.voice.urls")),
    path("api/v1/", include("apps.evaluations.urls")),
    path("api/v1/", include("apps.placements.urls")),
    path("api/v1/", include("apps.proctoring.urls")),
    path("api/v1/", include("apps.saas.urls")),
]

if getattr(settings, "ENABLE_API_DOCS", settings.DEBUG):
    urlpatterns += [
        path("api/v1/schema/", SpectacularAPIView.as_view(), name="api-schema"),
        path(
            "api/v1/docs/",
            SpectacularSwaggerView.as_view(url_name="api-schema"),
            name="api-docs",
        ),
    ]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
