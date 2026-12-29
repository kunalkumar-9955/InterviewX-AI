import json
from typing import Any

from django.conf import settings

FORBIDDEN_RAW_MEDIA_KEYS = {
    "raw_frame",
    "frame_base64",
    "image_base64",
    "screenshot",
    "screenshot_base64",
    "raw_audio",
    "audio_base64",
    "audio_bytes",
    "video_blob",
    "pcm_bytes",
}


class PrivacyPolicyViolationError(ValueError):
    """Raised when a client payload attempts to submit forbidden raw media or oversized data."""


def sanitize_event_metadata(
    raw_metadata: Any,
    allow_evidence_snapshots: bool = False,
) -> dict[str, Any]:
    """Validate and strip sensitive raw media payloads from telemetry metadata."""
    if raw_metadata is None:
        return {}
    if not isinstance(raw_metadata, dict):
        raise PrivacyPolicyViolationError("Event metadata must be a JSON object.")

    sanitized: dict[str, Any] = {}
    for key, val in raw_metadata.items():
        clean_key = str(key).strip()[:64]
        lower_key = clean_key.lower()
        if lower_key in FORBIDDEN_RAW_MEDIA_KEYS and not allow_evidence_snapshots:
            raise PrivacyPolicyViolationError(
                f"Raw media field '{clean_key}' is rejected under default privacy-first policy."
            )
        if isinstance(val, str):
            trimmed = val[:512]
            if (
                not allow_evidence_snapshots
                and trimmed.lstrip().lower().startswith(("data:image/", "data:audio/", "data:video/"))
            ):
                raise PrivacyPolicyViolationError(
                    "Inline base64 media URIs are rejected under default privacy-first policy."
                )
            sanitized[clean_key] = trimmed
        elif isinstance(val, (int, float, bool)) or val is None:
            sanitized[clean_key] = val
        elif isinstance(val, list):
            sanitized[clean_key] = val[:16]
        else:
            sanitized[clean_key] = str(val)[:256]

    encoded = json.dumps(sanitized, ensure_ascii=False).encode("utf-8")
    max_bytes = getattr(settings, "PROCTORING_MAX_METADATA_BYTES", 4096)
    if len(encoded) > max_bytes:
        raise PrivacyPolicyViolationError("Event metadata exceeds maximum allowed payload size.")

    return sanitized
