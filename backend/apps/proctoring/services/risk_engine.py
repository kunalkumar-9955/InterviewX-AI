from dataclasses import dataclass
from typing import Any

from apps.proctoring.models import ProctoringEvent, ProctoringPolicy, ProctoringSession
from apps.proctoring.services.audio_monitor import AUDIO_EVENT_SPECS, SYSTEM_EVENT_SPECS
from apps.proctoring.services.browser_monitor import BROWSER_EVENT_SPECS
from apps.proctoring.services.face_monitor import VISION_EVENT_SPECS
from apps.proctoring.services.policy_seed import DEFAULT_EVENT_WEIGHTS, DEFAULT_WARNING_THRESHOLDS

ALL_EVENT_SPECS: dict[str, dict[str, str]] = {
    **BROWSER_EVENT_SPECS,
    **VISION_EVENT_SPECS,
    **AUDIO_EVENT_SPECS,
    **SYSTEM_EVENT_SPECS,
}

SENSITIVITY_MULTIPLIERS = {
    ProctoringPolicy.Sensitivity.LOW: 0.75,
    ProctoringPolicy.Sensitivity.BALANCED: 1.0,
    ProctoringPolicy.Sensitivity.STRICT: 1.25,
}


@dataclass(frozen=True)
class RiskCalculationResult:
    risk_score: float
    risk_level: str
    category_scores: dict[str, float]
    technical_issue_count: int
    behavioral_event_count: int
    independent_categories: list[str]
    needs_human_review: bool
    recommended_warning_level: str
    auto_pause_recommended: bool
    explanation: str
    disclaimer: str


def get_event_spec(event_type: str) -> dict[str, str] | None:
    return ALL_EVENT_SPECS.get(event_type)


def compute_event_weight(
    event: ProctoringEvent,
    weights_config: dict[str, Any],
    sensitivity: str,
) -> float:
    """Compute server-validated contribution of a single proctoring event."""
    if event.classification != ProctoringEvent.Classification.BEHAVIORAL:
        return 0.0
    if event.is_duplicate_suppressed:
        return 0.0
    if event.review_state == ProctoringEvent.EventReviewState.INVALID:
        return 0.0
    if event.verification_status == ProctoringEvent.VerificationStatus.UNAVAILABLE:
        return 0.0

    spec = weights_config.get(event.event_type) or DEFAULT_EVENT_WEIGHTS.get(event.event_type) or {}
    base_weight = float(spec.get("weight", 0.0))
    if base_weight <= 0.0:
        return 0.0

    confidence_factor = max(0.25, min(1.0, float(event.confidence or 0.0)))
    verification_factor = (
        0.55
        if event.verification_status == ProctoringEvent.VerificationStatus.UNCERTAIN
        else 1.0
    )
    duration_sec = max(0.0, float(event.duration_ms or 0) / 1000.0)
    # Cap duration multiplier so one sustained event never alone forces maximum risk
    duration_factor = 1.0 + min(0.5, duration_sec / 20.0)
    sensitivity_factor = SENSITIVITY_MULTIPLIERS.get(sensitivity, 1.0)

    return round(
        base_weight
        * confidence_factor
        * verification_factor
        * duration_factor
        * sensitivity_factor,
        2,
    )


