from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class CodeExecutionResult:
    """Result from an isolated code-execution sandbox (never fabricated)."""

    available: bool
    status: str
    message: str
    test_results: list[dict[str, Any]] = field(default_factory=list)


class BaseCodeExecutionProvider(ABC):
    """Interface for pluggable isolated code-execution sandboxes (Docker/Firecracker)."""

    provider_name: str = "base"

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Return (available, reason)."""

    @abstractmethod
    def execute_submission(
        self,
        *,
        language: str,
        source_code: str,
        test_cases: list[dict[str, Any]],
        time_limit_ms: int = 2000,
        memory_limit_mb: int = 256,
    ) -> CodeExecutionResult:
        """Execute candidate code in an isolated container/sandbox."""


class DisabledSandboxCodeExecutionProvider(BaseCodeExecutionProvider):
    """Safe default when no isolated sandbox runner (e.g., Docker/nsjail) is available."""

    provider_name = "disabled_sandbox"

    def __init__(
        self,
        reason: str = (
            "Automated code execution sandbox is unavailable on this server. "
            "Your source code submission was saved safely without simulated execution."
        ),
    ):
        self._reason = reason

    def is_available(self) -> tuple[bool, str]:
        return False, self._reason

    def execute_submission(
        self,
        *,
        language: str,
        source_code: str,
        test_cases: list[dict[str, Any]],
        time_limit_ms: int = 2000,
        memory_limit_mb: int = 256,
    ) -> CodeExecutionResult:
        return CodeExecutionResult(
            available=False,
            status="execution_unavailable",
            message=self._reason,
            test_results=[],
        )


def get_code_execution_provider() -> BaseCodeExecutionProvider:
    """Return configured isolated sandbox provider; never executes inside Django process."""
    return DisabledSandboxCodeExecutionProvider()
