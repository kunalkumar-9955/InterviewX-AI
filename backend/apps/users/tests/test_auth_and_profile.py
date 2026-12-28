from django.conf import settings
from django.urls import reverse
import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import User, UserProfile


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def register_url() -> str:
    return reverse("auth-register")


@pytest.fixture
def login_url() -> str:
    return reverse("auth-login")


@pytest.fixture
def refresh_url() -> str:
    return reverse("auth-token-refresh")


@pytest.fixture
def logout_url() -> str:
    return reverse("auth-logout")


@pytest.fixture
def me_url() -> str:
    return reverse("users-me")


def _create_verified_user(
    email: str = "candidate@example.com",
    password: str = "StrongPass123!",
    full_name: str = "Candidate One",
) -> User:
    return User.objects.create_user(email=email, password=password, full_name=full_name)


@pytest.mark.django_db
class TestRegistration:
    def test_registration_success(self, api_client: APIClient, register_url: str):
        payload = {
            "full_name": "Jane Doe",
            "email": "Jane.Doe@Example.com",
            "password": "SecurePassword99!",
            "confirm_password": "SecurePassword99!",
        }
        response = api_client.post(register_url, payload, format="json")

        assert response.status_code == status.HTTP_201_CREATED
        body = response.json()
        assert body["success"] is True
        assert body["errors"] is None
        assert body["data"]["user"]["email"] == "jane.doe@example.com"
        assert body["data"]["user"]["full_name"] == "Jane Doe"
        assert "password" not in body["data"]["user"]

        user = User.objects.get(email="jane.doe@example.com")
        assert user.password != "SecurePassword99!"
        assert user.check_password("SecurePassword99!")
        assert UserProfile.objects.filter(user=user).exists()

    def test_duplicate_email_rejection_case_insensitive(
        self, api_client: APIClient, register_url: str
    ):
        _create_verified_user(email="alex@example.com")
        payload = {
            "full_name": "Alex Duplicate",
            "email": "ALEX@example.com",
            "password": "SecurePassword99!",
            "confirm_password": "SecurePassword99!",
        }
        response = api_client.post(register_url, payload, format="json")

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        body = response.json()
        assert body["success"] is False
        assert "email" in body["errors"]

    def test_invalid_email_rejection(self, api_client: APIClient, register_url: str):
        payload = {
            "full_name": "Invalid Email User",
            "email": "not-an-email",
            "password": "SecurePassword99!",
            "confirm_password": "SecurePassword99!",
        }
        response = api_client.post(register_url, payload, format="json")

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        body = response.json()
        assert body["success"] is False
        assert "email" in body["errors"]

    @pytest.mark.parametrize(
        "password,confirm",
        [
            ("short", "short"),
            ("123456789", "123456789"),
            ("password", "password"),
            ("SecurePassword99!", "Mismatch99!"),
        ],
    )
    def test_weak_or_mismatched_password_validation(
        self, api_client: APIClient, register_url: str, password: str, confirm: str
    ):
        payload = {
            "full_name": "Weak Pass User",
            "email": "weakpass@example.com",
            "password": password,
            "confirm_password": confirm,
        }
        response = api_client.post(register_url, payload, format="json")

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        body = response.json()
        assert body["success"] is False
        assert body["data"] is None
        assert body["errors"]


