from typing import Any

from apps.evaluations.providers.base import AIResponseValidationError
from apps.evaluations.services.scoring_engine import DIMENSION_KEYS

DIMENSION_ENTRY_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["score", "applicable", "reason"],
    "properties": {
        "score": {"type": ["integer", "null"], "minimum": 0, "maximum": 100},
        "applicable": {"type": "boolean"},
        "reason": {"type": "string", "minLength": 1},
    },
}

QUESTION_EVALUATION_AI_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "dimension_scores",
        "strengths",
        "weaknesses",
        "factual_errors",
        "missing_concepts",
        "suggested_answer",
        "recommended_topics",
        "evidence_quotes",
        "confidence",
        "is_uncertain",
        "uncertainty_reason",
    ],
    "properties": {
        "dimension_scores": {
            "type": "object",
            "additionalProperties": False,
            "required": list(DIMENSION_KEYS),
            "properties": {dim: DIMENSION_ENTRY_SCHEMA for dim in DIMENSION_KEYS},
        },
        "strengths": {"type": "array", "items": {"type": "string"}},
        "weaknesses": {"type": "array", "items": {"type": "string"}},
        "factual_errors": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["claim", "correction"],
                "properties": {
                    "claim": {"type": "string", "minLength": 1},
                    "correction": {"type": "string", "minLength": 1},
                },
            },
        },
        "missing_concepts": {"type": "array", "items": {"type": "string"}},
        "suggested_answer": {"type": "string", "minLength": 1},
        "recommended_topics": {"type": "array", "items": {"type": "string"}},
        "evidence_quotes": {"type": "array", "items": {"type": "string"}},
        "confidence": {"type": "number", "minimum": 0.0, "maximum": 1.0},
        "is_uncertain": {"type": "boolean"},
        "uncertainty_reason": {"type": "string"},
    },
}

REPORT_SYNTHESIS_AI_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "executive_summary",
        "strengths",
        "improvement_areas",
        "next_interview_recommendations",
        "learning_plan_items",
    ],
    "properties": {
        "executive_summary": {"type": "string", "minLength": 1},
        "strengths": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["title", "detail", "turn_number", "evidence"],
                "properties": {
                    "title": {"type": "string", "minLength": 1},
                    "detail": {"type": "string", "minLength": 1},
                    "turn_number": {"type": "integer", "minimum": 1},
                    "evidence": {"type": "string"},
                },
            },
        },
        "improvement_areas": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["title", "detail", "why_it_matters", "turn_number", "evidence"],
                "properties": {
                    "title": {"type": "string", "minLength": 1},
                    "detail": {"type": "string", "minLength": 1},
                    "why_it_matters": {"type": "string", "minLength": 1},
                    "turn_number": {"type": "integer", "minimum": 1},
                    "evidence": {"type": "string"},
                },
            },
        },
        "next_interview_recommendations": {
            "type": "array",
            "items": {"type": "string"},
        },
        "learning_plan_items": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "topic",
                    "reason",
                    "related_question",
                    "turn_number",
                    "observed_weakness",
                    "learning_objectives",
                    "study_activity",
                    "practice_exercise",
                    "priority",
                    "estimated_minutes",
                    "success_criteria",
                ],
                "properties": {
                    "topic": {"type": "string", "minLength": 1},
                    "reason": {"type": "string", "minLength": 1},
                    "related_question": {"type": "string", "minLength": 1},
                    "turn_number": {"type": "integer", "minimum": 1},
                    "observed_weakness": {"type": "string", "minLength": 1},
                    "learning_objectives": {"type": "array", "items": {"type": "string"}},
                    "study_activity": {"type": "string", "minLength": 1},
                    "practice_exercise": {"type": "string", "minLength": 1},
                    "priority": {"type": "string", "enum": ["high", "medium", "low"]},
                    "estimated_minutes": {"type": "integer", "minimum": 5, "maximum": 360},
                    "success_criteria": {"type": "string", "minLength": 1},
                },
            },
        },
    },
}


def validate_question_eval_references(
    payload: dict[str, Any],
    applicable_map: dict[str, bool],
) -> dict[str, Any]:
    """Validate applicable dimensions and clamp/enforce scoring constraints."""
    dim_scores = payload.get("dimension_scores")
    if not isinstance(dim_scores, dict):
        raise AIResponseValidationError("Missing dimension_scores object.")

    normalized_scores: dict[str, dict[str, Any]] = {}
    for dim in DIMENSION_KEYS:
        raw = dim_scores.get(dim)
        if not isinstance(raw, dict):
            raise AIResponseValidationError(f"Missing dimension '{dim}'.")
        is_app = bool(applicable_map.get(dim, False))
        if not is_app:
            normalized_scores[dim] = {
                "score": None,
                "applicable": False,
                "reason": "Not applicable for this question type or rubric.",
            }
            continue

        val = raw.get("score")
        if val is None or isinstance(val, bool) or not isinstance(val, (int, float)):
            raise AIResponseValidationError(f"Applicable dimension '{dim}' must have a numeric score.")
        fval = round(float(val), 1)
        if fval < 0.0 or fval > 100.0:
            raise AIResponseValidationError(f"Score for '{dim}' must be in [0, 100].")
        normalized_scores[dim] = {
            "score": fval,
            "applicable": True,
            "reason": str(raw.get("reason") or "Evaluated against question criteria.").strip(),
        }

    payload["dimension_scores"] = normalized_scores
    return payload


def validate_report_turn_references(
    payload: dict[str, Any], valid_turn_numbers: set[int]
) -> dict[str, Any]:
    """Reject or filter hallucinated turn numbers from synthesized feedback and plans."""
    if not valid_turn_numbers:
        return payload

    for item in payload.get("strengths") or []:
        if item.get("turn_number") not in valid_turn_numbers:
            raise AIResponseValidationError("Evaluation referenced an invalid turn number in strengths.")

    for item in payload.get("improvement_areas") or []:
        if item.get("turn_number") not in valid_turn_numbers:
            raise AIResponseValidationError(
                "Evaluation referenced an invalid turn number in improvement_areas."
            )

    for item in payload.get("learning_plan_items") or []:
        if item.get("turn_number") not in valid_turn_numbers:
            raise AIResponseValidationError(
                "Learning plan item referenced an invalid turn number."
            )

    return payload
