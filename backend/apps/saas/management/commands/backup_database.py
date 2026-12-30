from django.core.management.base import BaseCommand

from apps.saas.services.backup_service import create_database_backup, verify_database_backup


class Command(BaseCommand):
    help = "Create a PostgreSQL backup via pg_dump and optionally verify archive / isolated temp restore."

    def add_arguments(self, parser):
        parser.add_argument("--verify", action="store_true", help="Verify SHA-256 and pg_restore TOC.")
        parser.add_argument(
            "--verify-isolated-restore",
            action="store_true",
            help="Restore into an isolated temporary DB and drop it afterwards.",
        )

    def handle(self, *args, **options):
        rec = create_database_backup()
        self.stdout.write(self.style.SUCCESS(f"Created backup {rec.file_name} ({rec.file_size_bytes} bytes)"))
        if options.get("verify") or options.get("verify_isolated_restore"):
            verified = verify_database_backup(
                backup=rec,
                test_isolated_restore=bool(options.get("verify_isolated_restore")),
            )
            self.stdout.write(self.style.SUCCESS(f"Verification {verified.status}: {verified.verification_notes}"))
