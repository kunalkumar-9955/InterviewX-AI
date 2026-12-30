# Installation Guide — InterviewX AI Community Edition

InterviewX AI supports two primary installation methods and two PostgreSQL options.

## Tested Software Versions

| Component | Tested Version | Notes |
| --- | --- | --- |
| **Python** | `3.15.2` (compatible with `3.12+` / `3.13` Dockerfile) | Windows installs must avoid empty `WindowsApps\python.exe` stub; `daphne` and `pymupdf` emit benign deprecation warnings on 3.15 |
| **Node.js / npm** | `v26.14.0` / `11.21.3` (Docker uses `node:22-alpine`) | Use `frontend/package-lock.json` (`npm ci`) |
| **PostgreSQL** | `18.7` (`postgres:18-alpine` in Docker) | Requires `psycopg[binary]>=3.2` |
| **Ollama** | `0.40.26` (`qwen3:4b` default model) | ~2.5 GB model download from https://ollama.com/ |
| **Operating Systems** | Windows 11 (verified end-to-end); macOS & Linux scripts provided | macOS/Linux setups require verification on target hosts |

---

## Method A: Docker Compose (Local Community Stack)

See [Docker Setup Guide](docker-setup.md) for full details.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Edit backend/.env: set strong DJANGO_SECRET_KEY and POSTGRES_PASSWORD
# Start Ollama on host machine and pull qwen3:4b:
ollama pull qwen3:4b
docker compose up --build -d
```

- Frontend: `http://localhost:3000`
- Backend API / Swagger: `http://localhost:8000` / `http://localhost:8000/api/v1/docs/`

---

## Method B: Native Manual / Automated Setup

Choose your OS-specific guide or script:
- **Windows**: [Windows Setup Guide](windows-setup.md) (`.\scripts\setup-windows.ps1`)
- **macOS**: [macOS Setup Guide](macos-setup.md) (`./scripts/setup-macos.sh`)
- **Linux**: [Linux Setup Guide](linux-setup.md) (`./scripts/setup-linux.sh`)

---

## Database Options

### Option A: Existing Local PostgreSQL 18 Installation
```sql
CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';
ALTER USER interviewx_user CREATEDB;
CREATE DATABASE interviewx_db OWNER interviewx_user;
```
Configure `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST=127.0.0.1`, and `POSTGRES_PORT=5432` in `backend/.env`.

### Option B: PostgreSQL via Docker Compose
`docker compose up -d postgres` spins up an isolated `postgres:18-alpine` container bound solely to `127.0.0.1:5432` using your `.env` credentials (`pg_local_data` volume). Never expose port `5432` publicly without TLS/firewall protection.

---

## Baseline Migrations, Seeds & Optional Super Admin

```bash
cd backend
python manage.py migrate
python manage.py seed_saas_defaults
python manage.py seed_proctoring_policies
```

To grant `/admin` Super Admin access to an **already registered** account (no default admin password is ever created automatically):
```bash
python manage.py promote_super_admin --email your-email@example.com --confirm
```
