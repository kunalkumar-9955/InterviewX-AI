from django.conf import settings
from django.contrib.auth.models import update_last_login
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from apps.common.responses import error_response, success_response
from apps.users.authentication import clear_refresh_cookie, set_refresh_cookie
from apps.users.models import UserProfile
from apps.users.permissions import IsAccountOwner
from apps.users.serializers import (
    LoginSerializer,
    RegisterSerializer,
    UserProfileUpdateSerializer,
    UserSerializer,
)


class RegisterView(APIView):
    """Register a new InterviewX AI account."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(request=RegisterSerializer, responses={201: UserSerializer})
    def post(self, request: Request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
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
