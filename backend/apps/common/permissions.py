from rest_framework.permissions import BasePermission


class IsSuperAdmin(BasePermission):
    """Allow access strictly to Super Admin accounts."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        return getattr(user, "role", "") == "super_admin" or bool(user.is_superuser)


class IsAdminOrSuperAdmin(BasePermission):
    """Allow access to Admin or Super Admin accounts."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        return getattr(user, "role", "") in {"admin", "super_admin"} or bool(
            user.is_superuser
        )


class IsReviewerOrAbove(BasePermission):
    """Allow access to Moderator/Reviewer, Admin, or Super Admin accounts."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        return (
            getattr(user, "role", "") in {"moderator", "admin", "super_admin"}
            or bool(user.is_staff)
            or bool(user.is_superuser)
        )


class IsInstitutionAdminOrAbove(BasePermission):
    """Future-ready permission covering institutional admins alongside platform admins."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        return getattr(user, "role", "") in {
            "institution_admin",
            "admin",
            "super_admin",
        } or bool(user.is_superuser)
