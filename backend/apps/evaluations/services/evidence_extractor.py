import re

_STOPWORDS = {
    "a",
    "an",
    "the",
    "and",
    "or",
    "to",
    "of",
    "in",
    "on",
    "for",
    "with",
    "is",
    "was",
    "it",
    "that",
    "this",
    "i",
    "we",
    "my",
    "our",
}


def _normalize_words(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9_+#.-]+", (text or "").lower())
    return {t for t in tokens if len(t) > 2 and t not in _STOPWORDS}


def is_evidence_grounded(candidate_answer: str, quote_or_claim: str) -> bool:
    """Return True if an evidence snippet genuinely reflects the candidate's stored answer."""
    ans = (candidate_answer or "").strip()
    claim = (quote_or_claim or "").strip()
    if not ans or not claim:
        return False

    ans_lower = re.sub(r"\s+", " ", ans.lower())
    claim_lower = re.sub(r"\s+", " ", claim.lower())
    if claim_lower in ans_lower:
        return True

    claim_words = _normalize_words(claim)
    ans_words = _normalize_words(ans)
    if not claim_words or not ans_words:
        return False

    overlap = len(claim_words & ans_words) / len(claim_words)
    return overlap >= 0.45


def filter_grounded_evidence(
    candidate_answer: str,
    proposed_evidence: list[str],
    turn_evidence: list[str] | None = None,
) -> list[str]:
    """Filter out hallucinated evidence claims and fall back to grounded answer excerpts."""
    grounded: list[str] = []
    seen: set[str] = set()

    for raw in [*(proposed_evidence or []), *(turn_evidence or [])]:
        item = str(raw or "").strip()
        if not item:
            continue
        norm = item.lower()
        if norm in seen:
            continue
        if is_evidence_grounded(candidate_answer, item):
            seen.add(norm)
            grounded.append(item)

    if not grounded and (candidate_answer or "").strip():
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+", candidate_answer.strip())
            if s.strip()
        ]
        if sentences:
            grounded.append(sentences[0][:240])
        else:
            grounded.append(candidate_answer.strip()[:240])

    return grounded[:4]
