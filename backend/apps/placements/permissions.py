from rest_framework.permissions import BasePermission


class IsPlacementDriveOwner(BasePermission):
    """Ensure only the owning candidate can inspect or mutate a placement drive."""

    def has_object_permission(self, request, view, obj) -> bool:
        return getattr(obj, "user_id", None) == request.user.id


class IsPlacementAdmin(BasePermission):
    """Restrict placement catalogue & review admin endpoints to staff/superuser accounts."""

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        return bool(user and user.is_authenticated and (user.is_staff or user.is_superuser))
