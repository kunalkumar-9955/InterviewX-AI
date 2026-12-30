# Installation Guide — InterviewX AI Community Edition

Repository: [https://github.com/kunalkumar-9955/InterviewX-AI](https://github.com/kunalkumar-9955/InterviewX-AI)

InterviewX AI Community Edition provides two installation methods:
- **Method A: Normal Installation** — Standard terminal commands and platform scripts. **No AI coding assistant is required.**
- **Method B: Optional AI-Assisted Installation** — Uses a terminal-capable AI coding agent together with [AI_SETUP_PROMPT.md](../AI_SETUP_PROMPT.md).

---

## Verified Software Stack

| Component | Tested Version (Windows 11) | Supported Minimum / Container Target |
| --- | --- | --- |
| **Python** | `3.15.2` | `3.12+` (`3.13-slim` in Docker) |
| **Node.js / npm** | `v26.14.0` / `11.21.3` | Node.js `20+` (`22-alpine` in Docker) |
| **PostgreSQL** | `18.7` | `18` recommended (`16+` compatible) |
| **Ollama** | `0.40.26` (`qwen3:4b`) | Optional for basic UI/auth; required for local AI interviews & evaluation |

---

## Clone the Repository (Both Methods)

```bash
git clone https://github.com/kunalkumar-9955/InterviewX-AI.git
cd InterviewX-AI
```

---

## Method A: Normal Installation (No AI Assistant Required)

### 1. Windows (`setup-windows.ps1`, `start.bat`, `stop.bat`)

#### Prerequisites
1. Install Python `3.12+` from [https://www.python.org/downloads/](https://www.python.org/downloads/) (check **Add python.exe to PATH**; avoid the empty Windows Store `WindowsApps\python.exe` stub).
2. Install Node.js `20+` from [https://nodejs.org/](https://nodejs.org/).
3. Install PostgreSQL `18` locally on `127.0.0.1:5432` and create the application user & database:
   ```sql
   CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';
   ALTER USER interviewx_user CREATEDB;
   CREATE DATABASE interviewx_db OWNER interviewx_user;
   ```
4. Install Ollama from [https://ollama.com/](https://ollama.com/) (recommended for local AI interviews and resume feedback).

#### First-Time Setup
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```
- Existing `backend\.env` and `frontend\.env.local` files are preserved automatically.
- If `backend\.env` was newly created, open it locally and set `POSTGRES_PASSWORD` to match your `interviewx_user` password, then run:
  ```powershell
  cd backend
  .\.venv\Scripts\python.exe manage.py migrate
  .\.venv\Scripts\python.exe manage.py seed_saas_defaults
  .\.venv\Scripts\python.exe manage.py seed_proctoring_policies
  ```

#### Subsequent Startup & Shutdown (Single Window)
```bat
start.bat
```
- Opens **one** PowerShell supervisor running both Daphne (`127.0.0.1:8000`) and Next.js (`127.0.0.1:3000`), streaming interleaved `[BACKEND]` and `[FRONTEND]` logs into that single window and preventing duplicate launches.
- Stop cleanly with `Ctrl+C` in the running window or run from another terminal:
```bat
stop.bat
```
Full guide: [Windows Setup](windows-setup.md).

---

### 2. macOS (`setup-macos.sh`, `start-macos.sh`, `stop-macos.sh`)

> **Platform Status**: Scripts pass GNU Bash `bash -n` syntax checks and follow BSD/macOS POSIX conventions (compatible with Bash 3.2+), but **have not been runtime-tested on a native macOS host**.

#### Prerequisites (Homebrew)
```bash
brew install python@3.13 node postgresql@18
brew services start postgresql@18
# Install Ollama from https://ollama.com/, then:
ollama pull qwen3:4b
```
Create the database user and database:
```bash
psql postgres -c "CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';"
psql postgres -c "ALTER USER interviewx_user CREATEDB;"
psql postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
```

#### First-Time Setup & Startup
```bash
chmod +x scripts/*.sh
./scripts/setup-macos.sh
# Update POSTGRES_PASSWORD in backend/.env if newly created, then run migrate/seeds if prompted
./scripts/start-macos.sh
```
Stop with `Ctrl+C` in the same terminal or run `./scripts/stop-macos.sh`. Full guide: [macOS Setup](macos-setup.md).

---

### 3. Linux (`setup-linux.sh`, `start-linux.sh`, `stop-linux.sh`)

> **Platform Status**: Scripts pass GNU Bash `bash -n` syntax checks, but **have not been runtime-tested on a native Linux host**.

#### Prerequisites (Ubuntu/Debian Example)
```bash
sudo apt-get update
sudo apt-get install -y python3 python3-venv python3-pip postgresql postgresql-client build-essential
# Install Node.js 20+ and Ollama (https://ollama.com/), then:
ollama pull qwen3:4b
```
Create the database user and database:
```bash
sudo -u postgres psql -c "CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';"
sudo -u postgres psql -c "ALTER USER interviewx_user CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
```

#### First-Time Setup & Startup
```bash
chmod +x scripts/*.sh
./scripts/setup-linux.sh
./scripts/start-linux.sh
```
Stop with `Ctrl+C` in the same terminal or run `./scripts/stop-linux.sh`. Full guide: [Linux Setup](linux-setup.md).

---

### 4. Docker Compose (Optional Containerized Local Stack)

> **Platform Status**: Compose YAML, non-root Dockerfiles, and Nginx config passed static checks; live container startup requires Docker Engine / Desktop (`not installed` on the original build host).

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Edit backend/.env: set strong DJANGO_SECRET_KEY and POSTGRES_PASSWORD
ollama pull qwen3:4b
docker compose --env-file backend/.env up --build -d
```
Full guide: [Docker Setup](docker-setup.md).

---

## Method B: Optional AI-Assisted Installation

If you use a coding-capable AI agent (such as **ChatGPT/Codex**, **Claude Code**, **Antigravity**, or **Cursor**) with workspace folder access and a terminal, you can delegate routine setup checks to the agent using **[AI_SETUP_PROMPT.md](../AI_SETUP_PROMPT.md)**.

### How AI-Assisted Setup Divides Responsibilities

| Category | Examples |
| --- | --- |
| **Tasks AI Can Perform Automatically** | Inspect OS, disk space, Python, Node.js, PostgreSQL, and Ollama versions; run `check-requirements.ps1` / `setup-windows.ps1` / `setup-macos.sh` / `setup-linux.sh`; create missing `.env` / `.env.local` from templates; generate a secure random `DJANGO_SECRET_KEY` locally; run `migrate`, `seed_saas_defaults`, and `seed_proctoring_policies`; pull `qwen3:4b` via Ollama; verify `pip check` & `tsc`; start the app with `start.bat`, `./scripts/start-macos.sh`, or `./scripts/start-linux.sh`; probe `/api/v1/health/live/`, `/api/v1/health/ready/`, and `/login`; run `pytest` and `vitest`. |
| **Tasks Requiring Manual User Action** | Running GUI installers when core tools are absent (Python, Node.js, PostgreSQL Windows installer, Ollama app, Docker Desktop); entering or confirming your personal `POSTGRES_PASSWORD` in `backend/.env` if superuser DB access is locked; granting browser microphone/camera permissions. |
| **Tasks Requiring Administrator Permission** | Installing OS system packages (`sudo apt-get install ...`), starting/restarting OS PostgreSQL services, editing host PostgreSQL authentication files (`pg_hba.conf`), or changing firewall settings (always require explicit confirmation). |
| **Tasks Requiring External Credentials or User Approval** | Adding optional Stripe/Razorpay payment keys, SMTP email credentials, or Sentry DSN; backing up/modifying an existing `.env` or database; pushing anything to GitHub. **Never paste passwords or secrets into AI chat.** |

---

## Post-Install: Optional Super Admin Promotion

No default administrator password is ever seeded into the database. After registering your user normally via `http://localhost:3000/register`, grant Super Admin (`/admin`) permissions explicitly from `backend/`:
```bash
python manage.py promote_super_admin --email your-email@example.com --confirm
```
