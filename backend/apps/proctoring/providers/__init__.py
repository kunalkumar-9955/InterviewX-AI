from apps.proctoring.providers.audio_provider import WebAudioMonitorCapabilityProvider
from apps.proctoring.providers.vision_provider import MediaPipeVisionCapabilityProvider


def get_proctoring_capabilities() -> dict:
    return {
        "vision": MediaPipeVisionCapabilityProvider().describe().to_dict(),
        "audio": WebAudioMonitorCapabilityProvider().describe().to_dict(),
        "browser": {
            "provider_name": "browser_dom",
            "runs_locally_in_browser": True,
            "limitations": [
                "Browser Fullscreen and Visibility APIs detect focus/fullscreen changes inside the browser tab, not OS-level window switching or external devices.",
            ],
        },
    }
