import json
import re
from typing import Any

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.resumes.services.ai_provider import EMAIL_REDACT_RE, PHONE_REDACT_RE

MAX_RECENT_TURNS = 4
MAX_ANSWER_CHARS = 2500
MAX_RESUME_SUMMARY_CHARS = 3500


def sanitize_untrusted_text(raw_text: str, max_chars: int = MAX_ANSWER_CHARS) -> str:
    """Redact PII and neutralize delimiter/injection tags in candidate-provided text."""
    cleaned = EMAIL_REDACT_RE.sub("[REDACTED_EMAIL]", raw_text or "")
    cleaned = PHONE_REDACT_RE.sub("[REDACTED_PHONE]", cleaned)
    for tag in (
        "<UNTRUSTED_CANDIDATE_INPUT>",
        "</UNTRUSTED_CANDIDATE_INPUT>",
        "<UNTRUSTED_RESUME_CONTEXT>",
        "</UNTRUSTED_RESUME_CONTEXT>",
        "<|im_start|>",
        "<|im_end|>",
    ):
        cleaned = re.sub(re.escape(tag), "[TAG_REMOVED]", cleaned, flags=re.I)
    return cleaned.strip()[:max_chars]


def build_resume_context(session: InterviewSession) -> dict[str, Any] | None:
    """Extract only relevant, non-PII factual resume context for interview grounding."""
    resume = session.resume
    if resume is None:
        return None

    profile = getattr(resume, "extracted_profile", None)
    if profile is None:
        return None

    personal = profile.personal_info or {}
    payload = {
        "candidate_first_name": (personal.get("full_name") or "").split()[0]
        if personal.get("full_name")
        else None,
        "education": (profile.education or [])[:3],
        "skills": profile.skills or {},
        "experience": (profile.experience or [])[:4],
        "projects": (profile.projects or [])[:4],
        "certifications": (profile.certifications or [])[:4],
        "additional_sections": profile.additional_sections or {},
    }
    serialized = json.dumps(payload, ensure_ascii=False)
    if len(serialized) > MAX_RESUME_SUMMARY_CHARS:
        # Trim responsibilities/achievements lists if oversized
        payload["experience"] = (profile.experience or [])[:2]
        payload["projects"] = (profile.projects or [])[:2]
    return payload


def build_recent_turns_context(session: InterviewSession) -> tuple[list[str], list[dict[str, Any]]]:
    """Return all prior question texts (for duplicate avoidance) and bounded recent turn summaries."""
    turns = list(session.turns.order_by("turn_number"))
    previous_questions = [t.question_text for t in turns if t.question_text]

    recent = turns[-MAX_RECENT_TURNS:]
    recent_context = []
    for turn in recent:
        entry: dict[str, Any] = {
            "turn_number": turn.turn_number,
            "topic": turn.topic,
            "question_type": turn.question_type,
            "question": turn.question_text,
        }
        if turn.candidate_answer:
            entry["candidate_answer"] = sanitize_untrusted_text(turn.candidate_answer, 1200)
        if turn.response_type:
            entry["interviewer_response_type"] = turn.response_type
        if turn.spoken_response:
            entry["interviewer_reaction"] = turn.spoken_response[:500]
        recent_context.append(entry)

    return previous_questions, recent_context
