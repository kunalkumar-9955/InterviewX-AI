from typing import Any

from apps.evaluations.providers.base import BaseAIProvider, BaseEvaluationProvider
from apps.evaluations.providers.disabled import DisabledEvaluationProvider
from apps.resumes.services.ai_provider import DisabledAIProvider, get_ai_provider


class EvaluationProviderWrapper(BaseEvaluationProvider):
    """Adapts any existing BaseAIProvider (such as OllamaAIProvider) for Phase 5 evaluations."""

    def __init__(self, underlying: BaseAIProvider):
        self._underlying = underlying
        self.provider_name = getattr(underlying, "provider_name", "ollama")
        self.model_name = getattr(underlying, "model_name", "")

    def is_available(self) -> tuple[bool, str]:
        return self._underlying.is_available()

    def evaluate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        json_schema: dict[str, Any],
        temperature: float = 0.1,
        max_tokens: int = 1200,
    ) -> dict[str, Any]:
        return self._underlying.chat_json(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            json_schema=json_schema,
            temperature=temperature,
            max_tokens=max_tokens,
        )


def get_evaluation_provider(provider: BaseAIProvider | None = None) -> BaseEvaluationProvider:
    """Resolve an evaluation provider, reusing the shared Phase 2/3 AI provider abstraction."""
    resolved = provider or get_ai_provider()
    if isinstance(resolved, DisabledAIProvider):
        _, reason = resolved.is_available()
        return DisabledEvaluationProvider(reason=reason)
    return EvaluationProviderWrapper(resolved)
