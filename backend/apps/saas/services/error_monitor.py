import logging
import re

from django.conf import settings

from apps.saas.models import PlatformErrorLog

logger = logging.getLogger(__name__)

_SCRUB_PATTERNS = [
    (re.compile(r"Bearer\s+[A-Za-z0-9\-\._~\+\/]+=*", re.I), "Bearer [REDACTED]"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[EMAIL_REDACTED]"),
    (re.compile(r"(password|secret|token|cookie|authorization)\s*[:=]\s*[^\s,;]+", re.I), r"\1=[REDACTED]"),
]


def scrub_sensitive_text(text: str) -> str:
    cleaned = str(text or "")[:500]
    for pattern, repl in _SCRUB_PATTERNS:
        cleaned = pattern.sub(repl, cleaned)
    return cleaned


class BaseErrorMonitorAdapter:
    name: str = "local_fallback"

    def is_enabled(self) -> bool:
        return False

    def capture_exception(
        self,
        *,
        exc: Exception | None = None,
        correlation_id: str = "",
        method: str = "",
        path: str = "",
        status_code: int = 500,
    ) -> None:
        sanitized = scrub_sensitive_text(str(exc) if exc else "Unhandled server error")
        error_type = type(exc).__name__ if exc else f"HTTP{status_code}"
        try:
            PlatformErrorLog.objects.create(
                correlation_id=correlation_id[:64],
                method=method[:12],
                path=path[:255],
                status_code=status_code,
                error_type=error_type[:120],
                sanitized_message=sanitized,
            )
        except Exception:
            logger.exception("Failed persisting PlatformErrorLog (corr=%s)", correlation_id)


class SentryErrorMonitorAdapter(BaseErrorMonitorAdapter):
    name = "sentry"

    def is_enabled(self) -> bool:
        return bool(getattr(settings, "SENTRY_DSN", "").strip())

    def capture_exception(
        self,
        *,
        exc: Exception | None = None,
        correlation_id: str = "",
        method: str = "",
        path: str = "",
        status_code: int = 500,
    ) -> None:
        super().capture_exception(
            exc=exc,
            correlation_id=correlation_id,
            method=method,
            path=path,
            status_code=status_code,
        )
        if not self.is_enabled() or exc is None:
            return
        try:
            import sentry_sdk  # type: ignore

            with sentry_sdk.push_scope() as scope:
                scope.set_tag("correlation_id", correlation_id)
                scope.set_tag("environment", getattr(settings, "ENVIRONMENT", "development"))
                scope.set_tag("release", getattr(settings, "APP_RELEASE", "1.0.0"))
                scope.set_extra("path", path[:255])
                sentry_sdk.capture_exception(exc)
        except Exception:
            logger.warning("Sentry SDK unavailable despite SENTRY_DSN configuration.")


def get_error_monitor_adapter() -> BaseErrorMonitorAdapter:
    if getattr(settings, "SENTRY_DSN", "").strip():
        return SentryErrorMonitorAdapter()
    return BaseErrorMonitorAdapter()
