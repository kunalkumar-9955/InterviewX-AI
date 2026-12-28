import re

from apps.interviews.models import InterviewSession

MAX_CONSECUTIVE_FOLLOW_UPS = 2

VALID_STAGES = {
    "opening",
    "technical",
    "projects",
    "behavioral",
    "situational",
    "closing",
}

VALID_QUESTION_TYPES = {
    "opening",
    "technical",
    "behavioral",
    "project",
    "situational",
    "clarification",
    "follow_up",
    "closing",
}

_STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "in", "on", "at", "to", "for",
    "of", "and", "or", "with", "you", "your", "can", "could", "would", "how",
    "what", "why", "tell", "me", "about", "describe", "explain", "do", "did",
}


def _content_tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {w for w in words if w not in _STOPWORDS and len(w) > 2}


def is_duplicate_question(candidate_question: str, previous_questions: list[str]) -> bool:
    """Detect whether a newly generated question is overly similar to any prior question."""
    cand_norm = (candidate_question or "").strip().lower()
    if not cand_norm:
        return True
    cand_tokens = _content_tokens(cand_norm)
    for prev in previous_questions:
        prev_norm = (prev or "").strip().lower()
        if cand_norm == prev_norm:
            return True
        prev_tokens = _content_tokens(prev_norm)
        if cand_tokens and prev_tokens:
            overlap = len(cand_tokens & prev_tokens) / max(len(cand_tokens), len(prev_tokens))
            if overlap >= 0.82:
                return True
    return False


def compute_policy_constraints(session: InterviewSession) -> dict:
    """Compute deterministic turn policy guidance and hard boundaries for the next turn."""
    remaining_budget = max(0, session.max_questions - session.question_count)
    force_wrap_up = remaining_budget <= 0
    approaching_end = remaining_budget == 1
    allow_follow_up = (
        not force_wrap_up
        and not approaching_end
        and session.follow_up_count < MAX_CONSECUTIVE_FOLLOW_UPS
    )

    return {
        "question_count": session.question_count,
        "max_questions": session.max_questions,
        "remaining_budget": remaining_budget,
        "allow_follow_up": allow_follow_up,
        "approaching_end": approaching_end,
        "force_wrap_up": force_wrap_up,
    }


def sanitize_stage(candidate_stage: str, fallback: str) -> str:
    val = (candidate_stage or "").strip().lower()
    return val if val in VALID_STAGES else fallback


def sanitize_question_type(candidate_qtype: str, fallback: str) -> str:
    val = (candidate_qtype or "").strip().lower()
    return val if val in VALID_QUESTION_TYPES else fallback