@pytest.mark.django_db
class TestAuthenticationLifecycle:
    def test_login_success_sets_httponly_cookie_and_returns_access_token(
        self, api_client: APIClient, login_url: str
    ):
        _create_verified_user(email="login@example.com", password="StrongPassword123!")

        response = api_client.post(
            login_url,
            {"email": "login@example.com", "password": "StrongPassword123!"},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        body = response.json()
        assert body["success"] is True
        assert "access" in body["data"]
        assert "refresh" not in body["data"]
        assert body["data"]["user"]["email"] == "login@example.com"

        cookie = response.cookies.get(settings.AUTH_REFRESH_COOKIE_NAME)
        assert cookie is not None
        assert cookie.value
        assert cookie["httponly"] is True

    def test_incorrect_password_rejection(self, api_client: APIClient, login_url: str):
        _create_verified_user(email="wrongpass@example.com", password="StrongPassword123!")

        response = api_client.post(
            login_url,
            {"email": "wrongpass@example.com", "password": "WrongPassword999!"},
            format="json",
        )

        assert response.status_code == status.HTTP_401_UNAUTHORIZED
        body = response.json()
        assert body["success"] is False

    def test_access_token_validation_on_protected_endpoint(
        self, api_client: APIClient, login_url: str, me_url: str
    ):
        _create_verified_user(email="tokenuser@example.com", password="StrongPassword123!")

        login_res = api_client.post(
            login_url,
            {"email": "tokenuser@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        access_token = login_res.json()["data"]["access"]

        api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
        valid_res = api_client.get(me_url)
        assert valid_res.status_code == status.HTTP_200_OK

        api_client.credentials(HTTP_AUTHORIZATION="Bearer invalid.jwt.token")
        invalid_res = api_client.get(me_url)
        assert invalid_res.status_code == status.HTTP_401_UNAUTHORIZED

    def test_refresh_token_rotation_blacklists_old_refresh_token(
        self, api_client: APIClient, login_url: str, refresh_url: str
    ):
        _create_verified_user(email="rotate@example.com", password="StrongPassword123!")
        login_res = api_client.post(
            login_url,
            {"email": "rotate@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        old_refresh = login_res.cookies[settings.AUTH_REFRESH_COOKIE_NAME].value

        api_client.cookies[settings.AUTH_REFRESH_COOKIE_NAME] = old_refresh
        refresh_res = api_client.post(refresh_url)
        assert refresh_res.status_code == status.HTTP_200_OK
        refresh_body = refresh_res.json()
        assert refresh_body["success"] is True
        assert refresh_body["data"]["access"]
        new_refresh = refresh_res.cookies[settings.AUTH_REFRESH_COOKIE_NAME].value
        assert new_refresh
        assert new_refresh != old_refresh

        # Reusing the rotated (blacklisted) refresh token must be rejected
        api_client.cookies[settings.AUTH_REFRESH_COOKIE_NAME] = old_refresh
        reuse_res = api_client.post(refresh_url)
        assert reuse_res.status_code == status.HTTP_401_UNAUTHORIZED

    def test_logout_invalidates_refresh_token_and_clears_cookie(
        self, api_client: APIClient, login_url: str, logout_url: str, refresh_url: str
    ):
        _create_verified_user(email="logout@example.com", password="StrongPassword123!")
        login_res = api_client.post(
            login_url,
            {"email": "logout@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        refresh_val = login_res.cookies[settings.AUTH_REFRESH_COOKIE_NAME].value

        api_client.cookies[settings.AUTH_REFRESH_COOKIE_NAME] = refresh_val
        logout_res = api_client.post(logout_url)
        assert logout_res.status_code == status.HTTP_200_OK
        assert logout_res.cookies[settings.AUTH_REFRESH_COOKIE_NAME].value == ""

        # Attempting to refresh using the blacklisted token must fail
        api_client.cookies[settings.AUTH_REFRESH_COOKIE_NAME] = refresh_val
        after_logout_refresh = api_client.post(refresh_url)
        assert after_logout_refresh.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
class TestProfileAndAccessControl:
    def test_unauthenticated_api_rejection(self, api_client: APIClient, me_url: str):
        get_res = api_client.get(me_url)
        patch_res = api_client.patch(me_url, {"full_name": "Hacker"}, format="json")

        assert get_res.status_code == status.HTTP_401_UNAUTHORIZED
        assert patch_res.status_code == status.HTTP_401_UNAUTHORIZED

    def test_profile_retrieval_and_update(
        self, api_client: APIClient, login_url: str, me_url: str
    ):
        _create_verified_user(
            email="profile@example.com",
            password="StrongPassword123!",
            full_name="Original Name",
        )
        login_res = api_client.post(
            login_url,
            {"email": "profile@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        access_token = login_res.json()["data"]["access"]
        api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")

        get_res = api_client.get(me_url)
        assert get_res.status_code == status.HTTP_200_OK
        assert get_res.json()["data"]["full_name"] == "Original Name"

        patch_res = api_client.patch(
            me_url,
            {
                "full_name": "Updated Candidate",
                "phone_number": "+1 555-0199",
                "education": "M.S. Computer Science",
                "current_role": "Backend Engineer",
                "bio": "Preparing for distributed systems interviews.",
            },
            format="json",
        )
        assert patch_res.status_code == status.HTTP_200_OK
        data = patch_res.json()["data"]
        assert data["full_name"] == "Updated Candidate"
        assert data["profile"]["phone_number"] == "+1 555-0199"
        assert data["profile"]["education"] == "M.S. Computer Science"
        assert data["profile"]["current_role"] == "Backend Engineer"
        assert data["profile"]["bio"] == "Preparing for distributed systems interviews."

    def test_user_cannot_access_or_modify_another_users_data(
        self, api_client: APIClient, login_url: str, me_url: str
    ):
        user_a = _create_verified_user(
            email="usera@example.com",
            password="StrongPassword123!",
            full_name="User A",
        )
        user_b = _create_verified_user(
            email="userb@example.com",
            password="StrongPassword123!",
            full_name="User B",
        )

        login_b = api_client.post(
            login_url,
            {"email": "userb@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        token_b = login_b.json()["data"]["access"]
        api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token_b}")

        # Attempting to pass User A's id/email in PATCH cannot touch User A
        res = api_client.patch(
            me_url,
            {
                "id": str(user_a.id),
                "email": user_a.email,
                "full_name": "Tampered By B",
                "bio": "User B bio",
            },
            format="json",
        )
        assert res.status_code == status.HTTP_200_OK
        assert res.json()["data"]["id"] == str(user_b.id)
        assert res.json()["data"]["email"] == "userb@example.com"

        user_a.refresh_from_db()
        assert user_a.full_name == "User A"
        assert user_a.email == "usera@example.com"
