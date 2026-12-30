from django.core.management.base import BaseCommand

from apps.saas.services.settings_service import get_platform_settings
from apps.saas.services.subscription_service import ensure_default_plans_seeded


class Command(BaseCommand):
    help = "Seed default SaaS subscription plans and platform runtime settings."

    def handle(self, *args, **options):
        plans = ensure_default_plans_seeded()
        cfg = get_platform_settings()
        self.stdout.write(
            self.style.SUCCESS(
                f"SaaS defaults verified: {len(plans)} subscription plans, settings={cfg.key}."
            )
        )
