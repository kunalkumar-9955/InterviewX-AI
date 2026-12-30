# Contributing to InterviewX AI Community Edition

Thank you for your interest in improving InterviewX AI!

## 1. Getting Started

1. Fork the repository on GitHub and clone your fork locally.
2. Create a feature or bugfix branch from `main`:
   ```bash
   git checkout -b fix/short-descriptive-name
   ```
3. Follow [docs/installation.md](docs/installation.md) (or `scripts/setup-windows.ps1`, `scripts/setup-macos.sh`, `scripts/setup-linux.sh`) to configure your local Python, Node.js, PostgreSQL, and Ollama environment.
4. **Never commit secrets or private data**: keep credentials strictly inside untracked `backend/.env` and `frontend/.env.local`.

## 2. Project Conventions

- **Architecture**: Keep domain logic separated cleanly inside modular Django apps (`backend/apps/<module>/services/`) and Next.js App Router modules (`frontend/src/`).
- **Truthfulness & Gracefully Degraded AI/Sensors**: Features must handle unavailable AI models, offline speech services, missing microphones/cameras, and disabled payment/SMTP adapters explicitly without fabricating responses.
- **API Responses**: Backend endpoints use the standard envelope `{ success, message, data, errors }`.

## 3. Running Verification Checks Before Opening a PR

Backend:
```bash
cd backend
python manage.py check
pytest -q --cov=apps
```

Frontend:
```bash
cd frontend
npx tsc --noEmit
npx vitest run
npm run lint
npm run build
```

## 4. Reporting Bugs & Proposing Features

- **Bug Reports**: Include OS version, Python/Node/PostgreSQL/Ollama versions, exact steps to reproduce, and sanitized logs (strip tokens, emails, and credentials).
- **Feature Proposals**: Open an issue describing the use case, affected modules, schema/migration impact, and privacy/security implications before implementing large changes.
- **Pull Requests**: Target `main`, keep diffs focused, update relevant `docs/*.md` files, and ensure CI passes cleanly.
