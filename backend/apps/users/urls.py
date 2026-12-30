from django.urls import path

from apps.users.views import (
    AccountDeletionRequestView,
    ChangePasswordView,
    CurrentUserView,
    LoginView,
    LogoutView,
    RegisterView,
    TokenRefreshCookieView,
)

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/token/refresh/", TokenRefreshCookieView.as_view(), name="auth-token-refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("users/me/", CurrentUserView.as_view(), name="users-me"),
    path(
        "users/me/deletion-request/",
        AccountDeletionRequestView.as_view(),
        name="users-me-deletion-request",
    ),
]
