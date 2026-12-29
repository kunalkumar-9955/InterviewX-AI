from apps.proctoring.models import ProctoringEvent

AUDIO_EVENT_SPECS: dict[str, dict[str, str]] = {
    "speech_detected": {
        "category": ProctoringEvent.Category.AUDIO,
        "classification": ProctoringEvent.Classification.INFORMATIONAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "background_speech_indicator": {
        "category": ProctoringEvent.Category.AUDIO,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "multiple_speakers_indicator": {
        "category": ProctoringEvent.Category.AUDIO,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.HIGH,
    },
    "excessive_background_noise": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "mic_disconnected": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "audio_interruption": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "audio_monitor_unavailable": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "web_audio_vad",
        "severity": ProctoringEvent.Severity.INFO,
    },
}

SYSTEM_EVENT_SPECS: dict[str, dict[str, str]] = {
    "monitoring_paused": {
        "category": ProctoringEvent.Category.LIFECYCLE,
        "classification": ProctoringEvent.Classification.LIFECYCLE,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "monitoring_resumed": {
        "category": ProctoringEvent.Category.LIFECYCLE,
        "classification": ProctoringEvent.Classification.LIFECYCLE,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "technical_failure": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "recovery_succeeded": {
        "category": ProctoringEvent.Category.LIFECYCLE,
        "classification": ProctoringEvent.Classification.LIFECYCLE,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.INFO,
    },
}
