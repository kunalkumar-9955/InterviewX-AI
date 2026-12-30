from django.core.management.base import BaseCommand, CommandError

from apps.saas.services.audit_service import record_platform_audit
from apps.users.models import User


class Command(BaseCommand):
    help = "Safely promote an existing authorized user account to super_admin with explicit confirmation."

    def add_arguments(self, parser):
        parser.add_argument(
            "--email",
            required=True,
            help="Exact email of the existing active user account to promote.",
        )
        parser.add_argument(
            "--confirm",
            action="store_true",
            help="Required explicit confirmation flag to authorize super_admin promotion.",
        )

    def handle(self, *args, **options):
        email = str(options["email"] or "").strip()
        if not email:
            raise CommandError("--email is required.")

        user = User.objects.filter(email__iexact=email).first()
        if user is None:
            raise CommandError(f"No user found matching '{email}'. Create the account normally first.")
        if not user.is_active:
            raise CommandError(f"Account '{user.email}' is suspended/inactive and cannot be promoted.")

        if not options.get("confirm"):
            typed = input(f"Type exact email '{user.email}' to confirm super_admin promotion: ").strip()
            if typed.lower() != user.email.lower():
                raise CommandError("Email confirmation did not match; promotion aborted.")

        old_role = user.role
        user.role = User.Role.SUPER_ADMIN
        user.is_staff = True
        user.is_superuser = True
        user.save()

        record_platform_audit(
            actor=None,
            action="rbac.super_admin_promoted_cli",
            target_type="User",
            target_id=str(user.id),
            details={"email": user.email, "from_role": old_role, "to_role": user.role},
        )
        self.stdout.write(
            self.style.SUCCESS(f"Account '{user.email}' promoted from '{old_role}' to 'super_admin'.")
        )
