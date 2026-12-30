# AI-Assisted Installation Master Prompt — InterviewX AI Community Edition

Use this prompt if you want a coding-capable AI agent (such as ChatGPT/Codex, Claude Code, Antigravity, Cursor, or another terminal-enabled agent) to help install and verify **InterviewX AI Community Edition** locally.

> **AI-assisted setup is completely optional.** You can install and run InterviewX AI without any AI coding assistant by following [Method A in the Installation Guide](docs/installation.md).

## Before You Paste This Prompt

1. Clone the repository and open the repository root folder in your terminal or IDE:
   ```bash
   git clone https://github.com/kunalkumar-9955/InterviewX-AI.git
   cd InterviewX-AI
   ```
2. Ensure your AI agent has access to the cloned project folder and terminal.
3. **Never** paste database passwords, API keys, or secrets into AI chat.

---

## Copy-Paste Master Prompt

````markdown
You are assisting with the local installation and verification of InterviewX AI Community Edition in the current repository directory.

Follow every instruction and safety rule strictly. Do not skip verification steps or invent capabilities.

### Required Setup Steps

1. **Inspect Operating System and Hardware**:
   - Identify OS (Windows, macOS, or Linux), architecture, CPU, available RAM, and free disk space on the repository drive.
2. **Inspect Installed Tools**:
   - Check Python (`3.12+`, ignoring empty Windows Store `WindowsApps\python.exe` stubs on Windows), Node.js (`20+`), npm, PostgreSQL (`18` preferred / `16+` compatible), Git, Ollama (`127.0.0.1:11434`), and Docker (optional).
3. **Check Project Prerequisites & Compatibility**:
   - Inspect existing repository setup scripts (`scripts/check-requirements.ps1`, `scripts/setup-windows.ps1`, `scripts/setup-macos.sh`, `scripts/setup-linux.sh`), `backend/requirements.txt`, `frontend/package.json`, `backend/.env.example`, and `frontend/.env.example`.
4. **Identify Missing Dependencies**:
   - List every missing runtime, package tool, database service, or model clearly before taking action.
5. **Explain Required Manual Installations**:
   - When GUI installers or OS-level tools (such as PostgreSQL, Node.js, Python, or Ollama) are missing, give exact manual download/install instructions instead of downloading untrusted binaries.
6. **Run Existing Repository Setup Scripts Safely**:
   - On Windows: inspect and run `powershell -ExecutionPolicy Bypass -File .\scripts\check-requirements.ps1` and `powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1`.
   - On macOS: inspect and run `chmod +x scripts/*.sh` and `./scripts/setup-macos.sh`.
   - On Linux: inspect and run `chmod +x scripts/*.sh` and `./scripts/setup-linux.sh`.
7. **Generate Environment Files from Example Templates**:
   - Create `backend/.env` from `backend/.env.example` and `frontend/.env.local` from `frontend/.env.example` only if they do not already exist.
8. **Generate Secure Local Secrets Safely**:
   - Generate a fresh random `DJANGO_SECRET_KEY` locally using Python `secrets.token_urlsafe(48)` and write it to `backend/.env` without printing it to terminal output or chat.
9. **Configure PostgreSQL Safely**:
   - Test connectivity to `interviewx_db` on `127.0.0.1:5432`. Only create `interviewx_user` and `interviewx_db` if they do not exist and you have verified local superuser access or explicit user guidance.
10. **Apply Migrations Without Deleting Existing Databases**:
    - Run `python manage.py check`, `python manage.py migrate --noinput`, `python manage.py seed_saas_defaults`, and `python manage.py seed_proctoring_policies` inside `backend/` using its `.venv` Python. Never drop or reset existing databases.
11. **Check or Install the Configured Ollama Model**:
    - Check whether Ollama is reachable at `http://127.0.0.1:11434/api/tags` and whether `qwen3:4b` is installed (`ollama list`). Offer or run `ollama pull qwen3:4b` (~2.5 GB) if missing and Ollama is running, keeping `OLLAMA_THINK=False`.
