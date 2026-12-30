#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for svc in backend frontend; do
  if [ -f "$REPO_ROOT/.run/$svc.pid" ]; then
    kill "$(cat "$REPO_ROOT/.run/$svc.pid")" 2>/dev/null || true
    rm -f "$REPO_ROOT/.run/$svc.pid"
  fi
done
echo "Stopped InterviewX AI services."
