from rest_framework import permissions
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import AccessToken

from apps.interviews.models import InterviewSession
from apps.users.models import User


def authenticate_jwt_user(raw_token: str) -> User | None:
    """Validate a JWT access token string and return the active owning User or None."""
    if not raw_token or not isinstance(raw_token, str):
        return None
    token_str = raw_token.strip()
    if token_str.lower().startswith("bearer "):
        token_str = token_str[7:].strip()
    if not token_str:
        return None
    try:
        validated = AccessToken(token_str)
        user_id = validated.get("user_id")
        if not user_id:
            return None
        return User.objects.filter(id=user_id, is_active=True).first()
    except (TokenError, InvalidToken, Exception):
        return None


def get_owned_interview_session(user: User, session_id) -> InterviewSession | None:
    """Fetch an InterviewSession only if owned by the authenticated user."""
    if not user or not getattr(user, "is_authenticated", False):
        return None
    try:
        return (
            InterviewSession.objects.select_related("resume")
            .prefetch_related("turns")
            .filter(id=session_id, user=user)
            .first()
        )
    except Exception:
        return None


class IsVoiceSessionOwner(permissions.BasePermission):
    """Ensure only the interview owner can view transcripts or trigger voice actions."""

    def has_object_permission(self, request, view, obj) -> bool:
        if hasattr(obj, "user_id"):
            return obj.user_id == request.user.id
        if hasattr(obj, "interview_session"):
            return obj.interview_session.user_id == request.user.id
        return False
