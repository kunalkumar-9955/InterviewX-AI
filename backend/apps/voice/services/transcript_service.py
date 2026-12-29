from django.db import IntegrityError
from django.utils import timezone

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.voice.models import TranscriptSegment
from apps.voice.providers.browser_stt_adapter import normalize_transcript_text


def record_transcript_segment(
    *,
    session: InterviewSession,
    speaker: str,
    text: str,
    segment_type: str,
    is_final: bool,
    sequence_number: int = 0,
    turn: InterviewTurn | None = None,
    client_event_id: str = "",
) -> TranscriptSegment | None:
    """Persist a deduplicated transcript segment without altering technical wording."""
    cleaned = normalize_transcript_text(text)
    if not cleaned:
        return None

    event_id = (client_event_id or "").strip()[:64]
    if event_id:
        existing = TranscriptSegment.objects.filter(
            interview_session=session, client_event_id=event_id
        ).first()
        if existing is not None:
            return existing

    try:
        return TranscriptSegment.objects.create(
            interview_session=session,
            interview_turn=turn,
            speaker=speaker,
            text=cleaned,
            timestamp=timezone.now(),
            segment_type=segment_type,
            is_final=bool(is_final),
            sequence_number=max(0, int(sequence_number)),
            client_event_id=event_id,
        )
    except IntegrityError:
        if event_id:
            return TranscriptSegment.objects.filter(
                interview_session=session, client_event_id=event_id
            ).first()
        raise


def get_session_transcripts(
    session: InterviewSession, *, final_only: bool = False
) -> list[TranscriptSegment]:
    """Return ordered transcript segments for an interview session."""
    qs = TranscriptSegment.objects.filter(interview_session=session)
    if final_only:
        qs = qs.filter(is_final=True)
    return list(qs.order_by("sequence_number", "timestamp", "created_at"))
