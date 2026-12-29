from abc import ABC, abstractmethod
from typing import Any

from apps.resumes.services.ai_provider import (
    AIProviderUnavailableError,
    AIResponseValidationError,
    BaseAIProvider,
)


class BaseEvaluationProvider(ABC):
    """Provider interface for post-interview AI evaluation calls."""

    provider_name: str = "base"
    model_name: str = ""

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Return (available, user_safe_reason)."""

    @abstractmethod
    def evaluate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        json_schema: dict[str, Any],
        temperature: float = 0.1,
        max_tokens: int = 1200,
    ) -> dict[str, Any]:
        """Execute a schema-validated structured evaluation prompt."""


__all__ = [
    "AIProviderUnavailableError",
    "AIResponseValidationError",
    "BaseAIProvider",
    "BaseEvaluationProvider",
]
