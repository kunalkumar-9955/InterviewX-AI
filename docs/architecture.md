# Architecture Overview — InterviewX AI (Phase 1)

## Architectural Style

InterviewX AI uses a **modular monolith** architecture with clear separation between the presentation layer (`frontend/`) and the API/domain layer (`backend/`), backed by PostgreSQL 18.

```text
Browser (Next.js App Router :3000)
   │  - In-memory JWT Access Token
   │  - HttpOnly Refresh Cookie (withCredentials: true)
   ▼
Django REST Framework API (:8000/api/v1)
   ├── apps.common  (health check, response envelope, exception handler, base models)
   └── apps.users   (custom User, UserProfile, JWT auth lifecycle, permissions)
   │
   ▼
PostgreSQL 18 (interviewx_db)
```

---

## Module Boundaries

### Backend (`backend/`)
- **`config/`**: Django settings (`settings.py`), root URL routing (`urls.py`), ASGI/WSGI entrypoints. Reads environment variables via `python-dotenv`.
- **`apps/common/`**: Cross-cutting primitives shared across all future domain modules:
  - `TimeStampedModel`: Abstract base model adding `created_at` and `updated_at`.
  - `success_response` / `error_response`: Standard JSON response envelope (`{ success, message, data, errors }`).
  - `custom_exception_handler`: Normalizes DRF validation, auth, and permission exceptions into the standard envelope.
  - `HealthCheckView`: Verifies service availability and active PostgreSQL connectivity (`SELECT 1`).
- **`apps/users/`**: Identity, authentication, and candidate profile domain:
  - `User` and `UserManager`: Email-based authentication with UUID primary keys.
  - `UserProfile` and `signals.py`: Automatic 1:1 profile provisioning for each user.
  - `authentication.py`: `HttpOnly` refresh cookie helpers (`set_refresh_cookie`, `clear_refresh_cookie`).
  - `permissions.py`: `IsAccountOwner` object-level access control.

### Frontend (`frontend/src/`)
- **`app/`**: Next.js App Router pages (`/`, `/login`, `/register`, `/dashboard`, `/profile`).
- **`providers/`**: `AppProviders` wires TanStack Query (`QueryClientProvider`), `AuthProvider`, and Sonner `Toaster`.
- **`lib/token-store.ts`**: Keeps the short-lived JWT access token strictly in JavaScript memory.
- **`lib/api-client.ts`**: Axios client configured with `withCredentials: true`, bearer token attachment, and single-flight 401 refresh retry interceptor.
- **`services/auth.service.ts`**: Typed API calls for auth and user profile operations.
- **`components/auth/`**: `ProtectedRoute` and `GuestOnlyRoute` route guards.
- **`components/layout/` & `components/ui/`**: Reusable dark-navy SaaS shell and accessible shadcn/ui primitives.

---

## Authentication & Token Lifecycle

1. **Login**: `POST /api/v1/auth/login/` validates credentials, returns `{ access, user }` in JSON, and sets `interviewx_refresh_token` as an `HttpOnly`, `SameSite=Lax` cookie scoped to `/api/v1/auth/`.
2. **In-Memory Storage**: Frontend stores `access` in memory (`token-store.ts`), never in `localStorage` or `sessionStorage`.
3. **Silent Refresh**: On page reload or `401` expiration, Axios calls `POST /api/v1/auth/token/refresh/` with credentials. SimpleJWT rotates the refresh token, blacklists the previous refresh token, sets the new `HttpOnly` cookie, and returns a new `access` token.
4. **Logout**: `POST /api/v1/auth/logout/` blacklists the refresh token from the cookie, deletes the cookie, and clears frontend memory and query cache.
