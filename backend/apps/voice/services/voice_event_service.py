from django.utils import timezone

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.voice.models import VoiceEvent


def record_voice_event(
    *,
    session: InterviewSession,
    event_type: str,
    sequence_number: int = 0,
    turn: InterviewTurn | None = None,
    metadata: dict | None = None,
) -> VoiceEvent:
    """Persist an auditable voice lifecycle event without storing raw audio."""
    return VoiceEvent.objects.create(
        interview_session=session,
        interview_turn=turn,
        event_type=event_type[:64],
        sequence_number=max(0, int(sequence_number)),
        timestamp=timezone.now(),
        metadata=metadata or {},
    )