def recalculate_session_risk(session: ProctoringSession) -> RiskCalculationResult:
    """Deterministically recompute session risk from all persisted validated events."""
    config = session.monitoring_config or {}
    weights_config = config.get("event_weights") or DEFAULT_EVENT_WEIGHTS
    thresholds = config.get("warning_thresholds") or DEFAULT_WARNING_THRESHOLDS
    sensitivity = config.get("sensitivity") or session.policy.sensitivity

    events = list(session.events.all().order_by("sequence_number", "occurred_at"))
    category_scores: dict[str, float] = {"browser": 0.0, "vision": 0.0, "audio": 0.0}
    technical_issue_count = 0
    behavioral_event_count = 0
    high_conf_categories: set[str] = set()
    contributing_factors: list[dict[str, Any]] = []

    raw_total = 0.0
    for ev in events:
        if ev.classification == ProctoringEvent.Classification.TECHNICAL:
            technical_issue_count += 1
            continue

        weight = compute_event_weight(ev, weights_config, sensitivity)
        if ev.weight_applied != weight:
            ev.weight_applied = weight
            ev.save(update_fields=["weight_applied", "updated_at"])

        if (
            ev.classification == ProctoringEvent.Classification.BEHAVIORAL
            and not ev.is_duplicate_suppressed
            and ev.review_state != ProctoringEvent.EventReviewState.INVALID
        ):
            behavioral_event_count += 1
            if ev.confidence >= 0.7 and ev.category in category_scores:
                high_conf_categories.add(ev.category)

        if weight > 0.0:
            raw_total += weight
            if ev.category in category_scores:
                category_scores[ev.category] = round(category_scores[ev.category] + weight, 2)
            contributing_factors.append(
                {
                    "event_type": ev.event_type,
                    "category": ev.category,
                    "weight": weight,
                    "confidence": ev.confidence,
                    "duration_ms": ev.duration_ms,
                }
            )

    risk_score = round(min(100.0, raw_total), 2)
    independent_cats = sorted(high_conf_categories)

    # Multi-signal corroboration factor: one category alone caps below instant human_review unless extreme
    min_cats_for_review = int(thresholds.get("independent_categories_for_review", 2))
    high_review_score = float(thresholds.get("high_review_score", 50.0))
    elevated_score = float(thresholds.get("elevated_score", 25.0))
    first_warning_score = float(thresholds.get("first_warning_score", 8.0))

    needs_human_review = (
        risk_score >= high_review_score and len(independent_cats) >= min_cats_for_review
    ) or (risk_score >= 70.0)

    if needs_human_review:
        risk_level = ProctoringSession.RiskLevel.NEEDS_HUMAN_REVIEW
    elif risk_score >= 65.0:
        risk_level = ProctoringSession.RiskLevel.HIGH
    elif risk_score >= elevated_score:
        risk_level = ProctoringSession.RiskLevel.ELEVATED
    elif risk_score >= first_warning_score:
        risk_level = ProctoringSession.RiskLevel.MODERATE
    else:
        risk_level = ProctoringSession.RiskLevel.LOW

    if needs_human_review:
        recommended_warning = "human_review"
    elif behavioral_event_count >= 2 or risk_score >= elevated_score:
        recommended_warning = "elevated"
    elif behavioral_event_count == 1 or risk_score >= first_warning_score:
        recommended_warning = "gentle"
    else:
        recommended_warning = ""

    auto_pause = bool(
        config.get("auto_pause_on_high_risk", session.policy.auto_pause_on_high_risk)
        and needs_human_review
    )

    if behavioral_event_count == 0 and technical_issue_count == 0:
        explanation = "No integrity or technical anomalies recorded."
    elif behavioral_event_count == 0:
        explanation = (
            f"{technical_issue_count} technical event(s) recorded without behavioral indicators "
            "(technical failures carry zero misconduct weight)."
        )
    else:
        explanation = (
            f"Server risk index {risk_score}/100 derived from {behavioral_event_count} behavioral "
            f"indicator(s) across {len(independent_cats)} independent channel(s); "
            f"{technical_issue_count} technical event(s) excluded from risk penalty."
        )

    return RiskCalculationResult(
        risk_score=risk_score,
        risk_level=risk_level,
        category_scores=category_scores,
        technical_issue_count=technical_issue_count,
        behavioral_event_count=behavioral_event_count,
        independent_categories=independent_cats,
        needs_human_review=needs_human_review,
        recommended_warning_level=recommended_warning,
        auto_pause_recommended=auto_pause,
        explanation=explanation,
        disclaimer=(
            "Risk index summarizes automated telemetry signals for human review. "
            "It is not a probability of cheating and never triggers automatic disqualification."
        ),
    )
