import json
from typing import Any

from apps.interviews.models import InterviewSession
from apps.resumes.services.ai_provider import (
    AIProviderUnavailableError,
    AIResponseValidationError,
    BaseAIProvider,
    get_ai_provider,
)

POST_INTERVIEW_EVALUATION_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "overall_summary",
        "strengths",
        "areas_for_improvement",
        "technical_depth_summary",
        "communication_summary",
        "recommended_next_topics",
        "evidence_highlights",
    ],
    "properties": {
        "overall_summary": {"type": "string", "minLength": 1},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "areas_for_improvement": {"type": "array", "items": {"type": "string"}},
        "technical_depth_summary": {"type": "string", "minLength": 1},
        "communication_summary": {"type": "string", "minLength": 1},
        "recommended_next_topics": {"type": "array", "items": {"type": "string"}},
        "evidence_highlights": {"type": "array", "items": {"type": "string"}},
    },
}

EVALUATOR_SYSTEM_PROMPT = (
    "You are a senior hiring panel reviewer generating a post-interview preparation summary.\n"
    "Base your evaluation STRICTLY on the recorded turn assessments, candidate evidence, and topics covered. "
    "Do NOT invent facts or experience. Return ONLY valid JSON matching the schema."
)


def _deterministic_fallback_summary(session: InterviewSession) -> dict[str, Any]:
    turns = list(session.turns.order_by("turn_number"))
    answered_turns = [t for t in turns if t.candidate_answer.strip()]
    evidence_items: list[str] = []
    notes: list[str] = []

    for turn in answered_turns:
        for ev in turn.evidence or []:
            if isinstance(ev, str) and ev.strip():
                evidence_items.append(ev.strip())
        assessment = turn.internal_assessment or {}
        if assessment.get("notes"):
            notes.append(str(assessment["notes"]).strip())

    if not answered_turns:
        return {
            "overall_summary": "The interview ended before any candidate responses were recorded.",
            "strengths": [],
            "areas_for_improvement": ["Complete at least a few interview turns for detailed feedback."],
            "technical_depth_summary": "No answers submitted for technical assessment.",
            "communication_summary": "No answers submitted for communication assessment.",
            "recommended_next_topics": list(session.topics_remaining or [])[:4],
            "evidence_highlights": [],
        }

    return {
        "overall_summary": (
            f"Completed {len(answered_turns)} question(s) for {session.target_role} "
            f"({session.interview_type} interview). "
            + (" ".join(notes[:3]) if notes else "")
        ).strip(),
        "strengths": evidence_items[:4],
        "areas_for_improvement": [
            f"Continue deepening practical explanations for: {', '.join((session.topics_remaining or [])[:3])}."
        ]
        if session.topics_remaining
        else ["Continue practicing concise, example-backed answers."],
        "technical_depth_summary": " ".join(notes[:2]) or "Derived from recorded session turns.",
        "communication_summary": f"Candidate responded across {len(answered_turns)} turn(s).",
        "recommended_next_topics": list(session.topics_remaining or [])[:4],
        "evidence_highlights": evidence_items[:5],
    }


def generate_post_interview_evaluation(
    session: InterviewSession,
    provider: BaseAIProvider | None = None,
) -> dict[str, Any]:
    """Generate a grounded post-interview evaluation summary from recorded turns."""
    turns = list(session.turns.order_by("turn_number"))
    answered_turns = [t for t in turns if t.candidate_answer.strip()]
    if not answered_turns:
        return _deterministic_fallback_summary(session)

    turn_records = [
        {
            "turn_number": t.turn_number,
            "topic": t.topic,
            "question_type": t.question_type,
            "difficulty": t.difficulty,
            "internal_assessment": t.internal_assessment,
            "evidence": t.evidence,
        }
        for t in answered_turns
    ]

    ai_provider = provider or get_ai_provider()
    user_prompt = (
        f"SESSION:\n"
        f"- Target Role: {session.target_role} ({session.experience_level})\n"
        f"- Interview Type: {session.interview_type}\n"
        f"- Persona: {session.persona}\n"
        f"- Topics Covered: {json.dumps(session.topics_covered)}\n"
        f"- Topics Remaining: {json.dumps(session.topics_remaining)}\n"
        f"- Conversation Summary: {session.conversation_summary}\n\n"
        f"RECORDED TURN ASSESSMENTS & EVIDENCE:\n{json.dumps(turn_records, ensure_ascii=False)}"
    )

    try:
        return ai_provider.chat_json(
            system_prompt=EVALUATOR_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_schema=POST_INTERVIEW_EVALUATION_SCHEMA,
            temperature=0.2,
        )
    except (AIProviderUnavailableError, AIResponseValidationError):
        return _deterministic_fallback_summary(session)
