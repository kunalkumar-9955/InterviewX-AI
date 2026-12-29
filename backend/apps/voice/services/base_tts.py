from abc import ABC, abstractmethod
from dataclasses import dataclass, field


class TTSProviderUnavailableError(Exception):
    """Raised when a TTS provider fails or is unavailable."""


@dataclass(frozen=True)
class TTSWordBoundary:
    """Millisecond alignment cue for a spoken word/token."""

    text: str
    offset_ms: int
    duration_ms: int


@dataclass(frozen=True)
class TTSResult:
    """Structured speech synthesis result returned by a TTS provider."""

    audio_bytes: bytes
    mime_type: str
    voice: str
    provider: str
    latency_ms: int
    word_boundaries: list[TTSWordBoundary] = field(default_factory=list)


class BaseTTSProvider(ABC):
    """Abstract interface for natural text-to-speech providers."""

    provider_name: str = "base_tts"
    is_external: bool = False

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Return (is_available, status_message)."""

    @abstractmethod
    async def synthesize(
        self,
        text: str,
        *,
        persona: str = "technical_interviewer",
        voice_override: str | None = None,
    ) -> TTSResult:
        """Synthesize natural English speech and return audio bytes + word timing cues."""
