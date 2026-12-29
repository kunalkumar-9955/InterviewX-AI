from django.core.management.base import BaseCommand

from apps.proctoring.services.policy_seed import seed_default_policies


class Command(BaseCommand):
    help = "Seed default privacy-first proctoring policies."

    def handle(self, *args, **options):
        policies = seed_default_policies()
        self.stdout.write(
            self.style.SUCCESS(f"Proctoring policies verified ({len(policies)} policies).")
        )
