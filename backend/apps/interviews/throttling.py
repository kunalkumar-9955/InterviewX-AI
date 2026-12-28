from rest_framework.settings import api_settings
from rest_framework.throttling import UserRateThrottle


class InterviewAIThrottle(UserRateThrottle):
    """Rate limit expensive AI-backed interview endpoints per authenticated user."""

    scope = "interview_ai"

    def get_rate(self) -> str | None:
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return super().get_rate()
