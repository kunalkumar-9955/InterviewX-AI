from django.core.management.base import BaseCommand

from apps.proctoring.services.retention_service import purge_expired_proctoring_records


class Command(BaseCommand):
    help = "Enforce retention policies by purging expired proctoring metadata."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Report eligible records only.")

    def handle(self, *args, **options):
        result = purge_expired_proctoring_records(dry_run=bool(options.get("dry_run")))
        self.stdout.write(self.style.SUCCESS(f"Proctoring retention run complete: {result}"))
