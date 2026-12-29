from abc import ABC, abstractmethod
from dataclasses import dataclass, field


class STTProviderUnavailableError(Exception):
    """Raised when the configured STT provider cannot initialize or transcribe."""


@dataclass(frozen=True)
class STTResult:
    """Structured transcription result from an STT provider."""

    text: str
    is_final: bool
    provider: str
    latency_ms: int | None = None
    confidence: float | None = None
    committed_text: str = ""
    partial_text: str = ""
    delta_text: str = ""
    metadata: dict = field(default_factory=dict)


class BaseSTTStreamSession(ABC):
    """Per-connection or per-utterance streaming STT recognizer session."""

    @abstractmethod
    def process_chunk(self, pcm16_bytes: bytes) -> STTResult | None:
        """Process a raw PCM16 mono audio chunk and return a partial or final STTResult if updated."""

    @abstractmethod
    def finalize(self) -> STTResult | None:
        """Flush buffered audio at utterance end and return final transcript."""


class BaseSTTProvider(ABC):
    """Abstract interface for speech-to-text providers."""

    provider_name: str = "base_stt"
    is_external: bool = False

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Return (is_available, status_message)."""

    @abstractmethod
    def create_stream_session(self, sample_rate: int = 16000) -> BaseSTTStreamSession:
        """Create an isolated streaming recognizer session."""

    @abstractmethod
    def transcribe_pcm16(self, pcm16_bytes: bytes, sample_rate: int = 16000) -> STTResult:
        """Synchronously transcribe a complete PCM16 buffer."""
