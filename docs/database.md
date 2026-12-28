# Database Schema — InterviewX AI (Phase 1)

Engine: **PostgreSQL 18** (`interviewx_db`, owner `interviewx_user`)

---

## Models & Relationships

### 1. `User` (`users` table)
Custom Django `AUTH_USER_MODEL` (`apps.users.models.User`), created before the initial migration.

| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key, default `uuid.uuid4`, non-editable |
| `full_name` | `VARCHAR(150)` | Required |
| `email` | `VARCHAR(255)` | Unique, indexed, normalized lowercase, DB constraint `users_email_ci_unique` on `LOWER(email)` |
| `password` | `VARCHAR(128)` | Salted PBKDF2 hash (never plain-text) |
| `is_active` | `BOOLEAN` | Default `True` |
| `is_staff` | `BOOLEAN` | Default `False` |
| `is_superuser` | `BOOLEAN` | Inherited from `PermissionsMixin`, default `False` |
| `date_joined` | `TIMESTAMPTZ` | Default `timezone.now` |
| `last_login` | `TIMESTAMPTZ` | Nullable, updated on login |
| `created_at` | `TIMESTAMPTZ` | Auto-set on creation |
| `updated_at` | `TIMESTAMPTZ` | Auto-updated on save |

---

### 2. `UserProfile` (`user_profiles` table)
Candidate profile details (`apps.users.models.UserProfile`), automatically created via `post_save` signal on `User`.

| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key, default `uuid.uuid4`, non-editable |
| `user_id` | `UUID` | `OneToOneField` -> `users.id` (`ON DELETE CASCADE`, `related_name="profile"`) |
| `profile_image` | `VARCHAR(100)` | Optional (`ImageField`, `upload_to="profiles/"`, nullable) |
| `phone_number` | `VARCHAR(20)` | Optional, default `""` |
| `education` | `VARCHAR(255)` | Optional, default `""` |
| `current_role` | `VARCHAR(150)` | Optional, default `""` |
| `bio` | `TEXT` | Optional (max 1000 chars validated), default `""` |
| `created_at` | `TIMESTAMPTZ` | Auto-set on creation |
| `updated_at` | `TIMESTAMPTZ` | Auto-updated on save |

---

### 3. JWT Token Blacklist Tables
Managed by `rest_framework_simplejwt.token_blacklist`:
- `token_blacklist_outstandingtoken` (`user_id` FK -> `users.id`)
- `token_blacklist_blacklistedtoken` (`token_id` OneToOne -> `outstandingtoken.id`)
