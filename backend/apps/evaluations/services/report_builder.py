from collections import Counter
from typing import Any

from apps.evaluations.models import InterviewEvaluation
from apps.evaluations.services.scoring_engine import DIMENSION_LABELS


def build_historical_performance_summary(
    user,
    rubric_version: str | None = None,
) -> dict[str, Any]:
    """Compare only completed evaluations sharing a compatible rubric_version.

    Never infers trends from a single interview or incompatible rubrics.
    """
    qs = (
        InterviewEvaluation.objects.filter(
            user=user,
            status=InterviewEvaluation.Status.COMPLETED,
        )
        .exclude(overall_score__isnull=True)
        .select_related("interview_session")
        .order_by("completed_at", "created_at")
    )
    all_completed = list(qs)
    if not all_completed:
        return {
            "total_completed_evaluations": 0,
            "comparable_rubric_version": rubric_version,
            "comparable_count": 0,
            "trend_available": False,
            "trend_note": "Complete at least two evaluations with matching rubrics to unlock trend analysis.",
            "latest_overall_score": None,
            "score_delta": None,
            "average_score": None,
            "category_trends": [],
            "repeated_weaknesses": [],
            "recommended_future_focus": [],
            "timeline": [],
        }

    target_rubric = rubric_version or all_completed[-1].rubric_version
    comparable = [ev for ev in all_completed if ev.rubric_version == target_rubric]

    timeline = [
        {
            "evaluation_id": str(ev.id),
            "session_id": str(ev.interview_session_id),
            "target_role": ev.interview_session.target_role,
            "interview_type": ev.interview_session.interview_type,
            "rubric_version": ev.rubric_version,
            "overall_score": ev.overall_score,
            "completed_at": ev.completed_at.isoformat() if ev.completed_at else ev.created_at.isoformat(),
        }
        for ev in all_completed
    ]

    weakness_counter: Counter[str] = Counter()
    focus_counter: Counter[str] = Counter()
    for ev in comparable:
        for area in ev.improvement_areas or []:
            title = str(area.get("title") or "").strip()
            if title:
                weakness_counter[title] += 1
        plan = getattr(ev, "improvement_plan", None)
        if plan is not None:
            for focus in plan.recommended_focus or []:
                f = str(focus).strip()
                if f:
                    focus_counter[f] += 1

    repeated_weaknesses = [
        {"title": title, "occurrences": count}
        for title, count in weakness_counter.most_common(5)
        if count >= 2 or len(comparable) == 1
    ]
    recommended_future_focus = [topic for topic, _ in focus_counter.most_common(4)]

    if len(comparable) < 2:
        latest_score = comparable[-1].overall_score if comparable else None
        return {
            "total_completed_evaluations": len(all_completed),
            "comparable_rubric_version": target_rubric,
            "comparable_count": len(comparable),
            "trend_available": False,
            "trend_note": (
                f"Only {len(comparable)} completed evaluation under rubric '{target_rubric}'. "
                "Complete another compatible interview before comparing trends."
            ),
            "latest_overall_score": latest_score,
            "score_delta": None,
            "average_score": latest_score,
            "category_trends": [],
            "repeated_weaknesses": repeated_weaknesses,
            "recommended_future_focus": recommended_future_focus,
            "timeline": timeline,
        }

    first_eval = comparable[0]
    prev_eval = comparable[-2]
    latest_eval = comparable[-1]
    scores = [float(ev.overall_score) for ev in comparable if ev.overall_score is not None]
    avg_score = round(sum(scores) / len(scores), 1) if scores else None
    delta_from_prev = round(float(latest_eval.overall_score) - float(prev_eval.overall_score), 1)

    category_trends = []
    for dim, label in DIMENSION_LABELS.items():
        latest_entry = (latest_eval.category_scores or {}).get(dim) or {}
        prev_entry = (prev_eval.category_scores or {}).get(dim) or {}
        first_entry = (first_eval.category_scores or {}).get(dim) or {}
        if not latest_entry.get("applicable") or latest_entry.get("score") is None:
            continue
        latest_val = float(latest_entry["score"])
        prev_val = float(prev_entry["score"]) if prev_entry.get("score") is not None else None
        first_val = float(first_entry["score"]) if first_entry.get("score") is not None else None
        category_trends.append(
            {
                "dimension": dim,
                "label": label,
                "latest_score": latest_val,
                "previous_score": prev_val,
                "delta_from_previous": (
                    round(latest_val - prev_val, 1) if prev_val is not None else None
                ),
                "delta_from_first": (
                    round(latest_val - first_val, 1) if first_val is not None else None
                ),
            }
        )

    return {
        "total_completed_evaluations": len(all_completed),
        "comparable_rubric_version": target_rubric,
        "comparable_count": len(comparable),
        "trend_available": True,
        "trend_note": f"Compared across {len(comparable)} evaluations sharing rubric '{target_rubric}'.",
        "latest_overall_score": latest_eval.overall_score,
        "score_delta": delta_from_prev,
        "average_score": avg_score,
        "category_trends": category_trends,
        "repeated_weaknesses": repeated_weaknesses,
        "recommended_future_focus": recommended_future_focus,
        "timeline": timeline,
    }
