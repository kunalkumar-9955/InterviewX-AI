from typing import Any

from apps.placements.models import CompanyRecruitmentTemplate, PlacementDrive
from apps.resumes.models import Resume


def _extract_resume_skills(resume: Resume | None) -> list[str]:
    if resume is None:
        return []
    profile = getattr(resume, "extracted_profile", None)
    if profile is None:
        return []
    skills_obj = profile.skills or {}
    collected: list[str] = []
    for key in (
        "programming_languages",
        "frameworks",
        "databases",
        "tools",
        "technical_skills",
    ):
        for item in skills_obj.get(key) or []:
            if isinstance(item, str) and item.strip():
                collected.append(item.strip())
    return collected


def evaluate_candidate_eligibility(
    *,
    user,
    template: CompanyRecruitmentTemplate,
    candidate_input: dict[str, Any] | None = None,
    resume: Resume | None = None,
    practice_override: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Evaluate eligibility without inventing missing candidate facts.

    Returns (eligibility_status, details_dict).
    """
    criteria = template.eligibility_criteria or {}
    inputs = dict(candidate_input or {})
    profile = getattr(user, "profile", None)

    degree = (inputs.get("degree") or getattr(profile, "education", "") or "").strip()
    branch = (inputs.get("branch") or "").strip()
    graduation_year = inputs.get("graduation_year")
    percentage = inputs.get("percentage")
    cgpa = inputs.get("cgpa")
    active_backlogs = inputs.get("active_backlogs")
    experience_years = inputs.get("experience_years")

    input_skills = [
        str(s).strip() for s in (inputs.get("skills") or []) if str(s).strip()
    ]
    resume_skills = _extract_resume_skills(resume)
    combined_skills_lower = {s.lower() for s in [*input_skills, *resume_skills]}

    checks: list[dict[str, Any]] = []
    reasons: list[str] = []
    missing_fields: list[str] = []

    # Degree check
    allowed_degrees = criteria.get("allowed_degrees") or []
    if allowed_degrees:
        if not degree:
            missing_fields.append("degree")
            checks.append({"criterion": "degree", "status": "unknown", "detail": "Degree not provided."})
        else:
            ok = any(d.lower() in degree.lower() or degree.lower() in d.lower() for d in allowed_degrees)
            checks.append(
                {
                    "criterion": "degree",
                    "status": "passed" if ok else "failed",
                    "detail": f"Provided '{degree}' vs allowed {allowed_degrees}.",
                }
            )
            if not ok:
                reasons.append(f"Degree '{degree}' is outside the template requirement ({', '.join(allowed_degrees)}).")

    # Branch check (supplementary / non-blocking if branch omitted unless mandatory)
    allowed_branches = criteria.get("allowed_branches") or []
    mandatory = set(criteria.get("mandatory_fields") or [])
    if allowed_branches:
        if not branch:
            if "branch" in mandatory:
                missing_fields.append("branch")
            checks.append({"criterion": "branch", "status": "unknown", "detail": "Branch not provided."})
        else:
            ok = any(b.lower() in branch.lower() or branch.lower() in b.lower() for b in allowed_branches)
            checks.append(
                {
                    "criterion": "branch",
                    "status": "passed" if ok else "failed",
                    "detail": f"Provided '{branch}' vs allowed {allowed_branches}.",
                }
            )
            if not ok:
                reasons.append(f"Branch '{branch}' does not match allowed streams ({', '.join(allowed_branches)}).")

    # Graduation year check
    allowed_years = criteria.get("graduation_years") or []
    if allowed_years:
        if graduation_year is None or graduation_year == "":
            missing_fields.append("graduation_year")
            checks.append(
                {"criterion": "graduation_year", "status": "unknown", "detail": "Graduation year not provided."}
            )
        else:
            yr = int(graduation_year)
            ok = yr in [int(y) for y in allowed_years]
            checks.append(
                {
                    "criterion": "graduation_year",
                    "status": "passed" if ok else "failed",
                    "detail": f"Year {yr} vs target {allowed_years}.",
                }
            )
            if not ok:
                reasons.append(f"Graduation year {yr} is outside {allowed_years}.")

    # Academic score check (CGPA or Percentage)
    min_cgpa = criteria.get("min_cgpa")
    min_pct = criteria.get("min_percentage")
    if min_cgpa is not None or min_pct is not None:
        if cgpa is None and percentage is None:
            missing_fields.append("cgpa")
            checks.append(
                {
                    "criterion": "academic_score",
                    "status": "unknown",
                    "detail": "Neither CGPA nor percentage was provided.",
                }
            )
        else:
            passed = True
            if cgpa is not None and min_cgpa is not None and float(cgpa) < float(min_cgpa):
                passed = False
                reasons.append(f"CGPA {cgpa} is below minimum {min_cgpa}.")
            if percentage is not None and min_pct is not None and float(percentage) < float(min_pct):
                passed = False
                reasons.append(f"Percentage {percentage}% is below minimum {min_pct}%.")
            checks.append(
                {
                    "criterion": "academic_score",
                    "status": "passed" if passed else "failed",
                    "detail": f"CGPA={cgpa}, Percentage={percentage} (Min CGPA={min_cgpa}, Min %={min_pct}).",
                }
            )

    # Backlogs check
    max_backlogs = criteria.get("max_active_backlogs")
    if max_backlogs is not None:
        if active_backlogs is None or active_backlogs == "":
            missing_fields.append("active_backlogs")
            checks.append(
                {"criterion": "active_backlogs", "status": "unknown", "detail": "Active backlog count not provided."}
            )
        else:
            b = int(active_backlogs)
            ok = b <= int(max_backlogs)
            checks.append(
                {
                    "criterion": "active_backlogs",
                    "status": "passed" if ok else "failed",
                    "detail": f"Active backlogs={b} (Max allowed={max_backlogs}).",
                }
            )
            if not ok:
                reasons.append(f"Active backlogs ({b}) exceed maximum allowed ({max_backlogs}).")

    # Experience check
    min_exp = float(criteria.get("min_experience_years") or 0.0)
    if min_exp > 0.0:
        if experience_years is None or experience_years == "":
            missing_fields.append("experience_years")
            checks.append({"criterion": "experience_years", "status": "unknown", "detail": "Experience not provided."})
        else:
            exp = float(experience_years)
            ok = exp >= min_exp
            checks.append(
                {
                    "criterion": "experience_years",
                    "status": "passed" if ok else "failed",
                    "detail": f"Experience={exp} yrs (Min={min_exp}).",
                }
            )
            if not ok:
                reasons.append(f"Work experience ({exp} yrs) is below required {min_exp} yrs.")

    # Required skills check (advisory or mandatory if explicitly provided)
    req_skills = criteria.get("required_skills") or []
    if req_skills:
        matched = [s for s in req_skills if s.lower() in combined_skills_lower]
        missing_sk = [s for s in req_skills if s.lower() not in combined_skills_lower]
        if not combined_skills_lower:
            checks.append(
                {
                    "criterion": "required_skills",
                    "status": "unknown",
                    "detail": f"No skills listed in input or resume (target: {req_skills}).",
                }
            )
        else:
            checks.append(
                {
                    "criterion": "required_skills",
                    "status": "passed" if not missing_sk else "advisory_gap",
                    "detail": f"Matched {matched}; missing {missing_sk}.",
                }
            )
            if missing_sk and "required_skills" in mandatory:
                reasons.append(f"Missing required skills: {', '.join(missing_sk)}.")

    if reasons:
        status = PlacementDrive.EligibilityStatus.INELIGIBLE
    elif missing_fields:
        status = PlacementDrive.EligibilityStatus.UNKNOWN
    else:
        status = PlacementDrive.EligibilityStatus.ELIGIBLE

    return status, {
        "checks": checks,
        "reasons": reasons,
        "missing_fields": sorted(set(missing_fields)),
        "practice_override": bool(practice_override or status != PlacementDrive.EligibilityStatus.ELIGIBLE),
        "practice_label": (
            "Practice Simulation — Eligibility Criteria Not Met"
            if status == PlacementDrive.EligibilityStatus.INELIGIBLE
            else "Practice Simulation — Profile Incomplete"
            if status == PlacementDrive.EligibilityStatus.UNKNOWN
            else "Eligible for Simulation"
        ),
    }
