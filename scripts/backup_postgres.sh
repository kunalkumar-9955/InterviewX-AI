#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../backend"
if [[ "${1:-}" == "--isolated-restore" ]]; then
  python manage.py backup_database --verify --verify-isolated-restore
else
  python manage.py backup_database --verify
fi
