# Security Policy

## Supported Versions

Security fixes apply to the latest commit on the `main` branch of InterviewX AI Community Edition (`v1.0.0-community`).

## Reporting a Vulnerability

**Do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

If you discover a security weakness (authentication/RBAC bypass, JWT/cookie issue, private storage path traversal, prompt-injection escalation, SQL/XSS vector, or accidental credential exposure), please report it privately to the repository maintainers via GitHub Security Advisories (**"Report a vulnerability"** on the repository **Security** tab) or via the maintainer contact published on the repository profile.

Please include:
1. Affected file paths, endpoints, or configuration settings.
2. Clear reproduction steps or a minimal proof of concept.
3. Assessment of potential impact.
4. Any suggested remediation.

> Never attach live passwords, `.env` files, JWTs, database dumps, or private candidate resumes in bug/security reports.

## Security Design Expectations for Self-Hosters

- Always set `DJANGO_ENV=production`, `DJANGO_DEBUG=False`, a unique >=32-character `DJANGO_SECRET_KEY`, and explicit `DJANGO_ALLOWED_HOSTS` before exposing InterviewX AI to any public network.
- Terminate HTTPS/WSS via Nginx or a reverse proxy so `AUTH_COOKIE_SECURE=True`, `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, and HSTS headers enforce encrypted transport.
- Store resumes and `pg_dump` archives strictly outside public web roots (`PRIVATE_STORAGE_ROOT`), and keep Ollama (`11434`) and PostgreSQL (`5432`) bound to private interfaces.
