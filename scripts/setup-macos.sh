#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"

echo "=== InterviewX AI macOS Setup ==="
command -v python3 >/dev/null 2>&1 || { echo "Error: python3 not found."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Error: node not found."; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "Error: npm not found."; exit 1; }

if [ ! -f "$BACKEND_DIR/.env" ]; then
  cp "$BACKEND_DIR/.env.example" "$BACKEND_DIR/.env"
  GEN_SECRET=$(python3 -c "import secrets; print(secrets.token_urlsafe(48))")
  sed -i '' "s|replace-with-random-64-char-secret-key|$GEN_SECRET|" "$BACKEND_DIR/.env"
  echo "[CREATED] backend/.env created. Update POSTGRES_PASSWORD before running migrations."
else
  echo "[PRESERVED] Existing backend/.env kept untouched."
fi

if [ ! -f "$FRONTEND_DIR/.env.local" ]; then
  cp "$FRONTEND_DIR/.env.example" "$FRONTEND_DIR/.env.local"
  echo "[CREATED] frontend/.env.local created."
else
  echo "[PRESERVED] Existing frontend/.env.local kept untouched."
fi

mkdir -p "$BACKEND_DIR/private_storage/resumes" "$BACKEND_DIR/private_storage/backups" "$BACKEND_DIR/media" "$BACKEND_DIR/staticfiles"

if [ ! -d "$BACKEND_DIR/.venv" ]; then
  python3 -m venv "$BACKEND_DIR/.venv"
fi
"$BACKEND_DIR/.venv/bin/pip" install --upgrade pip
"$BACKEND_DIR/.venv/bin/pip" install -r "$BACKEND_DIR/requirements.txt"

cd "$FRONTEND_DIR"
npm ci || npm install
npx tsc --noEmit

cd "$BACKEND_DIR"
"$BACKEND_DIR/.venv/bin/python" manage.py check
if "$BACKEND_DIR/.venv/bin/python" -c "import os, django; os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings'); django.setup(); from django.db import connection; connection.ensure_connection()" >/dev/null 2>&1; then
  "$BACKEND_DIR/.venv/bin/python" manage.py migrate --noinput
  "$BACKEND_DIR/.venv/bin/python" manage.py seed_saas_defaults
  "$BACKEND_DIR/.venv/bin/python" manage.py seed_proctoring_policies
  echo "[OK] Database migrations and baseline seeds applied."
else
  echo "[ACTION NEEDED] Configure PostgreSQL and POSTGRES_PASSWORD in backend/.env, then run manage.py migrate."
fi

if command -v ollama >/dev/null 2>&1; then
  ollama list | grep -q "qwen3:4b" || ollama pull qwen3:4b
else
  echo "[INFO] Install Ollama from https://ollama.com/ and run: ollama pull qwen3:4b"
fi

echo "Setup finished. Start with: ./scripts/start-macos.sh"
