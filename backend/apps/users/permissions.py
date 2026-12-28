from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView


class IsAccountOwner(BasePermission):
    """Ensure the authenticated user only accesses or mutates their own account."""

    message = "You do not have permission to access another user's data."

    def has_object_permission(self, request: Request, view: APIView, obj) -> bool:
        if obj == request.user:
            return True
        owner = getattr(obj, "user", None)
        return owner == request.user
