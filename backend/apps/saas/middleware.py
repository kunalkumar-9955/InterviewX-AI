import logging
import uuid

from django.http import JsonResponse

from apps.saas.services.error_monitor import get_error_monitor_adapter
from apps.saas.services.settings_service import get_platform_settings

logger = logging.getLogger(__name__)

_MAINTENANCE_ALLOW_PREFIXES = (
    "/api/v1/health",
    "/api/v1/auth/login",
    "/api/v1/auth/logout",
    "/api/v1/auth/token/refresh",
    "/api/v1/saas/admin",
    "/admin/",
)


class CorrelationIdAndObservabilityMiddleware:
    """Attach X-Correlation-ID, enforce maintenance mode cleanly for JWT/session callers, and capture sanitized errors."""

    def __init__(self, get_response):
        self.get_response = get_response

    def _is_admin_caller(self, request) -> bool:
        user = getattr(request, "user", None)
        if user and getattr(user, "is_authenticated", False):
            return bool(getattr(user, "is_admin_role", False))
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if auth_header.startswith("Bearer "):
            try:
                from rest_framework_simplejwt.authentication import JWTAuthentication

                validated = JWTAuthentication().authenticate(request)
                if validated is not None:
                    jwt_user, _ = validated
                    return bool(getattr(jwt_user, "is_admin_role", False))
            except Exception:
                return False
        return False

    def __call__(self, request):
        corr_id = (
            str(request.META.get("HTTP_X_CORRELATION_ID") or "").strip()[:64]
            or uuid.uuid4().hex
        )
        request.correlation_id = corr_id

        path = request.path or ""
        if path.startswith("/api/v1/") and not any(
            path.startswith(p) for p in _MAINTENANCE_ALLOW_PREFIXES
        ):
            try:
                cfg = get_platform_settings()
                if cfg.maintenance_mode and not self._is_admin_caller(request):
                    resp = JsonResponse(
                        {
                            "success": False,
                            "message": "Platform is currently in scheduled maintenance mode.",
                            "data": None,
                            "errors": {"maintenance": ["Service temporarily unavailable."]},
                        },
                        status=503,
                    )
                    resp["X-Correlation-ID"] = corr_id
                    return resp
            except Exception:
                pass

        try:
            response = self.get_response(request)
        except Exception as exc:
            get_error_monitor_adapter().capture_exception(
                exc=exc,
                correlation_id=corr_id,
                method=request.method or "",
                path=path,
                status_code=500,
            )
            raise

        if getattr(response, "status_code", 200) >= 500:
            get_error_monitor_adapter().capture_exception(
                exc=None,
                correlation_id=corr_id,
                method=request.method or "",
                path=path,
                status_code=response.status_code,
            )

        response["X-Correlation-ID"] = corr_id
        return response
