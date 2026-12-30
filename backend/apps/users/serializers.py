import re
from typing import Any

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from apps.users.models import AccountDeletionRequest, User, UserProfile

PHONE_REGEX = re.compile(r"^\+?[0-9\s\-().]{7,20}$")
MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024


class UserProfileSerializer(serializers.ModelSerializer):
    """Serializer for the user's extended profile."""

    profile_image = serializers.SerializerMethodField()

    class Meta:
        model = UserProfile
        fields = (
            "id",
            "profile_image",
            "phone_number",
            "education",
            "current_role",
            "bio",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def get_profile_image(self, obj: UserProfile) -> str | None:
        if not obj.profile_image:
            return None
        request = self.context.get("request")
        url = obj.profile_image.url
        if request is not None:
            return request.build_absolute_uri(url)
        return url


class UserSerializer(serializers.ModelSerializer):
    """Serializer for authenticated user details including nested profile."""

    profile = UserProfileSerializer(read_only=True)

    class Meta:
        model = User
        fields = (
            "id",
            "full_name",
            "email",
            "role",
            "is_active",
            "is_staff",
            "date_joined",
            "last_login",
            "created_at",
            "updated_at",
            "profile",
        )
        read_only_fields = fields


class RegisterSerializer(serializers.Serializer):
    """Validate and register a new user account."""

    full_name = serializers.CharField(max_length=150, trim_whitespace=True)
    email = serializers.EmailField(max_length=255)
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    confirm_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        style={"input_type": "password"},
    )

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Full name must be at least 2 characters long.")
        return cleaned

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        password = attrs.get("password", "")
        if "confirm_password" in attrs and attrs["confirm_password"] != password:
            raise serializers.ValidationError(
                {"confirm_password": ["Passwords do not match."]}
            )

        candidate_user = User(
            full_name=attrs.get("full_name", ""),
            email=attrs.get("email", ""),
        )
        try:
            validate_password(password, user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})

        return attrs

    def create(self, validated_data: dict[str, Any]) -> User:
        validated_data.pop("confirm_password", None)
        with transaction.atomic():
            user = User.objects.create_user(
                email=validated_data["email"],
                password=validated_data["password"],
                full_name=validated_data["full_name"],
            )
            UserProfile.objects.get_or_create(user=user)
        return user


class LoginSerializer(serializers.Serializer):
    """Validate email/password credentials and authenticate the user."""

    email = serializers.EmailField(max_length=255)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        email = attrs.get("email", "").strip().lower()
        password = attrs.get("password", "")

        if not email or not password:
            raise AuthenticationFailed("Email and password are required.")

        request = self.context.get("request")
        user = authenticate(request=request, username=email, password=password)
        if user is None:
            existing = User.objects.filter(email=email).first()
            if existing is not None and existing.check_password(password) and not existing.is_active:
                raise AuthenticationFailed("This account has been suspended or deactivated.")
            raise AuthenticationFailed("Invalid email or password.")
        if not user.is_active:
            raise AuthenticationFailed("This account is inactive.")

        attrs["user"] = user
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    """Validate and apply an authenticated user's password change."""

    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        user: User = self.context["request"].user
        if not user.check_password(attrs.get("current_password", "")):
            raise serializers.ValidationError({"current_password": ["Current password is incorrect."]})
        new_pw = attrs.get("new_password", "")
        if new_pw != attrs.get("confirm_new_password", ""):
            raise serializers.ValidationError({"confirm_new_password": ["Passwords do not match."]})
        if new_pw == attrs.get("current_password", ""):
            raise serializers.ValidationError(
                {"new_password": ["New password must differ from your current password."]}
            )
        try:
            validate_password(new_pw, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)}) from exc
        return attrs


class AccountDeletionRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountDeletionRequest
        fields = ("id", "reason", "status", "notes", "reviewed_at", "created_at", "updated_at")
        read_only_fields = ("id", "status", "notes", "reviewed_at", "created_at", "updated_at")


class UserProfileUpdateSerializer(serializers.Serializer):
    """Update allowed fields on User and UserProfile for the authenticated user."""

    full_name = serializers.CharField(max_length=150, required=False, trim_whitespace=True)
    phone_number = serializers.CharField(
        max_length=20, required=False, allow_blank=True, trim_whitespace=True
    )
    education = serializers.CharField(
        max_length=255, required=False, allow_blank=True, trim_whitespace=True
    )
    current_role = serializers.CharField(
        max_length=150, required=False, allow_blank=True, trim_whitespace=True
    )
    bio = serializers.CharField(
        max_length=1000, required=False, allow_blank=True, trim_whitespace=True
    )
    profile_image = serializers.ImageField(required=False, allow_null=True)
    remove_profile_image = serializers.BooleanField(required=False, default=False)

    def to_internal_value(self, data: Any) -> dict[str, Any]:
        if isinstance(data, dict) and isinstance(data.get("profile"), dict):
            merged = {k: v for k, v in data.items() if k != "profile"}
            for key, value in data["profile"].items():
                merged.setdefault(key, value)
            data = merged
        return super().to_internal_value(data)

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Full name must be at least 2 characters long.")
        return cleaned

    def validate_phone_number(self, value: str) -> str:
        cleaned = value.strip()
        if cleaned and not PHONE_REGEX.match(cleaned):
            raise serializers.ValidationError(
                "Enter a valid phone number (7 to 20 digits and standard separators)."
            )
        return cleaned

    def validate_profile_image(self, value: Any) -> Any:
        if value is not None and getattr(value, "size", 0) > MAX_PROFILE_IMAGE_BYTES:
            raise serializers.ValidationError("Profile image must be 5 MB or smaller.")
        return value

    def update(self, instance: User, validated_data: dict[str, Any]) -> User:
        with transaction.atomic():
            if "full_name" in validated_data:
                instance.full_name = validated_data["full_name"]
                instance.save(update_fields=["full_name", "updated_at"])

            profile, _ = UserProfile.objects.get_or_create(user=instance)
            profile_fields_updated: list[str] = []

            for field in ("phone_number", "education", "current_role", "bio"):
                if field in validated_data:
                    setattr(profile, field, validated_data[field])
                    profile_fields_updated.append(field)

            remove_image = validated_data.get("remove_profile_image", False)
            if remove_image:
                if profile.profile_image:
                    profile.profile_image.delete(save=False)
                profile.profile_image = None
                profile_fields_updated.append("profile_image")
            elif "profile_image" in validated_data:
                image_val = validated_data["profile_image"]
                if image_val is None:
                    if profile.profile_image:
                        profile.profile_image.delete(save=False)
                    profile.profile_image = None
                else:
                    profile.profile_image = image_val
                profile_fields_updated.append("profile_image")

            if profile_fields_updated:
                profile_fields_updated.append("updated_at")
                profile.save(update_fields=profile_fields_updated)

        instance.refresh_from_db()
        return instance
