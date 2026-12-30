# InterviewX AI — Phase 8 Security Audit & Hardening Summary

## Authentication, Sessions & Access Controls
- **JWT + HttpOnly Refresh Cookies**: Short-lived access tokens remain in client memory (`token-store.ts`); refresh tokens stay in `HttpOnly`, `SameSite=Lax` cookies (`AUTH_COOKIE_SECURE=True` in production) with rotation + blacklisting (`rest_framework_simplejwt.token_blacklist`).
- **Role-Based Access Control (RBAC)**:
  - Roles: `candidate`, `moderator`, `admin`, `super_admin`, `institution_admin`.
  - Centralized DRF permission classes (`apps/common/permissions.py`) enforce backend authority on all admin endpoints.
  - Self-role modification and self-suspension are explicitly rejected (`400 Bad Request`).
  - Privilege escalation via `PATCH /api/v1/users/me/` is prevented by omitting `role`, `is_staff`, `is_superuser`, and `is_active` from candidate serializers.
- **Account Suspension & Password Changes**:
  - Suspending a user marks `is_active=False` and immediately blacklists outstanding refresh tokens via `OutstandingToken` -> `BlacklistedToken`.
  - Password changes require current-password verification, Django complexity validation, blacklist prior refresh tokens, and rotate cleanly.
- **Rate Limiting**: Scoped DRF throttles (`auth_anon`, `auth_user`, `interview_ai`, `interview_tts`, `proctoring_events`) protect authentication and inference endpoints.

## Input Validation, PII Protection & Secret Hygiene
- Private resumes, backups, and error logs scrub secrets, bearer tokens, passwords, and email addresses (`apps/saas/services/error_monitor.py`).
- All `.env*`, `backend/.env`, `frontend/.env.local`, private keys, backups, and `private_storage/` are excluded by `.gitignore`.
- Webhook processing verifies HMAC-SHA256 signatures with constant-time comparison (`hmac.compare_digest`) and deduplicates by `(provider_name, external_event_id)`.

## Production Configuration Guards
When `DJANGO_ENV=production`:
- `validate_runtime_configuration()` enforces `DJANGO_DEBUG=False`, strong `DJANGO_SECRET_KEY`, explicit `DJANGO_ALLOWED_HOSTS` without `*`, and non-empty `POSTGRES_PASSWORD`.
- Secure headers & HTTPS controls (`SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_CONTENT_TYPE_NOSNIFF`, `X_FRAME_OPTIONS="DENY"`, `SECURE_REFERRER_POLICY`) are automatically enabled.
