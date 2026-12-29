from django.core.management.base import BaseCommand

from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded


class Command(BaseCommand):
    help = "Idempotently seed the representative company catalogue and practice question bank."

    def handle(self, *args, **options):
        ensure_default_catalogue_seeded()
        self.stdout.write(self.style.SUCCESS("Placement catalogue and question bank verified."))
