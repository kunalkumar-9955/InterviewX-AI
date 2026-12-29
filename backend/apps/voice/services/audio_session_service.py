from django.utils import timezone

from apps.interviews.models import InterviewSession
from apps.voice.models import AudioSession


def start_or_resume_audio_session(
    *,
    session: InterviewSession,
    stt_provider: str,
    tts_provider: str,
    metadata: dict | None = None,
) -> AudioSession:
    """Create a fresh active AudioSession record for a WebSocket connection."""
    return AudioSession.objects.create(
        interview_session=session,
        provider=f"{stt_provider}+{tts_provider}",
        stt_provider=stt_provider,
        tts_provider=tts_provider,
        status=AudioSession.Status.ACTIVE,
        started_at=timezone.now(),
        configuration_metadata=metadata or {},
    )


def update_audio_session_status(audio_session: AudioSession, new_status: str) -> AudioSession:
    """Transition an AudioSession status and stamp ended_at when closing."""
    audio_session.status = new_status
    if new_status in {AudioSession.Status.ENDED, AudioSession.Status.ERROR}:
        audio_session.ended_at = timezone.now()
    audio_session.save(update_fields=["status", "ended_at", "updated_at"])
    return audio_session
