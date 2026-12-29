from dataclasses import dataclass
from typing import Any

DIMENSION_LABELS: dict[str, str] = {
    "technical_accuracy": "Technical Accuracy",
    "conceptual_understanding": "Conceptual Understanding",
    "problem_solving": "Problem Solving",
    "practical_knowledge": "Practical Knowledge",
    "communication": "Communication",
    "answer_relevance": "Answer Relevance",
}

DIMENSION_KEYS: tuple[str, ...] = tuple(DIMENSION_LABELS.keys())

DEFAULT_RUBRICS: dict[str, dict[str, Any]] = {
    "technical": {
        "rubric_version": "v1-technical",
        "description": "Weighted technical rubric emphasizing correctness, depth, and problem solving.",
        "weights": {
            "technical_accuracy": 30.0,
            "conceptual_understanding": 20.0,
            "problem_solving": 20.0,
            "practical_knowledge": 15.0,
            "communication": 10.0,
            "answer_relevance": 5.0,
        },
    },
    "hr": {
        "rubric_version": "v1-hr",
        "description": "HR rubric prioritizing answer relevance, communication clarity, and practical fit.",
        "weights": {
            "technical_accuracy": 0.0,
            "conceptual_understanding": 10.0,
            "problem_solving": 10.0,
            "practical_knowledge": 20.0,
            "communication": 30.0,
            "answer_relevance": 30.0,
        },
    },
    "behavioral": {
        "rubric_version": "v1-behavioral",
        "description": "Behavioral rubric focusing on situational problem solving (STAR), communication, and relevance.",
        "weights": {
            "technical_accuracy": 0.0,
            "conceptual_understanding": 0.0,
            "problem_solving": 30.0,
            "practical_knowledge": 20.0,
            "communication": 25.0,
            "answer_relevance": 25.0,
        },
    },
    "mixed": {
        "rubric_version": "v1-mixed",
        "description": "Balanced rubric covering technical depth, practical execution, and behavioral clarity.",
        "weights": {
            "technical_accuracy": 25.0,
            "conceptual_understanding": 20.0,
            "problem_solving": 20.0,
            "practical_knowledge": 15.0,
            "communication": 10.0,
            "answer_relevance": 10.0,
        },
    },
}


class ScoringValidationError(ValueError):
    """Raised when scoring weights or scores fail domain validation."""


@dataclass(frozen=True)
class RubricConfig:
    rubric_version: str
    interview_type: str
    description: str
    weights: dict[str, float]


def validate_rubric_weights(weights: dict[str, float]) -> dict[str, float]:
    """Validate that rubric keys are recognized, non-negative, and sum to 100.0."""
    if not isinstance(weights, dict):
        raise ScoringValidationError("Rubric weights must be a mapping.")
    normalized: dict[str, float] = {}
    for key in DIMENSION_KEYS:
        raw = weights.get(key, 0.0)
        if isinstance(raw, bool) or not isinstance(raw, (int, float)):
            raise ScoringValidationError(f"Weight for '{key}' must be numeric.")
        val = float(raw)
        if val < 0.0 or val > 100.0:
            raise ScoringValidationError(f"Weight for '{key}' must be between 0 and 100.")
        normalized[key] = round(val, 2)

    unknown = set(weights.keys()) - set(DIMENSION_KEYS)
    if unknown:
        raise ScoringValidationError(f"Unknown scoring dimensions: {sorted(unknown)}")

    total = round(sum(normalized.values()), 2)
    if abs(total - 100.0) > 0.01:
        raise ScoringValidationError(f"Rubric weights must sum to 100 (got {total}).")
    return normalized


def get_rubric_for_interview_type(
    interview_type: str, custom_weights: dict[str, float] | None = None
) -> RubricConfig:
    """Resolve and validate the rubric config for an interview type."""
    key = (interview_type or "mixed").strip().lower()
    preset = DEFAULT_RUBRICS.get(key, DEFAULT_RUBRICS["mixed"])
    preset_weights = validate_rubric_weights(preset["weights"])
    weights = validate_rubric_weights(custom_weights) if custom_weights is not None else preset_weights
    is_custom = custom_weights is not None and weights != preset_weights
    version = f"v1-{key}-custom" if is_custom else preset["rubric_version"]
    return RubricConfig(
        rubric_version=version,
        interview_type=key,
        description=preset["description"],
        weights=weights,
    )


