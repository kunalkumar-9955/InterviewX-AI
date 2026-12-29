import json
from typing import Any

from apps.evaluations.providers.base import (
    AIResponseValidationError,
    BaseEvaluationProvider,
)
from apps.evaluations.services.evaluation_validator import (
    REPORT_SYNTHESIS_AI_SCHEMA,
    validate_report_turn_references,
)
from apps.evaluations.services.evidence_extractor import is_evidence_grounded
from apps.interviews.models import InterviewSession

SYNTHESIS_SYSTEM_PROMPT = (
    "You are an expert hiring panel lead generating a grounded post-interview evaluation report "
    "and a practical, personalized learning plan for InterviewX AI.\n"
    "RULES:\n"
    "- Base every strength, weakness, next recommendation, and learning item STRICTLY on the evaluated turns.\n"
    "- Reference ONLY valid turn_number values from the provided turns.\n"
    "- Avoid generic statements like 'Improve technical skills'; cite exact concepts or gaps observed.\n"
    "- Include a concrete practice exercise, clear learning objectives, and verifiable success criteria "
    "for every learning_plan_items entry.\n"
    "- Return ONLY valid JSON matching the exact schema."
)


def synthesize_feedback_and_plan(
    session: InterviewSession,
    question_evals: list[dict[str, Any]],
    category_scores: dict[str, Any],
    overall_score: float | None,
    provider: BaseEvaluationProvider,
) -> dict[str, Any]:
    """Generate schema-validated, evidence-grounded executive feedback and raw learning items."""
    evaluated_answered = [q for q in question_evals if q["answer_status"] != "unanswered"]
    if not evaluated_answered:
        return {
            "executive_summary": (
                "No candidate answers were available for automated evaluation. "
                "Complete at least one interview turn to unlock detailed AI scoring and feedback."
            ),
            "strengths": [],
            "improvement_areas": [],
            "next_interview_recommendations": [
                f"Complete a full {session.interview_type} practice session for {session.target_role} so answers can be evaluated."
            ],
            "learning_plan_items": [],
        }

    answers_by_turn = {q["turn_number"]: q["candidate_answer"] for q in evaluated_answered}
    valid_turn_numbers = set(answers_by_turn.keys())

    compact_turns = [
        {
            "turn_number": q["turn_number"],
            "question_type": q["question_type"],
            "topic": q["topic"] or "General",
            "question_text": q["question_text"][:260],
            "answer_status": q["answer_status"],
            "overall_question_score": q["overall_question_score"],
            "strengths": q["strengths"][:3],
            "weaknesses": q["weaknesses"][:3],
            "factual_errors": q["factual_errors"][:2],
            "missing_concepts": q["missing_concepts"][:4],
            "recommended_topics": q["recommended_topics"][:3],
            "evidence": q["evidence"][:2],
        }
        for q in evaluated_answered
    ]

    user_prompt = (
        f"SESSION CONTEXT:\n"
        f"- Target Role: {session.target_role} ({session.experience_level})\n"
        f"- Interview Type: {session.interview_type}\n"
        f"- Calculated Overall Score (estimate): {overall_score}\n"
        f"- Category Breakdown: {json.dumps({k: {'score': v['score'], 'weight': v['weight']} for k, v in category_scores.items()}, ensure_ascii=False)}\n\n"
        f"VALID TURN NUMBERS: {sorted(valid_turn_numbers)}\n\n"
        f"EVALUATED QUESTION SUMMARIES:\n{json.dumps(compact_turns, ensure_ascii=False)}"
    )

    last_err: Exception | None = None
    validated: dict[str, Any] | None = None
    for attempt in range(2):
        try:
            raw_ai = provider.evaluate_json(
                system_prompt=SYNTHESIS_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                json_schema=REPORT_SYNTHESIS_AI_SCHEMA,
                temperature=0.15 if attempt == 0 else 0.0,
                max_tokens=1600,
            )
            validated = validate_report_turn_references(raw_ai, valid_turn_numbers)
            break
        except AIResponseValidationError as exc:
            last_err = exc

    if validated is None:
        raise last_err or AIResponseValidationError("Failed to synthesize evaluation report.")

    # Verify evidence references match the actual turn answer where provided
    clean_strengths = []
    for item in validated.get("strengths") or []:
        tnum = item["turn_number"]
        ev = str(item.get("evidence") or "").strip()
        ans = answers_by_turn.get(tnum, "")
        if ev and not is_evidence_grounded(ans, ev):
            fallback_ev = next(
                (e for q in evaluated_answered if q["turn_number"] == tnum for e in q["evidence"]),
                "",
            )
            ev = fallback_ev
        clean_strengths.append(
            {
                "title": str(item["title"]).strip(),
                "detail": str(item["detail"]).strip(),
                "turn_number": tnum,
                "evidence": ev,
            }
        )

    clean_improvements = []
    for item in validated.get("improvement_areas") or []:
        tnum = item["turn_number"]
        ev = str(item.get("evidence") or "").strip()
        ans = answers_by_turn.get(tnum, "")
        if ev and not is_evidence_grounded(ans, ev):
            ev = ""
        clean_improvements.append(
            {
                "title": str(item["title"]).strip(),
                "detail": str(item["detail"]).strip(),
                "why_it_matters": str(item["why_it_matters"]).strip(),
                "turn_number": tnum,
                "evidence": ev,
            }
        )

    return {
        "executive_summary": str(validated["executive_summary"]).strip(),
        "strengths": clean_strengths[:6],
        "improvement_areas": clean_improvements[:6],
        "next_interview_recommendations": [
            str(r).strip()
            for r in (validated.get("next_interview_recommendations") or [])
            if str(r).strip()
        ][:5],
        "learning_plan_items": validated.get("learning_plan_items") or [],
    }
