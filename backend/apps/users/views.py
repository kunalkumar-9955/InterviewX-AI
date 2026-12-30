from django.conf import settings
from django.contrib.auth.models import update_last_login
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.common.responses import error_response, success_response
from apps.common.throttling import AuthAnonThrottle, AuthUserThrottle
from apps.users.authentication import clear_refresh_cookie, set_refresh_cookie
from apps.users.models import AccountDeletionRequest, UserProfile
from apps.users.permissions import IsAccountOwner
from apps.users.serializers import (
    AccountDeletionRequestSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    RegisterSerializer,
    UserProfileUpdateSerializer,
    UserSerializer,
)


def blacklist_user_refresh_tokens(user) -> int:
    """Blacklist all active outstanding refresh tokens for a user (used on suspension or password change)."""
    count = 0
    for token in OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now()):
        _, created = BlacklistedToken.objects.get_or_create(token=token)
        if created:
            count += 1
    return count


class RegisterView(APIView):
    """Register a new InterviewX AI account."""

    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AuthAnonThrottle,)

    @extend_schema(request=RegisterSerializer, responses={201: UserSerializer})
    def post(self, request: Request):
        try:
            from apps.saas.services.settings_service import get_platform_settings

            cfg = get_platform_settings()
            if not cfg.registration_enabled:
                return error_response(
                    message="New user registration is currently disabled by administrator policy.",
                    errors={"registration": ["Registration is currently closed."]},
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        except Exception:
            pass

        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        try:
            from apps.saas.services.subscription_service import ensure_user_subscription

            ensure_user_subscription(user)
        except Exception:
            pass

        user_data = UserSerializer(user, context={"request": request}).data
        return success_response(
            data={"user": user_data},
            message="Account created successfully.",
            status_code=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """Authenticate user, return in-memory access token, and set HttpOnly refresh cookie."""

    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AuthAnonThrottle,)

    def get_authenticate_header(self, request: Request) -> str:
        return 'Bearer realm="api"'

    @extend_schema(request=LoginSerializer, responses={200: UserSerializer})
    def post(self, request: Request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]

        refresh = RefreshToken.for_user(user)
        update_last_login(None, user)
        UserProfile.objects.get_or_create(user=user)
        user.refresh_from_db()

        response = success_response(
            data={
                "access": str(refresh.access_token),
                "user": UserSerializer(user, context={"request": request}).data,
            },
            message="Logged in successfully.",
            status_code=status.HTTP_200_OK,
        )
        set_refresh_cookie(response, str(refresh))
        return response


class TokenRefreshCookieView(APIView):
    """Rotate refresh token from HttpOnly cookie and issue a fresh access token."""

    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AuthAnonThrottle,)

    def post(self, request: Request):
        raw_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE_NAME)
        if not raw_refresh:
            return error_response(
                message="Refresh token cookie is missing.",
                errors={"refresh": ["Authentication credentials were not provided."]},
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        serializer = TokenRefreshSerializer(data={"refresh": raw_refresh})
        try:
            serializer.is_valid(raise_exception=True)
        except (TokenError, InvalidToken):
            response = error_response(
                message="Refresh token is invalid or expired.",
                errors={"refresh": ["Token is invalid or expired."]},
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
            clear_refresh_cookie(response)
            return response

        validated = serializer.validated_data
        response = success_response(
            data={"access": validated["access"]},
            message="Access token refreshed successfully.",
            status_code=status.HTTP_200_OK,
        )
        if "refresh" in validated:
            set_refresh_cookie(response, validated["refresh"])
        return response


class LogoutView(APIView):
    """Blacklist refresh token from HttpOnly cookie and clear the cookie."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def post(self, request: Request):
        raw_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE_NAME)
        if raw_refresh:
            try:
                token = RefreshToken(raw_refresh)
                token.blacklist()
            except TokenError:
                pass

        response = success_response(
            data=None,
            message="Logged out successfully.",
            status_code=status.HTTP_200_OK,
        )
        clear_refresh_cookie(response)
        return response


class ChangePasswordView(APIView):
    """Allow an authenticated user to change their password and revoke existing refresh tokens."""

    permission_classes = (IsAuthenticated,)
    throttle_classes = (AuthUserThrottle,)

    def post(self, request: Request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        revoked = blacklist_user_refresh_tokens(user)

        # Issue a fresh rotated refresh token so current session continues cleanly while old devices are revoked
        new_refresh = RefreshToken.for_user(user)
        try:
            from apps.saas.services.notification_service import create_user_notification

            create_user_notification(
                user=user,
                category="security",
                title="Password changed",
                message="Your account password was changed and prior refresh sessions were revoked.",
                action_url="/profile",
            )
        except Exception:
            pass

        response = success_response(
            data={"access": str(new_refresh.access_token), "revoked_tokens": revoked},
            message="Password updated successfully.",
            status_code=status.HTTP_200_OK,
        )
        set_refresh_cookie(response, str(new_refresh))
        return response


class CurrentUserView(APIView):
    """Retrieve or update the currently authenticated user and their profile."""

    permission_classes = (IsAuthenticated, IsAccountOwner)
    parser_classes = (JSONParser, MultiPartParser, FormParser)

    def _get_user(self, request: Request):
        user = request.user
        UserProfile.objects.get_or_create(user=user)
        self.check_object_permissions(request, user)
        return user

    @extend_schema(responses={200: UserSerializer})
    def get(self, request: Request):
        user = self._get_user(request)
        data = UserSerializer(user, context={"request": request}).data
        return success_response(
            data=data,
            message="User profile retrieved successfully.",
            status_code=status.HTTP_200_OK,
        )

    @extend_schema(request=UserProfileUpdateSerializer, responses={200: UserSerializer})
    def patch(self, request: Request):
        user = self._get_user(request)
        serializer = UserProfileUpdateSerializer(
            instance=user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_user = serializer.save()
        data = UserSerializer(updated_user, context={"request": request}).data
        return success_response(
            data=data,
            message="Profile updated successfully.",
            status_code=status.HTTP_200_OK,
        )


class AccountDeletionRequestView(APIView):
    """Submit or view candidate-initiated account deletion requests."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        reqs = AccountDeletionRequest.objects.filter(user=request.user).order_by("-created_at")
        return success_response(
            data={"requests": AccountDeletionRequestSerializer(reqs, many=True).data},
            message="Deletion requests retrieved.",
        )

    def post(self, request: Request):
        existing_pending = AccountDeletionRequest.objects.filter(
            user=request.user, status=AccountDeletionRequest.Status.PENDING
        ).first()
        if existing_pending:
            return success_response(
                data=AccountDeletionRequestSerializer(existing_pending).data,
                message="A deletion request is already pending review.",
            )
        serializer = AccountDeletionRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        req_obj = serializer.save(user=request.user)
        try:
            from apps.saas.services.audit_service import record_platform_audit

            record_platform_audit(
                actor=request.user,
                action="user.deletion_requested",
                target_type="AccountDeletionRequest",
                target_id=str(req_obj.id),
                details={"reason_length": len(req_obj.reason or "")},
            )
        except Exception:
            pass
        return success_response(
            data=AccountDeletionRequestSerializer(req_obj).data,
            message="Account deletion request submitted for administrative review.",
            status_code=status.HTTP_201_CREATED,
        )
