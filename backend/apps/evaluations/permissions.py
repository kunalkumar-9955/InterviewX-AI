from rest_framework.permissions import BasePermission


class IsEvaluationOwner(BasePermission):
    """Ensure only the owning candidate can inspect or retry an evaluation."""

    def has_object_permission(self, request, view, obj) -> bool:
        return getattr(obj, "user_id", None) == request.user.id
