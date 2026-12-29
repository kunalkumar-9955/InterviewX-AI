from django.conf import settings

from apps.voice.providers.disabled_provider import DisabledTTSProvider
from apps.voice.providers.local_tts import EdgeTTSProvider, LocalSapiTTSProvider
from apps.voice.services.base_tts import BaseTTSProvider, TTSProviderUnavailableError, TTSResult


class TTSProviderFactory:
    """Resolve configured Text-to-Speech provider and fallback safely."""

    @classmethod
    def get_provider(cls, provider_name: str | None = None) -> BaseTTSProvider:
        if not getattr(settings, "VOICE_ENABLED", True):
            return DisabledTTSProvider()
        name = (provider_name or getattr(settings, "VOICE_TTS_PROVIDER", "edge_tts")).strip().lower()
        if name in {"", "disabled", "none"}:
            return DisabledTTSProvider()
        if name == "local_sapi":
            return LocalSapiTTSProvider()
        if name == "edge_tts":
            return EdgeTTSProvider()
        return DisabledTTSProvider()

    @classmethod
    async def synthesize_with_fallback(
        cls,
        text: str,
        *,
        persona: str = "technical_interviewer",
        provider_override: str | None = None,
    ) -> TTSResult:
        primary = cls.get_provider(provider_override)
        try:
            return await primary.synthesize(text, persona=persona)
        except TTSProviderUnavailableError:
            fallback_name = getattr(settings, "VOICE_TTS_FALLBACK_PROVIDER", "local_sapi")
            if fallback_name and fallback_name != primary.provider_name:
                fallback = cls.get_provider(fallback_name)
                return await fallback.synthesize(text, persona=persona)
            raise

    @classmethod
    def get_status(cls) -> dict:
        edge_ok, edge_msg = EdgeTTSProvider().is_available()
        sapi_ok, sapi_msg = LocalSapiTTSProvider().is_available()
        configured = cls.get_provider()
        cfg_ok, cfg_msg = configured.is_available()
        fallback = getattr(settings, "VOICE_TTS_FALLBACK_PROVIDER", "local_sapi")
        return {
            "provider": configured.provider_name,
            "fallback_provider": fallback,
            "available": cfg_ok or sapi_ok,
            "message": cfg_msg if cfg_ok else sapi_msg,
            "providers": {
                "edge_tts": {"available": edge_ok, "message": edge_msg, "is_external": True},
                "local_sapi": {"available": sapi_ok, "message": sapi_msg, "is_external": False},
            },
        }
