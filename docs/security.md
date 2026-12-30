# Security Overview

For vulnerability reporting instructions, see [SECURITY.md](../SECURITY.md). For the full technical security review, see [security-audit.md](security-audit.md).

## Key Safeguards
- **Short-Lived JWTs + HttpOnly Refresh Cookies**: Access tokens remain in frontend memory (`token-store.ts`); refresh tokens stay in `HttpOnly`, `SameSite=Lax` cookies with rotation and blacklisting on logout, password change, and account suspension.
- **Backend-Enforced RBAC**: Roles (`candidate`, `moderator`, `admin`, `super_admin`, `institution_admin`) are checked server-side on every admin route. Self-role modification, self-suspension, and serializer privilege escalation are blocked.
- **Private Storage**: Uploaded resumes and `pg_dump` archives reside in `backend/private_storage/` (excluded from Git and unauthenticated web paths) with magic-byte & size checks on upload.
- **Observability Scrubbing**: `PlatformErrorLog` scrubs Bearer tokens, email addresses, and `password=`/`secret=`/`token=` patterns before persisting 5xx traces.
- **Production Startup Validation**: Setting `DJANGO_ENV=production` refuses startup if `DJANGO_DEBUG=True`, `DJANGO_SECRET_KEY` is weak/default, `ALLOWED_HOSTS` contains `*`, or `POSTGRES_PASSWORD` is empty.
