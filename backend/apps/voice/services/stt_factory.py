from django.conf import settings

from apps.voice.providers.browser_stt_adapter import BrowserSTTAdapter
from apps.voice.providers.disabled_provider import DisabledSTTProvider
from apps.voice.providers.local_stt import LocalVoskSTTProvider
from apps.voice.services.base_stt import BaseSTTProvider


class STTProviderFactory:
    """Resolve configured Speech-to-Text provider."""

    @classmethod
    def get_provider(cls, provider_name: str | None = None) -> BaseSTTProvider:
        if not getattr(settings, "VOICE_ENABLED", True):
            return DisabledSTTProvider()
        name = (provider_name or getattr(settings, "VOICE_STT_PROVIDER", "local_vosk")).strip().lower()
        if name in {"", "disabled", "none"}:
            return DisabledSTTProvider()
        if name == "browser_web_speech":
            return BrowserSTTAdapter()
        if name == "local_vosk":
            return LocalVoskSTTProvider()
        return DisabledSTTProvider()

    @classmethod
    def get_status(cls) -> dict:
        local_vosk = LocalVoskSTTProvider()
        local_ok, local_msg = local_vosk.is_available()
        browser_ok, browser_msg = BrowserSTTAdapter().is_available()
        configured = cls.get_provider()
        cfg_ok, cfg_msg = configured.is_available()
        return {
            "provider": configured.provider_name,
            "available": cfg_ok,
            "message": cfg_msg,
            "providers": {
                "local_vosk": {"available": local_ok, "message": local_msg},
                "browser_web_speech": {"available": browser_ok, "message": browser_msg},
            },
        }
