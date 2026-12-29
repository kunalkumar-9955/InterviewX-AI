from typing import Any

from apps.evaluations.providers.base import AIProviderUnavailableError, BaseEvaluationProvider


class DisabledEvaluationProvider(BaseEvaluationProvider):
    """Fallback evaluation provider when AI inference is disabled or unavailable."""

    def __init__(self, reason: str = "AI evaluation is disabled in server configuration."):
        self.provider_name = "disabled"
        self.model_name = ""
        self._reason = reason

    def is_available(self) -> tuple[bool, str]:
        return False, self._reason

    def evaluate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        json_schema: dict[str, Any],
        temperature: float = 0.1,
        max_tokens: int = 1200,
    ) -> dict[str, Any]:
        raise AIProviderUnavailableError(self._reason)
