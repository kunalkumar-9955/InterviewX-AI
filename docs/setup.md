# OS-Specific Setup Guide — InterviewX AI

## Prerequisites
- **Node.js** 20+ (LTS) and **npm**
- **Python** 3.13+
- **PostgreSQL** 18 running locally on port `5432`
- **Optional (Phase 2, 3 & 5 AI Analysis / Live Interviews / Post-Interview Evaluations)**: [Ollama](https://ollama.com/) with a local model (e.g., `ollama pull qwen3:4b`) and `OLLAMA_MODEL=qwen3:4b`, `OLLAMA_THINK=False` in `backend/.env`.

---

## Windows (PowerShell)

1. **Create PostgreSQL User & Database**:
   ```powershell
   psql -h 127.0.0.1 -U postgres -c "CREATE USER interviewx_user WITH PASSWORD 'your_password'; ALTER USER interviewx_user CREATEDB;"
   psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
   ```

2. **Backend Setup**:
   ```powershell
   cd backend
   Copy-Item .env.example .env
   # Edit .env with your DJANGO_SECRET_KEY, POSTGRES_PASSWORD, and optional AI_* settings
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py seed_placement_catalogue
   .\.venv\Scripts\daphne.exe -b 127.0.0.1 -p 8000 config.asgi:application
   ```
   > Optional offline STT model (Phase 4): Download `vosk-model-small-en-us-0.15` into `backend/private_storage/models/vosk-model-small-en-us-0.15` so `VOICE_STT_PROVIDER=local_vosk` runs 100% offline.
   > Note: If PowerShell execution policy blocks `npm.ps1`, invoke `npm.cmd` directly.

3. **Frontend Setup**:
   ```powershell
   cd frontend
   Copy-Item .env.example .env.local
   npm.cmd install
   npm.cmd run dev -- -H 127.0.0.1 -p 3000
   ```

4. **Optional Local AI Setup (Ollama)**:
   ```powershell
   ollama serve
   ollama pull llama3.2
   ```
   If Ollama is not installed or running, resume upload, PDF/DOCX text extraction, and deterministic structured extraction still operate normally, and AI analysis is marked `unavailable`.

---

## macOS / Linux

1. **Create PostgreSQL User & Database**:
   ```bash
   psql -h 127.0.0.1 -U postgres -c "CREATE USER interviewx_user WITH PASSWORD 'your_password'; ALTER USER interviewx_user CREATEDB;"
   psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
   ```

2. **Backend & Frontend Setup**:
   ```bash
   cd backend
   cp .env.example .env
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py runserver 127.0.0.1:8000
   ```
   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run dev -- -H 127.0.0.1 -p 3000
   ```

### Phase 7 Proctoring Policies & Assets
```bash
cd backend
python manage.py seed_proctoring_policies
python manage.py purge_expired_proctoring_records --dry-run
```
Browser-local `@mediapipe/tasks-vision` WASM (`vision_wasm_*`) and `face_landmarker.task` are served statically from `frontend/public/mediapipe/`.

### Phase 8 SaaS Defaults, Backups & Production Checks
```bash
cd backend
python manage.py seed_saas_defaults
python manage.py cleanup_orphan_files
python manage.py backup_database --verify
```
See [Production Deployment Guide](deployment.md) and [PostgreSQL Backup & Recovery](backup-recovery.md) for Docker/Nginx setup and automated restore verification.
