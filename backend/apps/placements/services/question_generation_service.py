import random

from apps.placements.models import AssessmentQuestion, PlacementDrive, PlacementRound
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded


def select_questions_for_round(
    drive: PlacementDrive, placement_round: PlacementRound
) -> list[AssessmentQuestion]:
    """Select role- and topic-appropriate original questions for a placement round."""
    ensure_default_catalogue_seeded()
    desired = max(1, int(placement_round.question_count or 5))
    role_title = drive.role.title
    topics_lower = {str(t).strip().lower() for t in (placement_round.topics or []) if t}

    if placement_round.round_type == "aptitude":
        base_qs = list(
            AssessmentQuestion.objects.filter(
                assessment_kind=AssessmentQuestion.AssessmentKind.APTITUDE,
                is_active=True,
            )
        )
        # Distribute cleanly across quantitative, logical_reasoning, analytical_reasoning, data_interpretation, verbal
        selected: list[AssessmentQuestion] = []
        used_ids: set = set()
        preferred_cats = []
        for t in topics_lower:
            if "quant" in t:
                preferred_cats.append("quantitative")
            elif "analytic" in t:
                preferred_cats.append("analytical_reasoning")
            elif "data" in t:
                preferred_cats.append("data_interpretation")
            elif "logic" in t:
                preferred_cats.append("logical_reasoning")
            elif "verbal" in t:
                preferred_cats.append("verbal")
        cat_order = list(
            dict.fromkeys(
                preferred_cats
                + [
                    "quantitative",
                    "logical_reasoning",
                    "analytical_reasoning",
                    "data_interpretation",
                    "verbal",
                ]
            )
        )
        # Round-robin pick 1 per category so aptitude tests always span multiple reasoning categories
        while len(selected) < desired:
            progressed = False
            for cat in cat_order:
                if len(selected) >= desired:
                    break
                cat_pool = [q for q in base_qs if q.category == cat and q.id not in used_ids]
                if not cat_pool:
                    continue
                pick = random.choice(cat_pool)
                selected.append(pick)
                used_ids.add(pick.id)
                progressed = True
            if not progressed:
                break
        return selected[:desired]

    if placement_round.round_type == "coding":
        pool = list(
            AssessmentQuestion.objects.filter(
                assessment_kind=AssessmentQuestion.AssessmentKind.CODING,
                is_active=True,
            )
        )
        role_matched = [
            q for q in pool if not q.role_tags or role_title in q.role_tags or "all" in q.role_tags
        ]
        candidates = role_matched or pool
        # Prioritize problems that carry full multi-language starter_code specs cleanly
        candidates.sort(
            key=lambda q: (
                1 if isinstance(q.coding_spec, dict) and isinstance(q.coding_spec.get("starter_code"), dict) else 0,
                1 if any(t in (q.topic or "").lower() for t in topics_lower) else 0,
            ),
            reverse=True,
        )
        return candidates[:desired]

    # Technical Assessment: prioritize role_tags + round topics (C output, subjective logic, CS fundamentals, SQL)
    all_tech = list(
        AssessmentQuestion.objects.filter(
            assessment_kind=AssessmentQuestion.AssessmentKind.TECHNICAL,
            is_active=True,
        )
    )
    subjective_only = any("subjective" in t or "pseudo" in t for t in topics_lower)
    c_output_focus = any("c output" in t or "pointer" in t for t in topics_lower)

    def _score_relevance(q: AssessmentQuestion) -> tuple[int, float]:
        role_hit = 2 if role_title in (q.role_tags or []) else (1 if "all" in (q.role_tags or []) else 0)
        subj_lower = (q.subject or "").lower()
        cat_lower = (q.category or "").lower()
        topic_hit = (
            1
            if any(
                t in subj_lower or subj_lower in t or t in cat_lower or cat_lower in t
                for t in topics_lower
            )
            else 0
        )
        format_bonus = 0
        if subjective_only and q.category == "subjective_logic":
            format_bonus += 5
        if c_output_focus and q.category in {"c_output", "cs_fundamentals"}:
            format_bonus += 3
        return (role_hit * 2 + topic_hit * 2 + format_bonus, random.random())

    ranked = sorted(all_tech, key=_score_relevance, reverse=True)
    return ranked[:desired]
