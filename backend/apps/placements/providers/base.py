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
    time_ms: float | None = None
    memory_kb: int | None = None
    compile_error: str = ""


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

    def run_custom_input(
        self,
        *,
        language: str,
        source_code: str,
        stdin_data: str = "",
        time_limit_ms: int = 2000,
        memory_limit_mb: int = 256,
    ) -> CodeExecutionResult:
        """Execute candidate code against arbitrary stdin in an isolated sandbox."""
        return self.execute_submission(
            language=language,
            source_code=source_code,
            test_cases=[{"stdin": stdin_data, "expected_output": "", "is_hidden": False}],
            time_limit_ms=time_limit_ms,
            memory_limit_mb=memory_limit_mb,
        )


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

    def run_custom_input(
        self,
        *,
        language: str,
        source_code: str,
        stdin_data: str = "",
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
    from django.conf import settings
    from apps.placements.providers.docker_sandbox import DockerCodeExecutionProvider

    provider_name = getattr(settings, "CODE_RUNNER_PROVIDER", "docker").strip().lower()
    if provider_name == "docker":
        docker_provider = DockerCodeExecutionProvider()
        ok, reason = docker_provider.is_available()
        if ok:
            return docker_provider
        return DisabledSandboxCodeExecutionProvider(reason=reason)
    return DisabledSandboxCodeExecutionProvider()
