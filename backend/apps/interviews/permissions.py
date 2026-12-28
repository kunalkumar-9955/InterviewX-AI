from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView


class IsSessionOwner(BasePermission):
    """Ensure only the owning candidate can access or mutate an interview session."""

    message = "You do not have permission to access another user's interview session."

    def has_object_permission(self, request: Request, view: APIView, obj) -> bool:
        return getattr(obj, "user", None) == request.user
