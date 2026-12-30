from typing import Any

from django.contrib.auth.base_user import BaseUserManager


class UserManager(BaseUserManager):
    """Custom manager for User model using email as the unique identifier."""

    use_in_migrations = True

    def _normalize_email_lower(self, email: str) -> str:
        if not email or not isinstance(email, str):
            raise ValueError("An email address must be provided.")
        normalized = self.normalize_email(email).strip().lower()
        if not normalized:
            raise ValueError("An email address must be provided.")
        return normalized

    def create_user(
        self,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ):
        """Create and save a regular user with the given email and password."""
        email = self._normalize_email_lower(email)
        full_name = str(extra_fields.pop("full_name", "")).strip()
        if not full_name:
            raise ValueError("Full name must be provided.")

        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)

        user = self.model(email=email, full_name=full_name, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ):
        """Create and save a superuser with the given email and password."""
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("role", "super_admin")
        extra_fields.setdefault("full_name", "Platform Admin")

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        if not password:
            raise ValueError("Superuser must have a password.")

        return self.create_user(email=email, password=password, **extra_fields)
