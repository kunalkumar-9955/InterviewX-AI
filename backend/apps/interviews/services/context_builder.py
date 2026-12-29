import json
import re
from typing import Any

from apps.interviews.models import InterviewSession
from apps.resumes.services.ai_provider import EMAIL_REDACT_RE, PHONE_REDACT_RE

MAX_RECENT_TURNS = 3
MAX_ANSWER_CHARS = 1800
MAX_RESUME_SUMMARY_CHARS = 2400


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


def build_candidate_profile_context(session: InterviewSession) -> dict[str, Any]:
    """Return safe, PII-minimized candidate profile context from user + profile + optional resume."""
    user = getattr(session, "user", None)
    user_full_name = sanitize_untrusted_text(getattr(user, "full_name", "") or "", 100)
    user_profile = getattr(user, "profile", None) if user is not None else None

    ctx: dict[str, Any] = {}
    if user_full_name:
        ctx["candidate_name"] = user_full_name
        ctx["candidate_first_name"] = user_full_name.split()[0]

    if user_profile is not None:
        role = sanitize_untrusted_text(getattr(user_profile, "current_role", "") or "", 120)
        edu = sanitize_untrusted_text(getattr(user_profile, "education", "") or "", 160)
        if role:
            ctx["current_role"] = role
        if edu:
            ctx["profile_education"] = edu

    resume = session.resume
    profile = getattr(resume, "extracted_profile", None) if resume is not None else None
    if profile is not None:
        personal = profile.personal_info or {}
        if not ctx.get("candidate_first_name") and personal.get("full_name"):
            r_name = sanitize_untrusted_text(str(personal.get("full_name")), 100)
            if r_name:
                ctx["candidate_name"] = r_name
                ctx["candidate_first_name"] = r_name.split()[0]

        ctx["resume"] = {
            "education": (profile.education or [])[:2],
            "skills": profile.skills or {},
            "experience": (profile.experience or [])[:3],
            "projects": (profile.projects or [])[:3],
            "certifications": (profile.certifications or [])[:3],
        }
        serialized = json.dumps(ctx, ensure_ascii=False)
        if len(serialized) > MAX_RESUME_SUMMARY_CHARS:
            ctx["resume"]["experience"] = (profile.experience or [])[:2]
            ctx["resume"]["projects"] = (profile.projects or [])[:2]

    return ctx


def build_resume_context(session: InterviewSession) -> dict[str, Any] | None:
    """Compatibility wrapper returning compact candidate + resume context if resume attached."""
    ctx = build_candidate_profile_context(session)
    if "resume" not in ctx:
        return None
    return ctx


def build_recent_turns_context(session: InterviewSession) -> tuple[list[str], list[dict[str, Any]]]:
    """Return prior questions once and compact recent Q/A summaries without redundant duplication."""
    turns = list(session.turns.order_by("turn_number"))
    previous_questions = [t.question_text.strip() for t in turns if t.question_text]

    recent = turns[-MAX_RECENT_TURNS:]
    recent_context = []
    for turn in recent:
        entry: dict[str, Any] = {
            "turn": turn.turn_number,
            "topic": turn.topic,
        }
        if turn.candidate_answer:
            entry["answer"] = sanitize_untrusted_text(turn.candidate_answer, 800)
        if turn.response_type:
            entry["reaction_type"] = turn.response_type
        if turn.spoken_response:
            entry["reaction"] = turn.spoken_response[:220]
        recent_context.append(entry)

    return previous_questions, recent_context
