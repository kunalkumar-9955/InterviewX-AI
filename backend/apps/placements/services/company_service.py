from django.db.models import Q

from apps.placements.models import Company, CompanyRole
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded


def list_companies(*, search: str = "", category: str = "", role_query: str = ""):
    """Return active companies filtered by name/industry/category/role after ensuring catalogue exists."""
    ensure_default_catalogue_seeded()
    qs = Company.objects.filter(is_active=True).prefetch_related("roles", "templates")
    if search.strip():
        q = search.strip()
        qs = qs.filter(
            Q(name__icontains=q)
            | Q(industry__icontains=q)
            | Q(description__icontains=q)
            | Q(roles__title__icontains=q)
        ).distinct()
    if category.strip():
        qs = qs.filter(company_category=category.strip())
    if role_query.strip():
        qs = qs.filter(roles__title__icontains=role_query.strip(), roles__is_active=True).distinct()
    return qs


def get_company_detail(company_id) -> Company:
    ensure_default_catalogue_seeded()
    return Company.objects.prefetch_related(
        "roles", "templates__round_templates"
    ).get(id=company_id, is_active=True)


def list_company_roles(company_id):
    ensure_default_catalogue_seeded()
    return CompanyRole.objects.filter(
        company_id=company_id, company__is_active=True, is_active=True
    ).prefetch_related("templates__round_templates")
