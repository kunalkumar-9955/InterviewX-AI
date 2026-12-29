from dataclasses import dataclass
import re

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.resumes.services.ai_provider import sanitize_text_for_ai
from apps.voice.models import TranscriptSegment


@dataclass(frozen=True)
class AnalyzedTurn:
    """Normalized representation of a persisted turn for independent evaluation."""

    turn: InterviewTurn
    turn_number: int
    question_text: str
    question_type: str
    topic: str
    difficulty: str
    raw_answer: str
    sanitized_answer: str
    answer_status: str
    word_count: int
    is_uncertain_transcript: bool
    uncertainty_reason: str
    prior_question_context: str


def _detect_uncertain_transcript(text: str) -> tuple[bool, str]:
    cleaned = text.strip()
    if not cleaned:
        return False, ""
    words = re.findall(r"[A-Za-z0-9_+#.-]+", cleaned)
    if len(words) <= 2 and len(cleaned) < 12:
        return (
            True,
            "Recorded transcript is extremely brief (under 3 words); recognition may be incomplete.",
        )
    if len(words) >= 6:
        unique_ratio = len({w.lower() for w in words}) / len(words)
        if unique_ratio < 0.30:
            return (
                True,
                "Transcript shows high word repetition, which may reflect speech recognition artifacts.",
            )
    return False, ""


def _sanitize_untrusted_candidate_text(text: str) -> str:
    """Strip PII and neutralize XML/prompt delimiters inside candidate speech."""
    cleaned = sanitize_text_for_ai(text or "")
    for tag in (
        "<UNTRUSTED_CANDIDATE_ANSWER>",
        "</UNTRUSTED_CANDIDATE_ANSWER>",
        "<UNTRUSTED_QUESTION>",
        "</UNTRUSTED_QUESTION>",
        "<system>",
        "</system>",
    ):
        cleaned = cleaned.replace(tag, "[TAG_REMOVED]")
    return cleaned[:4000]


def analyze_session_transcript(session: InterviewSession) -> list[AnalyzedTurn]:
    """Build evaluation inputs strictly from persisted turns and final candidate transcripts.

    Excludes all AI speech (`speaker='ai'`) and partial (`is_final=False`) transcripts.
    Never rewrites the candidate's stored verbatim answer.
    """
    turns = list(session.turns.order_by("turn_number"))
    final_candidate_segments_by_turn: dict[str, list[str]] = {}
    candidate_segments = (
        TranscriptSegment.objects.filter(
            interview_session=session,
            speaker=TranscriptSegment.Speaker.CANDIDATE,
            is_final=True,
        )
        .exclude(interview_turn_id=None)
        .order_by("sequence_number", "timestamp")
    )
    for seg in candidate_segments:
        key = str(seg.interview_turn_id)
        if seg.text.strip():
            final_candidate_segments_by_turn.setdefault(key, []).append(seg.text.strip())

    analyzed: list[AnalyzedTurn] = []
    previous_question = ""
    previous_answer_snippet = ""

    for turn in turns:
        raw_answer = (turn.candidate_answer or "").strip()
        if not raw_answer:
            fallback_segs = final_candidate_segments_by_turn.get(str(turn.id), [])
            if fallback_segs:
                raw_answer = " ".join(fallback_segs).strip()

        words = re.findall(r"[A-Za-z0-9_+#.-]+", raw_answer)
        word_count = len(words)
        is_uncertain, uncertainty_reason = _detect_uncertain_transcript(raw_answer)

        if len(raw_answer) < 2:
            answer_status = "unanswered"
        elif is_uncertain:
            answer_status = "uncertain_transcript"
        elif word_count < 6 and turn.question_type not in {"opening", "clarification"}:
            answer_status = "incomplete"
        else:
            answer_status = "answered"

        prior_context = ""
        if turn.question_type == "follow_up" and previous_question:
            prior_context = (
                f"Follow-up to prior question: {previous_question[:240]}"
                + (f" | Candidate previously said: {previous_answer_snippet[:240]}" if previous_answer_snippet else "")
            )

        analyzed.append(
            AnalyzedTurn(
                turn=turn,
                turn_number=turn.turn_number,
                question_text=turn.question_text.strip(),
                question_type=turn.question_type,
                topic=(turn.topic or "").strip(),
                difficulty=turn.difficulty or "medium",
                raw_answer=raw_answer,
                sanitized_answer=_sanitize_untrusted_candidate_text(raw_answer),
                answer_status=answer_status,
                word_count=word_count,
                is_uncertain_transcript=is_uncertain,
                uncertainty_reason=uncertainty_reason,
                prior_question_context=prior_context,
            )
        )
        previous_question = turn.question_text.strip()
        previous_answer_snippet = _sanitize_untrusted_candidate_text(raw_answer)[:240]

    return analyzed
