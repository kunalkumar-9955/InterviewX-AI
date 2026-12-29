from typing import Any

PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}


def build_normalized_improvement_plan(
    raw_items: list[dict[str, Any]],
    question_evals: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str], int]:
    """Deduplicate, validate, and prioritize personalized learning plan items."""
    questions_by_turn = {q["turn_number"]: q for q in question_evals}
    seen_topics: set[str] = set()
    normalized: list[dict[str, Any]] = []

    for item in raw_items or []:
        topic = str(item.get("topic") or "").strip()
        if not topic:
            continue
        topic_key = topic.lower()
        if topic_key in seen_topics:
            continue
        seen_topics.add(topic_key)

        turn_num = item.get("turn_number")
        turn_obj = questions_by_turn.get(turn_num)
        if turn_obj is None:
            continue

        priority = str(item.get("priority") or "medium").lower()
        if priority not in PRIORITY_RANK:
            priority = "medium"

        est_minutes = int(item.get("estimated_minutes") or 30)
        est_minutes = max(10, min(240, est_minutes))

        objectives = [
            str(obj).strip()
            for obj in (item.get("learning_objectives") or [])
            if str(obj).strip()
        ][:5]
        if not objectives:
            objectives = [f"Explain core concepts and trade-offs for {topic}."]

        normalized.append(
            {
                "topic": topic,
                "reason": str(item.get("reason") or "").strip(),
                "related_question": turn_obj["question_text"][:280],
                "turn_number": turn_num,
                "observed_weakness": str(item.get("observed_weakness") or "").strip(),
                "learning_objectives": objectives,
                "study_activity": str(item.get("study_activity") or "").strip(),
                "practice_exercise": str(item.get("practice_exercise") or "").strip(),
                "priority": priority,
                "estimated_minutes": est_minutes,
                "success_criteria": str(item.get("success_criteria") or "").strip(),
            }
        )

    normalized.sort(key=lambda entry: PRIORITY_RANK.get(entry["priority"], 1))
    normalized = normalized[:6]
    recommended_focus = [entry["topic"] for entry in normalized[:4]]
    total_minutes = sum(entry["estimated_minutes"] for entry in normalized)
    return normalized, recommended_focus, total_minutes
