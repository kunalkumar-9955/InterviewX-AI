from typing import Any

from apps.evaluations.models import InterviewEvaluation
from apps.placements.models import (
    Company,
    PlacementDrive,
    PlacementFinalReport,
    PlacementRound,
)
from apps.placements.services.schedule_service import is_round_result_announced


def build_or_update_final_report(drive: PlacementDrive) -> PlacementFinalReport:
    """Compute PlacementFinalReport strictly from persisted round outcomes and announced scores."""
    rounds = list(drive.rounds.select_related("round_result", "interview_session").order_by("round_number"))
    total_rounds = len(rounds)
    completed_rounds = 0
    qualified_rounds = 0
    unsuccessful_rounds = 0

    aptitude_pcts: list[float] = []
    technical_pcts: list[float] = []
    interview_pcts: list[float] = []
    all_pcts: list[float] = []

    breakdown: list[dict[str, Any]] = []
    strengths: list[str] = []
    weaknesses: list[str] = []
    recommended_topics: list[str] = []
    prep_plan: list[dict[str, Any]] = []

    for r in rounds:
        res = getattr(r, "round_result", None)
        announced = res is not None and is_round_result_announced(r, drive)

        if r.status in {
            PlacementRound.Status.QUALIFIED,
            PlacementRound.Status.NOT_QUALIFIED,
            PlacementRound.Status.NEEDS_REVIEW,
            PlacementRound.Status.RESULT_PENDING,
            PlacementRound.Status.SUBMITTED,
        }:
            completed_rounds += 1
        if r.status == PlacementRound.Status.QUALIFIED:
            qualified_rounds += 1
        elif r.status == PlacementRound.Status.NOT_QUALIFIED:
            unsuccessful_rounds += 1

        pct_visible = res.percentage if (announced and res.percentage is not None) else None
        if pct_visible is not None:
            all_pcts.append(pct_visible)
            if r.round_type == "aptitude":
                aptitude_pcts.append(pct_visible)
            elif r.round_type in {"technical_test", "coding"}:
                technical_pcts.append(pct_visible)
            else:
                interview_pcts.append(pct_visible)

        if announced and res:
            for st in res.strong_topics or []:
                if st not in strengths:
                    strengths.append(st)
            for wt in res.weak_topics or []:
                if wt not in weaknesses:
                    weaknesses.append(wt)
                if wt not in recommended_topics:
                    recommended_topics.append(wt)

        # Pull Phase 5 ImprovementPlan items when an interview round completed Phase 5 evaluation
        if announced and r.interview_session_id:
            ev = (
                InterviewEvaluation.objects.filter(
                    interview_session_id=r.interview_session_id,
                    status=InterviewEvaluation.Status.COMPLETED,
                )
                .select_related("improvement_plan")
                .first()
            )
            plan = getattr(ev, "improvement_plan", None) if ev else None
            if plan and plan.items:
                for item in plan.items[:3]:
                    prep_plan.append(
                        {
                            "source_round": r.name,
                            "topic": item.get("topic"),
                            "priority": item.get("priority", "medium"),
                            "estimated_minutes": item.get("estimated_minutes", 30),
                            "practice_exercise": item.get("practice_exercise", ""),
                            "success_criteria": item.get("success_criteria", ""),
                        }
                    )

        breakdown.append(
            {
                "round_id": str(r.id),
                "round_number": r.round_number,
                "name": r.name,
                "round_type": r.round_type,
                "status": r.status,
                "result_released": announced,
                "score": res.score if announced and res else None,
                "max_marks": r.max_marks,
                "percentage": pct_visible,
                "passing_percentage": r.passing_percentage,
                "qualified": res.qualified if announced and res else None,
                "feedback": (
                    res.feedback
                    if announced and res
                    else "Result pending scheduled release or round completion."
                ),
            }
        )

    # Also convert weak objective/technical topics into structured actionable prep items
    seen_plan_topics = {str(p.get("topic") or "").lower() for p in prep_plan}
    for wt in weaknesses:
        if wt.lower() not in seen_plan_topics:
            seen_plan_topics.add(wt.lower())
            prep_plan.append(
                {
                    "source_round": "Assessment Weak Topic",
                    "topic": wt,
                    "priority": "high",
                    "estimated_minutes": 40,
                    "practice_exercise": f"Review fundamentals and solve 5 timed practice questions on {wt}.",
                    "success_criteria": f"Achieve >= 70% accuracy on {wt} questions in your next drive.",
                }
            )

    if drive.status == PlacementDrive.Status.CANCELLED:
        outcome = PlacementDrive.FinalOutcome.WITHDRAWN
    elif drive.final_outcome in {
        PlacementDrive.FinalOutcome.SIMULATED_SELECTION,
        PlacementDrive.FinalOutcome.NOT_SELECTED,
    }:
        outcome = drive.final_outcome
    elif any(r.status == PlacementRound.Status.RESULT_PENDING for r in rounds):
        outcome = PlacementDrive.FinalOutcome.AWAITING_RESULTS
    else:
        outcome = PlacementDrive.FinalOutcome.IN_PROGRESS

    avg = lambda vals: round(sum(vals) / len(vals), 1) if vals else None
    alt_company = (
        Company.objects.filter(is_active=True)
        .exclude(id=drive.company_id)
        .prefetch_related("roles")
        .first()
    )
    alt_role = alt_company.roles.filter(is_active=True).first() if alt_company else None
    suggested_next = (
        {
            "company_id": str(alt_company.id),
            "company_name": alt_company.name,
            "role_id": str(alt_role.id) if alt_role else None,
            "role_title": alt_role.title if alt_role else drive.role.title,
            "reason": (
                f"Practice your weak areas ({', '.join(recommended_topics[:2])}) "
                if recommended_topics
                else f"Benchmark consistency across another {drive.role.title} recruitment pattern."
            ),
        }
        if alt_company
        else {}
    )

    report, _ = PlacementFinalReport.objects.update_or_create(
        drive=drive,
        defaults={
            "user": drive.user,
            "outcome": outcome,
            "total_rounds": total_rounds,
            "completed_rounds": completed_rounds,
            "qualified_rounds": qualified_rounds,
            "unsuccessful_rounds": unsuccessful_rounds,
            "overall_percentage": avg(all_pcts),
            "aptitude_score": avg(aptitude_pcts),
            "technical_score": avg(technical_pcts),
            "interview_score": avg(interview_pcts),
            "round_breakdown": breakdown,
            "strengths": strengths[:8],
            "weaknesses": weaknesses[:8],
            "recommended_study_topics": recommended_topics[:8],
            "preparation_plan": prep_plan[:8],
            "suggested_next_simulation": suggested_next,
        },
    )
    return report
