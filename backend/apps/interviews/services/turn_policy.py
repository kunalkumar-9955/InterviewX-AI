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
    "share", "walk", "through", "specific", "experience", "using", "used",
}

_PLACEHOLDER_RE = re.compile(
    r"\[(?:your\s+name|candidate\s+name|interviewer\s+name|company\s+name|role|insert[^\]]*)\]",
    re.IGNORECASE,
)
_META_NOTE_RE = re.compile(r"\(\s*note\s*:[^)]*\)", re.IGNORECASE)
_SPACE_RE = re.compile(r"\s+")


def _content_tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {w for w in words if w not in _STOPWORDS and len(w) > 2}


def strip_placeholders_and_metanotes(text: str) -> str:
    """Remove accidental prompt meta-notes and unfilled bracket placeholders cleanly."""
    cleaned = _META_NOTE_RE.sub("", text or "")
    cleaned = _PLACEHOLDER_RE.sub("", cleaned)
    cleaned = re.sub(r"\s+([,?.!])", r"\1", cleaned)
    return _SPACE_RE.sub(" ", cleaned).strip()


def strip_repeated_question_from_reaction(spoken_response: str, next_question: str) -> str:
    """Ensure spoken_response stays a concise statement reaction and never asks/repeats a question before next_question."""
    reaction = strip_placeholders_and_metanotes(spoken_response)
    nq = strip_placeholders_and_metanotes(next_question)
    if not reaction:
        return reaction
    if not nq:
        return reaction

    nq_tokens = _content_tokens(nq)
    sentences = [s.strip() for s in re.split(r"(?<=[.?!])\s+", reaction) if s.strip()]
    kept: list[str] = []
    for sent in sentences:
        sent_norm = sent.lower().rstrip(".?! ")
        nq_norm = nq.lower().rstrip(".?! ")
        if sent_norm == nq_norm or (len(nq_norm) >= 20 and nq_norm in sent_norm):
            continue
        # Strip any embedded question inside reaction when a separate next_question is present
        if sent.endswith("?"):
            continue
        if nq_tokens:
            s_toks = _content_tokens(sent)
            if s_toks and (len(s_toks & nq_tokens) / max(1, min(len(s_toks), len(nq_tokens)))) >= 0.72:
                continue
        kept.append(sent)

    result = " ".join(kept).strip()
    return result or "Thank you for sharing that context."


def is_duplicate_question(candidate_question: str, previous_questions: list[str]) -> bool:
    """Detect exact, subset-containment, or high semantic overlap against any prior question."""
    cand_norm = (candidate_question or "").strip().lower()
    if not cand_norm:
        return True
    cand_tokens = _content_tokens(cand_norm)
    for prev in previous_questions:
        prev_norm = (prev or "").strip().lower()
        if not prev_norm:
            continue
        if cand_norm == prev_norm:
            return True
        if len(cand_norm) >= 24 and cand_norm in prev_norm:
            return True
        if len(prev_norm) >= 24 and prev_norm in cand_norm:
            return True

        prev_tokens = _content_tokens(prev_norm)
        if cand_tokens and prev_tokens:
            shared = len(cand_tokens & prev_tokens)
            max_overlap = shared / max(len(cand_tokens), len(prev_tokens))
            min_overlap = shared / min(len(cand_tokens), len(prev_tokens))
            if max_overlap >= 0.55 or (min(len(cand_tokens), len(prev_tokens)) >= 4 and min_overlap >= 0.72):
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
