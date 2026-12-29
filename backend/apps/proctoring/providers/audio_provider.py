from apps.proctoring.providers.base import (
    BaseAudioCapabilityProvider,
    CapabilityDescriptor,
)


class WebAudioMonitorCapabilityProvider(BaseAudioCapabilityProvider):
    """Browser-local Web Audio API VAD & acoustic band indicator specification."""

    def describe(self) -> CapabilityDescriptor:
        return CapabilityDescriptor(
            provider_name="web_audio_vad",
            runs_locally_in_browser=True,
            stores_raw_media_by_default=False,
            biometric_identification=False,
            supported_signals=[
                "speech_detected",
                "background_speech_indicator",
                "multiple_speakers_indicator",
                "excessive_background_noise",
                "mic_disconnected",
                "audio_interruption",
                "audio_monitor_unavailable",
            ],
            limitations=[
                "Relies on speech-band energy ratios and spectral heuristics; noisy households or keyboards cannot always be cleanly separated from distant voices.",
                "Does not identify individual speakers or record raw audio by default.",
                "Shares active microphone stream with Phase 4 voice interviews without interrupting TTS or STT.",
            ],
        )
