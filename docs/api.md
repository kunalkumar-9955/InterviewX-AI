# API Reference — InterviewX AI (Phase 1)

Base URL: `http://localhost:8000/api/v1`

OpenAPI Interactive Docs (when backend is running): `http://localhost:8000/api/v1/docs/`

---

## Standard Response Envelope

All endpoints return a consistent JSON structure:

**Success**:
```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {},
  "errors": null
}
```

**Failure**:
```json
{
  "success": false,
  "message": "Validation failed",
  "data": null,
  "errors": {}
}
```

---

## Endpoints

### 1. Health Check
- **GET** `/api/v1/health/`
- **Auth**: Public (`AllowAny`)
- **200 OK**:
```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "healthy",
    "service": "interviewx-ai-backend",
    "database": "connected"
  },
  "errors": null
}
```

---

### 2. Register Account
- **POST** `/api/v1/auth/register/`
- **Auth**: Public (`AllowAny`)
- **Request Body**:
```json
{
  "full_name": "Alex Johnson",
  "email": "alex@example.com",
  "password": "StrongPassword123!",
  "confirm_password": "StrongPassword123!"
}
```
- **201 Created**:
```json
{
  "success": true,
  "message": "Account created successfully.",
  "data": {
    "user": {
      "id": "uuid",
      "full_name": "Alex Johnson",
      "email": "alex@example.com",
      "is_active": true,
      "date_joined": "2026-12-28T15:30:00Z",
      "last_login": null,
      "created_at": "2026-12-28T15:30:00Z",
      "updated_at": "2026-12-28T15:30:00Z",
      "profile": {
        "id": "uuid",
        "profile_image": null,
        "phone_number": "",
        "education": "",
        "current_role": "",
        "bio": "",
        "created_at": "2026-12-28T15:30:00Z",
        "updated_at": "2026-12-28T15:30:00Z"
      }
    }
  },
  "errors": null
}
```
- **400 Bad Request**: Duplicate email, invalid email, weak password, or mismatched `confirm_password`.

---

### 3. Login
- **POST** `/api/v1/auth/login/`
- **Auth**: Public (`AllowAny`)
- **Request Body**:
```json
{
  "email": "alex@example.com",
  "password": "StrongPassword123!"
}
```
- **200 OK**: Returns `access` token and `user` object in `data`, and sets `interviewx_refresh_token` (`HttpOnly` cookie, `Path=/api/v1/auth/`).
- **401 Unauthorized**: Invalid credentials or inactive account.

---

### 4. Refresh Access Token
- **POST** `/api/v1/auth/token/refresh/`
- **Auth**: Public (`AllowAny`), requires valid `interviewx_refresh_token` `HttpOnly` cookie.
- **200 OK**: Rotates the refresh cookie (blacklisting the prior refresh token) and returns:
```json
{
  "success": true,
  "message": "Access token refreshed successfully.",
  "data": {
    "access": "eyJ..."
  },
  "errors": null
}
```
- **401 Unauthorized**: Missing, expired, invalid, or blacklisted refresh cookie.

---

### 5. Logout
- **POST** `/api/v1/auth/logout/`
- **Auth**: Public (`AllowAny`), reads `interviewx_refresh_token` cookie if present.
- **200 OK**: Blacklists the refresh token and clears the `HttpOnly` cookie.

---

### 6. Get Current User & Profile
- **GET** `/api/v1/users/me/`
- **Auth**: Bearer JWT (`Authorization: Bearer <access>`)
- **200 OK**: Returns authenticated user and nested `profile`.
- **401 Unauthorized**: Missing or invalid access token.

---

### 7. Update Current User & Profile
- **PATCH** `/api/v1/users/me/`
- **Auth**: Bearer JWT (`Authorization: Bearer <access>`)
- **Content-Type**: `application/json` or `multipart/form-data` (for image upload)
- **Request Body (partial)**:
```json
{
  "full_name": "Alex M. Johnson",
  "phone_number": "+1 555-234-5678",
  "education": "B.Tech in Computer Science",
  "current_role": "Backend Engineer",
  "bio": "Preparing for distributed systems interviews."
}
```
- **200 OK**: Returns updated user and nested `profile`.
- **400 Bad Request**: Validation errors (e.g., invalid phone number or oversized image).