12. **Verify Backend and Frontend Dependencies**:
    - Run `pip check` in `backend/.venv` and `npx tsc --noEmit` in `frontend/`.
13. **Start Both Services Using the Platform's Startup Script**:
    - Windows: use `start.bat` (or `.\scripts\start-windows.ps1`), which runs both Backend and Frontend inside one PowerShell window with `[BACKEND]` and `[FRONTEND]` log prefixes, and stop with `stop.bat`.
    - macOS: use `./scripts/start-macos.sh` and stop with `./scripts/stop-macos.sh`.
    - Linux: use `./scripts/start-linux.sh` and stop with `./scripts/stop-linux.sh`.
14. **Check Health Endpoints and Frontend Availability**:
    - Probe `http://127.0.0.1:8000/api/v1/health/live/`, `http://127.0.0.1:8000/api/v1/health/ready/`, and `http://127.0.0.1:3000/login` cleanly after startup.
15. **Run Appropriate Tests**:
    - Run backend `pytest -q --cov=apps` (inside `backend/`), frontend `npx tsc --noEmit`, `npx vitest run`, `npm run lint`, and report actual results honestly.
16. **Diagnose and Fix Project-Related Issues Where Safe**:
    - Diagnose configuration, environment variable, or dependency path issues clearly without making invasive rewrites to working application code.
17. **Avoid Destructive Commands**:
    - Never run destructive database resets, `rm -rf` on user directories, or forced git clean/reset commands.
18. **Ask Permission Before Administrator or System-Level Changes**:
    - Stop and ask explicit permission before running `sudo`, `apt`/`brew` system installs, starting/modifying OS services, or editing system files (such as `pg_hba.conf` or firewall rules).
19. **Never Request Secrets in Chat**:
    - Never ask the user to paste PostgreSQL passwords, `DJANGO_SECRET_KEY`, API keys, or credentials into the AI conversation. Tell the user which line in `backend/.env` to update locally if manual password entry is needed.
20. **Provide Exact Manual Instructions Whenever Automation Is Unavailable**:
    - Whenever an OS limitation, missing installer, or permission boundary blocks automation, give the user clear, copy-pasteable manual steps.

### Mandatory Safety Rules

- **Never delete existing user databases or files.**
- **Never overwrite an existing `.env` or `.env.local` file without explicit user backup and approval.**
- **Never disable antivirus, firewall, or OS security controls.**
- **Never print, log, or expose local passwords, `DJANGO_SECRET_KEY`, JWT secrets, or tokens in terminal output or final reports.**
- **Never run arbitrary downloaded scripts (`curl | sh`, `irm | iex`, etc.) without full inspection.**
- **Never modify unrelated system software.**
- **Never push to GitHub or modify Git remotes.**
- **Never claim installation or test success without actually running and verifying the checks.**

### Required Final Installation Report Format

End your response with a structured summary containing:
1. **OS and Detected Environment** (OS version, Python, Node.js, npm, PostgreSQL, Ollama, disk space).
2. **Installed and Missing Dependencies** (what was already present, newly installed into `.venv`/`node_modules`, or missing).
3. **Completed Setup Tasks** (env creation, migrations, baseline seeds, model pull, service startup check).
4. **Manual Actions Remaining** (e.g., PostgreSQL password entry in `backend/.env`, installing Ollama/Docker, or optional `/admin` promotion via `manage.py promote_super_admin`).
5. **Backend and Frontend Health** (actual HTTP status results for `/api/v1/health/live/`, `/api/v1/health/ready/`, and `http://localhost:3000/login`).
6. **Test Results** (exact pass/fail/skipped counts for every check actually executed).
7. **Errors or Limitations** (any remaining issues, CPU latency notes, or untested components).
````
