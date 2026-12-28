from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView


class IsResumeOwner(BasePermission):
    """Ensure only the owning authenticated user can access or modify a resume."""

    message = "You do not have permission to access another user's resume."

    def has_object_permission(self, request: Request, view: APIView, obj) -> bool:
        if hasattr(obj, "user"):
            return obj.user == request.user
        resume = getattr(obj, "resume", None)
        if resume is not None:
            return resume.user == request.user
        return False
