from typing import Any

from apps.interviews.models import InterviewSession

ALLOWED_STATUS_TRANSITIONS: dict[str, set[str]] = {
    InterviewSession.Status.DRAFT: {
        InterviewSession.Status.ACTIVE,
        InterviewSession.Status.CANCELLED,
    },
    InterviewSession.Status.ACTIVE: {
        InterviewSession.Status.PAUSED,
        InterviewSession.Status.COMPLETED,
        InterviewSession.Status.CANCELLED,
    },
    InterviewSession.Status.PAUSED: {
        InterviewSession.Status.ACTIVE,
        InterviewSession.Status.COMPLETED,
        InterviewSession.Status.CANCELLED,
    },
    InterviewSession.Status.COMPLETED: set(),
    InterviewSession.Status.CANCELLED: set(),
}

DIFFICULTY_ORDER = ["easy", "medium", "hard"]


class InvalidStateTransitionError(Exception):
    """Raised when an interview session status transition is invalid."""


def validate_status_transition(current_status: str, target_status: str) -> None:
    allowed = ALLOWED_STATUS_TRANSITIONS.get(current_status, set())
    if target_status not in allowed:
        raise InvalidStateTransitionError(
            f"Cannot transition interview from '{current_status}' to '{target_status}'."
        )


def compute_max_questions(duration_minutes: int) -> int:
    """Map interview duration (10-60 mins) to a realistic question budget."""
    if duration_minutes <= 10:
        return 4
    if duration_minutes <= 20:
        return 6
    if duration_minutes <= 35:
        return 8
    if duration_minutes <= 50:
        return 10
    return 12


def build_initial_topics(
    interview_type: str,
    target_role: str,
    focus_topics: list[str],
    resume_profile_data: dict[str, Any] | None,
) -> list[str]:
    """Build an ordered deduplicated topic queue from user focus topics and resume facts."""
    topics: list[str] = []
    seen: set[str] = set()

    def _add(topic: str) -> None:
        cleaned = topic.strip()
        if not cleaned:
            return
        key = cleaned.lower()
        if key not in seen:
            seen.add(key)
            topics.append(cleaned[:100])

    for item in focus_topics or []:
        if isinstance(item, str):
            _add(item)

    if resume_profile_data:
        for proj in resume_profile_data.get("projects") or []:
            name = (proj or {}).get("project_name")
            if isinstance(name, str) and name.strip():
                _add(f"Project: {name.strip()}")

        skills = resume_profile_data.get("skills") or {}
        for bucket in ("programming_languages", "frameworks", "databases", "tools", "technical_skills"):
            for skill in (skills.get(bucket) or [])[:3]:
                if isinstance(skill, str):
                    _add(skill)

        for exp in (resume_profile_data.get("experience") or [])[:2]:
            company = (exp or {}).get("company")
            role = (exp or {}).get("job_title")
            if role and company:
                _add(f"{role} at {company}")
            elif role:
                _add(role)

    if interview_type in {"hr", "behavioral", "mixed"}:
        _add("Team collaboration & communication")
        _add("Problem-solving & ownership")
    if interview_type in {"technical", "mixed"}:
        _add(f"{target_role} core fundamentals")
        _add("Debugging & system trade-offs")

    if not topics:
        _add(f"{target_role} role alignment")

    return topics[:12]


def adjust_difficulty(current: str, adjustment: str) -> str:
    idx = DIFFICULTY_ORDER.index(current) if current in DIFFICULTY_ORDER else 1
    if adjustment == "increase":
        idx = min(len(DIFFICULTY_ORDER) - 1, idx + 1)
    elif adjustment == "decrease":
        idx = max(0, idx - 1)
    return DIFFICULTY_ORDER[idx]


def apply_turn_state_update(
    session: InterviewSession,
    *,
    covered_topic: str,
    next_topic: str,
    next_question: str,
    next_question_type: str,
    next_stage: str,
    difficulty_adjustment: str,
    response_type: str,
    summary_update: str,
) -> None:
    """Update InterviewSession state fields in place after a turn completes."""
    topics_covered = list(session.topics_covered or [])
    topics_remaining = list(session.topics_remaining or [])

    for topic_candidate in (session.current_topic, covered_topic):
        t = (topic_candidate or "").strip()
        if t and all(existing.lower() != t.lower() for existing in topics_covered):
            topics_covered.append(t)
        topics_remaining = [rem for rem in topics_remaining if rem.lower() != t.lower()]

    if next_question_type == "follow_up" or response_type in {"probe", "clarify", "challenge"}:
        if next_question_type in {"follow_up", "clarification"}:
            session.follow_up_count += 1
        else:
            session.follow_up_count = 0
    else:
        session.follow_up_count = 0

    session.topics_covered = topics_covered
    session.topics_remaining = topics_remaining
    session.current_difficulty = adjust_difficulty(session.current_difficulty, difficulty_adjustment)
    session.current_stage = next_stage
    session.current_topic = (next_topic or session.current_topic or "").strip()[:120]
    session.current_question = next_question
    session.current_question_type = next_question_type

    if summary_update:
        existing_summary = (session.conversation_summary or "").strip()
        combined = f"{existing_summary}\n{summary_update}".strip() if existing_summary else summary_update.strip()
        # Keep conversation summary bounded
        if len(combined) > 2000:
            combined = combined[-2000:]
        session.conversation_summary = combined
