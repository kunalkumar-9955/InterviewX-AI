from apps.voice.services.base_stt import (
    BaseSTTProvider,
    BaseSTTStreamSession,
    STTProviderUnavailableError,
    STTResult,
)
from apps.voice.services.base_tts import (
    BaseTTSProvider,
    TTSProviderUnavailableError,
    TTSResult,
)


class _DisabledSTTStreamSession(BaseSTTStreamSession):
    def process_chunk(self, pcm16_bytes: bytes) -> STTResult | None:
        raise STTProviderUnavailableError("Speech-to-text is disabled.")

    def finalize(self) -> STTResult | None:
        raise STTProviderUnavailableError("Speech-to-text is disabled.")


class DisabledSTTProvider(BaseSTTProvider):
    provider_name = "disabled"

    def is_available(self) -> tuple[bool, str]:
        return False, "Speech-to-text provider is disabled."

    def create_stream_session(self, sample_rate: int = 16000) -> BaseSTTStreamSession:
        return _DisabledSTTStreamSession()

    def transcribe_pcm16(self, pcm16_bytes: bytes, sample_rate: int = 16000) -> STTResult:
        raise STTProviderUnavailableError("Speech-to-text provider is disabled.")


class DisabledTTSProvider(BaseTTSProvider):
    provider_name = "disabled"
    is_external = False

    def is_available(self) -> tuple[bool, str]:
        return False, "Text-to-speech provider is disabled."

    async def synthesize(
        self,
        text: str,
        *,
        persona: str = "technical_interviewer",
        voice_override: str | None = None,
    ) -> TTSResult:
        raise TTSProviderUnavailableError("Text-to-speech provider is disabled.")
