#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$REPO_ROOT/.run"

(cd "$REPO_ROOT/backend" && ./.venv/bin/daphne -b 127.0.0.1 -p 8000 config.asgi:application) &
echo $! > "$REPO_ROOT/.run/backend.pid"

(cd "$REPO_ROOT/frontend" && npm run dev -- -H 127.0.0.1 -p 3000) &
echo $! > "$REPO_ROOT/.run/frontend.pid"

echo "Started InterviewX AI (Frontend: http://localhost:3000 | Backend: http://localhost:8000)"
