from django.core.management.base import BaseCommand

from apps.saas.services.backup_service import scan_orphan_uploaded_files


class Command(BaseCommand):
    help = "Scan private resume and media storage for orphaned files."

    def add_arguments(self, parser):
        parser.add_argument("--delete", action="store_true", help="Delete detected orphan files.")

    def handle(self, *args, **options):
        res = scan_orphan_uploaded_files(delete_orphans=bool(options.get("delete")))
        self.stdout.write(self.style.SUCCESS(f"Orphan file scan: {res}"))
