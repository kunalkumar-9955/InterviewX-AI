from apps.placements.models import CompanyRecruitmentTemplate
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded


def list_active_templates(*, company_id=None, role_id=None):
    ensure_default_catalogue_seeded()
    qs = (
        CompanyRecruitmentTemplate.objects.filter(
            is_active=True, company__is_active=True, role__is_active=True
        )
        .select_related("company", "role")
        .prefetch_related("round_templates")
    )
    if company_id:
        qs = qs.filter(company_id=company_id)
    if role_id:
        qs = qs.filter(role_id=role_id)
    return qs


def build_template_snapshot(template: CompanyRecruitmentTemplate) -> dict:
    """Create an immutable JSON snapshot so template edits never alter active drives."""
    rounds = list(template.round_templates.order_by("round_number"))
    return {
        "template_id": str(template.id),
        "version": template.version,
        "company": {
            "id": str(template.company.id),
            "name": template.company.name,
            "slug": template.company.slug,
            "industry": template.company.industry,
        },
        "role": {
            "id": str(template.role.id),
            "title": template.role.title,
            "experience_level": template.role.experience_level,
            "required_skills": template.role.required_skills,
            "technical_topics": template.role.technical_topics,
            "interview_focus_areas": template.role.interview_focus_areas,
        },
        "source_type": template.source_type,
        "source_reference": template.source_reference,
        "verification_status": template.verification_status,
        "last_verified_at": str(template.last_verified_at),
        "affiliation_disclaimer": template.affiliation_disclaimer,
        "allow_fail_continuation": template.allow_fail_continuation,
        "eligibility_criteria": template.eligibility_criteria,
        "rounds": [
            {
                "round_number": r.round_number,
                "name": r.name,
                "round_type": r.round_type,
                "interview_type": r.interview_type,
                "persona": r.persona,
                "difficulty": r.difficulty,
                "duration_minutes": r.duration_minutes,
                "question_count": r.question_count,
                "max_marks": r.max_marks,
                "passing_percentage": r.passing_percentage,
                "section_thresholds": r.section_thresholds,
                "negative_marking_ratio": r.negative_marking_ratio,
                "topics": r.topics,
                "day_offset": r.day_offset,
                "result_delay_minutes": r.result_delay_minutes,
                "preparation_guidance": r.preparation_guidance,
            }
            for r in rounds
        ],
    }
