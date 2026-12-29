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
        # Ensure balanced sampling across quantitative, logical_reasoning, and verbal
        selected: list[AssessmentQuestion] = []
        used_ids: set = set()
        for cat in ("quantitative", "logical_reasoning", "verbal"):
            cat_pool = [q for q in base_qs if q.category == cat]
            random.shuffle(cat_pool)
            for item in cat_pool[: max(1, desired // 3 + 1)]:
                if len(selected) < desired and item.id not in used_ids:
                    selected.append(item)
                    used_ids.add(item.id)
        remaining = [q for q in base_qs if q.id not in used_ids]
        random.shuffle(remaining)
        for q in remaining:
            if len(selected) >= desired:
                break
            selected.append(q)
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
        return candidates[:desired]

    # Technical Assessment: prioritize role_tags + round topics so roles receive distinct sets!
    all_tech = list(
        AssessmentQuestion.objects.filter(
            assessment_kind=AssessmentQuestion.AssessmentKind.TECHNICAL,
            is_active=True,
        )
    )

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
        return (role_hit * 2 + topic_hit, random.random())

    ranked = sorted(all_tech, key=_score_relevance, reverse=True)
    return ranked[:desired]
