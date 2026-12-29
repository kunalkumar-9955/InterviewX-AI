import re
import time

from apps.voice.services.base_stt import (
    BaseSTTProvider,
    BaseSTTStreamSession,
    STTProviderUnavailableError,
    STTResult,
)

_WHITESPACE_RE = re.compile(r"\s+")


def normalize_transcript_text(text: str) -> str:
    """Clean control characters without altering candidate technical wording."""
    if not isinstance(text, str):
        return ""
    cleaned = "".join(ch for ch in text if ch >= " " or ch in "\n\t")
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


class _BrowserSTTStreamSession(BaseSTTStreamSession):
    def process_chunk(self, pcm16_bytes: bytes) -> STTResult | None:
        raise STTProviderUnavailableError(
            "Browser SpeechRecognition runs in the browser and does not transcribe raw PCM streams on the server."
        )

    def finalize(self) -> STTResult | None:
        return None


class BrowserSTTAdapter(BaseSTTProvider):
    """Adapter that validates and normalizes client SpeechRecognition partial/final events."""

    provider_name = "browser_web_speech"
    is_external = True

    def is_available(self) -> tuple[bool, str]:
        return (
            True,
            "Browser Web Speech API adapter ready (client-dependent; sends audio to browser speech service).",
        )

    def create_stream_session(self, sample_rate: int = 16000) -> BaseSTTStreamSession:
        return _BrowserSTTStreamSession()

    def transcribe_pcm16(self, pcm16_bytes: bytes, sample_rate: int = 16000) -> STTResult:
        raise STTProviderUnavailableError(
            "Browser SpeechRecognition transcribes directly in supported browsers."
        )

    def accept_client_transcript(
        self,
        *,
        text: str,
        is_final: bool,
        confidence: float | None = None,
    ) -> STTResult:
        t0 = time.perf_counter()
        normalized = normalize_transcript_text(text)
        return STTResult(
            text=normalized,
            is_final=bool(is_final),
            provider=self.provider_name,
            latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
            confidence=confidence,
        )
