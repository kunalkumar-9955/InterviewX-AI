import uuid

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from apps.common.models import TimeStampedModel
from apps.users.managers import UserManager


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    """Custom platform user authenticating via email with UUID primary key and RBAC role."""

    class Role(models.TextChoices):
        CANDIDATE = "candidate", "Candidate"
        MODERATOR = "moderator", "Moderator / Reviewer"
        ADMIN = "admin", "Admin"
        SUPER_ADMIN = "super_admin", "Super Admin"
        INSTITUTION_ADMIN = "institution_admin", "Institution Admin"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    full_name = models.CharField(max_length=150)
    email = models.EmailField(max_length=255, unique=True, db_index=True)
    role = models.CharField(
        max_length=32, choices=Role.choices, default=Role.CANDIDATE, db_index=True
    )
    is_active = models.BooleanField(default=True, db_index=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    suspended_at = models.DateTimeField(null=True, blank=True)
    suspended_reason = models.CharField(max_length=500, blank=True, default="")
    suspended_by = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="users_suspended",
    )

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                Lower("email"),
                name="users_email_ci_unique",
            ),
        ]

    @property
    def is_super_admin_role(self) -> bool:
        return self.role == self.Role.SUPER_ADMIN or bool(self.is_superuser)

    @property
    def is_admin_role(self) -> bool:
        return self.role in {self.Role.ADMIN, self.Role.SUPER_ADMIN} or bool(
            self.is_superuser
        )

    @property
    def is_reviewer_role(self) -> bool:
        return (
            self.role in {self.Role.MODERATOR, self.Role.ADMIN, self.Role.SUPER_ADMIN}
            or bool(self.is_staff)
            or bool(self.is_superuser)
        )

    def _sync_role_flags(self) -> None:
        if self.is_superuser:
            self.role = self.Role.SUPER_ADMIN
            self.is_staff = True
        elif self.role == self.Role.SUPER_ADMIN:
            self.is_staff = True
            self.is_superuser = True
        elif self.role in {self.Role.ADMIN, self.Role.MODERATOR}:
            self.is_staff = True
        elif self.is_staff and self.role == self.Role.CANDIDATE:
            # Preserve backward compatibility for tests/commands creating staff via is_staff=True
            self.role = self.Role.ADMIN

    def clean(self) -> None:
        super().clean()
        if self.email:
            self.email = self.email.strip().lower()
        if self.full_name:
            self.full_name = self.full_name.strip()
        self._sync_role_flags()

    def save(self, *args, **kwargs) -> None:
        if self.email:
            self.email = self.email.strip().lower()
        if self.full_name:
            self.full_name = self.full_name.strip()
        self._sync_role_flags()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.full_name} <{self.email}>"


class UserProfile(TimeStampedModel):
    """Extended profile details associated one-to-one with a User."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    profile_image = models.ImageField(upload_to="profiles/", null=True, blank=True)
    phone_number = models.CharField(max_length=20, blank=True, default="")
    education = models.CharField(max_length=255, blank=True, default="")
    current_role = models.CharField(max_length=150, blank=True, default="")
    bio = models.TextField(max_length=1000, blank=True, default="")

    class Meta:
        db_table = "user_profiles"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Profile({self.user.email})"


class AccountDeletionRequest(TimeStampedModel):
    """Candidate-initiated account deletion request tracked with auditability."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        COMPLETED = "completed", "Completed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="deletion_requests",
        db_index=True,
    )
    reason = models.TextField(max_length=1000, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="deletion_requests_reviewed",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(max_length=1000, blank=True, default="")

    class Meta:
        db_table = "user_account_deletion_requests"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"DeletionRequest({self.user.email}, {self.status})"
