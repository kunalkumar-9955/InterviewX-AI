from rest_framework.settings import api_settings
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class AuthAnonThrottle(AnonRateThrottle):
    """Rate limit unauthenticated login/registration/refresh requests."""

    scope = "auth_anon"

    def get_rate(self) -> str | None:
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return super().get_rate()


class AuthUserThrottle(UserRateThrottle):
    """Rate limit sensitive authenticated security endpoints (e.g. password change)."""

    scope = "auth_user"

    def get_rate(self) -> str | None:
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return super().get_rate()


class CodingExecutionThrottle(UserRateThrottle):
    """Rate limit isolated Docker code execution requests per authenticated candidate."""

    scope = "coding_execution"

    def get_rate(self) -> str | None:
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return super().get_rate()