def applicable_dimensions_for_turn(
    rubric: RubricConfig, question_type: str
) -> dict[str, bool]:
    """Determine which evaluation dimensions apply to a given question turn."""
    qtype = (question_type or "technical").strip().lower()
    applicable: dict[str, bool] = {}
    for dim in DIMENSION_KEYS:
        base_active = rubric.weights.get(dim, 0.0) > 0.0
        if not base_active:
            applicable[dim] = False
            continue
        if qtype in {"hr", "behavioral", "opening"} and dim == "technical_accuracy":
            applicable[dim] = False
        elif qtype == "behavioral" and dim == "conceptual_understanding" and rubric.interview_type == "mixed":
            applicable[dim] = False
        else:
            applicable[dim] = True
    return applicable


def compute_question_score(
    dimension_scores: dict[str, dict[str, Any]],
    rubric: RubricConfig,
) -> float | None:
    """Deterministically compute a 0-100 question score from validated dimension scores."""
    weighted_sum = 0.0
    total_weight = 0.0

    for dim in DIMENSION_KEYS:
        entry = dimension_scores.get(dim) or {}
        if not entry.get("applicable", False):
            continue
        raw_score = entry.get("score")
        if raw_score is None:
            continue
        if isinstance(raw_score, bool) or not isinstance(raw_score, (int, float)):
            raise ScoringValidationError(f"Dimension '{dim}' score must be numeric.")
        score_val = float(raw_score)
        if score_val < 0.0 or score_val > 100.0:
            raise ScoringValidationError(f"Dimension '{dim}' score out of range [0, 100]: {score_val}")
        w = rubric.weights.get(dim, 0.0)
        if w <= 0.0:
            continue
        weighted_sum += score_val * w
        total_weight += w

    if total_weight <= 0.0:
        return None
    return round(weighted_sum / total_weight, 1)


def aggregate_evaluation_scores(
    question_score_records: list[dict[str, Any]],
    rubric: RubricConfig,
) -> tuple[float | None, dict[str, dict[str, Any]], float | None]:
    """Deterministically compute category averages and overall score from question evaluations.

    Never accepts an unverified LLM overall score. Supports N/A dimensions cleanly.
    """
    dim_buckets: dict[str, list[float]] = {dim: [] for dim in DIMENSION_KEYS}
    dim_reasons: dict[str, list[str]] = {dim: [] for dim in DIMENSION_KEYS}
    confidences: list[float] = []

    for rec in question_score_records:
        if rec.get("answer_status") == "unanswered":
            continue
        conf = rec.get("confidence")
        if isinstance(conf, (int, float)) and not isinstance(conf, bool):
            confidences.append(max(0.0, min(1.0, float(conf))))

        scores_map = rec.get("scores") or {}
        for dim in DIMENSION_KEYS:
            entry = scores_map.get(dim) or {}
            if not entry.get("applicable", False):
                continue
            val = entry.get("score")
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                dim_buckets[dim].append(max(0.0, min(100.0, float(val))))
                reason = str(entry.get("reason") or "").strip()
                if reason:
                    dim_reasons[dim].append(reason)

    category_scores: dict[str, dict[str, Any]] = {}
    overall_weighted_sum = 0.0
    overall_weight_total = 0.0

    for dim in DIMENSION_KEYS:
        weight = rubric.weights.get(dim, 0.0)
        vals = dim_buckets[dim]
        if weight <= 0.0 or not vals:
            category_scores[dim] = {
                "label": DIMENSION_LABELS[dim],
                "score": None,
                "weight": weight,
                "applicable": False,
                "evaluated_turns": 0,
                "rationale": (
                    "Not weighted for this interview type."
                    if weight <= 0.0
                    else "Not evaluated across answered turns."
                ),
            }
            continue

        avg = round(sum(vals) / len(vals), 1)
        overall_weighted_sum += avg * weight
        overall_weight_total += weight
        category_scores[dim] = {
            "label": DIMENSION_LABELS[dim],
            "score": avg,
            "weight": weight,
            "applicable": True,
            "evaluated_turns": len(vals),
            "rationale": " ".join(dim_reasons[dim][:2]) or f"Averaged across {len(vals)} evaluated turn(s).",
        }

    overall_score = (
        round(overall_weighted_sum / overall_weight_total, 1)
        if overall_weight_total > 0.0
        else None
    )
    avg_confidence = (
        round(sum(confidences) / len(confidences), 2) if confidences else None
    )
    return overall_score, category_scores, avg_confidence
